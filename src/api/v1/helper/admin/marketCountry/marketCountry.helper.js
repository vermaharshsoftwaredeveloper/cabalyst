import prisma from "../../../config/db.js";
import {
    marketCountryCreateFormatter,
    marketCountryUpdateFormatter,
    marketCountryStatusFormatter,
    marketCountryListFormatter
} from "../../../formatters/admin/marketCountry/marketCountry.formatter.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { writeAdminAuditLog } from "../audit/adminAudit.helper.js";
import {
    addMarketCountrySuccessMessage,
    marketCountryAlreadyExistsMessage,
    marketCountryAvailableCountrySuccessMessage,
    marketCountryCountryDirectoryIdRequiredMessage,
    marketCountryCountryDirectoryInactiveMessage,
    marketCountryCountryDirectoryNotFoundMessage,
    marketCountryDeleteSuccessMessage,
    marketCountryDetailSuccessMessage,
    marketCountryEnglishDefaultLanguageMissingMessage,
    marketCountryInvalidLanguageSelectionMessage,
    marketCountryListSuccessMessage,
    marketCountryNotFoundMessage,
    marketCountryStatusUpdateSuccessMessage,
    marketCountryUpdateSuccessMessage
} from "../../../constants/adminMessage.constant.js";

const marketCountryInclude = {
    countryDirectory: {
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
    }
};

const getDefaultEnglishLanguage = async () =>
    prisma.languageDirectory.findFirst({
        where: {
            key: "ENGLISH",
            isActive: true
        },
        orderBy: {
            isDefault: "desc"
        }
    });

const getLanguageDirectoryMapByIds = async (languageIds) => {
    const uniqueIds = [...new Set((languageIds || []).filter(Boolean))];

    if (!uniqueIds.length) {
        return new Map();
    }

    const languages = await prisma.languageDirectory.findMany({
        where: {
            languageId: {
                in: uniqueIds
            }
        },
        select: {
            languageId: true,
            name: true,
            key: true,
            code: true,
            nativeName: true,
            isDefault: true,
            isActive: true
        }
    });

    return new Map(languages.map((language) => [language.languageId, language]));
};

const normalizeMarketLanguageIds = async (languageIds = []) => {
    const englishLanguage = await getDefaultEnglishLanguage();

    if (!englishLanguage) {
        return returnFormatter(false, marketCountryEnglishDefaultLanguageMissingMessage);
    }

    const requestedIds = [...new Set([...(languageIds || []).filter(Boolean), englishLanguage.languageId])];
    const languages = await prisma.languageDirectory.findMany({
        where: {
            languageId: {
                in: requestedIds
            },
            isActive: true
        },
        select: {
            languageId: true
        }
    });

    if (languages.length !== requestedIds.length) {
        return returnFormatter(false, marketCountryInvalidLanguageSelectionMessage);
    }

    return returnFormatter(true, "", [...new Set([englishLanguage.languageId, ...requestedIds])]);
};

const formatMarketCountryItem = (item, languageMap = new Map()) => ({
    id: item.id,
    countryDirectoryId: item.countryDirectoryId,
    languageKey: item.languageKey,
    languageDirectory: item.languageKey
        .map((languageId) => languageMap.get(languageId))
        .filter(Boolean),
    isActive: item.isActive,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    country: item.countryDirectory?.name ?? null,
    code: item.countryDirectory?.code ?? null,
    primaryLanguage: item.countryDirectory?.language ?? null,
    languages: [
        ...new Set([
            item.countryDirectory?.language,
            ...item.languageKey
                .map((languageId) => languageMap.get(languageId)?.name)
                .filter(Boolean)
        ])
    ],
    currencyCode: item.countryDirectory?.currencyCode ?? null,
    currencySymbol: item.countryDirectory?.currencySymbol ?? null,
    countryCodeNumber: item.countryDirectory?.countryCodeNumber ?? null,
    countryDirectory: item.countryDirectory
});

const validateCountryDirectory = async (countryDirectoryId, marketCountryId = null) => {
    if (!countryDirectoryId) {
        return returnFormatter(false, marketCountryCountryDirectoryIdRequiredMessage);
    }

    const countryDirectory = await prisma.countryDirectory.findUnique({
        where: {
            countryId: countryDirectoryId
        }
    });

    if (!countryDirectory) {
        return returnFormatter(false, marketCountryCountryDirectoryNotFoundMessage);
    }

    if (!countryDirectory.isActive) {
        return returnFormatter(false, marketCountryCountryDirectoryInactiveMessage);
    }

    const existingMarketCountry = await prisma.marketCountry.findFirst({
        where: {
            countryDirectoryId,
            ...(marketCountryId ? { id: { not: marketCountryId } } : {})
        }
    });

    if (existingMarketCountry) {
        return returnFormatter(false, marketCountryAlreadyExistsMessage);
    }

    return returnFormatter(true, "", countryDirectory);
};

export const createMarketCountryHelper = async (body, adminUser = null) => {
    const payload = marketCountryCreateFormatter(body);
    const validation = await validateCountryDirectory(payload.countryDirectoryId);

    if (!validation.status) {
        return validation;
    }

    const languageValidation = await normalizeMarketLanguageIds(payload.languageKey);

    if (!languageValidation.status) {
        return languageValidation;
    }

    payload.languageKey = languageValidation.data;

    const marketCountry = await prisma.marketCountry.create({
        data: payload,
        include: marketCountryInclude
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "SETTINGS",
        action: "CREATE_MARKET_COUNTRY",
        entityId: marketCountry.id,
        oldValue: null,
        newValue: marketCountry
    });

    const languageMap = await getLanguageDirectoryMapByIds(marketCountry.languageKey);
    return returnFormatter(true, addMarketCountrySuccessMessage, formatMarketCountryItem(marketCountry, languageMap));
};

export const getAllMarketCountriesHelper = async (query) => {
    const payload = marketCountryListFormatter(query);
    const skip = (payload.page - 1) * payload.limit;
    const where = {};

    if (payload.search) {
        const matchingLanguages = await prisma.languageDirectory.findMany({
            where: {
                OR: [
                    {
                        name: {
                            contains: payload.search,
                            mode: "insensitive"
                        }
                    },
                    {
                        key: {
                            contains: payload.search.toUpperCase(),
                            mode: "insensitive"
                        }
                    },
                    {
                        code: {
                            contains: payload.search.toLowerCase(),
                            mode: "insensitive"
                        }
                    },
                    {
                        nativeName: {
                            contains: payload.search,
                            mode: "insensitive"
                        }
                    }
                ]
            },
            select: {
                languageId: true
            }
        });

        where.OR = [
            {
                countryDirectory: {
                    name: {
                        contains: payload.search,
                        mode: "insensitive"
                    }
                }
            },
            {
                countryDirectory: {
                    code: {
                        contains: payload.search.toUpperCase(),
                        mode: "insensitive"
                    }
                }
            },
            {
                countryDirectory: {
                    language: {
                        contains: payload.search,
                        mode: "insensitive"
                    }
                }
            },
            {
                countryDirectory: {
                    currencyCode: {
                        contains: payload.search.toUpperCase(),
                        mode: "insensitive"
                    }
                }
            },
            ...(matchingLanguages.length
                ? [
                      {
                          languageKey: {
                              hasSome: matchingLanguages.map((language) => language.languageId)
                          }
                      }
                  ]
                : [])
        ];
    }

    if (payload.isActive !== undefined && payload.isActive !== "") {
        where.isActive = payload.isActive === "true";
    }

    const [items, total] = await Promise.all([
        prisma.marketCountry.findMany({
            where,
            skip,
            take: payload.limit,
            include: marketCountryInclude,
            orderBy: {
                createdAt: "desc"
            }
        }),
        prisma.marketCountry.count({ where })
    ]);

    const languageMap = await getLanguageDirectoryMapByIds(
        items.flatMap((item) => item.languageKey)
    );

    return returnFormatter(true, marketCountryListSuccessMessage, {
        items: items.map((item) => formatMarketCountryItem(item, languageMap)),
        pagination: {
            page: payload.page,
            limit: payload.limit,
            total,
            totalPages: Math.ceil(total / payload.limit)
        }
    });
};

export const getMarketCountryDetailsHelper = async (id) => {
    const marketCountry = await prisma.marketCountry.findUnique({
        where: { id },
        include: marketCountryInclude
    });

    if (!marketCountry) {
        return returnFormatter(false, marketCountryNotFoundMessage);
    }

    const languageMap = await getLanguageDirectoryMapByIds(marketCountry.languageKey);
    return returnFormatter(true, marketCountryDetailSuccessMessage, formatMarketCountryItem(marketCountry, languageMap));
};

export const updateMarketCountryHelper = async (id, body, adminUser = null) => {
    const existingMarketCountry = await prisma.marketCountry.findUnique({
        where: { id }
    });

    if (!existingMarketCountry) {
        return returnFormatter(false, marketCountryNotFoundMessage);
    }

    const payload = marketCountryUpdateFormatter(body);

    if (payload.countryDirectoryId !== undefined) {
        const validation = await validateCountryDirectory(payload.countryDirectoryId, id);

        if (!validation.status) {
            return validation;
        }
    }

    if (payload.languageKey !== undefined) {
        const languageValidation = await normalizeMarketLanguageIds(payload.languageKey);

        if (!languageValidation.status) {
            return languageValidation;
        }

        payload.languageKey = languageValidation.data;
    }

    const marketCountry = await prisma.marketCountry.update({
        where: { id },
        data: payload,
        include: marketCountryInclude
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "SETTINGS",
        action: "UPDATE_MARKET_COUNTRY",
        entityId: marketCountry.id,
        oldValue: existingMarketCountry,
        newValue: marketCountry
    });

    const languageMap = await getLanguageDirectoryMapByIds(marketCountry.languageKey);
    return returnFormatter(true, marketCountryUpdateSuccessMessage, formatMarketCountryItem(marketCountry, languageMap));
};

export const deleteMarketCountryHelper = async (id, adminUser = null) => {
    const existingMarketCountry = await prisma.marketCountry.findUnique({
        where: { id }
    });

    if (!existingMarketCountry) {
        return returnFormatter(false, marketCountryNotFoundMessage);
    }

    await prisma.marketCountry.delete({
        where: { id }
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "SETTINGS",
        action: "DELETE_MARKET_COUNTRY",
        entityId: existingMarketCountry.id,
        oldValue: existingMarketCountry,
        newValue: null
    });

    return returnFormatter(true, marketCountryDeleteSuccessMessage, {});
};

export const changeMarketCountryStatusHelper = async (id, body, adminUser = null) => {
    const existingMarketCountry = await prisma.marketCountry.findUnique({
        where: { id }
    });

    if (!existingMarketCountry) {
        return returnFormatter(false, marketCountryNotFoundMessage);
    }

    const payload = marketCountryStatusFormatter(body);

    const marketCountry = await prisma.marketCountry.update({
        where: { id },
        data: payload,
        include: marketCountryInclude
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "SETTINGS",
        action: "UPDATE_MARKET_COUNTRY_STATUS",
        entityId: marketCountry.id,
        oldValue: existingMarketCountry,
        newValue: marketCountry
    });

    const languageMap = await getLanguageDirectoryMapByIds(marketCountry.languageKey);
    return returnFormatter(true, marketCountryStatusUpdateSuccessMessage, formatMarketCountryItem(marketCountry, languageMap));
};

export const getAvailableMarketCountriesHelper = async () => {
    const items = await prisma.countryDirectory.findMany({
        where: {
            isActive: true,
            marketCountries: {
                none: {}
            }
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

    return returnFormatter(true, marketCountryAvailableCountrySuccessMessage, items);
};
