import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { sendOtpSms, verifyOtp as verifyMsg91Otp } from '../../../utills/sms.js';
import { sendPushNotification } from '../../../services/pushNotification.service.js';
import { formatLeadItem } from '../../../formatters/merchant/lead/merchantLead.formatter.js';

const resolveMerchant = async (merchantIdentifier) => {
  if (!merchantIdentifier) return null;
  const rawIdentifier = String(merchantIdentifier).trim();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rawIdentifier);
  const orConditions = [
    { displayId: { equals: rawIdentifier, mode: 'insensitive' } },
    { code: { equals: rawIdentifier, mode: 'insensitive' } },
  ];
  if (isUuid) {
    orConditions.unshift({ merchantId: rawIdentifier });
  }
  return prisma.merchant.findFirst({
    where: { OR: orConditions, isDeleted: false },
    select: {
      merchantId: true,
      name: true,
      legalName: true,
      logoUrl: true,
      status: true,
    },
  });
};

const generateEnquiryId = async (merchantId) => {
  const count = await prisma.lead.count({ where: { merchantId } });
  const num = 9201 + count;
  return `ENQ-${num}`;
};

// ─── 1. Get Public Form Configuration ─────────────────────────────────────────
export const getPublicLeadConfigHelper = async (merchantId) => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant ID is required.');
    }

    const merchant = await resolveMerchant(merchantId);
    if (!merchant || merchant.status !== 'ACTIVE') {
      return returnFormatter(false, 'Merchant not found or inactive.');
    }

    const canonicalMerchantId = merchant.merchantId;

    const [masterFields, merchantFields, setting] = await Promise.all([
      prisma.leadMasterField.findMany({ orderBy: { displayOrder: 'asc' } }),
      prisma.merchantLeadField.findMany({ where: { merchantId: canonicalMerchantId } }),
      prisma.merchantLeadSetting.findUnique({ where: { merchantId: canonicalMerchantId } }),
    ]);

    const merchantFieldMap = new Map();
    merchantFields.forEach((mf) => merchantFieldMap.set(mf.fieldKey, mf));

    const fields = masterFields
      .map((mf) => {
        const custom = merchantFieldMap.get(mf.fieldKey);
        const showInForm = custom ? custom.showInForm : mf.defaultShowInForm;
        const isRequired = custom ? custom.isRequired : mf.isRequired;
        return {
          fieldKey: mf.fieldKey,
          label: mf.label,
          description: mf.description,
          isRequired: Boolean(isRequired),
          showInForm: Boolean(showInForm),
          displayOrder: custom?.displayOrder ?? mf.displayOrder,
        };
      })
      .filter((f) => f.showInForm) // Only return fields enabled on website form
      .sort((a, b) => a.displayOrder - b.displayOrder);

    return returnFormatter(true, 'Lead form configuration fetched successfully.', {
      merchant: {
        id: merchant.merchantId,
        name: merchant.name || merchant.legalName,
        logoUrl: merchant.logoUrl || null,
      },
      verifyViaOtp: Boolean(setting?.verifyViaOtp),
      fields,
    });
  } catch (error) {
    console.error('getPublicLeadConfigHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 2. Send Public Lead OTP ──────────────────────────────────────────────────
export const sendPublicLeadOtpHelper = async (merchantId, phoneNumber, dialCode = '+91') => {
  try {
    if (!merchantId) {
      return returnFormatter(false, 'Merchant ID is required.');
    }

    const merchant = await resolveMerchant(merchantId);
    if (!merchant || merchant.status !== 'ACTIVE') {
      return returnFormatter(false, 'Merchant not found or inactive.');
    }
    const canonicalMerchantId = merchant.merchantId;

    // Clean dial code and phone number (MSG91 expects full number with country code, without '+')
    const cleanDialCode = String(dialCode || '+91').replace('+', '').trim();
    const cleanPhone = String(phoneNumber || '').replace(/\D/g, '').trim();
    if (!cleanPhone || cleanPhone.length < 10) {
      return returnFormatter(false, 'Valid 10-digit phone number is required.');
    }

    const fullNumber = cleanPhone.length === 10 ? `${cleanDialCode}${cleanPhone}` : cleanPhone;

    const setting = await prisma.merchantLeadSetting.findUnique({ where: { merchantId: canonicalMerchantId } });
    if (!setting?.verifyViaOtp) {
      return returnFormatter(true, 'OTP verification is not required for this merchant.', { required: false });
    }

    // Call sendOtpSms with full international format and string merchantId
    const res = await sendOtpSms(fullNumber, null, canonicalMerchantId);
    if (res?.type === 'error') {
      return returnFormatter(false, res.message || 'Failed to send OTP.');
    }

    return returnFormatter(true, 'OTP sent successfully to your phone number.', {
      phoneNumber: cleanPhone,
      dialCode: `+${cleanDialCode}`,
      fullNumber,
      required: true,
    });
  } catch (error) {
    console.error('sendPublicLeadOtpHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 3. Submit Public Lead / Enquiry ──────────────────────────────────────────
export const submitPublicLeadHelper = async (body = {}) => {
  try {
    const {
      merchantId,
      customerName,
      phoneNumber,
      phone,
      dialCode = '+91',
      email,
      city,
      cityFrom,
      cityTo,
      company,
      subject,
      message,
      serviceType,
      additionalData,
      otp,
    } = body;

    if (!merchantId) {
      return returnFormatter(false, 'Merchant ID is required.');
    }

    const merchant = await resolveMerchant(merchantId);
    if (!merchant || merchant.status !== 'ACTIVE') {
      return returnFormatter(false, 'Merchant not found or inactive.');
    }
    const canonicalMerchantId = merchant.merchantId;

    // Load merchant fields configuration and settings
    const [merchantFields, setting] = await Promise.all([
      prisma.merchantLeadField.findMany({ where: { merchantId: canonicalMerchantId } }),
      prisma.merchantLeadSetting.findUnique({ where: { merchantId: canonicalMerchantId } }),
    ]);

    const fieldConfigMap = new Map();
    merchantFields.forEach((f) => fieldConfigMap.set(f.fieldKey, f));

    // Validate required fields
    const cleanName = String(customerName || '').trim();
    const rawPhone = phoneNumber || phone || '';
    const cleanDialCode = String(dialCode || '+91').replace('+', '').trim();
    const cleanPhone = String(rawPhone).replace(/\D/g, '').trim();

    if (!cleanName) {
      return returnFormatter(false, 'Customer Name is required.');
    }
    if (!cleanPhone || cleanPhone.length < 10) {
      return returnFormatter(false, 'Phone Number is required.');
    }

    const fullNumber = cleanPhone.length === 10 ? `${cleanDialCode}${cleanPhone}` : cleanPhone;

    // Check other dynamic fields if marked required
    const checkRequired = (key, val, label) => {
      const cfg = fieldConfigMap.get(key);
      if (cfg?.isRequired && (!val || !String(val).trim())) {
        return `${label} is required.`;
      }
      return null;
    };

    const err =
      checkRequired('email', email, 'Email Address') ||
      checkRequired('cityFrom', cityFrom, 'From City') ||
      checkRequired('cityTo', cityTo, 'To City') ||
      checkRequired('city', city, 'City / Location') ||
      checkRequired('company', company, 'Company / Organization') ||
      checkRequired('subject', subject, 'Subject') ||
      checkRequired('message', message, 'Message / Query') ||
      checkRequired('serviceType', serviceType, 'Service Type');

    if (err) {
      return returnFormatter(false, err);
    }

    // OTP verification check
    let isOtpVerified = false;
    if (setting?.verifyViaOtp) {
      if (!otp) {
        return returnFormatter(false, 'OTP is required to verify your phone number.');
      }

      // Verify with MSG91 using fullNumber
      const otpRes = await verifyMsg91Otp(fullNumber, String(otp).trim());
      if (otpRes?.type === 'error') {
        return returnFormatter(false, 'Invalid or expired OTP. Please try again.');
      }
      isOtpVerified = true;
    }

    // Generate unique sequential enquiry ID
    const enquiryId = await generateEnquiryId(canonicalMerchantId);

    const lead = await prisma.lead.create({
      data: {
        enquiryId,
        merchantId: canonicalMerchantId,
        customerName: cleanName,
        phoneNumber: cleanPhone,
        email: email ? String(email).trim() : null,
        city: city ? String(city).trim() : null,
        cityFrom: cityFrom ? String(cityFrom).trim() : null,
        cityTo: cityTo ? String(cityTo).trim() : null,
        company: company ? String(company).trim() : null,
        subject: subject ? String(subject).trim() : null,
        message: message ? String(message).trim() : null,
        serviceType: serviceType ? String(serviceType).trim() : null,
        additionalData: additionalData && typeof additionalData === 'object' ? additionalData : undefined,
        isOtpVerified,
        status: 'NEW',
        source: 'WEBSITE',
      },
    });

    // Notify Merchant Admins & Owners via Push and Notification History
    prisma.user.findMany({
      where: {
        merchantId: canonicalMerchantId,
        userRole: { in: ['MERCHANT_OWNER', 'MERCHANT_ADMIN'] },
        isDeleted: false,
      },
      select: { uid: true, userRole: true },
    }).then(async (merchantUsers) => {
      for (const mUser of merchantUsers) {
        await sendPushNotification(
          mUser.uid,
          mUser.userRole,
          '📬 New Website Lead / Enquiry',
          `New Enquiry (${enquiryId}) from ${cleanName}: "${subject || message || 'New Inquiry'}"`,
          {
            type: 'NEW_LEAD',
            leadId: lead.leadId,
            enquiryId,
            customerName: cleanName,
            phoneNumber: cleanPhone,
            subject: String(subject || ''),
          }
        ).catch((err) => console.error('[Lead] Error sending push to merchant:', err?.message));
      }
    }).catch(() => { });

    return returnFormatter(true, 'Your enquiry has been submitted successfully. Our team will contact you shortly.', formatLeadItem(lead));
  } catch (error) {
    console.error('submitPublicLeadHelper error:', error);
    return returnFormatter(false, error.message);
  }
};

// ─── 4. Get Public Cities for Form Dropdowns ──────────────────────────────────
export const getPublicCitiesHelper = async (query = {}) => {
  try {
    const search = String(query?.search || '').trim();
    const stateId = String(query?.stateId || '').trim();

    const where = { isActive: true };

    if (stateId && stateId !== 'ALL') {
      where.stateId = stateId;
    }

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { state: { name: { contains: search, mode: 'insensitive' } } },
        { state: { code: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const cities = await prisma.city.findMany({
      where,
      include: {
        state: {
          select: { id: true, name: true, code: true },
        },
      },
      orderBy: { name: 'asc' },
    });

    const items = cities.map((c) => {
      const stateName = c.state?.name || '';
      return {
        id: c.id,
        name: c.name,
        stateId: c.stateId,
        stateName: stateName || null,
        stateCode: c.state?.code || null,
        displayName: stateName ? `${c.name}, ${stateName}` : c.name,
        latitude: c.latitude ? Number(c.latitude) : null,
        longitude: c.longitude ? Number(c.longitude) : null,
      };
    });

    return returnFormatter(true, 'Cities fetched successfully.', items);
  } catch (error) {
    console.error('getPublicCitiesHelper error:', error);
    return returnFormatter(false, error.message);
  }
};
