import prisma from '../../../config/db.js';
import { normalizeRBACRole } from '../../../constants/rbac.constant.js';
import {
    merchantWebModuleFeatureKeys,
    merchantAppServiceFeatureKeys,
    merchantDefaultFeatureOperations,
} from '../../../constants/merchant.constant.js';
import { mergePermissionGroups } from '../../rbac/rbac.helper.js';

export const MERCHANT_ALLOWED_UI_MODULES = Object.freeze([
    'DASHBOARD',
    'ANALYTICS',
    'USER_MANAGEMENT',
    'DRIVER_MANAGEMENT',
    'VEHICLE_MANAGEMENT',
    'PRICING_RULES',
    'MANAGE_TRIPS',
    'SCHEDULED_BOOKING',
    'PAYMENTS',
    'BILLINGS',
    'WALLET',
    'PLAN_AND_USAGE',
    'PROMOTIONAL',
    'PROMO_CODES',
    'REFERRAL',
    'GEO_FENCE',
    'NOTIFICATIONS',
    'RBAC',
    'DOCUMENT_MANAGEMENT',
    'REPORTS',
    'AUDIT_LOGS',
    'SETTINGS',
    'REVENUE_SETTING',
    'CMS',
    'CASH_COLLECTION',
]);

export const MERCHANT_APP_DEPENDENT_MODULES = Object.freeze([
    'PROMOTIONAL',
    'PROMO_CODES',
    'REFERRAL',
    'GEO_FENCE',
    'NOTIFICATIONS',
    'DOCUMENT_MANAGEMENT',
    'REVENUE_SETTING',
    'CASH_COLLECTION',
]);

const normalizeStringList = (values = []) =>
    [...new Set((Array.isArray(values) ? values : []).map((value) => String(value || '').trim()).filter(Boolean))];

const normalizeFeatureOperations = (feature = {}) => {
    if (Array.isArray(feature?.operations)) {
        return normalizeStringList(feature.operations);
    }

    if (Array.isArray(feature?.config?.operations)) {
        return normalizeStringList(feature.config.operations);
    }

    return [];
};

const normalizeGrantOperations = (grant = {}) => normalizeStringList(grant?.operations);

const sanitizeMerchantProfile = (merchant = null) => {
    if (!merchant) {
        return null;
    }

    return {
        merchantId: merchant.merchantId ?? null,
        displayId: merchant.displayId ?? null,
        code: merchant.code ?? null,
        name: merchant.name ?? null,
        legalName: merchant.legalName ?? null,
        contactName: merchant.contactName ?? null,
        email: merchant.email ?? null,
        phoneNo: merchant.phoneNo ?? null,
        logoUrl: merchant.logoUrl ?? null,
        status: merchant.status ?? null,
        revenueModel: merchant.revenueModel ?? null,
        blockedReason: merchant.blockedReason ?? null,
        blockedAt: merchant.blockedAt ?? null,
        unblockedAt: merchant.unblockedAt ?? null,
        isDeleted: Boolean(merchant.isDeleted),
        deletedAt: merchant.deletedAt ?? null,
        createdBy: merchant.createdBy ?? null,
        updatedBy: merchant.updatedBy ?? null,
        createdAt: merchant.createdAt ?? null,
        updatedAt: merchant.updatedAt ?? null,
        planId: merchant.planId ?? merchant.currentPlanId ?? null,
        plan: merchant.currentPlan ?? null,
    };
};

const intersectOperations = (baseOperations = [], grantedOperations = []) => {
    const grantSet = new Set(normalizeStringList(grantedOperations));

    return normalizeStringList(baseOperations).filter((operation) => grantSet.has(operation));
};

export const buildMerchantAccessSnapshot = ({
    merchant = null,
    userId = null,
    accessGrants = null,
    userRole = null,
    employeePermissions = null,
} = {}) => {
    const featureAccesses = Array.isArray(merchant?.featureAccesses) ? merchant.featureAccesses : [];
    const merchantAccessGrants = Array.isArray(accessGrants)
        ? accessGrants
        : Array.isArray(merchant?.accessGrants)
            ? merchant.accessGrants
            : [];

    const normalizedRole = normalizeRBACRole(userRole);
    const ignoreDelegatedGrants = normalizedRole === 'MERCHANT_OWNER';

    const relevantGrants = userId
        ? merchantAccessGrants.filter((grant) => String(grant?.userId || '') === String(userId))
        : merchantAccessGrants;

    const grantByFeatureKey = ignoreDelegatedGrants
        ? new Map()
        : new Map(
            relevantGrants
                .filter((grant) => grant?.isActive !== false)
                .map((grant) => [String(grant.featureKey || '').trim().toUpperCase(), grant]),
        );

    const hasDelegatedAccess = !ignoreDelegatedGrants && grantByFeatureKey.size > 0;

    const isStaff = normalizedRole === 'MERCHANT_ADMIN' || normalizedRole === 'MERCHANT_STAFF';
    const employeeRolePermissions = isStaff && Array.isArray(employeePermissions)
        ? mergePermissionGroups(employeePermissions)
        : null;

    const baseFeatures = Object.fromEntries(
        featureAccesses.map((feature) => {
            const featureKey = String(feature?.featureKey || '').trim().toUpperCase();
            const baseOperations = normalizeFeatureOperations(feature);
            const delegatedGrant = grantByFeatureKey.get(featureKey);
            const effectiveOperations = hasDelegatedAccess && delegatedGrant
                ? intersectOperations(baseOperations, normalizeGrantOperations(delegatedGrant))
                : baseOperations;

            return [
                featureKey,
                {
                    enabled: Boolean(feature?.enabled) && (!hasDelegatedAccess || effectiveOperations.length > 0),
                    config: feature?.config ?? null,
                    operations: effectiveOperations,
                },
            ];
        }),
    );

    const activePlan = merchant?.currentPlan || merchant?.plan || null;

    let hasWebAccess = false;
    let hasAppAccess = false;

    if (activePlan) {
        hasWebAccess = Boolean(activePlan.webAccess);
        hasAppAccess = Boolean(activePlan.appAccess);
    } else {
        hasWebAccess = Boolean(baseFeatures['WEB_ACCESS']?.enabled || merchant?.currentPlanId || merchant?.planId);
        hasAppAccess = Boolean(baseFeatures['APP_ACCESS']?.enabled);
    }

    const features = { ...baseFeatures };

    if (hasWebAccess) {
        if (features['WEB_ACCESS'] === undefined || !features['WEB_ACCESS'].enabled) {
            features['WEB_ACCESS'] = {
                enabled: true,
                config: features['WEB_ACCESS']?.config ?? null,
                operations: features['WEB_ACCESS']?.operations?.length ? features['WEB_ACCESS'].operations : (merchantDefaultFeatureOperations['WEB_ACCESS'] || ['read', 'create', 'update', 'delete']),
            };
        }
        for (const key of merchantWebModuleFeatureKeys) {
            const existing = features[key];
            if (existing === undefined || !existing.enabled) {
                features[key] = {
                    enabled: true,
                    config: existing?.config ?? null,
                    operations: existing?.operations?.length ? existing.operations : (merchantDefaultFeatureOperations[key] || []),
                };
            }
        }
        // Scheduled booking can be dispatched and managed from web dashboard
        if (features['SCHEDULED_BOOKING'] === undefined || !features['SCHEDULED_BOOKING'].enabled) {
            features['SCHEDULED_BOOKING'] = {
                enabled: true,
                config: features['SCHEDULED_BOOKING']?.config ?? null,
                operations: features['SCHEDULED_BOOKING']?.operations?.length ? features['SCHEDULED_BOOKING'].operations : (merchantDefaultFeatureOperations['SCHEDULED_BOOKING'] || ['read', 'create', 'update', 'cancel']),
            };
        }
    } else {
        features['WEB_ACCESS'] = {
            enabled: false,
            config: null,
            operations: [],
        };
    }

    if (hasAppAccess) {
        if (features['APP_ACCESS'] === undefined || !features['APP_ACCESS'].enabled) {
            features['APP_ACCESS'] = {
                enabled: true,
                config: features['APP_ACCESS']?.config ?? null,
                operations: features['APP_ACCESS']?.operations?.length ? features['APP_ACCESS'].operations : (merchantDefaultFeatureOperations['APP_ACCESS'] || ['read', 'create', 'update', 'delete']),
            };
        }

        // Only auto-enable non-core utility features. Core service types (LOCAL_RIDE, RENTAL, etc.) are strictly governed by the SaaS Plan.
        const defaultAppFeatures = ['LIVE_TRACKING', 'SCHEDULED_BOOKING'];
        for (const key of defaultAppFeatures) {
            const existing = features[key];
            if (existing === undefined || !existing.enabled) {
                features[key] = {
                    enabled: true,
                    config: existing?.config ?? null,
                    operations: existing?.operations?.length ? existing.operations : (merchantDefaultFeatureOperations[key] || []),
                };
            }
        }

        // Auto-enable core services ONLY if they are listed in the merchant's active plan.
        // This acts as a fallback for merchants whose DB feature accesses weren't fully synced.
        let planServices = [];
        try {
            const servicesData = merchant?.currentPlan?.services || merchant?.plan?.services;
            if (servicesData) {
                planServices = typeof servicesData === 'string' ? JSON.parse(servicesData) : servicesData;
                if (!Array.isArray(planServices)) planServices = [];
            }
        } catch (e) {
            planServices = [];
        }

        for (const service of planServices) {
            const key = String(service).toUpperCase();
            const existing = features[key];
            if (existing === undefined || !existing.enabled) {
                features[key] = {
                    enabled: true,
                    config: existing?.config ?? null,
                    operations: existing?.operations?.length ? existing.operations : (merchantDefaultFeatureOperations[key] || []),
                };
            }
        }
    } else {
        // App access is disabled for this merchant's subscription plan.
        // Explicitly set APP_ACCESS and all app-dependent modules to false.
        features['APP_ACCESS'] = {
            enabled: false,
            config: null,
            operations: [],
        };

        for (const key of MERCHANT_APP_DEPENDENT_MODULES) {
            features[key] = {
                enabled: false,
                config: null,
                operations: [],
            };
        }

        features['PROMOTIONAL'] = {
            enabled: false,
            config: null,
            operations: [],
        };

        features['LIVE_TRACKING'] = {
            enabled: false,
            config: null,
            operations: [],
        };
    }

    // Filter final features by employee role permissions (if staff member)
    if (employeeRolePermissions) {
        for (const featureKey of Object.keys(features)) {
            if (featureKey === 'WEB_ACCESS' || featureKey === 'APP_ACCESS') {
                continue;
            }

            const normalizedKey = featureKey.replace(/_/g, ' ');
            const rolePermission = employeeRolePermissions[normalizedKey] ||
                employeeRolePermissions[featureKey] ||
                (['PROMO_CODES', 'REFERRAL', 'PROMOTIONAL'].includes(featureKey) ? employeeRolePermissions['PROMOTIONAL'] : null);
            if (rolePermission) {
                const roleOps = Object.entries(rolePermission)
                    .filter(([_, allowed]) => allowed)
                    .map(([op]) => op.toLowerCase());
                features[featureKey].operations = intersectOperations(features[featureKey].operations, roleOps);
                features[featureKey].enabled = features[featureKey].operations.length > 0;
            } else {
                features[featureKey].enabled = false;
                features[featureKey].operations = [];
            }
        }
    }

    const permissions = Object.fromEntries(
        Object.entries(features).map(([featureKey, feature]) => [featureKey, Boolean(feature.enabled)]),
    );

    return {
        merchant: sanitizeMerchantProfile(merchant),
        features,
        permissions,
        grants: relevantGrants.map((grant) => ({
            id: grant.id,
            userId: grant.userId,
            featureKey: grant.featureKey,
            operations: normalizeGrantOperations(grant),
            isActive: Boolean(grant.isActive),
            grantedBy: grant.grantedBy || null,
            createdAt: grant.createdAt || null,
            updatedAt: grant.updatedAt || null,
        })),
    };
};

export const loadMerchantAccessSnapshot = async (merchantId, userId = null, userRole = null) => {
    if (!merchantId) {
        return null;
    }

    const merchant = await prisma.merchant.findFirst({
        where: {
            merchantId,
            isDeleted: false,
        },
        include: {
            currentPlan: true,
            featureAccesses: true,
            accessGrants: true,
        },
    });

    if (!merchant) {
        return null;
    }

    let employeePermissions = [];
    if (userId && (userRole === 'MERCHANT_ADMIN' || userRole === 'MERCHANT_STAFF')) {
        const employeeProfile = await prisma.merchantEmployeeProfile.findUnique({
            where: { eid: userId },
            include: {
                permissions: {
                    include: {
                        permissionGroup: true,
                    },
                },
            },
        });
        employeePermissions = employeeProfile?.permissions || [];
    }

    return buildMerchantAccessSnapshot({ merchant, userId, userRole, employeePermissions });
};

export const buildMerchantProfileWithAccess = (user, snapshot = null) => {
    const includeFeatureDetails = true;
    const includeGrantDetails = true;
    return buildMerchantProfileWithAccessWithOptions(user, snapshot, {
        includeFeatureDetails,
        includeGrantDetails,
    });
};

export const buildMerchantProfileWithAccessWithOptions = (user, snapshot = null, options = {}) => {
    const includeFeatureDetails = options.includeFeatureDetails !== false;
    const includeGrantDetails = options.includeGrantDetails !== false;
    const resolvedSnapshot = snapshot || buildMerchantAccessSnapshot({
        merchant: user?.merchant || null,
        userId: user?.uid || null,
        userRole: user?.userRole || null,
        employeePermissions: user?.merchantEmployeeProfile?.permissions || null,
    });

    if (!resolvedSnapshot?.merchant) {
        return null;
    }

    const allowedKeysForUI = new Set([
        'WEB_ACCESS',
        'APP_ACCESS',
        ...MERCHANT_ALLOWED_UI_MODULES,
    ]);

    const filteredPermissions = {};
    for (const [key, value] of Object.entries(resolvedSnapshot.permissions || {})) {
        if (allowedKeysForUI.has(key)) {
            filteredPermissions[key] = value;
        }
    }

    const filteredFeatures = {};
    for (const [key, value] of Object.entries(resolvedSnapshot.features || {})) {
        if (allowedKeysForUI.has(key)) {
            filteredFeatures[key] = value;
        }
    }

    // Ensure all allowed UI keys are guaranteed to be present with explicit booleans
    for (const key of allowedKeysForUI) {
        if (filteredPermissions[key] === undefined) {
            filteredPermissions[key] = Boolean(resolvedSnapshot.permissions?.[key]);
        }
        if (includeFeatureDetails && filteredFeatures[key] === undefined) {
            filteredFeatures[key] = resolvedSnapshot.features?.[key] || {
                enabled: false,
                config: null,
                operations: [],
            };
        }
    }

    const baseMerchant = { ...resolvedSnapshot.merchant };

    if (user && (user.userRole === 'MERCHANT_STAFF' || user.userRole === 'MERCHANT_ADMIN')) {
        baseMerchant.legalName = user.fullName || baseMerchant.legalName;
        baseMerchant.contactName = user.fullName || baseMerchant.contactName;
        baseMerchant.email = user.email || baseMerchant.email;
        baseMerchant.phoneNo = user.phoneNo || baseMerchant.phoneNo;
    }

    return {
        ...baseMerchant,
        userRole: user?.userRole || null,
        access: {
            permissions: filteredPermissions,
            ...(includeFeatureDetails ? { features: filteredFeatures } : {}),
            ...(includeGrantDetails ? { grants: resolvedSnapshot.grants } : {}),
        },
    };
};
