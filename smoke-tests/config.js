// ============================================================
//  RideSwift SaaS Backend — Smoke Test Configuration
//  Edit these values before running: node smoke-tests/run.js
// ============================================================

export const CONFIG = {
    BASE_URL: 'http://127.0.0.1:8000/v1',

    // ── Admin Credentials (SUPER_ADMIN / ADMIN) ──────────────
    ADMIN: {
        email: 'admin@rideswift.local',
        password: 'Admin@123',
    },

    // ── Merchant Credentials (MERCHANT_OWNER) ────────────────
    MERCHANT: {
        email: 'owner@smokecabs.com',
        password: 'Merchant@123',
        merchantId: '',         // Auto-filled at runtime after create/login
        merchantCode: '',       // Auto-filled at runtime
    },

    // ── Test Control ─────────────────────────────────────────
    TIMEOUT_MS: 10000,          // Per-request timeout
    STOP_ON_FIRST_FAIL: false,  // true = halt on first failure
    VERBOSE: true,              // true = print request/response details
};

// Shared runtime state — tokens & created IDs flow between tests
export const STATE = {
    adminToken: null,
    merchantToken: null,
    merchantId: null,
    merchantCode: null,

    // Created resource IDs (filled during smoke run)
    createdDriverId: null,
    createdUserId: null,
    createdVehicleId: null,
    createdDocRuleId: null,
    createdPromoCodeId: null,
    createdBannerId: null,
    createdPricingId: null,
    createdInfoPageId: null,
    createdMilestoneId: null,
    createdNotificationId: null,
    createdAccessGrantId: null,
    createdAuditLogId: null,
};
