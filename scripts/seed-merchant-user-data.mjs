/**
 * Seed Script: Fake ride history + wallet transactions
 * Merchant ID : b31bbc1e-0066-41e5-9386-2ca837f02fb2
 * User ID     : ec204e99-a075-48aa-9857-6b369bfbcfe6
 *
 * Run: yarn node scripts/seed-merchant-user-data.mjs
 */

import pkg from '@prisma/client';
const { PrismaClient } = pkg;

const prisma = new PrismaClient();

const MERCHANT_ID = 'b31bbc1e-0066-41e5-9386-2ca837f02fb2';
const USER_ID     = 'ec204e99-a075-48aa-9857-6b369bfbcfe6';

// ─── helpers ────────────────────────────────────────────────────────────────

const uuid = () => crypto.randomUUID();

const daysAgo = (n) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return d;
};

// ─── 1. Verify user exists and belongs to merchant ──────────────────────────

console.log('\n🔍 Verifying user...');

const user = await prisma.user.findUnique({
    where:  { uid: USER_ID },
    select: { uid: true, merchantId: true, userRole: true, displayId: true, fullName: true },
});

if (!user) {
    console.error('❌ User not found:', USER_ID);
    process.exit(1);
}
if (user.merchantId !== MERCHANT_ID) {
    console.error(`❌ User belongs to merchant ${user.merchantId}, not ${MERCHANT_ID}`);
    process.exit(1);
}
if (user.userRole !== 'PASSENGER') {
    console.error(`❌ User role is ${user.userRole}, expected PASSENGER`);
    process.exit(1);
}

console.log(`✅ User OK: ${user.displayId} | ${user.fullName} | role=${user.userRole}`);

// ─── 2. Ensure passengerProfile exists ──────────────────────────────────────

const passenger = await prisma.passengerProfile.findUnique({
    where:  { passengerId: USER_ID },
    select: { passengerId: true },
});

if (!passenger) {
    console.error('❌ PassengerProfile not found. User was not created as PASSENGER properly.');
    process.exit(1);
}
console.log('✅ PassengerProfile found');

// ─── 3. Ensure wallet exists ────────────────────────────────────────────────

let wallet = await prisma.wallet.findFirst({
    where:  { userId: USER_ID },
    select: { id: true, balance: true },
});

if (!wallet) {
    wallet = await prisma.wallet.create({
        data: { userId: USER_ID, balance: 0 },
    });
    console.log('✅ Wallet created');
} else {
    console.log(`✅ Wallet found: id=${wallet.id} balance=${wallet.balance}`);
}

// ─── 4. Get any vehicleCategory id ──────────────────────────────────────────

const vcat = await prisma.vehicleCategory.findFirst({
    select: { id: true, name: true },
});

if (!vcat) {
    console.error('❌ No VehicleCategory found in DB — cannot create bookings');
    process.exit(1);
}
console.log(`✅ VehicleCategory: ${vcat.name} (${vcat.id})`);

// ─── 5. Seed Bookings (ride history) ────────────────────────────────────────

console.log('\n📦 Seeding bookings (ride history)...');

const bookingSeeds = [
    // 1. NORMAL (local ride)
    {
        bookingId:   uuid(),
        displayId:   `BK-SEED-TYPE-01`,
        status:      'COMPLETED',
        bookingType: 'NORMAL',
        finalFare:   149.50,
        fare:        149.50,
        subtotal:    149.50,
        paymentMethod: 'CASH',
        paymentStatus: 'PAID',
        pickupAddress: '12, MG Road, Bangalore',
        dropAddress:   'Indiranagar Metro, Bangalore',
        pickupLat:     12.9716,
        pickupLong:    77.5946,
        dropLat:       12.9784,
        dropLong:      77.6408,
        ratingByDriver: 4,
        completedAt: daysAgo(2),
        createdAt:   daysAgo(2),
    },
    // 2. OUTSTATION
    {
        bookingId:   uuid(),
        displayId:   `BK-SEED-TYPE-02`,
        status:      'COMPLETED',
        bookingType: 'OUTSTATION',
        finalFare:   1850.00,
        fare:        1850.00,
        subtotal:    1850.00,
        paymentMethod: 'CASH',
        paymentStatus: 'PAID',
        pickupAddress: 'Bangalore City Railway Station',
        dropAddress:   'Mysuru Palace, Mysuru',
        pickupLat:     12.9767,
        pickupLong:    77.5713,
        dropLat:       12.3052,
        dropLong:      76.6552,
        ratingByDriver: 5,
        completedAt: daysAgo(5),
        createdAt:   daysAgo(5),
    },
    // 3. AIRPORT
    {
        bookingId:   uuid(),
        displayId:   `BK-SEED-TYPE-03`,
        status:      'COMPLETED',
        bookingType: 'AIRPORT',
        finalFare:   620.00,
        fare:        620.00,
        subtotal:    620.00,
        paymentMethod: 'WALLET',
        paymentStatus: 'PAID',
        pickupAddress: 'Koramangala, Bangalore',
        dropAddress:   'Kempegowda International Airport, Bangalore',
        pickupLat:     12.9352,
        pickupLong:    77.6245,
        dropLat:       13.1979,
        dropLong:      77.7063,
        ratingByDriver: 5,
        completedAt: daysAgo(10),
        createdAt:   daysAgo(10),
    },
    // 4. PARCEL
    {
        bookingId:   uuid(),
        displayId:   `BK-SEED-TYPE-04`,
        status:      'COMPLETED',
        bookingType: 'PARCEL',
        finalFare:   95.00,
        fare:        95.00,
        subtotal:    95.00,
        paymentMethod: 'CASH',
        paymentStatus: 'PAID',
        pickupAddress: 'HSR Layout, Bangalore',
        dropAddress:   'Whitefield, Bangalore',
        pickupLat:     12.9116,
        pickupLong:    77.6389,
        dropLat:       12.9698,
        dropLong:      77.7500,
        ratingByDriver: 4,
        completedAt: daysAgo(15),
        createdAt:   daysAgo(15),
    },
    // 5. RENTAL
    {
        bookingId:   uuid(),
        displayId:   `BK-SEED-TYPE-05`,
        status:      'CANCELED',
        bookingType: 'RENTAL',
        finalFare:   null,
        fare:        500.00,
        subtotal:    null,
        paymentMethod: 'CASH',
        paymentStatus: 'PENDING',
        pickupAddress: 'JP Nagar, Bangalore',
        dropAddress:   null,
        pickupLat:     12.9063,
        pickupLong:    77.5857,
        dropLat:       null,
        dropLong:      null,
        ratingByDriver: null,
        cancellationReason: 'Customer cancelled',
        canceledBy: 'PASSENGER',
        cancelledAt: daysAgo(20),
        createdAt:   daysAgo(20),
    },
];

const createdBookingIds = [];

for (const seed of bookingSeeds) {
    // check if displayId already exists
    const existing = await prisma.booking.findFirst({ where: { displayId: seed.displayId } });
    if (existing) {
        console.log(`  ⏭️  Booking ${seed.displayId} already exists, skipping`);
        createdBookingIds.push(existing.bookingId);
        continue;
    }

    const booking = await prisma.booking.create({
        data: {
            bookingId:          seed.bookingId,
            displayId:          seed.displayId,
            passengerId:        USER_ID,
            merchantId:         MERCHANT_ID,
            status:             seed.status,
            bookingType:        seed.bookingType,
            vehicleCategoryId:  vcat.id,
            fare:               seed.fare,
            finalFare:          seed.finalFare,
            subtotal:           seed.subtotal,
            paymentMethod:      seed.paymentMethod,
            paymentStatus:      seed.paymentStatus,
            pickupAddress:      seed.pickupAddress,
            dropAddress:        seed.dropAddress,
            pickupLat:          seed.pickupLat,
            pickupLong:         seed.pickupLong,
            dropLat:            seed.dropLat,
            dropLong:           seed.dropLong,
            ratingByDriver:     seed.ratingByDriver ?? null,
            cancellationReason: seed.cancellationReason ?? null,
            canceledBy:         seed.canceledBy ?? 'NOT_CANCELED',
            cancelledAt:        seed.cancelledAt ?? null,
            completedAt:        seed.completedAt ?? null,
            createdAt:          seed.createdAt,
        },
    });

    createdBookingIds.push(booking.bookingId);
    console.log(`  ✅ Booking created: ${seed.displayId} | ${seed.status} | ₹${seed.finalFare ?? 0}`);
}

// ─── 6. Seed Wallet Transactions ─────────────────────────────────────────────

console.log('\n💰 Seeding wallet transactions...');

// Top-up (WalletReferenceType valid values: BOOKING, REFERRAL, MANUAL, PROMO)
const topupTxs = [
    { amount: 500,  description: 'Wallet top up via UPI', type: 'CREDIT', referenceType: 'MANUAL', daysBack: 25 },
    { amount: 1000, description: 'Wallet top up via Credit Card', type: 'CREDIT', referenceType: 'MANUAL', daysBack: 12 },
    { amount: 200,  description: 'Referral bonus credited', type: 'CREDIT', referenceType: 'REFERRAL', daysBack: 8 },
];

// Ride deductions (for WALLET paid bookings)
const rideDeductTxs = [
    { amount: 210.00, description: 'Ride payment deducted', type: 'DEBIT', referenceType: 'BOOKING', daysBack: 5 },
    { amount: 320.00, description: 'Ride payment deducted', type: 'DEBIT', referenceType: 'BOOKING', daysBack: 20 },
];

const allTxSeeds = [...topupTxs, ...rideDeductTxs];
let walletBalance = Number(wallet.balance);

for (const tx of allTxSeeds) {
    const createdAt = daysAgo(tx.daysBack);

    // Update running balance
    walletBalance = tx.type === 'CREDIT'
        ? walletBalance + tx.amount
        : walletBalance - tx.amount;

    await prisma.walletTransaction.create({
        data: {
            id:            uuid(),
            walletId:      wallet.id,
            amount:        tx.amount,
            type:          tx.type,
            status:        'COMPLETED',
            description:   tx.description,
            referenceType: tx.referenceType,
            createdAt,
        },
    });

    console.log(`  ✅ WalletTx: ${tx.type} ₹${tx.amount} | ${tx.description}`);
}

// Update wallet balance
const finalBalance = Math.max(walletBalance, 0);
await prisma.wallet.update({
    where: { id: wallet.id },
    data:  { balance: finalBalance },
});

console.log(`\n✅ Wallet balance updated to: ₹${finalBalance}`);

// ─── 7. Summary ─────────────────────────────────────────────────────────────

const [totalBookings, completedBookings, walletTxCount] = await Promise.all([
    prisma.booking.count({ where: { passengerId: USER_ID } }),
    prisma.booking.count({ where: { passengerId: USER_ID, status: 'COMPLETED' } }),
    prisma.walletTransaction.count({ where: { walletId: wallet.id } }),
]);

console.log('\n📊 Seed Summary:');
console.log(`   Total Bookings   : ${totalBookings}`);
console.log(`   Completed Rides  : ${completedBookings}`);
console.log(`   Wallet Txns      : ${walletTxCount}`);
console.log(`   Wallet Balance   : ₹${finalBalance}`);
console.log('\n🎉 Done! Test the following APIs:');
console.log(`   GET /v1/merchant/users/details?id=${USER_ID}`);
console.log(`   GET /v1/merchant/users/ride-history?id=${USER_ID}`);
console.log(`   GET /v1/merchant/users/wallet-transactions?id=${USER_ID}`);

await prisma.$disconnect();
