import pkg from '@prisma/client';
const { PrismaClient } = pkg;

const prisma = new PrismaClient();

const defaultMerchantId = "b31bbc1e-0066-41e5-9386-2ca837f02fb2";

const documentRulesToSeed = [
  // DRIVER RULES
  {
    title: "Aadhar Card",
    documentKey: "DRIVER_AADHAR",
    targetType: "DRIVER",
    isActive: true,
    isRequired: true,
    isEditable: true,
    documentNumberRequired: true,
    frontImageRequired: true,
    backImageRequired: true,
    expiryRequired: false,
    sortOrder: 1
  },
  {
    title: "Driving License",
    documentKey: "DRIVER_LICENSE",
    targetType: "DRIVER",
    isActive: true,
    isRequired: true,
    isEditable: true,
    documentNumberRequired: true,
    frontImageRequired: true,
    backImageRequired: true,
    expiryRequired: true,
    sortOrder: 2
  },
  {
    title: "PAN Card",
    documentKey: "DRIVER_PAN",
    targetType: "DRIVER",
    isActive: true,
    isRequired: false,
    isEditable: true,
    documentNumberRequired: true,
    frontImageRequired: true,
    backImageRequired: false,
    expiryRequired: false,
    sortOrder: 3
  },
  {
    title: "Police Verification Certificate",
    documentKey: "DRIVER_POLICE_VERIFICATION",
    targetType: "DRIVER",
    isActive: true,
    isRequired: true,
    isEditable: true,
    documentNumberRequired: false,
    frontImageRequired: true,
    backImageRequired: false,
    expiryRequired: true,
    sortOrder: 4
  },
  {
    title: "Profile Photo",
    documentKey: "DRIVER_PROFILE_PHOTO",
    targetType: "DRIVER",
    isActive: true,
    isRequired: true,
    isEditable: true,
    documentNumberRequired: false,
    frontImageRequired: true,
    backImageRequired: false,
    expiryRequired: false,
    sortOrder: 5
  },
  {
    title: "Bank Passbook",
    documentKey: "DRIVER_BANK_DOCUMENT",
    targetType: "DRIVER",
    isActive: true,
    isRequired: true,
    isEditable: true,
    documentNumberRequired: true,
    frontImageRequired: true,
    backImageRequired: false,
    expiryRequired: false,
    sortOrder: 6
  },
  // VEHICLE RULES
  {
    title: "RC Book (Registration Certificate)",
    documentKey: "VEHICLE_RC",
    targetType: "VEHICLE",
    isActive: true,
    isRequired: true,
    isEditable: true,
    documentNumberRequired: true,
    frontImageRequired: true,
    backImageRequired: true,
    expiryRequired: true,
    sortOrder: 1
  },
  {
    title: "Vehicle Insurance",
    documentKey: "VEHICLE_INSURANCE",
    targetType: "VEHICLE",
    isActive: true,
    isRequired: true,
    isEditable: true,
    documentNumberRequired: true,
    frontImageRequired: true,
    backImageRequired: false,
    expiryRequired: true,
    sortOrder: 2
  },
  {
    title: "Pollution Certificate (PUC)",
    documentKey: "VEHICLE_PUC",
    targetType: "VEHICLE",
    isActive: true,
    isRequired: false,
    isEditable: true,
    documentNumberRequired: true,
    frontImageRequired: true,
    backImageRequired: false,
    expiryRequired: true,
    sortOrder: 3
  },
  {
    title: "Vehicle Permit",
    documentKey: "VEHICLE_PERMIT",
    targetType: "VEHICLE",
    isActive: true,
    isRequired: true,
    isEditable: true,
    documentNumberRequired: true,
    frontImageRequired: true,
    backImageRequired: false,
    expiryRequired: true,
    sortOrder: 4
  },
  {
    title: "Vehicle Fitness Certificate",
    documentKey: "VEHICLE_FITNESS",
    targetType: "VEHICLE",
    isActive: true,
    isRequired: false,
    isEditable: true,
    documentNumberRequired: true,
    frontImageRequired: true,
    backImageRequired: false,
    expiryRequired: true,
    sortOrder: 5
  },
  {
    title: "Commercial Road Tax Receipt",
    documentKey: "VEHICLE_ROAD_TAX",
    targetType: "VEHICLE",
    isActive: true,
    isRequired: false,
    isEditable: true,
    documentNumberRequired: true,
    frontImageRequired: true,
    backImageRequired: false,
    expiryRequired: true,
    sortOrder: 6
  }
];

async function main() {
  await prisma.$connect();
  console.log("Connected to database successfully.");

  // Fetch all merchants to seed rules for them
  let merchants = await prisma.merchant.findMany({});
  if (merchants.length === 0) {
    console.log(`No merchants found. Seeding rules for default merchant ID: ${defaultMerchantId}`);
    merchants = [{ merchantId: defaultMerchantId, name: "Default Merchant" }];
  }

  console.log("🧹 Cleaning up old submissions to prevent FK violations...");
  await prisma.merchantDriverDocument.deleteMany({});
  await prisma.merchantVehicleDocument.deleteMany({});

  console.log("🧹 Cleaning up old document rules...");
  await prisma.merchantDocumentRule.deleteMany({});

  console.log(`🌱 Seeding 12 document rules for ${merchants.length} merchant(s)...`);

  for (const merchant of merchants) {
    console.log(`\nMerchant: ${merchant.name || 'SaaS Merchant'} (ID: ${merchant.merchantId})`);
    
    for (const item of documentRulesToSeed) {
      await prisma.$transaction(async (tx) => {
        const rule = await tx.merchantDocumentRule.create({
          data: {
            merchantId: merchant.merchantId,
            name: item.title,
            targetType: item.targetType,
            isActive: item.isActive,
          }
        });

        await tx.merchantDocumentRuleItem.create({
          data: {
            ruleId: rule.ruleId,
            documentKey: item.documentKey,
            title: item.title,
            isRequired: item.isRequired,
            isEditable: item.isEditable,
            documentNumberRequired: item.documentNumberRequired,
            frontImageRequired: item.frontImageRequired,
            backImageRequired: item.backImageRequired,
            expiryRequired: item.expiryRequired,
            sortOrder: item.sortOrder
          }
        });
      }, {
        maxWait: 20000,
        timeout: 30000,
      });
      console.log(` - Created rule: "${item.title}" (${item.targetType})`);
    }
  }

  console.log("\n==================================================");
  console.log("🎉 Successfully cleaned up and seeded new flat document rules!");
  console.log("==================================================");
}

main()
  .catch((error) => {
    console.error("❌ Error seeding document rules:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
