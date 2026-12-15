const formatAddedDate = (date) => {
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

export const formatTourPackageItem = (pkg) => {
  if (!pkg) return null;
  const numPrice = Number(pkg.startingPrice || 0);

  return {
    id: pkg.id,
    name: pkg.name,
    imageUrl: pkg.imageUrl || null,
    duration: pkg.duration,
    startingPrice: numPrice,
    formattedPrice: formatPriceINR(numPrice),
    stateId: pkg.stateId || null,
    stateName: pkg.state?.name || null,
    stateCode: pkg.state?.code || null,
    placesCovered: pkg.placesCovered || null,
    description: pkg.description,
    status: pkg.status,
    addedDate: formatAddedDate(pkg.createdAt),
    createdAt: pkg.createdAt,
    updatedAt: pkg.updatedAt,
  };
};

export const formatTourPackagesListResponse = ({
  packages,
  total,
  page,
  limit,
  summary,
  availableStates,
  availableDurations,
}) => ({
  summary: {
    totalPackages: summary?.totalPackages ?? total,
    activePackages: summary?.activePackages ?? 0,
    inactivePackages: summary?.inactivePackages ?? 0,
    coveredStates: summary?.coveredStates ?? 0,
  },
  items: packages.map(formatTourPackageItem),
  pagination: {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit) || 1,
  },
  availableStates: availableStates || [],
  availableDurations: availableDurations || [],
});

