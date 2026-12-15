const normalizeOptionalText = (value) => {
    if (typeof value !== "string") return null;

    const normalized = value.trim();
    return normalized.length ? normalized : null;
};

const normalizeCountryCode = (value) => {
    const normalized = normalizeOptionalText(value);
    if (!normalized) return null;

    return normalized.startsWith("+") ? normalized : `+${normalized}`;
};

const normalizePhoneNumber = (value) => {
    if (typeof value !== "string") return "";

    return value.replace(/\s+/g, "").trim();
};

const buildPhoneKey = (countryCode, phoneNo) => {
    return `${normalizeCountryCode(countryCode) || ""}:${normalizePhoneNumber(phoneNo)}`;
};

const formatEmergencyContact = (contact) => {
    const countryCode = normalizeCountryCode(contact.countryCode);
    const phoneNo = normalizePhoneNumber(contact.phoneNo);

    return {
        id: contact.id,
        name: contact.name,
        relationship: contact.relationship || null,
        countryCode,
        phoneNo,
        email: contact.email || null,
        displayPhone: `${countryCode ? `${countryCode} ` : ""}${phoneNo}`.trim(),
        isPrimary: Boolean(contact.isPrimary),
        isActive: Boolean(contact.isActive),
        createdAt: contact.createdAt,
        updatedAt: contact.updatedAt,
    };
};

export {
    normalizeOptionalText,
    normalizeCountryCode,
    normalizePhoneNumber,
    buildPhoneKey,
    formatEmergencyContact,
};
