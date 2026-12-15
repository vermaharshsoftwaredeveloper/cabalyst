import 'dotenv/config';
import pkg from '@prisma/client';
import bcrypt from 'bcrypt';

const { PrismaClient } = pkg;
const prisma = new PrismaClient();

async function main() {
    console.log("=== Seeding Demo Merchant ===");

    const targetEmail = 'merchant.demo@rideswift.com';
    const targetPassword = 'Merchant@123';
    const passwordHash = await bcrypt.hash(targetPassword, 10);

    // 1. Get or create a Merchant
    let merchant = await prisma.merchant.findFirst();
    if (!merchant) {
        console.log("No merchant found, creating 'Demo Merchant Cabs'...");
        merchant = await prisma.merchant.create({
            data: {
                name: "Demo Merchant Cabs",
                code: "DEMOCABS",
                email: "info@democabs.com",
                phoneNo: "+919999900000",
                status: "ACTIVE"
            }
        });
    }
    console.log(`Using Merchant: ${merchant.name} (ID: ${merchant.merchantId})`);

    // 2. Enable WEB_ACCESS and APP_ACCESS for the Merchant
    await prisma.merchantFeatureAccess.upsert({
        where: {
            merchantId_featureKey: {
                merchantId: merchant.merchantId,
                featureKey: 'WEB_ACCESS',
            }
        },
        update: { enabled: true },
        create: {
            merchantId: merchant.merchantId,
            featureKey: 'WEB_ACCESS',
            enabled: true,
            operations: ['read', 'write', 'create', 'update', 'delete'],
        }
    });

    await prisma.merchantFeatureAccess.upsert({
        where: {
            merchantId_featureKey: {
                merchantId: merchant.merchantId,
                featureKey: 'APP_ACCESS',
            }
        },
        update: { enabled: true },
        create: {
            merchantId: merchant.merchantId,
            featureKey: 'APP_ACCESS',
            enabled: true,
            operations: ['read', 'write', 'create', 'update', 'delete'],
        }
    });
    console.log(`Features WEB_ACCESS and APP_ACCESS enabled for Merchant.`);

    // 3. Create or update the Merchant Owner User
    const existingUser = await prisma.user.findFirst({
        where: { email: targetEmail }
    });

    if (existingUser) {
        const updatedUser = await prisma.user.update({
            where: { uid: existingUser.uid },
            data: {
                password: passwordHash,
                userRole: 'MERCHANT_OWNER',
                merchantId: merchant.merchantId,
            }
        });
        console.log(`Updated existing user: ${updatedUser.email} linked to Merchant.`);
    } else {
        const createdUser = await prisma.user.create({
            data: {
                uid: `demo-merchant-user-${Date.now().toString().slice(-4)}`,
                displayId: `MER-DEMO-${Date.now().toString().slice(-4)}`,
                fullName: 'Demo Merchant Owner',
                email: targetEmail,
                phoneNo: '+919999900001',
                provider: 'EMAIL',
                password: passwordHash,
                userRole: 'MERCHANT_OWNER',
                isEmailVerified: true,
                isPhoneVerified: true,
                merchantId: merchant.merchantId,
            }
        });
        console.log(`Created new merchant user: ${createdUser.email}`);
    }

    console.log("=== Seed Completed Successfully ===");
    process.exit(0);
}

main().catch(err => {
    console.error("Seed failed:", err);
    process.exit(1);
});
