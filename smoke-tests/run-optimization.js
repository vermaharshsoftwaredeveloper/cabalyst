// ============================================================
//  RideSwift — Smoke Test Runner for API Optimization
//  Runs db-setup, performs auth, and executes optimization tests
// ============================================================

import { execSync } from 'child_process';
import { printSummary, results } from './utils.js';

// Import target test suites
import { runMerchantAuthTests } from './tests/merchant-auth.test.js';
import { runApiOptimizationTests } from './tests/api-optimization.test.js';

async function main() {
    console.log("============================================================");
    console.log("   RIDESWIFT BACKEND — RUNNING OPTIMIZATION SMOKE TESTS");
    console.log("============================================================\n");

    try {
        console.log("⚙ Running Database Setup...");
        execSync('node smoke-tests/setup-db.js', { stdio: 'inherit' });
        console.log("✔ Database Setup Completed.\n");
    } catch (error) {
        console.error("❌ Failed to setup test database:", error.message);
        process.exit(1);
    }

    try {
        // Run essential auth to populate STATE tokens
        await runMerchantAuthTests();
        
        // Run our newly created optimization tests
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
