import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';

const prisma = new PrismaClient();

const TARGET_UID = 'a791c52a-fc4b-4c01-8e8f-f1ee2042d654';
const TARGET_MERCHANT_ID = '297c95a0-9fe7-4816-ab96-a028ced32b99';

async function seedRewardData() {
    try {
        console.log(`\n🚀 Seeding Reward & Referral data for User: ${TARGET_UID}, Merchant: ${TARGET_MERCHANT_ID}...`);

        // 1. Verify User exists
        const user = await prisma.user.findUnique({
            where: { uid: TARGET_UID },
            include: { passengerProfile: true },
        });

        if (!user) {
            console.error(`❌ User with UID ${TARGET_UID} not found in database.`);
            process.exit(1);
        }

        // 2. Verify Merchant exists
        const merchant = await prisma.merchant.findUnique({
            where: { merchantId: TARGET_MERCHANT_ID },
        });

        if (!merchant) {
            console.error(`❌ Merchant with ID ${TARGET_MERCHANT_ID} not found in database.`);
            process.exit(1);
        }

        console.log(`✅ User found: "${user.fullName || 'Passenger'}" (${user.email || user.phoneNo})`);
        console.log(`✅ Merchant found: "${merchant.name || 'Merchant'}"`);

        // 3. Update User reward coins and merchantId
        await prisma.user.update({
            where: { uid: TARGET_UID },
            data: {
                rewardCoins: 250,
                merchantId: TARGET_MERCHANT_ID,
            },
        });

        // 4. Ensure PassengerProfile has referralCode
        if (user.passengerProfile && !user.passengerProfile.referralCode) {
            await prisma.passengerProfile.update({
                where: { passengerId: TARGET_UID },
                data: { referralCode: 'ALEX2024' },
            });
            console.log('✅ Updated PassengerProfile referralCode to ALEX2024');
        }

        // 5. Upsert RewardSetting for merchant
        const rewardSetting = await prisma.rewardSetting.upsert({
            where: { merchantId: TARGET_MERCHANT_ID },
            update: {
                coinsPerRupee: 100,
                maxCoinsPerApply: 500,
                maxCoinsPerDay: 2000,
                maxDiscountPercentPerApply: 20,
                isRedemptionEnabled: true,
            },
            create: {
                merchantId: TARGET_MERCHANT_ID,
                coinsPerRupee: 100,
                maxCoinsPerApply: 500,
                maxCoinsPerDay: 2000,
                maxDiscountPercentPerApply: 20,
                isRedemptionEnabled: true,
            },
        });
        console.log(`✅ Upserted RewardSetting (coinsPerRupee: ${rewardSetting.coinsPerRupee})`);

        // 6. Upsert AdminReferralConfig for merchant (RIDER)
        const referralConfig = await prisma.adminReferralConfig.upsert({
            where: {
                merchantId_referralType: {
                    merchantId: TARGET_MERCHANT_ID,
                    referralType: 'RIDER',
                },
            },
            update: {
                referrerBonusCoins: 100,
                refereeBonusCoins: 50,
                minRidesForActivation: 1,
                isEnabled: true,
            },
            create: {
                merchantId: TARGET_MERCHANT_ID,
                referralType: 'RIDER',
                referrerBonusCoins: 100,
                refereeBonusCoins: 50,
                minRidesForActivation: 1,
                isEnabled: true,
            },
        });
        console.log(`✅ Upserted AdminReferralConfig (referrerBonusCoins: ${referralConfig.referrerBonusCoins})`);

        // 7. Upsert Milestone Rules for merchant
        const milestoneRulesData = [
            {
                name: 'Complete 5 rides',
                threshold: 5,
                coins: 50,
                duration: 30,
            },
            {
                name: 'Complete 10 rides',
                threshold: 10,
                coins: 100,
                duration: 60,
            },
            {
                name: 'Complete 20 rides',
                threshold: 20,
                coins: 250,
                duration: 90,
            },
        ];

        for (const rule of milestoneRulesData) {
            const existing = await prisma.adminMilestoneRule.findFirst({
                where: {
                    merchantId: TARGET_MERCHANT_ID,
                    ownerType: 'USER',
                    threshold: rule.threshold,
                },
            });

            if (!existing) {
                await prisma.adminMilestoneRule.create({
                    data: {
                        merchantId: TARGET_MERCHANT_ID,
                        name: rule.name,
                        ownerType: 'USER',
                        metricType: 'COMPLETED_RIDES',
                        threshold: rule.threshold,
                        coins: rule.coins,
                        duration: rule.duration,
                        isActive: true,
                    },
                });
                console.log(`✅ Created milestone rule: "${rule.name}"`);
            } else {
                await prisma.adminMilestoneRule.update({
                    where: { id: existing.id },
                    data: {
                        name: rule.name,
                        coins: rule.coins,
                        isActive: true,
                    },
                });
                console.log(`✅ Updated milestone rule: "${rule.name}"`);
            }
        }

        // 8. Seed 3 Completed bookings for passenger progress (3/5)
        const completedCount = await prisma.booking.count({
            where: {
                passengerId: TARGET_UID,
                status: 'COMPLETED',
            },
        });

        if (completedCount < 3) {
            const category = await prisma.vehicleCategory.findFirst({ where: { isActive: true } });
            const vehicleCategoryId = category?.id || 'default_category_id';

            const toCreate = 3 - completedCount;
            for (let i = 0; i < toCreate; i++) {
                const bkid = `BK_SEED_REW_${Date.now()}_${i}`;
                await prisma.booking.create({
                    data: {
                        bookingId: bkid,
                        displayId: `BK-REW-${100 + completedCount + i + 1}`,
                        merchantId: TARGET_MERCHANT_ID,
                        passengerId: TARGET_UID,
                        status: 'COMPLETED',
                        bookingType: 'NORMAL',
                        vehicleCategoryId,
                        pickupLat: 28.6139,
                        pickupLong: 77.2090,
                        pickupAddress: 'Connaught Place, New Delhi',
                        dropAddress: 'Indira Gandhi International Airport, New Delhi',
                        fare: 250.00,
                        finalFare: 250.00,
                    },
                });
                console.log(`✅ Created completed test booking for progress: ${bkid}`);
            }
        } else {
            console.log(`ℹ️ Passenger already has ${completedCount} completed bookings.`);
        }

        // 9. Seed Reward Transactions for User History
        // Clean up previous seed transactions for clean idempotent state
        await prisma.rewardTransaction.deleteMany({
            where: {
                userId: TARGET_UID,
                description: { contains: '[SEED_TEST]' },
            },
        });

        const txData = [
            {
                type: 'CREDIT',
                sourceType: 'REFERRAL',
                coins: 100,
                balanceAfterTx: 250,
                description: '[SEED_TEST] Referral bonus for inviting friend',
                createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 1), // 1 day ago
            },
            {
                type: 'CREDIT',
                sourceType: 'MILESTONE',
                coins: 200,
                balanceAfterTx: 150,
                description: '[SEED_TEST] Reward for completing milestone',
                createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 3), // 3 days ago
            },
            {
                type: 'DEBIT',
                sourceType: 'REDEMPTION',
                coins: 50,
                balanceAfterTx: 50,
                description: '[SEED_TEST] Redeemed for ride',
                createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 5), // 5 days ago
            },
        ];

        for (const item of txData) {
            await prisma.rewardTransaction.create({
                data: {
                    userId: TARGET_UID,
                    type: item.type,
                    sourceType: item.sourceType,
                    coins: item.coins,
                    balanceAfterTx: item.balanceAfterTx,
                    description: item.description,
                    createdAt: item.createdAt,
                },
            });
            console.log(`✅ Created test reward transaction: ${item.sourceType} (${item.type} ${item.coins} coins)`);
        }

        console.log('\n🎉 ALL REWARD & REFERRAL TEST DATA SEEDED SUCCESSFULLY!\n');
    } catch (error) {
        console.error('❌ Error seeding reward data:', error);
    } finally {
        await prisma.$disconnect();
    }
}

seedRewardData();
