import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const SAMPLE_PACKAGES = [
  {
    name: "Manali & Solang Valley Adventure",
    imageUrl: "https://images.unsplash.com/photo-1626621341517-bbf3d9990a23",
    duration: "3N/4D",
    startingPrice: 11999,
    stateName: "Himachal Pradesh",
    stateCode: "HP",
    placesCovered: "Manali, Solang Valley, Rohtang Pass, Kasol",
    description: "Experience snowcapped Himalayan peaks, river rafting in Beas, and scenic camping in Kasol.",
    status: "ACTIVE",
    createdAt: new Date("2026-11-01T10:00:00.000Z"),
  },
  {
    name: "Royal Rajasthan Heritage & Desert",
    imageUrl: "https://images.unsplash.com/photo-1599661046289-e31897846e41",
    duration: "4N/5D",
    startingPrice: 18500,
    stateName: "Rajasthan",
    stateCode: "RJ",
    placesCovered: "Jaipur, Jodhpur, Udaipur, Jaisalmer",
    description: "Discover royal palaces, majestic desert forts, camel safaris, and vibrant Rajasthani culture.",
    status: "ACTIVE",
    createdAt: new Date("2026-11-02T10:00:00.000Z"),
  },
  {
    name: "Goa Beach & Sunshine Getaway",
    imageUrl: "https://images.unsplash.com/photo-1512343879784-a960bf40e7f2",
    duration: "2N/3D",
    startingPrice: 8999,
    stateName: "Goa",
    stateCode: "GA",
    placesCovered: "Baga Beach, Calangute, Fort Aguada, Dudhsagar Falls",
    description: "Relax on sun-kissed beaches, explore Portuguese heritage, and enjoy thrilling watersports in Goa.",
    status: "ACTIVE",
    createdAt: new Date("2026-11-03T10:00:00.000Z"),
  },
  {
    name: "Kerala Backwaters & Munnar Hills",
    imageUrl: "https://images.unsplash.com/photo-1602216056096-3b40cc0c9944",
    duration: "4N/5D",
    startingPrice: 16400,
    stateName: "Kerala",
    stateCode: "KL",
    placesCovered: "Munnar, Alleppey, Kochi, Thekkady",
    description: "Cruise the serene Alleppey backwaters on a traditional houseboat and explore lush Munnar tea estates.",
    status: "ACTIVE",
    createdAt: new Date("2026-11-05T10:00:00.000Z"),
  },
  {
    name: "Golden Triangle Express (Delhi - Agra - Jaipur)",
    imageUrl: "https://images.unsplash.com/photo-1564507592333-c60657eea523",
    duration: "3N/4D",
    startingPrice: 13500,
    stateName: "Uttar Pradesh",
    stateCode: "UP",
    placesCovered: "Delhi, Agra, Fatehpur Sikri, Jaipur",
    description: "Visit the iconic Taj Mahal, Agra Fort, Fatehpur Sikri, and the historic pink city of Jaipur.",
    status: "ACTIVE",
    createdAt: new Date("2026-11-06T10:00:00.000Z"),
  },
];

async function main() {
  console.log('🚀 Seeding Tour Packages...');

  // Get default country
  const existingState = await prisma.state.findFirst();
  const countryId = existingState?.countryId || 'IN';

  // Ensure states exist
  const stateMap = new Map();
  for (const pkg of SAMPLE_PACKAGES) {
    let state = await prisma.state.findFirst({
      where: { name: { equals: pkg.stateName, mode: 'insensitive' } },
    });

    if (!state) {
      const stateId = `state_${pkg.stateCode.toLowerCase()}`;
      state = await prisma.state.create({
        data: {
          id: stateId,
          name: pkg.stateName,
          code: pkg.stateCode,
          countryId,
        },
      });
      console.log(`  └─ Created State: ${pkg.stateName}`);
    }
    stateMap.set(pkg.stateName, state.id);
  }

  // Seed for all active merchants
  const merchants = await prisma.merchant.findMany({
    where: { isDeleted: false },
    select: { merchantId: true, name: true },
  });

  console.log(`🏢 Checking tour packages for ${merchants.length} merchants...`);

  for (const merchant of merchants) {
    const existingCount = await prisma.tourPackage.count({
      where: { merchantId: merchant.merchantId },
    });

    if (existingCount === 0) {
      for (const sample of SAMPLE_PACKAGES) {
        await prisma.tourPackage.create({
          data: {
            merchantId: merchant.merchantId,
            name: sample.name,
            imageUrl: sample.imageUrl,
            duration: sample.duration,
            startingPrice: sample.startingPrice,
            stateId: stateMap.get(sample.stateName) || null,
            placesCovered: sample.placesCovered,
            description: sample.description,
            status: sample.status,
            createdAt: sample.createdAt,
          },
        });
      }
      console.log(`  └─ Seeded ${SAMPLE_PACKAGES.length} tour packages for merchant: ${merchant.name || merchant.merchantId}`);
    }
  }

  console.log('🎉 Tour packages seeding complete!');
}

main()
  .catch((e) => {
    console.error('❌ Seeding failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

