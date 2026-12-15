import prisma from "../../../../config/db.js";
import { returnFormatter } from "../../../../formatters/common.formatter.js";
import { writeMerchantAuditLog } from "../../audit/merchantAudit.helper.js";

const writeAdminAuditLog = async (tx, payload = {}) => {
    const adminUser = payload.adminUser;
    const performedBy = typeof adminUser === 'string' ? adminUser : adminUser?.uid || null;
    let merchantId = adminUser?.merchantId || null;

    if (!merchantId && performedBy) {
        const dbUser = await prisma.user.findUnique({
            where: { uid: performedBy },
            select: { merchantId: true }
        });
        merchantId = dbUser?.merchantId || null;
    }

    return writeMerchantAuditLog(tx, {
        merchantId,
        action: payload.action,
        entityId: payload.entityId,
        oldValue: payload.oldValue,
        newValue: payload.newValue,
        performedBy,
    });
};
import {
    rewardSettingsFetchSuccessMessage,
    rewardHistoryFetchSuccessMessage,
    rewardSettingsInvalidCoinsPerRupeeMessage,
    rewardSettingsInvalidMaxCoinsPerApplyMessage,
    rewardSettingsInvalidMaxCoinsPerDayMessage,
    rewardSettingsInvalidMaxDiscountPercentMessage,
    rewardSettingsUpdateSuccessMessage,
} from "../../../../constants/adminMessage.constant.js";
import {
    getRewardSettings,
    getRewardTransactionHistory,
} from "../../../common/reward/reward.helper.js";

const normalizeInteger = (value) => {
    if (value === undefined || value === null || value === "") return undefined;

    const parsed = Number(value);
    return Number.isInteger(parsed) ? parsed : Number.NaN;
};

const normalizeDecimal = (value) => {
    if (value === undefined || value === null || value === "") return undefined;

    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
};

const formatRewardSettings = (settings) => ({
    id: settings.id,
    coinsPerRupee: Number(settings.coinsPerRupee || 0),
    maxCoinsPerApply: Number(settings.maxCoinsPerApply || 0),
    maxCoinsPerDay: settings.maxCoinsPerDay === null ? null : Number(settings.maxCoinsPerDay),
    maxDiscountPercentPerApply: settings.maxDiscountPercentPerApply === null
        ? null
        : Number(settings.maxDiscountPercentPerApply),
    isRedemptionEnabled: Boolean(settings.isRedemptionEnabled),
    createdAt: settings.createdAt,
    updatedAt: settings.updatedAt,
});

const validateRewardSettingsPayload = (body) => {
    const payload = {
        coinsPerRupee: normalizeInteger(body?.coinsPerRupee),
        maxCoinsPerApply: normalizeInteger(body?.maxCoinsPerApply),
        maxCoinsPerDay: body?.maxCoinsPerDay === null ? null : normalizeInteger(body?.maxCoinsPerDay),
        maxDiscountPercentPerApply: body?.maxDiscountPercentPerApply === null
            ? null
            : normalizeDecimal(body?.maxDiscountPercentPerApply),
        isRedemptionEnabled: body?.isRedemptionEnabled,
    };

    if (payload.coinsPerRupee !== undefined && (!Number.isInteger(payload.coinsPerRupee) || payload.coinsPerRupee < 1)) {
        return returnFormatter(false, rewardSettingsInvalidCoinsPerRupeeMessage);
    }

    if (payload.maxCoinsPerApply !== undefined && (!Number.isInteger(payload.maxCoinsPerApply) || payload.maxCoinsPerApply < 0)) {
        return returnFormatter(false, rewardSettingsInvalidMaxCoinsPerApplyMessage);
    }

    if (
        payload.maxCoinsPerDay !== undefined &&
        payload.maxCoinsPerDay !== null &&
        (!Number.isInteger(payload.maxCoinsPerDay) || payload.maxCoinsPerDay < 1)
    ) {
        return returnFormatter(false, rewardSettingsInvalidMaxCoinsPerDayMessage);
    }

    if (
        payload.maxDiscountPercentPerApply !== undefined &&
        payload.maxDiscountPercentPerApply !== null &&
        (
            !Number.isFinite(payload.maxDiscountPercentPerApply) ||
            payload.maxDiscountPercentPerApply < 0 ||
            payload.maxDiscountPercentPerApply > 100
        )
    ) {
        return returnFormatter(false, rewardSettingsInvalidMaxDiscountPercentMessage);
    }

    if (payload.isRedemptionEnabled !== undefined) {
        payload.isRedemptionEnabled = Boolean(payload.isRedemptionEnabled);
    }

    return returnFormatter(true, "", payload);
};

export const getRewardSettingsHelper = async (merchantId = null) => {
    const settings = await getRewardSettings(merchantId);
    if (!settings) {
        return returnFormatter(false, "Invalid merchant token.");
    }
    return returnFormatter(true, rewardSettingsFetchSuccessMessage, formatRewardSettings(settings));
};

export const updateRewardSettingsHelper = async (body, adminUser = null, merchantId = null) => {
    if (!merchantId) {
        return returnFormatter(false, "Invalid merchant token.");
    }

    const validation = validateRewardSettingsPayload(body);

    if (!validation.status) {
        return validation;
    }

    const data = Object.fromEntries(
        Object.entries(validation.data).filter(([, value]) => value !== undefined),
    );

    await getRewardSettings(merchantId);

    const settings = await prisma.rewardSetting.update({
        where: { merchantId },
        data,
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "PROMOTIONS",
        action: "UPDATE_REWARD_SETTINGS",
        entityId: settings.id,
        oldValue: null,
        newValue: settings,
    });

    return returnFormatter(true, rewardSettingsUpdateSuccessMessage, formatRewardSettings(settings));
};

export const getRewardHistoryHelper = async (query = {}) => {
    const history = await getRewardTransactionHistory({
        userId: query?.userId?.trim() || undefined,
        ownerType: query?.ownerType?.trim() || undefined,
        userRole: query?.userRole?.trim() || undefined,
        page: query?.page,
        limit: query?.limit,
        sourceType: query?.sourceType?.trim() || undefined,
        transactionType: query?.type?.trim() || query?.transactionType?.trim() || undefined,
        bookingId: query?.bookingId?.trim() || undefined,
        search: query?.search?.trim() || undefined,
        fromDate: query?.fromDate?.trim() || query?.dateFrom?.trim() || undefined,
        toDate: query?.toDate?.trim() || query?.dateTo?.trim() || undefined,
        coinsMin: query?.coinsMin?.trim() || query?.minCoins?.trim() || undefined,
        coinsMax: query?.coinsMax?.trim() || query?.maxCoins?.trim() || undefined,
    });

    return returnFormatter(true, rewardHistoryFetchSuccessMessage, history);
};
