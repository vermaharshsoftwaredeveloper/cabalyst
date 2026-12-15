import prisma from "../../../../v1/config/db.js";
import { returnFormatter } from "../../../../v1/formatters/common.formatter.js";
import { formatPlanResponse } from "../../../formatters/admin/entitlement/plan/plan.formatter.js";
import { activateMerchantSubscriptionHelper } from "../../../../v1/helper/merchant/subscription/merchantSubscription.helper.js";
import { checkAndTriggerWalletAutoTopup } from "../../../../v1/helper/merchant/wallet/merchantWalletAutoPay.helper.js";
import axios from "axios";
import crypto from "crypto";
import { generateSaaSInvoicePdf } from "../../../../v1/helper/common/pdf/saasInvoicePdf.helper.js";
import { sendMerchantPlanAssignedEmail } from "../../../../v1/utills/mail.js";

const saasPlanSelect = {
    id: true,
    name: true,
    slug: true,
    description: true,
    price: true,
    durationInDays: true,
    monthlyPrice: true,
    yearlyPrice: true,
    webAccess: true,
    appAccess: true,
    includedSmsTokens: true,
    includedGoogleTokens: true,
    includedStorageMb: true,
    includedCallMins: true,
    services: true,
    status: true,
    createdAt: true,
    updatedAt: true
};

const getRazorpayConfig = async () => {
    let keyId = process.env.RAZORPAY_KEY_ID;
    let keySecret = process.env.RAZORPAY_KEY_SECRET;
    let webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

    if (!keyId || !keySecret) {
        const adminSetting = await prisma.adminSetting.findFirst().catch(() => null);
        if (adminSetting?.razorpayKeyId && adminSetting?.razorpayKeySecret) {
            keyId = adminSetting.razorpayKeyId;
            keySecret = adminSetting.razorpayKeySecret;
        }
    }

    keyId = keyId ? String(keyId).trim() : 'rzp_test_PlatformWalletKey';
    keySecret = keySecret ? String(keySecret).trim() : 'PlatformWalletSecret';
    webhookSecret = webhookSecret ? String(webhookSecret).trim() : 'PlatformWalletSecret';

    const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const client = axios.create({
        baseURL: 'https://api.razorpay.com/v1',
        headers: {
            Authorization: `Basic ${authHeader}`,
            'Content-Type': 'application/json'
        }
    });

    return { keyId, keySecret, webhookSecret, client };
};

// 1. Browse available SaaS plans
export const getAvailablePlansForMerchantHelper = async () => {
    const plans = await prisma.saaSPlan.findMany({
        where: { status: "ACTIVE" },
        select: saasPlanSelect,
        orderBy: { createdAt: "desc" }
    });

    const formattedPlans = plans.map(formatPlanResponse);
    return returnFormatter(true, "Available SaaS plans fetched successfully", formattedPlans);
};

// 2. Direct Plan Subscribe (e.g. via Merchant Wallet or instant activation)
export const subscribeMerchantPlanHelper = async (merchantId, body, user = null) => {
    const { planId, billingCycle, paymentMethod } = body;

    if (!planId) {
        return returnFormatter(false, "Plan ID is required");
    }

    const plan = await prisma.saaSPlan.findUnique({
        where: { id: planId, status: "ACTIVE" }
    });

    if (!plan) {
        return returnFormatter(false, "Selected plan not found or is currently inactive");
    }

    const isWebOnly = Boolean(plan.webAccess && !plan.appAccess);
    const cycle = billingCycle ? String(billingCycle).toUpperCase() : (isWebOnly ? "YEARLY" : "MONTHLY");

    if (cycle === "MONTHLY" && isWebOnly) {
        return returnFormatter(false, "Monthly subscription is not available for web-only plans. Please choose Yearly variety.");
    }

    let pricePaid = Number(plan.price || 0);
    if (cycle === "YEARLY") {
        pricePaid = plan.yearlyPrice !== null && plan.yearlyPrice !== undefined
            ? Number(plan.yearlyPrice)
            : Number(plan.price) * 12;
    } else {
        pricePaid = plan.monthlyPrice !== null && plan.monthlyPrice !== undefined
            ? Number(plan.monthlyPrice)
            : Number(plan.price);
    }

    const selectedMethod = paymentMethod ? String(paymentMethod).toUpperCase() : "WALLET";
    let walletDeduction = null;
    const walletRefId = `PLAN_SUB_${Date.now()}`;

    // If paying via Merchant Wallet
    if (selectedMethod === "WALLET") {
        const wallet = await prisma.merchantWallet.findUnique({
            where: { merchantId }
        });

        const currentBalance = Number(wallet?.balance || 0);
        if (!wallet || currentBalance < pricePaid) {
            return returnFormatter(
                false,
                `Insufficient wallet balance (₹${currentBalance.toFixed(2)}). Required: ₹${pricePaid.toFixed(2)}. Please recharge your wallet or choose Razorpay checkout.`
            );
        }

        // Deduct from merchant wallet atomically with balance guard
        await prisma.$transaction(async (tx) => {
            const updatedWallet = await tx.merchantWallet.updateMany({
                where: {
                    id: wallet.id,
                    balance: { gte: pricePaid }
                },
                data: {
                    balance: { decrement: pricePaid },
                    totalSpent: { increment: pricePaid }
                }
            });

            if (updatedWallet.count === 0) {
                throw new Error("Insufficient wallet balance during transaction.");
            }

            await tx.merchantWalletTransaction.create({
                data: {
                    merchantWalletId: wallet.id,
                    type: "DEBIT_SUBSCRIPTION",
                    amount: pricePaid,
                    status: "SUCCESS",
                    referenceId: walletRefId,
                    description: `Subscription payment for plan: "${plan.name}" (${cycle})`,
                    totalCharged: pricePaid
                }
            });
        });

        walletDeduction = {
            previousBalance: Number(currentBalance.toFixed(2)),
            amountDeducted: Number(pricePaid.toFixed(2)),
            remainingBalance: Number((currentBalance - pricePaid).toFixed(2)),
            referenceId: walletRefId
        };
    }

    const result = await activateMerchantSubscriptionHelper(
        merchantId,
        planId,
        user?.uid || user?.id || null,
        cycle,
        selectedMethod
    );

    if (!result.status) {
        // Compensate wallet if activation failed after debit
        if (selectedMethod === "WALLET" && walletDeduction) {
            await prisma.$transaction(async (tx) => {
                const wallet = await tx.merchantWallet.findUnique({ where: { merchantId } });
                if (wallet) {
                    await tx.merchantWallet.update({
                        where: { id: wallet.id },
                        data: {
                            balance: { increment: pricePaid },
                            totalSpent: { decrement: pricePaid }
                        }
                    });
                    await tx.merchantWalletTransaction.create({
                        data: {
                            merchantWalletId: wallet.id,
                            type: "REFUND",
                            amount: pricePaid,
                            status: "SUCCESS",
                            referenceId: `${walletRefId}_REFUND`,
                            description: `Auto-refund for failed plan activation: "${plan.name}"`
                        }
                    });
                }
            }).catch(err => console.error("Wallet refund compensation failed:", err));
        }
        return result;
    }

    const sub = result.data.subscription || result.data;

    if (selectedMethod === "WALLET") {
        await checkAndTriggerWalletAutoTopup(merchantId).catch((err) => {
            console.error("[SubscribePlan] Auto-top-up trigger error:", err);
        });
    }

    return returnFormatter(true, "Plan subscription activated successfully", {
        subscriptionId: sub.id,
        planId: sub.planId,
        planName: plan.name,
        billingCycle: sub.billingCycle,
        pricePaid,
        paymentMethod: selectedMethod,
        ...(walletDeduction ? { walletDeduction } : {}),
        startDate: sub.startDate,
        endDate: sub.endDate,
        tokenQuotaRefreshed: {
            monthlySms: plan.includedSmsTokens || 0,
            monthlyGoogle: plan.includedGoogleTokens || 0
        },
        operationalStatus: "ACTIVE_AND_UNLOCKED"
    });
};

// 3. Razorpay One-Time Checkout — Initiate Order
export const initiatePlanCheckoutHelper = async (merchantId, body, user = null) => {
    const { planId, billingCycle } = body;

    if (!planId) {
        return returnFormatter(false, "Plan ID is required");
    }

    const merchant = await prisma.merchant.findUnique({
        where: { merchantId, isDeleted: false }
    });

    if (!merchant) {
        return returnFormatter(false, "Merchant account not found");
    }

    const plan = await prisma.saaSPlan.findUnique({
        where: { id: planId, status: "ACTIVE" }
    });

    if (!plan) {
        return returnFormatter(false, "Selected plan not found or is currently inactive");
    }

    const isWebOnly = Boolean(plan.webAccess && !plan.appAccess);
    const cycle = billingCycle ? String(billingCycle).toUpperCase() : (isWebOnly ? "YEARLY" : "MONTHLY");

    if (cycle === "MONTHLY" && isWebOnly) {
        return returnFormatter(false, "Monthly subscription is not available for web-only plans. Please choose Yearly variety.");
    }

    let price = Number(plan.price || 0);
    let durationDays = 30;

    if (cycle === "YEARLY") {
        durationDays = 365;
        price = plan.yearlyPrice !== null && plan.yearlyPrice !== undefined
            ? Number(plan.yearlyPrice)
            : Number(plan.price) * 12;
    } else {
        durationDays = 30;
        price = plan.monthlyPrice !== null && plan.monthlyPrice !== undefined
            ? Number(plan.monthlyPrice)
            : Number(plan.price);
    }

    const { keyId, keySecret, client } = await getRazorpayConfig();
    const amountInPaise = Math.round(price * 100);
    const transactionId = `MSUB_${Date.now()}`;

    // Create Razorpay Order
    let rzpOrder;
    try {
        const orderPayload = {
            amount: amountInPaise,
            currency: "INR",
            receipt: transactionId.slice(0, 40),
            notes: {
                merchantId,
                planId,
                billingCycle: cycle,
                transactionId
            }
        };

        const res = await client.post("/orders", orderPayload);
        rzpOrder = res.data;
    } catch (orderErr) {
        console.error("Razorpay createOrder failed for plan checkout:", orderErr.response?.data || orderErr.message);
        const detail = orderErr.response?.data?.error?.description || orderErr.message;
        return returnFormatter(false, `Razorpay order creation failed: ${detail}`);
    }

    // Record PaymentTransaction
    let razorpayGateway = await prisma.paymentGateway.findUnique({ where: { code: 'razorpay' } });
    if (!razorpayGateway) {
        razorpayGateway = await prisma.paymentGateway.findFirst();
    }

    if (razorpayGateway) {
        await prisma.paymentTransaction.create({
            data: {
                merchantId,
                bookingId: null,
                gatewayId: razorpayGateway.id,
                gatewayOrderId: rzpOrder.id,
                amount: price,
                currency: "INR",
                status: "PENDING",
                requestPayload: {
                    planId,
                    billingCycle: cycle,
                    price,
                    durationDays,
                    transactionId
                }
            }
        }).catch(err => console.error("Failed to log PaymentTransaction:", err.message));
    }

    return returnFormatter(true, "Razorpay plan payment initiated successfully", {
        gatewayOrderId: rzpOrder.id,
        transactionId,
        amount: price,
        amountInPaise,
        currency: "INR",
        gatewayCode: "razorpay",
        gatewayKeyId: keyId,
        merchantDetails: {
            legalName: merchant.legalName || merchant.name,
            email: merchant.email,
            phoneNo: merchant.phoneNo
        },
        plan: {
            id: plan.id,
            name: plan.name,
            billingCycle: cycle,
            durationInDays: durationDays
        }
    });
};

// 4. Razorpay One-Time Checkout — Verify Payment & Activate
export const verifyPlanCheckoutHelper = async (merchantId, body, user = null) => {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
        return returnFormatter(false, "Razorpay payment verification fields (order_id, payment_id, signature) are required.");
    }

    const { keySecret } = await getRazorpayConfig();

    // Verify signature
    const text = `${razorpay_order_id}|${razorpay_payment_id}`;
    const generatedSignature = crypto
        .createHmac("sha256", keySecret)
        .update(text)
        .digest("hex");

    if (generatedSignature !== razorpay_signature) {
        return returnFormatter(false, "Razorpay payment signature verification failed.");
    }

    // Find the payment transaction
    const pTx = await prisma.paymentTransaction.findFirst({
        where: {
            merchantId,
            gatewayOrderId: razorpay_order_id
        }
    });

    if (pTx && pTx.status === "SUCCESS") {
        return returnFormatter(false, "This Razorpay order payment has already been verified and processed.");
    }

    const txPayload = pTx?.requestPayload && typeof pTx.requestPayload === "object" ? pTx.requestPayload : {};
    const planId = txPayload.planId || body.planId;
    const billingCycle = txPayload.billingCycle || body.billingCycle || "MONTHLY";

    if (!planId) {
        return returnFormatter(false, "Plan context missing for payment activation.");
    }

    // Update payment transaction status
    if (pTx) {
        await prisma.paymentTransaction.update({
            where: { id: pTx.id },
            data: {
                status: "SUCCESS",
                gatewayTransactionId: razorpay_payment_id,
                responsePayload: body
            }
        });
    }

    // Activate subscription
    const result = await activateMerchantSubscriptionHelper(
        merchantId,
        planId,
        user?.uid || user?.id || null,
        billingCycle,
        "RAZORPAY"
    );

    if (!result.status) {
        return result;
    }

    const sub = result.data.subscription || result.data;

    return returnFormatter(true, "Payment verified and subscription activated successfully.", {
        subscriptionId: sub.id,
        planId: sub.planId,
        planName: sub.plan?.name,
        billingCycle: sub.billingCycle,
        pricePaid: sub.pricePaid ? Number(sub.pricePaid) : undefined,
        paymentMethod: "RAZORPAY",
        razorpayPaymentId: razorpay_payment_id,
        invoice: result.data.invoice,
        tokenAllocation: result.data.tokenAllocation,
        operationalStatus: "ACTIVE_AND_UNLOCKED"
    });
};

// 5. Razorpay Auto-Pay Mandate — Initiate Mandate Registration (MONTHLY ONLY)
export const initiatePlanMandateHelper = async (merchantId, body, user = null) => {
    const { planId, billingCycle } = body;

    if (!planId) {
        return returnFormatter(false, "Plan ID is required");
    }

    const merchant = await prisma.merchant.findUnique({
        where: { merchantId, isDeleted: false }
    });

    if (!merchant) {
        return returnFormatter(false, "Merchant account not found");
    }

    const plan = await prisma.saaSPlan.findUnique({
        where: { id: planId, status: "ACTIVE" }
    });

    if (!plan) {
        return returnFormatter(false, "Selected plan not found or is currently inactive");
    }

    const isWebOnly = Boolean(plan.webAccess && !plan.appAccess);
    if (isWebOnly) {
        return returnFormatter(
            false,
            "Auto-Pay mandate is only available for Monthly plans. Web-only plans only support Yearly billing via one-time Razorpay checkout or Wallet."
        );
    }

    const requestedCycle = billingCycle ? String(billingCycle).trim().toUpperCase() : "MONTHLY";
    if (requestedCycle !== "MONTHLY") {
        return returnFormatter(
            false,
            "Auto-Pay mandate is only available for Monthly plans. For Yearly plans, please use one-time Razorpay checkout or Wallet payment."
        );
    }

    const cycle = "MONTHLY";
    const price = plan.monthlyPrice !== null && plan.monthlyPrice !== undefined
        ? Number(plan.monthlyPrice)
        : Number(plan.price || 0);

    const { keyId, client } = await getRazorpayConfig();
    const amountInPaise = Math.round(price * 100);

    // 1. Ensure Razorpay Customer exists
    let customerId = merchant.razorpayCustomerId;
    if (!customerId) {
        try {
            const cleanPhone = (merchant.phoneNo || "9999999999").replace(/\D/g, "").slice(-10) || "9999999999";
            const custRes = await client.post("/customers", {
                name: merchant.legalName || merchant.name,
                email: merchant.email || `merchant_${merchantId.slice(0, 8)}@rideswift.com`,
                contact: cleanPhone,
                fail_existing: "0",
                notes: { merchantId }
            });
            customerId = custRes.data?.id;
            if (customerId) {
                await prisma.merchant.update({
                    where: { merchantId },
                    data: { razorpayCustomerId: customerId }
                });
            }
        } catch (cErr) {
            console.warn("Razorpay create customer note:", cErr.response?.data?.error?.description || cErr.message);
        }
    }

    // 2. Create Razorpay Plan entity for Monthly Auto-Pay
    let rzpPlanId;
    try {
        const rzpPlanRes = await client.post("/plans", {
            period: "monthly",
            interval: 1,
            item: {
                name: `${plan.name} (MONTHLY)`,
                amount: amountInPaise,
                currency: "INR",
                description: `Monthly Auto-Pay subscription for ${plan.name}`
            },
            notes: {
                planId: plan.id,
                billingCycle: "MONTHLY"
            }
        });
        rzpPlanId = rzpPlanRes.data?.id;
    } catch (pErr) {
        console.error("Razorpay create plan failed:", pErr.response?.data || pErr.message);
        const detail = pErr.response?.data?.error?.description || pErr.message;
        return returnFormatter(false, `Failed to setup monthly recurring plan on Razorpay: ${detail}`);
    }

    // 3. Create Razorpay Subscription (Monthly Mandate)
    let rzpSub;
    try {
        const subPayload = {
            plan_id: rzpPlanId,
            total_count: 60,
            quantity: 1,
            customer_notify: 1,
            ...(customerId ? { customer_id: customerId } : {}),
            notes: {
                merchantId,
                planId: plan.id,
                billingCycle: "MONTHLY"
            }
        };

        const subRes = await client.post("/subscriptions", subPayload);
        rzpSub = subRes.data;
    } catch (sErr) {
        console.error("Razorpay create subscription failed:", sErr.response?.data || sErr.message);
        const detail = sErr.response?.data?.error?.description || sErr.message;
        return returnFormatter(false, `Failed to initialize Monthly Auto-Pay mandate on Razorpay: ${detail}`);
    }

    return returnFormatter(true, "Monthly Auto-Pay recurring mandate registration initiated", {
        razorpaySubscriptionId: rzpSub.id,
        razorpayPlanId: rzpPlanId,
        razorpayCustomerId: customerId,
        amount: price,
        amountInPaise,
        currency: "INR",
        gatewayKeyId: keyId,
        mandateType: "RECURRING_AUTO_DEBIT",
        interval: "monthly",
        merchantDetails: {
            name: merchant.legalName || merchant.name,
            email: merchant.email,
            contact: merchant.phoneNo
        },
        plan: {
            id: plan.id,
            name: plan.name,
            billingCycle: cycle
        }
    });
};

// 6. Razorpay Auto-Pay Mandate — Verify & Register (MONTHLY ONLY)
export const verifyPlanMandateHelper = async (merchantId, body, user = null) => {
    const { razorpay_subscription_id, razorpay_payment_id, razorpay_signature, planId, billingCycle } = body;

    if (!razorpay_subscription_id || !razorpay_payment_id || !razorpay_signature) {
        return returnFormatter(false, "Razorpay mandate fields (razorpay_subscription_id, razorpay_payment_id, razorpay_signature) are required.");
    }

    const { keySecret, client } = await getRazorpayConfig();

    // Verification formula for Razorpay Subscriptions: HMAC SHA256 of payment_id + '|' + subscription_id
    const text = `${razorpay_payment_id}|${razorpay_subscription_id}`;
    const generatedSignature = crypto
        .createHmac("sha256", keySecret)
        .update(text)
        .digest("hex");

    if (generatedSignature !== razorpay_signature) {
        return returnFormatter(false, "Razorpay subscription mandate signature verification failed.");
    }

    // Idempotency guard
    const existingPayment = await prisma.paymentTransaction.findFirst({
        where: { gatewayTransactionId: razorpay_payment_id, status: "SUCCESS" }
    });
    if (existingPayment) {
        return returnFormatter(false, "This Razorpay mandate payment has already been verified and registered.");
    }

    // Fetch subscription details from Razorpay to confirm context
    let rzpSub = null;
    try {
        const subRes = await client.get(`/subscriptions/${razorpay_subscription_id}`);
        rzpSub = subRes.data;
    } catch (err) {
        console.warn("Could not fetch rzp subscription details:", err.message);
    }

    const resolvedPlanId = planId || rzpSub?.notes?.planId;
    const resolvedCycle = String(billingCycle || rzpSub?.notes?.billingCycle || "MONTHLY").trim().toUpperCase();

    if (resolvedCycle !== "MONTHLY") {
        return returnFormatter(false, "Auto-Pay mandate is only available for Monthly plans.");
    }

    if (!resolvedPlanId) {
        return returnFormatter(false, "Plan ID context missing for mandate activation.");
    }

    const plan = await prisma.saaSPlan.findUnique({ where: { id: resolvedPlanId } });
    if (plan && Boolean(plan.webAccess && !plan.appAccess)) {
        return returnFormatter(false, "Auto-Pay mandate is not allowed for web-only plans.");
    }

    // Activate subscription in local DB
    const result = await activateMerchantSubscriptionHelper(
        merchantId,
        resolvedPlanId,
        user?.uid || user?.id || null,
        "MONTHLY",
        "RAZORPAY"
    );

    if (!result.status) {
        return result;
    }

    const sub = result.data.subscription || result.data;

    // Attach auto-pay mandate information and record payment transaction for webhook idempotency
    await prisma.merchantSubscription.update({
        where: { id: sub.id },
        data: {
            autoPayEnabled: true,
            razorpaySubscriptionId: razorpay_subscription_id,
            razorpayTokenId: razorpay_payment_id,
            paymentMethod: "RAZORPAY"
        }
    });

    let razorpayGateway = await prisma.paymentGateway.findUnique({ where: { code: "razorpay" } });
    if (!razorpayGateway) {
        razorpayGateway = await prisma.paymentGateway.findFirst();
    }
    if (razorpayGateway) {
        await prisma.paymentTransaction.create({
            data: {
                merchantId,
                bookingId: null,
                gatewayId: razorpayGateway.id,
                gatewayOrderId: razorpay_subscription_id,
                gatewayTransactionId: razorpay_payment_id,
                amount: Number(sub.pricePaid || plan?.monthlyPrice || plan?.price || 0),
                currency: "INR",
                status: "SUCCESS",
                requestPayload: { planId: resolvedPlanId, billingCycle: "MONTHLY", mandate: true },
                responsePayload: body
            }
        }).catch(err => console.error("Failed to record mandate PaymentTransaction:", err.message));
    }

    return returnFormatter(true, "Monthly Auto-Pay mandate registered and subscription activated successfully.", {
        subscriptionId: sub.id,
        planId: sub.planId,
        billingCycle: "MONTHLY",
        autoPayEnabled: true,
        razorpaySubscriptionId: razorpay_subscription_id,
        razorpayPaymentId: razorpay_payment_id,
        nextAutoDebitAt: sub.nextTokenRefillAt || sub.endDate,
        tokenAllocation: result.data.tokenAllocation,
        operationalStatus: "ACTIVE_AND_UNLOCKED"
    });
};

// 7. Razorpay Auto-Pay Webhook Listener (Monthly subscription.charged / halted)
export const processRazorpayPlanWebhookHelper = async (rawPayload, signature, headers = {}) => {
    try {
        const { webhookSecret } = await getRazorpayConfig();

        if (!signature) {
            return returnFormatter(false, "Missing x-razorpay-signature header");
        }

        const bodyString = typeof rawPayload === "string" ? rawPayload : JSON.stringify(rawPayload);
        const expectedSignature = crypto
            .createHmac("sha256", webhookSecret)
            .update(bodyString)
            .digest("hex");

        if (expectedSignature !== signature) {
            return returnFormatter(false, "Razorpay webhook signature verification failed");
        }

        const event = typeof rawPayload === "object" ? rawPayload : JSON.parse(rawPayload);
        const eventType = event.event;
        const subEntity = event.payload?.subscription?.entity;
        const paymentEntity = event.payload?.payment?.entity;

        if (eventType === "subscription.charged") {
            const razorpaySubscriptionId = subEntity?.id || paymentEntity?.subscription_id;
            const razorpayPaymentId = paymentEntity?.id || null;

            if (!razorpaySubscriptionId) {
                return returnFormatter(true, "Webhook ignored: No subscription ID found.");
            }

            // Idempotency check: skip if initial or previous webhook payment already recorded
            if (razorpayPaymentId) {
                const alreadyRecorded = await prisma.paymentTransaction.findFirst({
                    where: {
                        gatewayTransactionId: razorpayPaymentId,
                        status: "SUCCESS"
                    }
                });
                if (alreadyRecorded) {
                    return returnFormatter(true, "Webhook acknowledged: Payment already processed.");
                }
            }

            // Find matching active monthly mandate subscription
            const activeSub = await prisma.merchantSubscription.findFirst({
                where: {
                    razorpaySubscriptionId,
                    status: "ACTIVE"
                },
                include: { plan: true, merchant: true }
            });

            if (!activeSub) {
                console.warn(`[Webhook] No active subscription found for rzpSubId: ${razorpaySubscriptionId}`);
                return returnFormatter(true, "Subscription not found locally.");
            }

            if (razorpayPaymentId && activeSub.razorpayTokenId === razorpayPaymentId) {
                return returnFormatter(true, "Webhook acknowledged: Initial mandate payment already verified.");
            }

            if (String(activeSub.billingCycle || "MONTHLY").toUpperCase() !== "MONTHLY") {
                return returnFormatter(true, "Webhook ignored: Auto-Pay renewal applies to Monthly subscriptions only.");
            }

            const merchantId = activeSub.merchantId;
            const plan = activeSub.plan;
            const durationDays = 30;

            const now = new Date();
            const newEndDate = new Date(Math.max(activeSub.endDate.getTime(), now.getTime()) + durationDays * 24 * 60 * 60 * 1000);
            const nextRefill = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

            let razorpayGateway = await prisma.paymentGateway.findUnique({ where: { code: "razorpay" } });
            if (!razorpayGateway) {
                razorpayGateway = await prisma.paymentGateway.findFirst();
            }

            // Extend subscription and refill quota atomically
            await prisma.$transaction(async (tx) => {
                await tx.merchantSubscription.update({
                    where: { id: activeSub.id },
                    data: {
                        endDate: newEndDate,
                        lastTokenRefillAt: now,
                        nextTokenRefillAt: nextRefill
                    }
                });

                // Reset monthly quota for new billing cycle
                const callMins = Number(plan.includedCallMins || 0);
                await tx.merchant.update({
                    where: { merchantId },
                    data: {
                        monthlyGoogleTokensRemaining: plan.includedGoogleTokens,
                        monthlySmsTokensRemaining: plan.includedSmsTokens,
                        googleApiTokenBalance: plan.includedGoogleTokens,
                        smsTokenBalance: plan.includedSmsTokens,
                        monthlyWebRtcQuota: callMins,
                        monthlyWebRtcRemaining: callMins,
                        webrtcMinutesBalance: callMins,
                        webrtcMinutesAllocated: callMins,
                        planStorageBytes: Number(plan.includedStorageMb ?? 1024) * 1024 * 1024,
                    }
                });

                // Create paid invoice record
                const invoiceNumber = `INV-${activeSub.merchant.code || merchantId.slice(-6).toUpperCase()}-${Date.now().toString().slice(-6)}`;
                await tx.saaSInvoice.create({
                    data: {
                        invoiceNumber,
                        merchantId,
                        planId: plan.id,
                        amount: activeSub.pricePaid || plan.monthlyPrice || plan.price,
                        paymentMethod: "RAZORPAY",
                        status: "PAID",
                        billingDate: now,
                        paidAt: now
                    }
                });

                if (razorpayGateway && razorpayPaymentId) {
                    await tx.paymentTransaction.create({
                        data: {
                            merchantId,
                            bookingId: null,
                            gatewayId: razorpayGateway.id,
                            gatewayOrderId: razorpaySubscriptionId,
                            gatewayTransactionId: razorpayPaymentId,
                            amount: Number(activeSub.pricePaid || plan.monthlyPrice || plan.price || 0),
                            currency: "INR",
                            status: "SUCCESS",
                            requestPayload: { webhookEvent: eventType },
                            responsePayload: event
                        }
                    });
                }
            });

            console.log(`[Webhook] Successfully auto-renewed Monthly subscription ${activeSub.id} for merchant ${merchantId}`);
            return returnFormatter(true, "Monthly subscription charged and extended successfully.");
        }

        if (eventType === "subscription.halted" || eventType === "subscription.paused") {
            const razorpaySubscriptionId = subEntity?.id;
            if (razorpaySubscriptionId) {
                const affectedSubs = await prisma.merchantSubscription.findMany({
                    where: { razorpaySubscriptionId, status: "ACTIVE" },
                    select: { merchantId: true }
                });

                await prisma.$transaction(async (tx) => {
                    await tx.merchantSubscription.updateMany({
                        where: { razorpaySubscriptionId },
                        data: { status: "SUSPENDED" }
                    });

                    const affectedMerchantIds = [...new Set(affectedSubs.map(s => s.merchantId))];
                    if (affectedMerchantIds.length > 0) {
                        await tx.merchantFeatureAccess.updateMany({
                            where: { merchantId: { in: affectedMerchantIds } },
                            data: { enabled: false }
                        });
                    }
                });
                console.warn(`[Webhook] Subscription ${razorpaySubscriptionId} suspended and operational features disabled due to ${eventType}.`);
            }
            return returnFormatter(true, `Subscription marked as suspended for ${eventType}.`);
        }

        return returnFormatter(true, `Webhook event ${eventType} acknowledged.`);
    } catch (err) {
        console.error("Razorpay plan webhook error:", err);
        return returnFormatter(false, `Webhook processing error: ${err.message}`);
    }
};
