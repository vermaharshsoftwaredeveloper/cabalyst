import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import {
  formatTourPackageEnquiryItem,
  formatTourPackageEnquiryListResponse,
} from '../../../formatters/merchant/tourPackage/tourPackageEnquiry.formatter.js';
import { sendPushNotification } from '../../../services/pushNotification.service.js';

const VALID_ENQUIRY_STATUSES = new Set(['NEW', 'CONTACTED', 'CONVERTED', 'CANCELLED']);

// ─── 1. Submit Package Enquiry (Public / User) ─────────────────────────────────
export const submitPackageEnquiryHelper = async (payload = {}) => {
  try {
    const {
      packageId,
      customerName,
      phoneNumber,
      email,
      travelDate,
      numberOfTravellers,
      pickupLocation,
      message,
    } = payload;

    if (!packageId) {
      return returnFormatter(false, 'Package ID is required.');
    }

    const cleanName = String(customerName || '').trim();
    if (!cleanName) {
      return returnFormatter(false, 'Customer name is required.');
    }

    const cleanPhone = String(phoneNumber || '').trim();
    if (!cleanPhone) {
      return returnFormatter(false, 'Phone number is required.');
    }

    // Resolve tour package
    const pkg = await prisma.tourPackage.findFirst({
      where: { id: String(packageId).trim(), status: 'ACTIVE' },
      include: { state: true },
    });

    if (!pkg) {
      return returnFormatter(false, 'Tour package not found or is currently inactive.');
    }

    // ── Optional Fields Sanitization ──
    // 1. travelDate (optional: parses valid date string, otherwise null)
    let parsedTravelDate = null;
    if (travelDate && String(travelDate).trim()) {
      const d = new Date(travelDate);
      if (!isNaN(d.getTime())) {
        parsedTravelDate = d;
      }
    }

    // 2. numberOfTravellers (optional: defaults to 1)
    let numTravellers = 1;
    if (
      numberOfTravellers !== undefined &&
      numberOfTravellers !== null &&
      String(numberOfTravellers).trim() !== ''
    ) {
      const parsed = parseInt(numberOfTravellers, 10);
      if (!isNaN(parsed) && parsed > 0) {
        numTravellers = parsed;
      }
    }

    // 3. email (optional: non-empty trimmed string or null)
    const cleanEmail = email && String(email).trim() ? String(email).trim() : null;

    // 4. pickupLocation (optional: non-empty trimmed string or null)
    const cleanPickupLocation =
      pickupLocation && String(pickupLocation).trim() ? String(pickupLocation).trim() : null;

    // 5. message (optional: non-empty trimmed string or null)
    const cleanMessage = message && String(message).trim() ? String(message).trim() : null;

    // Generate sequential enquiry ID
    const count = await prisma.tourPackageEnquiry.count({
      where: { merchantId: pkg.merchantId },
    });
    const enquiryId = `PKG-${9201 + count}`;

    const enquiry = await prisma.tourPackageEnquiry.create({
      data: {
        enquiryId,
        merchantId: pkg.merchantId,
        packageId: pkg.id,
        customerName: cleanName,
        phoneNumber: cleanPhone,
        email: cleanEmail,
        travelDate: parsedTravelDate,
        numberOfTravellers: numTravellers,
        pickupLocation: cleanPickupLocation,
        message: cleanMessage,
        status: 'NEW',
      },
      include: {
        package: {
          include: { state: true },
        },
      },
    });

    // Notify Merchant Admins asynchronously
    try {
      const merchantAdmins = await prisma.user.findMany({
        where: {
          merchantId: pkg.merchantId,
          userRole: { in: ['MERCHANT_OWNER', 'MERCHANT_ADMIN'] },
          isDeleted: false,
        },
        select: { uid: true, deviceToken: true },
      });

      for (const admin of merchantAdmins) {
        if (admin.deviceToken) {
          sendPushNotification(
            admin.deviceToken,
            'New Tour Package Enquiry!',
            `New enquiry #${enquiryId} from ${cleanName} for "${pkg.name}".`,
            { enquiryId, packageId: pkg.id, type: 'TOUR_PACKAGE_ENQUIRY' }
          ).catch((e) => console.error('Admin push notification error:', e.message));
        }
      }
    } catch (notifErr) {
      console.error('Failed to dispatch notification to merchant admin:', notifErr.message);
    }

    return returnFormatter(
      true,
      'Enquiry submitted successfully. The tour operator will contact you shortly.',
      formatTourPackageEnquiryItem(enquiry)
    );
  } catch (error) {
    console.error('submitPackageEnquiryHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 2. Get Merchant Package Enquiries (Table List & Overview Cards) ───────────
export const getMerchantPackageEnquiriesHelper = async (merchantId, query = {}) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const page = Math.max(1, parseInt(query.page || '1', 10));
    const limit = Math.max(1, Math.min(100, parseInt(query.limit || '10', 10)));
    const skip = (page - 1) * limit;

    const search = String(query.search || '').trim();
    const status = String(query.status || '').trim().toUpperCase();
    const packageId = String(query.packageId || '').trim();

    // Summary counts (unfiltered for merchant overview cards)
    const [totalEnquiries, newEnquiries, contactedEnquiries, convertedEnquiries, cancelledEnquiries] =
      await Promise.all([
        prisma.tourPackageEnquiry.count({ where: { merchantId } }),
        prisma.tourPackageEnquiry.count({ where: { merchantId, status: 'NEW' } }),
        prisma.tourPackageEnquiry.count({ where: { merchantId, status: 'CONTACTED' } }),
        prisma.tourPackageEnquiry.count({ where: { merchantId, status: 'CONVERTED' } }),
        prisma.tourPackageEnquiry.count({ where: { merchantId, status: 'CANCELLED' } }),
      ]);

    // Build filter
    const where = { merchantId };

    if (status && status !== 'ALL' && VALID_ENQUIRY_STATUSES.has(status)) {
      where.status = status;
    }

    if (packageId && packageId !== 'ALL') {
      where.packageId = packageId;
    }

    if (search) {
      where.OR = [
        { customerName: { contains: search, mode: 'insensitive' } },
        { phoneNumber: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { enquiryId: { contains: search, mode: 'insensitive' } },
        { package: { name: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const sortBy = query.sortBy === 'customerName'
      ? 'customerName'
      : query.sortBy === 'travelDate'
      ? 'travelDate'
      : 'createdAt';
    const sortOrder = String(query.sortOrder || '').toLowerCase() === 'asc' ? 'asc' : 'desc';

    const [total, enquiries] = await Promise.all([
      prisma.tourPackageEnquiry.count({ where }),
      prisma.tourPackageEnquiry.findMany({
        where,
        include: {
          package: {
            include: { state: true },
          },
        },
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
      }),
    ]);

    const data = formatTourPackageEnquiryListResponse({
      enquiries,
      total,
      page,
      limit,
      summary: {
        totalEnquiries,
        newEnquiries,
        contactedEnquiries,
        convertedEnquiries,
        cancelledEnquiries,
      },
    });

    return returnFormatter(true, 'Package enquiries fetched successfully.', data);
  } catch (error) {
    console.error('getMerchantPackageEnquiriesHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 3. Get Single Package Enquiry Detail ─────────────────────────────────────
export const getMerchantPackageEnquiryDetailHelper = async (merchantId, enquiryId) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const enquiry = await prisma.tourPackageEnquiry.findFirst({
      where: {
        id: enquiryId,
        merchantId,
      },
      include: {
        package: {
          include: { state: true },
        },
      },
    });

    if (!enquiry) {
      return returnFormatter(false, 'Package enquiry not found.');
    }

    return returnFormatter(true, 'Enquiry details fetched successfully.', formatTourPackageEnquiryItem(enquiry));
  } catch (error) {
    console.error('getMerchantPackageEnquiryDetailHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 4. Update Package Enquiry Status ─────────────────────────────────────────
export const updatePackageEnquiryStatusHelper = async (merchantId, enquiryId, status) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const statusUpper = String(status || '').trim().toUpperCase();
    if (!VALID_ENQUIRY_STATUSES.has(statusUpper)) {
      return returnFormatter(false, `Invalid status. Allowed: ${Array.from(VALID_ENQUIRY_STATUSES).join(', ')}`);
    }

    const existing = await prisma.tourPackageEnquiry.findFirst({
      where: { id: enquiryId, merchantId },
    });

    if (!existing) {
      return returnFormatter(false, 'Package enquiry not found.');
    }

    const updated = await prisma.tourPackageEnquiry.update({
      where: { id: enquiryId },
      data: { status: statusUpper },
      include: {
        package: {
          include: { state: true },
        },
      },
    });

    return returnFormatter(true, `Enquiry marked as ${statusUpper}.`, formatTourPackageEnquiryItem(updated));
  } catch (error) {
    console.error('updatePackageEnquiryStatusHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

