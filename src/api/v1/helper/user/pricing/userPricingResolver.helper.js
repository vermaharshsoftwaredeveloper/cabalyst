import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { pricingNotConfiguredMessage } from '../../../constants/userMessage.constant.js';

const pricingInclude = {
    country: {
        select: {
            countryId: true,
            name: true,
            code: true,
            currencyCode: true,
            currencySymbol: true,
        },
    },
    state: {
        select: {
            id: true,
            name: true,
            code: true,
            countryId: true,
        },
    },
    city: {
        select: {
            id: true,
            name: true,
            stateId: true,
            isActive: true,
        },
    },
    serviceType: {
        select: {
            id: true,
            name: true,
            code: true,
        },
    },
    vehicleCategory: {
        select: {
            id: true,
            name: true,
            vehicleType: true,
            status: true,
        },
    },
    parentPricing: {
        select: {
            pricingRuleId: true,
            pricingKey: true,
            scope: true,
            version: true,
        },
    },
};

const normalizeId = (value) => {
    if (value === undefined || value === null || value === '') {
        return null;
    }

    return value;
};

const vehicleCategorySelect = {
    id: true,
    name: true,
    isActive: true,
};

export const resolveVehicleCategoryContext = async (vehicleCategoryId, merchantId = null) => {
    const masterCategory = await prisma.vehicleCategoryMaster.findUnique({
        where: { id: vehicleCategoryId },
        select: {
            id: true,
            name: true,
            vehicleType: true,
            isActive: true,
            status: true,
        },
    });

    if (masterCategory) {
        let legacyMatch = await prisma.vehicleCategory.findFirst({
            where: {
                name: { equals: masterCategory.name, mode: 'insensitive' },
                isActive: true,
            },
            select: vehicleCategorySelect,
        });
        
        // Auto-create missing legacy category to prevent P2003 foreign key constraint errors 
        // in Booking and DriverVehicle tables that still map to the old VehicleCategory table
        if (!legacyMatch) {
            try {
                legacyMatch = await prisma.vehicleCategory.create({
                    data: {
                        name: masterCategory.name,
                        superType: masterCategory.vehicleType === 'TWO_WHEELER' ? 'BIKE' : (masterCategory.vehicleType === 'THREE_WHEELER' ? 'AUTO' : 'CAR'),
                        isActive: true,
                    },
                    select: vehicleCategorySelect,
                });
            } catch (err) {
                console.error("Failed to auto-create legacy category:", err);
            }
        }

        return {
            vehicleCategoryId: masterCategory.id,
            vehicleCategory: masterCategory,
            legacyVehicleCategoryId: legacyMatch?.id || null,
            legacyVehicleCategory: legacyMatch || null,
        };
    }

    const legacyCategory = await prisma.vehicleCategory.findUnique({
        where: { id: vehicleCategoryId },
        select: vehicleCategorySelect,
    });

    if (!legacyCategory) {
        return null;
    }

    const masterCategorySelect = {
        id: true,
        name: true,
        vehicleType: true,
        isActive: true,
        status: true,
    };
    const matchedMasterCategory =
        (merchantId
            ? await prisma.vehicleCategoryMaster.findFirst({
                where: {
                    name: {
                        equals: legacyCategory.name,
                        mode: 'insensitive',
                    },
                    merchantId,
                    isActive: true,
                    status: 'ACTIVE',
                },
                select: masterCategorySelect,
            })
            : null) ||
        (await prisma.vehicleCategoryMaster.findFirst({
            where: {
                name: {
                    equals: legacyCategory.name,
                    mode: 'insensitive',
                },
                merchantId: null,
                isActive: true,
                status: 'ACTIVE',
            },
            select: masterCategorySelect,
        })) ||
        (await prisma.vehicleCategoryMaster.findFirst({
            where: {
                name: {
                    equals: legacyCategory.name,
                    mode: 'insensitive',
                },
                isActive: true,
                status: 'ACTIVE',
            },
            select: masterCategorySelect,
        }));

    if (!matchedMasterCategory) {
        return null;
    }

    return {
        vehicleCategoryId: matchedMasterCategory.id,
        vehicleCategory: matchedMasterCategory,
        legacyVehicleCategoryId: legacyCategory.id,
        legacyVehicleCategory: legacyCategory,
    };
};

const formatPricingRule = (pricingRule) => {
    if (!pricingRule) {
        return null;
    }

    return {
        pricingRuleId: pricingRule.pricingRuleId,
        merchantId: pricingRule.merchantId,
        pricingKey: pricingRule.pricingKey,
        scope: pricingRule.scope,
        countryId: pricingRule.countryId,
        stateId: pricingRule.stateId ?? null,
        cityId: pricingRule.cityId ?? null,
        serviceTypeId: pricingRule.serviceTypeId,
        vehicleCategoryId: pricingRule.vehicleCategoryId,
        parentPricingId: pricingRule.parentPricingId ?? null,
        version: pricingRule.version,
        pricingConfig: pricingRule.pricingConfig || {},
        isActive: pricingRule.isActive,
        createdAt: pricingRule.createdAt,
        updatedAt: pricingRule.updatedAt,
        createdBy: pricingRule.createdBy,
        updatedBy: pricingRule.updatedBy,
        country: pricingRule.country || null,
        state: pricingRule.state || null,
        city: pricingRule.city || null,
        serviceType: pricingRule.serviceType || null,
        vehicleCategory: pricingRule.vehicleCategory || null,
        parentPricing: pricingRule.parentPricing || null,
    };
};

const formatLocationContext = ({ country, state, city }) => ({
    country: country || null,
    state: state || null,
    city: city || null,
});

const resolveLocationContext = async ({ countryId = null, stateId = null, cityId = null }) => {
    const resolved = {
        countryId: normalizeId(countryId),
        stateId: normalizeId(stateId),
        cityId: normalizeId(cityId),
        country: null,
        state: null,
        city: null,
    };

    if (resolved.cityId) {
        const city = await prisma.city.findUnique({
            where: { id: resolved.cityId },
            include: {
                state: {
                    select: {
                        id: true,
                        name: true,
                        code: true,
                        countryId: true,
                    },
                },
            },
        });

        if (city) {
            resolved.city = {
                id: city.id,
                name: city.name,
                stateId: city.stateId,
                isActive: city.isActive,
            };
            resolved.stateId = resolved.stateId || city.stateId || null;
            if (!resolved.countryId) {
                resolved.countryId = city.state?.countryId || null;
            }
            resolved.state = city.state
                ? {
                    id: city.state.id,
                    name: city.state.name,
                    code: city.state.code,
                    countryId: city.state.countryId,
                }
                : null;
        }
    }

    if (resolved.stateId && !resolved.state) {
        const state = await prisma.state.findUnique({
            where: { id: resolved.stateId },
            select: {
                id: true,
                name: true,
                code: true,
                countryId: true,
            },
        });

        if (state) {
            resolved.state = state;
            if (!resolved.countryId) {
                resolved.countryId = state.countryId || null;
            }
        }
    }

    if (resolved.countryId) {
        const country = await prisma.countryDirectory.findUnique({
            where: { countryId: resolved.countryId },
            select: {
                countryId: true,
                name: true,
                code: true,
                currencyCode: true,
                currencySymbol: true,
                isActive: true,
            },
        });

        if (country) {
            resolved.country = country;
        }
    } else {
        const defaultCountry = await prisma.countryDirectory.findFirst({
            where: { isActive: true },
            orderBy: { createdAt: 'asc' },
            select: {
                countryId: true,
                name: true,
                code: true,
                currencyCode: true,
                currencySymbol: true,
                isActive: true,
            },
        });

        if (defaultCountry) {
            resolved.countryId = defaultCountry.countryId;
            resolved.country = defaultCountry;
        }
    }

    return resolved;
};

const findPricingRule = async ({ merchantId, scope, countryId, stateId = null, cityId = null, serviceTypeId, vehicleCategoryId, pricingRuleId = null }) => {
    const where = {
        merchantId,
        scope,
        countryId,
        serviceTypeId,
        vehicleCategoryId,
        isActive: true,
    };

    if (pricingRuleId) {
        where.pricingRuleId = pricingRuleId;
    }

    if (scope === 'STATE') {
        where.stateId = stateId;
        where.cityId = null;
    }

    if (scope === 'CITY') {
        where.stateId = stateId;
        where.cityId = cityId;
    }

    if (scope === 'GLOBAL') {
        where.stateId = null;
        where.cityId = null;
    }

    return prisma.pricingRule.findFirst({
        where,
        include: pricingInclude,
    });
};

export async function getUserServiceTypeByCode(serviceCode) {
    if (!serviceCode) {
        return null;
    }

    const normalizedCode = String(serviceCode).toUpperCase();
    const mappedCode = (normalizedCode === 'LOCAL_RIDE' || normalizedCode === 'NORMAL') ? 'LOCAL' : normalizedCode;

    const allowedCodes = ['LOCAL', 'AIRPORT', 'RENTAL', 'OUTSTATION', 'PARCEL'];
    if (!allowedCodes.includes(mappedCode)) {
        return null;
    }

    return prisma.serviceTypeMaster.findFirst({
        where: {
            code: mappedCode,
            isActive: true,
        },
        select: {
            id: true,
            name: true,
            code: true,
            description: true,
            sortOrder: true,
            isActive: true,
        },
    });
}

export function buildPricingRuleSnapshot(pricingRule) {
    return formatPricingRule(pricingRule);
}

export async function resolveApplicablePricingRule({
    merchantId = null,
    countryId = null,
    stateId = null,
    cityId = null,
    serviceTypeId = null,
    vehicleCategoryId = null,
    pricingRuleId = null,
}) {
    if (!merchantId || !serviceTypeId || !vehicleCategoryId) {
        return returnFormatter(false, pricingNotConfiguredMessage, null);
    }

    const vehicleCategoryContext = await resolveVehicleCategoryContext(vehicleCategoryId, merchantId);
    if (!vehicleCategoryContext?.vehicleCategoryId) {
        return returnFormatter(false, pricingNotConfiguredMessage, null);
    }

    const location = await resolveLocationContext({ countryId, stateId, cityId });
    if (!location.countryId) {
        return returnFormatter(false, pricingNotConfiguredMessage, null);
    }

    if (pricingRuleId) {
        const pricingRule = await prisma.pricingRule.findFirst({
            where: {
                pricingRuleId,
                merchantId,
                serviceTypeId,
                vehicleCategoryId: vehicleCategoryContext.vehicleCategoryId,
                isActive: true,
            },
            include: pricingInclude,
        });

        if (pricingRule) {
            return returnFormatter(true, '', {
                pricingRule: formatPricingRule(pricingRule),
                scope: pricingRule.scope,
                location: formatLocationContext(location),
                vehicleCategory: vehicleCategoryContext.vehicleCategory,
                legacyVehicleCategoryId: vehicleCategoryContext.legacyVehicleCategoryId ?? null,
            });
        }

        // Strictly fail if a specific pricingRuleId was requested but not found (e.g. mismatched vehicle category)
        return returnFormatter(false, pricingNotConfiguredMessage, {
            location: formatLocationContext(location),
        });
    }

    const priority = location.cityId
        ? ['CITY', 'STATE', 'GLOBAL']
        : (location.stateId ? ['STATE', 'GLOBAL'] : ['GLOBAL']);

    for (const scope of priority) {
        const pricingRule = await findPricingRule({
            merchantId,
            scope,
            countryId: location.countryId,
            stateId: location.stateId,
            cityId: location.cityId,
            serviceTypeId,
            vehicleCategoryId: vehicleCategoryContext.vehicleCategoryId,
            // pricingRuleId is omitted here since we already checked it above
        });

        if (pricingRule) {
            return returnFormatter(true, '', {
                pricingRule: formatPricingRule(pricingRule),
                scope,
                location: formatLocationContext(location),
                vehicleCategory: vehicleCategoryContext.vehicleCategory,
                legacyVehicleCategoryId: vehicleCategoryContext.legacyVehicleCategoryId ?? null,
            });
        }
    }

    return returnFormatter(false, pricingNotConfiguredMessage, {
        location: formatLocationContext(location),
    });
}
