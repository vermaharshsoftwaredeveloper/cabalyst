# API Token Tracking Implementation Plan

## Overview
Currently, the backend allocates API limits (Google Maps & SMS) based on a Merchant's subscription plan, but does not deduct tokens when actual API requests are made. The `googleApiTokenBalance` and `smsTokenBalance` on the `Merchant` database record remain untouched.

This plan details how to implement real-time consumption tracking for these tokens so that `/v1/merchant/wallet/token-usage` reflects accurate, live data.

## Step 1: Create a Token Tracking Service
Instead of writing database deduction logic directly inside every route, create a centralized, reusable utility service.

**Create a new file:** `src/api/v1/services/tokenTracking.service.js`

```javascript
import prisma from "../../../config/db.js";

/**
 * Deducts Google API tokens from a merchant's balance.
 * @param {string} merchantId 
 * @param {number} tokenCount - Number of API hits to deduct (default 1)
 */
export const consumeGoogleTokens = async (merchantId, tokenCount = 1) => {
    try {
        // Find merchant and check balance (optional: handle insufficient balance)
        const merchant = await prisma.merchant.findUnique({
            where: { merchantId },
            select: { googleApiTokenBalance: true }
        });

        if (merchant && merchant.googleApiTokenBalance > 0) {
            await prisma.merchant.update({
                where: { merchantId },
                data: {
                    googleApiTokenBalance: { 
                        decrement: Math.min(tokenCount, merchant.googleApiTokenBalance) 
                    }
                }
            });
        } else {
            // TODO: Decide business logic when tokens hit 0 
            // e.g., Throw error, send warning email, or allow overage billing
            console.warn(`Merchant ${merchantId} has run out of Google API tokens!`);
        }
    } catch (error) {
        console.error("Failed to deduct Google tokens:", error);
    }
};

/**
 * Deducts SMS tokens from a merchant's balance.
 * @param {string} merchantId 
 * @param {number} tokenCount - Number of SMS segments sent (default 1)
 */
export const consumeSmsTokens = async (merchantId, tokenCount = 1) => {
    try {
        const merchant = await prisma.merchant.findUnique({
            where: { merchantId },
            select: { smsTokenBalance: true }
        });

        if (merchant && merchant.smsTokenBalance > 0) {
            await prisma.merchant.update({
                where: { merchantId },
                data: {
                    smsTokenBalance: { 
                        decrement: Math.min(tokenCount, merchant.smsTokenBalance) 
                    }
                }
            });
        } else {
            console.warn(`Merchant ${merchantId} has run out of SMS tokens!`);
        }
    } catch (error) {
        console.error("Failed to deduct SMS tokens:", error);
    }
};
```

## Step 2: Implement Wrappers for Third-Party APIs
Find the files in the codebase where `@googlemaps/google-maps-services-js` and your SMS provider (via `axios` or SDK) are called.

### For Google Maps
If you have a Google Maps helper (e.g., `src/api/v1/utils/googleMaps.util.js`), inject the tracking service:

```javascript
import { consumeGoogleTokens } from "../services/tokenTracking.service.js";

export const getDistanceAndDuration = async (origin, destination, merchantId) => {
    // 1. Call standard Google Maps API
    const response = await client.distancematrix({ ... });
    
    // 2. Track usage after successful API hit
    if (merchantId) {
        // Wait asynchronously to not slow down the user's response
        consumeGoogleTokens(merchantId, 1).catch(err => console.error(err));
    }

    return response.data;
};
```

### For SMS Service
If you have an SMS utility (e.g., `src/api/v1/utils/sms.util.js`):

```javascript
import { consumeSmsTokens } from "../services/tokenTracking.service.js";

export const sendOtpSms = async (phoneNumber, otp, merchantId) => {
    // 1. Send SMS via provider
    const response = await smsProvider.send({ to: phoneNumber, body: `Your OTP is ${otp}` });
    
    // 2. Track usage
    if (merchantId) {
        // Calculate number of SMS segments if message is long
        const segments = Math.ceil(response.body.length / 160); 
        consumeSmsTokens(merchantId, segments).catch(err => console.error(err));
    }
    
    return response;
};
```

## Step 3: Enforce Hard Limits (Optional but Recommended)
Right now, the logic above warns when a balance hits `0`. Depending on business requirements, you may want to completely **block** API usage when tokens run out. 

To do this:
1. Update the `consumeGoogleTokens` to throw an error if the balance is `0`.
2. Wrap your routing/booking APIs in a `try/catch` that intercepts this specific error and returns a clean error to the Merchant/User (e.g., *"API Quota Exceeded. Please recharge your wallet."*).

## Step 4: Add Audit Logs (Optional)
Since API consumption costs money, merchants may want to see a history of *when* their tokens were consumed. 
You can expand the Tracking Service to write a record to a new `TokenConsumptionLog` table in Prisma if deep transparency is needed.
