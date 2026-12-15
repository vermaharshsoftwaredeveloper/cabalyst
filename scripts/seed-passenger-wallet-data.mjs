import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';

const prisma = new PrismaClient();

const TARGET_UID = 'a791c52a-fc4b-4c01-8e8f-f1ee2042d654';
const TARGET_MERCHANT_ID = '297c95a0-9fe7-4816-ab96-a028ced32b99';

async function seedWalletData() {
    try {
        console.log(`\n🚀 Seeding Wallet Data for User: ${TARGET_UID}, Merchant: ${TARGET_MERCHANT_ID}...`);

        // 1. Verify User exists
        const user = await prisma.user.findUnique({
            where: { uid: TARGET_UID },
            include: { wallet: true },
        });

        if (!user) {
            console.error(`❌ User with UID ${TARGET_UID} not found.`);
            process.exit(1);
        }

        console.log(`✅ User found: "${user.fullName || 'Passenger'}" (${user.email || user.phoneNo})`);

        // 2. Upsert Wallet for User
        const walletBalance = 1050.00;
        const wallet = await prisma.wallet.upsert({
            where: { userId: TARGET_UID },
            update: {
                balance: walletBalance,
            },
            create: {
                id: randomUUID(),
                userId: TARGET_UID,
                balance: walletBalance,
            },
        });

        console.log(`✅ Wallet created/updated with balance: ₹${wallet.balance} (Wallet ID: ${wallet.id})`);

        // 3. Clean up existing test transactions for this wallet
        await prisma.walletTransaction.deleteMany({
            where: {
                walletId: wallet.id,
                description: { contains: '[WALLET_SEED]' },
            },
        });

        // 4. Create realistic transactions that sum up to 1050
        // +1500 Top-up, -350 Ride, +100 Promo, -200 Ride = +1050 Balance
        const transactions = [
            {
                amount: 1500.00,
                type: 'CREDIT',
                status: 'COMPLETED',
                description: '[WALLET_SEED] Wallet Top-up via UPI',
                referenceType: 'MANUAL',
                createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 5), // 5 days ago
            },
            {
                amount: 350.00,
                type: 'DEBIT',
                status: 'COMPLETED',
                description: '[WALLET_SEED] Paid for Ride #BK-101',
                referenceType: 'BOOKING',
                createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 3), // 3 days ago
            },
            {
                amount: 100.00,
                type: 'CREDIT',
                status: 'COMPLETED',
                description: '[WALLET_SEED] Promotional Cashback Credit',
                referenceType: 'PROMO',
                createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 2), // 2 days ago
            },
            {
                amount: 200.00,
                type: 'DEBIT',
                status: 'COMPLETED',
                description: '[WALLET_SEED] Paid for Ride #BK-102',
                referenceType: 'BOOKING',
                createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 1), // 1 day ago
            },
        ];

        for (const tx of transactions) {
            await prisma.walletTransaction.create({
                data: {
                    id: randomUUID(),
                    walletId: wallet.id,
                    amount: tx.amount,
                    type: tx.type,
                    status: tx.status,
                    description: tx.description,
                    referenceType: tx.referenceType,
                    createdAt: tx.createdAt,
                },
            });
            console.log(`✅ Seeded transaction: ${tx.type} ₹${tx.amount} (${tx.description})`);
        }

        console.log('\n🎉 ALL WALLET TEST DATA SEEDED SUCCESSFULLY!\n');
    } catch (error) {
        console.error('❌ Error seeding wallet data:', error);
    } finally {
        await prisma.$disconnect();
    }
}

seedWalletData();
