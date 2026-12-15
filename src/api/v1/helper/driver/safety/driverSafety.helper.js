import { z } from "zod";

import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { resolveDriverId, validateDriverContext } from "../common/driverContext.helper.js";
import { sendSosEmergencyAlertEmail } from "../../../utills/mail.js";
import { sendPushNotification } from "../../../services/pushNotification.service.js";
import {
    formatEmergencyContact,
    normalizeCountryCode,
    normalizeOptionalText,
    normalizePhoneNumber,
} from "../../common/safety/emergencyContactRules.helper.js";
import {
    tenDigitPhoneInvalidMessage,
    validateTenDigitPhoneNo,
} from "../../common/contactValidation.helper.js";

import {
    driverSafetyAlertFetchedSuccessfullyMessage,
    driverSafetyAlertNotFoundMessage,
    driverSafetyAlertsFetchedSuccessfullyMessage,
    driverSafetyAlertCreatedSuccessfullyMessage,
    driverSafetyAlertValidationFailedMessage,
    driverSafetyContactAddedSuccessfullyMessage,
    driverSafetyContactDeletedSuccessfullyMessage,
    driverSafetyContactDuplicatePhoneMessage,
    driverSafetyContactLimitReachedMessage,
    driverSafetyContactNotFoundMessage,
    driverSafetyContactPrimaryUpdatedSuccessfullyMessage,
    driverSafetyContactsFetchedSuccessfullyMessage,
    driverSafetyContactUpdatedSuccessfullyMessage,
    driverSafetyContactValidationFailedMessage,
    driverSafetyInvalidAlertIdMessage,
    driverSafetyInvalidContactIdMessage,
    failedToManageDriverSafetyMessage,
} from "../../../constants/driverMessage.constant.js";

const MAX_DRIVER_CONTACTS = 5;

const optionalNullableText = (maxLength) =>
    z.preprocess(
        (value) => normalizeOptionalText(value),
        z.string().max(maxLength).nullable().optional()
    );

const emergencyContactSchema = z.object({
    name: z.string().trim().min(1).max(100),
    relationship: optionalNullableText(50),
    countryCode: z.preprocess(
        (value) => normalizeCountryCode(value),
        z.string().trim().min(1).max(8).nullable().optional()
    ),
    phoneNo: z.preprocess(
        (value) => normalizePhoneNumber(value),
        z.string().trim().refine((value) => validateTenDigitPhoneNo(value).ok, tenDigitPhoneInvalidMessage)
    ),
    email: z.union([z.string().trim().email("Invalid email address"), z.literal(""), z.null()]).optional(),
    isPrimary: z.boolean().optional(),
});

const updateEmergencyContactSchema = emergencyContactSchema
    .extend({
        isActive: z.boolean().optional(),
    })
    .partial()
    .refine((value) => Object.keys(value).length > 0, {
        message: "At least one field is required.",
    })
    .refine((value) => !(value.isPrimary === true && value.isActive === false), {
        message: "Primary contact cannot be inactive.",
        path: ["isPrimary"],
    });

const contactIdSchema = z.string().uuid(driverSafetyInvalidContactIdMessage);
const alertIdSchema = z.string().uuid(driverSafetyInvalidAlertIdMessage);

const emergencyAlertSchema = z.object({
    bookingId: z.string().trim().min(1).optional(),
    alertType: z.enum(["SOS", "CALL", "SMS", "SAFETY_REPORT"]).optional().default("SOS"),
    callStatus: z.string().trim().optional(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    note: z.string().trim().max(500).optional(),
});

const alertHistoryQuerySchema = z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    bookingId: z.string().trim().min(1).optional(),
});

const formatAlert = (alert) => ({
    id: alert.id,
    bookingId: alert.bookingId || null,
    alertType: alert.alertType,
    callStatus: alert.callStatus || null,
    latitude: alert.latitude !== null && alert.latitude !== undefined ? Number(alert.latitude) : null,
    longitude: alert.longitude !== null && alert.longitude !== undefined ? Number(alert.longitude) : null,
    note: alert.note || null,
    createdAt: alert.createdAt,
});

const getDriverId = (user) => resolveDriverId(user);

const fetchDriverContacts = async (driverId, tx = prisma) =>
    tx.driverEmergencyContact.findMany({
        where: { driverId },
        orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
    });

const assignFallbackPrimaryContact = async (tx, driverId, excludeId = null) => {
    const fallbackContact = await tx.driverEmergencyContact.findFirst({
        where: {
            driverId,
            isActive: true,
            ...(excludeId ? { NOT: { id: excludeId } } : {}),
        },
        orderBy: { createdAt: "asc" },
    });

    if (!fallbackContact) return;

    await tx.driverEmergencyContact.update({
        where: { id: fallbackContact.id },
        data: { isPrimary: true },
    });
};

const clearPrimaryContact = async (tx, driverId, excludeId = null) => {
    await tx.driverEmergencyContact.updateMany({
        where: {
            driverId,
            isPrimary: true,
            ...(excludeId ? { NOT: { id: excludeId } } : {}),
        },
        data: { isPrimary: false },
    });
};

const getDuplicateDriverContact = async (driverId, phoneNo, excludeId = null, tx = prisma) => {
    const contacts = await tx.driverEmergencyContact.findMany({
        where: {
            driverId,
            ...(excludeId ? { NOT: { id: excludeId } } : {}),
        },
        select: {
            id: true,
            phoneNo: true,
        },
    });

    const normalizedPhoneNo = normalizePhoneNumber(phoneNo);
    return contacts.find((contact) => normalizePhoneNumber(contact.phoneNo) === normalizedPhoneNo) || null;
};

export const getDriverSafetyContactsHelper = async (user) => {
    try {
        const driverId = getDriverId(user);
        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        const contacts = await fetchDriverContacts(validation.data.driverId);

        return returnFormatter(true, driverSafetyContactsFetchedSuccessfullyMessage, {
            contacts: contacts.map(formatEmergencyContact),
        });
    } catch (error) {
        console.error("getDriverSafetyContactsHelper error :", error);
        return returnFormatter(false, failedToManageDriverSafetyMessage, error);
    }
};

export const createDriverSafetyContactHelper = async (user, body) => {
    try {
        const driverId = getDriverId(user);
        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        const payload = emergencyContactSchema.safeParse(body);
        if (!payload.success) {
            return returnFormatter(false, driverSafetyContactValidationFailedMessage, payload.error.issues);
        }

        const currentDriverId = validation.data.driverId;

        const existingContacts = await prisma.driverEmergencyContact.count({
            where: {
                driverId: currentDriverId,
                isActive: true,
            },
        });

        if (existingContacts >= MAX_DRIVER_CONTACTS) {
            return returnFormatter(false, driverSafetyContactLimitReachedMessage, null);
        }

        const duplicateContact = await getDuplicateDriverContact(
            currentDriverId,
            payload.data.phoneNo
        );

        if (duplicateContact) {
            return returnFormatter(false, driverSafetyContactDuplicatePhoneMessage, null);
        }

        const shouldBePrimary = payload.data.isPrimary === true || existingContacts === 0;

        const contact = await prisma.$transaction(async (tx) => {
            if (shouldBePrimary) {
                await clearPrimaryContact(tx, currentDriverId);
            }

            return tx.driverEmergencyContact.create({
                data: {
                    driverId: currentDriverId,
                    name: payload.data.name,
                    relationship: payload.data.relationship || null,
                    countryCode: payload.data.countryCode || null,
                    phoneNo: payload.data.phoneNo,
                    email: payload.data.email || null,
                    isPrimary: shouldBePrimary,
                },
            });
        });

        return returnFormatter(true, driverSafetyContactAddedSuccessfullyMessage, {
            contact: formatEmergencyContact(contact),
        });
    } catch (error) {
        if (error?.code === "P2002") {
            return returnFormatter(false, driverSafetyContactDuplicatePhoneMessage, null);
        }

        console.error("createDriverSafetyContactHelper error :", error);
        return returnFormatter(false, failedToManageDriverSafetyMessage, error);
    }
};

export const updateDriverSafetyContactHelper = async (user, contactId, body) => {
    try {
        const driverId = getDriverId(user);
        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        const contactIdValidation = contactIdSchema.safeParse(contactId);
        if (!contactIdValidation.success) {
            return returnFormatter(false, driverSafetyContactValidationFailedMessage, contactIdValidation.error.issues);
        }

        const payload = updateEmergencyContactSchema.safeParse(body);
        if (!payload.success) {
            return returnFormatter(false, driverSafetyContactValidationFailedMessage, payload.error.issues);
        }

        const currentDriverId = validation.data.driverId;
        const existingContact = await prisma.driverEmergencyContact.findFirst({
            where: {
                id: contactId,
                driverId: currentDriverId,
            },
        });

        if (!existingContact) {
            return returnFormatter(false, driverSafetyContactNotFoundMessage, null);
        }

        const nextCountryCode = payload.data.countryCode !== undefined
            ? payload.data.countryCode || null
            : existingContact.countryCode;
        const nextPhoneNo = payload.data.phoneNo !== undefined
            ? payload.data.phoneNo
            : existingContact.phoneNo;

        const duplicateContact = await getDuplicateDriverContact(
            currentDriverId,
            nextPhoneNo,
            existingContact.id
        );

        if (duplicateContact) {
            return returnFormatter(false, driverSafetyContactDuplicatePhoneMessage, null);
        }

        const shouldBePrimary = payload.data.isPrimary === true;
        const isRemovingPrimary =
            existingContact.isPrimary &&
            (payload.data.isPrimary === false || payload.data.isActive === false);

        const updatedContact = await prisma.$transaction(async (tx) => {
            if (shouldBePrimary) {
                await clearPrimaryContact(tx, currentDriverId, existingContact.id);
            }

            const contact = await tx.driverEmergencyContact.update({
                where: { id: existingContact.id },
                data: {
                    ...(payload.data.name !== undefined ? { name: payload.data.name } : {}),
                    ...(payload.data.relationship !== undefined ? { relationship: payload.data.relationship || null } : {}),
                    ...(payload.data.countryCode !== undefined ? { countryCode: payload.data.countryCode || null } : {}),
                    ...(payload.data.phoneNo !== undefined ? { phoneNo: payload.data.phoneNo } : {}),
                    ...(payload.data.email !== undefined ? { email: payload.data.email || null } : {}),
                    ...(payload.data.isPrimary !== undefined ? { isPrimary: payload.data.isPrimary } : {}),
                    ...(payload.data.isActive !== undefined ? { isActive: payload.data.isActive } : {}),
                },
            });

            if (isRemovingPrimary) {
                await assignFallbackPrimaryContact(tx, currentDriverId, existingContact.id);
            }

            return tx.driverEmergencyContact.findUnique({
                where: { id: contact.id },
            });
        });

        return returnFormatter(true, driverSafetyContactUpdatedSuccessfullyMessage, {
            contact: formatEmergencyContact(updatedContact),
        });
    } catch (error) {
        if (error?.code === "P2002") {
            return returnFormatter(false, driverSafetyContactDuplicatePhoneMessage, null);
        }

        console.error("updateDriverSafetyContactHelper error :", error);
        return returnFormatter(false, failedToManageDriverSafetyMessage, error);
    }
};

export const deleteDriverSafetyContactHelper = async (user, contactId) => {
    try {
        const driverId = getDriverId(user);
        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        const contactIdValidation = contactIdSchema.safeParse(contactId);
        if (!contactIdValidation.success) {
            return returnFormatter(false, driverSafetyContactValidationFailedMessage, contactIdValidation.error.issues);
        }

        const currentDriverId = validation.data.driverId;
        const contact = await prisma.driverEmergencyContact.findFirst({
            where: {
                id: contactId,
                driverId: currentDriverId,
            },
        });

        if (!contact) {
            return returnFormatter(false, driverSafetyContactNotFoundMessage, null);
        }

        await prisma.$transaction(async (tx) => {
            await tx.driverEmergencyContact.delete({
                where: { id: contactId },
            });

            if (contact.isPrimary) {
                await assignFallbackPrimaryContact(tx, currentDriverId, contactId);
            }
        });

        return returnFormatter(true, driverSafetyContactDeletedSuccessfullyMessage, null);
    } catch (error) {
        console.error("deleteDriverSafetyContactHelper error :", error);
        return returnFormatter(false, failedToManageDriverSafetyMessage, error);
    }
};

export const setDriverSafetyPrimaryContactHelper = async (user, contactId) => {
    try {
        const driverId = getDriverId(user);
        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        const contactIdValidation = contactIdSchema.safeParse(contactId);
        if (!contactIdValidation.success) {
            return returnFormatter(false, driverSafetyContactValidationFailedMessage, contactIdValidation.error.issues);
        }

        const currentDriverId = validation.data.driverId;
        const contact = await prisma.driverEmergencyContact.findFirst({
            where: {
                id: contactId,
                driverId: currentDriverId,
            },
        });

        if (!contact) {
            return returnFormatter(false, driverSafetyContactNotFoundMessage, null);
        }

        const updatedContact = await prisma.$transaction(async (tx) => {
            await clearPrimaryContact(tx, currentDriverId, contact.id);

            return tx.driverEmergencyContact.update({
                where: { id: contact.id },
                data: {
                    isPrimary: true,
                    isActive: true,
                },
            });
        });

        return returnFormatter(true, driverSafetyContactPrimaryUpdatedSuccessfullyMessage, {
            contact: formatEmergencyContact(updatedContact),
        });
    } catch (error) {
        console.error("setDriverSafetyPrimaryContactHelper error :", error);
        return returnFormatter(false, failedToManageDriverSafetyMessage, error);
    }
};

export const createDriverSafetyAlertHelper = async (user, body) => {
    try {
        const driverId = getDriverId(user);
        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        const parsed = emergencyAlertSchema.safeParse(body || {});
        if (!parsed.success) {
            return returnFormatter(false, driverSafetyAlertValidationFailedMessage, parsed.error.issues);
        }

        const currentDriverId = validation.data.driverId;
        const { alertType = "SOS", callStatus, note } = parsed.data;
        let { bookingId, latitude, longitude } = parsed.data;

        let booking = null;
        if (bookingId) {
            booking = await prisma.booking.findFirst({
                where: {
                    bookingId: bookingId,
                    driverId: currentDriverId,
                },
                include: {
                    passenger: {
                        include: {
                            user: true,
                        },
                    },
                },
            });

            if (!booking) {
                return returnFormatter(false, "Driver booking not found.", null);
            }
        } else {
            booking = await prisma.booking.findFirst({
                where: {
                    driverId: currentDriverId,
                    status: {
                        in: ["SEARCHING", "ACCEPTED", "ARRIVED", "IN_PROGRESS", "STARTED"],
                    },
                },
                orderBy: { createdAt: "desc" },
                include: {
                    passenger: {
                        include: {
                            user: true,
                        },
                    },
                },
            });

            if (booking) {
                bookingId = booking.bookingId;
            }
        }

        if (latitude === undefined || latitude === null || longitude === undefined || longitude === null) {
            const driverProfile = await prisma.driverProfile.findUnique({
                where: { driverId: currentDriverId },
                select: { locationLat: true, locationLong: true },
            });

            if (latitude === undefined || latitude === null) {
                latitude = driverProfile?.locationLat ? Number(driverProfile.locationLat) : (booking?.pickupLat ? Number(booking.pickupLat) : null);
            }
            if (longitude === undefined || longitude === null) {
                longitude = driverProfile?.locationLong ? Number(driverProfile.locationLong) : (booking?.pickupLong ? Number(booking.pickupLong) : null);
            }
        }

        const alert = await prisma.emergencyAlert.create({
            data: {
                bookingId: bookingId || null,
                userId: currentDriverId,
                alertType: alertType || "SOS",
                callStatus: callStatus || null,
                latitude: latitude !== undefined && latitude !== null ? latitude : null,
                longitude: longitude !== undefined && longitude !== null ? longitude : null,
                note: note || null,
            },
        });

        const driverUser = await prisma.user.findUnique({
            where: { uid: currentDriverId },
            select: { fullName: true, phoneNo: true, email: true, merchantId: true },
        });

        const primaryContact = await prisma.driverEmergencyContact.findFirst({
            where: {
                driverId: currentDriverId,
                isPrimary: true,
                isActive: true,
            },
        });

        const recipientEmail = primaryContact?.email || driverUser?.email || null;

        if (recipientEmail) {
            sendSosEmergencyAlertEmail({
                to: recipientEmail,
                senderRole: "DRIVER",
                senderName: driverUser?.fullName || "Driver Partner",
                senderPhone: driverUser?.phoneNo || "N/A",
                senderEmail: driverUser?.email || "N/A",
                primaryContactName: primaryContact?.name || "Emergency Contact",
                primaryContactRelation: primaryContact?.relationship || "Primary Contact",
                counterpartName: booking?.passenger?.user?.fullName || "Passenger",
                counterpartPhone: booking?.passenger?.user?.phoneNo || booking?.passenger?.phoneNo || "N/A",
                bookingId: bookingId || "N/A",
                pickupAddress: booking?.pickupAddress || "N/A",
                dropoffAddress: booking?.dropAddress || "N/A",
                bookingStatus: booking?.status || "N/A",
                alertType: alertType || "SOS",
                callStatus: callStatus || "INITIATED",
                latitude,
                longitude,
                note,
                merchantId: booking?.merchantId || null,
            }).catch(err => console.error("Error dispatching SOS email to driver primary contact:", err));
        }

        // Send Push & In-App Notification to Merchant (Owner/Admin)
        const targetMerchantId = booking?.merchantId || driverUser?.merchantId || user?.merchantId || null;
        if (targetMerchantId) {
            const driverName = driverUser?.fullName || "Driver Partner";
            const driverPhone = driverUser?.phoneNo || "N/A";
            const alertBookingId = bookingId || "N/A";
            const alertBookingDisplayId = booking?.displayId || alertBookingId;

            prisma.user.findMany({
                where: {
                    merchantId: targetMerchantId,
                    userRole: { in: ['MERCHANT_OWNER', 'MERCHANT_ADMIN'] },
                    isDeleted: false,
                },
                select: { uid: true, userRole: true },
            }).then(async (merchantUsers) => {
                for (const mUser of merchantUsers) {
                    await sendPushNotification(
                        mUser.uid,
                        mUser.userRole,
                        '🚨 Driver Emergency SOS Alert',
                        `SOS Alert for Booking ${alertBookingDisplayId}: Driver ${driverName}, Contact: ${driverPhone}`,
                        {
                            type: 'SOS_ALERT',
                            bookingId: String(alertBookingId),
                            driverName: String(driverName),
                            driverPhone: String(driverPhone),
                            latitude: String(latitude ?? ''),
                            longitude: String(longitude ?? ''),
                            alertType: String(alertType || 'SOS'),
                            source: 'DRIVER_SOS',
                            merchantId: String(targetMerchantId),
                        }
                    ).catch((err) => {
                        console.error(`[Driver SOS] Failed to send push to merchant ${mUser.uid}:`, err?.message);
                    });
                }
            }).catch((err) => {
                console.error('[Driver SOS] Error finding merchant users for SOS notification:', err?.message);
            });
        }

        return returnFormatter(true, driverSafetyAlertCreatedSuccessfullyMessage, {
            alert: formatAlert(alert),
        });
    } catch (error) {
        console.error("createDriverSafetyAlertHelper error :", error);
        return returnFormatter(false, failedToManageDriverSafetyMessage, error);
    }
};

export const getDriverSafetyAlertsHelper = async (user, bookingId) => {
    try {
        const driverId = getDriverId(user);
        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        const where = {
            userId: driverId,
        };

        if (bookingId) {
            where.bookingId = bookingId;
        }

        const alerts = await prisma.emergencyAlert.findMany({
            where,
            orderBy: { createdAt: "desc" },
        });

        return returnFormatter(true, driverSafetyAlertsFetchedSuccessfullyMessage, {
            alerts: alerts.map(formatAlert),
        });
    } catch (error) {
        console.error("getDriverSafetyAlertsHelper error :", error);
        return returnFormatter(false, failedToManageDriverSafetyMessage, error);
    }
};

export const getDriverSafetyAlertByIdHelper = async (user, alertId) => {
    try {
        const driverId = getDriverId(user);
        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        const alertIdValidation = alertIdSchema.safeParse(alertId);
        if (!alertIdValidation.success) {
            return returnFormatter(false, driverSafetyAlertValidationFailedMessage, alertIdValidation.error.issues);
        }

        const alert = await prisma.emergencyAlert.findFirst({
            where: {
                id: alertId,
                userId: driverId,
            },
        });

        if (!alert) {
            return returnFormatter(false, driverSafetyAlertNotFoundMessage, null);
        }

        return returnFormatter(true, driverSafetyAlertFetchedSuccessfullyMessage, {
            alert: formatAlert(alert),
        });
    } catch (error) {
        console.error("getDriverSafetyAlertByIdHelper error :", error);
        return returnFormatter(false, failedToManageDriverSafetyMessage, error);
    }
};

export const getDriverSafetyAlertHistoryHelper = async (user, query = {}) => {
    try {
        const driverId = getDriverId(user);
        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        const parsed = alertHistoryQuerySchema.safeParse(query);
        if (!parsed.success) {
            return returnFormatter(false, driverSafetyAlertValidationFailedMessage, parsed.error.issues);
        }

        const page = parsed.data.page || 1;
        const limit = parsed.data.limit || 20;
        const skip = (page - 1) * limit;

        const where = {
            userId: driverId,
        };

        if (parsed.data.bookingId) {
            where.bookingId = parsed.data.bookingId;
        }

        const [total, alerts] = await Promise.all([
            prisma.emergencyAlert.count({ where }),
            prisma.emergencyAlert.findMany({
                where,
                orderBy: { createdAt: "desc" },
                skip,
                take: limit,
            }),
        ]);

        return returnFormatter(true, driverSafetyAlertsFetchedSuccessfullyMessage, {
            items: alerts.map(formatAlert),
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit) || 1,
            },
        });
    } catch (error) {
        console.error("getDriverSafetyAlertHistoryHelper error :", error);
        return returnFormatter(false, failedToManageDriverSafetyMessage, error);
    }
};
