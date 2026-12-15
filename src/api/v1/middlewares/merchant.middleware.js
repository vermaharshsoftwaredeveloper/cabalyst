import prisma from '../config/db.js';
import { isActiveAccount } from '../helper/rbac/rbac.helper.js';
import {
    buildMerchantAccessSnapshot,
    loadMerchantAccessSnapshot,
} from '../helper/merchant/access/merchantAccess.helper.js';
import responseHelper from '../helper/response.helper.js';
import {
    merchantWebModuleFeatureKeys,
    merchantAppServiceFeatureKeys,
    merchantDefaultFeatureOperations,
} from '../constants/merchant.constant.js';

const invalidMerchantTokenMessage = 'Invalid merchant token.';

const normalizeStringList = (values = []) =>
    [...new Set((Array.isArray(values) ? values : []).map((value) => String(value || '').trim()).filter(Boolean))];

const normalizeFeatureEntries = (features = []) => {
    if (Array.isArray(features)) {
        return features
            .map((feature) => ({
                featureKey: String(feature?.featureKey || '').trim().toUpperCase(),
                enabled: Boolean(feature?.enabled),
                config: feature?.config ?? null,
                operations: normalizeStringList(feature?.operations),
            }))
            .filter((feature) => feature.featureKey);
    }

    if (features && typeof features === 'object') {
        return Object.entries(features)
            .map(([featureKey, feature]) => {
                const isObjectFeature = feature && typeof feature === 'object' && !Array.isArray(feature);

                return {
                    featureKey: String(featureKey || '').trim().toUpperCase(),
                    enabled: isObjectFeature ? Boolean(feature.enabled) : Boolean(feature),
                    config: isObjectFeature ? feature.config ?? null : null,
                    operations: normalizeStringList(isObjectFeature ? feature.operations : []),
                };
            })
            .filter((feature) => feature.featureKey);
    }

    return [];
};

const buildFeatureMap = (features = []) =>
    Object.fromEntries(
        normalizeFeatureEntries(features).map((feature) => [
            feature.featureKey,
            {
                enabled: feature.enabled,
                config: feature.config,
                operations: feature.operations,
            },
        ]),
    );

const loadMerchantByIdentifier = async ({ merchantId = null, merchantCode = null } = {}) => {
    const rawIdentifier = String(merchantId || merchantCode || '').trim();
    if (!rawIdentifier) {
        return null;
    }

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rawIdentifier);

    const orConditions = [
        { displayId: { equals: rawIdentifier, mode: 'insensitive' } },
        { code: { equals: rawIdentifier, mode: 'insensitive' } },
    ];

    if (isUuid) {
        orConditions.unshift({ merchantId: rawIdentifier });
    }

    const where = {
        isDeleted: false,
        OR: orConditions,
    };

    return prisma.merchant.findFirst({
        where,
        include: {
            currentPlan: true,
            featureAccesses: {
                select: {
                    featureKey: true,
                    enabled: true,
                    config: true,
                    operations: true,
                },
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
            },
        },
    });
};

const buildMerchantAccessContext = async (merchant = null, user = null, userRole = null) => {
    if (!merchant) {
        return null;
    }

    if (user?.uid) {
        const loadedSnapshot = await loadMerchantAccessSnapshot(merchant.merchantId, user.uid, userRole || user?.userRole || null);

        if (loadedSnapshot) {
            return loadedSnapshot;
        }
    }

    return buildMerchantAccessSnapshot({
        merchant,
        userId: user?.uid || null,
        userRole: userRole || user?.userRole || null,
    });
};

const hasMerchantFeatureAccess = (req, featureKey, operation = null) => {
    const normalizedKey = String(featureKey || '').trim().toUpperCase();
    const candidateKeys = ['PROMOTIONAL', 'PROMO_CODES', 'REFERRAL'].includes(normalizedKey)
        ? [normalizedKey, 'PROMOTIONAL', 'PROMO_CODES', 'REFERRAL']
        : [normalizedKey];

    let featureAccess;
    for (const key of candidateKeys) {
        const fa = req.merchantAccess?.features?.[key] || req.merchantFeatures?.[key];
        if (fa !== undefined) {
            featureAccess = fa;
            if (fa.enabled) break;
        }
    }

    let isEnabled = false;
    let allowedOps = [];

    if (featureAccess !== undefined) {
        isEnabled = Boolean(featureAccess?.enabled);
        allowedOps = featureAccess?.operations ? normalizeStringList(featureAccess.operations) : [];
    } else {
        // Fallback: If not explicitly configured, check WEB_ACCESS / APP_ACCESS virtual fallbacks
        const webAccess = req.merchantAccess?.features?.['WEB_ACCESS'] || req.merchantFeatures?.['WEB_ACCESS'];
        const appAccess = req.merchantAccess?.features?.['APP_ACCESS'] || req.merchantFeatures?.['APP_ACCESS'];

        if (Boolean(webAccess?.enabled) && (merchantWebModuleFeatureKeys.includes(normalizedKey) || normalizedKey === 'PROMOTIONAL')) {
            isEnabled = true;
            allowedOps = merchantDefaultFeatureOperations[normalizedKey] || ['read', 'create', 'update', 'delete'];
        } else if (Boolean(appAccess?.enabled) && merchantAppServiceFeatureKeys.includes(normalizedKey)) {
            isEnabled = true;
            allowedOps = merchantDefaultFeatureOperations[normalizedKey] || [];
        }
    }

    if (!isEnabled) {
        return false;
    }

    if (!operation) {
        return true;
    }

    const normalizedOperation = String(operation || '').trim().toLowerCase();
    const allowedOperations = new Set(allowedOps.map((value) => value.toLowerCase()));

    return allowedOperations.has(normalizedOperation);
};

export const resolveMerchantContext = (options = {}) => {
    const requireContext = Boolean(options.requireContext);

    return async (req, res, next) => {
        try {
            const user = req.user || null;
            const userRole = String(user?.userRole || req.userRole || '').toUpperCase();
            const isPlatformAdmin = ['SUPER_ADMIN', 'ADMIN', 'STAFF'].includes(userRole);

            // 1. If caller is a Platform Admin, they have universal access and do not require merchantId
            if (isPlatformAdmin) {
                req.merchantId = null;
                req.merchant = null;
                return next();
            }

            // 2. If caller is a Merchant user (MERCHANT_OWNER, MERCHANT_ADMIN, MERCHANT_STAFF, etc.),
            // automatically take merchantId from their own user record!
            const isMerchantUser = Boolean(user?.merchantId || userRole.startsWith('MERCHANT'));
            const userMerchantId = user?.merchantId ? String(user.merchantId).trim() : '';

            const headerMerchant = String(
                req.headers?.['x-merchant-id'] ||
                req.headers?.['x-merchant-code'] ||
                req.headers?.['merchant-id'] ||
                req.headers?.['merchant-code'] ||
                req.query?.merchantId ||
                req.query?.merchantCode ||
                req.params?.merchantId ||
                ''
            ).trim();

            const requestMerchantId = (isMerchantUser && userMerchantId)
                ? userMerchantId
                : String(req.merchantId || headerMerchant || userMerchantId || '').trim();

            // 3. For all other callers (Public / Passenger), x-merchant-id is strictly required
            if (!requestMerchantId && requireContext) {
                return responseHelper.badRequest(res, 'x-merchant-id header is required.');
            }

            let merchant = null;

            if (requestMerchantId) {
                merchant = await loadMerchantByIdentifier({
                    merchantId: requestMerchantId,
                    merchantCode: requestMerchantId,
                });
            }

            // Fallback: If header merchant could not be resolved, try resolving user's assigned merchant
            if (!merchant && userMerchantId && userMerchantId !== requestMerchantId) {
                merchant = await loadMerchantByIdentifier({
                    merchantId: userMerchantId,
                    merchantCode: userMerchantId,
                });
            }

            if (!merchant && requireContext) {
                return responseHelper.notFound(res, 'Merchant not found for the provided identifier.');
            }

            if (merchant && merchant.status !== 'ACTIVE') {
                return responseHelper.forbidden(res, 'Merchant is inactive or blocked.');
            }

            const merchantAccess = await buildMerchantAccessContext(merchant, user, userRole);

            req.merchant = merchantAccess?.merchant || merchant;
            req.merchantId = merchant?.merchantId || (merchant ? requestMerchantId : null);
            req.merchantAccess = merchantAccess;
            req.merchantFeatures = buildFeatureMap(merchantAccess?.features || merchant?.featureAccesses || []);

            return next();
        } catch (error) {
            console.error('resolveMerchantContext error:', error);
            return responseHelper.internalError(res, 'Failed to resolve merchant context.', error);
        }
    };
};

export const requireMerchantAdmin = (allowedRoles = ['MERCHANT_OWNER', 'MERCHANT_ADMIN']) => {
    return (req, res, next) => {
        if (!req.user) {
            return responseHelper.unauthorized(res, 'Unauthorized');
        }

        const role = String(req.user.userRole || req.userRole || '').toUpperCase();

        if (['SUPER_ADMIN', 'ADMIN', 'STAFF'].includes(role)) {
            return responseHelper.forbidden(
                res,
                'Access forbidden: Platform Admin accounts cannot call or operate Merchant APIs. Please use the Admin Panel.',
                'RoleConflictError',
                {
                    userRole: role,
                    attemptedResource: 'MERCHANT_API',
                    allowedResource: 'ADMIN_API',
                }
            );
        }

        if (['PASSENGER', 'DRIVER', 'USER', 'RIDER'].includes(role)) {
            return responseHelper.forbidden(
                res,
                'Access forbidden: Customer and Driver accounts cannot access Merchant APIs.',
                'RoleConflictError',
                {
                    userRole: role,
                    attemptedResource: 'MERCHANT_API',
                }
            );
        }

        if (allowedRoles.includes(role)) {
            return next();
        }

        return responseHelper.forbidden(
            res,
            `Access forbidden: Your account role (${role}) does not have permission to access this Merchant API.`,
            'RoleConflictError',
            {
                userRole: role,
                allowedRoles,
            }
        );
    };
};

export const requireMerchantFeature = (featureKey, operation = null) => {
    const normalizedKey = String(featureKey || '').trim().toUpperCase();
    const normalizedOperation = operation ? String(operation || '').trim().toLowerCase() : null;

    return (req, res, next) => {
        if (!req.user) {
            return responseHelper.unauthorized(res, 'Unauthorized');
        }

        const role = String(req.user.userRole || req.userRole || '').toUpperCase();
        if (['SUPER_ADMIN', 'ADMIN', 'STAFF'].includes(role)) {
            return responseHelper.forbidden(
                res,
                'Access forbidden: Platform Admin accounts cannot call or operate Merchant APIs. Please use the Admin Panel.',
                'RoleConflictError',
                {
                    userRole: role,
                    attemptedResource: 'MERCHANT_API',
                    allowedResource: 'ADMIN_API',
                }
            );
        }

        if (!req.merchantId) {
            return responseHelper.unauthorized(res, invalidMerchantTokenMessage);
        }

        if (!hasMerchantFeatureAccess(req, normalizedKey, normalizedOperation)) {
            return responseHelper.forbidden(res, 'This feature is not enabled for your merchant.');
        }

        return next();
    };
};

export const requireMerchantWebAccess = () => requireMerchantFeature('WEB_ACCESS');

export const requireMerchantAppAccess = () => requireMerchantFeature('APP_ACCESS');

export const requireMerchantOperation = (featureKey, operation) => {
    const normalizedKey = String(featureKey || '').trim().toUpperCase();
    const normalizedOperation = String(operation || '').trim().toLowerCase();

    return (req, res, next) => {
        if (!req.user) {
            return responseHelper.unauthorized(res, 'Unauthorized');
        }

        const role = String(req.user.userRole || req.userRole || '').toUpperCase();
        if (['SUPER_ADMIN', 'ADMIN', 'STAFF'].includes(role)) {
            return responseHelper.forbidden(
                res,
                'Access forbidden: Platform Admin accounts cannot call or operate Merchant APIs. Please use the Admin Panel.',
                'RoleConflictError',
                {
                    userRole: role,
                    attemptedResource: 'MERCHANT_API',
                    allowedResource: 'ADMIN_API',
                }
            );
        }

        if (!req.merchantId) {
            return responseHelper.unauthorized(res, invalidMerchantTokenMessage);
        }

        if (hasMerchantFeatureAccess(req, normalizedKey, normalizedOperation)) {
            return next();
        }

        return responseHelper.forbidden(res, 'You do not have permission to perform this operation.');
    };
};

export const requireMerchantActive = (req, res, next) => {
    if (!req.user) {
        return responseHelper.unauthorized(res, 'Unauthorized');
    }

    if (req.merchant?.status === 'ACTIVE' || isActiveAccount(req.user)) {
        return next();
    }

    return responseHelper.forbidden(res, 'Merchant is inactive or blocked.');
};

export const extractMerchantTenant = async (req, res, next) => {
    try {
        const { merchantId } = req.params;
        if (!merchantId) {
            return responseHelper.badRequest(res, "Merchant ID or Code is required in URL path.");
        }
        
        const rawIdentifier = String(merchantId).trim();
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rawIdentifier);

        const orConditions = [
            { displayId: { equals: rawIdentifier, mode: 'insensitive' } },
            { code: { equals: rawIdentifier, mode: 'insensitive' } },
        ];
        if (isUuid) {
            orConditions.unshift({ merchantId: rawIdentifier });
        }

        const merchant = await prisma.merchant.findFirst({
            where: {
                OR: orConditions,
                isDeleted: false
            }
        });

        if (!merchant) {
            return responseHelper.notFound(res, "Merchant not found for the provided identifier.");
        }

        if (merchant.status !== 'ACTIVE') {
            return responseHelper.forbidden(res, "This merchant is currently inactive or blocked.");
        }

        if (req.user && req.user.merchantId && req.user.userRole !== 'SUPER_ADMIN') {
            if (req.user.merchantId !== merchant.merchantId) {
                return responseHelper.forbidden(res, "Access denied. You cannot access resources belonging to another merchant.");
            }
        }

        req.tenantMerchantId = merchant.merchantId;
        req.tenantMerchant = merchant;
        req.merchantId = merchant.merchantId;
        req.merchant = merchant;

        return next();
    } catch (error) {
        console.error("extractMerchantTenant error:", error);
        return responseHelper.internalError(res, "Failed to resolve merchant tenant context.", error);
    }
};

/**
 * Middleware to strictly require and validate the x-merchant-id header for tenant-scoped authentication endpoints.
 */
export const requireMerchantTenantHeader = async (req, res, next) => {
    try {
        const rawMerchantId = req.headers['x-merchant-id'] || req.headers['x-merchant-code'] || req.body?.merchantId;
        const merchantId = String(rawMerchantId || '').trim();

        if (!merchantId) {
            return responseHelper.badRequest(res, "x-merchant-id header is required.");
        }

        const rawIdentifier = String(merchantId).trim();
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rawIdentifier);

        const orConditions = [
            { displayId: { equals: rawIdentifier, mode: 'insensitive' } },
            { code: { equals: rawIdentifier, mode: 'insensitive' } },
        ];
        if (isUuid) {
            orConditions.unshift({ merchantId: rawIdentifier });
        }

        const merchant = await prisma.merchant.findFirst({
            where: {
                OR: orConditions,
                isDeleted: false
            }
        });

        if (!merchant) {
            return responseHelper.notFound(res, "Merchant not found for the provided x-merchant-id header.");
        }

        if (merchant.status !== 'ACTIVE') {
            return responseHelper.forbidden(res, "This merchant partner is currently inactive or blocked.");
        }

        req.tenantMerchantId = merchant.merchantId;
        req.tenantMerchant = merchant;
        req.merchantId = merchant.merchantId;
        req.merchant = merchant;

        return next();
    } catch (error) {
        console.error("requireMerchantTenantHeader error:", error);
        return responseHelper.internalError(res, "Failed to validate merchant tenant header.", error);
    }
};

