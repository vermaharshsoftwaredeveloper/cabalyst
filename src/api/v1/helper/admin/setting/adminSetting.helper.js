import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import bcrypt from 'bcrypt';
import { writeAdminAuditLog } from '../audit/adminAudit.helper.js';
import { invalidateAdminTrackingVehicleIconsCache } from '../../../utils/tracking.util.js';
import { reinitializeFirebaseAdmin } from '../../../config/firebase.js';

// Ensure admin settings record exists (retrieve first, or create with defaults)
export const ensureAdminSettingsRecord = async (tx = prisma) => {
    let settings = await tx.adminSetting.findFirst();

    if (!settings) {
        settings = await tx.adminSetting.create({
            data: {
                adminSupportNumber: '+910000000000',
                adminSupportEmail: 'admin@cabalyst.com',
                companyName: 'CABALYST TECHNOLOGIES',
                companyAddress: 'Sector 48, Gurgaon, Haryana, India',
                companyPincode: '122002',
                gstNo: '06AAAAR1234F1Z5',
                trackingCarIcon: 'https://cdn-icons-png.flaticon.com/512/3202/3202926.png',
                trackingBikeIcon: 'https://cdn-icons-png.flaticon.com/512/2972/2972185.png',
                trackingAutoIcon: 'https://cdn-icons-png.flaticon.com/512/1048/1048313.png',
            },
        });
    }

    return settings;
};

export const getAdminSettingsHelper = async () => {
    try {
        const settings = await ensureAdminSettingsRecord(prisma);
        return returnFormatter(true, 'Admin platform settings fetched successfully.', {
            adminSupportNumber: settings.adminSupportNumber,
            adminSupportEmail: settings.adminSupportEmail,
            companyName: settings.companyName,
            companyAddress: settings.companyAddress,
            companyPincode: settings.companyPincode,
            companyPic: settings.companyPic,
            gstNo: settings.gstNo,
            mailHost: settings.mailHost,
            mailPort: settings.mailPort,
            mailUser: settings.mailUser,
            mailPass: settings.mailPass ? '••••••••' : null,
            firebaseProjectId: settings.firebaseProjectId,
            firebasePrivateKeyId: settings.firebasePrivateKeyId ? '••••••••' : null,
            firebasePrivateKey: settings.firebasePrivateKey ? '••••••••' : null,
            firebaseClientEmail: settings.firebaseClientEmail,
            firebaseClientId: settings.firebaseClientId,
            firebaseAuthUri: settings.firebaseAuthUri,
            firebaseTokenUri: settings.firebaseTokenUri,
            firebaseAuthProviderCertUrl: settings.firebaseAuthProviderCertUrl,
            firebaseClientCertUrl: settings.firebaseClientCertUrl,
            firebaseUniverseDomain: settings.firebaseUniverseDomain,
            firebaseStorageBucket: settings.firebaseStorageBucket,
            firebaseApiKey: settings.firebaseApiKey ? '••••••••' : null,
            firebaseAuthDomain: settings.firebaseAuthDomain,
            firebaseMessagingSenderId: settings.firebaseMessagingSenderId,
            firebaseAppId: settings.firebaseAppId,
            firebaseMeasurementId: settings.firebaseMeasurementId,
            googleAuthClientId: settings.googleAuthClientId,
            googleAuthClientSecret: settings.googleAuthClientSecret ? '••••••••' : null,
            msg91AuthKey: settings.msg91AuthKey ? '••••••••' : null,
            msg91SenderId: settings.msg91SenderId || process.env.MSG91_SENDER_ID || 'NISVCE',
            msg91OtpTemplateId: settings.msg91OtpTemplateId || process.env.MSG91_OTP_TEMPLATE_ID || '6aca06c093e7a5986008b912',
            msg91BookingTemplateId: settings.msg91BookingTemplateId || process.env.MSG91_BOOKING_TEMPLATE_ID || null,
            msg91CostPerApi: settings.msg91CostPerApi,
            msg91LimitPercentageForAlert: settings.msg91LimitPercentageForAlert ?? settings.msg91LimitPercentage,
            msg91LimitPercentage: settings.msg91LimitPercentageForAlert ?? settings.msg91LimitPercentage,
            razorpayKeyId: settings.razorpayKeyId,
            razorpayKeySecret: settings.razorpayKeySecret ? '••••••••' : null,
            googleMapsApiKey: settings.googleMapsApiKey ? '••••••••' : null,
            googleMapsCostPerApi: settings.googleMapsCostPerApi,
            googleMapsLimitPercentageForAlert: settings.googleMapsLimitPercentageForAlert ?? settings.googleMapsLimitPercentage,
            googleMapsLimitPercentage: settings.googleMapsLimitPercentageForAlert ?? settings.googleMapsLimitPercentage,
            webrtcCostPerMinute: settings.webrtcCostPerMinute ? Number(settings.webrtcCostPerMinute) : 0.50,
            webrtcLimitPercentageForAlert: settings.webrtcLimitPercentageForAlert ?? 80,
            webrtcLimitPercentage: settings.webrtcLimitPercentageForAlert ?? 80,
            firebaseStorageCostPerGb: settings.firebaseStorageCostPerGb !== null && settings.firebaseStorageCostPerGb !== undefined
                ? Number(settings.firebaseStorageCostPerGb)
                : 0.026,
            firebaseStorageLimitPercentageForAlert: settings.firebaseStorageLimitPercentageForAlert ?? 80,
            firebaseStorageLimitPercentage: settings.firebaseStorageLimitPercentageForAlert ?? 80,
            trackingCarIcon: settings.trackingCarIcon || null,
            trackingBikeIcon: settings.trackingBikeIcon || null,
            trackingAutoIcon: settings.trackingAutoIcon || null,
            vehicleIcons: {
                CAR: settings.trackingCarIcon || null,
                BIKE: settings.trackingBikeIcon || null,
                AUTO: settings.trackingAutoIcon || null,
            },
        });
    } catch (error) {
        console.error('getAdminSettingsHelper error:', error);
        return returnFormatter(false, 'Failed to fetch admin settings.', error.message);
    }
};

export const updateAdminSettingsHelper = async (payload = {}, adminUser = null) => {
    const {
        adminSupportNumber,
        adminSupportEmail,
        companyName,
        companyAddress,
        companyPincode,
        companyPic,
        gstNo,
        mailHost,
        mailPort,
        mailUser,
        mailPass,
        firebaseProjectId,
        firebasePrivateKeyId,
        firebasePrivateKey,
        firebaseClientEmail,
        firebaseClientId,
        firebaseAuthUri,
        firebaseTokenUri,
        firebaseAuthProviderCertUrl,
        firebaseClientCertUrl,
        firebaseUniverseDomain,
        firebaseStorageBucket,
        firebaseApiKey,
        firebaseAuthDomain,
        firebaseMessagingSenderId,
        firebaseAppId,
        firebaseMeasurementId,
        googleAuthClientId,
        googleAuthClientSecret,
        msg91AuthKey,
        msg91SenderId,
        msg91OtpTemplateId,
        msg91BookingTemplateId,
        msg91CostPerApi,
        msg91LimitPercentageForAlert,
        msg91LimitPercentage,
        razorpayKeyId,
        razorpayKeySecret,
        googleMapsApiKey,
        googleMapsCostPerApi,
        googleMapsLimitPercentageForAlert,
        googleMapsLimitPercentage,
        webrtcCostPerMinute,
        webrtcLimitPercentageForAlert,
        webrtcLimitPercentage,
        firebaseStorageCostPerGb,
        firebaseStorageLimitPercentageForAlert,
        firebaseStorageLimitPercentage,
        trackingCarIcon,
        trackingBikeIcon,
        trackingAutoIcon,
        vehicleIcons,
        adminPassword,
    } = payload;

    try {
        if (!adminUser) {
            return returnFormatter(false, 'Admin user not identified.');
        }

        const adminUserId = typeof adminUser === 'object' ? (adminUser.uid || adminUser.id) : adminUser;

        if (!adminPassword) {
            return returnFormatter(false, 'Admin password is required to update settings.');
        }

        const adminData = await prisma.user.findUnique({
            where: { uid: adminUserId }
        });

        if (!adminData || !adminData.password) {
            return returnFormatter(false, 'Admin user not found or password not set.');
        }

        const isMatch = await bcrypt.compare(adminPassword, adminData.password);
        if (!isMatch) {
            return returnFormatter(false, 'Incorrect admin password.');
        }

        const oldSettings = await ensureAdminSettingsRecord(prisma);

        const updateData = {};
        if (adminSupportNumber !== undefined) updateData.adminSupportNumber = adminSupportNumber;
        if (adminSupportEmail !== undefined) updateData.adminSupportEmail = adminSupportEmail;
        if (companyName !== undefined) updateData.companyName = companyName;
        if (companyAddress !== undefined) updateData.companyAddress = companyAddress;
        if (companyPincode !== undefined) updateData.companyPincode = companyPincode;
        if (companyPic !== undefined) updateData.companyPic = companyPic;
        if (gstNo !== undefined) updateData.gstNo = gstNo;
        if (mailHost !== undefined) updateData.mailHost = mailHost;
        if (mailPort !== undefined) updateData.mailPort = mailPort !== null && mailPort !== undefined ? Number(mailPort) : null;
        if (mailUser !== undefined) updateData.mailUser = mailUser;
        if (mailPass !== undefined && mailPass !== '••••••••') {
            updateData.mailPass = mailPass;
        }
        if (firebaseProjectId !== undefined) updateData.firebaseProjectId = firebaseProjectId;
        if (firebasePrivateKeyId !== undefined && firebasePrivateKeyId !== '••••••••') updateData.firebasePrivateKeyId = firebasePrivateKeyId;
        if (firebasePrivateKey !== undefined && firebasePrivateKey !== '••••••••') updateData.firebasePrivateKey = firebasePrivateKey;
        if (firebaseClientEmail !== undefined) updateData.firebaseClientEmail = firebaseClientEmail;
        if (firebaseClientId !== undefined) updateData.firebaseClientId = firebaseClientId;
        if (firebaseAuthUri !== undefined) updateData.firebaseAuthUri = firebaseAuthUri;
        if (firebaseTokenUri !== undefined) updateData.firebaseTokenUri = firebaseTokenUri;
        if (firebaseAuthProviderCertUrl !== undefined) updateData.firebaseAuthProviderCertUrl = firebaseAuthProviderCertUrl;
        if (firebaseClientCertUrl !== undefined) updateData.firebaseClientCertUrl = firebaseClientCertUrl;
        if (firebaseUniverseDomain !== undefined) updateData.firebaseUniverseDomain = firebaseUniverseDomain;
        if (firebaseStorageBucket !== undefined) updateData.firebaseStorageBucket = firebaseStorageBucket;
        if (firebaseApiKey !== undefined && firebaseApiKey !== '••••••••') updateData.firebaseApiKey = firebaseApiKey;
        if (firebaseAuthDomain !== undefined) updateData.firebaseAuthDomain = firebaseAuthDomain;
        if (firebaseMessagingSenderId !== undefined) updateData.firebaseMessagingSenderId = firebaseMessagingSenderId;
        if (firebaseAppId !== undefined) updateData.firebaseAppId = firebaseAppId;
        if (firebaseMeasurementId !== undefined) updateData.firebaseMeasurementId = firebaseMeasurementId;
        if (googleAuthClientId !== undefined) updateData.googleAuthClientId = googleAuthClientId;
        if (googleAuthClientSecret !== undefined && googleAuthClientSecret !== '••••••••') {
            updateData.googleAuthClientSecret = googleAuthClientSecret;
        }
        if (msg91AuthKey !== undefined && msg91AuthKey !== '••••••••') {
            updateData.msg91AuthKey = msg91AuthKey;
        }
        if (msg91SenderId !== undefined) updateData.msg91SenderId = msg91SenderId;
        if (msg91OtpTemplateId !== undefined) updateData.msg91OtpTemplateId = msg91OtpTemplateId;
        if (msg91BookingTemplateId !== undefined) updateData.msg91BookingTemplateId = msg91BookingTemplateId;
        if (msg91CostPerApi !== undefined) updateData.msg91CostPerApi = msg91CostPerApi !== null ? Number(msg91CostPerApi) : null;
        const effectiveMsg91Limit = msg91LimitPercentageForAlert !== undefined ? msg91LimitPercentageForAlert : msg91LimitPercentage;
        if (effectiveMsg91Limit !== undefined) {
            updateData.msg91LimitPercentageForAlert = effectiveMsg91Limit !== null ? Number(effectiveMsg91Limit) : null;
        }
        if (razorpayKeyId !== undefined) updateData.razorpayKeyId = razorpayKeyId;
        if (razorpayKeySecret !== undefined && razorpayKeySecret !== '••••••••') {
            updateData.razorpayKeySecret = razorpayKeySecret;
        }
        if (googleMapsApiKey !== undefined && googleMapsApiKey !== '••••••••') {
            updateData.googleMapsApiKey = googleMapsApiKey;
        }
        if (googleMapsCostPerApi !== undefined) updateData.googleMapsCostPerApi = googleMapsCostPerApi !== null ? Number(googleMapsCostPerApi) : null;
        const effectiveGoogleLimit = googleMapsLimitPercentageForAlert !== undefined ? googleMapsLimitPercentageForAlert : googleMapsLimitPercentage;
        if (effectiveGoogleLimit !== undefined) {
            updateData.googleMapsLimitPercentageForAlert = effectiveGoogleLimit !== null ? Number(effectiveGoogleLimit) : null;
        }

        if (webrtcCostPerMinute !== undefined) {
            updateData.webrtcCostPerMinute = webrtcCostPerMinute !== null ? Number(webrtcCostPerMinute) : null;
        }
        const effectiveWebRtcLimit = webrtcLimitPercentageForAlert !== undefined ? webrtcLimitPercentageForAlert : webrtcLimitPercentage;
        if (effectiveWebRtcLimit !== undefined) {
            updateData.webrtcLimitPercentageForAlert = effectiveWebRtcLimit !== null ? Number(effectiveWebRtcLimit) : null;
        }

        if (firebaseStorageCostPerGb !== undefined) {
            updateData.firebaseStorageCostPerGb = firebaseStorageCostPerGb !== null ? Number(firebaseStorageCostPerGb) : null;
        }
        const effectiveStorageLimit = firebaseStorageLimitPercentageForAlert !== undefined
            ? firebaseStorageLimitPercentageForAlert
            : firebaseStorageLimitPercentage;
        if (effectiveStorageLimit !== undefined) {
            updateData.firebaseStorageLimitPercentageForAlert = effectiveStorageLimit !== null ? Number(effectiveStorageLimit) : null;
        }

        if (trackingCarIcon !== undefined) updateData.trackingCarIcon = trackingCarIcon;
        else if (vehicleIcons?.CAR !== undefined) updateData.trackingCarIcon = vehicleIcons.CAR;

        if (trackingBikeIcon !== undefined) updateData.trackingBikeIcon = trackingBikeIcon;
        else if (vehicleIcons?.BIKE !== undefined) updateData.trackingBikeIcon = vehicleIcons.BIKE;

        if (trackingAutoIcon !== undefined) updateData.trackingAutoIcon = trackingAutoIcon;
        else if (vehicleIcons?.AUTO !== undefined) updateData.trackingAutoIcon = vehicleIcons.AUTO;

        const updatedSettings = await prisma.$transaction(async (tx) => {
            const updated = await tx.adminSetting.update({
                where: { id: oldSettings.id },
                data: updateData,
            });

            // Write admin audit log
            await writeAdminAuditLog(tx, {
                adminUser: adminUserId,
                module: 'ADMIN_SETTING',
                action: 'UPDATE_ADMIN_SETTINGS',
                entityId: updated.id,
                oldValue: {
                    adminSupportNumber: oldSettings.adminSupportNumber,
                    adminSupportEmail: oldSettings.adminSupportEmail,
                    companyName: oldSettings.companyName,
                    companyAddress: oldSettings.companyAddress,
                    companyPincode: oldSettings.companyPincode,
                    companyPic: oldSettings.companyPic,
                    gstNo: oldSettings.gstNo,
                    mailHost: oldSettings.mailHost,
                    mailPort: oldSettings.mailPort,
                    mailUser: oldSettings.mailUser,
                },
                newValue: {
                    adminSupportNumber: updated.adminSupportNumber,
                    adminSupportEmail: updated.adminSupportEmail,
                    companyName: updated.companyName,
                    companyAddress: updated.companyAddress,
                    companyPincode: updated.companyPincode,
                    companyPic: updated.companyPic,
                    gstNo: updated.gstNo,
                    mailHost: updated.mailHost,
                    mailPort: updated.mailPort,
                    mailUser: updated.mailUser,
                },
            });

            return updated;
        });

        const result = returnFormatter(true, 'Admin platform settings updated successfully.', {
            adminSupportNumber: updatedSettings.adminSupportNumber,
            adminSupportEmail: updatedSettings.adminSupportEmail,
            companyName: updatedSettings.companyName,
            companyAddress: updatedSettings.companyAddress,
            companyPincode: updatedSettings.companyPincode,
            companyPic: updatedSettings.companyPic,
            gstNo: updatedSettings.gstNo,
            mailHost: updatedSettings.mailHost,
            mailPort: updatedSettings.mailPort,
            mailUser: updatedSettings.mailUser,
            mailPass: updatedSettings.mailPass ? '••••••••' : null,
            firebaseProjectId: updatedSettings.firebaseProjectId,
            firebasePrivateKeyId: updatedSettings.firebasePrivateKeyId ? '••••••••' : null,
            firebasePrivateKey: updatedSettings.firebasePrivateKey ? '••••••••' : null,
            firebaseClientEmail: updatedSettings.firebaseClientEmail,
            firebaseClientId: updatedSettings.firebaseClientId,
            firebaseAuthUri: updatedSettings.firebaseAuthUri,
            firebaseTokenUri: updatedSettings.firebaseTokenUri,
            firebaseAuthProviderCertUrl: updatedSettings.firebaseAuthProviderCertUrl,
            firebaseClientCertUrl: updatedSettings.firebaseClientCertUrl,
            firebaseUniverseDomain: updatedSettings.firebaseUniverseDomain,
            firebaseStorageBucket: updatedSettings.firebaseStorageBucket,
            firebaseApiKey: updatedSettings.firebaseApiKey ? '••••••••' : null,
            firebaseAuthDomain: updatedSettings.firebaseAuthDomain,
            firebaseMessagingSenderId: updatedSettings.firebaseMessagingSenderId,
            firebaseAppId: updatedSettings.firebaseAppId,
            firebaseMeasurementId: updatedSettings.firebaseMeasurementId,
            googleAuthClientId: updatedSettings.googleAuthClientId,
            googleAuthClientSecret: updatedSettings.googleAuthClientSecret ? '••••••••' : null,
            msg91AuthKey: updatedSettings.msg91AuthKey ? '••••••••' : null,
            msg91SenderId: updatedSettings.msg91SenderId,
            msg91CostPerApi: updatedSettings.msg91CostPerApi,
            razorpayKeyId: updatedSettings.razorpayKeyId,
            razorpayKeySecret: updatedSettings.razorpayKeySecret ? '••••••••' : null,
            googleMapsApiKey: updatedSettings.googleMapsApiKey ? '••••••••' : null,
            googleMapsCostPerApi: updatedSettings.googleMapsCostPerApi,
            webrtcCostPerMinute: updatedSettings.webrtcCostPerMinute ? Number(updatedSettings.webrtcCostPerMinute) : 0.50,
            webrtcLimitPercentageForAlert: updatedSettings.webrtcLimitPercentageForAlert ?? 80,
            webrtcLimitPercentage: updatedSettings.webrtcLimitPercentageForAlert ?? 80,
            firebaseStorageCostPerGb: updatedSettings.firebaseStorageCostPerGb !== null && updatedSettings.firebaseStorageCostPerGb !== undefined
                ? Number(updatedSettings.firebaseStorageCostPerGb)
                : 0.026,
            firebaseStorageLimitPercentageForAlert: updatedSettings.firebaseStorageLimitPercentageForAlert ?? 80,
            firebaseStorageLimitPercentage: updatedSettings.firebaseStorageLimitPercentageForAlert ?? 80,
            trackingCarIcon: updatedSettings.trackingCarIcon || null,
            trackingBikeIcon: updatedSettings.trackingBikeIcon || null,
            trackingAutoIcon: updatedSettings.trackingAutoIcon || null,
            vehicleIcons: {
                CAR: updatedSettings.trackingCarIcon || null,
                BIKE: updatedSettings.trackingBikeIcon || null,
                AUTO: updatedSettings.trackingAutoIcon || null,
            },
        });
        invalidateAdminTrackingVehicleIconsCache();

        if (
            firebaseProjectId !== undefined ||
            firebasePrivateKey !== undefined ||
            firebaseClientEmail !== undefined ||
            firebaseStorageBucket !== undefined
        ) {
            reinitializeFirebaseAdmin().catch((err) => {
                console.error('[AdminSettings] Error reinitializing Firebase Admin:', err.message);
            });
        }

        return result;
    } catch (error) {
        console.error('updateAdminSettingsHelper error:', error);
        return returnFormatter(false, 'Failed to update admin settings.', error.message);
    }
};
