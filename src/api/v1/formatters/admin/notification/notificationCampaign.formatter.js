
const mapAudienceType = (targetAudience, targetRole) => {
  const normalizedAudience = String(targetAudience || "").trim().toUpperCase();
  const normalizedRole = String(targetRole || "").trim().toUpperCase();

  switch (normalizedAudience || normalizedRole) {
    case "DRIVERS_ONLY":
    case "DRIVER":
      return "DRIVERS_ONLY";
    case "RIDERS_ONLY":
    case "PASSENGER":
    case "RIDER":
      return "RIDERS_ONLY";
    case "ALL_USERS":
    default:
      return "ALL_USERS";
  }
};

export function notificationCampaignFormatter(reqData) {
  const {
    title,
    body,
    message,
    imageUrl,
    channel,
    targetAudience,
    targetRole,
    cityId,
    locationId,
    isScheduled,
    scheduledAt,
  } = reqData.body || {};

  return {
    title,
    message: body || message,
    imageUrl: imageUrl || null,
    channel: channel || "PUSH",
    audienceType: mapAudienceType(targetAudience, targetRole),
    targetFilter: cityId || locationId ? { cityId: cityId || locationId } : null,
    status: isScheduled ? "SCHEDULED" : "PROCESSING",
    scheduledAt: isScheduled ? scheduledAt : null,
  };
}

export function updateNotificationCampaignFormatter(reqData) {
  const {
    title,
    body,
    message,
    imageUrl,
    channel,
    targetAudience,
    targetRole,
    cityId,
    locationId,
    isScheduled,
    scheduledAt,
  } = reqData.body || {};
  const data = {};

  if (title !== undefined) data.title = title;
  if (body !== undefined || message !== undefined) data.message = body || message;
  if (imageUrl !== undefined) data.imageUrl = imageUrl || null;
  if (channel !== undefined) data.channel = channel;
  if (targetAudience !== undefined || targetRole !== undefined) {
    data.audienceType = mapAudienceType(targetAudience, targetRole);
  }
  if (cityId !== undefined || locationId !== undefined) {
    data.targetFilter = cityId || locationId ? { cityId: cityId || locationId } : null;
  }
  if (isScheduled !== undefined) {
    data.status = isScheduled ? "SCHEDULED" : "PROCESSING";
    data.scheduledAt = isScheduled ? scheduledAt : null;
  } else if (scheduledAt !== undefined) {
    data.scheduledAt = scheduledAt;
  }

  return data;
}

