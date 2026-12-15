// ============================================================
//  Smoke Tests — Merchant Billing & Accounts
//  Covers: Overview, Invoices list & export, settlements list,
//          payouts list & record payout.
// ============================================================

import { test, section, request, expect } from '../utils.js';
import { STATE } from '../config.js';

export async function runMerchantBillingTests() {
    section('MERCHANT — Billing & Accounts');

    const merchantCtx = () => ({
        token: STATE.merchantToken,
        merchantId: STATE.merchantId,
    });

    // --- 1. Billing Overview ---
    await test('Merchant Billing: Get Overview', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/billing/overview',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Get Billing Overview' });
    });

    // --- 2. Invoices List & Export ---
    await test('Merchant Billing: Get Invoices List', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/billing/invoices?page=1&limit=10',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Get Invoices List' });
    });

    await test('Merchant Billing: Export Invoices', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/billing/invoices/export',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Export Invoices' });
    });

    // --- 3. Settlements List ---
    await test('Merchant Billing: Get Settlements List', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/billing/settlements?page=1&limit=10',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Get Settlements List' });
    });

    // --- 4. Payouts List & Create ---
    await test('Merchant Billing: Get Payouts List', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/billing/payouts?page=1&limit=10',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Get Payouts List' });
    });

    await test('Merchant Billing: Record Payout (Invalid Driver ID)', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'POST',
            path: '/merchant/billing/payouts/create',
            ...merchantCtx(),
            body: {
                driverId: 'invalid-driver-id-uuid',
                amount: 250.00,
                method: 'BANK_TRANSFER',
                referenceId: 'REF-TXN-12345'
            }
        });
        // Should return a bad request (400) because the driver does not exist
        return expect(res, { statusRange: [400], name: 'Record Payout (Invalid Driver)' });
    });
}
