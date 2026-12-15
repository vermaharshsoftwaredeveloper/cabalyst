import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import prisma from '../../../config/db.js';
import responseHelper from '../../../helper/response.helper.js';
import {
    merchantDefaultFeatureOperations,
    merchantRoles,
} from '../../../constants/merchant.constant.js';
import {
    MERCHANT_ALLOWED_UI_MODULES,
    loadMerchantAccessSnapshot,
    buildMerchantAccessSnapshot,
} from '../../../helper/merchant/access/merchantAccess.helper.js';
import { mergePermissionGroups } from '../../../helper/rbac/rbac.helper.js';
import {
    writeMerchantAuditLog,
    listMerchantAuditLogsHelper,
    getMerchantAuditLogByIdHelper,
    buildMerchantAuditActorMap,
} from '../../../helper/merchant/audit/merchantAudit.helper.js';
import {
    DEFAULT_COUNTRY_CODE,
    buildPhoneLookupCandidates,
    normalizeDialCode,
    normalizePhoneWithCountryCode,
} from '../../../helper/common/contactValidation.helper.js';
import { generateRandomPassword, sendStaffWelcomeEmail } from '../../../utills/mail.js';

const { success, created, badRequest, notFound, conflict, unknownError } = responseHelper;
const employeeRoles = ['MERCHANT_ADMIN', 'MERCHANT_STAFF'];

const employeeCreateSchema = z.object({
    fullName: z.string().trim().min(1, 'Full name is required'),
    phoneNo: z.string().trim().min(1, 'Phone number is required'),
    email: z.union([z.string().trim().email('Invalid email address'), z.literal(''), z.null()]).optional(),
    countryCode: z.union([z.string().trim(), z.literal(''), z.null()]).optional(),
    password: z.string().min(6, 'Password must be at least 6 characters long').optional(),
    role: z.enum(employeeRoles).default('MERCHANT_STAFF'),
    designation: z.string().trim().min(1, 'Designation is required'),
    gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
    dateOfBirth: z.coerce.date(),
    status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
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

const buildCatalogSummary = (catalog) => ({
    moduleCount: catalog.modules.length,
    actionCount: catalog.actions.length,
    totalPermissions: catalog.modules.length * catalog.actions.length,
});

const buildRoleResponse = (group, assignedEmployees = 0) => ({
    id: group.permissionGroupId,
    groupName: group.groupName,
    permissions: normalizePermissionsForResponse(group.config),
    assignedEmployees,
});

const buildUserAccessResponse = (user) => ({
    uid: user.uid,
    displayId: user.displayId,
    fullName: user.fullName,
    email: user.email,
    phoneNo: user.phoneNo,
    userRole: user.userRole,
    accountStatus: user.merchantEmployeeProfile?.status || null,
    designation: user.merchantEmployeeProfile?.designation || null,
    gender: user.merchantEmployeeProfile?.gender || null,
    dateOfBirth: user.merchantEmployeeProfile?.dateOfBirth || null,
    groups: user.merchantEmployeeProfile?.permissions?.map((permissionItem) => ({
        id: permissionItem.permissionGroup?.permissionGroupId,
        groupName: permissionItem.permissionGroup?.groupName,
    })) || [],
    permissions: mergePermissionGroups(user.merchantEmployeeProfile?.permissions || []),
});

const buildEmployeeListWhere = (merchantId, search = '') => ({
    merchantId,
    userRole: { in: employeeRoles },
    isDeleted: false,
    ...(search
        ? {
            OR: [
                { displayId: { contains: search, mode: 'insensitive' } },
                { fullName: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
                { phoneNo: { contains: search, mode: 'insensitive' } },
                { merchantEmployeeProfile: { is: { designation: { contains: search, mode: 'insensitive' } } } },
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
    merchantEmployeeProfile: {
        include: {
            permissions: {
                include: {
                    permissionGroup: true,
                },
            },
        },
    },
});

const parsePagination = (query = {}) => {
    const page = Math.max(Number.parseInt(query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 20, 1), 100);

    return { page, limit, skip: (page - 1) * limit };
};

const getMerchantActiveCatalog = async (merchantId, user = null, merchantAccess = null) => {
    let snapshot = merchantAccess;

    // If caller is staff/admin with restricted delegated permissions or snapshot is missing,
    // load the merchant organization snapshot so the catalog reflects the merchant's allowed modules (as in /me).
    if (!snapshot || (user && user.userRole !== 'MERCHANT' && user.userRole !== 'MERCHANT_OWNER')) {
        snapshot = await loadMerchantAccessSnapshot(merchantId, null, 'MERCHANT_OWNER');
    }

    if (!snapshot && merchantId) {
        const merchant = await prisma.merchant.findFirst({
            where: { merchantId, isDeleted: false },
            include: {
                currentPlan: true,
                featureAccesses: true,
                accessGrants: true,
            },
        });
        if (merchant) {
            snapshot = buildMerchantAccessSnapshot({
                merchant,
                userId: null,
                userRole: 'MERCHANT_OWNER',
            });
        }
    }

    const permissions = snapshot?.permissions || {};
    const features = snapshot?.features || {};

    const modules = [];
    const actions = new Set();

    for (const moduleKey of MERCHANT_ALLOWED_UI_MODULES) {
        const isAllowed = Boolean(
            permissions[moduleKey] ||
            (moduleKey === 'PROMOTIONAL' && (permissions['PROMOTIONAL'] || permissions['PROMO_CODES'] || permissions['REFERRAL']))
        );

        if (isAllowed) {
            modules.push(moduleKey);
            const ops = features[moduleKey]?.operations?.length
                ? features[moduleKey].operations
                : (merchantDefaultFeatureOperations[moduleKey] || []);
            for (const op of ops) {
                actions.add(op);
            }
        }
    }

    return {
        modules,
        actions: Array.from(actions),
        isSeeded: true,
    };
};

// ============================================================
// CATALOG ENDPOINTS
// ============================================================

export const listPermissionCatalog = async (req, res) => {
    try {
        const catalog = await getMerchantActiveCatalog(req.merchantId, req.user, req.merchantAccess);
        return success(res, 'Merchant permission catalog fetched successfully', catalog);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const seedPermissionCatalog = async (req, res) => {
    try {
        const catalog = await getMerchantActiveCatalog(req.merchantId, req.user, req.merchantAccess);
        return success(res, 'Merchant permission catalog verified successfully', {
            count: catalog.modules.length * catalog.actions.length
        });
    } catch (error) {
        return unknownError(res, error);
    }
};

// ============================================================
// ROLE MANAGEMENT ENDPOINTS
// ============================================================

export const listPermissionGroups = async (req, res) => {
    try {
        const { page, limit, skip } = parsePagination(req.query);
        const search = String(req.query.search || '').trim();

        const where = {
            merchantId: req.merchantId,
            ...(search ? { groupName: { contains: search, mode: 'insensitive' } } : {}),
        };

        const [totalRows, groups] = await Promise.all([
            prisma.merchantPermissionGroup.count({ where }),
            prisma.merchantPermissionGroup.findMany({
                where,
                orderBy: { groupName: 'asc' },
                skip,
                take: limit,
                include: {
                    _count: {
                        select: { employees: true },
                    },
                },
            }),
        ]);

        return success(res, 'Roles fetched successfully', {
            items: groups.map((g) => buildRoleResponse(g, g._count?.employees || 0)),
            pagination: {
                total: totalRows,
                page,
                limit,
                totalPages: Math.max(Math.ceil(totalRows / limit), 1),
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

        const existing = await prisma.merchantPermissionGroup.findUnique({
            where: {
                merchantId_groupName: {
                    merchantId: req.merchantId,
                    groupName,
                },
            },
        });

        if (existing) {
            return conflict(res, 'Role already exists');
        }

        const group = await prisma.merchantPermissionGroup.create({
            data: {
                permissionGroupId: crypto.randomUUID(),
                merchantId: req.merchantId,
                groupName,
                config: normalizedConfig,
            },
        });

        await writeMerchantAuditLog(prisma, {
            merchantId: req.merchantId,
            performedBy: req.user.uid,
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

        const group = await prisma.merchantPermissionGroup.findFirst({
            where: {
                permissionGroupId: id,
                merchantId: req.merchantId,
            },
            include: {
                _count: {
                    select: { employees: true },
                },
            },
        });

        if (!group) {
            return notFound(res, 'Role not found');
        }

        return success(res, 'Role fetched successfully', {
            item: buildRoleResponse(group, group._count?.employees || 0),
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

        const existingGroup = await prisma.merchantPermissionGroup.findFirst({
            where: {
                permissionGroupId: id,
                merchantId: req.merchantId,
            },
            include: {
                _count: {
                    select: { employees: true },
                },
            },
        });

        if (!existingGroup) {
            return notFound(res, 'Role not found');
        }

        if (groupName !== existingGroup.groupName) {
            const duplicateName = await prisma.merchantPermissionGroup.findFirst({
                where: {
                    merchantId: req.merchantId,
                    groupName,
                    NOT: { permissionGroupId: id },
                },
            });

            if (duplicateName) {
                return conflict(res, 'Role name already exists');
            }
        }

        const updatedGroup = await prisma.merchantPermissionGroup.update({
            where: { permissionGroupId: id },
            data: {
                groupName,
                config: normalizedConfig,
            },
        });

        await writeMerchantAuditLog(prisma, {
            merchantId: req.merchantId,
            performedBy: req.user.uid,
            action: 'UPDATE_ROLE',
            entityId: id,
            oldValue: buildRoleResponse(existingGroup, existingGroup._count?.employees || 0),
            newValue: buildRoleResponse(updatedGroup, existingGroup._count?.employees || 0),
        });

        return success(res, 'Role updated successfully', {
            item: buildRoleResponse(updatedGroup, existingGroup._count?.employees || 0),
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

        const group = await prisma.merchantPermissionGroup.findFirst({
            where: {
                permissionGroupId: id,
                merchantId: req.merchantId,
            },
            include: {
                _count: {
                    select: { employees: true },
                },
            },
        });

        if (!group) {
            return notFound(res, 'Role not found');
        }

        if ((group._count?.employees || 0) > 0) {
            return badRequest(res, 'Role cannot be deleted as it is assigned to one or more employees');
        }

        await prisma.merchantPermissionGroup.delete({
            where: { permissionGroupId: id },
        });

        await writeMerchantAuditLog(prisma, {
            merchantId: req.merchantId,
            performedBy: req.user.uid,
            action: 'DELETE_ROLE',
            entityId: id,
            oldValue: buildRoleResponse(group, 0),
            newValue: null,
        });

        return success(res, 'Role deleted successfully', null);
    } catch (error) {
        return unknownError(res, error);
    }
};

// ============================================================
// STAFF USER MANAGEMENT ENDPOINTS
// ============================================================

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

        const validGroups = await prisma.merchantPermissionGroup.findMany({
            where: {
                merchantId: req.merchantId,
                permissionGroupId: { in: payload.permissionGroupIds },
            },
            select: { permissionGroupId: true, groupName: true },
        });

        const [existingPhoneUser, existingEmailUser] = await Promise.all([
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
                    displayId: `MER-${Date.now().toString().slice(-6)}${Math.floor(100 + Math.random() * 900)}`,
                    fullName: normalizedFullName,
                    phoneNo: normalizedPhoneNo,
                    email: normalizedEmail,
                    countryCode: normalizedCountryCode,
                    password: hashedPassword,
                    provider: provider,
                    userRole: payload.role,
                    merchantId: req.merchantId,
                    merchantEmployeeProfile: {
                        create: {
                            merchantId: req.merchantId,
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
                await tx.merchantEmployeePermission.createMany({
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

        await writeMerchantAuditLog(prisma, {
            merchantId: req.merchantId,
            performedBy: req.user.uid,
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
                merchantId: req.merchantId,
                businessName: req.merchant?.name || req.merchant?.legalName || null,
            }).catch((err) => console.error('sendStaffWelcomeEmail error:', err));
        }

        return created(res, 'Staff user created successfully', {
            item: buildUserAccessResponse(createdUser),
        });
    } catch (error) {
        if (error instanceof z.ZodError) {
            return badRequest(res, 'Validation failed', error.issues);
        }
        return unknownError(res, error);
    }
};

export const listAdminUsers = async (req, res) => {
    try {
        const { page, limit, skip } = parsePagination(req.query);
        const search = String(req.query.search || '').trim();

        const where = buildEmployeeListWhere(req.merchantId, search);

        const [totalRows, users] = await Promise.all([
            prisma.user.count({ where }),
            prisma.user.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit,
                include: getEmployeeUserInclude(),
            }),
        ]);

        return success(res, 'Staff list fetched successfully', {
            items: users.map((u) => buildUserAccessResponse(u)),
            pagination: {
                total: totalRows,
                page,
                limit,
                totalPages: Math.max(Math.ceil(totalRows / limit), 1),
            },
        });
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getAdminUserById = async (req, res) => {
    try {
        const { id } = req.params;

        const user = await prisma.user.findFirst({
            where: {
                uid: id,
                merchantId: req.merchantId,
                userRole: { in: employeeRoles },
                isDeleted: false,
            },
            include: getEmployeeUserInclude(),
        });

        if (!user) {
            return notFound(res, 'User not found');
        }

        return success(res, 'Staff fetched successfully', {
            item: buildUserAccessResponse(user),
        });
    } catch (error) {
        return unknownError(res, error);
    }
};

export const updateAdminUser = async (req, res) => {
    try {
        const { id } = req.params;
        const payload = employeeUpdateSchema.parse(req.body);

        const existingUser = await prisma.user.findFirst({
            where: {
                uid: id,
                merchantId: req.merchantId,
                userRole: { in: employeeRoles },
                isDeleted: false,
            },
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
            const normalizedPhone = phoneValidation.phoneNo;
            if (normalizedPhone !== existingUser.phoneNo) {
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
            userData.phoneNo = normalizedPhone;
            if (userData.countryCode === undefined) {
                userData.countryCode = phoneValidation.countryCode;
            }
        }

        if (payload.password) {
            userData.password = await bcrypt.hash(payload.password, 10);
            userData.provider = 'EMAIL';
        }

        if (payload.role !== undefined) {
            userData.userRole = payload.role;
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

        const updatedUser = await prisma.$transaction(async (tx) => {
            const user = await tx.user.update({
                where: { uid: id },
                data: {
                    ...userData,
                    merchantEmployeeProfile: {
                        update: profileData,
                    },
                },
                include: getEmployeeUserInclude(),
            });

            if (payload.permissionGroupIds !== undefined) {
                const validGroups = await tx.merchantPermissionGroup.findMany({
                    where: {
                        merchantId: req.merchantId,
                        permissionGroupId: { in: payload.permissionGroupIds },
                    },
                    select: { permissionGroupId: true },
                });

                if (validGroups.length !== payload.permissionGroupIds.length) {
                    throw new Error('One or more role ids are invalid');
                }

                await tx.merchantEmployeePermission.deleteMany({
                    where: { employeeId: id },
                });

                if (payload.permissionGroupIds.length > 0) {
                    await tx.merchantEmployeePermission.createMany({
                        data: payload.permissionGroupIds.map((permissionGroupId) => ({
                            employeeId: id,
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

        await writeMerchantAuditLog(prisma, {
            merchantId: req.merchantId,
            performedBy: req.user.uid,
            action: 'UPDATE_EMPLOYEE',
            entityId: id,
            oldValue: buildUserAccessResponse(existingUser),
            newValue: buildUserAccessResponse(updatedUser),
        });

        return success(res, 'Staff member updated successfully', {
            item: buildUserAccessResponse(updatedUser),
        });
    } catch (error) {
        if (error instanceof z.ZodError) {
            return badRequest(res, 'Validation failed', error.issues);
        }
        if (error.message === 'One or more role ids are invalid') {
            return badRequest(res, error.message);
        }
        return unknownError(res, error);
    }
};

export const activateAdminUser = async (req, res) => {
    try {
        const { id } = req.params;

        const user = await prisma.user.findFirst({
            where: {
                uid: id,
                merchantId: req.merchantId,
                userRole: { in: employeeRoles },
                isDeleted: false,
            },
            include: getEmployeeUserInclude(),
        });

        if (!user) {
            return notFound(res, 'User not found');
        }

        if (user.merchantEmployeeProfile?.status === 'ACTIVE') {
            return success(res, 'Account is already active');
        }

        await prisma.merchantEmployeeProfile.update({
            where: { eid: id },
            data: { status: 'ACTIVE' },
        });

        await writeMerchantAuditLog(prisma, {
            merchantId: req.merchantId,
            performedBy: req.user.uid,
            action: 'ACTIVATE_EMPLOYEE',
            entityId: id,
            oldValue: 'INACTIVE',
            newValue: 'ACTIVE',
        });

        return success(res, 'Staff member activated successfully', null);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const deactivateAdminUser = async (req, res) => {
    try {
        const { id } = req.params;

        const user = await prisma.user.findFirst({
            where: {
                uid: id,
                merchantId: req.merchantId,
                userRole: { in: employeeRoles },
                isDeleted: false,
            },
            include: getEmployeeUserInclude(),
        });

        if (!user) {
            return notFound(res, 'User not found');
        }

        if (user.merchantEmployeeProfile?.status === 'INACTIVE') {
            return success(res, 'Account is already inactive');
        }

        // Deactivate profile and revoke sessions
        await prisma.$transaction([
            prisma.merchantEmployeeProfile.update({
                where: { eid: id },
                data: { status: 'INACTIVE' },
            }),
            prisma.userSession.deleteMany({
                where: { userId: id },
            }),
        ]);

        await writeMerchantAuditLog(prisma, {
            merchantId: req.merchantId,
            performedBy: req.user.uid,
            action: 'DEACTIVATE_EMPLOYEE',
            entityId: id,
            oldValue: 'ACTIVE',
            newValue: 'INACTIVE',
        });

        return success(res, 'Staff member deactivated successfully', null);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getUserAccessGroups = async (req, res) => {
    try {
        const { id } = req.params;

        const user = await prisma.user.findFirst({
            where: {
                uid: id,
                merchantId: req.merchantId,
                userRole: { in: employeeRoles },
                isDeleted: false,
            },
            include: {
                merchantEmployeeProfile: {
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

        const groups = user.merchantEmployeeProfile?.permissions?.map((p) => ({
            id: p.permissionGroup?.permissionGroupId,
            groupName: p.permissionGroup?.groupName,
        })) || [];

        return success(res, 'User access groups fetched successfully', {
            groups,
        });
    } catch (error) {
        return unknownError(res, error);
    }
};

export const replaceUserAccessGroups = async (req, res) => {
    try {
        const { id } = req.params;
        const payload = permissionGroupIdsSchema.parse(req.body);

        const user = await prisma.user.findFirst({
            where: {
                uid: id,
                merchantId: req.merchantId,
                userRole: { in: employeeRoles },
                isDeleted: false,
            },
            include: getEmployeeUserInclude(),
        });

        if (!user) {
            return notFound(res, 'User not found');
        }

        const validGroups = await prisma.merchantPermissionGroup.findMany({
            where: {
                merchantId: req.merchantId,
                permissionGroupId: { in: payload.permissionGroupIds },
            },
            select: { permissionGroupId: true },
        });

        if (validGroups.length !== payload.permissionGroupIds.length) {
            return badRequest(res, 'One or more role ids are invalid');
        }

        const oldGroups = user.merchantEmployeeProfile?.permissions?.map((p) => p.permissionGroupId) || [];

        await prisma.$transaction([
            prisma.merchantEmployeePermission.deleteMany({
                where: { employeeId: id },
            }),
            ...(payload.permissionGroupIds.length > 0
                ? [
                    prisma.merchantEmployeePermission.createMany({
                        data: payload.permissionGroupIds.map((permissionGroupId) => ({
                            employeeId: id,
                            permissionGroupId,
                        })),
                        skipDuplicates: true,
                    }),
                ]
                : []),
        ]);

        await writeMerchantAuditLog(prisma, {
            merchantId: req.merchantId,
            performedBy: req.user.uid,
            action: 'REPLACE_EMPLOYEE_ROLES',
            entityId: id,
            oldValue: oldGroups,
            newValue: payload.permissionGroupIds,
        });

        return success(res, 'User access groups replaced successfully', null);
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

        const user = await prisma.user.findFirst({
            where: {
                uid: id,
                merchantId: req.merchantId,
                userRole: { in: employeeRoles },
                isDeleted: false,
            },
            include: getEmployeeUserInclude(),
        });

        if (!user) {
            return notFound(res, 'User not found');
        }

        const catalog = await getMerchantActiveCatalog(req.merchantId, req.user, req.merchantAccess);

        return success(res, 'User effective permissions fetched successfully', {
            item: buildUserAccessResponse(user),
            permissionMatrix: catalog,
        });
    } catch (error) {
        return unknownError(res, error);
    }
};

// ============================================================
// AUDIT LOG ENDPOINTS
// ============================================================

export const listAdminAuditLogs = async (req, res) => {
    try {
        const result = await listMerchantAuditLogsHelper(req.query, req.merchantId || null);
        if (!result.status) {
            return badRequest(res, result.message);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const exportAdminAuditLogs = async (req, res) => {
    try {
        const search = String(req.query.search || '').trim();
        const where = {
            merchantId: req.merchantId,
        };

        if (search) {
            const matchingUsers = await prisma.user.findMany({
                where: {
                    merchantId: req.merchantId,
                    OR: [
                        { fullName: { contains: search, mode: 'insensitive' } },
                        { email: { contains: search, mode: 'insensitive' } },
                    ],
                },
                select: { uid: true },
            });

            if (matchingUsers.length > 0) {
                where.performedBy = { in: matchingUsers.map((u) => u.uid) };
            }
        }

        const logs = await prisma.merchantAuditLog.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: 10000,
        });

        const actorIds = [...new Set(logs.map((log) => log.performedBy).filter(Boolean))];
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

        const actorMap = buildMerchantAuditActorMap(actors);
        const rows = logs.map((log) => ({
            id: log.id,
            merchantId: log.merchantId,
            actor: actorMap[log.performedBy] || null,
            action: log.action,
            entityId: log.entityId,
            oldValue: log.oldValue ?? null,
            newValue: log.newValue ?? null,
            createdAt: log.createdAt,
        }));

        return success(res, 'Merchant audit logs exported successfully', rows);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const clearAdminAuditLogs = async (req, res) => {
    try {
        await prisma.merchantAuditLog.deleteMany({
            where: { merchantId: req.merchantId },
        });

        await writeMerchantAuditLog(prisma, {
            merchantId: req.merchantId,
            performedBy: req.user.uid,
            action: 'CLEAR_AUDIT_LOGS',
            entityId: null,
            oldValue: null,
            newValue: null,
        });

        return success(res, 'All audit logs cleared successfully', null);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getAdminAuditLogById = async (req, res) => {
    try {
        const { id } = req.params;
        const result = await getMerchantAuditLogByIdHelper(id, req.merchantId || null);

        if (!result.status) {
            return notFound(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};
