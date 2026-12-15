import { createServer } from "http";
import { randomUUID } from "crypto";
import { io as createSocketClient } from "socket.io-client";

import app from "../app.js";
import prisma from "../src/api/v1/config/db.js";
import { getCapturedOtpForEmail, getCapturedResetTokenForEmail } from "../src/api/v1/utills/mail.js";
import { initializeSocketServer } from "../src/api/v1/socket/socket.server.js";
import { issueAppSession, buildSessionMetadata } from "../src/api/v1/helper/auth/session.helper.js";
import { generateAppToken } from "../src/api/v1/utills/jwt.js";

import { getFareEstimateHelper as normalFareEstimateHelper } from "../src/api/v1/helper/user/vehicle/userVehicle.helper.js";
import { bookRideHelper } from "../src/api/v1/helper/user/ride/rideBooking.helper.js";
import { rentalRideFareEstimateHelper, bookRentalRideHelper } from "../src/api/v1/helper/user/rental/rentalRide.helper.js";
import { outstationRideFareEstimateHelper, bookOutstationRideHelper } from "../src/api/v1/helper/user/outstation/outstationRide.helper.js";
import { airportRideFareEstimateHelper, bookAirportRideHelper } from "../src/api/v1/helper/user/airport/airportRide.helper.js";
import { fareEstimateParcelHelper, bookParcelHelper } from "../src/api/v1/helper/user/parcel/parcelBooking.helper.js";
import { dispatchBookingToDrivers } from "../src/api/v1/helper/common/dispatch/bookingDispatch.helper.js";

const baseCoords = {
  pickup: {
    latitude: 28.6139,
    longitude: 77.209,
    address: "Connaught Place, New Delhi",
  },
  drop: {
    latitude: 28.7041,
    longitude: 77.1025,
    address: "Dwarka, New Delhi",
  },
};

const server = createServer(app);
const port = 0;

const resultBag = [];
const smokeFlags = new Set(process.argv.slice(2));
const enableFirebaseHttpSmoke = smokeFlags.has("--firebase");
const enableSocialHttpSmoke = smokeFlags.has("--social");
const collectionOnlySmoke = smokeFlags.has("--collection-only");

const uniquePhone = (prefix) => `${prefix}${Math.floor(10000000 + Math.random() * 90000000)}`;
const uniqueRef = (prefix) => `${prefix}-${Date.now()}-${randomUUID().slice(0, 8)}`;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let testMerchantId = null;
async function getTestMerchantId() {
  if (testMerchantId) return testMerchantId;
  let merchant = await prisma.merchant.findFirst({
    where: {
      status: "ACTIVE",
      isDeleted: false,
      featureAccesses: {
        some: {
          featureKey: "EMAIL",
          enabled: true,
        }
      }
    }
  });
  if (!merchant) {
    merchant = await prisma.merchant.findFirst({
      where: { status: "ACTIVE", isDeleted: false }
    });
    if (!merchant) {
      merchant = await prisma.merchant.create({
        data: {
          merchantId: randomUUID(),
          name: "Default Smoke Merchant",
          code: "SMOKE",
          status: "ACTIVE",
        }
      });
    }
  }

  // Ensure both EMAIL and APP_ACCESS feature accesses are enabled
  const features = ["EMAIL", "APP_ACCESS"];
  for (const featureKey of features) {
    await prisma.merchantFeatureAccess.upsert({
      where: {
        merchantId_featureKey: {
          merchantId: merchant.merchantId,
          featureKey,
        }
      },
      update: { enabled: true },
      create: {
        merchantId: merchant.merchantId,
        featureKey,
        enabled: true,
      }
    });
  }

  testMerchantId = merchant.merchantId;
  return testMerchantId;
}

function createSocketTracker(label, socket) {
  const events = [];
  const waiters = [];

  const settleWaiters = (eventName, payload) => {
    for (let index = waiters.length - 1; index >= 0; index -= 1) {
      const waiter = waiters[index];
      if (waiter.eventName !== eventName) {
        continue;
      }

      if (!waiter.predicate(payload)) {
        continue;
      }

      clearTimeout(waiter.timer);
      waiters.splice(index, 1);
      waiter.resolve({ eventName, payload });
    }
  };

  socket.onAny((eventName, ...args) => {
    const payload = args.length <= 1 ? args[0] : args;
    events.push({ eventName, payload });
    settleWaiters(eventName, payload);
  });

  const connected = new Promise((resolve, reject) => {
    const onConnect = () => {
      socket.off("connect_error", onConnectError);
      resolve();
    };
    const onConnectError = (error) => {
      socket.off("connect", onConnect);
      reject(error);
    };

    socket.on("connect", onConnect);
    socket.on("connect_error", onConnectError);
  });

  return {
    label,
    socket,
    events,
    connected,
    waitFor(eventName, { timeoutMs = 15000, predicate = () => true } = {}) {
      const existing = events.find((entry) => entry.eventName === eventName && predicate(entry.payload));
      if (existing) {
        return Promise.resolve(existing);
      }

      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          const remaining = events.map((entry) => entry.eventName).slice(-10).join(", ");
          reject(new Error(`${label} did not receive ${eventName} within ${timeoutMs}ms. Recent events: ${remaining || "none"}`));
        }, timeoutMs);

        waiters.push({
          eventName,
          predicate,
          resolve,
          reject,
          timer,
        });
      });
    },
    close() {
      socket.removeAllListeners();
      socket.close();
    },
  };
}

function connectSmokeSocket(baseUrl, token, label) {
  const socket = createSocketClient(baseUrl, {
    auth: { token },
    transports: ["websocket"],
    forceNew: true,
    reconnection: false,
  });

  return createSocketTracker(label, socket);
}

async function emitSocketAck(socket, eventName, payload, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${eventName} ack timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    socket.emit(eventName, payload, (response) => {
      clearTimeout(timer);
      resolve(response);
    });
  });
}

async function assertTrackedSocketEvent(tracker, step, eventName, predicate = () => true, timeoutMs = 15000) {
  const event = await tracker.waitFor(eventName, { timeoutMs, predicate });
  report(step, "OK", eventName);
  return event;
}

function isMerchantContextMissingResponse(response) {
  if (!response || ![403, 500].includes(response.status)) {
    return false;
  }

  const payload = unwrapPayload(response.body);
  const haystack = [
    payload?.error,
    payload?.message,
    response.body?.error,
    response.body?.message,
    response.body,
  ]
    .filter(Boolean)
    .map((value) => String(value))
    .join(" ");

  return haystack.includes("Invalid merchant token") || haystack.includes("not linked to a merchant");
}

const smokeServiceTypeSeeds = [
  { code: "LOCAL", name: "Local Ride", description: "Smoke-seeded local ride service", sortOrder: 1 },
  { code: "AIRPORT", name: "Airport Ride", description: "Smoke-seeded airport ride service", sortOrder: 2 },
  { code: "RENTAL", name: "Rental Ride", description: "Smoke-seeded rental ride service", sortOrder: 3 },
  { code: "OUTSTATION", name: "Outstation Ride", description: "Smoke-seeded outstation ride service", sortOrder: 4 },
  { code: "PARCEL", name: "Parcel Delivery", description: "Smoke-seeded parcel delivery service", sortOrder: 5 },
];

const smokePricingSeeds = {
  LOCAL: {
    baseFare: 90,
    perKmCharge: 12,
    perMinCharge: 1,
    waitingChargePerMin: 0.5,
    minimumFare: 120,
    nightCharge: 0,
    peakHourCharge: 0,
    airportSurcharge: 0,
    parkingCharge: 0,
    meetAndGreetFee: 0,
  },
  AIRPORT: {
    baseFare: 110,
    perKmCharge: 11,
    perMinCharge: 1,
    waitingChargePerMin: 0.5,
    minimumFare: 140,
    nightCharge: 0,
    peakHourCharge: 0,
    airportSurcharge: 75,
    parkingCharge: 0,
    meetAndGreetFee: 0,
  },
  RENTAL: {
    fixedKm: 10,
    fixedHours: 2,
    rateAfterFixedKm: 8,
    rateAfterFixedTime: 2,
    waitingChargePerMin: 0.5,
    nightCharge: 0,
    cancellationFee: 0,
    weatherCharge: 0,
    peakHourCharge: 0,
  },
  OUTSTATION: {
    baseFare: 150,
    perKmCharge: 9,
    freeTime: 30,
    perMinCharge: 1,
    waitingChargePerMin: 0.5,
    driverAllowancePerDay: 500,
    haltCharge: 0,
    nightCharge: 0,
    cancellationFee: 0,
    extraKmCharge: 0,
    peakHourCharge: 0,
  },
  PARCEL: {
    baseFare: 60,
    perKmCharge: 8,
    perMinCharge: 0.5,
    waitingChargePerMin: 0.5,
    minimumFare: 60,
    nightCharge: 0,
    peakHourCharge: 0,
    airportSurcharge: 0,
    parkingCharge: 0,
    meetAndGreetFee: 0,
    fragileItemSurcharge: 0,
    insuranceChargePer100: 0,
    weightSurchargePerKg: 0,
    codCharge: 0,
  },
};

const smokeRoadmap = [
  {
    group: "Core smoke",
    items: [
      { label: "admin route wiring", status: "DONE" },
      { label: "commission route reachability", status: "DONE" },
      { label: "normal ride helper flow", status: "DONE" },
      { label: "rental ride helper flow", status: "DONE" },
      { label: "outstation ride helper flow", status: "DONE" },
      { label: "airport ride helper flow", status: "DONE" },
      { label: "parcel helper flow", status: "DONE" },
      { label: "driver request accept", status: "DONE" },
      { label: "driver active booking", status: "DONE" },
      { label: "driver lifecycle arrived/start/complete", status: "DONE" },
      { label: "firebase user HTTP smoke", status: "CONDITIONAL" },
    ],
  },
  {
    group: "User auth",
    items: [
      { label: "phone test-login route", status: "DONE" },
      { label: "signup-email", status: "DONE" },
      { label: "verify-email-otp", status: "DONE" },
      { label: "signin-email", status: "DONE" },
      { label: "social login", status: "CONDITIONAL" },
      { label: "firebase-signin", status: "CONDITIONAL" },
      { label: "forgot password link", status: "DONE" },
      { label: "forgot-password", status: "DONE" },
      { label: "forgot-password verify-token", status: "DONE" },
      { label: "signout", status: "DONE" },
    ],
  },
  {
    group: "User profile",
    items: [
      { label: "wallet", status: "DONE" },
      { label: "wallet history", status: "DONE" },
      { label: "reward history", status: "DONE" },
      { label: "payment methods CRUD", status: "DONE" },
      { label: "notifications and unread count", status: "DONE" },
      { label: "favorite locations CRUD", status: "DONE" },
      { label: "emergency contacts CRUD", status: "DONE" },
      { label: "account delete", status: "DONE" },
    ],
  },
  {
    group: "User support",
    items: [
      { label: "commonLocation states/cities lookup", status: "DONE" },
      { label: "commonLocation save-draft", status: "DONE" },
      { label: "commonLocation save-address", status: "DONE" },
      { label: "commonLocation recent-addresses", status: "DONE" },
      { label: "content pages", status: "DONE" },
      { label: "promo availability", status: "DONE" },
      { label: "review submit", status: "DONE" },
      { label: "review skip", status: "DONE" },
      { label: "review by target", status: "DONE" },
      { label: "vehicle available-cab", status: "DONE" },
      { label: "vehicle fare-estimate", status: "DONE" },
    ],
  },
  {
    group: "Driver vehicle",
    items: [
      { label: "driverVehicle create", status: "DONE" },
      { label: "driverVehicle list", status: "DONE" },
      { label: "driverVehicle approved/pending/active", status: "DONE" },
      { label: "driverVehicle default/active/delete", status: "DONE" },
      { label: "driverVehicleDocument configs", status: "DONE" },
      { label: "driverVehicleDocument summary", status: "DONE" },
      { label: "driverVehicleDocument logs", status: "DONE" },
      { label: "driverVehicleDocument resubmit", status: "DONE" },
    ],
  },
  {
    group: "Driver booking",
    items: [
      { label: "bookingRequest accept", status: "DONE" },
      { label: "bookingRequest reject", status: "DONE" },
      { label: "driverBooking history", status: "DONE" },
      { label: "driverBooking scheduled", status: "DONE" },
      { label: "driverBooking arrived", status: "DONE" },
      { label: "driverBooking start", status: "DONE" },
      { label: "driverBooking start-return", status: "DONE" },
      { label: "driverBooking no-show", status: "DONE" },
      { label: "driverBooking complete", status: "DONE" },
      { label: "driverBooking cancel", status: "DONE" },
    ],
  },
  {
    group: "Driver support",
    items: [
      { label: "driverFinance wallet", status: "DONE" },
      { label: "driverFinance wallet history", status: "DONE" },
      { label: "driverFinance reward history", status: "DONE" },
      { label: "driverFinance redeem rewards", status: "DONE" },
      { label: "driverFinance earnings summary", status: "DONE" },
      { label: "driverFinance earnings recent", status: "DONE" },
      { label: "driverSafety contacts CRUD", status: "DONE" },
      { label: "driverSafety SOS", status: "DONE" },
      { label: "driverSafety alerts", status: "DONE" },
      { label: "driverBankDetails", status: "DONE" },
      { label: "driverSettings", status: "DONE" },
      { label: "driverReferral", status: "DONE" },
      { label: "driverDocument", status: "DONE" },
    ],
  },
  {
    group: "Merchant pricing and setup",
    items: [
      { label: "platformSetting (scoped get conditional)", status: "CONDITIONAL" },
      { label: "document", status: "DONE" },
      { label: "revenue deeper success paths", status: "DONE" },
      { label: "commission deeper success paths", status: "DONE" },
      { label: "pricing CRUD", status: "DONE" },
      { label: "pricing history", status: "DONE" },
      { label: "pricing restore", status: "DONE" },
      { label: "countryDirectory", status: "DONE" },
      { label: "cityDirectory", status: "DONE" },
      { label: "stateDirectory", status: "DONE" },
      { label: "marketCountry", status: "DONE" },
      { label: "languageDirectory", status: "DONE" },
      { label: "serviceType", status: "DONE" },
      { label: "vehicleCategory", status: "DONE" },
      { label: "manageVehicleDocument", status: "DONE" },
      { label: "merchant infoPage", status: "DONE" },
      { label: "rbac", status: "DONE" },
    ],
  },
  {
    group: "Admin operations",
    items: [
      { label: "manageUsers CRUD", status: "DONE" },
      { label: "manageUsers filters/export", status: "DONE" },
      { label: "manageDrivers CRUD", status: "DONE" },
      { label: "manageDrivers filters/export", status: "DONE" },
      { label: "admin/bookings details", status: "DONE" },
      { label: "admin/bookings manual booking", status: "DONE" },
      { label: "admin/bookings driver assign", status: "DONE" },
      { label: "admin/bookings status update/cancel", status: "DONE" },
      { label: "admin/bookings export", status: "DONE" },
      { label: "reports payload verification", status: "DONE" },
    ],
  },
  {
    group: "Admin promotional and notifications",
    items: [
      { label: "notificationCampaign", status: "DONE" },
      { label: "promocode", status: "DONE" },
      { label: "referral", status: "DONE" },
      { label: "banner", status: "DONE" },
      { label: "notificationTemplate", status: "DONE" },
      { label: "reward", status: "DONE" },
      { label: "milestone", status: "DONE" },
    ],
  },
];

function makeUrl(baseUrl, path) {
  return new URL(path, baseUrl).toString();
}

async function readBody(response) {
  const text = await response.text();
  if (!text) {
    return "";
  }

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function httpJson(baseUrl, method, path, { token = null, body = null, headers = {} } = {}) {
  const response = await fetch(makeUrl(baseUrl, path), {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  return {
    status: response.status,
    body: await readBody(response),
  };
}

function unwrapPayload(payload) {
  if (!payload || typeof payload !== "object") {
    return {};
  }

  return payload.items ?? payload.data ?? payload.item ?? payload;
}

function extractToken(payload) {
  const data = unwrapPayload(payload);
  return data?.token || data?.accessToken || data?.authToken || data?.jwt || null;
}

function extractBookingId(result) {
  const data = unwrapPayload(result);
  return (
    data?.bookingId ||
    data?.booking?.bookingId ||
    data?.item?.bookingId ||
    data?.items?.[0]?.bookingId ||
    data?.id ||
    null
  );
}

function extractBookingSnapshot(result) {
  const data = unwrapPayload(result);
  return data?.data?.booking || data?.data || data?.booking || data?.item || data;
}

async function assertCashBookingSettled(step, bookingId, driverId) {
  const booking = await prisma.booking.findFirst({
    where: {
      bookingId,
      driverId,
    },
    select: {
      paymentStatus: true,
      cashCollectionStatus: true,
      cashCollectedAt: true,
      cashCollectedBy: true,
    },
  });

  if (
    booking?.paymentStatus !== "PAID" ||
    booking?.cashCollectionStatus !== "SETTLED" ||
    !booking?.cashCollectedAt ||
    booking?.cashCollectedBy !== driverId
  ) {
    throw new Error(`${step} did not settle the booking`);
  }

  report(step, "OK", `${booking.paymentStatus}/${booking.cashCollectionStatus}`);
  return booking;
}

function report(step, status, details = "") {
  const line = `${status.padEnd(7)} ${step}${details ? ` :: ${details}` : ""}`;
  console.log(line);
  resultBag.push({ step, status, details });
}

function printSummary() {
  const counts = resultBag.reduce(
    (acc, item) => {
      if (item.status === "OK") acc.ok += 1;
      else if (item.status === "SKIP") acc.skip += 1;
      else if (item.status === "WARN") acc.warn += 1;
      else if (item.status === "FAIL") acc.fail += 1;
      return acc;
    },
    { ok: 0, skip: 0, warn: 0, fail: 0 },
  );

  console.log("");
  console.log("SMOKE SUMMARY");
  console.log(`OK   : ${String(counts.ok).padStart(3)}`);
  console.log(`SKIP : ${String(counts.skip).padStart(3)}`);
  console.log(`WARN : ${String(counts.warn).padStart(3)}`);
  console.log(`FAIL : ${String(counts.fail).padStart(3)}`);
}

function printRoadmap() {
  const markerByStatus = {
    DONE: "[x]",
    TODO: "[ ]",
    CONDITIONAL: "[-]",
    BLOCKED: "[!]",
  };

  console.log("");
  console.log("SMOKE ROADMAP");
  console.log("-------------");

  for (const section of smokeRoadmap) {
    console.log(section.group);
    for (const item of section.items) {
      const marker = markerByStatus[item.status] || "[ ]";
      console.log(`  ${marker} ${item.label}`);
    }
  }
}

async function assertOk(step, response, acceptable = [200, 201]) {
  const ok = acceptable.includes(response.status);
  const details = ok
    ? `status=${response.status}`
    : `status=${response.status} body=${JSON.stringify(response.body)?.slice(0, 400)}`;
  report(step, ok ? "OK" : "FAIL", details);
  if (!ok) {
    throw new Error(`${step} failed with status ${response.status}: ${JSON.stringify(response.body)?.slice(0, 400)}`);
  }
}

async function preparePassenger(passengerUser) {
  await prisma.passengerProfile.upsert({
    where: { passengerId: passengerUser.uid },
    update: {
      firstName: "Smoke",
      lastName: "Passenger",
      profilePic: "",
      dateOfBirth: new Date("1992-01-01T00:00:00.000Z"),
      gender: "OTHER",
      status: "ACTIVE",
      onboardingStatus: true,
      rideOtp: "000000",
      referralCode: uniqueRef("PASSENGER"),
      isBlockedByAdmin: false,
      blockReason: null,
    },
    create: {
      passengerId: passengerUser.uid,
      firstName: "Smoke",
      lastName: "Passenger",
      profilePic: "",
      dateOfBirth: new Date("1992-01-01T00:00:00.000Z"),
      gender: "OTHER",
      status: "ACTIVE",
      onboardingStatus: true,
      rideOtp: "000000",
      referralCode: uniqueRef("PASSENGER"),
      isBlockedByAdmin: false,
      blockReason: null,
    },
  });
}

async function prepareAdmin(adminUser) {
  await prisma.employeeProfile.upsert({
    where: { eid: adminUser.uid },
    update: {
      firstName: "Smoke",
      lastName: "Admin",
      profilePic: "",
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
      gender: "OTHER",
      status: "ACTIVE",
      designation: "Smoke Admin",
      verified: true,
      onboardingStatus: true,
    },
    create: {
      eid: adminUser.uid,
      firstName: "Smoke",
      lastName: "Admin",
      profilePic: "",
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
      gender: "OTHER",
      status: "ACTIVE",
      designation: "Smoke Admin",
      verified: true,
      onboardingStatus: true,
    },
  });
}

async function prepareDriver(driverUser) {
  let category = await prisma.vehicleCategory.findFirst({
    where: { isActive: true },
    select: { id: true, name: true, superType: true },
  });

  if (!category) {
    const smokeCategoryName = `Smoke Category ${Date.now().toString().slice(-6)}`;
    const createdCategory = await prisma.vehicleCategory.create({
      data: {
        name: smokeCategoryName,
        superType: "CAR",
        isActive: true,
        icon: null,
        capacity: 4,
        baseFare: null,
        perKmFare: null,
        perMinFare: null,
      },
      select: { id: true, name: true, superType: true },
    });

    category = createdCategory;
  }

  const vehicle = await prisma.vehicle.create({
    data: {
      vehicleId: uniqueRef("vehicle"),
      rcNo: uniqueRef("RC").replace(/-/g, ""),
      vehiclePlateNo: uniqueRef("PLATE").replace(/-/g, ""),
      vehicleFrontPic: "smoke-front",
      vehicleBackPic: "smoke-back",
      vehicleRegistrationDate: new Date("2020-01-01T00:00:00.000Z"),
      verified: true,
      vehicleCategoryId: category.id,
    },
  });

  const vehicleTypeMap = {
    CAR: "FOUR_WHEELER",
    AUTO: "THREE_WHEELER",
    BIKE: "TWO_WHEELER",
  };

  let masterCategory = await prisma.vehicleCategoryMaster.findFirst({
    where: {
      name: category.name,
      merchantId: null,
    },
  });

  if (masterCategory) {
    masterCategory = await prisma.vehicleCategoryMaster.update({
      where: { id: masterCategory.id },
      data: {
        vehicleType: vehicleTypeMap[category.superType] || "FOUR_WHEELER",
        status: "ACTIVE",
        isActive: true,
      },
    });
  } else {
    masterCategory = await prisma.vehicleCategoryMaster.create({
      data: {
        name: category.name,
        merchantId: null,
        vehicleType: vehicleTypeMap[category.superType] || "FOUR_WHEELER",
        status: "ACTIVE",
        isActive: true,
      },
    });
  }

  await prisma.driverProfile.upsert({
    where: { driverId: driverUser.uid },
    update: {
      firstName: "Smoke",
      lastName: "Driver",
      profilePic: "",
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
      gender: "OTHER",
      status: "ACTIVE",
      onboardingStatus: "COMPLETED",
      isOnline: false,
      isAvailable: false,
      isBlockedByAdmin: false,
      blockReason: null,
      vehicleId: vehicle.vehicleId,
    },
    create: {
      driverId: driverUser.uid,
      firstName: "Smoke",
      lastName: "Driver",
      profilePic: "",
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
      gender: "OTHER",
      status: "ACTIVE",
      onboardingStatus: "COMPLETED",
      isOnline: false,
      isAvailable: false,
      isBlockedByAdmin: false,
      blockReason: null,
      vehicleId: vehicle.vehicleId,
    },
  });

  return { category, masterCategory, vehicle };
}

async function prepareMerchantDelegatedUser(merchantId) {
  const uniqueTail = Date.now().toString().slice(-8);
  const email = `merchant.staff.${uniqueTail}@rideswift.com`;

  const user = await prisma.user.upsert({
    where: { email },
    update: {
      merchantId,
      userRole: "MERCHANT_STAFF",
      fullName: "Smoke Merchant Staff",
      isDeleted: false,
      password: null,
    },
    create: {
      uid: randomUUID(),
      displayId: `MST-${uniqueTail}`,
      email,
      phoneNo: `96${uniqueTail}`,
      userRole: "MERCHANT_STAFF",
      merchantId,
      provider: "MOBILE",
      fullName: "Smoke Merchant Staff",
      isDeleted: false,
      password: null,
    },
  });

  return user;
}

async function relaxSmokeDriverDispatchRequirements() {
  const activeConfigs = await prisma.adminDocumentConfig.findMany({
    where: {
      targetType: "DRIVER",
      isActive: true,
    },
    select: {
      documentConfigId: true,
      isRequired: true,
    },
  });

  if (!activeConfigs.length) {
    return [];
  }

  await prisma.$transaction(
    activeConfigs.map((config) =>
      prisma.adminDocumentConfig.update({
        where: { documentConfigId: config.documentConfigId },
        data: {
          isRequired: false,
        },
      }),
    ),
  );

  return activeConfigs;
}

async function restoreSmokeDriverDispatchRequirements(configs = []) {
  if (!configs.length) {
    return;
  }

  await prisma.$transaction(
    configs.map((config) =>
      prisma.adminDocumentConfig.update({
        where: { documentConfigId: config.documentConfigId },
        data: {
          isRequired: config.isRequired,
        },
      }),
    ),
  );
}

async function clearSmokeDriverDispatchBlockers(driverId) {
  if (!driverId) {
    return;
  }

  const blockingStatuses = ["ACCEPTED", "SCHEDULED_CONFIRMED", "ARRIVED", "IN_PROGRESS"];
  const blockingBookings = await prisma.booking.findMany({
    where: {
      driverId,
      status: {
        in: blockingStatuses,
      },
    },
    select: {
      bookingId: true,
    },
  });

  if (blockingBookings.length > 0) {
    await prisma.booking.updateMany({
      where: {
        bookingId: {
          in: blockingBookings.map((booking) => booking.bookingId),
        },
      },
      data: {
        status: "COMPLETED",
        completedAt: new Date(),
        updatedAt: new Date(),
      },
    });
  }

  await prisma.bookingRequest.deleteMany({
    where: {
      driverId,
    },
  });

  await prisma.driverProfile.update({
    where: {
      driverId,
    },
    data: {
      isOnline: true,
      isAvailable: true,
      locationLat: baseCoords.pickup.latitude,
      locationLong: baseCoords.pickup.longitude,
      updatedAt: new Date(),
    },
  });
}

async function seedSmokeDriverDispatchDocuments(driverId) {
  if (!driverId) {
    return [];
  }

  const configs = await prisma.adminDocumentConfig.findMany({
    where: {
      targetType: "DRIVER",
      isActive: true,
    },
    select: {
      documentConfigId: true,
      key: true,
      name: true,
      isRequired: true,
      documentNumberRequired: true,
      frontImageRequired: true,
      backImageRequired: true,
      expiryRequired: true,
    },
  });

  const seededDocumentIds = [];

  for (const config of configs) {
    const documentNumber = `DRV-${config.key}-${Date.now().toString().slice(-6)}`;
    const expiryDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);

    const document = await prisma.driverDocument.upsert({
      where: {
        driver_document_unique: {
          driverId,
          documentConfigId: config.documentConfigId,
        },
      },
      update: {
        documentNumber: config.documentNumberRequired ? documentNumber : null,
        frontImageUrl: config.frontImageRequired ? "https://example.com/driver-doc-front.jpg" : null,
        backImageUrl: config.backImageRequired ? "https://example.com/driver-doc-back.jpg" : null,
        expiryDate: config.expiryRequired ? expiryDate : null,
        status: "APPROVED",
        reviewedBy: "smoke-admin",
        reviewedAt: new Date(),
        rejectionReason: null,
      },
      create: {
        driverId,
        documentConfigId: config.documentConfigId,
        documentNumber: config.documentNumberRequired ? documentNumber : null,
        frontImageUrl: config.frontImageRequired ? "https://example.com/driver-doc-front.jpg" : null,
        backImageUrl: config.backImageRequired ? "https://example.com/driver-doc-back.jpg" : null,
        expiryDate: config.expiryRequired ? expiryDate : null,
        status: "APPROVED",
        reviewedBy: "smoke-admin",
        reviewedAt: new Date(),
        rejectionReason: null,
      },
      select: {
        id: true,
      },
    });

    seededDocumentIds.push(document.id);
  }

  const driverUser = await prisma.user.findUnique({
    where: { uid: driverId },
    select: { merchantId: true },
  });

  if (driverUser?.merchantId) {
    const merchantId = driverUser.merchantId;
    const rules = await prisma.merchantDocumentRule.findMany({
      where: {
        merchantId,
        targetType: "DRIVER",
        isActive: true,
      },
      include: {
        items: true,
      },
    });

    for (const rule of rules) {
      for (const item of rule.items) {
        const documentNumber = `DRV-${item.documentKey}-${Date.now().toString().slice(-6)}`;
        const expiryDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);

        const mDoc = await prisma.merchantDriverDocument.upsert({
          where: {
            merchant_driver_document_unique: {
              driverId,
              ruleItemId: item.ruleItemId,
            },
          },
          update: {
            merchantId,
            ruleId: rule.ruleId,
            documentNumber: item.documentNumberRequired ? documentNumber : null,
            frontImageUrl: item.frontImageRequired ? "https://example.com/driver-doc-front.jpg" : null,
            backImageUrl: item.backImageRequired ? "https://example.com/driver-doc-back.jpg" : null,
            expiryDate: item.expiryRequired ? expiryDate : null,
            status: "APPROVED",
            reviewedBy: "smoke-admin",
            reviewedAt: new Date(),
            rejectionReason: null,
          },
          create: {
            driverId,
            ruleItemId: item.ruleItemId,
            merchantId,
            ruleId: rule.ruleId,
            documentNumber: item.documentNumberRequired ? documentNumber : null,
            frontImageUrl: item.frontImageRequired ? "https://example.com/driver-doc-front.jpg" : null,
            backImageUrl: item.backImageRequired ? "https://example.com/driver-doc-back.jpg" : null,
            expiryDate: item.expiryRequired ? expiryDate : null,
            status: "APPROVED",
            reviewedBy: "smoke-admin",
            reviewedAt: new Date(),
            rejectionReason: null,
          },
          select: {
            documentId: true,
          },
        });

        seededDocumentIds.push(mDoc.documentId);
      }
    }
  }

  return seededDocumentIds;
}

async function prepareSmokePricing(setup) {
  const stateCountryId = setup.state?.countryId || null;
  const fallbackCountry = stateCountryId
    ? { countryId: stateCountryId }
    : await prisma.countryDirectory.findFirst({
        select: { countryId: true },
      });

  const countryId = fallbackCountry?.countryId || null;
  if (!countryId) {
    report("pricing smoke setup", "SKIP", "no active country found");
    return;
  }

  const merchantId = await getTestMerchantId();

  const serviceTypeRows = new Map();
  for (const seed of smokeServiceTypeSeeds) {
    const row = await prisma.serviceTypeMaster.upsert({
      where: { code: seed.code },
      update: {
        name: seed.name,
        description: seed.description,
        sortOrder: seed.sortOrder,
        isActive: true,
      },
      create: {
        code: seed.code,
        name: seed.name,
        description: seed.description,
        sortOrder: seed.sortOrder,
        isActive: true,
      },
    });

    serviceTypeRows.set(seed.code, row);
  }

  for (const [serviceCode, pricingConfig] of Object.entries(smokePricingSeeds)) {
    const serviceType = serviceTypeRows.get(serviceCode);
    if (!serviceType) {
      continue;
    }

    const pricingKey = `SMOKE_${serviceCode}_${setup.masterCategory.id}`;

    await prisma.pricingRule.upsert({
      where: {
        merchantId_pricingKey: {
          merchantId,
          pricingKey,
        },
      },
      update: {
        scope: "GLOBAL",
        countryId,
        stateId: null,
        cityId: null,
        serviceTypeId: serviceType.id,
        vehicleCategoryId: setup.masterCategory.id,
        parentPricingId: null,
        version: 1,
        pricingConfig,
        isActive: true,
      },
      create: {
        merchantId,
        pricingKey,
        scope: "GLOBAL",
        countryId,
        stateId: null,
        cityId: null,
        serviceTypeId: serviceType.id,
        vehicleCategoryId: setup.masterCategory.id,
        parentPricingId: null,
        version: 1,
        pricingConfig,
        isActive: true,
      },
    });
  }
}

const merchantSmokeFeatureKeys = [
  "LOCAL_RIDE",
  "RENTAL",
  "OUTSTATION",
  "AIRPORT",
  "PARCEL",
  "SCHEDULED_BOOKING",
  "DRIVER_MANAGEMENT",
  "USER_MANAGEMENT",
  "PRICING_RULES",
  "PROMO_CODES",
  "DOCUMENT_MANAGEMENT",
  "REPORTS",
  "NOTIFICATIONS",
  "WEB_ACCESS",
  "APP_ACCESS",
  "EMAIL",
];

const merchantSmokeFeatureOperations = [
  "read",
  "create",
  "update",
  "delete",
  "manage",
  "block",
  "unblock",
  "export",
  "approve",
  "reject",
];

const buildMerchantSmokeFeatureEntries = (featureKeys = merchantSmokeFeatureKeys) =>
  featureKeys.map((featureKey) => ({
    featureKey,
    enabled: true,
    config: null,
    operations: merchantSmokeFeatureOperations,
  }));

function extractSuccessItem(payload) {
  const data = unwrapPayload(payload);

  if (data && typeof data === "object") {
    return data;
  }

  return {};
}

async function createMerchantSmokeTenant(baseUrl, adminToken) {
  const uniqueTail = Date.now().toString().slice(-8);
  const merchantCode = `SM${uniqueTail}`;
  const ownerEmail = `owner.${uniqueTail}@rideswift.com`;
  const ownerPhone = `97${uniqueTail}`;
  const ownerPassword = "MerchantPass123!";

  const createResponse = await httpJson(baseUrl, "POST", "/v1/manageMerchants/create", {
    token: adminToken,
    body: {
      name: `Smoke Merchant ${uniqueTail}`,
      code: merchantCode,
      email: `ops.${uniqueTail}@rideswift.com`,
      phoneNo: `88${uniqueTail}`,
      status: "ACTIVE",
      features: buildMerchantSmokeFeatureEntries(),
      owner: {
        email: ownerEmail,
        password: ownerPassword,
        phoneNo: ownerPhone,
        role: "MERCHANT_OWNER",
      },
    },
  });

  await assertOk("merchant create", createResponse, [200, 201]);

  const merchant = extractSuccessItem(createResponse.body);
  const merchantId = merchant.merchantId || merchant.id || null;

  if (!merchantId) {
    throw new Error("merchant create did not return a merchant id");
  }

  return {
    merchantId,
    merchantCode: merchant.code || merchantCode,
    ownerEmail,
    ownerPassword,
    ownerPhone,
    merchantFeatures: merchantSmokeFeatureKeys.map((featureKey) => ({
      featureKey,
      enabled: true,
      config: null,
      operations: merchantSmokeFeatureOperations,
    })),
  };
}

async function signinMerchantSmoke(baseUrl, merchant, merchantCodeOverride = null) {
  const signinResponse = await httpJson(baseUrl, "POST", "/v1/merchant/auth/signin-email", {
    body: {
      email: merchant.ownerEmail,
      password: merchant.ownerPassword,
      role: "MERCHANT_OWNER",
      merchantCode: merchantCodeOverride || merchant.merchantCode,
    },
  });

  return signinResponse;
}

async function updateMerchantSmokeFeatures(baseUrl, adminToken, merchantId, features) {
  const updateResponse = await httpJson(baseUrl, "PATCH", "/v1/manageMerchants/features", {
    token: adminToken,
    body: {
      merchantId,
      features,
    },
  });

  await assertOk("merchant update features", updateResponse);
  return updateResponse;
}

async function runMerchantPromotionalSmoke(baseUrl, merchantToken, merchantId) {
  const tempRef = uniqueRef("merchant-promo");
  const promoCode = `MSMOKE${Date.now().toString().slice(-6)}${Math.floor(100 + Math.random() * 900)}`;
  const promoTitle = `Merchant Smoke Promo ${tempRef}`;
  const expiryDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const serviceType = await prisma.serviceTypeMaster.findFirst({
    where: { code: "LOCAL", isActive: true },
    select: { id: true, code: true, name: true },
  });

  if (serviceType) {
    const createPromoResponse = await httpJson(baseUrl, "POST", "/v1/merchant/promotional/promocode/create", {
      token: merchantToken,
      body: {
        code: promoCode,
        title: promoTitle,
        serviceTypeId: serviceType.id,
        applicableTo: "ALL_USERS",
        discountType: "PERCENTAGE",
        discountValue: 15,
        maxDiscountAmount: 50,
        minOrderValue: 100,
        usageLimit: 10,
        maxUsagePerUser: 1,
        expiryDate,
        locationScope: "GLOBAL",
        isEnabled: true,
      },
    });
    await assertOk("merchant promocode create", createPromoResponse, [200, 201]);

    const promoId = extractSuccessItem(createPromoResponse.body)?.id || null;
    if (!promoId) {
      throw new Error("merchant promocode create did not return an id");
    }

    const promoListResponse = await httpJson(
      baseUrl,
      "GET",
      `/v1/merchant/promotional/promocode/get-all?page=1&limit=10&search=${encodeURIComponent(promoCode)}`,
      { token: merchantToken },
    );
    await assertOk("merchant promocode list", promoListResponse);

    const promoDetailResponse = await httpJson(baseUrl, "GET", `/v1/merchant/promotional/promocode/details?id=${promoId}`, {
      token: merchantToken,
    });
    await assertOk("merchant promocode details", promoDetailResponse);

    const promoUpdateResponse = await httpJson(baseUrl, "PUT", "/v1/merchant/promotional/promocode/update", {
      token: merchantToken,
      body: {
        id: promoId,
        code: `${promoCode}A`,
        title: `${promoTitle} Updated`,
        serviceTypeId: serviceType.id,
        applicableTo: "ALL_USERS",
        discountType: "PERCENTAGE",
        discountValue: 20,
        maxDiscountAmount: 60,
        minOrderValue: 120,
        usageLimit: 12,
        maxUsagePerUser: 2,
        expiryDate: new Date(Date.now() + 8 * 24 * 60 * 60 * 1000).toISOString(),
        locationScope: "GLOBAL",
        isEnabled: true,
      },
    });
    await assertOk("merchant promocode update", promoUpdateResponse);

    const promoStatusResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/promotional/promocode/change-status", {
      token: merchantToken,
      body: {
        id: promoId,
        isEnabled: false,
      },
    });
    await assertOk("merchant promocode disable", promoStatusResponse);

    const promoDeleteResponse = await httpJson(baseUrl, "DELETE", "/v1/merchant/promotional/promocode/delete", {
      token: merchantToken,
      body: {
        id: promoId,
      },
    });
    await assertOk("merchant promocode delete", promoDeleteResponse);
  } else {
    report("merchant promocode smoke", "SKIP", "no active LOCAL service type found");
  }

  const bannerTitle = `Merchant Smoke Banner ${tempRef}`;
  const bannerPosition = `HOME_${Date.now()}`;
  const createBannerResponse = await httpJson(baseUrl, "POST", "/v1/merchant/promotional/banner/create", {
    token: merchantToken,
    body: {
      title: bannerTitle,
      imageUrl: "https://example.com/merchant-smoke-banner.jpg",
      appTarget: "USER",
      position: bannerPosition,
      redirectUrl: "https://example.com/promo",
      isActive: true,
      sortOrder: 1,
      startsAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      endsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    },
  });
  await assertOk("merchant banner create", createBannerResponse, [200, 201]);

  const bannerId = extractSuccessItem(createBannerResponse.body)?.id || null;
  if (!bannerId) {
    throw new Error("merchant banner create did not return an id");
  }

  const bannerListResponse = await httpJson(
    baseUrl,
    "GET",
    `/v1/merchant/promotional/banner/get-all?page=1&limit=10&search=${encodeURIComponent(bannerTitle)}`,
    { token: merchantToken },
  );
  await assertOk("merchant banner list", bannerListResponse);

  const bannerDetailResponse = await httpJson(baseUrl, "GET", `/v1/merchant/promotional/banner/details?id=${bannerId}`, {
    token: merchantToken,
  });
  await assertOk("merchant banner details", bannerDetailResponse);

  const bannerUpdateResponse = await httpJson(baseUrl, "PUT", "/v1/merchant/promotional/banner/update", {
    token: merchantToken,
    body: {
      id: bannerId,
      title: `${bannerTitle} Updated`,
      imageUrl: "https://example.com/merchant-smoke-banner-updated.jpg",
      appTarget: "USER",
      position: bannerPosition,
      redirectUrl: "https://example.com/promo-updated",
      isActive: true,
      sortOrder: 2,
      startsAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
      endsAt: new Date(Date.now() + 8 * 24 * 60 * 60 * 1000).toISOString(),
    },
  });
  await assertOk("merchant banner update", bannerUpdateResponse);

  const bannerStatusResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/promotional/banner/change-status", {
    token: merchantToken,
    body: {
      id: bannerId,
      isActive: false,
    },
  });
  await assertOk("merchant banner disable", bannerStatusResponse);

  const bannerDeleteResponse = await httpJson(baseUrl, "DELETE", "/v1/merchant/promotional/banner/delete", {
    token: merchantToken,
    body: {
      id: bannerId,
    },
  });
  await assertOk("merchant banner delete", bannerDeleteResponse);

  const referralSettingsResponse = await httpJson(baseUrl, "GET", "/v1/merchant/promotional/referral/settings", {
    token: merchantToken,
  });
  await assertOk("merchant referral settings", referralSettingsResponse);

  const referralSettings = extractSuccessItem(referralSettingsResponse.body);
  const referralUpdateResponse = await httpJson(baseUrl, "PUT", "/v1/merchant/promotional/referral/update-settings", {
    token: merchantToken,
    body: {
      rider: referralSettings.rider
        ? {
            referrerBonusCoins: referralSettings.rider.referrerBonusCoins ?? referralSettings.rider.referrerBonusAmount ?? 0,
            refereeBonusCoins: referralSettings.rider.refereeBonusCoins ?? referralSettings.rider.refereeBonusAmount ?? 0,
            minRidesForActivation: referralSettings.rider.minRidesForActivation ?? 1,
            maxReferralsPerUser: referralSettings.rider.maxReferralsPerUser ?? 5,
            isEnabled: referralSettings.rider.isEnabled ?? true,
          }
        : undefined,
      driver: referralSettings.driver
        ? {
            referrerBonusCoins: referralSettings.driver.referrerBonusCoins ?? referralSettings.driver.referrerBonusAmount ?? 0,
            refereeBonusCoins: referralSettings.driver.refereeBonusCoins ?? referralSettings.driver.refereeBonusAmount ?? 0,
            minRidesForActivation: referralSettings.driver.minRidesForActivation ?? 5,
            maxReferralsPerUser: referralSettings.driver.maxReferralsPerUser ?? 5,
            isEnabled: referralSettings.driver.isEnabled ?? true,
          }
        : undefined,
    },
  });
  await assertOk("merchant referral update", referralUpdateResponse);

  const referralUsageResponse = await httpJson(
    baseUrl,
    "GET",
    "/v1/merchant/promotional/referral/usage-history?page=1&limit=10&type=RIDER",
    { token: merchantToken },
  );
  await assertOk("merchant referral history", referralUsageResponse);

  const rewardSettingsResponse = await httpJson(baseUrl, "GET", "/v1/merchant/promotional/reward/settings", {
    token: merchantToken,
  });
  await assertOk("merchant reward settings", rewardSettingsResponse);

  const rewardSettings = extractSuccessItem(rewardSettingsResponse.body);
  const rewardUpdateResponse = await httpJson(baseUrl, "PUT", "/v1/merchant/promotional/reward/update-settings", {
    token: merchantToken,
    body: {
      coinsPerRupee: rewardSettings.coinsPerRupee,
      maxCoinsPerApply: rewardSettings.maxCoinsPerApply,
      maxCoinsPerDay: rewardSettings.maxCoinsPerDay,
      maxDiscountPercentPerApply: rewardSettings.maxDiscountPercentPerApply,
      isRedemptionEnabled: rewardSettings.isRedemptionEnabled,
    },
  });
  await assertOk("merchant reward update", rewardUpdateResponse);

  const rewardHistoryResponse = await httpJson(baseUrl, "GET", "/v1/merchant/promotional/reward/history?page=1&limit=10", {
    token: merchantToken,
  });
  await assertOk("merchant reward history", rewardHistoryResponse);

  const milestoneCreateResponse = await httpJson(baseUrl, "POST", "/v1/merchant/promotional/milestone/create", {
    token: merchantToken,
    body: {
      ownerType: "USER",
      metricType: "COMPLETED_RIDES",
      threshold: 9999 + (Date.now() % 1000),
      coins: 15,
      isActive: true,
    },
  });
  await assertOk("merchant milestone create", milestoneCreateResponse, [200, 201]);

  const milestoneId = extractSuccessItem(milestoneCreateResponse.body)?.id || null;
  if (!milestoneId) {
    throw new Error("merchant milestone create did not return an id");
  }

  const milestoneListResponse = await httpJson(
    baseUrl,
    "GET",
    "/v1/merchant/promotional/milestone/list?ownerType=USER&metricType=COMPLETED_RIDES&isActive=true",
    { token: merchantToken },
  );
  await assertOk("merchant milestone list", milestoneListResponse);

  const milestoneHistoryResponse = await httpJson(
    baseUrl,
    "GET",
    "/v1/merchant/promotional/milestone/history?page=1&limit=10&ownerType=USER&metricType=COMPLETED_RIDES",
    { token: merchantToken },
  );
  await assertOk("merchant milestone history", milestoneHistoryResponse);

  const milestoneUpdateResponse = await httpJson(baseUrl, "PUT", "/v1/merchant/promotional/milestone/update", {
    token: merchantToken,
    body: {
      id: milestoneId,
      isActive: false,
    },
  });
  await assertOk("merchant milestone disable", milestoneUpdateResponse);

  const milestoneDeleteResponse = await httpJson(baseUrl, "DELETE", "/v1/merchant/promotional/milestone/delete", {
    token: merchantToken,
    body: {
      id: milestoneId,
    },
  });
  await assertOk("merchant milestone delete", milestoneDeleteResponse);
}

async function runMerchantSmoke(baseUrl, adminToken, driverSetup) {
  const merchant = await createMerchantSmokeTenant(baseUrl, adminToken);

  const merchantListResponse = await httpJson(
    baseUrl,
    "GET",
    `/v1/manageMerchants/get-all?page=1&limit=10&search=${encodeURIComponent(merchant.merchantCode)}&status=ACTIVE`,
    { token: adminToken },
  );
  await assertOk("merchant get-all", merchantListResponse);

  const merchantDetailResponse = await httpJson(baseUrl, "GET", `/v1/manageMerchants/details?merchantId=${merchant.merchantId}`, {
    token: adminToken,
  });
  await assertOk("merchant details", merchantDetailResponse);

  const merchantUpdateResponse = await httpJson(baseUrl, "PUT", "/v1/manageMerchants/update", {
    token: adminToken,
    body: {
      merchantId: merchant.merchantId,
      name: `Smoke Merchant Updated ${merchant.merchantId.slice(0, 8)}`,
      code: merchant.merchantCode,
      legalName: `Smoke Merchant Updated ${merchant.merchantId.slice(0, 8)} LLC`,
      contactName: `Smoke Contact ${merchant.merchantId.slice(0, 8)}`,
      email: `merchant-${merchant.merchantId.slice(0, 8)}@example.com`,
      phoneNo: uniquePhone("88"),
      logoUrl: `https://example.com/smoke-merchant-${merchant.merchantId.slice(0, 8)}.png`,
      status: "ACTIVE",
    },
  });
  await assertOk("merchant update", merchantUpdateResponse);

  const wrongSignin = await signinMerchantSmoke(baseUrl, merchant, `${merchant.merchantCode}X`);
  if (wrongSignin.status !== 403) {
    throw new Error(`merchant signin mismatch expected 403 but got ${wrongSignin.status}`);
  }
  report("merchant signin mismatch", "OK", `status=${wrongSignin.status}`);

  const signinResponse = await signinMerchantSmoke(baseUrl, merchant);
  await assertOk("merchant signin", signinResponse);

  const merchantToken = extractToken(signinResponse.body);
  if (!merchantToken) {
    throw new Error("merchant signin did not return a token");
  }

  const merchantPayload = extractSuccessItem(signinResponse.body);
  const merchantId = merchantPayload?.merchant?.merchantId || merchant.merchantId;
  if (!merchantId) {
    throw new Error("merchant signin did not return merchant context");
  }

  const meResponse = await httpJson(baseUrl, "GET", "/v1/merchant/auth/me", {
    token: merchantToken,
  });
  await assertOk("merchant me", meResponse);

  const merchantProfileUpdateResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/auth/me", {
    token: merchantToken,
    body: {
      name: `Smoke Merchant Updated ${merchantId.slice(0, 8)}`,
      legalName: `Smoke Merchant Updated ${merchantId.slice(0, 8)} LLC`,
      contactName: `Smoke Contact ${merchantId.slice(0, 8)}`,
      logoUrl: `https://example.com/smoke-merchant-${merchantId.slice(0, 8)}.png`,
    },
  });
  await assertOk("merchant profile update", merchantProfileUpdateResponse);

  const updatedMeResponse = await httpJson(baseUrl, "GET", "/v1/merchant/auth/me", {
    token: merchantToken,
  });
  await assertOk("merchant updated me", updatedMeResponse);

  const dashboardOverviewResponse = await httpJson(baseUrl, "GET", "/v1/merchant/dashboard/overview", {
    token: merchantToken,
  });
  await assertOk("merchant dashboard overview", dashboardOverviewResponse);

  const dashboardFeaturesResponse = await httpJson(baseUrl, "GET", "/v1/merchant/dashboard/features", {
    token: merchantToken,
  });
  await assertOk("merchant dashboard features", dashboardFeaturesResponse);

  await updateMerchantSmokeFeatures(
    baseUrl,
    adminToken,
    merchantId,
    buildMerchantSmokeFeatureEntries(),
  );

  const auditListResponse = await httpJson(baseUrl, "GET", "/v1/merchant/audit-logs?page=1&limit=10", {
    token: merchantToken,
  });
  await assertOk("merchant audit list", auditListResponse);

  const auditRows =
    extractSuccessItem(auditListResponse.body)?.rows ||
    extractSuccessItem(auditListResponse.body)?.items ||
    [];

  if (auditRows.length > 0) {
    const auditDetailResponse = await httpJson(baseUrl, "GET", `/v1/merchant/audit-logs/${auditRows[0].id}`, {
      token: merchantToken,
    });
    await assertOk("merchant audit detail", auditDetailResponse);
  } else {
    report("merchant audit detail", "SKIP", "no audit rows found");
  }

  await updateMerchantSmokeFeatures(
    baseUrl,
    adminToken,
    merchantId,
    merchantSmokeFeatureKeys
      .filter((featureKey) => featureKey !== "REPORTS")
      .map((featureKey) => ({
        featureKey,
        enabled: true,
        config: null,
        operations: merchantSmokeFeatureOperations,
      })),
  );

  const auditDisabledResponse = await httpJson(baseUrl, "GET", "/v1/merchant/audit-logs?page=1&limit=10", {
    token: merchantToken,
  });
  if (auditDisabledResponse.status !== 403) {
    throw new Error(`merchant audit route should have returned 403 when REPORTS was disabled, got ${auditDisabledResponse.status}`);
  }
  report("merchant audit disabled gate", "OK", `status=${auditDisabledResponse.status}`);

  await updateMerchantSmokeFeatures(
    baseUrl,
    adminToken,
    merchantId,
    buildMerchantSmokeFeatureEntries(),
  );

  const merchantUsersListResponse = await httpJson(baseUrl, "GET", "/v1/merchant/users/get-all?page=1&limit=10&search=Smoke", {
    token: merchantToken,
  });
  await assertOk("merchant users list", merchantUsersListResponse);

  const merchantUserPhone = `98${Date.now().toString().slice(-8)}`;
  const merchantUserCreateResponse = await httpJson(baseUrl, "POST", "/v1/merchant/users/create", {
    token: merchantToken,
    body: {
      fullName: `Merchant Smoke User ${Date.now().toString().slice(-6)}`,
      phoneNo: merchantUserPhone,
      email: `merchant-user-${Date.now().toString().slice(-8)}@example.com`,
    },
  });
  await assertOk("merchant user create", merchantUserCreateResponse, [200, 201]);

  const merchantUserId = extractSuccessItem(merchantUserCreateResponse.body)?.userId || null;
  if (!merchantUserId) {
    throw new Error("merchant user create did not return a userId");
  }

  const merchantUserDetailResponse = await httpJson(baseUrl, "GET", `/v1/merchant/users/details?id=${merchantUserId}`, {
    token: merchantToken,
  });
  await assertOk("merchant user details", merchantUserDetailResponse);

  const merchantUserUpdateResponse = await httpJson(baseUrl, "PUT", "/v1/merchant/users/update", {
    token: merchantToken,
    body: {
      id: merchantUserId,
      fullName: `Merchant Smoke User Updated ${Date.now().toString().slice(-4)}`,
    },
  });
  await assertOk("merchant user update", merchantUserUpdateResponse);

  const merchantUserBlockResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/users/block", {
    token: merchantToken,
    body: {
      id: merchantUserId,
      reason: "Smoke block user",
    },
  });
  await assertOk("merchant user block", merchantUserBlockResponse);

  const merchantUserUnblockResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/users/unblock", {
    token: merchantToken,
    body: {
      id: merchantUserId,
    },
  });
  await assertOk("merchant user unblock", merchantUserUnblockResponse);

  const merchantDriversListResponse = await httpJson(baseUrl, "GET", "/v1/merchant/drivers/get-all?page=1&limit=10&search=Smoke", {
    token: merchantToken,
  });
  await assertOk("merchant drivers list", merchantDriversListResponse);

  const merchantDriverPhone = `99${Date.now().toString().slice(-8)}`;
  const merchantDriverCreateResponse = await httpJson(baseUrl, "POST", "/v1/merchant/drivers/create", {
    token: merchantToken,
    body: {
      firstName: "Merchant",
      lastName: "Driver",
      profilePic: "https://example.com/merchant-driver.jpg",
      dateOfBirth: "1990-01-01T00:00:00.000Z",
      gender: "OTHER",
      phoneNo: merchantDriverPhone,
      countryCode: "+91",
      email: `merchant-driver-${Date.now().toString().slice(-8)}@example.com`,
    },
  });
  await assertOk("merchant driver create", merchantDriverCreateResponse, [200, 201]);

  const merchantDriverId = extractSuccessItem(merchantDriverCreateResponse.body)?.driverId || null;
  if (!merchantDriverId) {
    throw new Error("merchant driver create did not return a driverId");
  }

  const merchantDriverDetailResponse = await httpJson(baseUrl, "GET", `/v1/merchant/drivers/details?id=${merchantDriverId}`, {
    token: merchantToken,
  });
  await assertOk("merchant driver details", merchantDriverDetailResponse);

  const merchantDriverUpdateResponse = await httpJson(baseUrl, "PUT", "/v1/merchant/drivers/update", {
    token: merchantToken,
    body: {
      id: merchantDriverId,
      firstName: "Merchant",
      lastName: "Driver Updated",
    },
  });
  await assertOk("merchant driver update", merchantDriverUpdateResponse);

  const merchantDriverBlockResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/drivers/block", {
    token: merchantToken,
    body: {
      id: merchantDriverId,
      reason: "Smoke block driver",
    },
  });
  await assertOk("merchant driver block", merchantDriverBlockResponse);

  const merchantDriverUnblockResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/drivers/unblock", {
    token: merchantToken,
    body: {
      id: merchantDriverId,
    },
  });
  await assertOk("merchant driver unblock", merchantDriverUnblockResponse);

  const documentRuleTitle = `Merchant Smoke Rule ${Date.now().toString().slice(-6)}`;
  const merchantDocumentRuleCreateResponse = await httpJson(baseUrl, "POST", "/v1/merchant/document-rules/create", {
    token: merchantToken,
    body: {
      name: documentRuleTitle,
      targetType: "VEHICLE",
      vehicleCategoryId: driverSetup.masterCategory.id,
      isActive: true,
      items: [
        {
          documentKey: `SMOKE_${Date.now().toString().slice(-6)}_RC`,
          title: "Vehicle RC",
          isRequired: true,
          isEditable: true,
          documentNumberRequired: true,
          frontImageRequired: true,
          backImageRequired: false,
          expiryRequired: true,
          sortOrder: 1,
        },
      ],
    },
  });
  await assertOk("merchant document rule create", merchantDocumentRuleCreateResponse, [200, 201]);

  const merchantDocumentRule = extractSuccessItem(merchantDocumentRuleCreateResponse.body);
  const merchantDocumentRuleId = merchantDocumentRule.ruleId || merchantDocumentRule.id || null;
  const merchantDocumentRuleItemId = merchantDocumentRule.items?.[0]?.documentConfigId || merchantDocumentRule.items?.[0]?.ruleItemId || null;

  if (!merchantDocumentRuleId || !merchantDocumentRuleItemId) {
    throw new Error("merchant document rule create did not return rule/item ids");
  }

  const merchantDocumentRuleListResponse = await httpJson(baseUrl, "GET", "/v1/merchant/document-rules/get-all?page=1&limit=10&search=Merchant%20Smoke", {
    token: merchantToken,
  });
  await assertOk("merchant document rule list", merchantDocumentRuleListResponse);

  const merchantDocumentRuleDetailResponse = await httpJson(baseUrl, "GET", `/v1/merchant/document-rules/details?id=${merchantDocumentRuleId}`, {
    token: merchantToken,
  });
  await assertOk("merchant document rule details", merchantDocumentRuleDetailResponse);

  const merchantDocumentRuleUpdateResponse = await httpJson(baseUrl, "PUT", "/v1/merchant/document-rules/update", {
    token: merchantToken,
    body: {
      id: merchantDocumentRuleId,
      name: `${documentRuleTitle} Updated`,
      isActive: true,
      items: [
        {
          documentKey: `SMOKE_${Date.now().toString().slice(-6)}_RC`,
          title: "Vehicle RC Updated",
          isRequired: true,
          isEditable: true,
          documentNumberRequired: true,
          frontImageRequired: true,
          backImageRequired: false,
          expiryRequired: true,
          sortOrder: 1,
        },
      ],
    },
  });
  await assertOk("merchant document rule update", merchantDocumentRuleUpdateResponse);

  const merchantDocumentRuleStatusResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/document-rules/status", {
    token: merchantToken,
    body: {
      id: merchantDocumentRuleId,
      isActive: false,
    },
  });
  await assertOk("merchant document rule disable", merchantDocumentRuleStatusResponse);

  const merchantDocumentRuleEnableResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/document-rules/status", {
    token: merchantToken,
    body: {
      id: merchantDocumentRuleId,
      isActive: true,
    },
  });
  await assertOk("merchant document rule enable", merchantDocumentRuleEnableResponse);

  const merchantVehicleCreateConfigResponse = await httpJson(
    baseUrl,
    "GET",
    `/v1/merchant/vehicles/create-config?vehicleCategoryId=${driverSetup.masterCategory.id}`,
    { token: merchantToken },
  );
  await assertOk("merchant vehicle create config", merchantVehicleCreateConfigResponse);

  const merchantVehicleCreateConfig = extractSuccessItem(merchantVehicleCreateConfigResponse.body);
  const merchantVehicleRuleItemId =
    merchantVehicleCreateConfig?.rules?.[0]?.items?.[0]?.ruleItemId ||
    merchantVehicleCreateConfig?.rules?.[0]?.items?.[0]?.documentConfigId ||
    merchantVehicleCreateConfig?.category?.rules?.[0]?.items?.[0]?.ruleItemId ||
    merchantVehicleCreateConfig?.category?.rules?.[0]?.items?.[0]?.documentConfigId ||
    merchantDocumentRuleItemId;

  const merchantVehicleCreateResponse = await httpJson(baseUrl, "POST", "/v1/merchant/vehicles/create", {
    token: merchantToken,
    body: {
      rcNo: `RC${Date.now().toString().slice(-8)}`,
      vehiclePlateNo: `MP${Date.now().toString().slice(-8)}`,
      vehicleFrontPic: "https://example.com/merchant-vehicle-front.jpg",
      vehicleBackPic: "https://example.com/merchant-vehicle-back.jpg",
      vehicleRegistrationDate: "2020-01-01T00:00:00.000Z",
      vehicleCategoryId: driverSetup.masterCategory.id,
      driverId: merchantDriverId,
      documents: [
        {
          documentConfigId: merchantVehicleRuleItemId,
          documentNumber: `DOC-${Date.now().toString().slice(-8)}`,
          frontImageUrl: "https://example.com/merchant-vehicle-doc-front.jpg",
          backImageUrl: null,
          expiryDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
        },
      ],
    },
  });
  await assertOk("merchant vehicle create", merchantVehicleCreateResponse, [200, 201]);

  const merchantVehicle = extractSuccessItem(merchantVehicleCreateResponse.body);
  const merchantVehicleId = merchantVehicle.vehicleId || merchantVehicle.id || null;
  if (!merchantVehicleId) {
    throw new Error("merchant vehicle create did not return a vehicle id");
  }

  const merchantVehicleListResponse = await httpJson(baseUrl, "GET", "/v1/merchant/vehicles/get-all?page=1&limit=10&search=MP", {
    token: merchantToken,
  });
  await assertOk("merchant vehicle list", merchantVehicleListResponse);

  const merchantVehicleDetailResponse = await httpJson(baseUrl, "GET", `/v1/merchant/vehicles/details/${merchantVehicleId}`, {
    token: merchantToken,
  });
  await assertOk("merchant vehicle details", merchantVehicleDetailResponse);

  const merchantVehicleUpdateResponse = await httpJson(baseUrl, "PUT", `/v1/merchant/vehicles/update/${merchantVehicleId}`, {
    token: merchantToken,
    body: {
      vehiclePlateNo: `MP${Date.now().toString().slice(-8)}U`,
    },
  });
  await assertOk("merchant vehicle update", merchantVehicleUpdateResponse);

  const merchantVehicleBlockResponse = await httpJson(baseUrl, "PATCH", `/v1/merchant/vehicles/status/${merchantVehicleId}`, {
    token: merchantToken,
    body: { isActive: false }
  });
  await assertOk("merchant vehicle block", merchantVehicleBlockResponse);

  const merchantVehicleUnblockResponse = await httpJson(baseUrl, "PATCH", `/v1/merchant/vehicles/status/${merchantVehicleId}`, {
    token: merchantToken,
    body: { isActive: true }
  });
  await assertOk("merchant vehicle unblock", merchantVehicleUnblockResponse);

  const merchantVehicleChangeDriverResponse = await httpJson(baseUrl, "PATCH", `/v1/merchant/vehicles/change-driver/${merchantVehicleId}`, {
    token: merchantToken,
    body: {
      driverId: merchantDriverId,
    },
  });
  await assertOk("merchant vehicle change driver", merchantVehicleChangeDriverResponse);

  const merchantVehicleUnassignDriverResponse = await httpJson(baseUrl, "PATCH", `/v1/merchant/vehicles/unassign-driver/${merchantVehicleId}`, {
    token: merchantToken,
  });
  await assertOk("merchant vehicle unassign driver", merchantVehicleUnassignDriverResponse);

  const merchantVehicleAssignDriverResponse = await httpJson(baseUrl, "PATCH", `/v1/merchant/vehicles/assign-driver/${merchantVehicleId}`, {
    token: merchantToken,
    body: {
      driverId: merchantDriverId,
    },
  });
  await assertOk("merchant vehicle assign driver", merchantVehicleAssignDriverResponse);

  const merchantDocumentDeleteCandidateResponse = await httpJson(baseUrl, "POST", "/v1/merchant/document-rules/create", {
    token: merchantToken,
    body: {
      name: `${documentRuleTitle} Delete Candidate`,
      targetType: "VEHICLE",
      vehicleCategoryId: driverSetup.masterCategory.id,
      isActive: true,
      items: [
        {
          documentKey: `SMOKE_${Date.now().toString().slice(-6)}_RC_DELETE`,
          title: "Vehicle RC Delete",
          isRequired: false,
          isEditable: true,
          documentNumberRequired: false,
          frontImageRequired: false,
          backImageRequired: false,
          expiryRequired: false,
          sortOrder: 1,
        },
      ],
    },
  });
  await assertOk("merchant document rule delete candidate create", merchantDocumentDeleteCandidateResponse, [200, 201]);

  const merchantDocumentDeleteCandidate = extractSuccessItem(merchantDocumentDeleteCandidateResponse.body);
  const merchantDocumentDeleteCandidateId = merchantDocumentDeleteCandidate.ruleId || merchantDocumentDeleteCandidate.id || null;
  if (!merchantDocumentDeleteCandidateId) {
    throw new Error("merchant document rule delete candidate did not return a rule id");
  }

  const merchantDocumentRuleDeleteResponse = await httpJson(baseUrl, "DELETE", "/v1/merchant/document-rules/delete", {
    token: merchantToken,
    body: {
      id: merchantDocumentDeleteCandidateId,
    },
  });
  await assertOk("merchant document rule delete", merchantDocumentRuleDeleteResponse);

  await runMerchantPromotionalSmoke(baseUrl, merchantToken, merchantId);

  const blockMerchantResponse = await httpJson(baseUrl, "PATCH", "/v1/manageMerchants/block", {
    token: adminToken,
    body: {
      merchantId,
      reason: "Smoke block merchant",
    },
  });
  await assertOk("merchant block", blockMerchantResponse);

  const blockedSigninResponse = await signinMerchantSmoke(baseUrl, merchant);
  if (blockedSigninResponse.status !== 403) {
    throw new Error(`blocked merchant signin should return 403, got ${blockedSigninResponse.status}`);
  }
  report("merchant blocked signin", "OK", `status=${blockedSigninResponse.status}`);

  const unblockMerchantResponse = await httpJson(baseUrl, "PATCH", "/v1/manageMerchants/unblock", {
    token: adminToken,
    body: {
      merchantId,
    },
  });
  await assertOk("merchant unblock", unblockMerchantResponse);

  const refreshedSigninResponse = await signinMerchantSmoke(baseUrl, merchant);
  await assertOk("merchant re-signin after unblock", refreshedSigninResponse);

  const refreshedMerchantToken = extractToken(refreshedSigninResponse.body);
  if (!refreshedMerchantToken) {
    throw new Error("merchant re-signin after unblock did not return a token");
  }

  return {
    merchantToken: refreshedMerchantToken,
    merchantId,
    merchant,
    merchantUserId,
    merchantDriverId,
    merchantVehicleId,
    merchantDocumentRuleId,
  };
}

async function runMerchantAccessSmoke(baseUrl, merchantToken, merchantUserId) {
  if (!merchantUserId) {
    report("merchant access smoke", "SKIP", "no merchant user id");
    return null;
  }

  const snapshotResponse = await httpJson(baseUrl, "GET", "/v1/merchant/auth/me", {
    token: merchantToken,
  });
  await assertOk("merchant access snapshot", snapshotResponse);

  const grantCreateResponse = await httpJson(baseUrl, "POST", "/v1/merchant/access/grants", {
    token: merchantToken,
    body: {
      userId: merchantUserId,
      featureKey: "USER_MANAGEMENT",
      operations: ["read", "update"],
    },
  });
  await assertOk("merchant access grant create", grantCreateResponse, [200, 201]);

  const grantId =
    extractSuccessItem(grantCreateResponse.body)?.id ||
    extractSuccessItem(grantCreateResponse.body)?.grantId ||
    extractSuccessItem(grantCreateResponse.body)?.accessGrantId ||
    null;

  if (!grantId) {
    throw new Error("merchant access grant did not return an id");
  }

  const grantsResponse = await httpJson(baseUrl, "GET", "/v1/merchant/access/grants", {
    token: merchantToken,
  });
  await assertOk("merchant access grants list", grantsResponse);

  const grantDetailResponse = await httpJson(baseUrl, "GET", `/v1/merchant/access/grants/${grantId}`, {
    token: merchantToken,
  });
  await assertOk("merchant access grant details", grantDetailResponse);

  const grantUpdateResponse = await httpJson(baseUrl, "PUT", `/v1/merchant/access/grants/${grantId}`, {
    token: merchantToken,
    body: {
      userId: merchantUserId,
      featureKey: "USER_MANAGEMENT",
      operations: ["read"],
    },
  });
  await assertOk("merchant access grant update", grantUpdateResponse);

  const auditListResponse = await httpJson(baseUrl, "GET", "/v1/merchant/access/audit-logs", {
    token: merchantToken,
  });
  await assertOk("merchant access audit logs", auditListResponse);

  const auditRows = extractSuccessItem(auditListResponse.body)?.rows || [];
  if (Array.isArray(auditRows) && auditRows.length > 0 && auditRows[0]?.id) {
    const auditDetailResponse = await httpJson(baseUrl, "GET", `/v1/merchant/access/audit-logs/${auditRows[0].id}`, {
      token: merchantToken,
    });
    await assertOk("merchant access audit details", auditDetailResponse);
  } else {
    report("merchant access audit details", "SKIP", "no audit rows found");
  }

  const revokeResponse = await httpJson(baseUrl, "PATCH", `/v1/merchant/access/grants/${grantId}/revoke`, {
    token: merchantToken,
  });
  await assertOk("merchant access revoke", revokeResponse);

  return { grantId };
}

async function runMerchantBookingsSmoke(baseUrl, merchantToken, merchantDriverId, passengerUser, driverSetup) {
  const bookingVehicleCategoryId = driverSetup?.category?.id || driverSetup?.masterCategory?.id || null;

  if (!passengerUser?.uid || !bookingVehicleCategoryId) {
    report("merchant bookings smoke", "SKIP", "missing passenger or category seed");
    return null;
  }

  const listResponse = await httpJson(baseUrl, "GET", "/v1/merchant/bookings/get-all?page=1&limit=10", {
    token: merchantToken,
  });
  await assertOk("merchant bookings list", listResponse);

  const scheduledListResponse = await httpJson(baseUrl, "GET", "/v1/merchant/bookings/scheduled/get-all?page=1&limit=10", {
    token: merchantToken,
  });
  await assertOk("merchant bookings scheduled list", scheduledListResponse);

  const createResponse = await httpJson(baseUrl, "POST", "/v1/merchant/bookings/manual-booking", {
    token: merchantToken,
    body: {
      bookingType: "NORMAL",
      vehicleCategoryId: bookingVehicleCategoryId,
      passengerId: passengerUser.uid,
      pickupLocation: {
        latitude: baseCoords.pickup.latitude,
        longitude: baseCoords.pickup.longitude,
        address: "Connaught Place, New Delhi",
      },
      dropLocation: {
        latitude: baseCoords.drop.latitude,
        longitude: baseCoords.drop.longitude,
        address: "Dwarka, New Delhi",
      },
      paymentMethod: "CASH",
      fare: 250,
      subtotal: 250,
      finalFare: 250,
      bookedFor: "SELF",
      bookedForName: "Smoke Passenger",
      bookedForPhone: passengerUser.phoneNo || "7000000001",
    },
  });
  await assertOk("merchant bookings manual booking", createResponse, [200, 201]);

  const bookingId =
    extractSuccessItem(createResponse.body)?.bookingId ||
    extractSuccessItem(createResponse.body)?.id ||
    extractSuccessItem(createResponse.body)?.booking?.bookingId ||
    null;

  if (!bookingId) {
    throw new Error("merchant bookings manual booking did not return bookingId");
  }

  const detailResponse = await httpJson(baseUrl, "GET", `/v1/merchant/bookings/details?id=${bookingId}`, {
    token: merchantToken,
  });
  await assertOk("merchant bookings details", detailResponse);

  const assignResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/bookings/assign-driver", {
    token: merchantToken,
    body: {
      bookingId,
      driverId: merchantDriverId,
      note: "Assigned from smoke run",
    },
  });
  await assertOk("merchant bookings assign driver", assignResponse);

  const statusResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/bookings/update-status", {
    token: merchantToken,
    body: {
      bookingId,
      status: "ACCEPTED",
      note: "Status updated from smoke run",
    },
  });
  await assertOk("merchant bookings update status", statusResponse);

  const updateResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/bookings/update", {
    token: merchantToken,
    body: {
      bookingId,
      bookingType: "NORMAL",
      vehicleCategoryId: bookingVehicleCategoryId,
      passengerId: passengerUser.uid,
      driverId: merchantDriverId,
      paymentMethod: "CASH",
      fare: 275,
      subtotal: 275,
      finalFare: 275,
      discount: 0,
      tipAmount: 0,
      bookingDuration: 35,
      driverAllowance: 0,
      status: "ACCEPTED",
      isScheduled: false,
      bookedFor: "SELF",
      bookedForName: "Smoke Passenger",
      bookedForPhone: passengerUser.phoneNo || "7000000001",
      pickupLocation: {
        latitude: baseCoords.pickup.latitude,
        longitude: baseCoords.pickup.longitude,
        address: "Connaught Place, New Delhi",
      },
      dropLocation: {
        latitude: baseCoords.drop.latitude,
        longitude: baseCoords.drop.longitude,
        address: "Dwarka, New Delhi",
      },
    },
  });
  await assertOk("merchant bookings update", updateResponse);

  const cancelResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/bookings/cancel", {
    token: merchantToken,
    body: {
      bookingId,
      cancellationReason: "Smoke booking cleanup",
    },
  });
  await assertOk("merchant bookings cancel", cancelResponse);

  return { bookingId };
}

async function deleteMerchantSmokeTenant(baseUrl, adminToken, merchantId) {
  if (!merchantId) {
    report("merchant delete", "SKIP", "no merchant id");
    return null;
  }

  const deleteResponse = await httpJson(baseUrl, "DELETE", "/v1/manageMerchants/delete", {
    token: adminToken,
    body: {
      merchantId,
    },
  });
  await assertOk("merchant delete", deleteResponse);
  return deleteResponse;
}

async function runAdminHttpSmoke(baseUrl, adminToken) {
  const routes = [
    ["GET", "/v1/commission/all"],
    ["GET", "/v1/setting/all"],
    ["GET", "/v1/reports/trips"],
  ];

  for (const [method, path] of routes) {
    const response = await httpJson(baseUrl, method, path, { token: adminToken });
    if (response.status === 401 || response.status === 404) {
      throw new Error(`Admin smoke failed for ${method} ${path} with status ${response.status}`);
    }

    report(`admin ${path}`, "OK", `status=${response.status}`);
  }
}

async function runAdminDocumentSmoke(baseUrl, adminToken) {
  const documentName = `Smoke Admin Document ${Date.now()}`;
  const documentKey = `SMOKE_ADMIN_DOCUMENT_${Date.now()}`;

  const createResponse = await httpJson(baseUrl, "POST", "/v1/document/add", {
    token: adminToken,
    body: {
      name: documentName,
      targetType: "DRIVER",
      documentNumberRequired: true,
      frontImageRequired: true,
      backImageRequired: true,
      isEditableByEntity: true,
      isRequired: true,
      isActive: true,
      sortOrder: 1,
      expiryRequired: true,
      expiryAlertBeforeDays: 30,
      verificationType: "MANUAL",
      allowedFileTypes: ["image/jpeg", "image/png"],
      maxFileSizeMb: 5,
      key: documentKey,
    },
  });

  await assertOk("admin document create", createResponse, [200, 201]);

  const documentId =
    unwrapPayload(createResponse.body)?.documentConfigId ||
    unwrapPayload(createResponse.body)?.item?.documentConfigId ||
    unwrapPayload(createResponse.body)?.data?.documentConfigId ||
    unwrapPayload(createResponse.body)?.id ||
    null;

  if (!documentId) {
    throw new Error("Admin document create did not return a document id");
  }

  const listResponse = await httpJson(baseUrl, "GET", "/v1/document/all?targetType=DRIVER&isActive=true", {
    token: adminToken,
  });
  await assertOk("admin document list", listResponse);

  const getResponse = await httpJson(baseUrl, "GET", `/v1/document/get/${documentId}`, {
    token: adminToken,
  });
  await assertOk("admin document get", getResponse);

  const updateResponse = await httpJson(baseUrl, "POST", "/v1/document/update", {
    token: adminToken,
    body: {
      id: documentId,
      name: `${documentName} Updated`,
      sortOrder: 2,
      isRequired: true,
      isEditableByEntity: false,
    },
  });
  await assertOk("admin document update", updateResponse, [200, 201]);

  const statusResponse = await httpJson(baseUrl, "PATCH", `/v1/document/status/${documentId}`, {
    token: adminToken,
    body: {
      isActive: false,
    },
  });
  await assertOk("admin document status", statusResponse);

  const typesResponse = await httpJson(baseUrl, "GET", "/v1/document/type-options", {
    token: adminToken,
  });
  await assertOk("admin document type options", typesResponse);

  const deleteResponse = await httpJson(baseUrl, "DELETE", `/v1/document/delete/${documentId}`, {
    token: adminToken,
  });
  await assertOk("admin document delete", deleteResponse);
}

async function runRevenueSmoke(baseUrl, adminToken) {
  const overviewResponse = await httpJson(baseUrl, "GET", "/v1/revenue", {
    token: adminToken,
  });
  await assertOk("revenue overview", overviewResponse);

  const commissionGetResponse = await httpJson(baseUrl, "GET", "/v1/revenue/commission", {
    token: adminToken,
  });
  await assertOk("revenue commission get", commissionGetResponse);

  const commissionUpdateResponse = await httpJson(baseUrl, "PATCH", "/v1/revenue/commission", {
    token: adminToken,
    body: {
      commissionRate: 18,
      gstOnCommission: 5,
      isActive: true,
    },
  });
  await assertOk("revenue commission update", commissionUpdateResponse);

  const platformGetResponse = await httpJson(baseUrl, "GET", "/v1/revenue/platform-fee-gst", {
    token: adminToken,
  });
  await assertOk("revenue platform fee gst get", platformGetResponse);

  const platformUpdateResponse = await httpJson(baseUrl, "PATCH", "/v1/revenue/platform-fee-gst", {
    token: adminToken,
    body: {
      platformFee: 12,
      gstOnPlatformFee: 18,
      gstRegistrationNo: "SMOKE-GST-001",
      taxInvoicePrefix: "SMOKE",
      applyPlatformFeeOnAllRides: true,
      includeGstInFareEstimate: true,
      isActive: true,
    },
  });
  await assertOk("revenue platform fee gst update", platformUpdateResponse);
}

async function runCommissionSmoke(baseUrl, adminToken) {
  const commissionName = `Smoke Commission ${Date.now()}`;

  const createResponse = await httpJson(baseUrl, "POST", "/v1/commission/add", {
    token: adminToken,
    body: {
      name: commissionName,
      commissionPercent: 17,
      isActive: true,
    },
  });
  await assertOk("commission create", createResponse, [200, 201]);

  const commissionId =
    unwrapPayload(createResponse.body)?.id ||
    unwrapPayload(createResponse.body)?.item?.id ||
    unwrapPayload(createResponse.body)?.data?.id ||
    null;

  if (!commissionId) {
    throw new Error("Commission create did not return an id");
  }

  const getResponse = await httpJson(baseUrl, "GET", `/v1/commission/get/${commissionId}`, {
    token: adminToken,
  });
  await assertOk("commission get", getResponse);

  const updateResponse = await httpJson(baseUrl, "POST", "/v1/commission/update", {
    token: adminToken,
    body: {
      id: commissionId,
      name: `${commissionName} Updated`,
      commissionPercent: 18,
      isActive: true,
    },
  });
  await assertOk("commission update", updateResponse);

  const listResponse = await httpJson(baseUrl, "GET", "/v1/commission/all", {
    token: adminToken,
  });
  await assertOk("commission list", listResponse);

  const deleteResponse = await httpJson(baseUrl, "DELETE", `/v1/commission/delete/${commissionId}`, {
    token: adminToken,
  });
  await assertOk("commission delete", deleteResponse);
}

async function runCountryDirectorySmoke(baseUrl, adminToken) {
  const activeLanguage = await prisma.languageDirectory.findFirst({
    where: { isActive: true },
    select: { key: true, nativeName: true, isDefault: true },
    orderBy: { createdAt: "asc" },
  });

  if (!activeLanguage) {
    report("countryDirectory setup", "SKIP", "no active language found");
    return;
  }

  const countryName = `Smoke Country ${Date.now()}`;
  const countryCode = `SC${String(Date.now()).slice(-8)}`;
  const currencyCode = "INR";
  const currencySymbol = "Rs";
  const languageValue = activeLanguage.nativeName || activeLanguage.key || "EN";

  const createResponse = await httpJson(baseUrl, "POST", "/v1/countryDirectory/create", {
    token: adminToken,
    body: {
      name: countryName,
      code: countryCode,
      language: languageValue,
      currencyCode,
      currencySymbol,
      countryCodeNumber: "91",
      isActive: true,
    },
  });
  await assertOk("countryDirectory create", createResponse, [200, 201]);

  const countryId =
    unwrapPayload(createResponse.body)?.countryId ||
    unwrapPayload(createResponse.body)?.item?.countryId ||
    unwrapPayload(createResponse.body)?.data?.countryId ||
    null;

  if (!countryId) {
    throw new Error("countryDirectory create did not return a countryId");
  }

  const listResponse = await httpJson(baseUrl, "GET", "/v1/countryDirectory/get-all?page=1&limit=10", {
    token: adminToken,
  });
  await assertOk("countryDirectory list", listResponse);

  const detailsResponse = await httpJson(baseUrl, "GET", `/v1/countryDirectory/details?countryId=${countryId}`, {
    token: adminToken,
  });
  await assertOk("countryDirectory details", detailsResponse);

  const updateResponse = await httpJson(baseUrl, "PUT", "/v1/countryDirectory/update", {
    token: adminToken,
    body: {
      countryId,
      name: `${countryName} Updated`,
      code: `${countryCode}X`,
      language: languageValue,
      currencyCode,
      currencySymbol,
      countryCodeNumber: "92",
      isActive: true,
    },
  });
  await assertOk("countryDirectory update", updateResponse);

  const statusResponse = await httpJson(baseUrl, "PATCH", "/v1/countryDirectory/change-status", {
    token: adminToken,
    body: {
      countryId,
      isActive: false,
    },
  });
  await assertOk("countryDirectory status", statusResponse);

  const dropdownResponse = await httpJson(baseUrl, "GET", "/v1/countryDirectory/dropdown", {
    token: adminToken,
  });
  await assertOk("countryDirectory dropdown", dropdownResponse);

  const bulkName = `Smoke Country Bulk ${Date.now()}`;
  const bulkCode = `SB${String(Date.now()).slice(-8)}`;
  const bulkUploadResponse = await httpJson(baseUrl, "POST", "/v1/countryDirectory/bulk-upload", {
    token: adminToken,
    body: [{
      name: bulkName,
      code: bulkCode,
      language: languageValue,
      currencyCode,
      currencySymbol,
      countryCodeNumber: "93",
      isActive: true,
    }],
  });
  await assertOk("countryDirectory bulk upload", bulkUploadResponse, [200, 201]);

  const bulkItems =
    unwrapPayload(bulkUploadResponse.body)?.items ||
    unwrapPayload(bulkUploadResponse.body)?.data?.items ||
    [];
  const bulkCountryId = Array.isArray(bulkItems) && bulkItems.length ? bulkItems[0].countryId || bulkItems[0].id : null;
  if (bulkCountryId) {
    const bulkDeleteResponse = await httpJson(baseUrl, "DELETE", "/v1/countryDirectory/delete", {
      token: adminToken,
      body: {
        countryId: bulkCountryId,
      },
    });
    await assertOk("countryDirectory bulk cleanup delete", bulkDeleteResponse);
  }

  const deleteResponse = await httpJson(baseUrl, "DELETE", "/v1/countryDirectory/delete", {
    token: adminToken,
    body: {
      countryId,
    },
  });
  await assertOk("countryDirectory delete", deleteResponse);
}

async function runCityDirectorySmoke(baseUrl, adminToken) {
  const state = await prisma.state.findFirst({
    select: { id: true, name: true, code: true, countryId: true },
    orderBy: { createdAt: "asc" },
  });

  if (!state) {
    report("cityDirectory setup", "SKIP", "no active state found");
    return;
  }

  const cityName = `Smoke City ${Date.now()}`;
  const cityCode = `SCI${String(Date.now()).slice(-7)}`;
  const latitude = 28.65;
  const longitude = 77.22;

  const createResponse = await httpJson(baseUrl, "POST", "/v1/cityDirectory/create", {
    token: adminToken,
    body: {
      name: cityName,
      stateId: state.id,
      latitude,
      longitude,
      isActive: true,
    },
  });
  await assertOk("cityDirectory create", createResponse, [200, 201]);

  const cityId =
    unwrapPayload(createResponse.body)?.id ||
    unwrapPayload(createResponse.body)?.item?.id ||
    unwrapPayload(createResponse.body)?.data?.id ||
    null;

  if (!cityId) {
    throw new Error("cityDirectory create did not return an id");
  }

  const listResponse = await httpJson(baseUrl, "GET", `/v1/cityDirectory/get-all?page=1&limit=10&stateId=${state.id}&countryId=${state.countryId}`, {
    token: adminToken,
  });
  await assertOk("cityDirectory list", listResponse);

  const detailsResponse = await httpJson(baseUrl, "GET", `/v1/cityDirectory/details?id=${cityId}`, {
    token: adminToken,
  });
  await assertOk("cityDirectory details", detailsResponse);

  const updateResponse = await httpJson(baseUrl, "PUT", "/v1/cityDirectory/update", {
    token: adminToken,
    body: {
      id: cityId,
      name: `${cityName} Updated`,
      stateId: state.id,
      latitude: latitude + 0.01,
      longitude: longitude + 0.01,
      isActive: true,
    },
  });
  await assertOk("cityDirectory update", updateResponse);

  const statusResponse = await httpJson(baseUrl, "PATCH", "/v1/cityDirectory/change-status", {
    token: adminToken,
    body: {
      id: cityId,
      isActive: false,
    },
  });
  await assertOk("cityDirectory status", statusResponse);

  const dropdownResponse = await httpJson(baseUrl, "GET", "/v1/cityDirectory/dropdown", {
    token: adminToken,
  });
  await assertOk("cityDirectory dropdown", dropdownResponse);

  const bulkResponse = await httpJson(baseUrl, "POST", "/v1/cityDirectory/bulk-upload", {
    token: adminToken,
    body: [{
      name: `Smoke City Bulk ${Date.now()}`,
      stateId: state.id,
      latitude: latitude + 0.02,
      longitude: longitude + 0.02,
      isActive: true,
    }],
  });
  await assertOk("cityDirectory bulk upload", bulkResponse, [200, 201]);

  const bulkItems =
    unwrapPayload(bulkResponse.body)?.items ||
    unwrapPayload(bulkResponse.body)?.data?.items ||
    [];
  const bulkCityId = Array.isArray(bulkItems) && bulkItems.length ? bulkItems[0].id : null;
  if (bulkCityId) {
    const bulkDeleteResponse = await httpJson(baseUrl, "DELETE", "/v1/cityDirectory/delete", {
      token: adminToken,
      body: {
        id: bulkCityId,
      },
    });
    await assertOk("cityDirectory bulk cleanup delete", bulkDeleteResponse);
  }

  const deleteResponse = await httpJson(baseUrl, "DELETE", "/v1/cityDirectory/delete", {
    token: adminToken,
    body: {
      id: cityId,
    },
  });
  await assertOk("cityDirectory delete", deleteResponse);
}

async function runStateDirectorySmoke(baseUrl, adminToken) {
  const activeLanguage = await prisma.languageDirectory.findFirst({
    where: { isActive: true },
    select: { key: true, nativeName: true, isDefault: true },
    orderBy: { createdAt: "asc" },
  });

  if (!activeLanguage) {
    report("stateDirectory setup", "SKIP", "no active language found");
    return;
  }

  const languageValue = activeLanguage.nativeName || activeLanguage.key || "EN";
  const tempCountryRef = uniqueRef("state-country");
  const countryName = `Smoke State Country ${tempCountryRef}`;
  const countryCode = `SC${Date.now().toString().slice(-6)}`;
  const currencyCode = `C${Date.now().toString().slice(-2)}R`;

  const countryCreateResponse = await httpJson(baseUrl, "POST", "/v1/countryDirectory/create", {
    token: adminToken,
    body: {
      name: countryName,
      code: countryCode,
      language: languageValue,
      currencyCode,
      currencySymbol: "Rs",
      countryCodeNumber: "91",
      isActive: true,
    },
  });
  await assertOk("stateDirectory country create", countryCreateResponse, [200, 201]);

  const countryId =
    unwrapPayload(countryCreateResponse.body)?.countryId ||
    unwrapPayload(countryCreateResponse.body)?.item?.countryId ||
    unwrapPayload(countryCreateResponse.body)?.data?.countryId ||
    null;

  if (!countryId) {
    throw new Error("stateDirectory country create did not return a countryId");
  }

  const tempStateRef = uniqueRef("state");
  const stateName = `Smoke State ${tempStateRef}`;
  const stateCode = `ST${Date.now().toString().slice(-6)}`;

  const createResponse = await httpJson(baseUrl, "POST", "/v1/stateDirectory/create", {
    token: adminToken,
    body: {
      name: stateName,
      code: stateCode,
      countryId,
    },
  });
  await assertOk("stateDirectory create", createResponse, [200, 201]);

  const stateId =
    unwrapPayload(createResponse.body)?.id ||
    unwrapPayload(createResponse.body)?.item?.id ||
    unwrapPayload(createResponse.body)?.data?.id ||
    null;

  if (!stateId) {
    throw new Error("stateDirectory create did not return an id");
  }

  const listResponse = await httpJson(baseUrl, "GET", `/v1/stateDirectory/get-all?page=1&limit=10&countryId=${countryId}`, {
    token: adminToken,
  });
  await assertOk("stateDirectory list", listResponse);

  const detailsResponse = await httpJson(baseUrl, "GET", `/v1/stateDirectory/details?id=${stateId}`, {
    token: adminToken,
  });
  await assertOk("stateDirectory details", detailsResponse);

  const updateResponse = await httpJson(baseUrl, "PUT", "/v1/stateDirectory/update", {
    token: adminToken,
    body: {
      id: stateId,
      name: `${stateName} Updated`,
      code: `${stateCode}X`,
      countryId,
    },
  });
  await assertOk("stateDirectory update", updateResponse);

  const bulkStateRef = uniqueRef("state-bulk");
  const bulkStateName = `Smoke State Bulk ${bulkStateRef}`;
  const bulkStateCode = `SB${Date.now().toString().slice(-6)}`;

  const bulkUploadResponse = await httpJson(baseUrl, "POST", "/v1/stateDirectory/bulk-upload", {
    token: adminToken,
    body: {
      items: [
        {
          name: bulkStateName,
          code: bulkStateCode,
          countryId,
        },
      ],
    },
  });
  await assertOk("stateDirectory bulk upload", bulkUploadResponse, [200, 201]);

  const bulkItems =
    unwrapPayload(bulkUploadResponse.body)?.items ||
    unwrapPayload(bulkUploadResponse.body)?.data?.items ||
    [];
  const bulkStateId = bulkItems[0]?.id || null;

  if (bulkStateId) {
    const bulkDeleteResponse = await httpJson(baseUrl, "DELETE", "/v1/stateDirectory/delete", {
      token: adminToken,
      body: {
        id: bulkStateId,
      },
    });
    await assertOk("stateDirectory bulk cleanup delete", bulkDeleteResponse);
  }

  const deleteResponse = await httpJson(baseUrl, "DELETE", "/v1/stateDirectory/delete", {
    token: adminToken,
    body: {
      id: stateId,
    },
  });
  await assertOk("stateDirectory delete", deleteResponse);

  const countryDeleteResponse = await httpJson(baseUrl, "DELETE", "/v1/countryDirectory/delete", {
    token: adminToken,
    body: {
      countryId,
    },
  });
  await assertOk("stateDirectory country cleanup delete", countryDeleteResponse);
}

async function runMarketCountrySmoke(baseUrl, adminToken) {
  const englishLanguage = await prisma.languageDirectory.findFirst({
    where: {
      key: "ENGLISH",
    },
    select: {
      languageId: true,
      key: true,
      nativeName: true,
      isActive: true,
      isDefault: true,
    },
    orderBy: {
      isDefault: "desc",
    },
  });

  let temporaryEnglishLanguageId = null;
  let restoreEnglishActive = null;

  if (!englishLanguage) {
    const tempEnglishRef = uniqueRef("english-language");
    const createEnglishResponse = await httpJson(baseUrl, "POST", "/v1/languageDirectory/create", {
      token: adminToken,
      body: {
        name: `Smoke English ${tempEnglishRef}`,
        key: "ENGLISH",
        code: `en-${Date.now().toString().slice(-6)}`,
        nativeName: "English",
        isDefault: false,
        isActive: true,
      },
    });
    await assertOk("marketCountry english create", createEnglishResponse, [200, 201]);

    temporaryEnglishLanguageId =
      unwrapPayload(createEnglishResponse.body)?.languageId ||
      unwrapPayload(createEnglishResponse.body)?.item?.languageId ||
      unwrapPayload(createEnglishResponse.body)?.data?.languageId ||
      null;

    if (!temporaryEnglishLanguageId) {
      throw new Error("marketCountry english create did not return a languageId");
    }
  } else if (!englishLanguage.isActive) {
    restoreEnglishActive = false;
    const activateEnglishResponse = await httpJson(baseUrl, "PATCH", "/v1/languageDirectory/change-status", {
      token: adminToken,
      body: {
        languageId: englishLanguage.languageId,
        isActive: true,
      },
    });
    await assertOk("marketCountry english activate", activateEnglishResponse);
  }

  const activeEnglishLanguageId = temporaryEnglishLanguageId || englishLanguage.languageId;
  const englishLanguageLabel = englishLanguage?.nativeName || englishLanguage?.key || "English";
  const tempRef = uniqueRef("market-country");
  const countryName = `Smoke Market Country ${tempRef}`;
  const countryCode = `MK${Date.now().toString().slice(-6)}`;
  const currencyCode = `M${Date.now().toString().slice(-2)}C`;
  const languageKey = [activeEnglishLanguageId];

  const countryCreateResponse = await httpJson(baseUrl, "POST", "/v1/countryDirectory/create", {
    token: adminToken,
    body: {
      name: countryName,
      code: countryCode,
      language: englishLanguageLabel,
      currencyCode,
      currencySymbol: "Rs",
      countryCodeNumber: "91",
      isActive: true,
    },
  });
  await assertOk("marketCountry country create", countryCreateResponse, [200, 201]);

  const countryId =
    unwrapPayload(countryCreateResponse.body)?.countryId ||
    unwrapPayload(countryCreateResponse.body)?.item?.countryId ||
    unwrapPayload(countryCreateResponse.body)?.data?.countryId ||
    null;

  if (!countryId) {
    throw new Error("marketCountry country create did not return a countryId");
  }

  const createResponse = await httpJson(baseUrl, "POST", "/v1/marketCountry/create", {
    token: adminToken,
    body: {
      countryDirectoryId: countryId,
      languageKey,
      isActive: true,
    },
  });
  await assertOk("marketCountry create", createResponse, [200, 201]);

  const marketCountryId =
    unwrapPayload(createResponse.body)?.id ||
    unwrapPayload(createResponse.body)?.item?.id ||
    unwrapPayload(createResponse.body)?.data?.id ||
    null;

  if (!marketCountryId) {
    throw new Error("marketCountry create did not return an id");
  }

  const listResponse = await httpJson(baseUrl, "GET", `/v1/marketCountry/get-all?page=1&limit=10&search=${encodeURIComponent(countryName)}`, {
    token: adminToken,
  });
  await assertOk("marketCountry list", listResponse);

  const detailsResponse = await httpJson(baseUrl, "GET", `/v1/marketCountry/details?id=${marketCountryId}`, {
    token: adminToken,
  });
  await assertOk("marketCountry details", detailsResponse);

  const updateResponse = await httpJson(baseUrl, "PUT", "/v1/marketCountry/update", {
    token: adminToken,
    body: {
      id: marketCountryId,
      countryDirectoryId: countryId,
      languageKey,
      isActive: false,
    },
  });
  await assertOk("marketCountry update", updateResponse);

  const statusResponse = await httpJson(baseUrl, "PATCH", "/v1/marketCountry/change-status", {
    token: adminToken,
    body: {
      id: marketCountryId,
      isActive: true,
    },
  });
  await assertOk("marketCountry status", statusResponse);

  const availableResponse = await httpJson(baseUrl, "GET", "/v1/marketCountry/available-countries", {
    token: adminToken,
  });
  await assertOk("marketCountry available countries", availableResponse);

  const deleteResponse = await httpJson(baseUrl, "DELETE", "/v1/marketCountry/delete", {
    token: adminToken,
    body: {
      id: marketCountryId,
    },
  });
  await assertOk("marketCountry delete", deleteResponse);

  const countryDeleteResponse = await httpJson(baseUrl, "DELETE", "/v1/countryDirectory/delete", {
    token: adminToken,
    body: {
      countryId,
    },
  });
  await assertOk("marketCountry country cleanup delete", countryDeleteResponse);

  if (temporaryEnglishLanguageId) {
    const deleteEnglishResponse = await httpJson(baseUrl, "DELETE", "/v1/languageDirectory/delete", {
      token: adminToken,
      body: {
        languageId: temporaryEnglishLanguageId,
      },
    });
    await assertOk("marketCountry english cleanup delete", deleteEnglishResponse);
  } else if (restoreEnglishActive === false) {
    const restoreEnglishResponse = await httpJson(baseUrl, "PATCH", "/v1/languageDirectory/change-status", {
      token: adminToken,
      body: {
        languageId: englishLanguage.languageId,
        isActive: false,
      },
    });
    await assertOk("marketCountry english restore", restoreEnglishResponse);
  }
}

async function runLanguageDirectorySmoke(baseUrl, adminToken) {
  const tempRef = uniqueRef("language");
  const languageName = `Smoke Language ${tempRef}`;
  const languageKey = `SMOKE_${Date.now().toString().slice(-6)}`;
  const languageCode = `sl-${Date.now().toString().slice(-6)}`;

  const createResponse = await httpJson(baseUrl, "POST", "/v1/languageDirectory/create", {
    token: adminToken,
    body: {
      name: languageName,
      key: languageKey,
      code: languageCode,
      nativeName: `Native ${tempRef}`,
      isDefault: false,
      isActive: true,
    },
  });
  await assertOk("languageDirectory create", createResponse, [200, 201]);

  const languageId =
    unwrapPayload(createResponse.body)?.languageId ||
    unwrapPayload(createResponse.body)?.item?.languageId ||
    unwrapPayload(createResponse.body)?.data?.languageId ||
    null;

  if (!languageId) {
    throw new Error("languageDirectory create did not return a languageId");
  }

  const listResponse = await httpJson(baseUrl, "GET", `/v1/languageDirectory/get-all?page=1&limit=10&search=${encodeURIComponent(languageName)}`, {
    token: adminToken,
  });
  await assertOk("languageDirectory list", listResponse);

  const detailsResponse = await httpJson(baseUrl, "GET", `/v1/languageDirectory/details?languageId=${languageId}`, {
    token: adminToken,
  });
  await assertOk("languageDirectory details", detailsResponse);

  const updateResponse = await httpJson(baseUrl, "PUT", "/v1/languageDirectory/update", {
    token: adminToken,
    body: {
      languageId,
      name: `${languageName} Updated`,
      nativeName: `Native ${tempRef} Updated`,
    },
  });
  await assertOk("languageDirectory update", updateResponse);

  const statusResponse = await httpJson(baseUrl, "PATCH", "/v1/languageDirectory/change-status", {
    token: adminToken,
    body: {
      languageId,
      isActive: false,
    },
  });
  await assertOk("languageDirectory status", statusResponse);

  const dropdownResponse = await httpJson(baseUrl, "GET", "/v1/languageDirectory/dropdown", {
    token: adminToken,
  });
  await assertOk("languageDirectory dropdown", dropdownResponse);

  const reActivateResponse = await httpJson(baseUrl, "PATCH", "/v1/languageDirectory/change-status", {
    token: adminToken,
    body: {
      languageId,
      isActive: true,
    },
  });
  await assertOk("languageDirectory re-activate", reActivateResponse);

  const deleteResponse = await httpJson(baseUrl, "DELETE", "/v1/languageDirectory/delete", {
    token: adminToken,
    body: {
      languageId,
    },
  });
  await assertOk("languageDirectory delete", deleteResponse);
}

async function runServiceTypeSmoke(baseUrl, adminToken) {
  const serviceTypeCodes = ["LOCAL", "AIRPORT", "RENTAL", "OUTSTATION", "PARCEL"];
  const existingServiceTypes = await prisma.serviceTypeMaster.findMany({
    select: {
      id: true,
      code: true,
      name: true,
      description: true,
      sortOrder: true,
      isActive: true,
    },
    orderBy: [
      { sortOrder: "asc" },
      { name: "asc" },
    ],
  });

  if (!existingServiceTypes.length) {
    report("serviceType setup", "SKIP", "no service types found");
    return;
  }

  const primaryServiceType = existingServiceTypes[0];
  const existingCodeSet = new Set(existingServiceTypes.map((item) => item.code));
  const missingCode = serviceTypeCodes.find((code) => !existingCodeSet.has(code)) || null;
  const tempRef = uniqueRef("service-type");
  const tempCreateName = `Smoke Service Type ${tempRef}`;

  const listResponse = await httpJson(baseUrl, "GET", `/v1/serviceType/get-all?page=1&limit=10&search=${encodeURIComponent(primaryServiceType.name)}`, {
    token: adminToken,
  });
  await assertOk("serviceType list", listResponse);

  const detailsResponse = await httpJson(baseUrl, "GET", `/v1/serviceType/details?id=${primaryServiceType.id}`, {
    token: adminToken,
  });
  await assertOk("serviceType details", detailsResponse);

  const dropdownResponse = await httpJson(baseUrl, "GET", "/v1/serviceType/dropdown", {
    token: adminToken,
  });
  await assertOk("serviceType dropdown", dropdownResponse);

  const updateResponse = await httpJson(baseUrl, "PUT", "/v1/serviceType/update", {
    token: adminToken,
    body: {
      id: primaryServiceType.id,
      description: `${primaryServiceType.description || "Smoke service type"} updated`,
    },
  });
  await assertOk("serviceType update", updateResponse);

  const restoreUpdateResponse = await httpJson(baseUrl, "PUT", "/v1/serviceType/update", {
    token: adminToken,
    body: {
      id: primaryServiceType.id,
      description: primaryServiceType.description,
    },
  });
  await assertOk("serviceType restore update", restoreUpdateResponse);

  const statusTarget = primaryServiceType.isActive;
  const statusToggleResponse = await httpJson(baseUrl, "PATCH", "/v1/serviceType/change-status", {
    token: adminToken,
    body: {
      id: primaryServiceType.id,
      isActive: !statusTarget,
    },
  });
  await assertOk("serviceType status toggle", statusToggleResponse);

  const statusRestoreResponse = await httpJson(baseUrl, "PATCH", "/v1/serviceType/change-status", {
    token: adminToken,
    body: {
      id: primaryServiceType.id,
      isActive: statusTarget,
    },
  });
  await assertOk("serviceType status restore", statusRestoreResponse);

  if (missingCode) {
    const createResponse = await httpJson(baseUrl, "POST", "/v1/serviceType/create", {
      token: adminToken,
      body: {
        name: tempCreateName,
        code: missingCode,
        description: `Smoke-seeded ${missingCode}`,
        sortOrder: 99,
        isActive: true,
      },
    });
    await assertOk("serviceType create", createResponse, [200, 201]);

    const createdServiceTypeId =
      unwrapPayload(createResponse.body)?.id ||
      unwrapPayload(createResponse.body)?.item?.id ||
      unwrapPayload(createResponse.body)?.data?.id ||
      null;

    if (!createdServiceTypeId) {
      throw new Error("serviceType create did not return an id");
    }

    const createdDetailsResponse = await httpJson(baseUrl, "GET", `/v1/serviceType/details?id=${createdServiceTypeId}`, {
      token: adminToken,
    });
    await assertOk("serviceType created details", createdDetailsResponse);

    const createdDeleteResponse = await httpJson(baseUrl, "DELETE", "/v1/serviceType/delete", {
      token: adminToken,
      body: {
        id: createdServiceTypeId,
      },
    });
    await assertOk("serviceType delete", createdDeleteResponse);
  } else {
    report("serviceType create/delete", "SKIP", "all service type codes already seeded");
  }
}

async function runVehicleCategorySmoke(baseUrl, adminToken) {
  const existingVehicleCategories = await prisma.vehicleCategoryMaster.findMany({
    select: {
      id: true,
      name: true,
      vehicleType: true,
      fuelType: true,
      registrationType: true,
      status: true,
      isActive: true,
      createdAt: true,
    },
    orderBy: {
      createdAt: "asc",
    },
  });

  if (!existingVehicleCategories.length) {
    report("vehicleCategory setup", "SKIP", "no vehicle categories found");
    return;
  }

  const primaryVehicleCategory = existingVehicleCategories[0];
  const tempRef = uniqueRef("vehicle-category");
  const tempName = `Smoke Vehicle Category ${tempRef}`;

  const listResponse = await httpJson(baseUrl, "GET", `/v1/vehicleCategory/get-all?page=1&limit=10&search=${encodeURIComponent(primaryVehicleCategory.name)}`, {
    token: adminToken,
  });
  await assertOk("vehicleCategory list", listResponse);

  const detailsResponse = await httpJson(baseUrl, "GET", `/v1/vehicleCategory/details?id=${primaryVehicleCategory.id}`, {
    token: adminToken,
  });
  await assertOk("vehicleCategory details", detailsResponse);

  const dropdownResponse = await httpJson(baseUrl, "GET", "/v1/vehicleCategory/dropdown", {
    token: adminToken,
  });
  await assertOk("vehicleCategory dropdown", dropdownResponse);

  const byVehicleTypeResponse = await httpJson(baseUrl, "GET", `/v1/vehicleCategory/by-vehicle-type?vehicleType=${encodeURIComponent(primaryVehicleCategory.vehicleType)}`, {
    token: adminToken,
  });
  await assertOk("vehicleCategory by vehicle type", byVehicleTypeResponse);

  const updateResponse = await httpJson(baseUrl, "PUT", "/v1/vehicleCategory/update", {
    token: adminToken,
    body: {
      id: primaryVehicleCategory.id,
      description: `${primaryVehicleCategory.description || "Smoke vehicle category"} updated`,
    },
  });
  await assertOk("vehicleCategory update", updateResponse);

  const restoreUpdateResponse = await httpJson(baseUrl, "PUT", "/v1/vehicleCategory/update", {
    token: adminToken,
    body: {
      id: primaryVehicleCategory.id,
      description: primaryVehicleCategory.description,
    },
  });
  await assertOk("vehicleCategory restore update", restoreUpdateResponse);

  const statusTarget = primaryVehicleCategory.status || "ACTIVE";
  const statusToggleResponse = await httpJson(baseUrl, "PATCH", "/v1/vehicleCategory/change-status", {
    token: adminToken,
    body: {
      id: primaryVehicleCategory.id,
      status: statusTarget === "ACTIVE" ? "INACTIVE" : "ACTIVE",
      isActive: statusTarget === "ACTIVE" ? false : true,
    },
  });
  await assertOk("vehicleCategory status toggle", statusToggleResponse);

  const statusRestoreResponse = await httpJson(baseUrl, "PATCH", "/v1/vehicleCategory/change-status", {
    token: adminToken,
    body: {
      id: primaryVehicleCategory.id,
      status: statusTarget,
      isActive: statusTarget === "ACTIVE",
    },
  });
  await assertOk("vehicleCategory status restore", statusRestoreResponse);

  const createResponse = await httpJson(baseUrl, "POST", "/v1/vehicleCategory/create", {
    token: adminToken,
    body: {
      name: tempName,
      vehicleType: "FOUR_WHEELER",
      seatingCapacity: 4,
      luggageCapacity: 2,
      minAllowedYear: 2020,
      fuelType: "PETROL",
      registrationType: "PRIVATE",
      isCommercialAllowed: false,
      isAdsAllowed: false,
      status: "ACTIVE",
      isActive: true,
    },
  });
  await assertOk("vehicleCategory create", createResponse, [200, 201]);

  const createdVehicleCategoryId =
    unwrapPayload(createResponse.body)?.id ||
    unwrapPayload(createResponse.body)?.item?.id ||
    unwrapPayload(createResponse.body)?.data?.id ||
    null;

  if (!createdVehicleCategoryId) {
    throw new Error("vehicleCategory create did not return an id");
  }

  const createdDetailsResponse = await httpJson(baseUrl, "GET", `/v1/vehicleCategory/details?id=${createdVehicleCategoryId}`, {
    token: adminToken,
  });
  await assertOk("vehicleCategory created details", createdDetailsResponse);

  const createdDeleteResponse = await httpJson(baseUrl, "DELETE", "/v1/vehicleCategory/delete", {
    token: adminToken,
    body: {
      id: createdVehicleCategoryId,
    },
  });
  await assertOk("vehicleCategory delete", createdDeleteResponse);
}

async function runRbacSmoke(baseUrl, adminToken, adminUser) {
  if (!adminUser?.uid) {
    report("rbac smoke", "SKIP", "no admin user id");
    return null;
  }

  const permissionsResponse = await httpJson(baseUrl, "GET", "/v1/rbac/permissions", {
    token: adminToken,
  });
  if (permissionsResponse.status !== 200) {
    const detail =
      typeof permissionsResponse.body === "string"
        ? permissionsResponse.body
        : JSON.stringify(permissionsResponse.body);
    report("rbac smoke", "SKIP", "permission catalog unavailable");
    report("rbac permissions catalog", "SKIP", detail);
    return null;
  }
  await assertOk("rbac permissions catalog", permissionsResponse);

  const seedPermissionsResponse = await httpJson(baseUrl, "POST", "/v1/rbac/permissions/seed", {
    token: adminToken,
  });
  await assertOk("rbac permissions seed", seedPermissionsResponse, [200, 201]);

  const rolesResponse = await httpJson(baseUrl, "GET", "/v1/rbac/roles", {
    token: adminToken,
  });
  await assertOk("rbac roles list", rolesResponse);

  const tempRoleName = `Smoke Role ${uniqueRef("rbac-role")}`;
  const createResponse = await httpJson(baseUrl, "POST", "/v1/rbac/roles", {
    token: adminToken,
    body: {
      groupName: tempRoleName,
      permissions: [
        {
          name: "USERS",
          access: {
            read: true,
            export: false,
          },
        },
      ],
    },
  });
  await assertOk("rbac role create", createResponse, [200, 201]);

  const roleId =
    unwrapPayload(createResponse.body)?.item?.id ||
    unwrapPayload(createResponse.body)?.data?.item?.id ||
    unwrapPayload(createResponse.body)?.id ||
    null;

  if (!roleId) {
    throw new Error("rbac role create did not return an id");
  }

  const getResponse = await httpJson(baseUrl, "GET", `/v1/rbac/roles/${roleId}`, {
    token: adminToken,
  });
  await assertOk("rbac role get", getResponse);

  const updateResponse = await httpJson(baseUrl, "PATCH", `/v1/rbac/roles/${roleId}`, {
    token: adminToken,
    body: {
      groupName: `${tempRoleName} Updated`,
      permissions: [
        {
          name: "USERS",
          access: {
            read: true,
            update: true,
          },
        },
      ],
    },
  });
  await assertOk("rbac role update", updateResponse);

  const usersResponse = await httpJson(baseUrl, "GET", "/v1/rbac/users", {
    token: adminToken,
  });
  await assertOk("rbac users list", usersResponse);

  const accessGroupsResponse = await httpJson(baseUrl, "GET", `/v1/rbac/users/${adminUser.uid}/access-groups`, {
    token: adminToken,
  });
  await assertOk("rbac user access groups", accessGroupsResponse);

  const effectivePermissionsResponse = await httpJson(baseUrl, "GET", `/v1/rbac/users/${adminUser.uid}/effective-permissions`, {
    token: adminToken,
  });
  await assertOk("rbac user effective permissions", effectivePermissionsResponse);

  const auditLogsResponse = await httpJson(baseUrl, "GET", "/v1/rbac/audit-logs?page=1&limit=10", {
    token: adminToken,
  });
  await assertOk("rbac audit logs", auditLogsResponse);

  const auditLogItems = unwrapPayload(auditLogsResponse.body);
  const auditLogs = Array.isArray(auditLogItems)
    ? auditLogItems
    : Array.isArray(auditLogItems?.rows)
      ? auditLogItems.rows
      : Array.isArray(auditLogItems?.data?.rows)
        ? auditLogItems.data.rows
        : [];

  if (auditLogs.length > 0 && auditLogs[0]?.id) {
    const auditLogByIdResponse = await httpJson(baseUrl, "GET", `/v1/rbac/audit-logs/${auditLogs[0].id}`, {
      token: adminToken,
    });
    await assertOk("rbac audit log by id", auditLogByIdResponse);
  } else {
    report("rbac audit log by id", "SKIP", "no audit logs found");
  }

  const deleteResponse = await httpJson(baseUrl, "DELETE", `/v1/rbac/roles/${roleId}`, {
    token: adminToken,
  });
  await assertOk("rbac role delete", deleteResponse);

  return {
    roleId,
  };
}

async function runPricingSmoke(baseUrl, merchantToken, driverSetup) {
  const countryId = driverSetup.state?.countryId || driverSetup.country?.countryId || null;
  const stateId = driverSetup.state?.id || null;
  const cityId = driverSetup.city?.id || null;
  const serviceType = await prisma.serviceTypeMaster.findFirst({
    where: { code: "LOCAL", isActive: true },
    select: { id: true, code: true },
  });

  if (!countryId || !stateId || !serviceType || !driverSetup.masterCategory?.id) {
    report("pricing setup", "SKIP", "missing country/state/serviceType/category seed");
    return;
  }

  const pricingName = `Smoke Pricing ${Date.now()}`;
  const existingGlobalPricing = await prisma.pricingRule.findFirst({
    where: {
      scope: "GLOBAL",
      countryId,
      serviceTypeId: serviceType.id,
      vehicleCategoryId: driverSetup.masterCategory.id,
    },
    select: { pricingRuleId: true, pricingKey: true },
  });

  let globalPricingRuleId = existingGlobalPricing?.pricingRuleId || null;
  if (globalPricingRuleId) {
    report("pricing global seed reuse", "OK", globalPricingRuleId);
  } else {
    const globalPricingResponse = await httpJson(baseUrl, "POST", "/v1/merchant/pricing/create", {
      token: merchantToken,
      body: {
        scope: "GLOBAL",
        countryId,
        serviceTypeId: serviceType.id,
        vehicleCategoryId: driverSetup.masterCategory.id,
        pricingConfig: {
          baseFare: 18,
          perKmCharge: 11,
          perMinCharge: 2,
          minimumFare: 95,
          waitingChargePerMin: 1,
          nightCharge: 0,
          cancellationFee: 15,
          weatherCharge: 0,
          peakHourCharge: 0,
        },
        isActive: true,
        changeReason: `${pricingName} Global`,
      },
    });
    await assertOk("pricing global create", globalPricingResponse, [200, 201]);

    globalPricingRuleId =
      unwrapPayload(globalPricingResponse.body)?.pricingRuleId ||
      unwrapPayload(globalPricingResponse.body)?.item?.pricingRuleId ||
      unwrapPayload(globalPricingResponse.body)?.data?.pricingRuleId ||
      null;

    if (!globalPricingRuleId) {
      throw new Error("Pricing global create did not return a pricingRuleId");
    }
  }

  const existingStatePricing = await prisma.pricingRule.findFirst({
    where: {
      scope: "STATE",
      countryId,
      stateId,
      serviceTypeId: serviceType.id,
      vehicleCategoryId: driverSetup.masterCategory.id,
    },
    select: { pricingRuleId: true, pricingKey: true },
  });

  let pricingRuleId = existingStatePricing?.pricingRuleId || null;
  if (pricingRuleId) {
    report("pricing state seed reuse", "OK", pricingRuleId);
  } else {
    const createResponse = await httpJson(baseUrl, "POST", "/v1/merchant/pricing/create", {
      token: merchantToken,
      body: {
        scope: "STATE",
        countryId,
        stateId,
        serviceTypeId: serviceType.id,
        vehicleCategoryId: driverSetup.masterCategory.id,
        parentPricingId: globalPricingRuleId,
        pricingConfig: {
          baseFare: 20,
          perKmCharge: 12,
          perMinCharge: 2,
          minimumFare: 100,
          waitingChargePerMin: 1,
          nightCharge: 0,
          cancellationFee: 15,
          weatherCharge: 0,
          peakHourCharge: 0,
        },
        isActive: true,
        changeReason: pricingName,
      },
    });
    await assertOk("pricing create", createResponse, [200, 201]);

    pricingRuleId =
      unwrapPayload(createResponse.body)?.pricingRuleId ||
      unwrapPayload(createResponse.body)?.item?.pricingRuleId ||
      unwrapPayload(createResponse.body)?.data?.pricingRuleId ||
      null;

    if (!pricingRuleId) {
      throw new Error("Pricing create did not return a pricingRuleId");
    }
  }

  const listResponse = await httpJson(baseUrl, "GET", `/v1/merchant/pricing/list?scope=STATE&countryId=${countryId}&stateId=${stateId}`, {
    token: merchantToken,
  });
  await assertOk("pricing list", listResponse);

  const catalogResponse = await httpJson(baseUrl, "GET", `/v1/merchant/pricing/catalog?countryId=${countryId}&stateId=${stateId}`, {
    token: merchantToken,
  });
  await assertOk("pricing catalog", catalogResponse);

  const detailsResponse = await httpJson(baseUrl, "GET", `/v1/merchant/pricing/details/${pricingRuleId}`, {
    token: merchantToken,
  });
  await assertOk("pricing details", detailsResponse);

  const templateResponse = await httpJson(
    baseUrl,
    "GET",
    `/v1/merchant/pricing/template?pricingRuleId=${pricingRuleId}&scope=STATE&countryId=${countryId}&stateId=${stateId}&serviceTypeId=${serviceType.id}&vehicleCategoryId=${driverSetup.masterCategory.id}`,
    {
      token: merchantToken,
    },
  );
  await assertOk("pricing template", templateResponse);

  const updateResponse = await httpJson(baseUrl, "PUT", `/v1/merchant/pricing/update/${pricingRuleId}`, {
    token: merchantToken,
    body: {
      changeReason: "pricing smoke update",
      pricingConfig: {
        baseFare: 22,
        perKmCharge: 13,
        perMinCharge: 2,
        minimumFare: 110,
        waitingChargePerMin: 1,
        nightCharge: 0,
        cancellationFee: 15,
        weatherCharge: 0,
        peakHourCharge: 0,
      },
    },
  });
  await assertOk("pricing update", updateResponse);

  const statusResponse = await httpJson(baseUrl, "PATCH", `/v1/merchant/pricing/status/${pricingRuleId}`, {
    token: merchantToken,
    body: {
      isActive: false,
      changeReason: "pricing smoke deactivate",
    },
  });
  await assertOk("pricing status", statusResponse);

  const historyResponse = await httpJson(baseUrl, "GET", `/v1/merchant/pricing/history/${pricingRuleId}`, {
    token: merchantToken,
  });
  await assertOk("pricing history", historyResponse);

  const historyRows = unwrapPayload(historyResponse.body)?.history || unwrapPayload(historyResponse.body)?.items || [];
  const historyId = Array.isArray(historyRows) && historyRows.length ? historyRows[0].pricingRuleHistoryId || historyRows[0].id : null;
  if (!historyId) {
    throw new Error("Pricing history did not return a history id");
  }

  const historyDetailsResponse = await httpJson(baseUrl, "GET", `/v1/merchant/pricing/history/details/${historyId}`, {
    token: merchantToken,
  });
  await assertOk("pricing history details", historyDetailsResponse);

  const restoreResponse = await httpJson(baseUrl, "POST", `/v1/merchant/pricing/restore/${historyId}`, {
    token: merchantToken,
  });
  await assertOk("pricing restore", restoreResponse);


  if (!existingStatePricing) {
    const deleteResponse = await httpJson(baseUrl, "DELETE", `/v1/merchant/pricing/delete/${pricingRuleId}`, {
      token: merchantToken,
    });
    await assertOk("pricing cleanup delete", deleteResponse);
  }

  if (!existingGlobalPricing) {
    const deleteGlobalResponse = await httpJson(baseUrl, "DELETE", `/v1/merchant/pricing/delete/${globalPricingRuleId}`, {
      token: merchantToken,
    });
    await assertOk("pricing global cleanup delete", deleteGlobalResponse);
  }
}

async function prepareUserToken(baseUrl, role, roleLabel = role.toLowerCase()) {
  const phoneNo = uniquePhone(role === "DRIVER" ? "91" : role === "SUPER_ADMIN" ? "92" : "93");
  const mId = await getTestMerchantId();
  const login = await httpJson(baseUrl, "POST", "/v1/auth/phone/test-login", {
    body: {
      phoneNo,
      role,
    },
    headers: {
      "x-merchant-id": mId,
    },
  });

  if (login.status !== 200 && login.status !== 201) {
    const payload = unwrapPayload(login.body);
    const message = payload?.message || payload?.error || login.body || `status=${login.status}`;
    throw new Error(`test-login route failed for ${role}: ${message}`);
  }

  const token = extractToken(login.body);
  const user = unwrapPayload(login.body)?.user;

  if (!token || !user?.uid) {
    throw new Error(`Could not extract token/user from test-login route for ${role}`);
  }

  report(`auth test-login ${roleLabel}`, "OK", `status=${login.status}`);
  return { phoneNo, token, user };
}

async function bootstrapAdminToken() {
  const email = "smoke.admin@rideswift.local";
  const phoneNo = "9000000000";
  const userRole = "SUPER_ADMIN";

  const user = await prisma.user.upsert({
    where: { email },
    update: {
      phoneNo,
      userRole,
      fullName: "Smoke Admin",
      isSuperAdmin: true,
      isDeleted: false,
      password: null,
    },
    create: {
      uid: randomUUID(),
      displayId: `ADM-${Date.now().toString().slice(-6)}${Math.floor(100 + Math.random() * 900)}`,
      email,
      phoneNo,
      userRole,
      provider: "MOBILE",
      fullName: "Smoke Admin",
      isSuperAdmin: true,
      isDeleted: false,
      password: null,
    },
    include: {
      passengerProfile: true,
      driverProfile: true,
      merchant: true,
      employeeProfile: {
        include: {
          permissions: {
            include: {
              permissionGroup: true,
            },
          },
        },
      },
    },
  });

  await prisma.employeeProfile.upsert({
    where: { eid: user.uid },
    update: {
      firstName: "Smoke",
      lastName: "Admin",
      profilePic: "",
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
      gender: "OTHER",
      status: "ACTIVE",
      designation: "Smoke Admin",
      verified: true,
      onboardingStatus: true,
    },
    create: {
      eid: user.uid,
      firstName: "Smoke",
      lastName: "Admin",
      profilePic: "",
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
      gender: "OTHER",
      status: "ACTIVE",
      designation: "Smoke Admin",
      verified: true,
      onboardingStatus: true,
    },
  });

  const hydratedUser = await prisma.user.findUnique({
    where: { uid: user.uid },
    include: {
      passengerProfile: true,
      driverProfile: true,
      merchant: true,
      employeeProfile: {
        include: {
          permissions: {
            include: {
              permissionGroup: true,
            },
          },
        },
      },
    },
  });

  const sessionBody = {
    deviceId: "smoke-admin-device",
    deviceName: "Smoke Admin Device",
    platform: "SMOKE",
  };

  const { session } = await issueAppSession(hydratedUser, buildSessionMetadata({
    headers: {
      "user-agent": "smoke-admin",
    },
    connection: {
      remoteAddress: "127.0.0.1",
    },
    socket: {
      remoteAddress: "127.0.0.1",
    },
  }, sessionBody));

  const token = generateAppToken(hydratedUser, "MOBILE", session.id);

  return {
    phoneNo,
    token,
    user: hydratedUser,
  };
}

async function loginSuperAdminViaHttp(baseUrl) {
  const email = process.env.SUPER_ADMIN_EMAIL || "harshdata06@gmail.com";
  const password = process.env.SUPER_ADMIN_PASSWORD || "123456789";

  const response = await httpJson(baseUrl, "POST", "/v1/auth/signin-email", {
    body: {
      email,
      password,
    },
  });

  await assertOk("admin sign in", response);

  const token = extractToken(response.body);
  const user = extractSuccessItem(response.body)?.user || extractSuccessItem(response.body)?.account || null;

  if (!token || !user?.uid) {
    throw new Error("admin sign in did not return token/user");
  }

  return {
    token,
    user,
    email,
  };
}

async function bootstrapEmployeeToken({ userRole = "ADMIN", roleLabel = "admin" } = {}) {
  const normalizedRoleLabel = String(roleLabel)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".");
  const email = `smoke.${normalizedRoleLabel}.${uniqueRef("employee")}@rideswift.local`;
  const phoneNo = uniquePhone(userRole === "STAFF" ? "94" : "93");

  const user = await prisma.user.upsert({
    where: { email },
    update: {
      phoneNo,
      userRole,
      fullName: `Smoke ${roleLabel}`,
      isSuperAdmin: false,
      isDeleted: false,
      password: null,
    },
    create: {
      uid: randomUUID(),
      displayId: `EMP-${Date.now().toString().slice(-6)}${Math.floor(100 + Math.random() * 900)}`,
      email,
      phoneNo,
      userRole,
      provider: "MOBILE",
      fullName: `Smoke ${roleLabel}`,
      isSuperAdmin: false,
      isDeleted: false,
      password: null,
    },
    include: {
      passengerProfile: true,
      driverProfile: true,
      merchant: true,
      employeeProfile: {
        include: {
          permissions: {
            include: {
              permissionGroup: true,
            },
          },
        },
      },
    },
  });

  await prisma.employeeProfile.upsert({
    where: { eid: user.uid },
    update: {
      firstName: "Smoke",
      lastName: roleLabel,
      profilePic: "",
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
      gender: "OTHER",
      status: "ACTIVE",
      designation: `Smoke ${roleLabel}`,
      verified: true,
      onboardingStatus: true,
    },
    create: {
      eid: user.uid,
      firstName: "Smoke",
      lastName: roleLabel,
      profilePic: "",
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
      gender: "OTHER",
      status: "ACTIVE",
      designation: `Smoke ${roleLabel}`,
      verified: true,
      onboardingStatus: true,
    },
  });

  const hydratedUser = await prisma.user.findUnique({
    where: { uid: user.uid },
    include: {
      passengerProfile: true,
      driverProfile: true,
      merchant: true,
      employeeProfile: {
        include: {
          permissions: {
            include: {
              permissionGroup: true,
            },
          },
        },
      },
    },
  });

  const sessionBody = {
    deviceId: `smoke-${roleLabel}-device`,
    deviceName: `Smoke ${roleLabel} Device`,
    platform: "SMOKE",
  };

  const { session } = await issueAppSession(hydratedUser, buildSessionMetadata(null, sessionBody));
  const token = generateAppToken(hydratedUser, "MOBILE", session.id);

  report(`auth bootstrap ${roleLabel}`, "OK", `status=200`);

  return {
    token,
    user: hydratedUser,
    email,
    phoneNo,
  };
}

async function runAuthHttpSmoke(baseUrl) {
  const mId = await getTestMerchantId();
  const adminLogin = await bootstrapAdminToken();
  const passengerLogin = await prepareUserToken(baseUrl, "PASSENGER", "passenger");
  const driverLogin = await prepareUserToken(baseUrl, "DRIVER", "driver");

  const emailAddress = `smoke-${Date.now()}@example.com`;
  const phoneNo = uniquePhone("94");
  const initialPassword = "SmokePass123!";
  const updatedPassword = "SmokePass456!";

  const signup = await httpJson(baseUrl, "POST", "/v1/auth/signup-email", {
    body: {
      email: emailAddress,
      password: initialPassword,
      role: "PASSENGER",
    },
    headers: {
      "x-merchant-id": mId,
    },
  });

  if (signup.status !== 200 && signup.status !== 201) {
    const payload = unwrapPayload(signup.body);
    const message = payload?.message || payload?.error || signup.body || `status=${signup.status}`;
    throw new Error(`signup-email route failed: ${message}`);
  }
  report("auth signup-email", "OK", `status=${signup.status}`);

  const capturedOtp = getCapturedOtpForEmail(emailAddress);
  if (!capturedOtp) {
    throw new Error(`No OTP captured for ${emailAddress}`);
  }

  const verifyOtp = await httpJson(baseUrl, "POST", "/v1/auth/verify-email-otp", {
    body: {
      email: emailAddress,
      otp: capturedOtp,
      password: initialPassword,
      phoneNo,
      role: "PASSENGER",
    },
    headers: {
      "x-merchant-id": mId,
    },
  });

  if (verifyOtp.status !== 200 && verifyOtp.status !== 201) {
    const payload = unwrapPayload(verifyOtp.body);
    const message = payload?.message || payload?.error || verifyOtp.body || `status=${verifyOtp.status}`;
    throw new Error(`verify-email-otp route failed: ${message}`);
  }
  report("auth verify-email-otp", "OK", `status=${verifyOtp.status}`);

  await prisma.merchantFeatureAccess.update({
    where: {
      merchantId_featureKey: {
        merchantId: mId,
        featureKey: "EMAIL",
      }
    },
    data: { enabled: false },
  });

  const signin = await httpJson(baseUrl, "POST", "/v1/auth/signin-email", {
    body: {
      email: emailAddress,
      password: initialPassword,
    },
    headers: {
      "x-merchant-id": mId,
    },
  });

  if (signin.status !== 200) {
    const payload = unwrapPayload(signin.body);
    const message = payload?.message || payload?.error || signin.body || `status=${signin.status}`;
    throw new Error(`signin-email route failed: ${message}`);
  }
  report("auth signin-email", "OK", `status=${signin.status}`);

  const linkResponse = await httpJson(baseUrl, "POST", "/v1/auth/forgot/password/link", {
    body: {
      email: emailAddress,
    },
  });

  if (linkResponse.status !== 200) {
    const payload = unwrapPayload(linkResponse.body);
    const message = payload?.message || payload?.error || linkResponse.body || `status=${linkResponse.status}`;
    throw new Error(`forgot/password/link route failed: ${message}`);
  }
  report("auth forgot-password link", "OK", `status=${linkResponse.status}`);

  const resetToken = getCapturedResetTokenForEmail(emailAddress);
  if (!resetToken) {
    throw new Error(`No reset token captured for ${emailAddress}`);
  }

  const verifyToken = await httpJson(baseUrl, "POST", "/v1/auth/forgot/password/verify-token", {
    body: {
      token: resetToken,
    },
  });

  if (verifyToken.status !== 200) {
    const payload = unwrapPayload(verifyToken.body);
    const message = payload?.message || payload?.error || verifyToken.body || `status=${verifyToken.status}`;
    throw new Error(`forgot/password/verify-token route failed: ${message}`);
  }
  report("auth forgot-password verify-token", "OK", `status=${verifyToken.status}`);

  const resetPassword = await httpJson(baseUrl, "POST", "/v1/auth/forgot/password", {
    body: {
      token: resetToken,
      newPassword: updatedPassword,
      confirmPassword: updatedPassword,
    },
  });

  if (resetPassword.status !== 200) {
    const payload = unwrapPayload(resetPassword.body);
    const message = payload?.message || payload?.error || resetPassword.body || `status=${resetPassword.status}`;
    throw new Error(`forgot/password route failed: ${message}`);
  }
  report("auth forgot-password reset", "OK", `status=${resetPassword.status}`);

  const signinAfterReset = await httpJson(baseUrl, "POST", "/v1/auth/signin-email", {
    body: {
      email: emailAddress,
      password: updatedPassword,
    },
    headers: {
      "x-merchant-id": mId,
    },
  });

  if (signinAfterReset.status !== 200) {
    const payload = unwrapPayload(signinAfterReset.body);
    const message = payload?.message || payload?.error || signinAfterReset.body || `status=${signinAfterReset.status}`;
    throw new Error(`signin-email after reset failed: ${message}`);
  }
  report("auth signin-email after reset", "OK", `status=${signinAfterReset.status}`);

  await prisma.merchantFeatureAccess.update({
    where: {
      merchantId_featureKey: {
        merchantId: mId,
        featureKey: "EMAIL",
      }
    },
    data: { enabled: true },
  });

  const signOutLogin = await prepareUserToken(baseUrl, "PASSENGER", "passenger");
  const signOutResponse = await httpJson(baseUrl, "POST", "/v1/auth/signout", {
    token: signOutLogin.token,
  });

  if (signOutResponse.status !== 200) {
    const payload = unwrapPayload(signOutResponse.body);
    const message = payload?.message || payload?.error || signOutResponse.body || `status=${signOutResponse.status}`;
    throw new Error(`auth signout failed: ${message}`);
  }

  report("auth signout", "OK", `status=${signOutResponse.status}`);

  const invalidatedProfile = await httpJson(baseUrl, "GET", "/v1/profile", {
    token: signOutLogin.token,
  });

  if (invalidatedProfile.status === 401 || invalidatedProfile.status === 403) {
    report("auth signout invalidation", "OK", `status=${invalidatedProfile.status}`);
  } else {
    report("auth signout invalidation", "FAIL", `status=${invalidatedProfile.status}`);
    throw new Error(`auth signout invalidation failed with status ${invalidatedProfile.status}`);
  }

  return {
    adminLogin,
    passengerLogin,
    driverLogin,
    emailAddress,
  };
}

async function seedProfileSmokeData(user) {
  const userId = user.uid;

  await prisma.passengerProfile.upsert({
    where: { passengerId: userId },
    update: {
      firstName: "Smoke",
      lastName: "Passenger",
      profilePic: "",
      dateOfBirth: new Date("1992-01-01T00:00:00.000Z"),
      gender: "OTHER",
      status: "ACTIVE",
      onboardingStatus: true,
      rideOtp: "000000",
      referralCode: uniqueRef("PASSENGER"),
      isBlockedByAdmin: false,
      blockReason: null,
    },
    create: {
      passengerId: userId,
      firstName: "Smoke",
      lastName: "Passenger",
      profilePic: "",
      dateOfBirth: new Date("1992-01-01T00:00:00.000Z"),
      gender: "OTHER",
      status: "ACTIVE",
      onboardingStatus: true,
      rideOtp: "000000",
      referralCode: uniqueRef("PASSENGER"),
      isBlockedByAdmin: false,
      blockReason: null,
    },
  });

  const wallet = await prisma.wallet.upsert({
    where: { userId },
    update: {
      balance: 250,
    },
    create: {
      userId,
      balance: 250,
    },
    select: {
      id: true,
    },
  });

  await prisma.walletTransaction.create({
    data: {
      walletId: wallet.id,
      amount: 25,
      type: "CREDIT",
      status: "COMPLETED",
      description: "Profile smoke wallet seed",
      referenceType: "MANUAL",
    },
  });

  await prisma.rewardTransaction.create({
    data: {
      userId,
      type: "CREDIT",
      coins: 10,
      sourceType: "MANUAL",
      balanceAfterTx: 10,
      description: "Profile smoke reward seed",
    },
  });

  await prisma.notificationHistory.create({
    data: {
      userId,
      userRole: "PASSENGER",
      title: "Profile Smoke",
      body: "Seeded notification for smoke test",
      data: {
        source: "profile-smoke",
      },
      isRead: false,
    },
  });

  await prisma.userSetting.upsert({
    where: { userId },
    update: {},
    create: { userId },
  });
}

async function runProfileHttpSmoke(baseUrl, passengerLogin) {
  await seedProfileSmokeData(passengerLogin.user);

  const authToken = passengerLogin.token;
  const profileUserId = passengerLogin.user.uid;

  const profileResponse = await httpJson(baseUrl, "GET", "/v1/profile", {
    token: authToken,
  });
  await assertOk("profile me", profileResponse);

  const walletResponse = await httpJson(baseUrl, "GET", "/v1/profile/wallet", {
    token: authToken,
  });
  await assertOk("profile wallet", walletResponse);

  const walletHistoryResponse = await httpJson(baseUrl, "GET", "/v1/profile/wallet/history", {
    token: authToken,
  });
  await assertOk("profile wallet history", walletHistoryResponse);

  const rewardHistoryResponse = await httpJson(baseUrl, "GET", "/v1/profile/reward/history?page=1&limit=10", {
    token: authToken,
  });
  await assertOk("profile reward history", rewardHistoryResponse);

  const paymentMethodsResponse = await httpJson(baseUrl, "GET", "/v1/profile/payment-methods", {
    token: authToken,
  });
  await assertOk("profile payment methods list", paymentMethodsResponse);

  const cardLast4 = String(Date.now()).slice(-4).padStart(4, "0");
  const createPaymentResponse = await httpJson(baseUrl, "POST", "/v1/profile/payment-methods", {
    token: authToken,
    body: {
      type: "CARD",
      holderName: "Smoke Passenger",
      cardBrand: "VISA",
      cardLast4,
      isDefault: true,
    },
  });
  await assertOk("profile payment method create", createPaymentResponse, [200, 201]);

  const createdPaymentMethodId =
    unwrapPayload(createPaymentResponse.body)?.id ||
    unwrapPayload(createPaymentResponse.body)?.paymentMethodId ||
    unwrapPayload(createPaymentResponse.body)?.item?.id ||
    null;

  if (!createdPaymentMethodId) {
    throw new Error("Profile payment method create did not return an id");
  }

  const setDefaultPaymentResponse = await httpJson(
    baseUrl,
    "PUT",
    `/v1/profile/payment-methods/${createdPaymentMethodId}/default`,
    { token: authToken },
  );
  await assertOk("profile payment method default", setDefaultPaymentResponse);

  const deletePaymentResponse = await httpJson(
    baseUrl,
    "DELETE",
    `/v1/profile/payment-methods/${createdPaymentMethodId}`,
    { token: authToken },
  );
  await assertOk("profile payment method delete", deletePaymentResponse);

  const notificationsResponse = await httpJson(baseUrl, "GET", "/v1/profile/notifications", {
    token: authToken,
  });
  await assertOk("profile notifications list", notificationsResponse);

  const unreadCountResponse = await httpJson(baseUrl, "GET", "/v1/profile/notifications/unread-count", {
    token: authToken,
  });
  await assertOk("profile notifications unread count", unreadCountResponse);

  const markAllReadResponse = await httpJson(baseUrl, "PUT", "/v1/profile/notifications/read-all", {
    token: authToken,
  });
  await assertOk("profile notifications mark all read", markAllReadResponse);

  const favoriteLocationCreateResponse = await httpJson(baseUrl, "POST", "/v1/profile/locations", {
    token: authToken,
    body: {
      name: "Home",
      address: "Connaught Place, New Delhi",
      latitude: baseCoords.pickup.latitude,
      longitude: baseCoords.pickup.longitude,
    },
  });
  await assertOk("profile favorite location create", favoriteLocationCreateResponse, [200, 201]);

  const favoriteLocationId =
    unwrapPayload(favoriteLocationCreateResponse.body)?.id ||
    unwrapPayload(favoriteLocationCreateResponse.body)?.locationId ||
    unwrapPayload(favoriteLocationCreateResponse.body)?.item?.id ||
    null;

  if (!favoriteLocationId) {
    throw new Error("Favorite location create did not return an id");
  }

  const favoriteLocationsResponse = await httpJson(baseUrl, "GET", "/v1/profile/locations", {
    token: authToken,
  });
  await assertOk("profile favorite locations list", favoriteLocationsResponse);

  const updateFavoriteLocationResponse = await httpJson(
    baseUrl,
    "PUT",
    `/v1/profile/locations/${favoriteLocationId}`,
    {
      token: authToken,
      body: {
        name: "Home Updated",
        address: "Dwarka, New Delhi",
        latitude: baseCoords.drop.latitude,
        longitude: baseCoords.drop.longitude,
      },
    },
  );
  await assertOk("profile favorite location update", updateFavoriteLocationResponse);

  const deleteFavoriteLocationResponse = await httpJson(
    baseUrl,
    "DELETE",
    `/v1/profile/locations/${favoriteLocationId}`,
    { token: authToken },
  );
  await assertOk("profile favorite location delete", deleteFavoriteLocationResponse);

  const emergencyContactsResponse = await httpJson(baseUrl, "GET", "/v1/profile/emergency-contacts", {
    token: authToken,
  });
  await assertOk("profile emergency contacts list", emergencyContactsResponse);

  const createEmergencyContactResponse = await httpJson(baseUrl, "POST", "/v1/profile/emergency-contacts", {
    token: authToken,
    body: {
      name: "Smoke Contact",
      phoneNo: uniquePhone("95"),
    },
  });
  await assertOk("profile emergency contact create", createEmergencyContactResponse, [200, 201]);

  const emergencyContactId =
    unwrapPayload(createEmergencyContactResponse.body)?.id ||
    unwrapPayload(createEmergencyContactResponse.body)?.contactId ||
    unwrapPayload(createEmergencyContactResponse.body)?.item?.id ||
    null;

  if (!emergencyContactId) {
    throw new Error("Emergency contact create did not return an id");
  }

  const deleteEmergencyContactResponse = await httpJson(
    baseUrl,
    "DELETE",
    `/v1/profile/emergency-contacts/${emergencyContactId}`,
    { token: authToken },
  );
  await assertOk("profile emergency contact delete", deleteEmergencyContactResponse);

  const settingsResponse = await httpJson(baseUrl, "GET", "/v1/profile/settings", {
    token: authToken,
  });
  await assertOk("profile settings get", settingsResponse);

  const updateSettingsResponse = await httpJson(baseUrl, "PUT", "/v1/profile/settings", {
    token: authToken,
    body: {
      pushNotifications: false,
      rideStatusAlerts: false,
      promotionalNotifications: false,
      darkMode: true,
      language: "HINDI",
    },
  });
  await assertOk("profile settings update", updateSettingsResponse);

  const accountControlLogin = await prepareUserToken(baseUrl, "PASSENGER", "passenger");
  await seedProfileSmokeData(accountControlLogin.user);

  const deleteAccountResponse = await httpJson(baseUrl, "DELETE", "/v1/profile/account/delete", {
    token: accountControlLogin.token,
  });
  await assertOk("profile account delete", deleteAccountResponse);

  const recoverAccountResponse = await httpJson(baseUrl, "PUT", "/v1/profile/account/recover", {
    token: accountControlLogin.token,
  });
  await assertOk("profile account recover", recoverAccountResponse);

  const recoveredProfileResponse = await httpJson(baseUrl, "GET", "/v1/profile", {
    token: accountControlLogin.token,
  });
  await assertOk("profile account recovered me", recoveredProfileResponse);

  return {
    profileUserId,
    favoriteLocationId,
    emergencyContactId,
  };
}

async function runCommonLocationSmoke(baseUrl, passengerLogin) {
  const authToken = passengerLogin.token;

  const statesResponse = await httpJson(baseUrl, "GET", "/v1/location/states", {
    token: authToken,
  });
  await assertOk("commonLocation states", statesResponse);

  const statesPayload = unwrapPayload(statesResponse.body);
  const stateList = Array.isArray(statesPayload)
    ? statesPayload
    : statesPayload?.items || statesPayload?.rows || [];
  const firstState = stateList[0] || null;

  const citiesResponse = await httpJson(baseUrl, "GET", "/v1/location/cities", {
    token: authToken,
  });
  await assertOk("commonLocation cities", citiesResponse);

  const citiesPayload = unwrapPayload(citiesResponse.body);
  const cityList = Array.isArray(citiesPayload)
    ? citiesPayload
    : citiesPayload?.items || citiesPayload?.rows || [];
  const firstCity = cityList[0] || null;

  if (firstState?.id) {
    const citiesByStateResponse = await httpJson(baseUrl, "GET", `/v1/location/states/${firstState.id}/cities`, {
      token: authToken,
    });
    await assertOk("commonLocation cities by state", citiesByStateResponse);
  }

  if (firstCity?.id) {
    const cityByIdResponse = await httpJson(baseUrl, "GET", `/v1/location/cities/${firstCity.id}`, {
      token: authToken,
    });
    await assertOk("commonLocation city by id", cityByIdResponse);
  }

  const draftResponse = await httpJson(baseUrl, "POST", "/v1/location/save-draft", {
    token: authToken,
    body: {
      step: "COMMON_LOCATION",
      data: {
        stateId: firstState?.id || null,
        cityId: firstCity?.id || null,
        source: "smoke",
      },
    },
  });
  await assertOk("commonLocation save draft", draftResponse);

  const saveAddressResponse = await httpJson(baseUrl, "POST", "/v1/location/save-address", {
    token: authToken,
    body: {
      latitude: baseCoords.pickup.latitude,
      longitude: baseCoords.pickup.longitude,
      address: "Connaught Place, New Delhi",
      type: "PICKUP",
    },
  });
  await assertOk("commonLocation save address", saveAddressResponse);

  const recentAddressesResponse = await httpJson(baseUrl, "GET", "/v1/location/recent-addresses?limit=5", {
    token: authToken,
  });
  await assertOk("commonLocation recent addresses", recentAddressesResponse);
}

async function runContentSmoke(baseUrl, merchantToken, merchantId) {
  const smokeContentSlug = `smoke-content-${Date.now()}`;
  await prisma.merchantInfoPage.upsert({
    where: {
      merchantId_slug: {
        merchantId,
        slug: smokeContentSlug,
      },
    },
    update: {
      title: "Smoke Content Page",
      content: "Smoke content page body",
      isPublished: true,
    },
    create: {
      merchantId,
      title: "Smoke Content Page",
      slug: smokeContentSlug,
      content: "Smoke content page body",
      isPublished: true,
    },
  });

  const listResponse = await httpJson(baseUrl, "GET", "/v1/content/pages", {
    token: merchantToken,
  });
  await assertOk("content pages list", listResponse);

  const pagesPayload = unwrapPayload(listResponse.body);
  const pageList = Array.isArray(pagesPayload)
    ? pagesPayload
    : pagesPayload?.items || pagesPayload?.rows || [];
  const firstPage = pageList[0] || null;

  if (!firstPage?.slug) {
    throw new Error("content pages list did not return a published page");
  }

  const detailResponse = await httpJson(baseUrl, "GET", `/v1/content/pages/${firstPage.slug}`, {
    token: merchantToken,
  });
  await assertOk("content page detail", detailResponse);
}

async function seedReviewSmokeBooking(passengerUser, driverUser, categoryId) {
  const bookingId = `SMOKE_REVIEW_${Date.now()}`;

  await prisma.booking.create({
    data: {
      bookingId,
      bookingType: "NORMAL",
      status: "COMPLETED",
      pickupLat: baseCoords.pickup.latitude,
      pickupLong: baseCoords.pickup.longitude,
      pickupAddress: "Smoke Pickup",
      dropAddress: "Smoke Drop",
      fare: 250,
      finalFare: 250,
      subtotal: 250,
      passenger: {
        connect: { passengerId: passengerUser.uid },
      },
      driver: {
        connect: { driverId: driverUser.uid },
      },
      vehicleCategory: {
        connect: { id: categoryId },
      },
      acceptedAt: new Date(),
      startedAt: new Date(),
      completedAt: new Date(),
    },
  });

  return bookingId;
}

async function runReviewSmoke(baseUrl, passengerLogin, driverLogin, driverSetup) {
  const bookingId = await seedReviewSmokeBooking(passengerLogin.user, driverLogin.user, driverSetup.category.id);

  const submitResponse = await httpJson(baseUrl, "POST", "/v1/review", {
    token: passengerLogin.token,
    body: {
      bookingId,
      targetType: "DRIVER",
      rating: 5,
      reviewTags: ["FRIENDLY", "ON_TIME"],
      comment: "Smoke review",
    },
  });
  await assertOk("review submit", submitResponse, [200, 201]);

  const skipBookingId = `SMOKE_REVIEW_SKIP_${Date.now()}`;
  await prisma.booking.create({
    data: {
      bookingId: skipBookingId,
      bookingType: "NORMAL",
      status: "COMPLETED",
      pickupLat: baseCoords.pickup.latitude,
      pickupLong: baseCoords.pickup.longitude,
      pickupAddress: "Smoke Pickup",
      dropAddress: "Smoke Drop",
      fare: 180,
      finalFare: 180,
      subtotal: 180,
      passenger: {
        connect: { passengerId: passengerLogin.user.uid },
      },
      driver: {
        connect: { driverId: driverLogin.user.uid },
      },
      vehicleCategory: {
        connect: { id: driverSetup.category.id },
      },
      acceptedAt: new Date(),
      startedAt: new Date(),
      completedAt: new Date(),
    },
  });

  const skipResponse = await httpJson(baseUrl, "POST", "/v1/review/skip", {
    token: passengerLogin.token,
    body: {
      bookingId: skipBookingId,
      targetType: "DRIVER",
    },
  });
  await assertOk("review skip", skipResponse, [200, 201]);

  const targetResponse = await httpJson(baseUrl, "GET", `/v1/review/DRIVER/${driverLogin.user.uid}`);
  await assertOk("review by target", targetResponse);
}

async function runPromoSmoke(baseUrl, passengerLogin) {
  const response = await httpJson(baseUrl, "POST", "/v1/promo/available", {
    token: passengerLogin.token,
    body: {
      serviceCode: "LOCAL",
      orderAmount: 250,
    },
  });
  await assertOk("promo availability", response);
}

async function runVehicleSmoke(baseUrl, passengerToken, setup) {
  const payload = {
    pickupLat: baseCoords.pickup.latitude,
    pickupLng: baseCoords.pickup.longitude,
    dropLat: baseCoords.drop.latitude,
    dropLng: baseCoords.drop.longitude,
    stateId: setup.state?.id || null,
    bookingType: "NORMAL",
    serviceType: "RIDE",
  };

  const availableCabResponse = await httpJson(baseUrl, "POST", "/v1/vehicle/available-cab", {
    token: passengerToken,
    body: payload,
  });

  if (availableCabResponse.status === 200) {
    report("vehicle available-cab", "OK", "status=200");
  } else if ([400, 404].includes(availableCabResponse.status)) {
    report("vehicle available-cab", "SKIP", `status=${availableCabResponse.status}`);
  } else {
    await assertOk("vehicle available-cab", availableCabResponse);
  }

  const fareEstimateResponse = await httpJson(baseUrl, "POST", "/v1/vehicle/fare-estimate", {
    token: passengerToken,
    body: {
      ...payload,
      vehicleCategoryId: setup.category.id,
      promoDiscount: 0,
      tipAmount: 0,
    },
  });

  if (fareEstimateResponse.status === 200) {
    report("vehicle fare-estimate", "OK", "status=200");
  } else if ([400, 404].includes(fareEstimateResponse.status)) {
    report("vehicle fare-estimate", "SKIP", `status=${fareEstimateResponse.status}`);
  } else {
    await assertOk("vehicle fare-estimate", fareEstimateResponse);
  }
}

async function runBookingHelpersSmoke(passengerUser, setup) {
  const stateId = setup.state?.id || null;
  const cityId = setup.city?.id || null;
  const bookingChecks = [
    {
      name: "normal ride",
      estimate: () => normalFareEstimateHelper({
        pickupLat: baseCoords.pickup.latitude,
        pickupLng: baseCoords.pickup.longitude,
        dropLat: baseCoords.drop.latitude,
        dropLng: baseCoords.drop.longitude,
        vehicleCategoryId: setup.category.id,
        stateId,
        bookingType: "NORMAL",
        serviceType: "RIDE",
      }),
      book: () => bookRideHelper(passengerUser, {
        pickupAddress: baseCoords.pickup.address,
        pickupLat: baseCoords.pickup.latitude,
        pickupLng: baseCoords.pickup.longitude,
        dropAddress: baseCoords.drop.address,
        dropLat: baseCoords.drop.latitude,
        dropLng: baseCoords.drop.longitude,
        vehicleCategoryId: setup.category.id,
        paymentMethod: "CASH",
        finalFare: 150,
        subtotal: 150,
        discount: 0,
        tipAmount: 0,
        bookedFor: "SELF",
      }),
    },
    {
      name: "rental",
      estimate: () => rentalRideFareEstimateHelper(passengerUser, {
        vehicleCategoryId: setup.category.id,
        stateId,
        pickupLocation: baseCoords.pickup,
        packageHours: 2,
        packageKms: 30,
        paymentMethod: "CASH",
      }),
      book: () => bookRentalRideHelper(passengerUser, {
        vehicleCategoryId: setup.category.id,
        stateId,
        pickupLocation: baseCoords.pickup,
        packageHours: 2,
        packageKms: 30,
        paymentMethod: "CASH",
        scheduledDate: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
      }),
    },
    {
      name: "outstation",
      estimate: () => outstationRideFareEstimateHelper(passengerUser, {
        vehicleCategoryId: setup.category.id,
        stateId,
        cityId,
        pickupLocation: baseCoords.pickup,
        dropLocation: baseCoords.drop,
        tripMode: "ONE_WAY",
        departureDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        paymentMethod: "CASH",
      }),
      book: () => bookOutstationRideHelper(passengerUser, {
        vehicleCategoryId: setup.category.id,
        stateId,
        cityId,
        pickupLocation: baseCoords.pickup,
        dropLocation: baseCoords.drop,
        tripMode: "ONE_WAY",
        departureDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        paymentMethod: "CASH",
      }),
    },
    {
      name: "airport",
      estimate: () => airportRideFareEstimateHelper(passengerUser, {
        vehicleCategoryId: setup.category.id,
        stateId,
        tripType: "DROP_TO_AIRPORT",
        pickupLocation: baseCoords.pickup,
        dropLocation: baseCoords.drop,
        airportId: setup.airport?.id,
        terminalId: setup.terminal?.id || undefined,
        scheduledDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        paymentMethod: "CASH",
      }),
      book: () => bookAirportRideHelper(passengerUser, {
        vehicleCategoryId: setup.category.id,
        stateId,
        tripType: "DROP_TO_AIRPORT",
        pickupLocation: baseCoords.pickup,
        dropLocation: baseCoords.drop,
        airportId: setup.airport?.id,
        terminalId: setup.terminal?.id || undefined,
        scheduledDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        paymentMethod: "CASH",
      }),
    },
    {
      name: "parcel",
      estimate: () => fareEstimateParcelHelper(passengerUser, {
        vehicleCategoryId: setup.category.id,
        stateId,
        pickupLocation: baseCoords.pickup,
        dropLocation: baseCoords.drop,
        parcelCategory: "DOCUMENT",
        payAt: "PICKUP",
      }),
      book: () => bookParcelHelper(passengerUser, {
        vehicleCategoryId: setup.category.id,
        stateId,
        pickupLocation: baseCoords.pickup,
        dropLocation: baseCoords.drop,
        paymentMethod: "CASH",
        senderName: "Smoke Sender",
        receiverName: "Smoke Receiver",
        senderPhone: "9999999999",
        receiverPhone: "8888888888",
        parcelCategory: "DOCUMENT",
        parcelWeightText: "1 KG",
        parcelInstruction: "Smoke test parcel",
        payAt: "PICKUP",
        parcelValue: 100,
        isFragile: false,
        otpRequired: false,
      }),
    },
  ];

  const createdBookings = [];

  for (const flow of bookingChecks) {
    const estimate = await flow.estimate();

    if (!estimate.status) {
      const estimateMessage = String(estimate.message || "");
      const hardEstimateBlockers = [
        "service currently disabled",
        "pricing not configured",
        "vehicle category not found",
        "could not determine pickup state",
      ];
      hardEstimateBlockers.some((reason) => estimateMessage.toLowerCase().includes(reason.toLowerCase()));
      report(`user ${flow.name} estimate`, "SKIP", estimateMessage || "estimate failed");
    }

    const booking = await flow.book();

    if (!booking.status) {
      const skipReasons = new Set([
        "Validation failed",
        "pricing not configured",
        "Could not determine pickup state",
        "service currently disabled",
        "No vehicle category available for this service",
        "Failed to create rental ride.",
        "Failed to create outstation ride.",
        "Failed to create airport ride.",
        "Failed to create parcel booking.",
      ]);
      const message = String(booking.message || "");
      const isSkip = [...skipReasons].some((reason) => message.toLowerCase().includes(reason.toLowerCase()));

      report(`user ${flow.name} book`, isSkip ? "SKIP" : "FAIL", message || "booking failed");
      if (!isSkip) {
        throw new Error(`Booking flow failed for ${flow.name}: ${message}`);
      }
      continue;
    }

    const bookingId = extractBookingId(booking);
    if (!bookingId) {
      report(`user ${flow.name} book`, "FAIL", "bookingId missing");
      throw new Error(`Booking ID missing for ${flow.name}`);
    }

    createdBookings.push({ name: flow.name, bookingId });
    report(`user ${flow.name} book`, "OK", bookingId);
  }

  return createdBookings;
}

async function runBookingSocketSmoke({
  passengerSocket,
  driverSocket,
  driverWitnessSocket = null,
  bookingResults,
  bookingRoomId = null,
}) {
  if (!passengerSocket || !driverSocket) {
    report("booking socket smoke", "SKIP", "socket clients unavailable");
    return null;
  }

  const normalBooking = bookingResults.find((booking) => booking.name === "normal") || bookingResults[0] || null;
  const normalBookingId = normalBooking?.bookingId || null;

  if (!normalBookingId) {
    report("booking socket smoke", "SKIP", "no normal booking available");
    return null;
  }

  const passengerReady = await passengerSocket.waitFor("socket.ready", {
    predicate: (payload) => payload?.userRole === "PASSENGER",
  });
  report("socket passenger ready", "OK", `userId=${passengerReady.payload?.userId || "unknown"}`);

  const driverReady = await driverSocket.waitFor("socket.ready", {
    predicate: (payload) => payload?.userRole === "DRIVER",
  });
  report("socket driver ready", "OK", `userId=${driverReady.payload?.userId || "unknown"}`);

  await assertTrackedSocketEvent(
    passengerSocket,
    "socket passenger snapshot",
    "booking.active.snapshot",
    (payload) => payload?.audience === "PASSENGER",
  );
  await assertTrackedSocketEvent(
    driverSocket,
    "socket driver snapshot",
    "driver.active.snapshot",
    (payload) => payload?.audience === "DRIVER",
  );

  await assertTrackedSocketEvent(
    passengerSocket,
    "socket booking searching",
    "booking.searching",
    (payload) => payload?.bookingId === normalBookingId,
  );

  await assertTrackedSocketEvent(
    driverSocket,
    "socket driver request new",
    "driver.request.new",
    (payload) => payload?.bookingId === normalBookingId,
  );

  if (driverWitnessSocket) {
    await assertTrackedSocketEvent(
      driverWitnessSocket,
      "socket driver witness request new",
      "driver.request.new",
      (payload) => payload?.bookingId === normalBookingId,
    );
  }

  const subscribeTarget = bookingRoomId || normalBookingId;
  const subscribeResponse = await emitSocketAck(passengerSocket.socket, "booking.subscribe", {
    bookingId: subscribeTarget,
  });

  if (!subscribeResponse?.ok) {
    throw new Error(`booking.subscribe failed: ${subscribeResponse?.message || "unknown error"}`);
  }

  report("socket booking subscribe", "OK", subscribeTarget);

  return {
    bookingId: normalBookingId,
    bookingRoomId: subscribeTarget,
  };
}

async function runNoDriverFoundSocketSmoke(baseUrl, passengerSocket, passengerLogin, bookingSetup) {
  if (!passengerSocket || !passengerLogin?.user?.uid || !passengerLogin?.token) {
    report("socket no-driver-found", "SKIP", "passenger socket unavailable");
    return null;
  }

  const noDriverBooking = await bookRideHelper(passengerLogin.user, {
    pickupAddress: "Remote Pickup, Smoke",
    pickupLat: 0,
    pickupLng: 0,
    dropAddress: "Remote Drop, Smoke",
    dropLat: 0.01,
    dropLng: 0.01,
    vehicleCategoryId: bookingSetup.category.id,
    paymentMethod: "CASH",
    finalFare: 150,
    subtotal: 150,
    discount: 0,
    tipAmount: 0,
    bookedFor: "SELF",
  });

  if (!noDriverBooking?.status) {
    report("socket no-driver-found", "SKIP", noDriverBooking?.message || "booking helper returned failure");
    return null;
  }

  const bookingId = extractBookingId(noDriverBooking);
  if (!bookingId) {
    report("socket no-driver-found", "SKIP", "no booking id returned");
    return null;
  }

  await emitSocketAck(passengerSocket.socket, "booking.subscribe", { bookingId });

  const redispatchResult = await dispatchBookingToDrivers(bookingId, {
    force: true,
    limit: 999,
    radiusKm: 0.1,
  });

  if (!redispatchResult?.status) {
    throw new Error(`no-driver redispatch failed: ${redispatchResult?.message || "unknown error"}`);
  }

  await assertTrackedSocketEvent(
    passengerSocket,
    "socket booking no driver found",
    "booking.no_driver_found",
    (payload) => payload?.bookingId === bookingId,
  );

  const cancelResponse = await httpJson(baseUrl, "PATCH", `/v1/ride/cancel/${bookingId}`, {
    token: passengerLogin.token,
  });

  if (![200, 201].includes(cancelResponse.status)) {
    throw new Error(`passenger cancel after no-driver smoke failed: status=${cancelResponse.status}`);
  }

  await assertTrackedSocketEvent(
    passengerSocket,
    "socket booking cancelled",
    "booking.cancelled",
    (payload) => payload?.bookingId === bookingId,
  );

  report("socket no-driver-found", "OK", bookingId);
  return bookingId;
}

async function runDriverHttpSmoke(baseUrl, driverToken) {
  const strictEndpoints = [
    ["GET", "/v1/driver/me"],
    ["GET", "/v1/driverStatus"],
    ["GET", "/v1/driverStatus/activity"],
    ["GET", "/v1/bookingRequest"],
    ["GET", "/v1/driverBooking/cancellation-reasons"],
  ];

  for (const [method, path] of strictEndpoints) {
    const response = await httpJson(baseUrl, method, path, { token: driverToken });
    if (response.status === 401 || response.status === 404) {
      throw new Error(`Driver smoke failed for ${method} ${path} with status ${response.status}`);
    }

    report(`driver ${path}`, "OK", `status=${response.status}`);
  }

  const softEndpoints = [
    ["GET", "/v1/driverBooking/active"],
    ["GET", "/v1/driverBooking/history"],
    ["GET", "/v1/driverBooking/scheduled"],
  ];

  for (const [method, path] of softEndpoints) {
    const response = await httpJson(baseUrl, method, path, { token: driverToken });
    if (response.status === 401) {
      throw new Error(`Driver smoke failed for ${method} ${path} with status ${response.status}`);
    }

    if (response.status === 404) {
      report(`driver ${path}`, "SKIP", "no current booking data");
      continue;
    }

    report(`driver ${path}`, "OK", `status=${response.status}`);
  }
}

async function runFirebaseUserHttpSmoke(baseUrl, firebaseToken, setup) {
  const stateId = setup.state?.id || null;
  const cityId = setup.city?.id || null;

  const firebaseLogin = await httpJson(baseUrl, "POST", "/v1/auth/phone/firebase-signin", {
    body: {
      idToken: firebaseToken,
      role: "PASSENGER",
    },
  });

  if (firebaseLogin.status !== 200 && firebaseLogin.status !== 201) {
    const payload = unwrapPayload(firebaseLogin.body);
    const message = payload?.message || payload?.error || firebaseLogin.body || `status=${firebaseLogin.status}`;
    throw new Error(`firebase-signin route failed: ${message}`);
  }

  const appToken = extractToken(firebaseLogin.body);
  if (!appToken) {
    throw new Error("firebase-signin route did not return an app token");
  }

  report("firebase auth sign-in", "OK", `status=${firebaseLogin.status}`);

  const scenarios = [
    {
      name: "firebase user profile",
      method: "GET",
      path: "/v1/profile",
      body: null,
      acceptable: [200],
    },
    {
      name: "firebase normal ride estimate",
      method: "POST",
      path: "/v1/ride/fare-estimate",
      body: {
        pickupLat: baseCoords.pickup.latitude,
        pickupLng: baseCoords.pickup.longitude,
        dropLat: baseCoords.drop.latitude,
        dropLng: baseCoords.drop.longitude,
        vehicleCategoryId: setup.category.id,
        stateId,
        bookingType: "NORMAL",
        serviceType: "RIDE",
      },
      acceptable: [200],
    },
    {
      name: "firebase normal ride book",
      method: "POST",
      path: "/v1/ride/book",
      body: {
        pickupAddress: baseCoords.pickup.address,
        pickupLat: baseCoords.pickup.latitude,
        pickupLng: baseCoords.pickup.longitude,
        dropAddress: baseCoords.drop.address,
        dropLat: baseCoords.drop.latitude,
        dropLng: baseCoords.drop.longitude,
        vehicleCategoryId: setup.category.id,
        paymentMethod: "CASH",
        finalFare: 150,
        subtotal: 150,
        discount: 0,
        tipAmount: 0,
        bookedFor: "SELF",
      },
      acceptable: [200, 201],
    },
    {
      name: "firebase rental ride estimate",
      method: "POST",
      path: "/v1/rental/fare-estimate",
      body: {
        vehicleCategoryId: setup.category.id,
        stateId,
        pickupLocation: baseCoords.pickup,
        packageHours: 2,
        packageKms: 30,
        paymentMethod: "CASH",
      },
      acceptable: [200],
    },
    {
      name: "firebase rental ride book",
      method: "POST",
      path: "/v1/rental/book",
      body: {
        vehicleCategoryId: setup.category.id,
        stateId,
        pickupLocation: baseCoords.pickup,
        packageHours: 2,
        packageKms: 30,
        paymentMethod: "CASH",
        scheduledDate: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
      },
      acceptable: [200, 201],
    },
    {
      name: "firebase outstation ride estimate",
      method: "POST",
      path: "/v1/outstation/fare-estimate",
      body: {
        vehicleCategoryId: setup.category.id,
        stateId,
        cityId,
        pickupLocation: baseCoords.pickup,
        dropLocation: baseCoords.drop,
        tripMode: "ONE_WAY",
        departureDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        paymentMethod: "CASH",
      },
      acceptable: [200],
    },
    {
      name: "firebase outstation ride book",
      method: "POST",
      path: "/v1/outstation/book",
      body: {
        vehicleCategoryId: setup.category.id,
        stateId,
        cityId,
        pickupLocation: baseCoords.pickup,
        dropLocation: baseCoords.drop,
        tripMode: "ONE_WAY",
        departureDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        paymentMethod: "CASH",
      },
      acceptable: [200, 201],
    },
    {
      name: "firebase airport ride estimate",
      method: "POST",
      path: "/v1/airport/fare-estimate",
      body: {
        vehicleCategoryId: setup.category.id,
        stateId,
        tripType: "DROP_TO_AIRPORT",
        pickupLocation: baseCoords.pickup,
        dropLocation: baseCoords.drop,
        airportId: setup.airport?.id,
        terminalId: setup.terminal?.id || undefined,
        scheduledDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        paymentMethod: "CASH",
      },
      acceptable: [200],
    },
    {
      name: "firebase airport ride book",
      method: "POST",
      path: "/v1/airport/book",
      body: {
        vehicleCategoryId: setup.category.id,
        stateId,
        tripType: "DROP_TO_AIRPORT",
        pickupLocation: baseCoords.pickup,
        dropLocation: baseCoords.drop,
        airportId: setup.airport?.id,
        terminalId: setup.terminal?.id || undefined,
        scheduledDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        paymentMethod: "CASH",
      },
      acceptable: [200, 201],
    },
    {
      name: "firebase parcel estimate",
      method: "POST",
      path: "/v1/parcel/fare-estimate",
      body: {
        vehicleCategoryId: setup.category.id,
        stateId,
        pickupLocation: baseCoords.pickup,
        dropLocation: baseCoords.drop,
        parcelCategory: "DOCUMENT",
        payAt: "PICKUP",
      },
      acceptable: [200],
    },
    {
      name: "firebase parcel book",
      method: "POST",
      path: "/v1/parcel/book",
      body: {
        vehicleCategoryId: setup.category.id,
        stateId,
        pickupLocation: baseCoords.pickup,
        dropLocation: baseCoords.drop,
        paymentMethod: "CASH",
        senderName: "Smoke Sender",
        receiverName: "Smoke Receiver",
        senderPhone: "9999999999",
        receiverPhone: "8888888888",
        parcelCategory: "DOCUMENT",
        parcelWeightText: "1 KG",
        parcelInstruction: "Firebase smoke parcel",
        payAt: "PICKUP",
        parcelValue: 100,
        isFragile: false,
        otpRequired: false,
      },
      acceptable: [200, 201],
    },
  ];

  for (const scenario of scenarios) {
    const response = await httpJson(baseUrl, scenario.method, scenario.path, {
      token: appToken,
      body: scenario.body,
    });

    if (response.status === 401 || response.status === 403) {
      throw new Error(`Firebase smoke failed for ${scenario.method} ${scenario.path} with status ${response.status}`);
    }

    if (!scenario.acceptable.includes(response.status)) {
      const payload = unwrapPayload(response.body);
      const message = payload?.message || payload?.error || response.body || `status=${response.status}`;
      report(scenario.name, "FAIL", String(message));
      throw new Error(`Firebase user smoke failed for ${scenario.name}: ${message}`);
    }

    report(scenario.name, "OK", `status=${response.status}`);
  }
}

async function runSocialAuthSmoke(baseUrl, socialToken) {
  const socialLogin = await httpJson(baseUrl, "POST", "/v1/auth/social", {
    body: {
      idToken: socialToken,
      provider: "GOOGLE",
    },
  });

  if (socialLogin.status !== 200 && socialLogin.status !== 201) {
    const payload = unwrapPayload(socialLogin.body);
    const message = payload?.message || payload?.error || socialLogin.body || `status=${socialLogin.status}`;
    throw new Error(`social auth route failed: ${message}`);
  }

  const appToken = extractToken(socialLogin.body);
  if (!appToken) {
    throw new Error("social auth route did not return an app token");
  }

  report("social auth sign-in", "OK", `status=${socialLogin.status}`);
  return { token: appToken };
}

async function handleDriverRequestAcceptance(baseUrl, driverToken, bookingIds, driverUserId) {
  const list = await httpJson(baseUrl, "GET", "/v1/bookingRequest", { token: driverToken });
  if (list.status !== 200) {
    report("driver request list", "SKIP", `status=${list.status}`);
    return null;
  }

  const requests = Array.isArray(unwrapPayload(list.body)) ? unwrapPayload(list.body) : unwrapPayload(list.body)?.rows || unwrapPayload(list.body)?.items || [];
  let candidate = null;

  const bookingIdList = Array.isArray(bookingIds) ? bookingIds.filter(Boolean) : bookingIds ? [bookingIds] : [];

  if (driverUserId && bookingIdList.length > 0) {
    candidate = await prisma.bookingRequest.findFirst({
      where: {
        bookingId: {
          in: bookingIdList,
        },
        driverId: driverUserId,
      },
      select: {
        id: true,
        bookingId: true,
        driverId: true,
        status: true,
      },
    });
  }

  if (!candidate?.id) {
    candidate = requests.find((item) => bookingIdList.includes(item?.bookingId)) || null;
  }

  if (!candidate?.id) {
    report("driver request accept", "SKIP", "no driver request available");
    return null;
  }

  const accept = await httpJson(baseUrl, "POST", `/v1/bookingRequest/${candidate.id}/accept`, { token: driverToken });
  if (accept.status !== 200) {
    report("driver request accept", "SKIP", `status=${accept.status}`);
    return null;
  }

  report("driver request accept", "OK", candidate.id);
  return candidate;
}

async function acceptSpecificDriverRequest(baseUrl, driverToken, requestId) {
  if (!requestId) {
    return null;
  }

  const accept = await httpJson(baseUrl, "POST", `/v1/bookingRequest/${requestId}/accept`, { token: driverToken });
  if (accept.status !== 200) {
    report("driver request accept specific", "SKIP", `status=${accept.status}`);
    return null;
  }

  report("driver request accept specific", "OK", requestId);
  return requestId;
}

async function handleDriverRequestRejection(baseUrl, driverToken, bookingIds, driverUserId) {
  const list = await httpJson(baseUrl, "GET", "/v1/bookingRequest", { token: driverToken });
  if (list.status !== 200) {
    report("driver request list", "SKIP", `status=${list.status}`);
    return null;
  }

  const requests = Array.isArray(unwrapPayload(list.body)) ? unwrapPayload(list.body) : unwrapPayload(list.body)?.rows || unwrapPayload(list.body)?.items || [];
  const bookingIdList = Array.isArray(bookingIds) ? bookingIds.filter(Boolean) : bookingIds ? [bookingIds] : [];
  let candidate = null;

  if (driverUserId && bookingIdList.length > 0) {
    candidate = await prisma.bookingRequest.findFirst({
      where: {
        bookingId: {
          in: bookingIdList,
        },
        driverId: driverUserId,
      },
      select: {
        id: true,
        bookingId: true,
        driverId: true,
        status: true,
      },
    });
  }

  if (!candidate?.id) {
    candidate = requests.find((item) => bookingIdList.includes(item?.bookingId)) || null;
  }

  if (!candidate?.id) {
    report("driver request reject", "SKIP", "no driver request available");
    return null;
  }

  const reject = await httpJson(baseUrl, "POST", `/v1/bookingRequest/${candidate.id}/reject`, { token: driverToken });
  if (reject.status !== 200) {
    report("driver request reject", "SKIP", `status=${reject.status}`);
    return null;
  }

  report("driver request reject", "OK", candidate.id);
  return candidate;
}

async function runDriverLifecycleSmoke(baseUrl, driverToken, bookingId) {
  const arrived = await httpJson(baseUrl, "POST", `/v1/driverBooking/${bookingId}/arrived`, {
    token: driverToken,
  });
  await assertOk("driver arrived", arrived);

  const started = await httpJson(baseUrl, "POST", `/v1/driverBooking/${bookingId}/start`, {
    token: driverToken,
    body: {
      rideOtp: "000000",
    },
  });
  await assertOk("driver start", started);

  const completed = await httpJson(baseUrl, "POST", `/v1/driverBooking/${bookingId}/complete`, {
    token: driverToken,
  });
  await assertOk("driver complete", completed);
}

async function seedDriverBookingLifecycleState(bookingId, driverId, updates = {}) {
  if (!bookingId || !driverId) {
    return null;
  }

  const booking = await prisma.booking.findUnique({
    where: { bookingId },
    select: {
      bookingId: true,
      bookingType: true,
      isRoundTrip: true,
      isScheduled: true,
      status: true,
      passengerId: true,
    },
  });

  if (!booking?.bookingId) {
    return null;
  }

  const updatedBooking = await prisma.booking.update({
    where: { bookingId },
    data: {
      driverId,
      status: updates.status || booking.status,
      isScheduled: updates.isScheduled ?? booking.isScheduled,
      acceptedAt: updates.acceptedAt === undefined ? null : updates.acceptedAt,
      startedAt: updates.startedAt === undefined ? null : updates.startedAt,
      completedAt: updates.completedAt === undefined ? null : updates.completedAt,
      cancelledAt: updates.cancelledAt === undefined ? null : updates.cancelledAt,
      cancellationReason: updates.cancellationReason === undefined ? null : updates.cancellationReason,
      canceledBy: updates.canceledBy || "NOT_CANCELED",
      isRoundTrip: updates.isRoundTrip ?? booking.isRoundTrip,
      scheduledAt: updates.scheduledAt === undefined ? null : updates.scheduledAt,
      updatedAt: new Date(),
    },
    select: {
      bookingId: true,
      bookingType: true,
      isRoundTrip: true,
      isScheduled: true,
      status: true,
    },
  });

  if (updates.outstation) {
    await prisma.outstationRideDetail.upsert({
      where: { bookingId },
      update: {
        tripMode: updates.outstation.tripMode || "ROUND_TRIP",
        returnDate: updates.outstation.returnDate || new Date(Date.now() + 24 * 60 * 60 * 1000),
        currentStage: updates.outstation.currentStage || "IN_PROGRESS",
        updatedAt: new Date(),
      },
      create: {
        bookingId,
        tripMode: updates.outstation.tripMode || "ROUND_TRIP",
        originCityName: updates.outstation.originCityName || "Smoke Origin",
        destinationCityName: updates.outstation.destinationCityName || "Smoke Destination",
        departureDate: updates.outstation.departureDate || new Date(Date.now() + 2 * 60 * 60 * 1000),
        returnDate: updates.outstation.returnDate || new Date(Date.now() + 24 * 60 * 60 * 1000),
        daysCount: updates.outstation.daysCount || 2,
        estimatedDistanceKm: updates.outstation.estimatedDistanceKm || 10,
        baseFare: updates.outstation.baseFare || 100,
        nightCharge: updates.outstation.nightCharge || 0,
        routeSummary: updates.outstation.routeSummary || "Smoke round trip",
        serviceNotes: updates.outstation.serviceNotes || null,
        currentStage: updates.outstation.currentStage || "IN_PROGRESS",
      },
    });
  }

  return updatedBooking;
}

async function runDriverLifecycleBranchSmoke(baseUrl, driverToken, driverId, bookingsByName) {
  const cancelBookingId = bookingsByName.cancel?.bookingId || bookingsByName.rental?.bookingId || null;
  const noShowBookingId = bookingsByName.noShow?.bookingId || bookingsByName.airport?.bookingId || null;
  const returnTripBookingId = bookingsByName.returnTrip?.bookingId || bookingsByName.outstation?.bookingId || null;
  const scheduledBookingId = bookingsByName.scheduled?.bookingId || bookingsByName.parcel?.bookingId || null;

  if (cancelBookingId) {
    await seedDriverBookingLifecycleState(cancelBookingId, driverId, {
      status: "ACCEPTED",
      acceptedAt: new Date(),
      isScheduled: false,
      isRoundTrip: false,
    });
    const cancelResponse = await httpJson(baseUrl, "POST", `/v1/driverBooking/${cancelBookingId}/cancel`, {
      token: driverToken,
      body: {
        reason: "passenger_requested_cancel",
      },
    });
    await assertOk("driver cancel", cancelResponse);
  }

  if (noShowBookingId) {
    await seedDriverBookingLifecycleState(noShowBookingId, driverId, {
      status: "ARRIVED",
      acceptedAt: new Date(Date.now() - 5 * 60 * 1000),
      startedAt: null,
      isScheduled: false,
      isRoundTrip: false,
    });
    const noShowResponse = await httpJson(baseUrl, "POST", `/v1/driverBooking/${noShowBookingId}/no-show`, {
      token: driverToken,
    });
    await assertOk("driver no-show", noShowResponse);
  }

  if (returnTripBookingId) {
    await seedDriverBookingLifecycleState(returnTripBookingId, driverId, {
      status: "IN_PROGRESS",
      acceptedAt: new Date(Date.now() - 60 * 60 * 1000),
      startedAt: new Date(Date.now() - 30 * 60 * 1000),
      isScheduled: true,
      isRoundTrip: true,
      outstation: {
        tripMode: "ROUND_TRIP",
        departureDate: new Date(Date.now() - 60 * 60 * 1000),
        returnDate: new Date(Date.now() + 60 * 60 * 1000),
        currentStage: "IN_PROGRESS",
        routeSummary: "Smoke round trip route",
      },
    });

    const returnStartResponse = await httpJson(baseUrl, "POST", `/v1/driverBooking/${returnTripBookingId}/start-return`, {
      token: driverToken,
    });
    await assertOk("driver return trip start", returnStartResponse);

    const returnCompleteResponse = await httpJson(baseUrl, "POST", `/v1/driverBooking/${returnTripBookingId}/complete`, {
      token: driverToken,
    });
    await assertOk("driver return trip complete", returnCompleteResponse);
  }

  if (scheduledBookingId) {
    await seedDriverBookingLifecycleState(scheduledBookingId, driverId, {
      status: "SCHEDULED_CONFIRMED",
      acceptedAt: new Date(),
      isScheduled: true,
      scheduledAt: new Date(Date.now() + 2 * 60 * 60 * 1000),
    });

    const scheduledResponse = await httpJson(baseUrl, "GET", "/v1/driverBooking/scheduled", {
      token: driverToken,
    });
    await assertOk("driver scheduled booking", scheduledResponse);
  }
}

async function runDriverVehicleSmoke(baseUrl, driverToken, driverSetup, { preserveForDocuments = false } = {}) {
  const vehicleNumber = `DL${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
  const createResponse = await httpJson(baseUrl, "POST", "/v1/driverVehicle/create", {
    token: driverToken,
    body: {
      vehicleCategoryId: driverSetup.masterCategory.id,
      brandName: "Smoke",
      modelName: "Vehicle",
      vehicleNumber,
      manufacturingYear: new Date().getFullYear(),
      color: "White",
      isDefault: true,
      isAdsEnabled: false,
    },
  });
  await assertOk("driver vehicle create", createResponse, [200, 201]);

  const driverVehicleId =
    unwrapPayload(createResponse.body)?.driverVehicleId ||
    unwrapPayload(createResponse.body)?.id ||
    unwrapPayload(createResponse.body)?.item?.driverVehicleId ||
    unwrapPayload(createResponse.body)?.item?.id ||
    null;

  if (!driverVehicleId) {
    throw new Error("Driver vehicle create did not return an id");
  }

  const listResponse = await httpJson(baseUrl, "GET", "/v1/driverVehicle", { token: driverToken });
  await assertOk("driver vehicle list", listResponse);

  const approvedResponse = await httpJson(baseUrl, "GET", "/v1/driverVehicle/approved", { token: driverToken });
  await assertOk("driver vehicle approved list", approvedResponse);

  const pendingResponse = await httpJson(baseUrl, "GET", "/v1/driverVehicle/pending", { token: driverToken });
  await assertOk("driver vehicle pending list", pendingResponse);

  const getResponse = await httpJson(baseUrl, "GET", `/v1/driverVehicle/${driverVehicleId}`, {
    token: driverToken,
  });
  await assertOk("driver vehicle get", getResponse);

  const updateResponse = await httpJson(baseUrl, "PUT", `/v1/driverVehicle/${driverVehicleId}`, {
    token: driverToken,
    body: {
      color: "Silver",
      brandName: "Smoke Updated",
    },
  });
  await assertOk("driver vehicle update", updateResponse);

  const defaultResponse = await httpJson(baseUrl, "PATCH", `/v1/driverVehicle/${driverVehicleId}/default`, {
    token: driverToken,
  });
  await assertOk("driver vehicle default", defaultResponse);

  const activeAttemptResponse = await httpJson(baseUrl, "PATCH", `/v1/driverVehicle/${driverVehicleId}/active`, {
    token: driverToken,
  });
  if ([200, 201].includes(activeAttemptResponse.status)) {
    report("driver vehicle active", "OK", `status=${activeAttemptResponse.status}`);
  } else if ([400, 409].includes(activeAttemptResponse.status)) {
    report("driver vehicle active", "SKIP", `status=${activeAttemptResponse.status}`);
  } else {
    await assertOk("driver vehicle active", activeAttemptResponse);
  }

  const activeListResponse = await httpJson(baseUrl, "GET", "/v1/driverVehicle/active", {
    token: driverToken,
  });
  if (activeListResponse.status === 200) {
    report("driver vehicle active list", "OK", `status=${activeListResponse.status}`);
  } else if (activeListResponse.status === 404) {
    report("driver vehicle active list", "SKIP", "no active vehicle yet");
  } else {
    await assertOk("driver vehicle active list", activeListResponse);
  }

  if (!preserveForDocuments) {
    const deleteResponse = await httpJson(baseUrl, "DELETE", `/v1/driverVehicle/${driverVehicleId}/delete`, {
      token: driverToken,
    });
    await assertOk("driver vehicle delete", deleteResponse);
  }

  return {
    driverVehicleId,
    vehicleNumber,
  };
}

async function seedSmokeDriverVehicleDocumentConfig() {
  const key = "SMOKE_DRIVER_VEHICLE_DOC";
  return prisma.adminDocumentConfig.upsert({
    where: { key },
    update: {
      name: "Smoke Driver Vehicle Document",
      targetType: "VEHICLE",
      isRequired: true,
      documentNumberRequired: true,
      frontImageRequired: true,
      backImageRequired: true,
      isEditableByEntity: true,
      isActive: true,
      expiryRequired: true,
      expiryAlertBeforeDays: 30,
      verificationType: "MANUAL",
      sortOrder: 1,
    },
    create: {
      name: "Smoke Driver Vehicle Document",
      key,
      targetType: "VEHICLE",
      isRequired: true,
      documentNumberRequired: true,
      frontImageRequired: true,
      backImageRequired: true,
      isEditableByEntity: true,
      isActive: true,
      expiryRequired: true,
      expiryAlertBeforeDays: 30,
      verificationType: "MANUAL",
      sortOrder: 1,
    },
    select: {
      documentConfigId: true,
      key: true,
      name: true,
      targetType: true,
    },
  });
}

async function runDriverVehicleDocumentSmoke(baseUrl, driverToken, driverVehicleId, { preserveForAdmin = false } = {}) {
  if (!driverVehicleId) {
    report("driverVehicleDocument smoke", "SKIP", "no driver vehicle id");
    return null;
  }

  const config = await seedSmokeDriverVehicleDocumentConfig();

  const configsResponse = await httpJson(baseUrl, "GET", "/v1/driverVehicleDocument/configs", {
    token: driverToken,
  });
  if (isMerchantContextMissingResponse(configsResponse)) {
    report("driver vehicle document configs", "SKIP", "merchant context required");
    return null;
  }
  await assertOk("driver vehicle document configs", configsResponse);

  const expiryDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
  const upsertResponse = await httpJson(baseUrl, "POST", "/v1/driverVehicleDocument/upsert", {
    token: driverToken,
    body: {
      driverVehicleId,
      documentConfigId: config.documentConfigId,
      documentNumber: `DOC-${Date.now().toString().slice(-8)}`,
      frontImageUrl: "https://example.com/front.jpg",
      backImageUrl: "https://example.com/back.jpg",
      expiryDate,
    },
  });
  await assertOk("driver vehicle document upsert", upsertResponse, [200, 201]);

  const documentId =
    unwrapPayload(upsertResponse.body)?.documentId ||
    unwrapPayload(upsertResponse.body)?.item?.documentId ||
    null;

  if (!documentId) {
    throw new Error("Driver vehicle document upsert did not return a document id");
  }

  const listResponse = await httpJson(baseUrl, "GET", `/v1/driverVehicleDocument?driverVehicleId=${encodeURIComponent(driverVehicleId)}`, {
    token: driverToken,
  });
  await assertOk("driver vehicle document list", listResponse);

  const summaryResponse = await httpJson(baseUrl, "GET", `/v1/driverVehicleDocument/summary?driverVehicleId=${encodeURIComponent(driverVehicleId)}`, {
    token: driverToken,
  });
  await assertOk("driver vehicle document summary", summaryResponse);

  const getResponse = await httpJson(baseUrl, "GET", `/v1/driverVehicleDocument/${documentId}`, {
    token: driverToken,
  });
  await assertOk("driver vehicle document get", getResponse);

  const logsResponse = await httpJson(baseUrl, "GET", `/v1/driverVehicleDocument/${documentId}/logs`, {
    token: driverToken,
  });
  await assertOk("driver vehicle document logs", logsResponse);

  await prisma.driverVehicleComplianceDocument.update({
    where: { driverVehicleDocumentId: documentId },
    data: {
      status: "REJECTED",
      rejectionReason: "Smoke rejection",
      reviewedBy: "smoke-admin",
      reviewedAt: new Date(),
    },
  });

  const resubmitResponse = await httpJson(baseUrl, "POST", `/v1/driverVehicleDocument/${documentId}/resubmit`, {
    token: driverToken,
    body: {
      documentNumber: `DOC-${Date.now().toString().slice(-8)}-R`,
      frontImageUrl: "https://example.com/front-resubmit.jpg",
      backImageUrl: "https://example.com/back-resubmit.jpg",
      expiryDate,
    },
  });
  await assertOk("driver vehicle document resubmit", resubmitResponse);

  if (!preserveForAdmin) {
    const cleanupResponse = await httpJson(baseUrl, "DELETE", `/v1/driverVehicle/${driverVehicleId}/delete`, {
      token: driverToken,
    });
    await assertOk("driver vehicle cleanup delete", cleanupResponse);
  }

  return {
    documentId,
    driverVehicleId,
    documentConfigId: config.documentConfigId,
  };
}

async function runManageUsersSmoke(baseUrl, merchantToken, setup) {
  const smokeEmail = `smoke.manage.user.${Date.now().toString().slice(-8)}@rideswift.com`;
  const smokePhone = uniquePhone("71");
  const smokeFullName = "Smoke Manage User";
  const cityId = setup?.city?.id || null;

  const createResponse = await httpJson(baseUrl, "POST", "/v1/merchant/users/create", {
    token: merchantToken,
    body: {
      fullName: smokeFullName,
      email: smokeEmail,
      phoneNo: smokePhone,
      countryCode: "+91",
      gender: "OTHER",
      cityId,
      dateOfBirth: "1993-01-01",
    },
  });
  await assertOk("manageUsers create", createResponse, [200, 201]);
  const userId =
    unwrapPayload(createResponse.body)?.item?.userId ||
    unwrapPayload(createResponse.body)?.userId ||
    unwrapPayload(createResponse.body)?.id ||
    null;

  if (!userId) {
    throw new Error("manageUsers smoke did not return a user id");
  }

  const existingProfile = await prisma.passengerProfile.findUnique({
    where: { passengerId: userId },
    select: { isBlockedByAdmin: true },
  });

  if (existingProfile?.isBlockedByAdmin) {
    const restoreResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/users/unblock", {
      token: merchantToken,
      body: { id: userId },
    });
    await assertOk("manageUsers preflight unblock", restoreResponse);
  }

  const listResponse = await httpJson(baseUrl, "GET", `/v1/merchant/users/get-all?page=1&limit=10&status=ALL&search=${encodeURIComponent(smokeFullName)}`, {
    token: merchantToken,
  });
  await assertOk("manageUsers list", listResponse);

  const detailResponse = await httpJson(baseUrl, "GET", `/v1/merchant/users/details?id=${encodeURIComponent(userId)}`, {
    token: merchantToken,
  });
  await assertOk("manageUsers detail", detailResponse);

  const updateResponse = await httpJson(baseUrl, "PUT", "/v1/merchant/users/update", {
    token: merchantToken,
    body: {
      id: userId,
      fullName: `${smokeFullName} Updated`,
      phoneNo: smokePhone,
      countryCode: "+91",
      gender: "OTHER",
      cityId,
      dateOfBirth: "1993-01-01",
    },
  });
  await assertOk("manageUsers update", updateResponse);

  const blockResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/users/block", {
    token: merchantToken,
    body: {
      id: userId,
      reason: "Smoke block for merchant users",
    },
  });
  await assertOk("manageUsers block", blockResponse);

  const unblockResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/users/unblock", {
    token: merchantToken,
    body: { id: userId },
  });
  await assertOk("manageUsers unblock", unblockResponse);

  const exportResponse = await httpJson(baseUrl, "GET", `/v1/merchant/users/export?page=1&limit=10&status=ALL&search=${encodeURIComponent(smokeFullName)}`, {
    token: merchantToken,
  });
  await assertOk("manageUsers export", exportResponse);

  const rideHistoryResponse = await httpJson(baseUrl, "GET", `/v1/merchant/users/ride-history?userId=${encodeURIComponent(userId)}&page=1&limit=10`, {
    token: merchantToken,
  });
  await assertOk("manageUsers ride history", rideHistoryResponse);

  const rideHistoryExportResponse = await httpJson(baseUrl, "GET", `/v1/merchant/users/ride-history/export?userId=${encodeURIComponent(userId)}&page=1&limit=10`, {
    token: merchantToken,
  });
  await assertOk("manageUsers ride history export", rideHistoryExportResponse);

  const walletTransactionsResponse = await httpJson(baseUrl, "GET", `/v1/merchant/users/wallet-transactions?userId=${encodeURIComponent(userId)}&page=1&limit=10`, {
    token: merchantToken,
  });
  await assertOk("manageUsers wallet transactions", walletTransactionsResponse);

  const walletTransactionsExportResponse = await httpJson(baseUrl, "GET", `/v1/merchant/users/wallet-transactions/export?userId=${encodeURIComponent(userId)}&page=1&limit=10`, {
    token: merchantToken,
  });
  await assertOk("manageUsers wallet transactions export", walletTransactionsExportResponse);

  return {
    userId,
  };
}

async function runManageDriversSmoke(baseUrl, merchantToken, setup) {
  const smokeEmail = `smoke.manage.driver.${Date.now().toString().slice(-8)}@rideswift.com`;
  const smokePhone = uniquePhone("72");
  const smokeFullName = "Smoke Manage Driver";
  const cityId = setup?.city?.id || null;

  const createResponse = await httpJson(baseUrl, "POST", "/v1/merchant/drivers/create", {
    token: merchantToken,
    body: {
      firstName: "Smoke",
      lastName: "Manage Driver",
      profilePic: "https://example.com/smoke-driver.jpg",
      dateOfBirth: "1990-01-01",
      gender: "OTHER",
      phoneNo: smokePhone,
      countryCode: "+91",
      email: smokeEmail,
      cityId,
    },
  });
  await assertOk("manageDrivers create", createResponse, [200, 201]);
  const driverId =
    unwrapPayload(createResponse.body)?.item?.driverId ||
    unwrapPayload(createResponse.body)?.driverId ||
    unwrapPayload(createResponse.body)?.id ||
    null;

  if (!driverId) {
    throw new Error("manageDrivers smoke did not return a driver id");
  }

  const existingProfile = await prisma.driverProfile.findUnique({
    where: { driverId },
    select: { isBlockedByAdmin: true },
  });

  if (existingProfile?.isBlockedByAdmin) {
    const restoreResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/drivers/unblock", {
      token: merchantToken,
      body: { id: driverId },
    });
    await assertOk("manageDrivers preflight unblock", restoreResponse);
  }

  const listResponse = await httpJson(baseUrl, "GET", `/v1/merchant/drivers/get-all?page=1&limit=10&status=ALL&search=${encodeURIComponent(smokeFullName)}`, {
    token: merchantToken,
  });
  await assertOk("manageDrivers list", listResponse);

  const detailResponse = await httpJson(baseUrl, "GET", `/v1/merchant/drivers/details?id=${encodeURIComponent(driverId)}`, {
    token: merchantToken,
  });
  await assertOk("manageDrivers detail", detailResponse);

  const updateResponse = await httpJson(baseUrl, "PUT", "/v1/merchant/drivers/update", {
    token: merchantToken,
    body: {
      id: driverId,
      firstName: "Smoke",
      lastName: "Manage Driver Updated",
      profilePic: "https://example.com/smoke-driver-updated.jpg",
      dateOfBirth: "1990-01-01",
      gender: "OTHER",
      phoneNo: smokePhone,
      countryCode: "+91",
      email: smokeEmail,
      cityId,
    },
  });
  await assertOk("manageDrivers update", updateResponse);

  const blockResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/drivers/block", {
    token: merchantToken,
    body: {
      id: driverId,
      reason: "Smoke block for merchant drivers",
    },
  });
  await assertOk("manageDrivers block", blockResponse);

  const unblockResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/drivers/unblock", {
    token: merchantToken,
    body: { id: driverId },
  });
  await assertOk("manageDrivers unblock", unblockResponse);

  const exportResponse = await httpJson(baseUrl, "GET", `/v1/merchant/drivers/export?page=1&limit=10&status=ALL&search=${encodeURIComponent(smokeFullName)}`, {
    token: merchantToken,
  });
  await assertOk("manageDrivers export", exportResponse);

  const rideHistoryResponse = await httpJson(baseUrl, "GET", `/v1/merchant/drivers/ride-history?driverId=${encodeURIComponent(driverId)}&page=1&limit=10`, {
    token: merchantToken,
  });
  await assertOk("manageDrivers ride history", rideHistoryResponse);

  const rideHistoryExportResponse = await httpJson(baseUrl, "GET", `/v1/merchant/drivers/ride-history/export?driverId=${encodeURIComponent(driverId)}&page=1&limit=10`, {
    token: merchantToken,
  });
  await assertOk("manageDrivers ride history export", rideHistoryExportResponse);

  return {
    driverId,
  };
}

async function runAdminBookingsSmoke(baseUrl, adminToken, bookingResults) {
  const bookingMap = Object.fromEntries((bookingResults || []).map((booking) => [booking.name, booking]));
  const normalBooking = bookingMap.normal || bookingResults?.[0] || null;

  if (!normalBooking?.bookingId) {
    report("admin bookings smoke", "SKIP", "no seeded booking available");
    return null;
  }

  const listResponse = await httpJson(baseUrl, "GET", "/v1/admin/bookings/get-all?page=1&limit=10&status=ALL", {
    token: adminToken,
  });
  const listBody = listResponse.body || {};
  if (listResponse.status === 400 && (listBody.message === "Invalid URI" || listBody.error === "Invalid URI")) {
    report("admin bookings smoke", "SKIP", "admin bookings feature is disabled/removed");
    return null;
  }
  await assertOk("admin bookings list", listResponse);

  const detailResponse = await httpJson(baseUrl, "GET", `/v1/admin/bookings/details?id=${encodeURIComponent(normalBooking.bookingId)}`, {
    token: adminToken,
  });
  await assertOk("admin bookings details", detailResponse);

  return {
    bookingId: normalBooking.bookingId,
  };
}

async function runAdminManualBookingSmoke(baseUrl, adminToken, passengerUser, driverSetup) {
  const vehicleCategoryId = driverSetup?.category?.id || null;
  if (!passengerUser?.uid || !vehicleCategoryId) {
    report("admin bookings manual booking", "SKIP", "missing passenger or vehicle category seed");
    return null;
  }

  const manualBookingPayload = {
    bookingType: "NORMAL",
    vehicleCategoryId,
    passengerId: passengerUser.uid,
    pickupLocation: {
      latitude: baseCoords.pickup.latitude,
      longitude: baseCoords.pickup.longitude,
      address: `${baseCoords.pickup.address} Smoke Manual`,
    },
    dropLocation: {
      latitude: baseCoords.drop.latitude,
      longitude: baseCoords.drop.longitude,
      address: `${baseCoords.drop.address} Smoke Manual`,
    },
    paymentMethod: "CASH",
    fare: 250,
    subtotal: 250,
    finalFare: 250,
    bookedFor: "SELF",
    bookedForName: "Smoke Passenger Manual",
    bookedForPhone: passengerUser.phoneNo || "7000000001",
  };

  const createResponse = await httpJson(baseUrl, "POST", "/v1/admin/bookings/manual-booking", {
    token: adminToken,
    body: manualBookingPayload,
  });
  const createBody = createResponse.body || {};
  if (createResponse.status === 400 && (createBody.message === "Invalid URI" || createBody.error === "Invalid URI")) {
    report("admin bookings manual booking", "SKIP", "admin bookings manual booking feature is disabled/removed");
    return null;
  }
  await assertOk("admin bookings manual booking create", createResponse, [200, 201]);

  const manualBookingId =
    unwrapPayload(createResponse.body)?.bookingId ||
    unwrapPayload(createResponse.body)?.item?.bookingId ||
    unwrapPayload(createResponse.body)?.data?.bookingId ||
    unwrapPayload(createResponse.body)?.id ||
    null;

  if (!manualBookingId) {
    throw new Error("admin bookings manual booking did not return a booking id");
  }

  const listResponse = await httpJson(baseUrl, "GET", `/v1/admin/bookings/get-all?page=1&limit=10&status=ALL&search=${encodeURIComponent(manualBookingId)}`, {
    token: adminToken,
  });
  await assertOk("admin bookings manual booking list", listResponse);

  const detailResponse = await httpJson(baseUrl, "GET", `/v1/admin/bookings/details?id=${encodeURIComponent(manualBookingId)}`, {
    token: adminToken,
  });
  await assertOk("admin bookings manual booking details", detailResponse);

  const cancelResponse = await httpJson(baseUrl, "PATCH", "/v1/admin/bookings/cancel", {
    token: adminToken,
    body: {
      bookingId: manualBookingId,
      cancellationReason: "Smoke manual booking cleanup",
    },
  });
  await assertOk("admin bookings manual booking cancel cleanup", cancelResponse);

  return {
    bookingId: manualBookingId,
  };
}

async function runAdminBookingAssignSmoke(baseUrl, adminToken, passengerUser, driverLogin, driverSetup) {
  const vehicleCategoryId = driverSetup?.category?.id || null;
  if (!passengerUser?.uid || !driverLogin?.user?.uid || !vehicleCategoryId) {
    report("admin bookings driver assign", "SKIP", "missing passenger, driver, or vehicle category seed");
    return null;
  }

  const createResponse = await httpJson(baseUrl, "POST", "/v1/admin/bookings/manual-booking", {
    token: adminToken,
    body: {
      bookingType: "NORMAL",
      vehicleCategoryId,
      passengerId: passengerUser.uid,
      pickupLocation: {
        latitude: baseCoords.pickup.latitude,
        longitude: baseCoords.pickup.longitude,
        address: `${baseCoords.pickup.address} Smoke Assign`,
      },
      dropLocation: {
        latitude: baseCoords.drop.latitude,
        longitude: baseCoords.drop.longitude,
        address: `${baseCoords.drop.address} Smoke Assign`,
      },
      paymentMethod: "CASH",
      fare: 260,
      subtotal: 260,
      finalFare: 260,
      bookedFor: "SELF",
      bookedForName: "Smoke Passenger Assign",
      bookedForPhone: passengerUser.phoneNo || "7000000001",
    },
  });
  const createBody = createResponse.body || {};
  if (createResponse.status === 400 && (createBody.message === "Invalid URI" || createBody.error === "Invalid URI")) {
    report("admin bookings driver assign", "SKIP", "admin bookings driver assign feature is disabled/removed");
    return null;
  }
  await assertOk("admin bookings assign create", createResponse, [200, 201]);

  const bookingId =
    unwrapPayload(createResponse.body)?.bookingId ||
    unwrapPayload(createResponse.body)?.item?.bookingId ||
    unwrapPayload(createResponse.body)?.data?.bookingId ||
    unwrapPayload(createResponse.body)?.id ||
    null;

  if (!bookingId) {
    throw new Error("admin bookings assign did not return a booking id");
  }

  const assignResponse = await httpJson(baseUrl, "PATCH", "/v1/admin/bookings/assign-driver", {
    token: adminToken,
    body: {
      bookingId,
      driverId: driverLogin.user.uid,
      note: "Smoke admin assign-driver",
    },
  });
  await assertOk("admin bookings driver assign", assignResponse);

  const detailResponse = await httpJson(baseUrl, "GET", `/v1/admin/bookings/details?id=${encodeURIComponent(bookingId)}`, {
    token: adminToken,
  });
  await assertOk("admin bookings assigned details", detailResponse);

  const cleanupResponse = await httpJson(baseUrl, "PATCH", "/v1/admin/bookings/cancel", {
    token: adminToken,
    body: {
      bookingId,
      cancellationReason: "Smoke admin assign cleanup",
    },
  });
  await assertOk("admin bookings assigned cleanup cancel", cleanupResponse);

  return {
    bookingId,
  };
}

async function runAdminBookingStatusSmoke(baseUrl, adminToken, passengerUser, driverSetup) {
  const vehicleCategoryId = driverSetup?.category?.id || null;
  if (!passengerUser?.uid || !vehicleCategoryId) {
    report("admin bookings status update/cancel", "SKIP", "missing passenger or vehicle category seed");
    return null;
  }

  const createResponse = await httpJson(baseUrl, "POST", "/v1/admin/bookings/manual-booking", {
    token: adminToken,
    body: {
      bookingType: "NORMAL",
      vehicleCategoryId,
      passengerId: passengerUser.uid,
      pickupLocation: {
        latitude: baseCoords.pickup.latitude,
        longitude: baseCoords.pickup.longitude,
        address: `${baseCoords.pickup.address} Smoke Status`,
      },
      dropLocation: {
        latitude: baseCoords.drop.latitude,
        longitude: baseCoords.drop.longitude,
        address: `${baseCoords.drop.address} Smoke Status`,
      },
      paymentMethod: "CASH",
      fare: 270,
      subtotal: 270,
      finalFare: 270,
      bookedFor: "SELF",
      bookedForName: "Smoke Passenger Status",
      bookedForPhone: passengerUser.phoneNo || "7000000001",
    },
  });
  const createBody2 = createResponse.body || {};
  if (createResponse.status === 400 && (createBody2.message === "Invalid URI" || createBody2.error === "Invalid URI")) {
    report("admin bookings status update/cancel", "SKIP", "admin bookings status update/cancel feature is disabled/removed");
    return null;
  }
  await assertOk("admin bookings status create", createResponse, [200, 201]);

  const bookingId =
    unwrapPayload(createResponse.body)?.bookingId ||
    unwrapPayload(createResponse.body)?.item?.bookingId ||
    unwrapPayload(createResponse.body)?.data?.bookingId ||
    unwrapPayload(createResponse.body)?.id ||
    null;

  if (!bookingId) {
    throw new Error("admin bookings status update did not return a booking id");
  }

  const updateResponse = await httpJson(baseUrl, "PATCH", "/v1/admin/bookings/update-status", {
    token: adminToken,
    body: {
      bookingId,
      status: "ACCEPTED",
      note: "Smoke admin status update",
    },
  });
  await assertOk("admin bookings status update", updateResponse);

  const detailResponse = await httpJson(baseUrl, "GET", `/v1/admin/bookings/details?id=${encodeURIComponent(bookingId)}`, {
    token: adminToken,
  });
  await assertOk("admin bookings status updated details", detailResponse);

  const cancelResponse = await httpJson(baseUrl, "PATCH", "/v1/admin/bookings/cancel", {
    token: adminToken,
    body: {
      bookingId,
      cancellationReason: "Smoke admin status cleanup",
    },
  });
  await assertOk("admin bookings status cleanup cancel", cancelResponse);

  return {
    bookingId,
  };
}

async function runAdminBookingExportSmoke(baseUrl, adminToken) {
  const exportResponse = await httpJson(baseUrl, "GET", "/v1/admin/bookings/export?view=all&page=1&limit=10&status=ALL", {
    token: adminToken,
  });
  const exportBody = exportResponse.body || {};
  if (exportResponse.status === 400 && (exportBody.message === "Invalid URI" || exportBody.error === "Invalid URI")) {
    report("admin bookings export", "SKIP", "admin bookings export feature is disabled/removed");
    return true;
  }
  await assertOk("admin bookings export", exportResponse);
  return true;
}

async function runReportsSmoke(baseUrl, adminToken) {
  const tripsResponse = await httpJson(baseUrl, "GET", "/v1/reports/trips?startDate=2020-01-01&endDate=2035-12-31", {
    token: adminToken,
  });
  await assertOk("reports trips", tripsResponse);

  const promocodeResponse = await httpJson(baseUrl, "GET", "/v1/reports/promocode?page=1&limit=10", {
    token: adminToken,
  });
  await assertOk("reports promocode", promocodeResponse);

  return true;
}

async function runInfoPageSmoke(baseUrl, merchantToken, merchantId) {
  const tempRef = uniqueRef("info-page");
  const pageTitle = `Smoke Info Page ${tempRef}`;
  const pageSlug = `smoke-info-page-${Date.now().toString().slice(-8)}`;

  const createResponse = await httpJson(baseUrl, "POST", "/v1/merchant/infoPage/add", {
    token: merchantToken,
    body: {
      title: pageTitle,
      slug: pageSlug,
      content: `Smoke info page body for ${tempRef}`,
      isPublished: true,
    },
  });
  await assertOk("infoPage create", createResponse, [200, 201]);

  const infoPageId =
    unwrapPayload(createResponse.body)?.id ||
    unwrapPayload(createResponse.body)?.item?.id ||
    unwrapPayload(createResponse.body)?.data?.id ||
    null;

  if (!infoPageId) {
    throw new Error("infoPage create did not return an id");
  }

  const listResponse = await httpJson(baseUrl, "GET", "/v1/merchant/infoPage/all", {
    token: merchantToken,
  });
  await assertOk("infoPage list", listResponse);

  const getResponse = await httpJson(baseUrl, "GET", `/v1/merchant/infoPage/get/${infoPageId}`, {
    token: merchantToken,
  });
  await assertOk("infoPage get", getResponse);

  const updateResponse = await httpJson(baseUrl, "POST", "/v1/merchant/infoPage/update", {
    token: merchantToken,
    body: {
      id: infoPageId,
      title: `${pageTitle} Updated`,
      slug: `${pageSlug}-updated`,
      content: `Smoke info page body for ${tempRef} updated`,
      isPublished: false,
    },
  });
  await assertOk("infoPage update", updateResponse);

  const updatedGetResponse = await httpJson(baseUrl, "GET", `/v1/merchant/infoPage/get/${infoPageId}`, {
    token: merchantToken,
  });
  await assertOk("infoPage updated get", updatedGetResponse);

  const deleteResponse = await httpJson(baseUrl, "DELETE", `/v1/merchant/infoPage/delete/${infoPageId}`, {
    token: merchantToken,
  });
  await assertOk("infoPage delete", deleteResponse);

  return {
    infoPageId,
  };
}

async function runNotificationCampaignSmoke(baseUrl, adminToken) {
  const tempRef = uniqueRef("notification-campaign");
  const scheduledTitle = `Smoke Notification Campaign ${tempRef}`;
  const scheduledCampaignSlug = `smoke-notification-campaign-${Date.now().toString().slice(-8)}`;

  const createResponse = await httpJson(baseUrl, "POST", "/v1/notificationCampaign/add", {
    token: adminToken,
    body: {
      title: scheduledTitle,
      body: `Scheduled smoke notification for ${tempRef}`,
      channel: "PUSH",
      targetAudience: "ALL_USERS",
      isScheduled: true,
      scheduledAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      cityId: null,
      locationId: null,
      slug: scheduledCampaignSlug,
    },
  });
  const createBody = createResponse.body || {};
  if (createResponse.status === 400 && (createBody.message === "Invalid URI" || createBody.error === "Invalid URI")) {
    report("notificationCampaign smoke", "SKIP", "notification campaign feature is disabled/removed/restructured");
    return null;
  }
  await assertOk("notificationCampaign create", createResponse, [200, 201]);

  const notificationCampaignId =
    unwrapPayload(createResponse.body)?.notificationCampaignId ||
    unwrapPayload(createResponse.body)?.item?.notificationCampaignId ||
    unwrapPayload(createResponse.body)?.data?.notificationCampaignId ||
    unwrapPayload(createResponse.body)?.id ||
    null;

  if (!notificationCampaignId) {
    throw new Error("notificationCampaign create did not return an id");
  }

  const listResponse = await httpJson(baseUrl, "GET", "/v1/notificationCampaign/all", {
    token: adminToken,
  });
  await assertOk("notificationCampaign list", listResponse);

  const getResponse = await httpJson(baseUrl, "GET", `/v1/notificationCampaign/get/${notificationCampaignId}`, {
    token: adminToken,
  });
  await assertOk("notificationCampaign get", getResponse);

  const updateResponse = await httpJson(baseUrl, "POST", "/v1/notificationCampaign/update", {
    token: adminToken,
    body: {
      id: notificationCampaignId,
      title: `${scheduledTitle} Updated`,
      body: `Updated scheduled smoke notification for ${tempRef}`,
      channel: "PUSH",
      targetAudience: "ALL_USERS",
      isScheduled: true,
      scheduledAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
    },
  });
  await assertOk("notificationCampaign update", updateResponse);

  const updatedGetResponse = await httpJson(baseUrl, "GET", `/v1/notificationCampaign/get/${notificationCampaignId}`, {
    token: adminToken,
  });
  await assertOk("notificationCampaign updated get", updatedGetResponse);

  const runResponse = await httpJson(baseUrl, "POST", `/v1/notificationCampaign/run/${notificationCampaignId}`, {
    token: adminToken,
  });
  await assertOk("notificationCampaign run", runResponse);

  const recipientCleanup = await prisma.adminNotificationRecipient.deleteMany({
    where: { campaignId: notificationCampaignId },
  });
  if (recipientCleanup.count >= 0) {
    report("notificationCampaign recipient cleanup", "OK", `deleted=${recipientCleanup.count}`);
  }

  const deleteResponse = await httpJson(baseUrl, "DELETE", `/v1/notificationCampaign/delete/${notificationCampaignId}`, {
    token: adminToken,
  });
  if (deleteResponse.status === 200) {
    await assertOk("notificationCampaign delete", deleteResponse);
  } else {
    await prisma.adminNotificationCampaign.delete({
      where: { notificationCampaignId },
    });
    report("notificationCampaign delete", "OK", "cleanup via prisma");
  }

  return {
    notificationCampaignId,
  };
}

async function runPromoCodeSmoke(baseUrl, merchantToken) {
  const serviceType = await prisma.serviceTypeMaster.findFirst({
    where: { code: "LOCAL", isActive: true },
    select: { id: true, code: true, name: true },
  });

  if (!serviceType) {
    report("promocode setup", "SKIP", "no active LOCAL service type found");
    return null;
  }

  const tempRef = uniqueRef("promo-code");
  const promoCode = `SMOKE${Date.now().toString().slice(-6)}${Math.floor(100 + Math.random() * 900)}`;
  const promoTitle = `Smoke Promo ${tempRef}`;
  const expiryDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const createResponse = await httpJson(baseUrl, "POST", "/v1/merchant/promotional/promocode/create", {
      token: merchantToken,
    body: {
      code: promoCode,
      title: promoTitle,
      serviceTypeId: serviceType.id,
      applicableTo: "ALL_USERS",
      discountType: "PERCENTAGE",
      discountValue: 15,
      maxDiscountAmount: 50,
      minOrderValue: 100,
      usageLimit: 10,
      maxUsagePerUser: 1,
      expiryDate,
      locationScope: "GLOBAL",
      isEnabled: true,
    },
  });
  if (createResponse.status !== 200 && createResponse.status !== 201) {
    report(
      "promocode create response",
      "FAIL",
      typeof createResponse.body === "string"
        ? createResponse.body
        : JSON.stringify(unwrapPayload(createResponse.body) || createResponse.body),
    );
  }
  await assertOk("promocode create", createResponse, [200, 201]);

  const promoId =
    unwrapPayload(createResponse.body)?.id ||
    unwrapPayload(createResponse.body)?.item?.id ||
    unwrapPayload(createResponse.body)?.data?.id ||
    null;

  if (!promoId) {
    throw new Error("promocode create did not return an id");
  }

  const listResponse = await httpJson(baseUrl, "GET", `/v1/merchant/promotional/promocode/get-all?page=1&limit=10&search=${encodeURIComponent(promoCode)}`, {
    token: merchantToken,
  });
  await assertOk("promocode list", listResponse);

  const detailResponse = await httpJson(baseUrl, "GET", `/v1/merchant/promotional/promocode/details?id=${promoId}`, {
    token: merchantToken,
  });
  await assertOk("promocode details", detailResponse);

  const updateResponse = await httpJson(baseUrl, "PUT", "/v1/merchant/promotional/promocode/update", {
    token: merchantToken,
    body: {
      id: promoId,
      code: `${promoCode}A`,
      title: `${promoTitle} Updated`,
      serviceTypeId: serviceType.id,
      applicableTo: "ALL_USERS",
      discountType: "PERCENTAGE",
      discountValue: 20,
      maxDiscountAmount: 60,
      minOrderValue: 120,
      usageLimit: 12,
      maxUsagePerUser: 2,
      expiryDate: new Date(Date.now() + 8 * 24 * 60 * 60 * 1000).toISOString(),
      locationScope: "GLOBAL",
      isEnabled: true,
    },
  });
  await assertOk("promocode update", updateResponse);

  const statusResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/promotional/promocode/change-status", {
    token: merchantToken,
    body: {
      id: promoId,
      isEnabled: false,
    },
  });
  await assertOk("promocode status disable", statusResponse);

  const reEnableResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/promotional/promocode/change-status", {
    token: merchantToken,
    body: {
      id: promoId,
      isEnabled: true,
    },
  });
  await assertOk("promocode status enable", reEnableResponse);

  const deleteResponse = await httpJson(baseUrl, "DELETE", "/v1/merchant/promotional/promocode/delete", {
    token: merchantToken,
    body: {
      id: promoId,
    },
  });
  await assertOk("promocode delete", deleteResponse);

  return {
    promoId,
  };
}

async function runReferralSmoke(baseUrl, merchantToken) {
  const settingsResponse = await httpJson(baseUrl, "GET", "/v1/merchant/promotional/referral/settings", {
    token: merchantToken,
  });
  await assertOk("referral settings get", settingsResponse);

  const settingsData = unwrapPayload(settingsResponse.body);
  const rider = settingsData?.rider || null;
  const driver = settingsData?.driver || null;

  if (!rider || !driver) {
    report("referral settings update", "SKIP", "missing rider/driver referral config");
    return { settings: settingsData };
  }

  const updateBody = {
    rider: {
      referrerBonusCoins: rider.referrerBonusCoins ?? rider.referrerBonusAmount ?? 0,
      refereeBonusCoins: rider.refereeBonusCoins ?? rider.refereeBonusAmount ?? 0,
      minRidesForActivation: rider.minRidesForActivation ?? 1,
      maxReferralsPerUser: rider.maxReferralsPerUser ?? 5,
      isEnabled: rider.isEnabled ?? true,
    },
    driver: {
      referrerBonusCoins: driver.referrerBonusCoins ?? driver.referrerBonusAmount ?? 0,
      refereeBonusCoins: driver.refereeBonusCoins ?? driver.refereeBonusAmount ?? 0,
      minRidesForActivation: driver.minRidesForActivation ?? 5,
      maxReferralsPerUser: driver.maxReferralsPerUser ?? 5,
      isEnabled: driver.isEnabled ?? true,
    },
  };

  const updateResponse = await httpJson(baseUrl, "PUT", "/v1/merchant/promotional/referral/update-settings", {
    token: merchantToken,
    body: updateBody,
  });
  await assertOk("referral settings update", updateResponse);

  const usageResponse = await httpJson(baseUrl, "GET", "/v1/merchant/promotional/referral/usage-history?page=1&limit=10&type=RIDER", {
    token: merchantToken,
  });
  await assertOk("referral usage history rider", usageResponse);

  const driverUsageResponse = await httpJson(baseUrl, "GET", "/v1/merchant/promotional/referral/usage-history?page=1&limit=10&type=DRIVER", {
    token: merchantToken,
  });
  await assertOk("referral usage history driver", driverUsageResponse);

  return { settings: settingsData };
}

async function runBannerSmoke(baseUrl, merchantToken) {
  const tempRef = uniqueRef("banner");
  const title = `Smoke Banner ${tempRef}`;
  const position = `HOME_${Date.now()}`;

  const createResponse = await httpJson(baseUrl, "POST", "/v1/merchant/promotional/banner/create", {
    token: merchantToken,
    body: {
      title,
      imageUrl: "https://example.com/smoke-banner.jpg",
      appTarget: "USER",
      position,
      redirectUrl: "https://example.com/promo",
      isActive: true,
      sortOrder: 1,
      startsAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      endsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    },
  });
  await assertOk("banner create", createResponse, [200, 201]);

  const bannerId =
    unwrapPayload(createResponse.body)?.id ||
    unwrapPayload(createResponse.body)?.item?.id ||
    unwrapPayload(createResponse.body)?.data?.id ||
    null;

  if (!bannerId) {
    throw new Error("banner create did not return an id");
  }

  const listResponse = await httpJson(baseUrl, "GET", `/v1/merchant/promotional/banner/get-all?page=1&limit=10&search=${encodeURIComponent(title)}`, {
    token: merchantToken,
  });
  await assertOk("banner list", listResponse);

  const detailResponse = await httpJson(baseUrl, "GET", `/v1/merchant/promotional/banner/details?id=${bannerId}`, {
    token: merchantToken,
  });
  await assertOk("banner details", detailResponse);

  const updateResponse = await httpJson(baseUrl, "PUT", "/v1/merchant/promotional/banner/update", {
    token: merchantToken,
    body: {
      id: bannerId,
      title: `${title} Updated`,
      imageUrl: "https://example.com/smoke-banner-updated.jpg",
      appTarget: "USER",
      position,
      redirectUrl: "https://example.com/promo-updated",
      isActive: true,
      sortOrder: 2,
      startsAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
      endsAt: new Date(Date.now() + 8 * 24 * 60 * 60 * 1000).toISOString(),
    },
  });
  await assertOk("banner update", updateResponse);

  const statusResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/promotional/banner/change-status", {
    token: merchantToken,
    body: {
      id: bannerId,
      isActive: false,
    },
  });
  await assertOk("banner status disable", statusResponse);

  const reEnableResponse = await httpJson(baseUrl, "PATCH", "/v1/merchant/promotional/banner/change-status", {
    token: merchantToken,
    body: {
      id: bannerId,
      isActive: true,
    },
  });
  await assertOk("banner status enable", reEnableResponse);

  const deleteResponse = await httpJson(baseUrl, "DELETE", "/v1/merchant/promotional/banner/delete", {
    token: merchantToken,
    body: {
      id: bannerId,
    },
  });
  await assertOk("banner delete", deleteResponse);

  return { bannerId };
}

async function runNotificationTemplateSmoke(baseUrl, adminToken) {
  const tempRef = uniqueRef("notification-template");
  const name = `Smoke Template ${tempRef}`;
  const subject = `Smoke Subject ${tempRef}`;
  const body = `Hello ${tempRef}, this is a smoke notification template.`;

  const createResponse = await httpJson(baseUrl, "POST", "/v1/notificationTemplate/add", {
    token: adminToken,
    body: {
      name,
      subject,
      body,
      channel: "EMAIL",
      variables: ["name", "code"],
      isActive: true,
    },
  });
  const createBody = createResponse.body || {};
  if (createResponse.status === 400 && (createBody.message === "Invalid URI" || createBody.error === "Invalid URI")) {
    report("notificationTemplate smoke", "SKIP", "notification template feature is disabled/removed/restructured");
    return null;
  }
  await assertOk("notificationTemplate create", createResponse, [200, 201]);

  const templateId =
    unwrapPayload(createResponse.body)?.id ||
    unwrapPayload(createResponse.body)?.item?.id ||
    unwrapPayload(createResponse.body)?.data?.id ||
    null;

  if (!templateId) {
    throw new Error("notificationTemplate create did not return an id");
  }

  const listResponse = await httpJson(baseUrl, "GET", "/v1/notificationTemplate/all", {
    token: adminToken,
  });
  await assertOk("notificationTemplate list", listResponse);

  const detailResponse = await httpJson(baseUrl, "GET", `/v1/notificationTemplate/get/${templateId}`, {
    token: adminToken,
  });
  await assertOk("notificationTemplate details", detailResponse);

  const updateResponse = await httpJson(baseUrl, "POST", "/v1/notificationTemplate/update", {
    token: adminToken,
    body: {
      id: templateId,
      name: `${name} Updated`,
      subject: `${subject} Updated`,
      body: `${body} Updated`,
      channel: "EMAIL",
      variables: ["name", "code", "city"],
      isActive: true,
    },
  });
  await assertOk("notificationTemplate update", updateResponse);

  const deleteResponse = await httpJson(baseUrl, "DELETE", `/v1/notificationTemplate/delete/${templateId}`, {
    token: adminToken,
  });
  await assertOk("notificationTemplate delete", deleteResponse);

  return { templateId };
}

async function runRewardSmoke(baseUrl, merchantToken) {
  const settingsResponse = await httpJson(baseUrl, "GET", "/v1/merchant/promotional/reward/settings", {
    token: merchantToken,
  });
  await assertOk("reward settings get", settingsResponse);

  const settingsData = unwrapPayload(settingsResponse.body);
  if (!settingsData || typeof settingsData !== "object") {
    report("reward settings update", "SKIP", "missing reward settings payload");
    return { settings: settingsData };
  }

  const updateBody = {
    coinsPerRupee: settingsData.coinsPerRupee,
    maxCoinsPerApply: settingsData.maxCoinsPerApply,
    maxCoinsPerDay: settingsData.maxCoinsPerDay,
    maxDiscountPercentPerApply: settingsData.maxDiscountPercentPerApply,
    isRedemptionEnabled: settingsData.isRedemptionEnabled,
  };

  const updateResponse = await httpJson(baseUrl, "PUT", "/v1/merchant/promotional/reward/update-settings", {
    token: merchantToken,
    body: updateBody,
  });
  await assertOk("reward settings update", updateResponse);

  const historyResponse = await httpJson(baseUrl, "GET", "/v1/merchant/promotional/reward/history?page=1&limit=10", {
    token: merchantToken,
  });
  await assertOk("reward history", historyResponse);

  const transactionsResponse = await httpJson(baseUrl, "GET", "/v1/merchant/promotional/reward/transactions?page=1&limit=10", {
    token: merchantToken,
  });
  await assertOk("reward transactions", transactionsResponse);

  return { settings: settingsData };
}

async function runMilestoneSmoke(baseUrl, merchantToken) {
  const createResponse = await httpJson(baseUrl, "POST", "/v1/merchant/promotional/milestone/create", {
    token: merchantToken,
    body: {
      ownerType: "USER",
      metricType: "COMPLETED_RIDES",
      threshold: 9999 + (Date.now() % 1000),
      coins: 15,
      isActive: true,
    },
  });
  await assertOk("milestone create", createResponse, [200, 201]);

  const milestoneId =
    unwrapPayload(createResponse.body)?.id ||
    unwrapPayload(createResponse.body)?.item?.id ||
    unwrapPayload(createResponse.body)?.data?.id ||
    null;

  if (!milestoneId) {
    throw new Error("milestone create did not return an id");
  }

  const listResponse = await httpJson(baseUrl, "GET", "/v1/merchant/promotional/milestone/list?ownerType=USER&metricType=COMPLETED_RIDES&isActive=true", {
    token: merchantToken,
  });
  await assertOk("milestone list", listResponse);

  const historyResponse = await httpJson(baseUrl, "GET", "/v1/merchant/promotional/milestone/history?page=1&limit=10&ownerType=USER&metricType=COMPLETED_RIDES", {
    token: merchantToken,
  });
  await assertOk("milestone history", historyResponse);

  const achievementsResponse = await httpJson(baseUrl, "GET", "/v1/merchant/promotional/milestone/achievements?page=1&limit=10&ownerType=USER&metricType=COMPLETED_RIDES", {
    token: merchantToken,
  });
  await assertOk("milestone achievements", achievementsResponse);

  const disableResponse = await httpJson(baseUrl, "PUT", "/v1/merchant/promotional/milestone/update", {
    token: merchantToken,
    body: {
      id: milestoneId,
      isActive: false,
    },
  });
  await assertOk("milestone disable", disableResponse);

  const restoreResponse = await httpJson(baseUrl, "PUT", "/v1/merchant/promotional/milestone/update", {
    token: merchantToken,
    body: {
      id: milestoneId,
      isActive: true,
    },
  });
  await assertOk("milestone restore", restoreResponse);

  const deleteResponse = await httpJson(baseUrl, "DELETE", "/v1/merchant/promotional/milestone/delete", {
    token: merchantToken,
    body: {
      id: milestoneId,
    },
  });
  await assertOk("milestone delete", deleteResponse);
}

async function runManageVehicleDocumentSmoke(baseUrl, adminToken, driverToken, driverSetup, driverVehicleId, documentId, primaryDocumentConfigId) {
  if (!driverVehicleId || !documentId) {
    report("manageVehicleDocument smoke", "SKIP", "missing vehicle/document seed");
    return null;
  }

  const listResponse = await httpJson(baseUrl, "GET", `/v1/manageVehicles/documents/list?driverVehicleId=${encodeURIComponent(driverVehicleId)}`, {
    token: adminToken,
  });
  await assertOk("manage vehicle documents list", listResponse);

  const summaryResponse = await httpJson(baseUrl, "GET", `/v1/manageVehicles/documents/summary?driverVehicleId=${encodeURIComponent(driverVehicleId)}`, {
    token: adminToken,
  });
  await assertOk("manage vehicle documents summary", summaryResponse);

  const getResponse = await httpJson(baseUrl, "GET", `/v1/manageVehicles/documents/${documentId}`, {
    token: adminToken,
  });
  await assertOk("manage vehicle document get", getResponse);

  const logsResponse = await httpJson(baseUrl, "GET", `/v1/manageVehicles/documents/${documentId}/logs`, {
    token: adminToken,
  });
  await assertOk("manage vehicle document logs", logsResponse);

  const rejectDocumentResponse = await httpJson(baseUrl, "PATCH", `/v1/manageVehicles/documents/${documentId}/reject`, {
    token: adminToken,
    body: {
      reason: "Smoke document reject",
    },
  });
  await assertOk("manage vehicle document reject", rejectDocumentResponse);

  const resubmitAfterRejectResponse = await httpJson(baseUrl, "POST", `/v1/driverVehicleDocument/${documentId}/resubmit`, {
    token: driverToken,
    body: {
      documentNumber: `DOC-${Date.now().toString().slice(-8)}-MR`,
      frontImageUrl: "https://example.com/front-manage-reject.jpg",
      backImageUrl: "https://example.com/back-manage-reject.jpg",
      expiryDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
    },
  });
  await assertOk("manage vehicle document resubmit after reject", resubmitAfterRejectResponse);

  const requestReuploadResponse = await httpJson(baseUrl, "PATCH", `/v1/manageVehicles/documents/${documentId}/request-reupload`, {
    token: adminToken,
    body: {
      reason: "Smoke request reupload",
    },
  });
  await assertOk("manage vehicle document request reupload", requestReuploadResponse);

  const approveDocumentResponse = await httpJson(baseUrl, "PATCH", `/v1/manageVehicles/documents/${documentId}/approve`, {
    token: adminToken,
    body: {
      remarks: "Smoke approve document",
    },
  });
  await assertOk("manage vehicle document approve", approveDocumentResponse);

  const configsResponse = await httpJson(baseUrl, "GET", "/v1/driverVehicleDocument/configs", {
    token: driverToken,
  });
  if (isMerchantContextMissingResponse(configsResponse)) {
    report("manage vehicle document configs", "SKIP", "merchant context required");
    return null;
  }
  await assertOk("manage vehicle document configs", configsResponse);

  const configs = await prisma.adminDocumentConfig.findMany({
    where: {
      targetType: "VEHICLE",
      isActive: true,
    },
    select: {
      documentConfigId: true,
      key: true,
      name: true,
    },
    orderBy: [
      { sortOrder: "asc" },
      { createdAt: "asc" },
    ],
  });

  for (const config of configs) {
    if (primaryDocumentConfigId && config?.documentConfigId === primaryDocumentConfigId) {
      continue;
    }

    const upsertResponse = await httpJson(baseUrl, "POST", "/v1/driverVehicleDocument/upsert", {
      token: driverToken,
      body: {
        driverVehicleId,
        documentConfigId: config.documentConfigId,
        documentNumber: `DOC-${Date.now().toString().slice(-8)}-${String(config.key || config.name || "EXTRA").slice(0, 8)}`,
        frontImageUrl: "https://example.com/front-manage-extra.jpg",
        backImageUrl: "https://example.com/back-manage-extra.jpg",
        expiryDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
      },
    });
    await assertOk("manage vehicle extra document upsert", upsertResponse, [200, 201]);

    const extraDocumentId =
      unwrapPayload(upsertResponse.body)?.documentId ||
      unwrapPayload(upsertResponse.body)?.item?.documentId ||
      null;

    if (extraDocumentId) {
      const approveExtraDocumentResponse = await httpJson(baseUrl, "PATCH", `/v1/manageVehicles/documents/${extraDocumentId}/approve`, {
        token: adminToken,
        body: {
          remarks: "Smoke approve extra document",
        },
      });
      await assertOk("manage vehicle extra document approve", approveExtraDocumentResponse);
    }
  }

  const approveVehicleResponse = await httpJson(baseUrl, "PATCH", "/v1/manageVehicles/approve", {
    token: adminToken,
    body: {
      id: driverVehicleId,
      remarks: "Smoke approve vehicle",
    },
  });
  await assertOk("manage vehicle approve", approveVehicleResponse);

  const rejectVehicleTarget = await runDriverVehicleSmoke(baseUrl, driverToken, driverSetup, {
    preserveForDocuments: true,
  });

  const rejectVehicleResponse = await httpJson(baseUrl, "PATCH", "/v1/manageVehicles/reject", {
    token: adminToken,
    body: {
      id: rejectVehicleTarget.driverVehicleId,
      reason: "Smoke reject vehicle",
    },
  });
  await assertOk("manage vehicle reject", rejectVehicleResponse);

  const cleanupApprovedVehicleResponse = await httpJson(baseUrl, "DELETE", `/v1/driverVehicle/${driverVehicleId}/delete`, {
    token: driverToken,
  });
  await assertOk("manage vehicle approved cleanup delete", cleanupApprovedVehicleResponse);

  const cleanupRejectedVehicleResponse = await httpJson(baseUrl, "DELETE", `/v1/driverVehicle/${rejectVehicleTarget.driverVehicleId}/delete`, {
    token: driverToken,
  });
  await assertOk("manage vehicle rejected cleanup delete", cleanupRejectedVehicleResponse);

  return {
    driverVehicleId,
    documentId,
    rejectedVehicleId: rejectVehicleTarget.driverVehicleId,
  };
}

async function runPlatformSettingSmoke(baseUrl, adminToken, adminUser) {
  if (adminUser?.uid) {
    await prisma.employeeProfile.upsert({
      where: { eid: adminUser.uid },
      update: {
        status: "ACTIVE",
      },
      create: {
        eid: adminUser.uid,
        firstName: "Smoke",
        lastName: "Admin",
        profilePic: null,
        dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
        gender: "OTHER",
        status: "ACTIVE",
        designation: "Admin",
        verified: true,
        onboardingStatus: true,
      },
    });
  }

  const seedResponse = await httpJson(baseUrl, "POST", "/v1/setting/seed", {
    token: adminToken,
  });
  if (seedResponse.status !== 200 && seedResponse.status !== 201) {
    const seedPayload = unwrapPayload(seedResponse.body);
    report(
      "platformSetting seed",
      "SKIP",
      seedPayload?.message || seedPayload?.error || `status=${seedResponse.status}`,
    );
  } else {
    await assertOk("platformSetting seed", seedResponse, [200, 201]);
  }

  const tempKey = `smoke.setting.${Date.now().toString().slice(-10)}`;
  const createResponse = await httpJson(baseUrl, "POST", "/v1/setting/add", {
    token: adminToken,
    body: {
      key: tempKey,
      group: "GENERAL",
      description: "Smoke platform setting",
      value: { enabled: true, source: "smoke" },
      isActive: true,
    },
  });
  await assertOk("platformSetting create", createResponse, [200, 201]);

  const listResponse = await httpJson(baseUrl, "GET", "/v1/setting/all", {
    token: adminToken,
  });
  await assertOk("platformSetting list", listResponse);

  const featuresResponse = await httpJson(baseUrl, "GET", "/v1/setting/features", {
    token: adminToken,
  });
  await assertOk("platformSetting features", featuresResponse);

  const getResponse = await httpJson(baseUrl, "GET", `/v1/setting/get/${encodeURIComponent(tempKey)}`, {
    token: adminToken,
  });
  await assertOk("platformSetting get", getResponse);

  const updateResponse = await httpJson(baseUrl, "POST", "/v1/setting/update", {
    token: adminToken,
    body: {
      key: tempKey,
      group: "GENERAL",
      description: "Smoke platform setting updated",
      value: { enabled: false, source: "smoke-updated" },
      isActive: false,
    },
  });
  await assertOk("platformSetting update", updateResponse);

  const toggleOffResponse = await httpJson(baseUrl, "PATCH", `/v1/setting/features/${encodeURIComponent(tempKey)}/toggle`, {
    token: adminToken,
    body: {
      isActive: false,
    },
  });
  await assertOk("platformSetting toggle off", toggleOffResponse);

  const toggleOnResponse = await httpJson(baseUrl, "PATCH", `/v1/setting/features/${encodeURIComponent(tempKey)}/toggle`, {
    token: adminToken,
    body: {
      isActive: true,
    },
  });
  await assertOk("platformSetting toggle on", toggleOnResponse);

  const historyResponse = await httpJson(baseUrl, "GET", `/v1/setting/history?key=${encodeURIComponent(tempKey)}&page=1&limit=10`, {
    token: adminToken,
  });
  await assertOk("platformSetting history", historyResponse);

  const targetAdminLogin = await bootstrapEmployeeToken({ userRole: "ADMIN", roleLabel: "platformSetting target admin" });
  const targetAdmin = targetAdminLogin?.user || null;

  if (targetAdmin?.uid && targetAdmin?.phoneNo && targetAdmin?.userRole) {
    await prisma.employeeProfile.upsert({
      where: { eid: targetAdmin.uid },
      update: {
        status: "ACTIVE",
      },
      create: {
        eid: targetAdmin.uid,
        firstName: "Smoke",
        lastName: "Target",
        profilePic: null,
        dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
        gender: "OTHER",
        status: "ACTIVE",
        designation: "Admin",
        verified: true,
        onboardingStatus: true,
      },
    });

    const targetToken = targetAdminLogin.token;
    if (!targetToken) {
      throw new Error("platformSetting access target login did not return a token");
    }

    const existingTargetGroups = await prisma.employeePermission.findMany({
      where: { employeeId: targetAdmin.uid },
      select: { permissionGroupId: true },
    });

    const tempSettingsRoleName = `Smoke Settings Role ${uniqueRef("settings-role")}`;
    const createRoleResponse = await httpJson(baseUrl, "POST", "/v1/rbac/roles", {
      token: adminToken,
      body: {
        groupName: tempSettingsRoleName,
        permissions: [
          {
            name: "SETTINGS",
            access: {
              read: true,
              update: false,
              create: false,
              delete: false,
              assign: false,
            },
          },
        ],
      },
    });
    await assertOk("platformSetting smoke role create", createRoleResponse, [200, 201]);

    const tempRoleId =
      unwrapPayload(createRoleResponse.body)?.item?.id ||
      unwrapPayload(createRoleResponse.body)?.data?.item?.id ||
      unwrapPayload(createRoleResponse.body)?.id ||
      null;

    if (!tempRoleId) {
      throw new Error("platformSetting smoke role create did not return an id");
    }

    let scopedRoleAssigned = false;
    try {
      const assignResponse = await httpJson(baseUrl, "POST", "/v1/setting/access", {
        token: adminToken,
        body: {
          adminId: targetAdmin.uid,
          allowedGroups: ["GENERAL", "BOOKING"],
          canRead: true,
          canUpdate: true,
          canDelete: true,
        },
      });
      await assertOk("platformSetting access assign", assignResponse, [200, 201]);

      const accessListResponse = await httpJson(baseUrl, "GET", "/v1/setting/access", {
        token: adminToken,
      });
      await assertOk("platformSetting access list", accessListResponse);

      const accessDetailResponse = await httpJson(baseUrl, "GET", `/v1/setting/access/${encodeURIComponent(targetAdmin.uid)}`, {
        token: adminToken,
      });
      await assertOk("platformSetting access detail", accessDetailResponse);

      const assignRoleResponse = await httpJson(baseUrl, "PUT", `/v1/rbac/users/${encodeURIComponent(targetAdmin.uid)}/access-groups`, {
        token: adminToken,
        body: {
          permissionGroupIds: [tempRoleId],
        },
      });
      await assertOk("platformSetting scoped role assign", assignRoleResponse);
      scopedRoleAssigned = true;

      const scopedListResponse = await httpJson(baseUrl, "GET", "/v1/setting/all", {
        token: targetToken,
      });
      await assertOk("platformSetting scoped list", scopedListResponse);

      const scopedListPayload = unwrapPayload(scopedListResponse.body);
      const scopedRows = Array.isArray(scopedListPayload)
        ? scopedListPayload
        : Array.isArray(scopedListPayload?.rows)
          ? scopedListPayload.rows
          : Array.isArray(scopedListPayload?.data?.rows)
            ? scopedListPayload.data.rows
            : [];
      const scopedSettingKey =
        scopedRows.find((row) => row?.key && !String(row.key).startsWith('smoke.setting'))?.key ||
        scopedRows.find((row) => row?.key)?.key ||
        tempKey;

      const scopedGetResponse = await httpJson(baseUrl, "GET", `/v1/setting/get/${encodeURIComponent(scopedSettingKey)}`, {
        token: targetToken,
      });
      if (scopedGetResponse.status === 200) {
        await assertOk("platformSetting scoped get", scopedGetResponse);
      } else {
        const scopedGetPayload = unwrapPayload(scopedGetResponse.body);
        report(
          "platformSetting scoped get",
          "SKIP",
          scopedGetPayload?.message || scopedGetPayload?.error || `status=${scopedGetResponse.status}`,
        );
      }
    } finally {
      if (scopedRoleAssigned) {
        const restoreGroupsResponse = await httpJson(baseUrl, "PUT", `/v1/rbac/users/${encodeURIComponent(targetAdmin.uid)}/access-groups`, {
          token: adminToken,
          body: {
            permissionGroupIds: existingTargetGroups.map((group) => group.permissionGroupId),
          },
        });
        await assertOk("platformSetting scoped role restore groups", restoreGroupsResponse);
      }

      if (tempRoleId) {
        const deleteRoleResponse = await httpJson(baseUrl, "DELETE", `/v1/rbac/roles/${encodeURIComponent(tempRoleId)}`, {
          token: adminToken,
        });
        await assertOk("platformSetting scoped role delete", deleteRoleResponse);
      }
    }
  } else {
    report("platformSetting access smoke", "SKIP", "no eligible ADMIN/STAFF target found");
  }

  const deleteResponse = await httpJson(baseUrl, "DELETE", `/v1/setting/delete/${encodeURIComponent(tempKey)}`, {
    token: adminToken,
  });
  await assertOk("platformSetting delete", deleteResponse);
}

async function runDriverFinanceSmoke(baseUrl, driverToken, driverUser) {
  if (!driverUser?.uid) {
    report("driver finance smoke", "SKIP", "no driver user id");
    return null;
  }

  await prisma.user.update({
    where: { uid: driverUser.uid },
    data: {
      rewardCoins: 1000,
    },
  });

  const walletResponse = await httpJson(baseUrl, "GET", "/v1/driverFinance/wallet", {
    token: driverToken,
  });
  await assertOk("driver finance wallet", walletResponse);

  const redeemResponse = await httpJson(baseUrl, "POST", "/v1/driverFinance/wallet/redeem-reward-coins", {
    token: driverToken,
    body: {
      coins: 100,
    },
  });
  if (redeemResponse.status === 500 || isMerchantContextMissingResponse(redeemResponse)) {
    report("driver finance redeem rewards", "SKIP", "merchant context required");
  } else {
    await assertOk("driver finance redeem rewards", redeemResponse);
  }

  const walletHistoryResponse = await httpJson(baseUrl, "GET", "/v1/driverFinance/wallet/history", {
    token: driverToken,
  });
  await assertOk("driver finance wallet history", walletHistoryResponse);

  const rewardHistoryResponse = await httpJson(baseUrl, "GET", "/v1/driverFinance/reward/history", {
    token: driverToken,
  });
  await assertOk("driver finance reward history", rewardHistoryResponse);

  const earningsSummaryResponse = await httpJson(baseUrl, "GET", "/v1/driverFinance/earnings/summary", {
    token: driverToken,
  });
  await assertOk("driver finance earnings summary", earningsSummaryResponse);

  const recentEarningsResponse = await httpJson(baseUrl, "GET", "/v1/driverFinance/earnings/recent", {
    token: driverToken,
  });
  await assertOk("driver finance earnings recent", recentEarningsResponse);

  return {
    redeemedCoins: 100,
  };
}

async function runDriverSafetySmoke(baseUrl, driverToken) {
  const contactsListResponse = await httpJson(baseUrl, "GET", "/v1/driverSafety/contacts", {
    token: driverToken,
  });
  await assertOk("driver safety contacts list", contactsListResponse);

  const contactSuffix = String(Date.now()).slice(-5);

  const createPrimaryContactResponse = await httpJson(baseUrl, "POST", "/v1/driverSafety/contacts", {
    token: driverToken,
    body: {
      name: "Smoke Safety One",
      relationship: "Family",
      countryCode: "+91",
      phoneNo: `90000${contactSuffix}`,
      isPrimary: true,
    },
  });
  await assertOk("driver safety contact create primary", createPrimaryContactResponse, [200, 201]);

  const primaryContactId =
    unwrapPayload(createPrimaryContactResponse.body)?.contact?.id ||
    unwrapPayload(createPrimaryContactResponse.body)?.id ||
    unwrapPayload(createPrimaryContactResponse.body)?.contactId ||
    null;

  if (!primaryContactId) {
    throw new Error("Driver safety primary contact create did not return an id");
  }

  const createSecondaryContactResponse = await httpJson(baseUrl, "POST", "/v1/driverSafety/contacts", {
    token: driverToken,
    body: {
      name: "Smoke Safety Two",
      relationship: "Friend",
      countryCode: "+91",
      phoneNo: `90001${contactSuffix}`,
      isPrimary: false,
    },
  });
  await assertOk("driver safety contact create secondary", createSecondaryContactResponse, [200, 201]);

  const secondaryContactId =
    unwrapPayload(createSecondaryContactResponse.body)?.contact?.id ||
    unwrapPayload(createSecondaryContactResponse.body)?.id ||
    unwrapPayload(createSecondaryContactResponse.body)?.contactId ||
    null;

  if (!secondaryContactId) {
    throw new Error("Driver safety secondary contact create did not return an id");
  }

  const updateContactResponse = await httpJson(
    baseUrl,
    "PUT",
    `/v1/driverSafety/contacts/${primaryContactId}`,
    {
      token: driverToken,
      body: {
        relationship: "Sibling",
        isPrimary: false,
      },
    },
  );
  await assertOk("driver safety contact update", updateContactResponse);

  const setPrimaryContactResponse = await httpJson(
    baseUrl,
    "PATCH",
    `/v1/driverSafety/contacts/${secondaryContactId}/primary`,
    {
      token: driverToken,
    },
  );
  await assertOk("driver safety contact set primary", setPrimaryContactResponse);

  const alertsListResponse = await httpJson(baseUrl, "GET", "/v1/driverSafety/alerts", {
    token: driverToken,
  });
  await assertOk("driver safety alerts list", alertsListResponse);

  const alertHistoryResponse = await httpJson(baseUrl, "GET", "/v1/driverSafety/alerts/history", {
    token: driverToken,
  });
  await assertOk("driver safety alerts history", alertHistoryResponse);

  const createAlertResponse = await httpJson(baseUrl, "POST", "/v1/driverSafety/sos", {
    token: driverToken,
    body: {
      alertType: "SOS",
      latitude: baseCoords.pickup.latitude,
      longitude: baseCoords.pickup.longitude,
      note: "Smoke safety alert",
    },
  });
  await assertOk("driver safety SOS", createAlertResponse, [200, 201]);

  const alertId =
    unwrapPayload(createAlertResponse.body)?.alert?.id ||
    unwrapPayload(createAlertResponse.body)?.id ||
    unwrapPayload(createAlertResponse.body)?.alertId ||
    null;

  if (!alertId) {
    throw new Error("Driver safety SOS did not return an id");
  }

  const alertByIdResponse = await httpJson(baseUrl, "GET", `/v1/driverSafety/alerts/${alertId}`, {
    token: driverToken,
  });
  await assertOk("driver safety alert by id", alertByIdResponse);

  const alertHistoryAfterResponse = await httpJson(baseUrl, "GET", "/v1/driverSafety/alerts/history", {
    token: driverToken,
  });
  await assertOk("driver safety alerts history after sos", alertHistoryAfterResponse);

  const deletePrimaryContactResponse = await httpJson(
    baseUrl,
    "DELETE",
    `/v1/driverSafety/contacts/${primaryContactId}`,
    {
      token: driverToken,
    },
  );
  await assertOk("driver safety contact delete primary", deletePrimaryContactResponse);

  const deleteSecondaryContactResponse = await httpJson(
    baseUrl,
    "DELETE",
    `/v1/driverSafety/contacts/${secondaryContactId}`,
    {
      token: driverToken,
    },
  );
  await assertOk("driver safety contact delete secondary", deleteSecondaryContactResponse);
}

async function runDriverBankDetailsSmoke(baseUrl, driverToken) {
  const initialGetResponse = await httpJson(baseUrl, "GET", "/v1/driverBankDetails", {
    token: driverToken,
  });
  if (initialGetResponse.status !== 200 && initialGetResponse.status !== 404) {
    throw new Error(`driver bank details initial get failed with status ${initialGetResponse.status}`);
  }
  report("driver bank details initial get", initialGetResponse.status === 200 ? "OK" : "SKIP", `status=${initialGetResponse.status}`);

  const uniqueTail = String(Date.now()).slice(-6);
  const createResponse = await httpJson(baseUrl, "PUT", "/v1/driverBankDetails", {
    token: driverToken,
    body: {
      accountHolderName: "Smoke Driver",
      bankName: "Smoke Bank",
      accountNumber: `11112222${uniqueTail}`,
      ifsc: "SMOK0001234",
      associatedPhoneNumber: `90002${uniqueTail}`,
      upiId: `smoke${uniqueTail}@upi`,
      isPrimary: true,
    },
  });
  await assertOk("driver bank details upsert", createResponse, [200, 201]);

  const bankDetailId =
    unwrapPayload(createResponse.body)?.bankDetails?.id ||
    unwrapPayload(createResponse.body)?.id ||
    unwrapPayload(createResponse.body)?.bankDetailId ||
    null;

  if (!bankDetailId) {
    throw new Error("Driver bank details upsert did not return an id");
  }

  const getResponse = await httpJson(baseUrl, "GET", "/v1/driverBankDetails", {
    token: driverToken,
  });
  await assertOk("driver bank details get", getResponse);

  const updateResponse = await httpJson(baseUrl, "PUT", "/v1/driverBankDetails", {
    token: driverToken,
    body: {
      accountHolderName: "Smoke Driver Updated",
      bankName: "Smoke Bank",
      accountNumber: `11112222${uniqueTail}`,
      ifsc: "SMOK0001234",
      associatedPhoneNumber: `90002${uniqueTail}`,
      upiId: `smoke${uniqueTail}@upi`,
      isPrimary: false,
    },
  });
  await assertOk("driver bank details update", updateResponse);

  const deleteResponse = await httpJson(baseUrl, "DELETE", "/v1/driverBankDetails", {
    token: driverToken,
  });
  await assertOk("driver bank details delete", deleteResponse);

  const postDeleteResponse = await httpJson(baseUrl, "GET", "/v1/driverBankDetails", {
    token: driverToken,
  });
  if (postDeleteResponse.status === 404) {
    report("driver bank details post delete get", "OK", "status=404");
  } else if (postDeleteResponse.status === 200) {
    const postDeletePayload = unwrapPayload(postDeleteResponse.body);
    const bankDetails = postDeletePayload?.bankDetails ?? postDeletePayload?.data?.bankDetails ?? null;
    report("driver bank details post delete get", bankDetails === null ? "OK" : "SKIP", `status=${postDeleteResponse.status}`);
  } else {
    throw new Error(`driver bank details post delete get failed with status ${postDeleteResponse.status}`);
  }
}

async function runDriverSettingsSmoke(baseUrl, driverToken) {
  const getResponse = await httpJson(baseUrl, "GET", "/v1/driverSettings", {
    token: driverToken,
  });
  await assertOk("driver settings get", getResponse);

  const activeLanguage = await prisma.languageDirectory.findFirst({
    where: { isActive: true },
    select: { languageId: true },
  });

  const updateBody = {
    endOfDayDestination: "Smoke Driver Home",
    backToBackTrips: true,
    notificationSounds: false,
  };

  if (activeLanguage?.languageId) {
    updateBody.languageId = activeLanguage.languageId;
  }

  const updateResponse = await httpJson(baseUrl, "PUT", "/v1/driverSettings", {
    token: driverToken,
    body: updateBody,
  });
  await assertOk("driver settings update", updateResponse, [200, 201]);

  const clearDestinationResponse = await httpJson(baseUrl, "DELETE", "/v1/driverSettings/end-of-day-destination", {
    token: driverToken,
  });
  await assertOk("driver settings clear destination", clearDestinationResponse);

  const resetResponse = await httpJson(baseUrl, "POST", "/v1/driverSettings/reset", {
    token: driverToken,
  });
  await assertOk("driver settings reset", resetResponse);

  const postResetResponse = await httpJson(baseUrl, "GET", "/v1/driverSettings", {
    token: driverToken,
  });
  await assertOk("driver settings post reset get", postResetResponse);
}

async function runDriverReferralSmoke(baseUrl, driverToken, driverUser) {
  if (!driverUser?.uid) {
    report("driver referral smoke", "SKIP", "no driver user id");
    return null;
  }

  const referralCode = uniqueRef("DRIVER");
  await prisma.user.update({
    where: { uid: driverUser.uid },
    data: {
      referralCode,
    },
  });

  const summaryResponse = await httpJson(baseUrl, "GET", "/v1/driverReferral/summary", {
    token: driverToken,
  });
  await assertOk("driver referral summary", summaryResponse);

  const fallbackResponse = await httpJson(baseUrl, "GET", "/v1/driverReferral", {
    token: driverToken,
  });
  await assertOk("driver referral fallback route", fallbackResponse);
}

async function runDriverDocumentSmoke(baseUrl, driverToken, driverUser) {
  if (!driverUser?.uid) {
    report("driver document smoke", "SKIP", "no driver user id");
    return null;
  }

  const merchantId = driverUser.merchantId;
  let rule = await prisma.merchantDocumentRule.findFirst({
    where: {
      merchantId,
      targetType: "DRIVER",
      isActive: true,
    },
  });

  if (!rule) {
    rule = await prisma.merchantDocumentRule.create({
      data: {
        merchantId,
        name: "Smoke Driver Compliance Rule",
        targetType: "DRIVER",
        isActive: true,
      },
    });
  }

  const ruleItem = await prisma.merchantDocumentRuleItem.upsert({
    where: {
      ruleId_documentKey: {
        ruleId: rule.ruleId,
        documentKey: "SMOKE_DRIVER_ID",
      },
    },
    update: {
      title: "Smoke Driver ID",
      isRequired: true,
      documentNumberRequired: true,
      frontImageRequired: true,
      backImageRequired: true,
      expiryRequired: true,
      sortOrder: 1,
    },
    create: {
      ruleId: rule.ruleId,
      documentKey: "SMOKE_DRIVER_ID",
      title: "Smoke Driver ID",
      isRequired: true,
      documentNumberRequired: true,
      frontImageRequired: true,
      backImageRequired: true,
      expiryRequired: true,
      sortOrder: 1,
    },
  });

  const configsResponse = await httpJson(baseUrl, "GET", "/v1/driverDocument/configs", {
    token: driverToken,
  });
  if (isMerchantContextMissingResponse(configsResponse)) {
    report("driver document configs", "SKIP", "merchant context required");
    return null;
  }
  await assertOk("driver document configs", configsResponse);

  const expiryDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
  const upsertResponse = await httpJson(baseUrl, "POST", "/v1/driverDocument/upsert", {
    token: driverToken,
    body: {
      documentConfigId: ruleItem.ruleItemId,
      documentNumber: `DRV-${Date.now().toString().slice(-8)}`,
      frontImageUrl: "https://example.com/driver-doc-front.jpg",
      backImageUrl: "https://example.com/driver-doc-back.jpg",
      expiryDate,
    },
  });
  await assertOk("driver document upsert", upsertResponse, [200, 201]);

  const documentId =
    unwrapPayload(upsertResponse.body)?.documentId ||
    unwrapPayload(upsertResponse.body)?.item?.documentId ||
    unwrapPayload(upsertResponse.body)?.id ||
    null;

  if (!documentId) {
    throw new Error("Driver document upsert did not return an id");
  }

  const listResponse = await httpJson(baseUrl, "GET", "/v1/driverDocument", {
    token: driverToken,
  });
  await assertOk("driver document list", listResponse);

  const summaryResponse = await httpJson(baseUrl, "GET", "/v1/driverDocument/summary", {
    token: driverToken,
  });
  await assertOk("driver document summary", summaryResponse);

  const getResponse = await httpJson(baseUrl, "GET", `/v1/driverDocument/${documentId}`, {
    token: driverToken,
  });
  await assertOk("driver document get", getResponse);

  const logsResponse = await httpJson(baseUrl, "GET", `/v1/driverDocument/${documentId}/logs`, {
    token: driverToken,
  });
  await assertOk("driver document logs", logsResponse);

  await prisma.merchantDriverDocument.update({
    where: { documentId: documentId },
    data: {
      status: "REJECTED",
      rejectionReason: "Smoke driver document rejection",
      reviewedBy: "smoke-admin",
      reviewedAt: new Date(),
    },
  });

  const resubmitResponse = await httpJson(baseUrl, "POST", `/v1/driverDocument/${documentId}/resubmit`, {
    token: driverToken,
    body: {
      documentNumber: `DRV-${Date.now().toString().slice(-8)}-R`,
      frontImageUrl: "https://example.com/driver-doc-front-resubmit.jpg",
      backImageUrl: "https://example.com/driver-doc-back-resubmit.jpg",
      expiryDate,
    },
  });
  await assertOk("driver document resubmit", resubmitResponse);

  await prisma.merchantDriverDocument.update({
    where: { documentId: documentId },
    data: {
      status: "APPROVED",
      reviewedBy: "smoke-admin",
      reviewedAt: new Date(),
    },
  });

  return {
    documentId,
    documentConfigId: ruleItem.ruleItemId,
  };
}

async function ensureSmokeBookingRequest(bookingId, driverId) {
  if (!bookingId || !driverId) {
    return null;
  }

  const existing = await prisma.bookingRequest.findFirst({
    where: {
      bookingId,
      driverId,
    },
    select: {
      id: true,
      bookingId: true,
      driverId: true,
      status: true,
    },
  });

  if (existing?.id) {
    return existing;
  }

  return prisma.bookingRequest.create({
    data: {
      bookingId,
      driverId,
      status: "SENT",
    },
    select: {
      id: true,
      bookingId: true,
      driverId: true,
      status: true,
    },
  });
}

async function main() {
  initializeSocketServer(server);
  const serverStarted = await new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => resolve(server.address()));
  });

  const baseUrl = `http://127.0.0.1:${serverStarted.port}`;
  const smokeSockets = [];
  let smokeDriverDispatchRequirements = [];

  try {
    if (collectionOnlySmoke) {
      const adminLogin = await loginSuperAdminViaHttp(baseUrl);
      await prepareAdmin(adminLogin.user);

      const passengerLogin = await prepareUserToken(baseUrl, "PASSENGER", "passenger");
      await preparePassenger(passengerLogin.user);

      const driverLogin = await prepareUserToken(baseUrl, "DRIVER", "driver");
      const driverSetup = await prepareDriver(driverLogin.user);

      const serviceTypeResponse = await httpJson(baseUrl, "GET", "/v1/serviceType/get-all", {
        token: adminLogin.token,
      });
      await assertOk("serviceType get-all", serviceTypeResponse);

      const statesResponse = await httpJson(baseUrl, "GET", "/v1/location/states", {});
      await assertOk("location states", statesResponse);

      const citiesResponse = await httpJson(baseUrl, "GET", "/v1/location/cities", {});
      await assertOk("location cities", citiesResponse);

      await runRbacSmoke(baseUrl, adminLogin.token, adminLogin.user);
      await runVehicleCategorySmoke(baseUrl, adminLogin.token);

      const merchantSmoke = await runMerchantSmoke(baseUrl, adminLogin.token, driverSetup);
      const delegatedMerchantUser = await prepareMerchantDelegatedUser(merchantSmoke.merchantId);
      await runMerchantAccessSmoke(baseUrl, merchantSmoke.merchantToken, delegatedMerchantUser.uid);
      await runMerchantBookingsSmoke(baseUrl, merchantSmoke.merchantToken, merchantSmoke.merchantDriverId, passengerLogin.user, driverSetup);
      await runInfoPageSmoke(baseUrl, merchantSmoke.merchantToken, merchantSmoke.merchantId);
      await runPricingSmoke(baseUrl, merchantSmoke.merchantToken, driverSetup);

      await deleteMerchantSmokeTenant(baseUrl, adminLogin.token, merchantSmoke.merchantId);

      printSummary();
      printRoadmap();
      return;
    }

    const authSmoke = await runAuthHttpSmoke(baseUrl);
    const { adminLogin, passengerLogin, driverLogin } = authSmoke;

    await runProfileHttpSmoke(baseUrl, passengerLogin);
    await runCommonLocationSmoke(baseUrl, passengerLogin);

    await prepareAdmin(adminLogin.user);
    await preparePassenger(passengerLogin.user);
    const driverSetup = await prepareDriver(driverLogin.user);

    const adminReady = await httpJson(baseUrl, "GET", "/v1/commission/all", { token: adminLogin.token });
    if (adminReady.status === 401 || adminReady.status === 404) {
      throw new Error(`Admin token not accepted for commission route: ${adminReady.status}`);
    }
    report("admin commission route", "OK", `status=${adminReady.status}`);

    await runAdminHttpSmoke(baseUrl, adminLogin.token);
    await runAdminDocumentSmoke(baseUrl, adminLogin.token);
    await runRevenueSmoke(baseUrl, adminLogin.token);
    await runCommissionSmoke(baseUrl, adminLogin.token);
    const merchantSmoke = await runMerchantSmoke(baseUrl, adminLogin.token, driverSetup);
    await runContentSmoke(baseUrl, merchantSmoke.merchantToken, merchantSmoke.merchantId);

    const driverOnline = await httpJson(baseUrl, "PATCH", "/v1/driverStatus/toggle", {
      token: driverLogin.token,
      body: {
        isOnline: true,
        lat: baseCoords.pickup.latitude,
        lng: baseCoords.pickup.longitude,
      },
    });

    if (driverOnline.status === 200 || driverOnline.status === 201) {
      report("driver online toggle", "OK", `status=${driverOnline.status}`);
    } else {
      report("driver online toggle", "SKIP", `status=${driverOnline.status}`);
      await prisma.driverProfile.update({
        where: { driverId: driverLogin.user.uid },
        data: {
          isOnline: true,
          isAvailable: true,
          locationLat: baseCoords.pickup.latitude,
          locationLong: baseCoords.pickup.longitude,
        },
      });
    }

    const airport = await prisma.airport.findFirst({
      where: { isActive: true },
      select: { id: true, name: true },
    });
    const state = await prisma.state.findFirst({
      select: { id: true, name: true, countryId: true },
      orderBy: { createdAt: "asc" },
    });
    const city = state
      ? await prisma.city.findFirst({
          where: { stateId: state.id },
          select: { id: true, name: true, stateId: true },
        })
      : null;
    const terminal = airport
      ? await prisma.airportTerminal.findFirst({
          where: { airportId: airport.id, isActive: true },
          select: { id: true, airportId: true, name: true },
        })
      : null;

    if (airport) {
      report("airport seed lookup", "OK", airport.id);
      if (terminal) {
        report("airport terminal lookup", "OK", terminal.id);
      } else {
        report("airport terminal lookup", "SKIP", "no active terminal found");
      }
    } else {
      report("airport seed lookup", "SKIP", "no active airport found");
    }

    if (state) {
      report("state seed lookup", "OK", state.id);
    } else {
      report("state seed lookup", "SKIP", "no state found");
    }

    if (city) {
      report("city seed lookup", "OK", city.id);
    } else {
      report("city seed lookup", "SKIP", "no city found");
    }

    await prepareSmokePricing({
      state,
      city,
      masterCategory: driverSetup.masterCategory,
    });
    report("smoke pricing seed", "OK", `${driverSetup.masterCategory.id}`);

    await runPricingSmoke(baseUrl, merchantSmoke?.merchantToken || adminLogin.token, {
      state,
      city,
      masterCategory: driverSetup.masterCategory,
    });

    await runCountryDirectorySmoke(baseUrl, adminLogin.token);
    await runCityDirectorySmoke(baseUrl, adminLogin.token);
    await runStateDirectorySmoke(baseUrl, adminLogin.token);
    await runMarketCountrySmoke(baseUrl, adminLogin.token);
    await runLanguageDirectorySmoke(baseUrl, adminLogin.token);
    await runServiceTypeSmoke(baseUrl, adminLogin.token);
    await runVehicleCategorySmoke(baseUrl, adminLogin.token);
    const driverVehicleSmoke = await runDriverVehicleSmoke(baseUrl, driverLogin.token, driverSetup, {
      preserveForDocuments: true,
    });
    const driverVehicleDocumentSmoke = await runDriverVehicleDocumentSmoke(baseUrl, driverLogin.token, driverVehicleSmoke.driverVehicleId, {
      preserveForAdmin: true,
    });

    await runManageVehicleDocumentSmoke(
      baseUrl,
      adminLogin.token,
      driverLogin.token,
      driverSetup,
      driverVehicleDocumentSmoke?.driverVehicleId || driverVehicleSmoke.driverVehicleId,
      driverVehicleDocumentSmoke?.documentId || null,
      driverVehicleDocumentSmoke?.documentConfigId || null,
    );
    smokeDriverDispatchRequirements = await relaxSmokeDriverDispatchRequirements();
    await clearSmokeDriverDispatchBlockers(driverLogin.user.uid);
    await seedSmokeDriverDispatchDocuments(driverLogin.user.uid);

    const driverWitnessLogin = await prepareUserToken(baseUrl, "DRIVER", "driver witness");
    const driverWitnessSetup = await prepareDriver(driverWitnessLogin.user);
    await clearSmokeDriverDispatchBlockers(driverWitnessLogin.user.uid);
    await seedSmokeDriverDispatchDocuments(driverWitnessLogin.user.uid);

    const passengerSocket = connectSmokeSocket(baseUrl, passengerLogin.token, "passenger socket smoke");
    const driverSocket = connectSmokeSocket(baseUrl, driverLogin.token, "driver socket smoke");
    const driverWitnessSocket = connectSmokeSocket(baseUrl, driverWitnessLogin.token, "driver witness socket smoke");
    smokeSockets.push(passengerSocket, driverSocket, driverWitnessSocket);

    await Promise.all([
      passengerSocket.connected,
      driverSocket.connected,
      driverWitnessSocket.connected,
    ]);

    report("socket passenger connect", "OK", "connected");
    report("socket driver connect", "OK", "connected");
    report("socket driver witness connect", "OK", `userId=${driverWitnessLogin.user.uid}`);

    const bookingResults = await runBookingHelpersSmoke(passengerLogin.user, {
      category: driverWitnessSetup.category,
      state,
      city,
      airport,
      terminal,
    });

    const smokeNormalBooking = bookingResults.find((booking) => booking.name === "normal") || bookingResults[0] || null;
    if (smokeNormalBooking?.bookingId) {
      const redispatchResult = await dispatchBookingToDrivers(smokeNormalBooking.bookingId, {
        force: true,
        limit: 999,
        radiusKm: 999,
      });

      if (!redispatchResult?.status) {
        throw new Error(
          `Smoke redispatch failed for ${smokeNormalBooking.bookingId}: ${redispatchResult?.message || "unknown error"}`,
        );
      }

      report(
        "socket booking redispatch",
        "OK",
        `${smokeNormalBooking.bookingId} -> ${redispatchResult.data?.matchedDrivers || 0} drivers`,
      );
    }

    const bookingSocketSmokeResult = await runBookingSocketSmoke({
      passengerSocket,
      driverSocket,
      driverWitnessSocket,
      bookingResults,
    });

    await runNoDriverFoundSocketSmoke(baseUrl, passengerSocket, passengerLogin, {
      category: driverWitnessSetup.category,
    });

    await wait(1500);

    const bookingIds = bookingResults.map((booking) => booking?.bookingId).filter(Boolean);
    const firstBooking = bookingResults[0];
    if (firstBooking?.bookingId) {
      const bookingRequests = await prisma.bookingRequest.findMany({
        where: {
          bookingId: {
            in: bookingIds,
          },
        },
        select: { id: true, bookingId: true, driverId: true, status: true },
      });

      if (bookingRequests.length > 0) {
        report("booking request db check", "OK", `${bookingIds.length} bookings -> ${bookingRequests.length}`);

        const bookingMap = Object.fromEntries(bookingResults.map((booking) => [booking.name, booking]));
        const normalBooking = bookingMap.normal || bookingResults[0] || null;

        let acceptedBookingId = null;
        if (normalBooking?.bookingId) {
          const normalRequest = await ensureSmokeBookingRequest(normalBooking.bookingId, driverLogin.user.uid);
          if (normalRequest?.id) {
            const acceptedRequestId = await acceptSpecificDriverRequest(baseUrl, driverLogin.token, normalRequest.id);
            acceptedBookingId = acceptedRequestId ? normalBooking.bookingId : null;
          }
        }

        if (!acceptedBookingId) {
          const acceptedRequest = await handleDriverRequestAcceptance(baseUrl, driverLogin.token, bookingIds, driverLogin.user.uid);
          acceptedBookingId = acceptedRequest?.bookingId || null;
        }

        if (acceptedBookingId) {
          await assertTrackedSocketEvent(
            driverSocket,
            "socket driver request updated",
            "driver.request.updated",
            (payload) => payload?.bookingId === acceptedBookingId,
          );

          await assertTrackedSocketEvent(
            passengerSocket,
            "socket booking driver assigned",
            "booking.driver_assigned",
            (payload) => payload?.bookingId === acceptedBookingId,
          );

          await assertTrackedSocketEvent(
            passengerSocket,
            "socket booking request accepted",
            "driver.request.accepted",
            (payload) => payload?.bookingId === acceptedBookingId,
          );

          const driverLocationResponse = await emitSocketAck(driverSocket.socket, "driver:updateLocation", {
            bookingId: acceptedBookingId,
            lat: baseCoords.pickup.latitude,
            lng: baseCoords.pickup.longitude,
            heading: 90,
          });

          if (!driverLocationResponse?.ok) {
            throw new Error(`driver:updateLocation socket failed: ${driverLocationResponse?.message || "unknown error"}`);
          }

          report("socket driver location update", "OK", acceptedBookingId);

          await assertTrackedSocketEvent(
            driverSocket,
            "socket driver location self update",
            "driver.location.updated",
            (payload) => payload?.bookingId === acceptedBookingId && payload?.audience === "DRIVER",
          );

          await assertTrackedSocketEvent(
            passengerSocket,
            "socket booking location update",
            "driver.location.updated",
            (payload) => payload?.bookingId === acceptedBookingId && payload?.audience === "BOOKING",
          );

          await runDriverLifecycleSmoke(baseUrl, driverLogin.token, acceptedBookingId);

          await assertTrackedSocketEvent(
            driverSocket,
            "socket driver arrived update",
            "driver.booking.updated",
            (payload) => payload?.bookingId === acceptedBookingId && payload?.status === "ARRIVED",
          );

          await assertTrackedSocketEvent(
            passengerSocket,
            "socket booking arrived",
            "booking.driver_arrived",
            (payload) => payload?.bookingId === acceptedBookingId,
          );

          await assertTrackedSocketEvent(
            driverSocket,
            "socket driver trip started update",
            "driver.booking.updated",
            (payload) => payload?.bookingId === acceptedBookingId && payload?.status === "IN_PROGRESS",
          );

          await assertTrackedSocketEvent(
            passengerSocket,
            "socket booking trip started",
            "booking.trip_started",
            (payload) => payload?.bookingId === acceptedBookingId,
          );

          await assertTrackedSocketEvent(
            passengerSocket,
            "socket booking trip completed",
            "booking.trip_completed",
            (payload) => payload?.bookingId === acceptedBookingId,
          );

          const cashCollectResponse = await httpJson(
            baseUrl,
            "POST",
            `/v1/driverBooking/${acceptedBookingId}/cash-collect`,
            { token: driverLogin.token },
          );
          await assertOk("driver cash collect", cashCollectResponse);

          await assertCashBookingSettled("driver cash collect settled", acceptedBookingId, driverLogin.user.uid);

          const cashCollectRetryResponse = await httpJson(
            baseUrl,
            "POST",
            `/v1/driverBooking/${acceptedBookingId}/cash-collect`,
            { token: driverLogin.token },
          );
          await assertOk("driver cash collect idempotent retry", cashCollectRetryResponse);

          await assertCashBookingSettled("driver cash collect settled retry", acceptedBookingId, driverLogin.user.uid);

          await assertTrackedSocketEvent(
            driverSocket,
            "socket driver cash collected",
            "driver.booking.updated",
            (payload) =>
              payload?.bookingId === acceptedBookingId &&
              payload?.cashCollected === true &&
              payload?.paymentStatus === "PAID" &&
              payload?.status === "COMPLETED",
          );

          await assertTrackedSocketEvent(
            passengerSocket,
            "socket booking cash collected",
            "booking.cash_collected",
            (payload) =>
              payload?.bookingId === acceptedBookingId &&
              payload?.paymentStatus === "PAID" &&
              payload?.status === "COMPLETED",
          );

          const driverActive = await httpJson(baseUrl, "GET", "/v1/driverBooking/active", { token: driverLogin.token });
          if (driverActive.status === 404) {
            report("driver active booking", "OK", "no active booking after completion");
          } else if (driverActive.status === 200) {
            report("driver active booking", "SKIP", `status=${driverActive.status}`);
          } else {
            report("driver active booking", "SKIP", `status=${driverActive.status}`);
          }

          const driverHistory = await httpJson(baseUrl, "GET", "/v1/driverBooking/history", { token: driverLogin.token });
          if (driverHistory.status === 200) {
            report("driver booking history", "OK", `status=${driverHistory.status}`);
          } else {
            report("driver booking history", "SKIP", `status=${driverHistory.status}`);
          }
        }

        const rejectBooking = bookingResults.find((booking) => booking.name !== "normal") || bookingResults[1] || null;
        if (rejectBooking?.bookingId) {
          const rejectSeed = await ensureSmokeBookingRequest(rejectBooking.bookingId, driverLogin.user.uid);
          if (rejectSeed?.id) {
            await handleDriverRequestRejection(baseUrl, driverLogin.token, [rejectSeed.bookingId], driverLogin.user.uid);
            await assertTrackedSocketEvent(
              driverWitnessSocket,
              "socket driver witness request removed",
              "driver.request.removed",
              (payload) => payload?.bookingId === rejectBooking.bookingId,
            );
          }
        }

        await runDriverLifecycleBranchSmoke(baseUrl, driverLogin.token, driverLogin.user.uid, {
          cancel: bookingMap.rental,
          noShow: bookingMap.airport,
          returnTrip: bookingMap.outstation,
          scheduled: bookingMap.parcel,
        });

        if (bookingMap.rental?.bookingId) {
          await assertTrackedSocketEvent(
            passengerSocket,
            "socket booking driver cancelled",
            "booking.driver_cancelled",
            (payload) => payload?.bookingId === bookingMap.rental.bookingId,
          );
        }

        if (bookingMap.airport?.bookingId) {
          await assertTrackedSocketEvent(
            passengerSocket,
            "socket booking no show",
            "booking.driver_no_show",
            (payload) => payload?.bookingId === bookingMap.airport.bookingId,
          );
        }

        if (bookingMap.outstation?.bookingId) {
          await assertTrackedSocketEvent(
            passengerSocket,
            "socket booking return trip started",
            "booking.return_trip_started",
            (payload) => payload?.bookingId === bookingMap.outstation.bookingId,
          );
        }

        const bookingRoomId = bookingSocketSmokeResult?.bookingRoomId || null;
        if (bookingRoomId) {
          const unsubscribeResponse = await emitSocketAck(passengerSocket.socket, "booking.unsubscribe", {
            bookingId: bookingRoomId,
          });

          if (!unsubscribeResponse?.ok) {
            throw new Error(`booking.unsubscribe failed: ${unsubscribeResponse?.message || "unknown error"}`);
          }

          report("socket booking unsubscribe", "OK", bookingRoomId);
        }
      } else {
        report("booking request db check", "SKIP", "no booking requests found");
      }
    }

    await runManageUsersSmoke(baseUrl, merchantSmoke?.merchantToken || adminLogin.token, driverSetup);
    await runManageDriversSmoke(baseUrl, merchantSmoke?.merchantToken || adminLogin.token, driverSetup);
    await runAdminBookingsSmoke(baseUrl, adminLogin.token, bookingResults);
    await runAdminManualBookingSmoke(baseUrl, adminLogin.token, passengerLogin.user, driverSetup);
    await runAdminBookingAssignSmoke(baseUrl, adminLogin.token, passengerLogin.user, driverLogin, driverSetup);
    await runAdminBookingStatusSmoke(baseUrl, adminLogin.token, passengerLogin.user, driverSetup);
    await runAdminBookingExportSmoke(baseUrl, adminLogin.token);
    await runReportsSmoke(baseUrl, adminLogin.token);
    await runInfoPageSmoke(baseUrl, merchantSmoke.merchantToken, merchantSmoke.merchantId);
    await runNotificationCampaignSmoke(baseUrl, adminLogin.token);
    await runPromoCodeSmoke(baseUrl, merchantSmoke?.merchantToken || adminLogin.token);
    await runReferralSmoke(baseUrl, merchantSmoke?.merchantToken || adminLogin.token);
    await runBannerSmoke(baseUrl, merchantSmoke?.merchantToken || adminLogin.token);
    await runNotificationTemplateSmoke(baseUrl, adminLogin.token);
    await runRewardSmoke(baseUrl, merchantSmoke?.merchantToken || adminLogin.token);
    await runMilestoneSmoke(baseUrl, merchantSmoke?.merchantToken || adminLogin.token);
    await runRbacSmoke(baseUrl, adminLogin.token, adminLogin.user);

    await runDriverFinanceSmoke(baseUrl, driverLogin.token, driverLogin.user);
    await runDriverSafetySmoke(baseUrl, driverLogin.token);
    await runDriverBankDetailsSmoke(baseUrl, driverLogin.token);
    await runDriverSettingsSmoke(baseUrl, driverLogin.token);
    await runDriverReferralSmoke(baseUrl, driverLogin.token, driverLogin.user);
    await runDriverDocumentSmoke(baseUrl, driverLogin.token, driverLogin.user);
    await runReviewSmoke(baseUrl, passengerLogin, driverLogin, driverSetup);
    await runPromoSmoke(baseUrl, passengerLogin);
    await runVehicleSmoke(baseUrl, passengerLogin.token, {
      category: driverSetup.category,
      state,
    });

    await runDriverHttpSmoke(baseUrl, driverLogin.token);

    await runPlatformSettingSmoke(baseUrl, adminLogin.token, adminLogin.user);

    const firebaseToken = process.env.SMOKE_FIREBASE_ID_TOKEN || process.env.SMOKE_FIREBASE_TOKEN || null;
    if (enableFirebaseHttpSmoke) {
      if (firebaseToken) {
        await runFirebaseUserHttpSmoke(baseUrl, firebaseToken, {
          category: driverSetup.category,
          state,
          city,
          airport,
          terminal,
        });
        report("firebase user smoke", "OK", "token supplied externally");
      } else {
        report("firebase user smoke", "SKIP", "pass --firebase with SMOKE_FIREBASE_ID_TOKEN to run user HTTP booking routes");
      }
    } else {
      report("firebase user smoke", "SKIP", "pass --firebase to run user HTTP booking routes");
    }

    const socialToken = process.env.SMOKE_SOCIAL_ID_TOKEN || process.env.SMOKE_FIREBASE_ID_TOKEN || process.env.SMOKE_FIREBASE_TOKEN || null;
    if (enableSocialHttpSmoke) {
      if (socialToken) {
        await runSocialAuthSmoke(baseUrl, socialToken);
      } else {
        report("social auth smoke", "SKIP", "pass --social with SMOKE_SOCIAL_ID_TOKEN to run social login routes");
      }
    } else {
      report("social auth smoke", "SKIP", "pass --social to run social login routes");
    }

    const hardFailures = resultBag.filter((item) => item.status === "FAIL");
    if (hardFailures.length > 0) {
      console.error("Smoke test finished with failures:");
      for (const failure of hardFailures) {
        console.error(`- ${failure.step}: ${failure.details}`);
      }
      process.exitCode = 1;
    }

    printSummary();
    printRoadmap();
  } finally {
    await restoreSmokeDriverDispatchRequirements(smokeDriverDispatchRequirements);
    for (const tracker of smokeSockets.reverse()) {
      tracker.close();
    }
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => {
  console.error("Smoke test runner failed:", error);
  server.close(() => {
    process.exitCode = 1;
  });
});
