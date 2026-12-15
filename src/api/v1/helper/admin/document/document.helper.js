import { z } from "zod";
import prisma from "../../../config/db.js";

import {
    addDocumentConfigSuccessMessage,
    documentConfigFetchMessage,
    documentConfigUpdateMessage,
    documentConfigDeleteMessage,
    documentConfigStatusUpdateMessage,
    documentTypeOptionsFetchMessage,
    documentConfigNotFoundMessage,
    documentConfigAlreadyExistMessage,
    documentNameRequiredMessage,
    documentTargetTypeRequiredMessage,
    invalidDocumentTargetTypeMessage,
    invalidDocumentConfigMessage,
} from "../../../constants/adminMessage.constant.js";

import { returnFormatter } from "../../../formatters/common.formatter.js";
import { writeAdminAuditLog } from "../audit/adminAudit.helper.js";

import {
    createDocumentConfigData,
    updateDocumentConfigData,
    documentConfigResponseFormatter,
} from "../../../formatters/admin/document/document.formatter.js";

const adminDocumentTargetTypeEnum = z.enum(["DRIVER", "VEHICLE", "PASSENGER"]);

const createDocumentConfigSchema = z
    .object({
        name: z.string().trim().min(1, documentNameRequiredMessage),
        targetType: adminDocumentTargetTypeEnum,
        documentNumberRequired: z.boolean().optional(),
        frontImageRequired: z.boolean().optional(),
        backImageRequired: z.boolean().optional(),
        isEditableByEntity: z.boolean().optional(),
        isRequired: z.boolean().optional(),
        isActive: z.boolean().optional(),
        sortOrder: z.number().int().min(0).optional(),
        expiryRequired: z.boolean().optional(),
        expiryAlertBeforeDays: z.number().int().min(0).optional(),
        verificationType: z.enum(["MANUAL", "AUTO", "NONE"]).optional(),
        allowedFileTypes: z.any().optional(),
        maxFileSizeMb: z.number().int().min(1).optional(),
        key: z.string().trim().min(1).optional(),
    })
    .superRefine((data, ctx) => {
        if (data.backImageRequired && data.frontImageRequired === false) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Back image cannot be required when front image is disabled",
                path: ["backImageRequired"],
            });
        }
    });

const updateDocumentConfigSchema = z
    .object({
        name: z.string().trim().min(1, documentNameRequiredMessage).optional(),
        targetType: adminDocumentTargetTypeEnum.optional(),
        documentNumberRequired: z.boolean().optional(),
        frontImageRequired: z.boolean().optional(),
        backImageRequired: z.boolean().optional(),
        isEditableByEntity: z.boolean().optional(),
        isRequired: z.boolean().optional(),
        isActive: z.boolean().optional(),
        sortOrder: z.number().int().min(0).optional(),
        expiryRequired: z.boolean().optional(),
        expiryAlertBeforeDays: z.number().int().min(0).optional(),
        verificationType: z.enum(["MANUAL", "AUTO", "NONE"]).optional(),
        allowedFileTypes: z.any().optional(),
        maxFileSizeMb: z.number().int().min(1).optional(),
    })
    .superRefine((data, ctx) => {
        if (data.backImageRequired && data.frontImageRequired === false) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Back image cannot be required when front image is disabled",
                path: ["backImageRequired"],
            });
        }
    });

const normalizeValidationMessage = (payload) => {
    if (!payload?.name) {
        return documentNameRequiredMessage;
    }

    if (!payload?.targetType) {
        return documentTargetTypeRequiredMessage;
    }

    return invalidDocumentConfigMessage;
};

const validateTargetType = (targetType) => {
    if (!targetType) {
        return documentTargetTypeRequiredMessage;
    }

    if (!adminDocumentTargetTypeEnum.safeParse(targetType).success) {
        return invalidDocumentTargetTypeMessage;
    }

    return null;
};

const buildDocumentConfigWhere = (name, targetType, excludeId) => {
    const where = {
        name: {
            equals: name,
            mode: "insensitive",
        },
        targetType,
    };

    if (excludeId) {
        where.documentConfigId = {
            not: excludeId,
        };
    }

    return where;
};

export async function addDocumentConfig(body, adminUser = null) {
    try {
        const formattedData = createDocumentConfigData(body);
        const validation = createDocumentConfigSchema.safeParse(formattedData);

        if (!validation.success) {
            return returnFormatter(false, normalizeValidationMessage(formattedData), validation.error.issues);
        }

        const payload = validation.data;

        const existingDocument = await prisma.adminDocumentConfig.findFirst({
            where: buildDocumentConfigWhere(payload.name, payload.targetType),
        });

        if (existingDocument) {
            return returnFormatter(false, documentConfigAlreadyExistMessage);
        }

          const createdDocument = await prisma.adminDocumentConfig.create({
              data: payload,
          });

          await writeAdminAuditLog(prisma, {
              adminUser,
              module: "DOCUMENTS",
              action: "CREATE_DOCUMENT_CONFIG",
              entityId: createdDocument.documentConfigId,
              oldValue: null,
              newValue: createdDocument,
          });

        return returnFormatter(
            true,
            addDocumentConfigSuccessMessage,
            documentConfigResponseFormatter(createdDocument),
        );
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

export async function updateDocumentConfig(id, body, adminUser = null) {
    try {
        if (!id) {
            return returnFormatter(false, documentConfigNotFoundMessage);
        }

        const existingDocument = await prisma.adminDocumentConfig.findUnique({
            where: { documentConfigId: id },
        });

        if (!existingDocument) {
            return returnFormatter(false, documentConfigNotFoundMessage);
        }

        const formattedData = updateDocumentConfigData(body);
        const validation = updateDocumentConfigSchema.safeParse(formattedData);

        if (!validation.success) {
            return returnFormatter(false, invalidDocumentConfigMessage, validation.error.issues);
        }

        const payload = validation.data;

        if (Object.keys(payload).length === 0) {
            return returnFormatter(false, invalidDocumentConfigMessage);
        }

        const nextName = payload.name ?? existingDocument.name;
        const nextTargetType = payload.targetType ?? existingDocument.targetType;

        const duplicateDocument = await prisma.adminDocumentConfig.findFirst({
            where: buildDocumentConfigWhere(nextName, nextTargetType, id),
        });

        if (duplicateDocument) {
            return returnFormatter(false, documentConfigAlreadyExistMessage);
        }

        const shouldRegenerateKey =
            payload.name !== undefined || payload.targetType !== undefined;

          const updatedDocument = await prisma.adminDocumentConfig.update({
              where: { documentConfigId: id },
              data: {
                ...payload,
                ...(shouldRegenerateKey
                    ? createDocumentConfigData({
                          ...existingDocument,
                          ...payload,
                          name: nextName,
                          targetType: nextTargetType,
                          key: undefined,
                      })
                    : {}),
                ...payload,
              },
          });

          await writeAdminAuditLog(prisma, {
              adminUser,
              module: "DOCUMENTS",
              action: "UPDATE_DOCUMENT_CONFIG",
              entityId: updatedDocument.documentConfigId,
              oldValue: existingDocument,
              newValue: updatedDocument,
          });

        return returnFormatter(
            true,
            documentConfigUpdateMessage,
            documentConfigResponseFormatter(updatedDocument),
        );
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

export async function getDocumentConfig(id) {
    try {
        if (!id) {
            return returnFormatter(false, documentConfigNotFoundMessage);
        }

        const documentConfig = await prisma.adminDocumentConfig.findUnique({
            where: { documentConfigId: id },
        });

        if (!documentConfig) {
            return returnFormatter(false, documentConfigNotFoundMessage);
        }

        return returnFormatter(
            true,
            documentConfigFetchMessage,
            documentConfigResponseFormatter(documentConfig),
        );
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

export async function getAllDocumentConfigs(filters = {}) {
    try {
        const targetTypeError = validateTargetType(filters.targetType);

        if (filters.targetType && targetTypeError) {
            return returnFormatter(false, targetTypeError);
        }

        const data = await prisma.adminDocumentConfig.findMany({
            where: {
                ...(filters.targetType ? { targetType: filters.targetType } : {}),
                ...(typeof filters.isActive === "boolean" ? { isActive: filters.isActive } : {}),
            },
            orderBy: [
                {
                    sortOrder: "asc",
                },
                {
                    createdAt: "desc",
                },
            ],
        });

        return returnFormatter(
            true,
            documentConfigFetchMessage,
            data.map(documentConfigResponseFormatter),
        );
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

export async function deleteDocumentConfig(id, adminUser = null) {
    try {
        if (!id) {
            return returnFormatter(false, documentConfigNotFoundMessage);
        }

        const existingDocument = await prisma.adminDocumentConfig.findUnique({
            where: { documentConfigId: id },
        });

        if (!existingDocument) {
            return returnFormatter(false, documentConfigNotFoundMessage);
        }

          await prisma.adminDocumentConfig.delete({
              where: { documentConfigId: id },
          });

          await writeAdminAuditLog(prisma, {
              adminUser,
              module: "DOCUMENTS",
              action: "DELETE_DOCUMENT_CONFIG",
              entityId: existingDocument.documentConfigId,
              oldValue: existingDocument,
              newValue: null,
          });

        return returnFormatter(true, documentConfigDeleteMessage);
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

export async function updateDocumentConfigStatus(id, isActive, adminUser = null) {
    try {
        if (!id) {
            return returnFormatter(false, documentConfigNotFoundMessage);
        }

        if (typeof isActive !== "boolean") {
            return returnFormatter(false, invalidDocumentConfigMessage);
        }

        const existingDocument = await prisma.adminDocumentConfig.findUnique({
            where: { documentConfigId: id },
        });

        if (!existingDocument) {
            return returnFormatter(false, documentConfigNotFoundMessage);
        }

          const updatedDocument = await prisma.adminDocumentConfig.update({
              where: { documentConfigId: id },
              data: {
                  isActive,
              },
          });

          await writeAdminAuditLog(prisma, {
              adminUser,
              module: "DOCUMENTS",
              action: "UPDATE_DOCUMENT_CONFIG_STATUS",
              entityId: updatedDocument.documentConfigId,
              oldValue: existingDocument,
              newValue: updatedDocument,
          });

        return returnFormatter(
            true,
            documentConfigStatusUpdateMessage,
            documentConfigResponseFormatter(updatedDocument),
        );
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

export async function getDocumentTypeOptions() {
    try {
        const options = adminDocumentTargetTypeEnum.options
            .filter((type) => type !== "PASSENGER")
            .map((type) => ({
                label: `${type.charAt(0)}${type.slice(1).toLowerCase()} Document`,
                value: type,
            }));

        return returnFormatter(true, documentTypeOptionsFetchMessage, options);
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

