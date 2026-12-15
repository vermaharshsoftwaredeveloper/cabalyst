

import { z } from "zod";
import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { validateDriverContext } from "../common/driverContext.helper.js";
import { getDriverVehicleDocumentState } from "../../common/document/driverVehicleDocumentRules.helper.js";
import { getMerchantDocumentState } from "../../common/document/merchantDocumentRules.helper.js";

import {
    createDriverVehicleFormatter,
    updateDriverVehicleFormatter,
    driverVehicleIncludeFormatter,
    getDriverVehicleByIdFormatter,
    getAllDriverVehiclesFormatter,
    getDriverVehiclesByApprovalStatusFormatter,
    getMyActiveDriverVehicleFormatter,
} from "../../../formatters/driver/vehicle/driverVehicle.formatter.js";

import {
    driverVehicleCreatedSuccessMessage,
    driverVehicleFetchedSuccessMessage,
    allDriverVehiclesFetchedSuccessMessage,
    driverVehicleUpdatedSuccessMessage,
    driverVehicleDeletedSuccessMessage,
    driverVehicleSetDefaultSuccessMessage,
    driverVehicleSetActiveSuccessMessage,
    approvedDriverVehiclesFetchedSuccessMessage,
    pendingDriverVehiclesFetchedSuccessMessage,
    activeDriverVehicleFetchedSuccessMessage,
    driverVehicleIdRequiredMessage,
    vehicleCategoryIdRequiredMessage,
    vehicleNumberRequiredMessage,
    manufacturingYearRequiredMessage,
    invalidManufacturingYearMessage,
    vehicleCategoryNotFoundMessage,
    inactiveVehicleCategoryMessage,
    vehicleNumberAlreadyExistsMessage,
    driverVehicleNotFoundMessage,
    adsNotAllowedForCategoryMessage,
    minimumAllowedYearValidationMessage,
    noDriverVehicleUpdateDataMessage,
    cannotActivateUnapprovedVehicleMessage,
    cannotActivateIneligibleVehicleMessage,
    cannotActivateVehicleDocumentsPendingMessage,
    noActiveDriverVehicleFoundMessage,
} from "../../../constants/driverMessage.constant.js";

const attachVehicleDocumentState = async (vehicle) => {
    if (!vehicle) return vehicle;

    let merchantId = vehicle.vehicleCategory?.merchantId || null;
    if (!merchantId && vehicle.driverId) {
        const driverUser = await prisma.user.findFirst({
            where: { uid: vehicle.driverId },
            select: { merchantId: true },
        }).catch(() => null);
        merchantId = driverUser?.merchantId || null;
    }

    let state = null;
    if (merchantId) {
        state = await getMerchantDocumentState({
            merchantId,
            ownerId: vehicle.driverVehicleId,
            targetType: "VEHICLE",
            filters: {
                vehicleCategoryId: vehicle.vehicleCategoryId,
            },
        });
    }

    if (!state || !state.items || state.items.length === 0) {
        state = await getDriverVehicleDocumentState(vehicle.driverVehicleId);
    }

    return {
        ...vehicle,
        documentSummary: state.summary,
        complianceDocuments: state.items,
    };
};

const attachVehicleDocumentStateList = async (vehicles) =>
    Promise.all((vehicles || []).map((vehicle) => attachVehicleDocumentState(vehicle)));

const currentYear = new Date().getFullYear();

const createDriverVehicleSchema = z.object({
    driverId: z.string().min(1),
    vehicleCategoryId: z.string().min(1),
    brandName: z.string().optional(),
    modelName: z.string().optional(),
    vehicleNumber: z.string().min(1),
    manufacturingYear: z.number().int().min(1900).max(currentYear),
    color: z.string().optional(),
    isDefault: z.boolean().optional(),
    isAdsEnabled: z.boolean().optional(),
});

const updateDriverVehicleSchema = z.object({
    vehicleCategoryId: z.string().optional(),
    brandName: z.string().optional(),
    modelName: z.string().optional(),
    vehicleNumber: z.string().optional(),
    manufacturingYear: z.number().int().min(1900).max(currentYear).optional(),
    color: z.string().optional(),
    isAdsEnabled: z.boolean().optional(),
});

const getVehicleCategoryOrFail = async (vehicleCategoryId) => {
    const vehicleCategory = await prisma.vehicleCategoryMaster.findUnique({
        where: { id: vehicleCategoryId },
    });

    if (!vehicleCategory) {
        return { error: vehicleCategoryNotFoundMessage };
    }

    if (!vehicleCategory.isActive || vehicleCategory.status !== "ACTIVE") {
        return { error: inactiveVehicleCategoryMessage };
    }

    return { vehicleCategory };
};

const validateCategoryBusinessRules = async ({
    vehicleCategory,
    manufacturingYear,
    isAdsEnabled,
    merchantId = null,
}) => {
    const effectiveMerchantId = merchantId || vehicleCategory?.merchantId || null;

    if (effectiveMerchantId && manufacturingYear !== undefined && manufacturingYear !== null) {
        const setting = await prisma.merchantSetting.findUnique({
            where: { merchantId: effectiveMerchantId },
            select: { minAllowedYear: true },
        });

        if (setting?.minAllowedYear && Number(manufacturingYear) < Number(setting.minAllowedYear)) {
            return {
                message: minimumAllowedYearValidationMessage,
                data: {
                    minAllowedYear: Number(setting.minAllowedYear),
                    manufacturingYear: Number(manufacturingYear),
                },
            };
        }
    }

    return null;
};

export const createDriverVehicleHelper = async (body) => {
    try {
        const validation = createDriverVehicleSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, "Validation failed.", validation.error.issues);
        }

        const payload = validation.data;

        const driverValidation = await validateDriverContext(payload.driverId);
        if (!driverValidation.status) {
            return driverValidation;
        }

        if (!payload.vehicleCategoryId) {
            return returnFormatter(false, vehicleCategoryIdRequiredMessage, null);
        }

        if (!payload.vehicleNumber) {
            return returnFormatter(false, vehicleNumberRequiredMessage, null);
        }

        if (!payload.manufacturingYear) {
            return returnFormatter(false, manufacturingYearRequiredMessage, null);
        }

        const { vehicleCategory, error } = await getVehicleCategoryOrFail(payload.vehicleCategoryId);
        if (error) {
            return returnFormatter(false, error, null);
        }

        const businessError = await validateCategoryBusinessRules({
            vehicleCategory,
            manufacturingYear: payload.manufacturingYear,
            isAdsEnabled: payload.isAdsEnabled ?? false,
            merchantId: driverValidation.data?.user?.merchantId || body?.merchantId || null,
        });

        if (businessError) {
            return returnFormatter(false, businessError.message, businessError.data);
        }

        const existingDriverVehicle = await prisma.driverVehicle.findFirst({
            where: {
                driverId: payload.driverId,
            },
        });

        if (existingDriverVehicle) {
            return returnFormatter(
                false,
                "Driver can add only one vehicle. You already have a vehicle registered.",
                null
            );
        }

        const existingVehicle = await prisma.driverVehicle.findFirst({
            where: {
                vehicleNumber: payload.vehicleNumber.trim().toUpperCase(),
            },
        });

        if (existingVehicle) {
            return returnFormatter(false, vehicleNumberAlreadyExistsMessage, null);
        }

        const vehicleData = createDriverVehicleFormatter(payload);

        const createdVehicle = await prisma.$transaction(async (tx) => {
            if (vehicleData.isDefault) {
                await tx.driverVehicle.updateMany({
                    where: {
                        driverId: payload.driverId,
                        isDefault: true,
                    },
                    data: {
                        isDefault: false,
                    },
                });
            }

            const vehicle = await tx.driverVehicle.create({
                data: vehicleData,
                include: driverVehicleIncludeFormatter(),
            });

            // Automatically bridge to vehicle table and link vehicle to driver profile
            const syncedVehicle = await ensureVehicleRecordForDriverVehicle(vehicle, driverValidation.data?.user?.merchantId || null, tx);
            if (syncedVehicle?.vehicleId) {
                await tx.driverProfile.update({
                    where: { driverId: payload.driverId },
                    data: {
                        vehicleId: syncedVehicle.vehicleId,
                    },
                });
            }

            await tx.driverVehicleApprovalLog.create({
                data: {
                    driverVehicleId: vehicle.driverVehicleId,
                    actionBy: payload.driverId,
                    actionType: "APPROVED",
                    newStatus: "APPROVED",
                    remarks: "Vehicle auto-approved and linked upon registration.",
                },
            });

            return vehicle;
        }, {
            maxWait: 15000,
            timeout: 30000,
        });

        return returnFormatter(true, driverVehicleCreatedSuccessMessage, createdVehicle);
    } catch (error) {
        console.error("createDriverVehicleHelper error :", error);
        return returnFormatter(false, error.message, error);
    }
};

export const syncAssignedFleetVehicleToDriverVehicle = async (driverId) => {
    try {
        if (!driverId) return null;

        const driverProfile = await prisma.driverProfile.findUnique({
            where: { driverId },
            include: {
                vehicle: {
                    include: {
                        vehicleCategory: true,
                    },
                },
            },
        });

        if (!driverProfile?.vehicle) {
            return null;
        }

        const assignedVeh = driverProfile.vehicle;
        const plateNo = (assignedVeh.vehiclePlateNo || "").trim().toUpperCase();
        if (!plateNo) return null;

        const regDate = assignedVeh.vehicleRegistrationDate;
        const manufacturingYear = regDate ? new Date(regDate).getFullYear() : new Date().getFullYear();

        let resolvedCategoryId = assignedVeh.vehicleCategoryId;
        if (!resolvedCategoryId && assignedVeh.vehicleCategory?.id) {
            resolvedCategoryId = assignedVeh.vehicleCategory.id;
        }

        if (resolvedCategoryId) {
            const masterCat = await prisma.vehicleCategoryMaster.findUnique({
                where: { id: resolvedCategoryId },
            }).catch(() => null);
            if (!masterCat && assignedVeh.vehicleCategory?.name) {
                const matchedMasterCat = await prisma.vehicleCategoryMaster.findFirst({
                    where: {
                        name: { equals: assignedVeh.vehicleCategory.name, mode: "insensitive" },
                    },
                }).catch(() => null);
                if (matchedMasterCat) {
                    resolvedCategoryId = matchedMasterCat.id;
                }
            }
        }

        if (!resolvedCategoryId) {
            const fallbackCat = await prisma.vehicleCategoryMaster.findFirst({
                where: { isActive: true },
            }).catch(() => null);
            resolvedCategoryId = fallbackCat?.id;
        }

        if (!resolvedCategoryId) {
            return null;
        }

        const existingDV = await prisma.driverVehicle.findFirst({
            where: {
                OR: [
                    { driverVehicleId: assignedVeh.vehicleId },
                    { vehicleNumber: plateNo },
                ],
            },
        });

        if (existingDV) {
            const updated = await prisma.driverVehicle.update({
                where: { driverVehicleId: existingDV.driverVehicleId },
                data: {
                    driverId,
                    vehicleCategoryId: resolvedCategoryId,
                    modelName: assignedVeh.vehicleModel || existingDV.modelName || null,
                    isDefault: true,
                    isActiveForRide: true,
                    isOnlineEligible: true,
                    approvalStatus: "APPROVED",
                    operationalStatus: "ACTIVE",
                    approvedBy: existingDV.approvedBy || "MERCHANT",
                    approvedAt: existingDV.approvedAt || new Date(),
                },
                include: {
                    vehicleCategory: true,
                },
            });
            return updated;
        }

        const created = await prisma.driverVehicle.create({
            data: {
                driverVehicleId: assignedVeh.vehicleId,
                driverId,
                vehicleCategoryId: resolvedCategoryId,
                brandName: null,
                modelName: assignedVeh.vehicleModel || null,
                vehicleNumber: plateNo,
                manufacturingYear,
                color: null,
                isDefault: true,
                isActiveForRide: true,
                isOnlineEligible: true,
                approvalStatus: "APPROVED",
                operationalStatus: "ACTIVE",
                approvedBy: "MERCHANT",
                approvedAt: new Date(),
            },
            include: {
                vehicleCategory: true,
            },
        });

        return created;
    } catch (error) {
        console.error("syncAssignedFleetVehicleToDriverVehicle error:", error);
        return null;
    }
};

export const ensureVehicleRecordForDriverVehicle = async (driverVehicle, merchantId = null, tx = prisma) => {
    if (!driverVehicle) return null;

    const plateNo = (driverVehicle.vehicleNumber || "").trim().toUpperCase();
    if (!plateNo) return null;

    let existingVehicle = await tx.vehicle.findFirst({
        where: {
            OR: [
                { vehicleId: driverVehicle.driverVehicleId },
                { vehiclePlateNo: plateNo },
            ],
        },
    });

    let vehicleCategoryId = null;
    if (driverVehicle.vehicleCategoryId) {
        const vc = await tx.vehicleCategory.findUnique({
            where: { id: driverVehicle.vehicleCategoryId },
        }).catch(() => null);

        if (vc) {
            vehicleCategoryId = vc.id;
        } else {
            const masterCat = await tx.vehicleCategoryMaster.findUnique({
                where: { id: driverVehicle.vehicleCategoryId },
            }).catch(() => null);

            if (masterCat?.name) {
                const matchedVc = await tx.vehicleCategory.findFirst({
                    where: {
                        name: { equals: masterCat.name, mode: "insensitive" },
                    },
                }).catch(() => null);
                vehicleCategoryId = matchedVc?.id || null;
            }
        }
    }

    if (!vehicleCategoryId) {
        const fallbackVc = await tx.vehicleCategory.findFirst({
            where: { isActive: true },
        }).catch(() => null);
        vehicleCategoryId = fallbackVc?.id || null;
    }

    const vehicleModel = [driverVehicle.brandName, driverVehicle.modelName].filter(Boolean).join(" ").trim() || null;

    if (existingVehicle) {
        return tx.vehicle.update({
            where: { vehicleId: existingVehicle.vehicleId },
            data: {
                vehiclePlateNo: plateNo,
                vehicleModel: vehicleModel || existingVehicle.vehicleModel,
                vehicleCategoryId: vehicleCategoryId || existingVehicle.vehicleCategoryId,
                merchantId: merchantId || existingVehicle.merchantId || null,
                isActive: true,
                verified: true,
            },
        });
    }

    return tx.vehicle.create({
        data: {
            vehicleId: driverVehicle.driverVehicleId,
            vehiclePlateNo: plateNo,
            vehicleModel,
            vehicleCategoryId,
            merchantId,
            isActive: true,
            verified: true,
        },
    });
};

export const getDriverVehicleByIdHelper = async (driverVehicleId, driverId) => {
    try {
        const driverValidation = await validateDriverContext(driverId);
        if (!driverValidation.status) {
            return driverValidation;
        }

        if (!driverVehicleId) {
            return returnFormatter(false, driverVehicleIdRequiredMessage, null);
        }

        let driverVehicle = await prisma.driverVehicle.findFirst(
            getDriverVehicleByIdFormatter(driverVehicleId, driverId),
        );

        if (!driverVehicle) {
            await syncAssignedFleetVehicleToDriverVehicle(driverId);
            driverVehicle = await prisma.driverVehicle.findFirst(
                getDriverVehicleByIdFormatter(driverVehicleId, driverId),
            );
        }

        if (!driverVehicle) {
            return returnFormatter(false, driverVehicleNotFoundMessage, null);
        }

        return returnFormatter(true, driverVehicleFetchedSuccessMessage, await attachVehicleDocumentState(driverVehicle));
    } catch (error) {
        console.error("getDriverVehicleByIdHelper error :", error);
        return returnFormatter(false, error.message, error);
    }
};

export const getAllDriverVehiclesHelper = async (driverId) => {
    try {
        const driverValidation = await validateDriverContext(driverId);
        if (!driverValidation.status) {
            return driverValidation;
        }

        let vehicles = await prisma.driverVehicle.findMany(
            getAllDriverVehiclesFormatter(driverId),
        );

        if (!vehicles || vehicles.length === 0) {
            await syncAssignedFleetVehicleToDriverVehicle(driverId);
            vehicles = await prisma.driverVehicle.findMany(
                getAllDriverVehiclesFormatter(driverId),
            );
        }

        return returnFormatter(true, allDriverVehiclesFetchedSuccessMessage, await attachVehicleDocumentStateList(vehicles));
    } catch (error) {
        console.error("getAllDriverVehiclesHelper error :", error);
        return returnFormatter(false, error.message, error);
    }
};

export const updateDriverVehicleHelper = async (driverVehicleId, driverId, body) => {
    try {
        const driverValidation = await validateDriverContext(driverId);
        if (!driverValidation.status) {
            return driverValidation;
        }

        if (!driverVehicleId) {
            return returnFormatter(false, driverVehicleIdRequiredMessage, null);
        }

        const validation = updateDriverVehicleSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, "Validation failed.", validation.error.issues);
        }

        const existingVehicle = await prisma.driverVehicle.findFirst({
            where: {
                driverVehicleId,
                driverId,
            },
            include: {
                vehicleCategory: true,
            },
        });

        if (!existingVehicle) {
            return returnFormatter(false, driverVehicleNotFoundMessage, null);
        }

        const payload = updateDriverVehicleFormatter(validation.data);

        if (Object.keys(payload).length === 0) {
            return returnFormatter(false, noDriverVehicleUpdateDataMessage, null);
        }

        const finalVehicleCategoryId = payload.vehicleCategoryId ?? existingVehicle.vehicleCategoryId;
        const finalManufacturingYear = payload.manufacturingYear ?? existingVehicle.manufacturingYear;
        const finalIsAdsEnabled = payload.isAdsEnabled ?? existingVehicle.isAdsEnabled;

        const { vehicleCategory, error } = await getVehicleCategoryOrFail(finalVehicleCategoryId);
        if (error) {
            return returnFormatter(false, error, null);
        }

        const businessError = await validateCategoryBusinessRules({
            vehicleCategory,
            manufacturingYear: finalManufacturingYear,
            isAdsEnabled: finalIsAdsEnabled,
            merchantId: driverValidation.data?.user?.merchantId || body?.merchantId || null,
        });

        if (businessError) {
            return returnFormatter(false, businessError.message, businessError.data);
        }

        if (payload.vehicleNumber) {
            const duplicateVehicle = await prisma.driverVehicle.findFirst({
                where: {
                    driverVehicleId: { not: driverVehicleId },
                    vehicleNumber: payload.vehicleNumber,
                },
            });

            if (duplicateVehicle) {
                return returnFormatter(false, vehicleNumberAlreadyExistsMessage, null);
            }
        }

        const updatedVehicle = await prisma.driverVehicle.update({
            where: { driverVehicleId },
            data: payload,
            include: driverVehicleIncludeFormatter(),
        });

        return returnFormatter(true, driverVehicleUpdatedSuccessMessage, await attachVehicleDocumentState(updatedVehicle));
    } catch (error) {
        console.error("updateDriverVehicleHelper error :", error);
        return returnFormatter(false, error.message, error);
    }
};

export const deleteDriverVehicleHelper = async (driverVehicleId, driverId) => {
    try {
        const driverValidation = await validateDriverContext(driverId);
        if (!driverValidation.status) {
            return driverValidation;
        }

        if (!driverVehicleId) {
            return returnFormatter(false, driverVehicleIdRequiredMessage, null);
        }

        const existingVehicle = await prisma.driverVehicle.findFirst({
            where: {
                driverVehicleId,
                driverId,
            },
        });

        if (!existingVehicle) {
            return returnFormatter(false, driverVehicleNotFoundMessage, null);
        }

        await prisma.driverVehicle.delete({
            where: { driverVehicleId },
        });

        return returnFormatter(true, driverVehicleDeletedSuccessMessage, {});
    } catch (error) {
        console.error("deleteDriverVehicleHelper error :", error);
        return returnFormatter(false, error.message, error);
    }
};

export const setDefaultDriverVehicleHelper = async (driverVehicleId, driverId) => {
    try {
        const driverValidation = await validateDriverContext(driverId);
        if (!driverValidation.status) {
            return driverValidation;
        }

        if (!driverVehicleId) {
            return returnFormatter(false, driverVehicleIdRequiredMessage, null);
        }

        const existingVehicle = await prisma.driverVehicle.findFirst({
            where: {
                driverVehicleId,
                driverId,
            },
        });

        if (!existingVehicle) {
            return returnFormatter(false, driverVehicleNotFoundMessage, null);
        }

        const updatedVehicle = await prisma.$transaction(async (tx) => {
            await tx.driverVehicle.updateMany({
                where: {
                    driverId,
                    isDefault: true,
                },
                data: {
                    isDefault: false,
                },
            });

            return tx.driverVehicle.update({
                where: { driverVehicleId },
                data: {
                    isDefault: true,
                },
                include: {
                    vehicleCategory: true,
                },
            });
        });

        return returnFormatter(true, driverVehicleSetDefaultSuccessMessage, updatedVehicle);
    } catch (error) {
        console.error("setDefaultDriverVehicleHelper error :", error);
        return returnFormatter(false, error.message, error);
    }
};

export const setActiveDriverVehicleHelper = async (driverVehicleId, driverId) => {
    try {
        const driverValidation = await validateDriverContext(driverId);
        if (!driverValidation.status) {
            return driverValidation;
        }

        if (!driverVehicleId) {
            return returnFormatter(false, driverVehicleIdRequiredMessage, null);
        }

        const existingVehicle = await prisma.driverVehicle.findFirst({
            where: {
                driverVehicleId,
                driverId,
            },
            include: {
                vehicleCategory: true,
            },
        });

        if (!existingVehicle) {
            return returnFormatter(false, driverVehicleNotFoundMessage, null);
        }

        const updatedVehicle = await prisma.$transaction(async (tx) => {
            await tx.driverVehicle.updateMany({
                where: {
                    driverId,
                    isActiveForRide: true,
                },
                data: {
                    isActiveForRide: false,
                },
            });

            const vehicle = await tx.driverVehicle.update({
                where: { driverVehicleId },
                data: {
                    isActiveForRide: true,
                    isDefault: true,
                    approvalStatus: "APPROVED",
                    operationalStatus: "ACTIVE",
                    approvedBy: existingVehicle.approvedBy || "SYSTEM",
                    approvedAt: existingVehicle.approvedAt || new Date(),
                },
                include: {
                    vehicleCategory: true,
                },
            });

            // Bridge to Vehicle table so foreign key constraint driver_profile_table_vehicle_id_fkey is satisfied
            const merchantId = driverValidation.data?.user?.merchantId || null;
            const syncedVehicle = await ensureVehicleRecordForDriverVehicle(vehicle, merchantId, tx);

            if (syncedVehicle?.vehicleId) {
                await tx.driverProfile.update({
                    where: { driverId },
                    data: {
                        vehicleId: syncedVehicle.vehicleId,
                    },
                });
            }

            return vehicle;
        }, {
            maxWait: 15000,
            timeout: 30000,
        });

        return returnFormatter(true, driverVehicleSetActiveSuccessMessage, await attachVehicleDocumentState(updatedVehicle));
    } catch (error) {
        console.error("setActiveDriverVehicleHelper error :", error);
        return returnFormatter(false, error.message, error);
    }
};

export const getMyApprovedDriverVehiclesHelper = async (driverId) => {
    try {
        const driverValidation = await validateDriverContext(driverId);
        if (!driverValidation.status) {
            return driverValidation;
        }

        let vehicles = await prisma.driverVehicle.findMany(
            getDriverVehiclesByApprovalStatusFormatter(driverId, "APPROVED"),
        );

        if (!vehicles || vehicles.length === 0) {
            await syncAssignedFleetVehicleToDriverVehicle(driverId);
            vehicles = await prisma.driverVehicle.findMany(
                getDriverVehiclesByApprovalStatusFormatter(driverId, "APPROVED"),
            );
        }

        return returnFormatter(true, approvedDriverVehiclesFetchedSuccessMessage, await attachVehicleDocumentStateList(vehicles));
    } catch (error) {
        console.error("getMyApprovedDriverVehiclesHelper error :", error);
        return returnFormatter(false, error.message, error);
    }
};

export const getMyPendingDriverVehiclesHelper = async (driverId) => {
    try {
        const driverValidation = await validateDriverContext(driverId);
        if (!driverValidation.status) {
            return driverValidation;
        }

        const vehicles = await prisma.driverVehicle.findMany(
            getDriverVehiclesByApprovalStatusFormatter(driverId, "PENDING"),
        );

        return returnFormatter(true, pendingDriverVehiclesFetchedSuccessMessage, await attachVehicleDocumentStateList(vehicles));
    } catch (error) {
        console.error("getMyPendingDriverVehiclesHelper error :", error);
        return returnFormatter(false, error.message, error);
    }
};

export const getMyActiveDriverVehicleHelper = async (driverId) => {
    try {
        const driverValidation = await validateDriverContext(driverId);
        if (!driverValidation.status) {
            return driverValidation;
        }

        let vehicle = await prisma.driverVehicle.findFirst(
            getMyActiveDriverVehicleFormatter(driverId),
        );

        if (!vehicle) {
            await syncAssignedFleetVehicleToDriverVehicle(driverId);
            vehicle = await prisma.driverVehicle.findFirst(
                getMyActiveDriverVehicleFormatter(driverId),
            );
        }

        if (!vehicle) {
            return returnFormatter(false, noActiveDriverVehicleFoundMessage, null);
        }

        return returnFormatter(true, activeDriverVehicleFetchedSuccessMessage, await attachVehicleDocumentState(vehicle));
    } catch (error) {
        console.error("getMyActiveDriverVehicleHelper error :", error);
        return returnFormatter(false, error.message, error);
    }
};
