import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';

const ensureMerchantRevenueSetting = async (merchantId) => {
    return prisma.merchantRevenueSetting.upsert({
        where: { merchantId },
        create: {
            merchantId,
            commissionRate: 0,
            gstOnCommission: 0,
            platformFee: 0,
            gstOnPlatformFee: 0,
            taxInvoicePrefix: 'RS-INV-',
            applyPlatformFeeOnAllRides: false,
            includeGstInFareEstimate: false,
            gstOnSubscription: 0,
        },
        update: {},
    });
};

export const getMerchantRevenueSettingHelper = async (merchantId) => {
    if (!merchantId) {
        return returnFormatter(false, 'Merchant ID is required.');
    }

    const merchant = await prisma.merchant.findUnique({
        where: { merchantId },
        select: {
            merchantId: true,
            revenueModel: true,
        },
    });

    if (!merchant) {
        return returnFormatter(false, 'Merchant not found.');
    }

    const setting = await ensureMerchantRevenueSetting(merchantId);

    if (merchant.revenueModel === 'COMMISSION') {
        return returnFormatter(true, 'Merchant revenue settings fetched successfully', {
            revenueModel: 'COMMISSION',
            commissionRate: Number(setting.commissionRate || 0),
            gstOnCommission: Number(setting.gstOnCommission || 0),
            platformFee: Number(setting.platformFee || 0),
            gstOnPlatformFee: Number(setting.gstOnPlatformFee || 0),
            taxInvoicePrefix: setting.taxInvoicePrefix || 'RS-INV-',
            applyPlatformFeeOnAllRides: Boolean(setting.applyPlatformFeeOnAllRides),
            includeGstInFareEstimate: Boolean(setting.includeGstInFareEstimate),
            updatedAt: setting.updatedAt,
        });
    }

    // SUBSCRIPTION Model
    const activeDriverPlanCount = await prisma.driverSubscriptionPlan.count({
        where: {
            merchantId,
            isActive: true,
        },
    });

    return returnFormatter(true, 'Merchant revenue settings fetched successfully', {
        revenueModel: 'SUBSCRIPTION',
        gstOnSubscription: Number(setting.gstOnSubscription || 0),
        taxInvoicePrefix: setting.taxInvoicePrefix || 'RS-INV-',
        activeDriverPlanCount,
        updatedAt: setting.updatedAt,
    });
};

export const updateMerchantRevenueSettingHelper = async (merchantId, body = {}) => {
    if (!merchantId) {
        return returnFormatter(false, 'Merchant ID is required.');
    }

    const merchant = await prisma.merchant.findUnique({
        where: { merchantId },
        select: {
            merchantId: true,
            revenueModel: true,
        },
    });

    if (!merchant) {
        return returnFormatter(false, 'Merchant not found.');
    }

    await ensureMerchantRevenueSetting(merchantId);

    const updateData = {};

    if (merchant.revenueModel === 'COMMISSION') {
        if (body.commissionRate !== undefined && !isNaN(Number(body.commissionRate))) {
            updateData.commissionRate = Math.max(0, Math.min(100, Number(body.commissionRate)));
        }
        if (body.gstOnCommission !== undefined && !isNaN(Number(body.gstOnCommission))) {
            updateData.gstOnCommission = Math.max(0, Math.min(100, Number(body.gstOnCommission)));
        }
        if (body.platformFee !== undefined && !isNaN(Number(body.platformFee))) {
            updateData.platformFee = Math.max(0, Number(body.platformFee));
        }
        if (body.gstOnPlatformFee !== undefined && !isNaN(Number(body.gstOnPlatformFee))) {
            updateData.gstOnPlatformFee = Math.max(0, Math.min(100, Number(body.gstOnPlatformFee)));
        }
        if (body.taxInvoicePrefix !== undefined) {
            updateData.taxInvoicePrefix = String(body.taxInvoicePrefix || '').trim() || 'RS-INV-';
        }
        if (body.applyPlatformFeeOnAllRides !== undefined) {
            updateData.applyPlatformFeeOnAllRides = Boolean(body.applyPlatformFeeOnAllRides);
        }
        if (body.includeGstInFareEstimate !== undefined) {
            updateData.includeGstInFareEstimate = Boolean(body.includeGstInFareEstimate);
        }
    } else if (merchant.revenueModel === 'SUBSCRIPTION') {
        if (body.gstOnSubscription !== undefined && !isNaN(Number(body.gstOnSubscription))) {
            updateData.gstOnSubscription = Math.max(0, Math.min(100, Number(body.gstOnSubscription)));
        }
        if (body.taxInvoicePrefix !== undefined) {
            updateData.taxInvoicePrefix = String(body.taxInvoicePrefix || '').trim() || 'RS-INV-';
        }
    }

    await prisma.merchantRevenueSetting.update({
        where: { merchantId },
        data: updateData,
    });

    return getMerchantRevenueSettingHelper(merchantId);
};
