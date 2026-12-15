import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
    console.log("Seeding default SaaS Plans...");

    const defaultPlans = [
        {
            name: "Basic Plan",
            slug: "basic-plan",
            description: "Perfect for starting operations with web management panel.",
            price: 100.00,
            durationInDays: 30,
            webAccess: true,
            appAccess: false,
            includedSmsTokens: 500,
            includedGoogleTokens: 1000,
            services: ["LOCAL_RIDE"],
            status: "ACTIVE"
        },
        {
            name: "Pro Plan",
            slug: "pro-plan",
            description: "Empower your operations with full web + mobile app access and premium services.",
            price: 300.00,
            durationInDays: 30,
            webAccess: true,
            appAccess: true,
            includedSmsTokens: 2000,
            includedGoogleTokens: 5000,
            services: ["LOCAL_RIDE", "RENTAL", "AIRPORT"],
            status: "ACTIVE"
        },
        {
            name: "Enterprise Plan",
            slug: "enterprise-plan",
            description: "Unmatched scaling power with web, mobile, custom token limits, and all services.",
            price: 500.00,
            durationInDays: 30,
            webAccess: true,
            appAccess: true,
            includedSmsTokens: 5000,
            includedGoogleTokens: 10000,
            services: ["LOCAL_RIDE", "RENTAL", "AIRPORT", "OUTSTATION", "PARCEL"],
            status: "ACTIVE"
        }
    ];

    for (const plan of defaultPlans) {
        await prisma.saaSPlan.upsert({
            where: { slug: plan.slug },
            update: plan,
            create: plan
        });
        console.log(`Plan upserted: ${plan.name}`);
    }

    console.log("Default SaaS Plans seeded successfully!");
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
