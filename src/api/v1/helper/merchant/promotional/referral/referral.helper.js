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
    isValidReferralType,
    referralSettingsUpdateFormatter,
    referralUsageListFormatter
} from "../../../../formatters/merchant/promotional/referral/referral.formatter.js";
import {
    invalidReferralTypeMessage,
    referralBonusAmountInvalidMessage,
    referralConfigNotFoundMessage,
    referralMaxPerUserInvalidMessage,
    referralMinRidesInvalidMessage,
    referralSettingsFetchSuccessMessage,
    referralSettingsUpdateSuccessMessage,
    referralUsageFetchSuccessMessage
} from "../../../../constants/adminMessage.constant.js";
import {
    getReferralUsageHistory,
} from "../../../common/referral/referral.helper.js";

const defaultReferralConfigs = [
    {
        referralType: "RIDER",
        referrerBonusCoins: 0,
        refereeBonusCoins: 0,
        minRidesForActivation: 1,
        maxReferralsPerUser: 5,
        isEnabled: true
    },
    {
        referralType: "DRIVER",
        referrerBonusCoins: 0,
        refereeBonusCoins: 0,
        minRidesForActivation: 5,
        maxReferralsPerUser: 5,
        isEnabled: true
    }
];

const formatConfig = (config) => ({
    id: config.id,
    referralType: config.referralType,
    referrerBonusCoins: Number(config.referrerBonusCoins || 0),
    refereeBonusCoins: Number(config.refereeBonusCoins || 0),
    referrerBonusAmount: Number(config.referrerBonusCoins || 0),
    refereeBonusAmount: Number(config.refereeBonusCoins || 0),
    minRidesForActivation: config.minRidesForActivation,
    maxReferralsPerUser: config.maxReferralsPerUser,
    isEnabled: config.isEnabled,
    createdAt: config.createdAt,
    updatedAt: config.updatedAt
});

const formatSettingsResponse = (items) => {
    const rider = items.find((item) => item.referralType === "RIDER");
    const driver = items.find((item) => item.referralType === "DRIVER");

    return {
        rider: rider ? formatConfig(rider) : null,
        driver: driver ? formatConfig(driver) : null
    };
};

const ensureReferralConfigs = async (merchantId = null) => {
    if (!merchantId) return;

    await Promise.all(
        defaultReferralConfigs.map((config) =>
            prisma.adminReferralConfig.upsert({
                where: {
                    merchantId_referralType: {
                        merchantId,
                        referralType: config.referralType
                    }
                },
                update: {},
                create: {
                    merchantId,
                    ...config
                }
            })
        )
    );
};

const validateConfigSection = (payload) => {
    if (payload.referrerBonusCoins !== undefined && (!Number.isInteger(payload.referrerBonusCoins) || payload.referrerBonusCoins < 0)) {
        return returnFormatter(false, referralBonusAmountInvalidMessage);
    }
    if (payload.refereeBonusCoins !== undefined && (!Number.isInteger(payload.refereeBonusCoins) || payload.refereeBonusCoins < 0)) {
        return returnFormatter(false, referralBonusAmountInvalidMessage);
    }
    if (
        payload.minRidesForActivation !== undefined &&
        (!Number.isInteger(payload.minRidesForActivation) || payload.minRidesForActivation < 1)
    ) {
        return returnFormatter(false, referralMinRidesInvalidMessage);
    }
    if (
        payload.maxReferralsPerUser !== undefined &&
        payload.maxReferralsPerUser !== null &&
        (!Number.isInteger(payload.maxReferralsPerUser) || payload.maxReferralsPerUser < 1)
    ) {
        return returnFormatter(false, referralMaxPerUserInvalidMessage);
    }

    return returnFormatter(true, "", payload);
};

const getConfigWhere = (merchantId, type) => ({
    merchantId_referralType: {
        merchantId,
        referralType: type
    }
});

export const getReferralSettingsHelper = async (merchantId = null) => {
    await ensureReferralConfigs(merchantId);

    if (!merchantId) {
        return returnFormatter(false, referralConfigNotFoundMessage);
    }

    const items = await prisma.adminReferralConfig.findMany({
        where: { merchantId },
        orderBy: {
            referralType: "asc"
        }
    });

    return returnFormatter(true, referralSettingsFetchSuccessMessage, formatSettingsResponse(items));
};

export const updateReferralSettingsHelper = async (body, adminUser = null, merchantId = null) => {
    await ensureReferralConfigs(merchantId);
    if (!merchantId) return returnFormatter(false, referralConfigNotFoundMessage);

    const payload = referralSettingsUpdateFormatter(body);

    const updates = [];

    if (payload.rider) {
        const validation = validateConfigSection(payload.rider);
        if (!validation.status) return validation;
        updates.push(
            prisma.adminReferralConfig.update({
                where: getConfigWhere(merchantId, "RIDER"),
                data: validation.data
            })
        );
    }

    if (payload.driver) {
        const validation = validateConfigSection(payload.driver);
        if (!validation.status) return validation;
        updates.push(
            prisma.adminReferralConfig.update({
                where: getConfigWhere(merchantId, "DRIVER"),
                data: validation.data
            })
        );
    }

    if (!updates.length) {
        return returnFormatter(false, referralConfigNotFoundMessage);
    }

    await Promise.all(updates);
    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "PROMOTIONS",
        action: "UPDATE_REFERRAL_SETTINGS",
        entityId: "REFERRAL_SETTINGS",
        oldValue: null,
        newValue: {
            rider: payload.rider || null,
            driver: payload.driver || null
        }
    });
    return getReferralSettingsHelper(merchantId).then((result) =>
        returnFormatter(true, referralSettingsUpdateSuccessMessage, result.data)
    );
};

export const getReferralUsageHistoryHelper = async (query, merchantId = null) => {
    await ensureReferralConfigs(merchantId);
    const payload = referralUsageListFormatter(query);

    if (payload.type) {
        if (!isValidReferralType(payload.type)) {
            return returnFormatter(false, invalidReferralTypeMessage);
        }
    }

    const scopedQuery = { ...payload, merchantId };
    const result = await getReferralUsageHistory(scopedQuery);
    return returnFormatter(result.status, referralUsageFetchSuccessMessage, result.data);
};
