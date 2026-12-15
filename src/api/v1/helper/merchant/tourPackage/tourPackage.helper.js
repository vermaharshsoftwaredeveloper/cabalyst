import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import {
  formatTourPackageItem,
  formatTourPackagesListResponse,
} from '../../../formatters/merchant/tourPackage/tourPackage.formatter.js';

const VALID_STATUSES = new Set(['ACTIVE', 'INACTIVE']);
const PRESET_DURATIONS = ['1N/2D', '2N/3D', '3N/4D', '4N/5D', '5N/6D', '6N/7D', '7N/8D'];

// ─── 1. Get Tour Packages List & Summary ──────────────────────────────────────
export const getMerchantTourPackagesHelper = async (merchantId, query = {}) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const page = Math.max(1, parseInt(query.page || '1', 10));
    const limit = Math.max(1, Math.min(100, parseInt(query.limit || '10', 10)));
    const skip = (page - 1) * limit;

    const search = String(query.search || '').trim();
    const status = String(query.status || '').trim().toUpperCase();
    const stateId = String(query.stateId || query.state || '').trim();
    const duration = String(query.duration || '').trim();

    // Summary queries (unfiltered for merchant overview cards)
    const [totalPackages, activePackages, inactivePackages, coveredStatesRaw, allStates] = await Promise.all([
      prisma.tourPackage.count({ where: { merchantId } }),
      prisma.tourPackage.count({ where: { merchantId, status: 'ACTIVE' } }),
      prisma.tourPackage.count({ where: { merchantId, status: 'INACTIVE' } }),
      prisma.tourPackage.findMany({
        where: { merchantId, stateId: { not: null } },
        select: { stateId: true },
        distinct: ['stateId'],
      }),
      prisma.state.findMany({
        select: { id: true, name: true, code: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    const coveredStates = coveredStatesRaw.length;

    // Filter construction
    const where = { merchantId };

    if (status && status !== 'ALL' && VALID_STATUSES.has(status)) {
      where.status = status;
    }

    if (stateId && stateId !== 'ALL') {
      where.OR = [
        { stateId: stateId },
        { state: { name: { equals: stateId, mode: 'insensitive' } } },
      ];
    }

    if (duration && duration !== 'ALL') {
      where.duration = { equals: duration, mode: 'insensitive' };
    }

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { placesCovered: { contains: search, mode: 'insensitive' } },
        { state: { name: { contains: search, mode: 'insensitive' } } },
      ];
    }

    // Sort order
    const sortBy = query.sortBy === 'name'
      ? 'name'
      : query.sortBy === 'startingPrice'
      ? 'startingPrice'
      : query.sortBy === 'duration'
      ? 'duration'
      : 'createdAt';
    const sortOrder = String(query.sortOrder || '').toLowerCase() === 'asc' ? 'asc' : 'desc';

    const [total, packages] = await Promise.all([
      prisma.tourPackage.count({ where }),
      prisma.tourPackage.findMany({
        where,
        include: { state: true },
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
      }),
    ]);

    const data = formatTourPackagesListResponse({
      packages,
      total,
      page,
      limit,
      summary: {
        totalPackages,
        activePackages,
        inactivePackages,
        coveredStates,
      },
      availableStates: allStates,
      availableDurations: PRESET_DURATIONS,
    });

    return returnFormatter(true, 'Tour packages fetched successfully.', data);
  } catch (error) {
    console.error('getMerchantTourPackagesHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 2. Create Tour Package ───────────────────────────────────────────────────
export const createMerchantTourPackageHelper = async (merchantId, payload = {}) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const {
      name,
      imageUrl,
      duration,
      startingPrice,
      stateId,
      placesCovered,
      description,
    } = payload;

    // Mandatory validations
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      return returnFormatter(false, 'Plan Name is required.');
    }

    const cleanDuration = String(duration || '').trim();
    if (!cleanDuration) {
      return returnFormatter(false, 'Duration is required (e.g. 4N/5D).');
    }

    const numPrice = Number(startingPrice);
    if (isNaN(numPrice) || numPrice < 0) {
      return returnFormatter(false, 'A valid Starting Price is required.');
    }

    const cleanDesc = String(description || '').trim();
    if (!cleanDesc) {
      return returnFormatter(false, 'Description is required.');
    }

    // Optional state validation
    let resolvedStateId = null;
    if (stateId) {
      const state = await prisma.state.findFirst({
        where: {
          OR: [
            { id: String(stateId).trim() },
            { name: { equals: String(stateId).trim(), mode: 'insensitive' } },
          ],
        },
      });
      if (state) {
        resolvedStateId = state.id;
      }
    }

    const newPackage = await prisma.tourPackage.create({
      data: {
        merchantId,
        name: cleanName,
        imageUrl: imageUrl ? String(imageUrl).trim() : null,
        duration: cleanDuration,
        startingPrice: numPrice,
        stateId: resolvedStateId,
        placesCovered: placesCovered ? String(placesCovered).trim() : null,
        description: cleanDesc,
        status: 'ACTIVE',
      },
      include: { state: true },
    });

    return returnFormatter(true, 'Tour package created successfully.', formatTourPackageItem(newPackage));
  } catch (error) {
    console.error('createMerchantTourPackageHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 3. Get Tour Package Detail ───────────────────────────────────────────────
export const getMerchantTourPackageDetailHelper = async (merchantId, packageId) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const pkg = await prisma.tourPackage.findFirst({
      where: {
        id: packageId,
        merchantId,
      },
      include: { state: true },
    });

    if (!pkg) {
      return returnFormatter(false, 'Tour package not found.');
    }

    return returnFormatter(true, 'Tour package details fetched successfully.', formatTourPackageItem(pkg));
  } catch (error) {
    console.error('getMerchantTourPackageDetailHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 4. Update Tour Package ───────────────────────────────────────────────────
export const updateMerchantTourPackageHelper = async (merchantId, packageId, payload = {}) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const existing = await prisma.tourPackage.findFirst({
      where: { id: packageId, merchantId },
    });

    if (!existing) {
      return returnFormatter(false, 'Tour package not found.');
    }

    const updateData = {};

    if (payload.name !== undefined) {
      const cleanName = String(payload.name || '').trim();
      if (!cleanName) return returnFormatter(false, 'Plan Name cannot be empty.');
      updateData.name = cleanName;
    }

    if (payload.imageUrl !== undefined) {
      updateData.imageUrl = payload.imageUrl ? String(payload.imageUrl).trim() : null;
    }

    if (payload.duration !== undefined) {
      const cleanDuration = String(payload.duration || '').trim();
      if (!cleanDuration) return returnFormatter(false, 'Duration cannot be empty.');
      updateData.duration = cleanDuration;
    }

    if (payload.startingPrice !== undefined) {
      const numPrice = Number(payload.startingPrice);
      if (isNaN(numPrice) || numPrice < 0) return returnFormatter(false, 'Starting Price must be a valid number.');
      updateData.startingPrice = numPrice;
    }

    if (payload.placesCovered !== undefined) {
      updateData.placesCovered = payload.placesCovered ? String(payload.placesCovered).trim() : null;
    }

    if (payload.description !== undefined) {
      const cleanDesc = String(payload.description || '').trim();
      if (!cleanDesc) return returnFormatter(false, 'Description cannot be empty.');
      updateData.description = cleanDesc;
    }

    if (payload.status !== undefined) {
      const statusUpper = String(payload.status).trim().toUpperCase();
      if (!VALID_STATUSES.has(statusUpper)) {
        return returnFormatter(false, 'Status must be either ACTIVE or INACTIVE.');
      }
      updateData.status = statusUpper;
    }

    if (payload.stateId !== undefined) {
      if (!payload.stateId) {
        updateData.stateId = null;
      } else {
        const state = await prisma.state.findFirst({
          where: {
            OR: [
              { id: String(payload.stateId).trim() },
              { name: { equals: String(payload.stateId).trim(), mode: 'insensitive' } },
            ],
          },
        });
        updateData.stateId = state ? state.id : null;
      }
    }

    const updated = await prisma.tourPackage.update({
      where: { id: packageId },
      data: updateData,
      include: { state: true },
    });

    return returnFormatter(true, 'Tour package updated successfully.', formatTourPackageItem(updated));
  } catch (error) {
    console.error('updateMerchantTourPackageHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 5. Update Status Only (Toggle Switch) ────────────────────────────────────
export const updateMerchantTourPackageStatusHelper = async (merchantId, packageId, status) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const statusUpper = String(status || '').trim().toUpperCase();
    if (!VALID_STATUSES.has(statusUpper)) {
      return returnFormatter(false, 'Invalid status. Use ACTIVE or INACTIVE.');
    }

    const existing = await prisma.tourPackage.findFirst({
      where: { id: packageId, merchantId },
    });

    if (!existing) {
      return returnFormatter(false, 'Tour package not found.');
    }

    const updated = await prisma.tourPackage.update({
      where: { id: packageId },
      data: { status: statusUpper },
      include: { state: true },
    });

    return returnFormatter(true, `Tour package marked as ${statusUpper.toLowerCase()}.`, formatTourPackageItem(updated));
  } catch (error) {
    console.error('updateMerchantTourPackageStatusHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 6. Delete Tour Package ───────────────────────────────────────────────────
export const deleteMerchantTourPackageHelper = async (merchantId, packageId) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const existing = await prisma.tourPackage.findFirst({
      where: { id: packageId, merchantId },
    });

    if (!existing) {
      return returnFormatter(false, 'Tour package not found.');
    }

    await prisma.tourPackage.delete({
      where: { id: packageId },
    });

    return returnFormatter(true, 'Tour package deleted successfully.');
  } catch (error) {
    console.error('deleteMerchantTourPackageHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 7. Get States Master for Dropdown ─────────────────────────────────────────
export const getTourPackageStatesHelper = async () => {
  try {
    const states = await prisma.state.findMany({
      select: { id: true, name: true, code: true },
      orderBy: { name: 'asc' },
    });
    return returnFormatter(true, 'States fetched successfully.', states);
  } catch (error) {
    console.error('getTourPackageStatesHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 8. Get Public Tour Packages (Website/Customer Facing) ────────────────────
export const getPublicTourPackagesHelper = async (merchantId, query = {}) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant ID is required. Please pass x-merchant-id in the header.');
    }

    const merchant = await prisma.merchant.findUnique({
      where: { merchantId },
      select: { merchantId: true, status: true },
    });

    if (!merchant || merchant.status !== 'ACTIVE') {
      return returnFormatter(false, 'Merchant not found or inactive.');
    }

    // Dynamic pagination detection: if frontend passes no page/limit (or limit=ALL), return all records
    const hasPagination =
      (query.page !== undefined && query.page !== null && String(query.page).trim() !== '') ||
      (query.limit !== undefined && query.limit !== null && String(query.limit).trim() !== '' && String(query.limit).toUpperCase() !== 'ALL');

    let page = 1;
    let limit = 0;
    let skip = undefined;
    let take = undefined;

    if (hasPagination) {
      page = Math.max(1, parseInt(query.page || '1', 10));
      limit = Math.max(1, Math.min(100, parseInt(query.limit || '10', 10)));
      skip = (page - 1) * limit;
      take = limit;
    }

    const search = String(query.search || '').trim();
    const stateId = String(query.stateId || query.state || '').trim();
    const duration = String(query.duration || '').trim();

    const where = {
      merchantId,
      status: 'ACTIVE',
    };

    if (stateId && stateId !== 'ALL') {
      where.OR = [
        { stateId: stateId },
        { state: { name: { equals: stateId, mode: 'insensitive' } } },
      ];
    }

    if (duration && duration !== 'ALL') {
      where.duration = { equals: duration, mode: 'insensitive' };
    }

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { placesCovered: { contains: search, mode: 'insensitive' } },
        { state: { name: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const sortBy = query.sortBy === 'name'
      ? 'name'
      : query.sortBy === 'startingPrice'
      ? 'startingPrice'
      : query.sortBy === 'duration'
      ? 'duration'
      : 'createdAt';
    const sortOrder = String(query.sortOrder || '').toLowerCase() === 'asc' ? 'asc' : 'desc';

    const findOptions = {
      where,
      include: { state: true },
      orderBy: { [sortBy]: sortOrder },
    };

    if (hasPagination) {
      findOptions.skip = skip;
      findOptions.take = take;
    }

    const [total, packages, states] = await Promise.all([
      prisma.tourPackage.count({ where }),
      prisma.tourPackage.findMany(findOptions),
      prisma.state.findMany({
        where: {
          tourPackages: {
            some: { merchantId, status: 'ACTIVE' },
          },
        },
        select: { id: true, name: true, code: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    const formattedItems = packages.map(formatTourPackageItem);

    const paginationResponse = hasPagination
      ? {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit) || 1,
        }
      : {
          page: 1,
          limit: total,
          total,
          totalPages: 1,
        };

    return returnFormatter(true, 'Tour packages fetched successfully.', {
      items: formattedItems,
      pagination: paginationResponse,
      availableStates: states,
      availableDurations: PRESET_DURATIONS,
    });
  } catch (error) {
    console.error('getPublicTourPackagesHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 9. Get Public Tour Package Detail ────────────────────────────────────────
export const getPublicTourPackageDetailHelper = async (packageId, merchantId = null) => {
  try {
    const where = {
      id: packageId,
      status: 'ACTIVE',
    };

    if (merchantId) {
      where.merchantId = merchantId;
    }

    const pkg = await prisma.tourPackage.findFirst({
      where,
      include: { state: true },
    });

    if (!pkg) {
      return returnFormatter(false, 'Tour package not found or inactive.');
    }

    return returnFormatter(true, 'Tour package details fetched successfully.', formatTourPackageItem(pkg));
  } catch (error) {
    console.error('getPublicTourPackageDetailHelper error:', error);
    return returnFormatter(false, error.message);
  }
};
