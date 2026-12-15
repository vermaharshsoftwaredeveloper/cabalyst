// ============================================================
//  Smoke Tests — Merchant Auth + Dashboard
//  Covers: Signin, Me, Update Me, Dashboard Overview & Features
// ============================================================

import { test, section, request, expect } from '../utils.js';
import { CONFIG, STATE } from '../config.js';

export async function runMerchantAuthTests() {
    section('MERCHANT — Authentication');

    // Helper: get merchant context headers
    const merchantCtx = () => ({
        token: STATE.merchantToken,
        merchantId: STATE.merchantId,
    });

    await test('Merchant: Login with email & password', async () => {
        const res = await request({
            method: 'POST',
            path: '/merchant/auth/signin-email',
            body: {
                email: CONFIG.MERCHANT.email || 'owner@smokecabs.com',
                password: CONFIG.MERCHANT.password || 'Merchant@123',
            },
        });
        const json = expect(res, { statusRange: [200, 201], name: 'Merchant Login' });
        STATE.merchantToken = json?.items?.token || json?.token || json?.data?.token;
        
        // Extract correct merchantId and code from login response to override admin-created test merchant values
        const loginMerchantId = json?.items?.merchant?.merchantId || json?.items?.merchantId || json?.items?.merchant?.id;
        if (loginMerchantId) {
            STATE.merchantId = loginMerchantId;
        }
        const loginMerchantCode = json?.items?.merchant?.code;
        if (loginMerchantCode) {
            STATE.merchantCode = loginMerchantCode;
        }
        
        if (!STATE.merchantToken) throw new Error(`Merchant token not received. Body: ${JSON.stringify(json)?.slice(0, 300)}`);
        return json;
    });

    await test('Merchant: Get my profile (me)', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/auth/me',
            ...merchantCtx(),
        });
        const json = expect(res, { statusRange: [200, 201], name: 'Merchant Me' });
        
        // Extract correct merchantId and code from profile response to override admin-created test merchant values
        const profileMerchantId = json?.items?.merchant?.merchantId || json?.items?.merchantId || json?.items?.merchant?.id || json?.items?.user?.merchantId;
        if (profileMerchantId) {
            STATE.merchantId = profileMerchantId;
        }
        const profileMerchantCode = json?.items?.merchant?.code;
        if (profileMerchantCode) {
            STATE.merchantCode = profileMerchantCode;
        }
        return json;
    });

    await test('Merchant: Update my profile (phone & contactName)', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'PATCH',
            path: '/merchant/auth/me',
            ...merchantCtx(),
            body: {
                contactName: 'Priya Mehta',
                phone: '+919988776655',
            },
        });
        return expect(res, { statusRange: [200, 201], name: 'Update Merchant Me' });
    });

    section('MERCHANT — Dashboard');

    await test('Merchant: Dashboard overview (stats & KPIs)', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/dashboard/overview',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200, 201], name: 'Dashboard Overview' });
    });

    await test('Merchant: Dashboard features list', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/dashboard/features',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200, 201], name: 'Dashboard Features' });
    });

    await test('Merchant: Signout', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'POST',
            path: '/merchant/auth/signout',
            token: STATE.merchantToken,
        });
        // After signout, re-login to keep token valid for next test modules
        const loginRes = await request({
            method: 'POST',
            path: '/merchant/auth/signin-email',
            body: {
                email: CONFIG.MERCHANT.email || 'owner@smokecabs.com',
                password: CONFIG.MERCHANT.password || 'Merchant@123',
            },
        });
        const loginJson = loginRes.json;
        STATE.merchantToken = loginJson?.items?.token || loginJson?.token;
        return expect(res, { statusRange: [200, 201], name: 'Merchant Signout' });
    });
}
