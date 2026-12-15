

import prisma from '../config/db.js';
import responseHelper from '../helper/response.helper.js';
import { verifyAppToken, isAppTokenRevoked } from '../utils/jwt.js';
import { buildAuthContext, isActiveAccount } from '../helper/rbac/rbac.helper.js';
import { validateSingleSession } from '../helper/auth/session.helper.js';
import { daysLeftForDeletionFormatter } from '../formatters/user/userProfile/profile.formatter.js';

const enforceAccountDeletionLockout = (req, res, user) => {
    if (!user?.isDeleted) {
        return false;
    }

    const daysRemaining = daysLeftForDeletionFormatter(user);
    const targetUrl = String(req.originalUrl || req.url || '').toLowerCase();

    // Passenger and Driver profile APIs remain active during 30-day grace period, blocks only after 30 days have elapsed (daysRemaining === 0)
    const isProfileAllowedWithinGrace =
        req.method === 'GET' &&
        (targetUrl.includes('/passenger/profile') || targetUrl.endsWith('/profile') || targetUrl.includes('/driver/me')) &&
        daysRemaining > 0;

    // User settings API (GET, PUT, PATCH) remains active during 30-day grace period
    const isSettingsAllowedWithinGrace =
        targetUrl.includes('/settings') &&
        daysRemaining > 0;

    const isAllowedPath =
        targetUrl.includes('/account/recover') ||
        targetUrl.endsWith('/recover') ||
        targetUrl.includes('/account/delete') ||
        targetUrl.endsWith('/delete') ||
        targetUrl.endsWith('/me') ||
        isProfileAllowedWithinGrace ||
        isSettingsAllowedWithinGrace ||
        targetUrl.includes('/auth/logout');

    if (isAllowedPath) {
        return false;
    }

    const message = daysRemaining === 0
        ? 'Your account deletion grace period of 30 days has expired. Your account is permanently deactivated.'
        : 'Your account is marked for deletion. Please recover your account within 30 days to regain access.';

    responseHelper.forbidden(
        res,
        message,
        'ACCOUNT_MARKED_FOR_DELETION',
        {
            daysLeftForDeletion: daysRemaining,
            remainingRecoveryDays: daysRemaining,
            recoveryUrl: user?.userRole === 'DRIVER' ? '/v1/driver/account/recover' : '/v1/passenger/account/recover',
        },
    );
    return true;
};

const authMiddleware = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader) {
            return responseHelper.unauthorized(res, 'Authorization header missing');
        }

        const token = authHeader.split(' ')[1];

        if (!token) {
            return responseHelper.unauthorized(res, 'Token missing');
        }

        const decodedPayload = verifyAppToken(token);

        if (await isAppTokenRevoked(token)) {
            return responseHelper.unauthorized(res, 'Token has been revoked');
        }

        const userId = decodedPayload?.uid;

        if (!userId) {
            return responseHelper.unauthorized(res, 'Invalid token payload');
        }

        const user = await prisma.user.findUnique({
            where: { uid: userId },
            include: {
                passengerProfile: true,
                driverProfile: true,
                merchant: true,
                employeeProfile: {
                    include: {
                        permissions: {
                            include: {
                                permissionGroup: true,
                            },
                        },
                    },
                },
                merchantEmployeeProfile: {
                    include: {
                        permissions: {
                            include: {
                                permissionGroup: true,
                            },
                        },
                    },
                },
            },
        });

        if (!user) {
            return responseHelper.unauthorized(res, 'User not found for this token');
        }

        const sessionValidation = await validateSingleSession(decodedPayload, user);

        if (!sessionValidation.ok) {
            return responseHelper.unauthorized(res, sessionValidation.message);
        }

        const tokenMerchantId = String(decodedPayload?.merchantId || '').trim();
        const userMerchantId = String(user.merchantId || '').trim();
        const effectiveMerchantId = tokenMerchantId || userMerchantId || null;
        let effectiveMerchant = user.merchant || null;

        if (effectiveMerchantId && effectiveMerchant?.merchantId !== effectiveMerchantId) {
            effectiveMerchant = await prisma.merchant.findFirst({
                where: {
                    merchantId: effectiveMerchantId,
                    isDeleted: false,
                },
            });
        }

        const userRole = String(user.userRole || '').toUpperCase();
        if (userRole.startsWith('MERCHANT_') && (!effectiveMerchantId || !effectiveMerchant)) {
            return responseHelper.unauthorized(res, 'Invalid merchant token.');
        }

        const authUser = {
            ...user,
            merchantId: effectiveMerchantId,
            merchant: effectiveMerchant,
        };

        req.user = authUser;
        req.userId = userId;
        req.sessionId = decodedPayload.sid || null;
        req.authContext = buildAuthContext(authUser);
        req.permissions = req.authContext.permissions;
        req.isSuperAdmin = req.authContext.isSuperAdmin;
        req.isActiveAccount = req.authContext.isActiveAccount;
        req.userRole = req.authContext.publicRole;
        req.permissionGroups = req.authContext.permissionGroups;
        req.merchantId = effectiveMerchantId;
        req.merchant = effectiveMerchant;

        if (enforceAccountDeletionLockout(req, res, user)) {
            return;
        }

        next();
    } catch (error) {
        if (error.name === 'TokenExpiredError') {
            return responseHelper.unauthorized(res, 'Token expired');
        }

        console.error('Auth Middleware Error :', error);
        return responseHelper.unauthorized(res, 'Invalid token');
    }
};

/**
 * Optional authentication middleware that populates req.user and req.userRole if a valid Bearer token is present,
 * without failing or blocking unauthenticated requests.
 */
export const optionalAuthMiddleware = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader) {
            return next();
        }

        const token = authHeader.split(' ')[1];
        if (!token) {
            return next();
        }

        let decodedPayload;
        try {
            decodedPayload = verifyAppToken(token);
        } catch {
            return next();
        }

        const userId = decodedPayload?.uid;
        if (!userId) {
            return next();
        }

        const user = await prisma.user.findUnique({
            where: { uid: userId },
            include: {
                merchant: true,
            },
        });

        if (user && !user.isDeleted) {
            const authUser = {
                ...user,
                merchantId: user.merchantId || null,
                merchant: user.merchant || null,
            };

            req.user = authUser;
            req.userId = userId;
            req.sessionId = decodedPayload.sid || null;
            req.authContext = buildAuthContext(authUser);
            req.userRole = req.authContext.publicRole;
            req.merchantId = authUser.merchantId;
            req.merchant = authUser.merchant;
        }

        return next();
    } catch (error) {
        console.error('optionalAuthMiddleware error:', error);
        return next();
    }
};

export default authMiddleware;

