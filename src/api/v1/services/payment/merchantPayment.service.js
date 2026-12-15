import prisma from '../../config/db.js';
import { encrypt, decrypt } from '../../utils/crypto.js';
import PaymentFactory from './paymentFactory.js';
import { returnFormatter } from '../../formatters/common.formatter.js';

/**
 * Fetch list of all active gateways registered globally by Super Admin.
 */
export const getActivePaymentGateways = async () => {
    try {
        const gateways = await prisma.paymentGateway.findMany({
            where: { status: 'ACTIVE' },
            select: {
                id: true,
                name: true,
                code: true,
                logo: true,
            },
        });
        return returnFormatter(true, 'Active payment gateways fetched successfully', gateways);
    } catch (error) {
        console.error('getActivePaymentGateways error:', error);
        return returnFormatter(false, error.message, null);
    }
};

/**
 * Fetch schema for dynamic form rendering.
 */
export const getGatewaySchema = async (gatewayId) => {
    try {
        const gateway = await prisma.paymentGateway.findUnique({
            where: { id: gatewayId },
            select: {
                id: true,
                name: true,
                code: true,
                credentialSchema: true,
            },
        });
        if (!gateway) {
            return returnFormatter(false, 'Payment gateway not found', null);
        }
        return returnFormatter(true, 'Gateway schema fetched successfully', gateway);
    } catch (error) {
        console.error('getGatewaySchema error:', error);
        return returnFormatter(false, error.message, null);
    }
};

const sanitizeCredentials = (creds) => {
    if (!creds || typeof creds !== 'object') return creds;
    const sanitized = {};
    for (const [key, val] of Object.entries(creds)) {
        sanitized[key] = typeof val === 'string' ? val.trim() : val;
    }
    return sanitized;
};

/**
 * Validate payment credentials before saving.
 */
export const testConnection = async (gatewayCode, credentials) => {
    try {
        const sanitizedCreds = sanitizeCredentials(credentials);
        const gateway = PaymentFactory.getGateway(gatewayCode, sanitizedCreds);
        const testResult = await gateway.testConnection();
        if (!testResult.success) {
            return returnFormatter(false, testResult.message, null);
        }
        return returnFormatter(true, 'Credentials valid and connection successful.', null);
    } catch (error) {
        console.error('testConnection error:', error);
        return returnFormatter(false, `Test connection failed: ${error.message}`, null);
    }
};

/**
 * Validate and save merchant credentials. Enforce only one active configuration.
 */
export const saveMerchantPaymentConfig = async (merchantId, gatewayId, credentials) => {
    try {
        const sanitizedCreds = sanitizeCredentials(credentials);
        const gateway = await prisma.paymentGateway.findUnique({
            where: { id: gatewayId },
        });
        if (!gateway) {
            return returnFormatter(false, 'Payment gateway not found', null);
        }

        const gatewayInstance = PaymentFactory.getGateway(gateway.code, sanitizedCreds);
        const testResult = await gatewayInstance.testConnection();
        if (!testResult.success) {
            return returnFormatter(false, `Cannot save invalid credentials: ${testResult.message}`, null);
        }

        const encryptedCredentials = encrypt(JSON.stringify(sanitizedCreds));

        // Enforce single active config by deactivating previous ones
        await prisma.merchantPaymentConfig.updateMany({
            where: { merchantId },
            data: { isActive: false },
        });

        const config = await prisma.merchantPaymentConfig.upsert({
            where: {
                merchantId_gatewayId: {
                    merchantId,
                    gatewayId,
                },
            },
            update: {
                credentials: encryptedCredentials,
                isActive: true,
            },
            create: {
                merchantId,
                gatewayId,
                credentials: encryptedCredentials,
                isActive: true,
            },
        });

        return returnFormatter(true, 'Merchant payment gateway configuration saved successfully.', {
            id: config.id,
            gatewayId: config.gatewayId,
            isActive: config.isActive,
        });
    } catch (error) {
        console.error('saveMerchantPaymentConfig error:', error);
        return returnFormatter(false, error.message, null);
    }
};

/**
 * Get active configuration for a merchant (masked secrets).
 */
export const getMerchantPaymentConfig = async (merchantId) => {
    try {
        const config = await prisma.merchantPaymentConfig.findFirst({
            where: { merchantId, isActive: true },
            include: {
                gateway: true,
            },
        });
        if (!config) {
            return returnFormatter(true, 'No active payment gateway configuration found', null);
        }

        const rawCredentials = JSON.parse(decrypt(config.credentials));
        const maskedCredentials = {};
        for (const [key, value] of Object.entries(rawCredentials)) {
            if (typeof value === 'string') {
                if (value.length <= 4) {
                    maskedCredentials[key] = '****';
                } else {
                    maskedCredentials[key] = value.substring(0, 2) + '****' + value.substring(value.length - 2);
                }
            } else {
                maskedCredentials[key] = value;
            }
        }

        return returnFormatter(true, 'Active configuration fetched successfully', {
            id: config.id,
            gateway: {
                id: config.gateway.id,
                name: config.gateway.name,
                code: config.gateway.code,
                logo: config.gateway.logo,
            },
            credentials: rawCredentials,
            isActive: config.isActive,
        });
    } catch (error) {
        console.error('getMerchantPaymentConfig error:', error);
        return returnFormatter(false, error.message, null);
    }
};
