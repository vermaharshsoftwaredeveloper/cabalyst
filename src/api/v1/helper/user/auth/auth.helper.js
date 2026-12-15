import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { z } from 'zod';


import prisma from '../../../config/db.js';
import admin, { ensureFirebaseInitialized } from '../../../config/firebase.js';

import {
    sendOtpEmail, sendResetPasswordLink, sendEmailVerificationOtpEmail
} from '../../../utils/mail.js';

import { sendOtpSms, verifyOtp as verifyMsg91Otp } from '../../../utills/sms.js';
import axios from 'axios';

import {
    generateAppToken, verifyAppToken, expireAppToken
} from '../../../utils/jwt.js';
import {
    buildSessionMetadata,
    issueAppSession,
    signOutAppSession,
} from '../../auth/session.helper.js';
import { notifySessionsReplaced } from '../../../socket/socket.server.js';

import { returnFormatter } from '../../../formatters/common.formatter.js';
import {
    DEFAULT_COUNTRY_CODE,
    buildPhoneLookupCandidates,
    normalizeDialCode,
    normalizePhoneWithCountryCode,
    realEmailAddressInvalidMessage,
    validateRealEmailAddress,
    validateTenDigitPhoneNo,
} from '../../common/contactValidation.helper.js';
import { driverMsg91PhoneSignInHelper } from '../../driver/auth/driverAuth.helper.js';
import { driverIncludeFormatter } from '../../../formatters/driver/driverProfile/driverProfile.formatter.js';
import { getDriverOnboardingStateHelper } from '../../driver/driverProfile/driverOnboarding.helper.js';
import { daysLeftForDeletionFormatter } from '../../../formatters/user/userProfile/profile.formatter.js';

import {
    generateOtpFormatter,
    generateEmailOtpExpiryFormatter,
    createOtpFormatter,
    createEmailUserFormatter,
    createPhoneUserFormatter,
    createSocialUserFormatter,
    authSuccessResponseFormatter,
    passwordResetTokenPayloadFormatter,
    passwordResetRecordFormatter,
    passwordUpdateFormatter,
    restorePasswordUsedFormatter,
} from '../../../formatters/user/auth/auth.formatter.js';
import { toCamelCaseEnum } from '../../../helper/casing.helper.js';
import { normalizeRBACRole } from '../../../constants/rbac.constant.js';
import { isActiveAccount } from '../../../helper/rbac/rbac.helper.js';
import {
    merchantAuthMerchantInactiveMessage,
    merchantAuthMerchantNotFoundMessage,
    resolveMerchantAuthMode,
} from '../../merchant/auth/merchantAuthMode.helper.js';
import {
    forgotPasswordCore,
    verifyOtpCore,
    resetPasswordCore,
} from '../../common/auth/forgotPasswordCore.helper.js';
import {
    createReferralFromCode,
    validateReferralForUser,
    resolveReferrerByCode,
    invalidReferralCodeMessage,
    referralSelfUseMessage,
} from '../../common/referral/referral.helper.js';
import { getUniqueReferralCode } from '../user/passenger.helper.js';
import { generateRideOtpFormatter } from '../../../formatters/user/user/passenger.formatter.js';

import {
    firebaseIdTokenAndRoleRequiredMessage,
    tokenDoesNotContainPhoneNumberMessage,
    authenticationSuccessfulMessage,
    firebaseTokenExpiredMessage,
    firebaseTokenVerificationFailedMessage,
    phoneNoAndRoleRequiredForTestLoginMessage,
    testLoginSuccessfulMessage,
    testLoginFailedMessage,
    emailPasswordAndRoleRequiredMessage,
    userAlreadyExistsMessage,
    otpSentToEmailMessage,
    failedToSendOtpMessage,
    emailOtpAuthRequiredMessage,
    emailOtpAuthDisabledMessage,
    emailOtpPasswordRolePhoneRequiredMessage,
    otpExpiredOrNotFoundMessage,
    invalidOtpMessage,
    signupVerifiedMessage,
    failedToVerifyOtpMessage,
    emailAndPasswordRequiredMessage,
    userNotFoundOrPasswordNotRegisteredMessage,
    invalidCredentialsMessage,
    signinSuccessfulMessage,
    signinFailedMessage,
    authorizationTokenNotFoundMessage,
    signedOutSuccessfullyMessage,
    signOutErrorMessage,
    authSuccessfulMessage,
    socialAuthFailedMessage,
    socialIdTokenRequiredMessage,
    socialProviderRequiredMessage,
    merchantPublicAuthNotAllowedMessage,
    accountInactiveMessage,
    validationFailedMessage,
    userNotFoundMessage,
    passwordResetLinkSentMessage,
    internalServerErrorMessage,
    tokenRequiredMessage,
    invalidTokenFormatMessage,
    invalidTokenSignatureMessage,
    ipMismatchMessage,
    tokenNotFoundOrAlreadyUsedMessage,
    invalidTokenMessage,
    tokenExpiredMessage,
    passwordResetSuccessfulMessage,
    resetTokenAlreadyUsedOrExpiredMessage,
    tokenValidMessage,
} from '../../../constants/userMessage.constant.js';

const PUBLIC_AUTH_ROLES = new Set(['PASSENGER', 'DRIVER']);

const isPublicAuthRoleAllowed = (role) => PUBLIC_AUTH_ROLES.has(normalizeRBACRole(role));

const key =
    process.env.HANDSHAKE_KEY ||
    (process.env.NODE_ENV === 'production' ? null : 'cabalyst-smoke-handshake-key');

const sendLinkSchema = z.object({
    email: z.string().email('Invalid email address'),
    onboarding: z.boolean().optional(),
});

const passwordResetSchema = z.object({
    token: z.string().min(1, 'Token is required'),
    newPassword: z.string().min(6, 'Password must be at least 6 characters long'),
    confirmPassword: z.string().min(6, 'Password must be at least 6 characters long'),
    onboarding: z.boolean().optional(),
}).refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords don't match",
    path: ['confirmPassword'],
});

const getRequestIp = (req) =>
    req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
    req.connection?.remoteAddress ||
    req.socket?.remoteAddress ||
    req.ip ||
    'unknown';

const issueAuthResponse = async (user, req, body = {}, provider = user?.provider || 'email') => {
    const { session, replacedSessionIds } = await issueAppSession(
        user,
        buildSessionMetadata(req, body),
    );
    const token = generateAppToken(user, provider, session.id);

    notifySessionsReplaced(replacedSessionIds);

    return {
        token,
        session,
        replacedSessionIds,
    };
};

const normalizeSocialProvider = (provider, decoded = {}) => {
    const rawProvider = String(
        provider ||
        decoded.firebase?.sign_in_provider ||
        '',
    ).trim().toLowerCase();

    if (rawProvider === 'google.com' || rawProvider === 'google') {
        return 'GOOGLE';
    }

    if (rawProvider === 'facebook.com' || rawProvider === 'facebook') {
        return 'FACEBOOK';
    }

    return '';
};

export const firebasePhoneSignInHelper = async ({ idToken, role, ...sessionBody }, req = null) => {
    try {
        if (!idToken || !role) {
            return returnFormatter(false, firebaseIdTokenAndRoleRequiredMessage, null);
        }

        if (!isPublicAuthRoleAllowed(role)) {
            return returnFormatter(false, merchantPublicAuthNotAllowedMessage, null);
        }

        await ensureFirebaseInitialized();
        const decodedToken = await admin.auth().verifyIdToken(idToken);
        const rawPhoneNo = decodedToken.phone_number;

        if (!rawPhoneNo) {
            return returnFormatter(false, tokenDoesNotContainPhoneNumberMessage, null);
        }

        const phoneNormalized = normalizePhoneWithCountryCode(rawPhoneNo, null, DEFAULT_COUNTRY_CODE);
        const normalizedPhoneNo = phoneNormalized.ok ? phoneNormalized.phoneNo : rawPhoneNo;
        const normalizedCountryCode = phoneNormalized.ok ? phoneNormalized.countryCode : DEFAULT_COUNTRY_CODE;
        const phoneCandidates = buildPhoneLookupCandidates(rawPhoneNo, normalizedCountryCode, DEFAULT_COUNTRY_CODE);

        const authMode = await resolveMerchantAuthMode({ idToken, role, ...sessionBody }, req, {
            merchantId: req?.tenantMerchantId || req?.headers?.['x-merchant-id'] || null,
            requireMerchant: true,
        });
        if (!authMode.status) return authMode;

        let user = await prisma.user.findFirst({
            where: {
                phoneNo: { in: phoneCandidates },
                merchantId: authMode.data.merchantId,
                userRole: normalizeRBACRole(role),
                isDeleted: false,
            },
            include: {
                merchant: true,
            },
        });

        if (!user) {
            user = await prisma.user.create({
                data: createPhoneUserFormatter({
                    phoneNo: normalizedPhoneNo,
                    countryCode: normalizedCountryCode,
                    role,
                    merchantId: authMode.data.merchantId,
                }),
                include: {
                    merchant: true,
                },
            });
        } else if (user.phoneNo !== normalizedPhoneNo || !user.countryCode) {
            user = await prisma.user.update({
                where: { uid: user.uid },
                data: {
                    phoneNo: normalizedPhoneNo,
                    countryCode: user.countryCode || normalizedCountryCode,
                },
                include: {
                    merchant: true,
                },
            });
        }

        const { token } = await issueAuthResponse(user, req, sessionBody, 'MOBILE');

        return returnFormatter(
            true,
            authenticationSuccessfulMessage,
            authSuccessResponseFormatter(user, token),
        );
    } catch (error) {
        console.error('firebasePhoneSignInHelper error :', error);

        if (error.code === 'auth/id-token-expired') {
            return returnFormatter(false, firebaseTokenExpiredMessage, null);
        }

        return returnFormatter(false, firebaseTokenVerificationFailedMessage, error);
    }
};

export const testLoginHelper = async ({ phoneNo, phone, dialCode, countryCode, role, ...sessionBody }, req = null) => {
    try {
        const inputPhone = phoneNo || phone;
        if (!inputPhone || !role) {
            return returnFormatter(false, phoneNoAndRoleRequiredForTestLoginMessage, null);
        }

        if (!isPublicAuthRoleAllowed(role)) {
            return returnFormatter(false, merchantPublicAuthNotAllowedMessage, null);
        }

        const phoneValidation = normalizePhoneWithCountryCode(
            inputPhone,
            countryCode || dialCode || DEFAULT_COUNTRY_CODE,
            DEFAULT_COUNTRY_CODE
        );
        if (!phoneValidation.ok) {
            return returnFormatter(false, phoneValidation.message, null);
        }
        const phoneCandidates = buildPhoneLookupCandidates(
            inputPhone,
            phoneValidation.countryCode,
            DEFAULT_COUNTRY_CODE
        );

        const authMode = await resolveMerchantAuthMode({ phoneNo: phoneValidation.phoneNo, role, ...sessionBody }, req, {
            merchantId: req?.tenantMerchantId || req?.headers?.['x-merchant-id'] || null,
            requireMerchant: true,
        });
        if (!authMode.status) return authMode;

        const normalizedRole = normalizeRBACRole(role);

        if (normalizedRole === 'DRIVER') {
            let user = await prisma.user.findFirst({
                where: {
                    phoneNo: { in: phoneCandidates },
                    merchantId: authMode.data.merchantId,
                    userRole: normalizedRole,
                    isDeleted: false,
                },
                include: {
                    merchant: true,
                    driverProfile: true,
                },
            });

            let isNewUser = false;
            if (!user) {
                isNewUser = true;
                user = await prisma.user.create({
                    data: createPhoneUserFormatter({
                        phoneNo: phoneValidation.phoneNo,
                        countryCode: phoneValidation.countryCode,
                        role,
                        merchantId: authMode.data.merchantId,
                    }),
                    include: {
                        merchant: true,
                        driverProfile: true,
                    },
                });
            }

            let driver = await prisma.driverProfile.findUnique({
                where: { driverId: user.uid },
                include: driverIncludeFormatter(),
            });

            if (!driver) {
                driver = await prisma.driverProfile.upsert({
                    where: { driverId: user.uid },
                    update: {},
                    create: {
                        driverId: user.uid,
                        firstName: user.fullName || 'Driver',
                        lastName: '',
                        profilePic: user.profileImage || '',
                        dateOfBirth: new Date('2000-01-01'),
                        gender: 'OTHER',
                        status: 'INACTIVE',
                        onboardingStatus: 'PERSONAL',
                    },
                    include: driverIncludeFormatter(),
                });
            }

            const { token } = await issueAuthResponse(user, req, sessionBody, 'MOBILE');
            const effectiveMerchantId = driver.user?.merchantId || user.merchantId || authMode.data.merchantId;
            const onboarding = await getDriverOnboardingStateHelper(user.uid, effectiveMerchantId);

            const { password: _pwd, ...sanitizedUser } = driver.user || user;
            const isDeleted = Boolean(sanitizedUser.isDeleted);
            const deletedAt = sanitizedUser.deletedAt || null;
            const remainingRecoveryDays = daysLeftForDeletionFormatter(sanitizedUser);

            return returnFormatter(
                true,
                testLoginSuccessfulMessage,
                {
                    token,
                    isNewUser,
                    ...driver,
                    onboardingStatus: onboarding?.onboardingStatus || driver.onboardingStatus,
                    isDeleted,
                    deletedAt,
                    remainingRecoveryDays,
                    user: {
                        ...sanitizedUser,
                        isDeleted,
                        deletedAt,
                        remainingRecoveryDays,
                    },
                    onboarding,
                },
            );
        }

        // PASSENGER / DEFAULT ROLE FLOW
        let user = await prisma.user.findFirst({
            where: {
                phoneNo: { in: phoneCandidates },
                merchantId: authMode.data.merchantId,
                userRole: normalizedRole,
                isDeleted: false,
            },
            include: {
                merchant: true,
                passengerProfile: true,
            },
        });

        const isNewUser = !user || !user.fullName || !String(user.fullName).trim();

        if (!user) {
            const generatedReferralCode = await getUniqueReferralCode('Passenger');
            const rideOtp = generateRideOtpFormatter();

            user = await prisma.$transaction(async (tx) => {
                const createdUser = await tx.user.create({
                    data: {
                        ...createPhoneUserFormatter({
                            phoneNo: phoneValidation.phoneNo,
                            countryCode: phoneValidation.countryCode,
                            role: normalizedRole,
                            merchantId: authMode.data.merchantId,
                        }),
                        isPhoneVerified: true,
                        ...(generatedReferralCode ? { referralCode: generatedReferralCode } : {}),
                    },
                    include: { merchant: true },
                });

                await tx.passengerProfile.create({
                    data: {
                        user: { connect: { uid: createdUser.uid } },
                        firstName: 'Passenger',
                        gender: null,
                        dateOfBirth: null,
                        rideOtp,
                        referralCode: generatedReferralCode,
                        status: 'ACTIVE',
                        onboardingStatus: false,
                    },
                });

                return tx.user.findUnique({
                    where: { uid: createdUser.uid },
                    include: { merchant: true, passengerProfile: true },
                });
            });
        }

        if (!user.passengerProfile) {
            const rideOtp = generateRideOtpFormatter();
            const passengerProfile = await prisma.passengerProfile.upsert({
                where: { passengerId: user.uid },
                update: {},
                create: {
                    user: { connect: { uid: user.uid } },
                    firstName: user.fullName || 'Passenger',
                    gender: null,
                    dateOfBirth: null,
                    rideOtp,
                    referralCode: user.referralCode || (await getUniqueReferralCode('Passenger')),
                    status: 'ACTIVE',
                    onboardingStatus: Boolean(user.fullName),
                },
            });
            user.passengerProfile = passengerProfile;
        }

        const { token } = await issueAuthResponse(user, req, sessionBody, 'MOBILE');
        const { password: _pwd, ...sanitizedUser } = user;

        return returnFormatter(
            true,
            testLoginSuccessfulMessage,
            {
                ...authSuccessResponseFormatter(sanitizedUser, token),
                isNewUser,
            },
        );
    } catch (error) {
        console.error('testLoginHelper error :', error);
        return returnFormatter(false, testLoginFailedMessage, error);
    }
};

export const signupEmailHelper = async ({ email, password, phoneNo, phoneOtp, dialCode = '+91', countryCode = null, role, fullName, firstName, lastName, gender, dateOfBirth, referralCode, referredByCode, ...sessionBody }, req = null) => {
    try {
        if (!email || !role) {
            return returnFormatter(false, emailPasswordAndRoleRequiredMessage, null);
        }

        if (!isPublicAuthRoleAllowed(role)) {
            return returnFormatter(false, merchantPublicAuthNotAllowedMessage, null);
        }

        const emailValidation = validateRealEmailAddress(email);
        if (!emailValidation.ok) {
            return returnFormatter(false, emailValidation.message || realEmailAddressInvalidMessage, null);
        }

        const isPublicSignupRole = ['PASSENGER', 'DRIVER'].includes(normalizeRBACRole(role));
        const authMode = await resolveMerchantAuthMode({ email, password, phoneNo, role, ...sessionBody }, req, {
            merchantId: req?.tenantMerchantId || req?.headers?.['x-merchant-id'] || null,
            requireMerchant: !isPublicSignupRole,
        });
        if (!authMode.status) return authMode;

        const existing = await prisma.user.findFirst({
            where: {
                email: emailValidation.value,
                ...(authMode.data.merchantId ? { merchantId: authMode.data.merchantId } : {}),
                userRole: normalizeRBACRole(role),
                isDeleted: false,
            },
        });

        const isPublicRole = ['PASSENGER', 'DRIVER'].includes(normalizeRBACRole(role));
        if (!authMode.data.emailOtpEnabled || isPublicRole) {
            if (!password) {
                return returnFormatter(false, emailPasswordAndRoleRequiredMessage, null);
            }

            if (existing) {
                return returnFormatter(false, userAlreadyExistsMessage, null);
            }

            if (!phoneNo) {
                return returnFormatter(false, 'Phone number is required.', null);
            }

            if (!phoneOtp) {
                return returnFormatter(false, 'Phone verification OTP is required.', null);
            }

            const phoneValidation = normalizePhoneWithCountryCode(
                phoneNo,
                countryCode || dialCode || DEFAULT_COUNTRY_CODE,
                DEFAULT_COUNTRY_CODE
            );
            if (!phoneValidation.ok) {
                return returnFormatter(false, phoneValidation.message, null);
            }
            const phoneValue = phoneValidation.phoneNo;
            const countryCodeValue = phoneValidation.countryCode;
            const phoneCandidates = buildPhoneLookupCandidates(phoneNo, countryCodeValue, DEFAULT_COUNTRY_CODE);

            const existingPhoneUser = await prisma.user.findFirst({
                where: {
                    phoneNo: { in: phoneCandidates },
                    ...(authMode.data.merchantId ? { merchantId: authMode.data.merchantId } : {}),
                    userRole: normalizeRBACRole(role),
                    isDeleted: false,
                },
            });
            if (existingPhoneUser) {
                return returnFormatter(false, 'Phone number is already in use under this merchant.', null);
            }

            const cleanDialCode = countryCodeValue.replace('+', '');
            const cleanPhone = phoneValidation.localPhoneNo;
            const fullNumber = `${cleanDialCode}${cleanPhone}`;

            const verifyResponse = await verifyMsg91Otp(fullNumber, phoneOtp);
            if (verifyResponse?.type === 'error') {
                return returnFormatter(false, verifyResponse.message || 'Invalid or expired phone OTP.', verifyResponse.error);
            }

            const computedFullName = fullName || [firstName, lastName].filter(Boolean).join(' ') || null;
            const computedFirstName = firstName || (computedFullName ? computedFullName.split(' ')[0] : null);
            const computedLastName = lastName || (computedFullName ? computedFullName.split(' ').slice(1).join(' ') || null : null);

            let normalizedGender = null;
            if (gender) {
                const g = String(gender).toUpperCase();
                if (['MALE', 'FEMALE', 'OTHER'].includes(g)) {
                    normalizedGender = g;
                }
            }

            const incomingReferralCode = String(
                referredByCode ||
                referralCode ||
                sessionBody.referralCode ||
                sessionBody.referredByCode ||
                req?.headers?.['x-referral-code'] ||
                req?.headers?.['x-referred-by-code'] ||
                ''
            ).trim() || null;

            const normalizedRole = normalizeRBACRole(role);
            let targetMerchantId = authMode.data.merchantId;

            if (incomingReferralCode) {
                const referralType = normalizedRole === 'DRIVER' ? 'DRIVER' : 'RIDER';
                let referrer = await resolveReferrerByCode(referralType, incomingReferralCode, prisma);
                if (!referrer) {
                    return returnFormatter(false, invalidReferralCodeMessage, null);
                }

                if (!targetMerchantId && referrer.merchantId) {
                    targetMerchantId = referrer.merchantId;
                }

                if (referrer.merchantId && authMode.data.merchantId && referrer.merchantId !== authMode.data.merchantId) {
                    return returnFormatter(false, invalidReferralCodeMessage, null);
                }

                if (targetMerchantId) {
                    const referralValidation = await validateReferralForUser({
                        referralType,
                        referralCode: incomingReferralCode,
                        refereeUserId: null,
                        merchantId: targetMerchantId,
                    }, prisma);

                    if (!referralValidation.status) {
                        return referralValidation;
                    }
                }
            }

            const passwordHash = await bcrypt.hash(String(password), 10);
            const user = await prisma.$transaction(async (tx) => {
                const generatedReferralCode = normalizedRole === 'PASSENGER'
                    ? await getUniqueReferralCode(computedFirstName)
                    : null;
                const rideOtp = normalizedRole === 'PASSENGER'
                    ? generateRideOtpFormatter()
                    : null;

                const createdUser = await tx.user.create({
                    data: {
                        ...createEmailUserFormatter({
                            email: emailValidation.value,
                            password: passwordHash,
                            phoneNo: phoneValue,
                            countryCode: countryCodeValue,
                            fullName: computedFullName,
                            role,
                            merchantId: targetMerchantId,
                        }),
                        isEmailVerified: false,
                        isPhoneVerified: Boolean(phoneValue),
                        ...(generatedReferralCode ? { referralCode: generatedReferralCode } : {}),
                        ...(incomingReferralCode ? { referredBy: incomingReferralCode } : {}),
                    },
                });

                if (normalizedRole === 'PASSENGER') {
                    await tx.passengerProfile.create({
                        data: {
                            user: { connect: { uid: createdUser.uid } },
                            firstName: computedFirstName || 'Passenger',
                            lastName: computedLastName,
                            gender: normalizedGender || null,
                            dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null,
                            rideOtp,
                            referralCode: generatedReferralCode,
                            status: 'ACTIVE',
                            onboardingStatus: true,
                        },
                    });
                }

                if (incomingReferralCode) {
                    const referralType = normalizedRole === 'DRIVER' ? 'DRIVER' : 'RIDER';
                    const referralResult = await createReferralFromCode({
                        referralType,
                        referralCode: incomingReferralCode,
                        refereeUserId: createdUser.uid,
                        merchantId: targetMerchantId,
                    }, tx);

                    if (!referralResult.status) {
                        throw Object.assign(new Error(referralResult.message), {
                            referralResult,
                        });
                    }
                }

                return createdUser;
            });

            const { token } = await issueAuthResponse(user, req, sessionBody, 'EMAIL');
            const formattedUser = (await fetchFormattedAuthUser(user.uid)) || user;

            return returnFormatter(
                true,
                signupVerifiedMessage,
                authSuccessResponseFormatter(formattedUser, token),
            );
        }

        if (existing && normalizeRBACRole(existing.userRole) !== normalizeRBACRole(role)) {
            return returnFormatter(false, userAlreadyExistsMessage, null);
        }

        const otp = generateOtpFormatter();
        const otpHash = await bcrypt.hash(otp, 10);
        const expiresAt = generateEmailOtpExpiryFormatter();

        await prisma.otp.create({
            data: createOtpFormatter({
                email: emailValidation.value,
                otpHash,
                expiresAt,
            }),
        });

        await sendOtpEmail(emailValidation.value, otp);

        return returnFormatter(true, otpSentToEmailMessage, null);
    } catch (error) {
        console.error('signupEmailHelper error :', error);
        return returnFormatter(false, error.message || 'Failed to complete signup', error);
    }
};

export const fetchFormattedAuthUser = async (userId) => {
    const fullUser = await prisma.user.findUnique({
        where: { uid: userId },
        include: {
            passengerProfile: {
                include: {
                    city: true,
                },
            },
            merchant: true,
        },
    });

    if (!fullUser) return null;

    const passProfile = fullUser.passengerProfile || {};
    const firstName = passProfile.firstName || (fullUser.fullName ? fullUser.fullName.split(' ')[0] : null);
    const lastName = passProfile.lastName || (fullUser.fullName ? fullUser.fullName.split(' ').slice(1).join(' ') || null : null);
    const fullName = fullUser.fullName || [firstName, lastName].filter(Boolean).join(' ') || null;
    const profilePic = passProfile.profilePic || fullUser.profileImage || null;

    const { password, ...userData } = fullUser;

    return {
        ...userData,
        firstName,
        lastName,
        fullName,
        profilePic,
        gender: passProfile.gender || null,
        dateOfBirth: passProfile.dateOfBirth || null,
        referralCode: passProfile.referralCode || fullUser.referralCode || null,
        onboardingStatus: Boolean(fullUser.passengerProfile) || Boolean(fullUser.onboardingStatus),
    };
};

export const verifyEmailOtpHelper = async ({
    email,
    otp,
    password,
    phoneNo,
    dialCode = '+91',
    countryCode = null,
    role,
    referralCode,
    referredByCode,
    ...sessionBody
}, req = null) => {
    try {
        if (!email || !otp || !role || !phoneNo) {
            return returnFormatter(false, emailOtpPasswordRolePhoneRequiredMessage, null);
        }

        if (!isPublicAuthRoleAllowed(role)) {
            return returnFormatter(false, merchantPublicAuthNotAllowedMessage, null);
        }

        const existingUserForMerchant = await prisma.user.findUnique({
            where: { email },
            select: { merchantId: true },
        });

        const authMode = await resolveMerchantAuthMode({ email, otp, password, phoneNo, role, ...sessionBody }, req, {
            merchantId: existingUserForMerchant?.merchantId || null,
            requireMerchant: !existingUserForMerchant,
        });
        if (!authMode.status) return authMode;

        if (!authMode.data.emailOtpEnabled) {
            return returnFormatter(false, emailOtpAuthDisabledMessage, null);
        }

        const emailValidation = validateRealEmailAddress(email);
        if (!emailValidation.ok) {
            return returnFormatter(false, emailValidation.message || realEmailAddressInvalidMessage, null);
        }

        const phoneValidation = normalizePhoneWithCountryCode(
            phoneNo,
            countryCode || dialCode || DEFAULT_COUNTRY_CODE,
            DEFAULT_COUNTRY_CODE
        );
        if (!phoneValidation.ok) {
            return returnFormatter(false, phoneValidation.message, null);
        }

        const otpRecord = await prisma.otp.findFirst({
            where: {
                email: emailValidation.value,
                used: false,
                expiresAt: { gt: new Date() },
            },
            orderBy: { createdAt: 'desc' },
        });

        if (!otpRecord) {
            return returnFormatter(false, otpExpiredOrNotFoundMessage, null);
        }

        const match = await bcrypt.compare(otp, otpRecord.otpHash);

        if (!match) {
            return returnFormatter(false, invalidOtpMessage, null);
        }

        await prisma.otp.update({
            where: { id: otpRecord.id },
            data: { used: true },
        });

        let user = await prisma.user.findFirst({
            where: {
                email: emailValidation.value,
                ...(authMode.data.merchantId ? { merchantId: authMode.data.merchantId } : {}),
                userRole: normalizeRBACRole(role),
                isDeleted: false,
            },
            include: {
                merchant: true,
            },
        });

        if (!user) {
            const incomingReferralCode = String(
                referredByCode ||
                referralCode ||
                sessionBody.referralCode ||
                sessionBody.referredByCode ||
                req?.headers?.['x-referral-code'] ||
                req?.headers?.['x-referred-by-code'] ||
                ''
            ).trim() || null;

            const normalizedRole = normalizeRBACRole(role);
            let targetMerchantId = authMode.data.merchantId;

            if (incomingReferralCode) {
                const referralType = normalizedRole === 'DRIVER' ? 'DRIVER' : 'RIDER';
                let referrer = await resolveReferrerByCode(referralType, incomingReferralCode, prisma);
                if (!referrer) {
                    return returnFormatter(false, invalidReferralCodeMessage, null);
                }

                if (!targetMerchantId && referrer.merchantId) {
                    targetMerchantId = referrer.merchantId;
                }

                if (referrer.merchantId && authMode.data.merchantId && referrer.merchantId !== authMode.data.merchantId) {
                    return returnFormatter(false, invalidReferralCodeMessage, null);
                }

                if (targetMerchantId) {
                    const referralValidation = await validateReferralForUser({
                        referralType,
                        referralCode: incomingReferralCode,
                        refereeUserId: null,
                        merchantId: targetMerchantId,
                    }, prisma);

                    if (!referralValidation.status) {
                        return referralValidation;
                    }
                }
            }

            const passwordHash = password ? await bcrypt.hash(String(password), 10) : null;

            user = await prisma.$transaction(async (tx) => {
                const generatedReferralCode = normalizedRole === 'PASSENGER'
                    ? await getUniqueReferralCode('Passenger')
                    : null;
                const rideOtp = normalizedRole === 'PASSENGER'
                    ? generateRideOtpFormatter()
                    : null;

                const createdUser = await tx.user.create({
                    data: {
                        ...createEmailUserFormatter({
                            email: emailValidation.value,
                            password: passwordHash,
                            phoneNo: phoneValidation.phoneNo,
                            countryCode: phoneValidation.countryCode,
                            role,
                            merchantId: targetMerchantId,
                        }),
                        isEmailVerified: true,
                        ...(generatedReferralCode ? { referralCode: generatedReferralCode } : {}),
                        ...(incomingReferralCode ? { referredBy: incomingReferralCode } : {}),
                    },
                    include: {
                        merchant: true,
                    },
                });

                if (normalizedRole === 'PASSENGER') {
                    await tx.passengerProfile.create({
                        data: {
                            user: { connect: { uid: createdUser.uid } },
                            firstName: 'Passenger',
                            gender: null,
                            dateOfBirth: null,
                            rideOtp,
                            referralCode: generatedReferralCode,
                            status: 'ACTIVE',
                            onboardingStatus: true,
                        },
                    });
                }

                if (incomingReferralCode) {
                    const referralType = normalizedRole === 'DRIVER' ? 'DRIVER' : 'RIDER';
                    const referralResult = await createReferralFromCode({
                        referralType,
                        referralCode: incomingReferralCode,
                        refereeUserId: createdUser.uid,
                        merchantId: targetMerchantId,
                    }, tx);

                    if (!referralResult.status) {
                        throw Object.assign(new Error(referralResult.message), {
                            referralResult,
                        });
                    }
                }

                return createdUser;
            });
        } else if (!user.isEmailVerified || !user.phoneNo || !user.countryCode) {
            user = await prisma.user.update({
                where: { uid: user.uid },
                data: {
                    isEmailVerified: true,
                    phoneNo: user.phoneNo || phoneValidation.phoneNo,
                    countryCode: user.countryCode || phoneValidation.countryCode,
                },
                include: {
                    merchant: true,
                },
            });
        }

        const { token } = await issueAuthResponse(user, req, sessionBody, 'EMAIL');
        const formattedUser = (await fetchFormattedAuthUser(user.uid)) || user;

        return returnFormatter(
            true,
            signupVerifiedMessage,
            authSuccessResponseFormatter(formattedUser, token),
        );
    } catch (error) {
        console.error('verifyEmailOtpHelper error :', error);
        return returnFormatter(false, failedToVerifyOtpMessage, error);
    }
};

export const signinEmailHelper = async ({ email, password, portal, role, targetPortal, ...sessionBody }, req = null) => {
    try {
        if (!email || !password) {
            return returnFormatter(false, emailAndPasswordRequiredMessage, null);
        }

        const authMode = await resolveMerchantAuthMode({ email, password, portal, role, targetPortal, ...sessionBody }, req, {
            merchantId: req?.tenantMerchantId || req?.headers?.['x-merchant-id'] || null,
        });
        if (!authMode.status) return authMode;

        const cleanEmail = String(email).trim().toLowerCase();
        const user = await prisma.user.findFirst({
            where: {
                email: cleanEmail,
                ...(authMode.data.merchantId ? { merchantId: authMode.data.merchantId } : {}),
                isDeleted: false,
            },
            include: {
                merchant: true,
            },
        });

        const isPublicUserRole = ['PASSENGER', 'DRIVER'].includes(normalizeRBACRole(user?.userRole));
        if (authMode.data.emailOtpEnabled && !isPublicUserRole) {
            return returnFormatter(false, emailOtpAuthRequiredMessage, null);
        }

        if (!user || !user.password) {
            return returnFormatter(false, userNotFoundOrPasswordNotRegisteredMessage, null);
        }

        const match = await bcrypt.compare(password, user.password);

        if (!match) {
            return returnFormatter(false, invalidCredentialsMessage, null);
        }

        const normalizedRole = normalizeRBACRole(user.userRole);

        // Detect if the signin request is targeting the Admin Panel
        const explicitPortal = String(portal || targetPortal || role || req?.headers?.['x-portal'] || '').trim().toUpperCase();
        const isAdminPortalTarget = explicitPortal === 'ADMIN' || req?.baseUrl?.includes('/admin');

        if (isAdminPortalTarget) {
            // Role conflict: Merchant account attempting to sign in to Admin Panel
            if (normalizedRole.startsWith('MERCHANT_') || normalizedRole === 'MERCHANT') {
                return returnFormatter(
                    false,
                    'Access denied: Merchant accounts cannot sign in to the Admin Panel. Please use the Merchant Portal to log in.',
                    {
                        userRole: user.userRole,
                        attemptedPortal: 'ADMIN',
                        allowedPortal: 'MERCHANT',
                        portalUrl: process.env.MERCHANT_PORTAL_URL || 'https://merchant.cabalyst.com/sign-in',
                    },
                    'RoleConflictError'
                );
            }

            // Role conflict: Customer / Driver account attempting to sign in to Admin Panel
            if (['PASSENGER', 'DRIVER', 'USER', 'RIDER'].includes(normalizedRole)) {
                return returnFormatter(
                    false,
                    'Access denied: Customer and Driver accounts cannot sign in to the Admin Panel. Please use the mobile application.',
                    {
                        userRole: user.userRole,
                        attemptedPortal: 'ADMIN',
                        allowedPortal: 'MOBILE_APP',
                    },
                    'RoleConflictError'
                );
            }

            if (!['SUPER_ADMIN', 'ADMIN', 'STAFF'].includes(normalizedRole)) {
                return returnFormatter(
                    false,
                    'Access denied: You do not have administrator privileges to access the Admin Panel.',
                    {
                        userRole: user.userRole,
                        attemptedPortal: 'ADMIN',
                    },
                    'RoleConflictError'
                );
            }
        }

        // On user signin endpoint (/v1/auth/signin-email):
        // Merchant accounts must NOT use user login; they must use Merchant Portal
        if (normalizedRole.startsWith('MERCHANT_') || normalizedRole === 'MERCHANT') {
            return returnFormatter(
                false,
                'Access denied: Merchant accounts cannot sign in from the user login portal. Please use the Merchant Portal to log in.',
                {
                    userRole: user.userRole,
                    attemptedPortal: 'USER_APP',
                    allowedPortal: 'MERCHANT',
                    portalUrl: process.env.MERCHANT_PORTAL_URL || 'https://merchant.cabalyst.com/sign-in',
                },
                'RoleConflictError'
            );
        }

        // Admin accounts must NOT use user login; they must use Admin Panel
        if (['SUPER_ADMIN', 'ADMIN', 'STAFF'].includes(normalizedRole)) {
            if (!isAdminPortalTarget) {
                return returnFormatter(
                    false,
                    'Access denied: Platform Admin accounts cannot sign in from the user login portal. Please use the Admin Panel to log in.',
                    {
                        userRole: user.userRole,
                        attemptedPortal: 'USER_APP',
                        allowedPortal: 'ADMIN',
                        portalUrl: process.env.ADMIN_PORTAL_URL || 'https://cabalystadmin.netlify.app/sign-in',
                    },
                    'RoleConflictError'
                );
            }

            if (!isActiveAccount(user)) {
                return returnFormatter(false, 'Your admin account is inactive or suspended. Please contact platform administration.', null);
            }
        }

        const { token } = await issueAuthResponse(user, req, sessionBody, 'EMAIL');
        const formattedUser = (await fetchFormattedAuthUser(user.uid)) || user;

        return returnFormatter(
            true,
            signinSuccessfulMessage,
            authSuccessResponseFormatter(formattedUser, token),
        );
    } catch (error) {
        console.error('signinEmailHelper error :', error);
        return returnFormatter(false, signinFailedMessage, error);
    }
};

export const signOutHelper = async (authorizationHeader) => {
    try {
        const token = authorizationHeader && authorizationHeader.split(' ')[1];

        if (!token) {
            return returnFormatter(false, authorizationTokenNotFoundMessage, null);
        }

        try {
            const payload = verifyAppToken(token);
            await signOutAppSession(payload);
        } catch (error) {
            if (error.name !== 'TokenExpiredError') {
                throw error;
            }
        }

        await expireAppToken(token);

        return returnFormatter(true, signedOutSuccessfullyMessage, null);
    } catch (error) {
        console.error('signOutHelper error :', error);
        return returnFormatter(false, signOutErrorMessage, error);
    }
};

export const socialAuthHelper = async ({
    idToken,
    firebaseIdToken,
    token,
    provider,
    role = 'PASSENGER',
    ...sessionBody
}, req = null) => {
    try {
        const firebaseToken = idToken || firebaseIdToken || token;

        if (!firebaseToken || typeof firebaseToken !== 'string') {
            return returnFormatter(false, socialIdTokenRequiredMessage, null);
        }

        let decoded;
        const normalizedProviderInput = normalizeSocialProvider(provider);

        // If explicitly Google, try verifying the OAuth token directly with Google endpoints
        if (normalizedProviderInput === 'GOOGLE') {
            const adminSetting = await prisma.adminSetting.findFirst({ select: { googleAuthClientId: true } });
            if (adminSetting?.googleAuthClientId) {
                try {
                    let response;
                    let aud;

                    // Support both access tokens (ya29.) and JWT ID tokens (eyJ...)
                    if (firebaseToken.startsWith('ya29.')) {
                        response = await axios.get(`https://oauth2.googleapis.com/tokeninfo?access_token=${firebaseToken}`);
                        aud = response.data.aud;

                        // For access tokens, we fetch user info separately if needed, but tokeninfo sometimes provides enough.
                        // We will fallback to userinfo if tokeninfo doesn't have name/picture
                        if (response.data.aud && adminSetting.googleAuthClientId.includes(response.data.aud)) {
                            const userInfo = await axios.get(`https://www.googleapis.com/oauth2/v3/userinfo`, {
                                headers: { Authorization: `Bearer ${firebaseToken}` }
                            });
                            decoded = {
                                uid: userInfo.data.sub || response.data.sub,
                                email: userInfo.data.email || response.data.email,
                                name: userInfo.data.name,
                                picture: userInfo.data.picture,
                            };
                        }
                    } else {
                        response = await axios.get(`https://oauth2.googleapis.com/tokeninfo?id_token=${firebaseToken}`);
                        aud = response.data.aud;

                        if (response.data.aud && adminSetting.googleAuthClientId.includes(response.data.aud)) {
                            decoded = {
                                uid: response.data.sub,
                                email: response.data.email,
                                name: response.data.name,
                                picture: response.data.picture,
                            };
                        }
                    }

                    if (!decoded) {
                        return returnFormatter(false, "Invalid Google Auth Client ID mismatch.", null);
                    }
                } catch (e) {
                    console.warn("Direct Google Token verification failed, falling back to Firebase verification", e?.response?.data || e.message);
                }
            }
        }

        // Fallback to Firebase Verification if not handled directly above
        if (!decoded) {
            try {
                await ensureFirebaseInitialized();
                decoded = await admin.auth().verifyIdToken(firebaseToken);
            } catch (err) {
                return returnFormatter(false, "Invalid authentication token: " + err.message, null);
            }
        }

        const normalizedProvider = normalizeSocialProvider(provider, decoded);

        if (!normalizedProvider) {
            return returnFormatter(false, socialProviderRequiredMessage, null);
        }

        if (!isPublicAuthRoleAllowed(role)) {
            return returnFormatter(false, merchantPublicAuthNotAllowedMessage, null);
        }

        let user = await prisma.user.findFirst({
            where: { providerId: decoded.uid },
            include: {
                merchant: true,
            },
        });

        if (!user && decoded.email) {
            user = await prisma.user.findUnique({
                where: { email: decoded.email },
                include: {
                    merchant: true,
                },
            });
        }

        if (user && !user.providerId) {
            user = await prisma.user.update({
                where: { uid: user.uid },
                data: {
                    providerId: decoded.uid,
                    provider: user.provider || normalizedProvider.toUpperCase(),
                    ...(!user.fullName && (decoded.name || decoded.displayName)
                        ? { fullName: decoded.name || decoded.displayName }
                        : {}),
                    ...(!user.profileImage && decoded.picture ? { profileImage: decoded.picture } : {}),
                },
                include: {
                    merchant: true,
                },
            });
        }

        const authMode = await resolveMerchantAuthMode({ idToken, firebaseIdToken, token, provider, role, ...sessionBody }, req, {
            merchantId: user?.merchantId || null,
            requireMerchant: !user,
        });
        if (!authMode.status) return authMode;

        if (user && authMode.data.merchantId && user.merchantId !== authMode.data.merchantId) {
            return returnFormatter(false, userAlreadyExistsMessage, null);
        }

        if (!user) {
            user = await prisma.user.create({
                data: createSocialUserFormatter({
                    decoded,
                    provider: normalizedProvider,
                    role,
                    merchantId: authMode.data.merchantId,
                }),
                include: {
                    merchant: true,
                },
            });
        }

        const { token: appToken } = await issueAuthResponse(user, req, sessionBody, normalizedProvider);

        return returnFormatter(
            true,
            authSuccessfulMessage,
            authSuccessResponseFormatter(user, appToken),
        );
    } catch (error) {
        console.error('socialAuthHelper error :', error);
        return returnFormatter(false, socialAuthFailedMessage, error);
    }
};

export const sendLinkHelper = async (reqBody, req) => {
    try {
        const result = sendLinkSchema.safeParse(reqBody);

        if (!result.success) {
            return returnFormatter(false, validationFailedMessage, result.error.issues);
        }

        const { email } = result.data;

        const user = await prisma.user.findUnique({
            where: { email },
        });

        if (!user) {
            return returnFormatter(false, userNotFoundMessage, null);
        }

        const reqIp = getRequestIp(req);

        const payload = passwordResetTokenPayloadFormatter({
            email,
            role: toCamelCaseEnum(user.userRole),
            ip: reqIp,
        });

        const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
        const signature = crypto.createHmac('sha256', key).update(payloadB64).digest('hex');
        const token = `${payloadB64}.${signature}`;

        const hashedToken = await bcrypt.hash(token, 10);
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

        await prisma.$transaction(async (tx) => {
            await tx.restorePassword.deleteMany({
                where: { email },
            });

            await tx.restorePassword.create({
                data: passwordResetRecordFormatter({
                    email,
                    token: hashedToken,
                    expiresAt,
                }),
            });
        });

        await sendResetPasswordLink(email, token, {
            merchantId: user.merchantId,
            userRole: user.userRole,
        });

        return returnFormatter(true, passwordResetLinkSentMessage, { expiresAt });
    } catch (error) {
        console.error('sendLinkHelper error :', error);
        return returnFormatter(false, internalServerErrorMessage, error);
    }
};

export const passwordResetHelper = async (reqBody, req) => {
    try {
        const result = passwordResetSchema.safeParse(reqBody);

        if (!result.success) {
            return returnFormatter(false, validationFailedMessage, result.error.issues);
        }

        const { token, newPassword, onboarding } = result.data;
        const onboardingFlag = onboarding || false;

        const [payloadB64, signature] = token.split('.');

        if (!payloadB64 || !signature) {
            return returnFormatter(false, invalidTokenFormatMessage, null);
        }

        const expectedSignature = crypto.createHmac('sha256', key).update(payloadB64).digest('hex');

        if (signature !== expectedSignature) {
            return returnFormatter(false, invalidTokenSignatureMessage, null);
        }

        const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
        const { email, ip: tokenIp } = payload;

        const reqIp = getRequestIp(req);

        if (!onboardingFlag && tokenIp && reqIp !== tokenIp) {
            return returnFormatter(false, ipMismatchMessage, null);
        }

        const restoreRecord = await prisma.restorePassword.findFirst({
            where: { email, used: false },
            orderBy: { createdAt: 'desc' },
        });

        if (!restoreRecord) {
            return returnFormatter(false, tokenNotFoundOrAlreadyUsedMessage, null);
        }

        const isMatch = await bcrypt.compare(token, restoreRecord.token);

        if (!isMatch) {
            return returnFormatter(false, invalidTokenMessage, null);
        }

        if (new Date() > restoreRecord.expiresAt) {
            return returnFormatter(false, tokenExpiredMessage, null);
        }

        const hashedPassword = await bcrypt.hash(newPassword, 10);

        await prisma.$transaction(async (tx) => {
            const userRecord = await tx.user.findUnique({
                where: { email },
                select: {
                    employeeProfile: {
                        select: {
                            eid: true,
                        },
                    },
                    merchantEmployeeProfile: {
                        select: {
                            eid: true,
                        },
                    },
                },
            });

            const updateData = passwordUpdateFormatter(hashedPassword);

            if (!userRecord?.employeeProfile?.eid) {
                delete updateData.employeeProfile;
            }

            if (userRecord?.merchantEmployeeProfile?.eid) {
                updateData.merchantEmployeeProfile = {
                    update: {
                        status: 'ACTIVE',
                    },
                };
            }

            await tx.user.update({
                where: { email },
                data: updateData,
            });

            await tx.restorePassword.update({
                where: { id: restoreRecord.id },
                data: restorePasswordUsedFormatter(),
            });
        });

        return returnFormatter(true, passwordResetSuccessfulMessage, null);
    } catch (error) {
        console.error('passwordResetHelper error :', error);
        return returnFormatter(false, internalServerErrorMessage, error);
    }
};

export const verifyPasswordTokenHelper = async (reqBody, req) => {
    try {
        const { token, onboarding } = reqBody;
        const onboardingFlag = onboarding || false;

        if (!token) {
            return returnFormatter(false, tokenRequiredMessage, null);
        }

        const [payloadB64, signature] = token.split('.');

        if (!payloadB64 || !signature) {
            return returnFormatter(false, invalidTokenFormatMessage, null);
        }

        const expectedSignature = crypto.createHmac('sha256', key).update(payloadB64).digest('hex');

        if (signature !== expectedSignature) {
            return returnFormatter(false, invalidTokenSignatureMessage, null);
        }

        const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
        const { email, ip: tokenIp } = payload;

        const reqIp = getRequestIp(req);

        if (!onboardingFlag && tokenIp && reqIp !== tokenIp) {
            return returnFormatter(false, ipMismatchMessage, null);
        }

        const restoreRecord = await prisma.restorePassword.findFirst({
            where: { email, used: false },
            orderBy: { createdAt: 'desc' },
        });

        if (!restoreRecord) {
            return returnFormatter(false, resetTokenAlreadyUsedOrExpiredMessage, null);
        }

        const isMatch = await bcrypt.compare(token, restoreRecord.token);

        if (!isMatch) {
            return returnFormatter(false, invalidTokenMessage, null);
        }

        if (new Date() > restoreRecord.expiresAt) {
            return returnFormatter(false, tokenExpiredMessage, null);
        }

        return returnFormatter(true, tokenValidMessage, { email });
    } catch (error) {
        console.error('verifyPasswordTokenHelper error :', error);
        return returnFormatter(false, internalServerErrorMessage, error);
    }
};

export const forgotUserPasswordHelper = async (payload = {}) => {
    const { email } = payload;
    const result = await forgotPasswordCore(
        email,
        ['PASSENGER', 'DRIVER'],
        'user'
    );

    if (!result.status && result.message === 'Email is not registered as an authorized user account.') {
        return returnFormatter(false, 'Email is not registered.', null);
    }
    if (!result.status && result.message === 'Account is inactive or blocked.') {
        return returnFormatter(false, 'User account is inactive or blocked.', null);
    }

    return result;
};

export const verifyUserOtpHelper = async (payload = {}) => {
    const { sessionToken, otp } = payload;
    return verifyOtpCore(sessionToken, otp);
};

export const resetUserPasswordHelper = async (payload = {}) => {
    const { token, newPassword, confirmPassword } = payload;

    if (confirmPassword !== undefined && confirmPassword !== null) {
        if (String(newPassword) !== String(confirmPassword)) {
            return returnFormatter(false, "Passwords don't match", null);
        }
    }

    return resetPasswordCore(token, newPassword);
};

const changeUserPasswordSchema = z.object({
    currentPassword: z.string().min(1, 'Current password is required.'),
    newPassword: z.string().min(6, 'New password must be at least 6 characters long.'),
    confirmPassword: z.string().min(6, 'Confirm password must be at least 6 characters long.').optional(),
});

export const changeUserPasswordHelper = async (userId, payload = {}) => {
    try {
        const validated = changeUserPasswordSchema.parse(payload);
        const { currentPassword, newPassword, confirmPassword } = validated;

        if (confirmPassword !== undefined && confirmPassword !== null) {
            if (String(newPassword) !== String(confirmPassword)) {
                return returnFormatter(false, "Passwords don't match", null);
            }
        }

        const user = await prisma.user.findUnique({
            where: { uid: userId },
        });

        if (!user || !user.password) {
            return returnFormatter(false, 'User not found or password not configured.', null);
        }

        const match = await bcrypt.compare(String(currentPassword), user.password);
        if (!match) {
            return returnFormatter(false, 'Invalid current password.', null);
        }

        if (String(currentPassword) === String(newPassword)) {
            return returnFormatter(false, 'New password cannot be the same as current password.', null);
        }

        const hashedPassword = await bcrypt.hash(String(newPassword), 10);

        await prisma.user.update({
            where: { uid: userId },
            data: { password: hashedPassword },
        });

        return returnFormatter(true, 'Password changed successfully.', null);
    } catch (error) {
        if (error instanceof z.ZodError) {
            return returnFormatter(false, error.issues[0]?.message || 'Validation failed.', error.issues);
        }
        console.error('changeUserPasswordHelper error:', error);
        return returnFormatter(false, 'Failed to change password.', error.message);
    }
};

export const sendMsg91PhoneOtpHelper = async ({ phone, dialCode, countryCode }, req = null) => {
    try {
        const effectiveDialCode = countryCode || dialCode || DEFAULT_COUNTRY_CODE;
        console.log(`[AUTH-MSG91] sendMsg91PhoneOtpHelper called with phone: "${phone}", dialCode: "${effectiveDialCode}"`);
        if (!phone) {
            return returnFormatter(false, "Phone and dial code are required", null);
        }

        const phoneNormalized = normalizePhoneWithCountryCode(phone, effectiveDialCode, DEFAULT_COUNTRY_CODE);
        const resolvedCountryCode = phoneNormalized.countryCode || normalizeDialCode(effectiveDialCode, DEFAULT_COUNTRY_CODE);
        const cleanDialCode = resolvedCountryCode.replace('+', '');
        const cleanPhone = phoneNormalized.ok ? phoneNormalized.localPhoneNo : String(phone).replace(/\D/g, '');
        const fullNumber = `${cleanDialCode}${cleanPhone}`;
        const phoneCandidates = buildPhoneLookupCandidates(phone, resolvedCountryCode, DEFAULT_COUNTRY_CODE);

        const tenantMerchantId = req?.tenantMerchantId || req?.headers?.['x-merchant-id'] || null;

        // Check if user exists in database under this merchant before dispatching OTP
        const existingUser = await prisma.user.findFirst({
            where: {
                phoneNo: { in: phoneCandidates },
                ...(tenantMerchantId ? { merchantId: tenantMerchantId } : {}),
                isDeleted: false,
            },
            select: {
                uid: true,
                userRole: true,
                merchantId: true,
            },
        });

        // Prevent admin accounts from authenticating via passenger phone OTP
        if (existingUser && (existingUser.userRole === 'SUPER_ADMIN' || existingUser.userRole === 'ADMIN')) {
            return returnFormatter(
                false,
                "This phone number is registered as an Administrator account. Please use the Admin Portal.",
                null
            );
        }

        console.log(`[AUTH-MSG91] Requesting sendOtpSms for fullNumber: "${fullNumber}", tenantMerchantId: ${tenantMerchantId || null}`);
        const response = await sendOtpSms(fullNumber, null, tenantMerchantId || null);
        console.log(`[AUTH-MSG91] sendOtpSms response:`, JSON.stringify(response));

        if (response?.type === "error") {
            return returnFormatter(false, response.message || "Failed to send OTP via MSG91", response.error);
        }

        return returnFormatter(true, "OTP sent successfully to phone", {
            ...response,
            isNewUser: !existingUser,
        });
    } catch (error) {
        console.error("[AUTH-MSG91] sendMsg91PhoneOtpHelper error:", error);
        return returnFormatter(false, "Failed to send OTP", error);
    }
};

export const msg91PhoneSignInHelper = async ({ phone, dialCode = '+91', countryCode = null, otp, role = 'PASSENGER', ...sessionBody }, req = null) => {
    try {
        if (!phone || !otp) {
            return returnFormatter(false, "Phone and OTP are required", null);
        }

        const effectiveDialCode = countryCode || dialCode || DEFAULT_COUNTRY_CODE;
        const phoneValidation = normalizePhoneWithCountryCode(phone, effectiveDialCode, DEFAULT_COUNTRY_CODE);
        const resolvedCountryCode = phoneValidation.countryCode || normalizeDialCode(effectiveDialCode, DEFAULT_COUNTRY_CODE);
        const cleanDialCode = resolvedCountryCode.replace('+', '');
        const cleanPhone = phoneValidation.ok ? phoneValidation.localPhoneNo : String(phone).replace(/\D/g, '');
        const fullNumber = `${cleanDialCode}${cleanPhone}`;
        const resolvedPhoneNo = phoneValidation.ok ? phoneValidation.phoneNo : `+${fullNumber}`;

        // Verify OTP with MSG91
        const verifyResponse = await verifyMsg91Otp(fullNumber, otp);
        if (verifyResponse?.type === "error") {
            return returnFormatter(false, verifyResponse.message || "Invalid OTP", verifyResponse.error);
        }

        // Phone verified successfully
        const normalizedRole = normalizeRBACRole(role);
        if (normalizedRole === 'DRIVER') {
            return driverMsg91PhoneSignInHelper({ phone, dialCode: resolvedCountryCode, otp, ...sessionBody }, req);
        }

        const phoneCandidates = buildPhoneLookupCandidates(phone, resolvedCountryCode, DEFAULT_COUNTRY_CODE);

        const authMode = await resolveMerchantAuthMode({ phoneNo: resolvedPhoneNo, role: normalizedRole, ...sessionBody }, req, {
            merchantId: req?.tenantMerchantId || req?.headers?.['x-merchant-id'] || null,
            requireMerchant: true,
        });

        if (!authMode.status) return authMode;

        const targetMerchantId = authMode.data.merchantId;

        let user = await prisma.user.findFirst({
            where: {
                phoneNo: { in: phoneCandidates },
                ...(targetMerchantId ? { merchantId: targetMerchantId } : {}),
                userRole: normalizedRole,
                isDeleted: false,
            },
            include: { merchant: true, passengerProfile: true },
        });

        if (user) {
            if (user.userRole === 'SUPER_ADMIN' || user.userRole === 'ADMIN') {
                return returnFormatter(
                    false,
                    "This phone number is registered as an Administrator account. Please use the Admin Portal.",
                    null
                );
            }
        }

        const isNewUser = !user || !user.fullName || !String(user.fullName).trim();

        if (!user) {
            const generatedReferralCode = normalizedRole === 'PASSENGER'
                ? await getUniqueReferralCode('Passenger')
                : null;
            const rideOtp = normalizedRole === 'PASSENGER'
                ? generateRideOtpFormatter()
                : null;

            user = await prisma.$transaction(async (tx) => {
                const createdUser = await tx.user.create({
                    data: {
                        ...createPhoneUserFormatter({
                            phoneNo: resolvedPhoneNo,
                            countryCode: resolvedCountryCode,
                            role: normalizedRole,
                            merchantId: authMode.data.merchantId,
                        }),
                        isPhoneVerified: true,
                        ...(generatedReferralCode ? { referralCode: generatedReferralCode } : {}),
                    },
                    include: { merchant: true },
                });

                if (normalizedRole === 'PASSENGER') {
                    await tx.passengerProfile.create({
                        data: {
                            user: { connect: { uid: createdUser.uid } },
                            firstName: 'Passenger',
                            gender: null,
                            dateOfBirth: null,
                            rideOtp,
                            referralCode: generatedReferralCode,
                            status: 'ACTIVE',
                            onboardingStatus: false,
                        },
                    });
                }

                return tx.user.findUnique({
                    where: { uid: createdUser.uid },
                    include: { merchant: true, passengerProfile: true },
                });
            });
        } else if (user.phoneNo !== resolvedPhoneNo || !user.countryCode) {
            user = await prisma.user.update({
                where: { uid: user.uid },
                data: {
                    phoneNo: resolvedPhoneNo,
                    countryCode: user.countryCode || resolvedCountryCode,
                },
                include: { merchant: true, passengerProfile: true },
            });
        }

        if (!isActiveAccount(user)) {
            return returnFormatter(false, accountInactiveMessage, null);
        }

        const { token: appToken } = await issueAuthResponse(user, req, sessionBody, 'MOBILE');

        return returnFormatter(
            true,
            authenticationSuccessfulMessage,
            {
                ...authSuccessResponseFormatter(user, appToken),
                isNewUser,
            },
        );
    } catch (error) {
        console.error("msg91PhoneSignInHelper error:", error);
        return returnFormatter(false, "Failed to sign in with phone", error);
    }
};

export const sendSignupPhoneOtpHelper = async ({ phone, dialCode = '+91', countryCode = null }, req = null) => {
    try {
        const effectiveDialCode = countryCode || dialCode || DEFAULT_COUNTRY_CODE;
        console.log(`[AUTH-SIGNUP-OTP] sendSignupPhoneOtpHelper called with phone: "${phone}", dialCode: "${effectiveDialCode}"`);
        if (!phone) {
            return returnFormatter(false, "Phone number is required", null);
        }

        const phoneNormalized = normalizePhoneWithCountryCode(phone, effectiveDialCode, DEFAULT_COUNTRY_CODE);
        const resolvedCountryCode = phoneNormalized.countryCode || normalizeDialCode(effectiveDialCode, DEFAULT_COUNTRY_CODE);
        const cleanDialCode = resolvedCountryCode.replace('+', '');
        const cleanPhone = phoneNormalized.ok ? phoneNormalized.localPhoneNo : String(phone).replace(/\D/g, '');
        const fullNumber = `${cleanDialCode}${cleanPhone}`;
        const phoneCandidates = buildPhoneLookupCandidates(phone, resolvedCountryCode, DEFAULT_COUNTRY_CODE);

        const existingUser = await prisma.user.findFirst({
            where: {
                phoneNo: { in: phoneCandidates },
                isDeleted: false,
            },
            select: {
                uid: true,
            },
        });

        if (existingUser) {
            return returnFormatter(false, "This mobile number is already registered. Please sign in instead.", null);
        }

        const tenantMerchantId = req?.tenantMerchantId;
        const response = await sendOtpSms(fullNumber, null, tenantMerchantId || null);

        if (response?.type === "error") {
            return returnFormatter(false, response.message || "Failed to send OTP via MSG91", response.error);
        }

        return returnFormatter(true, "OTP sent successfully for phone verification", response);
    } catch (error) {
        console.error("[AUTH-SIGNUP-OTP] sendSignupPhoneOtpHelper error:", error);
        return returnFormatter(false, "Failed to send OTP", error);
    }
};

export const sendEmailVerificationOtpHelper = async ({ email }, req = null) => {
    try {
        if (!email) {
            return returnFormatter(false, "Email is required", null);
        }

        const emailValidation = validateRealEmailAddress(email);
        if (!emailValidation.ok) {
            return returnFormatter(false, emailValidation.message || realEmailAddressInvalidMessage, null);
        }

        const cleanEmail = emailValidation.value;
        const otp = generateOtpFormatter();
        const otpHash = await bcrypt.hash(otp, 10);
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

        await prisma.otp.create({
            data: {
                email: cleanEmail,
                otpHash,
                expiresAt,
                identifier: 'EMAIL',
                purpose: 'VERIFY_EMAIL',
            },
        });

        const tenantMerchantId = req?.tenantMerchantId || req?.headers?.['x-merchant-id'] || null;
        await sendEmailVerificationOtpEmail(cleanEmail, otp, { merchantId: tenantMerchantId });

        return returnFormatter(true, "Verification OTP sent to email successfully.", {
            email: cleanEmail,
            expiresInMinutes: 10,
        });
    } catch (error) {
        console.error("sendEmailVerificationOtpHelper error:", error);
        return returnFormatter(false, error.message || "Failed to send email verification OTP", error);
    }
};

export const verifyEmailVerificationOtpHelper = async ({ email, otp }, req = null) => {
    try {
        if (!email || !otp) {
            return returnFormatter(false, "Email and OTP are required", null);
        }

        const emailValidation = validateRealEmailAddress(email);
        if (!emailValidation.ok) {
            return returnFormatter(false, emailValidation.message || realEmailAddressInvalidMessage, null);
        }

        const cleanEmail = emailValidation.value;

        const otpRecord = await prisma.otp.findFirst({
            where: {
                email: cleanEmail,
                used: false,
                expiresAt: { gt: new Date() },
                identifier: 'EMAIL',
            },
            orderBy: { createdAt: 'desc' },
        });

        if (!otpRecord) {
            return returnFormatter(false, "Invalid or expired OTP. Please request a new OTP.", null);
        }

        const match = await bcrypt.compare(String(otp).trim(), otpRecord.otpHash);
        if (!match) {
            return returnFormatter(false, "Invalid OTP.", null);
        }

        await prisma.otp.update({
            where: { id: otpRecord.id },
            data: { used: true },
        });

        await prisma.user.updateMany({
            where: { email: cleanEmail },
            data: { isEmailVerified: true },
        });

        return returnFormatter(true, "Email verified successfully.", {
            email: cleanEmail,
            isEmailVerified: true,
        });
    } catch (error) {
        console.error("verifyEmailVerificationOtpHelper error:", error);
        return returnFormatter(false, error.message || "Failed to verify email OTP", error);
    }
};

export const onboardingUserHelper = async ({ fullName, email, dob, dateOfBirth, gender, referralCode, referredByCode, referredBy }, req = null) => {
    try {
        const userId = req?.user?.uid || req?.body?.userId;
        if (!userId) {
            return returnFormatter(false, "User authentication required", null);
        }

        if (!fullName || !String(fullName).trim()) {
            return returnFormatter(false, "Full Name is required", null);
        }

        const trimmedFullName = String(fullName).trim();
        const computedFirstName = trimmedFullName.split(' ')[0] || trimmedFullName;
        const computedLastName = trimmedFullName.split(' ').slice(1).join(' ') || null;

        const user = await prisma.user.findUnique({
            where: { uid: userId },
            include: { passengerProfile: true },
        });

        if (!user) {
            return returnFormatter(false, "User not found", null);
        }

        let cleanEmail = null;
        if (email) {
            const emailValidation = validateRealEmailAddress(email);
            if (!emailValidation.ok) {
                return returnFormatter(false, emailValidation.message || realEmailAddressInvalidMessage, null);
            }
            cleanEmail = emailValidation.value;

            const existingEmailUser = await prisma.user.findFirst({
                where: {
                    email: cleanEmail,
                    merchantId: user.merchantId,
                    uid: { not: userId },
                    isDeleted: false,
                },
            });
            if (existingEmailUser) {
                return returnFormatter(false, "Email address is already in use by another account under this merchant.", null);
            }
        }

        const resolvedDobValue = dob || dateOfBirth;
        let parsedDob = null;
        if (resolvedDobValue) {
            const d = new Date(resolvedDobValue);
            if (!isNaN(d.getTime())) {
                parsedDob = d;
            }
        }

        let normalizedGender = null;
        if (gender) {
            const g = String(gender).toUpperCase();
            if (['MALE', 'FEMALE', 'OTHER'].includes(g)) {
                normalizedGender = g;
            }
        }

        // ── Incoming Referrer Code Handling ──────────────────────────────────
        const incomingReferralCode = String(
            referralCode ||
            referredByCode ||
            referredBy ||
            req?.body?.referralCode ||
            req?.body?.referredByCode ||
            req?.body?.referredBy ||
            req?.headers?.['x-referral-code'] ||
            req?.headers?.['x-referred-by-code'] ||
            ''
        ).trim() || null;

        let referrer = null;
        const tenantMerchantId = req?.tenantMerchantId || req?.headers?.['x-merchant-id'] || null;
        let effectiveMerchantId = tenantMerchantId || user.merchantId || null;

        if (incomingReferralCode) {
            const referralType = user.userRole === 'DRIVER' ? 'DRIVER' : 'RIDER';
            referrer = await resolveReferrerByCode(referralType, incomingReferralCode, prisma);
            if (!referrer) {
                return returnFormatter(false, invalidReferralCodeMessage, null);
            }

            if (referrer.uid === userId) {
                return returnFormatter(false, referralSelfUseMessage, null);
            }

            if (!effectiveMerchantId && referrer.merchantId) {
                effectiveMerchantId = referrer.merchantId;
            }

            if (referrer.merchantId && effectiveMerchantId && referrer.merchantId !== effectiveMerchantId) {
                return returnFormatter(false, "Referral code belongs to a different merchant partner.", null);
            }

            if (effectiveMerchantId) {
                const referralValidation = await validateReferralForUser({
                    referralType,
                    referralCode: incomingReferralCode,
                    refereeUserId: userId,
                    merchantId: effectiveMerchantId,
                }, prisma);

                if (!referralValidation.status) {
                    return referralValidation;
                }
            }
        }

        // ── User's Own Shareable Referral Code ────────────────────────────────
        let userOwnReferralCode = user.referralCode || user.passengerProfile?.referralCode;
        if (!userOwnReferralCode && user.userRole === 'PASSENGER') {
            userOwnReferralCode = await getUniqueReferralCode(computedFirstName);
        }

        const updatedUser = await prisma.$transaction(async (tx) => {
            const userUpdateData = {
                fullName: trimmedFullName,
                ...(cleanEmail ? { email: cleanEmail, isEmailVerified: false } : {}),
                ...(userOwnReferralCode ? { referralCode: userOwnReferralCode } : {}),
                ...(incomingReferralCode ? { referredBy: incomingReferralCode } : {}),
                ...(!user.merchantId && effectiveMerchantId ? { merchantId: effectiveMerchantId } : {}),
            };

            await tx.user.update({
                where: { uid: userId },
                data: userUpdateData,
            });

            if (user.userRole === 'PASSENGER') {
                const rideOtp = user.passengerProfile?.rideOtp || generateRideOtpFormatter();
                await tx.passengerProfile.upsert({
                    where: { passengerId: userId },
                    create: {
                        user: { connect: { uid: userId } },
                        firstName: computedFirstName,
                        lastName: computedLastName,
                        dateOfBirth: parsedDob,
                        gender: normalizedGender,
                        rideOtp,
                        referralCode: userOwnReferralCode || `PASS_${Date.now().toString().slice(-4)}`,
                        status: 'ACTIVE',
                        onboardingStatus: true,
                    },
                    update: {
                        firstName: computedFirstName,
                        lastName: computedLastName,
                        ...(parsedDob ? { dateOfBirth: parsedDob } : {}),
                        ...(normalizedGender ? { gender: normalizedGender } : {}),
                        onboardingStatus: true,
                        ...(userOwnReferralCode ? { referralCode: userOwnReferralCode } : {}),
                    },
                });
            }

            // Record Referral Entry in database ledger
            if (incomingReferralCode && effectiveMerchantId) {
                const referralType = user.userRole === 'DRIVER' ? 'DRIVER' : 'RIDER';
                const referralResult = await createReferralFromCode({
                    referralType,
                    referralCode: incomingReferralCode,
                    refereeUserId: userId,
                    merchantId: effectiveMerchantId,
                }, tx);

                if (!referralResult.status && !referralResult.data?.alreadyRecorded) {
                    throw Object.assign(new Error(referralResult.message), {
                        referralResult,
                    });
                }
            }

            return tx.user.findUnique({
                where: { uid: userId },
                include: {
                    passengerProfile: true,
                    merchant: {
                        select: {
                            merchantId: true,
                            name: true,
                            code: true,
                        },
                    },
                },
            });
        });

        return returnFormatter(true, "User onboarding completed successfully.", {
            user: updatedUser,
            appliedReferral: incomingReferralCode ? {
                referralCode: incomingReferralCode,
                status: 'APPLIED',
            } : null,
        });
    } catch (error) {
        console.error("onboardingUserHelper error:", error);
        return returnFormatter(false, error.message || "Failed to complete onboarding", error);
    }
};

