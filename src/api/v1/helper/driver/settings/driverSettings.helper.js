import { z } from "zod";

import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { resolveDriverId, validateDriverContext } from "../common/driverContext.helper.js";

import {
    driverSettingsEndOfDayDestinationClearedSuccessfullyMessage,
    driverSettingsFetchedSuccessfullyMessage,
    driverSettingsUpdatedSuccessfullyMessage,
    driverSettingsResetSuccessfullyMessage,
    driverSettingsFetchFailedMessage,
    driverSettingsUpdateFailedMessage,
    driverSettingsValidationFailedMessage,
    driverSettingsLanguageNotFoundMessage,
    driverSettingsLanguageInactiveMessage,
} from "../../../constants/driverMessage.constant.js";

const settingsSchema = z.object({
    languageId: z.string().trim().min(1).optional().nullable(),
    endOfDayDestination: z.preprocess(
        (value) => (typeof value === "string" && value.trim() === "" ? null : value),
        z.string().trim().min(1).max(150).optional().nullable()
    ),
    backToBackTrips: z.boolean().optional(),
    notificationSounds: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0, {
    message: "At least one setting field is required.",
});

const driverSettingsInclude = {
    language: {
        select: {
            languageId: true,
            name: true,
            key: true,
            code: true,
            nativeName: true,
            isDefault: true,
        },
    },
};

const formatSettings = (settings) => {
    if (!settings) return null;

    return {
        id: settings.id,
        driverId: settings.driverId,
        languageId: settings.languageId || null,
        language: settings.language
            ? {
                id: settings.language.languageId,
                name: settings.language.name,
                key: settings.language.key,
                code: settings.language.code,
                nativeName: settings.language.nativeName || null,
                isDefault: settings.language.isDefault,
            }
            : null,
        endOfDayDestination: settings.endOfDayDestination || null,
        backToBackTrips: settings.backToBackTrips,
        notificationSounds: settings.notificationSounds,
        createdAt: settings.createdAt,
        updatedAt: settings.updatedAt,
    };
};

const validateLanguageSelection = async (languageId) => {
    if (languageId === undefined) {
        return returnFormatter(true, "Language selection unchanged.", null);
    }

    if (languageId === null) {
        return returnFormatter(true, "Language selection cleared.", null);
    }

    const language = await prisma.languageDirectory.findUnique({
        where: {
            languageId,
        },
        select: {
            languageId: true,
            isActive: true,
        },
    });

    if (!language) {
        return returnFormatter(false, driverSettingsLanguageNotFoundMessage, null);
    }

    if (!language.isActive) {
        return returnFormatter(false, driverSettingsLanguageInactiveMessage, null);
    }

    return returnFormatter(true, "Language validated successfully.", language);
};

export const getDriverSettingsHelper = async (user) => {
    try {
        const validation = await validateDriverContext(resolveDriverId(user));

        if (!validation.status) {
            return validation;
        }

        const driverId = validation.data.driverId;

        const settings = await prisma.driverSetting.upsert({
            where: {
                driverId,
            },
            create: {
                driverId,
            },
            update: {},
            include: driverSettingsInclude,
        });

        return returnFormatter(true, driverSettingsFetchedSuccessfullyMessage, {
            settings: formatSettings(settings),
        });
    } catch (error) {
        console.error("getDriverSettingsHelper error :", error);
        return returnFormatter(false, driverSettingsFetchFailedMessage, error);
    }
};

export const upsertDriverSettingsHelper = async (user, body = {}) => {
    try {
        const validation = await validateDriverContext(resolveDriverId(user));

        if (!validation.status) {
            return validation;
        }

        const payload = settingsSchema.safeParse(body);

        if (!payload.success) {
            return returnFormatter(false, driverSettingsValidationFailedMessage, payload.error.issues);
        }

        const languageValidation = await validateLanguageSelection(payload.data.languageId);
        if (!languageValidation.status) {
            return languageValidation;
        }

        const driverId = validation.data.driverId;

        const updateData = {};

        if (payload.data.languageId !== undefined) {
            updateData.languageId = payload.data.languageId || null;
        }

        if (payload.data.endOfDayDestination !== undefined) {
            updateData.endOfDayDestination = payload.data.endOfDayDestination || null;
        }

        if (payload.data.backToBackTrips !== undefined) {
            updateData.backToBackTrips = payload.data.backToBackTrips;
        }

        if (payload.data.notificationSounds !== undefined) {
            updateData.notificationSounds = payload.data.notificationSounds;
        }

        const settings = await prisma.driverSetting.upsert({
            where: {
                driverId,
            },
            create: {
                driverId,
                ...updateData,
            },
            update: updateData,
            include: driverSettingsInclude,
        });

        return returnFormatter(true, driverSettingsUpdatedSuccessfullyMessage, {
            settings: formatSettings(settings),
        });
    } catch (error) {
        console.error("upsertDriverSettingsHelper error :", error);
        return returnFormatter(false, driverSettingsUpdateFailedMessage, error);
    }
};

export const resetDriverSettingsHelper = async (user) => {
    try {
        const validation = await validateDriverContext(resolveDriverId(user));

        if (!validation.status) {
            return validation;
        }

        const driverId = validation.data.driverId;

        const settings = await prisma.driverSetting.upsert({
            where: { driverId },
            create: {
                driverId,
                languageId: null,
                endOfDayDestination: null,
                backToBackTrips: false,
                notificationSounds: true,
            },
            update: {
                languageId: null,
                endOfDayDestination: null,
                backToBackTrips: false,
                notificationSounds: true,
            },
            include: driverSettingsInclude,
        });

        return returnFormatter(true, driverSettingsResetSuccessfullyMessage, {
            settings: formatSettings(settings),
        });
    } catch (error) {
        console.error("resetDriverSettingsHelper error :", error);
        return returnFormatter(false, driverSettingsUpdateFailedMessage, error);
    }
};

export const clearDriverEndOfDayDestinationHelper = async (user) => {
    try {
        const validation = await validateDriverContext(resolveDriverId(user));

        if (!validation.status) {
            return validation;
        }

        const driverId = validation.data.driverId;

        const settings = await prisma.driverSetting.upsert({
            where: { driverId },
            create: {
                driverId,
                endOfDayDestination: null,
            },
            update: {
                endOfDayDestination: null,
            },
            include: driverSettingsInclude,
        });

        return returnFormatter(true, driverSettingsEndOfDayDestinationClearedSuccessfullyMessage, {
            settings: formatSettings(settings),
        });
    } catch (error) {
        console.error("clearDriverEndOfDayDestinationHelper error :", error);
        return returnFormatter(false, driverSettingsUpdateFailedMessage, error);
    }
};
