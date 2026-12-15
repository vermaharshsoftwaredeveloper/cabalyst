import prisma from '../src/api/v1/config/db.js';
import bcrypt from 'bcrypt';
import { RBAC_ACTIONS, RBAC_MODULES } from '../src/api/v1/constants/rbac.constant.js';
import { PLATFORM_SETTING_FEATURE_CATALOG, PLATFORM_SETTING_GROUPS } from '../src/api/v1/constants/platformSetting.constant.js';
import {
    DEFAULT_COUNTRY_CODE,
    normalizePhoneWithCountryCode,
} from '../src/api/v1/helper/common/contactValidation.helper.js';

const SYSTEM_ROLE_NAMES = ['SUPER_ADMIN', 'ADMIN', 'STAFF'];

const ADMIN_GROUP_NAME = 'ADMIN';
const SUPER_ADMIN_GROUP_NAME = 'SUPER_ADMIN';
const STAFF_GROUP_NAME = 'STAFF';

const buildAccess = (actions = RBAC_ACTIONS, value = true) =>
    Object.fromEntries(actions.map((action) => [action, value]));

const buildModuleConfig = (moduleNames, actions, value = true) => ({
    permissions: moduleNames.map((name) => ({
        name,
        access: buildAccess(actions, value),
    })),
});

const buildFullConfig = () =>
    buildModuleConfig(Object.values(RBAC_MODULES), RBAC_ACTIONS, true);

const buildStaffConfig = () => ({
    permissions: [
        {
            name: RBAC_MODULES.USERS,
            access: buildAccess(['read'], true),
        },
        {
            name: RBAC_MODULES.DRIVERS,
            access: buildAccess(['read'], true),
        },
        {
            name: RBAC_MODULES.BOOKINGS,
            access: buildAccess(['read', 'update'], true),
        },
        {
            name: RBAC_MODULES.REPORTS,
            access: buildAccess(['read', 'export'], true),
        },
        {
            name: RBAC_MODULES.SETTINGS,
            access: buildAccess(['read'], true),
        },
        {
            name: RBAC_MODULES.DOCUMENTS,
            access: buildAccess(['read', 'update'], true),
        },
        {
            name: RBAC_MODULES.NOTIFICATIONS,
            access: buildAccess(['read'], true),
        },
        {
            name: RBAC_MODULES.ADMIN_SETTING,
            access: buildAccess(['read'], true),
        },
        {
            name: RBAC_MODULES.MANAGE_PLANS,
            access: buildAccess(['read'], true),
        },
        {
            name: RBAC_MODULES.VEHICLES,
            access: buildAccess(['read'], true),
        },
        {
            name: RBAC_MODULES.PRICING,
            access: buildAccess(['read'], true),
        },
        {
            name: RBAC_MODULES.PROMOTIONS,
            access: buildAccess(['read'], true),
        },
    ],
});

const SYSTEM_ROLE_CONFIGS = [
    {
        groupName: SUPER_ADMIN_GROUP_NAME,
        config: buildFullConfig(),
    },
    {
        groupName: ADMIN_GROUP_NAME,
        config: buildFullConfig(),
    },
    {
        groupName: STAFF_GROUP_NAME,
        config: buildStaffConfig(),
    },
];

const buildFullPlatformSettingAccess = () => ({
    allowedGroups: [...PLATFORM_SETTING_GROUPS],
    allowedKeys: PLATFORM_SETTING_FEATURE_CATALOG.map((feature) => feature.key),
    canRead: true,
    canUpdate: true,
    canDelete: true,
});

const normalizeEnvString = (value, fallback = '') => {
    const normalized = String(value ?? fallback).trim();
    return normalized || fallback;
};

const getSeedSuperAdminProfile = () => {
    const email = normalizeEnvString(process.env.SUPER_ADMIN_EMAIL, 'admin@cabalyst.local');
    const password = normalizeEnvString(process.env.SUPER_ADMIN_PASSWORD, '123456789');
    const rawPhoneNo = normalizeEnvString(process.env.SUPER_ADMIN_PHONE, '+910000000000');
    const phoneValidation = normalizePhoneWithCountryCode(rawPhoneNo, DEFAULT_COUNTRY_CODE, DEFAULT_COUNTRY_CODE);
    const phoneNo = phoneValidation.ok ? phoneValidation.phoneNo : rawPhoneNo;
    const countryCode = phoneValidation.ok ? phoneValidation.countryCode : DEFAULT_COUNTRY_CODE;
    const fullName = normalizeEnvString(process.env.SUPER_ADMIN_NAME, 'Super Admin');
    const [firstName, ...rest] = fullName.split(/\s+/).filter(Boolean);

    return {
        uid: normalizeEnvString(process.env.RBAC_SEED_ADMIN_UID, 'super-admin-seed-user'),
        email,
        password,
        phoneNo,
        countryCode,
        fullName,
        firstName: firstName || 'Super',
        lastName: rest.length ? rest.join(' ') : 'Admin',
    };
};

const seedPermissions = async () => {
    const permissionRows = [];

    for (const moduleName of Object.values(RBAC_MODULES)) {
        for (const actionName of RBAC_ACTIONS) {
            const key = `${moduleName}.${actionName}`;
            permissionRows.push({
                permissionId: key,
                name: key,
            });
        }
    }

    await prisma.$transaction(
        permissionRows.map((permission) =>
            prisma.permission.upsert({
                where: { name: permission.name },
                update: {},
                create: permission,
            }),
        ),
    );

    return permissionRows.length;
};

const seedPermissionGroups = async () => {
    const groupRows = [];

    for (const group of SYSTEM_ROLE_CONFIGS) {
        groupRows.push(
            prisma.permissionGroup.upsert({
                where: { groupName: group.groupName },
                update: {
                    config: group.config,
                },
                create: {
                    permissionGroupId: group.groupName,
                    groupName: group.groupName,
                    config: group.config,
                },
            }),
        );
    }

    await prisma.$transaction(groupRows);

    return groupRows.length;
};

const assignSeedGroupToUser = async () => {
    const adminUid = process.env.RBAC_SEED_ADMIN_UID;
    const targetGroupName = String(process.env.RBAC_SEED_ADMIN_GROUP || SUPER_ADMIN_GROUP_NAME).trim().toUpperCase();

    if (!adminUid) {
        return { skipped: true, reason: 'RBAC_SEED_ADMIN_UID is not set' };
    }

    const user = await prisma.user.findUnique({
        where: { uid: adminUid },
        include: {
            employeeProfile: {
                include: {
                    permissions: true,
                },
            },
        },
    });

    if (!user) {
        return { skipped: true, reason: `User not found for uid ${adminUid}` };
    }

    if (!user.employeeProfile) {
        return { skipped: true, reason: `Employee profile not found for uid ${adminUid}` };
    }

    const group = await prisma.permissionGroup.findUnique({
        where: { groupName: targetGroupName },
    });

    if (!group) {
        return { skipped: true, reason: `Permission group not found: ${targetGroupName}` };
    }

    const existing = await prisma.employeePermission.findUnique({
            where: {
                employeeId_permissionGroupId: {
                    employeeId: user.employeeProfile.eid,
                    permissionGroupId: group.permissionGroupId,
                },
            },
        });

    if (existing) {
        return { skipped: false, assigned: false, reason: 'User already has the role' };
    }

    await prisma.employeePermission.create({
        data: {
            employeeId: user.employeeProfile.eid,
            permissionGroupId: group.permissionGroupId,
        },
    });

    return {
        skipped: false,
        assigned: true,
        role: targetGroupName,
        userId: adminUid,
    };
};

const seedDefaultPlatformSettingAccess = async () => {
    const superAdmins = await prisma.user.findMany({
        where: {
            OR: [
                { isSuperAdmin: true },
                { userRole: 'SUPER_ADMIN' },
            ],
        },
        select: {
            uid: true,
            fullName: true,
            displayId: true,
            userRole: true,
            isSuperAdmin: true,
            employeeProfile: {
                select: {
                    status: true,
                },
            },
        },
    });

    const eligibleAdmins = superAdmins.filter((user) => {
        if (user.isSuperAdmin || user.userRole === 'SUPER_ADMIN') {
            return true;
        }

        return user.employeeProfile?.status === 'ACTIVE';
    });

    const accessConfig = buildFullPlatformSettingAccess();
    let seededCount = 0;

    for (const admin of eligibleAdmins) {
        await prisma.adminPlatformSettingAccess.upsert({
            where: { adminId: admin.uid },
            update: {
                ...accessConfig,
                grantedBy: admin.uid,
            },
            create: {
                adminId: admin.uid,
                ...accessConfig,
                grantedBy: admin.uid,
            },
        });

        seededCount += 1;
    }

    return {
        totalSuperAdmins: eligibleAdmins.length,
        seededCount,
    };
};

const seedSuperAdminUser = async () => {
    const seed = getSeedSuperAdminProfile();
    const passwordHash = await bcrypt.hash(seed.password, 10);
    const superAdminGroup = await prisma.permissionGroup.findUnique({
        where: { groupName: SUPER_ADMIN_GROUP_NAME },
        select: { permissionGroupId: true },
    });

    if (!superAdminGroup) {
        return { skipped: true, reason: 'SUPER_ADMIN permission group not found' };
    }

    const existing = await prisma.user.findFirst({
        where: {
            OR: [
                { uid: seed.uid },
                { email: seed.email },
            ],
        },
        include: {
            employeeProfile: {
                include: {
                    permissions: true,
                },
            },
        },
    });

    let user = existing;

    if (!user) {
        user = await prisma.$transaction(
            async (tx) => {
                const createdUser = await tx.user.create({
                    data: {
                        uid: seed.uid,
                        displayId: `ADM-${Date.now().toString().slice(-6)}${Math.floor(100 + Math.random() * 900)}`,
                        fullName: seed.fullName,
                        email: seed.email,
                        phoneNo: seed.phoneNo,
                        countryCode: seed.countryCode,
                        provider: 'EMAIL',
                        password: passwordHash,
                        userRole: 'SUPER_ADMIN',
                        isSuperAdmin: true,
                        isEmailVerified: true,
                        isPhoneVerified: true,
                        employeeProfile: {
                            create: {
                                firstName: seed.firstName,
                                lastName: seed.lastName,
                                dateOfBirth: new Date('1990-01-01'),
                                gender: 'OTHER',
                                status: 'ACTIVE',
                                designation: 'Super Administrator',
                                verified: true,
                                onboardingStatus: true,
                            },
                        },
                    },
                    include: {
                        employeeProfile: {
                            include: {
                                permissions: true,
                            },
                        },
                    },
                });

                await tx.employeePermission.create({
                    data: {
                        employeeId: createdUser.uid,
                        permissionGroupId: superAdminGroup.permissionGroupId,
                    },
                });

                return tx.user.findUnique({
                    where: { uid: createdUser.uid },
                    include: {
                        employeeProfile: {
                            include: {
                                permissions: {
                                    include: {
                                        permissionGroup: true,
                                    },
                                },
                            },
                        },
                    },
                });
            },
            {
                maxWait: 20000,
                timeout: 30000,
            },
        );

        return { skipped: false, created: true, uid: user.uid, email: seed.email };
    }

    const updates = {};

    if (!user.password) {
        updates.password = passwordHash;
    }

    if (!user.provider) {
        updates.provider = 'EMAIL';
    }

    if (!user.userRole || user.userRole !== 'SUPER_ADMIN') {
        updates.userRole = 'SUPER_ADMIN';
    }

    if (!user.isSuperAdmin) {
        updates.isSuperAdmin = true;
    }

    if (!user.countryCode) {
        updates.countryCode = seed.countryCode;
    }

    if (Object.keys(updates).length) {
        await prisma.user.update({
            where: { uid: user.uid },
            data: updates,
        });
    }

    if (!user.employeeProfile) {
        await prisma.employeeProfile.create({
            data: {
                eid: user.uid,
                firstName: seed.firstName,
                lastName: seed.lastName,
                dateOfBirth: new Date('1990-01-01'),
                gender: 'OTHER',
                status: 'ACTIVE',
                designation: 'Super Administrator',
                verified: true,
                onboardingStatus: true,
            },
        });
    } else if (user.employeeProfile.status !== 'ACTIVE') {
        await prisma.employeeProfile.update({
            where: { eid: user.uid },
            data: {
                status: 'ACTIVE',
                designation: user.employeeProfile.designation || 'Super Administrator',
                verified: true,
            },
        });
    }

    await prisma.employeePermission.upsert({
        where: {
            employeeId_permissionGroupId: {
                employeeId: user.uid,
                permissionGroupId: superAdminGroup.permissionGroupId,
            },
        },
        update: {},
        create: {
            employeeId: user.uid,
            permissionGroupId: superAdminGroup.permissionGroupId,
        },
    });

    return { skipped: false, created: false, updated: true, uid: user.uid, email: seed.email };
};

const main = async () => {
    try {
        console.log('🔄 Connecting to database...');
        await prisma.$connect();

        console.log('🔄 Seeding permissions...');
        const permissionCount = await seedPermissions();
        console.log(`✅ Seeded ${permissionCount} permissions`);

        console.log('🔄 Seeding permission groups...');
        const groupCount = await seedPermissionGroups();
        console.log(`✅ Seeded ${groupCount} system role groups`);

        console.log('🔄 Seeding super admin user...');
        const superAdminResult = await seedSuperAdminUser();
        console.log(`✅ Super admin seed:`, superAdminResult);

        console.log('🔄 Assigning admin group to user...');
        const assignmentResult = await assignSeedGroupToUser();
        console.log(`✅ Admin assignment:`, assignmentResult);

        console.log('🔄 Seeding default platform setting access...');
        const platformSettingAccessSeedResult = await seedDefaultPlatformSettingAccess();
        console.log(`✅ Platform setting access seed:`, platformSettingAccessSeedResult);

        console.log('🎉 RBAC Seed completed successfully!');
    } catch (error) {
        console.error('❌ RBAC seed failed:', error);
        process.exitCode = 1;
    } finally {
        await prisma.$disconnect();
    }
};

await main();
