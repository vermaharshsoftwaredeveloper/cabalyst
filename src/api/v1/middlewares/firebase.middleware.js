
import admin, { ensureFirebaseInitialized } from '../config/firebase.js';
import prisma from '../config/db.js';
import responseHelper from '../helper/response.helper.js';
import { generateDriverReferralCodeFormatter } from '../formatters/driver/driverProfile/driverProfile.formatter.js';
import { createReferralFromCode } from '../helper/common/referral/referral.helper.js';
import { toSnakeCaseEnum } from '../helper/casing.helper.js';

const allowedRoles = ['PASSENGER', 'DRIVER'];

const getUniqueDriverReferralCode = async (name = '') => {
    let referralCode;
    let isUnique = false;

    while (!isUnique) {
        referralCode = generateDriverReferralCodeFormatter(name || 'DRIVER');
        const existingUser = await prisma.user.findUnique({
            where: { referralCode },
        });

        if (!existingUser) {
            isUnique = true;
        }
    }

    return referralCode;
};

const firebaseAuthMiddleware = async (req, res, next) => {
    try {
        const token = req.headers.authorization?.split('Bearer ')[1];

        if (!token) {
            return responseHelper.unauthorized(res, 'No token provided');
        }

        await ensureFirebaseInitialized();
        const decodedToken = await admin.auth().verifyIdToken(token);
        const firebaseUserId = decodedToken.uid;
        req.firebaseUser = decodedToken;

        let role = toSnakeCaseEnum(req.headers['x-user-role'] || 'PASSENGER');

        if (!allowedRoles.includes(role)) {
            role = 'PASSENGER';
        }

        let user = await prisma.user.findUnique({
            where: { email: decodedToken.email },
        });

        if (!user) {
            user = await prisma.user.create({
                data: {
                    uid: firebaseUserId,
                    email: decodedToken.email,
                    userRole: role,
                },
            });

            const firstName = decodedToken.name?.split(' ')[0] || '';
            const lastName = decodedToken.name?.split(' ').slice(1).join(' ') || '';
            const profilePic = decodedToken.picture || null;

            if (role === 'PASSENGER') {
                await prisma.passengerProfile.create({
                    data: {
                        passengerId: firebaseUserId,
                        firstName,
                        lastName,
                        profilePic,
                        status: 'ACTIVE',
                    },
                });
            } else if (role === 'DRIVER') {
                const referralCode = await getUniqueDriverReferralCode(firstName);
                const referredByCode = req.headers['x-referred-by-code'] || req.headers['x-referral-code'] || req.body?.referredByCode || req.body?.referralCode || null;

                await prisma.$transaction(async (tx) => {
                    await tx.user.update({
                        where: { uid: firebaseUserId },
                        data: {
                            referralCode,
                        },
                    });

                    await tx.driverProfile.create({
                        data: {
                            driverId: firebaseUserId,
                            firstName,
                            lastName,
                            profilePic,
                            onboardingStatus: 'PERSONAL',
                        },
                    });

                    if (referredByCode) {
                        await createReferralFromCode({
                            referralType: 'DRIVER',
                            referralCode: referredByCode,
                            refereeUserId: firebaseUserId,
                            merchantId: user?.merchantId || null,
                        }, tx);
                    }
                });
            }
        }
        req.user = user;
        next();
    } catch (error) {
        console.error('Firebase Auth Error :', error);
        return responseHelper.unauthorized(res, 'Unauthorized');
    }
};


export default firebaseAuthMiddleware;
