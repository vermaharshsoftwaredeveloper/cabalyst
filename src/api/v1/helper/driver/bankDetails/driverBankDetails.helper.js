import { z } from "zod";

import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { resolveDriverId, validateDriverContext } from "../common/driverContext.helper.js";

import {
    driverBankDetailsFetchedSuccessfullyMessage,
    driverBankDetailsUpdatedSuccessfullyMessage,
    driverBankDetailsDeletedSuccessfullyMessage,
    driverBankDetailsNotFoundMessage,
    driverBankDetailsFetchFailedMessage,
    driverBankDetailsUpdateFailedMessage,
    driverBankDetailsDeleteFailedMessage,
    driverBankDetailsValidationFailedMessage,
} from "../../../constants/driverMessage.constant.js";

const optionalNullableText = (minLength) =>
    z.preprocess(
        (value) => (typeof value === "string" && value.trim() === "" ? null : value),
        z.string().trim().min(minLength).nullable().optional()
    );

const bankDetailsSchema = z.object({
    accountHolderName: z.string().trim().min(1),
    bankName: z.string().trim().min(1),
    accountNumber: z.string().trim().min(4),
    ifsc: z.string().trim().min(1),
    associatedPhoneNumber: z.string().trim().min(7),
    upiId: optionalNullableText(3),
    isPrimary: z.boolean().optional(),
});



const maskValue = (value, visibleCount = 4) => {
    if (!value) return null;

    const text = String(value).trim();
    if (text.length <= visibleCount) {
        return text;
    }

    return `${"*".repeat(Math.max(0, text.length - visibleCount))}${text.slice(-visibleCount)}`;
};

export const formatBankDetails = (bankDetail) => {
    if (!bankDetail) return null;

    return {
        id: bankDetail.id,
        driverId: bankDetail.driverId,
        accountHolderName: bankDetail.accountHolderName,
        bankName: bankDetail.bankName,
        accountNumber: bankDetail.accountNumber,
        maskedAccountNumber: maskValue(bankDetail.accountNumber),
        ifsc: bankDetail.ifsc,
        associatedPhoneNumber: bankDetail.associatedPhoneNumber || null,
        maskedAssociatedPhoneNumber: maskValue(bankDetail.associatedPhoneNumber),
        upiId: bankDetail.upiId || null,
        isPrimary: bankDetail.isPrimary,
        createdAt: bankDetail.createdAt,
        updatedAt: bankDetail.updatedAt,
    };
};

export const getDriverBankDetailsHelper = async (user) => {
    try {
        const validation = await validateDriverContext(resolveDriverId(user));

        if (!validation.status) {
            return validation;
        }


        const bankDetail = await prisma.driverBankDetail.findUnique({
            where: {
                driverId: validation.data.driverId,
            },
        });

        if (!bankDetail) {
            return returnFormatter(true, driverBankDetailsFetchedSuccessfullyMessage, {
                
                bankDetails: null,
            });
        }

        return returnFormatter(true, driverBankDetailsFetchedSuccessfullyMessage, {

            bankDetails: formatBankDetails(bankDetail),

        });


    } catch (error) {

        console.error("getDriverBankDetailsHelper error :", error);

        return returnFormatter(false, driverBankDetailsFetchFailedMessage, error);

    }
};




export const upsertDriverBankDetailsHelper = async (user, body = {}) => {


    try {

        const validation = await validateDriverContext(resolveDriverId(user));


        if (!validation.status) {
            return validation;
        }

        const payload = bankDetailsSchema.safeParse(body);

        if (!payload.success) {
            return returnFormatter(false, driverBankDetailsValidationFailedMessage, payload.error.issues);

        }


        const bankDetail = await prisma.driverBankDetail.upsert({

            where: {
                driverId: validation.data.driverId,
            },
            create: {
                driverId: validation.data.driverId,
                ...payload.data,
            },
            update: {
                ...payload.data,

            },
        });

        return returnFormatter(true, driverBankDetailsUpdatedSuccessfullyMessage, {

            bankDetails: formatBankDetails(bankDetail),

        });

    } catch (error) {

        console.error("upsertDriverBankDetailsHelper error :", error);

        return returnFormatter(false, driverBankDetailsUpdateFailedMessage, error);

    }
};

export const deleteDriverBankDetailsHelper = async (user) => {
    try {
        const validation = await validateDriverContext(resolveDriverId(user));

        if (!validation.status) {
            return validation;
        }

        const bankDetail = await prisma.driverBankDetail.findUnique({
            where: {
                driverId: validation.data.driverId,
            },
        });

        if (!bankDetail) {
            return returnFormatter(false, driverBankDetailsNotFoundMessage, null);
        }

        await prisma.driverBankDetail.delete({
            where: {
                driverId: validation.data.driverId,
            },
        });

        return returnFormatter(true, driverBankDetailsDeletedSuccessfullyMessage, null);
    } catch (error) {
        console.error("deleteDriverBankDetailsHelper error :", error);
        return returnFormatter(false, driverBankDetailsDeleteFailedMessage, error);
    }
};
