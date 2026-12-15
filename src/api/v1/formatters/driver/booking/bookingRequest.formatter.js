
import {
    buildDriverRequestPayloadFromRequest,
    getDriverBookingRequestInclude,
    getLiveBookingRequestCutoff,
} from "../../../helper/common/dispatch/driverRequestPayload.helper.js";

const getBookingRequestModeWhere = (mode) => {
    if (mode === "scheduled") {
        return {
            isScheduled: true,
        };
    }

    if (mode === "instant") {
        return {
            isScheduled: false,
        };
    }

    return null;
};

export const driverBookingRequestIncludeFormatter = () => getDriverBookingRequestInclude();

export const getAllDriverBookingRequestsFormatter = (driverId, mode) => {
    const modeWhere = getBookingRequestModeWhere(mode);
    const bookingStatusWhere = {
        status: {
            in: ["SEARCHING", "WAITING", "SCHEDULED", "SCHEDULED_CONFIRMED"],
        },
    };

    const where = {
        driverId,
        status: {
            in: ["SENT", "PENDING"],
        },
    };

    if (modeWhere?.isScheduled === true) {
        where.booking = {
            ...bookingStatusWhere,
            isScheduled: true,
        };
    } else if (modeWhere?.isScheduled === false) {
        where.createdAt = {
            gte: getLiveBookingRequestCutoff(),
        };
        where.booking = {
            ...bookingStatusWhere,
            isScheduled: false,
        };
    } else {
        where.OR = [
            {
                booking: {
                    ...bookingStatusWhere,
                    isScheduled: true,
                },
            },
            {
                createdAt: {
                    gte: getLiveBookingRequestCutoff(),
                },
                booking: {
                    ...bookingStatusWhere,
                    isScheduled: false,
                },
            },
        ];
    }

    return {
        where,
        include: driverBookingRequestIncludeFormatter(),
        orderBy: [
            {
                createdAt: "desc",
            },
        ],
    };
};

export const getDriverBookingRequestByIdFormatter = (id, driverId) => ({
    where: {
        id,
        driverId,
    },
    include: driverBookingRequestIncludeFormatter(),
});

export const driverBookingRequestResponseFormatter = (request) => {
    return buildDriverRequestPayloadFromRequest(request);
};

export const driverBookingRequestListResponseFormatter = (requests = []) => {
    return Promise.all(requests.map((request) => driverBookingRequestResponseFormatter(request)));
};
