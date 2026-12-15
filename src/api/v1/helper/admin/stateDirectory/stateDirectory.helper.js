import prisma from "../../../config/db.js";
import {
    stateDirectoryCreateFormatter,
    stateDirectoryUpdateFormatter,
    stateDirectoryListFormatter,
    stateDirectoryBulkUploadFormatter
} from "../../../formatters/admin/stateDirectory/stateDirectory.formatter.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { writeAdminAuditLog } from "../audit/adminAudit.helper.js";
import {
    addStateDirectorySuccessMessage,
    bulkUploadNoValidRecordsMessage,
    bulkUploadPayloadRequiredMessage,
    stateDirectoryAlreadyExistsMessage,
    stateDirectoryBulkUploadSuccessMessage,
    stateDirectoryCodeRequiredMessage,
    stateDirectoryCountryIdRequiredMessage,
    stateDirectoryCountryNotFoundMessage,
    stateDirectoryDeleteSuccessMessage,
    stateDirectoryDetailSuccessMessage,
    stateDirectoryListSuccessMessage,
    stateDirectoryLinkedToRecordsMessage,
    stateDirectoryNameRequiredMessage,
    stateDirectoryNotFoundMessage,
    stateDirectoryUpdateSuccessMessage
} from "../../../constants/adminMessage.constant.js";

const stateDirectorySelect = {
    id: true,
    name: true,
    code: true,
    countryId: true,
    createdAt: true
};

const getCountryDirectoryMapByIds = async (countryIds = []) => {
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

const formatStateItem = (item, countryMap = new Map()) => ({
    id: item.id,
    name: item.name,
    code: item.code,
    countryId: item.countryId,
    createdAt: item.createdAt,
    country: countryMap.get(item.countryId) || null,
    countryDirectory: countryMap.get(item.countryId) || null
});

const validateCountryDirectory = async (countryId) => {
    if (!countryId) {
        return returnFormatter(false, stateDirectoryCountryIdRequiredMessage);
    }

    const country = await prisma.countryDirectory.findUnique({
        where: {
            countryId
        }
    });

    if (!country) {
        return returnFormatter(false, stateDirectoryCountryNotFoundMessage);
    }

    return returnFormatter(true, "", country);
};

const getStateDuplicate = async (payload, excludeId = null) => {
    const or = [];

    if (payload.name) {
        or.push({
            name: {
                equals: payload.name,
                mode: "insensitive"
            }
        });
    }

    if (payload.countryId && payload.code) {
        or.push({
            countryId: payload.countryId,
            code: payload.code
        });
    }

    if (!or.length) {
        return null;
    }

    return prisma.state.findFirst({
        where: {
            ...(excludeId ? { id: { not: excludeId } } : {}),
            OR: or
        }
    });
};

const getStateDeleteReferences = async (stateId) => {
    const [
        city,
        tax,
        pricingRule,
        promoCode,
        booking
    ] = await Promise.all([
        prisma.city.findFirst({ where: { stateId } }),
        prisma.tax.findFirst({ where: { stateId } }),
        prisma.pricingRule.findFirst({
            where: {
                OR: [
                    { stateId },
                    {
                        city: {
                            is: {
                                stateId
                            }
                        }
                    }
                ]
            }
        }),
        prisma.promoCode.findFirst({ where: { stateId } }),
        prisma.booking.findFirst({ where: { stateId } })
    ]);

    return Boolean(
        city ||
            tax ||
            pricingRule ||
            promoCode ||
            booking
    );
};

export const createStateDirectoryHelper = async (body, adminUser = null) => {
    const payload = stateDirectoryCreateFormatter(body);

    if (!payload.name) {
        return returnFormatter(false, stateDirectoryNameRequiredMessage);
    }

    if (!payload.code) {
        return returnFormatter(false, stateDirectoryCodeRequiredMessage);
    }

    const countryValidation = await validateCountryDirectory(payload.countryId);

    if (!countryValidation.status) {
        return countryValidation;
    }

    const existingState = await getStateDuplicate(payload);

    if (existingState) {
        return returnFormatter(false, stateDirectoryAlreadyExistsMessage);
    }

    const state = await prisma.state.create({
        data: payload,
        select: stateDirectorySelect
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "SETTINGS",
        action: "CREATE_STATE_DIRECTORY",
        entityId: state.id,
        oldValue: null,
        newValue: state
    });

    const countryMap = await getCountryDirectoryMapByIds([state.countryId]);
    return returnFormatter(true, addStateDirectorySuccessMessage, formatStateItem(state, countryMap));
};

export const getAllStateDirectoriesHelper = async (query) => {
    const payload = stateDirectoryListFormatter(query);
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

        where.OR = [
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
            {
                countryId: {
                    contains: payload.search,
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
        ];
    }

    if (payload.countryId) {
        where.countryId = payload.countryId;
    }

    const [items, total] = await Promise.all([
        prisma.state.findMany({
            where,
            ...(hasPagination ? { skip, take } : {}),
            select: stateDirectorySelect,
            orderBy: [
                {
                    name: "asc"
                }
            ]
        }),
        prisma.state.count({ where })
    ]);

    const countryMap = await getCountryDirectoryMapByIds(items.map((item) => item.countryId));

    return returnFormatter(true, stateDirectoryListSuccessMessage, {
        items: items.map((item) => formatStateItem(item, countryMap)),
        pagination: {
            page: hasPagination ? payload.page : 1,
            limit: hasPagination ? payload.limit : total,
            total,
            totalPages: hasPagination ? Math.ceil(total / payload.limit) : 1
        }
    });
};

export const getStateDirectoryDetailsHelper = async (stateId) => {
    const state = await prisma.state.findUnique({
        where: {
            id: stateId
        },
        select: stateDirectorySelect
    });

    if (!state) {
        return returnFormatter(false, stateDirectoryNotFoundMessage);
    }

    const countryMap = await getCountryDirectoryMapByIds([state.countryId]);
    return returnFormatter(true, stateDirectoryDetailSuccessMessage, formatStateItem(state, countryMap));
};

export const updateStateDirectoryHelper = async (stateId, body, adminUser = null) => {
    const existingState = await prisma.state.findUnique({
        where: {
            id: stateId
        },
        select: stateDirectorySelect
    });

    if (!existingState) {
        return returnFormatter(false, stateDirectoryNotFoundMessage);
    }

    const payload = stateDirectoryUpdateFormatter(body);

    if (payload.name === "") {
        return returnFormatter(false, stateDirectoryNameRequiredMessage);
    }

    if (payload.code === "") {
        return returnFormatter(false, stateDirectoryCodeRequiredMessage);
    }

    if (payload.countryId !== undefined) {
        const countryValidation = await validateCountryDirectory(payload.countryId);

        if (!countryValidation.status) {
            return countryValidation;
        }
    }

    const finalPayload = {
        name: payload.name ?? existingState.name,
        code: payload.code ?? existingState.code,
        countryId: payload.countryId ?? existingState.countryId
    };

    const duplicateState = await getStateDuplicate(finalPayload, stateId);

    if (duplicateState) {
        return returnFormatter(false, stateDirectoryAlreadyExistsMessage);
    }

    const state = await prisma.state.update({
        where: {
            id: stateId
        },
        data: payload,
        select: stateDirectorySelect
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "SETTINGS",
        action: "UPDATE_STATE_DIRECTORY",
        entityId: state.id,
        oldValue: existingState,
        newValue: state
    });

    const countryMap = await getCountryDirectoryMapByIds([state.countryId]);
    return returnFormatter(true, stateDirectoryUpdateSuccessMessage, formatStateItem(state, countryMap));
};

export const deleteStateDirectoryHelper = async (stateId, adminUser = null) => {
    const existingState = await prisma.state.findUnique({
        where: {
            id: stateId
        },
        select: stateDirectorySelect
    });

    if (!existingState) {
        return returnFormatter(false, stateDirectoryNotFoundMessage);
    }

    const hasReferences = await getStateDeleteReferences(stateId);

    if (hasReferences) {
        return returnFormatter(false, stateDirectoryLinkedToRecordsMessage);
    }

    await prisma.state.delete({
        where: {
            id: stateId
        }
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "SETTINGS",
        action: "DELETE_STATE_DIRECTORY",
        entityId: existingState.id,
        oldValue: existingState,
        newValue: null
    });

    return returnFormatter(true, stateDirectoryDeleteSuccessMessage, {});
};

export const bulkUploadStateDirectoriesHelper = async (body, adminUser = null) => {
    const payload = stateDirectoryBulkUploadFormatter(body);

    if (!payload.length) {
        return returnFormatter(false, bulkUploadPayloadRequiredMessage);
    }

    const existingStates = await prisma.state.findMany({
        select: stateDirectorySelect
    });

    const existingNameSet = new Set(existingStates.map((state) => state.name.toLowerCase()));
    const existingCountryCodeSet = new Set(existingStates.map((state) => `${state.countryId}::${state.code}`));
    const batchNameSet = new Set();
    const batchCountryCodeSet = new Set();
    const countryIds = [...new Set(payload.map((item) => item.countryId).filter(Boolean))];
    const countryMap = await getCountryDirectoryMapByIds(countryIds);
    const createdItems = [];
    const errors = [];

    for (let index = 0; index < payload.length; index += 1) {
        const item = payload[index];
        const rowNumber = index + 1;

        if (!item.name) {
            errors.push({ row: rowNumber, message: stateDirectoryNameRequiredMessage });
            continue;
        }

        if (!item.code) {
            errors.push({ row: rowNumber, message: stateDirectoryCodeRequiredMessage });
            continue;
        }

        if (!item.countryId) {
            errors.push({ row: rowNumber, message: stateDirectoryCountryIdRequiredMessage });
            continue;
        }

        if (!countryMap.has(item.countryId)) {
            errors.push({ row: rowNumber, message: stateDirectoryCountryNotFoundMessage });
            continue;
        }

        const normalizedName = item.name.toLowerCase();
        const normalizedCountryCode = `${item.countryId}::${item.code}`;

        if (
            existingNameSet.has(normalizedName) ||
            batchNameSet.has(normalizedName) ||
            existingCountryCodeSet.has(normalizedCountryCode) ||
            batchCountryCodeSet.has(normalizedCountryCode)
        ) {
            errors.push({ row: rowNumber, message: stateDirectoryAlreadyExistsMessage });
            continue;
        }

        const createdState = await prisma.state.create({
            data: item,
            select: stateDirectorySelect
        });

        createdItems.push(createdState);
        existingNameSet.add(normalizedName);
        existingCountryCodeSet.add(normalizedCountryCode);
        batchNameSet.add(normalizedName);
        batchCountryCodeSet.add(normalizedCountryCode);
    }

    if (!createdItems.length) {
        return returnFormatter(false, bulkUploadNoValidRecordsMessage, {
            createdCount: 0,
            failedCount: errors.length,
            items: [],
            errors
        });
    }

    const createdCountryMap = await getCountryDirectoryMapByIds(createdItems.map((item) => item.countryId));

    return returnFormatter(true, stateDirectoryBulkUploadSuccessMessage, {
        createdCount: createdItems.length,
        failedCount: errors.length,
        items: createdItems.map((item) => formatStateItem(item, createdCountryMap)),
        errors
    });
};
