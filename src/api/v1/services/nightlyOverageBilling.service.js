import prisma from '../config/db.js';
import { toRound2 } from '../utils/currency.js';
import { acquireWorkerLease } from './workerLease.service.js';
import { checkAndTriggerWalletAutoTopup } from '../helper/merchant/wallet/merchantWalletAutoPay.helper.js';

const GB_IN_BYTES = 1024 * 1024 * 1024;
const CHECK_INTERVAL_MS = 60 * 60 * 1000; // Check every 1 hour

let lastRunDateKey = null;

const getLocalDateKey = (date = new Date()) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
};

/**
 * Computes and bills all unbilled overages (SMS, Google Maps, WebRTC Call Mins, Storage)
 * against each merchant's MerchantWallet using AdminSetting per-unit rates.
 */
export const runNightlyOverageBilling = async ({ now = new Date() } = {}) => {
    const adminSetting = await prisma.adminSetting.findFirst({
        select: {
            msg91CostPerApi: true,
            googleMapsCostPerApi: true,
            webrtcCostPerMinute: true,
            firebaseStorageCostPerGb: true,
        },
    });

    const smsRate = adminSetting?.msg91CostPerApi != null ? Number(adminSetting.msg91CostPerApi) : 0.25;
    const googleRate = adminSetting?.googleMapsCostPerApi != null ? Number(adminSetting.googleMapsCostPerApi) : 0.0025;
    const webrtcRate = adminSetting?.webrtcCostPerMinute != null ? Number(adminSetting.webrtcCostPerMinute) : 0.50;
    const storageRatePerGb = adminSetting?.firebaseStorageCostPerGb != null ? Number(adminSetting.firebaseStorageCostPerGb) : 0.026;

    const merchants = await prisma.merchant.findMany({
        where: {
            isDeleted: false,
            status: 'ACTIVE',
            OR: [
                { unbilledSmsOverage: { gt: 0 } },
                { unbilledGoogleOverage: { gt: 0 } },
                { unbilledWebRtcOverageMins: { gt: 0 } },
                { storageUsedBytes: { gt: 0 } },
            ],
        },
        select: {
            merchantId: true,
            name: true,
            unbilledSmsOverage: true,
            unbilledGoogleOverage: true,
            unbilledWebRtcOverageMins: true,
            planStorageBytes: true,
            storageUsedBytes: true,
            currentPlan: {
                select: { includedStorageMb: true },
            },
        },
    });

    const results = [];

    for (const m of merchants) {
        const smsUnits = Math.max(0, Number(m.unbilledSmsOverage || 0));
        const googleUnits = Math.max(0, Number(m.unbilledGoogleOverage || 0));
        const webrtcMins = Math.max(0, Number(m.unbilledWebRtcOverageMins || 0));

        const planBytesRaw = Number(m.planStorageBytes || 0);
        const planFallbackBytes = Number(m.currentPlan?.includedStorageMb || 0) * 1024 * 1024;
        const effectivePlanBytes = planBytesRaw > 0 ? planBytesRaw : planFallbackBytes;
        const usedBytes = Math.max(0, Number(m.storageUsedBytes || 0));
        const overageStorageBytes = Math.max(0, usedBytes - effectivePlanBytes);
        const overageStorageGb = overageStorageBytes / GB_IN_BYTES;

        const smsCost = toRound2(smsUnits * smsRate);
        const googleCost = toRound2(googleUnits * googleRate);
        const webrtcCost = toRound2(webrtcMins * webrtcRate);
        const storageCost = toRound2((overageStorageGb * storageRatePerGb) / 30);
        const totalCharge = toRound2(smsCost + googleCost + webrtcCost + storageCost);

        const hasUnbilledCounters = smsUnits > 0 || googleUnits > 0 || webrtcMins > 0;
        if (totalCharge <= 0 && !hasUnbilledCounters) {
            continue;
        }

        const parts = [];
        if (smsCost > 0) parts.push(`SMS: ${smsUnits} @ ₹${smsRate} = ₹${smsCost}`);
        if (googleCost > 0) parts.push(`Google Maps: ${googleUnits} @ ₹${googleRate} = ₹${googleCost}`);
        if (webrtcCost > 0) parts.push(`WebRTC: ${webrtcMins} min @ ₹${webrtcRate} = ₹${webrtcCost}`);
        if (storageCost > 0) parts.push(`Storage: ${overageStorageGb.toFixed(4)} GB @ ₹${storageRatePerGb}/GB/30d = ₹${storageCost}`);

        const description = parts.length > 0
            ? `Nightly Overage Billing (${parts.join(' | ')})`
            : 'Nightly Overage Billing (Zero charge)';

        await prisma.$transaction(async (tx) => {
            if (totalCharge > 0) {
                const wallet = await tx.merchantWallet.upsert({
                    where: { merchantId: m.merchantId },
                    create: {
                        merchantId: m.merchantId,
                        balance: -totalCharge,
                        totalSpent: totalCharge,
                    },
                    update: {
                        balance: { decrement: totalCharge },
                        totalSpent: { increment: totalCharge },
                    },
                });

                await tx.merchantWalletTransaction.create({
                    data: {
                        merchantWalletId: wallet.id,
                        amount: totalCharge,
                        type: 'DEBIT_API_QUOTA',
                        status: 'COMPLETED',
                        description,
                        referenceId: `OVERAGE_${getLocalDateKey(now)}_${m.merchantId}`,
                    },
                });
            }

            await tx.merchant.update({
                where: { merchantId: m.merchantId },
                data: {
                    unbilledSmsOverage: 0,
                    unbilledGoogleOverage: 0,
                    unbilledWebRtcOverageMins: 0,
                    lastNightlyBillingAt: now,
                },
            });
        });

        if (totalCharge > 0) {
            checkAndTriggerWalletAutoTopup(m.merchantId).catch((err) => {
                console.error(`[NightlyOverageBilling] AutoPay trigger failed for ${m.merchantId}:`, err?.message || err);
            });
        }

        results.push({
            merchantId: m.merchantId,
            smsUnits,
            googleUnits,
            webrtcMins,
            overageStorageBytes,
            totalCharge,
        });
    }

    return {
        processedCount: results.length,
        results,
    };
};

const runScheduledCheck = async () => {
    const now = new Date();
    const todayKey = getLocalDateKey(now);
    if (lastRunDateKey === todayKey) return;

    const lease = await acquireWorkerLease('nightly_overage_billing_worker', 300);
    if (!lease.acquired) return;

    try {
        lastRunDateKey = todayKey;
        const summary = await runNightlyOverageBilling({ now });
        console.log(`[NightlyOverageBilling] Completed for ${todayKey}. Merchants billed: ${summary.processedCount}`);
    } catch (error) {
        console.error('[NightlyOverageBilling] Job failed:', error);
    } finally {
        await lease.release?.();
    }
};

export const startNightlyOverageBillingScheduler = () => {
    console.log('[NightlyOverageBilling] Scheduler initialized (hourly check, runs once daily).');
    setInterval(runScheduledCheck, CHECK_INTERVAL_MS);
};

