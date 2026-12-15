import prisma from "../../../config/db.js";
import { toRound2 } from "../../../utils/currency.js";

/**
 * Helper to manage throttling, threshold lookup, and payload consistency for driver low/negative wallet reminders.
 */

export const getMerchantMinimumWalletBalance = async (merchantId, tx = prisma) => {
    if (!merchantId) return 0;
    try {
        const setting = await tx.merchantSetting.findUnique({
            where: { merchantId },
            select: { minimumWalletBalance: true },
        });
        const val = Number(setting?.minimumWalletBalance ?? 0);
        return Number.isFinite(val) ? val : 0;
    } catch {
        return 0;
    }
};

export const getMerchantMinimumWalletBalanceMap = async (merchantIds = [], tx = prisma) => {
    const uniqueIds = [...new Set((merchantIds || []).filter(Boolean))];
    const map = new Map();
    if (uniqueIds.length === 0) return map;
    try {
        const settings = await tx.merchantSetting.findMany({
            where: { merchantId: { in: uniqueIds } },
            select: { merchantId: true, minimumWalletBalance: true },
        });
        for (const s of settings) {
            const val = Number(s.minimumWalletBalance ?? 0);
            map.set(s.merchantId, Number.isFinite(val) ? val : 0);
        }
    } catch {
        // Fallback to 0
    }
    return map;
};

export const NEGATIVE_WALLET_REMINDER_COOLDOWN_MS = 3 * 60 * 1000; // 3 minutes cooldown

const negativeWalletReminderTimestamps = new Map();

/**
 * Check if a negative wallet reminder can be sent to the driver.
 * Returns true only if the driver hasn't received a reminder within the cooldown window.
 *
 * @param {string} driverId
 * @param {number} cooldownMs
 * @returns {boolean}
 */
export const canSendNegativeWalletReminder = (driverId, cooldownMs = NEGATIVE_WALLET_REMINDER_COOLDOWN_MS) => {
    if (!driverId) return false;
    const now = Date.now();
    const lastReminded = negativeWalletReminderTimestamps.get(driverId) || 0;
    return (now - lastReminded) >= cooldownMs;
};

/**
 * Record that a negative wallet reminder was sent to the driver.
 *
 * @param {string} driverId
 */
export const recordNegativeWalletReminderSent = (driverId) => {
    if (!driverId) return;
    const now = Date.now();
    negativeWalletReminderTimestamps.set(driverId, now);

    // Periodic cleanup of stale entries older than 30 minutes
    if (negativeWalletReminderTimestamps.size > 500) {
        for (const [id, ts] of negativeWalletReminderTimestamps.entries()) {
            if (now - ts > 30 * 60 * 1000) {
                negativeWalletReminderTimestamps.delete(id);
            }
        }
    }
};

/**
 * Build standard payload for driver.wallet.negative_balance socket event.
 *
 * @param {string} driverId
 * @param {number} balance
 * @returns {object}
 */
export const buildNegativeWalletPayload = (driverId, balance, minimumWalletBalance = 0) => {
    const numBalance = toRound2(balance);
    const numMinBalance = toRound2(minimumWalletBalance ?? 0);
    const message = numMinBalance > 0
        ? `Your wallet balance (₹${numBalance.toFixed(2)}) is below the required minimum balance of ₹${numMinBalance.toFixed(2)}. Please recharge your wallet to go online and accept rides.`
        : `Your wallet balance is negative (₹${numBalance.toFixed(2)}). Please recharge your wallet to go online and accept rides.`;

    return {
        event: "driver.wallet.negative_balance",
        driverId,
        walletBalance: numBalance,
        minimumWalletBalance: numMinBalance,
        currency: "INR",
        isOnline: false,
        action: "RECHARGE_REQUIRED",
        message,
        timestamp: new Date().toISOString(),
    };
};

