import { toRound2 } from '../../../utils/currency.js';

export const getVehicleCategoriesFormatter = () => ({
    where: {
        isActive: true,
    },
    orderBy: {
        createdAt: 'asc',
    },
});

export const getVehicleCategoryByIdFormatter = (vehicleCategoryId) => ({
    where: {
        id: vehicleCategoryId,
        isActive: true,
    },
});

export const getStateByNameFormatter = (stateName) => ({
    where: {
        name: {
            equals: stateName,
            mode: 'insensitive',
        },
    },
});

export const getPassengerCityFormatter = (cityId) => ({
    where: {
        id: cityId,
    },
});

export const getEnabledTaxesFormatter = (stateId) => ({
    where: {
        isEnabled: true,
        OR: [
            { stateId },
            { stateId: null },
        ],
    },
    orderBy: {
        createdAt: 'asc',
    },
});

export const availableCabResponseFormatter = ({
    category,
    estimatedFare,
    estimatedDistanceKm,
    estimatedDurationMin,
    etaMinutes,
}) => ({
    vehicleCategoryId: category.id,
    categoryName: category.name,
    superType: category.superType,
    icon: category.icon,
    seatCapacity: category.capacity || 4,
    etaMinutes,
    estimatedFare: toRound2(estimatedFare),
    estimatedDistanceKm: toRound2(estimatedDistanceKm),
    estimatedDurationMin: Math.ceil(estimatedDurationMin),
});

export const fareEstimateResponseFormatter = ({
    vehicleCategory,
    pricing,
    distanceKm,
    durationMin,
    promoDiscount,
    tipAmount,
    totalFare,
    serviceType,
    bookingType,
}) => ({
    serviceType,
    bookingType,
    vehicleCategory: {
        id: vehicleCategory.id,
        name: vehicleCategory.name,
        icon: vehicleCategory.icon,
        seatCapacity: vehicleCategory.capacity || 4,
        superType: vehicleCategory.superType,
    },
    distanceKm: toRound2(distanceKm),
    durationMin: Math.ceil(durationMin),
    fareBreakdown: {
        baseFare: toRound2(pricing.baseFare),
        distanceFare: toRound2(pricing.distanceFare),
        timeFare: toRound2(pricing.timeFare),
        promoDiscount: toRound2(promoDiscount),
        tipAmount: toRound2(tipAmount),
        totalFare: toRound2(totalFare),
    },
});
