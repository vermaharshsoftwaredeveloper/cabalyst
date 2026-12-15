import prisma from "../../../config/db.js";
import {
    countryDirectoryCreateFormatter,
    countryDirectoryUpdateFormatter,
    countryDirectoryStatusFormatter,
    countryDirectoryListFormatter,
    countryDirectoryBulkUploadFormatter
} from "../../../formatters/admin/countryDirectory/countryDirectory.formatter.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { writeAdminAuditLog } from "../audit/adminAudit.helper.js";
import {
    addCountryDirectorySuccessMessage,
    countryDirectoryAlreadyExistsMessage,
    countryDirectoryCodeRequiredMessage,
    countryDirectoryDeleteSuccessMessage,
    countryDirectoryDetailSuccessMessage,
    countryDirectoryLanguageRequiredMessage,
    countryDirectoryListSuccessMessage,
    countryDirectoryNameRequiredMessage,
    countryDirectoryNotFoundMessage,
    countryDirectoryStatusUpdateSuccessMessage,
    countryDirectoryUpdateSuccessMessage,
    countryDirectoryCurrencyCodeRequiredMessage,
    countryDirectoryCurrencySymbolRequiredMessage,
    countryDirectoryDropdownSuccessMessage,
    countryDirectoryLinkedToRecordsMessage,
    bulkUploadPayloadRequiredMessage,
    bulkUploadNoValidRecordsMessage,
    countryDirectoryBulkUploadSuccessMessage
} from "../../../constants/adminMessage.constant.js";

export const createCountryDirectoryHelper = async (body, adminUser = null) => {
    const payload = countryDirectoryCreateFormatter(body);

    if (!payload.name) {
        return returnFormatter(false, countryDirectoryNameRequiredMessage);
    }

    if (!payload.code) {
        return returnFormatter(false, countryDirectoryCodeRequiredMessage);
    }

    if (!payload.language) {
        return returnFormatter(false, countryDirectoryLanguageRequiredMessage);
    }

    if (!payload.currencyCode) {
        return returnFormatter(false, countryDirectoryCurrencyCodeRequiredMessage);
    }

    if (!payload.currencySymbol) {
        return returnFormatter(false, countryDirectoryCurrencySymbolRequiredMessage);
    }

    const existingCountry = await getCountryDirectoryDuplicate(payload);

    if (existingCountry) {
        return returnFormatter(false, countryDirectoryAlreadyExistsMessage);
    }

    const country = await prisma.countryDirectory.create({
        data: payload
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "SETTINGS",
        action: "CREATE_COUNTRY_DIRECTORY",
        entityId: country.countryId,
        oldValue: null,
        newValue: country
    });

    return returnFormatter(true, addCountryDirectorySuccessMessage, country);
};

export const getAllCountryDirectoriesHelper = async (query) => {
    const payload = countryDirectoryListFormatter(query);
    const hasPagination = payload.page !== null && payload.limit !== null;
    const skip = hasPagination ? (payload.page - 1) * payload.limit : undefined;
    const take = hasPagination ? payload.limit : undefined;
    const where = {};

    if (payload.search) {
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
                language: {
                    contains: payload.search,
                    mode: "insensitive"
                }
            },
            {
                currencyCode: {
                    contains: payload.search.toUpperCase(),
                    mode: "insensitive"
                }
            }
        ];
    }

    if (payload.isActive !== undefined && payload.isActive !== "") {
        where.isActive = payload.isActive === "true";
    }

    const [items, total] = await Promise.all([
        prisma.countryDirectory.findMany({
            where,
            ...(hasPagination ? { skip, take } : {}),
            orderBy: {
                createdAt: "desc"
            }
        }),
        prisma.countryDirectory.count({ where })
    ]);

    return returnFormatter(true, countryDirectoryListSuccessMessage, {
        items,
        pagination: {
            page: hasPagination ? payload.page : 1,
            limit: hasPagination ? payload.limit : total,
            total,
            totalPages: hasPagination ? Math.ceil(total / payload.limit) : 1
        }
    });
};

const getCountryDirectoryDuplicate = async (payload, excludeCountryId = null) => {
    const or = [];

    if (payload.name) {
        or.push({
            name: {
                equals: payload.name,
                mode: "insensitive"
            }
        });
    }

    if (payload.code) {
        or.push({
            code: payload.code
        });
    }

    if (!or.length) {
        return null;
    }

    return prisma.countryDirectory.findFirst({
        where: {
            ...(excludeCountryId ? { countryId: { not: excludeCountryId } } : {}),
            OR: or
        }
    });
};

export const getCountryDirectoryDetailsHelper = async (countryId) => {
    const country = await prisma.countryDirectory.findUnique({
        where: { countryId }
    });

    if (!country) {
        return returnFormatter(false, countryDirectoryNotFoundMessage);
    }

    return returnFormatter(true, countryDirectoryDetailSuccessMessage, country);
};

export const updateCountryDirectoryHelper = async (countryId, body, adminUser = null) => {
    const existingCountry = await prisma.countryDirectory.findUnique({
        where: { countryId }
    });

    if (!existingCountry) {
        return returnFormatter(false, countryDirectoryNotFoundMessage);
    }

    const payload = countryDirectoryUpdateFormatter(body);

    if (payload.name === "") {
        return returnFormatter(false, countryDirectoryNameRequiredMessage);
    }

    if (payload.code === "") {
        return returnFormatter(false, countryDirectoryCodeRequiredMessage);
    }

    if (payload.language === "") {
        return returnFormatter(false, countryDirectoryLanguageRequiredMessage);
    }

    if (payload.currencyCode === "") {
        return returnFormatter(false, countryDirectoryCurrencyCodeRequiredMessage);
    }

    if (payload.currencySymbol === "") {
        return returnFormatter(false, countryDirectoryCurrencySymbolRequiredMessage);
    }

    if (payload.name || payload.code) {
        const duplicateCountry = await getCountryDirectoryDuplicate(payload, countryId);

        if (duplicateCountry) {
            return returnFormatter(false, countryDirectoryAlreadyExistsMessage);
        }
    }

    const country = await prisma.countryDirectory.update({
        where: { countryId },
        data: payload
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "SETTINGS",
        action: "UPDATE_COUNTRY_DIRECTORY",
        entityId: country.countryId,
        oldValue: existingCountry,
        newValue: country
    });

    return returnFormatter(true, countryDirectoryUpdateSuccessMessage, country);
};

export const deleteCountryDirectoryHelper = async (countryId, adminUser = null) => {
    const existingCountry = await prisma.countryDirectory.findUnique({
        where: { countryId }
    });

    if (!existingCountry) {
        return returnFormatter(false, countryDirectoryNotFoundMessage);
    }

    const [linkedMarketCountry, linkedPricingRule, linkedStates] = await Promise.all([
        prisma.marketCountry.findFirst({
            where: {
                countryDirectoryId: countryId
            }
        }),
        prisma.pricingRule.findFirst({
            where: {
                countryId
            }
        }),
        prisma.state.findFirst({
            where: {
                countryId
            }
        })
    ]);

    if (linkedMarketCountry || linkedPricingRule || linkedStates) {
        return returnFormatter(false, countryDirectoryLinkedToRecordsMessage);
    }

    await prisma.countryDirectory.delete({
        where: { countryId }
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "SETTINGS",
        action: "DELETE_COUNTRY_DIRECTORY",
        entityId: existingCountry.countryId,
        oldValue: existingCountry,
        newValue: null
    });

    return returnFormatter(true, countryDirectoryDeleteSuccessMessage, {});
};

export const changeCountryDirectoryStatusHelper = async (countryId, body, adminUser = null) => {
    const existingCountry = await prisma.countryDirectory.findUnique({
        where: { countryId }
    });

    if (!existingCountry) {
        return returnFormatter(false, countryDirectoryNotFoundMessage);
    }

    const payload = countryDirectoryStatusFormatter(body);

    const country = await prisma.countryDirectory.update({
        where: { countryId },
        data: payload
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "SETTINGS",
        action: "UPDATE_COUNTRY_DIRECTORY_STATUS",
        entityId: country.countryId,
        oldValue: existingCountry,
        newValue: country
    });

    return returnFormatter(true, countryDirectoryStatusUpdateSuccessMessage, country);
};

export const getCountryDirectoryDropdownHelper = async () => {
    const items = await prisma.countryDirectory.findMany({
        where: {
            isActive: true
        },
        select: {
            countryId: true,
            name: true,
            code: true,
            language: true,
            currencyCode: true,
            currencySymbol: true,
            countryCodeNumber: true
        },
        orderBy: {
            name: "asc"
        }
    });

    return returnFormatter(true, countryDirectoryDropdownSuccessMessage, items);
};

export const bulkUploadCountryDirectoriesHelper = async (body, adminUser = null) => {
    const payload = countryDirectoryBulkUploadFormatter(body);

    if (!payload.length) {
        return returnFormatter(false, bulkUploadPayloadRequiredMessage);
    }

    const existingCountries = await prisma.countryDirectory.findMany({
        select: {
            countryId: true,
            name: true,
            code: true
        }
    });

    const existingNameSet = new Set(existingCountries.map((country) => country.name.toLowerCase()));
    const existingCodeSet = new Set(existingCountries.map((country) => country.code));
    const batchNameSet = new Set();
    const batchCodeSet = new Set();
    const createdItems = [];
    const errors = [];

    for (let index = 0; index < payload.length; index += 1) {
        const item = payload[index];
        const rowNumber = index + 1;

        if (!item.name) {
            errors.push({ row: rowNumber, message: countryDirectoryNameRequiredMessage });
            continue;
        }

        if (!item.code) {
            errors.push({ row: rowNumber, message: countryDirectoryCodeRequiredMessage });
            continue;
        }

        if (!item.language) {
            errors.push({ row: rowNumber, message: countryDirectoryLanguageRequiredMessage });
            continue;
        }

        if (!item.currencyCode) {
            errors.push({ row: rowNumber, message: countryDirectoryCurrencyCodeRequiredMessage });
            continue;
        }

        if (!item.currencySymbol) {
            errors.push({ row: rowNumber, message: countryDirectoryCurrencySymbolRequiredMessage });
            continue;
        }

        const normalizedName = item.name.toLowerCase();
        const normalizedCode = item.code;

        if (
            existingNameSet.has(normalizedName) ||
            batchNameSet.has(normalizedName) ||
            existingCodeSet.has(normalizedCode) ||
            batchCodeSet.has(normalizedCode)
        ) {
            errors.push({ row: rowNumber, message: countryDirectoryAlreadyExistsMessage });
            continue;
        }

        const createdCountry = await prisma.countryDirectory.create({
            data: item
        });

        createdItems.push(createdCountry);
        existingNameSet.add(normalizedName);
        existingCodeSet.add(normalizedCode);
        batchNameSet.add(normalizedName);
        batchCodeSet.add(normalizedCode);
    }

    if (!createdItems.length) {
        return returnFormatter(false, bulkUploadNoValidRecordsMessage, {
            createdCount: 0,
            failedCount: errors.length,
            items: [],
            errors
        });
    }

    return returnFormatter(true, countryDirectoryBulkUploadSuccessMessage, {
        createdCount: createdItems.length,
        failedCount: errors.length,
        items: createdItems,
        errors
    });
};
