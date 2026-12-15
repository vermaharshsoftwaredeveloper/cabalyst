import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';

export const merchantAuthMerchantNotFoundMessage = 'Merchant not found for authentication.';
export const merchantAuthMerchantInactiveMessage = 'Merchant is inactive or blocked.';

const normalizeText = (value) => String(value || '').trim();
const normalizeCode = (value) => normalizeText(value).toUpperCase();

export const resolveMerchantAuthIdentifier = (body = {}, req = null, fallback = {}) => {
    const headers = req?.headers || {};

    return {
        merchantId:
            normalizeText(req?.tenantMerchantId) ||
            normalizeText(body.merchantId) ||
            normalizeText(fallback.merchantId) ||
            normalizeText(headers['x-merchant-id']),
        merchantCode:
            normalizeCode(body.merchantCode) ||
            normalizeCode(fallback.merchantCode) ||
            normalizeCode(headers['x-merchant-code']),
    };
};

export const resolveMerchantAuthMode = async (body = {}, req = null, fallback = {}) => {
    const { requireMerchant = false, ...fallbackIdentifier } = fallback || {};
    const { merchantId, merchantCode } = resolveMerchantAuthIdentifier(body, req, fallbackIdentifier);

    if (!merchantId && !merchantCode) {
        if (requireMerchant) {
            return returnFormatter(false, merchantAuthMerchantNotFoundMessage, null);
        }

        return returnFormatter(true, 'Merchant auth mode resolved.', {
            merchant: null,
            merchantId: null,
            emailOtpEnabled: false,
        });
    }

    const merchant = await prisma.merchant.findFirst({
        where: {
            isDeleted: false,
            ...(merchantId ? { merchantId } : { code: merchantCode }),
        },
        include: {
            featureAccesses: {
                where: {
                    enabled: true,
                },
                select: {
                    featureKey: true,
                    enabled: true,
                },
            },
        },
    });

    if (!merchant) {
        return returnFormatter(false, merchantAuthMerchantNotFoundMessage, null);
    }

    if (merchant.status !== 'ACTIVE') {
        return returnFormatter(false, merchantAuthMerchantInactiveMessage, null);
    }

    const emailOtpEnabled = merchant.featureAccesses.some(
        (feature) => feature.featureKey === 'EMAIL' && feature.enabled,
    );

    return returnFormatter(true, 'Merchant auth mode resolved.', {
        merchant,
        merchantId: merchant.merchantId,
        emailOtpEnabled,
    });
};
