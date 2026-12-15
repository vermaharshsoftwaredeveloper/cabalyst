/**
 * Seed Script: 10-12 Pending/Self-registered drivers + Documents + Rides + Wallet transactions
 * Merchant ID : b31bbc1e-0066-41e5-9386-2ca837f02fb2
 * User ID     : ec204e99-a075-48aa-9857-6b369bfbcfe6
 *
 * Run: yarn node scripts/seed-merchant-driver-data.mjs
 */

import pkg from '@prisma/client';
const { PrismaClient } = pkg;

const prisma = new PrismaClient();

const MERCHANT_ID = 'b31bbc1e-0066-41e5-9386-2ca837f02fb2';
const PASSENGER_ID = 'ec204e99-a075-48aa-9857-6b369bfbcfe6';
const IMAGE_URL = 'https://images.moneycontrol.com/static-mcnews/2025/04/20250404112835_Aadhaar-card-generated-using-AI.png?impolicy=website&width=1600&height=900';

const uuid = () => crypto.randomUUID();

const daysAgo = (n) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return d;
};

async function main() {
    console.log('\n🔍 Verifying Merchant & Passenger...');
    const merchant = await prisma.merchant.findUnique({
        where: { merchantId: MERCHANT_ID }
    });
    if (!merchant) {
        console.error('❌ Merchant not found:', MERCHANT_ID);
        process.exit(1);
    }
    console.log(`✅ Merchant OK: ${merchant.name}`);

    const passenger = await prisma.user.findUnique({
        where: { uid: PASSENGER_ID }
    });
    if (!passenger) {
        console.error('❌ Passenger user not found:', PASSENGER_ID);
        process.exit(1);
    }
    console.log(`✅ Passenger OK: ${passenger.fullName}`);

    // Ensure passenger profile exists
    const passengerProfile = await prisma.passengerProfile.findUnique({
        where: { passengerId: PASSENGER_ID }
    });
    if (!passengerProfile) {
        await prisma.passengerProfile.create({
            data: { passengerId: PASSENGER_ID }
        });
        console.log('✅ Created passengerProfile');
    }

    // 1. Check or Create Merchant Document Rules for targetType: DRIVER
    console.log('\n📄 Check/Create Merchant Document Rules...');
    let rule = await prisma.merchantDocumentRule.findFirst({
        where: {
            merchantId: MERCHANT_ID,
            targetType: 'DRIVER',
            isActive: true
        },
        include: {
            items: true
        }
    });

    if (!rule) {
        console.log('  ⚠️ No active DRIVER document rules found for this merchant. Creating default ones...');
        rule = await prisma.merchantDocumentRule.create({
            data: {
                ruleId: uuid(),
                merchantId: MERCHANT_ID,
                name: 'Driver Standard KYC',
                targetType: 'DRIVER',
                isActive: true,
                items: {
                    createMany: {
                        data: [
                            {
                                ruleItemId: uuid(),
                                documentKey: 'DRIVING_LICENSE',
                                title: 'Driving License',
                                isRequired: true,
                                documentNumberRequired: true,
                                frontImageRequired: true,
                                backImageRequired: true,
                            },
                            {
                                ruleItemId: uuid(),
                                documentKey: 'AADHAAR_CARD',
                                title: 'Aadhaar Card',
                                isRequired: true,
                                documentNumberRequired: true,
                                frontImageRequired: true,
                                backImageRequired: true,
                            }
                        ]
                    }
                }
            },
            include: {
                items: true
            }
        });
        console.log('  ✅ Created default DRIVER document rules & items.');
    } else {
        console.log(`  ✅ Found existing active DRIVER rule with ${rule.items.length} items.`);
    }

    const ruleItems = rule.items;

    // 2. Fetch vehicle category
    const vcat = await prisma.vehicleCategory.findFirst({
        select: { id: true, name: true }
    });
    if (!vcat) {
        console.error('❌ No VehicleCategory found in DB — cannot seed bookings.');
        process.exit(1);
    }
    console.log(`✅ VehicleCategory: ${vcat.name} (${vcat.id})`);

    // 3. Create 11 pending drivers
    console.log('\n🚗 Creating 11 pending drivers and submitting their documents...');
    let counter = await prisma.user.count({ where: { userRole: 'DRIVER' } });
    const newDrivers = [];

    for (let i = 1; i <= 11; i++) {
        counter++;
        const displayId = `D${String(counter).padStart(3, '0')}`;
        const fullName = `Smoke Pending Driver ${displayId}`;
        const email = `smoke.pending.driver${displayId.substring(1)}@rideswift.com`;
        const phoneNo = `+919988550${String(counter).slice(-3)}`;

        // Check if phone or email already exists
        const existingUser = await prisma.user.findFirst({
            where: {
                OR: [
                    { phoneNo },
                    { email }
                ]
            }
        });

        let driverUserId;

        if (existingUser) {
            driverUserId = existingUser.uid;
            console.log(`  ⏭️  User ${fullName} already exists, using existing.`);
        } else {
            const user = await prisma.user.create({
                data: {
                    uid: uuid(),
                    displayId,
                    fullName,
                    email,
                    phoneNo,
                    userRole: 'DRIVER',
                    merchant: { connect: { merchantId: MERCHANT_ID } },
                    isPhoneVerified: true,
                    isEmailVerified: true,
                }
            });
            driverUserId = user.uid;

            await prisma.driverProfile.create({
                data: {
                    driverId: driverUserId,
                    firstName: 'Smoke Pending',
                    lastName: `Driver ${displayId}`,
                    profilePic: '',
                    dateOfBirth: new Date('1992-06-20'),
                    gender: 'MALE',
                    status: 'INACTIVE',
                    onboardingStatus: 'PENDING',
                }
            });

            await prisma.wallet.create({
                data: {
                    userId: driverUserId,
                    balance: 0.00
                }
            });

            console.log(`  ✅ Created driver user & profile: ${fullName}`);
        }

        newDrivers.push(driverUserId);

        // Upload documents for this driver
        for (const item of ruleItems) {
            const existingDoc = await prisma.merchantDriverDocument.findUnique({
                where: {
                    merchant_driver_document_unique: {
                        driverId: driverUserId,
                        ruleItemId: item.ruleItemId
                    }
                }
            });

            if (!existingDoc) {
                await prisma.merchantDriverDocument.create({
                    data: {
                        documentId: uuid(),
                        merchantId: MERCHANT_ID,
                        driverId: driverUserId,
                        ruleId: rule.ruleId,
                        ruleItemId: item.ruleItemId,
                        documentNumber: `DL-${Math.floor(10000000 + Math.random() * 90000000)}`,
                        frontImageUrl: IMAGE_URL,
                        backImageUrl: item.backImageRequired ? IMAGE_URL : null,
                        status: 'PENDING',
                    }
                });
                console.log(`    📄 Uploaded pending document for ${item.title}`);
            }
        }
    }

    // 4. Seed 18 Rides (Bookings)
    console.log('\n📦 Seeding 18 bookings (rides)...');
    const rideTypes = ['NORMAL', 'OUTSTATION', 'AIRPORT', 'PARCEL', 'RENTAL'];
    const rideStatuses = ['COMPLETED', 'CANCELED'];

    for (let i = 1; i <= 18; i++) {
        const displayId = `BK-SEED-DRV-${String(Math.floor(10000 + Math.random() * 90000))}`;
        const existing = await prisma.booking.findFirst({
            where: { displayId }
        });
        if (existing) continue;

        const randomDriverId = newDrivers[Math.floor(Math.random() * newDrivers.length)];
        const isCompleted = i <= 14; // 14 completed, 4 canceled
        const status = isCompleted ? 'COMPLETED' : 'CANCELED';
        const type = rideTypes[Math.floor(Math.random() * rideTypes.length)];
        const fare = isCompleted ? parseFloat((80 + Math.random() * 320).toFixed(2)) : 0;
        const finalFare = isCompleted ? fare : null;

        await prisma.booking.create({
            data: {
                bookingId: uuid(),
                displayId,
                passengerId: PASSENGER_ID,
                driverId: randomDriverId,
                status,
                bookingType: type,
                vehicleCategoryId: vcat.id,
                merchantId: MERCHANT_ID,
                pickupLat: 12.9716,
                pickupLong: 77.5946,
                dropLat: 12.9784,
                dropLong: 77.6408,
                pickupAddress: 'MG Road, Bangalore',
                dropAddress: status === 'COMPLETED' ? 'Indiranagar, Bangalore' : null,
                fare,
                subtotal: fare,
                finalFare,
                paymentMethod: 'CASH',
                paymentStatus: status === 'COMPLETED' ? 'PAID' : 'PENDING',
                ratingByPassenger: status === 'COMPLETED' ? Math.floor(3 + Math.random() * 3) : null,
                cancellationReason: status === 'CANCELED' ? 'Driver didn\'t arrive' : null,
                canceledBy: status === 'CANCELED' ? 'PASSENGER' : 'NOT_CANCELED',
                completedAt: status === 'COMPLETED' ? daysAgo(Math.floor(Math.random() * 15)) : null,
                createdAt: daysAgo(Math.floor(Math.random() * 15)),
            }
        });

        console.log(`  ✅ Booking created: ${displayId} | ${type} | ${status} | DriverId: ${randomDriverId}`);
    }

    // 5. Seed 18 Driver Wallet Transactions
    console.log('\n💰 Seeding 18 driver wallet transactions...');
    const referenceTypes = ['MANUAL', 'BOOKING', 'REFERRAL', 'PROMO'];
    const txTypes = ['CREDIT', 'DEBIT'];

    for (let i = 1; i <= 18; i++) {
        const randomDriverId = newDrivers[Math.floor(Math.random() * newDrivers.length)];
        const wallet = await prisma.wallet.findUnique({
            where: { userId: randomDriverId }
        });
        if (!wallet) continue;

        const txType = txTypes[Math.floor(Math.random() * txTypes.length)];
        const amount = parseFloat((10 + Math.random() * 150).toFixed(2));
        const refType = referenceTypes[Math.floor(Math.random() * referenceTypes.length)];
        const description = txType === 'CREDIT' ? `Bonus credit payout via ${refType}` : `Commission debited for booking ${refType}`;

        await prisma.walletTransaction.create({
            data: {
                id: uuid(),
                walletId: wallet.id,
                amount,
                type: txType,
                status: 'COMPLETED',
                description,
                referenceType: refType,
                createdAt: daysAgo(Math.floor(Math.random() * 10))
            }
        });

        // Update driver's wallet balance
        const balanceChange = txType === 'CREDIT' ? amount : -amount;
        const newBalance = Math.max(0, parseFloat((Number(wallet.balance) + balanceChange).toFixed(2)));

        await prisma.wallet.update({
            where: { id: wallet.id },
            data: { balance: newBalance }
        });

        console.log(`  ✅ Wallet Transaction created for Driver ${randomDriverId}: ${txType} ₹${amount} | Description: ${description}`);
    }

    console.log('\n📊 Seeding Complete!');
    await prisma.$disconnect();
}

main().catch((err) => {
    console.error('❌ Seeding failed with error:', err);
    process.exit(1);
});
