# Payment Gateway Integration & Extensibility Guide

This backend project implements a decoupled, multi-tenant payment gateway architecture based on the **Factory** and **Adapter** design patterns. This guide outlines how the system is structured and how you can add any future payment gateway.

---

## 1. Directory Structure

All files related to payment processing are placed in dedicated modular folders:

```
src/api/v1/
├── utils/
│   └── crypto.js                   # AES-256-GCM Credential encryption/decryption
├── services/
│   └── payment/
│       ├── paymentFactory.js       # Resolves concrete adapter instances dynamically
│       ├── payment.service.js      # Processes checkout, refunds, and webhooks
│       ├── merchantPayment.service.js # Manages merchant configuration forms & connection tests
│       └── gateways/
│           ├── base.gateway.js     # Standard gateway adapter contract interface
│           ├── razorpay.gateway.js # Razorpay integration class
│           ├── payumoney.gateway.js# PayU Money stub
│           ├── phonepe.gateway.js  # PhonePe stub
│           ├── cashfree.gateway.js # Cashfree stub
│           └── easebuzz.gateway.js # Easebuzz stub
```

---

## 2. Step-by-Step: Adding a New Payment Gateway

To add a new payment gateway (e.g. `Stripe` or `Easebuzz` production integration), follow these 4 steps:

### Step 2.1: Implement the Gateway Class

Create a new file in `src/api/v1/services/payment/gateways/<gatewayCode>.gateway.js` that extends `BaseGateway` and implements all interface methods.

Example for `stripe.gateway.js`:
```javascript
import BaseGateway from './base.gateway.js';
import axios from 'axios';
import crypto from 'crypto';

export default class StripeGateway extends BaseGateway {
    constructor(credentials = {}) {
        super(credentials);
        this.secretKey = credentials.secretKey;
        this.webhookSecret = credentials.webhookSecret;

        if (!this.secretKey) {
            throw new Error('Stripe configuration requires secretKey.');
        }
    }

    // 1. Test credentials connection
    async testConnection() {
        try {
            // Hit Stripe balance API to check key validity
            await axios.get('https://api.stripe.com/v1/balance', {
                headers: { Authorization: `Bearer ${this.secretKey}` }
            });
            return { success: true, message: 'Stripe connection verified.' };
        } catch (error) {
            return { success: false, message: `Stripe verification failed: ${error.message}` };
        }
    }

    // 2. Create Order / Payment Intent Session
    async createOrder(amount, currency = 'USD', bookingId, metadata = {}) {
        // Implement Stripe Payment Intent creation logic...
    }

    // 3. Verify client payment
    async verifyPayment(payload) {
        // Implement signature or session verification...
    }

    // 4. Handle refund
    async refund(transactionId, amount, reason = '') {
        // Implement refund request...
    }

    // 5. Verify webhook signature and extract status
    async verifyWebhook(payload, signature, headers = {}) {
        // Implement Stripe webhook verification...
    }
}
```

### Step 2.2: Register the Adapter in the Factory

Open `src/api/v1/services/payment/paymentFactory.js`, import your new gateway class, and add it to the `GATEWAY_REGISTRY` object:

```diff
import RazorpayGateway from './gateways/razorpay.gateway.js';
+import StripeGateway from './gateways/stripe.gateway.js';

const GATEWAY_REGISTRY = {
    razorpay: RazorpayGateway,
+   stripe: StripeGateway,
};
```

### Step 2.3: Register Gateway & UI Schema in the Database

Add a seed entry in `prisma/seed-gateways.js` defining the gateway name, unique code, logo, and the fields that the frontend needs to render.

Example schema definition:
```javascript
{
    name: 'Stripe',
    code: 'stripe',
    logo: 'https://stripe.com/logo.svg',
    credentialSchema: [
        { key: 'secretKey', label: 'Secret Key', type: 'password', required: true, placeholder: 'sk_test_...' },
        { key: 'webhookSecret', label: 'Webhook Signing Secret', type: 'password', required: false, placeholder: 'whsec_...' }
    ]
}
```
Run the seed command:
```bash
node prisma/seed-gateways.js
```

### Step 2.4: Handle Webhook Specific Routing (Optional)

If the gateway uses a custom signature header (e.g. `stripe-signature`), update the signature header resolver inside `src/api/v1/controller/common/paymentWebhook.controller.js`:

```javascript
let signature = '';
if (gatewayCode === 'razorpay') {
    signature = req.headers['x-razorpay-signature'];
} else if (gatewayCode === 'stripe') {
    signature = req.headers['stripe-signature'];
} else {
    signature = req.headers['x-payment-signature'] || req.headers['signature'] || '';
}
```

---

## 3. How to Deploy & Setup

1. **Environment Variables**: Add your decryption key to `.env`:
   ```env
   PAYMENT_ENCRYPTION_KEY="your_secure_random_hash_key"
   ```
2. **Migrations**: Run the database migration script:
   ```bash
   npx prisma migrate dev --name add_payment_gateway_architecture
   ```
3. **Database Seeding**: Populate the payment gateway master schemas:
   ```bash
   node prisma/seed-gateways.js
   ```
