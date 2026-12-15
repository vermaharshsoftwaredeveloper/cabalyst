// ============================================================
//  Smoke Tests — Admin APIs
//  Covers: Auth Login + Manage Merchants (CRUD + block/unblock)
// ============================================================

import { test, section, request, expect } from '../utils.js';
import { CONFIG, STATE } from '../config.js';

// ── Fake Admin Data ───────────────────────────────────────────
const ADMIN_CREDS = CONFIG.ADMIN;

const uniqueSuffix = Date.now().toString().slice(-6);

const NEW_MERCHANT = {
    name: `Smoke Cabs Pvt Ltd ${uniqueSuffix}`,
    code: `SMK${uniqueSuffix}`,
    email: `info-${uniqueSuffix}@smokecabs.com`,
    phoneNo: `9876${uniqueSuffix}`,
    contactName: 'Rajesh Sharma',
    city: 'Mumbai',
    country: 'IN',
    status: 'ACTIVE',
    owner: {
        email: `owner-${uniqueSuffix}@smokecabs.com`,
        password: 'Merchant@123',
        phoneNo: `9876${uniqueSuffix}`,
        role: 'MERCHANT_OWNER',
    },
};

export async function runAdminTests() {
    section('ADMIN — Authentication');

    await test('Admin: Login with email & password', async () => {
        const res = await request({
            method: 'POST',
            path: '/auth/signin-email',
            body: ADMIN_CREDS,
        });
        const json = expect(res, {
            statusRange: [200, 201],
            name: 'Admin Login',
        });
        STATE.adminToken = json?.items?.token || json?.token || json?.data?.token;
        if (!STATE.adminToken) throw new Error(`Token not received. Body: ${JSON.stringify(json)?.slice(0, 300)}`);
        return json;
    });

    section('ADMIN — Manage Merchants');

    await test('Admin: Create new merchant (Smoke Cabs)', async () => {
        if (!STATE.adminToken) return { _skip: true };
        const res = await request({
            method: 'POST',
            path: '/manageMerchants/create',
            token: STATE.adminToken,
            body: NEW_MERCHANT,
        });
        const json = expect(res, { statusRange: [200, 201], name: 'Create Merchant' });
        STATE.merchantId = json?.items?.merchantId || json?.items?.id || json?.merchantId;
        STATE.merchantCode = json?.items?.code || NEW_MERCHANT.code;
        return json;
    });

    await test('Admin: Get all merchants (paginated)', async () => {
        if (!STATE.adminToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/manageMerchants/get-all',
            token: STATE.adminToken,
            query: { page: 1, limit: 10, search: 'Smoke' },
        });
        return expect(res, { statusRange: [200, 201], name: 'Get All Merchants' });
    });

    await test('Admin: Get merchant details', async () => {
        if (!STATE.adminToken || !STATE.merchantId) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/manageMerchants/details',
            token: STATE.adminToken,
            query: { merchantId: STATE.merchantId },
        });
        return expect(res, { statusRange: [200, 201], name: 'Merchant Details' });
    });

    await test('Admin: Update merchant info', async () => {
        if (!STATE.adminToken || !STATE.merchantId) return { _skip: true };
        const res = await request({
            method: 'PUT',
            path: '/manageMerchants/update',
            token: STATE.adminToken,
            body: {
                merchantId: STATE.merchantId,
                name: 'Smoke Cabs Pvt Ltd (Updated)',
                contactName: 'Amit Verma',
            },
        });
        return expect(res, { statusRange: [200, 201], name: 'Update Merchant' });
    });

    await test('Admin: Update merchant features (enable WEB_ACCESS & APP_ACCESS)', async () => {
        if (!STATE.adminToken || !STATE.merchantId) return { _skip: true };
        const res = await request({
            method: 'PATCH',
            path: '/manageMerchants/features',
            token: STATE.adminToken,
            body: {
                merchantId: STATE.merchantId,
                features: [
                    { featureKey: 'WEB_ACCESS', enabled: true, operations: ['read', 'create', 'update', 'delete'] },
                    { featureKey: 'APP_ACCESS', enabled: true, operations: ['read', 'create', 'update', 'delete'] },
                ],
            },
        });
        return expect(res, { statusRange: [200, 201], name: 'Update Merchant Features' });
    });

    await test('Admin: Block merchant', async () => {
        if (!STATE.adminToken || !STATE.merchantId) return { _skip: true };
        const res = await request({
            method: 'PATCH',
            path: '/manageMerchants/block',
            token: STATE.adminToken,
            body: { merchantId: STATE.merchantId },
        });
        return expect(res, { statusRange: [200, 201], name: 'Block Merchant' });
    });

    await test('Admin: Unblock merchant', async () => {
        if (!STATE.adminToken || !STATE.merchantId) return { _skip: true };
        const res = await request({
            method: 'PATCH',
            path: '/manageMerchants/unblock',
            token: STATE.adminToken,
            body: { merchantId: STATE.merchantId },
        });
        return expect(res, { statusRange: [200, 201], name: 'Unblock Merchant' });
    });
}
