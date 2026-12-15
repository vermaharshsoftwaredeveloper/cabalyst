// ============================================================
//  Smoke Tests — Merchant Reports
//  Covers: Revenue, Trips, Promocodes, Referrals, Drivers,
//          Cancelled rides, and CSV Export
// ============================================================

import { test, section, request, expect } from '../utils.js';
import { STATE } from '../config.js';

export async function runMerchantReportsTests() {
    section('MERCHANT — Reports');

    const merchantCtx = () => ({
        token: STATE.merchantToken,
        merchantId: STATE.merchantId,
    });

    // ─── 1. Revenue ───────────────────────────────────────────────────────────
    await test('Reports: Revenue — no filters', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/revenue', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Revenue (no filter)' });
    });

    await test('Reports: Revenue — date range filter', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/revenue?startDate=2026-01-01&endDate=2026-06-30', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Revenue (date range)' });
    });

    // ─── 2. Trips ─────────────────────────────────────────────────────────────
    await test('Reports: Trips — no filters', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/trips', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Trips (no filter)' });
    });

    await test('Reports: Trips — search by type "local"', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/trips?search=local', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Trips search=local' });
    });

    await test('Reports: Trips — search by type "airport"', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/trips?search=airport', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Trips search=airport' });
    });

    // ─── 3. Promocodes ────────────────────────────────────────────────────────
    await test('Reports: Promocodes — no filters', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/promocodes', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Promocodes (no filter)' });
    });

    await test('Reports: Promocodes — search by code name', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/promocodes?search=WELCOME', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Promocodes search=WELCOME' });
    });

    await test('Reports: Promocodes — search by discountType', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/promocodes?search=PERCENTAGE', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Promocodes search=PERCENTAGE' });
    });

    await test('Reports: Promocodes — status=ACTIVE', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/promocodes?status=ACTIVE', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Promocodes status=ACTIVE' });
    });

    await test('Reports: Promocodes — status=INACTIVE', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/promocodes?status=INACTIVE', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Promocodes status=INACTIVE' });
    });

    // ─── 4. Referrals ─────────────────────────────────────────────────────────
    await test('Reports: Referrals — no filters', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/referrals', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Referrals (no filter)' });
    });

    await test('Reports: Referrals — rewardStatus=CREDITED', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/referrals?rewardStatus=CREDITED', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Referrals rewardStatus=CREDITED' });
    });

    await test('Reports: Referrals — referralType=DRIVER', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/referrals?referralType=DRIVER', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Referrals referralType=DRIVER' });
    });

    await test('Reports: Referrals — search by code', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/referrals?search=REF', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Referrals search=REF' });
    });

    // ─── 5. Drivers ───────────────────────────────────────────────────────────
    await test('Reports: Drivers — no filters', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/drivers', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Drivers (no filter)' });
    });

    await test('Reports: Drivers — search by first name', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/drivers?search=james', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Drivers search=james' });
    });

    await test('Reports: Drivers — search by driverId prefix', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/drivers?search=drv', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Drivers search=drv (ID prefix)' });
    });

    await test('Reports: Drivers — status=ONLINE', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/drivers?status=ONLINE', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Drivers status=ONLINE' });
    });

    await test('Reports: Drivers — status=BLOCKED', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/drivers?status=BLOCKED', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Drivers status=BLOCKED' });
    });

    // ─── 6. Cancelled ─────────────────────────────────────────────────────────
    await test('Reports: Cancelled — no filters', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/cancelled?page=1&limit=20', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Cancelled (no filter)' });
    });

    await test('Reports: Cancelled — cancelledBy=PASSENGER', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/cancelled?cancelledBy=PASSENGER', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Cancelled cancelledBy=PASSENGER' });
    });

    await test('Reports: Cancelled — cancelledBy=DRIVER', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/cancelled?cancelledBy=DRIVER', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Cancelled cancelledBy=DRIVER' });
    });

    await test('Reports: Cancelled — bookingType=AIRPORT', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/cancelled?bookingType=AIRPORT', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Cancelled bookingType=AIRPORT' });
    });

    await test('Reports: Cancelled — search by driver name', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/cancelled?search=james', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Cancelled search=driver name' });
    });

    await test('Reports: Cancelled — search by passenger name', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/cancelled?search=miller', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Cancelled search=passenger name' });
    });

    await test('Reports: Cancelled — search by reason keyword', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/cancelled?search=change%20of%20plans', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Cancelled search=reason keyword' });
    });

    await test('Reports: Cancelled — search by booking type label "outstation"', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/cancelled?search=outstation', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Cancelled search=outstation (label)' });
    });

    await test('Reports: Cancelled — search by bookingId', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/cancelled?search=BK-', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Cancelled search=bookingId prefix' });
    });

    // ─── 7. Export ────────────────────────────────────────────────────────────
    await test('Reports: Export — trips tab', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/export?tab=trips', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Export tab=trips' });
    });

    await test('Reports: Export — cancelled tab with filters', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/export?tab=cancelled&cancelledBy=PASSENGER', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Export tab=cancelled (filtered)' });
    });

    await test('Reports: Export — drivers tab with search', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/export?tab=drivers&search=james', ...merchantCtx() });
        return expect(res, { statusRange: [200], name: 'Export tab=drivers search=james' });
    });

    await test('Reports: Export — invalid tab returns 400', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({ method: 'GET', path: '/merchant/reports/export?tab=unknown', ...merchantCtx() });
        return expect(res, { statusRange: [400], name: 'Export invalid tab → 400' });
    });
}


