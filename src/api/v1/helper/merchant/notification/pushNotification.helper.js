import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import admin, { firebaseMessagingEnabled, ensureFirebaseInitialized } from "../../../config/firebase.js";
import { sendPushNotification } from "../../../services/pushNotification.service.js";
import { buildPagination, parseListQuery } from "../../common/listQuery.helper.js";

// ─── Constants ────────────────────────────────────────────────────────────────

/**
 * Merchant can target:
 *   MERCHANT_STAFF → users with role MERCHANT_STAFF under this merchant
 *   RIDERS         → passengers who have booked with this merchant
 *   DRIVERS        → drivers registered under this merchant
 *   ALL_USERS      → all of the above combined
 */
const VALID_AUDIENCE = new Set(["ALL_USERS", "MERCHANT_STAFF", "RIDERS", "DRIVERS"]);
const VALID_CAMPAIGN_STATUSES = new Set([
    "DRAFT",
    "SCHEDULED",
    "PROCESSING",
    "SENT",
    "FAILED",
    "CANCELLED",
]);
const merchantNotificationMockEnabled =
    process.env.MERCHANT_NOTIFICATION_MOCK_MODE === "true" ||
    (process.env.NODE_ENV !== "production" && !firebaseMessagingEnabled);

// ─── Helpers ──────────────────────────────────────────────────────────────────

const getAudienceLabel = (audienceType) => {
    if (audienceType === "MERCHANT_STAFF") return "staff";
    if (audienceType === "RIDERS") return "riders";
    if (audienceType === "DRIVERS") return "drivers";
    return "all";
};

const normalizeCampaign = (campaign) => {
    const audienceGroup = campaign.targetFilter && typeof campaign.targetFilter === 'object' && campaign.targetFilter.audienceGroup 
        ? campaign.targetFilter.audienceGroup 
        : campaign.audienceType;

    return {
        id: campaign.notificationCampaignId,
        title: campaign.title,
        message: campaign.message,
        audienceType: audienceGroup,
        audienceLabel: getAudienceLabel(audienceGroup),
        channel: campaign.channel,
        status: campaign.status,
        scheduledAt: campaign.scheduledAt,
        sentAt: campaign.sentAt,
        createdAt: campaign.createdAt,
    };
};

// ─── Target Resolvers ─────────────────────────────────────────────────────────

/**
 * Merchant staff → User table with userRole=MERCHANT_STAFF and merchantId match
 * Token source: User.deviceToken
 */
const getMerchantStaffTokens = async (merchantId) => {
    const users = await prisma.user.findMany({
        where: {
            merchantId,
            userRole: "MERCHANT_STAFF",
            isDeleted: false,
            deviceToken: { not: null },
            NOT: {
                userSetting: {
                    is: { pushNotifications: false },
                },
            },
        },
        select: { uid: true, deviceToken: true },
    });
    return users.map((u) => ({ userId: u.uid, token: u.deviceToken, source: "STAFF" }));
};

/**
 * Riders → PassengerProfile where passenger has at least one booking with this merchant
 * Token source: PassengerProfile.fcmToken or User.deviceToken
 */
const getMerchantRiderTokens = async (merchantId) => {
    const passengers = await prisma.passengerProfile.findMany({
        where: {
            bookings: { some: { merchantId } },
            user: {
                is: {
                    NOT: {
                        userSetting: {
                            is: { pushNotifications: false },
                        },
                    },
                },
            },
            OR: [
                { fcmToken: { not: null } },
                { user: { deviceToken: { not: null } } },
            ],
        },
        select: {
            passengerId: true,
            fcmToken: true,
            user: { select: { deviceToken: true } },
        },
    });
    return passengers
        .map((p) => ({
            userId: p.passengerId,
            token: p.fcmToken || p.user?.deviceToken,
            source: "PASSENGER",
        }))
        .filter((p) => p.token);
};

/**
 * Drivers → DriverProfile where merchantId matches
 * Token source: DriverProfile.fcmToken or User.deviceToken
 */
const getMerchantDriverTokens = async (merchantId) => {
    const drivers = await prisma.driverProfile.findMany({
        where: {
            user: {
                is: {
                    merchantId,
                    isDeleted: false,
                    NOT: {
                        userSetting: {
                            is: { pushNotifications: false },
                        },
                    },
                },
            },
            OR: [
                { fcmToken: { not: null } },
                { user: { deviceToken: { not: null } } },
            ],
        },
        select: {
            driverId: true,
            fcmToken: true,
            user: { select: { deviceToken: true } },
        },
    });
    return drivers
        .map((d) => ({
            userId: d.driverId,
            token: d.fcmToken || d.user?.deviceToken,
            source: "DRIVER",
        }))
        .filter((d) => d.token);
};

const getMerchantTargetTokens = async (audienceType, merchantId) => {
    const results = [];

    if (audienceType === "ALL_USERS" || audienceType === "MERCHANT_STAFF") {
        results.push(...(await getMerchantStaffTokens(merchantId)));
    }
    if (audienceType === "ALL_USERS" || audienceType === "RIDERS") {
        results.push(...(await getMerchantRiderTokens(merchantId)));
    }
    if (audienceType === "ALL_USERS" || audienceType === "DRIVERS") {
        results.push(...(await getMerchantDriverTokens(merchantId)));
    }

    return results;
};

// ─── Firebase Dispatcher ──────────────────────────────────────────────────────

const dispatchFirebasePush = async (targets, title, message, extraData = {}) => {
    const isFirebaseReady = typeof ensureFirebaseInitialized === 'function'
        ? await ensureFirebaseInitialized()
        : admin.apps.length > 0;

    if (!isFirebaseReady) {
        console.warn("[MerchantPush] Firebase disabled. Skipping actual push.");
        return { sent: 0, failed: targets.length };
    }

    const sanitizedData = {};
    if (extraData && typeof extraData === 'object') {
        for (const [k, v] of Object.entries(extraData)) {
            if (v !== null && v !== undefined) {
                sanitizedData[k] = typeof v === 'object' ? JSON.stringify(v) : String(v);
            }
        }
    }
    sanitizedData.click_action = sanitizedData.click_action || "FLUTTER_NOTIFICATION_CLICK";

    let sent = 0;
    let failed = 0;

    await Promise.allSettled(
        targets.map(async (t) => {
            try {
                await admin.messaging().send({
                    token: t.token,
                    notification: { title, body: message },
                    data: sanitizedData,
                    android: { priority: "high", notification: { sound: "default" } },
                    apns: { payload: { aps: { sound: "default", badge: 1 } } },
                });
                sent++;
            } catch (err) {
                failed++;
                console.warn(`[MerchantPush] Failed for user ${t.userId}: ${err.message}`);

                // Clean up invalid tokens
                if (err.code === "messaging/registration-token-not-registered") {
                    if (t.source === "PASSENGER") {
                        await prisma.passengerProfile
                            .update({ where: { passengerId: t.userId }, data: { fcmToken: null } })
                            .catch(() => {});
                    } else if (t.source === "DRIVER") {
                        await prisma.driverProfile
                            .update({ where: { driverId: t.userId }, data: { fcmToken: null } })
                            .catch(() => {});
                    } else if (t.source === "STAFF") {
                        await prisma.user
                            .update({ where: { uid: t.userId }, data: { deviceToken: null } })
                            .catch(() => {});
                    }
                }
            }
        })
    );

    return { sent, failed };
};

// ─── Send Now ─────────────────────────────────────────────────────────────────

export async function sendMerchantPushNotification(body, merchantId, userId = null) {
    try {
        const { title, message, audienceType = "ALL_USERS" } = body;

        if (!title || !message) {
            return returnFormatter(false, "Title and message are required.");
        }
        if (!VALID_AUDIENCE.has(audienceType)) {
            return returnFormatter(
                false,
                "Invalid audience. Use ALL_USERS, MERCHANT_STAFF, RIDERS or DRIVERS."
            );
        }
        if (!merchantId) {
            return returnFormatter(false, "Invalid merchant token.");
        }

        const targetUsers = await getMerchantTargetTokens(audienceType, merchantId);

        if (!targetUsers.length) {
            if (merchantNotificationMockEnabled) {
                const campaign = await prisma.adminNotificationCampaign.create({
                    data: {
                        title,
                        message,
                        audienceType: audienceType === "ALL_USERS"
                            ? "ALL_USERS"
                            : audienceType === "RIDERS"
                                ? "RIDERS_ONLY"
                                : audienceType === "DRIVERS"
                                    ? "DRIVERS_ONLY"
                                    : "CUSTOM",
                        channel: "PUSH",
                        status: "SENT",
                        sentAt: new Date(),
                        targetFilter: { merchantId, audienceGroup: audienceType, deliveryMode: "MOCK" },
                        createdBy: userId,
                    },
                });

                return returnFormatter(true, "Push notification sent successfully.", {
                    ...normalizeCampaign(campaign),
                    totalRecipients: 0,
                    sent: 0,
                    failed: 0,
                    deliveryMode: "MOCK",
                });
            }

            return returnFormatter(false, "No users with device tokens found for the selected audience.");
        }

        const dbAudienceType = 
            audienceType === "ALL_USERS" ? "ALL_USERS" :
            audienceType === "RIDERS" ? "RIDERS_ONLY" :
            audienceType === "DRIVERS" ? "DRIVERS_ONLY" : "CUSTOM";

        const campaign = await prisma.adminNotificationCampaign.create({
            data: {
                title,
                message,
                audienceType: dbAudienceType,
                channel: "PUSH",
                status: "PROCESSING",
                targetFilter: { merchantId, audienceGroup: audienceType },
                createdBy: userId,
            },
        });

        const { sent, failed } = await dispatchFirebasePush(targetUsers, title, message, {
            campaignId: campaign.notificationCampaignId,
            source: "MERCHANT_PUSH",
        });

        const updated = await prisma.adminNotificationCampaign.update({
            where: { notificationCampaignId: campaign.notificationCampaignId },
            data: { status: "SENT", sentAt: new Date() },
        });

        return returnFormatter(true, "Push notification sent successfully.", {
            ...normalizeCampaign(updated),
            totalRecipients: targetUsers.length,
            sent,
            failed,
            deliveryMode: "PUSH",
        });
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

// ─── Schedule for Later ───────────────────────────────────────────────────────

export async function scheduleMerchantPushNotification(body, merchantId, userId = null) {
    try {
        const { title, message, audienceType = "ALL_USERS", scheduledAt } = body;

        if (!title || !message) {
            return returnFormatter(false, "Title and message are required.");
        }
        if (!scheduledAt) {
            return returnFormatter(false, "scheduledAt is required for scheduled notifications.");
        }
        if (!VALID_AUDIENCE.has(audienceType)) {
            return returnFormatter(false, "Invalid audience. Use ALL_USERS, MERCHANT_STAFF, RIDERS or DRIVERS.");
        }
        if (!merchantId) {
            return returnFormatter(false, "Invalid merchant token.");
        }

        const scheduleDate = new Date(scheduledAt);
        if (isNaN(scheduleDate.getTime()) || scheduleDate <= new Date()) {
            return returnFormatter(false, "scheduledAt must be a valid future date.");
        }

        const dbAudienceType = 
            audienceType === "ALL_USERS" ? "ALL_USERS" :
            audienceType === "RIDERS" ? "RIDERS_ONLY" :
            audienceType === "DRIVERS" ? "DRIVERS_ONLY" : "CUSTOM";

        const campaign = await prisma.adminNotificationCampaign.create({
            data: {
                title,
                message,
                audienceType: dbAudienceType,
                channel: "PUSH",
                status: "SCHEDULED",
                scheduledAt: scheduleDate,
                targetFilter: { merchantId, audienceGroup: audienceType },
                createdBy: userId,
            },
        });

        return returnFormatter(true, "Notification scheduled successfully.", normalizeCampaign(campaign));
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

// ─── Get All (List View) ──────────────────────────────────────────────────────

export async function getAllMerchantPushNotifications(query = {}, merchantId) {
    try {
        const { page, limit, skip } = parseListQuery(query);
        const search = String(query.search || "").trim();
        const audienceType = String(query.audienceType || "").trim().toUpperCase();
        const status = String(query.status || "").trim().toUpperCase();
        const dateFrom = query.dateFrom ? new Date(query.dateFrom) : null;
        const dateTo = query.dateTo ? new Date(query.dateTo) : null;

        const filters = [
            { channel: "PUSH" },
            {
                targetFilter: {
                    path: ["merchantId"],
                    equals: merchantId,
                },
            },
        ];

        if (search) {
            filters.push({
                OR: [
                    { title: { contains: search, mode: "insensitive" } },
                    { message: { contains: search, mode: "insensitive" } },
                ],
            });
        }

        if (VALID_AUDIENCE.has(audienceType)) {
            filters.push({
                targetFilter: {
                    path: ["audienceGroup"],
                    equals: audienceType,
                },
            });
        }

        if (VALID_CAMPAIGN_STATUSES.has(status)) {
            filters.push({ status });
        }

        if (
            (dateFrom && !Number.isNaN(dateFrom.getTime())) ||
            (dateTo && !Number.isNaN(dateTo.getTime()))
        ) {
            filters.push({
                createdAt: {
                    ...(dateFrom && !Number.isNaN(dateFrom.getTime()) ? { gte: dateFrom } : {}),
                    ...(dateTo && !Number.isNaN(dateTo.getTime()) ? { lte: dateTo } : {}),
                },
            });
        }

        const where = { AND: filters };

        const [total, campaigns] = await Promise.all([
            prisma.adminNotificationCampaign.count({ where }),
            prisma.adminNotificationCampaign.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: "desc" },
            }),
        ]);

        return returnFormatter(true, "Notifications fetched successfully.", {
            items: campaigns.map(normalizeCampaign),
            pagination: buildPagination({ page, limit, total }),
        });
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

// ─── Update Scheduled ────────────────────────────────────────────────────────

export async function updateMerchantPushNotification(id, body = {}, merchantId) {
    try {
        const campaign = await prisma.adminNotificationCampaign.findFirst({
            where: {
                notificationCampaignId: id,
                targetFilter: { path: ["merchantId"], equals: merchantId },
            },
        });

        if (!campaign) return returnFormatter(false, "Notification not found.");
        if (campaign.status !== "SCHEDULED") {
            return returnFormatter(false, "Only scheduled notifications can be updated.");
        }

        const updateData = {};

        if (body.title !== undefined) {
            const title = String(body.title || "").trim();
            if (!title) return returnFormatter(false, "Title cannot be empty.");
            updateData.title = title;
        }

        if (body.message !== undefined) {
            const message = String(body.message || "").trim();
            if (!message) return returnFormatter(false, "Message cannot be empty.");
            updateData.message = message;
        }

        if (body.audienceType !== undefined) {
            const audienceType = String(body.audienceType || "").trim().toUpperCase();
            if (!VALID_AUDIENCE.has(audienceType)) {
                return returnFormatter(false, "Invalid audience. Use ALL_USERS, MERCHANT_STAFF, RIDERS or DRIVERS.");
            }

            updateData.audienceType = audienceType === "ALL_USERS"
                ? "ALL_USERS"
                : audienceType === "RIDERS"
                    ? "RIDERS_ONLY"
                    : audienceType === "DRIVERS"
                        ? "DRIVERS_ONLY"
                        : "CUSTOM";
            updateData.targetFilter = {
                ...(campaign.targetFilter && typeof campaign.targetFilter === "object" ? campaign.targetFilter : {}),
                merchantId,
                audienceGroup: audienceType,
            };
        }

        if (body.scheduledAt !== undefined) {
            const scheduledAt = new Date(body.scheduledAt);
            if (Number.isNaN(scheduledAt.getTime()) || scheduledAt <= new Date()) {
                return returnFormatter(false, "scheduledAt must be a valid future date.");
            }
            updateData.scheduledAt = scheduledAt;
        }

        if (!Object.keys(updateData).length) {
            return returnFormatter(false, "No changes provided.");
        }

        const updatedCampaign = await prisma.adminNotificationCampaign.update({
            where: { notificationCampaignId: campaign.notificationCampaignId },
            data: updateData,
        });

        return returnFormatter(true, "Notification updated successfully.", normalizeCampaign(updatedCampaign));
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

// ─── Delete Scheduled ─────────────────────────────────────────────────────────

export async function deleteMerchantPushNotification(id, merchantId) {
    try {
        const campaign = await prisma.adminNotificationCampaign.findFirst({
            where: {
                notificationCampaignId: id,
                targetFilter: { path: ["merchantId"], equals: merchantId },
            },
        });

        if (!campaign) return returnFormatter(false, "Notification not found.");
        if (campaign.status !== "SCHEDULED") {
            return returnFormatter(false, "Only scheduled notifications can be deleted.");
        }

        await prisma.adminNotificationCampaign.delete({
            where: { notificationCampaignId: id },
        });

        return returnFormatter(true, "Scheduled notification deleted.");
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}
