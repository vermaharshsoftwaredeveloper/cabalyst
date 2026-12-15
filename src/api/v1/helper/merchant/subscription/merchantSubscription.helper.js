import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import {
    merchantSubscriptionSuccessMessage,
    merchantSubscriptionNotFoundMessage,
    merchantSubscriptionDetailsSuccessMessage,
    tokensPurchasedSuccessMessage,
    planExpiredNoTokenPurchaseMessage,
    invalidTokenQuantityMessage,
    tokenTypeRequiredMessage,
    planNotFoundMessage,
    merchantSubscriptionHistorySuccessMessage,
    merchantSubscriptionInvoiceNotFoundMessage
} from "../../../constants/planMessage.constant.js";
import { generateSaaSInvoicePdf } from "../../common/pdf/saasInvoicePdf.helper.js";
import { sendMerchantPlanAssignedEmail } from "../../../utills/mail.js";
import { merchantNotFoundMessage } from "../../../constants/merchantMessage.constant.js";
import {
    MERCHANT_WEB_MODULE_FEATURE_KEYS,
    MERCHANT_DEFAULT_FEATURE_OPERATIONS
} from "../../../constants/merchant.constant.js";

import { writeMerchantAuditLog } from "../audit/merchantAudit.helper.js";
import { deleteFileFromFirebase } from "../../../utils/uploadFile.js";
import {
    MB_IN_BYTES,
    bytesToMb,
    getMerchantStorageSummary,
    releaseMerchantStorage,
} from "../../../services/tokenTracking.service.js";

const getDefaultOperations = (featureKey) => {
    return MERCHANT_DEFAULT_FEATURE_OPERATIONS[featureKey] || ["read"];
};

export const syncMerchantPlanFeatures = async (tx, merchantId, plan) => {
    // 1. Delete all existing feature access records for this merchant
    await tx.merchantFeatureAccess.deleteMany({
        where: { merchantId }
    });

    const featuresToCreate = [];

    // 2. Add WEB_ACCESS and all Web Modules (by default) if webAccess is true
    if (plan.webAccess) {
        featuresToCreate.push({
            merchantId,
            featureKey: "WEB_ACCESS",
            enabled: true,
            operations: getDefaultOperations("WEB_ACCESS"),
            config: null
        });

        for (const moduleKey of MERCHANT_WEB_MODULE_FEATURE_KEYS) {
            featuresToCreate.push({
                merchantId,
                featureKey: moduleKey,
                enabled: true,
                operations: getDefaultOperations(moduleKey),
                config: null
            });
        }
    }

    // 3. Add APP_ACCESS if appAccess is true
    if (plan.appAccess) {
        featuresToCreate.push({
            merchantId,
            featureKey: "APP_ACCESS",
            enabled: true,
            operations: getDefaultOperations("APP_ACCESS"),
            config: null
        });
    }

    // 4. Add the selected services
    let services = [];
    try {
        services = typeof plan.services === "string" ? JSON.parse(plan.services) : plan.services;
        if (!Array.isArray(services)) {
            services = [];
        }
    } catch (e) {
        services = [];
    }

    for (const serviceKey of services) {
        const uppercaseKey = String(serviceKey).toUpperCase();
        featuresToCreate.push({
            merchantId,
            featureKey: uppercaseKey,
            enabled: true,
            operations: getDefaultOperations(uppercaseKey),
            config: null
        });
    }

    // 5. Bulk create feature access
    if (featuresToCreate.length > 0) {
        await tx.merchantFeatureAccess.createMany({
            data: featuresToCreate
        });
    }
};

export const getAvailablePlansForMerchantHelper = async (merchantId = null) => {
    const plans = await prisma.saaSPlan.findMany({
        where: { status: "ACTIVE" },
        select: {
            id: true,
            name: true,
            slug: true,
            description: true,
            price: true,
            monthlyPrice: true,
            yearlyPrice: true,
            durationInDays: true,
            webAccess: true,
            appAccess: true,
            includedSmsTokens: true,
            includedGoogleTokens: true,
            includedStorageMb: true,
            services: true,
            status: true,
            createdAt: true,
            updatedAt: true
        },
        orderBy: { createdAt: "asc" }
    });

    const formattedPlans = plans.map(p => {
        let servicesList = [];
        try {
            servicesList = typeof p.services === "string" ? JSON.parse(p.services) : (p.services || []);
        } catch (e) {
            servicesList = Array.isArray(p.services) ? p.services : [];
        }
        return {
            ...p,
            services: servicesList,
            isWebOnly: Boolean(p.webAccess && !p.appAccess),
        };
    });

    return returnFormatter(true, "Available subscription plans fetched successfully.", formattedPlans);
};

export const activateMerchantSubscriptionHelper = async (merchantId, planId, adminUserId = null, requestedBillingCycle = null, paymentMethod = 'BANK_TRANSFER') => {
    const merchant = await prisma.merchant.findUnique({
        where: { merchantId, isDeleted: false },
        include: { currentPlan: true }
    });

    if (!merchant) {
        return returnFormatter(false, merchantNotFoundMessage);
    }

    const plan = await prisma.saaSPlan.findUnique({
        where: { id: planId, status: "ACTIVE" }
    });

    if (!plan) {
        return returnFormatter(false, planNotFoundMessage);
    }

    const isWebOnly = Boolean(plan.webAccess && !plan.appAccess);
    let cycle = requestedBillingCycle ? String(requestedBillingCycle).toUpperCase() : (isWebOnly ? "YEARLY" : "MONTHLY");

    if (cycle === "MONTHLY" && isWebOnly) {
        return returnFormatter(false, "Monthly subscription is not available for web-only plans. Please choose Yearly variety.");
    }

    let durationDays = 30;
    let pricePaid = plan.price;

    if (cycle === "YEARLY") {
        durationDays = 365;
        pricePaid = plan.yearlyPrice !== null && plan.yearlyPrice !== undefined
            ? plan.yearlyPrice
            : (Number(plan.price) * 12);
    } else {
        durationDays = 30;
        pricePaid = plan.monthlyPrice !== null && plan.monthlyPrice !== undefined
            ? plan.monthlyPrice
            : plan.price;
    }

    const startDate = new Date();
    const endDate = new Date(startDate.getTime() + durationDays * 24 * 60 * 60 * 1000);

    let createdInvoice = null;

    const subscription = await prisma.$transaction(async (tx) => {
        // Expire any existing active subscriptions
        await tx.merchantSubscription.updateMany({
            where: { merchantId, status: "ACTIVE" },
            data: { status: "EXPIRED" }
        });

        const nextRefill = new Date(startDate.getTime() + 30 * 24 * 60 * 60 * 1000);
        const nextTokenRefillAt = cycle === "YEARLY" && nextRefill < endDate ? nextRefill : endDate;

        // Create new subscription record with refill tracking
        const newSub = await tx.merchantSubscription.create({
            data: {
                merchantId,
                planId,
                status: "ACTIVE",
                billingCycle: cycle,
                pricePaid,
                startDate,
                endDate,
                lastTokenRefillAt: startDate,
                nextTokenRefillAt
            },
            include: {
                plan: true
            }
        });

        // Create SaaSInvoice
        const invoiceNumber = `INV-${merchant.code || merchant.merchantId.slice(-6).toUpperCase()}-${Date.now().toString().slice(-6)}`;
        createdInvoice = await tx.saaSInvoice.create({
            data: {
                invoiceNumber,
                merchantId,
                planId,
                amount: pricePaid,
                paymentMethod: paymentMethod || 'BANK_TRANSFER',
                status: 'PAID',
                billingDate: startDate,
                paidAt: startDate,
            }
        });

        // Initialize monthly quota from plan
        const planStorageBytes = Number(plan.includedStorageMb ?? 1024) * 1024 * 1024;
        const callMins = Number(plan.includedCallMins ?? 0);

        await tx.merchant.update({
            where: { merchantId },
            data: {
                currentPlanId: planId,
                monthlyGoogleTokenQuota: plan.includedGoogleTokens,
                monthlyGoogleTokensRemaining: plan.includedGoogleTokens,
                monthlySmsTokenQuota: plan.includedSmsTokens,
                monthlySmsTokensRemaining: plan.includedSmsTokens,
                googleApiTokenBalance: plan.includedGoogleTokens,
                smsTokenBalance: plan.includedSmsTokens,
                monthlyWebRtcQuota: callMins,
                monthlyWebRtcRemaining: callMins,
                webrtcMinutesBalance: callMins,
                webrtcMinutesAllocated: callMins,
                planStorageBytes,
                storageAlertSentAt: null,
            }
        });

        // Sync feature accesses
        await syncMerchantPlanFeatures(tx, merchantId, plan);

        return newSub;
    });

    // Send Plan Assigned Email with PDF Tax Invoice
    try {
        let invoicePdfBuffer = null;
        try {
            invoicePdfBuffer = await generateSaaSInvoicePdf({
                invoiceNumber: createdInvoice.invoiceNumber,
                billingDate: startDate,
                paidAt: startDate,
                amount: pricePaid,
                paymentMethod: createdInvoice.paymentMethod,
                status: 'PAID',
                merchant: {
                    legalName: merchant.legalName || merchant.name,
                    name: merchant.name,
                    code: merchant.code,
                    address: merchant.address,
                    email: merchant.email,
                    phoneNo: merchant.phoneNo,
                    gstNo: merchant.gstNo,
                },
                plan: {
                    name: plan.name,
                    durationInDays,
                },
            });
        } catch (pdfError) {
            console.error('Failed to generate SaaS Invoice PDF on subscription activation:', pdfError);
        }

        await sendMerchantPlanAssignedEmail({
            to: merchant.email,
            contactName: merchant.contactName || merchant.name,
            legalName: merchant.legalName || merchant.name,
            planName: plan.name,
            price: pricePaid,
            durationInDays,
            startDate,
            endDate,
            googleTokens: plan.includedGoogleTokens,
            smsTokens: plan.includedSmsTokens,
            invoiceNumber: createdInvoice.invoiceNumber,
            invoicePdfBuffer,
            isQueued: false,
            merchantId,
        });
    } catch (mailError) {
        console.error('Failed to send merchant plan assignment email:', mailError);
    }

    if (adminUserId) {
        await writeMerchantAuditLog(prisma, {
            merchantId,
            action: "ACTIVATE_MERCHANT_SUBSCRIPTION",
            entityId: merchantId,
            newValue: { planId, subscriptionId: subscription.id, billingCycle: cycle, invoiceNumber: createdInvoice?.invoiceNumber },
            performedBy: adminUserId,
        });
    }

    return returnFormatter(true, merchantSubscriptionSuccessMessage, {
        subscription,
        invoice: createdInvoice,
        tokenAllocation: {
            googleMaps: {
                monthlyQuota: plan.includedGoogleTokens,
                monthlyRemaining: plan.includedGoogleTokens,
                totalAvailable: plan.includedGoogleTokens
            },
            sms: {
                monthlyQuota: plan.includedSmsTokens,
                monthlyRemaining: plan.includedSmsTokens,
                totalAvailable: plan.includedSmsTokens
            },
            webRtcMinutes: {
                monthlyQuota: Number(plan.includedCallMins ?? 0),
                monthlyRemaining: Number(plan.includedCallMins ?? 0),
                totalAvailable: Number(plan.includedCallMins ?? 0)
            },
            storage: {
                planStorageMb: plan.includedStorageMb ?? 1024,
                usedMb: Number((Number(merchant.storageUsedBytes || 0) / (1024 * 1024)).toFixed(2)),
                totalAllocatedMb: Number(plan.includedStorageMb ?? 1024)
            }
        },
        operationalStatus: "ACTIVE_AND_UNLOCKED"
    });
};

export const getMerchantSubscriptionDetailsHelper = async (merchantId) => {
    const merchant = await prisma.merchant.findUnique({
        where: { merchantId, isDeleted: false },
        select: {
            merchantId: true,
            name: true,
            currentPlanId: true,
            smsTokenBalance: true,
            googleApiTokenBalance: true,
            webrtcMinutesBalance: true,
            monthlyGoogleTokenQuota: true,
            monthlyGoogleTokensRemaining: true,
            monthlySmsTokenQuota: true,
            monthlySmsTokensRemaining: true,
            monthlyWebRtcQuota: true,
            monthlyWebRtcRemaining: true,
            planStorageBytes: true,
            storageUsedBytes: true
        }
    });

    if (!merchant) {
        return returnFormatter(false, merchantNotFoundMessage);
    }

    const activeSubscription = await prisma.merchantSubscription.findFirst({
        where: {
            merchantId,
            status: "ACTIVE",
            endDate: { gte: new Date() }
        },
        include: {
            plan: true
        },
        orderBy: { createdAt: "desc" }
    });

    const queuedSubscription = await prisma.merchantSubscription.findFirst({
        where: {
            merchantId,
            status: "QUEUED"
        },
        include: {
            plan: true
        },
        orderBy: { startDate: "asc" }
    });

    const tokenBreakdown = {
        googleMaps: {
            monthlyQuota: merchant.monthlyGoogleTokenQuota || 0,
            monthlyRemaining: merchant.monthlyGoogleTokensRemaining || 0,
            totalAvailable: merchant.googleApiTokenBalance || 0
        },
        sms: {
            monthlyQuota: merchant.monthlySmsTokenQuota || 0,
            monthlyRemaining: merchant.monthlySmsTokensRemaining || 0,
            totalAvailable: merchant.smsTokenBalance || 0
        },
        webRtcMinutes: {
            monthlyQuota: merchant.monthlyWebRtcQuota || 0,
            monthlyRemaining: merchant.monthlyWebRtcRemaining || 0,
            totalAvailable: merchant.webrtcMinutesBalance || 0
        },
        storage: {
            planStorageBytes: Number(merchant.planStorageBytes || 0),
            usedBytes: Number(merchant.storageUsedBytes || 0),
            totalAllocatedBytes: Number(merchant.planStorageBytes || 0),
            remainingBytes: Math.max(0, Number(merchant.planStorageBytes || 0) - Number(merchant.storageUsedBytes || 0)),
            planStorageMb: Number((Number(merchant.planStorageBytes || 0) / (1024 * 1024)).toFixed(2)),
            usedMb: Number((Number(merchant.storageUsedBytes || 0) / (1024 * 1024)).toFixed(2)),
            totalAllocatedMb: Number((Number(merchant.planStorageBytes || 0) / (1024 * 1024)).toFixed(2))
        }
    };

    if (!activeSubscription) {
        return returnFormatter(true, merchantSubscriptionNotFoundMessage, {
            merchant,
            activeSubscription: null,
            queuedSubscription: queuedSubscription ? {
                id: queuedSubscription.id,
                planId: queuedSubscription.planId,
                startDate: queuedSubscription.startDate,
                endDate: queuedSubscription.endDate,
                plan: queuedSubscription.plan
            } : null,
            tokenBreakdown
        });
    }

    const today = new Date();
    const remainingMs = activeSubscription.endDate.getTime() - today.getTime();
    const remainingDays = Math.max(0, Math.ceil(remainingMs / (1000 * 60 * 60 * 24)));

    return returnFormatter(true, merchantSubscriptionDetailsSuccessMessage, {
        merchant,
        activeSubscription,
        queuedSubscription: queuedSubscription ? {
            id: queuedSubscription.id,
            planId: queuedSubscription.planId,
            startDate: queuedSubscription.startDate,
            endDate: queuedSubscription.endDate,
            plan: queuedSubscription.plan
        } : null,
        remainingDays,
        tokenBreakdown
    });
};

export const purchaseTokensHelper = async (merchantId, body) => {
    const { tokenType, quantity } = body;

    if (!tokenType || !["SMS", "GOOGLE"].includes(String(tokenType).toUpperCase())) {
        return returnFormatter(false, tokenTypeRequiredMessage);
    }

    const qty = parseInt(quantity, 10);
    if (isNaN(qty) || qty <= 0) {
        return returnFormatter(false, invalidTokenQuantityMessage);
    }

    const merchant = await prisma.merchant.findUnique({
        where: { merchantId, isDeleted: false }
    });

    if (!merchant) {
        return returnFormatter(false, merchantNotFoundMessage);
    }

    // Check if plan is active
    const activeSubscription = await prisma.merchantSubscription.findFirst({
        where: {
            merchantId,
            status: "ACTIVE",
            endDate: { gte: new Date() }
        }
    });

    if (!activeSubscription) {
        return returnFormatter(false, planExpiredNoTokenPurchaseMessage);
    }

    const updateField = String(tokenType).toUpperCase() === "SMS" ? "smsTokenBalance" : "googleApiTokenBalance";

    const updatedMerchant = await prisma.merchant.update({
        where: { merchantId },
        data: {
            [updateField]: { increment: qty }
        },
        select: {
            merchantId: true,
            name: true,
            smsTokenBalance: true,
            googleApiTokenBalance: true
        }
    });

    return returnFormatter(true, tokensPurchasedSuccessMessage, updatedMerchant);
};

export const getMerchantSubscriptionHistoryHelper = async (merchantId, query = {}) => {
    try {
        const page = Math.max(Number(query.page || 1), 1);
        const limit = Math.max(Number(query.limit || 10), 1);
        const { search, status, fromDate, toDate, startDate, endDate, sortBy = 'createdAt', sortOrder = 'desc' } = query;

        const merchant = await prisma.merchant.findUnique({
            where: { merchantId, isDeleted: false },
            select: { merchantId: true }
        });

        if (!merchant) {
            return returnFormatter(false, merchantNotFoundMessage);
        }

        const where = {
            merchantId
        };

        const now = new Date();

        // Status filter
        if (status && status !== 'ALL') {
            const upperStatus = String(status).toUpperCase();
            if (upperStatus === 'ACTIVE') {
                where.status = 'ACTIVE';
                where.endDate = { gte: now };
                where.startDate = { lte: now };
            } else if (upperStatus === 'QUEUED') {
                where.OR = [
                    { status: 'QUEUED' },
                    { startDate: { gt: now } }
                ];
            } else if (upperStatus === 'EXPIRED') {
                where.OR = [
                    { status: 'EXPIRED' },
                    { status: 'INACTIVE' },
                    { endDate: { lt: now } }
                ];
            } else {
                where.status = upperStatus;
            }
        }

        // Date filter
        const startVal = fromDate || startDate;
        const endVal = toDate || endDate;

        if (startVal || endVal) {
            let gte = undefined;
            let lte = undefined;
            if (startVal) {
                const parsed = new Date(startVal);
                if (!Number.isNaN(parsed.getTime())) {
                    gte = parsed;
                }
            }
            if (endVal) {
                const parsed = new Date(endVal);
                if (!Number.isNaN(parsed.getTime())) {
                    const lteEnd = new Date(parsed);
                    lteEnd.setHours(23, 59, 59, 999);
                    lte = lteEnd;
                }
            }

            if (gte || lte) {
                where.startDate = {
                    ...(gte ? { gte } : {}),
                    ...(lte ? { lte } : {})
                };
            }
        }

        // Search filter (across 6 fields: Plan Name, Invoice Number, Services, Description, Subscription ID, Payment Method)
        if (search && String(search).trim()) {
            const trimmedSearch = String(search).trim();
            const orConditions = [
                { id: { contains: trimmedSearch, mode: 'insensitive' } },
                {
                    plan: {
                        OR: [
                            { name: { contains: trimmedSearch, mode: 'insensitive' } },
                            { description: { contains: trimmedSearch, mode: 'insensitive' } },
                            { slug: { contains: trimmedSearch, mode: 'insensitive' } }
                        ]
                    }
                }
            ];

            // 1. Search matching invoices by Invoice Number or Payment Method
            const validPaymentMethods = ["CREDIT_CARD", "BANK_TRANSFER", "PAYPAL", "WALLET"];
            const matchedPaymentMethods = validPaymentMethods.filter(pm => pm.toLowerCase().includes(trimmedSearch.toLowerCase()));

            const invoiceSearchOr = [
                { invoiceNumber: { contains: trimmedSearch, mode: 'insensitive' } }
            ];
            if (matchedPaymentMethods.length > 0) {
                invoiceSearchOr.push({ paymentMethod: { in: matchedPaymentMethods } });
            }

            const matchingInvoices = await prisma.saaSInvoice.findMany({
                where: {
                    merchantId,
                    OR: invoiceSearchOr
                },
                select: { planId: true }
            });

            const matchingPlanIdsFromInvoices = [...new Set(matchingInvoices.map(i => i.planId).filter(Boolean))];
            if (matchingPlanIdsFromInvoices.length > 0) {
                orConditions.push({ planId: { in: matchingPlanIdsFromInvoices } });
            }

            // 2. Search matching plans by Services (e.g. TAXI, RENTAL, OUTSTATION, AIRPORT, PARCEL)
            const allPlans = await prisma.saaSPlan.findMany({
                select: { id: true, services: true }
            });
            const serviceMatchedPlanIds = allPlans
                .filter(p => {
                    const servicesStr = typeof p.services === 'string' ? p.services : JSON.stringify(p.services || []);
                    return servicesStr.toLowerCase().includes(trimmedSearch.toLowerCase());
                })
                .map(p => p.id);

            if (serviceMatchedPlanIds.length > 0) {
                orConditions.push({ planId: { in: serviceMatchedPlanIds } });
            }

            where.OR = orConditions;
        }

        // Sort fields
        const validSortFields = ['createdAt', 'startDate', 'endDate'];
        const sortField = validSortFields.includes(sortBy) ? sortBy : 'createdAt';
        const sortDirection = String(sortOrder).toLowerCase() === 'asc' ? 'asc' : 'desc';

        const [subscriptions, total] = await Promise.all([
            prisma.merchantSubscription.findMany({
                where,
                include: {
                    plan: true
                },
                orderBy: { [sortField]: sortDirection },
                skip: (page - 1) * limit,
                take: limit
            }),
            prisma.merchantSubscription.count({ where })
        ]);

        // Fetch SaaS invoices for this merchant
        const planIds = [...new Set(subscriptions.map(s => s.planId).filter(Boolean))];
        const invoices = await prisma.saaSInvoice.findMany({
            where: {
                merchantId,
                planId: { in: planIds }
            },
            orderBy: { createdAt: 'desc' }
        });

        const mappedSubscriptions = subscriptions.map(sub => {
            const endDateObj = new Date(sub.endDate);
            const startDateObj = new Date(sub.startDate);
            let effectiveStatus = sub.status;

            if (sub.status === 'EXPIRED' || sub.status === 'INACTIVE' || endDateObj < now) {
                effectiveStatus = 'EXPIRED';
            } else if (sub.status === 'QUEUED' || startDateObj > now) {
                effectiveStatus = 'QUEUED';
            } else if (sub.status === 'ACTIVE' && endDateObj >= now) {
                effectiveStatus = 'ACTIVE';
            }

            // Match invoice
            const matchedInvoice = invoices.find(inv => inv.planId === sub.planId && Math.abs(new Date(inv.billingDate || inv.createdAt).getTime() - new Date(sub.createdAt).getTime()) < 1000 * 60 * 60 * 24 * 7) || invoices.find(inv => inv.planId === sub.planId) || null;

            let parsedServices = [];
            try {
                parsedServices = typeof sub.plan?.services === 'string' ? JSON.parse(sub.plan.services) : (sub.plan?.services || []);
            } catch (e) {
                parsedServices = [];
            }

            return {
                subscriptionId: sub.id,
                status: effectiveStatus,
                startDate: sub.startDate,
                endDate: sub.endDate,
                createdAt: sub.createdAt,
                isExpired: effectiveStatus === 'EXPIRED',
                plan: sub.plan ? {
                    id: sub.plan.id,
                    name: sub.plan.name,
                    description: sub.plan.description,
                    durationInDays: sub.plan.durationInDays,
                    price: matchedInvoice ? Number(matchedInvoice.amount) : Number(sub.plan.price),
                    currency: sub.plan.currency || 'INR',
                    includedSmsTokens: sub.plan.includedSmsTokens,
                    includedGoogleTokens: sub.plan.includedGoogleTokens,
                    includedStorageMb: sub.plan.includedStorageMb ?? 1024,
                    webAccess: sub.plan.webAccess,
                    appAccess: sub.plan.appAccess,
                    services: parsedServices
                } : null,
                invoice: matchedInvoice ? {
                    invoiceId: matchedInvoice.id,
                    invoiceNumber: matchedInvoice.invoiceNumber,
                    amount: Number(matchedInvoice.amount),
                    status: matchedInvoice.status,
                    paymentMethod: matchedInvoice.paymentMethod,
                    billingDate: matchedInvoice.billingDate,
                    pdfInvoiceUrl: `/v1/merchant/subscription/invoices/${matchedInvoice.id}/pdf`
                } : null
            };
        });

        const data = {
            subscriptions: mappedSubscriptions,
            pagination: {
                total,
                page,
                limit,
                pages: Math.ceil(total / limit) || 1
            }
        };

        return returnFormatter(true, merchantSubscriptionHistorySuccessMessage, data);
    } catch (error) {
        console.error("getMerchantSubscriptionHistoryHelper error:", error);
        return returnFormatter(false, error.message, null);
    }
};

export const generateMerchantSubscriptionInvoicePdfHelper = async (merchantId, invoiceId) => {
    try {
        const invoice = await prisma.saaSInvoice.findFirst({
            where: {
                id: invoiceId,
                merchantId
            },
            include: {
                merchant: true,
                plan: true
            }
        });

        if (!invoice) {
            return returnFormatter(false, merchantSubscriptionInvoiceNotFoundMessage, null);
        }

        const pdfBuffer = await generateSaaSInvoicePdf(invoice);
        return returnFormatter(true, "PDF generated successfully", {
            pdfBuffer,
            invoiceNumber: invoice.invoiceNumber
        });
    } catch (error) {
        console.error("generateMerchantSubscriptionInvoicePdfHelper error:", error);
        return returnFormatter(false, error.message, null);
    }
};

export const getMerchantStorageDetailsHelper = async (merchantId) => {
    const summary = await getMerchantStorageSummary(merchantId);
    if (!summary) {
        return returnFormatter(false, merchantNotFoundMessage);
    }

    const breakdownRaw = await prisma.merchantStorageObject.groupBy({
        by: ["mediaType"],
        where: { merchantId, status: "ACTIVE" },
        _sum: { sizeBytes: true },
        _count: { id: true },
    });

    const breakdown = {
        IMAGE: { files: 0, usedBytes: 0, usedMb: 0 },
        CALL_RECORDING: { files: 0, usedBytes: 0, usedMb: 0 },
        DOCUMENT: { files: 0, usedBytes: 0, usedMb: 0 },
        OTHER: { files: 0, usedBytes: 0, usedMb: 0 },
    };

    for (const row of breakdownRaw) {
        const bytes = Number(row._sum?.sizeBytes || 0);
        breakdown[row.mediaType] = {
            files: row._count?.id || 0,
            usedBytes: bytes,
            usedMb: bytesToMb(bytes),
        };
    }

    return returnFormatter(true, "Merchant storage details fetched successfully.", {
        ...summary,
        breakdown,
    });
};

export const getMerchantStorageFilesHelper = async (merchantId, query = {}) => {
    const page = Math.max(Number(query.page || 1), 1);
    const limit = Math.max(Number(query.limit || 20), 1);
    const skip = (page - 1) * limit;
    const mediaType = query.mediaType ? String(query.mediaType).trim().toUpperCase() : null;

    const where = { merchantId, status: "ACTIVE" };
    if (["IMAGE", "CALL_RECORDING", "DOCUMENT", "OTHER"].includes(mediaType)) {
        where.mediaType = mediaType;
    }

    const [items, total] = await Promise.all([
        prisma.merchantStorageObject.findMany({
            where,
            orderBy: { createdAt: "desc" },
            skip,
            take: limit,
        }),
        prisma.merchantStorageObject.count({ where }),
    ]);

    return returnFormatter(true, "Merchant storage files fetched successfully.", {
        items: items.map((f) => ({
            id: f.id,
            filePath: f.filePath,
            fileUrl: f.fileUrl,
            sizeBytes: Number(f.sizeBytes || 0),
            sizeMb: bytesToMb(f.sizeBytes || 0),
            mediaType: f.mediaType,
            mimeType: f.mimeType,
            uploadedById: f.uploadedById,
            referenceId: f.referenceId,
            createdAt: f.createdAt,
        })),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    });
};

export const deleteMerchantStorageFileHelper = async (merchantId, fileId) => {
    const file = await prisma.merchantStorageObject.findFirst({
        where: { id: fileId, merchantId, status: "ACTIVE" },
    });
    if (!file) {
        return returnFormatter(false, "Storage file record not found.");
    }

    await deleteFileFromFirebase(file.filePath);
    const updatedSummary = await releaseMerchantStorage(merchantId, file.filePath, "Merchant manual file deletion");

    return returnFormatter(true, "File deleted and storage space reclaimed.", {
        deletedFileId: file.id,
        releasedBytes: Number(file.sizeBytes || 0),
        releasedMb: bytesToMb(file.sizeBytes || 0),
        storage: updatedSummary,
    });
};

