import pkg from '@prisma/client';
const { PrismaClient } = pkg;

const prisma = new PrismaClient();

const merchantId = "b31bbc1e-0066-41e5-9386-2ca837f02fb2";

const statuses = [
  'SCHEDULED',
  'SCHEDULED_CONFIRMED',
  'SEARCHING',
  'WAITING',
  'ACCEPTED',
  'ARRIVED'
];

const daysFromNow = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  // Add some random hours and minutes so they don't all have the exact same time
  d.setHours(d.getHours() + Math.floor(Math.random() * 8) - 4);
  d.setMinutes(d.getMinutes() + Math.floor(Math.random() * 60) - 30);
  return d;
};

async function main() {
  await prisma.$connect();
  console.log("Connected to Prisma database successfully.");

  console.log("🧹 Cleaning up old seeded test bookings...");
  await prisma.bookingStatusLog.deleteMany({
    where: {
      OR: [
        { bookingId: { startsWith: "BK_SCHED_SEED" } },
        { bookingId: { startsWith: "BK_SEED" } }
      ]
    }
  });
  await prisma.booking.deleteMany({
    where: {
      OR: [
        { bookingId: { startsWith: "BK_SCHED_SEED" } },
        { bookingId: { startsWith: "BK_SEED" } }
      ]
    }
  });

  const merchant = await prisma.merchant.findUnique({
    where: { merchantId }
  });

  if (!merchant) {
    console.error(`❌ Merchant with ID ${merchantId} not found in the database.`);
    process.exit(1);
  }

  console.log(`🔍 Seeding scheduled bookings for Merchant: ${merchant.name || 'SaaS Merchant'} (ID: ${merchantId})`);

  // Find or create global vehicle category
  let category = await prisma.vehicleCategory.findFirst({ where: { isActive: true } });
  if (!category) {
    console.log("Creating default vehicle category (CAR)...");
    category = await prisma.vehicleCategory.create({
      data: {
        name: "Standard Car",
        superType: "CAR",
        isActive: true,
        baseFare: 50.00,
        perKmFare: 12.00,
        perMinFare: 2.00
      }
    });
  }

  // Find a state if it exists
  const state = await prisma.state.findFirst();
  const stateId = state ? state.id : null;

  // Find or create a passenger for this merchant
  let passenger = await prisma.user.findFirst({
    where: { merchantId, userRole: "PASSENGER", isDeleted: false },
    include: { passengerProfile: true }
  });

  if (!passenger || !passenger.passengerProfile) {
    const rand = Math.floor(1000 + Math.random() * 9000);
    const uid = `dummy_rider_uid_${rand}`;
    console.log(`Creating dummy passenger for merchant: ${uid}`);
    passenger = await prisma.user.create({
      data: {
        uid,
        displayId: `RIDER_${rand}`,
        email: `rider_${rand}@example.com`,
        phoneNo: `+919999${rand}99`,
        userRole: "PASSENGER",
        fullName: `Dummy Rider ${rand}`,
        merchantId,
        passengerProfile: {
          create: {
            firstName: "Rider",
            lastName: `${rand}`,
            dateOfBirth: new Date("1998-05-15"),
            gender: "MALE",
            status: "ACTIVE",
            rideOtp: "1234",
            referralCode: `REF_RIDER_${rand}`
          }
        }
      },
      include: { passengerProfile: true }
    });
  } else {
    console.log(`✅ Using existing passenger: ${passenger.fullName} (${passenger.uid})`);
  }

  // Find or create a driver for this merchant
  let driver = await prisma.user.findFirst({
    where: { merchantId, userRole: "DRIVER", isDeleted: false },
    include: { driverProfile: true }
  });

  if (!driver || !driver.driverProfile) {
    const rand = Math.floor(1000 + Math.random() * 9000);
    const uid = `dummy_driver_uid_${rand}`;
    console.log(`Creating dummy driver for merchant: ${uid}`);

    // Check if there is a vehicle we can associate
    let vehicle = await prisma.vehicle.findFirst({
      where: { merchantId }
    });

    if (!vehicle) {
      console.log("Creating dummy vehicle...");
      vehicle = await prisma.vehicle.create({
        data: {
          vehicleId: `dummy_vehicle_${rand}`,
          vehiclePlateNo: `MP-09-AB-${rand}`,
          rcNo: `RC-${rand}`,
          merchantId,
          vehicleCategoryId: category.id
        }
      });
    }

    driver = await prisma.user.create({
      data: {
        uid,
        displayId: `DRIVER_${rand}`,
        email: `driver_${rand}@example.com`,
        phoneNo: `+918888${rand}88`,
        userRole: "DRIVER",
        fullName: `Dummy Driver ${rand}`,
        merchantId,
        driverProfile: {
          create: {
            firstName: "Driver",
            lastName: `${rand}`,
            profilePic: "https://example.com/driver.png",
            dateOfBirth: new Date("1992-08-20"),
            gender: "MALE",
            status: "ACTIVE",
            vehicleId: vehicle.vehicleId
          }
        }
      },
      include: { driverProfile: true }
    });
  } else {
    console.log(`✅ Using existing driver: ${driver.fullName} (${driver.uid})`);
  }

  // Seed 3 bookings for each status (6 statuses * 3 = 18 bookings total)
  let totalSeeded = 0;
  for (const status of statuses) {
    console.log(`  🚀 Seeding 3 scheduled bookings for status: ${status}...`);
    // Determine driver assignment based on status
    // SEARCHING, WAITING, SCHEDULED should NOT have driver assigned
    // SCHEDULED_CONFIRMED, ACCEPTED, ARRIVED should have driver assigned
    const hasDriver = ['SCHEDULED_CONFIRMED', 'ACCEPTED', 'ARRIVED'].includes(status);

    for (let i = 1; i <= 3; i++) {
      const randId = Math.floor(1000 + Math.random() * 9000);
      const bookingId = `BK_SCHED_SEED_${status}_${i}_${randId}`;
      const displayId = `SCH-${status.substring(0, 3)}-${i}-${randId}`;

      // Randomize price
      const fare = Math.floor(100 + Math.random() * 300);
      
      // Schedule time between yesterday (-1 day) and 5 days from now
      const scheduledAt = daysFromNow(i - 2); 

      const data = {
        bookingId,
        displayId,
        passengerId: passenger.uid,
        driverId: hasDriver ? driver.uid : null,
        status,
        bookingType: 'NORMAL',
        isScheduled: true,
        scheduledAt,
        vehicleCategoryId: category.id,
        merchantId,
        pickupLat: 22.7196 + (Math.random() - 0.5) * 0.05,
        pickupLong: 75.8577 + (Math.random() - 0.5) * 0.05,
        dropLat: 22.7196 + (Math.random() - 0.5) * 0.05,
        dropLong: 75.8577 + (Math.random() - 0.5) * 0.05,
        pickupAddress: `${i * 15} Main Road, Vijay Nagar`,
        dropAddress: `${i * 22} Cross Street, Rajwada`,
        stateId,
        paymentMethod: 'CASH',
        paymentStatus: 'PENDING',
        fare,
        finalFare: fare,
        subtotal: fare,
        createdAt: new Date(Date.now() - (7 - i) * 60 * 60 * 1000)
      };

      // Create the booking
      await prisma.booking.create({ data });

      // Seed status log for the booking
      await prisma.bookingStatusLog.create({
        data: {
          bookingId: bookingId,
          status: status,
          title: `Scheduled Ride ${status.replace('_', ' ')}`,
          description: `The ride status has transitioned to ${status.toLowerCase().replace('_', ' ')}.`,
          source: 'SYSTEM'
        }
      });

      totalSeeded++;
    }
  }

  console.log(`\n==================================================`);
  console.log(`🎉 Successfully seeded ${totalSeeded} scheduled bookings for Merchant ID: ${merchantId}`);
  console.log(`==================================================`);
}

main()
  .catch((error) => {
    console.error("❌ Error during seeding bookings:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
