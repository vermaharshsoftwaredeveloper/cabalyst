

export const driverStatusSelectFormatter = () => ({
    driverId: true,
    firstName: true,
    lastName: true,
    status: true,
    onboardingStatus: true,
    isOnline: true,
    isAvailable: true,
    isBlockedByAdmin: true,
    blockReason: true,
    vehicleId: true,
    locationLat: true,
    locationLong: true,
    updatedAt: true,
    createdAt: true,
    user: {
        select: {
            uid: true,
            userRole: true,
            isDeleted: true,
        },
    },
});

export const driverActivityLogSelectFormatter = () => ({
    id: true,
    driverId: true,
    onlineAt: true,
    offlineAt: true,
    createdAt: true,
});

export const toggleDriverStatusFormatter = ({ isOnline, lat, lng }) => {
    const data = {
        isOnline,
        isAvailable: isOnline,
        updatedAt: new Date(),
    };

    if (lat !== undefined && lat !== null && !isNaN(Number(lat))) {
        data.locationLat = Number(lat);
    }

    if (lng !== undefined && lng !== null && !isNaN(Number(lng))) {
        data.locationLong = Number(lng);
    }

    return data;
};

export const createDriverActivityLogFormatter = (driverId) => ({
    driverId,
    onlineAt: new Date(),
});

export const closeDriverActivityLogFormatter = () => ({
    offlineAt: new Date(),
});
