import prisma from '../src/api/v1/config/db.js';

async function seedTourPackageEnquiries() {
  console.log('--- Seeding Tour Package Enquiries ---');

  const packages = await prisma.tourPackage.findMany({
    take: 3,
    orderBy: { createdAt: 'desc' },
  });

  if (packages.length === 0) {
    console.log('No tour packages found to seed enquiries for.');
    return;
  }

  const sampleEnquiries = [
    {
      enquiryId: 'PKG-9201',
      customerName: 'Rahul Sharma',
      phoneNumber: '+919876543210',
      email: 'rahul.sharma@example.com',
      travelDate: new Date('2026-12-25'),
      numberOfTravellers: 4,
      pickupLocation: 'Delhi Airport T3',
      message: 'Looking for a private SUV with hotel stay included.',
      status: 'NEW',
    },
    {
      enquiryId: 'PKG-9202',
      customerName: 'Priya Patel',
      phoneNumber: '+919823456789',
      email: 'priya.patel@gmail.com',
      travelDate: new Date('2026-12-30'),
      numberOfTravellers: 2,
      pickupLocation: 'Goa Airport (Dabolim)',
      message: 'Need beachside cottage and airport cab pickup.',
      status: 'CONTACTED',
    },
    {
      enquiryId: 'PKG-9203',
      customerName: 'Amit Verma',
      phoneNumber: '+919911223344',
      email: 'amit.verma@corp.com',
      travelDate: new Date('2027-01-15'),
      numberOfTravellers: 3,
      pickupLocation: 'New Delhi Railway Station',
      message: 'English speaking guide required for Taj Mahal and Agra Fort.',
      status: 'CONVERTED',
    },
  ];

  for (let i = 0; i < sampleEnquiries.length; i++) {
    const pkg = packages[i % packages.length];
    const data = sampleEnquiries[i];

    const existing = await prisma.tourPackageEnquiry.findFirst({
      where: { enquiryId: data.enquiryId, merchantId: pkg.merchantId },
    });

    if (!existing) {
      await prisma.tourPackageEnquiry.create({
        data: {
          ...data,
          merchantId: pkg.merchantId,
          packageId: pkg.id,
        },
      });
      console.log(`Created enquiry ${data.enquiryId} for package "${pkg.name}"`);
    } else {
      console.log(`Enquiry ${data.enquiryId} already exists`);
    }
  }

  console.log('--- Tour Package Enquiries Seed Completed ---');
}

seedTourPackageEnquiries()
  .catch(console.error)
  .finally(() => prisma.$disconnect());

