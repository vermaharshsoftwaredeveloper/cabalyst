import prisma from '../config/db.js';
import { Role } from '@prisma/client';
import { sendPushNotification } from './pushNotification.service.js';

/**
 * Checks if a merchant has enough Google API tokens.
 * @param {string} merchantId 
 * @param {number} tokenCount 
 * @returns {Promise<boolean>}
 */
export const hasEnoughGoogleTokens = async (merchantId, tokenCount = 1) => {
    if (!merchantId) return true; // If no merchant ID provided, bypass (e.g. admin calls)
    try {
        const merchant = await prisma.merchant.findUnique({
            where: { merchantId },
            select: { googleApiTokenBalance: true }
        });
        return merchant && merchant.googleApiTokenBalance >= tokenCount;
    } catch (error) {
        console.error("[TokenTracking] Error checking Google tokens:", error);
        return false; // Fail safe
    }
};

/**
 * Checks if a merchant has enough SMS tokens.
 * @param {string} merchantId 
 * @param {number} tokenCount 
 * @returns {Promise<boolean>}
 */
export const hasEnoughSmsTokens = async (merchantId, tokenCount = 1) => {
    if (!merchantId) return true; // If no merchant ID provided, bypass
    try {
        const merchant = await prisma.merchant.findUnique({
            where: { merchantId },
            select: { smsTokenBalance: true }
        });
        return merchant && merchant.smsTokenBalance >= tokenCount;
    } catch (error) {
        console.error("[TokenTracking] Error checking SMS tokens:", error);
        return false;
    }
};

/**
 * Deducts Google API tokens from a merchant's balance and creates an audit log.
 * @param {string} merchantId 
 * @param {number} tokenCount - Number of API hits to deduct (default 1)
 * @param {string} reason - Reason for deduction
 */
export const consumeGoogleTokens = async (merchantId, tokenCount = 1, reason = "Google Maps API Call") => {
    try {
        if (!merchantId || tokenCount <= 0) return;

        const merchant = await prisma.merchant.findUnique({
            where: { merchantId },
            select: {
                googleApiTokenBalance: true,
                monthlyGoogleTokensRemaining: true,
            }
        });

        if (!merchant) return;

        const totalAvailable = Math.max(0, merchant.monthlyGoogleTokensRemaining || merchant.googleApiTokenBalance || 0);
        const actualDeduction = Math.min(tokenCount, totalAvailable);
        const overageCount = Math.max(0, tokenCount - actualDeduction);

        const updateData = {};
        if (actualDeduction > 0) {
            updateData.googleApiTokenBalance = { decrement: actualDeduction };
            if ((merchant.monthlyGoogleTokensRemaining || 0) > 0) {
                updateData.monthlyGoogleTokensRemaining = { decrement: Math.min(actualDeduction, merchant.monthlyGoogleTokensRemaining) };
            }
        }
        if (overageCount > 0) {
            updateData.unbilledGoogleOverage = { increment: overageCount };
        }

        await prisma.$transaction([
            prisma.merchant.update({
                where: { merchantId },
                data: updateData
            }),
            prisma.tokenConsumptionLog.create({
                data: {
                    merchantId,
                    tokenType: 'GOOGLE_API',
                    tokensDeducted: tokenCount,
                    reason: overageCount > 0 ? `${reason} (Overage: ${overageCount})` : reason
                }
            })
        ]);
    } catch (error) {
        console.error("[TokenTracking] Failed to deduct Google tokens:", error);
    }
};

/**
 * Deducts SMS tokens from a merchant's plan balance and records overage for nightly billing.
 * @param {string} merchantId 
 * @param {number} tokenCount - Number of SMS segments sent (default 1)
 * @param {string} reason - Reason for deduction
 */
export const consumeSmsTokens = async (merchantId, tokenCount = 1, reason = "SMS Sent") => {
    try {
        if (!merchantId || tokenCount <= 0) return;

        const merchant = await prisma.merchant.findUnique({
            where: { merchantId },
            select: {
                smsTokenBalance: true,
                monthlySmsTokensRemaining: true,
            }
        });

        if (!merchant) return;

        const totalAvailable = Math.max(0, merchant.monthlySmsTokensRemaining || merchant.smsTokenBalance || 0);
        const actualDeduction = Math.min(tokenCount, totalAvailable);
        const overageCount = Math.max(0, tokenCount - actualDeduction);

        const updateData = {};
        if (actualDeduction > 0) {
            updateData.smsTokenBalance = { decrement: actualDeduction };
            if ((merchant.monthlySmsTokensRemaining || 0) > 0) {
                updateData.monthlySmsTokensRemaining = { decrement: Math.min(actualDeduction, merchant.monthlySmsTokensRemaining) };
            }
        }
        if (overageCount > 0) {
            updateData.unbilledSmsOverage = { increment: overageCount };
        }

        await prisma.$transaction([
            prisma.merchant.update({
                where: { merchantId },
                data: updateData
            }),
            prisma.tokenConsumptionLog.create({
                data: {
                    merchantId,
                    tokenType: 'SMS',
                    tokensDeducted: tokenCount,
                    reason: overageCount > 0 ? `${reason} (Overage: ${overageCount})` : reason
                }
            })
        ]);
    } catch (error) {
        console.error("[TokenTracking] Failed to deduct SMS tokens:", error);
    }
};

/**
 * Checks if a merchant has enough WebRTC call minutes or wallet balance to place a call.
 * @param {string} merchantId 
 * @param {number} minutesCount 
 * @returns {Promise<{ allowed: boolean, isFreeTier: boolean, remainingFreeMinutes: number, reason?: string }>}
 */
export const checkWebRtcCallEligibility = async (merchantId, minutesCount = 1) => {
    if (!merchantId) return { allowed: true, isFreeTier: true, remainingFreeMinutes: 999 };
    try {
        const merchant = await prisma.merchant.findUnique({
            where: { merchantId },
            select: {
                webrtcMinutesBalance: true,
                merchantWallet: { select: { id: true, balance: true } },
            }
        });

        if (!merchant) return { allowed: false, isFreeTier: false, remainingFreeMinutes: 0, reason: "Merchant not found." };

        const includedMinutes = merchant.webrtcMinutesBalance || 0;
        if (includedMinutes >= minutesCount) {
            return { allowed: true, isFreeTier: true, remainingFreeMinutes: includedMinutes };
        }

        // Plan call minutes exhausted -> check MerchantWallet for nightly overage billing
        const adminSetting = await prisma.adminSetting.findFirst({
            select: { webrtcCostPerMinute: true }
        });
        const costPerMinute = adminSetting?.webrtcCostPerMinute ? Number(adminSetting.webrtcCostPerMinute) : 0.50;
        const walletBalance = merchant.merchantWallet?.balance ? Number(merchant.merchantWallet.balance) : 0;

        if (walletBalance >= costPerMinute) {
            return {
                allowed: true,
                isFreeTier: false,
                remainingFreeMinutes: includedMinutes,
                walletBalance,
                costPerMinute
            };
        }

        return {
            allowed: false,
            isFreeTier: false,
            remainingFreeMinutes: includedMinutes,
            walletBalance,
            costPerMinute,
            reason: "Merchant in-app voice calling quota has been exhausted. Please recharge your merchant wallet to enable in-app calls."
        };
    } catch (error) {
        console.error("[TokenTracking] Error checking WebRTC call eligibility:", error);
        return { allowed: true, isFreeTier: true, remainingFreeMinutes: 0 }; // Fail safe
    }
};

/**
 * Deducts WebRTC call minutes from a merchant's plan balance and records overage minutes for nightly wallet billing.
 * @param {string} merchantId 
 * @param {number} durationSeconds - Actual duration in seconds
 * @param {string} callSessionId 
 * @returns {Promise<{ billedMinutes: number, freeMinutesDeducted: number, paidMinutes: number, callCost: number, isFreeTier: boolean }>}
 */
export const consumeWebRtcCallMinutes = async (merchantId, durationSeconds = 0, callSessionId = null) => {
    try {
        if (!merchantId || durationSeconds <= 0) {
            return { billedMinutes: 0, freeMinutesDeducted: 0, paidMinutes: 0, callCost: 0, isFreeTier: true };
        }

        const billedMinutes = Math.max(1, Math.ceil(durationSeconds / 60));

        const merchant = await prisma.merchant.findUnique({
            where: { merchantId },
            select: {
                webrtcMinutesBalance: true,
                monthlyWebRtcRemaining: true,
            }
        });

        if (!merchant) return { billedMinutes, freeMinutesDeducted: 0, paidMinutes: 0, callCost: 0, isFreeTier: true };

        const currentIncludedBalance = Math.max(0, merchant.monthlyWebRtcRemaining || merchant.webrtcMinutesBalance || 0);
        const includedDeduction = Math.min(billedMinutes, currentIncludedBalance);
        const overageMinutes = Math.max(0, billedMinutes - includedDeduction);

        const adminSetting = await prisma.adminSetting.findFirst({
            select: { webrtcCostPerMinute: true }
        });
        const costPerMinute = adminSetting?.webrtcCostPerMinute ? Number(adminSetting.webrtcCostPerMinute) : 0.50;
        const callCost = Number((overageMinutes * costPerMinute).toFixed(2));
        const isFreeTier = overageMinutes === 0;

        const txSteps = [];
        const merchantUpdateData = {};

        if (includedDeduction > 0) {
            merchantUpdateData.webrtcMinutesBalance = { decrement: includedDeduction };
            if ((merchant.monthlyWebRtcRemaining || 0) > 0) {
                merchantUpdateData.monthlyWebRtcRemaining = { decrement: Math.min(includedDeduction, merchant.monthlyWebRtcRemaining) };
            }
        }
        if (overageMinutes > 0) {
            merchantUpdateData.unbilledWebRtcOverageMins = { increment: overageMinutes };
        }

        if (Object.keys(merchantUpdateData).length > 0) {
            txSteps.push(
                prisma.merchant.update({
                    where: { merchantId },
                    data: merchantUpdateData
                })
            );
            txSteps.push(
                prisma.tokenConsumptionLog.create({
                    data: {
                        merchantId,
                        tokenType: 'WEBRTC_MINUTES',
                        tokensDeducted: billedMinutes,
                        reason: `WebRTC Call (${durationSeconds}s, session: ${callSessionId || 'N/A'}${overageMinutes > 0 ? `, Overage: ${overageMinutes} min` : ''})`
                    }
                })
            );
        }

        // Update CallLog with billed details (actual MerchantWallet debit runs in nightly billing job)
        if (callSessionId) {
            txSteps.push(
                prisma.callLog.updateMany({
                    where: { callSessionId },
                    data: {
                        billedMinutes,
                        callCost,
                        isFreeTier
                    }
                })
            );
        }

        if (txSteps.length > 0) {
            await prisma.$transaction(txSteps);
        }

        return {
            billedMinutes,
            freeMinutesDeducted: includedDeduction,
            paidMinutes: overageMinutes,
            callCost,
            isFreeTier
        };
    } catch (error) {
        console.error("[TokenTracking] Failed to consume WebRTC call minutes:", error);
        return { billedMinutes: 0, freeMinutesDeducted: 0, paidMinutes: 0, callCost: 0, isFreeTier: true };
    }
};

// -------------------- FIREBASE STORAGE TRACKING & ALERTS --------------------

export const MB_IN_BYTES = 1024 * 1024;
export const GB_IN_BYTES = 1024 * 1024 * 1024;

export const bytesToMb = (bytes) => Number((Number(bytes || 0) / MB_IN_BYTES).toFixed(2));
export const bytesToGb = (bytes) => Number((Number(bytes || 0) / GB_IN_BYTES).toFixed(4));

export const buildStorageSummaryFromRecords = (merchant, adminSettings = null) => {
    const planBytesRaw = Number(merchant?.planStorageBytes || 0);
    const planFallbackBytes = Number(merchant?.currentPlan?.includedStorageMb || 0) * MB_IN_BYTES;
    const effectivePlanBytes = planBytesRaw > 0 ? planBytesRaw : planFallbackBytes;

    const totalAllocatedBytes = Math.max(0, effectivePlanBytes);
    const usedBytes = Math.max(0, Number(merchant?.storageUsedBytes || 0));
    const remainingBytes = Math.max(0, totalAllocatedBytes - usedBytes);
    const overageBytes = Math.max(0, usedBytes - totalAllocatedBytes);
    const percentageUsed = totalAllocatedBytes > 0
        ? Number(((usedBytes / totalAllocatedBytes) * 100).toFixed(1))
        : (usedBytes > 0 ? 100 : 0);

    const limitPercentage = adminSettings?.firebaseStorageLimitPercentageForAlert ?? 80;
    const costPerGb = adminSettings?.firebaseStorageCostPerGb !== null && adminSettings?.firebaseStorageCostPerGb !== undefined
        ? Number(adminSettings.firebaseStorageCostPerGb)
        : 0.026;
    const sendAlert = Boolean(limitPercentage && percentageUsed >= limitPercentage);

    return {
        planStorageBytes: effectivePlanBytes,
        totalAllocatedBytes,
        usedBytes,
        remainingBytes,
        overageBytes,
        planStorageMb: bytesToMb(effectivePlanBytes),
        totalAllocatedMb: bytesToMb(totalAllocatedBytes),
        usedMb: bytesToMb(usedBytes),
        remainingMb: bytesToMb(remainingBytes),
        overageMb: bytesToMb(overageBytes),
        percentageUsed,
        limitPercentage,
        limitPercentageForAlert: limitPercentage,
        costPerGb,
        estimatedMonthlyCost: Number((bytesToGb(overageBytes) * costPerGb).toFixed(2)),
        sendAlert,
        storageAlertSentAt: merchant?.storageAlertSentAt || null,
    };
};

export const getMerchantStorageSummary = async (merchantId) => {
    if (!merchantId) return null;
    try {
        const [merchant, adminSettings] = await Promise.all([
            prisma.merchant.findUnique({
                where: { merchantId },
                select: {
                    merchantId: true,
                    planStorageBytes: true,
                    storageUsedBytes: true,
                    storageAlertSentAt: true,
                    currentPlan: {
                        select: { includedStorageMb: true },
                    },
                },
            }),
            prisma.adminSetting.findFirst({
                select: {
                    firebaseStorageCostPerGb: true,
                    firebaseStorageLimitPercentageForAlert: true,
                },
            }),
        ]);

        if (!merchant) return null;
        return buildStorageSummaryFromRecords(merchant, adminSettings);
    } catch (error) {
        console.error('[StorageTracking] Failed to load merchant storage summary:', error);
        return null;
    }
};

export const checkMerchantStorageEligibility = async (merchantId, incomingBytes = 0) => {
    if (!merchantId) {
        return { allowed: true, summary: null };
    }

    try {
        const summary = await getMerchantStorageSummary(merchantId);
        if (!summary) {
            return { allowed: true, summary: null };
        }

        const requestedBytes = Math.max(0, Number(incomingBytes || 0));
        if (summary.usedBytes + requestedBytes > summary.totalAllocatedBytes) {
            return {
                allowed: false,
                summary,
                reason: `Firebase storage quota exceeded (${summary.usedMb} MB used of ${summary.totalAllocatedMb} MB allocated). Please upgrade your plan or purchase a storage add-on pack.`,
            };
        }

        return { allowed: true, summary };
    } catch (error) {
        console.error('[StorageTracking] Error checking storage eligibility:', error);
        return { allowed: true, summary: null };
    }
};

const maybeTriggerLowStorageAlert = async (merchantId, summary) => {
    if (!merchantId || !summary?.sendAlert || summary.storageAlertSentAt) {
        return;
    }

    try {
        const owner = await prisma.user.findFirst({
            where: {
                merchantId,
                userRole: Role.MERCHANT_OWNER,
                isDeleted: false,
            },
            select: { uid: true },
        });

        await prisma.merchant.update({
            where: { merchantId },
            data: { storageAlertSentAt: new Date() },
        });

        if (owner?.uid) {
            await sendPushNotification(
                owner.uid,
                Role.MERCHANT_OWNER,
                'Low Firebase Storage Alert',
                `Your Firebase storage usage reached ${summary.percentageUsed}% (${summary.usedMb} MB / ${summary.totalAllocatedMb} MB), exceeding the ${summary.limitPercentageForAlert}% alert threshold. Purchase a storage add-on or upgrade your plan to avoid upload failures.`,
                {
                    type: 'LOW_STORAGE_ALERT',
                    merchantId,
                    percentageUsed: String(summary.percentageUsed),
                    usedMb: String(summary.usedMb),
                    totalAllocatedMb: String(summary.totalAllocatedMb),
                    limitPercentage: String(summary.limitPercentageForAlert),
                }
            );
        }
    } catch (err) {
        console.error(`[StorageTracking] Low storage alert dispatch failed for ${merchantId}:`, err?.message);
    }
};

export const consumeMerchantStorage = async (
    merchantId,
    {
        filePath,
        fileUrl,
        sizeBytes = 0,
        mediaType = 'OTHER',
        mimeType = null,
        uploadedById = null,
        referenceId = null,
        reason = 'Firebase Storage Upload',
    } = {},
) => {
    const bytes = Math.max(0, Math.round(Number(sizeBytes || 0)));
    if (!merchantId || bytes <= 0 || !filePath || !fileUrl) {
        return null;
    }

    try {
        const deductedKb = Math.max(1, Math.ceil(bytes / 1024));

        await prisma.$transaction([
            prisma.merchant.update({
                where: { merchantId },
                data: {
                    storageUsedBytes: { increment: bytes },
                },
            }),
            prisma.merchantStorageObject.upsert({
                where: { filePath },
                update: {
                    merchantId,
                    fileUrl,
                    sizeBytes: bytes,
                    mediaType,
                    mimeType,
                    uploadedById,
                    referenceId,
                    status: 'ACTIVE',
                    deletedAt: null,
                },
                create: {
                    merchantId,
                    filePath,
                    fileUrl,
                    sizeBytes: bytes,
                    mediaType,
                    mimeType,
                    uploadedById,
                    referenceId,
                    status: 'ACTIVE',
                },
            }),
            prisma.tokenConsumptionLog.create({
                data: {
                    merchantId,
                    tokenType: 'STORAGE_BYTES',
                    tokensDeducted: deductedKb,
                    reason: `${reason} (${bytes} bytes | ${mediaType})`,
                },
            }),
        ]);

        const updatedSummary = await getMerchantStorageSummary(merchantId);
        if (updatedSummary) {
            await maybeTriggerLowStorageAlert(merchantId, updatedSummary);
        }

        return updatedSummary;
    } catch (error) {
        console.error('[StorageTracking] Failed to record Firebase storage consumption:', error);
        return null;
    }
};

export const releaseMerchantStorage = async (merchantId, filePathOrUrl, reason = 'Firebase Storage File Deleted') => {
    if (!merchantId || !filePathOrUrl) return null;
    try {
        const record = await prisma.merchantStorageObject.findFirst({
            where: {
                merchantId,
                status: 'ACTIVE',
                OR: [
                    { filePath: filePathOrUrl },
                    { fileUrl: filePathOrUrl },
                ],
            },
        });

        if (!record) return null;

        const bytesToRelease = Math.max(0, Number(record.sizeBytes || 0));
        const merchant = await prisma.merchant.findUnique({
            where: { merchantId },
            select: { storageUsedBytes: true },
        });
        const currentUsed = Math.max(0, Number(merchant?.storageUsedBytes || 0));
        const nextUsed = Math.max(0, currentUsed - bytesToRelease);

        await prisma.$transaction([
            prisma.merchantStorageObject.update({
                where: { id: record.id },
                data: {
                    status: 'DELETED',
                    deletedAt: new Date(),
                },
            }),
            prisma.merchant.update({
                where: { merchantId },
                data: {
                    storageUsedBytes: nextUsed,
                },
            }),
            prisma.tokenConsumptionLog.create({
                data: {
                    merchantId,
                    tokenType: 'STORAGE_BYTES',
                    tokensDeducted: 0,
                    reason: `${reason}: released ${bytesToRelease} bytes (${record.filePath})`,
                },
            }),
        ]);

        const updatedSummary = await getMerchantStorageSummary(merchantId);
        if (updatedSummary && !updatedSummary.sendAlert && updatedSummary.storageAlertSentAt) {
            await prisma.merchant.update({
                where: { merchantId },
                data: { storageAlertSentAt: null },
            });
        }

        return updatedSummary;
    } catch (error) {
        console.error('[StorageTracking] Failed to release Firebase storage:', error);
        return null;
    }
};
