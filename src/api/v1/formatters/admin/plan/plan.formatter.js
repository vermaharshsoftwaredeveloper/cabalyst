export const saasPlanCreateFormatter = (body = {}) => ({
    name: body.name ? String(body.name).trim() : undefined,
    slug: body.slug ? String(body.slug).trim().toLowerCase() : (body.name ? String(body.name).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') : undefined),
    description: body.description ? String(body.description).trim() : null,
    price: body.price !== undefined ? parseFloat(body.price) : undefined,
    monthlyPrice: body.monthlyPrice !== undefined && body.monthlyPrice !== null ? parseFloat(body.monthlyPrice) : null,
    yearlyPrice: body.yearlyPrice !== undefined && body.yearlyPrice !== null ? parseFloat(body.yearlyPrice) : null,
    durationInDays: body.durationInDays !== undefined ? parseInt(body.durationInDays, 10) : undefined,
    webAccess: body.webAccess !== undefined ? Boolean(body.webAccess) : true,
    appAccess: body.appAccess !== undefined ? Boolean(body.appAccess) : false,
    includedSmsTokens: body.includedSmsTokens !== undefined ? parseInt(body.includedSmsTokens, 10) : 0,
    includedGoogleTokens: body.includedGoogleTokens !== undefined ? parseInt(body.includedGoogleTokens, 10) : 0,
    includedStorageMb: body.includedStorageMb !== undefined ? parseInt(body.includedStorageMb, 10) : 1024,
    includedCallMins: body.includedCallMins !== undefined ? parseInt(body.includedCallMins, 10) : 0,
    services: Array.isArray(body.services) ? body.services : [],
    status: body.status ? String(body.status).toUpperCase() : "ACTIVE",
});

export const saasPlanUpdateFormatter = (body = {}) => {
    const formatted = {};
    if (body.name !== undefined) formatted.name = String(body.name).trim();
    if (body.slug !== undefined) formatted.slug = String(body.slug).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
    if (body.description !== undefined) formatted.description = body.description ? String(body.description).trim() : null;
    if (body.price !== undefined) formatted.price = parseFloat(body.price);
    if (body.monthlyPrice !== undefined) formatted.monthlyPrice = body.monthlyPrice !== null ? parseFloat(body.monthlyPrice) : null;
    if (body.yearlyPrice !== undefined) formatted.yearlyPrice = body.yearlyPrice !== null ? parseFloat(body.yearlyPrice) : null;
    if (body.durationInDays !== undefined) formatted.durationInDays = parseInt(body.durationInDays, 10);
    if (body.webAccess !== undefined) formatted.webAccess = Boolean(body.webAccess);
    if (body.appAccess !== undefined) formatted.appAccess = Boolean(body.appAccess);
    if (body.includedSmsTokens !== undefined) formatted.includedSmsTokens = parseInt(body.includedSmsTokens, 10);
    if (body.includedGoogleTokens !== undefined) formatted.includedGoogleTokens = parseInt(body.includedGoogleTokens, 10);
    if (body.includedStorageMb !== undefined) formatted.includedStorageMb = parseInt(body.includedStorageMb, 10);
    if (body.includedCallMins !== undefined) formatted.includedCallMins = parseInt(body.includedCallMins, 10);
    if (body.services !== undefined) formatted.services = Array.isArray(body.services) ? body.services : [];
    if (body.status !== undefined) formatted.status = String(body.status).toUpperCase();
    return formatted;
};
