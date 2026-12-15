import prisma from "../../../config/db.js";
import { getLiveBookingRequestCutoff } from "./driverRequestPayload.helper.js";

const liveRequestStatuses = ["SENT", "PENDING"];

export const closeOpenBookingRequests = async (
    bookingId,
    status = "MISSED",
    tx = prisma,
) => {
    if (!bookingId) return { count: 0 };

    return tx.bookingRequest.updateMany({
        where: {
            bookingId,
            status: {
                in: liveRequestStatuses,
            },
        },
        data: {
            status,
        },
    });
};

export const countActiveBookingRequests = async (bookingId, tx = prisma) => {
    if (!bookingId) return 0;

    return tx.bookingRequest.count({
        where: {
            bookingId,
            status: {
                in: liveRequestStatuses,
            },
            createdAt: {
                gte: getLiveBookingRequestCutoff(),
            },
        },
    });
};

export const getBookingsWithActiveRequests = async (bookingIds = [], tx = prisma) => {
    if (!bookingIds.length) return [];

    const requests = await tx.bookingRequest.findMany({
        where: {
            bookingId: {
                in: bookingIds,
            },
            status: {
                in: liveRequestStatuses,
            },
            createdAt: {
                gte: getLiveBookingRequestCutoff(),
            },
        },
        select: {
            bookingId: true,
        },
        distinct: ["bookingId"],
    });

    return requests.map((request) => request.bookingId);
};
