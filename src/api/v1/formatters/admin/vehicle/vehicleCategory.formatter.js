



const normalizeDate = (value) => {
    if (value === undefined || value === null || value === "") return undefined;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
};

const vehicleTypes = ["TWO_WHEELER", "THREE_WHEELER", "FOUR_WHEELER"];
const fuelTypes = ["PETROL", "DIESEL", "CNG", "ELECTRIC", "HYBRID"];
const registrationTypes = ["PRIVATE", "COMMERCIAL"];
const recordStatuses = ["ACTIVE", "INACTIVE", "BLOCKED"];

export const vehicleCategoryCreateFormatter = (body, userId = null) => {
    const status = body?.status ?? "ACTIVE";
    let isActive = body?.isActive ?? true;

    if (status === "INACTIVE" || status === "BLOCKED") {
        isActive = false;
    } else if (status === "ACTIVE" && body?.isActive === undefined) {
        isActive = true;
    }

    return {
        name: body?.name?.trim(),
        vehicleType: body?.vehicleType,
        seatingCapacity: body?.seatingCapacity ?? null,
        vehicleImage: body?.vehicleImage ? String(body.vehicleImage).trim() : null,
        vehicleIcon: body?.vehicleIcon ? String(body.vehicleIcon).trim() : null,
        vehicleModel: body?.vehicleModel ? String(body.vehicleModel).trim() : null,
        vehiclesIncluded: body?.vehiclesIncluded ? String(body.vehiclesIncluded).trim() : null,
        status,
        isActive,
        createdBy: userId,
        updatedBy: userId
    };
};

export const vehicleCategoryUpdateFormatter = (body, userId = null) => {
    const data = {};

    if (body?.name !== undefined) data.name = body.name?.trim();
    if (body?.vehicleType !== undefined) data.vehicleType = body.vehicleType;
    if (body?.seatingCapacity !== undefined) data.seatingCapacity = body.seatingCapacity;
    if (body?.vehicleImage !== undefined) data.vehicleImage = body.vehicleImage ? String(body.vehicleImage).trim() : null;
    if (body?.vehicleIcon !== undefined) data.vehicleIcon = body.vehicleIcon ? String(body.vehicleIcon).trim() : null;
    if (body?.vehicleModel !== undefined) data.vehicleModel = body.vehicleModel ? String(body.vehicleModel).trim() : null;
    if (body?.vehiclesIncluded !== undefined) data.vehiclesIncluded = body.vehiclesIncluded ? String(body.vehiclesIncluded).trim() : null;
    
    if (body?.status !== undefined) {
        data.status = body.status;
        if (body.status === "INACTIVE" || body.status === "BLOCKED") {
            data.isActive = false;
        } else if (body.status === "ACTIVE") {
            data.isActive = true;
        }
    } else if (body?.isActive !== undefined) {
        data.isActive = body.isActive;
    }

    data.updatedBy = userId;
    return data;
};


export const vehicleCategoryStatusFormatter = (body, userId = null) => {
    let isActive = body?.isActive;

    if (body?.status === "INACTIVE" || body?.status === "BLOCKED") {
        isActive = false;
    } else if (body?.status === "ACTIVE") {
        isActive = true;
    }

    return {
        status: body?.status,
        isActive,
        updatedBy: userId
    };
};

export const vehicleCategoryListFormatter = (query) => ({
    page: Number(query?.page) > 0 ? Number(query.page) : 1,
    limit: Number(query?.limit) > 0 ? Number(query.limit) : 10,
    search: query?.search?.trim() || "",
    status: query?.status || "",
    vehicleType: query?.vehicleType || "",
    isActive: query?.isActive,
    fromDate: normalizeDate(query?.fromDate),
    toDate: normalizeDate(query?.toDate)
});

export const isValidVehicleType = (value) => vehicleTypes.includes(value);

export const isValidFuelType = (value) =>
    value === null || value === undefined || fuelTypes.includes(value);

export const isValidRegistrationType = (value) =>
    value === null || value === undefined || registrationTypes.includes(value);

export const isValidRecordStatus = (value) => recordStatuses.includes(value);
