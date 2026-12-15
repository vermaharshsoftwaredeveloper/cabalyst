import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { toRound2 } from '../../../utils/currency.js';
import { createMerchantSubscriptionInvoice } from '../../common/invoice/rideInvoice.helper.js';

export async function getAvailableSubscriptions(driverId, merchantId) {
    try {
        // Find driver profile to get their city, vehicle category, and merchantId
        const driverProfile = await prisma.driverProfile.findUnique({
            where: { driverId },
            include: {
                vehicle: {
                    select: { categoryId: true }
                },
                user: {
                    select: { merchantId: true }
                }
            }
        });

        if (!driverProfile) {
            return returnFormatter(false, 'Driver profile not found.');
        }

        const effectiveMerchantId = merchantId || driverProfile.user?.merchantId;
        if (!effectiveMerchantId) {
            return returnFormatter(false, 'Merchant context not resolved.');
        }

        if (!driverProfile.cityId) {
            return returnFormatter(false, 'Please set your city in your profile before choosing a subscription.');
        }

        if (!driverProfile.vehicle?.categoryId) {
            return returnFormatter(false, 'Please assign a vehicle category to your profile before choosing a subscription.');
        }

        // Fetch active plans matching the driver's city and vehicle category
        const plans = await prisma.driverSubscriptionPlan.findMany({
            where: {
                merchantId: effectiveMerchantId,
                cityId: driverProfile.cityId,
                vehicleCategoryId: driverProfile.vehicle.categoryId,
                isActive: true,
                isDeleted: false
            },
            include: {
                vehicleCategory: { select: { name: true } },
                city: { select: { name: true } }
            }
        });

        return returnFormatter(true, 'Available driver subscription plans fetched successfully.', plans);
    } catch (error) {
        console.error('getAvailableSubscriptions error:', error);
        return returnFormatter(false, error.message);
    }
}

export async function purchaseSubscription(driverId, merchantId, data) {
    try {
        const { planId, type } = data; // type: DAILY, WEEKLY, MONTHLY

        if (!['DAILY', 'WEEKLY', 'MONTHLY'].includes(type)) {
            return returnFormatter(false, 'Invalid subscription type. Choose DAILY, WEEKLY, or MONTHLY.');
        }

        // Find driver profile to resolve merchantId fallback
        const driverProfile = await prisma.driverProfile.findUnique({
            where: { driverId },
            include: {
                user: {
                    select: { merchantId: true }
                }
            }
        });

        if (!driverProfile) {
            return returnFormatter(false, 'Driver profile not found.');
        }

        const effectiveMerchantId = merchantId || driverProfile.user?.merchantId;
        if (!effectiveMerchantId) {
            return returnFormatter(false, 'Merchant context not resolved.');
        }

        // Fetch plan
        const plan = await prisma.driverSubscriptionPlan.findFirst({
            where: {
                id: planId,
                merchantId: effectiveMerchantId,
                isActive: true,
                isDeleted: false
            }
        });

        if (!plan) {
            return returnFormatter(false, 'Subscription plan not found or inactive.');
        }

        // Fetch price based on type
        let basePrice = null;
        let daysToAdd = 0;
        if (type === 'DAILY') {
            basePrice = plan.dailyPrice ? toRound2(plan.dailyPrice) : null;
            daysToAdd = 1;
        } else if (type === 'WEEKLY') {
            basePrice = plan.weeklyPrice ? toRound2(plan.weeklyPrice) : null;
            daysToAdd = 7;
        } else if (type === 'MONTHLY') {
            basePrice = plan.monthlyPrice ? toRound2(plan.monthlyPrice) : null;
            daysToAdd = 30;
        }

        if (basePrice === null) {
            return returnFormatter(false, `Price for ${type} option is not configured in this plan.`);
        }

        // Fetch merchant revenue setting details for GST info
        const merchantSetting = await prisma.merchantRevenueSetting.findUnique({
            where: { merchantId }
        });

        const gstPercent = merchantSetting?.gstOnSubscription ? Number(merchantSetting.gstOnSubscription) : 0;
        const gstPaid = toRound2((basePrice * gstPercent) / 100);
        const totalPrice = toRound2(basePrice + gstPaid);

        // Fetch driver wallet (driverId matches User uid)
        const wallet = await prisma.wallet.findUnique({
            where: { userId: driverId }
        });

        if (!wallet) {
            return returnFormatter(false, 'Driver wallet not found.');
        }

        if (Number(wallet.balance) < totalPrice) {
            return returnFormatter(false, `Insufficient wallet balance. Price: ₹${totalPrice.toFixed(2)}, Wallet: ₹${Number(wallet.balance).toFixed(2)}`);
        }

        // Deduct and create purchase transaction in database transaction
        const result = await prisma.$transaction(async (tx) => {
            // 1. Deduct wallet balance
            const updatedWallet = await tx.wallet.update({
                where: { id: wallet.id },
                data: { balance: { decrement: totalPrice } }
            });

            // 2. Create WalletTransaction log
            const walletTx = await tx.walletTransaction.create({
                data: {
                    walletId: wallet.id,
                    amount: totalPrice,
                    type: 'DEBIT',
                    status: 'COMPLETED',
                    description: `Debited for Driver Subscription: ${plan.description || type} Plan`,
                    referenceType: 'DRIVER_SUBSCRIPTION',
                    referenceId: planId
                }
            });

            // 3. Fetch current driver profile for date update
            const currentProfile = await tx.driverProfile.findUnique({
                where: { driverId }
            });

            let newExpiry = new Date();
            if (currentProfile.subscriptionExpiresAt && currentProfile.subscriptionExpiresAt > new Date()) {
                newExpiry = new Date(currentProfile.subscriptionExpiresAt.getTime());
            }
            newExpiry.setDate(newExpiry.getDate() + daysToAdd);

            // 4. Update DriverProfile subscription field
            await tx.driverProfile.update({
                where: { driverId },
                data: { subscriptionExpiresAt: newExpiry }
            });

            // 5. Create DriverSubscriptionPurchase log
            const purchaseLog = await tx.driverSubscriptionPurchase.create({
                data: {
                    driverId,
                    subscriptionPlanId: planId,
                    merchantId,
                    type,
                    pricePaid: basePrice,
                    gstPaid,
                    startDate: new Date(),
                    endDate: newExpiry,
                    status: 'ACTIVE'
                }
            });

            await createMerchantSubscriptionInvoice(tx, {
                merchantId,
                driverId,
                purchaseId: purchaseLog.id,
                totalAmount: totalPrice,
            });

            return { purchaseLog, newExpiry };
        });

        return returnFormatter(true, `Successfully purchased ${type} subscription. Valid till: ${result.newExpiry.toLocaleDateString()}`, result.purchaseLog);
    } catch (error) {
        console.error('purchaseSubscription error:', error);
        return returnFormatter(false, error.message);
    }
}

export async function getActiveSubscription(driverId) {
    try {
        const activePurchase = await prisma.driverSubscriptionPurchase.findFirst({
            where: {
                driverId,
                status: 'ACTIVE',
                endDate: { gte: new Date() }
            },
            include: {
                plan: {
                    include: {
                        vehicleCategory: { select: { name: true } },
                        city: { select: { name: true } }
                    }
                }
            },
            orderBy: { endDate: 'desc' }
        });

        if (!activePurchase) {
            return returnFormatter(false, 'No active subscription plan found.');
        }

        return returnFormatter(true, 'Active subscription plan details fetched successfully.', activePurchase);
    } catch (error) {
        console.error('getActiveSubscription error:', error);
        return returnFormatter(false, error.message);
    }
}
