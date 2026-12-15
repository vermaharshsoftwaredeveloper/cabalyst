
export const getStateListFormatter = () => ({
    orderBy: {
        name: 'asc',
    },
});

export const getCitiesByStateIdFormatter = (stateId) => ({
    where: {
        stateId,
    },
    orderBy: {
        name: 'asc',
    },
});

export const getCityByIdFormatter = (cityId) => ({
    where: {
        id: cityId,
    },
    include: {
        state: true,
    },
});

export const getAllCitiesFormatter = () => ({
    orderBy: {
        name: 'asc',
    },
});

export const saveOnboardingDraftFormatter = ({ uid: userId, data, step }) => ({
    where: { uid: userId },
    update: {
        data,
        currentStep: step,
    },
    create: {
        uid: userId,
        data,
        currentStep: step,
    },
});

export const saveAddressFormatter = ({ latitude, longitude, address, type }) => ({
    latitude,
    longitude,
    address,
    type,
});

export const recentAddressListFormatter = (userId, limit = 10) => ({
    where: {
        userId,
    },
    orderBy: {
        createdAt: 'desc',
    },
    take: limit,
});

export const recentAddressCreateFormatter = (userId, { latitude, longitude, address, type }) => ({
    userId,
    latitude,
    longitude,
    address,
    type,
});
