

import admin, { ensureFirebaseInitialized } from '../config/firebase.js';
import prisma from '../config/db.js';
import responseHelper from '../helper/response.helper.js';
import { verifyAppToken, isAppTokenRevoked } from '../utils/jwt.js';
import { validateSingleSession } from '../helper/auth/session.helper.js';
import { daysLeftForDeletionFormatter } from '../formatters/user/userProfile/profile.formatter.js';

const enforceAccountDeletionLockout = (req, res, user) => {
    if (!user?.isDeleted) {
        return false;
    }

    const daysRemaining = daysLeftForDeletionFormatter(user);
    const targetUrl = String(req.originalUrl || req.url || '').toLowerCase();

    // Passenger profile API remains active during 30-day grace period, blocks only after 30 days have elapsed (daysRemaining === 0)
    const isProfileAllowedWithinGrace =
        req.method === 'GET' &&
        (targetUrl.includes('/passenger/profile') || targetUrl.endsWith('/profile')) &&
        daysRemaining > 0;

    // User settings API (GET, PUT, PATCH) remains active during 30-day grace period
    const isSettingsAllowedWithinGrace =
        targetUrl.includes('/settings') &&
        daysRemaining > 0;

    const isAllowedPath =
        targetUrl.includes('/account/recover') ||
        targetUrl.includes('/account/delete') ||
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
            recoveryUrl: '/v1/passenger/account/recover',
        },
    );
    return true;
};

const firebaseAuth = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization || '';
        const token = authHeader.split('Bearer ')[1];

        if (!token) {
            return responseHelper.unauthorized(res, 'Token is required');
        }

        try {
            const payload = verifyAppToken(token);

            if (await isAppTokenRevoked(token)) {
                return responseHelper.unauthorized(res, 'Token has been revoked');
            }

            const user = await prisma.user.findUnique({
                where: { uid: payload.uid },
                include: {
                    merchant: true,
                },
            });

            if (!user) {
                return responseHelper.unauthorized(res, 'User not found');
            }

            const sessionValidation = await validateSingleSession(payload, user);

            if (!sessionValidation.ok) {
                return responseHelper.unauthorized(res, sessionValidation.message);
            }

            req.user = user;
            req.userId = user.uid;
            req.userRole = user.userRole;
            req.authType = 'APP_JWT';
            req.sessionId = payload.sid || null;
            req.merchantId = user.merchantId || null;
            req.merchant = user.merchant || null;

            if (enforceAccountDeletionLockout(req, res, user)) {
                return;
            }

            return next();
        } catch (error) {
            // ignore and try Firebase token
        }

        try {
            await ensureFirebaseInitialized();
            const decoded = await admin.auth().verifyIdToken(token);

            let user = await prisma.user.findUnique({
                where: { email: decoded.email },
            });

            if (!user) {
                user = await prisma.user.create({
                    data: {
                        uid: decoded.uid,
                        email: decoded.email,
                        provider: 'GOOGLE',
                        userRole: 'PASSENGER',
                        merchantId: req.tenantMerchantId || null,
                    },
                });
            }

            req.user = user;
            req.userId = user.uid;
            req.userRole = user.userRole;
            req.firebaseUser = decoded;
            req.authType = 'FIREBASE_ID';
            req.sessionId = null;
            req.merchantId = user.merchantId || null;
            req.merchant = user.merchant || null;

            if (enforceAccountDeletionLockout(req, res, user)) {
                return;
            }

            return next();
        } catch (firebaseErr) {
            return responseHelper.unauthorized(res, 'Token is invalid');
        }
    } catch (error) {
        return responseHelper.unauthorized(res, 'Token is invalid');
    }
};

export default firebaseAuth;
