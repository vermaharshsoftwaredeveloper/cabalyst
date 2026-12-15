/**
 * Seed script for Milestones and Coupons
 * =====================================
 * Seeds:
 *   - AdminMilestoneRule records
 *   - MilestoneAchievement records
 *   - Coupon records (both ACTIVE and USED/expired)
 *
 * Usage:
 *   node scripts/seed-rewards.js a6fbf6da-7166-4659-8783-af96bb7a7baf
 */

import { PrismaClient } from "@prisma/client";
import crypto from "crypto";

const prisma = new PrismaClient();

const uuid = () => crypto.randomUUID();
const randomItem = (arr) => arr[Math.floor(Math.random() * arr.length)];
const randomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

async function seed() {
  const merchantId = process.argv[2];
  if (!merchantId) {
    console.error("❌ Please provide a Merchant ID. Example: node scripts/seed-rewards.js <MERCHANT_ID>");
    process.exit(1);
  }

  // Verify merchant exists
  const merchant = await prisma.merchant.findUnique({
    where: { merchantId }
  });

  if (!merchant) {
    console.error(`❌ Merchant not found: ${merchantId}`);
    process.exit(1);
  }

  console.log(`\n🚀 Seeding Milestones & Coupons for Merchant: "${merchant.name}" (${merchantId})`);

  // Fetch some passengers and drivers from the DB for this merchant
  const passengers = await prisma.passengerProfile.findMany({
    where: { user: { merchantId } },
    take: 10
  });

  const drivers = await prisma.driverProfile.findMany({
    where: { user: { merchantId } },
    take: 10
  });

  if (passengers.length === 0) {
    console.error("❌ No passenger profiles found for this merchant. Please seed passengers/drivers first using node scripts/seed-analytics.js.");
    process.exit(1);
  }

  // 1. Create Milestone Rules
  console.log("\n⚙️  Creating Milestone Rules...");
  const rulesData = [
    {
      name: "First 10 Rides (User)",
      ownerType: "USER",
      metricType: "COMPLETED_RIDES",
      threshold: 10,
      coins: 50,
      duration: 30,
      isActive: true
    },
    {
      name: "Super Rider 50 (User)",
      ownerType: "USER",
      metricType: "COMPLETED_RIDES",
      threshold: 50,
      coins: 300,
      duration: 90,
      isActive: true
    },
    {
      name: "Driver Century 100 (Driver)",
      ownerType: "DRIVER",
      metricType: "COMPLETED_RIDES",
      threshold: 100,
      coins: 500,
      duration: 60,
      isActive: true
    },
    {
      name: "Driver Rookie 10 (Driver)",
      ownerType: "DRIVER",
      metricType: "COMPLETED_RIDES",
      threshold: 10,
      coins: 50,
      duration: 15,
      isActive: true
    }
  ];

  const rules = [];
  for (const r of rulesData) {
    // Check if rule already exists to avoid duplicate constraint errors
    let existingRule = await prisma.adminMilestoneRule.findFirst({
      where: {
        merchantId,
        name: r.name,
        ownerType: r.ownerType,
        metricType: r.metricType
      }
    });

    if (!existingRule) {
      existingRule = await prisma.adminMilestoneRule.create({
        data: {
          id: uuid(),
          merchantId,
          name: r.name,
          ownerType: r.ownerType,
          metricType: r.metricType,
          threshold: r.threshold,
          coins: r.coins,
          duration: r.duration,
          isActive: r.isActive
        }
      });
      console.log(`   ✅ Created Rule: ${r.name}`);
    } else {
      console.log(`   ℹ️ Rule already exists: ${r.name}`);
    }
    rules.push(existingRule);
  }

  // 2. Create Milestone Achievements
  console.log("\n🏆 Creating Milestone Achievements...");
  let achievementCount = 0;
  
  // Award achievements to passengers
  const userRules = rules.filter(r => r.ownerType === "USER");
  for (const passenger of passengers) {
    for (const rule of userRules) {
      // 50% chance of awarding achievement
      if (Math.random() > 0.5) {
        try {
          await prisma.milestoneAchievement.upsert({
            where: {
              milestoneRuleId_userId: {
                milestoneRuleId: rule.id,
                userId: passenger.passengerId
              }
            },
            update: {},
            create: {
              id: uuid(),
              milestoneRuleId: rule.id,
              userId: passenger.passengerId,
              progressSnapshot: rule.threshold,
              awardedAt: new Date(Date.now() - randomInt(1, 15) * 24 * 60 * 60 * 1000)
            }
          });
          achievementCount++;
        } catch (e) {
          // ignore unique constraint errors
        }
      }
    }
  }

  // Award achievements to drivers
  const driverRules = rules.filter(r => r.ownerType === "DRIVER");
  if (drivers.length > 0) {
    for (const driver of drivers) {
      for (const rule of driverRules) {
        if (Math.random() > 0.5) {
          try {
            await prisma.milestoneAchievement.upsert({
              where: {
                milestoneRuleId_userId: {
                  milestoneRuleId: rule.id,
                  userId: driver.driverId
                }
              },
              update: {},
              create: {
                id: uuid(),
                milestoneRuleId: rule.id,
                userId: driver.driverId,
                progressSnapshot: rule.threshold,
                awardedAt: new Date(Date.now() - randomInt(1, 15) * 24 * 60 * 60 * 1000)
              }
            });
            achievementCount++;
          } catch (e) {}
        }
      }
    }
  }
  console.log(`   ✅ Created/Verified ${achievementCount} achievements.`);

  // 3. Create Coupons
  console.log("\n🎟️  Creating Coupons...");
  let couponCount = 0;
  const couponTemplates = [
    { title: "Welcome Discount", description: "Flat Rs. 50 off on your first ride", discount: 50.00 },
    { title: "Weekly Rider Discount", description: "Rs. 20 off for your weekly commutes", discount: 20.00 },
    { title: "Milestone Reward", description: "Milestone unlocked reward coupon", discount: 100.00 },
    { title: "Weekend Special", description: "Weekend ride offer coupon", discount: 35.00 }
  ];

  for (const passenger of passengers) {
    // Generate 3-5 coupons per passenger
    const numCoupons = randomInt(3, 5);
    for (let k = 0; k < numCoupons; k++) {
      const template = randomItem(couponTemplates);
      const isUsed = Math.random() > 0.4;
      const code = `CPN-${passenger.passengerId.slice(0, 3).toUpperCase()}-${randomInt(1000, 9999)}`;
      
      try {
        await prisma.coupon.create({
          data: {
            id: uuid(),
            merchantId,
            couponCode: code,
            title: template.title,
            description: template.description,
            discountValue: template.discount,
            passengerId: passenger.passengerId,
            expiryDate: new Date(Date.now() + (isUsed ? -5 : 30) * 24 * 60 * 60 * 1000), // expired if already used
            isUsed,
            usedAt: isUsed ? new Date(Date.now() - randomInt(1, 10) * 24 * 60 * 60 * 1000) : null
          }
        });
        couponCount++;
      } catch (e) {
        // code collisions
      }
    }
  }
  console.log(`   ✅ Created ${couponCount} coupons.`);

  console.log(`
╔══════════════════════════════════════════════════════╗
║             Rewards Seed Complete ✅                 ║
╠══════════════════════════════════════════════════════╣
║  Rules Created/Verified   : ${String(rules.length).padEnd(24)} ║
║  Achievements Seeded      : ${String(achievementCount).padEnd(24)} ║
║  Coupons Seeded           : ${String(couponCount).padEnd(24)} ║
╚══════════════════════════════════════════════════════╝
`);
}

seed()
  .catch((e) => {
    console.error("❌ Seed failed:", e);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
