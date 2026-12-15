import { Role } from '@prisma/client';
import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { toRound2 } from '../../../utils/currency.js';
import { getSocketServer, socketRoomHelpers } from '../../../socket/socket.server.js';
import realtimeService from '../../../services/realtime.service.js';
import { sendPushNotification } from '../../../services/pushNotification.service.js';

/**
 * Get Cash Collection Overview KPIs
 */
export const getCashCollectionOverviewHelper = async (merchantId) => {
    try {
        // Fetch all verified collections recorded for this merchant
        const collections = await prisma.merchantCashCollection.findMany({
            where: { merchantId, status: 'VERIFIED' }
        });

        let totalCollected = 0;
        let submitted = 0;

        for (const col of collections) {
            const amt = Number(col.amount || 0);
            totalCollected += amt;
            if (col.paymentMode === 'BANK_DEPOSIT' || col.paymentMode === 'ONLINE_TRANSFER') {
                submitted += amt;
            }
        }

        // Fetch all owned drivers of this merchant to compute pending and overdue
        const drivers = await prisma.driverProfile.findMany({
            where: {
                isMerchantOwned: true,
                user: {
                    is: {
                        merchantId,
                        isDeleted: false
                    }
                }
            },
            include: {
                bookings: {
                    where: {
                        status: 'COMPLETED',
                        paymentMethod: 'CASH'
                    },
                    select: {
                        fare: true,
                        finalFare: true
                    }
                },
                cashCollections: {
                    where: { status: 'VERIFIED' }
                }
            }
        });

        let pending = 0;
        let overdue = 0;

        for (const d of drivers) {
            const collectedFromRides = toRound2(d.bookings.reduce((sum, r) => sum + Number(r.finalFare ?? r.fare ?? 0), 0));
            const submittedByDriver = toRound2(d.cashCollections.reduce((sum, c) => sum + Number(c.amount || 0), 0));
            const driverPending = toRound2(Math.max(collectedFromRides - submittedByDriver, 0));

            pending = toRound2(pending + driverPending);
            if (driverPending >= 1500) {
                overdue = toRound2(overdue + driverPending);
            }
        }

        const data = {
            totalCollected: toRound2(totalCollected),
            submitted: toRound2(submitted),
            pending: toRound2(pending),
            overdue: toRound2(overdue)
        };

        return returnFormatter(true, "Cash collection KPIs fetched successfully", data);
    } catch (error) {
        console.error("getCashCollectionOverviewHelper error:", error);
        return returnFormatter(false, error.message, null);
    }
};

/**
 * Get Owned Drivers Status Listing
 */
export const getDriverStatusListHelper = async (merchantId, query) => {
    try {
        const page = Math.max(Number(query.page || 1), 1);
        const limit = Math.max(Number(query.limit || 10), 1);
        const { search, status: statusFilter } = query;

        const where = {
            isMerchantOwned: true,
            user: {
                is: {
                    merchantId,
                    isDeleted: false
                }
            }
        };

        if (search) {
            where.OR = [
                { firstName: { contains: search, mode: 'insensitive' } },
                { lastName: { contains: search, mode: 'insensitive' } },
                { driverId: { contains: search, mode: 'insensitive' } }
            ];
        }

        const drivers = await prisma.driverProfile.findMany({
            where,
            include: {
                user: true,
                bookings: {
                    where: {
                        status: 'COMPLETED',
                        paymentMethod: 'CASH'
                    },
                    select: {
                        fare: true,
                        finalFare: true
                    }
                },
                cashCollections: {
                    where: { status: 'VERIFIED' },
                    orderBy: { collectionDate: 'desc' }
                }
            }
        });

        const records = drivers.map(d => {
            const totalRides = d.bookings.length;
            const cashCollected = toRound2(d.bookings.reduce((sum, r) => sum + Number(r.finalFare ?? r.fare ?? 0), 0));
            const submitted = toRound2(d.cashCollections.reduce((sum, c) => sum + Number(c.amount || 0), 0));
            const pending = toRound2(Math.max(cashCollected - submitted, 0));
            const submissionRate = cashCollected > 0 ? Math.round((submitted / cashCollected) * 100) : 100;

            const lastCol = d.cashCollections[0];
            const lastSubmissionDate = lastCol ? lastCol.collectionDate : null;
            const status = pending > 0 ? 'PENDING' : 'SUBMITTED';

            return {
                driverId: d.driverId,
                driverCode: d.driverId,
                fullName: `${d.firstName || ''} ${d.lastName || ''}`.trim() || d.user?.fullName || 'Unknown Driver',
                totalRides,
                cashCollected,
                submitted,
                pending,
                submissionRate,
                lastSubmissionDate,
                status
            };
        });

        // Calculate overall summary across matched drivers before filtering
        const summary = {
            totalRecords: records.length,
            totalCashCollected: toRound2(records.reduce((sum, r) => sum + r.cashCollected, 0)),
            totalSubmitted: toRound2(records.reduce((sum, r) => sum + r.submitted, 0)),
            totalPending: toRound2(records.reduce((sum, r) => sum + r.pending, 0))
        };

        let filteredRecords = records;
        if (statusFilter) {
            filteredRecords = records.filter(r => r.status === statusFilter.toUpperCase());
        }

        const totalItems = filteredRecords.length;
        const totalPages = Math.ceil(totalItems / limit);
        const skip = (page - 1) * limit;
        const slicedRecords = filteredRecords.slice(skip, skip + limit);

        const data = {
            summary,
            items: slicedRecords,
            pagination: {
                page,
                limit,
                total: totalItems,
                totalPages
            }
        };

        return returnFormatter(true, "Drivers cash status fetched successfully", data);
    } catch (error) {
        console.error("getDriverStatusListHelper error:", error);
        return returnFormatter(false, error.message, null);
    }
};

/**
 * Get Dropdown of Eligible Owned Drivers
 */
export const getEligibleDriversDropdownHelper = async (merchantId, query) => {
    try {
        const { search } = query || {};
        const where = {
            isMerchantOwned: true,
            user: {
                is: {
                    merchantId,
                    isDeleted: false
                }
            }
        };

        if (search) {
            const cleanSearch = search.trim();
            where.OR = [
                { firstName: { contains: cleanSearch, mode: 'insensitive' } },
                { lastName: { contains: cleanSearch, mode: 'insensitive' } },
                { driverId: { contains: cleanSearch, mode: 'insensitive' } },
                {
                    user: {
                        is: {
                            OR: [
                                { email: { contains: cleanSearch, mode: 'insensitive' } },
                                { phoneNo: { contains: cleanSearch, mode: 'insensitive' } }
                            ]
                        }
                    }
                }
            ];
        }

        const drivers = await prisma.driverProfile.findMany({
            where,
            include: {
                user: true,
                bookings: {
                    where: {
                        status: 'COMPLETED',
                        paymentMethod: 'CASH'
                    },
                    select: {
                        fare: true,
                        finalFare: true
                    }
                },
                cashCollections: {
                    where: { status: 'VERIFIED' }
                }
            }
        });

        const dropdown = drivers.map(d => {
            const cashCollected = toRound2(d.bookings.reduce((sum, r) => sum + Number(r.finalFare ?? r.fare ?? 0), 0));
            const submitted = toRound2(d.cashCollections.reduce((sum, c) => sum + Number(c.amount || 0), 0));
            const pending = toRound2(Math.max(cashCollected - submitted, 0));
            const name = `${d.firstName || ''} ${d.lastName || ''}`.trim() || d.user?.fullName || 'Unknown Driver';

            return {
                driverId: d.driverId,
                driverCode: d.driverId,
                fullName: name,
                pendingAmount: pending,
                roleName: 'Merchant Driver',
                displayText: `${name} - ${d.driverId} (Pending: ₹${pending.toFixed(2)})`
            };
        });

        return returnFormatter(true, "Eligible drivers dropdown fetched successfully", dropdown);
    } catch (error) {
        console.error("getEligibleDriversDropdownHelper error:", error);
        return returnFormatter(false, error.message, null);
    }
};

/**
 * Record a Manual Cash Collection
 */
export const recordCashCollectionHelper = async (merchantId, dto, adminUserId) => {
    try {
        const driverId = dto.driverId;
        const driver = await prisma.driverProfile.findUnique({
            where: { driverId },
            include: { user: true }
        });

        if (!driver || driver.user?.merchantId !== merchantId || !driver.isMerchantOwned) {
            return returnFormatter(false, "Driver not found or does not belong to this merchant", null);
        }

        const col = await prisma.$transaction(async (tx) => {
            const today = new Date();
            const yyyy = today.getFullYear();
            const mm = String(today.getMonth() + 1).padStart(2, '0');
            const dd = String(today.getDate()).padStart(2, '0');
            const prefix = `RC-${yyyy}${mm}${dd}`;

            const startOfDay = new Date(yyyy, today.getMonth(), today.getDate());
            const endOfDay = new Date(yyyy, today.getMonth(), today.getDate(), 23, 59, 59, 999);

            const countToday = await tx.merchantCashCollection.count({
                where: {
                    merchantId,
                    createdAt: {
                        gte: startOfDay,
                        lte: endOfDay
                    }
                }
            });

            const receiptNumber = `${prefix}-${String(countToday + 1).padStart(6, '0')}`;

            return tx.merchantCashCollection.create({
                data: {
                    merchantId,
                    driverId: driver.driverId,
                    amount: toRound2(dto.amount),
                    collectionDate: new Date(dto.collectionDate || today),
                    paymentMode: dto.paymentMode || 'CASH',
                    receiptNumber,
                    notes: dto.notes || null,
                    status: 'VERIFIED',
                    collectedById: adminUserId || null
                }
            });
        });

        return returnFormatter(true, "Cash collection recorded successfully", col);
    } catch (error) {
        console.error("recordCashCollectionHelper error:", error);
        return returnFormatter(false, error.message, null);
    }
};

/**
 * Send Cash Collection Reminder (WebSocket & Logs)
 */
export const sendReminderHelper = async (merchantId, driverId) => {
    try {
        const driver = await prisma.driverProfile.findUnique({
            where: { driverId },
            include: { user: true }
        });

        if (!driver || driver.user?.merchantId !== merchantId || !driver.isMerchantOwned) {
            return returnFormatter(false, "Driver not found or does not belong to this merchant", null);
        }

        const io = getSocketServer();
        const room = socketRoomHelpers.buildDriverRoom(driverId, merchantId);

        const basePayload = {
            event: 'CASH_COLLECTION_REMINDER',
            title: 'Cash Collection Reminder',
            message: 'Please deposit your pending cash collection amount at the operational desk immediately.',
            driverId,
            timestamp: new Date().toISOString()
        };

        const activeClientsInRoom = io?.sockets?.adapter?.rooms?.get(room)?.size || 0;
        const wsDelivered = activeClientsInRoom > 0;

        realtimeService.emitToDriver(driverId, 'reminder_notification', {
            ...basePayload,
            merchantId,
        });

        const pushResult = await sendPushNotification(
            driverId,
            Role.DRIVER,
            basePayload.title,
            basePayload.message,
            {
                type: 'CASH_COLLECTION_REMINDER',
                event: 'CASH_COLLECTION_REMINDER',
                driverId,
                merchantId: merchantId || '',
            }
        ).catch((err) => {
            console.error(`[CashCollection:Reminder] Push dispatch failed for driver ${driverId}:`, err?.message);
            return { sent: false, error: err?.message };
        });

        const pushSent = Boolean(pushResult?.sent);

        const payload = {
            ...basePayload,
            wsDelivered,
            pushSent,
        };

        console.log(
            `Reminder logged/sent to driver ${driverId} (Delivered WS: ${wsDelivered}, Recipients: ${activeClientsInRoom}, Push Sent: ${pushSent}${pushResult?.reason ? `, Push Reason: ${pushResult.reason}` : ''})`
        );

        const statusMessage = wsDelivered || pushSent
            ? `Cash collection reminder dispatched to driver (WS: ${wsDelivered}, Push: ${pushSent})`
            : "Driver is currently offline and push could not be delivered. In-app notification saved.";

        return returnFormatter(true, statusMessage, payload);
    } catch (error) {
        console.error("sendReminderHelper error:", error);
        return returnFormatter(false, error.message, null);
    }
};

/**
 * Query Recent Collections
 */
export const findAllCollectionsHelper = async (merchantId, query) => {
    try {
        const page = Math.max(Number(query.page || 1), 1);
        const limit = Math.max(Number(query.limit || 10), 1);
        const skip = (page - 1) * limit;

        const where = { merchantId, status: 'VERIFIED' };

        if (query.startDate || query.endDate) {
            where.collectionDate = {};
            if (query.startDate) where.collectionDate.gte = new Date(query.startDate);
            if (query.endDate) {
                const end = new Date(query.endDate);
                end.setHours(23, 59, 59, 999);
                where.collectionDate.lte = end;
            }
        }

        if (query.search) {
            const cleanSearch = query.search.trim();
            where.OR = [
                { receiptNumber: { contains: cleanSearch, mode: 'insensitive' } },
                { driverId: { contains: cleanSearch, mode: 'insensitive' } },
                {
                    driver: {
                        OR: [
                            { firstName: { contains: cleanSearch, mode: 'insensitive' } },
                            { lastName: { contains: cleanSearch, mode: 'insensitive' } }
                        ]
                    }
                }
            ];
        }

        const [items, total, aggregate] = await Promise.all([
            prisma.merchantCashCollection.findMany({
                where,
                skip,
                take: limit,
                include: {
                    driver: {
                        include: { user: true }
                    }
                },
                orderBy: { collectionDate: 'desc' }
            }),
            prisma.merchantCashCollection.count({ where }),
            prisma.merchantCashCollection.aggregate({
                where,
                _sum: { amount: true }
            })
        ]);

        const records = items.map(item => ({
            id: item.id,
            receiptNumber: item.receiptNumber,
            driverId: item.driverId,
            driverDisplayId: item.driver?.user?.displayId || null,
            driverName: `${item.driver?.firstName || ''} ${item.driver?.lastName || ''}`.trim() || item.driver?.user?.fullName || 'Unknown Driver',
            phoneNo: item.driver?.user?.phoneNo || null,
            amount: toRound2(item.amount),
            collectionDate: item.collectionDate,
            paymentMode: item.paymentMode,
            status: item.status,
            notes: item.notes
        }));

        const data = {
            summary: {
                totalRecords: total,
                totalAmount: toRound2(aggregate._sum.amount)
            },
            items: records,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit)
            }
        };

        return returnFormatter(true, "Recent cash collections fetched successfully", data);
    } catch (error) {
        console.error("findAllCollectionsHelper error:", error);
        return returnFormatter(false, error.message, null);
    }
};
