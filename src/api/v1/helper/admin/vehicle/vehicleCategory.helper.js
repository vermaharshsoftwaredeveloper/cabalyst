

import prisma from "../../../config/db.js";
import {
    vehicleCategoryCreateFormatter,
    vehicleCategoryUpdateFormatter,
    vehicleCategoryStatusFormatter,
    vehicleCategoryListFormatter,
    isValidVehicleType,
    isValidFuelType,
    isValidRegistrationType,
    isValidRecordStatus
} from "../../../formatters/admin/vehicle/vehicleCategory.formatter.js";

import { returnFormatter } from "../../../formatters/common.formatter.js";
import { writeAdminAuditLog } from "../audit/adminAudit.helper.js";

import {
    addVehicleCategorySuccessMessage,
    vehicleCategoryAlreadyExistsMessage,
    vehicleCategoryListSuccessMessage,
    vehicleCategoryDetailSuccessMessage,
    vehicleCategoryUpdateSuccessMessage,
    vehicleCategoryDeleteSuccessMessage,
    vehicleCategoryStatusUpdateSuccessMessage,
    vehicleCategoryDropdownSuccessMessage,
    vehicleCategoryNotFoundMessage,
    vehicleCategoryNameRequiredMessage,
    vehicleTypeRequiredMessage,
    invalidVehicleTypeMessage,
    invalidFuelTypeMessage,
    invalidRegistrationTypeMessage,
    invalidStatusMessage
} from "../../../constants/adminMessage.constant.js";

export const createVehicleCategoryHelper = async (body, userId = null) => {
    const payload = vehicleCategoryCreateFormatter(body, userId);

    if (!payload.name) {
        return returnFormatter(false, vehicleCategoryNameRequiredMessage);
    }

    if (!payload.vehicleType) {
        return returnFormatter(false, vehicleTypeRequiredMessage);
    }

    if (!isValidVehicleType(payload.vehicleType)) {
        return returnFormatter(false, invalidVehicleTypeMessage);
    }

    if (!isValidRecordStatus(payload.status)) {
        return returnFormatter(false, invalidStatusMessage);
    }

    const existingVehicleCategory = await prisma.vehicleCategoryMaster.findFirst({
        where: {
            merchantId: null,
            name: {
                equals: payload.name,
                mode: "insensitive"
            }
        }
    });

    if (existingVehicleCategory) {
        return returnFormatter(false, vehicleCategoryAlreadyExistsMessage);
    }

    const vehicleCategory = await prisma.vehicleCategoryMaster.create({
        data: payload
    });

    await writeAdminAuditLog(prisma, {
        adminUser: userId,
        module: "VEHICLE_MANAGEMENT",
        action: "CREATE_VEHICLE_CATEGORY",
        entityId: vehicleCategory.id,
        oldValue: null,
        newValue: vehicleCategory,
        description: `Created vehicle category: "${vehicleCategory.name}"`
    });

    return returnFormatter(true, addVehicleCategorySuccessMessage, vehicleCategory);
};

export const getAllVehicleCategoriesHelper = async (query, userId = null, merchantId = null, user = null) => {
    const payload = vehicleCategoryListFormatter(query);
    const skip = (payload.page - 1) * payload.limit;

    let effectiveMerchantId = merchantId || user?.merchantId || user?.driverProfile?.merchantId || null;
    if (!effectiveMerchantId && user?.userRole === 'DRIVER' && (userId || user?.uid)) {
        const dp = await prisma.driverProfile.findUnique({
            where: { driverId: userId || user?.uid },
            select: { merchantId: true },
        }).catch(() => null);
        effectiveMerchantId = dp?.merchantId || null;
    }

    const isDriverOrMerchantScoped = Boolean(effectiveMerchantId || user?.userRole === 'DRIVER');

    const where = {};

    if (payload.search) {
        where.name = {
            contains: payload.search,
            mode: "insensitive"
        };
    }

    if (payload.vehicleType) {
        where.vehicleType = payload.vehicleType;
    }

    if (payload.fromDate || payload.toDate) {
        where.createdAt = {
            ...(payload.fromDate ? { gte: payload.fromDate } : {}),
            ...(payload.toDate ? { lte: payload.toDate } : {})
        };
    }

    if (isDriverOrMerchantScoped && effectiveMerchantId) {
        // Driver / merchant-scoped caller:
        // Must show ONLY active categories that this merchant has active!
        where.isActive = true;
        where.status = "ACTIVE";

        // Check if merchant has active categories
        const merchantCategoryCount = await prisma.vehicleCategoryMaster.count({
            where: {
                merchantId: effectiveMerchantId,
                isActive: true,
                status: "ACTIVE",
            },
        });

        if (merchantCategoryCount > 0) {
            // Strictly show only merchant's active categories
            where.merchantId = effectiveMerchantId;
        } else {
            // Fallback to active global template categories if merchant has not configured any categories
            where.merchantId = null;
        }
    } else {
        // Admin caller: respect query filters
        if (payload.status) {
            const upperStatus = String(payload.status).toUpperCase();
            if (isValidRecordStatus(upperStatus)) {
                where.status = upperStatus;
            }
        }

        if (payload.isActive !== undefined && payload.isActive !== "") {
            where.isActive = payload.isActive === "true";
        }

        if (query?.merchantId !== undefined) {
            where.merchantId = query.merchantId === "null" || query.merchantId === "" ? null : query.merchantId;
        }
    }

    const rawItems = await prisma.vehicleCategoryMaster.findMany({
        where,
        orderBy: [{ name: "asc" }, { createdAt: "desc" }]
    });

    // Deduplicate by name (case-insensitive) prioritizing merchant category
    const uniqueItems = [];
    const seenNames = new Set();
    for (const item of rawItems) {
        const lowerName = String(item.name || "").trim().toLowerCase();
        if (!seenNames.has(lowerName)) {
            seenNames.add(lowerName);
            uniqueItems.push(item);
        }
    }

    const total = uniqueItems.length;
    const paginatedItems = uniqueItems.slice(skip, skip + payload.limit);

    if (userId && !isDriverOrMerchantScoped) {
        await writeAdminAuditLog(prisma, {
            adminUser: userId,
            module: "VEHICLE_MANAGEMENT",
            action: "LIST_VEHICLE_CATEGORIES",
            newValue: query,
            description: "Listed vehicle categories"
        });
    }

    return returnFormatter(true, vehicleCategoryListSuccessMessage, {
        items: paginatedItems,
        pagination: {
            page: payload.page,
            limit: payload.limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / payload.limit))
        }
    });
};

export const getVehicleCategoryDetailsHelper = async (id, userId = null) => {
    const vehicleCategory = await prisma.vehicleCategoryMaster.findUnique({
        where: { id }
    });

    if (!vehicleCategory) {
        return returnFormatter(false, vehicleCategoryNotFoundMessage);
    }

    if (userId) {
        await writeAdminAuditLog(prisma, {
            adminUser: userId,
            module: "VEHICLE_MANAGEMENT",
            action: "VIEW_VEHICLE_CATEGORY_DETAILS",
            entityId: id,
            description: `Viewed details of vehicle category: "${vehicleCategory.name}"`
        });
    }

    return returnFormatter(true, vehicleCategoryDetailSuccessMessage, vehicleCategory);
};

export const updateVehicleCategoryHelper = async (id, body, userId = null) => {
    const existingVehicleCategory = await prisma.vehicleCategoryMaster.findUnique({
        where: { id }
    });

    if (!existingVehicleCategory) {
        return returnFormatter(false, vehicleCategoryNotFoundMessage);
    }

    const payload = vehicleCategoryUpdateFormatter(body, userId);

    if (payload.name === "") {
        return returnFormatter(false, vehicleCategoryNameRequiredMessage);
    }

    if (payload.vehicleType && !isValidVehicleType(payload.vehicleType)) {
        return returnFormatter(false, invalidVehicleTypeMessage);
    }

    if (payload.status && !isValidRecordStatus(payload.status)) {
        return returnFormatter(false, invalidStatusMessage);
    }

    if (payload.name) {
        const duplicateVehicleCategory = await prisma.vehicleCategoryMaster.findFirst({
            where: {
                id: { not: id },
                merchantId: existingVehicleCategory.merchantId,
                name: {
                    equals: payload.name,
                    mode: "insensitive"
                }
            }
        });

        if (duplicateVehicleCategory) {
            return returnFormatter(false, vehicleCategoryAlreadyExistsMessage);
        }
    }

    const updatedVehicleCategory = await prisma.vehicleCategoryMaster.update({
        where: { id },
        data: payload
    });

    await writeAdminAuditLog(prisma, {
        adminUser: userId,
        module: "VEHICLE_MANAGEMENT",
        action: "UPDATE_VEHICLE_CATEGORY",
        entityId: updatedVehicleCategory.id,
        oldValue: existingVehicleCategory,
        newValue: updatedVehicleCategory,
        description: `Updated details for vehicle category: "${updatedVehicleCategory.name}"`
    });

    return returnFormatter(true, vehicleCategoryUpdateSuccessMessage, updatedVehicleCategory);
};

export const deleteVehicleCategoryHelper = async (id, userId = null) => {
    try {
        const existingVehicleCategory = await prisma.vehicleCategoryMaster.findUnique({
            where: { id }
        });

        if (!existingVehicleCategory) {
            return returnFormatter(false, vehicleCategoryNotFoundMessage);
        }

        await prisma.vehicleCategoryMaster.delete({
            where: { id }
        });

        await writeAdminAuditLog(prisma, {
            adminUser: userId,
            module: "VEHICLE_MANAGEMENT",
            action: "DELETE_VEHICLE_CATEGORY",
            entityId: existingVehicleCategory.id,
            oldValue: existingVehicleCategory,
            newValue: null,
            description: `Deleted vehicle category: "${existingVehicleCategory.name}"`
        });

        return returnFormatter(true, vehicleCategoryDeleteSuccessMessage, {});
    } catch (error) {
        if (error.code === 'P2003') {
            return returnFormatter(false, "Cannot delete vehicle category because it is actively referenced by pricing rules or driver vehicles.");
        }
        console.error('deleteVehicleCategoryHelper error :', error);
        throw error;
    }
};

export const changeVehicleCategoryStatusHelper = async (id, body, userId = null) => {
    const existingVehicleCategory = await prisma.vehicleCategoryMaster.findUnique({
        where: { id }
    });

    if (!existingVehicleCategory) {
        return returnFormatter(false, vehicleCategoryNotFoundMessage);
    }

    const payload = vehicleCategoryStatusFormatter(body, userId);

    if (payload.status && !isValidRecordStatus(payload.status)) {
        return returnFormatter(false, invalidStatusMessage);
    }

    const updatedVehicleCategory = await prisma.vehicleCategoryMaster.update({
        where: { id },
        data: payload
    });

    await writeAdminAuditLog(prisma, {
        adminUser: userId,
        module: "VEHICLE_MANAGEMENT",
        action: "UPDATE_VEHICLE_CATEGORY_STATUS",
        entityId: updatedVehicleCategory.id,
        oldValue: existingVehicleCategory,
        newValue: updatedVehicleCategory,
        description: `Changed status of vehicle category "${updatedVehicleCategory.name}" to ${payload.status}`
    });

    return returnFormatter(true, vehicleCategoryStatusUpdateSuccessMessage, updatedVehicleCategory);
};

export const getVehicleCategoryDropdownHelper = async (userId = null, merchantId = null, user = null) => {
    let effectiveMerchantId = merchantId || user?.merchantId || user?.driverProfile?.merchantId || null;
    if (!effectiveMerchantId && user?.userRole === 'DRIVER' && (userId || user?.uid)) {
        const dp = await prisma.driverProfile.findUnique({
            where: { driverId: userId || user?.uid },
            select: { merchantId: true },
        }).catch(() => null);
        effectiveMerchantId = dp?.merchantId || null;
    }

    const where = {
        isActive: true,
        status: "ACTIVE",
    };

    if (effectiveMerchantId) {
        const merchantCount = await prisma.vehicleCategoryMaster.count({
            where: {
                merchantId: effectiveMerchantId,
                isActive: true,
                status: "ACTIVE",
            },
        });

        if (merchantCount > 0) {
            where.merchantId = effectiveMerchantId;
        } else {
            where.merchantId = null;
        }
    }

    const rawItems = await prisma.vehicleCategoryMaster.findMany({
        where,
        select: {
            id: true,
            name: true,
            vehicleType: true,
            vehicleImage: true,
            vehicleIcon: true,
            seatingCapacity: true,
        },
        orderBy: {
            name: "asc",
        },
    });

    const uniqueItems = [];
    const seenNames = new Set();
    for (const item of rawItems) {
        const lowerName = String(item.name || "").trim().toLowerCase();
        if (!seenNames.has(lowerName)) {
            seenNames.add(lowerName);
            uniqueItems.push(item);
        }
    }

    if (userId && !effectiveMerchantId) {
        await writeAdminAuditLog(prisma, {
            adminUser: userId,
            module: "VEHICLE_MANAGEMENT",
            action: "VIEW_VEHICLE_CATEGORY_DROPDOWN",
            description: "Fetched vehicle category dropdown list"
        });
    }

    return returnFormatter(true, vehicleCategoryDropdownSuccessMessage, uniqueItems);
};

export const getVehicleCategoriesByVehicleTypeHelper = async (vehicleType, userId = null, merchantId = null, user = null) => {
    if (!isValidVehicleType(vehicleType)) {
        return returnFormatter(false, invalidVehicleTypeMessage);
    }

    let effectiveMerchantId = merchantId || user?.merchantId || user?.driverProfile?.merchantId || null;
    if (!effectiveMerchantId && user?.userRole === 'DRIVER' && (userId || user?.uid)) {
        const dp = await prisma.driverProfile.findUnique({
            where: { driverId: userId || user?.uid },
            select: { merchantId: true },
        }).catch(() => null);
        effectiveMerchantId = dp?.merchantId || null;
    }

    const where = {
        vehicleType,
        isActive: true,
        status: "ACTIVE",
    };

    if (effectiveMerchantId) {
        const merchantCount = await prisma.vehicleCategoryMaster.count({
            where: {
                vehicleType,
                merchantId: effectiveMerchantId,
                isActive: true,
                status: "ACTIVE",
            },
        });

        if (merchantCount > 0) {
            where.merchantId = effectiveMerchantId;
        } else {
            where.merchantId = null;
        }
    }

    const rawItems = await prisma.vehicleCategoryMaster.findMany({
        where,
        orderBy: {
            createdAt: "desc",
        },
    });

    const uniqueItems = [];
    const seenNames = new Set();
    for (const item of rawItems) {
        const lowerName = String(item.name || "").trim().toLowerCase();
        if (!seenNames.has(lowerName)) {
            seenNames.add(lowerName);
            uniqueItems.push(item);
        }
    }

    if (userId && !effectiveMerchantId) {
        await writeAdminAuditLog(prisma, {
            adminUser: userId,
            module: "VEHICLE_MANAGEMENT",
            action: "LIST_VEHICLE_CATEGORIES_BY_TYPE",
            newValue: { vehicleType },
            description: `Filtered vehicle categories by type: "${vehicleType}"`
        });
    }

    return returnFormatter(true, vehicleCategoryListSuccessMessage, uniqueItems);
};



