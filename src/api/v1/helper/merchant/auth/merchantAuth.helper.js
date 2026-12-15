import jwt from 'jsonwebtoken';
import { sendOtpEmail, sendMerchantAccountCreatedEmail } from '../../../utills/mail.js';
import bcrypt from 'bcrypt';
import { z } from 'zod';

import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { createEmailUserFormatter } from '../../../formatters/user/auth/auth.formatter.js';
import { buildSessionMetadata, issueAppSession, signOutAppSession } from '../../auth/session.helper.js';
import { notifySessionsReplaced } from '../../../socket/socket.server.js';
import { generateAppToken, expireAppToken, verifyAppToken } from '../../../utills/jwt.js';
import { normalizeRBACRole } from '../../../constants/rbac.constant.js';
import { MERCHANT_ROLES } from '../../../constants/merchant.constant.js';
import { isActiveAccount } from '../../../helper/rbac/rbac.helper.js';
import {
    buildMerchantAccessSnapshot,
    buildMerchantProfileWithAccessWithOptions,
    loadMerchantAccessSnapshot,
} from '../access/merchantAccess.helper.js';
import { getMerchantApiQuotaDetailsHelper } from '../wallet/merchantWallet.helper.js';
import { writeMerchantAuditLog } from '../audit/merchantAudit.helper.js';
import {
    forgotPasswordCore,
    verifyOtpCore,
    resetPasswordCore,
} from '../../common/auth/forgotPasswordCore.helper.js';
import { generateMerchantDisplayId } from '../../admin/manageMerchants/manageMerchants.helper.js';

import {
    merchantAuthEmailPasswordRequiredMessage,
    merchantAuthEmailInvalidMessage,
    merchantAuthInvalidCredentialsMessage,
    merchantAuthMerchantContextRequiredMessage,
    merchantAuthMerchantInactiveMessage,
    merchantAuthMerchantMismatchMessage,
    merchantAuthSuccessfulMessage,
    merchantLogoUrlInvalidMessage,
    merchantProfileNotFoundMessage,
    merchantProfileUpdateRequiredMessage,
    merchantProfileUpdatedSuccessMessage,
    merchantSignOutSuccessfulMessage,
} from '../../../constants/merchantPortalMessage.constant.js';
import {
    merchantEmailAlreadyExistsMessage,
    merchantNotFoundMessage,
    merchantPhoneAlreadyExistsMessage,
} from '../../../constants/merchantMessage.constant.js';
import {
    DEFAULT_COUNTRY_CODE,
    buildPhoneLookupCandidates,
    normalizePhoneWithCountryCode,
    validateTenDigitPhoneNo,
    validateRealEmailAddress,
} from '../../common/contactValidation.helper.js';

const MERCHANT_ROLE_SET = new Set(MERCHANT_ROLES);

const isMerchantRole = (role) => MERCHANT_ROLE_SET.has(normalizeRBACRole(role));

const merchantProfileUpdateSchema = z.object({
    name: z.string().trim().min(1, 'Merchant name is required').optional(),
    legalName: z.union([z.string().trim().min(1, 'Merchant legal name is required'), z.null()]).optional(),
    contactName: z.union([z.string().trim().min(1, 'Merchant contact name is required'), z.null()]).optional(),
    email: z.union([z.string().trim().email(merchantAuthEmailInvalidMessage), z.null()]).optional(),
    phoneNo: z.union([z.string().trim().min(1, 'Merchant phone number is required'), z.null()]).optional(),
    logoUrl: z.union([z.string().trim().url(merchantLogoUrlInvalidMessage), z.null()]).optional(),
}).refine(
    (payload) =>
        Object.prototype.hasOwnProperty.call(payload, 'name') ||
        Object.prototype.hasOwnProperty.call(payload, 'legalName') ||
        Object.prototype.hasOwnProperty.call(payload, 'contactName') ||
        Object.prototype.hasOwnProperty.call(payload, 'email') ||
        Object.prototype.hasOwnProperty.call(payload, 'phoneNo') ||
        Object.prototype.hasOwnProperty.call(payload, 'logoUrl'),
    {
        message: merchantProfileUpdateRequiredMessage,
    },
);

export const buildMerchantAuthResponseData = async (
    user,
    token = null,
    {
        includeToken = true,
        merchant = null,
        includeFeatureDetails = true,
        includeGrantDetails = true,
        includeApiQuota = true,
    } = {},
) => {
    const merchantSource = merchant || user?.merchant || null;
    const loadedSnapshot =
        merchantSource?.merchantId && user?.uid
            ? await loadMerchantAccessSnapshot(merchantSource.merchantId, user.uid, user?.userRole || null)
            : null;

    const resolvedSnapshot =
        loadedSnapshot ||
        (merchantSource
            ? buildMerchantAccessSnapshot({
                merchant: merchantSource,
                userId: user?.uid || null,
                userRole: user?.userRole || null,
            })
            : null);

    const merchantProfile = buildMerchantProfileWithAccessWithOptions(user, resolvedSnapshot, {
        includeFeatureDetails,
        includeGrantDetails,
    });

    let displayId = merchantProfile?.displayId || merchantSource?.displayId || resolvedSnapshot?.merchant?.displayId || user?.merchant?.displayId || null;
    if (!displayId && merchantSource?.merchantId) {
        const mRec = await prisma.merchant.findUnique({
            where: { merchantId: merchantSource.merchantId },
            select: { displayId: true, legalName: true, name: true },
        }).catch(() => null);
        displayId = mRec?.displayId || null;
        if (!displayId) {
            const nameToUse = mRec?.legalName || mRec?.name || merchantSource.legalName || merchantSource.name || 'Merchant';
            displayId = await generateMerchantDisplayId(nameToUse, prisma).catch(() => null);
            if (displayId) {
                await prisma.merchant.update({
                    where: { merchantId: merchantSource.merchantId },
                    data: { displayId },
                }).catch(() => null);
            }
        }
        if (displayId && merchantProfile) {
            merchantProfile.displayId = displayId;
        }
    }

    let apiQuota = null;
    if (includeApiQuota && merchantSource?.merchantId) {
        apiQuota = await getMerchantApiQuotaDetailsHelper(merchantSource.merchantId);
        if (merchantProfile && apiQuota) {
            merchantProfile.apiQuota = apiQuota;
        }
    }

    return {
        ...(includeToken ? { token } : {}),
        displayId: displayId || merchantProfile?.displayId || null,
        merchant: merchantProfile,
        ...(apiQuota ? { apiQuota } : {}),
    };
};

const buildMerchantInclude = () => ({
    merchant: {
        include: {
            featureAccesses: {
                where: {
                    enabled: true,
                },
                select: {
                    featureKey: true,
                    enabled: true,
                    operations: true,
                    config: true,
                },
                orderBy: [{ createdAt: 'asc' }],
            },
            accessGrants: {
                where: {
                    isActive: true,
                },
                select: {
                    id: true,
                    userId: true,
                    featureKey: true,
                    operations: true,
                    isActive: true,
                    grantedBy: true,
                    createdAt: true,
                    updatedAt: true,
                },
                orderBy: [{ createdAt: 'asc' }],
            },
        },
    },
});

const buildMerchantSelfInclude = () => ({
    featureAccesses: {
        where: {
            enabled: true,
        },
        select: {
            featureKey: true,
            enabled: true,
            operations: true,
            config: true,
        },
        orderBy: [{ createdAt: 'asc' }],
    },
    accessGrants: {
        where: {
            isActive: true,
        },
        select: {
            id: true,
            userId: true,
            featureKey: true,
            operations: true,
            isActive: true,
            grantedBy: true,
            createdAt: true,
            updatedAt: true,
        },
        orderBy: [{ createdAt: 'asc' }],
    },
});

const buildMerchantTenantInclude = () => ({
    featureAccesses: {
        where: {
            enabled: true,
        },
        select: {
            featureKey: true,
            enabled: true,
            operations: true,
            config: true,
        },
        orderBy: [{ createdAt: 'asc' }],
    },
    accessGrants: {
        where: {
            isActive: true,
        },
        select: {
            id: true,
            userId: true,
            featureKey: true,
            operations: true,
            isActive: true,
            grantedBy: true,
            createdAt: true,
            updatedAt: true,
        },
        orderBy: [{ createdAt: 'asc' }],
    },
});

const loadMerchantTenantByIdentifier = async ({ merchantId = null, merchantCode = null } = {}) => {
    const where = {
        isDeleted: false,
    };

    if (merchantId) {
        where.merchantId = merchantId;
    } else if (merchantCode) {
        where.code = merchantCode;
    } else {
        return null;
    }

    return prisma.merchant.findFirst({
        where,
        include: buildMerchantTenantInclude(),
    });
};

const issueMerchantAuthResponse = async (user, req, sessionBody = {}, provider = 'EMAIL') => {
    const { session, replacedSessionIds } = await issueAppSession(user, buildSessionMetadata(req, sessionBody));
    const token = generateAppToken(user, provider, session.id);

    notifySessionsReplaced(replacedSessionIds);

    return {
        session,
        token,
    };
};

const normalizeOptionalString = (value) => {
    if (value === null) {
        return null;
    }

    return String(value).trim();
};

const normalizeOptionalEmail = (value) => {
    if (value === null) {
        return null;
    }

    return String(value).trim().toLowerCase();
};

export const updateMerchantProfileHelper = async (requestData = {}, merchantId = null, performedBy = null) => {
    try {
        const merchantContext = String(merchantId || '').trim();
        if (!merchantContext) {
            return returnFormatter(false, merchantProfileNotFoundMessage, null);
        }

        const payload = merchantProfileUpdateSchema.parse(requestData?.body || {});
        const existingMerchant = await prisma.merchant.findFirst({
            where: {
                merchantId: merchantContext,
                isDeleted: false,
            },
            include: buildMerchantSelfInclude(),
        });

        if (!existingMerchant) {
            return returnFormatter(false, merchantProfileNotFoundMessage, null);
        }

        const data = {};

        if (Object.prototype.hasOwnProperty.call(payload, 'name')) {
            data.name = normalizeOptionalString(payload.name);
        }

        if (Object.prototype.hasOwnProperty.call(payload, 'legalName')) {
            data.legalName = payload.legalName === null ? null : normalizeOptionalString(payload.legalName);
        }

        if (Object.prototype.hasOwnProperty.call(payload, 'contactName')) {
            data.contactName = payload.contactName === null ? null : normalizeOptionalString(payload.contactName);
        }

        if (Object.prototype.hasOwnProperty.call(payload, 'email')) {
            data.email = payload.email === null ? null : normalizeOptionalEmail(payload.email);
        }

        if (Object.prototype.hasOwnProperty.call(payload, 'phoneNo')) {
            if (payload.phoneNo === null) {
                data.phoneNo = null;
            } else {
                const phoneValidation = normalizePhoneWithCountryCode(
                    payload.phoneNo,
                    requestData?.body?.countryCode || requestData?.body?.dialCode || DEFAULT_COUNTRY_CODE,
                    DEFAULT_COUNTRY_CODE
                );
                if (!phoneValidation.ok) {
                    return returnFormatter(false, phoneValidation.message, null);
                }
                data.phoneNo = phoneValidation.phoneNo;
            }
        }

        if (Object.prototype.hasOwnProperty.call(payload, 'logoUrl')) {
            data.logoUrl = payload.logoUrl === null ? null : normalizeOptionalString(payload.logoUrl);
        }

        if (
            Object.prototype.hasOwnProperty.call(data, 'email') &&
            data.email &&
            data.email !== existingMerchant.email
        ) {
            const duplicateEmail = await prisma.merchant.findFirst({
                where: {
                    merchantId: { not: merchantContext },
                    email: data.email,
                    isDeleted: false,
                },
                select: { merchantId: true },
            });

            if (duplicateEmail) {
                return returnFormatter(false, merchantEmailAlreadyExistsMessage, null);
            }
        }

        if (
            Object.prototype.hasOwnProperty.call(data, 'phoneNo') &&
            data.phoneNo &&
            data.phoneNo !== existingMerchant.phoneNo
        ) {
            const duplicatePhone = await prisma.merchant.findFirst({
                where: {
                    merchantId: { not: merchantContext },
                    phoneNo: { in: buildPhoneLookupCandidates(data.phoneNo) },
                    isDeleted: false,
                },
                select: { merchantId: true },
            });

            if (duplicatePhone) {
                return returnFormatter(false, merchantPhoneAlreadyExistsMessage, null);
            }
        }

        const updatedMerchant = await prisma.merchant.update({
            where: {
                merchantId: merchantContext,
            },
            data: {
                ...data,
                updatedBy: performedBy || null,
            },
            include: buildMerchantSelfInclude(),
        });

        await writeMerchantAuditLog(prisma, {
            merchantId: merchantContext,
            action: 'UPDATE_MERCHANT_PROFILE',
            entityId: merchantContext,
            oldValue: existingMerchant,
            newValue: updatedMerchant,
            performedBy,
        });

        return returnFormatter(true, merchantProfileUpdatedSuccessMessage, {
            merchant: buildMerchantProfileWithAccessWithOptions(
                {
                    ...(requestData?.user || {}),
                    merchant: updatedMerchant,
                },
                null,
                {
                    includeFeatureDetails: true,
                    includeGrantDetails: true,
                },
            ),
        });
    } catch (error) {
        if (error instanceof z.ZodError) {
            return returnFormatter(false, error.issues[0]?.message || merchantProfileUpdateRequiredMessage, error.issues);
        }

        if (error?.code === 'P2025') {
            return returnFormatter(false, merchantNotFoundMessage, null);
        }

        console.error('updateMerchantProfileHelper error:', error);
        return returnFormatter(false, merchantProfileNotFoundMessage, error);
    }
};

export const signinMerchantEmailHelper = async ({ email, password, merchantId, merchantCode, ...sessionBody }, req = null) => {
    try {
        if (!email || !password) {
            return returnFormatter(false, merchantAuthEmailPasswordRequiredMessage, null);
        }

        const parsedEmail = z.string().trim().email().safeParse(email);
        if (!parsedEmail.success) {
            return returnFormatter(false, merchantAuthEmailInvalidMessage, parsedEmail.error.issues);
        }

        const user = await prisma.user.findFirst({
            where: {
                email: String(email).trim().toLowerCase(),
                isDeleted: false,
            },
            include: {
                ...buildMerchantInclude(),
                merchantEmployeeProfile: true,
            },
        });

        if (!user || !user.password) {
            return returnFormatter(false, merchantAuthInvalidCredentialsMessage, null);
        }

        const match = await bcrypt.compare(String(password), user.password);

        if (!match) {
            return returnFormatter(false, merchantAuthInvalidCredentialsMessage, null);
        }

        const normalizedRole = normalizeRBACRole(user.userRole);

        // Role conflict: Platform Admin attempting to sign in to Merchant Portal
        if (['SUPER_ADMIN', 'ADMIN', 'STAFF'].includes(normalizedRole)) {
            return returnFormatter(
                false,
                'Access denied: Platform Admin accounts cannot sign in to the Merchant Portal. Please use the Admin Panel to log in.',
                {
                    userRole: user.userRole,
                    attemptedPortal: 'MERCHANT',
                    allowedPortal: 'ADMIN',
                    portalUrl: process.env.ADMIN_PORTAL_URL || 'https://cabalystadmin.netlify.app/sign-in',
                },
                'RoleConflictError'
            );
        }

        // Role conflict: Customer / Driver attempting to sign in to Merchant Portal
        if (['PASSENGER', 'DRIVER', 'USER', 'RIDER'].includes(normalizedRole)) {
            return returnFormatter(
                false,
                'Access denied: Customer and Driver accounts cannot sign in to the Merchant Portal. Please use the mobile application.',
                {
                    userRole: user.userRole,
                    attemptedPortal: 'MERCHANT',
                    allowedPortal: 'MOBILE_APP',
                },
                'RoleConflictError'
            );
        }

        if (!isMerchantRole(user.userRole)) {
            return returnFormatter(
                false,
                'Access denied: Your account role does not have permission to access the Merchant Portal.',
                {
                    userRole: user.userRole,
                    attemptedPortal: 'MERCHANT',
                },
                'RoleConflictError'
            );
        }

        const requestedMerchantId = String(merchantId || '').trim();
        const requestedMerchantCode = String(merchantCode || '').trim().toUpperCase();
        const resolvedMerchant =
            user.merchant ||
            (requestedMerchantId || requestedMerchantCode
                ? await loadMerchantTenantByIdentifier({
                    merchantId: requestedMerchantId || null,
                    merchantCode: requestedMerchantCode || null,
                })
                : null);

        if (!resolvedMerchant) {
            return returnFormatter(false, merchantAuthMerchantContextRequiredMessage, null);
        }

        if (requestedMerchantId && resolvedMerchant.merchantId !== requestedMerchantId) {
            return returnFormatter(false, merchantAuthMerchantMismatchMessage, null);
        }

        if (requestedMerchantCode && resolvedMerchant.code !== requestedMerchantCode) {
            return returnFormatter(false, merchantAuthMerchantMismatchMessage, null);
        }

        const merchantScopedUser = {
            ...user,
            merchantId: resolvedMerchant.merchantId,
            merchant: resolvedMerchant,
        };

        if (!isActiveAccount(merchantScopedUser)) {
            return returnFormatter(false, merchantAuthMerchantInactiveMessage, null);
        }

        const { token } = await issueMerchantAuthResponse(merchantScopedUser, req, sessionBody, 'EMAIL');

        const authResponse = await buildMerchantAuthResponseData(merchantScopedUser, token, {
            includeFeatureDetails: false,
            includeGrantDetails: false,
            merchant: resolvedMerchant,
        });

        return returnFormatter(true, merchantAuthSuccessfulMessage, {
            ...authResponse,
        });
    } catch (error) {
        console.error('signinMerchantEmailHelper error:', error);
        return returnFormatter(false, merchantAuthInvalidCredentialsMessage, error);
    }
};

export const signOutMerchantHelper = async (authorizationHeader) => {
    try {
        const token = authorizationHeader && authorizationHeader.split(' ')[1];

        if (!token) {
            return returnFormatter(false, 'Authorization token not found.', null);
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

        return returnFormatter(true, merchantSignOutSuccessfulMessage, null);
    } catch (error) {
        console.error('signOutMerchantHelper error:', error);
        return returnFormatter(false, 'Merchant sign out failed.', error);
    }
};

const changePasswordSchema = z.object({
    currentPassword: z.string().min(1, 'Current password is required.'),
    newPassword: z.string().min(6, 'New password must be at least 6 characters long.'),
});

export const changeMerchantPasswordHelper = async (userId, merchantId, payload = {}) => {
    try {
        const validated = changePasswordSchema.parse(payload);
        const { currentPassword, newPassword } = validated;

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

        await writeMerchantAuditLog(prisma, {
            merchantId,
            action: 'CHANGE_PASSWORD',
            entityId: userId,
            oldValue: { action: 'Changed own password' },
            newValue: { action: 'Password updated successfully' },
            performedBy: userId,
        });

        return returnFormatter(true, 'Password changed successfully.', null);
    } catch (error) {
        if (error instanceof z.ZodError) {
            return returnFormatter(false, 'Validation failed.', error.issues);
        }
        console.error('changeMerchantPasswordHelper error:', error);
        return returnFormatter(false, 'Failed to change password.', error.message);
    }
};

export const forgotMerchantPasswordHelper = async (payload = {}) => {
    const { email } = payload;
    const result = await forgotPasswordCore(
        email,
        ['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF'],
        'merchant'
    );

    if (!result.status && result.message === 'Email is not registered as an authorized merchant account.') {
        return returnFormatter(false, 'Email is not registered as a merchant.', null);
    }
    if (!result.status && result.message === 'Account is inactive or blocked.') {
        return returnFormatter(false, 'Merchant account is inactive or blocked.', null);
    }

    return result;
};

export const verifyMerchantOtpHelper = async (payload = {}) => {
    const { sessionToken, otp } = payload;
    return verifyOtpCore(sessionToken, otp);
};

export const resetMerchantPasswordHelper = async (payload = {}) => {
    const { token, newPassword } = payload;
    return resetPasswordCore(token, newPassword, async (decoded) => {
        const user = await prisma.user.findUnique({
            where: { uid: decoded.id },
            select: { merchantId: true },
        });

        await writeMerchantAuditLog(prisma, {
            merchantId: user?.merchantId || null,
            action: 'RESET_PASSWORD',
            entityId: decoded.id,
            oldValue: { action: 'Reset password via OTP link' },
            newValue: { action: 'Password reset successfully' },
            performedBy: decoded.id,
        });
    });
};

export const registerMerchantHelper = async (body = {}, req = null) => {
    try {
        const legalName = String(body.legalName || body.name || '').trim();
        const contactName = String(body.contactName || body.fullName || legalName || '').trim();
        const email = String(body.email || '').trim().toLowerCase();
        const phoneNo = String(body.phoneNo || '').trim();
        const requestedDialCode = body.countryCode || body.dialCode || DEFAULT_COUNTRY_CODE;
        const plainPassword = String(body.password || '').trim();
        const address = body.address ? String(body.address).trim() : null;
        const gstNo = body.gstNo ? String(body.gstNo).trim() : null;
        const revenueModel = body.revenueModel && ['SUBSCRIPTION', 'COMMISSION'].includes(String(body.revenueModel).toUpperCase())
            ? String(body.revenueModel).toUpperCase()
            : 'SUBSCRIPTION';

        if (!legalName) {
            return returnFormatter(false, 'Merchant legal name is required.');
        }
        if (!email) {
            return returnFormatter(false, 'Email address is required.');
        }
        const emailValidation = validateRealEmailAddress(email);
        if (!emailValidation.ok) {
            return returnFormatter(false, emailValidation.message || 'Invalid email address.');
        }
        if (!phoneNo) {
            return returnFormatter(false, 'Phone number is required.');
        }
        const phoneValidation = normalizePhoneWithCountryCode(phoneNo, requestedDialCode, DEFAULT_COUNTRY_CODE);
        if (!phoneValidation.ok) {
            return returnFormatter(false, phoneValidation.message || 'Invalid phone number.');
        }
        const phoneCandidates = buildPhoneLookupCandidates(phoneNo, phoneValidation.countryCode, DEFAULT_COUNTRY_CODE);
        if (!plainPassword || plainPassword.length < 6) {
            return returnFormatter(false, 'Password must be at least 6 characters long.');
        }

        // Duplicate checks on Merchant table
        const duplicateMerchant = await prisma.merchant.findFirst({
            where: {
                OR: [
                    { email: emailValidation.value },
                    { phoneNo: { in: phoneCandidates } }
                ],
                isDeleted: false
            },
            select: { email: true, phoneNo: true }
        });

        if (duplicateMerchant) {
            if (duplicateMerchant.email === emailValidation.value) {
                return returnFormatter(false, 'A merchant with this email address already exists.');
            }
            if (duplicateMerchant.phoneNo) {
                return returnFormatter(false, 'A merchant with this phone number already exists.');
            }
        }

        // Duplicate check on User table
        const duplicateUser = await prisma.user.findFirst({
            where: {
                OR: [
                    { email: emailValidation.value },
                    { phoneNo: { in: phoneCandidates } }
                ],
                isDeleted: false
            },
            select: { email: true, phoneNo: true }
        });

        if (duplicateUser) {
            if (duplicateUser.email === emailValidation.value) {
                return returnFormatter(false, 'A user with this email address already exists.');
            }
            if (duplicateUser.phoneNo) {
                return returnFormatter(false, 'A user with this phone number already exists.');
            }
        }

        const sanitizeCode = (name) => {
            const clean = String(name || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
            return clean ? clean.slice(0, 10) : 'MCH';
        };

        const result = await prisma.$transaction(async (tx) => {
            const displayId = await generateMerchantDisplayId(legalName, tx);
            const merchant = await tx.merchant.create({
                data: {
                    displayId,
                    name: legalName,
                    code: sanitizeCode(legalName),
                    legalName,
                    contactName,
                    email: emailValidation.value,
                    phoneNo: phoneValidation.phoneNo,
                    address,
                    gstNo,
                    status: 'ACTIVE',
                    revenueModel,
                    currentPlanId: null,
                    googleApiTokenBalance: 0,
                    smsTokenBalance: 0,
                    monthlyGoogleTokenQuota: 0,
                    monthlyGoogleTokensRemaining: 0,
                    monthlySmsTokenQuota: 0,
                    monthlySmsTokensRemaining: 0,
                }
            });

            await tx.merchantRevenueSetting.create({
                data: {
                    merchantId: merchant.merchantId,
                    commissionRate: 0,
                    gstOnCommission: 0,
                    platformFee: 0,
                    gstOnPlatformFee: 0,
                    taxInvoicePrefix: 'RS-INV-',
                    applyPlatformFeeOnAllRides: false,
                    includeGstInFareEstimate: false,
                    gstOnSubscription: 0,
                }
            });

            const hashedPassword = await bcrypt.hash(plainPassword, 10);
            const user = await tx.user.create({
                data: createEmailUserFormatter({
                    email: emailValidation.value,
                    password: hashedPassword,
                    phoneNo: phoneValidation.phoneNo,
                    countryCode: phoneValidation.countryCode,
                    fullName: contactName,
                    role: 'MERCHANT_OWNER',
                    merchantId: merchant.merchantId,
                })
            });

            return { merchant, user };
        });

        // Send welcome email with login credentials
        try {
            await sendMerchantAccountCreatedEmail({
                to: result.merchant.email,
                contactName: result.merchant.contactName,
                legalName: result.merchant.legalName,
                email: result.merchant.email,
                password: plainPassword,
                merchantId: result.merchant.merchantId,
            });
        } catch (mailErr) {
            console.error('Failed to send merchant registration welcome email:', mailErr);
        }

        // Issue auth response for immediate login
        const merchantScopedUser = {
            ...result.user,
            merchantId: result.merchant.merchantId,
            merchant: result.merchant,
        };
        const { token } = await issueMerchantAuthResponse(merchantScopedUser, req, {}, 'EMAIL');

        return returnFormatter(true, 'Merchant registered successfully. Please log in and purchase a plan to start operations.', {
            merchant: {
                merchantId: result.merchant.merchantId,
                displayId: result.merchant.displayId,
                legalName: result.merchant.legalName,
                contactName: result.merchant.contactName,
                email: result.merchant.email,
                phoneNo: result.merchant.phoneNo,
                status: result.merchant.status,
                currentPlanId: null,
                planName: null,
                googleApiTokenBalance: 0,
                smsTokenBalance: 0,
                createdAt: result.merchant.createdAt,
            },
            owner: {
                uid: result.user.uid,
                fullName: result.user.fullName,
                email: result.user.email,
                phoneNo: result.user.phoneNo,
                userRole: result.user.userRole,
            },
            token,
        });
    } catch (err) {
        console.error('registerMerchantHelper error:', err);
        return returnFormatter(false, 'Failed to register merchant.', err.message);
    }
};
