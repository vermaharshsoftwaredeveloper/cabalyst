const buildTemplateKey = (value) =>
  String(value || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

export function notificationTemplateFormatter(reqData) {
  const {
    name,
    key,
    channel,
    title,
    subject,
    body,
    variables,
    isActive,
  } = reqData.body || {};

  return {
    name,
    key: key || buildTemplateKey(name),
    channel: channel || "EMAIL",
    subject: subject ?? title ?? null,
    body,
    variables: variables ?? null,
    isActive,
  };
}

export function updateNotificationTemplateFormatter(reqData) {
  const { name, key, channel, title, subject, body, variables, isActive } = reqData.body || {};
  const data = {};

  if (name !== undefined) data.name = name;
  if (key !== undefined) data.key = key || buildTemplateKey(name);
  if (channel !== undefined) data.channel = channel;
  if (subject !== undefined) data.subject = subject;
  else if (title !== undefined) data.subject = title;
  if (body !== undefined) data.body = body;
  if (variables !== undefined) data.variables = variables;
  if (isActive !== undefined) data.isActive = isActive;

  return data;
}
