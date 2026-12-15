export const saasPlanV2CreateFormatter = (body = {}) => {
    const name = body.name ? String(body.name).trim() : undefined;
    const slug = body.slug
        ? String(body.slug).trim().toLowerCase()
        : (name ? String(name).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : undefined);

    return {
        name,
        slug,
        description: body.description ? String(body.description).trim() : null,
        monthlyPrice: body.monthlyPrice !== undefined && body.monthlyPrice !== null && body.monthlyPrice !== ""
            ? parseFloat(body.monthlyPrice)
            : undefined,
        yearlyPrice: body.yearlyPrice !== undefined && body.yearlyPrice !== null && body.yearlyPrice !== ""
            ? parseFloat(body.yearlyPrice)
            : undefined,
        webAccess: body.webAccess !== undefined ? Boolean(body.webAccess) : true,
        appAccess: body.appAccess !== undefined ? Boolean(body.appAccess) : false,
        includedSmsTokens: body.includedSmsTokens !== undefined ? parseInt(body.includedSmsTokens, 10) : 0,
        includedGoogleTokens: body.includedGoogleTokens !== undefined ? parseInt(body.includedGoogleTokens, 10) : 0,
        includedStorageMb: body.includedStorageMb !== undefined && body.includedStorageMb !== null && body.includedStorageMb !== ""
            ? parseInt(body.includedStorageMb, 10)
            : 1024,
        includedCallMins: body.includedCallMins !== undefined && body.includedCallMins !== null && body.includedCallMins !== ""
            ? parseInt(body.includedCallMins, 10)
            : 0,
        services: Array.isArray(body.services) ? body.services : [],
        status: body.status ? String(body.status).toUpperCase() : "ACTIVE",
    };
};

export const saasPlanV2UpdateFormatter = (body = {}) => {
    const formatted = {};
    if (body.name !== undefined) formatted.name = String(body.name).trim();
    if (body.slug !== undefined) formatted.slug = String(body.slug).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (body.description !== undefined) formatted.description = body.description ? String(body.description).trim() : null;
    if (body.monthlyPrice !== undefined) {
        formatted.monthlyPrice = (body.monthlyPrice !== null && body.monthlyPrice !== "")
            ? parseFloat(body.monthlyPrice)
            : null;
    }
    if (body.yearlyPrice !== undefined) {
        formatted.yearlyPrice = (body.yearlyPrice !== null && body.yearlyPrice !== "")
            ? parseFloat(body.yearlyPrice)
            : null;
    }
    if (body.webAccess !== undefined) formatted.webAccess = Boolean(body.webAccess);
    if (body.appAccess !== undefined) formatted.appAccess = Boolean(body.appAccess);
    if (body.includedSmsTokens !== undefined) formatted.includedSmsTokens = parseInt(body.includedSmsTokens, 10);
    if (body.includedGoogleTokens !== undefined) formatted.includedGoogleTokens = parseInt(body.includedGoogleTokens, 10);
    if (body.includedStorageMb !== undefined && body.includedStorageMb !== null && body.includedStorageMb !== "") {
        formatted.includedStorageMb = parseInt(body.includedStorageMb, 10);
    }
    if (body.includedCallMins !== undefined && body.includedCallMins !== null && body.includedCallMins !== "") {
        formatted.includedCallMins = parseInt(body.includedCallMins, 10);
    }
    if (body.services !== undefined) formatted.services = Array.isArray(body.services) ? body.services : [];
    if (body.status !== undefined) formatted.status = String(body.status).toUpperCase();
    return formatted;
};

export const formatPlanResponse = (plan) => {
    if (!plan) return null;

    const isWebOnly = Boolean(plan.webAccess && !plan.appAccess);
    const varieties = {};

    // Monthly variety: only available when NOT web-only
    if (!isWebOnly && plan.monthlyPrice !== null && plan.monthlyPrice !== undefined) {
        const monthlyNum = Number(plan.monthlyPrice);
        varieties.monthly = {
            billingCycle: "MONTHLY",
            durationInDays: 30,
            price: monthlyNum,
            formattedPrice: monthlyNum.toFixed(2),
            autoPaySupported: true,
        };
    }

    // Yearly variety: available for both web-only and web+app
    if (plan.yearlyPrice !== null && plan.yearlyPrice !== undefined) {
        const yearlyNum = Number(plan.yearlyPrice);
        const yearlyObj = {
            billingCycle: "YEARLY",
            durationInDays: 365,
            price: yearlyNum,
            formattedPrice: yearlyNum.toFixed(2),
            autoPaySupported: false,
        };

        if (!isWebOnly && plan.monthlyPrice !== null && plan.monthlyPrice !== undefined) {
            const annualMonthlyCost = Number(plan.monthlyPrice) * 12;
            const savings = Math.max(0, annualMonthlyCost - yearlyNum);
            yearlyObj.annualSavings = Number(savings.toFixed(2));
            yearlyObj.savingsPercentage = annualMonthlyCost > 0
                ? Number(((savings / annualMonthlyCost) * 100).toFixed(2))
                : 0;
        }

        varieties.yearly = yearlyObj;
    }

    // Parse services if stringified
    let services = [];
    try {
        services = typeof plan.services === "string" ? JSON.parse(plan.services) : plan.services;
        if (!Array.isArray(services)) services = [];
    } catch {
        services = [];
    }

    return {
        id: plan.id,
        name: plan.name,
        slug: plan.slug,
        description: plan.description,
        webAccess: plan.webAccess,
        appAccess: plan.appAccess,
        isWebOnly,
        includedSmsTokens: plan.includedSmsTokens,
        includedGoogleTokens: plan.includedGoogleTokens,
        includedStorageMb: plan.includedStorageMb ?? 1024,
        includedCallMins: plan.includedCallMins ?? 0,
        services,
        status: plan.status,
        varieties,
        legacyCompat: {
            price: plan.price !== null && plan.price !== undefined ? Number(plan.price) : 0,
            durationInDays: plan.durationInDays || (isWebOnly ? 365 : 30),
        },
        createdAt: plan.createdAt,
        updatedAt: plan.updatedAt,
    };
};

