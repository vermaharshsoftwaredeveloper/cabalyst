import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

const MERCHANT_ID = '297c95a0-9fe7-4816-ab96-a028ced32b99';

async function seed() {
    try {
        console.log(`Starting cash collection seed for merchant: ${MERCHANT_ID}`);

        // 1. Get drivers belonging to this merchant
        const drivers = await prisma.driverProfile.findMany({
            where: {
                user: {
                    merchantId: MERCHANT_ID
                }
            },
            take: 3
        });

        if (drivers.length === 0) {
            console.log("No drivers found for this merchant. Please create some drivers first.");
            return;
        }

        // Get or create a vehicle category to map to bookings
        let vcat = await prisma.vehicleCategory.findFirst();
        if (!vcat) {
            vcat = await prisma.vehicleCategory.create({
                data: {
                    id: 'vcat-default',
                    name: 'Standard Sedan',
                    description: 'Default category',
                    baseFare: 50.00,
                    perKmFare: 12.00,
                    perMinFare: 2.00,
                    capacity: 4
                }
            });
        }

        console.log(`Found ${drivers.length} drivers. Setting isMerchantOwned = true and seeding bookings/collections...`);

        for (let i = 0; i < drivers.length; i++) {
            const driver = drivers[i];
            
            // Update to owned driver
            await prisma.driverProfile.update({
                where: { driverId: driver.driverId },
                data: { isMerchantOwned: true }
            });

            // Clean up existing bookings & collections for clean seed
            await prisma.booking.deleteMany({
                where: { driverId: driver.driverId, paymentMethod: 'CASH' }
            });
            await prisma.merchantCashCollection.deleteMany({
                where: { driverId: driver.driverId, merchantId: MERCHANT_ID }
            });

            // Create completed CASH bookings
            const baseFare = 800 + (i * 200);
            for (let j = 1; j <= 5; j++) {
                await prisma.booking.create({
                    data: {
                        bookingId: `BK-SEED-${driver.driverId}-${j}`,
                        driverId: driver.driverId,
                        merchantId: MERCHANT_ID,
                        status: 'COMPLETED',
                        paymentMethod: 'CASH',
                        fare: baseFare,
                        bookingType: 'NORMAL',
                        pickupLat: 12.9716,
                        pickupLong: 77.5946,
                        vehicleCategoryId: vcat.id
                    }
                });
            }

            // Record some cash collections
            const submittedAmount = 1500 + (i * 500);
            const today = new Date();
            const yyyy = today.getFullYear();
            const mm = String(today.getMonth() + 1).padStart(2, '0');
            const dd = String(today.getDate()).padStart(2, '0');

            await prisma.merchantCashCollection.create({
                data: {
                    merchantId: MERCHANT_ID,
                    driverId: driver.driverId,
                    amount: submittedAmount,
                    collectionDate: new Date(),
                    paymentMode: 'BANK_DEPOSIT',
                    receiptNumber: `RC-${yyyy}${mm}${dd}-00000${i + 1}`,
                    notes: `Seed cash collection submission`,
                    status: 'VERIFIED'
                }
            });

            console.log(`Seeded driver ${driver.driverId}:`);
            console.log(` - Total Cash Rides Collected: ${baseFare * 5}`);
            console.log(` - Total Submitted: ${submittedAmount}`);
            console.log(` - Remaining Pending: ${((baseFare * 5) - submittedAmount)}`);
        }

        console.log("Seeding completed successfully!");
    } catch (e) {
        console.error("Seeding failed:", e);
    } finally {
        await prisma.$disconnect();
    }
}

seed();
