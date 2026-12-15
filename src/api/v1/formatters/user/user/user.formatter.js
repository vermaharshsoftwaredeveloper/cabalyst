

import { normalizeRBACRole } from '../../../constants/rbac.constant.js';

export const getUserProfileIncludeFormatter = (userRole) => ({

    passengerProfile: userRole === 'PASSENGER',
    driverProfile: userRole === 'DRIVER',
    employeeProfile: ['ADMIN', 'STAFF', 'SUPER_ADMIN'].includes(normalizeRBACRole(userRole)),
});

export const softDeleteUserFormatter = () => ({
    deletedAt: new Date(),
    isDeleted: true,
});

export const recoverUserFormatter = () => ({
    deletedAt: null,
    isDeleted: false,
});

export const getRoleStatusUpdateFormatter = (userRole, isRecover = false) => {
    if (userRole === 'DRIVER') {
        return {
            model: 'driverProfile',
            where: 'driverId',
            data: {
                status: isRecover ? 'ACTIVE' : 'SUSPENDED',
            },
        };
    }

    if (userRole === 'PASSENGER') {
        return {
            model: 'passengerProfile',
            where: 'passengerId',
            data: {
                status: isRecover ? 'ACTIVE' : 'SUSPENDED',
            },
        };
    }

    return null;
};

export const profileResponseFormatter = (userData, driverDocs = null) => {
    if (driverDocs) {
        return {
            ...userData,
            driverDocs,
        };
    }

    return userData;
};
