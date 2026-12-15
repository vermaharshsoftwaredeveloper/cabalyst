import bcrypt from 'bcrypt';

import prisma from '../../../config/db.js';
import { Role } from '@prisma/client';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { toRound2 } from '../../../utils/currency.js';
import { sendPushNotification } from '../../../services/pushNotification.service.js';
import { buildStorageSummaryFromRecords } from '../../../services/tokenTracking.service.js';
import { createEmailUserFormatter } from '../../../formatters/user/auth/auth.formatter.js';
import { normalizeRBACRole } from '../../../constants/rbac.constant.js';
import {
    MERCHANT_APP_SERVICE_FEATURE_KEYS,
    MERCHANT_DEFAULT_FEATURE_OPERATIONS,
    MERCHANT_FEATURE_KEYS,
    MERCHANT_WEB_MODULE_FEATURE_KEYS,
} from '../../../constants/merchant.constant.js';
import {
    DEFAULT_COUNTRY_CODE,
    buildPhoneLookupCandidates,
    normalizeDialCode,
    normalizePhoneWithCountryCode,
    realEmailAddressInvalidMessage,
    validateRealEmailAddress,
    validateTenDigitPhoneNo,
} from '../../common/contactValidation.helper.js';
import { writeMerchantAuditLog } from '../../merchant/audit/merchantAudit.helper.js';
import { writeAdminAuditLog } from '../audit/adminAudit.helper.js';
import { generateSaaSInvoicePdf } from '../../common/pdf/saasInvoicePdf.helper.js';
import {
    generateRandomPassword,
    sendMerchantAccountCreatedEmail,
    sendMerchantPlanAssignedEmail,
} from '../../../utills/mail.js';
import {
    sanitizeOriginInput,
    invalidateCorsOriginCache,
    normalizeCorsOriginType,
} from '../../common/cors/dynamicCors.helper.js';
import {
    merchantAlreadyActiveMessage,
    merchantAlreadyBlockedMessage,
    merchantAlreadyDeletedMessage,
    merchantBlockedSuccessMessage,
    merchantCodeAlreadyExistsMessage,
    merchantCreatedSuccessMessage,
    merchantDeletedSuccessMessage,
    merchantDetailSuccessMessage,
    merchantEmailAlreadyExistsMessage,
    merchantFeatureInvalidMessage,
    merchantFeatureRequiredMessage,
    merchantFeaturesUpdatedSuccessMessage,
    merchantListSuccessMessage,
    merchantNameRequiredMessage,
    merchantNotFoundMessage,
    merchantOwnerEmailAlreadyExistsMessage,
    merchantOwnerEmailRequiredMessage,
    merchantOwnerPasswordRequiredMessage,
    merchantOwnerPhoneAlreadyExistsMessage,
    merchantOwnerPhoneRequiredMessage,
    merchantOwnerRoleInvalidMessage,
    merchantPhoneAlreadyExistsMessage,
    merchantStatusInvalidMessage,
    merchantUnblockedSuccessMessage,
    merchantUpdatedSuccessMessage,
} from '../../../constants/merchantMessage.constant.js';

const MERCHANT_ROLE_SET = new Set(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']);
const MERCHANT_STATUSES = ['ACTIVE', 'INACTIVE', 'BLOCKED'];

const merchantRoleIsValid = (role) => MERCHANT_ROLE_SET.has(normalizeRBACRole(role));

const sanitizeMerchantCode = (name = '') =>
    String(name || '')
        .trim()
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .toUpperCase()
        .slice(0, 24);

export const generateMerchantDisplayId = async (legalName = '', tx = prisma) => {
    const words = String(legalName || '')
        .trim()
        .replace(/[^a-zA-Z0-9\s]+/g, ' ')
        .split(/\s+/)
        .filter(Boolean);

    let prefix = 'VT';
    if (words.length >= 2) {
        prefix = (words[0][0] + words[1][0]).toUpperCase();
    } else if (words.length === 1 && words[0].length >= 2) {
        prefix = words[0].slice(0, 2).toUpperCase();
    } else if (words.length === 1 && words[0].length === 1) {
        prefix = (words[0][0] + 'M').toUpperCase();
    } else {
        prefix = 'MC';
    }

    prefix = prefix.replace(/[^A-Z0-9]/g, 'M').padEnd(2, 'M').slice(0, 2);

    for (let attempts = 0; attempts < 100; attempts++) {
        const num = Math.floor(100 + Math.random() * 9899);
        const candidate = `${prefix}${num.toString().padStart(4, '0')}`;

        const existing = await tx.merchant.findFirst({
            where: { displayId: candidate },
            select: { merchantId: true },
        });

        if (!existing) {
            return candidate;
        }
    }

    return `${prefix}${Date.now().toString().slice(-4)}`;
};

const normalizeMerchantFeatureKey = (value) =>
    String(value || '')
        .trim()
        .replace(/[\s-]+/g, '_')
        .replace(/__+/g, '_')
        .toUpperCase();

const normalizeStringList = (values = []) =>
    [...new Set((Array.isArray(values) ? values : []).map((value) => String(value || '').trim()).filter(Boolean))];

const normalizeOptionalBoolean = (value) => {
    if (value === undefined || value === null || value === '') {
        return null;
    }

    if (typeof value === 'boolean') {
        return value;
    }

    const normalized = String(value).trim().toLowerCase();

    if (['true', '1', 'yes', 'enabled'].includes(normalized)) {
        return true;
    }

    if (['false', '0', 'no', 'disabled'].includes(normalized)) {
        return false;
    }

    return Boolean(value);
};

const normalizeCorsOriginsInput = (input) => {
    if (input === undefined || input === null) return undefined;
    let rawList = [];
    if (Array.isArray(input)) {
        rawList = input;
    } else if (typeof input === 'string') {
        rawList = input.split(',').map((s) => s.trim()).filter(Boolean);
    }
    const list = [];
    const seen = new Set();
    for (const item of rawList) {
        let originStr = '';
        let isActive = true;
        let type = 'MERCHANT_WEB';
        if (typeof item === 'string') {
            originStr = item;
        } else if (typeof item === 'object' && item !== null) {
            originStr = item.origin || '';
            if (item.isActive !== undefined) {
                isActive = Boolean(item.isActive);
            }
            if (item.type !== undefined) {
                type = normalizeCorsOriginType(item.type);
            }
        }
        const sanitized = sanitizeOriginInput(originStr);
        if (sanitized && !seen.has(sanitized)) {
            seen.add(sanitized);
            list.push({ origin: sanitized, type, isActive });
        }
    }
    return list;
};

const normalizeFeatureInputList = (values = []) =>
    normalizeStringList(values).map((value) => normalizeMerchantFeatureKey(value));

const normalizeFeatureInputs = (features = []) => {
    if (Array.isArray(features)) {
        return features;
    }

    if (features && typeof features === 'object') {
        return Object.entries(features).map(([featureKey, value]) => {
            if (value && typeof value === 'object' && !Array.isArray(value)) {
                return {
                    featureKey,
                    enabled: value.enabled !== undefined ? value.enabled : true,
                    config: value.config ?? null,
                    operations: value.operations,
                };
            }

            return {
                featureKey,
                enabled: Boolean(value),
            };
        });
    }

    return [];
};

const getDefaultOperations = (featureKey) =>
    normalizeStringList(MERCHANT_DEFAULT_FEATURE_OPERATIONS[featureKey] || ['read']);

const buildMerchantFeatureInputs = (payload = {}) => {
    const featureInputs = normalizeFeatureInputs(payload.features);
    const webAccess = normalizeOptionalBoolean(payload.webAccess);
    const appAccess = normalizeOptionalBoolean(payload.appAccess);
    const requestedWebModules = normalizeFeatureInputList(payload.webModules);
    const requestedServices = normalizeFeatureInputList(payload.services);

    if (webAccess !== null || requestedWebModules.length) {
        const enabled = webAccess !== false;
        featureInputs.push({ featureKey: 'WEB_ACCESS', enabled });

        const webModules = requestedWebModules.length ? requestedWebModules : MERCHANT_WEB_MODULE_FEATURE_KEYS;

        featureInputs.push(
            ...MERCHANT_WEB_MODULE_FEATURE_KEYS.map((featureKey) => ({ featureKey, enabled: false })),
            ...webModules.map((featureKey) => ({ featureKey, enabled })),
        );
    }

    if (appAccess !== null || requestedServices.length) {
        const enabled = appAccess !== false;
        featureInputs.push({ featureKey: 'APP_ACCESS', enabled });

        const services = requestedServices.length ? requestedServices : MERCHANT_APP_SERVICE_FEATURE_KEYS;

        featureInputs.push(
            ...MERCHANT_APP_SERVICE_FEATURE_KEYS.map((featureKey) => ({ featureKey, enabled: false })),
            ...services.map((featureKey) => ({ featureKey, enabled })),
        );
    }

    return featureInputs;
};

const buildFeatureAccessItems = (features = []) => {
    const featureMap = new Map();
    const invalidFeatures = [];

    // Pre-populate all MERCHANT_FEATURE_KEYS as disabled by default
    for (const key of MERCHANT_FEATURE_KEYS) {
        featureMap.set(key, {
            featureKey: key,
            enabled: false,
            config: null,
            operations: getDefaultOperations(key),
        });
    }

    for (const feature of Array.isArray(features) ? features : []) {
        const rawKey = typeof feature === 'string' ? feature : feature?.featureKey;
        const featureKey = normalizeMerchantFeatureKey(rawKey);

        if (!MERCHANT_FEATURE_KEYS.includes(featureKey)) {
            invalidFeatures.push(featureKey || rawKey);
            continue;
        }

        featureMap.set(featureKey, {
            featureKey,
            enabled: feature?.enabled !== undefined ? Boolean(feature.enabled) : true,
            config: feature?.config ?? null,
            operations: normalizeStringList(
                feature?.operations ?? feature?.config?.operations ?? getDefaultOperations(featureKey),
            ),
        });
    }

    return {
        items: [...featureMap.values()],
        invalidFeatures,
    };
};

const buildMerchantInclude = () => ({
    users: {
        where: {
            userRole: {
                in: ['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF'],
            },
        },
        select: {
            uid: true,
            displayId: true,
            fullName: true,
            email: true,
            phoneNo: true,
            userRole: true,
            merchantId: true,
            createdAt: true,
            isDeleted: true,
        },
        orderBy: [{ createdAt: 'desc' }],
    },
    _count: {
        select: {
            vehicles: true,
        },
    },
    currentPlan: true,
    subscriptions: {
        where: { status: 'QUEUED' },
        include: { plan: true },
        orderBy: { startDate: 'asc' },
        take: 1
    },
    corsOrigins: {
        select: {
            id: true,
            origin: true,
            type: true,
            isActive: true,
            createdAt: true,
            updatedAt: true,
        },
        orderBy: { createdAt: 'asc' },
    },
});

const formatCleanMerchantResponse = (merchant, includeUsers = false) => {
    if (!merchant) return null;
    const queuedSub = merchant.subscriptions?.[0] || null;
    const response = {
        merchantId: merchant.merchantId,
        displayId: merchant.displayId || null,
        legalName: merchant.legalName,
        contactName: merchant.contactName,
        email: merchant.email,
        phoneNo: merchant.phoneNo,
        address: merchant.address,
        logoUrl: merchant.logoUrl,
        status: merchant.status,
        revenueModel: merchant.revenueModel || 'COMMISSION',
        gstNo: merchant.gstNo,
        gstOnSubscription: merchant.gstOnSubscription ? Number(merchant.gstOnSubscription) : null,
        currentPlanId: merchant.currentPlanId,
        planName: merchant.currentPlan ? merchant.currentPlan.name : null,
        vehiclesCount: merchant._count ? merchant._count.vehicles : 0,
        createdAt: merchant.createdAt,
        updatedAt: merchant.updatedAt,
        queuedPlan: queuedSub ? {
            planId: queuedSub.planId,
            name: queuedSub.plan?.name || 'N/A',
            price: queuedSub.plan?.price || 0,
            startDate: queuedSub.startDate,
            endDate: queuedSub.endDate
        } : null,
        corsOrigins: (merchant.corsOrigins || []).map((o) => ({
            id: o.id,
            origin: o.origin,
            type: o.type,
            isActive: o.isActive,
            createdAt: o.createdAt,
            updatedAt: o.updatedAt,
        })),
    };
    if (includeUsers) {
        response.users = merchant.users || [];
    }
    return response;
};

const buildMerchantListSelect = () => ({
    merchantId: true,
    displayId: true,
    legalName: true,
    contactName: true,
    email: true,
    phoneNo: true,
    logoUrl: true,
    address: true,
    status: true,
    revenueModel: true,
    currentPlanId: true,
    currentPlan: {
        select: {
            name: true,
        },
    },
    blockedReason: true,
    blockedAt: true,
    unblockedAt: true,
    isDeleted: true,
    deletedAt: true,
    createdBy: true,
    updatedBy: true,
    createdAt: true,
    updatedAt: true,
    _count: {
        select: {
            vehicles: true,
        },
    },
    corsOrigins: {
        select: {
            id: true,
            origin: true,
            type: true,
            isActive: true,
        },
        orderBy: { createdAt: 'asc' },
    },
});

const getMerchantWhere = (query = {}) => {
    const where = {
        isDeleted: false,
    };

    if (query.fromDate || query.toDate) {
        where.createdAt = {
            ...(query.fromDate ? { gte: query.fromDate } : {}),
            ...(query.toDate ? { lte: query.toDate } : {}),
        };
    }

    if (query.search) {
        const search = String(query.search).trim();
        where.OR = [
            { legalName: { contains: search, mode: 'insensitive' } },
            { contactName: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
            { phoneNo: { contains: search, mode: 'insensitive' } },
            { logoUrl: { contains: search, mode: 'insensitive' } },
        ];
    }

    const status = query.status ? String(query.status).trim().toUpperCase() : '';
    if (status && status !== 'ALL') {
        where.status = status;
    }

    const revenueModel = query.revenueModel ? String(query.revenueModel).trim().toUpperCase() : '';
    if (revenueModel && ['SUBSCRIPTION', 'COMMISSION'].includes(revenueModel)) {
        where.revenueModel = revenueModel;
    }

    if (query.featureKey) {
        where.featureAccesses = {
            some: {
                featureKey: String(query.featureKey).trim().toUpperCase(),
            },
        };
    }

    return where;
};

const normalizeMerchantPayload = (body = {}) => ({
    legalName: body.legalName ? String(body.legalName).trim() : null,
    contactName: body.contactName ? String(body.contactName).trim() : null,
    email: body.email ? String(body.email).trim().toLowerCase() : null,
    phoneNo: body.phoneNo ? String(body.phoneNo).trim() : null,
    countryCode: body.countryCode || body.dialCode ? String(body.countryCode || body.dialCode).trim() : null,
    logoUrl: body.logoUrl ? String(body.logoUrl).trim() : null,
    address: body.address ? String(body.address).trim() : null,
    revenueModel: body.revenueModel ? String(body.revenueModel).trim().toUpperCase() : undefined,
    features: Array.isArray(body.features) ? body.features : [],
    webAccess: body.webAccess,
    appAccess: body.appAccess,
    services: Array.isArray(body.services) ? body.services : [],
    webModules: Array.isArray(body.webModules) ? body.webModules : [],
    owner: body.owner && typeof body.owner === 'object' ? body.owner : null,
    password: body.password ? String(body.password) : null,
    status: body.status ? String(body.status).trim().toUpperCase() : 'ACTIVE',
    planId: body.planId ? String(body.planId).trim() : null,
    gstNo: body.gstNo ? String(body.gstNo).trim() : null,
    gstOnSubscription: body.gstOnSubscription !== undefined && body.gstOnSubscription !== null ? Number(body.gstOnSubscription) : null,
    corsOrigins: body.corsOrigins !== undefined ? normalizeCorsOriginsInput(body.corsOrigins) : undefined,
});

const normalizeOwnerPayload = (owner = null, parentPayload = {}) => {
    if (!owner || typeof owner !== 'object') {
        if (parentPayload.password) {
            return {
                email: parentPayload.email || '',
                phoneNo: parentPayload.phoneNo || '',
                countryCode: parentPayload.countryCode || DEFAULT_COUNTRY_CODE,
                fullName: parentPayload.contactName || '',
                password: parentPayload.password,
                role: 'MERCHANT_OWNER',
            };
        }
        return null;
    }

    return {
        ...owner,
        email: owner.email ? String(owner.email).trim().toLowerCase() : parentPayload.email || '',
        phoneNo: owner.phoneNo ? String(owner.phoneNo).trim() : parentPayload.phoneNo || '',
        countryCode: (owner.countryCode || owner.dialCode) ? String(owner.countryCode || owner.dialCode).trim() : (parentPayload.countryCode || DEFAULT_COUNTRY_CODE),
        fullName: owner.fullName ? String(owner.fullName).trim() : parentPayload.contactName || '',
        password: owner.password || parentPayload.password || '',
        role: normalizeRBACRole(owner.role || 'MERCHANT_OWNER'),
    };
};

const validateOwnerPayload = (owner = {}) => {
    if (!owner) {
        return { ok: true };
    }

    if (!owner.email) {
        return { ok: false, message: merchantOwnerEmailRequiredMessage };
    }

    const emailValidation = validateRealEmailAddress(owner.email);
    if (!emailValidation.ok) {
        return { ok: false, message: emailValidation.message || realEmailAddressInvalidMessage };
    }

    if (!owner.password) {
        return { ok: false, message: merchantOwnerPasswordRequiredMessage };
    }

    if (!owner.phoneNo) {
        return { ok: false, message: merchantOwnerPhoneRequiredMessage };
    }

    const phoneValidation = normalizePhoneWithCountryCode(
        owner.phoneNo,
        owner.countryCode || owner.dialCode || DEFAULT_COUNTRY_CODE,
        DEFAULT_COUNTRY_CODE
    );
    if (!phoneValidation.ok) {
        return { ok: false, message: phoneValidation.message };
    }

    if (owner.role && !merchantRoleIsValid(owner.role)) {
        return { ok: false, message: merchantOwnerRoleInvalidMessage };
    }

    return { ok: true };
};

const validateOwnerUniqueness = async (owner = null) => {
    if (!owner) {
        return { ok: true };
    }

    const ownerPhoneCandidates = owner.phoneNo
        ? buildPhoneLookupCandidates(owner.phoneNo, owner.countryCode || DEFAULT_COUNTRY_CODE, DEFAULT_COUNTRY_CODE)
        : [];

    const duplicateUser = await prisma.user.findFirst({
        where: {
            OR: [
                owner.email ? { email: owner.email } : null,
                ownerPhoneCandidates.length ? { phoneNo: { in: ownerPhoneCandidates } } : null,
            ].filter(Boolean),
        },
        select: {
            email: true,
            phoneNo: true,
        },
    });

    if (!duplicateUser) {
        return { ok: true };
    }

    if (owner.email && duplicateUser.email === owner.email) {
        return { ok: false, message: merchantOwnerEmailAlreadyExistsMessage };
    }

    if (owner.phoneNo && duplicateUser.phoneNo) {
        return { ok: false, message: merchantOwnerPhoneAlreadyExistsMessage };
    }

    return { ok: false, message: merchantOwnerEmailAlreadyExistsMessage };
};

const loadMerchantById = (merchantId) =>
    prisma.merchant.findFirst({
        where: {
            merchantId,
            isDeleted: false,
        },
        include: buildMerchantInclude(),
    });

export const createMerchantHelper = async (body, adminUserId = null) => {
    const payload = normalizeMerchantPayload(body);

    const plainPassword =
        (payload.password && String(payload.password).trim()) ||
        (payload.owner?.password && String(payload.owner.password).trim()) ||
        generateRandomPassword();

    payload.password = plainPassword;
    payload.owner = normalizeOwnerPayload(payload.owner, payload);
    payload.owner.password = plainPassword;

    const ownerValidation = validateOwnerPayload(payload.owner);
    const merchantEmailValidation = payload.email ? validateRealEmailAddress(payload.email) : { ok: true, value: null };
    const merchantPhoneValidation = payload.phoneNo
        ? normalizePhoneWithCountryCode(payload.phoneNo, payload.countryCode || DEFAULT_COUNTRY_CODE, DEFAULT_COUNTRY_CODE)
        : { ok: true, phoneNo: null, countryCode: DEFAULT_COUNTRY_CODE };

    if (!payload.revenueModel || !['SUBSCRIPTION', 'COMMISSION'].includes(payload.revenueModel)) {
        return returnFormatter(false, 'Revenue model is required. Please select either SUBSCRIPTION or COMMISSION.');
    }

    if (!MERCHANT_STATUSES.includes(payload.status)) {
        return returnFormatter(false, merchantStatusInvalidMessage);
    }

    if (!ownerValidation.ok) {
        return returnFormatter(false, ownerValidation.message);
    }

    if (!merchantEmailValidation.ok) {
        return returnFormatter(false, merchantEmailValidation.message);
    }

    if (!merchantPhoneValidation.ok) {
        return returnFormatter(false, merchantPhoneValidation.message);
    }

    payload.email = merchantEmailValidation.value;
    payload.phoneNo = merchantPhoneValidation.phoneNo;
    payload.owner = normalizeOwnerPayload(payload.owner, payload);
    if (payload.owner && payload.owner.phoneNo) {
        const ownerPhoneVal = normalizePhoneWithCountryCode(
            payload.owner.phoneNo,
            payload.owner.countryCode || payload.countryCode || DEFAULT_COUNTRY_CODE,
            DEFAULT_COUNTRY_CODE
        );
        if (ownerPhoneVal.ok) {
            payload.owner.phoneNo = ownerPhoneVal.phoneNo;
            payload.owner.countryCode = ownerPhoneVal.countryCode;
        }
    }

    const merchantPhoneCandidates = payload.phoneNo
        ? buildPhoneLookupCandidates(payload.phoneNo, merchantPhoneValidation.countryCode, DEFAULT_COUNTRY_CODE)
        : [];
    const orConditions = [
        payload.email ? { email: payload.email } : null,
        merchantPhoneCandidates.length ? { phoneNo: { in: merchantPhoneCandidates } } : null,
    ].filter(Boolean);

    const duplicateMerchant = orConditions.length > 0 ? await prisma.merchant.findFirst({
        where: { OR: orConditions },
        select: {
            merchantId: true,
            email: true,
            phoneNo: true,
        },
    }) : null;

    if (duplicateMerchant) {
        if (payload.email && duplicateMerchant.email === payload.email) {
            return returnFormatter(false, merchantEmailAlreadyExistsMessage);
        }

        if (payload.phoneNo && duplicateMerchant.phoneNo) {
            return returnFormatter(false, merchantPhoneAlreadyExistsMessage);
        }

        return returnFormatter(false, merchantEmailAlreadyExistsMessage);
    }

    const ownerUniqueness = await validateOwnerUniqueness(payload.owner);
    if (!ownerUniqueness.ok) {
        return returnFormatter(false, ownerUniqueness.message);
    }

    const createdMerchant = await prisma.$transaction(async (tx) => {
        const ownerPayload = payload.owner;
        const displayId = await generateMerchantDisplayId(payload.legalName, tx);

        const merchant = await tx.merchant.create({
            data: {
                displayId,
                name: payload.legalName,
                code: sanitizeMerchantCode(payload.legalName),
                legalName: payload.legalName,
                contactName: payload.contactName,
                email: payload.email,
                phoneNo: payload.phoneNo,
                logoUrl: payload.logoUrl,
                address: payload.address,
                status: payload.status,
                revenueModel: payload.revenueModel,
                gstNo: payload.gstNo,
                currentPlanId: null,
                googleApiTokenBalance: 0,
                smsTokenBalance: 0,
                monthlyGoogleTokenQuota: 0,
                monthlyGoogleTokensRemaining: 0,
                monthlySmsTokenQuota: 0,
                monthlySmsTokensRemaining: 0,
                planStorageBytes: 0,
                storageUsedBytes: 0,
                createdBy: adminUserId,
                updatedBy: adminUserId,
            },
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
            },
        });

        if (ownerPayload) {
            const hashedPassword = await bcrypt.hash(String(ownerPayload.password), 10);

            await tx.user.create({
                data: createEmailUserFormatter({
                    email: ownerPayload.email,
                    password: hashedPassword,
                    phoneNo: ownerPayload.phoneNo,
                    countryCode: ownerPayload.countryCode || payload.countryCode || DEFAULT_COUNTRY_CODE,
                    fullName: ownerPayload.fullName,
                    role: ownerPayload.role,
                    merchantId: merchant.merchantId,
                }),
            });
        }

        if (Array.isArray(payload.corsOrigins) && payload.corsOrigins.length > 0) {
            await tx.merchantCorsOrigin.createMany({
                data: payload.corsOrigins.map((co) => ({
                    merchantId: merchant.merchantId,
                    origin: co.origin,
                    type: co.type || 'MERCHANT_WEB',
                    isActive: co.isActive ?? true,
                })),
                skipDuplicates: true,
            });
        }

        return merchant;
    });

    const merchant = await loadMerchantById(createdMerchant.merchantId);

    await writeMerchantAuditLog(prisma, {
        merchantId: createdMerchant.merchantId,
        action: 'CREATE_MERCHANT',
        entityId: createdMerchant.merchantId,
        oldValue: null,
        newValue: merchant,
        performedBy: adminUserId,
    });

    if (adminUserId) {
        await writeAdminAuditLog(prisma, {
            adminUser: adminUserId,
            module: 'MANAGE_MERCHANTS',
            action: 'CREATE_MERCHANT',
            entityId: createdMerchant.merchantId,
            oldValue: null,
            newValue: merchant,
            description: `Created new merchant profile: "${merchant.legalName}"`
        });
    }

    const cleanMerchantResponse = {
        merchantId: merchant.merchantId,
        legalName: merchant.legalName,
        contactName: merchant.contactName,
        email: merchant.email,
        phoneNo: merchant.phoneNo,
        address: merchant.address || payload.address,
        logoUrl: merchant.logoUrl,
        status: merchant.status,
        gstNo: merchant.gstNo,
        currentPlanId: merchant.currentPlanId,
        planName: merchant.currentPlan ? merchant.currentPlan.name : null,
        createdAt: merchant.createdAt,
        updatedAt: merchant.updatedAt,
        corsOrigins: (merchant.corsOrigins || []).map((o) => ({
            id: o.id,
            origin: o.origin,
            type: o.type,
            isActive: o.isActive,
            createdAt: o.createdAt,
            updatedAt: o.updatedAt,
        })),
    };

    // 1. Send Account Created Email to merchant
    try {
        let dynamicLoginUrl = null;
        const merchantWebOrigin = (merchant.corsOrigins || []).find((co) => co.isActive && co.type === 'MERCHANT_WEB');
        if (merchantWebOrigin?.origin) {
            dynamicLoginUrl = `${merchantWebOrigin.origin.replace(/\/+$/, '')}/sign-in`;
        }

        await sendMerchantAccountCreatedEmail({
            to: payload.owner?.email || payload.email,
            contactName: payload.owner?.fullName || payload.contactName,
            legalName: payload.legalName,
            email: payload.owner?.email || payload.email,
            password: plainPassword,
            loginUrl: dynamicLoginUrl,
            merchantId: merchant.merchantId,
        });
    } catch (mailError) {
        console.error('Failed to send merchant account creation email:', mailError);
    }

    return returnFormatter(true, merchantCreatedSuccessMessage, cleanMerchantResponse);
};

export const getAllMerchantsHelper = async (query = {}, adminUserId = null) => {
    const payload = {
        ...query,
        page: Math.max(Number(query.page) || 1, 1),
        limit: Math.min(Math.max(Number(query.limit) || 20, 1), 100),
        fromDate: query.fromDate && !Number.isNaN(new Date(query.fromDate).getTime()) ? new Date(query.fromDate) : undefined,
        toDate: query.toDate && !Number.isNaN(new Date(query.toDate).getTime()) ? new Date(query.toDate) : undefined,
    };
    const normalizedStatus = payload.status ? String(payload.status).trim().toUpperCase() : '';
    if (normalizedStatus && normalizedStatus !== 'ALL' && !MERCHANT_STATUSES.includes(normalizedStatus)) {
        return returnFormatter(false, merchantStatusInvalidMessage);
    }

    payload.status = normalizedStatus;
    const where = getMerchantWhere(payload);
    const total = await prisma.merchant.count({ where });
    const totalPages = Math.ceil(total / payload.limit);
    const effectivePage = totalPages > 0 ? Math.min(payload.page, totalPages) : 1;
    const skip = (effectivePage - 1) * payload.limit;

    const rawItems = await prisma.merchant.findMany({
        where,
        skip,
        take: payload.limit,
        select: buildMerchantListSelect(),
        orderBy: [{ createdAt: 'desc' }],
    });

    const items = rawItems.map((item) => {
        const { _count, currentPlan, ...rest } = item;
        return {
            ...rest,
            planName: currentPlan ? currentPlan.name : null,
            vehiclesCount: _count ? _count.vehicles : 0,
        };
    });

    if (adminUserId) {
        await writeAdminAuditLog(prisma, {
            adminUser: adminUserId,
            module: 'MANAGE_MERCHANTS',
            action: 'LIST_MERCHANTS',
            newValue: query,
            description: 'Listed merchant profiles'
        });
    }

    return returnFormatter(true, merchantListSuccessMessage, {
        items,
        pagination: {
            page: effectivePage,
            requestedPage: payload.page,
            limit: payload.limit,
            total,
            totalPages,
        },
    });
};

export const getMerchantDetailsHelper = async (merchantId, adminUserId = null) => {
    const merchant = await loadMerchantById(merchantId);

    if (!merchant) {
        return returnFormatter(false, merchantNotFoundMessage);
    }

    if (adminUserId) {
        await writeAdminAuditLog(prisma, {
            adminUser: adminUserId,
            module: 'MANAGE_MERCHANTS',
            action: 'VIEW_MERCHANT_DETAILS',
            entityId: merchantId,
            description: `Viewed details of merchant: "${merchant.legalName}"`
        });
    }

    const subscriptions = await prisma.merchantSubscription.findMany({
        where: { merchantId },
        include: { plan: true },
        orderBy: { createdAt: 'desc' }
    });

    const invoices = await prisma.saaSInvoice.findMany({
        where: { merchantId },
        select: { id: true, planId: true, amount: true, invoiceNumber: true, paymentMethod: true, status: true, billingDate: true, createdAt: true }
    });

    const planPurchaseHistory = subscriptions.map(sub => {
        const matchedInvoice = invoices.find(inv => inv.planId === sub.planId && Math.abs(new Date(inv.billingDate || inv.createdAt).getTime() - new Date(sub.createdAt).getTime()) < 1000 * 60 * 60 * 24 * 7) || invoices.find(inv => inv.planId === sub.planId);

        let parsedServices = [];
        try {
            parsedServices = typeof sub.plan?.services === 'string' ? JSON.parse(sub.plan.services) : (sub.plan?.services || []);
        } catch (e) {
            parsedServices = [];
        }

        return {
            subscriptionId: sub.id,
            status: sub.status,
            startDate: sub.startDate,
            endDate: sub.endDate,
            createdAt: sub.createdAt,
            plan: sub.plan ? {
                id: sub.plan.id,
                name: sub.plan.name,
                price: matchedInvoice ? Number(matchedInvoice.amount) : Number(sub.plan.price),
                durationInDays: sub.plan.durationInDays,
                services: parsedServices
            } : null,
            invoice: matchedInvoice ? {
                invoiceId: matchedInvoice.id,
                invoiceNumber: matchedInvoice.invoiceNumber,
                amount: Number(matchedInvoice.amount),
                status: matchedInvoice.status,
                paymentMethod: matchedInvoice.paymentMethod,
                billingDate: matchedInvoice.billingDate
            } : null
        };
    });

    const response = formatCleanMerchantResponse(merchant, false);
    response.planPurchaseHistory = planPurchaseHistory;

    return returnFormatter(true, merchantDetailSuccessMessage, response);
};

export const updateMerchantHelper = async (merchantId, body, adminUserId = null) => {
    const existingMerchant = await loadMerchantById(merchantId);

    if (!existingMerchant) {
        return returnFormatter(false, merchantNotFoundMessage);
    }

    const payload = normalizeMerchantPayload(body);

    const existingOwner = existingMerchant.users?.find(u => u.userRole === 'MERCHANT_OWNER');
    const currentOwnerEmail = existingOwner?.email || existingMerchant.email;
    const currentOwnerPhoneNo = existingOwner?.phoneNo || existingMerchant.phoneNo;

    const targetEmail = payload.email || payload.owner?.email;
    const targetPhoneNo = payload.phoneNo || payload.owner?.phoneNo;
    const targetContactName = payload.contactName || payload.owner?.fullName;

    if (targetEmail && targetEmail !== currentOwnerEmail) {
        const duplicateMerchant = await prisma.merchant.findFirst({
            where: {
                merchantId: { not: merchantId },
                email: targetEmail,
            },
            select: { merchantId: true },
        });

        if (duplicateMerchant) {
            return returnFormatter(false, merchantEmailAlreadyExistsMessage);
        }

        const duplicateUser = await prisma.user.findFirst({
            where: { email: targetEmail },
            select: { uid: true },
        });

        if (duplicateUser) {
            return returnFormatter(false, merchantOwnerEmailAlreadyExistsMessage);
        }
    }

    let validatedPhoneNo = null;
    let validatedCountryCode = null;
    if (targetPhoneNo) {
        const requestedDialCode = payload.countryCode || payload.owner?.countryCode || existingOwner?.countryCode || DEFAULT_COUNTRY_CODE;
        const phoneValidation = normalizePhoneWithCountryCode(targetPhoneNo, requestedDialCode, DEFAULT_COUNTRY_CODE);
        if (!phoneValidation.ok) {
            return returnFormatter(false, phoneValidation.message);
        }
        validatedPhoneNo = phoneValidation.phoneNo;
        validatedCountryCode = phoneValidation.countryCode;

        const targetPhoneCandidates = buildPhoneLookupCandidates(targetPhoneNo, validatedCountryCode, DEFAULT_COUNTRY_CODE);
        const currentPhoneCandidates = currentOwnerPhoneNo
            ? buildPhoneLookupCandidates(currentOwnerPhoneNo, existingOwner?.countryCode || DEFAULT_COUNTRY_CODE, DEFAULT_COUNTRY_CODE)
            : [];
        const isSameLogicalPhone = Boolean(currentOwnerPhoneNo && currentPhoneCandidates.includes(validatedPhoneNo));

        if (!isSameLogicalPhone) {
            const duplicateMerchant = await prisma.merchant.findFirst({
                where: {
                    merchantId: { not: merchantId },
                    phoneNo: { in: targetPhoneCandidates },
                },
                select: { merchantId: true },
            });

            if (duplicateMerchant) {
                return returnFormatter(false, merchantPhoneAlreadyExistsMessage);
            }

            const duplicateUser = await prisma.user.findFirst({
                where: {
                    phoneNo: { in: targetPhoneCandidates },
                    ...(existingOwner?.uid ? { uid: { not: existingOwner.uid } } : {}),
                },
                select: { uid: true },
            });

            if (duplicateUser) {
                return returnFormatter(false, merchantOwnerPhoneAlreadyExistsMessage);
            }
        }
    }

    if (!MERCHANT_STATUSES.includes(payload.status)) {
        return returnFormatter(false, merchantStatusInvalidMessage);
    }

    const newPassword = payload.password || payload.owner?.password;

    let newlyAssignedPlanInfo = null;

    const updatedMerchant = await prisma.$transaction(async (tx) => {
        let newGoogleTokens = existingMerchant.googleApiTokenBalance;
        let newSmsTokens = existingMerchant.smsTokenBalance;
        let newPlanStorageBytes = existingMerchant.planStorageBytes ?? 0;

        const activePlanId = payload.planId !== undefined ? payload.planId : existingMerchant.currentPlanId;
        const activePlan = activePlanId ? await tx.saaSPlan.findUnique({ where: { id: activePlanId } }) : null;

        let shouldUpdateMerchantPlanId = true;

        if (payload.planId !== undefined && payload.planId !== existingMerchant.currentPlanId) {
            if (activePlan) {
                // Check if merchant has an active subscription that hasn't expired yet
                const currentActiveSub = await tx.merchantSubscription.findFirst({
                    where: {
                        merchantId,
                        status: 'ACTIVE',
                        endDate: { gte: new Date() }
                    },
                    orderBy: { endDate: 'desc' }
                });

                if (currentActiveSub) {
                    shouldUpdateMerchantPlanId = false;
                    newGoogleTokens = existingMerchant.googleApiTokenBalance;
                    newSmsTokens = existingMerchant.smsTokenBalance;

                    const inv = await tx.saaSInvoice.create({
                        data: {
                            invoiceNumber: `INV-${existingMerchant.code || merchantId.slice(-6).toUpperCase()}-${Date.now().toString().slice(-6)}`,
                            merchantId,
                            planId: activePlan.id,
                            amount: activePlan.price,
                            paymentMethod: 'BANK_TRANSFER',
                            status: 'PAID',
                            billingDate: new Date(),
                            paidAt: new Date(),
                        }
                    });

                    const startSubDate = new Date(currentActiveSub.endDate);
                    const endSubDate = new Date(startSubDate.getTime() + activePlan.durationInDays * 24 * 60 * 60 * 1000);

                    await tx.merchantSubscription.create({
                        data: {
                            merchantId,
                            planId: activePlan.id,
                            startDate: startSubDate,
                            endDate: endSubDate,
                            status: 'QUEUED'
                        }
                    });

                    newlyAssignedPlanInfo = {
                        plan: activePlan,
                        startDate: startSubDate,
                        endDate: endSubDate,
                        invoiceNumber: inv.invoiceNumber,
                        isQueued: true,
                    };
                } else {
                    newGoogleTokens = activePlan.includedGoogleTokens;
                    newSmsTokens = activePlan.includedSmsTokens;
                    newPlanStorageBytes = Number(activePlan.includedStorageMb ?? 1024) * 1024 * 1024;

                    await tx.merchantSubscription.updateMany({
                        where: { merchantId, status: 'ACTIVE' },
                        data: { status: 'INACTIVE' }
                    });

                    const inv = await tx.saaSInvoice.create({
                        data: {
                            invoiceNumber: `INV-${existingMerchant.code || merchantId.slice(-6).toUpperCase()}-${Date.now().toString().slice(-6)}`,
                            merchantId,
                            planId: activePlan.id,
                            amount: activePlan.price,
                            paymentMethod: 'BANK_TRANSFER',
                            status: 'PAID',
                            billingDate: new Date(),
                            paidAt: new Date(),
                        }
                    });

                    const startSubDate = new Date();
                    const endSubDate = new Date(Date.now() + activePlan.durationInDays * 24 * 60 * 60 * 1000);

                    await tx.merchantSubscription.create({
                        data: {
                            merchantId,
                            planId: activePlan.id,
                            startDate: startSubDate,
                            endDate: endSubDate,
                            status: 'ACTIVE'
                        }
                    });

                    newlyAssignedPlanInfo = {
                        plan: activePlan,
                        startDate: startSubDate,
                        endDate: endSubDate,
                        invoiceNumber: inv.invoiceNumber,
                        isQueued: false,
                    };
                }
            } else {
                await tx.merchantSubscription.updateMany({
                    where: { merchantId, status: 'ACTIVE' },
                    data: { status: 'INACTIVE' }
                });
            }
        }

        const userUpdateData = {};

        if (newPassword) {
            userUpdateData.password = await bcrypt.hash(String(newPassword), 10);
        }
        if (targetEmail && targetEmail !== currentOwnerEmail) {
            userUpdateData.email = targetEmail;
        }
        if (validatedPhoneNo && validatedPhoneNo !== currentOwnerPhoneNo) {
            userUpdateData.phoneNo = validatedPhoneNo;
            if (validatedCountryCode) {
                userUpdateData.countryCode = validatedCountryCode;
            }
        } else if (payload.countryCode) {
            userUpdateData.countryCode = normalizeDialCode(payload.countryCode, DEFAULT_COUNTRY_CODE);
        }
        if (targetContactName && targetContactName !== (existingOwner?.fullName || existingMerchant.contactName)) {
            userUpdateData.fullName = targetContactName;
        }

        if (Object.keys(userUpdateData).length > 0) {
            await tx.user.updateMany({
                where: {
                    merchantId,
                    userRole: 'MERCHANT_OWNER',
                },
                data: userUpdateData,
            });
        }

        if (Array.isArray(payload.corsOrigins)) {
            await tx.merchantCorsOrigin.deleteMany({
                where: { merchantId },
            });
            if (payload.corsOrigins.length > 0) {
                await tx.merchantCorsOrigin.createMany({
                    data: payload.corsOrigins.map((co) => ({
                        merchantId,
                        origin: co.origin,
                        type: co.type || 'MERCHANT_WEB',
                        isActive: co.isActive ?? true,
                    })),
                    skipDuplicates: true,
                });
            }
        }

        const newLegalName = payload.legalName !== null ? payload.legalName : existingMerchant.legalName;

        return tx.merchant.update({
            where: { merchantId },
            data: {
                name: newLegalName,
                code: sanitizeMerchantCode(newLegalName),
                legalName: newLegalName,
                contactName: targetContactName !== undefined ? targetContactName : existingMerchant.contactName,
                email: targetEmail !== undefined ? targetEmail : existingMerchant.email,
                phoneNo: validatedPhoneNo !== null ? validatedPhoneNo : existingMerchant.phoneNo,
                logoUrl: payload.logoUrl !== null ? payload.logoUrl : existingMerchant.logoUrl,
                address: payload.address !== null ? payload.address : existingMerchant.address,
                status: payload.status,
                gstNo: payload.gstNo !== null ? payload.gstNo : existingMerchant.gstNo,
                currentPlanId: payload.planId !== null ? (shouldUpdateMerchantPlanId ? payload.planId : existingMerchant.currentPlanId) : null,
                googleApiTokenBalance: newGoogleTokens,
                smsTokenBalance: newSmsTokens,
                planStorageBytes: newPlanStorageBytes,
                ...(shouldUpdateMerchantPlanId && newlyAssignedPlanInfo?.plan && !newlyAssignedPlanInfo.isQueued ? {
                    monthlyGoogleTokenQuota: newlyAssignedPlanInfo.plan.includedGoogleTokens,
                    monthlyGoogleTokensRemaining: newlyAssignedPlanInfo.plan.includedGoogleTokens,
                    monthlySmsTokenQuota: newlyAssignedPlanInfo.plan.includedSmsTokens,
                    monthlySmsTokensRemaining: newlyAssignedPlanInfo.plan.includedSmsTokens,
                    monthlyWebRtcQuota: Number(newlyAssignedPlanInfo.plan.includedCallMins ?? 0),
                    monthlyWebRtcRemaining: Number(newlyAssignedPlanInfo.plan.includedCallMins ?? 0),
                    webrtcMinutesBalance: Number(newlyAssignedPlanInfo.plan.includedCallMins ?? 0),
                    webrtcMinutesAllocated: Number(newlyAssignedPlanInfo.plan.includedCallMins ?? 0),
                } : {}),
                ...(shouldUpdateMerchantPlanId && payload.planId ? { storageAlertSentAt: null } : {}),
                updatedBy: adminUserId,
                isDeleted: false,
            },
            include: buildMerchantInclude(),
        });
    });

    invalidateCorsOriginCache(merchantId);

    await writeMerchantAuditLog(prisma, {
        merchantId,
        action: 'UPDATE_MERCHANT',
        entityId: merchantId,
        oldValue: existingMerchant,
        newValue: updatedMerchant,
        performedBy: adminUserId,
    });

    if (adminUserId) {
        await writeAdminAuditLog(prisma, {
            adminUser: adminUserId,
            module: 'MANAGE_MERCHANTS',
            action: 'UPDATE_MERCHANT',
            entityId: merchantId,
            oldValue: existingMerchant,
            newValue: updatedMerchant,
            description: `Updated profile details for merchant: "${updatedMerchant.legalName}"`
        });
    }

    if (newlyAssignedPlanInfo) {
        const recipientEmail = targetEmail || existingOwner?.email || existingMerchant.email;
        const recipientName = targetContactName || existingOwner?.fullName || existingMerchant.contactName;
        try {
            let invoicePdfBuffer = null;
            try {
                invoicePdfBuffer = await generateSaaSInvoicePdf({
                    invoiceNumber: newlyAssignedPlanInfo.invoiceNumber,
                    billingDate: new Date(),
                    paidAt: new Date(),
                    amount: newlyAssignedPlanInfo.plan.price,
                    paymentMethod: 'BANK_TRANSFER',
                    status: 'PAID',
                    merchant: {
                        legalName: updatedMerchant.legalName,
                        name: updatedMerchant.legalName,
                        code: updatedMerchant.code,
                        address: updatedMerchant.address,
                        email: recipientEmail,
                        phoneNo: validatedPhoneNo || existingMerchant.phoneNo,
                        gstNo: updatedMerchant.gstNo,
                    },
                    plan: {
                        name: newlyAssignedPlanInfo.plan.name,
                        durationInDays: newlyAssignedPlanInfo.plan.durationInDays,
                    },
                });
            } catch (pdfError) {
                console.error('Failed to generate SaaS Invoice PDF on merchant update:', pdfError);
            }

            await sendMerchantPlanAssignedEmail({
                to: recipientEmail,
                contactName: recipientName,
                legalName: updatedMerchant.legalName,
                planName: newlyAssignedPlanInfo.plan.name,
                price: newlyAssignedPlanInfo.plan.price,
                durationInDays: newlyAssignedPlanInfo.plan.durationInDays,
                startDate: newlyAssignedPlanInfo.startDate,
                endDate: newlyAssignedPlanInfo.endDate,
                googleTokens: newlyAssignedPlanInfo.plan.includedGoogleTokens,
                smsTokens: newlyAssignedPlanInfo.plan.includedSmsTokens,
                invoiceNumber: newlyAssignedPlanInfo.invoiceNumber,
                invoicePdfBuffer,
                isQueued: newlyAssignedPlanInfo.isQueued,
                merchantId: updatedMerchant.merchantId,
            });
        } catch (mailError) {
            console.error('Failed to send merchant plan assignment email on update:', mailError);
        }
    }

    const cleanMerchant = formatCleanMerchantResponse(updatedMerchant, false);
    cleanMerchant.isPasswordUpdated = !!newPassword;

    return returnFormatter(true, merchantUpdatedSuccessMessage, cleanMerchant);
};

export const updateMerchantFeaturesHelper = async (merchantId, body, adminUserId = null) => {
    const existingMerchant = await loadMerchantById(merchantId);

    if (!existingMerchant) {
        return returnFormatter(false, merchantNotFoundMessage);
    }

    const payload = normalizeMerchantPayload(body);
    const featurePayload = buildFeatureAccessItems(buildMerchantFeatureInputs(payload));
    const features = featurePayload.items;

    if (!features.length) {
        return returnFormatter(false, merchantFeatureRequiredMessage);
    }

    if (featurePayload.invalidFeatures.length) {
        return returnFormatter(false, `${merchantFeatureInvalidMessage}: ${featurePayload.invalidFeatures.join(', ')}`);
    }

    const updatedMerchant = await prisma.$transaction(async (tx) => {
        await tx.merchantFeatureAccess.deleteMany({
            where: { merchantId },
        });

        await tx.merchantFeatureAccess.createMany({
            data: features.map((feature) => ({
                merchantId,
                featureKey: feature.featureKey,
                enabled: feature.enabled,
                config: feature.config,
                operations: feature.operations,
            })),
        });

        return tx.merchant.findUnique({
            where: { merchantId },
            include: buildMerchantInclude(),
        });
    });

    await writeMerchantAuditLog(prisma, {
        merchantId,
        action: 'UPDATE_MERCHANT_FEATURES',
        entityId: merchantId,
        oldValue: existingMerchant,
        newValue: updatedMerchant,
        performedBy: adminUserId,
    });

    if (adminUserId) {
        await writeAdminAuditLog(prisma, {
            adminUser: adminUserId,
            module: 'MANAGE_MERCHANTS',
            action: 'UPDATE_MERCHANT_FEATURES',
            entityId: merchantId,
            oldValue: existingMerchant,
            newValue: updatedMerchant,
            description: `Updated module and service features for merchant: "${updatedMerchant.legalName}"`
        });
    }

    return returnFormatter(true, merchantFeaturesUpdatedSuccessMessage, updatedMerchant);
};

export const blockMerchantHelper = async (merchantId, body = {}, adminUserId = null) => {
    const existingMerchant = await loadMerchantById(merchantId);

    if (!existingMerchant) {
        return returnFormatter(false, merchantNotFoundMessage);
    }

    if (existingMerchant.status === 'BLOCKED') {
        return returnFormatter(false, merchantAlreadyBlockedMessage);
    }

    const updatedMerchant = await prisma.$transaction(async (tx) => {
        await tx.userSession.updateMany({
            where: {
                merchantId,
                status: 'ACTIVE',
            },
            data: {
                status: 'SIGNED_OUT',
                revokedAt: new Date(),
            },
        });

        await tx.user.updateMany({
            where: {
                merchantId,
            },
            data: {
                activeSessionId: null,
            },
        });

        return tx.merchant.update({
            where: { merchantId },
            data: {
                status: 'BLOCKED',
                blockedReason: body.reason ? String(body.reason).trim() : null,
                blockedAt: new Date(),
                unblockedAt: null,
                updatedBy: adminUserId,
            },
            include: buildMerchantInclude(),
        });
    });

    invalidateCorsOriginCache(merchantId);

    await writeMerchantAuditLog(prisma, {
        merchantId,
        action: 'BLOCK_MERCHANT',
        entityId: merchantId,
        oldValue: existingMerchant,
        newValue: updatedMerchant,
        performedBy: adminUserId,
    });

    if (adminUserId) {
        await writeAdminAuditLog(prisma, {
            adminUser: adminUserId,
            module: 'MANAGE_MERCHANTS',
            action: 'BLOCK_MERCHANT',
            entityId: merchantId,
            oldValue: existingMerchant,
            newValue: updatedMerchant,
            description: `Blocked merchant: "${updatedMerchant.legalName}"`
        });
    }

    return returnFormatter(true, merchantBlockedSuccessMessage, formatCleanMerchantResponse(updatedMerchant, false));
};

export const unblockMerchantHelper = async (merchantId, adminUserId = null) => {
    const existingMerchant = await loadMerchantById(merchantId);

    if (!existingMerchant) {
        return returnFormatter(false, merchantNotFoundMessage);
    }

    if (existingMerchant.status === 'ACTIVE') {
        return returnFormatter(false, merchantAlreadyActiveMessage);
    }

    const updatedMerchant = await prisma.merchant.update({
        where: { merchantId },
        data: {
            status: 'ACTIVE',
            blockedReason: null,
            blockedAt: null,
            unblockedAt: new Date(),
            isDeleted: false,
            deletedAt: null,
            updatedBy: adminUserId,
        },
        include: buildMerchantInclude(),
    });

    invalidateCorsOriginCache(merchantId);

    await writeMerchantAuditLog(prisma, {
        merchantId,
        action: 'UNBLOCK_MERCHANT',
        entityId: merchantId,
        oldValue: existingMerchant,
        newValue: updatedMerchant,
        performedBy: adminUserId,
    });

    if (adminUserId) {
        await writeAdminAuditLog(prisma, {
            adminUser: adminUserId,
            module: 'MANAGE_MERCHANTS',
            action: 'UNBLOCK_MERCHANT',
            entityId: merchantId,
            oldValue: existingMerchant,
            newValue: updatedMerchant,
            description: `Reactivated/unblocked merchant: "${updatedMerchant.legalName}"`
        });
    }

    return returnFormatter(true, merchantUnblockedSuccessMessage, formatCleanMerchantResponse(updatedMerchant, false));
};

export const deleteMerchantHelper = async (merchantId, adminUserId = null) => {
    const existingMerchant = await loadMerchantById(merchantId);

    if (!existingMerchant) {
        return returnFormatter(false, merchantNotFoundMessage);
    }

    if (existingMerchant.isDeleted) {
        return returnFormatter(false, merchantAlreadyDeletedMessage);
    }

    const updatedMerchant = await prisma.$transaction(async (tx) => {
        await tx.userSession.updateMany({
            where: {
                merchantId,
                status: 'ACTIVE',
            },
            data: {
                status: 'SIGNED_OUT',
                revokedAt: new Date(),
            },
        });

        await tx.user.updateMany({
            where: {
                merchantId,
            },
            data: {
                activeSessionId: null,
            },
        });

        return tx.merchant.update({
            where: { merchantId },
            data: {
                status: 'INACTIVE',
                isDeleted: true,
                deletedAt: new Date(),
                updatedBy: adminUserId,
            },
            include: buildMerchantInclude(),
        });
    });

    invalidateCorsOriginCache(merchantId);

    await writeMerchantAuditLog(prisma, {
        merchantId,
        action: 'DELETE_MERCHANT',
        entityId: merchantId,
        oldValue: existingMerchant,
        newValue: updatedMerchant,
        performedBy: adminUserId,
    });

    if (adminUserId) {
        await writeAdminAuditLog(prisma, {
            adminUser: adminUserId,
            module: 'MANAGE_MERCHANTS',
            action: 'DELETE_MERCHANT',
            entityId: merchantId,
            oldValue: existingMerchant,
            newValue: updatedMerchant,
            description: `Deleted merchant: "${updatedMerchant.legalName}"`
        });
    }

    return returnFormatter(true, merchantDeletedSuccessMessage, formatCleanMerchantResponse(updatedMerchant, false));
};

export const getMerchantFeatureMap = async (merchantId) => {
    const features = await prisma.merchantFeatureAccess.findMany({
        where: {
            merchantId,
            enabled: true,
        },
        select: {
            featureKey: true,
            enabled: true,
            config: true,
        },
    });

    return Object.fromEntries(
        features.map((feature) => [feature.featureKey, {
            enabled: feature.enabled,
            config: feature.config,
        }]),
    );
};

export const normalizeMerchantIdentifier = (value) =>
    String(value || '').trim();

// Constants for Token Pricing (Fallbacks, could be moved to .env)
const COST_PER_1000_GOOGLE_API_REQUESTS = 2.50;
const COST_PER_SMS = 0.05;

const getMerchantOwnerWallet = async (merchantId, createIfMissing = false) => {
    const ownerUser = await prisma.user.findFirst({
        where: {
            merchantId,
            userRole: "MERCHANT_OWNER",
            isDeleted: false
        },
        select: { uid: true }
    });

    if (!ownerUser) return null;

    let wallet = await prisma.wallet.findUnique({
        where: { userId: ownerUser.uid }
    });

    if (!wallet && createIfMissing) {
        wallet = await prisma.wallet.create({
            data: {
                userId: ownerUser.uid,
                balance: 0.0
            }
        });
    }

    return wallet;
};

export const getMerchantWalletOverviewHelper = async (merchantId, adminUserId = null) => {
    try {
        const merchant = await loadMerchantById(merchantId);
        if (!merchant) {
            return returnFormatter(false, merchantNotFoundMessage);
        }

        const wallet = await getMerchantOwnerWallet(merchantId, true);

        let totalSpent = 0;
        let lastRecharge = null;

        if (wallet) {
            const result = await prisma.walletTransaction.aggregate({
                where: { walletId: wallet.id, type: "DEBIT", status: "COMPLETED" },
                _sum: { amount: true }
            });
            totalSpent = toRound2(result._sum.amount || 0);

            const lastCredit = await prisma.walletTransaction.findFirst({
                where: { walletId: wallet.id, type: "CREDIT", status: "COMPLETED" },
                orderBy: { createdAt: "desc" },
                select: { createdAt: true }
            });
            lastRecharge = lastCredit ? lastCredit.createdAt : null;
        }

        const currentBalance = wallet ? toRound2(wallet.balance) : 0;

        const googleTotal = merchant.currentPlan?.includedGoogleTokens || 50000;
        const googleRemaining = merchant.googleApiTokenBalance || 7500;
        const googleUsed = Math.max(0, googleTotal - googleRemaining);
        const googlePercentageUsed = googleTotal > 0 ? Number(((googleUsed / googleTotal) * 100).toFixed(1)) : 0;
        const googleEstimatedMonthlyCost = toRound2((googleUsed / 1000) * COST_PER_1000_GOOGLE_API_REQUESTS);

        const smsTotal = merchant.currentPlan?.includedSmsTokens || 10000;
        const smsRemaining = merchant.smsTokenBalance || 1800;
        const smsUsed = Math.max(0, smsTotal - smsRemaining);
        const smsPercentageUsed = smsTotal > 0 ? Number(((smsUsed / smsTotal) * 100).toFixed(1)) : 0;
        const smsEstimatedMonthlyCost = toRound2(smsUsed * COST_PER_SMS);

        const adminSettings = await prisma.adminSetting.findFirst({
            select: {
                firebaseStorageCostPerGb: true,
                firebaseStorageLimitPercentageForAlert: true,
            },
        });
        const firebaseStorage = buildStorageSummaryFromRecords(merchant, adminSettings);

        if (adminUserId) {
            await writeAdminAuditLog(prisma, {
                adminUser: adminUserId,
                module: 'MANAGE_MERCHANTS',
                action: 'VIEW_MERCHANT_WALLET_OVERVIEW',
                entityId: merchantId,
                description: `Viewed wallet overview for merchant: "${merchant.legalName}"`
            });
        }

        return returnFormatter(true, "Merchant wallet overview fetched successfully", {
            wallet: {
                currentBalance,
                totalSpent,
                lastRecharge
            },
            apiTokenUsage: {
                googleMaps: {
                    total: googleTotal,
                    remaining: googleRemaining,
                    used: googleUsed,
                    percentageUsed: googlePercentageUsed,
                    costPer1000Requests: COST_PER_1000_GOOGLE_API_REQUESTS,
                    estimatedMonthlyCost: googleEstimatedMonthlyCost
                },
                smsService: {
                    total: smsTotal,
                    remaining: smsRemaining,
                    used: smsUsed,
                    percentageUsed: smsPercentageUsed,
                    costPerMessage: COST_PER_SMS,
                    estimatedMonthlyCost: smsEstimatedMonthlyCost
                },
                firebaseStorage: {
                    title: "Firebase Storage",
                    ...firebaseStorage
                }
            }
        });

    } catch (error) {
        console.error("getMerchantWalletOverviewHelper error:", error);
        return returnFormatter(false, "Failed to fetch merchant wallet overview", error);
    }
};

export const addFundsToMerchantWalletHelper = async (merchantId, body, adminUserId) => {
    try {
        const amount = Number(body.amount);
        if (isNaN(amount) || amount <= 0) {
            return returnFormatter(false, "Invalid recharge amount");
        }

        const wallet = await getMerchantOwnerWallet(merchantId, true);
        if (!wallet) {
            return returnFormatter(false, "No active Merchant Owner found to assign funds");
        }

        const transaction = await prisma.$transaction(async (tx) => {
            const updatedWallet = await tx.wallet.update({
                where: { id: wallet.id },
                data: {
                    balance: { increment: amount }
                }
            });

            const newTx = await tx.walletTransaction.create({
                data: {
                    walletId: wallet.id,
                    amount,
                    type: "CREDIT",
                    status: "COMPLETED",
                    description: body.description?.trim() || "Admin manual recharge",
                    referenceType: "MANUAL",
                    referenceId: body.referenceId?.trim() || null,
                }
            });

            await writeMerchantAuditLog(tx, {
                merchantId,
                action: 'WALLET_ADD_FUNDS',
                entityId: newTx.id,
                oldValue: { balance: Number(wallet.balance) },
                newValue: { balance: Number(updatedWallet.balance), addedAmount: amount },
                performedBy: adminUserId,
            });

            await writeAdminAuditLog(tx, {
                adminUser: adminUserId,
                module: 'MANAGE_MERCHANTS',
                action: 'ADD_MERCHANT_FUNDS',
                entityId: merchantId,
                oldValue: { balance: Number(wallet.balance) },
                newValue: { balance: Number(updatedWallet.balance), addedAmount: amount },
                description: `Manually added funds (${amount}) to merchant: "${wallet.merchant?.legalName || merchantId}"`
            });

            return newTx;
        });

        if (wallet.userId) {
            console.log(`[NotificationTrigger: AdminFundsAdded] Notifying merchant owner ${wallet.userId} for ₹${amount.toFixed(2)} added funds`);
            sendPushNotification(
                wallet.userId,
                Role.MERCHANT_OWNER,
                "Funds Added by Admin",
                `₹${amount.toFixed(2)} has been added to your merchant wallet by Platform Admin.`,
                {
                    type: "ADMIN_FUNDS_ADDED",
                    amount: String(amount),
                    merchantId,
                }
            ).then((res) => {
                console.log(`[NotificationTrigger: AdminFundsAdded] Push dispatch for merchant owner ${wallet.userId}:`, res?.sent ? 'SENT' : `NOT_SENT (${res?.reason || res?.error})`);
            }).catch((err) => {
                console.error(`[NotificationTrigger: AdminFundsAdded] Error sending to merchant owner ${wallet.userId}:`, err?.message);
            });
        }

        return returnFormatter(true, "Funds added successfully", transaction);
    } catch (error) {
        console.error("addFundsToMerchantWalletHelper error:", error);
        return returnFormatter(false, "Failed to add funds", error);
    }
};

export const getMerchantTransactionsHelper = async (merchantId, query, adminUserId = null) => {
    try {
        const wallet = await getMerchantOwnerWallet(merchantId, false);
        if (!wallet) {
            return returnFormatter(true, "Transactions fetched", {
                items: [],
                pagination: { page: 1, limit: 10, total: 0, totalPages: 1 }
            });
        }

        const page = Math.max(Number(query?.page || 1), 1);
        const limit = Math.max(Number(query?.limit || 10), 1);
        const type = query?.type ? String(query.type).toUpperCase() : null;

        const where = {
            walletId: wallet.id,
            ...(type && ["CREDIT", "DEBIT"].includes(type) ? { type } : {})
        };

        const [items, total] = await Promise.all([
            prisma.walletTransaction.findMany({
                where,
                orderBy: { createdAt: "desc" },
                skip: (page - 1) * limit,
                take: limit
            }),
            prisma.walletTransaction.count({ where })
        ]);

        if (adminUserId) {
            await writeAdminAuditLog(prisma, {
                adminUser: adminUserId,
                module: 'MANAGE_MERCHANTS',
                action: 'VIEW_MERCHANT_TRANSACTIONS',
                entityId: merchantId,
                newValue: query,
                description: `Viewed wallet transaction logs for merchant: "${wallet.merchant?.legalName || merchantId}"`
            });
        }

        return returnFormatter(true, "Transactions fetched successfully", {
            items,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit) || 1
            }
        });
    } catch (error) {
        console.error("getMerchantTransactionsHelper error:", error);
        return returnFormatter(false, "Failed to fetch transactions", error);
    }
};

export const startMerchantBillingHelper = async (merchantId, body = {}, adminUserId = null) => {
    try {
        if (!merchantId) {
            return returnFormatter(false, merchantNotFoundMessage);
        }

        const merchant = await prisma.merchant.findUnique({
            where: { merchantId, isDeleted: false },
            select: { merchantId: true, name: true, legalName: true, code: true },
        });
        if (!merchant) {
            return returnFormatter(false, merchantNotFoundMessage);
        }

        const activeSub = await prisma.merchantSubscription.findFirst({
            where: { merchantId, status: 'ACTIVE' },
            include: { plan: true },
            orderBy: { createdAt: 'desc' },
        });
        if (!activeSub || !activeSub.plan) {
            return returnFormatter(false, 'No active purchased plan subscription found for this merchant.');
        }

        let billingStartDate = new Date();
        if (body?.startDate !== undefined && body?.startDate !== null && body?.startDate !== '') {
            billingStartDate = new Date(body.startDate);
            if (Number.isNaN(billingStartDate.getTime())) {
                return returnFormatter(false, 'Invalid startDate. Please provide a valid ISO date.');
            }
        }

        const cycle = String(activeSub.billingCycle || 'MONTHLY').toUpperCase();
        const durationDays = cycle === 'YEARLY'
            ? 365
            : (cycle === 'MONTHLY' ? 30 : Number(activeSub.plan.durationInDays || 30));

        const newEndDate = new Date(billingStartDate.getTime() + durationDays * 24 * 60 * 60 * 1000);
        const nextRefill = new Date(billingStartDate.getTime() + 30 * 24 * 60 * 60 * 1000);
        const newNextTokenRefillAt = cycle === 'YEARLY' && nextRefill < newEndDate ? nextRefill : newEndDate;

        const plan = activeSub.plan;
        const planStorageBytes = Number(plan.includedStorageMb ?? 1024) * 1024 * 1024;
        const callMins = Number(plan.includedCallMins ?? 0);

        const updatedSub = await prisma.$transaction(async (tx) => {
            const sub = await tx.merchantSubscription.update({
                where: { id: activeSub.id },
                data: {
                    startDate: billingStartDate,
                    endDate: newEndDate,
                    lastTokenRefillAt: billingStartDate,
                    nextTokenRefillAt: newNextTokenRefillAt,
                },
                include: { plan: true },
            });

            await tx.merchant.update({
                where: { merchantId },
                data: {
                    currentPlanId: plan.id,
                    monthlyGoogleTokenQuota: plan.includedGoogleTokens,
                    monthlyGoogleTokensRemaining: plan.includedGoogleTokens,
                    googleApiTokenBalance: plan.includedGoogleTokens,
                    monthlySmsTokenQuota: plan.includedSmsTokens,
                    monthlySmsTokensRemaining: plan.includedSmsTokens,
                    smsTokenBalance: plan.includedSmsTokens,
                    monthlyWebRtcQuota: callMins,
                    monthlyWebRtcRemaining: callMins,
                    webrtcMinutesBalance: callMins,
                    webrtcMinutesAllocated: callMins,
                    planStorageBytes,
                    unbilledGoogleOverage: 0,
                    unbilledSmsOverage: 0,
                    unbilledWebRtcOverageMins: 0,
                    storageAlertSentAt: null,
                },
            });

            if (adminUserId) {
                await writeAdminAuditLog(tx, {
                    adminUser: adminUserId,
                    module: 'MANAGE_MERCHANTS',
                    action: 'START_MERCHANT_BILLING',
                    entityId: activeSub.id,
                    oldValue: {
                        startDate: activeSub.startDate,
                        endDate: activeSub.endDate,
                        lastTokenRefillAt: activeSub.lastTokenRefillAt,
                        nextTokenRefillAt: activeSub.nextTokenRefillAt,
                    },
                    newValue: {
                        startDate: billingStartDate,
                        endDate: newEndDate,
                        lastTokenRefillAt: billingStartDate,
                        nextTokenRefillAt: newNextTokenRefillAt,
                    },
                    description: `Started billing cycle for merchant "${merchant.legalName || merchant.name}" (${plan.name}, ${cycle})`,
                });
            }

            return sub;
        });

        const remainingDays = Math.max(0, Math.ceil((newEndDate.getTime() - Date.now()) / (24 * 60 * 60 * 1000)));

        return returnFormatter(true, 'Merchant billing started successfully.', {
            merchantId,
            subscriptionId: updatedSub.id,
            planId: updatedSub.planId,
            planName: updatedSub.plan?.name || null,
            billingCycle: cycle,
            durationDays,
            status: updatedSub.status,
            startDate: updatedSub.startDate,
            endDate: updatedSub.endDate,
            lastTokenRefillAt: updatedSub.lastTokenRefillAt,
            nextTokenRefillAt: updatedSub.nextTokenRefillAt,
            remainingDays,
        });
    } catch (error) {
        console.error('startMerchantBillingHelper error:', error);
        return returnFormatter(false, 'Failed to start merchant billing.', error.message);
    }
};
