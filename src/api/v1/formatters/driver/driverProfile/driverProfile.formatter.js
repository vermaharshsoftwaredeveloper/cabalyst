import crypto from 'crypto';
import { formatDriverDisplayId } from '../../../utils/displayId.util.js';
import {
    DEFAULT_COUNTRY_CODE,
    normalizeDialCode,
    normalizePhoneWithCountryCode,
} from '../../../helper/common/contactValidation.helper.js';

// Unified Driver display ID format: DRV-XXXXXX
export const generateDriverDisplayIdFormatter = () => formatDriverDisplayId();

export const generateDriverReferralCodeFormatter = (name = "DRIVER") => {
    const namePart = String(name || "DRIVER").substring(0, 4).toUpperCase();
    const randomPart = Math.floor(100 + Math.random() * 900).toString();
    return `${namePart}${randomPart}`;
};

export const createDriverUserFormatter = ({
    firstName,
    lastName,
    name,
    fullName: incomingFullName,
    profilePic,
    profileImage,
    email,
    phoneNo,
    countryCode,
    displayId,
    merchantId = null,
    hashedPassword = null,
    referralCode = null,
}) => {
    const computedFullName = incomingFullName || name || [firstName, lastName].filter(Boolean).join(' ').trim() || null;
    const computedProfileImage = profileImage || profilePic || null;
    const resolvedCountryCode = normalizeDialCode(countryCode, DEFAULT_COUNTRY_CODE);
    const normalizedPhone = phoneNo
        ? normalizePhoneWithCountryCode(phoneNo, resolvedCountryCode, DEFAULT_COUNTRY_CODE)
        : null;

    return {
        uid: crypto.randomUUID(),
        displayId: displayId || null,
        fullName: computedFullName,
        profileImage: computedProfileImage,
        email: email || null,
        phoneNo: normalizedPhone?.ok ? normalizedPhone.phoneNo : (phoneNo || null),
        countryCode: normalizedPhone?.ok ? normalizedPhone.countryCode : resolvedCountryCode,
        password: hashedPassword || null,
        provider: hashedPassword ? 'EMAIL' : 'MOBILE',
        userRole: 'DRIVER',
        merchantId,
        isPhoneVerified: true,
        referralCode: referralCode || null,
    };
};

export const createDriverProfileFormatter = ({
    uid,
    firstName,
    lastName,
    profilePic,
    dateOfBirth,
    gender,
    cityId,
    commissionRate,
}) => ({
    driverId: uid,
    firstName,
    lastName,
    profilePic,
    dateOfBirth: new Date(dateOfBirth),
    gender,
    status: 'INACTIVE',
    cityId: cityId || null,
    commissionRate: commissionRate !== undefined && commissionRate !== null ? Number(commissionRate) : undefined,
});

export const driverIncludeFormatter = () => ({
    user: true,
    city: true,
    vehicle: true,
});

export const updateDriverUserFormatter = ({
    email,
    phoneNo,
    countryCode,
}) => {
    const data = {};

    if (email !== undefined) {
        data.email = email || null;
    }

    if (phoneNo !== undefined) {
        data.phoneNo = phoneNo;
    }

    if (countryCode !== undefined) {
        data.countryCode = countryCode;
    }

    return data;
};

export const updateDriverProfileFormatter = ({
    firstName,
    lastName,
    profilePic,
    dateOfBirth,
    gender,
    cityId,
    status,
    onboardingStatus,
    isOnline,
    isAvailable,
    commissionRate,
}) => {
    const data = {};

    if (firstName !== undefined) {
        data.firstName = firstName;
    }

    if (lastName !== undefined) {
        data.lastName = lastName;
    }

    if (profilePic !== undefined) {
        data.profilePic = profilePic;
    }

    if (dateOfBirth !== undefined) {
        data.dateOfBirth = new Date(dateOfBirth);
    }

    if (gender !== undefined) {
        data.gender = gender;
    }

    if (cityId !== undefined) {
        data.cityId = cityId || null;
    }

    if (status !== undefined) {
        data.status = status;
    }

    if (onboardingStatus !== undefined) {
        data.onboardingStatus = onboardingStatus;
    }

    if (isOnline !== undefined) {
        data.isOnline = isOnline;
    }

    if (isAvailable !== undefined) {
        data.isAvailable = isAvailable;
    }

    if (commissionRate !== undefined) {
        data.commissionRate = commissionRate;
    }

    return data;
};

export const softDeleteDriverUserFormatter = () => ({
    deletedAt: new Date(),
    isDeleted: true,
});

export const softDeleteDriverProfileFormatter = () => ({
    status: 'SUSPENDED',
    isAvailable: false,
    isOnline: false,
});

export const recoverDriverUserFormatter = () => ({
    deletedAt: null,
    isDeleted: false,
});

export const recoverDriverProfileFormatter = (driver) => ({
    status: driver?.onboardingStatus === 'COMPLETED' ? 'ACTIVE' : 'INACTIVE',
});
