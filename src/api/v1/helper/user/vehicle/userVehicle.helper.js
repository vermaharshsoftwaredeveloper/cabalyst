import { z } from 'zod';
import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import {
    getGoogleDrivingDistanceAndDuration,
    getReverseGeocode,
} from '../../../utils/geospatial.js';

import {
    getVehicleCategoriesFormatter,
    getVehicleCategoryByIdFormatter,
    getStateByNameFormatter,
    availableCabResponseFormatter,
    fareEstimateResponseFormatter,
} from '../../../formatters/user/vehicle/userVehicle.formatter.js';
import {
    calculatePricingBreakdownFromRule,
} from '../pricing/userPricingCalculator.helper.js';
import { isPlatformFeatureEnabled } from '../../common/platformFeature.helper.js';
import {
    getUserServiceTypeByCode,
    resolveApplicablePricingRule,
} from '../pricing/userPricingResolver.helper.js';

import {
    availableCabFetchedSuccessfullyMessage,
    fareEstimatedSuccessfullyMessage,
    vehicleCategoryNotFoundMessage,
    pricingNotConfiguredMessage,
    pickupAndDropCoordinatesRequiredMessage,
    invalidBookingTypeMessage,
    stateDetectionFailedMessage,
    noVehicleAvailableMessage,
    fareEstimateFailedMessage,
    availableCabFetchFailedMessage,
    serviceCurrentlyDisabledMessage,
} from '../../../constants/userMessage.constant.js';

const availableCabSchema = z.object({
    pickupLat: z.number(),
    pickupLng: z.number(),
    dropLat: z.number(),
    dropLng: z.number(),
    stateId: z.string().optional(),
    serviceType: z.string().optional().default('RIDE'),
    bookingType: z.enum(['NORMAL']).default('NORMAL'),
});

const fareEstimateSchema = z.object({
    pickupLat: z.number(),
    pickupLng: z.number(),
    dropLat: z.number(),
    dropLng: z.number(),
    vehicleCategoryId: z.string().min(1),
    stateId: z.string().optional(),
    serviceType: z.string().optional().default('RIDE'),
    bookingType: z.enum(['NORMAL']).default('NORMAL'),
    promoDiscount: z.number().optional().default(0),
    tipAmount: z.number().optional().default(0),
});

const toNumber = (value) => {
    if (value == null) return 0;
    if (typeof value === 'number') return value;
    if (typeof value?.toNumber === 'function') return value.toNumber();
    return Number(value);
};

const resolveStateFromPickup = async (pickupLat, pickupLng, preferredStateId = null) => {
    if (preferredStateId) {
        const directState = await prisma.state.findUnique({
            where: { id: preferredStateId },
            select: {
                id: true,
                name: true,
                code: true,
                countryId: true,
            },
        });

        if (directState) {
            return directState;
        }
    }

    const reverseGeo = await getReverseGeocode(pickupLat, pickupLng);

    if (!reverseGeo?.stateName) {
        return null;
    }

    const state = await prisma.state.findFirst(
        getStateByNameFormatter(reverseGeo.stateName),
    );

    return state || null;
};

const calculatePricing = ({
    pricingRule,
    distanceKm,
    durationMin,
    promoDiscount = 0,
    tipAmount = 0,
}) => {
    const pricingBreakdown = calculatePricingBreakdownFromRule({
        pricingRule,
        distanceKm,
        durationMin,
    });

    const baseFare = toNumber(pricingBreakdown.baseFare);
    const distanceFare = toNumber(pricingBreakdown.distanceCharge);
    const timeFare = toNumber(pricingBreakdown.timeCharge);
    const subTotal = toNumber(pricingBreakdown.subtotal);

    const totalFare = Math.max(subTotal + tipAmount - promoDiscount, 0);

    return {
        baseFare,
        distanceFare,
        timeFare,
        subTotal,
        totalFare,
        serviceType: pricingRule?.serviceType?.code || null,
        pricingRule: pricingRule ? {
            pricingRuleId: pricingRule.pricingRuleId,
            pricingKey: pricingRule.pricingKey,
            scope: pricingRule.scope,
            version: pricingRule.version,
        } : null,
    };
};

export const getAvailableCabHelper = async (body, merchantId = null) => {
    try {
        const validation = availableCabSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, pickupAndDropCoordinatesRequiredMessage, validation.error.issues);
        }

        const {
            pickupLat,
            pickupLng,
            dropLat,
            dropLng,
            stateId,
            bookingType,
        } = validation.data;

        if (bookingType !== 'NORMAL') {
            return returnFormatter(false, invalidBookingTypeMessage, null);
        }

        if (!(await isPlatformFeatureEnabled('service.local_rides', true))) {
            return returnFormatter(false, serviceCurrentlyDisabledMessage, null);
        }

        const state = await resolveStateFromPickup(pickupLat, pickupLng, stateId || null);

        if (!state) {
            return returnFormatter(false, stateDetectionFailedMessage, null);
        }

        const { distance, duration } = await getGoogleDrivingDistanceAndDuration(
            { latitude: pickupLat, longitude: pickupLng },
            { latitude: dropLat, longitude: dropLng },
            merchantId
        );

        const localServiceType = await getUserServiceTypeByCode('LOCAL');

        if (!localServiceType) {
            return returnFormatter(false, pricingNotConfiguredMessage, []);
        }

        const categories = await prisma.vehicleCategory.findMany({
            ...getVehicleCategoriesFormatter(),
        });

        const pricedCategories = await Promise.all(categories.map(async (category, index) => {
            const pricingResolution = await resolveApplicablePricingRule({
                merchantId,
                stateId: state.id,
                serviceTypeId: localServiceType.id,
                vehicleCategoryId: category.id,
            });

            if (!pricingResolution.status || !pricingResolution.data?.pricingRule) {
                return null;
            }

            const price = calculatePricing({
                pricingRule: pricingResolution.data.pricingRule,
                distanceKm: distance,
                durationMin: duration,
            });

            return availableCabResponseFormatter({
                category,
                estimatedFare: price.totalFare,
                estimatedDistanceKm: distance,
                estimatedDurationMin: duration,
                etaMinutes: 4 + index,
            });
        }));

        const availableCategories = pricedCategories.filter(Boolean);

        if (!availableCategories.length) {
            return returnFormatter(false, noVehicleAvailableMessage, []);
        }

        return returnFormatter(true, availableCabFetchedSuccessfullyMessage, availableCategories);
    } catch (error) {
        console.error('getAvailableCabHelper error:', error);
        return returnFormatter(false, availableCabFetchFailedMessage, error);
    }
};

export const getFareEstimateHelper = async (body, merchantId = null) => {
    try {
        const validation = fareEstimateSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, pickupAndDropCoordinatesRequiredMessage, validation.error.issues);
        }

        const {
            pickupLat,
            pickupLng,
            dropLat,
            dropLng,
            vehicleCategoryId,
            stateId,
            bookingType,
            serviceType,
            promoDiscount,
            tipAmount,
        } = validation.data;

        if (!(await isPlatformFeatureEnabled('service.local_rides', true))) {
            return returnFormatter(false, serviceCurrentlyDisabledMessage, null);
        }

        const state = await resolveStateFromPickup(pickupLat, pickupLng, stateId || null);

        if (!state) {
            return returnFormatter(false, stateDetectionFailedMessage, null);
        }

        const vehicleCategory = await prisma.vehicleCategory.findFirst(
            getVehicleCategoryByIdFormatter(vehicleCategoryId),
        );

        if (!vehicleCategory) {
            return returnFormatter(false, vehicleCategoryNotFoundMessage, null);
        }

        const localServiceType = await getUserServiceTypeByCode('LOCAL');

        if (!localServiceType) {
            return returnFormatter(false, pricingNotConfiguredMessage, null);
        }

        const pricingResolution = await resolveApplicablePricingRule({
            merchantId,
            stateId: state.id,
            serviceTypeId: localServiceType.id,
            vehicleCategoryId,
        });

        if (!pricingResolution.status || !pricingResolution.data?.pricingRule) {
            return returnFormatter(false, pricingNotConfiguredMessage, null);
        }

        const { distance, duration } = await getGoogleDrivingDistanceAndDuration(
            { latitude: pickupLat, longitude: pickupLng },
            { latitude: dropLat, longitude: dropLng },
            merchantId
        );

        const pricing = calculatePricing({
            pricingRule: pricingResolution.data.pricingRule,
            distanceKm: distance,
            durationMin: duration,
            promoDiscount,
            tipAmount,
        });

        return returnFormatter(
            true,
            fareEstimatedSuccessfullyMessage,
            fareEstimateResponseFormatter({
                vehicleCategory,
                pricing,
                distanceKm: distance,
                durationMin: duration,
                promoDiscount,
                tipAmount,
                totalFare: pricing.totalFare,
                serviceType: pricing.serviceType || serviceType,
                bookingType,
            }),
        );
    } catch (error) {
        console.error('getFareEstimateHelper error:', error);
        return returnFormatter(false, fareEstimateFailedMessage, error);
    }
};

/**
 * Fetches available ACTIVE vehicle categories and models for a specific merchant.
 * Used by the frontend webapp to show vehicles on the landing page or booking form.
 */
export const getMerchantVehicleCategoriesHelper = async (merchantId) => {
    try {
        if (!merchantId) {
            return returnFormatter(false, "Merchant ID is required", null);
        }

        const categories = await prisma.vehicleCategoryMaster.findMany({
            where: {
                merchantId: merchantId,
                isActive: true,
                status: "ACTIVE",
            },
            select: {
                id: true,
                name: true,
                vehicleType: true,
                seatingCapacity: true,
                vehicleImage: true,
                vehicleIcon: true,
                vehicleModel: true,
                vehiclesIncluded: true,
            },
            orderBy: {
                name: 'asc'
            }
        });

        // Dynamically fetch models from actual vehicles registered under this merchant
        const merchantVehicles = await prisma.vehicle.findMany({
            where: { merchantId: merchantId, isActive: true },
            select: { vehicleModel: true, vehicleCategory: { select: { name: true } } } // Fetch old category name
        });
        
        const merchantDrivers = await prisma.user.findMany({
            where: { merchantId: merchantId, userRole: 'DRIVER' },
            select: { uid: true }
        });
        const driverIds = merchantDrivers.map(d => d.uid);
        const driverVehicles = await prisma.driverVehicle.findMany({
            where: { driverId: { in: driverIds } },
            select: { vehicleCategoryId: true, modelName: true }
        });

        // Format the response for the frontend
        const formattedCategories = categories.map(cat => {
            const staticModels = cat.vehicleModel ? cat.vehicleModel.split(',').map(m => m.trim()).filter(Boolean) : [];
            
            // Match merchant vehicles by category NAME because the Vehicle table still uses the old VehicleCategory IDs
            const mvModels = merchantVehicles.filter(v => v.vehicleCategory?.name === cat.name && v.vehicleModel).map(v => v.vehicleModel.trim());
            
            // Driver vehicles correctly point to the new VehicleCategoryMaster IDs
            const dvModels = driverVehicles.filter(v => v.vehicleCategoryId === cat.id && v.modelName).map(v => v.modelName.trim());
            
            // Combine and get unique models
            const allModels = [...new Set([...staticModels, ...mvModels, ...dvModels])].join(', ');

            return {
                id: cat.id,
                name: cat.name,
                vehicleType: cat.vehicleType,
                seatingCapacity: cat.seatingCapacity,
                image: cat.vehicleImage,
                icon: cat.vehicleIcon,
                models: allModels,
                includedVehicles: cat.vehiclesIncluded || ""
            };
        });

        return returnFormatter(true, "Vehicle categories fetched successfully", formattedCategories);
    } catch (error) {
        console.error("getMerchantVehicleCategoriesHelper error:", error);
        return returnFormatter(false, "Failed to fetch vehicle categories", error);
    }
};
