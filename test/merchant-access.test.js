import assert from 'node:assert/strict';
import test from 'node:test';

import prisma from '../src/api/v1/config/db.js';
import { buildMerchantAccessSnapshot } from '../src/api/v1/helper/merchant/access/merchantAccess.helper.js';
import {
    createMerchantAccessGrantHelper,
} from '../src/api/v1/helper/merchant/access/merchantAccessGrant.helper.js';
import { merchantAccessGrantOwnerOnlyMessage } from '../src/api/v1/constants/merchantPortalMessage.constant.js';
import { requireMerchantOperation } from '../src/api/v1/middlewares/merchant.middleware.js';

const backupPrismaMethods = () => ({
    merchantFindFirst: prisma.merchant?.findFirst,
    userFindFirst: prisma.user?.findFirst,
    grantFindUnique: prisma.merchantAccessGrant?.findUnique,
    grantFindFirst: prisma.merchantAccessGrant?.findFirst,
    grantCreate: prisma.merchantAccessGrant?.create,
    grantUpdate: prisma.merchantAccessGrant?.update,
    auditCreate: prisma.merchantAccessAuditLog?.create,
    transaction: prisma.$transaction,
});

const restorePrismaMethods = (snapshot) => {
    if (snapshot.merchantFindFirst) prisma.merchant.findFirst = snapshot.merchantFindFirst;
    if (snapshot.userFindFirst) prisma.user.findFirst = snapshot.userFindFirst;
    if (snapshot.grantFindUnique) prisma.merchantAccessGrant.findUnique = snapshot.grantFindUnique;
    if (snapshot.grantFindFirst) prisma.merchantAccessGrant.findFirst = snapshot.grantFindFirst;
    if (snapshot.grantCreate) prisma.merchantAccessGrant.create = snapshot.grantCreate;
    if (snapshot.grantUpdate) prisma.merchantAccessGrant.update = snapshot.grantUpdate;
    if (snapshot.auditCreate) prisma.merchantAccessAuditLog.create = snapshot.auditCreate;
    if (snapshot.transaction) prisma.$transaction = snapshot.transaction;
};

test('merchant access snapshot keeps baseline access and intersects delegated operations', () => {
    const merchant = {
        merchantId: 'merchant-1',
        code: 'MRC-1',
        name: 'Test Merchant',
        featureAccesses: [
            {
                featureKey: 'USER_MANAGEMENT',
                enabled: true,
                operations: ['read', 'create', 'update'],
                config: null,
            },
        ],
        accessGrants: [
            {
                id: 'grant-1',
                userId: 'merchant-user-1',
                featureKey: 'USER_MANAGEMENT',
                operations: ['read', 'update'],
                isActive: true,
                grantedBy: 'merchant-owner-1',
                createdAt: '2026-06-04T00:00:00.000Z',
                updatedAt: '2026-06-04T00:00:00.000Z',
            },
        ],
    };

    const delegatedSnapshot = buildMerchantAccessSnapshot({
        merchant,
        userId: 'merchant-user-1',
        userRole: 'MERCHANT_ADMIN',
    });

    assert.deepEqual(delegatedSnapshot.features.USER_MANAGEMENT.operations, ['read', 'update']);
    assert.equal(delegatedSnapshot.permissions.USER_MANAGEMENT, true);
    assert.equal(delegatedSnapshot.grants.length, 1);
    assert.equal(delegatedSnapshot.grants[0].id, 'grant-1');

    const ownerSnapshot = buildMerchantAccessSnapshot({
        merchant,
        userId: 'merchant-owner-1',
        userRole: 'MERCHANT_OWNER',
    });

    assert.deepEqual(ownerSnapshot.features.USER_MANAGEMENT.operations, ['read', 'create', 'update']);
    assert.equal(ownerSnapshot.permissions.USER_MANAGEMENT, true);
});

test('merchant access grant helper creates delegated access within owner baseline', async () => {
    const original = backupPrismaMethods();

    try {
        prisma.merchant.findFirst = async () => ({
            merchantId: 'merchant-1',
            code: 'MRC-1',
            name: 'Test Merchant',
            status: 'ACTIVE',
            isDeleted: false,
            featureAccesses: [
                {
                    featureKey: 'USER_MANAGEMENT',
                    enabled: true,
                    operations: ['read', 'create', 'update'],
                    config: null,
                },
            ],
            accessGrants: [],
        });

        prisma.user.findFirst = async ({ where }) => {
            if (where.uid !== 'merchant-user-1') {
                return null;
            }

            return {
                uid: 'merchant-user-1',
                displayId: 'MRC-U1',
                fullName: 'Merchant Staff',
                email: 'staff@example.com',
                phoneNo: '9990001111',
                userRole: 'MERCHANT_ADMIN',
                merchantId: 'merchant-1',
                isDeleted: false,
            };
        };

        prisma.merchantAccessGrant.findUnique = async () => null;
        prisma.$transaction = async (callback) =>
            callback({
                merchantAccessGrant: {
                    create: async ({ data }) => ({
                        id: 'grant-1',
                        ...data,
                        user: {
                            uid: 'merchant-user-1',
                            displayId: 'MRC-U1',
                            fullName: 'Merchant Staff',
                            email: 'staff@example.com',
                            phoneNo: '9990001111',
                            userRole: 'MERCHANT_ADMIN',
                        },
                        grantedByUser: {
                            uid: 'merchant-owner-1',
                            displayId: 'MRC-O1',
                            fullName: 'Merchant Owner',
                            email: 'owner@example.com',
                            phoneNo: '9990002222',
                            userRole: 'MERCHANT_OWNER',
                        },
                    }),
                },
                merchantAccessAuditLog: {
                    create: async () => ({ id: 'audit-1' }),
                },
            });

        const result = await createMerchantAccessGrantHelper(
            {
                userId: 'merchant-user-1',
                featureKey: 'USER_MANAGEMENT',
                operations: ['read', 'update'],
            },
            {
                uid: 'merchant-owner-1',
                userRole: 'MERCHANT_OWNER',
            },
            'merchant-1',
        );

        assert.equal(result.status, true);
        assert.equal(result.data.item.id, 'grant-1');
        assert.equal(result.data.item.userId, 'merchant-user-1');
        assert.deepEqual(result.data.item.operations, ['read', 'update']);
        assert.equal(result.data.item.isActive, true);
    } finally {
        restorePrismaMethods(original);
    }
});

test('merchant access grant helper blocks non-owner delegation', async () => {
    const result = await createMerchantAccessGrantHelper(
        {
            userId: 'merchant-user-1',
            featureKey: 'USER_MANAGEMENT',
            operations: ['read'],
        },
        {
            uid: 'merchant-admin-1',
            userRole: 'MERCHANT_ADMIN',
        },
        'merchant-1',
    );

    assert.equal(result.status, false);
    assert.equal(result.message, merchantAccessGrantOwnerOnlyMessage);
});

test('merchant operation guard rejects missing operation access', async () => {
    const middleware = requireMerchantOperation('USER_MANAGEMENT', 'create');
    let statusCode = null;
    let body = null;
    let nextCalled = false;

    const req = {
        user: { uid: 'merchant-admin-1', userRole: 'MERCHANT_ADMIN' },
        merchantId: 'merchant-1',
        merchantAccess: {
            features: {
                USER_MANAGEMENT: {
                    enabled: true,
                    operations: ['read', 'update'],
                },
            },
        },
    };

    const res = {
        status(code) {
            statusCode = code;
            return this;
        },
        json(payload) {
            body = payload;
            return this;
        },
    };

    await middleware(req, res, () => {
        nextCalled = true;
    });

    assert.equal(statusCode, 403);
    assert.equal(nextCalled, false);
    assert.equal(body.message, 'You do not have permission to perform this operation.');
});

test('merchant operation guard allows permitted operation access', async () => {
    const middleware = requireMerchantOperation('USER_MANAGEMENT', 'read');
    let nextCalled = false;

    const req = {
        user: { uid: 'merchant-admin-1', userRole: 'MERCHANT_ADMIN' },
        merchantId: 'merchant-1',
        merchantAccess: {
            features: {
                USER_MANAGEMENT: {
                    enabled: true,
                    operations: ['read', 'update'],
                },
            },
        },
    };

    const res = {
        status(code) {
            throw new Error(`unexpected status ${code}`);
        },
        json() {
            throw new Error('unexpected json call');
        },
    };

    await middleware(req, res, () => {
        nextCalled = true;
    });

    assert.equal(nextCalled, true);
});
