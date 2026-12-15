export function commissionFormatter(reqData) {
    const {
        name,
        commissionPercent,
        cityId,
        vehicleCategoryId,
        driverId,
        isActive,
        effectiveFrom,
        effectiveTo
    } = reqData.body || {};

    let data = {
        name,
        commissionPercent,
        cityId,
        vehicleCategoryId,
        driverId,
        isActive,
        effectiveFrom,
        effectiveTo
    };

    return data;
}

export function updateCommissionFormatter(reqData) {
    const {
        name,
        commissionPercent,
        cityId,
        vehicleCategoryId,
        driverId,
        isActive,
        effectiveFrom,
        effectiveTo
    } = reqData.body || {};

    let data = {
        name,
        commissionPercent,
        cityId,
        vehicleCategoryId,
        driverId,
        isActive,
        effectiveFrom,
        effectiveTo
    };

    return data;
}