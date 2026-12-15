// ============================================================
//  Smoke Tests — Merchant Payments
//  Covers: Overview Metrics, Transactions Ledger, CSV Export,
//          Multi-key Search, and Type Filters.
// ============================================================

import { test, section, request, expect } from '../utils.js';
import { STATE } from '../config.js';

export async function runMerchantPaymentsTests() {
    section('MERCHANT — Payments');

    const merchantCtx = () => ({
        token: STATE.merchantToken,
        merchantId: STATE.merchantId,
    });

    // ─── 1. Overview Metrics ───────────────────────────────────────────────────
    await test('Merchant Payments: Overview Metrics', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/payments/overview',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Payments Overview' });
    });

    await test('Merchant Payments: Overview Metrics with Date Filter', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/payments/overview?startDate=2026-01-01&endDate=2026-06-30',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Payments Overview with Date Filter' });
    });

    // ─── 2. Transaction Ledger ────────────────────────────────────────────────
    await test('Merchant Payments: Transactions Ledger', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/payments/transactions?page=1&limit=10',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Transactions Ledger' });
    });

    await test('Merchant Payments: Transactions Ledger filtered by RIDE type', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/payments/transactions?type=RIDE',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Transactions (RIDE)' });
    });

    await test('Merchant Payments: Transactions Ledger filtered by WALLET type', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/payments/transactions?type=WALLET',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Transactions (WALLET)' });
    });

    await test('Merchant Payments: Transactions Ledger search by Name', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/payments/transactions?search=Alex',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Transactions Search (Name)' });
    });

    await test('Merchant Payments: Transactions Ledger search by ID', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/payments/transactions?search=TXN-',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Transactions Search (ID)' });
    });

    // ─── 3. Export ────────────────────────────────────────────────────────────
    await test('Merchant Payments: Export CSV data', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/payments/export?tab=all',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Export CSV Data' });
    });
}
