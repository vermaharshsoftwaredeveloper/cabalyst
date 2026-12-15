import prisma from "../../../config/db.js";
import {
    languageDirectoryCreateFormatter,
    languageDirectoryUpdateFormatter,
    languageDirectoryStatusFormatter,
    languageDirectoryListFormatter
} from "../../../formatters/admin/languageDirectory/languageDirectory.formatter.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { writeAdminAuditLog } from "../audit/adminAudit.helper.js";
import {
    addLanguageDirectorySuccessMessage,
    invalidDefaultLanguageMessage,
    languageDirectoryAlreadyExistsMessage,
    languageDirectoryCodeRequiredMessage,
    languageDirectoryDeleteSuccessMessage,
    languageDirectoryDetailSuccessMessage,
    languageDirectoryDropdownSuccessMessage,
    languageDirectoryKeyRequiredMessage,
    languageDirectoryListSuccessMessage,
    languageDirectoryNameRequiredMessage,
    languageDirectoryNotFoundMessage,
    languageDirectoryStatusUpdateSuccessMessage,
    languageDirectoryUpdateSuccessMessage
} from "../../../constants/adminMessage.constant.js";

const ensureSingleDefaultLanguage = async (isDefault, currentId = null) => {
    if (!isDefault) {
        return returnFormatter(true, "", null);
    }

    const existingDefault = await prisma.languageDirectory.findFirst({
        where: {
            isDefault: true,
            ...(currentId ? { languageId: { not: currentId } } : {})
        }
    });

    if (existingDefault) {
        return returnFormatter(false, invalidDefaultLanguageMessage);
    }

    return returnFormatter(true, "", null);
};

export const createLanguageDirectoryHelper = async (body, adminUser = null) => {
    const payload = languageDirectoryCreateFormatter(body);

    if (!payload.name) {
        return returnFormatter(false, languageDirectoryNameRequiredMessage);
    }

    if (!payload.key) {
        return returnFormatter(false, languageDirectoryKeyRequiredMessage);
    }

    if (!payload.code) {
        return returnFormatter(false, languageDirectoryCodeRequiredMessage);
    }

    const defaultValidation = await ensureSingleDefaultLanguage(payload.isDefault);

    if (!defaultValidation.status) {
        return defaultValidation;
    }

    const existingLanguage = await prisma.languageDirectory.findFirst({
        where: {
            OR: [
                {
                    name: {
                        equals: payload.name,
                        mode: "insensitive"
                    }
                },
                {
                    key: payload.key
                },
                {
                    code: payload.code
                }
            ]
        }
    });

    if (existingLanguage) {
        return returnFormatter(false, languageDirectoryAlreadyExistsMessage);
    }

    const language = await prisma.languageDirectory.create({
        data: payload
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "SETTINGS",
        action: "CREATE_LANGUAGE_DIRECTORY",
        entityId: language.languageId,
        oldValue: null,
        newValue: language
    });

    return returnFormatter(true, addLanguageDirectorySuccessMessage, language);
};

export const getAllLanguageDirectoriesHelper = async (query) => {
    const payload = languageDirectoryListFormatter(query);
    const skip = (payload.page - 1) * payload.limit;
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
        ];
    }

    if (payload.isActive !== undefined && payload.isActive !== "") {
        where.isActive = payload.isActive === "true";
    }

    if (payload.isDefault !== undefined && payload.isDefault !== "") {
        where.isDefault = payload.isDefault === "true";
    }

    const [items, total] = await Promise.all([
        prisma.languageDirectory.findMany({
            where,
            skip,
            take: payload.limit,
            orderBy: [
                { isDefault: "desc" },
                { name: "asc" }
            ]
        }),
        prisma.languageDirectory.count({ where })
    ]);

    return returnFormatter(true, languageDirectoryListSuccessMessage, {
        items,
        pagination: {
            page: payload.page,
            limit: payload.limit,
            total,
            totalPages: Math.ceil(total / payload.limit)
        }
    });
};

export const getLanguageDirectoryDetailsHelper = async (languageId) => {
    const language = await prisma.languageDirectory.findUnique({
        where: { languageId }
    });

    if (!language) {
        return returnFormatter(false, languageDirectoryNotFoundMessage);
    }

    return returnFormatter(true, languageDirectoryDetailSuccessMessage, language);
};

export const updateLanguageDirectoryHelper = async (languageId, body, adminUser = null) => {
    const existingLanguage = await prisma.languageDirectory.findUnique({
        where: { languageId }
    });

    if (!existingLanguage) {
        return returnFormatter(false, languageDirectoryNotFoundMessage);
    }

    const payload = languageDirectoryUpdateFormatter(body);

    if (payload.name === "") {
        return returnFormatter(false, languageDirectoryNameRequiredMessage);
    }

    if (payload.key === "") {
        return returnFormatter(false, languageDirectoryKeyRequiredMessage);
    }

    if (payload.code === "") {
        return returnFormatter(false, languageDirectoryCodeRequiredMessage);
    }

    const finalIsDefault = payload.isDefault ?? existingLanguage.isDefault;
    const defaultValidation = await ensureSingleDefaultLanguage(finalIsDefault, languageId);

    if (!defaultValidation.status) {
        return defaultValidation;
    }

    if (payload.name || payload.key || payload.code) {
        const duplicateLanguage = await prisma.languageDirectory.findFirst({
            where: {
                languageId: { not: languageId },
                OR: [
                    payload.name
                        ? {
                              name: {
                                  equals: payload.name,
                                  mode: "insensitive"
                              }
                          }
                        : undefined,
                    payload.key
                        ? {
                              key: payload.key
                          }
                        : undefined,
                    payload.code
                        ? {
                              code: payload.code
                          }
                        : undefined
                ].filter(Boolean)
            }
        });

        if (duplicateLanguage) {
            return returnFormatter(false, languageDirectoryAlreadyExistsMessage);
        }
    }

    const language = await prisma.languageDirectory.update({
        where: { languageId },
        data: payload
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "SETTINGS",
        action: "UPDATE_LANGUAGE_DIRECTORY",
        entityId: language.languageId,
        oldValue: existingLanguage,
        newValue: language
    });

    return returnFormatter(true, languageDirectoryUpdateSuccessMessage, language);
};

export const deleteLanguageDirectoryHelper = async (languageId, adminUser = null) => {
    const existingLanguage = await prisma.languageDirectory.findUnique({
        where: { languageId }
    });

    if (!existingLanguage) {
        return returnFormatter(false, languageDirectoryNotFoundMessage);
    }

    await prisma.languageDirectory.delete({
        where: { languageId }
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "SETTINGS",
        action: "DELETE_LANGUAGE_DIRECTORY",
        entityId: existingLanguage.languageId,
        oldValue: existingLanguage,
        newValue: null
    });

    return returnFormatter(true, languageDirectoryDeleteSuccessMessage, {});
};

export const changeLanguageDirectoryStatusHelper = async (languageId, body, adminUser = null) => {
    const existingLanguage = await prisma.languageDirectory.findUnique({
        where: { languageId }
    });

    if (!existingLanguage) {
        return returnFormatter(false, languageDirectoryNotFoundMessage);
    }

    const payload = languageDirectoryStatusFormatter(body);

    const language = await prisma.languageDirectory.update({
        where: { languageId },
        data: payload
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "SETTINGS",
        action: "UPDATE_LANGUAGE_DIRECTORY_STATUS",
        entityId: language.languageId,
        oldValue: existingLanguage,
        newValue: language
    });

    return returnFormatter(true, languageDirectoryStatusUpdateSuccessMessage, language);
};

export const getLanguageDirectoryDropdownHelper = async () => {
    const items = await prisma.languageDirectory.findMany({
        where: {
            isActive: true
        },
        select: {
            languageId: true,
            name: true,
            key: true,
            code: true,
            nativeName: true,
            isDefault: true
        },
        orderBy: [
            { isDefault: "desc" },
            { name: "asc" }
        ]
    });

    return returnFormatter(true, languageDirectoryDropdownSuccessMessage, items);
};
