import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import {
  formatLeadFieldsResponse,
  formatLeadItem,
  formatLeadsListResponse,
} from '../../../formatters/merchant/lead/merchantLead.formatter.js';

const VALID_LEAD_STATUSES = new Set([
  'NEW',
  'CONTACTED',
  'IN_PROGRESS',
  'QUALIFIED',
  'CONVERTED',
  'REJECTED',
]);

const parseDateFilter = (dateStr, isEndOfDay = false) => {
  if (!dateStr) return null;
  const trimmed = String(dateStr).trim();

  // Support DD/MM/YYYY
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) {
    const [day, month, year] = trimmed.split('/').map(Number);
    const date = new Date(year, month - 1, day, isEndOfDay ? 23 : 0, isEndOfDay ? 59 : 0, isEndOfDay ? 59 : 0, isEndOfDay ? 999 : 0);
    return isNaN(date.getTime()) ? null : date;
  }

  // Support YYYY-MM-DD
  const date = new Date(trimmed);
  if (isNaN(date.getTime())) return null;
  if (isEndOfDay) {
    date.setHours(23, 59, 59, 999);
  } else {
    date.setHours(0, 0, 0, 0);
  }
  return date;
};

/**
 * Ensure merchant has default field records and settings initialized.
 */
const ensureMerchantDefaults = async (merchantId) => {
  const [masterFields, merchantFields, setting] = await Promise.all([
    prisma.leadMasterField.findMany({ orderBy: { displayOrder: 'asc' } }),
    prisma.merchantLeadField.findMany({ where: { merchantId } }),
    prisma.merchantLeadSetting.findUnique({ where: { merchantId } }),
  ]);

  let currentSetting = setting;
  if (!currentSetting) {
    currentSetting = await prisma.merchantLeadSetting.create({
      data: {
        merchantId,
        verifyViaOtp: false,
      },
    });
  }

  const existingKeys = new Set(merchantFields.map((f) => f.fieldKey));
  const missingMasters = masterFields.filter((mf) => !existingKeys.has(mf.fieldKey));

  if (missingMasters.length > 0) {
    await prisma.merchantLeadField.createMany({
      data: missingMasters.map((mf) => ({
        merchantId,
        fieldKey: mf.fieldKey,
        showInForm: mf.defaultShowInForm,
        isRequired: mf.isRequired,
        displayOrder: mf.displayOrder,
      })),
      skipDuplicates: true,
    });
  }

  const updatedMerchantFields = await prisma.merchantLeadField.findMany({
    where: { merchantId },
  });

  return {
    masterFields,
    merchantFields: updatedMerchantFields,
    setting: currentSetting,
  };
};

// ─── 1. Get Fields Configuration ──────────────────────────────────────────────
export const getMerchantLeadFieldsHelper = async (merchantId) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const { masterFields, merchantFields, setting } = await ensureMerchantDefaults(merchantId);
    const data = formatLeadFieldsResponse(masterFields, merchantFields, setting);

    return returnFormatter(true, 'Enquiry fields fetched successfully.', data);
  } catch (error) {
    console.error('getMerchantLeadFieldsHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 2. Update Fields Configuration ───────────────────────────────────────────
export const updateMerchantLeadFieldsHelper = async (merchantId, payload = {}) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const { fields = [], verifyViaOtp, notifyEmail } = payload;

    // 1. Update MerchantLeadSetting if provided
    const settingUpdateData = {};
    if (typeof verifyViaOtp === 'boolean') {
      settingUpdateData.verifyViaOtp = verifyViaOtp;
    }
    if (notifyEmail !== undefined) {
      settingUpdateData.notifyEmail = notifyEmail ? String(notifyEmail).trim() : null;
    }

    if (Object.keys(settingUpdateData).length > 0) {
      await prisma.merchantLeadSetting.upsert({
        where: { merchantId },
        update: settingUpdateData,
        create: {
          merchantId,
          verifyViaOtp: Boolean(verifyViaOtp),
          notifyEmail: settingUpdateData.notifyEmail || null,
        },
      });
    }

    // 2. Update specific MerchantLeadFields if provided
    if (Array.isArray(fields) && fields.length > 0) {
      const masterFields = await prisma.leadMasterField.findMany();
      const masterMap = new Map(masterFields.map((m) => [m.fieldKey, m]));

      for (const f of fields) {
        if (!f.fieldKey) continue;
        const master = masterMap.get(f.fieldKey);
        if (!master) continue;

        // Core required fields (e.g. customerName, phoneNumber) cannot be disabled
        const isCoreRequired = master.isRequired;
        const targetShowInForm = isCoreRequired ? true : (f.showInForm !== undefined ? Boolean(f.showInForm) : undefined);
        const targetIsRequired = isCoreRequired ? true : (f.isRequired !== undefined ? Boolean(f.isRequired) : undefined);

        const updateData = {};
        if (targetShowInForm !== undefined) updateData.showInForm = targetShowInForm;
        if (targetIsRequired !== undefined) updateData.isRequired = targetIsRequired;
        if (f.displayOrder !== undefined && Number.isInteger(f.displayOrder)) {
          updateData.displayOrder = f.displayOrder;
        }

        await prisma.merchantLeadField.upsert({
          where: {
            merchantId_fieldKey: {
              merchantId,
              fieldKey: f.fieldKey,
            },
          },
          update: updateData,
          create: {
            merchantId,
            fieldKey: f.fieldKey,
            showInForm: targetShowInForm ?? master.defaultShowInForm,
            isRequired: targetIsRequired ?? master.isRequired,
            displayOrder: updateData.displayOrder ?? master.displayOrder,
          },
        });
      }
    }

    const { masterFields: allMasters, merchantFields: allMerchantFields, setting } = await ensureMerchantDefaults(merchantId);
    const data = formatLeadFieldsResponse(allMasters, allMerchantFields, setting);

    return returnFormatter(true, 'Enquiry fields updated successfully.', data);
  } catch (error) {
    console.error('updateMerchantLeadFieldsHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 3. Reset Fields to Default ───────────────────────────────────────────────
export const resetMerchantLeadFieldsHelper = async (merchantId) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const masterFields = await prisma.leadMasterField.findMany({
      orderBy: { displayOrder: 'asc' },
    });

    for (const master of masterFields) {
      await prisma.merchantLeadField.upsert({
        where: {
          merchantId_fieldKey: {
            merchantId,
            fieldKey: master.fieldKey,
          },
        },
        update: {
          showInForm: master.defaultShowInForm,
          isRequired: master.isRequired,
          displayOrder: master.displayOrder,
        },
        create: {
          merchantId,
          fieldKey: master.fieldKey,
          showInForm: master.defaultShowInForm,
          isRequired: master.isRequired,
          displayOrder: master.displayOrder,
        },
      });
    }

    const setting = await prisma.merchantLeadSetting.upsert({
      where: { merchantId },
      update: { verifyViaOtp: false },
      create: { merchantId, verifyViaOtp: false },
    });

    const merchantFields = await prisma.merchantLeadField.findMany({
      where: { merchantId },
    });

    const data = formatLeadFieldsResponse(masterFields, merchantFields, setting);
    return returnFormatter(true, 'Enquiry fields reset to defaults successfully.', data);
  } catch (error) {
    console.error('resetMerchantLeadFieldsHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 4. Enable All Fields ─────────────────────────────────────────────────────
export const enableAllMerchantLeadFieldsHelper = async (merchantId) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    await prisma.merchantLeadField.updateMany({
      where: { merchantId },
      data: { showInForm: true },
    });

    const { masterFields, merchantFields, setting } = await ensureMerchantDefaults(merchantId);
    const data = formatLeadFieldsResponse(masterFields, merchantFields, setting);

    return returnFormatter(true, 'All enquiry fields enabled successfully.', data);
  } catch (error) {
    console.error('enableAllMerchantLeadFieldsHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 5. Get Leads List (Table View) ───────────────────────────────────────────
export const getMerchantLeadsListHelper = async (merchantId, query = {}) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const page = Math.max(1, parseInt(query.page || '1', 10));
    const limit = Math.max(1, Math.min(100, parseInt(query.limit || '10', 10)));
    const skip = (page - 1) * limit;

    const search = String(query.search || '').trim();
    const status = String(query.status || '').trim().toUpperCase();
    const dateFrom = parseDateFilter(query.dateFrom || query.startDate, false);
    const dateTo = parseDateFilter(query.dateTo || query.endDate, true);

    const where = {
      merchantId,
    };

    if (status && status !== 'ALL' && VALID_LEAD_STATUSES.has(status)) {
      where.status = status;
    }

    if (dateFrom || dateTo) {
      where.createdAt = {
        ...(dateFrom ? { gte: dateFrom } : {}),
        ...(dateTo ? { lte: dateTo } : {}),
      };
    }

    if (search) {
      where.OR = [
        { customerName: { contains: search, mode: 'insensitive' } },
        { phoneNumber: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { cityFrom: { contains: search, mode: 'insensitive' } },
        { cityTo: { contains: search, mode: 'insensitive' } },
        { subject: { contains: search, mode: 'insensitive' } },
        { city: { contains: search, mode: 'insensitive' } },
        { company: { contains: search, mode: 'insensitive' } },
        { message: { contains: search, mode: 'insensitive' } },
        { enquiryId: { contains: search, mode: 'insensitive' } },
      ];
    }

    // Sort order
    const sortBy = query.sortBy === 'customerName'
      ? 'customerName'
      : query.sortBy === 'enquiryId'
      ? 'enquiryId'
      : 'createdAt';
    const sortOrder = String(query.sortOrder || '').toLowerCase() === 'asc' ? 'asc' : 'desc';

    const [total, leads] = await Promise.all([
      prisma.lead.count({ where }),
      prisma.lead.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
      }),
    ]);

    const data = formatLeadsListResponse(leads, total, page, limit);
    return returnFormatter(true, 'Leads fetched successfully.', data);
  } catch (error) {
    console.error('getMerchantLeadsListHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 6. Get Lead Detail ───────────────────────────────────────────────────────
export const getMerchantLeadDetailHelper = async (merchantId, leadId) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const lead = await prisma.lead.findFirst({
      where: {
        leadId,
        merchantId,
      },
    });

    if (!lead) {
      return returnFormatter(false, 'Lead not found.');
    }

    return returnFormatter(true, 'Lead details fetched successfully.', formatLeadItem(lead));
  } catch (error) {
    console.error('getMerchantLeadDetailHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 7. Update Lead Status ────────────────────────────────────────────────────
export const updateMerchantLeadStatusHelper = async (merchantId, leadId, status) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const normalizedStatus = String(status || '').trim().toUpperCase();
    if (!VALID_LEAD_STATUSES.has(normalizedStatus)) {
      return returnFormatter(false, `Invalid status. Allowed statuses: ${Array.from(VALID_LEAD_STATUSES).join(', ')}`);
    }

    const existing = await prisma.lead.findFirst({
      where: {
        leadId,
        merchantId,
      },
    });

    if (!existing) {
      return returnFormatter(false, 'Lead not found.');
    }

    const updated = await prisma.lead.update({
      where: { leadId },
      data: { status: normalizedStatus },
    });

    return returnFormatter(true, 'Lead status updated successfully.', formatLeadItem(updated));
  } catch (error) {
    console.error('updateMerchantLeadStatusHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 8. Export Leads ──────────────────────────────────────────────────────────
export const exportMerchantLeadsHelper = async (merchantId, query = {}) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant context required.');
    }

    const search = String(query.search || '').trim();
    const status = String(query.status || '').trim().toUpperCase();
    const dateFrom = parseDateFilter(query.dateFrom || query.startDate, false);
    const dateTo = parseDateFilter(query.dateTo || query.endDate, true);

    const where = {
      merchantId,
    };

    if (status && status !== 'ALL' && VALID_LEAD_STATUSES.has(status)) {
      where.status = status;
    }

    if (dateFrom || dateTo) {
      where.createdAt = {
        ...(dateFrom ? { gte: dateFrom } : {}),
        ...(dateTo ? { lte: dateTo } : {}),
      };
    }

    if (search) {
      where.OR = [
        { customerName: { contains: search, mode: 'insensitive' } },
        { phoneNumber: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { cityFrom: { contains: search, mode: 'insensitive' } },
        { cityTo: { contains: search, mode: 'insensitive' } },
        { subject: { contains: search, mode: 'insensitive' } },
        { city: { contains: search, mode: 'insensitive' } },
        { company: { contains: search, mode: 'insensitive' } },
        { message: { contains: search, mode: 'insensitive' } },
        { enquiryId: { contains: search, mode: 'insensitive' } },
      ];
    }

    const leads = await prisma.lead.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });

    return returnFormatter(true, 'Leads exported successfully.', leads.map(formatLeadItem));
  } catch (error) {
    console.error('exportMerchantLeadsHelper error:', error);
    return returnFormatter(false, error.message);
  }
};
