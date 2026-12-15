

import { success, badRequest, notFound, unknownError, unauthorized, forbidden } from '../../../helper/response.helper.js';
import { resolveIsNewUser } from '../../../formatters/user/userProfile/profile.formatter.js';

import {
    firebasePhoneSignInHelper,
    testLoginHelper,
    signupEmailHelper,
    verifyEmailOtpHelper,
    signinEmailHelper,
    signOutHelper,
    socialAuthHelper,
    sendLinkHelper,
    passwordResetHelper,
    verifyPasswordTokenHelper,
    forgotUserPasswordHelper,
    verifyUserOtpHelper,
    resetUserPasswordHelper,
    changeUserPasswordHelper,
    sendMsg91PhoneOtpHelper,
    msg91PhoneSignInHelper,
    sendSignupPhoneOtpHelper,
    sendEmailVerificationOtpHelper,
    verifyEmailVerificationOtpHelper,
    onboardingUserHelper,
} from '../../../helper/user/auth/auth.helper.js';
import {
    accountInactiveMessage,
    emailOtpAuthDisabledMessage,
    emailOtpAuthRequiredMessage,
    merchantPublicAuthNotAllowedMessage,
    referralProgramDisabledMessage,
    validationFailedMessage,
} from '../../../constants/userMessage.constant.js';
import {
    invalidReferralCodeMessage,
    referralUsageLimitReachedMessage,
    referralSelfUseMessage,
} from '../../../helper/common/referral/referral.helper.js';
import {
    merchantAuthMerchantInactiveMessage,
    merchantAuthMerchantNotFoundMessage,
} from '../../../helper/merchant/auth/merchantAuthMode.helper.js';

export const firebasePhoneSignIn = async (req, res) => {
    try {
        const result = await firebasePhoneSignInHelper(req.body, req);

        if (!result.status) {
            if (
                result.message === 'Firebase ID token and role are required.' ||
                result.message === 'Token does not contain a phone number.' ||
                result.message === merchantAuthMerchantNotFoundMessage ||
                result.message === 'User already exists'
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === merchantPublicAuthNotAllowedMessage) {
                return forbidden(res, result.message);
            }

            if (result.message === 'Firebase token has expired.') {
                return unauthorized(res, result.message);
            }

            if (result.message === merchantAuthMerchantInactiveMessage) {
                return forbidden(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('firebasePhoneSignIn controller error :', error);
        return unknownError(res, error.message);
    }
};

export const testLogin = async (req, res) => {
    try {
        const result = await testLoginHelper(req.body, req);
        // console.log('=====================================================================');
        // console.log('testLogin controller payload :', req.body);
        // console.log('=====================================================================');
        // console.log('testLogin controller result :', result);
        // console.log('=====================================================================');

        if (!result.status) {
            if (
                result.message === 'phoneNo and role are required for test login.' ||
                result.message === merchantAuthMerchantNotFoundMessage ||
                result.message === 'User already exists'
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === merchantPublicAuthNotAllowedMessage) {
                return forbidden(res, result.message);
            }

            if (result.message === merchantAuthMerchantInactiveMessage) {
                return forbidden(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('testLogin controller error :', error);
        return unknownError(res, error.message);
    }
};

export const signupEmail = async (req, res) => {
    try {
        const result = await signupEmailHelper(req.body, req);

        if (!result.status) {
            if (
                result.message === 'email, password and role is required' ||
                result.message === 'User already exists' ||
                result.message === 'Phone number is already in use.' ||
                result.message === merchantAuthMerchantNotFoundMessage ||
                result.message === invalidReferralCodeMessage ||
                result.message === referralUsageLimitReachedMessage ||
                result.message === referralSelfUseMessage ||
                result.message === referralProgramDisabledMessage
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === merchantPublicAuthNotAllowedMessage) {
                return forbidden(res, result.message);
            }

            if (result.message === merchantAuthMerchantInactiveMessage) {
                return forbidden(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('signupEmail controller error :', error);
        return unknownError(res, error.message);
    }
};

export const verifyEmailOtp = async (req, res) => {
    try {
        const result = await verifyEmailOtpHelper(req.body, req);

        if (!result.status) {
            if (
                result.message === 'email, otp, password, role, phone-no is required' ||
                result.message === 'email, otp, role, phone-no is required' ||
                result.message === 'OTP expired or not found' ||
                result.message === 'Invalid OTP' ||
                result.message === emailOtpAuthDisabledMessage ||
                result.message === merchantAuthMerchantNotFoundMessage ||
                result.message === invalidReferralCodeMessage ||
                result.message === referralUsageLimitReachedMessage ||
                result.message === referralSelfUseMessage ||
                result.message === referralProgramDisabledMessage
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === merchantPublicAuthNotAllowedMessage) {
                return forbidden(res, result.message);
            }

            if (result.message === merchantAuthMerchantInactiveMessage) {
                return forbidden(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('verifyEmailOtp controller error :', error);
        return unknownError(res, error.message);
    }
};

export const signinEmail = async (req, res) => {
    try {
        const result = await signinEmailHelper(req.body, req);

        if (!result.status) {
            if (
                result.message === 'email & password required' ||
                result.message === merchantAuthMerchantNotFoundMessage
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'User not found or not registered with password') {
                return notFound(res, result.message);
            }

            if (result.message === 'Invalid credentials') {
                return unauthorized(res, result.message);
            }

            if (
                result.message === accountInactiveMessage ||
                result.message === merchantAuthMerchantInactiveMessage ||
                result.error === 'RoleConflictError' ||
                result.message?.startsWith('Access denied:')
            ) {
                return forbidden(res, result.message, result.error || 'RoleConflictError', result.data);
            }

            if (result.message === emailOtpAuthRequiredMessage) {
                return forbidden(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('signinEmail controller error :', error);
        return unknownError(res, error.message);
    }
};

export const signOut = async (req, res) => {
    try {
        const result = await signOutHelper(req.headers['authorization']);

        if (!result.status) {
            if (result.message === 'Authorization token not found.') {
                return unauthorized(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('signOut controller error :', error);
        return unknownError(res, error.message);
    }
};

export const socialAuth = async (req, res) => {
    try {
        const result = await socialAuthHelper(req.body, req);

        if (!result.status) {
            if (
                result.message === 'Firebase ID token is required for social auth.' ||
                result.message === 'Social provider is required.' ||
                result.message === merchantAuthMerchantNotFoundMessage ||
                result.message === 'User already exists'
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === merchantPublicAuthNotAllowedMessage) {
                return forbidden(res, result.message);
            }

            if (result.message === merchantAuthMerchantInactiveMessage) {
                return forbidden(res, result.message);
            }

            if (typeof result.message === 'string' && (result.message.startsWith('Invalid authentication token:') || result.message.startsWith('Invalid Google Auth Client ID mismatch.'))) {
                return unauthorized(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('socialAuth controller error :', error);
        return unknownError(res, error.message);
    }
};

export const sendLink = async (req, res) => {
    try {
        const result = await sendLinkHelper(req.body, req);

        if (!result.status) {
            if (result.message === 'Validation failed') {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'User not found') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('sendLink controller error :', error);
        return unknownError(res, error.message);
    }
};

export const passwordReset = async (req, res) => {
    try {
        const result = await passwordResetHelper(req.body, req);

        if (!result.status) {
            if (
                result.message === 'Validation failed' ||
                result.message === 'Invalid token format' ||
                result.message === 'Invalid token signature' ||
                result.message === 'Token not found or already used' ||
                result.message === 'Invalid token' ||
                result.message === 'Token expired'
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'IP mismatch') {
                return forbidden(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('passwordReset controller error :', error);
        return unknownError(res, error.message);
    }
};

export const verifyPasswordToken = async (req, res) => {
    try {
        const result = await verifyPasswordTokenHelper(req.body, req);

        if (!result.status) {
            if (
                result.message === 'Token is required' ||
                result.message === 'Invalid token format' ||
                result.message === 'Invalid token signature' ||
                result.message === 'This reset token has already been used or expired.' ||
                result.message === 'Invalid token' ||
                result.message === 'Token expired'
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'IP mismatch') {
                return forbidden(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('verifyPasswordToken controller error :', error);
        return unknownError(res, error.message);
    }
};

export const me = async (req, res) => {
    try {
        if (!req.user) {
            return unauthorized(res, 'User not found');
        }

        const { password, ...userWithoutPassword } = req.user;

        const role = String(userWithoutPassword.userRole || '').toUpperCase();
        const isAdminPortal = role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'STAFF';

        if (isAdminPortal) {
            const rawPermissions = req.authContext?.permissions || {};
            const canBypass = Boolean(req.authContext?.canBypassPermissions);

            const flatPermissions = {
                DASHBOARD: canBypass,
                MANAGE_MERCHANTS: canBypass,
                RBAC: canBypass,
                BILLINGS: canBypass,
                AUDIT_LOG: canBypass,
                VEHICLE_MANAGEMENT: canBypass,
                NOTIFICATIONS: canBypass,
                ADMIN_SETTING: canBypass,
                MANAGE_PLANS: canBypass,
            };

            if (!canBypass) {
                for (const [moduleName, actions] of Object.entries(rawPermissions)) {
                    if (typeof actions === 'object' && actions !== null) {
                        flatPermissions[moduleName] = Object.values(actions).some(val => val === true);
                    } else {
                        flatPermissions[moduleName] = Boolean(actions);
                    }
                }
            }

            userWithoutPassword.access = {
                permissions: flatPermissions,
            };

            if (userWithoutPassword.employeeProfile) {
                delete userWithoutPassword.employeeProfile.permissions;
            }
        }

        return success(res, 'User profile fetched successfully.', {
            user: userWithoutPassword,
            isNewUser: resolveIsNewUser(userWithoutPassword),
            authContext: req.authContext || null,
        });
    } catch (error) {
        console.error('me controller error :', error);
        return unknownError(res, error.message);
    }
};

export const forgotPassword = async (req, res) => {
    try {
        const result = await forgotUserPasswordHelper(req.body);

        if (!result.status) {
            return badRequest(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('user forgotPassword controller error:', error);
        return unknownError(res, error.message);
    }
};

export const verifyOtp = async (req, res) => {
    try {
        const result = await verifyUserOtpHelper(req.body);

        if (!result.status) {
            return badRequest(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('user verifyOtp controller error:', error);
        return unknownError(res, error.message);
    }
};

export const resetPassword = async (req, res) => {
    try {
        const result = await resetUserPasswordHelper(req.body);

        if (!result.status) {
            return badRequest(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('user resetPassword controller error:', error);
        return unknownError(res, error.message);
    }
};

export const changePassword = async (req, res) => {
    try {
        const userId = req.user?.uid || req.userId || null;

        if (!userId) {
            return unauthorized(res, 'Unauthorized');
        }

        const result = await changeUserPasswordHelper(userId, req.body);

        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('user changePassword controller error:', error);
        return unknownError(res, error.message);
    }
};

export const sendMsg91PhoneOtp = async (req, res) => {
    try {
        const result = await sendMsg91PhoneOtpHelper(req.body, req);

        if (!result.status) {
            if (result.message === "User not registered. Please register yourself first.") {
                return notFound(res, result.message);
            }
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const msg91PhoneSignIn = async (req, res) => {
    try {
        const result = await msg91PhoneSignInHelper(req.body, req);

        if (!result.status) {
            if (result.message === 'User not registered') {
                return notFound(res, result.message);
            }
            if (result.message === 'User already exists in another tenant') {
                return badRequest(res, result.message);
            }
            if (result.message === accountInactiveMessage || result.message === 'Account is inactive') {
                return forbidden(res, result.message);
            }
            if (result.message === validationFailedMessage) {
                return badRequest(res, result.message, result.data);
            }
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const sendSignupPhoneOtp = async (req, res) => {
    try {
        const result = await sendSignupPhoneOtpHelper(req.body, req);

        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const sendEmailVerificationOtp = async (req, res) => {
    try {
        const result = await sendEmailVerificationOtpHelper(req.body, req);

        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const verifyEmailVerificationOtp = async (req, res) => {
    try {
        const result = await verifyEmailVerificationOtpHelper(req.body, req);

        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const onboardingUser = async (req, res) => {
    try {
        const result = await onboardingUserHelper(req.body, req);

        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

