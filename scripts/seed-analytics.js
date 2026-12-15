/**
 * Analytics Data Seed Script (Fixed)
 * ====================================
 * USAGE:
 *   node scripts/seed-analytics.js <MERCHANT_ID>
 *
 * Example:
 *   node scripts/seed-analytics.js a6fbf6da-7166-4659-8783-af96bb7a7baf
 */

import crypto from "crypto";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// ─── Config ──────────────────────────────────────────────────────────────────
const TOTAL_PASSENGERS = 20;
const TOTAL_DRIVERS    = 8;
const TOTAL_BOOKINGS   = 100;

const BOOKING_TYPES = ["NORMAL", "OUTSTATION", "AIRPORT", "RENTAL", "PARCEL"];

const BOOKING_STATUSES = [
  "COMPLETED", "COMPLETED", "COMPLETED", "COMPLETED", "COMPLETED",
  "CANCELED", "CANCELED",
  "ACCEPTED", "ONGOING",
  "SEARCHING",
];

// ─── Helpers ─────────────────────────────────────────────────────────────────
const uuid          = () => crypto.randomUUID();
const randomItem    = (arr) => arr[Math.floor(Math.random() * arr.length)];
const randomInt     = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const randomDecimal = (min, max) => parseFloat((Math.random() * (max - min) + min).toFixed(2));
const randomPhone   = () => `+91${randomInt(7000000000, 9999999999)}`;
const randomCode    = () => crypto.randomBytes(4).toString("hex").toUpperCase();

const randomDate = (daysAgo = 90) => {
  const now  = Date.now();
  const past = now - daysAgo * 24 * 60 * 60 * 1000;
  return new Date(past + Math.random() * (now - past));
};

const randomCompletedAt = (createdAt) => {
  const hours = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
  const d = new Date(createdAt);
  d.setHours(randomItem(hours), randomInt(0, 59), 0, 0);
  return d;
};

const GENDERS    = ["MALE", "FEMALE"];
const STATUSES   = ["ACTIVE"];
const DOB        = new Date("1995-06-15");

// ─── Main ────────────────────────────────────────────────────────────────────
async function seed() {
  const merchantId = process.argv[2];
  if (!merchantId) {
    console.error("❌ Merchant ID required. Usage: node scripts/seed-analytics.js <MERCHANT_ID>");
    process.exit(1);
  }

  const merchant = await prisma.merchant.findUnique({ where: { merchantId } });
  if (!merchant) {
    console.error(`❌ Merchant not found: ${merchantId}`);
    process.exit(1);
  }

  const mId = merchant.merchantId;
  console.log(`\n🚀 Seeding for Merchant: "${merchant.name || mId}" (${mId})\n`);

  // ── VehicleCategory ───────────────────────────────────────────────────────
  let vehicleCategory = await prisma.vehicleCategory.findFirst();
  if (!vehicleCategory) {
    vehicleCategory = await prisma.vehicleCategory.create({
      data: { id: uuid(), name: "Sedan", superType: "CAR", isActive: true },
    });
    console.log("✅ Created VehicleCategory: Sedan");
  } else {
    console.log(`✅ Using VehicleCategory: ${vehicleCategory.name}`);
  }

  // ── Passengers ───────────────────────────────────────────────────────────
  console.log(`\n📦 Creating ${TOTAL_PASSENGERS} passengers...`);
  const passengerIds = [];

  for (let i = 0; i < TOTAL_PASSENGERS; i++) {
    const uid         = uuid();
    const passengerId = uid; // PassengerProfile.passengerId == User.uid
    const createdAt   = randomDate(180);

    try {
      await prisma.$transaction(async (tx) => {
        await tx.user.create({
          data: {
            uid,
            fullName:  `Seed Passenger ${i + 1}`,
            email:     `seed.pass.${i + 1}.${uid.slice(0, 5)}@demo.dev`,
            phoneNo:   randomPhone(),
            userRole:  "PASSENGER",
            merchantId: mId,
            isDeleted: false,
            createdAt,
          },
        });

        await tx.passengerProfile.create({
          data: {
            passengerId,          // same as uid
            firstName:   `Passenger`,
            lastName:    `${i + 1}`,
            gender:      randomItem(GENDERS),
            status:      "ACTIVE",
            dateOfBirth: DOB,
            rideOtp:     String(randomInt(1000, 9999)),
            referralCode: `PASS${randomCode()}`,
            createdAt,
          },
        });
      }, {
        maxWait: 20000,
        timeout: 30000,
      });

      passengerIds.push(passengerId);
    } catch (e) {
      // Skip duplicates / constraint errors silently
    }
  }
  console.log(`   ✅ ${passengerIds.length} passengers created`);

  // ── Drivers ──────────────────────────────────────────────────────────────
  console.log(`\n📦 Creating ${TOTAL_DRIVERS} drivers...`);
  const driverIds = [];

  for (let i = 0; i < TOTAL_DRIVERS; i++) {
    const uid      = uuid();
    const driverId = uid; // DriverProfile.driverId == User.uid
    const createdAt = randomDate(120);

    try {
      await prisma.$transaction(async (tx) => {
        await tx.user.create({
          data: {
            uid,
            fullName:  `Seed Driver ${i + 1}`,
            email:     `seed.drv.${i + 1}.${uid.slice(0, 5)}@demo.dev`,
            phoneNo:   randomPhone(),
            userRole:  "DRIVER",
            merchantId: mId,
            isDeleted: false,
            createdAt,
          },
        });

        await tx.driverProfile.create({
          data: {
            driverId,             // same as uid
            firstName:   "Driver",
            lastName:    `${i + 1}`,
            profilePic:  "https://placehold.co/100x100.png",
            dateOfBirth: DOB,
            gender:      randomItem(GENDERS),
            status:      "ACTIVE",
            isOnline:    i < 3,   // first 3 online
            isAvailable: i < 3,
            createdAt,
          },
        });
      }, {
        maxWait: 20000,
        timeout: 30000,
      });

      driverIds.push(driverId);
    } catch (e) {
      // Skip duplicates / constraint errors silently
    }
  }
  console.log(`   ✅ ${driverIds.length} drivers created`);

  // ── Fallback: use existing if creation failed ─────────────────────────────
  if (passengerIds.length === 0) {
    const existing = await prisma.passengerProfile.findMany({
      where: { user: { merchantId: mId } },
      select: { passengerId: true },
      take: 20,
    });
    passengerIds.push(...existing.map((p) => p.passengerId));
    console.log(`   ℹ️  Using ${passengerIds.length} existing passengers`);
  }

  if (driverIds.length === 0) {
    const existing = await prisma.driverProfile.findMany({
      where: { user: { merchantId: mId } },
      select: { driverId: true },
      take: 8,
    });
    driverIds.push(...existing.map((d) => d.driverId));
    console.log(`   ℹ️  Using ${driverIds.length} existing drivers`);
  }

  if (passengerIds.length === 0 || driverIds.length === 0) {
    console.error("❌ Still no passengers or drivers found. Cannot seed bookings.");
    process.exit(1);
  }

  // ── Bookings ─────────────────────────────────────────────────────────────
  console.log(`\n📦 Creating ${TOTAL_BOOKINGS} bookings...`);
  let bookingCount = 0;
  const createdBookings = [];

  for (let i = 0; i < TOTAL_BOOKINGS; i++) {
    const bookingId   = uuid();
    const status      = randomItem(BOOKING_STATUSES);
    const bookingType = randomItem(BOOKING_TYPES);
    const passengerId = randomItem(passengerIds);
    const driverId    = status === "SEARCHING" ? null : randomItem(driverIds);
    const createdAt   = randomDate(60);
    const completedAt = status === "COMPLETED" ? randomCompletedAt(createdAt) : null;
    const cancelledAt = status === "CANCELED"  ? new Date(createdAt.getTime() + randomInt(60, 600) * 1000) : null;
    const fare        = randomDecimal(80, 600);
    const finalFare   = status === "COMPLETED" ? randomDecimal(fare, fare * 1.2) : null;
    const tipAmount   = status === "COMPLETED" && Math.random() > 0.7 ? randomDecimal(10, 50) : 0;
    const ratingByPassenger = status === "COMPLETED" ? randomItem([3, 4, 4, 5, 5, 5]) : null;
    const ratingByDriver    = status === "COMPLETED" ? randomItem([3, 4, 4, 5, 5, 5]) : null;

    try {
      await prisma.booking.create({
        data: {
          bookingId,
          displayId:       `ANLT-${i + 1}-${bookingId.slice(0, 4)}`,
          passengerId,
          driverId,
          status,
          bookingType,
          vehicleCategoryId: vehicleCategory.id,
          merchantId:         mId,
          pickupLat:          randomDecimal(18.0, 28.0),
          pickupLong:         randomDecimal(72.0, 85.0),
          dropLat:            randomDecimal(18.0, 28.0),
          dropLong:           randomDecimal(72.0, 85.0),
          fare,
          finalFare,
          subtotal:           finalFare,
          tipAmount,
          ratingByPassenger,
          ratingByDriver,
          paymentMethod:      randomItem(["CASH", "ONLINE"]),
          paymentStatus:      status === "COMPLETED" ? "PAID" : "PENDING",
          canceledBy:         status === "CANCELED"  ? randomItem(["PASSENGER", "DRIVER"]) : "NOT_CANCELED",
          cancellationReason: status === "CANCELED"  ? "User cancelled" : null,
          cancelledAt,
          createdAt,
          completedAt,
          acceptedAt: driverId ? new Date(createdAt.getTime() + randomInt(30, 120) * 1000) : null,
          startedAt:  (status === "COMPLETED" || status === "ONGOING")
            ? new Date(createdAt.getTime() + randomInt(120, 300) * 1000)
            : null,
          actualDistance:    status === "COMPLETED" ? randomDecimal(2, 35) : null,
          estimatedDistance: randomDecimal(2, 35),
        },
      });

      createdBookings.push({ bookingId, driverId, status });
      bookingCount++;
    } catch (e) {
      // Skip constraint violations
    }
  }
  console.log(`   ✅ ${bookingCount} bookings created`);

  // ── BookingRequests ───────────────────────────────────────────────────────
  console.log(`\n📦 Creating BookingRequests for driver acceptance rate...`);
  let requestCount = 0;

  for (const { bookingId, driverId, status } of createdBookings) {
    if (!driverId) continue;

    try {
      await prisma.bookingRequest.create({
        data: {
          bookingId,
          driverId,
          status: ["COMPLETED", "ONGOING", "ACCEPTED"].includes(status) ? "ACCEPTED" : "SENT",
          createdAt: randomDate(60),
        },
      });
      requestCount++;
    } catch (e) {}

    // 1-2 rejected requests from other drivers (broadcast simulation)
    const others = driverIds.filter((d) => d !== driverId);
    const rejectCount = randomInt(1, Math.min(2, others.length));
    for (let j = 0; j < rejectCount; j++) {
      try {
        await prisma.bookingRequest.create({
          data: {
            bookingId,
            driverId: others[j],
            status: "DECLINED",
            createdAt: randomDate(60),
          },
        });
        requestCount++;
      } catch (e) {}
    }
  }
  console.log(`   ✅ ${requestCount} booking requests created`);

  // ─── Done ─────────────────────────────────────────────────────────────────
  console.log(`
╔══════════════════════════════════════════════════════╗
║            Analytics Seed Complete ✅                ║
╠══════════════════════════════════════════════════════╣
║  Merchant   : ${mId.slice(0, 36).padEnd(36)} ║
║  Passengers : ${String(passengerIds.length).padEnd(36)} ║
║  Drivers    : ${String(driverIds.length).padEnd(36)} ║
║  Bookings   : ${String(bookingCount).padEnd(36)} ║
║  Requests   : ${String(requestCount).padEnd(36)} ║
╚══════════════════════════════════════════════════════╝

Test these APIs now:
  GET /v1/merchant/analytics/rides
  GET /v1/merchant/analytics/demand
  GET /v1/merchant/analytics/time
  GET /v1/merchant/analytics/days
  GET /v1/merchant/analytics/users
  GET /v1/merchant/analytics/drivers
  GET /v1/merchant/analytics/export
`);

  await prisma.$disconnect();
}

seed().catch(async (e) => {
  console.error("❌ Seed failed:", e.message);
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
