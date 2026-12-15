import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import prisma from '../../../config/db.js';
import responseHelper from '../../../helper/response.helper.js';
import {
    rbacActions,
    rbacModules,
    rbacModulesList,
} from '../../../constants/rbac.constant.js';
import { mergePermissionGroups } from '../../../helper/rbac/rbac.helper.js';
import {
    buildAdminAuditActorMap,
    buildAdminAuditLogFilters,
    writeAdminAuditLog,
} from '../../../helper/admin/audit/adminAudit.helper.js';
import {
    DEFAULT_COUNTRY_CODE,
    buildPhoneLookupCandidates,
    normalizeDialCode,
    normalizePhoneWithCountryCode,
} from '../../../helper/common/contactValidation.helper.js';
import { generateRandomPassword, sendStaffWelcomeEmail } from '../../../utills/mail.js';

const { success, created, badRequest, notFound, conflict, unknownError } = responseHelper;
const employeeRoles = ['ADMIN', 'STAFF', 'SUPER_ADMIN'];

const employeeCreateSchema = z.object({
    fullName: z.string().trim().min(1, 'Full name is required'),
    phoneNo: z.string().trim().min(1, 'Phone number is required'),
    email: z.union([z.string().trim().email('Invalid email address'), z.literal(''), z.null()]).optional(),
    countryCode: z.union([z.string().trim(), z.literal(''), z.null()]).optional(),
    password: z.string().min(6, 'Password must be at least 6 characters long').optional(),
    role: z.enum(employeeRoles).default('ADMIN'),
    designation: z.string().trim().min(1, 'Designation is required'),
    gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
    dateOfBirth: z.coerce.date(),
    status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
    isSuperAdmin: z.boolean().optional().default(false),
    permissionGroupIds: z.array(z.string().min(1)).default([]),
});

const employeeUpdateSchema = z.object({
    fullName: z.string().trim().min(1).optional(),
    phoneNo: z.string().trim().min(1).optional(),
    email: z.union([z.string().trim().email('Invalid email address'), z.literal(''), z.null()]).optional(),
    countryCode: z.union([z.string().trim(), z.literal(''), z.null()]).optional(),
    password: z.string().min(6, 'Password must be at least 6 characters long').optional(),
    role: z.enum(employeeRoles).optional(),
    designation: z.string().trim().min(1).optional(),
    gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
    dateOfBirth: z.coerce.date().optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
    isSuperAdmin: z.boolean().optional(),
    permissionGroupIds: z.array(z.string().min(1)).optional(),
});

const permissionAccessSchema = z.object({
    read: z.boolean().optional().default(false),
    create: z.boolean().optional().default(false),
    update: z.boolean().optional().default(false),
    delete: z.boolean().optional().default(false),
    approve: z.boolean().optional().default(false),
    reject: z.boolean().optional().default(false),
    assign: z.boolean().optional().default(false),
    export: z.boolean().optional().default(false),
    manage: z.boolean().optional().default(false),
});

const permissionGroupItemSchema = z.object({
    name: z.string().min(1, 'Permission module name is required'),
    access: permissionAccessSchema,
});

const permissionGroupSchema = z.object({
    groupName: z.string().trim().min(1, 'Role name is required'),
    permissions: z.array(permissionGroupItemSchema).optional(),
    config: z.any().optional(),
});

const permissionGroupIdsSchema = z.object({
    permissionGroupIds: z.array(z.string().min(1)).default([]),
});

const normalizeConfig = (payload) => {
    if (payload?.config) {
        if (Array.isArray(payload.config.permissions)) {
            return { permissions: payload.config.permissions };
        }

        return { permissions: [] };
    }

    if (Array.isArray(payload?.permissions)) {
        return { permissions: payload.permissions };
    }

    return { permissions: [] };
};

const normalizeGroupName = (groupName) => String(groupName || '').trim().toUpperCase();

const normalizePermissionsForResponse = (config) => {
    if (!config) return [];

    if (Array.isArray(config.permissions)) {
        return config.permissions;
    }

    return [];
};

const buildPermissionMatrix = () =>
    Object.fromEntries(
        rbacModulesList.map((moduleName) => [
            moduleName,
            Object.fromEntries(
                rbacActions.map((actionName) => [actionName, `${moduleName}.${actionName}`]),
            ),
        ]),
    );

const buildCatalogSummary = (catalog) => ({
    moduleCount: rbacModulesList.length,
    actionCount: rbacActions.length,
    totalPermissions: catalog.length,
});

const buildRoleResponse = (group, assignedEmployees = 0) => ({
    id: group.permissionGroupId,
    groupName: group.groupName,
    permissions: normalizePermissionsForResponse(group.config),
    assignedEmployees,
});

const buildUserAccessResponse = (user) => {
    const role = String(user.userRole || '').toUpperCase();
    const isSuperAdmin = Boolean(user.isSuperAdmin) || role === 'SUPER_ADMIN';
    const mergedPermissions = mergePermissionGroups(user.employeeProfile?.permissions || []);
    if (isSuperAdmin) {
        mergedPermissions.ADMIN_SETTING = { read: true, update: true, create: true, delete: true };
        mergedPermissions.MANAGE_PLANS = { read: true, update: true, create: true, delete: true };
    }

    return {
        uid: user.uid,
        displayId: user.displayId,
        fullName: user.fullName,
        email: user.email,
        phoneNo: user.phoneNo,
        userRole: user.userRole,
        isSuperAdmin: user.isSuperAdmin,
        accountStatus: user.employeeProfile?.status || null,
        designation: user.employeeProfile?.designation || null,
        gender: user.employeeProfile?.gender || null,
        dateOfBirth: user.employeeProfile?.dateOfBirth || null,
        groups: user.employeeProfile?.permissions?.map((permissionItem) => ({
            id: permissionItem.permissionGroup?.permissionGroupId,
            groupName: permissionItem.permissionGroup?.groupName,
        })) || [],
        permissions: mergedPermissions,
    };
};

const buildEmployeeListWhere = (search = '') => ({
    userRole: { in: employeeRoles },
    isDeleted: false,
    ...(search
        ? {
            OR: [
                { displayId: { contains: search, mode: 'insensitive' } },
                { fullName: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
                { phoneNo: { contains: search, mode: 'insensitive' } },
                { employeeProfile: { is: { designation: { contains: search, mode: 'insensitive' } } } },
            ],
        }
        : {}),
});

const normalizeNullableString = (value) => {
    if (value === undefined || value === null) return null;

    const trimmed = String(value).trim();
    return trimmed || null;
};

const splitFullName = (fullName) => {
    const normalized = String(fullName || '').trim().replace(/\s+/g, ' ');
    const [firstName, ...rest] = normalized.split(' ');

    return {
        firstName: firstName || '',
        lastName: rest.length ? rest.join(' ') : null,
    };
};

const getEmployeeUserInclude = () => ({
    employeeProfile: {
        include: {
            permissions: {
                include: {
                    permissionGroup: true,
                },
            },
        },
    },
});

const buildAdminAuditLogResponse = (log, actor) => ({
    id: log.id,
    adminId: log.adminId,
    actor: actor || null,
    module: log.module,
    action: log.action,
    status: log.status ?? "SUCCESS",
    description: log.description ?? null,
    ipAddress: log.ipAddress ?? null,
    entityId: log.entityId,
    oldValue: log.oldValue ?? null,
    newValue: log.newValue ?? null,
    createdAt: log.createdAt,
});

const parsePagination = (query = {}) => {
    const page = Math.max(Number.parseInt(query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 20, 1), 100);

    return { page, limit, skip: (page - 1) * limit };
};

const ensurePermissionCatalog = async () => {
    const catalog = [];

    for (const moduleName of rbacModulesList) {
        for (const actionName of rbacActions) {
            catalog.push({
                permissionId: `${moduleName}.${actionName}`,
                name: `${moduleName}.${actionName}`,
            });
        }
    }

    return catalog;
};

export const listPermissionCatalog = async (req, res) => {
    try {
        await writeAdminAuditLog(prisma, {
            adminUser: req.userId || req.user,
            module: rbacModules.PERMISSIONS || 'RBAC',
            action: 'LIST_PERMISSION_CATALOG',
            newValue: req.query || {},
            description: 'Listed RBAC system permission catalog'
        });

        const [catalog, dbPermissions] = await Promise.all([
            ensurePermissionCatalog(),
            prisma.permission.findMany({
                select: { name: true },
            }),
        ]);

        const dbPermissionNames = new Set(dbPermissions.map((p) => p.name));
        const isSeeded = catalog.every((permission) => dbPermissionNames.has(permission.name));

        return success(res, 'Permission catalog fetched successfully', {
            modules: rbacModulesList,
            actions: rbacActions,
            isSeeded,
        });
    } catch (error) {
        return unknownError(res, error);
    }
};

export const seedPermissionCatalog = async (req, res) => {
    try {
        const catalog = await ensurePermissionCatalog();
        const catalogNames = catalog.map((p) => p.name);

        await prisma.$transaction([
            prisma.permission.deleteMany({
                where: {
                    name: { notIn: catalogNames },
                },
            }),
            ...catalog.map((permission) =>
                prisma.permission.upsert({
                    where: { name: permission.name },
                    update: {},
                    create: permission,
                }),
            ),
        ]);

        // Seed dummy device tokens for testing if query param is set
        let seededTokensCount = 0;
        let dbDiagnostics = {};
        if (req.query.seedTokens === 'true') {
            const roles = ["ADMIN", "STAFF", "SUPER_ADMIN", "MERCHANT_OWNER", "MERCHANT_ADMIN", "MERCHANT_STAFF"];
            
            // Diagnostics
            const totalUsers = await prisma.user.count();
            const activeUsers = await prisma.user.count({ where: { isDeleted: false } });
            const rolesCount = await Promise.all(
                roles.map(async (role) => ({
                    role,
                    count: await prisma.user.count({ where: { userRole: role } }),
                }))
            );
            
            dbDiagnostics = {
                totalUsersInDb: totalUsers,
                activeUsersInDb: activeUsers,
                rolesBreakdown: rolesCount,
            };

            const users = await prisma.user.findMany({
                where: {
                    userRole: { in: roles },
                    isDeleted: false,
                }
            });

            await Promise.all(
                users.map((user) =>
                    prisma.user.update({
                        where: { uid: user.uid },
                        data: {
                            deviceToken: `dummy_token_${user.uid.substring(0, 8)}_${Math.floor(Math.random() * 10000)}`,
                        },
                    })
                )
            );
            seededTokensCount = users.length;
        }

        // Auto-seed Billings invoices if none exist
        const invoiceCount = await prisma.saaSInvoice.count();
        let seededBillingsCount = 0;
        if (invoiceCount === 0) {
            // 1. Ensure SaaS plans exist
            let plans = await prisma.saaSPlan.findMany();
            if (plans.length === 0) {
                const basicPlan = await prisma.saaSPlan.create({
                    data: {
                        name: "Basic",
                        slug: "basic",
                        price: 499.00,
                        durationInDays: 30,
                        description: "Basic plan for small merchants",
                        status: "ACTIVE",
                        services: ["LOCAL_RIDE"],
                    }
                });
                const proPlan = await prisma.saaSPlan.create({
                    data: {
                        name: "Pro",
                        slug: "pro",
                        price: 999.00,
                        durationInDays: 30,
                        description: "Pro plan for growing fleet",
                        status: "ACTIVE",
                        services: ["LOCAL_RIDE", "RENTAL"],
                    }
                });
                const enterprisePlan = await prisma.saaSPlan.create({
                    data: {
                        name: "Enterprise",
                        slug: "enterprise",
                        price: 2499.00,
                        durationInDays: 365,
                        description: "Enterprise plan for large scale",
                        status: "ACTIVE",
                        services: ["LOCAL_RIDE", "RENTAL", "OUTSTATION"],
                    }
                });
                plans = [basicPlan, proPlan, enterprisePlan];
            }

            // 2. Ensure merchants exist
            let merchants = await prisma.merchant.findMany();
            if (merchants.length === 0) {
                const merchantNames = [
                    { name: "ABC Cabs", code: "ABC", email: "abc@cabs.com" },
                    { name: "XYZ Transport", code: "XYZ", email: "xyz@transport.com" },
                    { name: "Quick Rides", code: "QR", email: "quick@rides.com" }
                ];
                merchants = await Promise.all(
                    merchantNames.map((m) =>
                        prisma.merchant.create({
                            data: {
                                name: m.name,
                                code: m.code,
                                email: m.email,
                                phoneNo: `+91987654321${Math.floor(Math.random() * 10)}`,
                                status: "ACTIVE",
                            }
                        })
                    )
                );
            }



            // 3. Create 10 fake invoices
            const statuses = ["PAID", "PENDING", "FAILED", "PAID", "PAID", "PENDING", "PAID", "FAILED", "PAID", "PAID"];
            const methods = ["CREDIT_CARD", "BANK_TRANSFER", "PAYPAL", "WALLET", "CREDIT_CARD", "PAYPAL", "CREDIT_CARD", "BANK_TRANSFER", "PAYPAL", "CREDIT_CARD"];
            
            for (let i = 0; i < 10; i++) {
                const merchant = merchants[i % merchants.length];
                const plan = plans[i % plans.length];
                const amount = plan.price;
                
                const billingDate = new Date();
                billingDate.setDate(billingDate.getDate() - (i * 3)); // offset dates back in time

                await prisma.saaSInvoice.create({
                    data: {
                        invoiceNumber: `INV-00123${i}`,
                        merchantId: merchant.merchantId,
                        planId: plan.id,
                        amount,
                        paymentMethod: methods[i],
                        status: statuses[i],
                        billingDate,
                        paidAt: statuses[i] === "PAID" ? billingDate : null,
                    }
                });
            }
            seededBillingsCount = 10;
        }

        // 2.5 Seed Merchant Owners, Wallets, and Transaction history (15-20 records per merchant)
        // This runs regardless of whether invoices are already seeded or not.
        let seededWalletsCount = 0;
        let seededWalletTransactionsCount = 0;
        const allMerchants = await prisma.merchant.findMany();
        for (const merchant of allMerchants) {
            const merchantCode = merchant.code ? String(merchant.code).toLowerCase() : `m${merchant.merchantId.substring(0, 4)}`;
            const ownerEmail = `owner@${merchantCode}cabs.com`;
            let owner = await prisma.user.findFirst({
                where: { merchantId: merchant.merchantId, userRole: "MERCHANT_OWNER" }
            });

            if (!owner) {
                owner = await prisma.user.create({
                    data: {
                        uid: `owner-${merchantCode}-uid-${Math.floor(100 + Math.random() * 900)}`,
                        displayId: `OWNER-${merchantCode.toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`,
                        fullName: `${merchant.name} Owner`,
                        email: ownerEmail,
                        phoneNo: `+91998877${Math.floor(1000 + Math.random() * 9000)}`,
                        countryCode: DEFAULT_COUNTRY_CODE,
                        provider: "EMAIL",
                        password: "hashed_password_dummy",
                        userRole: "MERCHANT_OWNER",
                        merchantId: merchant.merchantId,
                        isEmailVerified: true,
                        isPhoneVerified: true
                    }
                });
            }

            let wallet = await prisma.wallet.findUnique({
                where: { userId: owner.uid }
            });

            if (!wallet) {
                wallet = await prisma.wallet.create({
                    data: {
                        userId: owner.uid,
                        balance: 1250.50
                    }
                });
                seededWalletsCount++;
            }

            const txCount = await prisma.walletTransaction.count({
                where: { walletId: wallet.id }
            });

            if (txCount < 15) {
                const descriptions = [
                    { desc: "Google Maps API Quota Deducted", type: "DEBIT", amount: 2.50 },
                    { desc: "SMS Service Quota Deducted", type: "DEBIT", amount: 0.05 },
                    { desc: "Monthly SaaS Subscription Fee", type: "DEBIT", amount: 499.00 },
                    { desc: "Admin manual recharge", type: "CREDIT", amount: 1000.00 },
                    { desc: "Google Maps API Quota Deducted", type: "DEBIT", amount: 5.00 },
                    { desc: "SMS Service Quota Deducted", type: "DEBIT", amount: 0.10 },
                    { desc: "Admin manual recharge", type: "CREDIT", amount: 500.00 },
                    { desc: "Google Maps API Quota Deducted", type: "DEBIT", amount: 2.50 },
                    { desc: "SMS Service Quota Deducted", type: "DEBIT", amount: 0.05 },
                    { desc: "Promo Code Credit Reward", type: "CREDIT", amount: 25.00 },
                    { desc: "Google Maps API Quota Deducted", type: "DEBIT", amount: 10.00 },
                    { desc: "SMS Service Quota Deducted", type: "DEBIT", amount: 0.20 },
                    { desc: "Monthly SaaS Subscription Fee", type: "DEBIT", amount: 499.00 },
                    { desc: "Admin manual recharge", type: "CREDIT", amount: 2000.00 },
                    { desc: "Google Maps API Quota Deducted", type: "DEBIT", amount: 2.50 },
                    { desc: "SMS Service Quota Deducted", type: "DEBIT", amount: 0.05 },
                    { desc: "Admin manual recharge", type: "CREDIT", amount: 1500.00 },
                    { desc: "Google Maps API Quota Deducted", type: "DEBIT", amount: 2.50 }
                ];

                for (let i = 0; i < descriptions.length; i++) {
                    const item = descriptions[i];
                    const date = new Date();
                    date.setDate(date.getDate() - i);
                    await prisma.walletTransaction.create({
                        data: {
                            walletId: wallet.id,
                            amount: item.amount,
                            type: item.type,
                            status: "COMPLETED",
                            description: item.desc,
                            referenceType: "MANUAL",
                            createdAt: date
                        }
                    });
                    seededWalletTransactionsCount++;
                }
            }
        }

        // 2.7 Seed dynamic Bookings for the last 7 days to test the Dashboard
        let seededBookingsCount = 0;
        if (allMerchants.length > 0) {
            // Find or create a VehicleCategory (referenced by Bookings)
            let vehicleCategory = await prisma.vehicleCategory.findFirst({
                where: { isActive: true }
            });
            if (!vehicleCategory) {
                vehicleCategory = await prisma.vehicleCategory.create({
                    data: {
                        name: "Standard Sedan",
                        superType: "CAR",
                        isActive: true
                    }
                });
            }

            const sevenDaysAgo = new Date();
            sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
            const bookingCount = await prisma.booking.count({
                where: {
                    createdAt: { gte: sevenDaysAgo }
                }
            });

            if (bookingCount === 0) {
                const bookingFares = [150.00, 220.50, 85.00, 310.00, 180.00];
                for (let i = 0; i < bookingFares.length; i++) {
                    const date = new Date();
                    date.setDate(date.getDate() - i); // 0 to 4 days ago
                    
                    const merchant = allMerchants[i % allMerchants.length];
                    const bookingId = `bkid-test-${merchant.merchantId.substring(0, 4)}-${Math.floor(1000 + Math.random() * 9000)}-${i}`;
                    
                    await prisma.booking.create({
                        data: {
                            bookingId,
                            displayId: `BK-${Math.floor(100000 + Math.random() * 900000)}`,
                            status: "COMPLETED",
                            bookingType: "NORMAL",
                            vehicleCategoryId: vehicleCategory.id,
                            merchantId: merchant.merchantId,
                            pickupLat: 26.2389,
                            pickupLong: 73.0243,
                            fare: bookingFares[i],
                            finalFare: bookingFares[i],
                            createdAt: date
                        }
                    });
                    seededBookingsCount++;
                }
            }

            const categoryMasterCount = await prisma.vehicleCategoryMaster.count({
                where: {
                    createdAt: { gte: sevenDaysAgo }
                }
            });
            if (categoryMasterCount === 0) {
                await prisma.vehicleCategoryMaster.create({
                    data: {
                        name: `Standard Sedan Master ${Math.floor(100 + Math.random() * 900)}`,
                        vehicleType: "FOUR_WHEELER",
                        isActive: true,
                        createdAt: new Date()
                    }
                });
            }
        }

        await writeAdminAuditLog(prisma, {
            adminUser: req.user,
            module: rbacModules.PERMISSIONS,
            action: 'SEED_PERMISSION_CATALOG',
            entityId: 'permission-catalog',
            oldValue: null,
            newValue: {
                totalPermissions: catalog.length,
                seededTokensCount,
                seededBillingsCount,
                seededWalletsCount,
                seededWalletTransactionsCount,
                seededBookingsCount,
                dbDiagnostics,
            },
        });

        return created(res, 'Permission catalog seeded successfully', {
            count: catalog.length,
            seededTokensCount,
            seededBillingsCount,
            seededWalletsCount,
            seededWalletTransactionsCount,
            seededBookingsCount,
            diagnostics: dbDiagnostics,
        });
    } catch (error) {
        return unknownError(res, error);
    }
};

export const listPermissionGroups = async (req, res) => {
    try {
        await writeAdminAuditLog(prisma, {
            adminUser: req.userId || req.user,
            module: rbacModules.ROLES || 'RBAC',
            action: 'LIST_ROLES',
            newValue: req.query || {},
            description: 'Listed roles and permission groups'
        });

        const { page, limit, skip } = parsePagination(req.query);
        const search = String(req.query.search || '').trim();
        const where = {
            groupName: {
                not: 'SUPER_ADMIN'
            }
        };

        if (search) {
            where.groupName.contains = search;
            where.groupName.mode = 'insensitive';
        }

        const [totalRows, groups] = await Promise.all([
            prisma.permissionGroup.count({ where }),
            prisma.permissionGroup.findMany({
                where,
                include: {
                    employees: {
                        select: {
                            employeeId: true,
                        },
                    },
                },
                skip,
                take: limit,
                orderBy: { groupName: 'asc' },
            }),
        ]);

        const rows = groups.map((group) => ({
            ...buildRoleResponse(group, group.employees.length),
        }));

        return success(res, 'Roles fetched successfully', {
            rows,
            summary: {
                totalRows,
                page,
                limit,
                totalPages: Math.max(Math.ceil(totalRows / limit), 1),
                superAdminRolePresent: rows.some((role) => role.groupName === 'SUPER_ADMIN'),
            },
        });
    } catch (error) {
        return unknownError(res, error);
    }
};

export const createPermissionGroup = async (req, res) => {
    try {
        const payload = permissionGroupSchema.parse(req.body);
        const groupName = normalizeGroupName(payload.groupName);
        const normalizedConfig = normalizeConfig(payload);

        const existing = await prisma.permissionGroup.findUnique({
            where: { groupName },
        });

        if (existing) {
            return conflict(res, 'Role already exists');
        }

            const group = await prisma.permissionGroup.create({
        data: {
                permissionGroupId: crypto.randomUUID(),
                groupName,
                config: normalizedConfig,
            },
        });

        await writeAdminAuditLog(prisma, {
            adminUser: req.user,
            module: rbacModules.ROLES,
            action: 'CREATE_ROLE',
            entityId: group.permissionGroupId,
            oldValue: null,
            newValue: buildRoleResponse(group, 0),
        });

        return created(res, 'Role created successfully', {
            item: buildRoleResponse(group, 0),
        });
    } catch (error) {
        if (error instanceof z.ZodError) {
            return badRequest(res, 'Validation failed', error.issues);
        }

        return unknownError(res, error);
    }
};

export const getPermissionGroupById = async (req, res) => {
    try {
        const { id } = req.params;

        await writeAdminAuditLog(prisma, {
            adminUser: req.userId || req.user,
            module: rbacModules.ROLES || 'RBAC',
            action: 'VIEW_ROLE_DETAILS',
            entityId: id,
            description: `Viewed details of role: ${id}`
        });

        const group = await prisma.permissionGroup.findUnique({
            where: { permissionGroupId: id },
            include: {
                employees: {
                    select: {
                        employeeId: true,
                    },
                },
            },
        });

        if (!group) {
            return notFound(res, 'Role not found');
        }

        return success(res, 'Role fetched successfully', {
            item: buildRoleResponse(group, group.employees.length),
        });
    } catch (error) {
        return unknownError(res, error);
    }
};

export const updatePermissionGroup = async (req, res) => {
    try {
        const { id } = req.params;
        const payload = permissionGroupSchema.parse(req.body);
        const groupName = normalizeGroupName(payload.groupName);
        const normalizedConfig = normalizeConfig(payload);

        const existing = await prisma.permissionGroup.findUnique({
            where: { permissionGroupId: id },
            include: {
                employees: {
                    select: {
                        employeeId: true,
                    },
                },
            },
        });

        if (!existing) {
            return notFound(res, 'Role not found');
        }

        if (normalizeGroupName(existing.groupName) === 'SUPER_ADMIN' && groupName !== 'SUPER_ADMIN') {
            return badRequest(res, 'SUPER_ADMIN role cannot be renamed');
        }

        const duplicate = await prisma.permissionGroup.findFirst({
            where: {
                groupName,
                NOT: { permissionGroupId: id },
            },
        });

        if (duplicate) {
            return conflict(res, 'Role already exists');
        }

        const updated = await prisma.permissionGroup.update({
            where: { permissionGroupId: id },
            data: {
                groupName,
                config: normalizedConfig,
            },
        });

        await writeAdminAuditLog(prisma, {
            adminUser: req.user,
            module: rbacModules.ROLES,
            action: 'UPDATE_ROLE',
            entityId: updated.permissionGroupId,
            oldValue: buildRoleResponse(existing, existing.employees?.length || 0),
            newValue: buildRoleResponse(updated, existing.employees?.length || 0),
        });

        return success(res, 'Role updated successfully', {
            item: buildRoleResponse(updated, 0),
        });
    } catch (error) {
        if (error instanceof z.ZodError) {
            return badRequest(res, 'Validation failed', error.issues);
        }

        return unknownError(res, error);
    }
};

export const deletePermissionGroup = async (req, res) => {
    try {
        const { id } = req.params;

        const existing = await prisma.permissionGroup.findUnique({
            where: { permissionGroupId: id },
            include: { employees: true },
        });

        if (!existing) {
            return notFound(res, 'Role not found');
        }

        if (existing.groupName === 'SUPER_ADMIN') {
            return badRequest(res, 'SUPER_ADMIN role cannot be deleted');
        }

        if (existing.employees.length > 0) {
            return conflict(res, 'Role is assigned to employees and cannot be deleted');
        }

        await prisma.permissionGroup.delete({
            where: { permissionGroupId: id },
        });

        await writeAdminAuditLog(prisma, {
            adminUser: req.user,
            module: rbacModules.ROLES,
            action: 'DELETE_ROLE',
            entityId: existing.permissionGroupId,
            oldValue: buildRoleResponse(existing, existing.employees.length),
            newValue: null,
        });

        return success(res, 'Role deleted successfully', null);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const listAdminUsers = async (req, res) => {
    try {
        await writeAdminAuditLog(prisma, {
            adminUser: req.userId || req.user,
            module: rbacModules.ROLES || 'RBAC',
            action: 'LIST_ADMIN_USERS',
            newValue: req.query || {},
            description: 'Listed platform admin staff'
        });

        const { page, limit, skip } = parsePagination(req.query);
        const search = String(req.query.search || '').trim();
        const where = buildEmployeeListWhere(search);
        const [totalRows, users] = await Promise.all([
            prisma.user.count({ where }),
            prisma.user.findMany({
                where,
                include: getEmployeeUserInclude(),
                skip,
                take: limit,
                orderBy: { createdAt: 'desc' },
            }),
        ]);

        const data = users.map((user) => buildUserAccessResponse(user));

        return success(res, 'Admin users fetched successfully', {
            rows: data,
            summary: {
                totalRows,
                page,
                limit,
                totalPages: Math.max(Math.ceil(totalRows / limit), 1),
                superAdminUsers: data.filter((user) => user.isSuperAdmin).length,
            },
        });
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getAdminUserById = async (req, res) => {
    try {
        const { id } = req.params;

        await writeAdminAuditLog(prisma, {
            adminUser: req.userId || req.user,
            module: rbacModules.ROLES || 'RBAC',
            action: 'VIEW_ADMIN_USER_DETAILS',
            entityId: id,
            description: `Viewed profile details of admin employee: ${id}`
        });

        const user = await prisma.user.findUnique({
            where: { uid: id },
            include: getEmployeeUserInclude(),
        });

        if (!user || !employeeRoles.includes(user.userRole) || !user.employeeProfile) {
            return notFound(res, 'Admin user not found');
        }

        return success(res, 'Admin user fetched successfully', {
            item: buildUserAccessResponse(user),
        });
    } catch (error) {
        return unknownError(res, error);
    }
};

export const createAdminUser = async (req, res) => {
    try {
        const payload = employeeCreateSchema.parse(req.body);
        const normalizedEmail = normalizeNullableString(payload.email);
        const rawCountryCode = normalizeNullableString(payload.countryCode);
        const phoneValidation = normalizePhoneWithCountryCode(
            payload.phoneNo,
            rawCountryCode || DEFAULT_COUNTRY_CODE,
            DEFAULT_COUNTRY_CODE
        );
        if (!phoneValidation.ok) {
            return badRequest(res, phoneValidation.message);
        }

        const normalizedPhoneNo = phoneValidation.phoneNo;
        const normalizedCountryCode = phoneValidation.countryCode;
        const phoneCandidates = buildPhoneLookupCandidates(payload.phoneNo, normalizedCountryCode, DEFAULT_COUNTRY_CODE);
        const normalizedFullName = payload.fullName.trim().replace(/\s+/g, ' ');

        const [existingPhoneUser, existingEmailUser, validGroups] = await Promise.all([
            prisma.user.findFirst({
                where: { phoneNo: { in: phoneCandidates }, isDeleted: false },
                select: { uid: true },
            }),
            normalizedEmail
                ? prisma.user.findFirst({
                    where: { email: normalizedEmail, isDeleted: false },
                    select: { uid: true },
                })
                : Promise.resolve(null),
            payload.permissionGroupIds.length
                ? prisma.permissionGroup.findMany({
                    where: {
                        permissionGroupId: { in: payload.permissionGroupIds },
                    },
                    select: {
                        permissionGroupId: true,
                        groupName: true,
                    },
                })
                : Promise.resolve([]),
        ]);

        if (existingPhoneUser) {
            return conflict(res, 'Phone number already exists');
        }

        if (existingEmailUser) {
            return conflict(res, 'Email already exists');
        }

        if (validGroups.length !== payload.permissionGroupIds.length) {
            return badRequest(res, 'One or more role ids are invalid');
        }

        const { firstName, lastName } = splitFullName(normalizedFullName);
        let hashedPassword = null;
        let provider = 'MOBILE';

        // Auto-generate password if not provided
        const plainPassword = normalizedEmail
            ? (payload.password || generateRandomPassword())
            : payload.password || null;

        if (plainPassword) {
            hashedPassword = await bcrypt.hash(plainPassword, 10);
            provider = 'EMAIL';
        }

        const createdUser = await prisma.$transaction(async (tx) => {
            const user = await tx.user.create({
                data: {
                    uid: crypto.randomUUID(),
                    displayId: `ADM-${Date.now().toString().slice(-6)}${Math.floor(100 + Math.random() * 900)}`,
                    fullName: normalizedFullName,
                    phoneNo: normalizedPhoneNo,
                    email: normalizedEmail,
                    countryCode: normalizedCountryCode,
                    password: hashedPassword,
                    provider: provider,
                    userRole: payload.role,
                    isSuperAdmin: payload.isSuperAdmin,
                    employeeProfile: {
                        create: {
                            firstName,
                            lastName,
                            dateOfBirth: payload.dateOfBirth,
                            gender: payload.gender,
                            status: payload.status,
                            designation: payload.designation.trim(),
                            verified: true,
                            onboardingStatus: true,
                        },
                    },
                },
                include: getEmployeeUserInclude(),
            });

            if (payload.permissionGroupIds.length > 0) {
                await tx.employeePermission.createMany({
                    data: payload.permissionGroupIds.map((permissionGroupId) => ({
                        employeeId: user.uid,
                        permissionGroupId,
                    })),
                    skipDuplicates: true,
                });
            }

            return tx.user.findUnique({
                where: { uid: user.uid },
                include: getEmployeeUserInclude(),
            });
        });

        await writeAdminAuditLog(prisma, {
            adminUser: req.user,
            module: rbacModules.ROLES,
            action: 'CREATE_EMPLOYEE',
            entityId: createdUser.uid,
            oldValue: null,
            newValue: buildUserAccessResponse(createdUser),
        });

        // Send staff welcome email if email is available
        if (normalizedEmail) {
            const permissionGroupNames = validGroups.map((g) => g.groupName).filter(Boolean);
            sendStaffWelcomeEmail({
                to: normalizedEmail,
                fullName: normalizedFullName,
                email: normalizedEmail,
                password: plainPassword,
                role: payload.role,
                designation: payload.designation.trim(),
                permissionGroupNames,
            }).catch((err) => console.error('sendStaffWelcomeEmail (admin) error:', err));
        }

        return created(res, 'Admin user created successfully', {
            item: buildUserAccessResponse(createdUser),
        });
    } catch (error) {
        if (error instanceof z.ZodError) {
            return badRequest(res, 'Validation failed', error.issues);
        }

        return unknownError(res, error);
    }
};

export const updateAdminUser = async (req, res) => {
    try {
        const { id } = req.params;
        const payload = employeeUpdateSchema.parse(req.body);

        const existingUser = await prisma.user.findUnique({
            where: { uid: id },
            include: getEmployeeUserInclude(),
        });

        if (!existingUser) {
            return notFound(res, 'User not found');
        }

        const userData = {};
        const profileData = {};

        if (payload.fullName !== undefined) {
            const normalizedFullName = payload.fullName.trim().replace(/\s+/g, ' ');
            userData.fullName = normalizedFullName;
            const { firstName, lastName } = splitFullName(normalizedFullName);
            profileData.firstName = firstName;
            profileData.lastName = lastName;
        }

        if (payload.email !== undefined) {
            const normalizedEmail = normalizeNullableString(payload.email);
            if (normalizedEmail && normalizedEmail !== existingUser.email) {
                const duplicateEmail = await prisma.user.findFirst({
                    where: { email: normalizedEmail, isDeleted: false, NOT: { uid: existingUser.uid } },
                    select: { uid: true },
                });
                if (duplicateEmail) {
                    return conflict(res, 'Email already exists');
                }
            }
            userData.email = normalizedEmail;
        }

        if (payload.countryCode !== undefined) {
            userData.countryCode = normalizeDialCode(payload.countryCode, DEFAULT_COUNTRY_CODE);
        }

        if (payload.phoneNo !== undefined) {
            const targetDialCode = userData.countryCode || existingUser.countryCode || DEFAULT_COUNTRY_CODE;
            const phoneValidation = normalizePhoneWithCountryCode(payload.phoneNo, targetDialCode, DEFAULT_COUNTRY_CODE);
            if (!phoneValidation.ok) {
                return badRequest(res, phoneValidation.message);
            }
            const normalizedPhoneNo = phoneValidation.phoneNo;
            if (normalizedPhoneNo !== existingUser.phoneNo) {
                const duplicatePhone = await prisma.user.findFirst({
                    where: {
                        phoneNo: { in: buildPhoneLookupCandidates(payload.phoneNo, phoneValidation.countryCode, DEFAULT_COUNTRY_CODE) },
                        isDeleted: false,
                        NOT: { uid: existingUser.uid },
                    },
                    select: { uid: true },
                });
                if (duplicatePhone) {
                    return conflict(res, 'Phone number already exists');
                }
            }
            userData.phoneNo = normalizedPhoneNo;
            if (userData.countryCode === undefined) {
                userData.countryCode = phoneValidation.countryCode;
            }
        }

        if (payload.password !== undefined) {
            userData.password = await bcrypt.hash(payload.password, 10);
            userData.provider = 'EMAIL';
        }

        if (payload.role !== undefined) {
            userData.userRole = payload.role;
        }

        if (payload.isSuperAdmin !== undefined) {
            userData.isSuperAdmin = payload.isSuperAdmin;
        }

        if (payload.designation !== undefined) {
            profileData.designation = payload.designation.trim();
        }

        if (payload.gender !== undefined) {
            profileData.gender = payload.gender;
        }

        if (payload.dateOfBirth !== undefined) {
            profileData.dateOfBirth = payload.dateOfBirth;
        }

        if (payload.status !== undefined) {
            profileData.status = payload.status;
        }

        if (payload.permissionGroupIds !== undefined) {
            const validGroups = await prisma.permissionGroup.findMany({
                where: {
                    permissionGroupId: { in: payload.permissionGroupIds },
                },
                select: {
                    permissionGroupId: true,
                },
            });
            if (validGroups.length !== payload.permissionGroupIds.length) {
                return badRequest(res, 'One or more role ids are invalid');
            }
        }

        const updatedUser = await prisma.$transaction(async (tx) => {
            const user = await tx.user.update({
                where: { uid: id },
                data: {
                    ...userData,
                    employeeProfile: Object.keys(profileData).length > 0 ? {
                        update: profileData
                    } : undefined,
                },
                include: getEmployeeUserInclude(),
            });

            if (payload.permissionGroupIds !== undefined) {
                await tx.employeePermission.deleteMany({
                    where: { employeeId: user.employeeProfile.eid },
                });

                if (payload.permissionGroupIds.length > 0) {
                    await tx.employeePermission.createMany({
                        data: payload.permissionGroupIds.map((permissionGroupId) => ({
                            employeeId: user.employeeProfile.eid,
                            permissionGroupId,
                        })),
                        skipDuplicates: true,
                    });
                }
            }

            return tx.user.findUnique({
                where: { uid: id },
                include: getEmployeeUserInclude(),
            });
        });

        await writeAdminAuditLog(prisma, {
            adminUser: req.user,
            module: rbacModules.ROLES,
            action: 'UPDATE_EMPLOYEE',
            entityId: id,
            oldValue: buildUserAccessResponse(existingUser),
            newValue: buildUserAccessResponse(updatedUser),
        });

        return success(res, 'Admin user updated successfully', {
            item: buildUserAccessResponse(updatedUser),
        });
    } catch (error) {
        if (error instanceof z.ZodError) {
            return badRequest(res, 'Validation failed', error.issues);
        }

        return unknownError(res, error);
    }
};

const updateEmployeeStatus = async (req, res, nextStatus) => {
    try {
        const { id } = req.params;
        const existingUser = await prisma.user.findUnique({
            where: { uid: id },
            include: getEmployeeUserInclude(),
        });

        if (!existingUser) {
            return notFound(res, 'User not found');
        }

        if (existingUser.isSuperAdmin || existingUser.userRole === 'SUPER_ADMIN') {
            return badRequest(res, 'Super Admin accounts cannot be deactivated or status modified');
        }

        if (!employeeRoles.includes(existingUser.userRole) || !existingUser.employeeProfile) {
            return badRequest(res, 'Employee profile not found for this user');
        }

        if (existingUser.employeeProfile.status === nextStatus) {
            return badRequest(
                res,
                nextStatus === 'ACTIVE' ? 'Employee account is already active' : 'Employee account is already inactive',
                null,
            );
        }

        const updatedUser = await prisma.user.update({
            where: { uid: id },
            data: {
                employeeProfile: {
                    update: {
                        status: nextStatus,
                    },
                },
            },
            include: getEmployeeUserInclude(),
        });

        await writeAdminAuditLog(prisma, {
            adminUser: req.user,
            module: rbacModules.ROLES,
            action: nextStatus === 'ACTIVE' ? 'ACTIVATE_EMPLOYEE' : 'DEACTIVATE_EMPLOYEE',
            entityId: updatedUser.uid,
            oldValue: { status: existingUser.employeeProfile.status },
            newValue: { status: updatedUser.employeeProfile?.status || null },
        });

        return success(res, `Employee account ${nextStatus === 'ACTIVE' ? 'activated' : 'deactivated'} successfully`, {
            item: buildUserAccessResponse(updatedUser),
        });
    } catch (error) {
        return unknownError(res, error);
    }
};

export const activateAdminUser = async (req, res) => updateEmployeeStatus(req, res, 'ACTIVE');

export const deactivateAdminUser = async (req, res) => updateEmployeeStatus(req, res, 'INACTIVE');

export const getUserAccessGroups = async (req, res) => {
    try {
        const { id } = req.params;

        await writeAdminAuditLog(prisma, {
            adminUser: req.userId || req.user,
            module: rbacModules.ROLES || 'RBAC',
            action: 'VIEW_USER_ACCESS_GROUPS',
            entityId: id,
            description: `Viewed role access groups for user: ${id}`
        });

        const user = await prisma.user.findUnique({
            where: { uid: id },
            include: getEmployeeUserInclude(),
        });

        if (!user) {
            return notFound(res, 'User not found');
        }

        return success(res, 'User access groups fetched successfully', {
            item: buildUserAccessResponse(user),
        });
    } catch (error) {
        return unknownError(res, error);
    }
};

export const replaceUserAccessGroups = async (req, res) => {
    try {
        const { id } = req.params;
        const payload = permissionGroupIdsSchema.parse(req.body);

        const user = await prisma.user.findUnique({
            where: { uid: id },
            include: {
                employeeProfile: {
                    include: {
                        permissions: true,
                    },
                },
            },
        });

        if (!user) {
            return notFound(res, 'User not found');
        }

        if (!user.employeeProfile) {
            return badRequest(res, 'Employee profile not found for this user');
        }

        const existingGroups = user.employeeProfile.permissions.map((permissionItem) => permissionItem.permissionGroupId);

        const validGroups = await prisma.permissionGroup.findMany({
            where: {
                permissionGroupId: { in: payload.permissionGroupIds },
            },
            select: {
                permissionGroupId: true,
                groupName: true,
            },
        });

        if (validGroups.length !== payload.permissionGroupIds.length) {
            return badRequest(res, 'One or more role ids are invalid');
        }

        await prisma.$transaction(async (tx) => {
            await tx.employeePermission.deleteMany({
                where: { employeeId: user.employeeProfile.eid },
            });

            if (payload.permissionGroupIds.length > 0) {
                await tx.employeePermission.createMany({
                    data: payload.permissionGroupIds.map((permissionGroupId) => ({
                        employeeId: user.employeeProfile.eid,
                        permissionGroupId,
                    })),
                    skipDuplicates: true,
                });
            }
        });

        await writeAdminAuditLog(prisma, {
            adminUser: req.user,
            module: rbacModules.ROLES,
            action: 'ASSIGN_USER_GROUPS',
            entityId: user.uid,
            oldValue: { permissionGroupIds: existingGroups },
            newValue: { permissionGroupIds: payload.permissionGroupIds },
        });

        const refreshedUser = await prisma.user.findUnique({
            where: { uid: id },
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

        return success(res, 'User access groups updated successfully', {
            item: buildUserAccessResponse(refreshedUser),
        });
    } catch (error) {
        if (error instanceof z.ZodError) {
            return badRequest(res, 'Validation failed', error.issues);
        }

        return unknownError(res, error);
    }
};

export const getUserEffectivePermissions = async (req, res) => {
    try {
        const { id } = req.params;

        await writeAdminAuditLog(prisma, {
            adminUser: req.userId || req.user,
            module: rbacModules.ROLES || 'RBAC',
            action: 'VIEW_USER_EFFECTIVE_PERMISSIONS',
            entityId: id,
            description: `Viewed resolved effective permissions for user: ${id}`
        });

        const user = await prisma.user.findUnique({
            where: { uid: id },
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

        if (!user) {
            return notFound(res, 'User not found');
        }

        return success(res, 'User effective permissions fetched successfully', {
            item: buildUserAccessResponse(user),
            permissionMatrix: buildPermissionMatrix(),
        });
    } catch (error) {
        return unknownError(res, error);
    }
};

export const clearAdminAuditLogs = async (req, res) => {
    try {
        await prisma.adminAuditLog.deleteMany({});

        await writeAdminAuditLog(prisma, {
            adminUser: req.userId || req.user,
            module: rbacModules.AUDIT || 'AUDIT_LOG',
            action: 'CLEAR_AUDIT_LOGS',
            description: 'Cleared all administrative audit logs',
        });

        return success(res, 'All audit logs cleared successfully', null);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const listAdminAuditLogs = async (req, res) => {
    try {
        await writeAdminAuditLog(prisma, {
            adminUser: req.userId || req.user,
            module: rbacModules.AUDIT || 'AUDIT_LOG',
            action: 'VIEW_AUDIT_LOGS',
            newValue: req.query || {},
            description: 'Viewed administrative audit log history'
        });

        const { page, limit, skip } = parsePagination(req.query);
        let where = buildAdminAuditLogFilters(req.query);

        if (req.query.search) {
            const searchStr = String(req.query.search).trim();
            const matchingUsers = await prisma.user.findMany({
                where: {
                    OR: [
                        { fullName: { contains: searchStr, mode: 'insensitive' } },
                        { email: { contains: searchStr, mode: 'insensitive' } }
                    ]
                },
                select: { uid: true }
            });

            if (matchingUsers.length > 0) {
                const userIds = matchingUsers.map(u => u.uid);
                where.OR = [
                    ...(where.OR || []),
                    { adminId: { in: userIds } }
                ];
            }
        }

        const [totalRows, logs] = await Promise.all([
            prisma.adminAuditLog.count({ where }),
            prisma.adminAuditLog.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit,
            }),
        ]);

        const actorIds = [...new Set(logs.map((log) => log.adminId).filter(Boolean))];
        const actors = actorIds.length
            ? await prisma.user.findMany({
                where: { uid: { in: actorIds } },
                select: {
                    uid: true,
                    displayId: true,
                    fullName: true,
                    email: true,
                    phoneNo: true,
                    userRole: true,
                    isSuperAdmin: true,
                },
            })
            : [];

        const actorMap = buildAdminAuditActorMap(actors);
        const rows = logs.map((log) => buildAdminAuditLogResponse(log, actorMap[log.adminId]));

        return success(res, 'Audit logs fetched successfully', {
            rows,
            summary: {
                totalRows,
                page,
                limit,
                totalPages: Math.max(Math.ceil(totalRows / limit), 1),
            },
        });
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getAdminAuditLogById = async (req, res) => {
    try {
        const { id } = req.params;

        await writeAdminAuditLog(prisma, {
            adminUser: req.userId || req.user,
            module: rbacModules.AUDIT || 'AUDIT_LOG',
            action: 'VIEW_AUDIT_LOG_DETAILS',
            entityId: id,
            description: `Viewed specific administrative audit log entry: ${id}`
        });

        const log = await prisma.adminAuditLog.findUnique({
            where: { id },
        });

        if (!log) {
            return notFound(res, 'Audit log not found');
        }

        const actor = await prisma.user.findUnique({
            where: { uid: log.adminId },
            select: {
                uid: true,
                displayId: true,
                fullName: true,
                email: true,
                phoneNo: true,
                userRole: true,
                isSuperAdmin: true,
            },
        });

        return success(res, 'Audit log fetched successfully', {
            item: buildAdminAuditLogResponse(log, actor),
        });
    } catch (error) {
        return unknownError(res, error);
    }
};

export const exportAdminAuditLogs = async (req, res) => {
    try {
        await writeAdminAuditLog(prisma, {
            adminUser: req.userId || req.user,
            module: rbacModules.AUDIT || 'AUDIT_LOG',
            action: 'EXPORT_AUDIT_LOGS',
            newValue: req.query || {},
            description: 'Exported administrative audit logs list'
        });

        let where = buildAdminAuditLogFilters(req.query);

        if (req.query.search) {
            const searchStr = String(req.query.search).trim();
            const matchingUsers = await prisma.user.findMany({
                where: {
                    OR: [
                        { fullName: { contains: searchStr, mode: 'insensitive' } },
                        { email: { contains: searchStr, mode: 'insensitive' } }
                    ]
                },
                select: { uid: true }
            });

            if (matchingUsers.length > 0) {
                const userIds = matchingUsers.map(u => u.uid);
                where.OR = [
                    ...(where.OR || []),
                    { adminId: { in: userIds } }
                ];
            }
        }

        const logs = await prisma.adminAuditLog.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: 10000 // Limit for export safety
        });

        const actorIds = [...new Set(logs.map((log) => log.adminId).filter(Boolean))];
        const actors = actorIds.length
            ? await prisma.user.findMany({
                where: { uid: { in: actorIds } },
                select: {
                    uid: true,
                    displayId: true,
                    fullName: true,
                    email: true,
                    phoneNo: true,
                    userRole: true,
                    isSuperAdmin: true,
                },
            })
            : [];

        const actorMap = buildAdminAuditActorMap(actors);
        const rows = logs.map((log) => buildAdminAuditLogResponse(log, actorMap[log.adminId]));

        return success(res, 'Audit logs exported successfully', rows);
    } catch (error) {
        return unknownError(res, error);
    }
};
