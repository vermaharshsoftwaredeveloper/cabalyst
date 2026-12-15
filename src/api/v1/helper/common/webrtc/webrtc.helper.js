import prisma from '../../../config/db.js';
import { uploadFileToFirebase } from '../../../utils/uploadFile.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import {
    checkMerchantStorageEligibility,
    consumeMerchantStorage,
} from '../../../services/tokenTracking.service.js';

/**
 * Format duration in seconds to a human-readable string (e.g. "1m 24s", "45s")
 * @param {number} seconds
 * @returns {string}
 */
export const formatDuration = (seconds) => {
    const s = Math.max(0, parseInt(seconds || 0, 10));
    if (s === 0) return '0s';
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    if (mins > 0) {
        return `${mins}m ${secs}s`;
    }
    return `${secs}s`;
};

/**
 * Format byte size to human-readable string (e.g. "213.33 KB", "1.5 MB")
 * @param {number} bytes
 * @returns {string}
 */
export const formatBytes = (bytes) => {
    const b = parseInt(bytes || 0, 10);
    if (!b || b <= 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(b) / Math.log(k));
    return `${parseFloat((b / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
};

/**
 * 1. GET ICE SERVERS HELPER
 * Returns Google STUN servers and optional custom TURN servers configured via environment variables.
 */
export const getIceServersHelper = async () => {
    try {
        const iceServers = [
            {
                urls: [
                    'stun:stun.l.google.com:19302',
                    'stun:stun1.l.google.com:19302',
                    'stun:stun2.l.google.com:19302',
                ],
            },
        ];

        const turnUrl = process.env.TURN_URL || process.env.TURN_SERVER;
        const turnUsername = process.env.TURN_USERNAME;
        const turnCredential = process.env.TURN_CREDENTIAL || process.env.TURN_PASSWORD;

        if (turnUrl && turnUsername && turnCredential) {
            iceServers.push({
                urls: turnUrl.includes(',') ? turnUrl.split(',').map((u) => u.trim()) : turnUrl,
                username: turnUsername,
                credential: turnCredential,
            });
        }

        return returnFormatter(true, 'ICE servers fetched successfully.', { iceServers });
    } catch (error) {
        console.error('getIceServersHelper error:', error);
        return returnFormatter(false, 'Failed to fetch ICE servers.', error.message || error);
    }
};

/**
 * 2. UPLOAD CALL RECORDING HELPER
 * Uploads audio recording buffer to Firebase Storage and updates CallLog record.
 * Path: call-recordings/{merchantId}/{bookingId}/{callSessionId}.m4a
 */
export const uploadCallRecordingHelper = async (user, callSessionId, file) => {
    try {
        if (!callSessionId) {
            return returnFormatter(false, 'callSessionId is required.', null);
        }

        if (!file || !file.buffer) {
            return returnFormatter(false, 'Recording file is required. Please provide a valid audio file.', null);
        }

        const callLog = await prisma.callLog.findUnique({
            where: { callSessionId },
            include: {
                booking: true,
            },
        });

        if (!callLog) {
            return returnFormatter(false, 'Call session not found.', null);
        }

        const userId = user?.uid || user?.userId || user?.id;
        const userRole = String(user?.userRole || user?.role || '').toUpperCase();
        const isParticipant = callLog.callerId === userId || callLog.receiverId === userId;
        const isStaffOrAdmin = ['ADMIN', 'SUPER_ADMIN', 'STAFF'].includes(userRole);
        const isMerchantAdmin =
            userRole.startsWith('MERCHANT_') &&
            (!user?.merchantId || user.merchantId === callLog.merchantId);

        if (!isParticipant && !isStaffOrAdmin && !isMerchantAdmin) {
            return returnFormatter(false, 'Unauthorized: You are not authorized to upload recordings for this call.', null);
        }

        // Determine extension and mimetype
        const originalName = file.originalname || '';
        const extMatch = originalName.match(/\.(m4a|aac|mp4|webm|wav|mp3|ogg)$/i);
        const ext = extMatch ? extMatch[1].toLowerCase() : 'm4a';
        const mimetype = file.mimetype || (ext === 'm4a' || ext === 'mp4' ? 'audio/m4a' : `audio/${ext}`);

        const resolvedMerchantId = callLog.merchantId || user?.merchantId || null;
        const merchantFolder = resolvedMerchantId || 'general';
        const bookingFolder = callLog.bookingId || 'booking_general';
        const filePath = `call-recordings/${merchantFolder}/${bookingFolder}/${callSessionId}.${ext}`;
        const recordingSize = file.size || file.buffer.length;

        if (resolvedMerchantId) {
            const storageCheck = await checkMerchantStorageEligibility(resolvedMerchantId, recordingSize);
            if (!storageCheck.allowed) {
                return returnFormatter(false, storageCheck.reason, storageCheck.summary);
            }
        }

        // Upload buffer to Firebase Storage
        const recordingUrl = await uploadFileToFirebase(file.buffer, filePath, mimetype);

        // Update CallLog in database
        const updatedCallLog = await prisma.callLog.update({
            where: { callSessionId },
            data: {
                recordingUrl,
                recordingPath: filePath,
                recordingSize,
                recordingStatus: 'UPLOADED',
            },
        });

        if (resolvedMerchantId) {
            await consumeMerchantStorage(resolvedMerchantId, {
                filePath,
                fileUrl: recordingUrl,
                sizeBytes: recordingSize,
                mediaType: 'CALL_RECORDING',
                mimeType: mimetype,
                uploadedById: userId || null,
                referenceId: callSessionId,
                reason: `WebRTC Call Recording (${callSessionId})`,
            });
        }

        const uploaderRole = callLog.callerId === userId ? callLog.callerRole : callLog.receiverRole;

        return returnFormatter(true, 'Call recording uploaded and stored in Firebase Storage successfully.', {
            callSessionId: updatedCallLog.callSessionId,
            bookingId: updatedCallLog.bookingId,
            uploaderRole: uploaderRole || userRole,
            durationSeconds: updatedCallLog.durationSeconds,
            formattedDuration: formatDuration(updatedCallLog.durationSeconds),
            recordingStatus: updatedCallLog.recordingStatus,
            recordingUrl: updatedCallLog.recordingUrl,
            recordingPath: updatedCallLog.recordingPath,
            recordingSize: updatedCallLog.recordingSize,
            formattedRecordingSize: formatBytes(updatedCallLog.recordingSize),
        });
    } catch (error) {
        console.error('uploadCallRecordingHelper error:', error);
        return returnFormatter(false, 'Failed to upload call recording.', error.message || error);
    }
};

export const resolveParticipantDetails = (userObj, fallbackRole) => {
    if (!userObj) return { name: fallbackRole || 'User', profilePic: null };
    let name = userObj.fullName;
    let pic = userObj.profileImage;
    if (!name && userObj.passengerProfile) {
        name = [userObj.passengerProfile.firstName, userObj.passengerProfile.lastName].filter(Boolean).join(' ').trim();
        pic = pic || userObj.passengerProfile.profilePic;
    }
    if (!name && userObj.driverProfile) {
        name = [userObj.driverProfile.firstName, userObj.driverProfile.lastName].filter(Boolean).join(' ').trim();
        pic = pic || userObj.driverProfile.profilePic;
    }
    return {
        name: name || fallbackRole || 'User',
        profilePic: pic || null,
    };
};

/**
 * 3. GET BOOKING CALLS HELPER
 * Retrieves all call logs for a specific booking with full participant profiles, durations, and recording links.
 */
export const getBookingCallsHelper = async (user, bookingId, merchantId = null) => {
    try {
        if (!bookingId) {
            return returnFormatter(false, 'bookingId is required.', null);
        }

        const booking = await prisma.booking.findUnique({
            where: { bookingId },
            select: {
                bookingId: true,
                displayId: true,
                passengerId: true,
                driverId: true,
                merchantId: true,
                status: true,
            },
        });

        if (!booking) {
            return returnFormatter(false, 'Booking not found.', null);
        }

        const userId = user?.uid || user?.userId || user?.id;
        const userRole = String(user?.userRole || user?.role || '').toUpperCase();
        const isPassenger = booking.passengerId === userId;
        const isDriver = booking.driverId === userId;
        const isStaffOrAdmin = ['ADMIN', 'SUPER_ADMIN', 'STAFF'].includes(userRole);
        const isMerchantAdmin =
            userRole.startsWith('MERCHANT_') &&
            (!user?.merchantId || user.merchantId === booking.merchantId);

        if (!isPassenger && !isDriver && !isStaffOrAdmin && !isMerchantAdmin) {
            return returnFormatter(false, 'Unauthorized: You are not authorized to view call history for this booking.', null);
        }

        if (merchantId && booking.merchantId && booking.merchantId !== merchantId && !isStaffOrAdmin) {
            return returnFormatter(false, 'Unauthorized: Merchant mismatch.', null);
        }

        const callLogs = await prisma.callLog.findMany({
            where: { bookingId },
            orderBy: { startedAt: 'desc' },
            include: {
                caller: {
                    select: {
                        uid: true,
                        fullName: true,
                        profileImage: true,
                        userRole: true,
                        passengerProfile: {
                            select: {
                                firstName: true,
                                lastName: true,
                                profilePic: true,
                            },
                        },
                        driverProfile: {
                            select: {
                                firstName: true,
                                lastName: true,
                                profilePic: true,
                            },
                        },
                    },
                },
                receiver: {
                    select: {
                        uid: true,
                        fullName: true,
                        profileImage: true,
                        userRole: true,
                        passengerProfile: {
                            select: {
                                firstName: true,
                                lastName: true,
                                profilePic: true,
                            },
                        },
                        driverProfile: {
                            select: {
                                firstName: true,
                                lastName: true,
                                profilePic: true,
                            },
                        },
                    },
                },
            },
        });

        const formattedCalls = callLogs.map((log) => {
            const callerDetails = resolveParticipantDetails(log.caller, log.callerRole);
            const receiverDetails = resolveParticipantDetails(log.receiver, log.receiverRole);

            return {
                callSessionId: log.callSessionId,
                status: log.status,
                endReason: log.endReason || null,
                caller: {
                    uid: log.callerId,
                    role: log.callerRole,
                    name: callerDetails.name,
                    profilePic: callerDetails.profilePic,
                },
                receiver: {
                    uid: log.receiverId,
                    role: log.receiverRole,
                    name: receiverDetails.name,
                    profilePic: receiverDetails.profilePic,
                },
                startedAt: log.startedAt,
                connectedAt: log.connectedAt,
                endedAt: log.endedAt,
                durationSeconds: log.durationSeconds || 0,
                formattedDuration: formatDuration(log.durationSeconds || 0),
                recording: {
                    status: log.recordingStatus,
                    url: log.recordingUrl || null,
                    sizeBytes: log.recordingSize || 0,
                    formattedSize: formatBytes(log.recordingSize || 0),
                },
            };
        });

        return returnFormatter(true, 'Booking call history fetched successfully.', {
            bookingId: booking.bookingId,
            displayId: booking.displayId,
            totalCalls: formattedCalls.length,
            calls: formattedCalls,
        });
    } catch (error) {
        console.error('getBookingCallsHelper error:', error);
        return returnFormatter(false, 'Failed to fetch booking call history.', error.message || error);
    }
};
