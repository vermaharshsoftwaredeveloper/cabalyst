import 'dotenv/config';
import pkg from '@prisma/client';

const { PrismaClient } = pkg;
const prisma = new PrismaClient();

const daysAgo = (n) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return d;
};

async function main() {
    console.log("=== Seeding Dashboard & Payments Data (Exact Mockup Match) ===");

    // 1. Get current active Merchant dynamically
    const merchant = await prisma.merchant.findFirst({
        where: { isDeleted: false }
    });

    if (!merchant) {
        console.error(`❌ No active merchant found in the database. Please run seed-demo-merchant.js first.`);
        process.exit(1);
    }
    const MERCHANT_ID = merchant.merchantId;
    console.log(`Using Merchant: ${merchant.name} (ID: ${MERCHANT_ID})`);

    // 2. Get or create a Vehicle Category
    let category = await prisma.vehicleCategory.findFirst({ where: { isActive: true } });
    if (!category) {
        category = await prisma.vehicleCategory.create({
            data: {
                name: "Mini Cabs",
                superType: "CAR",
                isActive: true,
                capacity: 4
            }
        });
    }
    console.log(`Using Vehicle Category: ${category.name} (${category.id})`);

    // 3. Create 5 Passenger Users
    const passengersData = [
        { uid: 'passenger-demo-01', displayId: 'PAS-001', email: 'passenger1@demo.com', phoneNo: '+919999900011', name: 'Alex Thompson' },
        { uid: 'passenger-demo-02', displayId: 'PAS-002', email: 'passenger2@demo.com', phoneNo: '+919999900012', name: 'Lisa Park' },
        { uid: 'passenger-demo-03', displayId: 'PAS-003', email: 'passenger3@demo.com', phoneNo: '+919999900013', name: 'Sarah Chen' },
        { uid: 'passenger-demo-04', displayId: 'PAS-004', email: 'passenger4@demo.com', phoneNo: '+919999900014', name: 'Emily Davis' },
        { uid: 'passenger-demo-05', displayId: 'PAS-005', email: 'passenger5@demo.com', phoneNo: '+919999900015', name: 'David Miller' },
    ];

    const passengerIds = [];
    for (const p of passengersData) {
        const user = await prisma.user.upsert({
            where: { email: p.email },
            update: { merchantId: MERCHANT_ID },
            create: {
                uid: p.uid,
                displayId: p.displayId,
                email: p.email,
                phoneNo: p.phoneNo,
                fullName: p.name,
                userRole: 'PASSENGER',
                isEmailVerified: true,
                isPhoneVerified: true,
                merchantId: MERCHANT_ID,
                provider: 'EMAIL',
            }
        });
        passengerIds.push(user.uid);

        // Ensure PassengerProfile exists
        await prisma.passengerProfile.upsert({
            where: { passengerId: user.uid },
            update: {},
            create: {
                passengerId: user.uid,
                firstName: p.name.split(' ')[0],
                lastName: p.name.split(' ')[1] || '',
                dateOfBirth: new Date('1995-01-01'),
                gender: 'OTHER',
                status: 'ACTIVE',
                rideOtp: '1234',
                referralCode: `REF-${p.displayId}`,
            }
        });

        // Ensure Wallet exists
        await prisma.wallet.upsert({
            where: { userId: user.uid },
            update: {},
            create: {
                userId: user.uid,
                balance: 500.00
            }
        });
    }
    console.log("Seeded Passengers and Passenger Profiles.");

    // 4. Create 3 Driver Users
    const driversData = [
        { uid: 'driver-demo-01', displayId: 'DRV-001', email: 'driver1@demo.com', phoneNo: '+919999900021', name: 'James Wilson' },
        { uid: 'driver-demo-02', displayId: 'DRV-002', email: 'driver2@demo.com', phoneNo: '+919999900022', name: 'Robert Kim' },
        { uid: 'driver-demo-03', displayId: 'DRV-003', email: 'driver3@demo.com', phoneNo: '+919999900023', name: 'Michael Brown' },
    ];

    const driverIds = [];
    for (const d of driversData) {
        const user = await prisma.user.upsert({
            where: { email: d.email },
            update: { merchantId: MERCHANT_ID },
            create: {
                uid: d.uid,
                displayId: d.displayId,
                email: d.email,
                phoneNo: d.phoneNo,
                fullName: d.name,
                userRole: 'DRIVER',
                isEmailVerified: true,
                isPhoneVerified: true,
                merchantId: MERCHANT_ID,
                provider: 'EMAIL',
            }
        });
        driverIds.push(user.uid);

        // Ensure DriverProfile exists
        await prisma.driverProfile.upsert({
            where: { driverId: user.uid },
            update: {
                isOnline: true,
                status: 'ACTIVE',
            },
            create: {
                driverId: user.uid,
                firstName: d.name.split(' ')[0],
                lastName: d.name.split(' ')[1] || '',
                profilePic: 'https://example.com/driver.png',
                dateOfBirth: new Date('1990-01-01'),
                gender: 'OTHER',
                status: 'ACTIVE',
                isOnline: true,
                isAvailable: true,
            }
        });
    }
    console.log("Seeded Drivers and Driver Profiles.");

    // 5. Delete existing bookings for this merchant to avoid mixing count values
    await prisma.booking.deleteMany({
        where: { merchantId: MERCHANT_ID }
    });
    console.log("Cleared existing bookings for clean analytics match.");

    // 6. Generate exact booking distribution matching the mockup image:
    // - Local (NORMAL): 450 rides, $12,500 MTD
    // - Outstation: 120 rides, $45,000 MTD
    // - Airport: 180 rides, $18,000 MTD
    // - Rental: 95 rides, $22,000 MTD
    // - Parcel: 65 rides, $5,500 MTD
    const categories = [
        { type: 'NORMAL', count: 450, totalRevenue: 12500 },
        { type: 'OUTSTATION', count: 120, totalRevenue: 45000 },
        { type: 'AIRPORT', count: 180, totalRevenue: 18000 },
        { type: 'RENTAL', count: 95, totalRevenue: 22000 },
        { type: 'PARCEL', count: 65, totalRevenue: 5500 }
    ];

    const bookingsToCreate = [];
    let bookingCounter = 1;

    for (const cat of categories) {
        const farePerBooking = Number((cat.totalRevenue / cat.count).toFixed(4));
        let accumulatedFare = 0;

        for (let i = 0; i < cat.count; i++) {
            let currentFare = farePerBooking;

            // Adjust last record to match totalRevenue precisely
            if (i === cat.count - 1) {
                currentFare = Number((cat.totalRevenue - accumulatedFare).toFixed(2));
            } else {
                accumulatedFare += currentFare;
            }

            const pId = passengerIds[i % passengerIds.length];
            const dId = driverIds[i % driverIds.length];
            const idStr = String(bookingCounter++).padStart(4, '0');

            // Distribute bookings evenly over last 28 days so they fall inside standard MTD filters
            const creationDate = daysAgo(i % 28);

            bookingsToCreate.push({
                bookingId: `bk-seeded-${cat.type.toLowerCase()}-${idStr}`,
                displayId: `TXN-${cat.type.substring(0, 3)}-${idStr}`,
                passengerId: pId,
                driverId: dId,
                status: 'COMPLETED',
                bookingType: cat.type,
                vehicleCategoryId: category.id,
                merchantId: MERCHANT_ID,
                fare: currentFare,
                finalFare: currentFare,
                subtotal: currentFare,
                tipAmount: 0,
                paymentMethod: 'CARD',
                paymentStatus: 'PAID',
                pickupAddress: 'Seeded Pickup Point',
                dropAddress: 'Seeded Drop Point',
                pickupLat: 12.9716,
                pickupLong: 77.5946,
                dropLat: 12.9352,
                dropLong: 77.6245,
                createdAt: creationDate,
                completedAt: creationDate
            });
        }
    }

    console.log(`Creating ${bookingsToCreate.length} bookings...`);
    
    // Batch insert using createMany for speed
    await prisma.booking.createMany({
        data: bookingsToCreate
    });
    console.log(`Successfully seeded ${bookingsToCreate.length} exact bookings!`);

    // 7. Seed Wallet Transactions
    const wallets = [];
    for (const pId of passengerIds) {
        const wallet = await prisma.wallet.findFirst({ where: { userId: pId } });
        if (wallet) wallets.push(wallet);
    }

    await prisma.walletTransaction.deleteMany({
        where: { walletId: { in: wallets.map(w => w.id) } }
    });

    const walletTxSeeds = [
        { walletId: wallets[0].id, amount: 100.00, type: 'CREDIT', referenceType: 'MANUAL', description: 'Top-up Credit Card', createdAt: daysAgo(1) },
        { walletId: wallets[1].id, amount: 200.00, type: 'CREDIT', referenceType: 'MANUAL', description: 'Top-up UPI', createdAt: daysAgo(1) },
        { walletId: wallets[2].id, amount: 50.00, type: 'CREDIT', referenceType: 'MANUAL', description: 'Top-up Debit Card', createdAt: daysAgo(2) },
        { walletId: wallets[3].id, amount: 10.00, type: 'CREDIT', referenceType: 'REFERRAL', description: 'Referral Bonus', createdAt: daysAgo(2) },
        { walletId: wallets[4].id, amount: 10.00, type: 'CREDIT', referenceType: 'REFERRAL', description: 'Referral Bonus', createdAt: daysAgo(3) },
        { walletId: wallets[0].id, amount: 300.00, type: 'CREDIT', referenceType: 'MANUAL', description: 'Top-up Credit Card', createdAt: daysAgo(3) },
        { walletId: wallets[1].id, amount: 150.00, type: 'CREDIT', referenceType: 'MANUAL', description: 'Top-up UPI', createdAt: daysAgo(4) },
        { walletId: wallets[2].id, amount: 10.00, type: 'CREDIT', referenceType: 'REFERRAL', description: 'Referral Bonus', createdAt: daysAgo(4) },
        { walletId: wallets[3].id, amount: 20.00, type: 'CREDIT', referenceType: 'PROMO', description: 'Promotional Reward', createdAt: daysAgo(0) },
        { walletId: wallets[4].id, amount: 100.00, type: 'CREDIT', referenceType: 'MANUAL', description: 'Top-up UPI', createdAt: daysAgo(0) },
    ];

    for (const tx of walletTxSeeds) {
        await prisma.walletTransaction.create({
            data: {
                walletId: tx.walletId,
                amount: tx.amount,
                type: tx.type,
                status: 'COMPLETED',
                referenceType: tx.referenceType,
                description: tx.description,
                createdAt: tx.createdAt,
            }
        });
    }
    console.log("Seeded 10 Wallet Transactions.");

    // 8. Seed Settlements (Withdrawals)
    const settlementSeeds = [
        { settlementId: 'set-demo-01', driverId: driverIds[0], ridesCount: 5, grossAmount: 220.00, commission: 20.00, netAmount: 200.00, createdAt: daysAgo(1) },
        { settlementId: 'set-demo-02', driverId: driverIds[1], ridesCount: 8, grossAmount: 450.00, commission: 50.00, netAmount: 400.00, createdAt: daysAgo(2) },
        { settlementId: 'set-demo-03', driverId: driverIds[2], ridesCount: 3, grossAmount: 160.00, commission: 10.00, netAmount: 150.00, createdAt: daysAgo(2) },
        { settlementId: 'set-demo-04', driverId: driverIds[0], ridesCount: 6, grossAmount: 320.00, commission: 20.00, netAmount: 300.00, createdAt: daysAgo(3) },
        { settlementId: 'set-demo-05', driverId: driverIds[1], ridesCount: 10, grossAmount: 520.00, commission: 40.00, netAmount: 480.00, createdAt: daysAgo(4) },
    ];

    for (const s of settlementSeeds) {
        await prisma.merchantSettlement.deleteMany({
            where: { settlementId: s.settlementId }
        });

        await prisma.merchantSettlement.create({
            data: {
                settlementId: s.settlementId,
                merchantId: MERCHANT_ID,
                driverId: s.driverId,
                ridesCount: s.ridesCount,
                grossAmount: s.grossAmount,
                commission: s.commission,
                netAmount: s.netAmount,
                status: 'SETTLED',
                startDate: daysAgo(7),
                endDate: daysAgo(1),
                createdAt: s.createdAt,
            }
        });
    }
    console.log("Seeded 5 Settlements.");

    console.log("=== All Demo Data Seeded Successfully ===");
    process.exit(0);
}

main().catch(err => {
    console.error("Seed failed:", err);
    process.exit(1);
});
