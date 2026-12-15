import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export const MASTER_LEAD_FIELDS = [
  {
    fieldKey: 'customerName',
    label: 'Customer Name',
    description: 'Name of the website visitor who submitted the enquiry',
    isRequired: true,
    defaultShowInForm: true,
    displayOrder: 1,
  },
  {
    fieldKey: 'phoneNumber',
    label: 'Phone Number',
    description: 'Direct contact phone number from the form',
    isRequired: true,
    defaultShowInForm: true,
    displayOrder: 2,
  },
  {
    fieldKey: 'email',
    label: 'Email Address',
    description: 'Visitor email address for replying to enquiry',
    isRequired: false,
    defaultShowInForm: true,
    displayOrder: 3,
  },
  {
    fieldKey: 'cityFrom',
    label: 'From City',
    description: 'Originating city for the cab service',
    isRequired: false,
    defaultShowInForm: true,
    displayOrder: 4,
  },
  {
    fieldKey: 'cityTo',
    label: 'To City',
    description: 'Destination city for the cab service',
    isRequired: false,
    defaultShowInForm: true,
    displayOrder: 5,
  },
  {
    fieldKey: 'message',
    label: 'Message / Query',
    description: 'Detailed message or inquiry from the visitor',
    isRequired: false,
    defaultShowInForm: true,
    displayOrder: 6,
  },
];

export const SAMPLE_LEADS = [
  {
    enquiryId: 'ENQ-9201',
    customerName: 'Aarav Sharma',
    phoneNumber: '9820156789',
    email: 'aarav.sharma@gmail.com',
    cityFrom: 'Mumbai',
    cityTo: 'Bangalore',
    message: 'Looking for daily employee cabs for our 50-person team',
    isOtpVerified: true,
    status: 'NEW',
  },
  {
    enquiryId: 'ENQ-9202',
    customerName: 'Meera Nair',
    phoneNumber: '9845112233',
    email: 'meera.nair@yahoo.co.in',
    cityFrom: 'Bangalore',
    cityTo: 'Mysore',
    message: 'We need 6 Innova cars and 2 Tempo Travellers for a wedding fleet',
    isOtpVerified: true,
    status: 'NEW',
  },
  {
    enquiryId: 'ENQ-9203',
    customerName: 'Rajesh Khandelwal',
    phoneNumber: '9414088990',
    email: 'rajesh.khandelwal@outlook.com',
    cityFrom: 'Jaipur',
    cityTo: 'Ranthambore',
    message: 'Can you customize the Rajasthan tour package to include Ranthambore?',
    isOtpVerified: true,
    status: 'NEW',
  },
  {
    enquiryId: 'ENQ-9204',
    customerName: 'Pooja Deshmukh',
    phoneNumber: '9822045612',
    email: 'pooja.d@innovatetech.io',
    cityFrom: 'Mumbai',
    cityTo: 'Pune',
    message: 'Do you offer late night scheduled airport pickups from Mumbai Intl?',
    isOtpVerified: true,
    status: 'NEW',
  },
];

async function main() {
  console.log('🚀 Seeding Master Lead Fields...');

  const activeFieldKeys = MASTER_LEAD_FIELDS.map((f) => f.fieldKey);

  // Clean up any old/stale master fields not in active MASTER_LEAD_FIELDS
  await prisma.merchantLeadField.deleteMany({
    where: { fieldKey: { notIn: activeFieldKeys } },
  });
  await prisma.leadMasterField.deleteMany({
    where: { fieldKey: { notIn: activeFieldKeys } },
  });

  for (const field of MASTER_LEAD_FIELDS) {
    await prisma.leadMasterField.upsert({
      where: { fieldKey: field.fieldKey },
      update: {
        label: field.label,
        description: field.description,
        isRequired: field.isRequired,
        defaultShowInForm: field.defaultShowInForm,
        displayOrder: field.displayOrder,
      },
      create: field,
    });
  }
  console.log(`✅ Seeded ${MASTER_LEAD_FIELDS.length} Master Lead Fields`);

  // Initialize for all active merchants
  const merchants = await prisma.merchant.findMany({
    where: { isDeleted: false },
    select: { merchantId: true, name: true },
  });

  console.log(`🏢 Setting up lead fields for ${merchants.length} merchants...`);

  for (const merchant of merchants) {
    // 1. Merchant Lead Setting
    await prisma.merchantLeadSetting.upsert({
      where: { merchantId: merchant.merchantId },
      update: {},
      create: {
        merchantId: merchant.merchantId,
        verifyViaOtp: false,
      },
    });

    // 2. Merchant Lead Fields
    for (const field of MASTER_LEAD_FIELDS) {
      await prisma.merchantLeadField.upsert({
        where: {
          merchantId_fieldKey: {
            merchantId: merchant.merchantId,
            fieldKey: field.fieldKey,
          },
        },
        update: {
          displayOrder: field.displayOrder,
        },
        create: {
          merchantId: merchant.merchantId,
          fieldKey: field.fieldKey,
          showInForm: field.defaultShowInForm,
          isRequired: field.isRequired,
          displayOrder: field.displayOrder,
        },
      });
    }

    // 3. Seed sample leads if merchant has none
    const existingCount = await prisma.lead.count({
      where: { merchantId: merchant.merchantId },
    });

    if (existingCount === 0) {
      for (const sample of SAMPLE_LEADS) {
        await prisma.lead.create({
          data: {
            ...sample,
            merchantId: merchant.merchantId,
          },
        });
      }
      console.log(`  └─ Created ${SAMPLE_LEADS.length} sample leads for merchant: ${merchant.name || merchant.merchantId}`);
    }
  }

  console.log('🎉 Lead fields and sample leads seeding complete!');
}

main()
  .catch((e) => {
    console.error('❌ Seeding failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
