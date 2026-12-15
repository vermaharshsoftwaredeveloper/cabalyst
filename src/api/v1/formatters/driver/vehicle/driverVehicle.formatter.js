

export const createDriverVehicleFormatter = (data) => ({
    driverId: data.driverId,
    vehicleCategoryId: data.vehicleCategoryId,
    brandName: data.brandName?.trim() || null,
    modelName: data.modelName?.trim() || null,
    vehicleNumber: data.vehicleNumber?.trim()?.toUpperCase(),
    manufacturingYear: data.manufacturingYear,
    color: data.color?.trim() || null,
    isDefault: true,
    isActiveForRide: true,
    isOnlineEligible: false,
    isAdsEnabled: data.isAdsEnabled ?? false,
    adsStatus: data.isAdsEnabled ? "PENDING" : "NOT_REQUESTED",
    approvalStatus: "APPROVED",
    operationalStatus: "ACTIVE",
    approvedBy: data.approvedBy || "SYSTEM",
    approvedAt: new Date(),
});

export const updateDriverVehicleFormatter = (data) => {
    const payload = {};

    if (data.vehicleCategoryId !== undefined) payload.vehicleCategoryId = data.vehicleCategoryId;
    if (data.brandName !== undefined) payload.brandName = data.brandName?.trim() || null;
    if (data.modelName !== undefined) payload.modelName = data.modelName?.trim() || null;
    if (data.vehicleNumber !== undefined) payload.vehicleNumber = data.vehicleNumber?.trim()?.toUpperCase();
    if (data.manufacturingYear !== undefined) payload.manufacturingYear = data.manufacturingYear;
    if (data.color !== undefined) payload.color = data.color?.trim() || null;
    if (data.isAdsEnabled !== undefined) {
        payload.isAdsEnabled = data.isAdsEnabled;
        payload.adsStatus = data.isAdsEnabled ? "PENDING" : "DISABLED";
    }

    return payload;
};

export const driverVehicleIncludeFormatter = () => ({
    vehicleCategory: true,
    approvalLogs: {
        orderBy: {
            createdAt: "desc",
        },
    },
});

export const getDriverVehicleByIdFormatter = (driverVehicleId, driverId) => ({
    where: {
        driverVehicleId,
        driverId,
    },
    include: driverVehicleIncludeFormatter(),
});

export const getAllDriverVehiclesFormatter = (driverId) => ({
    where: {
        driverId,
    },
    include: {
        vehicleCategory: true,
    },
    orderBy: {
        createdAt: "desc",
    },
});

export const getDriverVehiclesByApprovalStatusFormatter = (driverId, approvalStatus) => ({
    where: {
        driverId,
        approvalStatus,
    },
    include: {
        vehicleCategory: true,
    },
    orderBy: {
        createdAt: "desc",
    },
});

export const getMyActiveDriverVehicleFormatter = (driverId) => ({
    where: {
        driverId,
        isActiveForRide: true,
    },
    include: {
        vehicleCategory: true,
    },
});
