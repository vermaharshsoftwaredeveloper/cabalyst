import dotenv from "dotenv";
dotenv.config({ path: ".env.development" });

import prisma from "../src/api/v1/config/db.js";
import {
    getRidesAnalyticsHelper,
    getDemandAnalyticsHelper,
    getTimeAnalyticsHelper,
    getDaysAnalyticsHelper,
    getUsersAnalyticsHelper,
    getDriversAnalyticsHelper,
    exportAnalyticsHelper
} from "../src/api/v1/helper/merchant/analytics/analytics.helper.js";

async function run() {
    try {
        console.log("DB Connecting...");

        // Find a merchant
        const merchant = await prisma.merchant.findFirst();

        if (!merchant) {
            console.log("No merchant found in the database. Please create a merchant first.");
            return;
        }

        const merchantId = merchant.merchantId;
        console.log(`Found Merchant: ${merchant.name} (ID: ${merchantId})`);

        // Test with empty query parameters (which defaults to last 30 days)
        const query = {};

        console.log("\n--- Testing Rides Analytics ---");
        const ridesRes = await getRidesAnalyticsHelper(merchantId, query);
        console.log("Rides Result Status:", ridesRes.status);
        console.log("Rides Result Data:", JSON.stringify(ridesRes.data, null, 2));

        console.log("\n--- Testing Demand Analytics ---");
        const demandRes = await getDemandAnalyticsHelper(merchantId, query);
        console.log("Demand Result Status:", demandRes.status);
        console.log("Demand Result Data:", JSON.stringify(demandRes.data, null, 2));

        console.log("\n--- Testing Time Analytics ---");
        const timeRes = await getTimeAnalyticsHelper(merchantId, query);
        console.log("Time Result Status:", timeRes.status);
        console.log("Time Result Data:", JSON.stringify(timeRes.data, null, 2));

        console.log("\n--- Testing Days Analytics ---");
        const daysRes = await getDaysAnalyticsHelper(merchantId, query);
        console.log("Days Result Status:", daysRes.status);
        console.log("Days Result Data:", JSON.stringify(daysRes.data, null, 2));

        console.log("\n--- Testing Users Analytics ---");
        const usersRes = await getUsersAnalyticsHelper(merchantId, query);
        console.log("Users Result Status:", usersRes.status);
        console.log("Users Result Data:", JSON.stringify(usersRes.data, null, 2));

        console.log("\n--- Testing Drivers Analytics ---");
        const driversRes = await getDriversAnalyticsHelper(merchantId, query);
        console.log("Drivers Result Status:", driversRes.status);
        console.log("Drivers Result Data:", JSON.stringify(driversRes.data, null, 2));

        console.log("\n--- Testing Export Analytics Compile ---");
        const exportRes = await exportAnalyticsHelper(merchantId, query);
        console.log("Export Compile Status:", exportRes.status);
        console.log("Export Compile Data Keys:", Object.keys(exportRes.data || {}));

        console.log("\n--- Testing Controller exportAnalytics to Local Excel File ---");
        const fs = await import("fs");
        const { exportAnalytics } = await import("../src/api/v1/controller/merchant/analytics/analytics.controller.js");

        const mockReq = {
            merchantId,
            query: {}
        };

        const writeStream = fs.createWriteStream("scripts/test-analytics-export.xlsx");
        const mockRes = {
            headers: {},
            setHeader(name, val) {
                this.headers[name] = val;
            },
            write(chunk, encoding, cb) {
                return writeStream.write(chunk, encoding, cb);
            },
            end(chunk, encoding, cb) {
                writeStream.end(chunk, encoding, cb);
                console.log("Excel spreadsheet successfully created at scripts/test-analytics-export.xlsx");
            }
        };

        await exportAnalytics(mockReq, mockRes);
        // Wait 1.5 seconds for write stream to finish flushing before closing Prisma
        await new Promise(resolve => setTimeout(resolve, 1500));

        console.log("\nVerification finished successfully!");
    } catch (error) {
        console.error("Verification error:", error);
    } finally {
        await prisma.$disconnect();
    }
}

run();
