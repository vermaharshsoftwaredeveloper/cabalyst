// ============================================================
//  Smoke Tests — Merchant Promotional
//  Covers: Promocode CRUD, Banner CRUD
// ============================================================

import { test, section, request, expect } from '../utils.js';
import { CONFIG, STATE } from '../config.js';
import prisma from '../../src/api/v1/config/db.js';

export async function runMerchantPromotionalTests() {
    section('MERCHANT — Promotional Management');

    // Helper: get merchant context headers
    const merchantCtx = () => ({
        token: STATE.merchantToken,
        merchantId: STATE.merchantId,
    });

    let serviceTypeCode = null;
    let promoCodeId = null;
    let bannerId = null;

    // Get active service type code directly from DB for use in tests
    await test('Merchant DB Dependency: Get active service type code', async () => {
        const serviceType = await prisma.serviceTypeMaster.findFirst({
            where: { isActive: true },
        });
        if (!serviceType) {
            throw new Error('No active service type found in database. Please run DB seed first.');
        }
        serviceTypeCode = serviceType.code;
        return { serviceTypeCode };
    });

    await test('Merchant: Create new promocode', async () => {
        if (!STATE.merchantToken || !serviceTypeCode) return { _skip: true };
        const promoCodeValue = `SMOKECAB_${Date.now().toString().slice(-4)}`;
        const res = await request({
            method: 'POST',
            path: '/merchant/promotional/promocode/create',
            ...merchantCtx(),
            body: {
                code: promoCodeValue,
                title: 'Smoke Cabs Promotional Discount',
                serviceType: serviceTypeCode,
                applicableTo: 'ALL',
                discountType: 'PERCENTAGE',
                discountValue: 10,
                maxDiscountAmount: 50,
                minOrderValue: 100,
                usageLimit: 1000,
                maxUsagePerUser: 1,
                expiryDate: '2028-12-31',
                locationScope: 'GLOBAL',
            },
        });
        const json = expect(res, { statusRange: [200, 201], name: 'Create Promocode' });
        promoCodeId = json?.items?.id || json?.data?.id || json?.id;
        return json;
    });

    await test('Merchant: List all promocodes', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/promotional/promocode/get-all',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200, 201], name: 'List Promocodes' });
    });

    await test('Merchant: Create new banner', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'POST',
            path: '/merchant/promotional/banner/create',
            ...merchantCtx(),
            body: {
                title: `Smoke Promo Banner ${Date.now().toString().slice(-4)}`,
                imageUrl: 'https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?auto=format&fit=crop&w=600&q=80',
                appTarget: 'USER',
                position: 'TOP',
                startsAt: new Date().toISOString(),
                endsAt: new Date(Date.now() + 86400000 * 30).toISOString(),
            },
        });
        const json = expect(res, { statusRange: [200, 201], name: 'Create Banner' });
        bannerId = json?.items?.id || json?.data?.id || json?.id;
        return json;
    });

    await test('Merchant: List all banners', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/promotional/banner/get-all',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200, 201], name: 'List Banners' });
    });
}
