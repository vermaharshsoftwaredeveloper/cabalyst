// ============================================================
//  Smoke Tests — API Optimization (Phase 2, 3, 4)
//  Covers: Passenger History (Airport, Outstation, Rental, Parcel),
//          Referrals (Driver/Passenger/Merchant),
//          Merchant Billing & Accounts (Invoices, Settlements, Payouts)
// ============================================================

import { test, section, request, expect } from '../utils.js';
import { CONFIG, STATE } from '../config.js';
import prisma from '../../src/api/v1/config/db.js';
import { generateAppToken } from '../../src/api/v1/utills/jwt.js';
import { issueAppSession } from '../../src/api/v1/helper/auth/session.helper.js';

export async function runApiOptimizationTests() {
    section('API OPTIMIZATION — History, Referrals & Billing');

    // 1. Create a test Passenger User, Driver User, and generate their tokens
    let passengerToken = null;
    let passengerId = null;
    let driverToken = null;
    let driverId = null;

    await test('Setup Test Passenger & Driver Tokens', async () => {
        // Find or create test passenger user
        const passEmail = `test.passenger.${Date.now()}@example.com`;
        const passUser = await prisma.user.upsert({
            where: { email: passEmail },
            update: {},
            create: {
                uid: `pass-smoke-uid-${Date.now().toString().slice(-4)}`,
                displayId: `PAS-SMOKE-${Date.now().toString().slice(-4)}`,
                fullName: 'Smoke Test Passenger',
                email: passEmail,
                phoneNo: `+91999900${Date.now().toString().slice(-4)}`,
                provider: 'EMAIL',
                password: 'Password@123',
                userRole: 'PASSENGER',
                isEmailVerified: true,
                isPhoneVerified: true,
                merchantId: STATE.merchantId,
            }
        });
        passengerId = passUser.uid;

        // Ensure PassengerProfile exists
        await prisma.passengerProfile.upsert({
            where: { passengerId: passUser.uid },
            update: {},
            create: {
                passengerId: passUser.uid,
                gender: 'MALE',
                dateOfBirth: new Date('1990-01-01'),
                firstName: 'Smoke',
                lastName: 'Passenger',
                status: 'ACTIVE',
                rideOtp: '000000',
                referralCode: `SMOKE-PASS-${Date.now().toString().slice(-4)}`
            }
        });

        // Generate Passenger Token via helper
        const passSessionResult = await issueAppSession(passUser, { platform: 'ANDROID', deviceId: 'SMOKE-DEVICE-PASS' });
        passengerToken = generateAppToken(passUser, 'EMAIL', passSessionResult.session.id);

        // Find or create test driver user
        const drvEmail = `test.driver.${Date.now()}@example.com`;
        const drvUser = await prisma.user.upsert({
            where: { email: drvEmail },
            update: {},
            create: {
                uid: `drv-smoke-uid-${Date.now().toString().slice(-4)}`,
                displayId: `DRV-SMOKE-${Date.now().toString().slice(-4)}`,
                fullName: 'Smoke Test Driver',
                email: drvEmail,
                phoneNo: `+91999901${Date.now().toString().slice(-4)}`,
                provider: 'EMAIL',
                password: 'Password@123',
                userRole: 'DRIVER',
                isEmailVerified: true,
                isPhoneVerified: true,
                merchantId: STATE.merchantId,
            }
        });
        driverId = drvUser.uid;

        // Ensure DriverProfile exists
        await prisma.driverProfile.upsert({
            where: { driverId: drvUser.uid },
            update: {},
            create: {
                driverId: drvUser.uid,
                gender: 'MALE',
                dateOfBirth: new Date('1990-01-01'),
                firstName: 'Smoke',
                lastName: 'Test Driver',
                profilePic: '',
                status: 'ACTIVE',
                onboardingStatus: 'COMPLETED'
            }
        });

        // Generate Driver Token via helper
        const drvSessionResult = await issueAppSession(drvUser, { platform: 'ANDROID', deviceId: 'SMOKE-DEVICE-DRV' });
        driverToken = generateAppToken(drvUser, 'EMAIL', drvSessionResult.session.id);

        expect({ token: passengerToken }, { statusRange: [0, 999], name: 'Generate Tokens Success' });
        return { passengerToken, driverToken };
    });

    // 2. Setup Ride History Mock Database Entries
    await test('DB Seed: Mock Bookings for Passenger', async () => {
        if (!passengerId || !STATE.merchantId) return { _skip: true };

        // Create a default vehicle category if not present
        let category = await prisma.vehicleCategory.findFirst({ where: { isActive: true } });
        if (!category) {
            category = await prisma.vehicleCategory.create({
                data: {
                    name: "Mini Test",
                    superType: "CAR",
                    isActive: true
                }
            });
        }

        // 1. Airport Booking
        const airportBooking = await prisma.booking.create({
            data: {
                bookingId: `bk-airport-${Date.now()}`,
                displayId: `DISP-AIR-${Date.now().toString().slice(-4)}`,
                passengerId,
                driverId,
                status: 'COMPLETED',
                bookingType: 'AIRPORT',
                vehicleCategoryId: category.id,
                merchantId: STATE.merchantId,
                pickupLat: 12.9716,
                pickupLong: 77.5946,
                pickupAddress: 'Bengaluru Airport, Bangalore',
                dropAddress: 'Indiranagar, Bangalore',
                fare: 1200.00,
                finalFare: 1200.00,
                airportRideDetail: {
                    create: {
                        tripType: 'PICKUP_FROM_AIRPORT',
                        airportName: 'Kempegowda International Airport',
                        scheduledDate: new Date(),
                        currentStage: 'COMPLETED'
                    }
                }
            }
        });

        // 2. Outstation Booking
        const outstationBooking = await prisma.booking.create({
            data: {
                bookingId: `bk-outstation-${Date.now()}`,
                displayId: `DISP-OUT-${Date.now().toString().slice(-4)}`,
                passengerId,
                driverId,
                status: 'COMPLETED',
                bookingType: 'OUTSTATION',
                vehicleCategoryId: category.id,
                merchantId: STATE.merchantId,
                pickupLat: 12.9716,
                pickupLong: 77.5946,
                pickupAddress: 'MG Road, Bangalore',
                dropAddress: 'Mysore Palace, Mysore',
                fare: 3500.00,
                finalFare: 3500.00,
                outstationRideDetail: {
                    create: {
                        tripMode: 'ONE_WAY',
                        originCityName: 'Bangalore',
                        destinationCityName: 'Mysore',
                        departureDate: new Date(),
                        currentStage: 'COMPLETED'
                    }
                }
            }
        });

        // 3. Rental Booking
        const rentalBooking = await prisma.booking.create({
            data: {
                bookingId: `bk-rental-${Date.now()}`,
                displayId: `DISP-REN-${Date.now().toString().slice(-4)}`,
                passengerId,
                driverId,
                status: 'COMPLETED',
                bookingType: 'RENTAL',
                vehicleCategoryId: category.id,
                merchantId: STATE.merchantId,
                pickupLat: 12.9716,
                pickupLong: 77.5946,
                pickupAddress: 'Koramangala, Bangalore',
                fare: 1500.00,
                finalFare: 1500.00,
                rentalRideDetail: {
                    create: {
                        packageHours: 4,
                        packageKms: 40,
                        scheduledDate: new Date(),
                        currentStage: 'COMPLETED'
                    }
                }
            }
        });

        // 4. Parcel Booking
        const parcelBooking = await prisma.booking.create({
            data: {
                bookingId: `bk-parcel-${Date.now()}`,
                displayId: `DISP-PAR-${Date.now().toString().slice(-4)}`,
                passengerId,
                driverId,
                status: 'COMPLETED',
                bookingType: 'PARCEL',
                vehicleCategoryId: category.id,
                merchantId: STATE.merchantId,
                pickupLat: 12.9716,
                pickupLong: 77.5946,
                pickupAddress: 'HSR Layout, Bangalore',
                dropAddress: 'Whitefield, Bangalore',
                fare: 450.00,
                finalFare: 450.00,
                parcelDetail: {
                    create: {
                        senderName: 'Sender Smoke',
                        senderPhone: '+919999993333',
                        receiverName: 'Receiver Smoke',
                        receiverPhone: '+919999994444',
                        currentStage: 'DELIVERED'
                    }
                }
            }
        });

        expect({ created: true }, { statusRange: [0, 999], name: 'DB Seed Bookings Success' });
        return { airportBooking, outstationBooking, rentalBooking, parcelBooking };
    });

    // 3. Setup Referrals Mock Database Entries
    await test('DB Seed: Mock Referrals', async () => {
        if (!passengerId || !driverId || !STATE.merchantId) return { _skip: true };

        // Ensure Referral code exists or seed usage
        const referralCode = `SMOKEREF-${Date.now().toString().slice(-4)}`;

        const referral = await prisma.referral.create({
            data: {
                referralCodeUsed: referralCode,
                referrerUserId: passengerId,
                refereeUserId: driverId,
                referralType: 'RIDER',
                rewardStatus: 'CREDITED',
                referrerBonusCoins: 50,
                refereeBonusCoins: 25,
                merchantId: STATE.merchantId,
            }
        });

        expect({ created: true }, { statusRange: [0, 999], name: 'DB Seed Referrals Success' });
        return { referral };
    });

    // 4. Test Passenger History API Optimizations
    await test('Passenger Airport History: Page 1, Limit 5, Search by Airport Name', async () => {
        if (!passengerToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/airport/history',
            token: passengerToken,
            query: {
                page: 1,
                limit: 5,
                search: 'Kempegowda',
                fromDate: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0],
                toDate: new Date().toISOString().split('T')[0]
            }
        });
        return expect(res, { statusRange: [200], name: 'Passenger Airport History' });
    });

    await test('Passenger Outstation History: Page 1, Limit 5, Search by Address', async () => {
        if (!passengerToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/outstation/history',
            token: passengerToken,
            query: {
                page: 1,
                limit: 5,
                search: 'Mysore',
                fromDate: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0],
                toDate: new Date().toISOString().split('T')[0]
            }
        });
        return expect(res, { statusRange: [200], name: 'Passenger Outstation History' });
    });

    await test('Passenger Rental History: Page 1, Limit 5, Search by Address', async () => {
        if (!passengerToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/rental/history',
            token: passengerToken,
            query: {
                page: 1,
                limit: 5,
                search: 'Koramangala',
                fromDate: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0],
                toDate: new Date().toISOString().split('T')[0]
            }
        });
        return expect(res, { statusRange: [200], name: 'Passenger Rental History' });
    });

    await test('Passenger Parcel History: Page 1, Limit 5, Search by Sender/Receiver Name', async () => {
        if (!passengerToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/parcel/history',
            token: passengerToken,
            query: {
                page: 1,
                limit: 5,
                search: 'Sender Smoke',
                fromDate: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0],
                toDate: new Date().toISOString().split('T')[0]
            }
        });
        return expect(res, { statusRange: [200], name: 'Passenger Parcel History' });
    });

    // 5. Test Referral API Optimizations
    await test('Passenger Referral Summary: Get Referral Data', async () => {
        if (!passengerToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/passenger/referral',
            token: passengerToken,
            query: {
                page: 1,
                limit: 10,
                search: 'Smoke'
            }
        });
        return expect(res, { statusRange: [200], name: 'Passenger Referral' });
    });

    await test('Driver Referral Summary: Get Referral Data', async () => {
        if (!driverToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/driverReferral/',
            token: driverToken,
            query: {
                page: 1,
                limit: 10,
                search: 'Smoke'
            }
        });
        return expect(res, { statusRange: [200], name: 'Driver Referral' });
    });

    await test('Merchant Referral Usage History: Get History & Records & Usage History', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res1 = await request({
            method: 'GET',
            path: '/merchant/promotional/referral/history',
            token: STATE.merchantToken,
            merchantId: STATE.merchantId,
            query: {
                page: 1,
                limit: 10,
                search: 'Smoke',
                fromDate: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0],
                toDate: new Date().toISOString().split('T')[0]
            }
        });
        expect(res1, { statusRange: [200], name: 'Merchant Referral History' });

        const res2 = await request({
            method: 'GET',
            path: '/merchant/promotional/referral/usage-history',
            token: STATE.merchantToken,
            merchantId: STATE.merchantId,
            query: {
                page: 1,
                limit: 10,
                search: 'Smoke',
                fromDate: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0],
                toDate: new Date().toISOString().split('T')[0]
            }
        });
        return expect(res2, { statusRange: [200], name: 'Merchant Referral Usage History' });
    });

    // 6. Test Merchant Billing API Optimizations
    await test('Merchant Billing: Invoices with Date Filter & Search', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/billing/invoices',
            token: STATE.merchantToken,
            merchantId: STATE.merchantId,
            query: {
                page: 1,
                limit: 10,
                search: 'James',
                fromDate: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0],
                toDate: new Date().toISOString().split('T')[0]
            }
        });
        return expect(res, { statusRange: [200], name: 'Merchant Billing Invoices' });
    });

    await test('Merchant Billing: Settlements with Date Filter & Search', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/billing/settlements',
            token: STATE.merchantToken,
            merchantId: STATE.merchantId,
            query: {
                page: 1,
                limit: 10,
                search: 'drv-1',
                fromDate: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0],
                toDate: new Date().toISOString().split('T')[0]
            }
        });
        return expect(res, { statusRange: [200], name: 'Merchant Billing Settlements' });
    });

    await test('Merchant Billing: Payouts with Date Filter & Search', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/billing/payouts',
            token: STATE.merchantToken,
            merchantId: STATE.merchantId,
            query: {
                page: 1,
                limit: 10,
                search: 'drv-1',
                fromDate: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0],
                toDate: new Date().toISOString().split('T')[0]
            }
        });
        return expect(res, { statusRange: [200], name: 'Merchant Billing Payouts' });
    });
}
