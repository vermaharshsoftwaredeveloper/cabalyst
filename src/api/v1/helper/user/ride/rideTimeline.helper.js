import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { z } from 'zod';
import { sendSosEmergencyAlertEmail } from '../../../utills/mail.js';
import { sendBookingStatusChangedEmail } from '../../common/booking/bookingMail.helper.js';
import { sendPushNotification } from '../../../services/pushNotification.service.js';

import {
    bookingTimelineFormatter,
    bookingTimelineResponseFormatter,
    bookingActivityListResponseFormatter,
    reviewEligibilityResponseFormatter,
} from '../../../formatters/user/ride/rideTimeline.formatter.js';

import {
    
    bookingTimelineFetchedSuccessfullyMessage,
    bookingTimelineNotFoundMessage,
    activityFetchedSuccessfullyMessage,
    reviewEligibilityFetchedSuccessfullyMessage,
    rideSharedSuccessfullyMessage,
    rideShareFetchSuccessfullyMessage,
    emergencyAlertCreatedSuccessfullyMessage,
    emergencyAlertsFetchedSuccessfullyMessage,
    invalidRideSharePayloadMessage,
    invalidEmergencyAlertPayloadMessage,
    failedToShareRideMessage,
    failedToFetchRideSharesMessage,
    failedToCreateEmergencyAlertMessage,
    failedToFetchEmergencyAlertsMessage,
} from '../../../constants/userMessage.constant.js';

const rideShareSchema = z.object({
    bookingId: z.string().min(1),
    shareType: z.enum(['SMS', 'WHATSAPP', 'LINK']),
    sharedTo: z.string().trim().optional(),
});

const emergencyAlertSchema = z.object({
    bookingId: z.string().trim().min(1).optional(),
    alertType: z.enum(['SOS', 'CALL', 'SMS', 'SAFETY_REPORT']).optional().default('SOS'),
    callStatus: z.string().trim().optional(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    note: z.string().trim().max(500).optional(),
});

const resolveActivityWhere = (userId, query = {}) => {
    const where = {
        passengerId: userId,
    };

    if (query.statusGroup === 'completed') {
        where.status = 'COMPLETED';
    } else if (query.statusGroup === 'scheduled') {
        where.status = {
            in: ['SCHEDULED', 'SCHEDULED_CONFIRMED'],
        };
    } else if (query.statusGroup === 'cancelled') {
        where.status = 'CANCELED';
    } else if (query.statusGroup === 'active') {
        where.status = {
            in: ['SEARCHING', 'WAITING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS', 'RETURN_IN_PROGRESS', 'PAUSED'],
        };
    }

    if (query.bookingType) {
        where.bookingType = query.bookingType;
    }

    return where;
};

export const createBookingStatusLogHelper = async ({
    bookingId,
    status,
    title,
    description = null,
    source = 'SYSTEM',
}) => {
    try {
        await prisma.bookingStatusLog.create({
            data: {
                bookingId,
                status,
                title,
                description,
                source,
            },
        });

        // Asynchronously notify passenger and driver on important status transitions
        sendBookingStatusChangedEmail({
            bookingId,
            newStatus: status,
            note: description || title,
        }).catch((err) => console.error('[Timeline] Status change mail dispatch error:', err?.message));
    } catch (error) {
        console.error('createBookingStatusLogHelper error:', error);
    }
};

export const getBookingTimelineHelper = async (user, bookingId) => {
    try {
        const userId = user.uid;
        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: userId,
            },
        });

        if (!booking) {
            return returnFormatter(false, bookingTimelineNotFoundMessage, null);
        }

        const logs = await prisma.bookingStatusLog.findMany(
            bookingTimelineFormatter(bookingId),
        );

        return returnFormatter(true, bookingTimelineFetchedSuccessfullyMessage, bookingTimelineResponseFormatter(logs));
    } catch (error) {
        console.error('getBookingTimelineHelper error:', error);
        return returnFormatter(false, bookingTimelineNotFoundMessage, error);
    }
};

export const getActivityHelper = async (user, query = {}) => {
    try {
        const userId = user.uid;
        const bookings = await prisma.booking.findMany({
            where: resolveActivityWhere(userId, query),
            include: {
                driver: true,
                vehicleCategory: true,
                reviews: true,
            },
            orderBy: {
                createdAt: 'desc',
            },
        });

        return returnFormatter(true, activityFetchedSuccessfullyMessage, bookingActivityListResponseFormatter(bookings));
    } catch (error) {
        console.error('getActivityHelper error:', error);
        return returnFormatter(false, 'Failed to fetch activity', error);
    }
};

export const getReviewEligibilityHelper = async (user, bookingId) => {
    try {
        const userId = user.uid;
        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: userId,
            },
            include: {
                reviews: true,
            },
        });

        if (!booking) {
            return returnFormatter(false, bookingTimelineNotFoundMessage, null);
        }

        return returnFormatter(
            true,
            reviewEligibilityFetchedSuccessfullyMessage,
            reviewEligibilityResponseFormatter(booking),
        );
    } catch (error) {
        console.error('getReviewEligibilityHelper error:', error);
        return returnFormatter(false, 'Failed to fetch review eligibility', error);
    }
};

export const shareRideHelper = async (user, body) => {
    try {
        const userId = user.uid;
        const validation = rideShareSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, invalidRideSharePayloadMessage, validation.error.issues);
        }

        const { bookingId, shareType, sharedTo } = validation.data;

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: userId,
            },
        });

        if (!booking) {
            return returnFormatter(false, bookingTimelineNotFoundMessage, null);
        }

        const trackingLink = `cabalyst://track/${bookingId}`;

        const rideShare = await prisma.rideShare.create({
            data: {
                bookingId,
                userId,
                shareType,
                sharedTo: sharedTo || null,
                trackingLink,
            },
        });

        return returnFormatter(true, rideSharedSuccessfullyMessage, {
            ...rideShare,
            trackingLink,
        });
    } catch (error) {
        console.error('shareRideHelper error:', error);
        return returnFormatter(false, failedToShareRideMessage, error);
    }
};

export const getRideSharesHelper = async (user, bookingId) => {
    try {
        const userId = user.uid;
        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: userId,
            },
            select: {
                bookingId: true,
            },
        });

        if (!booking) {
            return returnFormatter(false, bookingTimelineNotFoundMessage, null);
        }

        const shares = await prisma.rideShare.findMany({
            where: {
                bookingId,
                userId,
            },
            orderBy: {
                createdAt: 'desc',
            },
        });

        return returnFormatter(true, rideShareFetchSuccessfullyMessage, shares);
    } catch (error) {
        console.error('getRideSharesHelper error:', error);
        return returnFormatter(false, failedToFetchRideSharesMessage, error);
    }
};

export const createEmergencyAlertHelper = async (user, body) => {
    try {
        const userId = user.uid;
        const validation = emergencyAlertSchema.safeParse(body || {});

        if (!validation.success) {
            return returnFormatter(false, invalidEmergencyAlertPayloadMessage, validation.error.issues);
        }

        const { alertType = 'SOS', callStatus, note } = validation.data;
        let { bookingId, latitude, longitude } = validation.data;

        let booking = null;
        if (bookingId) {
            booking = await prisma.booking.findFirst({
                where: {
                    bookingId: bookingId,
                    passengerId: userId,
                },
                include: {
                    driver: {
                        include: {
                            user: true,
                            vehicle: true,
                        },
                    },
                    passenger: {
                        include: {
                            user: true,
                        },
                    },
                },
            });

            if (!booking) {
                return returnFormatter(false, bookingTimelineNotFoundMessage, null);
            }
        } else {
            booking = await prisma.booking.findFirst({
                where: {
                    passengerId: userId,
                    status: {
                        in: ['SEARCHING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS', 'STARTED'],
                    },
                },
                orderBy: { createdAt: 'desc' },
                include: {
                    driver: {
                        include: {
                            user: true,
                            vehicle: true,
                        },
                    },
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

        if (latitude === undefined || latitude === null) {
            if (booking?.pickupLat) {
                latitude = Number(booking.pickupLat);
            }
        }
        if (longitude === undefined || longitude === null) {
            if (booking?.pickupLong) {
                longitude = Number(booking.pickupLong);
            }
        }

        const alert = await prisma.emergencyAlert.create({
            data: {
                bookingId: bookingId || null,
                userId,
                alertType: alertType || 'SOS',
                callStatus: callStatus || null,
                latitude: latitude !== undefined && latitude !== null ? latitude : null,
                longitude: longitude !== undefined && longitude !== null ? longitude : null,
                note: note || null,
            },
        });

        const senderUser = await prisma.user.findUnique({
            where: { uid: userId },
            select: { fullName: true, phoneNo: true, email: true, merchantId: true },
        });

        const primaryContact = await prisma.emergencyContact.findFirst({
            where: {
                userId,
                isPrimary: true,
            },
        });

        const recipientEmail = primaryContact?.email || senderUser?.email || null;

        if (recipientEmail) {
            sendSosEmergencyAlertEmail({
                to: recipientEmail,
                senderRole: 'USER',
                senderName: senderUser?.fullName || 'Passenger',
                senderPhone: senderUser?.phoneNo || 'N/A',
                senderEmail: senderUser?.email || 'N/A',
                primaryContactName: primaryContact?.name || 'Emergency Contact',
                primaryContactRelation: primaryContact?.relationship || 'Primary Contact',
                counterpartName: booking?.driver?.user?.fullName || 'Driver Unassigned',
                counterpartPhone: booking?.driver?.user?.phoneNo || 'N/A',
                vehicleModel: booking?.driver?.vehicle?.vehicleModel || 'N/A',
                vehiclePlate: booking?.driver?.vehicle?.vehiclePlateNo || 'N/A',
                bookingId: bookingId || 'N/A',
                pickupAddress: booking?.pickupAddress || 'N/A',
                dropoffAddress: booking?.dropAddress || 'N/A',
                bookingStatus: booking?.status || 'N/A',
                alertType: alertType || 'SOS',
                callStatus: callStatus || 'INITIATED',
                latitude,
                longitude,
                note,
                merchantId: booking?.merchantId || null,
            }).catch(err => console.error('Error dispatching SOS email to passenger primary contact:', err));
        }

        // Send Push & In-App Notification to Merchant (Owner/Admin)
        const targetMerchantId = booking?.merchantId || senderUser?.merchantId || user?.merchantId || null;
        if (targetMerchantId) {
            const passengerName = senderUser?.fullName || 'Passenger';
            const passengerPhone = senderUser?.phoneNo || 'N/A';
            const alertBookingId = bookingId || 'N/A';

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
                        '🚨 Emergency SOS Alert',
                        `SOS Alert for Booking ${alertBookingId}: Passenger ${passengerName}, Contact: ${passengerPhone}`,
                        {
                            type: 'SOS_ALERT',
                            bookingId: String(alertBookingId),
                            passengerName: String(passengerName),
                            passengerPhone: String(passengerPhone),
                            latitude: String(latitude ?? ''),
                            longitude: String(longitude ?? ''),
                            alertType: String(alertType || 'SOS'),
                            source: 'PASSENGER_SOS',
                            merchantId: String(targetMerchantId),
                        }
                    ).catch((err) => {
                        console.error(`[SOS] Failed to send push notification to merchant ${mUser.uid}:`, err?.message);
                    });
                }
            }).catch((err) => {
                console.error('[SOS] Error finding merchant users for SOS notification:', err?.message);
            });
        }

        return returnFormatter(true, emergencyAlertCreatedSuccessfullyMessage, alert);
    } catch (error) {
        console.error('createEmergencyAlertHelper error:', error);
        return returnFormatter(false, failedToCreateEmergencyAlertMessage, error);
    }
};

export const getEmergencyAlertsHelper = async (user, bookingId) => {
    try {
        const userId = user.uid;
        const where = {
            userId,
        };

        if (bookingId) {
            where.bookingId = bookingId;
        }

        const alerts = await prisma.emergencyAlert.findMany({
            where,
            orderBy: {
                createdAt: 'desc',
            },
        });

        return returnFormatter(true, emergencyAlertsFetchedSuccessfullyMessage, alerts);
    } catch (error) {
        console.error('getEmergencyAlertsHelper error:', error);
        return returnFormatter(false, failedToFetchEmergencyAlertsMessage, error);
    }
};

