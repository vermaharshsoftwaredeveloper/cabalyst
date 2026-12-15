// ============================================================
//  RideSwift — Smoke Test Runner Orchestrator
//  Coordinates db-setup, runs all test suites, and exits
// ============================================================

import { execSync } from 'child_process';
import { printSummary, results } from './utils.js';

// Import all test suites
import { runAdminTests } from './tests/admin.test.js';
import { runMerchantAuthTests } from './tests/merchant-auth.test.js';
import { runMerchantFeaturesTests } from './tests/merchant-features.test.js';
import { runMerchantUsersDriversTests } from './tests/merchant-users-drivers.test.js';
import { runMerchantPromotionalTests } from './tests/merchant-promotional.test.js';
import { runMerchantNotificationTests } from './tests/merchant-notification.test.js';
import { runMerchantWalletAnalyticsTests } from './tests/merchant-wallet-analytics.test.js';
import { runMerchantBillingTests } from './tests/merchant-billing.test.js';
import { runMerchantReportsTests } from './tests/merchant-reports.test.js';
import { runMerchantPaymentsTests } from './tests/merchant-payments.test.js';
import { runApiOptimizationTests } from './tests/api-optimization.test.js';

async function main() {
    console.log("============================================================");
    console.log("   RIDESWIFT BACKEND — RUNNING ALL SMOKE TESTS");
    console.log("============================================================\n");

    try {
        console.log("⚙ Running Database Setup...");
        // Run setup-db.js using node in the same environment
        execSync('node smoke-tests/setup-db.js', { stdio: 'inherit' });
        console.log("✔ Database Setup Completed.\n");
    } catch (error) {
        console.error("❌ Failed to setup test database:", error.message);
        process.exit(1);
    }

    try {
        // Run test suites sequentially
        await runAdminTests();
        await runMerchantAuthTests();
        await runMerchantFeaturesTests();
        await runMerchantUsersDriversTests();
        await runMerchantPromotionalTests();
        await runMerchantNotificationTests();
        await runMerchantWalletAnalyticsTests();
        await runMerchantBillingTests();
        await runMerchantReportsTests();
        await runMerchantPaymentsTests();
        await runApiOptimizationTests();
    } catch (error) {
        console.error("❌ Unexpected test execution error:", error);
    }

    // Print final summary report
    printSummary();

    // Exit code based on test outcome
    if (results.fail > 0) {
        process.exit(1);
    } else {
        process.exit(0);
    }
}

main();
