import path from 'node:path';
import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import {
    getMerchantStorageSummary,
    releaseMerchantStorage,
} from '../../../services/tokenTracking.service.js';
import {
    deleteFileFromFirebase,
    downloadFileBufferFromFirebase,
    getFirebaseFileDownloadUrl,
    getFirebaseFileMetadata,
} from '../../../utils/uploadFile.js';
import { buildZipArchiveBuffer } from '../../../utils/zipArchive.util.js';

const bytesToMb = (bytes) => Number((Number(bytes || 0) / (1024 * 1024)).toFixed(2));

const formatDuration = (seconds) => {
    const s = Math.max(0, Math.round(Number(seconds || 0)));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
    if (mins > 0) return `${mins}m ${secs}s`;
    return `${secs}s`;
};

const extractStoragePath = (fileUrlOrPath) => {
    if (!fileUrlOrPath) return '';
    let value = String(fileUrlOrPath).trim();
    const googleApisIdx = value.indexOf('storage.googleapis.com/');
    if (googleApisIdx !== -1) {
        const afterHost = value.slice(googleApisIdx + 'storage.googleapis.com/'.length);
        const firstSlash = afterHost.indexOf('/');
        if (firstSlash !== -1) {
            value = afterHost.slice(firstSlash + 1);
        }
    } else if (value.includes('firebasestorage.googleapis.com/')) {
        const oIdx = value.indexOf('/o/');
        if (oIdx !== -1) {
            const encoded = value.slice(oIdx + 3).split('?')[0];
            try {
                value = decodeURIComponent(encoded);
            } catch {
                value = encoded;
            }
        }
    }
    return value.split('?')[0].replace(/^\/+/, '');
};

const extractFileName = (filePathOrUrl, fallback = 'file') => {
    const cleaned = extractStoragePath(filePathOrUrl);
    if (!cleaned) return fallback;
    const base = path.posix.basename(cleaned);
    return base || fallback;
};

const loadStorageObjectLookup = async (merchantId) => {
    const objects = await prisma.merchantStorageObject.findMany({
        where: { merchantId, status: 'ACTIVE' },
        orderBy: { createdAt: 'desc' },
    }).catch(() => []);

    const byId = new Map();
    const byPath = new Map();
    const byUrl = new Map();

    for (const obj of objects) {
        byId.set(obj.id, obj);
        if (obj.filePath) {
            byPath.set(extractStoragePath(obj.filePath), obj);
            byPath.set(obj.filePath, obj);
        }
        if (obj.fileUrl) {
            byUrl.set(obj.fileUrl, obj);
            const extracted = extractStoragePath(obj.fileUrl);
            if (extracted && !byPath.has(extracted)) {
                byPath.set(extracted, obj);
            }
        }
    }

    return { objects, byId, byPath, byUrl };
};

const matchStorageObject = (lookup, fileUrl, filePath = null) => {
    if (!lookup) return null;
    if (filePath) {
        const direct = lookup.byPath.get(filePath) || lookup.byPath.get(extractStoragePath(filePath));
        if (direct) return direct;
    }
    if (fileUrl) {
        const byUrl = lookup.byUrl.get(fileUrl);
        if (byUrl) return byUrl;
        const normalized = extractStoragePath(fileUrl);
        if (normalized) {
            return lookup.byPath.get(normalized) || null;
        }
    }
    return null;
};

const resolveDriverName = (driver) =>
    [driver?.firstName, driver?.lastName].filter(Boolean).join(' ').trim() ||
    driver?.user?.fullName ||
    driver?.user?.phoneNo ||
    driver?.driverId;

const resolveUserDisplayName = (userObj, fallback = 'Unknown') => {
    if (!userObj) return fallback;
    const fromProfile = userObj.driverProfile
        ? [userObj.driverProfile.firstName, userObj.driverProfile.lastName].filter(Boolean).join(' ').trim()
        : userObj.passengerProfile
            ? [userObj.passengerProfile.firstName, userObj.passengerProfile.lastName].filter(Boolean).join(' ').trim()
            : '';
    return fromProfile || userObj.fullName || userObj.phoneNo || userObj.email || fallback;
};

const buildKycFilesForDriver = (driver, storageLookup) => {
    const files = [];
    const seenPaths = new Set();

    const pushEntry = ({
        fileUrl,
        filePath: explicitPath = null,
        category,
        documentName,
        documentNumber = null,
        verificationStatus = null,
        createdAt = null,
        sourceModel,
        sourceRecordId,
        sourceField,
    }) => {
        const rawUrlOrPath = explicitPath || fileUrl;
        if (!rawUrlOrPath || !String(rawUrlOrPath).trim()) return;

        const normalizedPath = extractStoragePath(explicitPath || fileUrl);
        if (!normalizedPath) return;

        const storageObj = matchStorageObject(storageLookup, fileUrl, normalizedPath);
        const sizeBytes = Number(storageObj?.sizeBytes || 0);
        const resolvedUrl = storageObj?.fileUrl || fileUrl || null;
        const resolvedPath = storageObj?.filePath || normalizedPath;

        if (seenPaths.has(resolvedPath)) return;
        seenPaths.add(resolvedPath);

        files.push({
            fileKey: storageObj?.id || `${sourceModel}:${sourceRecordId}:${sourceField}`,
            storageObjectId: storageObj?.id || null,
            fileName: extractFileName(resolvedPath, `${category.toLowerCase()}`),
            category,
            documentName,
            documentNumber,
            verificationStatus,
            filePath: resolvedPath,
            fileUrl: resolvedUrl,
            sizeBytes,
            sizeMb: bytesToMb(sizeBytes),
            mimeType: storageObj?.mimeType || null,
            mediaType: storageObj?.mediaType || (category === 'PROFILE_PIC' ? 'IMAGE' : 'DOCUMENT'),
            createdAt: storageObj?.createdAt || createdAt || driver.createdAt,
            sourceModel,
            sourceRecordId,
            sourceField,
        });
    };

    if (driver.profilePic && String(driver.profilePic).trim()) {
        pushEntry({
            fileUrl: driver.profilePic,
            category: 'PROFILE_PIC',
            documentName: 'Profile Picture',
            verificationStatus: driver.status,
            createdAt: driver.updatedAt || driver.createdAt,
            sourceModel: 'DRIVER_PROFILE',
            sourceRecordId: driver.driverId,
            sourceField: 'profilePic',
        });
    }

    for (const doc of driver.merchantDocuments || []) {
        const docTitle = doc.ruleItem?.title || doc.ruleItem?.documentKey || 'KYC Document';
        if (doc.frontImageUrl) {
            pushEntry({
                fileUrl: doc.frontImageUrl,
                category: 'KYC_FRONT',
                documentName: `${docTitle} (Front)`,
                documentNumber: doc.documentNumber || null,
                verificationStatus: doc.status,
                createdAt: doc.updatedAt || doc.createdAt,
                sourceModel: 'MERCHANT_DRIVER_DOCUMENT',
                sourceRecordId: doc.documentId,
                sourceField: 'frontImageUrl',
            });
        }
        if (doc.backImageUrl) {
            pushEntry({
                fileUrl: doc.backImageUrl,
                category: 'KYC_BACK',
                documentName: `${docTitle} (Back)`,
                documentNumber: doc.documentNumber || null,
                verificationStatus: doc.status,
                createdAt: doc.updatedAt || doc.createdAt,
                sourceModel: 'MERCHANT_DRIVER_DOCUMENT',
                sourceRecordId: doc.documentId,
                sourceField: 'backImageUrl',
            });
        }
    }

    for (const doc of driver.documents || []) {
        const docTitle = doc.documentConfig?.name || doc.documentConfig?.key || 'KYC Document';
        if (doc.frontImageUrl) {
            pushEntry({
                fileUrl: doc.frontImageUrl,
                category: 'KYC_FRONT',
                documentName: `${docTitle} (Front)`,
                documentNumber: doc.documentNumber || null,
                verificationStatus: doc.status,
                createdAt: doc.updatedAt || doc.createdAt,
                sourceModel: 'DRIVER_DOCUMENT',
                sourceRecordId: doc.id,
                sourceField: 'frontImageUrl',
            });
        }
        if (doc.backImageUrl) {
            pushEntry({
                fileUrl: doc.backImageUrl,
                category: 'KYC_BACK',
                documentName: `${docTitle} (Back)`,
                documentNumber: doc.documentNumber || null,
                verificationStatus: doc.status,
                createdAt: doc.updatedAt || doc.createdAt,
                sourceModel: 'DRIVER_DOCUMENT',
                sourceRecordId: doc.id,
                sourceField: 'backImageUrl',
            });
        }
    }

    // Also include any untracked/additional storage objects uploaded by this driver (excluding call recordings)
    for (const obj of storageLookup.objects || []) {
        if (obj.uploadedById === driver.driverId && obj.mediaType !== 'CALL_RECORDING') {
            pushEntry({
                fileUrl: obj.fileUrl,
                filePath: obj.filePath,
                category: 'OTHER',
                documentName: extractFileName(obj.filePath, 'Driver File'),
                createdAt: obj.createdAt,
                sourceModel: 'STORAGE_OBJECT',
                sourceRecordId: obj.id,
                sourceField: 'filePath',
            });
        }
    }

    const totalSizeBytes = files.reduce((acc, f) => acc + Number(f.sizeBytes || 0), 0);
    const lastUploadedAt = files.length
        ? files.reduce((latest, f) => {
              const t = f.createdAt ? new Date(f.createdAt).getTime() : 0;
              return t > latest ? t : latest;
          }, 0)
        : null;

    return {
        files,
        fileCount: files.length,
        totalSizeBytes,
        totalSizeMb: bytesToMb(totalSizeBytes),
        lastUploadedAt: lastUploadedAt ? new Date(lastUploadedAt) : null,
    };
};

const fetchMerchantDriversWithKyc = async (merchantId, driverWhereExtra = {}) =>
    prisma.driverProfile.findMany({
        where: {
            user: { merchantId },
            ...driverWhereExtra,
        },
        include: {
            user: {
                select: {
                    uid: true,
                    fullName: true,
                    phoneNo: true,
                    email: true,
                },
            },
            merchantDocuments: {
                where: { merchantId },
                include: {
                    ruleItem: {
                        select: {
                            ruleItemId: true,
                            documentKey: true,
                            title: true,
                        },
                    },
                },
                orderBy: { createdAt: 'desc' },
            },
            documents: {
                include: {
                    documentConfig: {
                        select: {
                            documentConfigId: true,
                            name: true,
                            key: true,
                        },
                    },
                },
                orderBy: { createdAt: 'desc' },
            },
        },
        orderBy: { createdAt: 'desc' },
    });

const buildCallRecordingItem = (callLog, storageLookup) => {
    const rawPath = callLog.recordingPath || extractStoragePath(callLog.recordingUrl);
    if (!rawPath && !callLog.recordingUrl) return null;

    const storageObj = matchStorageObject(storageLookup, callLog.recordingUrl, rawPath);
    const filePath = storageObj?.filePath || rawPath;
    const fileUrl = storageObj?.fileUrl || callLog.recordingUrl || null;
    const sizeBytes = Number(storageObj?.sizeBytes ?? callLog.recordingSize ?? 0);

    return {
        fileKey: storageObj?.id || `CALL_LOG:${callLog.id}:recordingUrl`,
        storageObjectId: storageObj?.id || null,
        callLogId: callLog.id,
        callSessionId: callLog.callSessionId,
        bookingId: callLog.bookingId,
        fileName: extractFileName(filePath, `${callLog.callSessionId}.m4a`),
        filePath,
        fileUrl,
        sizeBytes,
        sizeMb: bytesToMb(sizeBytes),
        mimeType: storageObj?.mimeType || 'audio/m4a',
        mediaType: 'CALL_RECORDING',
        durationSeconds: Number(callLog.durationSeconds || 0),
        formattedDuration: formatDuration(callLog.durationSeconds),
        callerId: callLog.callerId,
        callerRole: callLog.callerRole,
        callerName: resolveUserDisplayName(callLog.caller, callLog.callerRole),
        receiverId: callLog.receiverId,
        receiverRole: callLog.receiverRole,
        receiverName: resolveUserDisplayName(callLog.receiver, callLog.receiverRole),
        recordedAt: storageObj?.createdAt || callLog.endedAt || callLog.createdAt,
        sourceModel: 'CALL_LOG',
        sourceRecordId: callLog.id,
        sourceField: 'recordingUrl',
    };
};

const fetchMerchantRecordedCallLogs = async (merchantId, extraWhere = {}) =>
    prisma.callLog.findMany({
        where: {
            merchantId,
            recordingStatus: 'UPLOADED',
            OR: [
                { recordingUrl: { not: null } },
                { recordingPath: { not: null } },
            ],
            ...extraWhere,
        },
        include: {
            booking: {
                select: {
                    bookingId: true,
                    displayId: true,
                    bookingType: true,
                    status: true,
                    createdAt: true,
                    passenger: {
                        select: {
                            passengerId: true,
                            firstName: true,
                            lastName: true,
                            user: { select: { fullName: true, phoneNo: true } },
                        },
                    },
                    driver: {
                        select: {
                            driverId: true,
                            firstName: true,
                            lastName: true,
                            user: { select: { fullName: true, phoneNo: true } },
                        },
                    },
                },
            },
            caller: {
                select: {
                    uid: true,
                    fullName: true,
                    phoneNo: true,
                    email: true,
                    driverProfile: { select: { firstName: true, lastName: true } },
                    passengerProfile: { select: { firstName: true, lastName: true } },
                },
            },
            receiver: {
                select: {
                    uid: true,
                    fullName: true,
                    phoneNo: true,
                    email: true,
                    driverProfile: { select: { firstName: true, lastName: true } },
                    passengerProfile: { select: { firstName: true, lastName: true } },
                },
            },
        },
        orderBy: { createdAt: 'desc' },
    });

/**
 * 1. FILE MANAGER OVERVIEW (2 Root Folders: KYC Documents + Call Recordings)
 */
export const getMerchantFileManagerOverviewHelper = async (merchantId) => {
    const [summary, storageLookup, drivers, callLogs] = await Promise.all([
        getMerchantStorageSummary(merchantId),
        loadStorageObjectLookup(merchantId),
        fetchMerchantDriversWithKyc(merchantId),
        fetchMerchantRecordedCallLogs(merchantId),
    ]);

    if (!summary) {
        return returnFormatter(false, 'Merchant not found.');
    }

    let kycDriversWithFiles = 0;
    let kycFileCount = 0;
    let kycTotalBytes = 0;

    for (const driver of drivers) {
        const res = buildKycFilesForDriver(driver, storageLookup);
        if (res.fileCount > 0) {
            kycDriversWithFiles++;
            kycFileCount += res.fileCount;
            kycTotalBytes += res.totalSizeBytes;
        }
    }

    const bookingFolderSet = new Set();
    let recFileCount = 0;
    let recTotalBytes = 0;
    let totalDurationSeconds = 0;

    for (const log of callLogs) {
        const item = buildCallRecordingItem(log, storageLookup);
        if (!item) continue;
        bookingFolderSet.add(log.bookingId);
        recFileCount++;
        recTotalBytes += item.sizeBytes;
        totalDurationSeconds += item.durationSeconds;
    }

    return returnFormatter(true, 'Merchant file manager overview fetched successfully.', {
        quota: summary,
        folders: [
            {
                key: 'KYC_DOCUMENTS',
                name: 'KYC Documents',
                description: 'Driver onboarding KYC documents and profile pictures grouped by driver',
                folderCount: kycDriversWithFiles,
                totalDriversCount: drivers.length,
                fileCount: kycFileCount,
                totalSizeBytes: kycTotalBytes,
                totalSizeMb: bytesToMb(kycTotalBytes),
                endpoint: '/v1/merchant/storage/kyc-documents/drivers',
            },
            {
                key: 'CALL_RECORDINGS',
                name: 'Call Recordings',
                description: 'In-app WebRTC booking call recordings grouped by booking',
                folderCount: bookingFolderSet.size,
                fileCount: recFileCount,
                totalSizeBytes: recTotalBytes,
                totalSizeMb: bytesToMb(recTotalBytes),
                totalDurationSeconds,
                formattedTotalDuration: formatDuration(totalDurationSeconds),
                endpoint: '/v1/merchant/storage/call-recordings/bookings',
            },
        ],
    });
};

/**
 * 2. KYC DOCUMENTS -> DRIVER FOLDERS LIST
 */
export const getKycDriverFoldersHelper = async (merchantId, query = {}) => {
    const page = Math.max(Number(query.page || 1), 1);
    const limit = Math.max(Number(query.limit || 20), 1);
    const search = query.search ? String(query.search).trim() : '';
    const hasFilesFilter = query.hasFiles !== undefined ? String(query.hasFiles).trim().toLowerCase() : null;

    const whereExtra = search
        ? {
              OR: [
                  { driverId: { contains: search, mode: 'insensitive' } },
                  { firstName: { contains: search, mode: 'insensitive' } },
                  { lastName: { contains: search, mode: 'insensitive' } },
                  { user: { phoneNo: { contains: search, mode: 'insensitive' } } },
                  { user: { email: { contains: search, mode: 'insensitive' } } },
                  { user: { fullName: { contains: search, mode: 'insensitive' } } },
              ],
          }
        : {};

    const [storageLookup, drivers] = await Promise.all([
        loadStorageObjectLookup(merchantId),
        fetchMerchantDriversWithKyc(merchantId, whereExtra),
    ]);

    let folders = drivers.map((driver) => {
        const kyc = buildKycFilesForDriver(driver, storageLookup);
        return {
            driverId: driver.driverId,
            folderName: resolveDriverName(driver),
            driverName: resolveDriverName(driver),
            phoneNo: driver.user?.phoneNo || null,
            email: driver.user?.email || null,
            profilePic: driver.profilePic || null,
            status: driver.status,
            onboardingStatus: driver.onboardingStatus,
            fileCount: kyc.fileCount,
            totalSizeBytes: kyc.totalSizeBytes,
            totalSizeMb: kyc.totalSizeMb,
            lastUploadedAt: kyc.lastUploadedAt,
        };
    });

    if (hasFilesFilter === 'true') {
        folders = folders.filter((f) => f.fileCount > 0);
    } else if (hasFilesFilter === 'false') {
        folders = folders.filter((f) => f.fileCount === 0);
    }

    // Place folders containing files at top, then most recently uploaded
    folders.sort((a, b) => {
        if ((b.fileCount > 0 ? 1 : 0) !== (a.fileCount > 0 ? 1 : 0)) {
            return (b.fileCount > 0 ? 1 : 0) - (a.fileCount > 0 ? 1 : 0);
        }
        if (b.totalSizeBytes !== a.totalSizeBytes) return b.totalSizeBytes - a.totalSizeBytes;
        const aTime = a.lastUploadedAt ? new Date(a.lastUploadedAt).getTime() : 0;
        const bTime = b.lastUploadedAt ? new Date(b.lastUploadedAt).getTime() : 0;
        return bTime - aTime;
    });

    const total = folders.length;
    const totalPages = Math.ceil(total / limit) || 1;
    const items = folders.slice((page - 1) * limit, page * limit);

    return returnFormatter(true, 'Driver KYC folders fetched successfully.', {
        items,
        pagination: { page, limit, total, totalPages },
    });
};

/**
 * 3. KYC DOCUMENTS -> SPECIFIC DRIVER FOLDER FILES
 */
export const getKycDriverFilesHelper = async (merchantId, driverId) => {
    if (!driverId) {
        return returnFormatter(false, 'driverId is required.');
    }

    const [storageLookup, drivers] = await Promise.all([
        loadStorageObjectLookup(merchantId),
        fetchMerchantDriversWithKyc(merchantId, { driverId }),
    ]);

    const driver = drivers[0];
    if (!driver) {
        return returnFormatter(false, 'Driver folder not found for this merchant.');
    }

    const kyc = buildKycFilesForDriver(driver, storageLookup);

    return returnFormatter(true, 'Driver KYC files fetched successfully.', {
        folder: {
            driverId: driver.driverId,
            folderName: resolveDriverName(driver),
            driverName: resolveDriverName(driver),
            phoneNo: driver.user?.phoneNo || null,
            email: driver.user?.email || null,
            profilePic: driver.profilePic || null,
            status: driver.status,
            onboardingStatus: driver.onboardingStatus,
            fileCount: kyc.fileCount,
            totalSizeBytes: kyc.totalSizeBytes,
            totalSizeMb: kyc.totalSizeMb,
            lastUploadedAt: kyc.lastUploadedAt,
        },
        files: kyc.files,
    });
};

/**
 * 4. CALL RECORDINGS -> BOOKING FOLDERS LIST
 */
export const getCallRecordingBookingFoldersHelper = async (merchantId, query = {}) => {
    const page = Math.max(Number(query.page || 1), 1);
    const limit = Math.max(Number(query.limit || 20), 1);
    const search = query.search ? String(query.search).trim() : '';
    const bookingType = query.bookingType ? String(query.bookingType).trim().toUpperCase() : null;

    const extraWhere = {};
    if (query.dateFrom || query.dateTo) {
        extraWhere.createdAt = {};
        if (query.dateFrom) extraWhere.createdAt.gte = new Date(query.dateFrom);
        if (query.dateTo) extraWhere.createdAt.lte = new Date(query.dateTo);
    }

    const bookingFilters = {};
    if (bookingType && bookingType !== 'ALL') {
        bookingFilters.bookingType = bookingType;
    }
    if (search) {
        bookingFilters.OR = [
            { bookingId: { contains: search, mode: 'insensitive' } },
            { displayId: { contains: search, mode: 'insensitive' } },
            { passenger: { firstName: { contains: search, mode: 'insensitive' } } },
            { passenger: { lastName: { contains: search, mode: 'insensitive' } } },
            { driver: { firstName: { contains: search, mode: 'insensitive' } } },
            { driver: { lastName: { contains: search, mode: 'insensitive' } } },
        ];
    }
    if (Object.keys(bookingFilters).length > 0) {
        extraWhere.booking = bookingFilters;
    }

    const [storageLookup, callLogs] = await Promise.all([
        loadStorageObjectLookup(merchantId),
        fetchMerchantRecordedCallLogs(merchantId, extraWhere),
    ]);

    const grouped = new Map();

    for (const log of callLogs) {
        const item = buildCallRecordingItem(log, storageLookup);
        if (!item) continue;

        if (!grouped.has(log.bookingId)) {
            const b = log.booking;
            const passengerName = b?.passenger
                ? ([b.passenger.firstName, b.passenger.lastName].filter(Boolean).join(' ').trim() || b.passenger.user?.fullName || b.passenger.user?.phoneNo)
                : null;
            const driverName = b?.driver
                ? ([b.driver.firstName, b.driver.lastName].filter(Boolean).join(' ').trim() || b.driver.user?.fullName || b.driver.user?.phoneNo)
                : null;

            grouped.set(log.bookingId, {
                bookingId: log.bookingId,
                folderName: b?.displayId || log.bookingId,
                displayId: b?.displayId || log.bookingId,
                bookingType: b?.bookingType || null,
                bookingStatus: b?.status || null,
                bookingCreatedAt: b?.createdAt || null,
                passengerName: passengerName || null,
                driverName: driverName || null,
                recordingCount: 0,
                totalDurationSeconds: 0,
                totalSizeBytes: 0,
                totalSizeMb: 0,
                lastRecordedAt: null,
            });
        }

        const folder = grouped.get(log.bookingId);
        folder.recordingCount++;
        folder.totalDurationSeconds += item.durationSeconds;
        folder.totalSizeBytes += item.sizeBytes;
        folder.totalSizeMb = bytesToMb(folder.totalSizeBytes);

        const recTime = item.recordedAt ? new Date(item.recordedAt) : null;
        if (recTime && (!folder.lastRecordedAt || recTime > new Date(folder.lastRecordedAt))) {
            folder.lastRecordedAt = recTime;
        }
    }

    const folders = Array.from(grouped.values()).map((f) => ({
        ...f,
        formattedTotalDuration: formatDuration(f.totalDurationSeconds),
    }));

    folders.sort((a, b) => {
        const aTime = a.lastRecordedAt ? new Date(a.lastRecordedAt).getTime() : 0;
        const bTime = b.lastRecordedAt ? new Date(b.lastRecordedAt).getTime() : 0;
        return bTime - aTime;
    });

    const total = folders.length;
    const totalPages = Math.ceil(total / limit) || 1;
    const items = folders.slice((page - 1) * limit, page * limit);

    return returnFormatter(true, 'Booking call recording folders fetched successfully.', {
        items,
        pagination: { page, limit, total, totalPages },
    });
};

/**
 * 5. CALL RECORDINGS -> SPECIFIC BOOKING FOLDER FILES
 */
export const getBookingCallRecordingFilesHelper = async (merchantId, bookingId) => {
    if (!bookingId) {
        return returnFormatter(false, 'bookingId is required.');
    }

    const booking = await prisma.booking.findFirst({
        where: { bookingId, merchantId },
        select: {
            bookingId: true,
            displayId: true,
            bookingType: true,
            status: true,
            createdAt: true,
            passenger: {
                select: {
                    firstName: true,
                    lastName: true,
                    user: { select: { fullName: true, phoneNo: true } },
                },
            },
            driver: {
                select: {
                    firstName: true,
                    lastName: true,
                    user: { select: { fullName: true, phoneNo: true } },
                },
            },
        },
    });

    if (!booking) {
        return returnFormatter(false, 'Booking folder not found for this merchant.');
    }

    const [storageLookup, callLogs] = await Promise.all([
        loadStorageObjectLookup(merchantId),
        fetchMerchantRecordedCallLogs(merchantId, { bookingId }),
    ]);

    const files = callLogs.map((log) => buildCallRecordingItem(log, storageLookup)).filter(Boolean);
    const totalSizeBytes = files.reduce((acc, f) => acc + f.sizeBytes, 0);
    const totalDurationSeconds = files.reduce((acc, f) => acc + f.durationSeconds, 0);

    return returnFormatter(true, 'Booking call recordings fetched successfully.', {
        folder: {
            bookingId: booking.bookingId,
            folderName: booking.displayId || booking.bookingId,
            displayId: booking.displayId || booking.bookingId,
            bookingType: booking.bookingType,
            bookingStatus: booking.status,
            passengerName: booking.passenger
                ? ([booking.passenger.firstName, booking.passenger.lastName].filter(Boolean).join(' ').trim() || booking.passenger.user?.fullName || null)
                : null,
            driverName: booking.driver
                ? ([booking.driver.firstName, booking.driver.lastName].filter(Boolean).join(' ').trim() || booking.driver.user?.fullName || null)
                : null,
            recordingCount: files.length,
            totalDurationSeconds,
            formattedTotalDuration: formatDuration(totalDurationSeconds),
            totalSizeBytes,
            totalSizeMb: bytesToMb(totalSizeBytes),
        },
        files,
    });
};

/**
 * Shared target resolver for Cleanup (Delete) and Download (Single / Batch)
 * Strictly validates every resolved file belongs to the authenticated merchantId.
 */
const resolveAuthorizedStorageTargets = async (merchantId, input = {}) => {
    const [storageLookup, drivers, callLogs] = await Promise.all([
        loadStorageObjectLookup(merchantId),
        fetchMerchantDriversWithKyc(merchantId),
        fetchMerchantRecordedCallLogs(merchantId),
    ]);

    const catalogByPath = new Map();
    const catalogByUrl = new Map();
    const catalogByStorageId = new Map();
    const kycByDriverId = new Map();
    const recordingsByBookingId = new Map();

    const registerFile = (entry) => {
        if (!entry?.filePath) return;
        const normPath = extractStoragePath(entry.filePath);
        if (!catalogByPath.has(normPath)) {
            catalogByPath.set(normPath, entry);
        }
        if (entry.fileUrl && !catalogByUrl.has(entry.fileUrl)) {
            catalogByUrl.set(entry.fileUrl, entry);
        }
        if (entry.storageObjectId && !catalogByStorageId.has(entry.storageObjectId)) {
            catalogByStorageId.set(entry.storageObjectId, entry);
        }
    };

    for (const driver of drivers) {
        const res = buildKycFilesForDriver(driver, storageLookup);
        kycByDriverId.set(driver.driverId, res.files);
        for (const f of res.files) registerFile(f);
    }

    for (const log of callLogs) {
        const rec = buildCallRecordingItem(log, storageLookup);
        if (!rec) continue;
        if (!recordingsByBookingId.has(log.bookingId)) {
            recordingsByBookingId.set(log.bookingId, []);
        }
        recordingsByBookingId.get(log.bookingId).push(rec);
        registerFile(rec);
    }

    for (const obj of storageLookup.objects || []) {
        registerFile({
            fileKey: obj.id,
            storageObjectId: obj.id,
            fileName: extractFileName(obj.filePath),
            filePath: obj.filePath,
            fileUrl: obj.fileUrl,
            sizeBytes: Number(obj.sizeBytes || 0),
            sizeMb: bytesToMb(obj.sizeBytes || 0),
            mimeType: obj.mimeType || null,
            mediaType: obj.mediaType,
            sourceModel: 'STORAGE_OBJECT',
            sourceRecordId: obj.id,
            sourceField: 'filePath',
        });
    }

    const selected = new Map();
    const notFoundTargets = [];

    const addMatched = (match, rawRef) => {
        if (!match) {
            notFoundTargets.push(rawRef);
            return;
        }
        const key = extractStoragePath(match.filePath);
        if (!selected.has(key)) {
            selected.set(key, match);
        }
    };

    if (input.folderType && input.folderId) {
        const ft = String(input.folderType).trim().toUpperCase();
        if (ft === 'DRIVER_KYC' || ft === 'KYC_DOCUMENTS') {
            const list = kycByDriverId.get(input.folderId);
            if (!list || list.length === 0) {
                notFoundTargets.push(`${ft}:${input.folderId}`);
            } else {
                for (const item of list) addMatched(item, input.folderId);
            }
        } else if (ft === 'CALL_RECORDINGS' || ft === 'BOOKING_RECORDINGS') {
            const list = recordingsByBookingId.get(input.folderId);
            if (!list || list.length === 0) {
                notFoundTargets.push(`${ft}:${input.folderId}`);
            } else {
                for (const item of list) addMatched(item, input.folderId);
            }
        }
    }

    for (const id of input.storageObjectIds || []) {
        addMatched(catalogByStorageId.get(id), id);
    }

    for (const rawPath of input.filePaths || []) {
        const norm = extractStoragePath(rawPath);
        addMatched(catalogByPath.get(norm) || catalogByUrl.get(rawPath), rawPath);
    }

    for (const item of input.items || []) {
        if (typeof item === 'string') {
            const norm = extractStoragePath(item);
            addMatched(catalogByStorageId.get(item) || catalogByPath.get(norm) || catalogByUrl.get(item), item);
        } else if (item && typeof item === 'object') {
            const match =
                (item.storageObjectId && catalogByStorageId.get(item.storageObjectId)) ||
                (item.filePath && catalogByPath.get(extractStoragePath(item.filePath))) ||
                (item.fileUrl && (catalogByUrl.get(item.fileUrl) || catalogByPath.get(extractStoragePath(item.fileUrl))));
            addMatched(match, item.storageObjectId || item.filePath || item.fileUrl);
        }
    }

    return {
        targets: Array.from(selected.values()),
        notFoundTargets,
    };
};

const clearDomainReferencesForFile = async (merchantId, target) => {
    const candidates = [target.filePath, target.fileUrl].filter(Boolean);
    if (candidates.length === 0) return;

    // 1. CallLog recording fields
    await prisma.callLog.updateMany({
        where: {
            merchantId,
            OR: [
                { recordingPath: { in: candidates } },
                { recordingUrl: { in: candidates } },
            ],
        },
        data: {
            recordingUrl: null,
            recordingPath: null,
            recordingSize: null,
            recordingStatus: 'NOT_RECORDED',
        },
    }).catch(() => null);

    // 2. MerchantDriverDocument front/back
    await prisma.merchantDriverDocument.updateMany({
        where: { merchantId, frontImageUrl: { in: candidates } },
        data: { frontImageUrl: null },
    }).catch(() => null);
    await prisma.merchantDriverDocument.updateMany({
        where: { merchantId, backImageUrl: { in: candidates } },
        data: { backImageUrl: null },
    }).catch(() => null);

    // 3. Legacy DriverDocument front/back (scoped to drivers of this merchant)
    const merchantDriverIds = await prisma.driverProfile.findMany({
        where: { user: { merchantId } },
        select: { driverId: true },
    }).then((rows) => rows.map((r) => r.driverId)).catch(() => []);

    if (merchantDriverIds.length > 0) {
        await prisma.driverDocument.updateMany({
            where: { driverId: { in: merchantDriverIds }, frontImageUrl: { in: candidates } },
            data: { frontImageUrl: null },
        }).catch(() => null);
        await prisma.driverDocument.updateMany({
            where: { driverId: { in: merchantDriverIds }, backImageUrl: { in: candidates } },
            data: { backImageUrl: null },
        }).catch(() => null);
        await prisma.driverProfile.updateMany({
            where: { driverId: { in: merchantDriverIds }, profilePic: { in: candidates } },
            data: { profilePic: '' },
        }).catch(() => null);
    }
};

/**
 * 6. SINGLE / MULTIPLE FILE OR FOLDER CLEANUP (DELETE)
 */
export const cleanupMerchantStorageFilesHelper = async (merchantId, payload = {}) => {
    const { targets, notFoundTargets } = await resolveAuthorizedStorageTargets(merchantId, payload);

    if (targets.length === 0) {
        return returnFormatter(false, 'No matching active files found for this merchant.', {
            notFoundTargets,
        });
    }

    const deletedFiles = [];
    const failedFiles = [];
    let releasedBytes = 0;

    for (const target of targets) {
        const refPath = target.filePath || target.fileUrl;
        let knownBytes = Number(target.sizeBytes || 0);
        if (knownBytes <= 0 && refPath) {
            const meta = await getFirebaseFileMetadata(refPath);
            if (meta?.sizeBytes) knownBytes = meta.sizeBytes;
        }

        const fbDeleted = await deleteFileFromFirebase(refPath);
        if (!fbDeleted) {
            failedFiles.push({
                fileKey: target.fileKey,
                filePath: target.filePath,
                fileName: target.fileName,
                reason: 'Firebase Storage deletion failed.',
            });
            continue;
        }

        const releaseSummary = await releaseMerchantStorage(
            merchantId,
            refPath,
            'Merchant File Manager manual cleanup'
        );

        await clearDomainReferencesForFile(merchantId, target);

        releasedBytes += releaseSummary ? knownBytes : knownBytes;
        deletedFiles.push({
            fileKey: target.fileKey,
            storageObjectId: target.storageObjectId,
            filePath: target.filePath,
            fileName: target.fileName,
            releasedBytes: knownBytes,
            releasedMb: bytesToMb(knownBytes),
        });
    }

    const updatedStorage = await getMerchantStorageSummary(merchantId);

    return returnFormatter(
        true,
        `${deletedFiles.length} file(s) deleted from Firebase Storage.`,
        {
            deletedCount: deletedFiles.length,
            failedCount: failedFiles.length,
            notFoundCount: notFoundTargets.length,
            releasedBytes,
            releasedMb: bytesToMb(releasedBytes),
            deletedFiles,
            failedFiles,
            notFoundTargets,
            storage: updatedStorage,
        }
    );
};

/**
 * 7. SINGLE FILE DOWNLOAD (Stream Buffer or Signed URL)
 */
export const downloadMerchantStorageFileHelper = async (merchantId, query = {}) => {
    const input = {
        storageObjectIds: query.storageObjectId ? [String(query.storageObjectId).trim()] : [],
        filePaths: query.filePath ? [String(query.filePath).trim()] : (query.fileUrl ? [String(query.fileUrl).trim()] : []),
    };

    const { targets } = await resolveAuthorizedStorageTargets(merchantId, input);
    if (targets.length === 0) {
        return returnFormatter(false, 'Storage file not found for this merchant.');
    }

    const target = targets[0];
    if (String(query.mode || '').toLowerCase() === 'url') {
        const downloadUrl = await getFirebaseFileDownloadUrl(target.filePath || target.fileUrl);
        return returnFormatter(true, 'Download URL generated successfully.', {
            fileName: target.fileName,
            filePath: target.filePath,
            mimeType: target.mimeType,
            sizeBytes: target.sizeBytes,
            downloadUrl,
        });
    }

    const downloaded = await downloadFileBufferFromFirebase(target.filePath || target.fileUrl);
    return returnFormatter(true, 'File ready for download.', {
        type: 'FILE',
        buffer: downloaded.buffer,
        fileName: target.fileName || extractFileName(downloaded.filePath),
        mimeType: target.mimeType || downloaded.contentType || 'application/octet-stream',
        sizeBytes: downloaded.sizeBytes,
    });
};

/**
 * 8. SINGLE OR MULTIPLE FILES BATCH DOWNLOAD (Streams ZIP for >1 file, File for 1, or Signed URLs when mode=urls)
 */
export const downloadBatchMerchantStorageFilesHelper = async (merchantId, payload = {}, query = {}) => {
    const { targets, notFoundTargets } = await resolveAuthorizedStorageTargets(merchantId, payload);
    if (targets.length === 0) {
        return returnFormatter(false, 'No matching files found for download.', { notFoundTargets });
    }

    const mode = String(query.mode || payload.mode || '').toLowerCase();
    if (mode === 'urls') {
        const urls = await Promise.all(
            targets.map(async (target) => ({
                fileKey: target.fileKey,
                fileName: target.fileName,
                filePath: target.filePath,
                mimeType: target.mimeType,
                sizeBytes: target.sizeBytes,
                downloadUrl: await getFirebaseFileDownloadUrl(target.filePath || target.fileUrl),
            }))
        );
        return returnFormatter(true, 'Download URLs generated successfully.', {
            count: urls.length,
            files: urls,
            notFoundTargets,
        });
    }

    if (targets.length === 1) {
        const single = targets[0];
        const downloaded = await downloadFileBufferFromFirebase(single.filePath || single.fileUrl);
        return returnFormatter(true, 'File ready for download.', {
            type: 'FILE',
            buffer: downloaded.buffer,
            fileName: single.fileName || extractFileName(downloaded.filePath),
            mimeType: single.mimeType || downloaded.contentType || 'application/octet-stream',
            sizeBytes: downloaded.sizeBytes,
        });
    }

    const downloadResults = await Promise.allSettled(
        targets.map(async (target) => {
            const dl = await downloadFileBufferFromFirebase(target.filePath || target.fileUrl);
            const folderPrefix = target.mediaType === 'CALL_RECORDING'
                ? `Call Recordings/${target.bookingId || 'Booking'}/`
                : `KYC Documents/`;
            return {
                name: `${folderPrefix}${target.fileName || extractFileName(dl.filePath)}`,
                buffer: dl.buffer,
            };
        })
    );

    const zipEntries = [];
    const failedFiles = [];

    downloadResults.forEach((res, idx) => {
        if (res.status === 'fulfilled') {
            zipEntries.push(res.value);
        } else {
            failedFiles.push({
                fileKey: targets[idx].fileKey,
                filePath: targets[idx].filePath,
                reason: res.reason?.message || 'Download failed',
            });
        }
    });

    if (zipEntries.length === 0) {
        return returnFormatter(false, 'Failed to download selected files from Firebase Storage.', {
            failedFiles,
            notFoundTargets,
        });
    }

    const zipBuffer = buildZipArchiveBuffer(zipEntries);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');

    return returnFormatter(true, 'ZIP archive ready for download.', {
        type: 'ZIP',
        buffer: zipBuffer,
        fileName: `rideswift-files-${stamp}.zip`,
        mimeType: 'application/zip',
        fileCount: zipEntries.length,
        sizeBytes: zipBuffer.length,
        failedFiles,
        notFoundTargets,
    });
};

