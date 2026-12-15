// ============================================================
//  Smoke Tests — Merchant Users & Drivers
//  Covers: User Management (CRUD + block/unblock),
//          Driver Management (CRUD + doc review & approve/reject/block)
// ============================================================

import { test, section, request, expect } from '../utils.js';
import { CONFIG, STATE } from '../config.js';
import prisma from '../../src/api/v1/config/db.js';

export async function runMerchantUsersDriversTests() {
    section('MERCHANT — Users & Drivers Management');

    const merchantCtx = () => ({
        token: STATE.merchantToken,
        merchantId: STATE.merchantId,
    });

    let userId = null;
    let driverId = null;
    let documentRuleId = null;
    let ruleItemId = null;
    let driverDocumentId = null;

    // --- 1. User Management ---
    await test('Merchant: Create Passenger User', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const uniquePhone = `900${Date.now().toString().slice(-7)}`;
        const res = await request({
            method: 'POST',
            path: '/merchant/users/create',
            ...merchantCtx(),
            body: {
                fullName: 'Jane Smoke Test',
                phoneNo: uniquePhone,
                countryCode: '+91',
                email: `jane.smoke.${Date.now()}@example.com`,
                gender: 'FEMALE',
                dateOfBirth: '1995-05-15',
            },
        });
        const json = expect(res, { statusRange: [200, 201], name: 'Create User' });
        userId = json?.items?.userId || json?.items?.id || json?.data?.userId || json?.userId;
        return json;
    });

    await test('Merchant: List Users', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/users/get-all',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'List Users' });
    });

    await test('Merchant: Get User Details', async () => {
        if (!STATE.merchantToken || !userId) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: `/merchant/users/details?id=${userId}`,
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Get User Details' });
    });

    await test('Merchant: Update User', async () => {
        if (!STATE.merchantToken || !userId) return { _skip: true };
        const res = await request({
            method: 'PUT',
            path: '/merchant/users/update',
            ...merchantCtx(),
            body: {
                id: userId,
                fullName: 'Jane Smoke Test Updated',
            },
        });
        return expect(res, { statusRange: [200], name: 'Update User' });
    });

    await test('Merchant: Block User', async () => {
        if (!STATE.merchantToken || !userId) return { _skip: true };
        const res = await request({
            method: 'PATCH',
            path: '/merchant/users/block',
            ...merchantCtx(),
            body: {
                id: userId,
                blockReason: 'Smoke testing block functionality',
            },
        });
        return expect(res, { statusRange: [200], name: 'Block User' });
    });

    await test('Merchant: Unblock User', async () => {
        if (!STATE.merchantToken || !userId) return { _skip: true };
        const res = await request({
            method: 'PATCH',
            path: '/merchant/users/unblock',
            ...merchantCtx(),
            body: {
                id: userId,
            },
        });
        return expect(res, { statusRange: [200], name: 'Unblock User' });
    });


    // --- 2. Driver Management ---
    await test('Merchant: Create Driver', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const uniquePhone = `910${Date.now().toString().slice(-7)}`;
        const res = await request({
            method: 'POST',
            path: '/merchant/drivers/create',
            ...merchantCtx(),
            body: {
                firstName: 'John',
                lastName: 'Smoke Driver',
                profilePic: 'https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?auto=format&fit=crop&w=600&q=80',
                dateOfBirth: '1990-01-01',
                gender: 'MALE',
                phoneNo: uniquePhone,
                countryCode: 'IN',
                email: `john.driver.${Date.now()}@example.com`,
            },
        });
        const json = expect(res, { statusRange: [200, 201], name: 'Create Driver' });
        driverId = json?.items?.driverId || json?.items?.uid || json?.items?.id || json?.data?.driverId || json?.driverId;
        return json;
    });

    await test('Merchant: List Drivers', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/drivers/get-all',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'List Drivers' });
    });

    await test('Merchant: Get Driver Details', async () => {
        if (!STATE.merchantToken || !driverId) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: `/merchant/drivers/details?id=${driverId}`,
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Get Driver Details' });
    });

    await test('Merchant: Update Driver', async () => {
        if (!STATE.merchantToken || !driverId) return { _skip: true };
        const res = await request({
            method: 'PUT',
            path: '/merchant/drivers/update',
            ...merchantCtx(),
            body: {
                id: driverId,
                firstName: 'John Updated',
            },
        });
        return expect(res, { statusRange: [200], name: 'Update Driver' });
    });


    // --- 3. Driver Document Approval Workflow ---

    // DB Setup: Ensure active document rule exists and simulate submission
    await test('Merchant DB Dependency: Simulate driver document upload', async () => {
        if (!driverId || !STATE.merchantId) return { _skip: true };

        // 1. Fetch active document rule item
        const ruleItem = await prisma.merchantDocumentRuleItem.findFirst({
            where: {
                rule: {
                    merchantId: STATE.merchantId,
                    targetType: 'DRIVER',
                    isActive: true,
                },
            },
            include: {
                rule: true,
            },
        });

        if (!ruleItem) {
            throw new Error('No active driver document rule item found in database. Create rule test failed or skipped?');
        }

        documentRuleId = ruleItem.ruleId;
        ruleItemId = ruleItem.ruleItemId;

        // Delete any existing submission for clean test
        await prisma.merchantDriverDocument.deleteMany({
            where: { driverId, ruleItemId },
        });

        // 2. Create the document record as PENDING
        const doc = await prisma.merchantDriverDocument.create({
            data: {
                merchantId: STATE.merchantId,
                driverId,
                ruleId: documentRuleId,
                ruleItemId,
                documentNumber: 'DL-1234567890',
                frontImageUrl: 'http://example.com/dl-front.jpg',
                backImageUrl: 'http://example.com/dl-back.jpg',
                status: 'PENDING',
            },
        });

        driverDocumentId = doc.documentId;
        return { driverDocumentId, ruleItemId };
    });

    await test('Merchant: Get Driver Documents List', async () => {
        if (!STATE.merchantToken || !driverId) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: `/merchant/drivers/documents?driverId=${driverId}`,
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Get Driver Documents' });
    });

    await test('Merchant: Get Driver Document Summary', async () => {
        if (!STATE.merchantToken || !driverId) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: `/merchant/drivers/documents/summary?driverId=${driverId}`,
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Get Driver Document Summary' });
    });

    await test('Merchant: Request Driver Document Reupload', async () => {
        if (!STATE.merchantToken || !driverDocumentId) return { _skip: true };
        const res = await request({
            method: 'PATCH',
            path: `/merchant/drivers/documents/${driverDocumentId}/reupload`,
            ...merchantCtx(),
            body: {
                reason: 'Blurry document front image.',
            },
        });
        return expect(res, { statusRange: [200], name: 'Request Document Reupload' });
    });

    await test('Merchant: Reject Driver Document', async () => {
        if (!STATE.merchantToken || !driverDocumentId) return { _skip: true };
        const res = await request({
            method: 'PATCH',
            path: `/merchant/drivers/documents/${driverDocumentId}/reject`,
            ...merchantCtx(),
            body: {
                reason: 'Document expiry is not valid.',
            },
        });
        return expect(res, { statusRange: [200], name: 'Reject Document' });
    });

    await test('Merchant: Approve Driver Document', async () => {
        if (!STATE.merchantToken || !driverDocumentId) return { _skip: true };
        const res = await request({
            method: 'PATCH',
            path: `/merchant/drivers/documents/${driverDocumentId}/approve`,
            ...merchantCtx(),
            body: {
                remarks: 'Verified driver license document details successfully.',
            },
        });
        return expect(res, { statusRange: [200], name: 'Approve Document' });
    });

    await test('Merchant: Block Driver', async () => {
        if (!STATE.merchantToken || !driverId) return { _skip: true };
        const res = await request({
            method: 'PATCH',
            path: '/merchant/drivers/block',
            ...merchantCtx(),
            body: {
                id: driverId,
                blockReason: 'Smoke testing block functionality',
            },
        });
        return expect(res, { statusRange: [200], name: 'Block Driver' });
    });

    await test('Merchant: Unblock Driver', async () => {
        if (!STATE.merchantToken || !driverId) return { _skip: true };
        const res = await request({
            method: 'PATCH',
            path: '/merchant/drivers/unblock',
            ...merchantCtx(),
            body: {
                id: driverId,
            },
        });
        return expect(res, { statusRange: [200], name: 'Unblock Driver' });
    });
}
