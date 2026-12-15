import { haversineDistance } from '../../../utils/geospatial.js';

const formatDate = (date) => {
  if (!date) return null;
  const d = new Date(date);
  if (isNaN(d.getTime())) return null;
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
};

const formatPriceINR = (amount) => {
  const num = Number(amount || 0);
  return `₹${num.toLocaleString('en-IN')}`;
};

export const formatRouteItem = (route) => {
  if (!route) return null;

  const originName = route.originCity?.name || 'Origin';
  const originState = route.originCity?.state?.name || '';
  const originAddress = originState ? `${originName}, ${originState}` : originName;

  const destName = route.destinationCity?.name || 'Destination';
  const destState = route.destinationCity?.state?.name || '';
  const destAddress = destState ? `${destName}, ${destState}` : destName;

  const fares = (route.fares || []).map((f) => {
    const oneWay = Number(f.oneWayPrice || 0);
    const roundTrip = Number(f.roundTripPrice || 0);
    return {
      id: f.id,
      vehicleCategoryId: f.vehicleCategoryId,
      categoryName: f.categoryName,
      oneWayPrice: oneWay,
      formattedOneWayPrice: formatPriceINR(oneWay),
      roundTripPrice: roundTrip,
      formattedRoundTripPrice: formatPriceINR(roundTrip),
    };
  });

  const fareBadges = fares.map((f) => ({
    category: f.categoryName,
    label: `${f.categoryName}: ₹${f.oneWayPrice} / ₹${f.roundTripPrice}`,
  }));

  return {
    id: route.id,
    routeLabel: `${originName} → ${destName}`,
    originCity: {
      id: route.originCity?.id || route.originCityId,
      name: originName,
      stateName: originState || null,
      latitude: route.originCity?.latitude ? Number(route.originCity.latitude) : null,
      longitude: route.originCity?.longitude ? Number(route.originCity.longitude) : null,
      address: originAddress,
    },
    destinationCity: {
      id: route.destinationCity?.id || route.destinationCityId,
      name: destName,
      stateName: destState || null,
      latitude: route.destinationCity?.latitude ? Number(route.destinationCity.latitude) : null,
      longitude: route.destinationCity?.longitude ? Number(route.destinationCity.longitude) : null,
      address: destAddress,
    },
    status: route.status,
    fares,
    fareBadges,
    addedDate: formatDate(route.createdAt),
    createdAt: route.createdAt,
    updatedAt: route.updatedAt,
  };
};

export const formatRoutesListResponse = ({
  routes,
  total,
  page,
  limit,
  summary,
}) => ({
  summary: {
    totalRoutes: summary?.totalRoutes ?? total,
    activeRoutes: summary?.activeRoutes ?? 0,
    inactiveRoutes: summary?.inactiveRoutes ?? 0,
    availableCategories: summary?.availableCategories ?? 0,
  },
  items: routes.map(formatRouteItem),
  pagination: {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit) || 1,
  },
});

export const formatUserRouteItem = (route, userCoords = null) => {
  if (!route) return null;

  const originName = route.originCity?.name || 'Origin';
  const originState = route.originCity?.state?.name || '';
  const originAddress = originState ? `${originName}, ${originState}` : originName;

  const destName = route.destinationCity?.name || 'Destination';
  const destState = route.destinationCity?.state?.name || '';
  const destAddress = destState ? `${destName}, ${destState}` : destName;

  const fares = (route.fares || []).map((f) => {
    const oneWay = Number(f.oneWayPrice || 0);
    const roundTrip = Number(f.roundTripPrice || 0);
    return {
      vehicleCategoryId: f.vehicleCategoryId,
      categoryName: f.categoryName,
      oneWayPrice: oneWay,
      formattedOneWayPrice: formatPriceINR(oneWay),
      roundTripPrice: roundTrip,
      formattedRoundTripPrice: formatPriceINR(roundTrip),
    };
  });

  const originLat = route.originCity?.latitude ? Number(route.originCity.latitude) : null;
  const originLng = route.originCity?.longitude ? Number(route.originCity.longitude) : null;

  let distanceToOriginKm = null;
  if (userCoords && userCoords.latitude !== null && userCoords.longitude !== null && originLat !== null && originLng !== null) {
    if (typeof route._computedDistanceKm === 'number' && route._computedDistanceKm !== Infinity) {
      distanceToOriginKm = route._computedDistanceKm;
    } else {
      distanceToOriginKm = Math.round(haversineDistance(userCoords, { latitude: originLat, longitude: originLng }) * 10) / 10;
    }
  }

  const result = {
    routeId: route.id,
    routeLabel: `${originName} → ${destName}`,
    origin: {
      cityId: route.originCity?.id || route.originCityId,
      cityName: originName,
      stateName: originState || null,
      latitude: originLat,
      longitude: originLng,
      address: originAddress,
    },
    destination: {
      cityId: route.destinationCity?.id || route.destinationCityId,
      cityName: destName,
      stateName: destState || null,
      latitude: route.destinationCity?.latitude ? Number(route.destinationCity.latitude) : null,
      longitude: route.destinationCity?.longitude ? Number(route.destinationCity.longitude) : null,
      address: destAddress,
    },
    fares,
  };

  if (distanceToOriginKm !== null) {
    result.distanceToOriginKm = distanceToOriginKm;
  }

  return result;
};

