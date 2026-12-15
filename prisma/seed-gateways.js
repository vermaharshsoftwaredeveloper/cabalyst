import prisma from '../src/api/v1/config/db.js';

const GATEWAYS = [
    {
        name: 'Razorpay',
        code: 'razorpay',
        logo: 'https://cdn.razorpay.com/logo.svg',
        credentialSchema: [
            { key: 'keyId', label: 'Key ID', type: 'text', required: true, placeholder: 'e.g. rzp_test_L2Vv...' },
            { key: 'keySecret', label: 'Key Secret', type: 'password', required: true, placeholder: 'Enter Key Secret' },
            { key: 'accountNumber', label: 'RazorpayX Source Account Number (for Driver Payouts)', type: 'text', required: false, placeholder: 'e.g. 78787800XXXXXXXX' },
            { key: 'webhookSecret', label: 'Webhook Secret', type: 'password', required: false, placeholder: 'Enter Webhook Secret (for verifications)' }
        ]
    },
    {
        name: 'PayU Money',
        code: 'payumoney',
        logo: 'https://www.payu.in/images/logo.png',
        credentialSchema: [
            { key: 'merchantKey', label: 'Merchant Key', type: 'text', required: true, placeholder: 'Enter Merchant Key' },
            { key: 'merchantSalt', label: 'Merchant Salt', type: 'password', required: true, placeholder: 'Enter Merchant Salt' },
            { key: 'environment', label: 'Environment (sandbox / production)', type: 'text', required: true, placeholder: 'Enter sandbox or production' }
        ]
    },
    {
        name: 'PhonePe',
        code: 'phonepe',
        logo: 'https://www.phonepe.com/assets/images/logo.png',
        credentialSchema: [
            { key: 'merchantId', label: 'Merchant ID', type: 'text', required: true, placeholder: 'Enter Merchant ID' },
            { key: 'saltKey', label: 'Salt Key', type: 'password', required: true, placeholder: 'Enter Salt Key' },
            { key: 'saltIndex', label: 'Salt Index', type: 'text', required: false, placeholder: 'e.g. 1' },
            { key: 'environment', label: 'Environment (sandbox / production)', type: 'text', required: true, placeholder: 'Enter sandbox or production' }
        ]
    },
    {
        name: 'Cashfree',
        code: 'cashfree',
        logo: 'https://www.cashfree.com/images/logo.png',
        credentialSchema: [
            { key: 'appId', label: 'App ID', type: 'text', required: true, placeholder: 'Enter App ID' },
            { key: 'secretKey', label: 'Secret Key', type: 'password', required: true, placeholder: 'Enter Secret Key' },
            { key: 'environment', label: 'Environment (sandbox / production)', type: 'text', required: true, placeholder: 'Enter sandbox or production' }
        ]
    },
    {
        name: 'Easebuzz',
        code: 'easebuzz',
        logo: 'https://easebuzz.in/static/images/logo.png',
        credentialSchema: [
            { key: 'key', label: 'Merchant Key / Key', type: 'text', required: true, placeholder: 'Enter Merchant Key' },
            { key: 'salt', label: 'Salt', type: 'password', required: true, placeholder: 'Enter Salt' },
            { key: 'environment', label: 'Environment (sandbox / production)', type: 'text', required: true, placeholder: 'Enter sandbox or production' }
        ]
    }
];

const seedGateways = async () => {
    try {
        console.log('Connecting to database...');
        await prisma.$connect();
        
        console.log('Seeding payment gateways...');
        let count = 0;
        for (const gateway of GATEWAYS) {
            await prisma.paymentGateway.upsert({
                where: { code: gateway.code },
                update: {
                    name: gateway.name,
                    logo: gateway.logo,
                    credentialSchema: gateway.credentialSchema
                },
                create: {
                    name: gateway.name,
                    code: gateway.code,
                    logo: gateway.logo,
                    credentialSchema: gateway.credentialSchema
                }
            });
            count++;
        }
        console.log(`Successfully seeded ${count} payment gateways.`);
    } catch (error) {
        console.error('Seed payment gateways failed:', error);
        process.exitCode = 1;
    } finally {
        await prisma.$disconnect();
    }
};

await seedGateways();
