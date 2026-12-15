export const formatLeadField = (field, merchantField) => ({
  fieldKey: field.fieldKey,
  label: field.label,
  description: field.description,
  isRequired: Boolean(merchantField?.isRequired ?? field.isRequired),
  showInForm: Boolean(merchantField?.showInForm ?? field.defaultShowInForm),
  displayOrder: merchantField?.displayOrder ?? field.displayOrder,
});

export const formatLeadFieldsResponse = (masterFields, merchantFields, setting) => {
  const merchantFieldMap = new Map();
  if (Array.isArray(merchantFields)) {
    merchantFields.forEach((mf) => merchantFieldMap.set(mf.fieldKey, mf));
  }

  const fields = masterFields
    .map((mf) => formatLeadField(mf, merchantFieldMap.get(mf.fieldKey)))
    .sort((a, b) => a.displayOrder - b.displayOrder);

  const totalFields = fields.length;
  const enabledCount = fields.filter((f) => f.showInForm).length;

  return {
    totalFields,
    enabledCount,
    summaryText: `${enabledCount} of ${totalFields} fields enabled`,
    verifyViaOtp: Boolean(setting?.verifyViaOtp),
    notifyEmail: setting?.notifyEmail || null,
    fields,
  };
};

export const formatLeadItem = (lead) => {
  if (!lead) return null;
  return {
    id: lead.leadId,
    enquiryId: lead.enquiryId,
    customerName: lead.customerName,
    phoneNumber: lead.phoneNumber,
    email: lead.email || null,
    city: lead.city || null,
    cityFrom: lead.cityFrom || null,
    cityTo: lead.cityTo || null,
    company: lead.company || null,
    subject: lead.subject || null,
    message: lead.message || null,
    serviceType: lead.serviceType || null,
    additionalData: lead.additionalData || null,
    isOtpVerified: Boolean(lead.isOtpVerified),
    status: lead.status,
    source: lead.source,
    createdAt: lead.createdAt,
    updatedAt: lead.updatedAt,
  };
};

export const formatLeadsListResponse = (leads, total, page, limit) => ({
  items: leads.map(formatLeadItem),
  pagination: {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit) || 1,
  },
});

