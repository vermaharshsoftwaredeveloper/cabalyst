import prisma from '../src/api/v1/config/db.js';
import bcrypt from 'bcrypt';

async function main() {
    console.log("=== Setting Up Smoke Test Admin & Merchant ===");

    const adminEmail = 'admin@rideswift.local';
    const adminPassword = 'Admin@123';
    const adminHash = await bcrypt.hash(adminPassword, 10);

    // 1. Setup Admin
    const superAdminGroup = await prisma.permissionGroup.findUnique({
        where: { groupName: 'SUPER_ADMIN' },
    });

    if (!superAdminGroup) {
        console.error("SUPER_ADMIN permission group not found. Please run seed first.");
        process.exit(1);
    }

    const adminUser = await prisma.user.upsert({
        where: { email: adminEmail },
        update: {
            password: adminHash,
            userRole: 'SUPER_ADMIN',
            isSuperAdmin: true,
        },
        create: {
            uid: 'smoke-test-admin-uid-01',
            displayId: `ADM-SMOKE-${Date.now().toString().slice(-4)}`,
            fullName: 'Smoke Test Admin',
            email: adminEmail,
            phoneNo: '+919999991111',
            provider: 'EMAIL',
            password: adminHash,
            userRole: 'SUPER_ADMIN',
            isSuperAdmin: true,
            isEmailVerified: true,
            isPhoneVerified: true,
        }
    });

    console.log(`Admin User set: ${adminUser.email} / ${adminPassword}`);

    // Ensure Employee Profile exists
    await prisma.employeeProfile.upsert({
        where: { eid: adminUser.uid },
        update: { status: 'ACTIVE' },
        create: {
            eid: adminUser.uid,
            firstName: 'Smoke',
            lastName: 'Admin',
            dateOfBirth: new Date('1990-01-01'),
            gender: 'OTHER',
            status: 'ACTIVE',
            designation: 'Smoke Administrator',
            verified: true,
            onboardingStatus: true,
        }
    });

    // Ensure Employee Permission exists
    await prisma.employeePermission.upsert({
        where: {
            employeeId_permissionGroupId: {
                employeeId: adminUser.uid,
                permissionGroupId: superAdminGroup.permissionGroupId,
            }
        },
        update: {},
        create: {
            employeeId: adminUser.uid,
            permissionGroupId: superAdminGroup.permissionGroupId,
        }
    });

    // Ensure platform setting access
    const accessCatalogKeys = [
        "WEB_ACCESS", "LOCAL_RIDE", "LIVE_TRACKING", "RENTAL", "OUTSTATION", "AIRPORT", "PARCEL", "SCHEDULED_BOOKING",
        "DRIVER_MANAGEMENT", "VEHICLE_MANAGEMENT", "USER_MANAGEMENT", "PRICING_RULES", "PROMO_CODES", "DOCUMENT_MANAGEMENT",
        "REPORTS", "NOTIFICATIONS", "WALLET", "REFERRAL"
    ];

    await prisma.adminPlatformSettingAccess.upsert({
        where: { adminId: adminUser.uid },
        update: {
            allowedGroups: ['SUPER_ADMIN', 'ADMIN', 'STAFF'],
            allowedKeys: accessCatalogKeys,
            canRead: true,
            canUpdate: true,
            canDelete: true,
            grantedBy: adminUser.uid,
        },
        create: {
            adminId: adminUser.uid,
            allowedGroups: ['SUPER_ADMIN', 'ADMIN', 'STAFF'],
            allowedKeys: accessCatalogKeys,
            canRead: true,
            canUpdate: true,
            canDelete: true,
            grantedBy: adminUser.uid,
        }
    });

    console.log("Admin RBAC & platform settings linked successfully.");

    // 2. Setup Merchant Owner User (for direct merchant login test)
    const merchantEmail = 'owner@smokecabs.com';
    const merchantPassword = 'Merchant@123';
    const merchantHash = await bcrypt.hash(merchantPassword, 10);

    let merchantObj = null;

    const existingMerchantUser = await prisma.user.findFirst({
        where: { email: merchantEmail }
    });

    if (existingMerchantUser) {
        const user = await prisma.user.update({
            where: { uid: existingMerchantUser.uid },
            data: { password: merchantHash }
        });
        merchantObj = await prisma.merchant.findUnique({
            where: { merchantId: user.merchantId }
        });
        console.log(`Merchant User updated: ${merchantEmail} / ${merchantPassword}`);
    } else {
        // Find or create a default merchant to link the user to
        let m = await prisma.merchant.findFirst();
        if (!m) {
            m = await prisma.merchant.create({
                data: {
                    name: "Default Smoke Merchant",
                    code: "DSMOKE",
                    email: "info@dsmoke.com",
                    phoneNo: "+918888888888",
                    status: "ACTIVE"
                }
            });
        }
        merchantObj = m;

        await prisma.user.create({
            data: {
                uid: 'smoke-test-merchant-uid-01',
                displayId: `MER-SMOKE-${Date.now().toString().slice(-4)}`,
                fullName: 'Smoke Merchant Owner',
                email: merchantEmail,
                phoneNo: '+919999992222',
                provider: 'EMAIL',
                password: merchantHash,
                userRole: 'MERCHANT_OWNER',
                isEmailVerified: true,
                isPhoneVerified: true,
                merchantId: m.merchantId,
            }
        });
        console.log(`Merchant User created & linked to ${m.name}: ${merchantEmail} / ${merchantPassword}`);
    }

    // Ensure WEB_ACCESS and APP_ACCESS features are enabled for the default merchant
    if (merchantObj) {
        await prisma.merchantFeatureAccess.upsert({
            where: {
                merchantId_featureKey: {
                    merchantId: merchantObj.merchantId,
                    featureKey: 'WEB_ACCESS',
                }
            },
            update: { enabled: true },
            create: {
                merchantId: merchantObj.merchantId,
                featureKey: 'WEB_ACCESS',
                enabled: true,
                operations: ['read', 'write', 'create', 'update', 'delete'],
            }
        });

        await prisma.merchantFeatureAccess.upsert({
            where: {
                merchantId_featureKey: {
                    merchantId: merchantObj.merchantId,
                    featureKey: 'APP_ACCESS',
                }
            },
            update: { enabled: true },
            create: {
                merchantId: merchantObj.merchantId,
                featureKey: 'APP_ACCESS',
                enabled: true,
                operations: ['read', 'write', 'create', 'update', 'delete'],
            }
        });
        console.log(`Enabled WEB_ACCESS & APP_ACCESS features for merchant: ${merchantObj.name}`);
    }

    // 3. Seed Masters if missing
    console.log("⚙ Checking master directories...");

    // CountryDirectory
    let country = await prisma.countryDirectory.findFirst({ where: { isActive: true } });
    if (!country) {
        country = await prisma.countryDirectory.create({
            data: {
                name: "India",
                code: "IN",
                language: "en",
                currencyCode: "INR",
                currencySymbol: "₹",
                countryCodeNumber: "+91",
                isActive: true
            }
        });
        console.log(`Created default active country directory: ${country.name}`);
    }

    // MarketCountry
    const market = await prisma.marketCountry.findUnique({
        where: { countryDirectoryId: country.countryId }
    });
    if (!market) {
        await prisma.marketCountry.create({
            data: {
                countryDirectoryId: country.countryId,
                languageKey: ["en"],
                isActive: true
            }
        });
        console.log(`Created default active market country.`);
    }

    // ServiceTypeMaster
    let serviceType = await prisma.serviceTypeMaster.findFirst({ where: { isActive: true } });
    if (!serviceType) {
        serviceType = await prisma.serviceTypeMaster.create({
            data: {
                name: "Local Ride",
                code: "LOCAL",
                description: "Seeded local ride service type",
                sortOrder: 1,
                isActive: true
            }
        });
        console.log(`Created default active service type: ${serviceType.name}`);
    }

    // VehicleCategoryMaster
    let category = await prisma.vehicleCategoryMaster.findFirst({ where: { isActive: true, status: 'ACTIVE' } });
    if (!category) {
        category = await prisma.vehicleCategoryMaster.create({
            data: {
                name: "Mini",
                vehicleType: "FOUR_WHEELER",
                seatingCapacity: 4,
                status: "ACTIVE",
                isActive: true
            }
        });
        console.log(`Created default active vehicle category master: ${category.name}`);
    }

    // VehicleCategory (legacy linking table for pricing scope checks)
    let legacyCategory = await prisma.vehicleCategory.findFirst({
        where: { name: category.name }
    });
    if (!legacyCategory) {
        legacyCategory = await prisma.vehicleCategory.create({
            data: {
                name: category.name,
                superType: "CAR",
                isActive: true,
                capacity: 4
            }
        });
        console.log(`Created default legacy vehicle category: ${legacyCategory.name}`);
    }

    process.exit(0);
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
