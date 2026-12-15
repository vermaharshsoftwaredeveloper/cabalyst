// ============================================================
//  Smoke Tests — Merchant Wallet, API Usage & Analytics
//  Covers: Wallet Overview, API Token Usage, Add Funds,
//          Transactions, and Module-wise Analytics
// ============================================================

import { test, section, request, expect } from '../utils.js';
import { STATE } from '../config.js';

export async function runMerchantWalletAnalyticsTests() {
    section('MERCHANT — Wallet, API Usage & Analytics');

    const merchantCtx = () => ({
        token: STATE.merchantToken,
        merchantId: STATE.merchantId,
    });

    // --- 1. Wallet & API Token Usage ---
    await test('Merchant: Get Wallet Overview', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/wallet/overview',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Get Wallet Overview' });
    });

    await test('Merchant: Get API Token Usage', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/wallet/token-usage',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Get API Token Usage' });
    });

    await test('Merchant: Add Funds to Wallet', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'POST',
            path: '/merchant/wallet/add-funds',
            ...merchantCtx(),
            body: {
                amount: 500,
                paymentGatewayOrderId: `order_pg_${Date.now()}`,
                paymentGatewayPaymentId: `pay_pg_${Date.now()}`,
                description: 'Smoke test wallet recharge',
            },
        });
        return expect(res, { statusRange: [200, 201], name: 'Add Funds to Wallet' });
    });

    await test('Merchant: Get Transaction History', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/wallet/transactions?page=1&limit=10',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Get Transaction History' });
    });

    // --- 2. Analytics & Reports ---
    await test('Merchant Analytics: Rides', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/analytics/rides',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Analytics Rides' });
    });

    await test('Merchant Analytics: Demand Funnel', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/analytics/demand',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Analytics Demand Funnel' });
    });

    await test('Merchant Analytics: Time Distribution', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/analytics/time',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Analytics Time Distribution' });
    });

    await test('Merchant Analytics: Daily Volume', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/analytics/days',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Analytics Daily Volume' });
    });

    await test('Merchant Analytics: Users Summary', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/analytics/users',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Analytics Users Summary' });
    });

    await test('Merchant Analytics: Drivers Performance', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/analytics/drivers',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Analytics Drivers Performance' });
    });
}
