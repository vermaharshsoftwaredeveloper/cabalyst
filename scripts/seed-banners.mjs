/**
 * Seed and Test Script: Dummy Banner Data & Filter Verification (including dynamic isActive temporal checks)
 * Run: node scripts/seed-banners.mjs
 */

import pkg from '@prisma/client';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getAllBannersHelper } from '../src/api/v1/helper/merchant/promotional/banner/banner.helper.js';

const { PrismaClient } = pkg;
const prisma = new PrismaClient();
const uuid = () => crypto.randomUUID();

async function main() {
    console.log('🔍 Starting Banner Seeding and Filter Verification...');

    // 1. Get Target Merchant
    const TARGET_MERCHANT_ID = 'b31bbc1e-0066-41e5-9386-2ca837f02fb2';
    let merchant = await prisma.merchant.findUnique({
        where: { merchantId: TARGET_MERCHANT_ID }
    });
    if (!merchant) {
        merchant = await prisma.merchant.findFirst();
    }
    if (!merchant) {
        console.error('❌ No merchant found in DB. Please seed merchants first.');
        process.exit(1);
    }
    const merchantId = merchant.merchantId;
    console.log(`✅ Using Merchant: ${merchant.name} (${merchantId})\n`);

    // 2. Copy the 5 uploaded images to backend static directory
    const sourceDir = '/home/riya-soner/.gemini/antigravity/brain/0ef3b121-ddcb-4309-9af4-8d202525f3bf';
    const targetDir = './static';

    console.log('📂 Preparing static directory and copying uploaded images...');
    if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
    }

    let files = [];
    if (fs.existsSync(sourceDir)) {
        files = fs.readdirSync(sourceDir)
            .filter(f => f.startsWith('media__') && f.endsWith('.png'))
            .sort();
    }

    console.log(`📂 Found ${files.length} media files in app data.`);
    const bannerImages = [];

    for (let i = 0; i < 5; i++) {
        const destName = `banner_${i + 1}.png`;
        const destPath = path.join(targetDir, destName);
        if (files[i]) {
            const srcPath = path.join(sourceDir, files[i]);
            fs.copyFileSync(srcPath, destPath);
            console.log(`  ✅ Copied: ${files[i]} -> ${destPath}`);
            bannerImages.push(`/static/${destName}`);
        } else {
            // Fallback default images
            const fallbacks = [
                'https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?w=600',
                'https://images.unsplash.com/photo-1494976388531-d1058494cdd8?w=600',
                'https://images.unsplash.com/photo-1511919884226-fd3cad34687c?w=600',
                'https://images.unsplash.com/photo-1559136555-9303baea8ebd?w=600',
                'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=600'
            ];
            bannerImages.push(fallbacks[i]);
        }
    }
    console.log('');

    // 3. Clean up previous seed banners
    console.log('🧹 Cleaning up old seed banners...');
    const deleted = await prisma.adminBanner.deleteMany({
        where: {
            merchantId,
            title: {
                startsWith: '[SEED]'
            }
        }
    });
    console.log(`🧹 Deleted ${deleted.count} old seed banners.\n`);

    // 4. Seed 5 Test Banners using the copied images
    const now = new Date();
    const testBanners = [
        {
            title: '[SEED] Monsoon Offer Banner (USER)',
            imageUrl: bannerImages[0],
            appTarget: 'USER',
            position: 'HOME_HEADER',
            redirectUrl: 'https://example.com/monsoon',
            isActive: true,
            sortOrder: 1,
            startsAt: new Date(now.getTime() - 24 * 60 * 60 * 1000), // RUNNING
            endsAt: new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000)
        },
        {
            title: '[SEED] Late Night Ride Special (USER)',
            imageUrl: bannerImages[1],
            appTarget: 'USER',
            position: 'HOME_HEADER',
            redirectUrl: 'https://example.com/latenight',
            isActive: true,
            sortOrder: 2,
            startsAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000), // RUNNING
            endsAt: new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000)
        },
        {
            title: '[SEED] Driver Peak Hour Bonus (DRIVER)',
            imageUrl: bannerImages[2],
            appTarget: 'DRIVER',
            position: 'HOME_HEADER',
            redirectUrl: null,
            isActive: true,
            sortOrder: 1,
            startsAt: new Date(now.getTime() - 12 * 60 * 60 * 1000), // RUNNING
            endsAt: new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000)
        },
        {
            title: '[SEED] Referral Discount (USER)',
            imageUrl: bannerImages[3],
            appTarget: 'USER',
            position: 'SIDEBAR',
            redirectUrl: 'https://example.com/referral',
            isActive: false, // DISABLED
            sortOrder: 1,
            startsAt: new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000),
            endsAt: new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000)
        },
        {
            title: '[SEED] Upcoming Festive Sale (USER)',
            imageUrl: bannerImages[4],
            appTarget: 'USER',
            position: 'HOME_HEADER',
            redirectUrl: 'https://example.com/festive',
            isActive: true, // DB shows true, but it's UPCOMING (future start date)
            sortOrder: 3,
            startsAt: new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000), // UPCOMING
            endsAt: new Date(now.getTime() + 20 * 24 * 60 * 60 * 1000)
        }
    ];

    console.log('📦 Seeding 5 test banners with uploaded/fallback images...');
    for (const data of testBanners) {
        await prisma.adminBanner.create({
            data: {
                id: uuid(),
                merchantId,
                ...data
            }
        });
    }
    console.log('✅ Banners seeded successfully!\n');

    // 5. Verification Test Cases
    console.log('🧪 Running filter verification tests...');
    
    const assertFilterResult = (testName, condition, details = '') => {
        if (condition) {
            console.log(`  🟢 [PASS] ${testName} ${details ? `(${details})` : ''}`);
            return true;
        } else {
            console.error(`  🔴 [FAIL] ${testName} - verification condition was not met!`);
            return false;
        }
    };

    let allTestsPassed = true;

    // Test Case 1: isActive = true (Must ONLY return running banners: Monsoon, Late Night, Driver Peak)
    const test1 = await getAllBannersHelper({ isActive: 'true', limit: 20 }, merchantId);
    const onlyActiveRunning = test1.data.items.every(b => b.isActive === true && b.status === 'ACTIVE');
    allTestsPassed = assertFilterResult(
        'isActive=true Temporal Filter (Returns only RUNNING banners)',
        test1.status && onlyActiveRunning && test1.data.items.length === 3,
        `returned ${test1.data.items.length} banners: ${test1.data.items.map(b => b.title).join(', ')}`
    ) && allTestsPassed;

    // Test Case 2: isActive = false (Returns disabled, upcoming, or expired banners: Referral Discount, Upcoming Festive Sale)
    const test2 = await getAllBannersHelper({ isActive: 'false', limit: 20 }, merchantId);
    const nonRunningBanners = test2.data.items.every(b => b.status === 'DISABLED' || b.status === 'UPCOMING' || b.status === 'EXPIRED');
    allTestsPassed = assertFilterResult(
        'isActive=false Temporal Filter (Returns disabled/upcoming/expired banners)',
        test2.status && nonRunningBanners && test2.data.items.length === 2,
        `returned ${test2.data.items.length} banners: ${test2.data.items.map(b => b.title).join(', ')}`
    ) && allTestsPassed;

    // Test Case 3: appTarget = USER
    const test3 = await getAllBannersHelper({ appTarget: 'USER', limit: 20 }, merchantId);
    const userOnly = test3.data.items.every(b => b.appTarget === 'USER');
    allTestsPassed = assertFilterResult(
        'App Target USER Filter',
        test3.status && userOnly && test3.data.items.length >= 4,
        `found ${test3.data.items.length} USER banners`
    ) && allTestsPassed;

    // Test Case 4: displayStatus = RUNNING
    const test5 = await getAllBannersHelper({ displayStatus: 'RUNNING', limit: 20 }, merchantId);
    const allRunning = test5.data.items.every(b => b.status === 'ACTIVE');
    allTestsPassed = assertFilterResult(
        'displayStatus=RUNNING Filter',
        test5.status && allRunning && test5.data.items.length === 3,
        `found ${test5.data.items.length} running banners`
    ) && allTestsPassed;

    // Test Case 5: displayStatus = UPCOMING
    const test6 = await getAllBannersHelper({ displayStatus: 'UPCOMING' }, merchantId);
    const allUpcoming = test6.data.items.every(b => b.status === 'UPCOMING');
    allTestsPassed = assertFilterResult(
        'displayStatus=UPCOMING Filter',
        test6.status && allUpcoming && test6.data.items.length === 1,
        `found ${test6.data.items.length} upcoming banners (Festive Sale)`
    ) && allTestsPassed;

    // Test Case 6: hasRedirect = true
    const test7 = await getAllBannersHelper({ hasRedirect: 'true', limit: 20 }, merchantId);
    const allHasRedirect = test7.data.items.every(b => b.redirectUrl !== null && b.redirectUrl !== '');
    allTestsPassed = assertFilterResult(
        'hasRedirect=true Filter',
        test7.status && allHasRedirect && test7.data.items.length === 4,
        `found ${test7.data.items.length} banners with redirection link`
    ) && allTestsPassed;

    console.log('\n----------------------------------------');
    if (allTestsPassed) {
        console.log('🎉 SUCCESS: All Banner API Filters Verified Successfully!');
    } else {
        console.error('❌ FAILURE: Some Banner API Filter Tests Failed!');
        process.exit(1);
    }
}

main()
    .catch((e) => {
        console.error('❌ Script Execution Failed:', e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
