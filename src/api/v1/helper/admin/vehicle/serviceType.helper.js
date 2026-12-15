

import prisma from "../../../config/db.js";
import {
    serviceTypeCreateFormatter,
    serviceTypeUpdateFormatter,
    serviceTypeStatusFormatter,
    serviceTypeListFormatter,
    isValidServiceTypeCode
} from "../../../formatters/admin/vehicle/serviceType.formatter.js";

import { returnFormatter } from "../../../formatters/common.formatter.js";
import { writeAdminAuditLog } from "../audit/adminAudit.helper.js";
import {
    addServiceTypeSuccessMessage,
    serviceTypeListSuccessMessage,
    serviceTypeDetailSuccessMessage,
    serviceTypeUpdateSuccessMessage,
    serviceTypeDeleteSuccessMessage,
    serviceTypeStatusUpdateSuccessMessage,
    serviceTypeDropdownSuccessMessage,
    serviceTypeAlreadyExistsMessage,
    serviceTypeNotFoundMessage,
    serviceTypeNameRequiredMessage,
    serviceTypeCodeRequiredMessage,
    invalidServiceTypeCodeMessage
} from "../../../constants/adminMessage.constant.js";

export const createServiceTypeHelper = async (body, userId = null) => {
    const payload = serviceTypeCreateFormatter(body);

    if (!payload.name) {
        return returnFormatter(false, serviceTypeNameRequiredMessage);
    }

    if (!payload.code) {
        return returnFormatter(false, serviceTypeCodeRequiredMessage);
    }

    if (!isValidServiceTypeCode(payload.code)) {
        return returnFormatter(false, invalidServiceTypeCodeMessage);
    }

    const existingServiceType = await prisma.serviceTypeMaster.findFirst({
        where: {
            OR: [
                {
                    name: {
                        equals: payload.name,
                        mode: "insensitive"
                    }
                },
                {
                    code: payload.code
                }
            ]
        }
    });

    if (existingServiceType) {
        return returnFormatter(false, serviceTypeAlreadyExistsMessage);
    }

    const serviceType = await prisma.serviceTypeMaster.create({
        data: payload
    });

    await writeAdminAuditLog(prisma, {
        adminUser: userId,
        module: "VEHICLES",
        action: "CREATE_SERVICE_TYPE",
        entityId: serviceType.id,
        oldValue: null,
        newValue: serviceType
    });

    return returnFormatter(true, addServiceTypeSuccessMessage, serviceType);
};

export const getAllServiceTypesHelper = async (query) => {
    const payload = serviceTypeListFormatter(query);
    const skip = (payload.page - 1) * payload.limit;

    const where = {};

    if (payload.search) {
        where.name = {
            contains: payload.search,
            mode: "insensitive"
        };
    }

    if (payload.code) {
        where.code = payload.code;
    }

    if (payload.isActive !== undefined && payload.isActive !== "") {
        where.isActive = payload.isActive === "true";
    }

    const [items, total] = await Promise.all([
        prisma.serviceTypeMaster.findMany({
            where,
            skip,
            take: payload.limit,
            orderBy: [
                { sortOrder: "asc" },
                { createdAt: "desc" }
            ]
        }),
        prisma.serviceTypeMaster.count({ where })
    ]);

    return returnFormatter(true, serviceTypeListSuccessMessage, {
        items,
        pagination: {
            page: payload.page,
            limit: payload.limit,
            total,
            totalPages: Math.ceil(total / payload.limit)
        }
    });
};

export const getServiceTypeDetailsHelper = async (id) => {
    const serviceType = await prisma.serviceTypeMaster.findUnique({
        where: { id }
    });

    if (!serviceType) {
        return returnFormatter(false, serviceTypeNotFoundMessage);
    }

    return returnFormatter(true, serviceTypeDetailSuccessMessage, serviceType);
};

export const updateServiceTypeHelper = async (id, body, userId = null) => {
    const existingServiceType = await prisma.serviceTypeMaster.findUnique({
        where: { id }
    });

    if (!existingServiceType) {
        return returnFormatter(false, serviceTypeNotFoundMessage);
    }

    const payload = serviceTypeUpdateFormatter(body);

    if (payload.name === "") {
        return returnFormatter(false, serviceTypeNameRequiredMessage);
    }

    if (payload.code === "") {
        return returnFormatter(false, serviceTypeCodeRequiredMessage);
    }

    if (payload.code && !isValidServiceTypeCode(payload.code)) {
        return returnFormatter(false, invalidServiceTypeCodeMessage);
    }

    if (payload.name || payload.code) {
        const duplicateServiceType = await prisma.serviceTypeMaster.findFirst({
            where: {
                id: { not: id },
                OR: [
                    payload.name
                        ? {
                              name: {
                                  equals: payload.name,
                                  mode: "insensitive"
                              }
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

        if (duplicateServiceType) {
            return returnFormatter(false, serviceTypeAlreadyExistsMessage);
        }
    }

    const updatedServiceType = await prisma.serviceTypeMaster.update({
        where: { id },
        data: payload
    });

    await writeAdminAuditLog(prisma, {
        adminUser: userId,
        module: "VEHICLES",
        action: "UPDATE_SERVICE_TYPE",
        entityId: updatedServiceType.id,
        oldValue: existingServiceType,
        newValue: updatedServiceType
    });

    return returnFormatter(true, serviceTypeUpdateSuccessMessage, updatedServiceType);
};

export const deleteServiceTypeHelper = async (id, userId = null) => {
    const existingServiceType = await prisma.serviceTypeMaster.findUnique({
        where: { id }
    });

    if (!existingServiceType) {
        return returnFormatter(false, serviceTypeNotFoundMessage);
    }

    await prisma.serviceTypeMaster.delete({
        where: { id }
    });

    await writeAdminAuditLog(prisma, {
        adminUser: userId,
        module: "VEHICLES",
        action: "DELETE_SERVICE_TYPE",
        entityId: existingServiceType.id,
        oldValue: existingServiceType,
        newValue: null
    });

    return returnFormatter(true, serviceTypeDeleteSuccessMessage, {});
};

export const changeServiceTypeStatusHelper = async (id, body, userId = null) => {
    const existingServiceType = await prisma.serviceTypeMaster.findUnique({
        where: { id }
    });

    if (!existingServiceType) {
        return returnFormatter(false, serviceTypeNotFoundMessage);
    }

    const payload = serviceTypeStatusFormatter(body);

    const updatedServiceType = await prisma.serviceTypeMaster.update({
        where: { id },
        data: payload
    });

    await writeAdminAuditLog(prisma, {
        adminUser: userId,
        module: "VEHICLES",
        action: "UPDATE_SERVICE_TYPE_STATUS",
        entityId: updatedServiceType.id,
        oldValue: existingServiceType,
        newValue: updatedServiceType
    });

    return returnFormatter(true, serviceTypeStatusUpdateSuccessMessage, updatedServiceType);
};

export const getServiceTypeDropdownHelper = async () => {
    const items = await prisma.serviceTypeMaster.findMany({
        where: {
            isActive: true
        },
        select: {
            id: true,
            name: true,
            code: true
        },
        orderBy: [
            { sortOrder: "asc" },
            { name: "asc" }
        ]
    });

    return returnFormatter(true, serviceTypeDropdownSuccessMessage, items);
};

