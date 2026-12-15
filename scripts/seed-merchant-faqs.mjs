import prisma from '../src/api/v1/config/db.js';

const MERCHANT_ID = '297c95a0-9fe7-4816-ab96-a028ced32b99';

const sampleFaqs = [
  {
    id: `FAQ-${MERCHANT_ID.slice(0, 4).toUpperCase()}-GEN-01`,
    merchantId: MERCHANT_ID,
    question: 'How do I contact customer support?',
    answer: 'You can reach customer support 24/7 through the Help section in your app, or by calling support at 111222333555 or emailing support@nis.in.',
    category: 'general',
    displayOrder: 1,
  },
  {
    id: `FAQ-${MERCHANT_ID.slice(0, 4).toUpperCase()}-GEN-02`,
    merchantId: MERCHANT_ID,
    question: 'What cities is Cabalyst available in?',
    answer: 'Cabalyst operates across major metropolitan and regional areas. Check your pickup location to confirm service coverage.',
    category: 'general',
    displayOrder: 2,
  },
  {
    id: `FAQ-${MERCHANT_ID.slice(0, 4).toUpperCase()}-PAY-01`,
    merchantId: MERCHANT_ID,
    question: 'What payment methods can I use?',
    answer: 'We support multiple payment methods including Cabalyst Wallet, UPI, Cash, Debit Cards, and Credit Cards.',
    category: 'payment',
    displayOrder: 1,
  },
  {
    id: `FAQ-${MERCHANT_ID.slice(0, 4).toUpperCase()}-PAY-02`,
    merchantId: MERCHANT_ID,
    question: 'How does Wallet refund work if a ride is cancelled?',
    answer: 'If you paid using your Cabalyst Wallet and the ride was cancelled, the fare is immediately credited back to your wallet balance without any deduction.',
    category: 'payment',
    displayOrder: 2,
  },
  {
    id: `FAQ-${MERCHANT_ID.slice(0, 4).toUpperCase()}-RIDE-01`,
    merchantId: MERCHANT_ID,
    question: 'Can I cancel a ride after booking?',
    answer: 'Yes, rides can be cancelled before pickup. Free cancellation is available within the first 5 minutes of driver assignment.',
    category: 'rides',
    displayOrder: 1,
  },
  {
    id: `FAQ-${MERCHANT_ID.slice(0, 4).toUpperCase()}-RIDE-02`,
    merchantId: MERCHANT_ID,
    question: 'How do I share my live ride status with friends or family?',
    answer: 'Tap the "Share Trip" icon on your active ride tracking screen to send a live GPS tracking link to your contacts via WhatsApp or SMS.',
    category: 'rides',
    displayOrder: 2,
  },
  {
    id: `FAQ-${MERCHANT_ID.slice(0, 4).toUpperCase()}-ACC-01`,
    merchantId: MERCHANT_ID,
    question: 'How do I update my profile or phone number?',
    answer: 'Go to Profile > Edit Profile to update your name, photo, and emergency contacts. Phone number changes require OTP verification.',
    category: 'account',
    displayOrder: 1,
  },
  {
    id: `FAQ-${MERCHANT_ID.slice(0, 4).toUpperCase()}-ACC-02`,
    merchantId: MERCHANT_ID,
    question: 'How do I temporarily deactivate my account?',
    answer: 'Navigate to Settings and toggle the Account Active switch off. You can reactivate anytime by logging back in.',
    category: 'account',
    displayOrder: 2,
  },
  {
    id: `FAQ-${MERCHANT_ID.slice(0, 4).toUpperCase()}-SAF-01`,
    merchantId: MERCHANT_ID,
    question: 'What safety features are available during my trip?',
    answer: 'Every trip features OTP ride verification, 24/7 GPS tracking, driver background verification, and a 1-tap SOS Emergency button.',
    category: 'safety',
    displayOrder: 1,
  },
  {
    id: `FAQ-${MERCHANT_ID.slice(0, 4).toUpperCase()}-SAF-02`,
    merchantId: MERCHANT_ID,
    question: 'What happens when I trigger the Emergency SOS button?',
    answer: 'Triggering SOS instantly alerts your registered emergency contacts with your live location and notifies our 24/7 safety dispatch team.',
    category: 'safety',
    displayOrder: 2,
  },
];

async function seedFaqs() {
  console.log('Seeding FAQs for merchant:', MERCHANT_ID);

  for (const faq of sampleFaqs) {
    await prisma.cmsFaq.upsert({
      where: { id: faq.id },
      update: {
        question: faq.question,
        answer: faq.answer,
        category: faq.category,
        displayOrder: faq.displayOrder,
      },
      create: faq,
    });
  }

  const count = await prisma.cmsFaq.count({ where: { merchantId: MERCHANT_ID } });
  console.log(`Seeded FAQs successfully! Total FAQs for merchant: ${count}`);
  process.exit(0);
}

seedFaqs().catch((e) => {
  console.error('Error seeding FAQs:', e);
  process.exit(1);
});
