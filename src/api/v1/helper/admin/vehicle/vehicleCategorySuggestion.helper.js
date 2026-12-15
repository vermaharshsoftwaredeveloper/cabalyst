import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { writeAdminAuditLog } from "../audit/adminAudit.helper.js";
import {
    isValidVehicleType,
    isValidFuelType,
    isValidRegistrationType,
} from "../../../formatters/admin/vehicle/vehicleCategory.formatter.js";

export const getAllCategorySuggestionsHelper = async (query, adminUserId = null) => {
    try {
        const page = Math.max(Number(query?.page || 1), 1);
        const limit = Math.max(Number(query?.limit || 10), 1);
        const search = String(query?.search || "").trim();
        const status = query?.status ? String(query.status).toUpperCase() : null;
        const merchantId = query?.merchantId || null;
        const fromDate = query?.fromDate && !Number.isNaN(new Date(query.fromDate).getTime()) ? new Date(query.fromDate) : undefined;
        const toDate = query?.toDate && !Number.isNaN(new Date(query.toDate).getTime()) ? new Date(query.toDate) : undefined;

        const where = {
            ...(status ? { status } : {}),
            ...(merchantId ? { merchantId } : {}),
            ...(fromDate || toDate ? {
                createdAt: {
                    ...(fromDate ? { gte: fromDate } : {}),
                    ...(toDate ? { lte: toDate } : {}),
                }
            } : {}),
        };

        if (search) {
            where.name = {
                contains: search,
                mode: "insensitive",
            };
        }

        const [items, total] = await Promise.all([
            prisma.vehicleCategorySuggestion.findMany({
                where,
                include: {
                    merchant: {
                        select: {
                            merchantId: true,
                            code: true,
                            name: true,
                            email: true,
                            phoneNo: true,
                        },
                    },
                },
                orderBy: { createdAt: "desc" },
                skip: (page - 1) * limit,
                take: limit,
            }),
            prisma.vehicleCategorySuggestion.count({ where }),
        ]);

        if (adminUserId) {
            await writeAdminAuditLog(prisma, {
                adminUser: adminUserId,
                module: "VEHICLE_MANAGEMENT",
                action: "LIST_VEHICLE_CATEGORY_SUGGESTIONS",
                newValue: query,
                description: "Listed vehicle category suggestions from merchants"
            });
        }

        return returnFormatter(true, "Category suggestions list fetched successfully", {
            items,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit) || 1,
            },
        });
    } catch (error) {
        console.error("getAllCategorySuggestionsHelper error :", error);
        return returnFormatter(false, "Failed to fetch category suggestions", error);
    }
};

export const getCategorySuggestionDetailsHelper = async (id, adminUserId = null) => {
    try {
        const suggestion = await prisma.vehicleCategorySuggestion.findUnique({
            where: { id },
            include: {
                merchant: {
                    select: {
                        merchantId: true,
                        code: true,
                        name: true,
                        email: true,
                        phoneNo: true,
                    },
                },
            },
        });

        if (!suggestion) {
            return returnFormatter(false, "Category suggestion not found");
        }

        if (adminUserId) {
            await writeAdminAuditLog(prisma, {
                adminUser: adminUserId,
                module: "VEHICLE_MANAGEMENT",
                action: "VIEW_VEHICLE_CATEGORY_SUGGESTION_DETAILS",
                entityId: id,
                description: `Viewed details of vehicle category suggestion: "${suggestion.name}"`
            });
        }

        return returnFormatter(true, "Category suggestion details fetched successfully", suggestion);
    } catch (error) {
        console.error("getCategorySuggestionDetailsHelper error :", error);
        return returnFormatter(false, "Failed to fetch category suggestion details", error);
    }
};

export const approveCategorySuggestionHelper = async (id, adminUserId = null) => {
    try {
        const suggestion = await prisma.vehicleCategorySuggestion.findUnique({
            where: { id },
        });

        if (!suggestion) {
            return returnFormatter(false, "Category suggestion not found");
        }

        if (suggestion.status !== "PENDING") {
            return returnFormatter(false, `Suggestion cannot be approved because it is currently ${suggestion.status}`);
        }

        // Check if category name already exists in VehicleCategoryMaster (case-insensitive)
        const existingMaster = await prisma.vehicleCategoryMaster.findFirst({
            where: {
                name: {
                    equals: suggestion.name,
                    mode: "insensitive",
                },
            },
        });

        if (existingMaster) {
            return returnFormatter(false, "A vehicle category with this name already exists in master");
        }

        const result = await prisma.$transaction(async (tx) => {
            const updatedSuggestion = await tx.vehicleCategorySuggestion.update({
                where: { id },
                data: {
                    status: "APPROVED",
                    approvedBy: adminUserId,
                },
            });

            const newCategory = await tx.vehicleCategoryMaster.create({
                data: {
                    name: suggestion.name,
                    vehicleType: suggestion.vehicleType,
                    seatingCapacity: suggestion.seatingCapacity,
                    vehicleImage: suggestion.vehicleImage,
                    vehicleIcon: suggestion.vehicleIcon,
                    status: "ACTIVE",
                    isActive: true,
                    createdBy: adminUserId,
                    updatedBy: adminUserId,
                },
            });

            await writeAdminAuditLog(tx, {
                adminUser: adminUserId,
                module: "VEHICLE_MANAGEMENT",
                action: "APPROVE_VEHICLE_CATEGORY_SUGGESTION",
                entityId: id,
                oldValue: suggestion,
                newValue: updatedSuggestion,
                description: `Approved vehicle category suggestion: "${suggestion.name}"`
            });

            await writeAdminAuditLog(tx, {
                adminUser: adminUserId,
                module: "VEHICLE_MANAGEMENT",
                action: "CREATE_VEHICLE_CATEGORY",
                entityId: newCategory.id,
                oldValue: null,
                newValue: newCategory,
                description: `Created vehicle category: "${newCategory.name}"`
            });

            return { updatedSuggestion, newCategory };
        });

        return returnFormatter(true, "Category suggestion approved and vehicle category created successfully", result);
    } catch (error) {
        console.error("approveCategorySuggestionHelper error :", error);
        return returnFormatter(false, "Failed to approve category suggestion", error);
    }
};

export const rejectCategorySuggestionHelper = async (id, body, adminUserId = null) => {
    try {
        const reason = body?.reason?.trim();
        if (!reason) {
            return returnFormatter(false, "Rejection reason is required");
        }

        const suggestion = await prisma.vehicleCategorySuggestion.findUnique({
            where: { id },
        });

        if (!suggestion) {
            return returnFormatter(false, "Category suggestion not found");
        }

        if (suggestion.status !== "PENDING") {
            return returnFormatter(false, `Suggestion cannot be rejected because it is currently ${suggestion.status}`);
        }

        const updatedSuggestion = await prisma.$transaction(async (tx) => {
            const updated = await tx.vehicleCategorySuggestion.update({
                where: { id },
                data: {
                    status: "REJECTED",
                    rejectionReason: reason,
                    rejectedBy: adminUserId,
                },
            });

            await writeAdminAuditLog(tx, {
                adminUser: adminUserId,
                module: "VEHICLE_MANAGEMENT",
                action: "REJECT_VEHICLE_CATEGORY_SUGGESTION",
                entityId: id,
                oldValue: suggestion,
                newValue: updated,
                description: `Rejected vehicle category suggestion: "${suggestion.name}" (Reason: ${reason})`
            });

            return updated;
        });

        return returnFormatter(true, "Category suggestion rejected successfully", updatedSuggestion);
    } catch (error) {
        console.error("rejectCategorySuggestionHelper error :", error);
        return returnFormatter(false, "Failed to reject category suggestion", error);
    }
};

export const updateCategorySuggestionHelper = async (id, body, adminUserId = null) => {
    try {
        const suggestion = await prisma.vehicleCategorySuggestion.findUnique({
            where: { id },
        });

        if (!suggestion) {
            return returnFormatter(false, "Category suggestion not found");
        }

        if (suggestion.status !== "PENDING") {
            return returnFormatter(false, `Only pending suggestions can be edited. Current status is ${suggestion.status}`);
        }

        const data = {};

        if (body?.name !== undefined) {
            const name = body.name?.trim();
            if (!name) {
                return returnFormatter(false, "Category name cannot be empty");
            }

            if (name.toLowerCase() !== suggestion.name.toLowerCase()) {
                const existingMaster = await prisma.vehicleCategoryMaster.findFirst({
                    where: {
                        name: { equals: name, mode: "insensitive" },
                    },
                });

                if (existingMaster) {
                    return returnFormatter(false, "Vehicle category already exists in master");
                }
            }
            data.name = name;
        }

        if (body?.vehicleType !== undefined) {
            if (!isValidVehicleType(body.vehicleType)) {
                return returnFormatter(false, "Invalid vehicle type");
            }
            data.vehicleType = body.vehicleType;
        }

        if (body?.seatingCapacity !== undefined) {
            data.seatingCapacity = body.seatingCapacity ? Number(body.seatingCapacity) : null;
        }

        if (body?.description !== undefined) {
            data.description = body.description?.trim() || null;
        }

        if (body?.vehicleImage !== undefined) {
            data.vehicleImage = body.vehicleImage ? String(body.vehicleImage).trim() : null;
        }

        if (body?.vehicleIcon !== undefined) {
            data.vehicleIcon = body.vehicleIcon ? String(body.vehicleIcon).trim() : null;
        }

        const updatedSuggestion = await prisma.$transaction(async (tx) => {
            const updated = await tx.vehicleCategorySuggestion.update({
                where: { id },
                data,
            });

            await writeAdminAuditLog(tx, {
                adminUser: adminUserId,
                module: "VEHICLE_MANAGEMENT",
                action: "UPDATE_VEHICLE_CATEGORY_SUGGESTION",
                entityId: id,
                oldValue: suggestion,
                newValue: updated,
                description: `Updated vehicle category suggestion: "${updated.name}"`
            });

            return updated;
        });

        return returnFormatter(true, "Category suggestion updated successfully", updatedSuggestion);
    } catch (error) {
        console.error("updateCategorySuggestionHelper error :", error);
        return returnFormatter(false, "Failed to update category suggestion", error);
    }
};
