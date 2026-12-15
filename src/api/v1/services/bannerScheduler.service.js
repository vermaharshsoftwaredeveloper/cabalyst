import prisma from '../config/db.js';

let lastCheckTime = new Date(Date.now() - 60 * 1000); // Initialize check window 1 minute ago

/**
 * Periodically checks for banners that need auto-activation or auto-expiration.
 */
export async function checkBannersJob() {
    const now = new Date();
    try {
        // 1. Auto-Activate: Banners that are currently inactive, but their startsAt has arrived
        // We only check startsAt within [lastCheckTime, now] to avoid re-activating manually deactivated banners
        const toActivate = await prisma.adminBanner.findMany({
            where: {
                isActive: false,
                startsAt: {
                    lte: now,
                    gt: lastCheckTime
                }
            }
        });

        for (const banner of toActivate) {
            await prisma.adminBanner.update({
                where: { id: banner.id },
                data: { isActive: true }
            });
            console.log(`[Banner Scheduler] Auto-activated banner: "${banner.title}" (ID: ${banner.id})`);
        }

        // 2. Auto-Expire: Banners that are currently active, but their endsAt has passed
        const toExpire = await prisma.adminBanner.findMany({
            where: {
                isActive: true,
                endsAt: {
                    lte: now
                }
            }
        });

        for (const banner of toExpire) {
            await prisma.adminBanner.update({
                where: { id: banner.id },
                data: { isActive: false }
            });
            console.log(`[Banner Scheduler] Auto-expired banner: "${banner.title}" (ID: ${banner.id})`);
        }

    } catch (error) {
        console.error('[Banner Scheduler] Error running banner status checks:', error);
    } finally {
        lastCheckTime = now;
    }
}

/**
 * Periodically checks for queued subscriptions that need to be activated.
 */
export async function checkSubscriptionSchedulerJob() {
    const now = new Date();
    try {
        const toActivate = await prisma.merchantSubscription.findMany({
            where: {
                status: 'QUEUED',
                startDate: {
                    lte: now
                }
            },
            include: {
                plan: true,
                merchant: true
            }
        });

        for (const sub of toActivate) {
            await prisma.$transaction(async (tx) => {
                // 1. Deactivate any active subscriptions for this merchant
                await tx.merchantSubscription.updateMany({
                    where: {
                        merchantId: sub.merchantId,
                        status: 'ACTIVE',
                        id: { not: sub.id }
                    },
                    data: { status: 'INACTIVE' }
                });

                // 2. Activate the queued subscription
                await tx.merchantSubscription.update({
                    where: { id: sub.id },
                    data: { status: 'ACTIVE' }
                });

                // 3. Update the merchant's current plan and credit tokens
                await tx.merchant.update({
                    where: { merchantId: sub.merchantId },
                    data: {
                        currentPlanId: sub.planId,
                        googleApiTokenBalance: sub.plan.includedGoogleTokens,
                        smsTokenBalance: sub.plan.includedSmsTokens,
                        planStorageBytes: Number(sub.plan.includedStorageMb ?? 1024) * 1024 * 1024,
                        storageAlertSentAt: null
                    }
                });
            });

            console.log(`[Subscription Scheduler] Activated queued subscription ${sub.id} for Merchant ${sub.merchantId} (Plan: ${sub.plan.name})`);
        }
    } catch (error) {
        console.error('[Subscription Scheduler] Error running queued subscription checks:', error);
    }
}

/**
 * Periodically checks for active subscriptions (especially YEARLY) that need their monthly token quota refilled.
 * Resets the monthly allowance without touching unspent Add-On rollover tokens!
 */
export async function checkMonthlyTokenRefillJob() {
    const now = new Date();
    try {
        const toRefill = await prisma.merchantSubscription.findMany({
            where: {
                status: 'ACTIVE',
                endDate: { gte: now },
                nextTokenRefillAt: { lte: now }
            },
            include: {
                plan: true,
                merchant: true
            }
        });

        for (const sub of toRefill) {
            await prisma.$transaction(async (tx) => {
                const nextRefill = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
                const nextTokenRefillAt = nextRefill < sub.endDate ? nextRefill : sub.endDate;

                // 1. Advance subscription refill timestamp
                await tx.merchantSubscription.update({
                    where: { id: sub.id },
                    data: {
                        lastTokenRefillAt: now,
                        nextTokenRefillAt
                    }
                });

                // 2. Reset monthly allowance bucket for new billing cycle
                const callMins = Number(sub.plan.includedCallMins || 0);
                await tx.merchant.update({
                    where: { merchantId: sub.merchantId },
                    data: {
                        monthlyGoogleTokenQuota: sub.plan.includedGoogleTokens,
                        monthlyGoogleTokensRemaining: sub.plan.includedGoogleTokens,
                        monthlySmsTokenQuota: sub.plan.includedSmsTokens,
                        monthlySmsTokensRemaining: sub.plan.includedSmsTokens,
                        googleApiTokenBalance: sub.plan.includedGoogleTokens,
                        smsTokenBalance: sub.plan.includedSmsTokens,
                        monthlyWebRtcQuota: callMins,
                        monthlyWebRtcRemaining: callMins,
                        webrtcMinutesBalance: callMins,
                        webrtcMinutesAllocated: callMins,
                    }
                });

                // 3. Log refill event in audit log
                await tx.tokenConsumptionLog.createMany({
                    data: [
                        {
                            merchantId: sub.merchantId,
                            tokenType: 'GOOGLE_API',
                            tokensDeducted: 0,
                            reason: `Monthly Quota Refill: Reset to ${sub.plan.includedGoogleTokens} Google tokens (Cycle: ${sub.billingCycle})`
                        },
                        {
                            merchantId: sub.merchantId,
                            tokenType: 'SMS',
                            tokensDeducted: 0,
                            reason: `Monthly Quota Refill: Reset to ${sub.plan.includedSmsTokens} SMS tokens (Cycle: ${sub.billingCycle})`
                        }
                    ]
                });
            });

            console.log(`[Token Refill Scheduler] Successfully refilled monthly quota for Merchant ${sub.merchantId} (Plan: ${sub.plan.name}, Cycle: ${sub.billingCycle})`);
        }
    } catch (error) {
        console.error('[Token Refill Scheduler] Error running monthly token refill job:', error);
    }
}

/**
 * Starts the interval-based banner scheduler.
 * Runs check every 1 minute.
 */
export function startBannerScheduler() {
    console.log('[Banner Scheduler] Starting Banner Auto-Activation/Expiration Scheduler...');
    
    // Run checks immediately on start
    checkBannersJob();
    checkSubscriptionSchedulerJob();
    checkMonthlyTokenRefillJob();

    // Run every 60 seconds
    setInterval(async () => {
        await checkBannersJob();
        await checkSubscriptionSchedulerJob();
        await checkMonthlyTokenRefillJob();
    }, 60 * 1000);
}
