import prisma from "../../../config/db.js";
import {
    cityDirectoryCreateFormatter,
    cityDirectoryUpdateFormatter,
    cityDirectoryStatusFormatter,
    cityDirectoryListFormatter,
    cityDirectoryBulkUploadFormatter
} from "../../../formatters/admin/cityDirectory/cityDirectory.formatter.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { writeAdminAuditLog } from "../audit/adminAudit.helper.js";
import {
    addCityDirectorySuccessMessage,
    bulkUploadNoValidRecordsMessage,
    bulkUploadPayloadRequiredMessage,
    cityDirectoryAlreadyExistsMessage,
    cityDirectoryBulkUploadSuccessMessage,
    cityDirectoryDeleteSuccessMessage,
    cityDirectoryDetailSuccessMessage,
    cityDirectoryDropdownSuccessMessage,
    cityDirectoryLinkedToRecordsMessage,
    cityDirectoryLatitudeInvalidMessage,
    cityDirectoryListSuccessMessage,
    cityDirectoryNameRequiredMessage,
    cityDirectoryNotFoundMessage,
    cityDirectoryLongitudeInvalidMessage,
    cityDirectoryStateIdRequiredMessage,
    cityDirectoryStateNotFoundMessage,
    cityDirectoryStatusUpdateSuccessMessage,
    cityDirectoryUpdateSuccessMessage
} from "../../../constants/adminMessage.constant.js";

const citySelect = {
    id: true,
    name: true,
    latitude: true,
    longitude: true,
    stateId: true,
    isActive: true
};

const getStateMapByIds = async (stateIds = []) => {
    const uniqueIds = [...new Set((stateIds || []).filter(Boolean))];

    if (!uniqueIds.length) {
        return new Map();
    }

    const states = await prisma.state.findMany({
        where: {
            id: {
                in: uniqueIds
            }
        },
        select: {
            id: true,
            name: true,
            code: true,
            countryId: true
        }
    });

    return new Map(states.map((state) => [state.id, state]));
};

const getCountryMapByIds = async (countryIds = []) => {
    const uniqueIds = [...new Set((countryIds || []).filter(Boolean))];

    if (!uniqueIds.length) {
        return new Map();
    }

    const countries = await prisma.countryDirectory.findMany({
        where: {
            countryId: {
                in: uniqueIds
            }
        },
        select: {
            countryId: true,
            name: true,
            code: true,
            language: true,
            currencyCode: true,
            currencySymbol: true,
            countryCodeNumber: true,
            isActive: true
        }
    });

    return new Map(countries.map((country) => [country.countryId, country]));
};

const formatCityItem = (item, stateMap = new Map(), countryMap = new Map()) => {
    const state = stateMap.get(item.stateId) || null;
    const country = state ? countryMap.get(state.countryId) || null : null;

    return {
        id: item.id,
        name: item.name,
        latitude: item.latitude ?? null,
        longitude: item.longitude ?? null,
        stateId: item.stateId,
        isActive: item.isActive,
        state,
        country,
        stateName: state?.name || null,
        stateCode: state?.code || null,
        countryId: state?.countryId || null,
        countryName: country?.name || null,
        countryCode: country?.code || null
    };
};

const validateStateDirectory = async (stateId) => {
    if (!stateId) {
        return returnFormatter(false, cityDirectoryStateIdRequiredMessage);
    }

    const state = await prisma.state.findUnique({
        where: {
            id: stateId
        }
    });

    if (!state) {
        return returnFormatter(false, cityDirectoryStateNotFoundMessage);
    }

    return returnFormatter(true, "", state);
};

const validateCityCoordinates = (payload) => {
    if (payload.latitude !== undefined && Number.isNaN(payload.latitude)) {
        return returnFormatter(false, cityDirectoryLatitudeInvalidMessage);
    }

    if (payload.longitude !== undefined && Number.isNaN(payload.longitude)) {
        return returnFormatter(false, cityDirectoryLongitudeInvalidMessage);
    }

    return returnFormatter(true, "", null);
};

const getCityDuplicate = async (payload, excludeId = null) => {
    const or = [];

    if (payload.name && payload.stateId) {
        or.push({
            name: {
                equals: payload.name,
                mode: "insensitive"
            },
            stateId: payload.stateId
        });
    }

    if (!or.length) {
        return null;
    }

    return prisma.city.findFirst({
        where: {
            ...(excludeId ? { id: { not: excludeId } } : {}),
            OR: or
        }
    });
};

const getCityDeleteReferences = async (cityId) => {
    const [
        driverProfile,
        passengerProfile,
        pickupRoute,
        dropRoute,
        pickupBooking,
        dropBooking,
        geoFenceZone,
        commissionRule,
        surchargeRule,
        pricingRule,
        promoCode
    ] = await Promise.all([
        prisma.driverProfile.findFirst({ where: { cityId } }),
        prisma.passengerProfile.findFirst({ where: { cityId } }),
        prisma.route.findFirst({ where: { pickupCityId: cityId } }),
        prisma.route.findFirst({ where: { dropCityId: cityId } }),
        prisma.booking.findFirst({ where: { pickupCityId: cityId } }),
        prisma.booking.findFirst({ where: { dropCityId: cityId } }),
        prisma.adminGeoFenceZone.findFirst({ where: { cityId } }),
        prisma.adminCommissionRule.findFirst({ where: { cityId } }),
        prisma.adminSurchargeRule.findFirst({ where: { cityId } }),
        prisma.pricingRule.findFirst({ where: { cityId } }),
        prisma.promoCode.findFirst({ where: { cityId } })
    ]);

    return Boolean(
        driverProfile ||
            passengerProfile ||
            pickupRoute ||
            dropRoute ||
            pickupBooking ||
            dropBooking ||
            geoFenceZone ||
            commissionRule ||
            surchargeRule ||
            pricingRule ||
            promoCode
    );
};

export const createCityDirectoryHelper = async (body, adminUser = null) => {
    const payload = cityDirectoryCreateFormatter(body);

    if (!payload.name) {
        return returnFormatter(false, cityDirectoryNameRequiredMessage);
    }

    const stateValidation = await validateStateDirectory(payload.stateId);

    if (!stateValidation.status) {
        return stateValidation;
    }

    const coordinateValidation = validateCityCoordinates(payload);

    if (!coordinateValidation.status) {
        return coordinateValidation;
    }

    const existingCity = await getCityDuplicate(payload);

    if (existingCity) {
        return returnFormatter(false, cityDirectoryAlreadyExistsMessage);
    }

    const city = await prisma.city.create({
        data: payload,
        select: citySelect
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "SETTINGS",
        action: "CREATE_CITY_DIRECTORY",
        entityId: city.id,
        oldValue: null,
        newValue: city
    });

    const stateMap = await getStateMapByIds([city.stateId]);
    const countryMap = await getCountryMapByIds([stateMap.get(city.stateId)?.countryId].filter(Boolean));

    return returnFormatter(true, addCityDirectorySuccessMessage, formatCityItem(city, stateMap, countryMap));
};

export const getAllCityDirectoriesHelper = async (query) => {
    const payload = cityDirectoryListFormatter(query);
    const hasPagination = payload.page !== null && payload.limit !== null;
    const skip = hasPagination ? (payload.page - 1) * payload.limit : undefined;
    const take = hasPagination ? payload.limit : undefined;
    const where = {};

    if (payload.search) {
        const matchingCountries = await prisma.countryDirectory.findMany({
            where: {
                OR: [
                    {
                        name: {
                            contains: payload.search,
                            mode: "insensitive"
                        }
                    },
                    {
                        code: {
                            contains: payload.search.toUpperCase(),
                            mode: "insensitive"
                        }
                    }
                ]
            },
            select: {
                countryId: true
            }
        });

        const matchingStates = await prisma.state.findMany({
            where: {
                OR: [
                    {
                        name: {
                            contains: payload.search,
                            mode: "insensitive"
                        }
                    },
                    {
                        code: {
                            contains: payload.search.toUpperCase(),
                            mode: "insensitive"
                        }
                    },
                    ...(matchingCountries.length
                        ? [
                              {
                                  countryId: {
                                      in: matchingCountries.map((country) => country.countryId)
                                  }
                              }
                          ]
                        : [])
                ]
            },
            select: {
                id: true
            }
        });

        where.OR = [
            {
                name: {
                    contains: payload.search,
                    mode: "insensitive"
                }
            },
            ...(matchingStates.length
                ? [
                      {
                          stateId: {
                              in: matchingStates.map((state) => state.id)
                          }
                      }
                  ]
                : [])
        ];
    }

    if (payload.stateId) {
        where.stateId = payload.stateId;
    }

    if (payload.countryId) {
        const countryStates = await prisma.state.findMany({
            where: {
                countryId: payload.countryId
            },
            select: {
                id: true
            }
        });

        if (!countryStates.length) {
            return returnFormatter(true, cityDirectoryListSuccessMessage, {
                items: [],
                pagination: {
                    page: hasPagination ? payload.page : 1,
                    limit: hasPagination ? payload.limit : 0,
                    total: 0,
                    totalPages: 0
                }
            });
        }

        where.stateId = payload.stateId || {
            in: countryStates.map((state) => state.id)
        };
    }

    if (payload.isActive !== undefined && payload.isActive !== "") {
        where.isActive = payload.isActive === "true";
    }

    const [items, total] = await Promise.all([
        prisma.city.findMany({
            where,
            ...(hasPagination ? { skip, take } : {}),
            select: citySelect,
            orderBy: {
                name: "asc"
            }
        }),
        prisma.city.count({ where })
    ]);

    const stateMap = await getStateMapByIds(items.map((item) => item.stateId));
    const countryMap = await getCountryMapByIds(
        items
            .map((item) => stateMap.get(item.stateId)?.countryId)
            .filter(Boolean)
    );

    return returnFormatter(true, cityDirectoryListSuccessMessage, {
        items: items.map((item) => formatCityItem(item, stateMap, countryMap)),
        pagination: {
            page: hasPagination ? payload.page : 1,
            limit: hasPagination ? payload.limit : total,
            total,
            totalPages: hasPagination ? Math.ceil(total / payload.limit) : 1
        }
    });
};

export const getCityDirectoryDetailsHelper = async (cityId) => {
    const city = await prisma.city.findUnique({
        where: {
            id: cityId
        },
        select: citySelect
    });

    if (!city) {
        return returnFormatter(false, cityDirectoryNotFoundMessage);
    }

    const stateMap = await getStateMapByIds([city.stateId]);
    const countryMap = await getCountryMapByIds([stateMap.get(city.stateId)?.countryId].filter(Boolean));

    return returnFormatter(true, cityDirectoryDetailSuccessMessage, formatCityItem(city, stateMap, countryMap));
};

export const updateCityDirectoryHelper = async (cityId, body, adminUser = null) => {
    const existingCity = await prisma.city.findUnique({
        where: {
            id: cityId
        },
        select: citySelect
    });

    if (!existingCity) {
        return returnFormatter(false, cityDirectoryNotFoundMessage);
    }

    const payload = cityDirectoryUpdateFormatter(body);

    if (payload.name === "") {
        return returnFormatter(false, cityDirectoryNameRequiredMessage);
    }

    if (payload.stateId !== undefined) {
        const stateValidation = await validateStateDirectory(payload.stateId);

        if (!stateValidation.status) {
            return stateValidation;
        }
    }

    const coordinateValidation = validateCityCoordinates(payload);

    if (!coordinateValidation.status) {
        return coordinateValidation;
    }

    const finalPayload = {
        name: payload.name ?? existingCity.name,
        stateId: payload.stateId ?? existingCity.stateId
    };

    const duplicateCity = await getCityDuplicate(finalPayload, cityId);

    if (duplicateCity) {
        return returnFormatter(false, cityDirectoryAlreadyExistsMessage);
    }

    const city = await prisma.city.update({
        where: {
            id: cityId
        },
        data: payload,
        select: citySelect
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "SETTINGS",
        action: "UPDATE_CITY_DIRECTORY",
        entityId: city.id,
        oldValue: existingCity,
        newValue: city
    });

    const stateMap = await getStateMapByIds([city.stateId]);
    const countryMap = await getCountryMapByIds([stateMap.get(city.stateId)?.countryId].filter(Boolean));

    return returnFormatter(true, cityDirectoryUpdateSuccessMessage, formatCityItem(city, stateMap, countryMap));
};

export const deleteCityDirectoryHelper = async (cityId, adminUser = null) => {
    const existingCity = await prisma.city.findUnique({
        where: {
            id: cityId
        },
        select: citySelect
    });

    if (!existingCity) {
        return returnFormatter(false, cityDirectoryNotFoundMessage);
    }

    const hasReferences = await getCityDeleteReferences(cityId);

    if (hasReferences) {
        return returnFormatter(false, cityDirectoryLinkedToRecordsMessage);
    }

    await prisma.city.delete({
        where: {
            id: cityId
        }
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "SETTINGS",
        action: "DELETE_CITY_DIRECTORY",
        entityId: existingCity.id,
        oldValue: existingCity,
        newValue: null
    });

    return returnFormatter(true, cityDirectoryDeleteSuccessMessage, {});
};

export const changeCityDirectoryStatusHelper = async (cityId, body, adminUser = null) => {
    const existingCity = await prisma.city.findUnique({
        where: {
            id: cityId
        },
        select: citySelect
    });

    if (!existingCity) {
        return returnFormatter(false, cityDirectoryNotFoundMessage);
    }

    const payload = cityDirectoryStatusFormatter(body);

    const city = await prisma.city.update({
        where: {
            id: cityId
        },
        data: payload,
        select: citySelect
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "SETTINGS",
        action: "UPDATE_CITY_DIRECTORY_STATUS",
        entityId: city.id,
        oldValue: existingCity,
        newValue: city
    });

    const stateMap = await getStateMapByIds([city.stateId]);
    const countryMap = await getCountryMapByIds([stateMap.get(city.stateId)?.countryId].filter(Boolean));

    return returnFormatter(true, cityDirectoryStatusUpdateSuccessMessage, formatCityItem(city, stateMap, countryMap));
};

export const getCityDirectoryDropdownHelper = async () => {
    const items = await prisma.city.findMany({
        where: {
            isActive: true
        },
        select: citySelect,
        orderBy: {
            name: "asc"
        }
    });

    const stateMap = await getStateMapByIds(items.map((item) => item.stateId));
    const countryMap = await getCountryMapByIds(
        items
            .map((item) => stateMap.get(item.stateId)?.countryId)
            .filter(Boolean)
    );

    return returnFormatter(true, cityDirectoryDropdownSuccessMessage, items.map((item) => formatCityItem(item, stateMap, countryMap)));
};

export const bulkUploadCityDirectoriesHelper = async (body, adminUser = null) => {
    const payload = cityDirectoryBulkUploadFormatter(body);

    if (!payload.length) {
        return returnFormatter(false, bulkUploadPayloadRequiredMessage);
    }

    const existingCities = await prisma.city.findMany({
        select: citySelect
    });

    const existingKeySet = new Set(
        existingCities.map((city) => `${city.stateId}::${city.name.toLowerCase()}`)
    );
    const batchKeySet = new Set();
    const stateIds = [...new Set(payload.map((item) => item.stateId).filter(Boolean))];
    const stateMap = await getStateMapByIds(stateIds);
    const countryMap = await getCountryMapByIds(
        [...stateMap.values()].map((state) => state.countryId)
    );
    const createdItems = [];
    const errors = [];

    for (let index = 0; index < payload.length; index += 1) {
        const item = payload[index];
        const rowNumber = index + 1;

        if (!item.name) {
            errors.push({ row: rowNumber, message: cityDirectoryNameRequiredMessage });
            continue;
        }

        if (!item.stateId) {
            errors.push({ row: rowNumber, message: cityDirectoryStateIdRequiredMessage });
            continue;
        }

        if (!stateMap.has(item.stateId)) {
            errors.push({ row: rowNumber, message: cityDirectoryStateNotFoundMessage });
            continue;
        }

        if (item.latitude !== undefined && Number.isNaN(item.latitude)) {
            errors.push({ row: rowNumber, message: cityDirectoryLatitudeInvalidMessage });
            continue;
        }

        if (item.longitude !== undefined && Number.isNaN(item.longitude)) {
            errors.push({ row: rowNumber, message: cityDirectoryLongitudeInvalidMessage });
            continue;
        }

        const normalizedKey = `${item.stateId}::${item.name.toLowerCase()}`;

        if (existingKeySet.has(normalizedKey) || batchKeySet.has(normalizedKey)) {
            errors.push({ row: rowNumber, message: cityDirectoryAlreadyExistsMessage });
            continue;
        }

        const createdCity = await prisma.city.create({
            data: item,
            select: citySelect
        });

        createdItems.push(createdCity);
        existingKeySet.add(normalizedKey);
        batchKeySet.add(normalizedKey);
    }

    if (!createdItems.length) {
        return returnFormatter(false, bulkUploadNoValidRecordsMessage, {
            createdCount: 0,
            failedCount: errors.length,
            items: [],
            errors
        });
    }

    return returnFormatter(true, cityDirectoryBulkUploadSuccessMessage, {
        createdCount: createdItems.length,
        failedCount: errors.length,
        items: createdItems.map((item) => formatCityItem(item, stateMap, countryMap)),
        errors
    });
};
