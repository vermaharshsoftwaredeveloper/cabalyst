

import crypto from 'crypto';
import { normalizeRBACRole } from '../../../constants/rbac.constant.js';
import { toCamelCaseEnum } from '../../../helper/casing.helper.js';
import { formatDriverDisplayId } from '../../../utils/displayId.util.js';
import {
    DEFAULT_COUNTRY_CODE,
    normalizeDialCode,
    normalizePhoneWithCountryCode,
} from '../../../helper/common/contactValidation.helper.js';

export const generateDisplayIdFormatter = (role) => {
    const normalizedRole = normalizeRBACRole(role);
    if (normalizedRole === 'DRIVER') {
        return formatDriverDisplayId();
    }
    const prefix = ['ADMIN', 'STAFF', 'SUPER_ADMIN'].includes(normalizedRole)
        ? 'ADM'
        : ['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF'].includes(normalizedRole)
            ? 'MRC'
            : 'USR';
    return `${prefix}-${Date.now().toString().slice(-6)}${Math.floor(100 + Math.random() * 900)}`;
};

export const generatePhoneDisplayIdFormatter = (role) => generateDisplayIdFormatter(role);

export const generateOtpFormatter = () => Math.floor(100000 + Math.random() * 900000).toString();

export const generateEmailOtpExpiryFormatter = () => new Date(Date.now() + 10 * 60 * 1000);

export const createOtpFormatter = ({ email, otpHash, expiresAt }) => ({
    email,
    otpHash,
    expiresAt,
    identifier: 'EMAIL',
});

export const createEmailUserFormatter = ({
    email,
    password,
    phoneNo,
    countryCode = DEFAULT_COUNTRY_CODE,
    role,
    fullName = null,
    merchantId = null,
}) => {
    const normalizedRole = normalizeRBACRole(role);
    const resolvedCountryCode = normalizeDialCode(countryCode, DEFAULT_COUNTRY_CODE);
    const normalizedPhone = phoneNo
        ? normalizePhoneWithCountryCode(phoneNo, resolvedCountryCode, DEFAULT_COUNTRY_CODE)
        : null;

    return {
        uid: crypto.randomUUID(),
        displayId: generateDisplayIdFormatter(role),
        email,
        password,
        provider: 'EMAIL',
        phoneNo: normalizedPhone?.ok ? normalizedPhone.phoneNo : (phoneNo || null),
        countryCode: normalizedPhone?.ok ? normalizedPhone.countryCode : resolvedCountryCode,
        fullName: fullName || null,
        userRole: normalizedRole,
        merchantId,
        isSuperAdmin: normalizedRole === 'SUPER_ADMIN',
    };
};

export const createPhoneUserFormatter = ({
    phoneNo,
    countryCode = DEFAULT_COUNTRY_CODE,
    role,
    merchantId = null,
}) => {
    const normalizedRole = normalizeRBACRole(role);
    const resolvedCountryCode = normalizeDialCode(countryCode, DEFAULT_COUNTRY_CODE);
    const normalizedPhone = phoneNo
        ? normalizePhoneWithCountryCode(phoneNo, resolvedCountryCode, DEFAULT_COUNTRY_CODE)
        : null;

    return {
        uid: crypto.randomUUID(),
        displayId: generatePhoneDisplayIdFormatter(role),
        phoneNo: normalizedPhone?.ok ? normalizedPhone.phoneNo : phoneNo,
        countryCode: normalizedPhone?.ok ? normalizedPhone.countryCode : resolvedCountryCode,
        provider: 'MOBILE',
        userRole: normalizedRole,
        merchantId,
        isSuperAdmin: normalizedRole === 'SUPER_ADMIN',
    };
};

export const createSocialUserFormatter = ({
    decoded,
    provider,
    role = 'PASSENGER',
    merchantId = null,
}) => {
    const normalizedRole = normalizeRBACRole(decoded.role || role || 'PASSENGER');
    const normalizedPhone = decoded.phone_number
        ? normalizePhoneWithCountryCode(decoded.phone_number, null, DEFAULT_COUNTRY_CODE)
        : null;

    return {
        uid: crypto.randomUUID(),
        displayId: generateDisplayIdFormatter(role),
        email: decoded.email || null,
        phoneNo: normalizedPhone?.ok ? normalizedPhone.phoneNo : (decoded.phone_number || null),
        countryCode: normalizedPhone?.ok ? normalizedPhone.countryCode : DEFAULT_COUNTRY_CODE,
        fullName: decoded.name || decoded.displayName || null,
        profileImage: decoded.picture || null,
        isEmailVerified: Boolean(decoded.email),
        provider: provider.toUpperCase(),
        providerId: decoded.uid,
        userRole: normalizedRole,
        merchantId,
        isSuperAdmin: normalizedRole === 'SUPER_ADMIN',
    };
};

export const authSuccessResponseFormatter = (user, token) => ({
    user,
    token,
});

export const passwordResetTokenPayloadFormatter = ({
    email,
    role,
    ip,
}) => ({
    email,
    role: toCamelCaseEnum(role),
    ip,
    ts: Date.now(),
});

export const passwordResetRecordFormatter = ({
    email,
    token,
    expiresAt,
}) => ({
    email,
    token,
    expiresAt,
});

export const passwordUpdateFormatter = (hashedPassword) => ({
    password: hashedPassword,
    employeeProfile: {
        update: {
            status: 'ACTIVE',
        },
    },
});

export const restorePasswordUsedFormatter = () => ({
    used: true,
});
