
import prisma from '../../../config/db.js';

import { returnFormatter } from '../../../formatters/common.formatter.js';

import {
    getUserProfileIncludeFormatter,softDeleteUserFormatter,recoverUserFormatter, getRoleStatusUpdateFormatter, profileResponseFormatter,} from '../../../formatters/user/user/user.formatter.js';


import { userIdRequiredMessage, userNotFoundMessage, userMarkedForDeletionSuccessMessage, failedToMarkUserForDeletionMessage, userAccountRecoveredSuccessMessage, failedToRecoverUserAccountMessage, userAccountNotMarkedForDeletionMessage, profileRetrievedSuccessMessage,
    failedToRetrieveProfileMessage,
} from '../../../constants/userMessage.constant.js';




export const getProfileHelper = async (user) => {
    try {
        const fullUser = await prisma.user.findUnique({
            where: { uid: user.uid },
            include: getUserProfileIncludeFormatter(user.userRole),
        });

        if (!fullUser) {
            return returnFormatter(false, userNotFoundMessage, null);
        }

        let driverDocs = null;

        if (fullUser.userRole === 'DRIVER') {
            driverDocs = await prisma.driverDocs.findUnique({
                where: { driverDocId: user.uid },
            });
        }

        const formattedProfile = profileResponseFormatter(fullUser, driverDocs);

        return returnFormatter(true, profileRetrievedSuccessMessage, formattedProfile);
    } catch (error) {
        console.error('getProfileHelper error :', error);
        return returnFormatter(false, failedToRetrieveProfileMessage, error);
    }
};



export const softDeleteUserHelper = async (userId) => {
    try {

        if (!userId) {
            return returnFormatter(false, userIdRequiredMessage, null);
        }

        const user = await prisma.user.findUnique({
            where: { uid: userId },
        });

        if (!user) {
            return returnFormatter(false, userNotFoundMessage, null);
        }

        await prisma.$transaction(async (tx) => {
            await tx.user.update({
                where: { uid: userId },
                data: softDeleteUserFormatter(),
            });

            const roleStatusUpdate = getRoleStatusUpdateFormatter(user.userRole, false);

            if (roleStatusUpdate) {
                await tx[roleStatusUpdate.model].update({
                    where: { [roleStatusUpdate.where]: userId },
                    data: roleStatusUpdate.data,
                });
            }
        });

        return returnFormatter(true, userMarkedForDeletionSuccessMessage, null);
    } catch (error) {
        console.error('softDeleteUserHelper error :', error);
        return returnFormatter(false, failedToMarkUserForDeletionMessage, error);
    }
};

export const recoverUserHelper = async (userId) => {
    try {
        if (!userId) {
            return returnFormatter(false, userIdRequiredMessage, null);
        }

        const user = await prisma.user.findUnique({
            where: { uid: userId },
        });

        if (!user) {
            return returnFormatter(false, userNotFoundMessage, null);
        }

        if (!user.deletedAt) {
            return returnFormatter(false, userAccountNotMarkedForDeletionMessage, null);
        }

        await prisma.$transaction(async (tx) => {
            await tx.user.update({
                where: { uid: userId },
                data: recoverUserFormatter(),
            });

            const roleStatusUpdate = getRoleStatusUpdateFormatter(user.userRole, true);

            if (roleStatusUpdate) {
                await tx[roleStatusUpdate.model].update({
                    where: { [roleStatusUpdate.where]: userId },
                    data: roleStatusUpdate.data,
                });
            }
        });

        return returnFormatter(true, userAccountRecoveredSuccessMessage, null);
    } catch (error) {
        console.error('recoverUserHelper error :', error);
        return returnFormatter(false, failedToRecoverUserAccountMessage, error);
    }
};
