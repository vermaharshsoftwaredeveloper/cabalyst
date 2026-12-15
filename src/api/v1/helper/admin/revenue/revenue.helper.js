import { z } from 'zod';
import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { writeAdminAuditLog } from '../audit/adminAudit.helper.js';
import {
    revenueCommissionFetchMessage,
    revenueCommissionUpdateMessage,
    revenueModelFetchMessage,
    revenuePlatformFeeGstFetchMessage,
    revenuePlatformFeeGstUpdateMessage,
    revenueSettingsNotFoundMessage,
    revenueSettingsValidationFailedMessage,
} from '../../../constants/adminMessage.constant.js';
import {
    revenueDefaults,
    revenueSettingGroup,
    revenueSettingKeys,
} from '../../../constants/revenue.constant.js';
import {
    commissionRevenueFormatter,
    normalizeRevenuePlatformFeeGstRecord,
    platformFeeGstRevenueFormatter,
} from '../../../formatters/admin/revenue/revenue.formatter.js';

const commissionRevenueSchema = z.object({
    commissionRate: z.coerce.number().min(0).max(100),
    gstOnCommission: z.coerce.number().min(0).max(100).optional(),
    isActive: z.coerce.boolean().optional(),
});

const platformFeeGstSchema = z.object({
    platformFee: z.coerce.number().min(0),
    gstOnPlatformFee: z.coerce.number().min(0).max(100),
    gstRegistrationNo: z.string().trim().optional().nullable(),
    taxInvoicePrefix: z.string().trim().optional().nullable(),
    applyPlatformFeeOnAllRides: z.coerce.boolean().optional(),
    includeGstInFareEstimate: z.coerce.boolean().optional(),
    isActive: z.coerce.boolean().optional(),
});

const safeDecimal = (value, fallback = 0) => {
    if (value === undefined || value === null || value === '') {
        return fallback;
    }

    if (typeof value?.toNumber === 'function') {
        const converted = value.toNumber();
        return Number.isFinite(converted) ? converted : fallback;
    }

    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const normalizeCommissionRecord = (commission, gstSetting = null) => ({
    commissionRate: safeDecimal(commission?.commissionPercent, revenueDefaults.commissionRate),
    gstOnCommission: safeDecimal(
        gstSetting?.value?.gstOnCommission,
        revenueDefaults.commissionGstRate,
    ),
    isActive: Boolean(commission?.isActive ?? revenueDefaults.isActive),
    updatedAt: commission?.updatedAt || null,
});

const getCommissionGstSetting = async () =>
    prisma.adminPlatformSetting.findUnique({
        where: { key: revenueSettingKeys.COMMISSION_GST },
    });

const upsertCommissionGstSetting = async (client, gstOnCommission, isActive = true) =>
    client.adminPlatformSetting.upsert({
        where: { key: revenueSettingKeys.COMMISSION_GST },
        create: {
            key: revenueSettingKeys.COMMISSION_GST,
            group: revenueSettingGroup,
            value: { gstOnCommission, isActive },
            description: 'Commission GST configuration for the Revenue Model admin page.',
            isActive,
        },
        update: {
            group: revenueSettingGroup,
            value: { gstOnCommission, isActive },
            description: 'Commission GST configuration for the Revenue Model admin page.',
            isActive,
        },
    });

const getPlatformFeeGstSetting = async () =>
    prisma.adminPlatformSetting.findUnique({
        where: { key: revenueSettingKeys.PLATFORM_FEE_GST },
    });

const upsertPlatformFeeGstSetting = async (client, payload) =>
    client.adminPlatformSetting.upsert({
        where: { key: revenueSettingKeys.PLATFORM_FEE_GST },
        create: {
            key: revenueSettingKeys.PLATFORM_FEE_GST,
            group: revenueSettingGroup,
            value: payload,
            description: 'Platform fee and GST configuration for the Revenue Model admin page.',
            isActive: payload.isActive,
        },
        update: {
            group: revenueSettingGroup,
            value: payload,
            description: 'Platform fee and GST configuration for the Revenue Model admin page.',
            isActive: payload.isActive,
        },
    });

export async function getRevenueOverview() {
    try {
        const [commission, commissionGstSetting, platformFeeGstSetting] = await Promise.all([
            prisma.adminCommissionRule.findFirst({ where: { isActive: true } }),
            getCommissionGstSetting(),
            getPlatformFeeGstSetting(),
        ]);

        const resolvedCommission =
            commission ||
            (await prisma.adminCommissionRule.create({
                data: {
                    name: 'Default Commission Rule',
                    commissionPercent: revenueDefaults.commissionRate,
                    isActive: revenueDefaults.isActive,
                },
            }));

        const data = {
            commission: normalizeCommissionRecord(resolvedCommission, commissionGstSetting),
            platformFeeGst: normalizeRevenuePlatformFeeGstRecord(platformFeeGstSetting),
        };

        return returnFormatter(true, revenueModelFetchMessage, data);
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

export async function getCommissionRevenueConfig() {
    try {
        const [commission, commissionGstSetting] = await Promise.all([
            prisma.adminCommissionRule.findFirst({ where: { isActive: true } }),
            getCommissionGstSetting(),
        ]);

        const resolvedCommission =
            commission ||
            (await prisma.adminCommissionRule.create({
                data: {
                    name: 'Default Commission Rule',
                    commissionPercent: revenueDefaults.commissionRate,
                    isActive: revenueDefaults.isActive,
                },
            }));

        return returnFormatter(
            true,
            revenueCommissionFetchMessage,
            normalizeCommissionRecord(resolvedCommission, commissionGstSetting),
        );
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

export async function updateCommissionRevenueConfig(requestData, adminUser = null) {
    try {
        const merchantId = requestData.merchantId || (requestData.user && requestData.user.merchantId);
        if (merchantId) {
            const merchant = await prisma.merchant.findUnique({
                where: { merchantId },
                include: { currentPlan: true }
            });
            if (merchant && merchant.revenueModel === 'SUBSCRIPTION') {
                return returnFormatter(false, 'Commission configuration is not allowed under a subscription-based merchant model.');
            }
        }

        const [existingCommission, existingGstSetting] = await Promise.all([
            prisma.adminCommissionRule.findFirst({ where: { isActive: true } }),
            getCommissionGstSetting(),
        ]);

        const formatted = commissionRevenueFormatter(requestData, {
            commissionRate: existingCommission?.commissionPercent,
            gstOnCommission: existingGstSetting?.value?.gstOnCommission,
            isActive: existingCommission?.isActive,
        });
        const validation = commissionRevenueSchema.safeParse(formatted);

        if (!validation.success) {
            return returnFormatter(false, revenueSettingsValidationFailedMessage, validation.error.flatten());
        }

        const payload = validation.data;

        const result = await prisma.$transaction(async (tx) => {
            const commission = existingCommission
                ? await tx.adminCommissionRule.update({
                      where: { id: existingCommission.id },
                      data: {
                          commissionPercent: payload.commissionRate,
                          isActive: payload.isActive ?? existingCommission.isActive,
                      },
                  })
                : await tx.adminCommissionRule.create({
                      data: {
                          name: 'Default Commission Rule',
                          commissionPercent: payload.commissionRate,
                          isActive: payload.isActive ?? revenueDefaults.isActive,
                      },
                  });

            const gstSetting = await upsertCommissionGstSetting(
                tx,
                payload.gstOnCommission ?? revenueDefaults.commissionGstRate,
                payload.isActive ?? commission.isActive,
            );

            await writeAdminAuditLog(tx, {
                adminUser,
                module: 'PRICING',
                action: existingCommission ? 'UPDATE_REVENUE_COMMISSION' : 'CREATE_REVENUE_COMMISSION',
                entityId: commission.id,
                oldValue: existingCommission,
                newValue: {
                    commission,
                    commissionGst: gstSetting,
                },
            });

            return {
                commission,
                gstSetting,
            };
        });

        return returnFormatter(
            true,
            revenueCommissionUpdateMessage,
            normalizeCommissionRecord(result.commission, result.gstSetting),
        );
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

export async function getPlatformFeeGstRevenueConfig() {
    try {
        const setting = await getPlatformFeeGstSetting();

        return returnFormatter(true, revenuePlatformFeeGstFetchMessage, normalizeRevenuePlatformFeeGstRecord(setting));
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

export async function updatePlatformFeeGstRevenueConfig(requestData, adminUser = null) {
    try {
        const existingSetting = await getPlatformFeeGstSetting();

        const formatted = platformFeeGstRevenueFormatter(requestData, normalizeRevenuePlatformFeeGstRecord(existingSetting));
        const validation = platformFeeGstSchema.safeParse(formatted);

        if (!validation.success) {
            return returnFormatter(false, revenueSettingsValidationFailedMessage, validation.error.flatten());
        }

        const payload = validation.data;

        const setting = await prisma.$transaction(async (tx) => {
            const upserted = await upsertPlatformFeeGstSetting(tx, payload);

            await writeAdminAuditLog(tx, {
                adminUser,
                module: 'PRICING',
                action: 'UPDATE_PLATFORM_FEE_GST',
                entityId: upserted.key,
                oldValue: existingSetting,
                newValue: upserted,
            });

            return upserted;
        });

        return returnFormatter(true, revenuePlatformFeeGstUpdateMessage, normalizeRevenuePlatformFeeGstRecord(setting));
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

export async function getRevenueSettingsByType(type) {
    if (type === 'commission') {
        return getCommissionRevenueConfig();
    }

    if (type === 'platform-fee-gst') {
        return getPlatformFeeGstRevenueConfig();
    }

    return returnFormatter(false, revenueSettingsNotFoundMessage);
}

/**
 * Resolves the active Admin Platform Fee and GST rate.
 * Used across Booking estimation, creation, and settlement.
 */
export async function resolveActivePlatformFeeConfig(client = prisma) {
    try {
        const setting = await client.adminPlatformSetting.findUnique({
            where: { key: revenueSettingKeys.PLATFORM_FEE_GST },
        });

        const normalized = normalizeRevenuePlatformFeeGstRecord(setting);
        if (!normalized.isActive) {
            return {
                platformFee: 0,
                gstOnPlatformFee: 0,
                applyPlatformFeeOnAllRides: false,
                includeGstInFareEstimate: false,
                isActive: false,
            };
        }

        return normalized;
    } catch {
        return {
            platformFee: revenueDefaults.platformFee,
            gstOnPlatformFee: revenueDefaults.platformGstRate,
            applyPlatformFeeOnAllRides: revenueDefaults.applyPlatformFeeOnAllRides,
            includeGstInFareEstimate: revenueDefaults.includeGstInFareEstimate,
            isActive: revenueDefaults.isActive,
        };
    }
}
