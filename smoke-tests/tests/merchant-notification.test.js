// ============================================================
//  Smoke Tests — Merchant Notification
//  Covers: Send, Schedule, List, Delete merchant notifications
// ============================================================

import { test, section, request, expect } from '../utils.js';
import { STATE } from '../config.js';
import prisma from '../../src/api/v1/config/db.js';

export async function runMerchantNotificationTests() {
    section('MERCHANT — Notification Management');

    // Helper: get merchant context headers
    const merchantCtx = () => ({
        token: STATE.merchantToken,
        merchantId: STATE.merchantId,
    });

    let tempStaffUser = null;
    let scheduledNotificationId = null;

    // 1. DB Dependency: Create a temporary merchant staff user with a deviceToken
    // This is required because if no users with deviceToken exist,
    // the send notification helper returns a badRequest (400) status.
    await test('Merchant DB Dependency: Setup temporary staff user with deviceToken', async () => {
        if (!STATE.merchantId) {
            throw new Error('Merchant ID is missing. Ensure merchant login test runs first.');
        }

        // Upsert or create a temporary staff user
        tempStaffUser = await prisma.user.create({
            data: {
                uid: `smoke-test-staff-${Date.now().toString().slice(-4)}`,
                displayId: `STF-SMOKE-${Date.now().toString().slice(-4)}`,
                fullName: 'Smoke Test Staff',
                email: `smoke_staff_${Date.now()}@smokecabs.com`,
                phoneNo: `+919876${Date.now().toString().slice(-6)}`,
                provider: 'EMAIL',
                password: 'DummyPassword@123',
                userRole: 'MERCHANT_STAFF',
                isEmailVerified: true,
                isPhoneVerified: true,
                merchantId: STATE.merchantId,
                deviceToken: 'dummy_smoke_test_device_token',
            },
        });

        return { tempStaffUserId: tempStaffUser.uid };
    });

    // 2. Send immediate notification
    await test('Merchant: Send push notification immediately', async () => {
        if (!STATE.merchantToken || !tempStaffUser) return { _skip: true };
        
        const res = await request({
            method: 'POST',
            path: '/merchant/notification/send',
            ...merchantCtx(),
            body: {
                title: 'Immediate Smoke Test',
                message: 'This is an immediate push notification sent from smoke tests.',
                audienceType: 'MERCHANT_STAFF',
            },
        });

        const json = expect(res, { statusRange: [200, 201], name: 'Send Notification' });
        return json;
    });

    // 3. Schedule notification for later
    await test('Merchant: Schedule push notification for later', async () => {
        if (!STATE.merchantToken) return { _skip: true };

        const futureDate = new Date();
        futureDate.setFullYear(futureDate.getFullYear() + 1); // 1 year in future

        const res = await request({
            method: 'POST',
            path: '/merchant/notification/schedule',
            ...merchantCtx(),
            body: {
                title: 'Scheduled Smoke Test',
                message: 'This is a scheduled push notification from smoke tests.',
                audienceType: 'MERCHANT_STAFF',
                scheduledAt: futureDate.toISOString(),
            },
        });

        const json = expect(res, { statusRange: [200, 201], name: 'Schedule Notification' });
        scheduledNotificationId = json?.items?.id || json?.data?.id || json?.id;
        return json;
    });

    // 4. List all merchant notifications (with pagination check)
    await test('Merchant: List all notifications', async () => {
        if (!STATE.merchantToken) return { _skip: true };

        const res = await request({
            method: 'GET',
            path: '/merchant/notification/all',
            ...merchantCtx(),
            query: {
                page: 1,
                limit: 10,
            },
        });

        const json = expect(res, { statusRange: [200, 201], name: 'List Notifications' });
        return json;
    });

    // 5. Delete the scheduled notification
    await test('Merchant: Delete scheduled notification', async () => {
        if (!STATE.merchantToken || !scheduledNotificationId) return { _skip: true };

        const res = await request({
            method: 'DELETE',
            path: `/merchant/notification/delete/${scheduledNotificationId}`,
            ...merchantCtx(),
        });

        const json = expect(res, { statusRange: [200, 201], name: 'Delete Scheduled Notification' });
        return json;
    });

    // 6. DB Clean Up: Remove the temporary merchant staff user we created
    await test('Merchant DB Clean Up: Remove temporary staff user', async () => {
        if (tempStaffUser) {
            await prisma.user.delete({
                where: { uid: tempStaffUser.uid },
            });
        }
        return { cleaned: true };
    });
}
