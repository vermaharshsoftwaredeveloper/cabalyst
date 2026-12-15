
import jwt from 'jsonwebtoken';
import { Prisma } from '@prisma/client';
import prisma from '../config/db.js';
import { toCamelCaseEnum, toSnakeCaseEnum } from '../helper/casing.helper.js';
import { validateSingleSession } from '../helper/auth/session.helper.js';
import responseHelper from '../helper/response.helper.js';

export const generateAppToken = (user, provider = 'email', sessionId = null) => {
    const normalizedProvider = provider.toUpperCase();

    const payload = {
        uid: user.uid,
        role: toCamelCaseEnum(user.userRole),
    };

    if (user?.merchantId) {
        payload.merchantId = user.merchantId;
    }

    if (sessionId) {
        payload.sid = sessionId;
    }

    if (normalizedProvider === 'MOBILE') {
        payload.phoneNo = user.phoneNo;
    } else if (normalizedProvider === 'FACEBOOK') {
        payload.email = user.email;
        payload.providerId = user.providerId;
    } else if (normalizedProvider === 'GOOGLE') {
        payload.email = user.email;
        payload.providerId = user.providerId;
    } else if (normalizedProvider === 'EMAIL') {
        payload.email = user.email;
    }

    return jwt.sign(payload, process.env.JWT_SECRET, {
        expiresIn: '7d',
    });
};

export const verifyAppToken = (token) => jwt.verify(token, process.env.JWT_SECRET);

export const isAppTokenRevoked = async (token) => {
    const revokedToken = await prisma.revokedToken.findUnique({
        where: { token },
    });

    return Boolean(revokedToken);
};

export const verifyPassenger = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return responseHelper.unauthorized(res, 'Unauthorized: No token provided');
        }

        const token = authHeader.split(' ')[1];
        const decoded = verifyAppToken(token);

        if (await isAppTokenRevoked(token)) {
            return responseHelper.unauthorized(res, 'Token has been revoked');
        }

        const sessionValidation = await validateSingleSession(decoded);

        if (!sessionValidation.ok) {
            return responseHelper.unauthorized(res, sessionValidation.message);
        }

        if (!decoded || toSnakeCaseEnum(decoded.role) !== 'PASSENGER') {
            return responseHelper.forbidden(res, 'Forbidden: Invalid token or role is not Passenger');
        }

        req.user = {
            uid: decoded.uid,
            passengerId: decoded.uid,
            role: toCamelCaseEnum(decoded.role),
        };

        next();
    } catch (error) {
        console.error('Error in verifyPassenger middleware:', error);
        return responseHelper.unknownError(res, 'An internal server error occurred during authentication.');
    }
};

export const expireAppToken = async (token) => {
    try {
        const decodedToken = jwt.decode(token);

        if (decodedToken?.exp) {
            await prisma.revokedToken.create({
                data: {
                    token,
                    expiresAt: new Date(decodedToken.exp * 1000),
                },
            });
        }
    } catch (error) {
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2002'
        ) {
            console.log('Attempted to revoke an already-revoked token.');
            return;
        }

        console.error('Error expiring token:', error);
        throw error;
    }
};
