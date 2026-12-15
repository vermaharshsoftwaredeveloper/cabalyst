/**
 * Seeds a reusable reward-history dataset for merchant API integration testing.
 *
 * Run:
 *   yarn rewards:seed-history --merchant-id <merchant-id>
 *
 * The script only removes rows it created earlier (description prefix
 * `[REWARD_HISTORY_SEED]`), so it is safe to run repeatedly in a dev/test DB.
 */
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';

const prisma = new PrismaClient();
const SEED_PREFIX = '[REWARD_HISTORY_SEED]';

const getArgument = (name) => {
    const index = process.argv.indexOf(name);
    return index >= 0 ? String(process.argv[index + 1] || '').trim() : '';
};

const merchantId = getArgument('--merchant-id');
const merchantSeedPrefix = `${SEED_PREFIX}[${merchantId}]`;

const daysAgo = (days, hour = 10) => {
    const value = new Date();
    value.setDate(value.getDate() - days);
    value.setHours(hour, 0, 0, 0);
    return value;
};

const findOrCreateSeedUser = async ({ merchantId: targetMerchantId, role, fullName }) => {
    const existing = await prisma.user.findFirst({
        where: { merchantId: targetMerchantId, userRole: role, isDeleted: false },
        select: { uid: true, fullName: true, rewardCoins: true },
        orderBy: { createdAt: 'asc' },
    });

    if (existing) return existing;

    const key = role.toLowerCase();
    const created = await prisma.user.create({
        data: {
            uid: randomUUID(),
            merchantId: targetMerchantId,
            userRole: role,
            fullName,
            displayId: `RHS-${key}-${targetMerchantId.slice(0, 8)}`,
            email: `reward-history-seed-${key}-${targetMerchantId}@seed.local`,
        },
        select: { uid: true, fullName: true, rewardCoins: true },
    });

    console.log(`Created seed ${key}: ${created.uid}`);
    return created;
};

if (!merchantId) {
    console.error('Usage: yarn rewards:seed-history --merchant-id <merchant-id>');
    process.exit(1);
}

try {
    const merchant = await prisma.merchant.findUnique({
        where: { merchantId },
        select: { merchantId: true, name: true },
    });

    if (!merchant) {
        throw new Error(`Merchant not found: ${merchantId}`);
    }

    const [passenger, driver] = await Promise.all([
        findOrCreateSeedUser({
            merchantId,
            role: 'PASSENGER',
            fullName: 'Reward Seed Passenger',
        }),
        findOrCreateSeedUser({
            merchantId,
            role: 'DRIVER',
            fullName: 'Reward Seed Driver',
        }),
    ]);

    const [passengerBooking, driverBooking] = await Promise.all([
        prisma.booking.findFirst({
            where: { merchantId, passengerId: passenger.uid },
            select: { bookingId: true, displayId: true },
            orderBy: { createdAt: 'desc' },
        }),
        prisma.booking.findFirst({
            where: { merchantId, driverId: driver.uid },
            select: { bookingId: true, displayId: true },
            orderBy: { createdAt: 'desc' },
        }),
    ]);

    // Idempotency: do not touch organically created reward transactions.
    const removed = await prisma.rewardTransaction.deleteMany({
        where: { description: { startsWith: merchantSeedPrefix } },
    });

    const transactions = [
        // Passenger: each source type plus CREDIT/DEBIT and redemption states.
        { userId: passenger.uid, type: 'CREDIT', sourceType: 'REFERRAL', coins: 125, referenceId: 'seed-referral-passenger', daysBack: 45, balanceAfterTx: 125, label: 'Passenger referral credit' },
        { userId: passenger.uid, type: 'CREDIT', sourceType: 'MILESTONE', coins: 300, referenceId: 'seed-milestone-passenger', daysBack: 30, balanceAfterTx: 425, label: 'Passenger milestone credit' },
        { userId: passenger.uid, type: 'DEBIT', sourceType: 'REDEMPTION', coins: 150, referenceId: 'seed-redemption-applied', bookingId: passengerBooking?.bookingId, redemptionStatus: 'APPLIED', daysBack: 20, balanceAfterTx: 275, label: `Passenger redemption applied${passengerBooking ? ` for ${passengerBooking.displayId}` : ''}` },
        { userId: passenger.uid, type: 'CREDIT', sourceType: 'ADJUSTMENT', coins: 150, referenceId: 'seed-redemption-release', bookingId: passengerBooking?.bookingId, redemptionStatus: 'RELEASED', daysBack: 18, balanceAfterTx: 425, label: 'Passenger redemption release adjustment' },
        { userId: passenger.uid, type: 'CREDIT', sourceType: 'MANUAL', coins: 50, referenceId: 'seed-manual-passenger', daysBack: 7, balanceAfterTx: 475, label: 'Passenger manual support credit' },
        { userId: passenger.uid, type: 'DEBIT', sourceType: 'REDEMPTION', coins: 75, referenceId: 'seed-redemption-reserved', bookingId: passengerBooking?.bookingId, redemptionStatus: 'RESERVED', daysBack: 1, balanceAfterTx: 400, label: 'Passenger redemption reserved' },

        // Driver: makes USER/DRIVER role filters and a second set of source data testable.
        { userId: driver.uid, type: 'CREDIT', sourceType: 'MILESTONE', coins: 500, referenceId: 'seed-milestone-driver', daysBack: 35, balanceAfterTx: 500, label: 'Driver milestone credit' },
        { userId: driver.uid, type: 'CREDIT', sourceType: 'REFERRAL', coins: 200, referenceId: 'seed-referral-driver', daysBack: 14, balanceAfterTx: 700, label: 'Driver referral credit' },
        { userId: driver.uid, type: 'DEBIT', sourceType: 'REDEMPTION', coins: 250, referenceId: 'seed-redemption-cancelled', bookingId: driverBooking?.bookingId, redemptionStatus: 'CANCELLED', daysBack: 3, balanceAfterTx: 450, label: `Driver redemption cancelled${driverBooking ? ` for ${driverBooking.displayId}` : ''}` },
        { userId: driver.uid, type: 'CREDIT', sourceType: 'MANUAL', coins: 25, referenceId: 'seed-manual-driver', daysBack: 0, balanceAfterTx: 475, label: 'Driver manual goodwill credit' },
    ];

    await prisma.rewardTransaction.createMany({
        data: transactions.map(({ daysBack, label, ...transaction }) => ({
            ...transaction,
            description: `${merchantSeedPrefix} ${label}`,
            createdAt: daysAgo(daysBack),
        })),
    });

    console.log(`Seeded ${transactions.length} reward transactions for ${merchant.name || merchantId}.`);
    console.log(`Removed ${removed.count} previous seed transaction(s).`);
    console.log(`Passenger: ${passenger.fullName || passenger.uid} (${passenger.uid})`);
    console.log(`Driver: ${driver.fullName || driver.uid} (${driver.uid})`);
    console.log(`Passenger booking filter: ${passengerBooking?.bookingId || 'No passenger booking found'}`);
    console.log(`Driver booking filter: ${driverBooking?.bookingId || 'No driver booking found'}`);
    console.log(`Search filter: ${merchantSeedPrefix}`);
} catch (error) {
    console.error(`Reward-history seed failed: ${error.message}`);
    process.exitCode = 1;
} finally {
    await prisma.$disconnect();
}
