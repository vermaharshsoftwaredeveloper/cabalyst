import prisma from '../../config/db.js';
import { normalizeRBACRole } from '../../constants/rbac.constant.js';

const SINGLE_SESSION_ROLES = new Set([
    'PASSENGER',
    'DRIVER',
    'MERCHANT_ADMIN',
    'MERCHANT_STAFF',
]);
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const getTokenExpiresAt = () => new Date(Date.now() + TOKEN_TTL_MS);

export const isSingleSessionRole = (role) =>
    SINGLE_SESSION_ROLES.has(normalizeRBACRole(role));

export const buildSessionMetadata = (req, body = {}) => ({
    deviceId: body.deviceId || body.device_id || null,
    deviceName: body.deviceName || body.device_name || null,
    platform: body.platform || null,
    fcmToken: body.fcmToken || body.fcm_token || null,
    ipAddress:
        req?.headers?.['x-forwarded-for']?.split(',')[0]?.trim() ||
        req?.connection?.remoteAddress ||
        req?.socket?.remoteAddress ||
        req?.ip ||
        null,
    userAgent: req?.headers?.['user-agent'] || null,
});

export const issueAppSession = async (user, metadata = {}) => {
    const role = normalizeRBACRole(user?.userRole);
    const expiresAt = getTokenExpiresAt();
    let oldSessionIds = [];

    const session = await prisma.$transaction(async (tx) => {
        if (isSingleSessionRole(role)) {
            const activeSessions = await tx.userSession.findMany({
                where: {
                    userId: user.uid,
                    status: 'ACTIVE',
                },
                select: {
                    id: true,
                },
            });

            oldSessionIds = activeSessions.map((item) => item.id);
        }

        const nextSession = await tx.userSession.create({
            data: {
                userId: user.uid,
                role,
                merchantId: user.merchantId || null,
                deviceId: metadata.deviceId || null,
                deviceName: metadata.deviceName || null,
                platform: metadata.platform || null,
                fcmToken: metadata.fcmToken || null,
                ipAddress: metadata.ipAddress || null,
                userAgent: metadata.userAgent || null,
                expiresAt,
                lastSeenAt: new Date(),
            },
        });

        if (isSingleSessionRole(role)) {
            await tx.userSession.updateMany({
                where: {
                    userId: user.uid,
                    status: 'ACTIVE',
                    id: {
                        not: nextSession.id,
                    },
                },
                data: {
                    status: 'REPLACED',
                    replacedBySessionId: nextSession.id,
                    revokedAt: new Date(),
                },
            });

            await tx.user.update({
                where: {
                    uid: user.uid,
                },
                data: {
                    activeSessionId: nextSession.id,
                },
            });
        }

        return nextSession;
    });

    return {
        session,
        replacedSessionIds: oldSessionIds.filter((sessionId) => sessionId !== session.id),
    };
};

export const signOutAppSession = async (payload) => {
    const sessionId = payload?.sid;
    const userId = payload?.uid;

    if (!sessionId || !userId) {
        return;
    }

    await prisma.$transaction(async (tx) => {
        await tx.userSession.updateMany({
            where: {
                id: sessionId,
                userId,
                status: 'ACTIVE',
            },
            data: {
                status: 'SIGNED_OUT',
                revokedAt: new Date(),
            },
        });

        const user = await tx.user.findUnique({
            where: {
                uid: userId,
            },
            select: {
                activeSessionId: true,
                userRole: true,
            },
        });

        if (isSingleSessionRole(user?.userRole) && user?.activeSessionId === sessionId) {
            await tx.user.update({
                where: {
                    uid: userId,
                },
                data: {
                    activeSessionId: null,
                },
            });
        }
    });
};

export const validateSingleSession = async (payload, user = null) => {
    const role = normalizeRBACRole(user?.userRole || payload?.role);

    if (!isSingleSessionRole(role)) {
        return {
            ok: true,
        };
    }

    if (!payload?.sid) {
        return {
            ok: false,
            message: 'Session id missing from token',
        };
    }

    const sessionUser = user || await prisma.user.findUnique({
        where: {
            uid: payload.uid,
        },
        select: {
            uid: true,
            activeSessionId: true,
            userRole: true,
        },
    });

    if (!sessionUser || sessionUser.activeSessionId !== payload.sid) {
        return {
            ok: false,
            message: 'Session expired because your account was logged in on another device.',
        };
    }

    const session = await prisma.userSession.findUnique({
        where: {
            id: payload.sid,
        },
    });

    if (!session || session.userId !== payload.uid || session.status !== 'ACTIVE') {
        return {
            ok: false,
            message: 'Session expired because your account was logged in on another device.',
        };
    }

    if (session.expiresAt <= new Date()) {
        await prisma.userSession.updateMany({
            where: {
                id: session.id,
                status: 'ACTIVE',
            },
            data: {
                status: 'EXPIRED',
                revokedAt: new Date(),
            },
        });

        return {
            ok: false,
            message: 'Session expired',
        };
    }

    const shouldRefreshLastSeen =
        !session.lastSeenAt ||
        session.lastSeenAt.getTime() < Date.now() - (5 * 60 * 1000);

    if (shouldRefreshLastSeen) {
        await prisma.userSession.update({
            where: {
                id: session.id,
            },
            data: {
                lastSeenAt: new Date(),
            },
        });
    }

    return {
        ok: true,
        session,
    };
};
