const formatDate = (date) => {
  if (!date) return null;
  const d = new Date(date);
  if (isNaN(d.getTime())) return null;
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
};

const formatPriceINR = (amount) => {
  const num = Number(amount || 0);
  return `₹${num.toLocaleString('en-IN')}`;
};

export const formatTourPackageEnquiryItem = (enquiry) => {
  if (!enquiry) return null;

  return {
    id: enquiry.id,
    enquiryId: enquiry.enquiryId,
    customerName: enquiry.customerName,
    phoneNumber: enquiry.phoneNumber,
    email: enquiry.email || null,
    travelDate: enquiry.travelDate ? formatDate(enquiry.travelDate) : null,
    rawTravelDate: enquiry.travelDate || null,
    numberOfTravellers: enquiry.numberOfTravellers || 1,
    pickupLocation: enquiry.pickupLocation || null,
    message: enquiry.message || null,
    status: enquiry.status,
    createdAt: enquiry.createdAt,
    updatedAt: enquiry.updatedAt,
    package: enquiry.package
      ? {
          id: enquiry.package.id,
          name: enquiry.package.name,
          imageUrl: enquiry.package.imageUrl || null,
          duration: enquiry.package.duration,
          startingPrice: Number(enquiry.package.startingPrice || 0),
          formattedPrice: formatPriceINR(enquiry.package.startingPrice),
          stateId: enquiry.package.stateId || null,
          stateName: enquiry.package.state?.name || null,
          placesCovered: enquiry.package.placesCovered || null,
          description: enquiry.package.description || null,
        }
      : null,
  };
};

export const formatTourPackageEnquiryListResponse = ({
  enquiries,
  total,
  page,
  limit,
  summary,
}) => ({
  summary: {
    totalEnquiries: summary?.totalEnquiries ?? total,
    newEnquiries: summary?.newEnquiries ?? 0,
    contactedEnquiries: summary?.contactedEnquiries ?? 0,
    convertedEnquiries: summary?.convertedEnquiries ?? 0,
    cancelledEnquiries: summary?.cancelledEnquiries ?? 0,
  },
  items: enquiries.map(formatTourPackageEnquiryItem),
  pagination: {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit) || 1,
  },
});

