import prisma from '../src/api/v1/config/db.js';
import {
    markDriverBookingStopArrivedHelper,
} from '../src/api/v1/helper/driver/booking/bookingLifecycle.helper.js';

async function runTest() {
    console.log('=== TEST REACH & COMPLETE SINGLE API FOR STOPS ===');

    // 1. Find a driver and a passenger
    const driver = await prisma.driverProfile.findFirst({
        include: { user: true },
    });
    const passenger = await prisma.passengerProfile.findFirst({
        include: { user: true },
    });
    const vehicleCategory = await prisma.vehicleCategory.findFirst({
        where: { isActive: true },
        select: { id: true }
    });

    console.log('Driver found:', driver?.driverId);
    console.log('Passenger found:', passenger?.passengerId);

    if (!driver || !passenger) {
        console.log('Driver or Passenger not found');
        return;
    }

    const passengerId = passenger.passengerId;
    const testBookingId = `BK_TEST_STOP_${Date.now()}`;

    console.log(`Using driver: ${driver.fullName} (${driver.driverId}), passenger: ${passenger.fullName}`);

    // 2. Create in-progress booking with 2 stops
    const booking = await prisma.booking.create({
        data: {
            bookingId: testBookingId,
            displayId: `RS-TST-${Math.floor(1000 + Math.random() * 9000)}`,
            driverId: driver.driverId,
            passengerId: passengerId,
            vehicleCategoryId: vehicleCategory?.id,
            bookingType: 'DAILY',
            status: 'IN_PROGRESS',
            pickupAddress: 'Pickup Point A',
            pickupLat: 22.7196,
            pickupLong: 75.8577,
            dropAddress: 'Final Destination Z',
            dropLat: 22.7533,
            dropLong: 75.8937,
            paymentMethod: 'CASH',
            fare: 200,
            subtotal: 200,
            finalFare: 200,
            stops: {
                create: [
                    {
                        stopOrder: 1,
                        address: 'Intermediate Stop 1',
                        latitude: 22.7244,
                        longitude: 75.8839,
                        status: 'PENDING',
                    },
                    {
                        stopOrder: 2,
                        address: 'Intermediate Stop 2',
                        latitude: 22.7350,
                        longitude: 75.8890,
                        status: 'PENDING',
                    },
                ],
            },
        },
        include: { stops: true },
    });

    console.log(`Created test booking ${testBookingId} with ${booking.stops.length} stops.`);

    try {
        // 3. Driver reaches Stop 1
        console.log('\n--- Step 1: Driver calls Reach API for Stop 1 ---');
        const res1 = await markDriverBookingStopArrivedHelper(testBookingId, driver.driverId, 1);
        console.log('Result 1 status:', res1.status);
        console.log('Result 1 message:', res1.message);
        console.log('Result 1 stop status:', res1.data?.status);
        console.log('Result 1 nextLeg:', JSON.stringify(res1.data?.nextLeg, null, 2));
        console.log('Result 1 allowedActions:', JSON.stringify(res1.data?.booking?.allowedActions));

        if (res1.data?.status !== 'COMPLETED') {
            throw new Error(`Expected stop status to be COMPLETED, got ${res1.data?.status}`);
        }
        if (res1.data?.nextLeg?.type !== 'STOP' || res1.data?.nextLeg?.stopOrder !== 2) {
            throw new Error(`Expected nextLeg to be STOP 2, got ${JSON.stringify(res1.data?.nextLeg)}`);
        }
        if (!res1.data?.booking?.allowedActions?.includes('ARRIVE_STOP')) {
            throw new Error(`Expected allowedActions to include ARRIVE_STOP for stop 2`);
        }

        // 4. Driver reaches Stop 2 (last intermediate stop)
        console.log('\n--- Step 2: Driver calls Reach API for Stop 2 ---');
        const res2 = await markDriverBookingStopArrivedHelper(testBookingId, driver.driverId, 2);
        console.log('Result 2 status:', res2.status);
        console.log('Result 2 message:', res2.message);
        console.log('Result 2 stop status:', res2.data?.status);
        console.log('Result 2 nextLeg:', JSON.stringify(res2.data?.nextLeg, null, 2));
        console.log('Result 2 allowedActions:', JSON.stringify(res2.data?.booking?.allowedActions));

        if (res2.data?.status !== 'COMPLETED') {
            throw new Error(`Expected stop status to be COMPLETED, got ${res2.data?.status}`);
        }
        if (res2.data?.nextLeg?.type !== 'DROP') {
            throw new Error(`Expected nextLeg to be DROP, got ${JSON.stringify(res2.data?.nextLeg)}`);
        }
        if (!res2.data?.booking?.allowedActions?.includes('COMPLETE')) {
            throw new Error(`Expected allowedActions to include COMPLETE for final ride completion`);
        }

        console.log('\n>>> All Stop Reach & Complete Tests PASSED Successfully! <<<');
    } finally {
        // Cleanup
        await prisma.bookingStop.deleteMany({ where: { bookingId: testBookingId } });
        await prisma.bookingStatusLog.deleteMany({ where: { bookingId: testBookingId } });
        await prisma.booking.delete({ where: { bookingId: testBookingId } });
        console.log(`Cleaned up test booking ${testBookingId}`);
    }
}

runTest()
    .catch((err) => {
        console.error('Test failed:', err);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
