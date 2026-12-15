export const enquiryFormatter = (enquiry) => {
    if (!enquiry) return null;

    return {
        id: enquiry.id,
        merchantId: enquiry.merchantId,
        userId: enquiry.userId || null,
        name: enquiry.name,
        number: enquiry.number,
        email: enquiry.email || null,
        message: enquiry.message,
        createdAt: enquiry.createdAt,
        updatedAt: enquiry.updatedAt,
    };
};
