// ============================================================
//  Smoke Tests — Merchant Features
//  Covers: Document Rules, Vehicle Config & Creation,
//          Pricing Rules, Info Pages
// ============================================================

import { test, section, request, expect } from '../utils.js';
import { CONFIG, STATE } from '../config.js';
import prisma from '../../src/api/v1/config/db.js';

export async function runMerchantFeaturesTests() {
    section('MERCHANT — Features & Setup');

    const merchantCtx = () => ({
        token: STATE.merchantToken,
        merchantId: STATE.merchantId,
    });

    let documentRuleId = null;
    let vehicleCategoryId = null;
    let vehicleId = null;
    let serviceTypeId = null;
    let countryId = null;
    let pricingRuleId = null;
    let infoPageId = null;

    // Resolve active Masters directly from DB
    await test('Merchant DB Dependency: Get Masters', async () => {
        const country = await prisma.countryDirectory.findFirst({ where: { isActive: true } });
        const serviceType = await prisma.serviceTypeMaster.findFirst({ where: { isActive: true } });
        const category = await prisma.vehicleCategoryMaster.findFirst({ where: { isActive: true, status: 'ACTIVE' } });

        if (!country || !serviceType || !category) {
            throw new Error('Required master directories (Country, ServiceType, VehicleCategory) are missing or inactive.');
        }

        countryId = country.countryId;
        serviceTypeId = serviceType.id;
        vehicleCategoryId = category.id;

        // Clean up any existing global pricing rule for this combination to allow repeated test runs
        await prisma.pricingRule.deleteMany({
            where: {
                countryId,
                serviceTypeId,
                vehicleCategoryId,
                scope: 'GLOBAL',
            },
        });

        // Clean up any existing document rules for this merchant to start with a clean state
        if (STATE.merchantId) {
            await prisma.merchantDriverDocumentReviewLog.deleteMany({
                where: {
                    document: {
                        merchantId: STATE.merchantId,
                    },
                },
            });
            await prisma.merchantVehicleDocumentReviewLog.deleteMany({
                where: {
                    document: {
                        merchantId: STATE.merchantId,
                    },
                },
            });
            await prisma.merchantDriverDocument.deleteMany({
                where: {
                    merchantId: STATE.merchantId,
                },
            });
            await prisma.merchantVehicleDocument.deleteMany({
                where: {
                    merchantId: STATE.merchantId,
                },
            });
            await prisma.merchantDocumentRule.deleteMany({
                where: {
                    merchantId: STATE.merchantId,
                },
            });
        }

        return { countryId, serviceTypeId, vehicleCategoryId };
    });

    // --- 1. Document Rules ---
    await test('Merchant: Create Document Rule', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'POST',
            path: '/merchant/document-rules/create',
            ...merchantCtx(),
            body: {
                name: `Smoke Driver License Rule ${Date.now()}`,
                targetType: 'DRIVER',
                isActive: true,
                items: [
                    {
                        documentKey: 'driver_license_front',
                        title: 'Driver License Front',
                        isRequired: true,
                        frontImageRequired: true,
                        backImageRequired: false,
                        documentNumberRequired: true,
                    }
                ],
            },
        });
        const json = expect(res, { statusRange: [200, 201], name: 'Create Document Rule' });
        documentRuleId = json?.items?.id || json?.items?.ruleId || json?.data?.id || json?.id;
        return json;
    });

    await test('Merchant: List Document Rules', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/document-rules/get-all',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'List Document Rules' });
    });

    await test('Merchant: Get Document Rule Details', async () => {
        if (!STATE.merchantToken || !documentRuleId) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: `/merchant/document-rules/details?id=${documentRuleId}`,
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Get Document Rule Details' });
    });

    // --- 2. Vehicles ---
    await test('Merchant: Get Vehicle Categories', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/vehicles/categories',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Get Vehicle Categories' });
    });

    await test('Merchant: Create Vehicle', async () => {
        if (!STATE.merchantToken || !vehicleCategoryId) return { _skip: true };
        const uniqueSuffix = Date.now().toString().slice(-4);
        const res = await request({
            method: 'POST',
            path: '/merchant/vehicles/create',
            ...merchantCtx(),
            body: {
                vehicleCategoryId,
                vehiclePlateNo: `MH12SM${uniqueSuffix}`,
                rcNo: `RC-SMOKE-${uniqueSuffix}`,
                vehicleFrontPic: 'https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?auto=format&fit=crop&w=600&q=80',
                vehicleBackPic: 'https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?auto=format&fit=crop&w=600&q=80',
                vehicleRegistrationDate: '2025-01-01',
                isActive: true,
            },
        });
        const json = expect(res, { statusRange: [200, 201], name: 'Create Vehicle' });
        vehicleId = json?.data?.id || json?.id;
        return json;
    });

    await test('Merchant: Get Vehicles List', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/vehicles/get-all',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'List Vehicles' });
    });

    // --- 3. Pricing Rules ---
    await test('Merchant: Get Pricing Catalog', async () => {
        if (!STATE.merchantToken || !countryId) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: `/merchant/pricing/catalog?countryId=${countryId}`,
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Get Pricing Catalog' });
    });

    await test('Merchant: Create Pricing Rule', async () => {
        if (!STATE.merchantToken || !countryId || !serviceTypeId || !vehicleCategoryId) return { _skip: true };
        const res = await request({
            method: 'POST',
            path: '/merchant/pricing/create',
            ...merchantCtx(),
            body: {
                scope: 'GLOBAL',
                countryId,
                serviceTypeId,
                vehicleCategoryId,
                isActive: true,
                pricingConfig: {
                    baseFare: 50,
                    perKmCharge: 15,
                    perMinCharge: 2,
                    minimumFare: 80,
                },
            },
        });
        const json = expect(res, { statusRange: [200, 201], name: 'Create Pricing Rule' });
        pricingRuleId = json?.data?.pricingRuleId || json?.pricingRuleId;
        return json;
    });

    await test('Merchant: List Pricing Rules', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/pricing/get-all',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'List Pricing Rules' });
    });

    // --- 4. Info Pages ---
    await test('Merchant: Create Info Page', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const uniqueSuffix = Date.now().toString().slice(-4);
        const res = await request({
            method: 'POST',
            path: '/merchant/infoPage/add',
            ...merchantCtx(),
            body: {
                title: `Smoke Terms of Service ${uniqueSuffix}`,
                slug: `smoke-terms-${uniqueSuffix}`,
                content: '<p>Standard terms and conditions for Smoke Cabs merchant operations.</p>',
                isPublished: true,
            },
        });
        const json = expect(res, { statusRange: [200, 201], name: 'Create Info Page' });
        infoPageId = json?.items?.id || json?.items?.infoPageId || json?.items?.item?.id || json?.data?.item?.id || json?.item?.id || json?.id;
        return json;
    });

    await test('Merchant: List Info Pages', async () => {
        if (!STATE.merchantToken) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: '/merchant/infoPage/all',
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'List Info Pages' });
    });

    await test('Merchant: Get Info Page Details', async () => {
        if (!STATE.merchantToken || !infoPageId) return { _skip: true };
        const res = await request({
            method: 'GET',
            path: `/merchant/infoPage/get/${infoPageId}`,
            ...merchantCtx(),
        });
        return expect(res, { statusRange: [200], name: 'Get Info Page Details' });
    });
}
