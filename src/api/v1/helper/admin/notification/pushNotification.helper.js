import prisma from "../../../config/db.js";
import { Prisma } from "@prisma/client";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import admin, { firebaseMessagingEnabled, ensureFirebaseInitialized } from "../../../config/firebase.js";
import { buildPagination, parseListQuery } from "../../common/listQuery.helper.js";
import { writeAdminAuditLog } from "../audit/adminAudit.helper.js";

// ─── Constants ────────────────────────────────────────────────────────────────

// Admin can target: their own staff/admins OR all merchants
const VALID_AUDIENCE = new Set(["ADMIN_STAFF", "MERCHANTS"]);

// Role groups
const ADMIN_STAFF_ROLES = ["ADMIN", "STAFF", "SUPER_ADMIN"];
const MERCHANT_ROLES = ["MERCHANT_OWNER", "MERCHANT_ADMIN"];
const VALID_TYPES = new Set(["BILLING", "PAYMENT", "SYSTEM"]);
const VALID_STATUSES = new Set(["DRAFT", "SCHEDULED", "PROCESSING", "SENT", "FAILED", "CANCELLED"]);

// Base filter for Admin campaigns: excludes any campaign scoped to a merchant
const ADMIN_CAMPAIGN_SCOPE = {
    channel: "PUSH",
    NOT: {
        targetFilter: {
            path: ["merchantId"],
            not: Prisma.AnyNull,
        },
    },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const getAudienceLabel = (audienceType) => {
    if (audienceType === "ADMIN_STAFF") return "staff";
    if (audienceType === "MERCHANTS") return "merchants";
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
        type: campaign.type ? (campaign.type.charAt(0).toUpperCase() + campaign.type.slice(1).toLowerCase()) : "System",
        scheduledAt: campaign.scheduledAt,
        sentAt: campaign.sentAt,
        createdAt: campaign.createdAt,
    };
};

/**
 * Admin notification targets:
 *   ADMIN_STAFF → users with role ADMIN, STAFF, SUPER_ADMIN
 *   MERCHANTS   → users with role MERCHANT_OWNER, MERCHANT_ADMIN
 *
 * Token source: User.deviceToken (not FCM profile token)
 */
const getAdminTargetTokens = async (audienceType) => {
    const roles =
        audienceType === "ADMIN_STAFF" ? ADMIN_STAFF_ROLES : MERCHANT_ROLES;

    const users = await prisma.user.findMany({
        where: {
            userRole: { in: roles },
            isDeleted: false,
            deviceToken: { not: null },
            NOT: {
                userSetting: {
                    is: { pushNotifications: false },
                },
            },
        },
        select: { uid: true, deviceToken: true, userRole: true },
    });

    return users.filter((u) => u.deviceToken);
};

/**
 * Send Firebase push to a list of { uid, deviceToken, userRole } objects.
 * Each token is sent individually so one bad token doesn't block others.
 */
const dispatchFirebasePush = async (users, title, message, extraData = {}) => {
    const isFirebaseReady = typeof ensureFirebaseInitialized === 'function'
        ? await ensureFirebaseInitialized()
        : admin.apps.length > 0;

    if (!isFirebaseReady) {
        console.warn("[AdminPush] Firebase disabled. Skipping actual push.");
        return { sent: 0, failed: users.length };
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
        users.map(async (u) => {
            try {
                await admin.messaging().send({
                    token: u.deviceToken,
                    notification: { title, body: message },
                    data: sanitizedData,
                    android: { priority: "high", notification: { sound: "default" } },
                    apns: { payload: { aps: { sound: "default", badge: 1 } } },
                });
                sent++;
            } catch (err) {
                failed++;
                console.warn(`[AdminPush] Failed for user ${u.uid}: ${err.message}`);

                // Clean up invalid token
                if (err.code === "messaging/registration-token-not-registered") {
                    await prisma.user
                        .update({ where: { uid: u.uid }, data: { deviceToken: null } })
                        .catch(() => {});
                }
            }
        })
    );

    return { sent, failed };
};

// ─── Send Now ─────────────────────────────────────────────────────────────────

export async function sendAdminPushNotification(body, adminUserId = null) {
    try {
        const { title, message, audienceType = "ADMIN_STAFF", type = "SYSTEM" } = body;

        if (!title || !message) {
            return returnFormatter(false, "Title and message are required.");
        }
        if (!VALID_AUDIENCE.has(audienceType)) {
            return returnFormatter(
                false,
                "Invalid audience. Use ADMIN_STAFF or MERCHANTS."
            );
        }

        const targetUsers = await getAdminTargetTokens(audienceType);

        if (!targetUsers.length) {
            return returnFormatter(false, "No users with device tokens found for the selected audience.");
        }

        let campaignType = "SYSTEM";
        if (type && VALID_TYPES.has(type.toUpperCase())) {
            campaignType = type.toUpperCase();
        }

        const campaign = await prisma.adminNotificationCampaign.create({
            data: {
                title,
                message,
                audienceType: "CUSTOM",
                targetFilter: { audienceGroup: audienceType, merchantId: null, scope: "ADMIN" },
                channel: "PUSH",
                status: "PROCESSING",
                type: campaignType,
                createdBy: adminUserId,
            },
        });

        const { sent, failed } = await dispatchFirebasePush(targetUsers, title, message, {
            campaignId: campaign.notificationCampaignId,
            source: "ADMIN_PUSH",
        });

        const updated = await prisma.adminNotificationCampaign.update({
            where: { notificationCampaignId: campaign.notificationCampaignId },
            data: { status: "SENT", sentAt: new Date() },
        });

        await writeAdminAuditLog(prisma, {
            adminUser: adminUserId,
            module: "NOTIFICATIONS",
            action: "SEND_PUSH_NOTIFICATION",
            entityId: updated.notificationCampaignId,
            oldValue: null,
            newValue: updated,
            description: `Sent push notification: "${updated.title}" to ${audienceType}`
        });

        return returnFormatter(true, "Push notification sent successfully.", {
            ...normalizeCampaign(updated),
            totalRecipients: targetUsers.length,
            sent,
            failed,
        });
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

// ─── Schedule for Later ───────────────────────────────────────────────────────

export async function scheduleAdminPushNotification(body, adminUserId = null) {
    try {
        const { title, message, audienceType = "ADMIN_STAFF", scheduledAt, type = "SYSTEM" } = body;

        if (!title || !message) {
            return returnFormatter(false, "Title and message are required.");
        }
        if (!scheduledAt) {
            return returnFormatter(false, "scheduledAt is required for scheduled notifications.");
        }
        if (!VALID_AUDIENCE.has(audienceType)) {
            return returnFormatter(false, "Invalid audience. Use ADMIN_STAFF or MERCHANTS.");
        }

        const scheduleDate = new Date(scheduledAt);
        if (isNaN(scheduleDate.getTime()) || scheduleDate <= new Date()) {
            return returnFormatter(false, "scheduledAt must be a valid future date.");
        }

        let campaignType = "SYSTEM";
        if (type && VALID_TYPES.has(type.toUpperCase())) {
            campaignType = type.toUpperCase();
        }

        const campaign = await prisma.adminNotificationCampaign.create({
            data: {
                title,
                message,
                audienceType: "CUSTOM",
                targetFilter: { audienceGroup: audienceType, merchantId: null, scope: "ADMIN" },
                channel: "PUSH",
                status: "SCHEDULED",
                type: campaignType,
                scheduledAt: scheduleDate,
                createdBy: adminUserId,
            },
        });

        await writeAdminAuditLog(prisma, {
            adminUser: adminUserId,
            module: "NOTIFICATIONS",
            action: "SCHEDULE_PUSH_NOTIFICATION",
            entityId: campaign.notificationCampaignId,
            oldValue: null,
            newValue: campaign,
            description: `Scheduled push notification: "${campaign.title}" to ${audienceType} for ${scheduledAt}`
        });

        return returnFormatter(true, "Notification scheduled successfully.", normalizeCampaign(campaign));
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

// ─── Get All (List View) ──────────────────────────────────────────────────────

export async function getAllAdminPushNotifications(query = {}, adminUserId = null) {
    try {
        const { page, limit, skip } = parseListQuery(query);

        // Search filter
        let searchFilter = {};
        if (query.search) {
            searchFilter = {
                OR: [
                    { title: { contains: query.search, mode: "insensitive" } },
                    { message: { contains: query.search, mode: "insensitive" } }
                ]
            };
        }

        // Date range filter
        let dateFilter = {};
        if (query.dateFrom || query.dateTo) {
            const start = query.dateFrom ? new Date(query.dateFrom) : undefined;
            const end = query.dateTo ? new Date(query.dateTo) : undefined;
            if (start || end) {
                dateFilter = {
                    createdAt: {
                        ...(start ? { gte: start } : {}),
                        ...(end ? { lte: end } : {}),
                    }
                };
            }
        }

        // Type filter
        let typeFilter = {};
        if (query.type && query.type.toUpperCase() !== "ALL" && query.type.toUpperCase() !== "ALL_TYPES") {
            typeFilter = {
                type: { equals: query.type.toUpperCase() }
            };
        }

        // Status filter
        let statusFilter = {};
        if (query.status && query.status.toUpperCase() !== "ALL") {
            const statusUpper = query.status.toUpperCase();
            if (VALID_STATUSES.has(statusUpper)) {
                statusFilter = {
                    status: statusUpper
                };
            }
        }

        const whereClause = {
            ...ADMIN_CAMPAIGN_SCOPE,
            ...searchFilter,
            ...dateFilter,
            ...typeFilter,
            ...statusFilter
        };

        const now = new Date();
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
        const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

        const [total, campaigns, sentThisMonth, scheduled, failed] = await Promise.all([
            prisma.adminNotificationCampaign.count({ where: whereClause }),
            prisma.adminNotificationCampaign.findMany({
                where: whereClause,
                skip,
                take: limit,
                orderBy: { createdAt: "desc" },
            }),
            prisma.adminNotificationCampaign.count({
                where: {
                    ...ADMIN_CAMPAIGN_SCOPE,
                    status: "SENT",
                    sentAt: {
                        gte: startOfMonth,
                        lte: endOfMonth
                    }
                }
            }),
            prisma.adminNotificationCampaign.count({
                where: {
                    ...ADMIN_CAMPAIGN_SCOPE,
                    status: "SCHEDULED"
                }
            }),
            prisma.adminNotificationCampaign.count({
                where: {
                    ...ADMIN_CAMPAIGN_SCOPE,
                    status: "FAILED"
                }
            }),
        ]);

        if (adminUserId) {
            await writeAdminAuditLog(prisma, {
                adminUser: adminUserId,
                module: "NOTIFICATIONS",
                action: "LIST_PUSH_NOTIFICATIONS",
                newValue: query,
                description: "Listed push notification campaigns"
            });
        }

        return returnFormatter(true, "Notifications fetched successfully.", {
            overview: {
                sentThisMonth,
                scheduled,
                failed
            },
            items: campaigns.map(normalizeCampaign),
            pagination: buildPagination({ page, limit, total }),
        });
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

// ─── Delete Scheduled ─────────────────────────────────────────────────────────

export async function deleteAdminPushNotification(id, adminUserId = null) {
    try {
        const campaign = await prisma.adminNotificationCampaign.findFirst({
            where: {
                notificationCampaignId: id,
                ...ADMIN_CAMPAIGN_SCOPE,
            },
        });

        if (!campaign) return returnFormatter(false, "Notification not found.");
        if (campaign.status !== "SCHEDULED") {
            return returnFormatter(false, "Only scheduled notifications can be deleted.");
        }

        await prisma.adminNotificationCampaign.delete({
            where: { notificationCampaignId: id },
        });

        await writeAdminAuditLog(prisma, {
            adminUser: adminUserId,
            module: "NOTIFICATIONS",
            action: "DELETE_PUSH_NOTIFICATION",
            entityId: campaign.notificationCampaignId,
            oldValue: campaign,
            newValue: null,
            description: `Deleted scheduled push notification: "${campaign.title}"`
        });

        return returnFormatter(true, "Scheduled notification deleted.");
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

// ─── Update Scheduled ─────────────────────────────────────────────────────────

export async function updateAdminPushNotification(id, body, adminUserId = null) {
    try {
        const { title, message, audienceType, scheduledAt, type } = body;

        const campaign = await prisma.adminNotificationCampaign.findFirst({
            where: {
                notificationCampaignId: id,
                ...ADMIN_CAMPAIGN_SCOPE,
            },
        });

        if (!campaign) return returnFormatter(false, "Notification not found.");
        if (campaign.status !== "SCHEDULED") {
            return returnFormatter(false, "Only scheduled notifications can be updated.");
        }

        const updateData = {};

        if (title !== undefined) {
            if (!String(title || '').trim()) return returnFormatter(false, "Title cannot be empty.");
            updateData.title = String(title).trim();
        }

        if (message !== undefined) {
            if (!String(message || '').trim()) return returnFormatter(false, "Message cannot be empty.");
            updateData.message = String(message).trim();
        }

        if (audienceType !== undefined) {
            if (!VALID_AUDIENCE.has(audienceType)) {
                return returnFormatter(false, "Invalid audience. Use ADMIN_STAFF or MERCHANTS.");
            }
            updateData.targetFilter = { audienceGroup: audienceType, merchantId: null, scope: "ADMIN" };
        }

        if (scheduledAt !== undefined) {
            const scheduleDate = new Date(scheduledAt);
            if (isNaN(scheduleDate.getTime()) || scheduleDate <= new Date()) {
                return returnFormatter(false, "scheduledAt must be a valid future date.");
            }
            updateData.scheduledAt = scheduleDate;
        }

        if (type !== undefined) {
            if (VALID_TYPES.has(type.toUpperCase())) {
                updateData.type = type.toUpperCase();
            } else {
                return returnFormatter(false, "Invalid type. Use SYSTEM, BILLING, or PAYMENT.");
            }
        }

        updateData.createdBy = adminUserId;

        const updatedCampaign = await prisma.adminNotificationCampaign.update({
            where: { notificationCampaignId: id },
            data: updateData,
        });

        await writeAdminAuditLog(prisma, {
            adminUser: adminUserId,
            module: "NOTIFICATIONS",
            action: "UPDATE_PUSH_NOTIFICATION",
            entityId: updatedCampaign.notificationCampaignId,
            oldValue: campaign,
            newValue: updatedCampaign,
            description: `Updated scheduled push notification: "${updatedCampaign.title}"`
        });

        return returnFormatter(true, "Notification updated successfully.", normalizeCampaign(updatedCampaign));
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}
