import prisma from '../../../config/db.js';
import { haversineDistance } from '../../../utils/geospatial.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import {
  formatRouteItem,
  formatRoutesListResponse,
  formatUserRouteItem,
} from '../../../formatters/merchant/route/merchantRoute.formatter.js';

const VALID_STATUSES = new Set(['ACTIVE', 'INACTIVE']);

// ─── 1. Get Merchant Routes (Table List & Overview Cards) ────────────────────
export const getMerchantRoutesHelper = async (merchantId, query = {}) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const page = Math.max(1, parseInt(query.page || '1', 10));
    const limit = Math.max(1, Math.min(100, parseInt(query.limit || '10', 10)));
    const skip = (page - 1) * limit;

    const search = String(query.search || '').trim();
    const status = String(query.status || '').trim().toUpperCase();
    const cityId = String(query.cityId || query.city || '').trim();

    // Summary counts (unfiltered)
    const [totalRoutes, activeRoutes, inactiveRoutes, distinctFares, allCategories] = await Promise.all([
      prisma.intercityRoute.count({ where: { merchantId } }),
      prisma.intercityRoute.count({ where: { merchantId, status: 'ACTIVE' } }),
      prisma.intercityRoute.count({ where: { merchantId, status: 'INACTIVE' } }),
      prisma.routeVehicleCategoryFare.findMany({
        where: { route: { merchantId } },
        select: { vehicleCategoryId: true },
        distinct: ['vehicleCategoryId'],
      }),
      prisma.vehicleCategoryMaster.count({
        where: {
          isActive: true,
          status: 'ACTIVE',
          OR: [{ merchantId: null }, { merchantId }],
        },
      }),
    ]);

    const availableCategories = Math.max(distinctFares.length, allCategories || 5);

    // Build filter
    const where = { merchantId };

    if (status && status !== 'ALL' && VALID_STATUSES.has(status)) {
      where.status = status;
    }

    if (cityId && cityId !== 'ALL') {
      where.OR = [
        { originCityId: cityId },
        { destinationCityId: cityId },
        { originCity: { name: { equals: cityId, mode: 'insensitive' } } },
        { destinationCity: { name: { equals: cityId, mode: 'insensitive' } } },
      ];
    }

    if (search) {
      where.OR = [
        { originCity: { name: { contains: search, mode: 'insensitive' } } },
        { destinationCity: { name: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const [total, routes] = await Promise.all([
      prisma.intercityRoute.count({ where }),
      prisma.intercityRoute.findMany({
        where,
        include: {
          originCity: { include: { state: true } },
          destinationCity: { include: { state: true } },
          fares: true,
        },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const data = formatRoutesListResponse({
      routes,
      total,
      page,
      limit,
      summary: {
        totalRoutes,
        activeRoutes,
        inactiveRoutes,
        availableCategories,
      },
    });

    return returnFormatter(true, 'Routes fetched successfully.', data);
  } catch (error) {
    console.error('getMerchantRoutesHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 2. Create Route (1 or Multiple Vehicle Categories) ───────────────────────
export const createMerchantRouteHelper = async (merchantId, payload = {}) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const { originCityId, destinationCityId, vehicleCategoryPricing } = payload;

    if (!originCityId || !destinationCityId) {
      return returnFormatter(false, 'Both Origin City (City 1) and Destination City (City 2) are required.');
    }

    if (originCityId === destinationCityId) {
      return returnFormatter(false, 'Origin City and Destination City cannot be the same.');
    }

    if (!Array.isArray(vehicleCategoryPricing) || vehicleCategoryPricing.length === 0) {
      return returnFormatter(false, 'At least one vehicle category pricing tier is required.');
    }

    // Resolve Origin and Destination Cities
    const [originCity, destinationCity] = await Promise.all([
      prisma.city.findFirst({
        where: {
          OR: [
            { id: String(originCityId).trim() },
            { name: { equals: String(originCityId).trim(), mode: 'insensitive' } },
          ],
        },
        include: { state: true },
      }),
      prisma.city.findFirst({
        where: {
          OR: [
            { id: String(destinationCityId).trim() },
            { name: { equals: String(destinationCityId).trim(), mode: 'insensitive' } },
          ],
        },
        include: { state: true },
      }),
    ]);

    if (!originCity) {
      return returnFormatter(false, `Origin City "${originCityId}" not found.`);
    }
    if (!destinationCity) {
      return returnFormatter(false, `Destination City "${destinationCityId}" not found.`);
    }

    // Check duplicate
    const existing = await prisma.intercityRoute.findFirst({
      where: {
        merchantId,
        originCityId: originCity.id,
        destinationCityId: destinationCity.id,
      },
    });

    if (existing) {
      return returnFormatter(
        false,
        `Route from "${originCity.name}" to "${destinationCity.name}" already exists for this merchant.`
      );
    }

    // Prepare fares
    const parsedFares = [];
    for (const tier of vehicleCategoryPricing) {
      const catId = String(tier.vehicleCategoryId || '').trim();
      const oneWay = Number(tier.oneWayPrice || tier.oneWayFare);
      const roundTrip = Number(tier.roundTripPrice || tier.roundTripFare);

      if (!catId) {
        return returnFormatter(false, 'Vehicle Category is required for each pricing tier.');
      }
      if (isNaN(oneWay) || oneWay < 0) {
        return returnFormatter(false, 'One-Way Price must be a valid non-negative number.');
      }
      if (isNaN(roundTrip) || roundTrip < 0) {
        return returnFormatter(false, 'Round Trip Price must be a valid non-negative number.');
      }

      // Resolve category name
      let categoryName = tier.categoryName || null;
      if (!categoryName) {
        const catMaster = await prisma.vehicleCategoryMaster.findFirst({
          where: {
            OR: [
              { id: catId },
              { name: { equals: catId, mode: 'insensitive' } },
            ],
          },
        });
        if (catMaster) {
          categoryName = catMaster.name;
        } else {
          const oldCat = await prisma.vehicleCategory.findFirst({
            where: {
              OR: [
                { id: catId },
                { name: { equals: catId, mode: 'insensitive' } },
              ],
            },
          });
          categoryName = oldCat?.name || catId;
        }
      }

      parsedFares.push({
        vehicleCategoryId: catId,
        categoryName,
        oneWayPrice: oneWay,
        roundTripPrice: roundTrip,
      });
    }

    // Create Route with child fares
    const newRoute = await prisma.intercityRoute.create({
      data: {
        merchantId,
        originCityId: originCity.id,
        destinationCityId: destinationCity.id,
        status: 'ACTIVE',
        fares: {
          create: parsedFares,
        },
      },
      include: {
        originCity: { include: { state: true } },
        destinationCity: { include: { state: true } },
        fares: true,
      },
    });

    return returnFormatter(true, 'Route created successfully.', formatRouteItem(newRoute));
  } catch (error) {
    console.error('createMerchantRouteHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 3. Get Route Detail by ID ───────────────────────────────────────────────
export const getMerchantRouteDetailHelper = async (merchantId, routeId) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const route = await prisma.intercityRoute.findFirst({
      where: { id: routeId, merchantId },
      include: {
        originCity: { include: { state: true } },
        destinationCity: { include: { state: true } },
        fares: true,
      },
    });

    if (!route) {
      return returnFormatter(false, 'Route not found.');
    }

    return returnFormatter(true, 'Route details fetched successfully.', formatRouteItem(route));
  } catch (error) {
    console.error('getMerchantRouteDetailHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 4. Update Route ─────────────────────────────────────────────────────────
export const updateMerchantRouteHelper = async (merchantId, routeId, payload = {}) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const existing = await prisma.intercityRoute.findFirst({
      where: { id: routeId, merchantId },
      include: { fares: true },
    });

    if (!existing) {
      return returnFormatter(false, 'Route not found.');
    }

    const updateData = {};

    if (payload.originCityId) {
      const city = await prisma.city.findFirst({
        where: {
          OR: [
            { id: String(payload.originCityId).trim() },
            { name: { equals: String(payload.originCityId).trim(), mode: 'insensitive' } },
          ],
        },
      });
      if (city) updateData.originCityId = city.id;
    }

    if (payload.destinationCityId) {
      const city = await prisma.city.findFirst({
        where: {
          OR: [
            { id: String(payload.destinationCityId).trim() },
            { name: { equals: String(payload.destinationCityId).trim(), mode: 'insensitive' } },
          ],
        },
      });
      if (city) updateData.destinationCityId = city.id;
    }

    if (payload.status) {
      const statusUpper = String(payload.status).trim().toUpperCase();
      if (!VALID_STATUSES.has(statusUpper)) {
        return returnFormatter(false, 'Status must be either ACTIVE or INACTIVE.');
      }
      updateData.status = statusUpper;
    }

    // Handle fares update if supplied
    if (Array.isArray(payload.vehicleCategoryPricing) && payload.vehicleCategoryPricing.length > 0) {
      // Delete existing and recreate
      await prisma.routeVehicleCategoryFare.deleteMany({
        where: { routeId },
      });

      const newFares = [];
      for (const tier of payload.vehicleCategoryPricing) {
        const catId = String(tier.vehicleCategoryId || '').trim();
        const oneWay = Number(tier.oneWayPrice || tier.oneWayFare || 0);
        const roundTrip = Number(tier.roundTripPrice || tier.roundTripFare || 0);

        let categoryName = tier.categoryName || null;
        if (!categoryName) {
          const catMaster = await prisma.vehicleCategoryMaster.findFirst({
            where: {
              OR: [{ id: catId }, { name: { equals: catId, mode: 'insensitive' } }],
            },
          });
          categoryName = catMaster?.name || catId;
        }

        newFares.push({
          routeId,
          vehicleCategoryId: catId,
          categoryName,
          oneWayPrice: oneWay,
          roundTripPrice: roundTrip,
        });
      }

      await prisma.routeVehicleCategoryFare.createMany({
        data: newFares,
      });
    }

    const updated = await prisma.intercityRoute.update({
      where: { id: routeId },
      data: updateData,
      include: {
        originCity: { include: { state: true } },
        destinationCity: { include: { state: true } },
        fares: true,
      },
    });

    return returnFormatter(true, 'Route updated successfully.', formatRouteItem(updated));
  } catch (error) {
    console.error('updateMerchantRouteHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 5. Toggle Route Status ──────────────────────────────────────────────────
export const updateMerchantRouteStatusHelper = async (merchantId, routeId, status) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const statusUpper = String(status || '').trim().toUpperCase();
    if (!VALID_STATUSES.has(statusUpper)) {
      return returnFormatter(false, 'Invalid status. Allowed: ACTIVE, INACTIVE.');
    }

    const existing = await prisma.intercityRoute.findFirst({
      where: { id: routeId, merchantId },
    });

    if (!existing) {
      return returnFormatter(false, 'Route not found.');
    }

    const updated = await prisma.intercityRoute.update({
      where: { id: routeId },
      data: { status: statusUpper },
      include: {
        originCity: { include: { state: true } },
        destinationCity: { include: { state: true } },
        fares: true,
      },
    });

    return returnFormatter(true, `Route marked as ${statusUpper.toLowerCase()}.`, formatRouteItem(updated));
  } catch (error) {
    console.error('updateMerchantRouteStatusHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 6. Delete Route ─────────────────────────────────────────────────────────
export const deleteMerchantRouteHelper = async (merchantId, routeId) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const existing = await prisma.intercityRoute.findFirst({
      where: { id: routeId, merchantId },
    });

    if (!existing) {
      return returnFormatter(false, 'Route not found.');
    }

    await prisma.intercityRoute.delete({
      where: { id: routeId },
    });

    return returnFormatter(true, 'Route deleted successfully.');
  } catch (error) {
    console.error('deleteMerchantRouteHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 7. Get Cities Master (City 1 & City 2 Dropdown) ──────────────────────────
export const getRouteCitiesHelper = async (query = {}) => {
  try {
    const search = String(query?.search || '').trim();

    const where = { isActive: true };

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { state: { name: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const cities = await prisma.city.findMany({
      where,
      include: { state: true },
      orderBy: { name: 'asc' },
    });

    const items = cities.map((c) => {
      const stateName = c.state?.name || '';
      return {
        id: c.id,
        name: c.name,
        stateName: stateName || null,
        latitude: c.latitude ? Number(c.latitude) : null,
        longitude: c.longitude ? Number(c.longitude) : null,
        address: stateName ? `${c.name}, ${stateName}` : c.name,
      };
    });

    return returnFormatter(true, 'Cities fetched successfully.', items);
  } catch (error) {
    console.error('getRouteCitiesHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 8. Get Vehicle Categories Master ─────────────────────────────────────────
export const getRouteVehicleCategoriesHelper = async (merchantId = null) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const [merchantCategories, globalCategories] = await Promise.all([
      prisma.vehicleCategoryMaster.findMany({
        where: {
          merchantId,
          isActive: true,
          status: 'ACTIVE',
        },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.vehicleCategoryMaster.findMany({
        where: {
          merchantId: null,
          status: 'ACTIVE',
        },
      }),
    ]);

    const globalMap = new Map();
    for (const g of globalCategories) {
      globalMap.set(g.name.toLowerCase(), g);
    }

    const items = merchantCategories.map((cat) => {
      const globalTemplate = globalMap.get(cat.name.toLowerCase());
      return {
        id: cat.id,
        name: cat.name,
        vehicleType: cat.vehicleType,
        icon: cat.vehicleIcon || cat.vehicleImage || globalTemplate?.vehicleIcon || globalTemplate?.vehicleImage || null,
      };
    });

    return returnFormatter(true, 'Vehicle categories fetched successfully.', items);
  } catch (error) {
    console.error('getRouteVehicleCategoriesHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 9. User Available Routes (Discovery & Filter Before Booking) ───────────────
export const getUserAvailableRoutesHelper = async (merchantId = null, query = {}) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'x-merchant-id header is required.');
    }

    const search = String(query.search || '').trim();
    const pickupCity = String(query.pickupCity || query.originCity || '').trim();
    const destinationCity = String(query.destinationCity || query.dropCity || '').trim();
    const vehicleCategoryId = String(query.vehicleCategoryId || '').trim();
    const tripType = String(query.tripType || query.tripMode || '').trim().toUpperCase();

    const rawLat = query.latitude ?? query.lat;
    const rawLng = query.longitude ?? query.lng ?? query.long;
    const userLat = rawLat !== undefined && rawLat !== null && rawLat !== '' ? Number(rawLat) : null;
    const userLng = rawLng !== undefined && rawLng !== null && rawLng !== '' ? Number(rawLng) : null;
    const hasUserCoords = userLat !== null && userLng !== null && !isNaN(userLat) && !isNaN(userLng);
    const userCoords = hasUserCoords ? { latitude: userLat, longitude: userLng } : null;

    const where = {
      status: 'ACTIVE',
    };

    if (merchantId) {
      where.merchantId = merchantId;
    }

    if (pickupCity) {
      where.OR = [
        { originCityId: pickupCity },
        { originCity: { name: { contains: pickupCity, mode: 'insensitive' } } },
      ];
    }

    if (destinationCity) {
      where.destinationCity = {
        name: { contains: destinationCity, mode: 'insensitive' },
      };
    }

    if (search) {
      where.OR = [
        { originCity: { name: { contains: search, mode: 'insensitive' } } },
        { destinationCity: { name: { contains: search, mode: 'insensitive' } } },
      ];
    }

    if (vehicleCategoryId) {
      where.fares = {
        some: { vehicleCategoryId },
      };
    }

    let routes = await prisma.intercityRoute.findMany({
      where,
      include: {
        originCity: { include: { state: true } },
        destinationCity: { include: { state: true } },
        fares: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (hasUserCoords) {
      routes.forEach((r) => {
        const aLat = r.originCity?.latitude ? Number(r.originCity.latitude) : null;
        const aLng = r.originCity?.longitude ? Number(r.originCity.longitude) : null;
        if (aLat !== null && aLng !== null && !isNaN(aLat) && !isNaN(aLng)) {
          r._computedDistanceKm = Math.round(haversineDistance(userCoords, { latitude: aLat, longitude: aLng }) * 10) / 10;
        } else {
          r._computedDistanceKm = Infinity;
        }
      });

      routes.sort((a, b) => a._computedDistanceKm - b._computedDistanceKm);
    }

    if (query.limit) {
      const limitNum = parseInt(query.limit, 10);
      if (!isNaN(limitNum) && limitNum > 0) {
        routes = routes.slice(0, limitNum);
      }
    }

    const items = routes.map((r) => {
      const formatted = formatUserRouteItem(r, userCoords);
      // If tripType specified, optionally format specific fare
      if (tripType === 'ONE_WAY' || tripType === 'ROUND_TRIP') {
        formatted.selectedTripType = tripType;
      }
      return formatted;
    });

    return returnFormatter(true, 'Available routes fetched successfully.', { items });
  } catch (error) {
    console.error('getUserAvailableRoutesHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

