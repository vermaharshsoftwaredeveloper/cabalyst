import { mkdir, writeFile } from 'fs/promises';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const outDir = resolve(rootDir, 'docs/postman');
const defaultBaseUrl = new URL('http://127.0.0.1:8000');
const defaultBaseHost = defaultBaseUrl.hostname.split('.');

const baseUrlVar = '{{baseUrl}}';

const collectionVariables = [
  ['baseUrl', 'http://127.0.0.1:8000'],
  ['adminToken', ''],
  ['adminRoleId', ''],
  ['adminUserId', ''],
  ['adminAuditLogId', ''],
  ['superAdminEmail', 'harshdata06@gmail.com'],
  ['superAdminPassword', '123456789'],
  ['merchantToken', ''],
  ['merchantId', ''],
  ['merchantCode', ''],
  ['merchantOwnerEmail', 'owner.northwind@rideswift.com'],
  ['merchantOwnerPassword', 'RideSwift@123'],
  ['merchantOwnerPhone', '9990002222'],
  ['userToken', ''],
  ['driverToken', ''],
  ['userId', ''],
  ['driverUid', ''],
  ['driverVehicleId', ''],
  ['userBookingId', ''],
  ['driverBookingId', ''],
  ['parcelBookingId', ''],
  ['airportBookingId', ''],
  ['rentalBookingId', ''],
  ['outstationBookingId', ''],
  ['contentSlug', 'merchant-terms-conditions'],
  ['paymentMethodId', ''],
  ['locationId', ''],
  ['contactId', ''],
  ['notificationId', ''],
  ['adminNotificationId', ''],
  ['merchantNotificationId', ''],
  ['documentId', ''],
  ['adminDocumentId', ''],
  ['driverVehicleDocumentId', ''],
  ['alertId', ''],
  ['merchantAccessSnapshot', ''],
  ['merchantAccessFeatures', ''],
  ['merchantAccessPermissions', ''],
  ['merchantAccessGrants', ''],
  ['merchantAccessGrantId', ''],
  ['merchantDelegatedUserId', ''],
  ['merchantAccessAuditLogId', ''],
  ['vehicleCategoryId', ''],
  ['serviceTypeId', ''],
  ['stateId', ''],
  ['cityId', ''],
  ['countryId', ''],
  ['merchantUserId', ''],
  ['merchantDriverId', ''],
  ['merchantVehicleId', ''],
  ['merchantDocumentRuleId', ''],
  ['merchantInfoPageId', ''],
  ['vehicleDocumentConfigId', ''],
  ['merchantBookingId', ''],
  ['merchantPromoCodeId', ''],
  ['merchantBannerId', ''],
  ['merchantMilestoneId', ''],
  ['merchantPricingRuleId', ''],
  ['merchantPricingHistoryId', ''],
  ['merchantAuditLogId', ''],
  ['platformSettingId', ''],
  ['platformSettingKey', ''],
  ['platformSettingAccessAdminId', ''],
  ['adminDocumentTargetType', ''],
  ['vehicleCategorySuggestionId', ''],
  ['countryDirectoryId', ''],
  ['stateDirectoryId', ''],
  ['cityDirectoryId', ''],
  ['languageDirectoryId', ''],
  ['marketCountryId', ''],
  ['zoneId', ''],
  ['saasPlanId', ''],
  ['passengerId', ''],
  ['merchantRoleId', ''],
  ['merchantStaffUserId', ''],
  ['merchantRbacAuditLogId', ''],
];

const environmentVariables = collectionVariables.map(([key, value]) => ({
  key,
  value,
  type: 'default',
  enabled: true,
}));

const collectionVariableEntries = collectionVariables.map(([key, value]) => ({
  key,
  value,
}));

const jsonBody = (value) => JSON.stringify(value, null, 2);

const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const toTitleLabel = (value) =>
  String(value || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^./, (char) => char.toUpperCase());

const summarizeValue = (value) => {
  if (Array.isArray(value)) {
    if (!value.length) return 'array[]';
    return `array[${summarizeValue(value[0])}]`;
  }

  if (isPlainObject(value)) {
    const keys = Object.entries(value).map(([key, nestedValue]) => `  ${key}: ${summarizeValue(nestedValue)}`);
    return `object {\n${keys.join('\n')}\n}`;
  }

  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') {
    if (value.startsWith('{{') && value.endsWith('}}')) return `variable ${value}`;
    return 'string';
  }
  if (typeof value === 'number') return 'number';
  if (typeof value === 'boolean') return 'boolean';
  return typeof value;
};

const guessSearchBasis = ({ name, path }) => {
  const signature = `${name} ${path}`.toLowerCase();

  if (signature.includes('merchant merchant') || signature.includes('/managemerchants')) {
    return 'Search matches merchant name, code, legal name, contact name, email, phone number, and logo URL.';
  }

  if (signature.includes('merchant users') || signature.includes('/merchant/users')) {
    return 'Search matches first name, last name, referral code, full name, email, phone number, and display id.';
  }

  if (signature.includes('merchant drivers') || signature.includes('/merchant/drivers')) {
    return 'Search matches driver id, first name, last name, display id, full name, email, phone number, vehicle plate number, RC number, brand, model name, and city name.';
  }

  if (signature.includes('driver') && signature.includes('/driver')) {
    return 'Search is module specific and usually matches driver id, display id, names, phone number, email, city, booking id, or vehicle details when supported by the backend helper.';
  }

  if (signature.includes('vehicle category') || signature.includes('/vehiclecategory')) {
    return 'Search matches category name, vehicle type, and related status filters.';
  }

  if (signature.includes('service type') || signature.includes('/servicetype')) {
    return 'Search matches service type name and code.';
  }

  if (signature.includes('state') || signature.includes('country') || signature.includes('city')) {
    return 'Search matches the location name and code fields, and city list search also matches the parent state name.';
  }

  if (signature.includes('booking') || signature.includes('/ride')) {
    return 'Search is module specific and usually matches booking id, display id, passenger name, driver name, route text, or status when the backend helper exposes search.';
  }

  if (signature.includes('promocode') || signature.includes('promo')) {
    return 'Search typically matches promo code, title, or status.';
  }

  if (signature.includes('banner')) {
    return 'Search typically matches banner title, position, app target, redirect URL, or status.';
  }

  if (signature.includes('reward')) {
    return 'Search typically matches reward setting name, owner type, or status.';
  }

  if (signature.includes('milestone')) {
    return 'Search typically matches owner type, metric type, threshold, or active state.';
  }

  if (signature.includes('notification')) {
    return 'Search typically matches notification name, key, subject, title, or body text.';
  }

  if (signature.includes('pricing')) {
    return 'Search typically matches pricing name, city, vehicle category, service type, or pricing code fields.';
  }

  return 'Search is handled by the backend list helper with module-specific text fields.';
};

const buildRequestDescription = ({ name, method, path, tokenVar = null, body = null, formData = null, query = null, tests = [] }) => {
  const lines = [];
  lines.push(`### Purpose`);
  lines.push(`Use this request to ${name.toLowerCase()} through the backend route \`${method} ${path}\`.`);
  lines.push('');
  lines.push(`### How to run`);
  if (tokenVar) {
    lines.push(`1. Make sure \`${tokenVar}\` is populated in the collection/environment variables.`);
  } else {
    lines.push('1. No bearer token is required for this request unless the route middleware enforces one.');
  }
  lines.push('2. Keep the sample body/query values as a starting point, then replace ids or sample text with your own data.');
  if (tests.length) {
    lines.push('3. The collection test script saves the next id/token automatically when the response includes it.');
  }
  lines.push('');

  if (body !== null) {
    lines.push('### Body Shape');
    lines.push('The sample body is already present in the request editor. Its shape is:');
    lines.push('```text');
    lines.push(summarizeValue(body));
    lines.push('```');
    lines.push('');
  }

  if (formData !== null) {
    lines.push('### Form Data Shape');
    lines.push('The request uses `multipart/form-data` with the following fields/files:');
    lines.push('```text');
    for (const item of formData) {
      lines.push(`- ${item.key} (${item.type}): ${item.value || item.src || 'attached file'}`);
    }
    lines.push('```');
    lines.push('');
  }

  if (query !== null) {
    const queryKeys = Object.keys(query);
    if (queryKeys.length) {
      lines.push('### Query Params');
      lines.push(`This request uses: ${queryKeys.map((key) => `\`${key}\``).join(', ')}.`);
      if (queryKeys.includes('search')) {
        lines.push(`Search basis: ${guessSearchBasis({ name, path })}`);
      }
      lines.push('');
    }
  }

  lines.push('### Notes');
  lines.push('If the backend response contains a generated id, the follow-up requests in the same module reuse it through collection variables.');

  return lines.join('\n');
};

const buildRideVariantFolder = ({
  folderName,
  basePath,
  tokenVar = 'userToken',
  bookingVar,
  includeTrack = true,
  includePauseResume = false,
}) =>
  folder(folderName, [
    request({
      name: `${folderName} Fare Estimate`,
      method: 'POST',
      path: `${basePath}/fare-estimate`,
      tokenVar,
      body: {
        pickupLocation: {
          latitude: 28.6139,
          longitude: 77.209,
          address: 'Connaught Place, New Delhi',
        },
        dropLocation: {
          latitude: 28.7041,
          longitude: 77.1025,
          address: 'Dwarka, New Delhi',
        },
        vehicleCategoryId: '{{vehicleCategoryId}}',
        serviceTypeId: '{{serviceTypeId}}',
      },
    }),
    request({
      name: `${folderName} Book`,
      method: 'POST',
      path: `${basePath}/book`,
      tokenVar,
      body: {
        pickupLocation: {
          latitude: 28.6139,
          longitude: 77.209,
          address: 'Connaught Place, New Delhi',
        },
        dropLocation: {
          latitude: 28.7041,
          longitude: 77.1025,
          address: 'Dwarka, New Delhi',
        },
        vehicleCategoryId: '{{vehicleCategoryId}}',
        serviceTypeId: '{{serviceTypeId}}',
        paymentMethod: 'CASH',
      },
      tests: bookingVar
        ? [
            'const payload = pm.response.json();',
            'const data = payload.items || payload.data || payload.item || payload;',
            `const bookingId = data?.bookingId || data?.item?.bookingId || data?.id;`,
            `if (bookingId) pm.collectionVariables.set("${bookingVar}", bookingId);`,
          ]
        : [],
    }),
    request({
      name: `${folderName} Details`,
      method: 'GET',
      path: `${basePath}/details`,
      tokenVar,
      query: { bookingId: `{{${bookingVar || 'userBookingId'}}}` },
    }),
    request({
      name: `${folderName} History`,
      method: 'GET',
      path: `${basePath}/history`,
      tokenVar,
      query: { page: 1, limit: 10, search: '', fromDate: '', toDate: '', startDate: '', endDate: '' },
    }),
    request({
      name: `${folderName} Cancel`,
      method: 'PATCH',
      path: `${basePath}/cancel`,
      tokenVar,
      body: {
        bookingId: `{{${bookingVar || 'userBookingId'}}}`,
        cancellationReason: 'Cancelled from Postman collection',
      },
    }),
    request({
      name: `${folderName} Status`,
      method: 'GET',
      path: `${basePath}/status`,
      tokenVar,
      query: { bookingId: `{{${bookingVar || 'userBookingId'}}}` },
    }),
    ...(includeTrack
      ? [
          request({
            name: `${folderName} Track`,
            method: 'GET',
            path: `${basePath}/track`,
            tokenVar,
            query: { bookingId: `{{${bookingVar || 'userBookingId'}}}` },
          }),
        ]
      : []),
    request({
      name: `${folderName} Apply Promo`,
      method: 'POST',
      path: `${basePath}/apply-promo`,
      tokenVar,
      body: {
        bookingId: `{{${bookingVar || 'userBookingId'}}}`,
        promoCode: 'SMOKE10',
      },
    }),
    request({
      name: `${folderName} Remove Promo`,
      method: 'POST',
      path: `${basePath}/remove-promo`,
      tokenVar,
      body: {
        bookingId: `{{${bookingVar || 'userBookingId'}}}`,
      },
    }),
    request({
      name: `${folderName} Apply Reward`,
      method: 'POST',
      path: `${basePath}/apply-reward`,
      tokenVar,
      body: {
        bookingId: `{{${bookingVar || 'userBookingId'}}}`,
        rewardCoins: 10,
      },
    }),
    request({
      name: `${folderName} Remove Reward`,
      method: 'POST',
      path: `${basePath}/remove-reward`,
      tokenVar,
      body: {
        bookingId: `{{${bookingVar || 'userBookingId'}}}`,
      },
    }),
    ...(includePauseResume
      ? [
          request({
            name: `${folderName} Pause`,
            method: 'POST',
            path: `${basePath}/pause`,
            tokenVar,
            body: {
              bookingId: `{{${bookingVar || 'userBookingId'}}}`,
            },
          }),
          request({
            name: `${folderName} Resume`,
            method: 'POST',
            path: `${basePath}/resume`,
            tokenVar,
            body: {
              bookingId: `{{${bookingVar || 'userBookingId'}}}`,
            },
          }),
        ]
      : []),
  ]);

const buildUrl = (path, query = null) => {
  let rawPath = path;
  const queryEntries = [];

  if (query && typeof query === 'object') {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') continue;
      queryEntries.push({ key, value: String(value) });
    }
  }

  const [pathname, embeddedQuery = ''] = rawPath.split('?');
  if (embeddedQuery) {
    for (const pair of embeddedQuery.split('&')) {
      if (!pair) continue;
      const [key, ...rest] = pair.split('=');
      if (!key) continue;
      queryEntries.push({ key, value: rest.length ? rest.join('=') : '' });
    }
  }

  const url = {
    raw: `${baseUrlVar}${rawPath}`,
    protocol: defaultBaseUrl.protocol.replace(':', ''),
    host: defaultBaseHost,
    path: pathname.split('/').filter(Boolean),
  };

  if (defaultBaseUrl.port) {
    url.port = defaultBaseUrl.port;
  }

  if (queryEntries.length) {
    url.query = queryEntries.map(({ key, value }) => ({ key, value }));
  }

  return url;
};

const tests = (...lines) => ({
  listen: 'test',
  script: {
    type: 'text/javascript',
    exec: lines.flat(),
  },
});

const request = ({ name, method, path, tokenVar = null, body = null, formData = null, tests: testLines = [], query = null, description = null }) => {
  const url = buildUrl(path, query);

  const headers = [];
  if (body !== null) {
    headers.push({ key: 'Content-Type', value: 'application/json' });
  }
  if (tokenVar) {
    headers.push({ key: 'Authorization', value: `Bearer {{${tokenVar}}}` });
  }

  const item = {
    name,
    description: description || buildRequestDescription({ name, method, path, tokenVar, body, formData, query, tests: testLines }),
    request: {
      method,
      header: headers,
      url,
    },
  };

  if (body !== null) {
    item.request.body = {
      mode: 'raw',
      raw: jsonBody(body),
      options: {
        raw: {
          language: 'json',
        },
      },
    };
  } else if (formData !== null) {
    item.request.body = {
      mode: 'formdata',
      formdata: formData,
    };
  }

  if (testLines.length) {
    item.event = [tests(testLines)];
  }

  return item;
};

const folder = (name, items) => ({
  name,
  item: items,
});

const saveMerchantSeedTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const merchant = data?.merchant || data;',
  'if (merchant?.merchantId) pm.collectionVariables.set("merchantId", merchant.merchantId);',
  'if (merchant?.code) pm.collectionVariables.set("merchantCode", merchant.code);',
  'pm.collectionVariables.set("merchantOwnerEmail", "owner.northwind@rideswift.com");',
  'pm.collectionVariables.set("merchantOwnerPassword", "RideSwift@123");',
  'pm.collectionVariables.set("merchantOwnerPhone", "9990002222");',
];

const saveMerchantTokenTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const token = data?.token || data?.accessToken || data?.appToken;',
  'if (token) pm.collectionVariables.set("merchantToken", token);',
  'const merchant = data?.merchant || data?.user?.merchant || null;',
  'if (merchant?.merchantId) pm.collectionVariables.set("merchantId", merchant.merchantId);',
  'if (merchant?.code) pm.collectionVariables.set("merchantCode", merchant.code);',
];

const saveMerchantSigninTests = [
  'const access = merchant?.access || null;',
  'if (access?.permissions) pm.collectionVariables.set("merchantAccessPermissions", JSON.stringify(access.permissions));',
  'pm.collectionVariables.set("merchantAccessSnapshot", "");',
  'pm.collectionVariables.set("merchantAccessFeatures", "");',
  'pm.collectionVariables.set("merchantAccessGrants", "");',
];

const saveMerchantAccessSnapshotTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const merchant = data?.merchant || null;',
  'const access = merchant?.access || null;',
  'if (merchant?.merchantId) pm.collectionVariables.set("merchantId", merchant.merchantId);',
  'if (merchant?.code) pm.collectionVariables.set("merchantCode", merchant.code);',
  'if (access) pm.collectionVariables.set("merchantAccessSnapshot", JSON.stringify(access));',
  'if (access?.features) pm.collectionVariables.set("merchantAccessFeatures", JSON.stringify(access.features));',
  'if (access?.permissions) pm.collectionVariables.set("merchantAccessPermissions", JSON.stringify(access.permissions));',
  'if (access?.grants) pm.collectionVariables.set("merchantAccessGrants", JSON.stringify(access.grants));',
];

const saveAdminTokenTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const token = data?.token || data?.accessToken || data?.appToken;',
  'if (token) pm.collectionVariables.set("adminToken", token);',
  'const user = data?.user || data?.account || data?.admin || null;',
  'if (user?.email) pm.collectionVariables.set("superAdminEmail", user.email);',
];

const saveUserTokenTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const token = data?.token || data?.accessToken || data?.appToken;',
  'if (token) pm.collectionVariables.set("userToken", token);',
  'const user = data?.user || data?.account || null;',
  'if (user?.uid || user?.id) pm.collectionVariables.set("userId", user.uid || user.id);',
];

const saveDriverTokenTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const token = data?.token || data?.accessToken || data?.appToken;',
  'if (token) pm.collectionVariables.set("driverToken", token);',
  'const user = data?.user || data?.account || null;',
  'if (user?.uid || user?.id) pm.collectionVariables.set("driverUid", user.uid || user.id);',
];

const saveAppUserIdTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const user = data?.user || data?.item || data;',
  'const userId = user?.uid || user?.id || data?.uid || data?.id;',
  'if (userId) pm.collectionVariables.set("userId", userId);',
];

const saveAppDriverIdTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const driver = data?.driver || data?.item || data;',
  'const driverId = driver?.driverId || driver?.uid || driver?.id || data?.driverId || data?.uid || data?.id;',
  'if (driverId) pm.collectionVariables.set("driverUid", driverId);',
];

const saveDriverVehicleIdTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const vehicle = data?.vehicle || data?.item || data;',
  'const vehicleId = vehicle?.driverVehicleId || vehicle?.vehicleId || vehicle?.id || data?.driverVehicleId || data?.vehicleId || data?.id;',
  'if (vehicleId) pm.collectionVariables.set("driverVehicleId", vehicleId);',
];

const savePaymentMethodIdTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const item = data?.item || data?.paymentMethod || data;',
  'const paymentMethodId = item?.paymentMethodId || item?.id || data?.paymentMethodId || data?.id;',
  'if (paymentMethodId) pm.collectionVariables.set("paymentMethodId", paymentMethodId);',
];

const saveFavoriteLocationIdTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const item = data?.item || data?.location || data;',
  'const locationId = item?.locationId || item?.id || data?.locationId || data?.id;',
  'if (locationId) pm.collectionVariables.set("locationId", locationId);',
];

const saveEmergencyContactIdTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const item = data?.item || data?.contact || data;',
  'const contactId = item?.contactId || item?.id || data?.contactId || data?.id;',
  'if (contactId) pm.collectionVariables.set("contactId", contactId);',
];

const saveAdminRoleTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const role = data?.item || data?.role || data;',
  'if (role?.id || role?.permissionGroupId) pm.collectionVariables.set("adminRoleId", role.id || role.permissionGroupId);',
];

const saveAdminUserTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const user = data?.item || data?.user || data;',
  'if (user?.uid || user?.id) pm.collectionVariables.set("adminUserId", user.uid || user.id);',
];

const saveAdminAuditLogTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const rows = data?.rows || data?.items || data || [];',
  'const first = Array.isArray(rows) ? rows[0] : null;',
  'if (first?.id) pm.collectionVariables.set("adminAuditLogId", first.id);',
];

const saveAuditLogTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const rows = data?.rows || data?.items || data || [];',
  'const first = Array.isArray(rows) ? rows[0] : null;',
  'if (first?.id) pm.collectionVariables.set("merchantAuditLogId", first.id);',
];

const saveMerchantRoleTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const role = data?.item || data?.role || data;',
  'if (role?.id || role?.permissionGroupId) pm.collectionVariables.set("merchantRoleId", role.id || role.permissionGroupId);',
];

const saveMerchantStaffUserTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const user = data?.item || data?.user || data;',
  'if (user?.uid || user?.id) pm.collectionVariables.set("merchantStaffUserId", user.uid || user.id);',
];

const saveMerchantRbacAuditLogTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const rows = data?.rows || data?.items || data || [];',
  'const first = Array.isArray(rows) ? rows[0] : null;',
  'if (first?.id) pm.collectionVariables.set("merchantRbacAuditLogId", first.id);',
];

const saveMerchantAccessGrantTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const item = data?.item || data?.grant || data;',
  'if (item?.id) pm.collectionVariables.set("merchantAccessGrantId", item.id);',
  'if (item?.userId) pm.collectionVariables.set("merchantDelegatedUserId", item.userId);',
];

const saveMerchantAccessGrantListTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const rows = data?.rows || data?.items || data || [];',
  'const first = Array.isArray(rows) ? rows[0] : null;',
  'if (first?.id) pm.collectionVariables.set("merchantAccessGrantId", first.id);',
  'if (first?.userId) pm.collectionVariables.set("merchantDelegatedUserId", first.userId);',
];

const saveMerchantAccessAuditTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const rows = data?.rows || data?.items || data || [];',
  'const first = Array.isArray(rows) ? rows[0] : null;',
  'if (first?.id) pm.collectionVariables.set("merchantAccessAuditLogId", first.id);',
];

const saveUserIdTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const userId = data?.item?.userId || data?.item?.id || data?.userId || data?.id;',
  'if (userId) pm.collectionVariables.set("merchantUserId", userId);',
];

const saveDriverIdTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const driverId = data?.item?.driverId || data?.driverId || data?.id;',
  'if (driverId) pm.collectionVariables.set("merchantDriverId", driverId);',
];

const saveVehicleIdTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const vehicleId = data?.vehicleId || data?.item?.vehicleId || data?.item?.id || data?.id;',
  'if (vehicleId) pm.collectionVariables.set("merchantVehicleId", vehicleId);',
];

const saveDocumentRuleTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const rule = data?.item || data?.rule || data;',
  'if (rule?.ruleId || rule?.id) pm.collectionVariables.set("merchantDocumentRuleId", rule.ruleId || rule.id);',
  'const item = Array.isArray(rule?.items) ? rule.items[0] : null;',
  'if (item?.documentConfigId) pm.collectionVariables.set("vehicleDocumentConfigId", item.documentConfigId);',
  'if (!item?.documentConfigId && item?.ruleItemId) pm.collectionVariables.set("vehicleDocumentConfigId", item.ruleItemId);',
];

const saveBookingIdTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const bookingId = data?.bookingId || data?.item?.bookingId || data?.id;',
  'if (bookingId) pm.collectionVariables.set("merchantBookingId", bookingId);',
];

const savePromoTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const promoId = data?.id || data?.item?.id || data?.promoCodeId;',
  'if (promoId) pm.collectionVariables.set("merchantPromoCodeId", promoId);',
];

const saveBannerTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const bannerId = data?.id || data?.item?.id;',
  'if (bannerId) pm.collectionVariables.set("merchantBannerId", bannerId);',
];

const saveMilestoneTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const milestoneId = data?.id || data?.item?.id;',
  'if (milestoneId) pm.collectionVariables.set("merchantMilestoneId", milestoneId);',
];

const saveVehicleCategoryTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const rows = data?.rows || data?.items || data || [];',
  'const first = Array.isArray(rows) ? rows[0] : null;',
  'if (first?.id) pm.collectionVariables.set("vehicleCategoryId", first.id);',
];

const saveServiceTypeTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const rows = data?.rows || data?.items || data || [];',
  'const preferred = Array.isArray(rows) ? rows.find((row) => String(row?.code || row?.name || "").toUpperCase() === "LOCAL") || rows[0] : null;',
  'if (preferred?.id) pm.collectionVariables.set("serviceTypeId", preferred.id);',
];

const saveAdminVehicleCategoryIdTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const item = data?.item || data?.item || data;',
  'if (item?.id) pm.collectionVariables.set("vehicleCategoryId", item.id);',
  'if (Array.isArray(data?.items) && data.items[0]?.id) pm.collectionVariables.set("vehicleCategoryId", data.items[0].id);',
  'if (Array.isArray(data?.rows) && data.rows[0]?.id) pm.collectionVariables.set("vehicleCategoryId", data.rows[0].id);',
];

const savePricingRuleTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const rule = data?.item || data?.pricingRule || data?.pricing || data;',
  'if (rule?.pricingRuleId || rule?.id) pm.collectionVariables.set("merchantPricingRuleId", rule.pricingRuleId || rule.id);',
];

const savePricingHistoryTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const rows = data?.rows || data?.items || data?.history || data || [];',
  'const first = Array.isArray(rows) ? rows[0] : null;',
  'if (first?.pricingRuleHistoryId || first?.id) pm.collectionVariables.set("merchantPricingHistoryId", first.pricingRuleHistoryId || first.id);',
];

const saveMerchantInfoPageTests = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const page = data?.item || data?.infoPage || data?.page || data;',
  'if (page?.id) pm.collectionVariables.set("merchantInfoPageId", page.id);',
];

const saveLocationTests = (kind) => [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const rows = data?.rows || data?.items || data || [];',
  'const first = Array.isArray(rows) ? rows[0] : null;',
  `if (first?.id) pm.collectionVariables.set("${kind}Id", first.id);`,
];

const saveFirstObjectIdTests = (variableName, fields = ['id']) => [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const item = Array.isArray(data) ? data[0] : data?.items?.[0] || data?.rows?.[0] || data?.item || data;',
  `const value = ${fields.map((field) => `item?.${field}`).join(' || ')};`,
  `if (value) pm.collectionVariables.set("${variableName}", value);`,
];

const collection = {
  info: {
    _postman_id: '3e62ed69-7d3b-4df0-8d89-merchant-admin-postman',
    name: 'RideSwift Admin, Merchant, User and Driver APIs',
    description:
      'Module-wise Postman collection for the RideSwift backend. The top-level folders are Admin, Merchant, User, and Driver. Start with Admin Sign In to populate `adminToken`, then seed a merchant, sign in with the merchant owner, and use the user and driver auth helpers to populate app tokens for the passenger and driver flows. Each request includes a purpose summary, setup notes, and a documented body/query shape.',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  variable: collectionVariableEntries,
  item: [
    folder('Admin', [
      folder('Admin Auth', [
        request({
          name: 'Admin Sign In',
          method: 'POST',
          path: '/v1/admin/auth/signin-email',
          body: {
            email: '{{superAdminEmail}}',
            password: '{{superAdminPassword}}',
          },
          tests: saveAdminTokenTests,
        }),
        request({
          name: 'Admin Me',
          method: 'GET',
          path: '/v1/auth/me',
          tokenVar: 'adminToken',
        }),
      ]),
      folder('Admin Dashboard', [
        request({
          name: 'Dashboard Overview',
          method: 'GET',
          path: '/v1/dashboard/overview',
          tokenVar: 'adminToken',
          query: {
            dateFrom: '2026-01-01',
            dateTo: '2026-06-30',
            planId: '{{saasPlanId}}',
          },
        }),
      ]),
      folder('Admin RBAC', [
      request({
        name: 'Permission Catalog',
        method: 'GET',
        path: '/v1/rbac/permissions',
        tokenVar: 'adminToken',
      }),
      request({
        name: 'Seed Permission Catalog',
        method: 'POST',
        path: '/v1/rbac/permissions/seed',
        tokenVar: 'adminToken',
      }),
      request({
        name: 'Create Role',
        method: 'POST',
        path: '/v1/rbac/roles',
        tokenVar: 'adminToken',
        body: {
          groupName: 'MERCHANT_SUPPORT_{{$timestamp}}',
          permissions: [
            {
              name: 'MERCHANTS',
              access: { read: true, create: true, update: true, delete: true, manage: true },
            },
            {
              name: 'ROLES',
              access: { read: true, create: true, update: true, delete: true },
            },
            {
              name: 'PERMISSIONS',
              access: { read: true, create: true },
            },
            {
              name: 'AUDIT',
              access: { read: true },
            },
          ],
        },
        tests: saveAdminRoleTests,
      }),
      request({
        name: 'List Roles',
        method: 'GET',
        path: '/v1/rbac/roles',
        tokenVar: 'adminToken',
      }),
      request({
        name: 'Role Details',
        method: 'GET',
        path: '/v1/rbac/roles/{{adminRoleId}}',
        tokenVar: 'adminToken',
      }),
      request({
        name: 'Update Role',
        method: 'PATCH',
        path: '/v1/rbac/roles/{{adminRoleId}}',
        tokenVar: 'adminToken',
        body: {
          groupName: 'MERCHANT_SUPPORT_{{$timestamp}}_UPDATED',
          permissions: [
            {
              name: 'MERCHANTS',
              access: { read: true, create: true, update: true, delete: false, manage: true },
            },
            {
              name: 'ROLES',
              access: { read: true, create: true, update: true, delete: false },
            },
            {
              name: 'PERMISSIONS',
              access: { read: true, create: false },
            },
            {
              name: 'AUDIT',
              access: { read: true },
            },
          ],
        },
      }),
      request({
        name: 'Create Admin User',
        method: 'POST',
        path: '/v1/rbac/users',
        tokenVar: 'adminToken',
        body: {
          fullName: 'Postman Admin User {{$timestamp}}',
          phoneNo: '9888{{$timestamp}}',
          email: 'postman.admin.user{{$timestamp}}@rideswift.com',
          countryCode: '+91',
          role: 'ADMIN',
          designation: 'Operations Manager',
          gender: 'OTHER',
          dateOfBirth: '1990-01-01',
          status: 'ACTIVE',
          isSuperAdmin: false,
          permissionGroupIds: ['{{adminRoleId}}'],
        },
        tests: saveAdminUserTests,
      }),
      request({
        name: 'List Admin Users',
        method: 'GET',
        path: '/v1/rbac/users',
        tokenVar: 'adminToken',
      }),
      request({
        name: 'Activate Admin User',
        method: 'PATCH',
        path: '/v1/rbac/users/{{adminUserId}}/activate',
        tokenVar: 'adminToken',
      }),
      request({
        name: 'Deactivate Admin User',
        method: 'PATCH',
        path: '/v1/rbac/users/{{adminUserId}}/deactivate',
        tokenVar: 'adminToken',
      }),
      request({
        name: 'Get User Access Groups',
        method: 'GET',
        path: '/v1/rbac/users/{{adminUserId}}/access-groups',
        tokenVar: 'adminToken',
      }),
      request({
        name: 'Replace User Access Groups',
        method: 'PUT',
        path: '/v1/rbac/users/{{adminUserId}}/access-groups',
        tokenVar: 'adminToken',
        body: {
          permissionGroupIds: ['{{adminRoleId}}'],
        },
      }),
      request({
        name: 'Effective Permissions',
        method: 'GET',
        path: '/v1/rbac/users/{{adminUserId}}/effective-permissions',
        tokenVar: 'adminToken',
      }),
      request({
        name: 'Admin Audit Logs',
        method: 'GET',
        path: '/v1/rbac/audit-logs',
        tokenVar: 'adminToken',
        query: { page: 1, limit: 10 },
        tests: saveAdminAuditLogTests,
      }),
      request({
        name: 'Admin Audit Log Details',
        method: 'GET',
        path: '/v1/rbac/audit-logs/{{adminAuditLogId}}',
        tokenVar: 'adminToken',
      }),
      ]),
      folder('Admin Vehicle Rules', [
      request({
        name: 'Create Vehicle Category',
        method: 'POST',
        path: '/v1/vehicleCategory/create',
        tokenVar: 'adminToken',
        body: {
          name: 'Smoke Vehicle Category {{$timestamp}}',
          vehicleType: 'FOUR_WHEELER',
          seatingCapacity: 4,
          status: 'ACTIVE',
          isActive: true,
        },
        tests: saveAdminVehicleCategoryIdTests,
      }),
      request({
        name: 'List Vehicle Categories',
        method: 'GET',
        path: '/v1/vehicleCategory/get-all',
        tokenVar: 'adminToken',
        query: { page: 1, limit: 10, search: 'Smoke', vehicleType: 'FOUR_WHEELER', fromDate: '2026-06-01', toDate: '2026-06-24' },
      }),
      request({
        name: 'Vehicle Category Details',
        method: 'GET',
        path: '/v1/vehicleCategory/details',
        tokenVar: 'adminToken',
        query: { id: '{{vehicleCategoryId}}' },
      }),
      request({
        name: 'Update Vehicle Category',
        method: 'PUT',
        path: '/v1/vehicleCategory/update',
        tokenVar: 'adminToken',
        body: {
          id: '{{vehicleCategoryId}}',
          name: 'Smoke Vehicle Category Updated {{$timestamp}}',
          vehicleType: 'FOUR_WHEELER',
          seatingCapacity: 4,
          status: 'ACTIVE',
          isActive: true,
        },
      }),
      request({
        name: 'Change Vehicle Category Status',
        method: 'PATCH',
        path: '/v1/vehicleCategory/change-status',
        tokenVar: 'adminToken',
        body: {
          id: '{{vehicleCategoryId}}',
          status: 'ACTIVE',
          isActive: true,
        },
      }),
      request({
        name: 'Vehicle Category Dropdown',
        method: 'GET',
        path: '/v1/vehicleCategory/dropdown',
        tokenVar: 'adminToken',
      }),
      request({
        name: 'Vehicle Categories By Type',
        method: 'GET',
        path: '/v1/vehicleCategory/by-vehicle-type',
        tokenVar: 'adminToken',
        query: { vehicleType: 'FOUR_WHEELER' },
      }),
      request({
        name: 'Delete Vehicle Category',
        method: 'DELETE',
        path: '/v1/vehicleCategory/delete',
        tokenVar: 'adminToken',
        body: {
          id: '{{vehicleCategoryId}}',
        },
      }),
      request({
        name: 'List Category Suggestions',
        method: 'GET',
        path: '/v1/vehicleCategory/suggestions',
        tokenVar: 'adminToken',
        query: { page: 1, limit: 10, status: 'PENDING', fromDate: '2026-06-01', toDate: '2026-06-24' },
        tests: saveFirstObjectIdTests('vehicleCategorySuggestionId'),
      }),
      request({
        name: 'Category Suggestion Details',
        method: 'GET',
        path: '/v1/vehicleCategory/suggestions/{{vehicleCategorySuggestionId}}',
        tokenVar: 'adminToken',
      }),
      request({
        name: 'Update Category Suggestion',
        method: 'PUT',
        path: '/v1/vehicleCategory/suggestions/update/{{vehicleCategorySuggestionId}}',
        tokenVar: 'adminToken',
        body: {
          name: 'E-Rickshaw 4 Seater',
          seatingCapacity: 4,
          description: 'Updated spelling and capacity',
        },
      }),
      request({
        name: 'Approve Category Suggestion',
        method: 'POST',
        path: '/v1/vehicleCategory/suggestions/{{vehicleCategorySuggestionId}}/approve',
        tokenVar: 'adminToken',
      }),
      request({
        name: 'Reject Category Suggestion',
        method: 'POST',
        path: '/v1/vehicleCategory/suggestions/{{vehicleCategorySuggestionId}}/reject',
        tokenVar: 'adminToken',
        body: {
          reason: 'Does not match current vehicle category policy',
        },
      }),
      ]),
      folder('Prerequisites', [
      request({
        name: 'Get Vehicle Categories',
        method: 'GET',
        path: '/v1/vehicleCategory/get-all',
        tokenVar: 'adminToken',
        query: { page: 1, limit: 20, fromDate: '2026-06-01', toDate: '2026-06-24' },
        tests: saveVehicleCategoryTests,
      }),
      request({
        name: 'Get Service Types',
        method: 'GET',
        path: '/v1/serviceType/get-all',
        tokenVar: 'adminToken',
        query: { page: 1, limit: 20 },
        tests: saveServiceTypeTests,
      }),
      request({
        name: 'Get States',
        method: 'GET',
        path: '/v1/location/states',
        tests: saveLocationTests('state'),
      }),
      request({
        name: 'Get Cities',
        method: 'GET',
        path: '/v1/location/cities',
        tests: saveLocationTests('city'),
      }),
      ]),
      folder('Admin Merchant Management', [
      request({
        name: 'Create Merchant',
        method: 'POST',
        path: '/v1/manageMerchants/create',
        tokenVar: 'adminToken',
        body: {
          legalName: 'Northwind Cab Private Limited',
          gstNo: '29GGGGG1314R9Z6',
          planId: '{{saasPlanId}}',
          contactName: 'Ravi Kumar',
          email: 'ops.northwind@rideswift.com',
          phoneNo: '9990001111',
          logoUrl: 'https://example.com/logos/northwind.png',
          status: 'ACTIVE',
          country: '{{countryId}}',
          state: '{{stateId}}',
          city: '{{cityId}}',
          owner: {
            email: '{{merchantOwnerEmail}}',
            password: '{{merchantOwnerPassword}}',
            phoneNo: '{{merchantOwnerPhone}}',
            role: 'MERCHANT_OWNER',
          },
        },
        tests: saveMerchantSeedTests,
      }),
      request({
        name: 'Get Merchants',
        method: 'GET',
        path: '/v1/manageMerchants/get-all',
        tokenVar: 'adminToken',
        query: { page: 1, limit: 10, search: 'Northwind', status: 'ACTIVE', fromDate: '2026-06-01', toDate: '2026-06-24' },
      }),
      request({
        name: 'Merchant Details',
        method: 'GET',
        path: '/v1/manageMerchants/details',
        tokenVar: 'adminToken',
        query: { merchantId: '{{merchantId}}' },
      }),
      request({
        name: 'Update Merchant',
        method: 'PUT',
        path: '/v1/manageMerchants/update',
        tokenVar: 'adminToken',
        body: {
          merchantId: '{{merchantId}}',
          legalName: 'Northwind Cab Private Limited Updated',
          gstNo: '29GGGGG1314R9Z6',
          planId: '{{saasPlanId}}',
          contactName: 'Ravi Kumar',
          email: 'ops.northwind@rideswift.com',
          phoneNo: '9990001111',
          logoUrl: 'https://example.com/logos/northwind-updated.png',
          status: 'ACTIVE',
        },
      }),
      request({
        name: 'Update Merchant Features',
        method: 'PATCH',
        path: '/v1/manageMerchants/features',
        tokenVar: 'adminToken',
        body: {
          merchantId: '{{merchantId}}',
          features: [
            { featureKey: 'LOCAL_RIDE', enabled: true },
            { featureKey: 'DRIVER_MANAGEMENT', enabled: true },
            { featureKey: 'USER_MANAGEMENT', enabled: true },
            { featureKey: 'DOCUMENT_MANAGEMENT', enabled: true },
            { featureKey: 'REPORTS', enabled: true },
            { featureKey: 'PROMO_CODES', enabled: true },
          ],
        },
      }),
      request({
        name: 'Block Merchant',
        method: 'PATCH',
        path: '/v1/manageMerchants/block',
        tokenVar: 'adminToken',
        body: {
          merchantId: '{{merchantId}}',
          reason: 'Suspicious activity for merchant smoke test',
        },
      }),
      request({
        name: 'Unblock Merchant',
        method: 'PATCH',
        path: '/v1/manageMerchants/unblock',
        tokenVar: 'adminToken',
        body: {
          merchantId: '{{merchantId}}',
        },
      }),
      request({
        name: 'Delete Merchant',
        method: 'DELETE',
        path: '/v1/manageMerchants/delete',
        tokenVar: 'adminToken',
        body: {
          merchantId: '{{merchantId}}',
        },
      }),
      ]),
      folder('Admin Revenue', [
        request({
          name: 'Revenue Summary',
          method: 'GET',
          path: '/v1/revenue',
          tokenVar: 'adminToken',
        }),
        request({
          name: 'Revenue Commission',
          method: 'GET',
          path: '/v1/revenue/commission',
          tokenVar: 'adminToken',
        }),
        request({
          name: 'Update Revenue Commission',
          method: 'PATCH',
          path: '/v1/revenue/commission',
          tokenVar: 'adminToken',
          body: {
            commissionRate: 15,
            gstOnCommission: 18,
            isActive: true,
          },
        }),
        request({
          name: 'Platform Fee GST',
          method: 'GET',
          path: '/v1/revenue/platform-fee-gst',
          tokenVar: 'adminToken',
        }),
        request({
          name: 'Update Platform Fee GST',
          method: 'PATCH',
          path: '/v1/revenue/platform-fee-gst',
          tokenVar: 'adminToken',
          body: {
            platformFee: 10,
            gstOnPlatformFee: 18,
            gstRegistrationNo: 'GSTIN000000000000',
            taxInvoicePrefix: 'RW',
            applyPlatformFeeOnAllRides: true,
            includeGstInFareEstimate: true,
            isActive: true,
          },
        }),
      ]),
      folder('Admin Documents', [
        request({
          name: 'Create Document Config',
          method: 'POST',
          path: '/v1/document/add',
          tokenVar: 'adminToken',
          body: {
            name: 'Driver License',
            targetType: 'DRIVER',
            documentNumberRequired: true,
            frontImageRequired: true,
            backImageRequired: false,
            isEditableByEntity: true,
            isRequired: true,
            isActive: true,
            sortOrder: 1,
            expiryRequired: true,
            expiryAlertBeforeDays: 30,
            verificationType: 'MANUAL',
            allowedFileTypes: ['jpg', 'jpeg', 'png', 'pdf'],
            maxFileSizeMb: 10,
          },
          tests: saveFirstObjectIdTests('adminDocumentId', ['id']),
        }),
        request({
          name: 'Update Document Config',
          method: 'POST',
          path: '/v1/document/update',
          tokenVar: 'adminToken',
          body: {
            id: '{{adminDocumentId}}',
            name: 'Driver License Updated',
            targetType: 'DRIVER',
            documentNumberRequired: true,
            frontImageRequired: true,
            backImageRequired: false,
            isEditableByEntity: true,
            isRequired: true,
            isActive: true,
            sortOrder: 2,
            expiryRequired: true,
            expiryAlertBeforeDays: 15,
            verificationType: 'MANUAL',
            allowedFileTypes: ['jpg', 'png', 'pdf'],
            maxFileSizeMb: 12,
          },
        }),
        request({
          name: 'Document Details',
          method: 'GET',
          path: '/v1/document/get/{{adminDocumentId}}',
          tokenVar: 'adminToken',
        }),
        request({
          name: 'Document List',
          method: 'GET',
          path: '/v1/document/all',
          tokenVar: 'adminToken',
          query: { targetType: 'DRIVER', isActive: 'true', search: 'Driver' },
        }),
        request({
          name: 'Document Type Options',
          method: 'GET',
          path: '/v1/document/type-options',
          tokenVar: 'adminToken',
        }),
        request({
          name: 'Update Document Status',
          method: 'PATCH',
          path: '/v1/document/status/{{adminDocumentId}}',
          tokenVar: 'adminToken',
          body: {
            isActive: false,
          },
        }),
        request({
          name: 'Delete Document Config',
          method: 'DELETE',
          path: '/v1/document/delete/{{adminDocumentId}}',
          tokenVar: 'adminToken',
        }),
        folder('Vehicle Document Review', [
          request({
            name: 'Vehicle Documents List',
            method: 'GET',
            path: '/v1/manageVehicles/documents/list',
            tokenVar: 'adminToken',
            query: { driverVehicleId: '{{driverVehicleId}}' },
          }),
          request({
            name: 'Vehicle Document Summary',
            method: 'GET',
            path: '/v1/manageVehicles/documents/summary',
            tokenVar: 'adminToken',
            query: { driverVehicleId: '{{driverVehicleId}}' },
          }),
          request({
            name: 'Vehicle Document Details',
            method: 'GET',
            path: '/v1/manageVehicles/documents/{{driverVehicleDocumentId}}',
            tokenVar: 'adminToken',
          }),
          request({
            name: 'Vehicle Document Logs',
            method: 'GET',
            path: '/v1/manageVehicles/documents/{{driverVehicleDocumentId}}/logs',
            tokenVar: 'adminToken',
          }),
          request({
            name: 'Approve Vehicle Document',
            method: 'PATCH',
            path: '/v1/manageVehicles/documents/{{driverVehicleDocumentId}}/approve',
            tokenVar: 'adminToken',
            body: {
              remarks: 'Looks good',
            },
          }),
          request({
            name: 'Reject Vehicle Document',
            method: 'PATCH',
            path: '/v1/manageVehicles/documents/{{driverVehicleDocumentId}}/reject',
            tokenVar: 'adminToken',
            body: {
              reason: 'Blurry image',
            },
          }),
          request({
            name: 'Request Reupload Vehicle Document',
            method: 'PATCH',
            path: '/v1/manageVehicles/documents/{{driverVehicleDocumentId}}/request-reupload',
            tokenVar: 'adminToken',
            body: {
              reason: 'Please upload a clearer copy',
            },
          }),
          request({
            name: 'Approve Vehicle',
            method: 'PATCH',
            path: '/v1/manageVehicles/approve',
            tokenVar: 'adminToken',
            body: {
              driverVehicleId: '{{driverVehicleId}}',
            },
          }),
          request({
            name: 'Reject Vehicle',
            method: 'PATCH',
            path: '/v1/manageVehicles/reject',
            tokenVar: 'adminToken',
            body: {
              driverVehicleId: '{{driverVehicleId}}',
              reason: 'Vehicle details mismatch',
            },
          }),
        ]),
      ]),
      folder('Admin Settings', [
        folder('Platform Settings', [
          request({
            name: 'Add Platform Setting',
            method: 'POST',
            path: '/v1/setting/add',
            tokenVar: 'adminToken',
            body: {
              key: 'LOCAL_RIDE_ENABLED',
              group: 'GENERAL',
              value: { enabled: true },
              description: 'Enable local ride feature',
              isActive: true,
            },
            tests: saveFirstObjectIdTests('platformSettingKey', ['key']),
          }),
          request({
            name: 'Seed Platform Settings',
            method: 'POST',
            path: '/v1/setting/seed',
            tokenVar: 'adminToken',
          }),
          request({
            name: 'Update Platform Setting',
            method: 'POST',
            path: '/v1/setting/update',
            tokenVar: 'adminToken',
            body: {
              key: '{{platformSettingKey}}',
              group: 'GENERAL',
              value: { enabled: false },
              description: 'Updated setting',
              isActive: true,
            },
          }),
          request({
            name: 'Bulk Update Platform Settings',
            method: 'PATCH',
            path: '/v1/setting/features/bulk',
            tokenVar: 'adminToken',
            body: {
              items: [
                {
                  key: '{{platformSettingKey}}',
                  group: 'GENERAL',
                  value: { enabled: true },
                  description: 'Bulk updated',
                  isActive: true,
                },
              ],
            },
          }),
          request({
            name: 'Toggle Platform Setting',
            method: 'PATCH',
            path: '/v1/setting/features/{{platformSettingKey}}/toggle',
            tokenVar: 'adminToken',
            body: {
              isActive: false,
            },
          }),
          request({
            name: 'Get Platform Setting',
            method: 'GET',
            path: '/v1/setting/features/{{platformSettingKey}}',
            tokenVar: 'adminToken',
          }),
          request({
            name: 'Get All Platform Settings',
            method: 'GET',
            path: '/v1/setting/all',
            tokenVar: 'adminToken',
          }),
          request({
            name: 'Feature Catalog',
            method: 'GET',
            path: '/v1/setting/features',
            tokenVar: 'adminToken',
          }),
          request({
            name: 'Platform Setting History',
            method: 'GET',
            path: '/v1/setting/history',
            tokenVar: 'adminToken',
            query: { page: 1, limit: 10, key: '{{platformSettingKey}}', action: 'CREATE' },
          }),
          request({
            name: 'Platform Setting Access List',
            method: 'GET',
            path: '/v1/setting/access',
            tokenVar: 'adminToken',
          }),
          request({
            name: 'Platform Setting Access Detail',
            method: 'GET',
            path: '/v1/setting/access/{{adminUserId}}',
            tokenVar: 'adminToken',
          }),
          request({
            name: 'Assign Platform Setting Access',
            method: 'POST',
            path: '/v1/setting/access',
            tokenVar: 'adminToken',
            body: {
              adminId: '{{adminUserId}}',
              allowedGroups: ['SETTINGS'],
              allowedKeys: ['{{platformSettingKey}}'],
              canRead: true,
              canUpdate: true,
              canDelete: false,
            },
          }),
          request({
            name: 'Revoke Platform Setting Access',
            method: 'DELETE',
            path: '/v1/setting/access/{{adminUserId}}',
            tokenVar: 'adminToken',
          }),
          request({
            name: 'Delete Platform Setting',
            method: 'DELETE',
            path: '/v1/setting/delete/{{platformSettingKey}}',
            tokenVar: 'adminToken',
          }),
          request({
            name: 'Delete Platform Feature',
            method: 'DELETE',
            path: '/v1/setting/features/{{platformSettingKey}}',
            tokenVar: 'adminToken',
          }),
        ]),
        folder('Location Directories', [
          request({
            name: 'Create Country Directory',
            method: 'POST',
            path: '/v1/countryDirectory/create',
            tokenVar: 'adminToken',
            body: {
              name: 'India',
              code: 'IN',
              language: 'Hindi',
              currencyCode: 'INR',
              currencySymbol: '₹',
              countryCodeNumber: '+91',
              isActive: true,
            },
            tests: saveFirstObjectIdTests('countryDirectoryId', ['countryId', 'id']),
          }),
          request({
            name: 'Update Country Directory',
            method: 'PUT',
            path: '/v1/countryDirectory/update',
            tokenVar: 'adminToken',
            body: {
              countryId: '{{countryDirectoryId}}',
              name: 'India Updated',
              code: 'IN',
              language: 'Hindi',
              currencyCode: 'INR',
              currencySymbol: '₹',
              countryCodeNumber: '+91',
              isActive: true,
            },
          }),
          request({
            name: 'Country Directory Details',
            method: 'GET',
            path: '/v1/countryDirectory/details',
            tokenVar: 'adminToken',
            query: { countryId: '{{countryDirectoryId}}' },
          }),
          request({
            name: 'Country Directory List',
            method: 'GET',
            path: '/v1/countryDirectory/get-all',
            tokenVar: 'adminToken',
            query: { page: 1, limit: 10, search: 'India', isActive: 'true' },
          }),
          request({
            name: 'Country Directory Status',
            method: 'PATCH',
            path: '/v1/countryDirectory/change-status',
            tokenVar: 'adminToken',
            body: {
              countryId: '{{countryDirectoryId}}',
              isActive: false,
            },
          }),
          request({
            name: 'Country Directory Dropdown',
            method: 'GET',
            path: '/v1/countryDirectory/dropdown',
            tokenVar: 'adminToken',
          }),
          request({
            name: 'Country Directory Bulk Upload',
            method: 'POST',
            path: '/v1/countryDirectory/bulk-upload',
            tokenVar: 'adminToken',
            body: {
              items: [
                {
                  name: 'United States',
                  code: 'US',
                  language: 'English',
                  currencyCode: 'USD',
                  currencySymbol: '$',
                  countryCodeNumber: '+1',
                  isActive: true,
                },
              ],
            },
          }),
          request({
            name: 'Country Directory Delete',
            method: 'DELETE',
            path: '/v1/countryDirectory/delete',
            tokenVar: 'adminToken',
            body: {
              countryId: '{{countryDirectoryId}}',
            },
          }),
          request({
            name: 'Create State Directory',
            method: 'POST',
            path: '/v1/stateDirectory/create',
            tokenVar: 'adminToken',
            body: {
              name: 'Delhi',
              code: 'DL',
              countryId: '{{countryDirectoryId}}',
            },
            tests: saveFirstObjectIdTests('stateDirectoryId', ['id']),
          }),
          request({
            name: 'Update State Directory',
            method: 'PUT',
            path: '/v1/stateDirectory/update',
            tokenVar: 'adminToken',
            body: {
              id: '{{stateDirectoryId}}',
              name: 'Delhi NCR',
              code: 'DL',
              countryId: '{{countryDirectoryId}}',
            },
          }),
          request({
            name: 'State Directory Details',
            method: 'GET',
            path: '/v1/stateDirectory/details',
            tokenVar: 'adminToken',
            query: { id: '{{stateDirectoryId}}' },
          }),
          request({
            name: 'State Directory List',
            method: 'GET',
            path: '/v1/stateDirectory/get-all',
            tokenVar: 'adminToken',
            query: { page: 1, limit: 10, search: 'Delhi', countryId: '{{countryDirectoryId}}' },
          }),
          request({
            name: 'State Directory Bulk Upload',
            method: 'POST',
            path: '/v1/stateDirectory/bulk-upload',
            tokenVar: 'adminToken',
            body: {
              items: [
                {
                  name: 'Maharashtra',
                  code: 'MH',
                  countryId: '{{countryDirectoryId}}',
                },
              ],
            },
          }),
          request({
            name: 'State Directory Delete',
            method: 'DELETE',
            path: '/v1/stateDirectory/delete',
            tokenVar: 'adminToken',
            body: {
              id: '{{stateDirectoryId}}',
            },
          }),
          request({
            name: 'Create City Directory',
            method: 'POST',
            path: '/v1/cityDirectory/create',
            tokenVar: 'adminToken',
            body: {
              name: 'New Delhi',
              stateId: '{{stateDirectoryId}}',
              latitude: 28.6139,
              longitude: 77.209,
              isActive: true,
            },
            tests: saveFirstObjectIdTests('cityDirectoryId', ['id']),
          }),
          request({
            name: 'Update City Directory',
            method: 'PUT',
            path: '/v1/cityDirectory/update',
            tokenVar: 'adminToken',
            body: {
              id: '{{cityDirectoryId}}',
              name: 'New Delhi Updated',
              stateId: '{{stateDirectoryId}}',
              latitude: 28.6139,
              longitude: 77.209,
              isActive: true,
            },
          }),
          request({
            name: 'City Directory Details',
            method: 'GET',
            path: '/v1/cityDirectory/details',
            tokenVar: 'adminToken',
            query: { id: '{{cityDirectoryId}}' },
          }),
          request({
            name: 'City Directory List',
            method: 'GET',
            path: '/v1/cityDirectory/get-all',
            tokenVar: 'adminToken',
            query: { page: 1, limit: 10, search: 'Delhi', stateId: '{{stateDirectoryId}}', countryId: '{{countryDirectoryId}}' },
          }),
          request({
            name: 'City Directory Status',
            method: 'PATCH',
            path: '/v1/cityDirectory/change-status',
            tokenVar: 'adminToken',
            body: {
              id: '{{cityDirectoryId}}',
              isActive: false,
            },
          }),
          request({
            name: 'City Directory Dropdown',
            method: 'GET',
            path: '/v1/cityDirectory/dropdown',
            tokenVar: 'adminToken',
          }),
          request({
            name: 'City Directory Bulk Upload',
            method: 'POST',
            path: '/v1/cityDirectory/bulk-upload',
            tokenVar: 'adminToken',
            body: {
              items: [
                {
                  name: 'Mumbai',
                  stateId: '{{stateDirectoryId}}',
                  latitude: 19.076,
                  longitude: 72.8777,
                  isActive: true,
                },
              ],
            },
          }),
          request({
            name: 'City Directory Delete',
            method: 'DELETE',
            path: '/v1/cityDirectory/delete',
            tokenVar: 'adminToken',
            body: {
              id: '{{cityDirectoryId}}',
            },
          }),
          request({
            name: 'Create Language Directory',
            method: 'POST',
            path: '/v1/languageDirectory/create',
            tokenVar: 'adminToken',
            body: {
              name: 'English',
              key: 'ENGLISH',
              code: 'en',
              nativeName: 'English',
              isDefault: true,
              isActive: true,
            },
            tests: saveFirstObjectIdTests('languageDirectoryId', ['languageId', 'id']),
          }),
          request({
            name: 'Update Language Directory',
            method: 'PUT',
            path: '/v1/languageDirectory/update',
            tokenVar: 'adminToken',
            body: {
              languageId: '{{languageDirectoryId}}',
              name: 'English',
              key: 'ENGLISH',
              code: 'en',
              nativeName: 'English',
              isDefault: true,
              isActive: true,
            },
          }),
          request({
            name: 'Language Directory Details',
            method: 'GET',
            path: '/v1/languageDirectory/details',
            tokenVar: 'adminToken',
            query: { languageId: '{{languageDirectoryId}}' },
          }),
          request({
            name: 'Language Directory List',
            method: 'GET',
            path: '/v1/languageDirectory/get-all',
            tokenVar: 'adminToken',
            query: { page: 1, limit: 10, search: 'English', isActive: 'true', isDefault: 'true' },
          }),
          request({
            name: 'Language Directory Status',
            method: 'PATCH',
            path: '/v1/languageDirectory/change-status',
            tokenVar: 'adminToken',
            body: {
              languageId: '{{languageDirectoryId}}',
              isActive: false,
            },
          }),
          request({
            name: 'Language Directory Dropdown',
            method: 'GET',
            path: '/v1/languageDirectory/dropdown',
            tokenVar: 'adminToken',
          }),
          request({
            name: 'Language Directory Delete',
            method: 'DELETE',
            path: '/v1/languageDirectory/delete',
            tokenVar: 'adminToken',
            body: {
              languageId: '{{languageDirectoryId}}',
            },
          }),
          request({
            name: 'Create Market Country',
            method: 'POST',
            path: '/v1/marketCountry/create',
            tokenVar: 'adminToken',
            body: {
              countryDirectoryId: '{{countryDirectoryId}}',
              languageKey: ['ENGLISH'],
              isActive: true,
            },
            tests: saveFirstObjectIdTests('marketCountryId', ['id']),
          }),
          request({
            name: 'Update Market Country',
            method: 'PUT',
            path: '/v1/marketCountry/update',
            tokenVar: 'adminToken',
            body: {
              id: '{{marketCountryId}}',
              countryDirectoryId: '{{countryDirectoryId}}',
              languageKey: ['ENGLISH'],
              isActive: true,
            },
          }),
          request({
            name: 'Market Country Details',
            method: 'GET',
            path: '/v1/marketCountry/details',
            tokenVar: 'adminToken',
            query: { id: '{{marketCountryId}}' },
          }),
          request({
            name: 'Market Country List',
            method: 'GET',
            path: '/v1/marketCountry/get-all',
            tokenVar: 'adminToken',
            query: { page: 1, limit: 10, search: 'India', isActive: 'true' },
          }),
          request({
            name: 'Market Country Status',
            method: 'PATCH',
            path: '/v1/marketCountry/change-status',
            tokenVar: 'adminToken',
            body: {
              id: '{{marketCountryId}}',
              isActive: false,
            },
          }),
          request({
            name: 'Available Market Countries',
            method: 'GET',
            path: '/v1/marketCountry/available-countries',
            tokenVar: 'adminToken',
          }),
          request({
            name: 'Delete Market Country',
            method: 'DELETE',
            path: '/v1/marketCountry/delete',
            tokenVar: 'adminToken',
            body: {
              id: '{{marketCountryId}}',
            },
          }),
        ]),
        folder('Admin Zones', [
          request({
            name: 'List Zones',
            method: 'GET',
            path: '/v1/zone',
            tokenVar: 'adminToken',
            query: { cityId: '{{cityDirectoryId}}' },
          }),
          request({
            name: 'Create Zone',
            method: 'POST',
            path: '/v1/zone',
            tokenVar: 'adminToken',
            body: {
              cityId: '{{cityDirectoryId}}',
              name: 'Central Zone',
              basePrice: 50,
              surgeMultiplier: 1.2,
              coordinates: [
                { lat: 28.61, lng: 77.2 },
                { lat: 28.62, lng: 77.2 },
                { lat: 28.62, lng: 77.21 },
                { lat: 28.61, lng: 77.21 },
              ],
            },
            tests: [
              'const payload = pm.response.json();',
              'const data = payload.items || payload.data || payload.item || payload;',
              'const zone = data?.zone || data?.item || data;',
              'const zoneId = zone?.id || data?.zone?.id || data?.id;',
              'if (zoneId) pm.collectionVariables.set("zoneId", zoneId);',
            ],
          }),
          request({
            name: 'Delete Zone',
            method: 'DELETE',
            path: '/v1/zone/{{zoneId}}',
            tokenVar: 'adminToken',
            query: { cityId: '{{cityDirectoryId}}' },
          }),
        ]),
      ]),
      folder('Admin SaaS Plans', [
        request({
          name: 'Create SaaS Plan',
          method: 'POST',
          path: '/v1/plan/create',
          tokenVar: 'adminToken',
          body: {
            name: 'Standard Plan',
            slug: 'standard-plan',
            description: 'Standard SaaS package for growing operators.',
            price: 200.00,
            durationInDays: 30,
            webAccess: true,
            appAccess: true,
            includedSmsTokens: 1000,
            includedGoogleTokens: 2000,
            services: ['LOCAL_RIDE', 'RENTAL']
          },
          tests: saveFirstObjectIdTests('saasPlanId', ['id'])
        }),
        request({
          name: 'Get Plan Service Options',
          method: 'GET',
          path: '/v1/plan/service-options',
          tokenVar: 'adminToken',
        }),
        request({
          name: 'List All SaaS Plans',
          method: 'GET',
          path: '/v1/plan/get-all',
          tokenVar: 'adminToken',
        }),
        request({
          name: 'Get SaaS Plan Details',
          method: 'GET',
          path: '/v1/plan/get/{{saasPlanId}}',
          tokenVar: 'adminToken',
        }),
        request({
          name: 'Update SaaS Plan',
          method: 'PUT',
          path: '/v1/plan/update/{{saasPlanId}}',
          tokenVar: 'adminToken',
          body: {
            name: 'Standard Plan Updated',
            slug: 'standard-plan-updated',
            description: 'Updated standard plan package.',
            price: 250.00,
            durationInDays: 30,
            webAccess: true,
            appAccess: true,
            includedSmsTokens: 1200,
            includedGoogleTokens: 2500,
            services: ['LOCAL_RIDE', 'RENTAL', 'AIRPORT']
          }
        }),
        request({
          name: 'Toggle SaaS Plan Status',
          method: 'PATCH',
          path: '/v1/plan/toggle-status/{{saasPlanId}}',
          tokenVar: 'adminToken',
        }),
        request({
          name: 'Delete SaaS Plan',
          method: 'DELETE',
          path: '/v1/plan/delete/{{saasPlanId}}',
          tokenVar: 'adminToken',
        }),
        request({
          name: 'Admin Activate Merchant Subscription',
          method: 'POST',
          path: '/v1/plan/activate-subscription',
          tokenVar: 'adminToken',
          body: {
            merchantId: '{{merchantId}}',
            planId: '{{saasPlanId}}'
          }
        }),
      ]),
      folder('Admin Notifications', [
        request({
          name: 'Send Push Notification',
          method: 'POST',
          path: '/v1/notification/send',
          tokenVar: 'adminToken',
          body: {
            title: 'System Update',
            message: 'The system will be under maintenance tonight.',
            audienceType: 'ADMIN_STAFF',
          },
        }),
        request({
          name: 'Schedule Push Notification',
          method: 'POST',
          path: '/v1/notification/schedule',
          tokenVar: 'adminToken',
          body: {
            title: 'Scheduled Update',
            message: 'This notification is scheduled for later.',
            audienceType: 'MERCHANTS',
            scheduledAt: '2030-01-01T10:00:00.000Z',
          },
          tests: saveFirstObjectIdTests('adminNotificationId', ['id']),
        }),
        request({
          name: 'List Push Notifications',
          method: 'GET',
          path: '/v1/notification/all',
          tokenVar: 'adminToken',
          query: { page: 1, limit: 10 },
        }),
        request({
          name: 'Delete Push Notification',
          method: 'DELETE',
          path: '/v1/notification/delete/{{adminNotificationId}}',
          tokenVar: 'adminToken',
        }),
      ]),
      folder('Admin Reports', [
        request({
          name: 'Trips Report',
          method: 'GET',
          path: '/v1/reports/trips',
          tokenVar: 'adminToken',
          query: { startDate: '2025-01-01', endDate: '2025-12-31' },
        }),
        request({
          name: 'Promo Report',
          method: 'GET',
          path: '/v1/reports/promocode',
          tokenVar: 'adminToken',
          query: {
            startDate: '2025-01-01',
            endDate: '2025-12-31',
            page: 1,
            limit: 10,
            search: 'SMOKE',
            serviceTypeId: '{{serviceTypeId}}',
            status: 'ACTIVE',
          },
        }),
      ]),
    ]),
    folder('Merchant', [
      folder('Merchant Auth', [
      request({
        name: 'Merchant Sign In',
        method: 'POST',
        path: '/v1/merchant/auth/signin-email',
        body: {
          email: '{{merchantOwnerEmail}}',
          password: '{{merchantOwnerPassword}}',
          merchantId: '{{merchantId}}',
          merchantCode: '{{merchantCode}}',
          deviceId: 'merchant-postman-device',
          deviceName: 'Merchant Postman Device',
          platform: 'POSTMAN',
        },
        tests: [...saveMerchantTokenTests, ...saveMerchantSigninTests],
      }),
      request({
        name: 'Merchant Me',
        method: 'GET',
        path: '/v1/merchant/auth/me',
        tokenVar: 'merchantToken',
        tests: saveMerchantAccessSnapshotTests,
      }),
      request({
        name: 'Update Merchant Profile',
        method: 'PATCH',
        path: '/v1/merchant/auth/me',
        tokenVar: 'merchantToken',
        body: {
          name: 'Northwind Cab Updated',
          legalName: 'Northwind Cab Private Limited',
          contactName: 'Ravi Kumar',
          email: 'ops.northwind.updated@rideswift.com',
          phoneNo: '9990001112',
          logoUrl: 'https://example.com/logos/northwind-updated.png',
        },
        tests: saveMerchantAccessSnapshotTests,
      }),
      request({
        name: 'Merchant Sign Out',
        method: 'POST',
        path: '/v1/merchant/auth/signout',
        tokenVar: 'merchantToken',
      }),
      ]),
      folder('Merchant Access', [
      request({
        name: 'Merchant Access Snapshot',
        method: 'GET',
        path: '/v1/merchant/auth/me',
        tokenVar: 'merchantToken',
        tests: saveMerchantAccessSnapshotTests,
      }),
      request({
        name: 'List Access Grants',
        method: 'GET',
        path: '/v1/merchant/access/grants',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10 },
        tests: saveMerchantAccessGrantListTests,
      }),
      request({
        name: 'Create Access Grant',
        method: 'POST',
        path: '/v1/merchant/access/grants',
        tokenVar: 'merchantToken',
        body: {
          userId: '{{merchantDelegatedUserId}}',
          featureKey: 'USER_MANAGEMENT',
          operations: ['read', 'update'],
        },
        tests: saveMerchantAccessGrantTests,
      }),
      request({
        name: 'Get Access Grant',
        method: 'GET',
        path: '/v1/merchant/access/grants/{{merchantAccessGrantId}}',
        tokenVar: 'merchantToken',
      }),
      request({
        name: 'Update Access Grant',
        method: 'PUT',
        path: '/v1/merchant/access/grants/{{merchantAccessGrantId}}',
        tokenVar: 'merchantToken',
        body: {
          userId: '{{merchantDelegatedUserId}}',
          featureKey: 'USER_MANAGEMENT',
          operations: ['read'],
        },
      }),
      request({
        name: 'Revoke Access Grant',
        method: 'PATCH',
        path: '/v1/merchant/access/grants/{{merchantAccessGrantId}}/revoke',
        tokenVar: 'merchantToken',
      }),
      request({
        name: 'Access Audit Logs',
        method: 'GET',
        path: '/v1/merchant/access/audit-logs',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10 },
        tests: saveMerchantAccessAuditTests,
      }),
      request({
        name: 'Access Audit Log Details',
        method: 'GET',
        path: '/v1/merchant/access/audit-logs/{{merchantAccessAuditLogId}}',
        tokenVar: 'merchantToken',
      }),
      ]),
      folder('Merchant Subscription', [
        request({
          name: 'Get Subscription Details',
          method: 'GET',
          path: '/v1/merchant/subscription/details',
          tokenVar: 'merchantToken',
        }),
        request({
          name: 'Purchase Token Top-up',
          method: 'POST',
          path: '/v1/merchant/subscription/purchase-tokens',
          tokenVar: 'merchantToken',
          body: {
            tokenType: 'SMS',
            quantity: 500
          }
        }),
      ]),
      folder('Merchant Dashboard', [
      request({
        name: 'Dashboard Overview',
        method: 'GET',
        path: '/v1/merchant/dashboard/overview',
        tokenVar: 'merchantToken',
      }),
      request({
        name: 'Dashboard Features',
        method: 'GET',
        path: '/v1/merchant/dashboard/features',
        tokenVar: 'merchantToken',
      }),
    ]),
    folder('Merchant Notifications', [
      request({
        name: 'Send Merchant Notification',
        method: 'POST',
        path: '/v1/merchant/notification/send',
        tokenVar: 'merchantToken',
        body: {
          title: 'Driver Update',
          message: 'A new driver has joined your fleet.',
          audienceType: 'MERCHANT_STAFF',
        },
      }),
      request({
        name: 'Schedule Merchant Notification',
        method: 'POST',
        path: '/v1/merchant/notification/schedule',
        tokenVar: 'merchantToken',
        body: {
          title: 'Scheduled Merchant Notification',
          message: 'This message will be sent later.',
          audienceType: 'ALL_USERS',
          scheduledAt: '2030-01-01T10:00:00.000Z',
        },
        tests: saveFirstObjectIdTests('merchantNotificationId', ['id']),
      }),
      request({
        name: 'Merchant Notification List',
        method: 'GET',
        path: '/v1/merchant/notification/all',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10 },
      }),
      request({
        name: 'Delete Merchant Notification',
        method: 'DELETE',
        path: '/v1/merchant/notification/delete/{{merchantNotificationId}}',
        tokenVar: 'merchantToken',
      }),
    ]),
    folder('Merchant Analytics', [
      request({
        name: 'Rides Analytics',
        method: 'GET',
        path: '/v1/merchant/analytics/rides',
        tokenVar: 'merchantToken',
        query: { fromDate: '2026-06-01', toDate: '2026-06-16' },
      }),
      request({
        name: 'Demand Analytics',
        method: 'GET',
        path: '/v1/merchant/analytics/demand',
        tokenVar: 'merchantToken',
        query: { fromDate: '2026-06-01', toDate: '2026-06-16' },
      }),
      request({
        name: 'Time Analytics',
        method: 'GET',
        path: '/v1/merchant/analytics/time',
        tokenVar: 'merchantToken',
        query: { fromDate: '2026-06-01', toDate: '2026-06-16' },
      }),
      request({
        name: 'Days Analytics',
        method: 'GET',
        path: '/v1/merchant/analytics/days',
        tokenVar: 'merchantToken',
        query: { fromDate: '2026-06-01', toDate: '2026-06-16' },
      }),
      request({
        name: 'Users Analytics',
        method: 'GET',
        path: '/v1/merchant/analytics/users',
        tokenVar: 'merchantToken',
        query: { fromDate: '2026-06-01', toDate: '2026-06-16' },
      }),
      request({
        name: 'Drivers Analytics',
        method: 'GET',
        path: '/v1/merchant/analytics/drivers',
        tokenVar: 'merchantToken',
        query: { fromDate: '2026-06-01', toDate: '2026-06-16' },
      }),
      request({
        name: 'Export Analytics Spreadsheet',
        method: 'GET',
        path: '/v1/merchant/analytics/export',
        tokenVar: 'merchantToken',
        query: { fromDate: '2026-06-01', toDate: '2026-06-16' },
      }),
      ]),
      folder('Merchant Audit', [
      request({
        name: 'Audit Logs',
        method: 'GET',
        path: '/v1/merchant/audit-logs',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10 },
        tests: saveAuditLogTests,
      }),
      request({
        name: 'Audit Log Details',
        method: 'GET',
        path: '/v1/merchant/audit-logs/{{merchantAuditLogId}}',
        tokenVar: 'merchantToken',
      }),
      ]),
      folder('Merchant Users', [
      request({
        name: 'List Users',
        method: 'GET',
        path: '/v1/merchant/users/get-all',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10, status: 'ALL', search: 'Smoke Manage User' },
      }),
      request({
        name: 'Create User',
        method: 'POST',
        path: '/v1/merchant/users/create',
        tokenVar: 'merchantToken',
        body: {
          fullName: 'Smoke Manage User {{$timestamp}}',
          email: 'smoke.manage.user{{$timestamp}}@rideswift.com',
          phoneNo: '7000000001',
          countryCode: '+91',
          gender: 'OTHER',
          cityId: '{{cityId}}',
          dateOfBirth: '1993-01-01',
        },
        tests: saveUserIdTests,
      }),
      request({
        name: 'User Details',
        method: 'GET',
        path: '/v1/merchant/users/details',
        tokenVar: 'merchantToken',
        query: { id: '{{merchantUserId}}' },
      }),
      request({
        name: 'Update User',
        method: 'PUT',
        path: '/v1/merchant/users/update',
        tokenVar: 'merchantToken',
        body: {
          id: '{{merchantUserId}}',
          fullName: 'Smoke Manage User Updated',
          email: 'smoke.manage.user{{$timestamp}}@rideswift.com',
          phoneNo: '7000000001',
          countryCode: '+91',
          gender: 'OTHER',
          cityId: '{{cityId}}',
          dateOfBirth: '1993-01-01',
        },
      }),
      request({
        name: 'Block User',
        method: 'PATCH',
        path: '/v1/merchant/users/block',
        tokenVar: 'merchantToken',
        body: {
          id: '{{merchantUserId}}',
          reason: 'Smoke block for merchant users',
        },
      }),
      request({
        name: 'Unblock User',
        method: 'PATCH',
        path: '/v1/merchant/users/unblock',
        tokenVar: 'merchantToken',
        body: {
          id: '{{merchantUserId}}',
        },
      }),
      ]),
      folder('Merchant Drivers', [
      request({
        name: 'List Drivers',
        method: 'GET',
        path: '/v1/merchant/drivers/get-all',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10, status: 'ALL', search: 'Smoke Manage Driver' },
      }),
      request({
        name: 'Create Driver',
        method: 'POST',
        path: '/v1/merchant/drivers/create',
        tokenVar: 'merchantToken',
        body: {
          firstName: 'Smoke',
          lastName: 'Manage Driver',
          profilePic: 'https://example.com/smoke-driver.jpg',
          dateOfBirth: '1990-01-01',
          gender: 'OTHER',
          phoneNo: '7000000002',
          countryCode: '+91',
          email: 'smoke.manage.driver{{$timestamp}}@rideswift.com',
          cityId: '{{cityId}}',
        },
        tests: saveDriverIdTests,
      }),
      request({
        name: 'Driver Details',
        method: 'GET',
        path: '/v1/merchant/drivers/details',
        tokenVar: 'merchantToken',
        query: { id: '{{merchantDriverId}}' },
      }),
      request({
        name: 'Update Driver',
        method: 'PUT',
        path: '/v1/merchant/drivers/update',
        tokenVar: 'merchantToken',
        body: {
          id: '{{merchantDriverId}}',
          firstName: 'Smoke',
          lastName: 'Manage Driver Updated',
          profilePic: 'https://example.com/smoke-driver-updated.jpg',
          dateOfBirth: '1990-01-01',
          gender: 'OTHER',
          phoneNo: '7000000002',
          countryCode: '+91',
          email: 'smoke.manage.driver{{$timestamp}}@rideswift.com',
          cityId: '{{cityId}}',
        },
      }),
      request({
        name: 'Approve Driver',
        method: 'PATCH',
        path: '/v1/merchant/drivers/approve',
        tokenVar: 'merchantToken',
        body: {
          id: '{{merchantDriverId}}',
          note: 'Approved from Postman collection',
        },
      }),
      request({
        name: 'Reject Driver',
        method: 'PATCH',
        path: '/v1/merchant/drivers/reject',
        tokenVar: 'merchantToken',
        body: {
          id: '{{merchantDriverId}}',
          reason: 'Rejected from Postman collection',
        },
      }),
      request({
        name: 'Block Driver',
        method: 'PATCH',
        path: '/v1/merchant/drivers/block',
        tokenVar: 'merchantToken',
        body: {
          id: '{{merchantDriverId}}',
          reason: 'Smoke block for merchant drivers',
        },
      }),
      request({
        name: 'Unblock Driver',
        method: 'PATCH',
        path: '/v1/merchant/drivers/unblock',
        tokenVar: 'merchantToken',
        body: {
          id: '{{merchantDriverId}}',
        },
      }),
      request({
        name: 'Driver Wallet Transactions',
        method: 'GET',
        path: '/v1/merchant/drivers/wallet-transactions',
        tokenVar: 'merchantToken',
        query: { driverId: '{{merchantDriverId}}', page: 1, limit: 10 },
      }),
      request({
        name: 'Export Driver Wallet Transactions',
        method: 'GET',
        path: '/v1/merchant/drivers/wallet-transactions/export',
        tokenVar: 'merchantToken',
        query: { driverId: '{{merchantDriverId}}' },
      }),
      ]),
      folder('Merchant Vehicles', [
      request({
        name: 'List Vehicles',
        method: 'GET',
        path: '/v1/merchant/vehicles/get-all',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10, search: 'MP' },
      }),
      request({
        name: 'Vehicle Categories',
        method: 'GET',
        path: '/v1/merchant/vehicles/categories',
        tokenVar: 'merchantToken',
      }),
      request({
        name: 'Category Rules',
        method: 'GET',
        path: '/v1/merchant/vehicles/categories/{{vehicleCategoryId}}/rules',
        tokenVar: 'merchantToken',
      }),
      request({
        name: 'Create Config',
        method: 'GET',
        path: '/v1/merchant/vehicles/create-config',
        tokenVar: 'merchantToken',
        query: { vehicleCategoryId: '{{vehicleCategoryId}}' },
      }),
      request({
        name: 'Create Vehicle',
        method: 'POST',
        path: '/v1/merchant/vehicles/create',
        tokenVar: 'merchantToken',
        body: {
          vehiclePlateNo: 'MP{{$timestamp}}',

          vehicleCategoryId: '{{vehicleCategoryId}}',
          driverId: '{{merchantDriverId}}',
          isMerchantOwned: true,
          documents: [
            {
              documentConfigId: '{{vehicleDocumentConfigId}}',
              documentNumber: 'DOC-{{$timestamp}}',
              frontImageUrl: 'https://example.com/vehicle-doc-front.jpg',
              backImageUrl: 'https://example.com/vehicle-doc-back.jpg',
              expiryDate: '2035-01-01',
            },
          ],
        },
        tests: saveVehicleIdTests,
      }),
      request({
        name: 'Vehicle Details',
        method: 'GET',
        path: '/v1/merchant/vehicles/details/{{merchantVehicleId}}',
        tokenVar: 'merchantToken',
      }),
      request({
        name: 'Update Vehicle',
        method: 'PUT',
        path: '/v1/merchant/vehicles/update/{{merchantVehicleId}}',
        tokenVar: 'merchantToken',
        body: {
          vehicleCategoryId: '{{vehicleCategoryId}}',
          vehiclePlateNo: 'MP{{$timestamp}}',

          driverId: '{{merchantDriverId}}',
          isMerchantOwned: true,
        },
      }),
      request({
        name: 'Block Vehicle',
        method: 'PATCH',
        path: '/v1/merchant/vehicles/block/{{merchantVehicleId}}',
        tokenVar: 'merchantToken',
        body: {
          reason: 'Smoke block for merchant vehicles',
        },
      }),
      request({
        name: 'Unblock Vehicle',
        method: 'PATCH',
        path: '/v1/merchant/vehicles/unblock/{{merchantVehicleId}}',
        tokenVar: 'merchantToken',
      }),
      request({
        name: 'Assign Driver',
        method: 'PATCH',
        path: '/v1/merchant/vehicles/assign-driver/{{merchantVehicleId}}',
        tokenVar: 'merchantToken',
        body: {
          driverId: '{{merchantDriverId}}',
        },
      }),
      request({
        name: 'Unassign Driver',
        method: 'PATCH',
        path: '/v1/merchant/vehicles/unassign-driver/{{merchantVehicleId}}',
        tokenVar: 'merchantToken',
      }),
      request({
        name: 'Change Driver',
        method: 'PATCH',
        path: '/v1/merchant/vehicles/change-driver/{{merchantVehicleId}}',
        tokenVar: 'merchantToken',
        body: {
          driverId: '{{merchantDriverId}}',
        },
      }),
    ]),
      folder('Merchant Wallet & API Usage', [
      request({
        name: 'Wallet Overview',
        method: 'GET',
        path: '/v1/merchant/wallet/overview',
        tokenVar: 'merchantToken',
      }),
      request({
        name: 'API Token Usage',
        method: 'GET',
        path: '/v1/merchant/wallet/token-usage',
        tokenVar: 'merchantToken',
      }),
      request({
        name: 'Add Funds',
        method: 'POST',
        path: '/v1/merchant/wallet/add-funds',
        tokenVar: 'merchantToken',
        body: {
          amount: 500,
          paymentGatewayOrderId: 'order_pg_{{$timestamp}}',
          paymentGatewayPaymentId: 'pay_pg_{{$timestamp}}',
          description: 'Wallet top-up via Credit Card',
        },
      }),
      request({
        name: 'Transaction History',
        method: 'GET',
        path: '/v1/merchant/wallet/transactions',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10 },
      }),
      ]),
      folder('Merchant Payment Configuration', [
        request({
          name: 'Get Available Gateways',
          method: 'GET',
          path: '/v1/merchant/payments/gateways',
          tokenVar: 'merchantToken',
        }),
        request({
          name: 'Test Gateway Credentials',
          method: 'POST',
          path: '/v1/merchant/payments/gateways/test',
          tokenVar: 'merchantToken',
          body: {
            gatewayCode: 'razorpay',
            credentials: {
              keyId: 'rzp_test_your_key_id',
              keySecret: 'your_key_secret'
            }
          },
        }),
        request({
          name: 'Save Gateway Config',
          method: 'POST',
          path: '/v1/merchant/payments/gateways/save',
          tokenVar: 'merchantToken',
          body: {
            gatewayCode: 'razorpay',
            credentials: {
              keyId: 'rzp_test_your_key_id',
              keySecret: 'your_key_secret',
              webhookSecret: 'your_webhook_secret'
            }
          },
        }),
        request({
          name: 'Initiate Refund',
          method: 'POST',
          path: '/v1/merchant/payments/refund',
          tokenVar: 'merchantToken',
          body: {
            transactionId: 'your_transaction_uuid',
            amount: 100.00,
            reason: 'Customer cancelled ride'
          },
        }),
      ]),
      folder('Merchant Document Rules', [
      request({
        name: 'List Document Rules',
        method: 'GET',
        path: '/v1/merchant/document-rules/get-all',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10, search: 'Merchant Smoke', targetType: 'VEHICLE' },
      }),
      request({
        name: 'Create Document Rule',
        method: 'POST',
        path: '/v1/merchant/document-rules/create',
        tokenVar: 'merchantToken',
        body: {
          name: 'Merchant Smoke Vehicle Rule {{$timestamp}}',
          targetType: 'VEHICLE',
          vehicleCategoryId: '{{vehicleCategoryId}}',
          isActive: true,
          items: [
            {
              documentKey: 'SMOKE_VEHICLE_RC',
              title: 'RC Book',
              isRequired: true,
              isEditable: true,
              documentNumberRequired: true,
              frontImageRequired: true,
              backImageRequired: true,
              expiryRequired: false,
              sortOrder: 1,
            },
            {
              documentKey: 'SMOKE_VEHICLE_PERMIT',
              title: 'Permit',
              isRequired: false,
              isEditable: true,
              documentNumberRequired: true,
              frontImageRequired: true,
              backImageRequired: false,
              expiryRequired: true,
              sortOrder: 2,
            },
          ],
        },
        tests: saveDocumentRuleTests,
      }),
      request({
        name: 'Document Rule Details',
        method: 'GET',
        path: '/v1/merchant/document-rules/details',
        tokenVar: 'merchantToken',
        query: { id: '{{merchantDocumentRuleId}}' },
      }),
      request({
        name: 'Update Document Rule',
        method: 'PUT',
        path: '/v1/merchant/document-rules/update',
        tokenVar: 'merchantToken',
        body: {
          id: '{{merchantDocumentRuleId}}',
          name: 'Merchant Smoke Vehicle Rule Updated',
          targetType: 'VEHICLE',
          vehicleCategoryId: '{{vehicleCategoryId}}',
          isActive: true,
          items: [
            {
              documentKey: 'SMOKE_VEHICLE_RC',
              title: 'RC Book Updated',
              isRequired: true,
              isEditable: true,
              documentNumberRequired: true,
              frontImageRequired: true,
              backImageRequired: true,
              expiryRequired: false,
              sortOrder: 1,
            },
          ],
        },
      }),
      request({
        name: 'Toggle Document Rule Status',
        method: 'PATCH',
        path: '/v1/merchant/document-rules/status',
        tokenVar: 'merchantToken',
        body: {
          id: '{{merchantDocumentRuleId}}',
          isActive: false,
        },
      }),
      request({
        name: 'Delete Document Rule',
        method: 'DELETE',
        path: '/v1/merchant/document-rules/delete',
        tokenVar: 'merchantToken',
        body: {
          id: '{{merchantDocumentRuleId}}',
        },
      }),
      ]),
      folder('Merchant Bookings', [
      request({
        name: 'Bookings List',
        method: 'GET',
        path: '/v1/merchant/bookings/get-all',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10, status: 'ALL' },
      }),
      request({
        name: 'Scheduled Bookings',
        method: 'GET',
        path: '/v1/merchant/bookings/scheduled/get-all',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10, status: 'ALL' },
      }),
      request({
        name: 'Booking Details',
        method: 'GET',
        path: '/v1/merchant/bookings/details',
        tokenVar: 'merchantToken',
        query: { id: '{{merchantBookingId}}' },
      }),
      request({
        name: 'Manual Booking',
        method: 'POST',
        path: '/v1/merchant/bookings/manual-booking',
        tokenVar: 'merchantToken',
        body: {
          bookingType: 'NORMAL',
          vehicleCategoryId: '{{vehicleCategoryId}}',
          passengerId: '00000000-0000-0000-0000-000000000001',
          pickupLocation: {
            latitude: 28.6139,
            longitude: 77.209,
            address: 'Connaught Place, New Delhi',
          },
          dropLocation: {
            latitude: 28.7041,
            longitude: 77.1025,
            address: 'Dwarka, New Delhi',
          },
          paymentMethod: 'CASH',
          fare: 250,
          subtotal: 250,
          finalFare: 250,
          bookedFor: 'SELF',
          bookedForName: 'Smoke Passenger',
          bookedForPhone: '7000000001',
        },
        tests: saveBookingIdTests,
      }),
      request({
        name: 'Assign Driver',
        method: 'PATCH',
        path: '/v1/merchant/bookings/assign-driver',
        tokenVar: 'merchantToken',
        body: {
          bookingId: '{{merchantBookingId}}',
          driverId: '{{merchantDriverId}}',
          note: 'Assigned from Postman collection',
        },
      }),
      request({
        name: 'Update Booking Status',
        method: 'PATCH',
        path: '/v1/merchant/bookings/update-status',
        tokenVar: 'merchantToken',
        body: {
          bookingId: '{{merchantBookingId}}',
          status: 'ACCEPTED',
          note: 'Status updated from Postman collection',
        },
      }),
      request({
        name: 'Update Booking',
        method: 'PATCH',
        path: '/v1/merchant/bookings/update',
        tokenVar: 'merchantToken',
        body: {
          bookingId: '{{merchantBookingId}}',
          bookingType: 'NORMAL',
          vehicleCategoryId: '{{vehicleCategoryId}}',
          passengerId: '00000000-0000-0000-0000-000000000001',
          driverId: '{{merchantDriverId}}',
          paymentMethod: 'CASH',
          fare: 275,
          subtotal: 275,
          finalFare: 275,
          discount: 0,
          tipAmount: 0,
          bookingDuration: 35,
          driverAllowance: 0,
          status: 'ACCEPTED',
          isScheduled: false,
          bookedFor: 'SELF',
          bookedForName: 'Smoke Passenger',
          bookedForPhone: '7000000001',
          pickupLocation: {
            latitude: 28.6139,
            longitude: 77.209,
            address: 'Connaught Place, New Delhi',
          },
          dropLocation: {
            latitude: 28.7041,
            longitude: 77.1025,
            address: 'Dwarka, New Delhi',
          },
        },
      }),
      request({
        name: 'Cancel Booking',
        method: 'PATCH',
        path: '/v1/merchant/bookings/cancel',
        tokenVar: 'merchantToken',
        body: {
          bookingId: '{{merchantBookingId}}',
          cancellationReason: 'Smoke cancellation from Postman collection',
        },
      }),
      ]),
      folder('Merchant Promotions', [
      request({
        name: 'Create Promo Code',
        method: 'POST',
        path: '/v1/merchant/promotional/promocode/create',
        tokenVar: 'merchantToken',
        body: {
          code: 'SMOKE{{merchantId}}{{$timestamp}}',
          title: 'Smoke Promo {{$timestamp}}',
          serviceTypeId: '{{serviceTypeId}}',
          applicableTo: 'ALL_USERS',
          discountType: 'PERCENTAGE',
          discountValue: 15,
          maxDiscountAmount: 50,
          minOrderValue: 100,
          usageLimit: 10,
          maxUsagePerUser: 1,
          expiryDate: '2035-01-01T00:00:00.000Z',
          locationScope: 'GLOBAL',
          isEnabled: true,
        },
        tests: savePromoTests,
      }),
      request({
        name: 'Promo Code List',
        method: 'GET',
        path: '/v1/merchant/promotional/promocode/get-all',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10, search: 'SMOKE' },
      }),
      request({
        name: 'Promo Code Details',
        method: 'GET',
        path: '/v1/merchant/promotional/promocode/details',
        tokenVar: 'merchantToken',
        query: { id: '{{merchantPromoCodeId}}' },
      }),
      request({
        name: 'Update Promo Code',
        method: 'PUT',
        path: '/v1/merchant/promotional/promocode/update',
        tokenVar: 'merchantToken',
        body: {
          id: '{{merchantPromoCodeId}}',
          code: 'SMOKE{{merchantId}}{{$timestamp}}A',
          title: 'Smoke Promo Updated {{$timestamp}}',
          serviceTypeId: '{{serviceTypeId}}',
          applicableTo: 'ALL_USERS',
          discountType: 'PERCENTAGE',
          discountValue: 20,
          maxDiscountAmount: 60,
          minOrderValue: 120,
          usageLimit: 12,
          maxUsagePerUser: 2,
          expiryDate: '2035-02-01T00:00:00.000Z',
          locationScope: 'GLOBAL',
          isEnabled: true,
        },
      }),
      request({
        name: 'Change Promo Status',
        method: 'PATCH',
        path: '/v1/merchant/promotional/promocode/change-status',
        tokenVar: 'merchantToken',
        body: {
          id: '{{merchantPromoCodeId}}',
          isEnabled: false,
        },
      }),
      request({
        name: 'Delete Promo Code',
        method: 'DELETE',
        path: '/v1/merchant/promotional/promocode/delete',
        tokenVar: 'merchantToken',
        body: {
          id: '{{merchantPromoCodeId}}',
        },
      }),
      request({
        name: 'Referral Settings',
        method: 'GET',
        path: '/v1/merchant/promotional/referral/settings',
        tokenVar: 'merchantToken',
      }),
      request({
        name: 'Update Referral Settings',
        method: 'PUT',
        path: '/v1/merchant/promotional/referral/update-settings',
        tokenVar: 'merchantToken',
        body: {
          rider: {
            referrerBonusCoins: 10,
            refereeBonusCoins: 5,
            minRidesForActivation: 1,
            maxReferralsPerUser: 5,
            isEnabled: true,
          },
          driver: {
            referrerBonusCoins: 15,
            refereeBonusCoins: 5,
            minRidesForActivation: 5,
            maxReferralsPerUser: 5,
            isEnabled: true,
          },
        },
      }),
      request({
        name: 'Referral History',
        method: 'GET',
        path: '/v1/merchant/promotional/referral/history',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10, search: '', fromDate: '', toDate: '', startDate: '', endDate: '' },
      }),
      request({
        name: 'Referral Usage History',
        method: 'GET',
        path: '/v1/merchant/promotional/referral/usage-history',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10, type: 'RIDER', search: '', fromDate: '', toDate: '', startDate: '', endDate: '' },
      }),
      request({
        name: 'Create Banner',
        method: 'POST',
        path: '/v1/merchant/promotional/banner/create',
        tokenVar: 'merchantToken',
        body: {
          title: 'Smoke Banner {{$timestamp}}',
          imageUrl: 'https://example.com/smoke-banner.jpg',
          appTarget: 'USER',
          position: 'HOME_TOP',
          redirectUrl: 'https://example.com/promo',
          isActive: true,
          sortOrder: 1,
          startsAt: '2025-01-01T00:00:00.000Z',
          endsAt: '2035-01-01T00:00:00.000Z',
        },
        tests: saveBannerTests,
      }),
      request({
        name: 'Banner List',
        method: 'GET',
        path: '/v1/merchant/promotional/banner/get-all',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10, search: 'Smoke Banner' },
      }),
      request({
        name: 'Banner Details',
        method: 'GET',
        path: '/v1/merchant/promotional/banner/details',
        tokenVar: 'merchantToken',
        query: { id: '{{merchantBannerId}}' },
      }),
      request({
        name: 'Update Banner',
        method: 'PUT',
        path: '/v1/merchant/promotional/banner/update',
        tokenVar: 'merchantToken',
        body: {
          id: '{{merchantBannerId}}',
          title: 'Smoke Banner Updated {{$timestamp}}',
          imageUrl: 'https://example.com/smoke-banner-updated.jpg',
          appTarget: 'USER',
          position: 'HOME_TOP',
          redirectUrl: 'https://example.com/promo-updated',
          isActive: true,
          sortOrder: 2,
          startsAt: '2025-01-01T00:00:00.000Z',
          endsAt: '2035-02-01T00:00:00.000Z',
        },
      }),
      request({
        name: 'Change Banner Status',
        method: 'PATCH',
        path: '/v1/merchant/promotional/banner/change-status',
        tokenVar: 'merchantToken',
        body: {
          id: '{{merchantBannerId}}',
          isActive: false,
        },
      }),
      request({
        name: 'Delete Banner',
        method: 'DELETE',
        path: '/v1/merchant/promotional/banner/delete',
        tokenVar: 'merchantToken',
        body: {
          id: '{{merchantBannerId}}',
        },
      }),
      request({
        name: 'Reward Settings',
        method: 'GET',
        path: '/v1/merchant/promotional/reward/settings',
        tokenVar: 'merchantToken',
      }),
      request({
        name: 'Update Reward Settings',
        method: 'PUT',
        path: '/v1/merchant/promotional/reward/update-settings',
        tokenVar: 'merchantToken',
        body: {
          coinsPerRupee: 1,
          maxCoinsPerApply: 100,
          maxCoinsPerDay: 500,
          maxDiscountPercentPerApply: 20,
          isRedemptionEnabled: true,
        },
      }),
      request({
        name: 'Reward History',
        method: 'GET',
        path: '/v1/merchant/promotional/reward/history',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10 },
      }),
      request({
        name: 'Reward Transactions',
        method: 'GET',
        path: '/v1/merchant/promotional/reward/transactions',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10 },
      }),
      request({
        name: 'Create Milestone',
        method: 'POST',
        path: '/v1/merchant/promotional/milestone/create',
        tokenVar: 'merchantToken',
        body: {
          ownerType: 'USER',
          metricType: 'COMPLETED_RIDES',
          threshold: 25,
          coins: 15,
          isActive: true,
        },
        tests: saveMilestoneTests,
      }),
      request({
        name: 'Milestone List',
        method: 'GET',
        path: '/v1/merchant/promotional/milestone/list',
        tokenVar: 'merchantToken',
        query: { ownerType: 'USER', metricType: 'COMPLETED_RIDES', isActive: 'true' },
      }),
      request({
        name: 'Milestone History',
        method: 'GET',
        path: '/v1/merchant/promotional/milestone/history',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10, ownerType: 'USER', metricType: 'COMPLETED_RIDES' },
      }),
      request({
        name: 'Milestone Achievements',
        method: 'GET',
        path: '/v1/merchant/promotional/milestone/achievements',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10, ownerType: 'USER', metricType: 'COMPLETED_RIDES' },
      }),
      request({
        name: 'Update Milestone',
        method: 'PUT',
        path: '/v1/merchant/promotional/milestone/update',
        tokenVar: 'merchantToken',
        body: {
          id: '{{merchantMilestoneId}}',
          isActive: false,
        },
      }),
      request({
        name: 'Delete Milestone',
        method: 'DELETE',
        path: '/v1/merchant/promotional/milestone/delete',
        tokenVar: 'merchantToken',
        body: {
          id: '{{merchantMilestoneId}}',
        },
      }),
      ]),
      folder('Merchant Info Pages', [
      request({
        name: 'Create Info Page',
        method: 'POST',
        path: '/v1/merchant/infoPage/add',
        tokenVar: 'merchantToken',
        body: {
          title: 'Merchant Terms & Conditions',
          slug: 'merchant-terms-conditions',
          content: 'These are the merchant-specific terms and conditions.',
          isPublished: true,
        },
        tests: saveMerchantInfoPageTests,
      }),
      request({
        name: 'Get Info Pages',
        method: 'GET',
        path: '/v1/merchant/infoPage/all',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10, search: 'merchant' },
      }),
      request({
        name: 'Get Info Page',
        method: 'GET',
        path: '/v1/merchant/infoPage/get/{{merchantInfoPageId}}',
        tokenVar: 'merchantToken',
      }),
      request({
        name: 'Update Info Page',
        method: 'POST',
        path: '/v1/merchant/infoPage/update',
        tokenVar: 'merchantToken',
        body: {
          id: '{{merchantInfoPageId}}',
          title: 'Merchant Terms & Conditions Updated',
          slug: 'merchant-terms-conditions-updated',
          content: 'Updated merchant-specific terms and conditions.',
          isPublished: false,
        },
      }),
      request({
        name: 'Delete Info Page',
        method: 'DELETE',
        path: '/v1/merchant/infoPage/delete/{{merchantInfoPageId}}',
        tokenVar: 'merchantToken',
      }),
      ]),
      folder('Merchant Pricing', [
      request({
        name: 'Pricing Catalog',
        method: 'GET',
        path: '/v1/merchant/pricing/catalog',
        tokenVar: 'merchantToken',
        query: { countryId: '{{countryId}}', stateId: '{{stateId}}' },
      }),
      request({
        name: 'Pricing Template',
        method: 'GET',
        path: '/v1/merchant/pricing/template',
        tokenVar: 'merchantToken',
        query: {
          scope: 'GLOBAL',
          countryId: '{{countryId}}',
          serviceTypeId: '{{serviceTypeId}}',
          vehicleCategoryId: '{{vehicleCategoryId}}',
        },
      }),
      request({
        name: 'Create Pricing',
        method: 'POST',
        path: '/v1/merchant/pricing/create',
        tokenVar: 'merchantToken',
        body: {
          scope: 'GLOBAL',
          countryId: '{{countryId}}',
          serviceTypeId: '{{serviceTypeId}}',
          vehicleCategoryId: '{{vehicleCategoryId}}',
          isActive: true,
          pricingConfig: {
            baseFare: 20,
            perKmCharge: 12,
            perMinCharge: 1,
            minimumFare: 40,
            waitingChargePerMin: 2,
            nightCharge: 10,
            cancellationFee: 25,
            weatherCharge: 0,
            peakHourCharge: 0,
          },
          changeReason: 'Postman merchant pricing seed',
        },
        tests: savePricingRuleTests,
      }),
      request({
        name: 'Pricing List',
        method: 'GET',
        path: '/v1/merchant/pricing/list',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10, search: 'PR:' },
      }),
      request({
        name: 'Pricing Details',
        method: 'GET',
        path: '/v1/merchant/pricing/details/{{merchantPricingRuleId}}',
        tokenVar: 'merchantToken',
      }),
      request({
        name: 'Update Pricing',
        method: 'PUT',
        path: '/v1/merchant/pricing/update/{{merchantPricingRuleId}}',
        tokenVar: 'merchantToken',
        body: {
          scope: 'GLOBAL',
          countryId: '{{countryId}}',
          serviceTypeId: '{{serviceTypeId}}',
          vehicleCategoryId: '{{vehicleCategoryId}}',
          isActive: true,
          pricingConfig: {
            baseFare: 25,
            perKmCharge: 13,
            perMinCharge: 2,
            minimumFare: 45,
            waitingChargePerMin: 3,
            nightCharge: 12,
            cancellationFee: 30,
            weatherCharge: 0,
            peakHourCharge: 0,
          },
          changeReason: 'Postman merchant pricing update',
        },
      }),
      request({
        name: 'Change Pricing Status',
        method: 'PATCH',
        path: '/v1/merchant/pricing/status/{{merchantPricingRuleId}}',
        tokenVar: 'merchantToken',
        body: {
          isActive: false,
          changeReason: 'Postman merchant pricing status change',
        },
      }),
      request({
        name: 'Pricing History',
        method: 'GET',
        path: '/v1/merchant/pricing/history/{{merchantPricingRuleId}}',
        tokenVar: 'merchantToken',
        query: { page: 1, limit: 10 },
        tests: savePricingHistoryTests,
      }),
      request({
        name: 'Pricing History Details',
        method: 'GET',
        path: '/v1/merchant/pricing/history/details/{{merchantPricingHistoryId}}',
        tokenVar: 'merchantToken',
      }),
      request({
        name: 'Restore Pricing',
        method: 'POST',
        path: '/v1/merchant/pricing/restore/{{merchantPricingHistoryId}}',
        tokenVar: 'merchantToken',
      }),
      request({
        name: 'Clone Pricing',
        method: 'POST',
        path: '/v1/merchant/pricing/clone',
        tokenVar: 'merchantToken',
        body: {
          sourcePricingId: '{{merchantPricingRuleId}}',
          scope: 'GLOBAL',
          countryId: '{{countryId}}',
          serviceTypeId: '{{serviceTypeId}}',
          vehicleCategoryId: '{{vehicleCategoryId}}',
          pricingConfig: {
            perKmCharge: 14,
            perMinCharge: 2,
            minimumFare: 50,
          },
          changeReason: 'Postman merchant pricing clone',
        },
      }),
      ]),
      folder('Merchant RBAC', [
        request({
          name: 'Permission Catalog',
          method: 'GET',
          path: '/v1/merchant/rbac/permissions',
          tokenVar: 'merchantToken',
        }),
        request({
          name: 'Seed Permission Catalog',
          method: 'POST',
          path: '/v1/merchant/rbac/permissions/seed',
          tokenVar: 'merchantToken',
        }),
        request({
          name: 'Create Role',
          method: 'POST',
          path: '/v1/merchant/rbac/roles',
          tokenVar: 'merchantToken',
          body: {
            groupName: 'MERCHANT_STAFF_ROLE_{{$timestamp}}',
            permissions: [
              {
                name: 'USER_MANAGEMENT',
                access: { read: true, create: true, update: true, delete: false }
              },
              {
                name: 'VEHICLE_MANAGEMENT',
                access: { read: true, create: true, update: true, delete: false }
              },
              {
                name: 'DRIVER_MANAGEMENT',
                access: { read: true, create: true, update: true, delete: false }
              }
            ]
          },
          tests: saveMerchantRoleTests,
        }),
        request({
          name: 'List Roles',
          method: 'GET',
          path: '/v1/merchant/rbac/roles',
          tokenVar: 'merchantToken',
          query: { page: 1, limit: 10, search: '' },
        }),
        request({
          name: 'Role Details',
          method: 'GET',
          path: '/v1/merchant/rbac/roles/{{merchantRoleId}}',
          tokenVar: 'merchantToken',
        }),
        request({
          name: 'Update Role',
          method: 'PATCH',
          path: '/v1/merchant/rbac/roles/{{merchantRoleId}}',
          tokenVar: 'merchantToken',
          body: {
            groupName: 'MERCHANT_STAFF_ROLE_UPDATED_{{$timestamp}}',
            permissions: [
              {
                name: 'USER_MANAGEMENT',
                access: { read: true, create: true, update: true, delete: true }
              }
            ]
          },
        }),
        request({
          name: 'Delete Role',
          method: 'DELETE',
          path: '/v1/merchant/rbac/roles/{{merchantRoleId}}',
          tokenVar: 'merchantToken',
        }),
        request({
          name: 'Create Staff User',
          method: 'POST',
          path: '/v1/merchant/rbac/users',
          tokenVar: 'merchantToken',
          body: {
            fullName: 'Postman Staff User {{$timestamp}}',
            phoneNo: '9555{{$timestamp}}',
            email: 'postman.staff{{$timestamp}}@rideswift.com',
            countryCode: '+91',
            role: 'MERCHANT_STAFF',
            designation: 'Operations Coordinator',
            gender: 'OTHER',
            dateOfBirth: '1995-05-05',
            status: 'ACTIVE',
            permissionGroupIds: ['{{merchantRoleId}}']
          },
          tests: saveMerchantStaffUserTests,
        }),
        request({
          name: 'List Staff Users',
          method: 'GET',
          path: '/v1/merchant/rbac/users',
          tokenVar: 'merchantToken',
          query: { page: 1, limit: 10, search: '' },
        }),
        request({
          name: 'Staff User Details',
          method: 'GET',
          path: '/v1/merchant/rbac/users/{{merchantStaffUserId}}',
          tokenVar: 'merchantToken',
        }),
        request({
          name: 'Update Staff User',
          method: 'PATCH',
          path: '/v1/merchant/rbac/users/{{merchantStaffUserId}}',
          tokenVar: 'merchantToken',
          body: {
            fullName: 'Postman Staff User Updated',
            phoneNo: '9555{{$timestamp}}',
            email: 'postman.staff{{$timestamp}}@rideswift.com',
            countryCode: '+91',
            role: 'MERCHANT_STAFF',
            designation: 'Senior Coordinator',
            gender: 'OTHER',
            dateOfBirth: '1995-05-05',
            status: 'ACTIVE',
            permissionGroupIds: ['{{merchantRoleId}}']
          },
        }),
        request({
          name: 'Activate Staff User',
          method: 'PATCH',
          path: '/v1/merchant/rbac/users/{{merchantStaffUserId}}/activate',
          tokenVar: 'merchantToken',
        }),
        request({
          name: 'Deactivate Staff User',
          method: 'PATCH',
          path: '/v1/merchant/rbac/users/{{merchantStaffUserId}}/deactivate',
          tokenVar: 'merchantToken',
        }),
        request({
          name: 'Get Staff User Access Groups',
          method: 'GET',
          path: '/v1/merchant/rbac/users/{{merchantStaffUserId}}/access-groups',
          tokenVar: 'merchantToken',
        }),
        request({
          name: 'Replace Staff User Access Groups',
          method: 'PUT',
          path: '/v1/merchant/rbac/users/{{merchantStaffUserId}}/access-groups',
          tokenVar: 'merchantToken',
          body: {
            permissionGroupIds: ['{{merchantRoleId}}']
          },
        }),
        request({
          name: 'Effective Permissions',
          method: 'GET',
          path: '/v1/merchant/rbac/users/{{merchantStaffUserId}}/effective-permissions',
          tokenVar: 'merchantToken',
        }),
        request({
          name: 'Merchant RBAC Audit Logs',
          method: 'GET',
          path: '/v1/merchant/rbac/audit-logs',
          tokenVar: 'merchantToken',
          query: { page: 1, limit: 10 },
          tests: saveMerchantRbacAuditLogTests,
        }),
        request({
          name: 'Merchant RBAC Audit Log Details',
          method: 'GET',
          path: '/v1/merchant/rbac/audit-logs/{{merchantRbacAuditLogId}}',
          tokenVar: 'merchantToken',
        }),
        request({
          name: 'Clear Merchant RBAC Audit Logs',
          method: 'DELETE',
          path: '/v1/merchant/rbac/audit-logs',
          tokenVar: 'merchantToken',
        }),
        request({
          name: 'Export Merchant RBAC Audit Logs',
          method: 'GET',
          path: '/v1/merchant/rbac/audit-logs/export',
          tokenVar: 'merchantToken',
        }),
      ]),
    ]),
    folder('User', [
      folder('User Auth', [
        request({
          name: 'User Sign Up Email',
          method: 'POST',
          path: '/v1/auth/signup-email',
          body: {
            email: 'passenger{{$timestamp}}@rideswift.com',
            password: 'RideSwift@123',
            phoneNo: '7000001001',
            role: 'PASSENGER',
          },
          tests: [...saveUserTokenTests, ...saveAppUserIdTests],
        }),
        request({
          name: 'User Sign In Email',
          method: 'POST',
          path: '/v1/auth/signin-email',
          body: {
            email: 'passenger{{$timestamp}}@rideswift.com',
            password: 'RideSwift@123',
          },
          tests: saveUserTokenTests,
        }),
        request({
          name: 'User Phone Test Login',
          method: 'POST',
          path: '/v1/auth/phone/test-login',
          body: {
            phoneNo: '7000001001',
            role: 'PASSENGER',
          },
          tests: [...saveUserTokenTests, ...saveAppUserIdTests],
        }),
        request({
          name: 'Driver Phone Test Login',
          method: 'POST',
          path: '/v1/auth/phone/test-login',
          body: {
            phoneNo: '7000002001',
            role: 'DRIVER',
          },
          tests: saveDriverTokenTests,
        }),
        request({
          name: 'User Verify Email OTP',
          method: 'POST',
          path: '/v1/auth/verify-email-otp',
          body: {
            email: 'passenger{{$timestamp}}@rideswift.com',
            otp: '123456',
            password: 'RideSwift@123',
            phoneNo: '7000001001',
            role: 'PASSENGER',
          },
          tests: saveUserTokenTests,
        }),
        request({
          name: 'User Forgot Password Link',
          method: 'POST',
          path: '/v1/auth/forgot/password/link',
          body: {
            email: 'passenger{{$timestamp}}@rideswift.com',
          },
        }),
        request({
          name: 'User Forgot Password',
          method: 'POST',
          path: '/v1/auth/forgot/password',
          body: {
            token: 'RESET_TOKEN',
            newPassword: 'RideSwift@123',
            confirmPassword: 'RideSwift@123',
          },
        }),
        request({
          name: 'User Verify Password Token',
          method: 'POST',
          path: '/v1/auth/forgot/password/verify-token',
          body: {
            token: 'RESET_TOKEN',
          },
        }),
        request({
          name: 'User Social Auth',
          method: 'POST',
          path: '/v1/auth/social',
          body: {
            idToken: 'FIREBASE_ID_TOKEN',
            provider: 'GOOGLE',
            role: 'PASSENGER',
          },
          tests: saveUserTokenTests,
        }),
        request({
          name: 'User Firebase Phone Sign In',
          method: 'POST',
          path: '/v1/auth/phone/firebase-signin',
          body: {
            idToken: 'FIREBASE_ID_TOKEN',
            role: 'PASSENGER',
          },
          tests: saveUserTokenTests,
        }),
        request({
          name: 'User Send MSG91 OTP',
          method: 'POST',
          path: '/v1/auth/phone/msg91/send-otp',
          body: {
            phone: '8109948509',
            dialCode: '+91',
          },
        }),
        request({
          name: 'User MSG91 Phone Sign In',
          method: 'POST',
          path: '/v1/auth/phone/msg91/signin',
          body: {
            phone: '8109948509',
            dialCode: '+91',
            otp: '1234',
            role: 'PASSENGER',
          },
          tests: saveUserTokenTests,
        }),
        request({
          name: 'User Sign Out',
          method: 'POST',
          path: '/v1/auth/signout',
          tokenVar: 'userToken',
        }),
      ]),
      folder('User Account', [
        request({
          name: 'User Profile',
          method: 'GET',
          path: '/v1/user/profile',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Soft Delete User',
          method: 'DELETE',
          path: '/v1/user/{{userId}}/delete',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Recover User',
          method: 'PUT',
          path: '/v1/user/{{userId}}/recover',
          tokenVar: 'userToken',
        }),
      ]),
      folder('Passenger', [
        request({
          name: 'Passenger Onboard',
          method: 'POST',
          path: '/v1/passenger/onboard',
          tokenVar: 'userToken',
          body: {
            firstName: 'Smoke',
            lastName: 'Passenger',
            cityId: '{{cityId}}',
            gender: 'OTHER',
            email: 'smoke.passenger{{$timestamp}}@rideswift.com',
            profilePic: 'https://example.com/passenger.jpg',
            referredByCode: 'REF123456',
          },
          tests: saveFirstObjectIdTests('passengerId', ['passengerId', 'uid', 'id']),
        }),
        request({
          name: 'Passenger Profile',
          method: 'GET',
          path: '/v1/passenger/profile',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Update Passenger Profile',
          method: 'PUT',
          path: '/v1/passenger/profile/update',
          tokenVar: 'userToken',
          body: {
            email: 'smoke.passenger.updated{{$timestamp}}@rideswift.com',
            phoneNo: '7000001111',
            profilePic: 'https://example.com/passenger-updated.jpg',
          },
        }),
        request({
          name: 'Passenger Referral',
          method: 'GET',
          path: '/v1/passenger/referral',
          tokenVar: 'userToken',
          query: { page: 1, limit: 10, search: '' },
        }),
        request({
          name: 'Passenger Referral Summary',
          method: 'GET',
          path: '/v1/passenger/referral/summary',
          tokenVar: 'userToken',
        }),
      ]),
      folder('User Location', [
        request({
          name: 'Get States',
          method: 'GET',
          path: '/v1/location/states',
        }),
        request({
          name: 'Get Cities By State',
          method: 'GET',
          path: '/v1/location/states/{{stateId}}/cities',
          query: { search: 'New' },
        }),
        request({
          name: 'Get City By Id',
          method: 'GET',
          path: '/v1/location/cities/{{cityId}}',
        }),
        request({
          name: 'Get All Cities',
          method: 'GET',
          path: '/v1/location/cities',
          query: { search: 'Delhi' },
        }),
        request({
          name: 'Save Onboarding Draft',
          method: 'POST',
          path: '/v1/location/save-draft',
          tokenVar: 'userToken',
          body: {
            step: 'profile',
            data: {
              fullName: 'Smoke Passenger',
              cityId: '{{cityId}}',
            },
          },
        }),
        request({
          name: 'Save Address',
          method: 'POST',
          path: '/v1/location/save-address',
          tokenVar: 'userToken',
          body: {
            latitude: 28.6139,
            longitude: 77.209,
            address: 'Connaught Place, New Delhi',
            type: 'PICKUP',
          },
        }),
        request({
          name: 'Recent Addresses',
          method: 'GET',
          path: '/v1/location/recent-addresses',
          tokenVar: 'userToken',
          query: { limit: 10 },
        }),
      ]),
      folder('User Profile', [
        request({ name: 'Me', method: 'GET', path: '/v1/profile', tokenVar: 'userToken' }),
        request({ name: 'Wallet', method: 'GET', path: '/v1/profile/wallet', tokenVar: 'userToken' }),
        request({ name: 'Wallet History', method: 'GET', path: '/v1/profile/wallet/history', tokenVar: 'userToken' }),
        request({ name: 'Reward History', method: 'GET', path: '/v1/profile/reward/history', tokenVar: 'userToken' }),
        request({
          name: 'Payment Methods',
          method: 'GET',
          path: '/v1/profile/payment-methods',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Create Payment Method',
          method: 'POST',
          path: '/v1/profile/payment-methods',
          tokenVar: 'userToken',
          body: {
            type: 'UPI',
            provider: 'GPay',
            accountHolderName: 'Smoke Passenger',
            accountNumber: '9000000000',
            ifscCode: 'SBIN0000001',
            isDefault: true,
          },
          tests: savePaymentMethodIdTests,
        }),
        request({
          name: 'Delete Payment Method',
          method: 'DELETE',
          path: '/v1/profile/payment-methods/{{paymentMethodId}}',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Default Payment Method',
          method: 'PUT',
          path: '/v1/profile/payment-methods/{{paymentMethodId}}/default',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Request Account Deletion',
          method: 'DELETE',
          path: '/v1/profile/account/delete',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Recover Account',
          method: 'PUT',
          path: '/v1/profile/account/recover',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Update FCM Token',
          method: 'POST',
          path: '/v1/profile/fcm-token',
          tokenVar: 'userToken',
          body: {
            token: 'FCM_TOKEN',
          },
        }),
        request({
          name: 'Notifications',
          method: 'GET',
          path: '/v1/profile/notifications',
          tokenVar: 'userToken',
          query: { page: 1, limit: 10 },
        }),
        request({
          name: 'Unread Notification Count',
          method: 'GET',
          path: '/v1/profile/notifications/unread-count',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Mark All Notifications Read',
          method: 'PUT',
          path: '/v1/profile/notifications/read-all',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Mark Notification Read',
          method: 'PUT',
          path: '/v1/profile/notifications/{{notificationId}}/read',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Favorite Locations',
          method: 'GET',
          path: '/v1/profile/locations',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Create Favorite Location',
          method: 'POST',
          path: '/v1/profile/locations',
          tokenVar: 'userToken',
          body: {
            name: 'Home',
            address: 'Connaught Place, New Delhi',
            latitude: 28.6139,
            longitude: 77.209,
          },
          tests: saveFavoriteLocationIdTests,
        }),
        request({
          name: 'Update Favorite Location',
          method: 'PUT',
          path: '/v1/profile/locations/{{locationId}}',
          tokenVar: 'userToken',
          body: {
            name: 'Office',
            address: 'Dwarka, New Delhi',
            latitude: 28.7041,
            longitude: 77.1025,
          },
        }),
        request({
          name: 'Delete Favorite Location',
          method: 'DELETE',
          path: '/v1/profile/locations/{{locationId}}',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Emergency Contacts',
          method: 'GET',
          path: '/v1/profile/emergency-contacts',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Create Emergency Contact',
          method: 'POST',
          path: '/v1/profile/emergency-contacts',
          tokenVar: 'userToken',
          body: {
            name: 'Emergency Contact',
            phoneNo: '7000001111',
            relation: 'Brother',
          },
          tests: saveEmergencyContactIdTests,
        }),
        request({
          name: 'Update Emergency Contact',
          method: 'PUT',
          path: '/v1/profile/emergency-contacts/{{contactId}}',
          tokenVar: 'userToken',
          body: {
            name: 'Emergency Contact Updated',
            phoneNo: '7000001112',
            relation: 'Brother',
          },
        }),
        request({
          name: 'Delete Emergency Contact',
          method: 'DELETE',
          path: '/v1/profile/emergency-contacts/{{contactId}}',
          tokenVar: 'userToken',
        }),
        request({
          name: 'User Settings',
          method: 'GET',
          path: '/v1/profile/settings',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Update User Settings',
          method: 'PUT',
          path: '/v1/profile/settings',
          tokenVar: 'userToken',
          body: {
            language: 'en',
            notificationsEnabled: true,
            marketingEnabled: false,
          },
        }),
      ]),
      folder('User Ride', [
        request({
          name: 'Book Ride',
          method: 'POST',
          path: '/v1/ride/book',
          tokenVar: 'userToken',
          body: {
            vehicleCategoryId: '{{vehicleCategoryId}}',
            serviceTypeId: '{{serviceTypeId}}',
            pickupLocation: {
              latitude: 28.6139,
              longitude: 77.209,
              address: 'Connaught Place, New Delhi',
            },
            dropLocation: {
              latitude: 28.7041,
              longitude: 77.1025,
              address: 'Dwarka, New Delhi',
            },
            paymentMethod: 'CASH',
          },
          tests: [
            'const payload = pm.response.json();',
            'const data = payload.items || payload.data || payload.item || payload;',
            'const bookingId = data?.bookingId || data?.item?.bookingId || data?.id;',
            'if (bookingId) pm.collectionVariables.set("userBookingId", bookingId);',
          ],
        }),
        request({
          name: 'Active Booking',
          method: 'GET',
          path: '/v1/ride/active',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Booking Details',
          method: 'GET',
          path: '/v1/ride/details/{{userBookingId}}',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Booking Status',
          method: 'GET',
          path: '/v1/ride/status/{{userBookingId}}',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Cancel Booking',
          method: 'PATCH',
          path: '/v1/ride/cancel/{{userBookingId}}',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Booking History',
          method: 'GET',
          path: '/v1/ride/history',
          tokenVar: 'userToken',
          query: { page: 1, limit: 10 },
        }),
        request({
          name: 'Scheduled Ride',
          method: 'GET',
          path: '/v1/ride/scheduled',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Apply Promo',
          method: 'POST',
          path: '/v1/ride/apply-promo',
          tokenVar: 'userToken',
          body: {
            bookingId: '{{userBookingId}}',
            promoCode: 'SMOKE10',
          },
        }),
        request({
          name: 'Remove Promo',
          method: 'POST',
          path: '/v1/ride/remove-promo',
          tokenVar: 'userToken',
          body: {
            bookingId: '{{userBookingId}}',
          },
        }),
        request({
          name: 'Apply Reward',
          method: 'POST',
          path: '/v1/ride/apply-reward',
          tokenVar: 'userToken',
          body: {
            bookingId: '{{userBookingId}}',
            rewardCoins: 10,
          },
        }),
        request({
          name: 'Remove Reward',
          method: 'POST',
          path: '/v1/ride/remove-reward',
          tokenVar: 'userToken',
          body: {
            bookingId: '{{userBookingId}}',
          },
        }),
        request({
          name: 'Driver Location',
          method: 'POST',
          path: '/v1/ride/driver-location',
          tokenVar: 'userToken',
          body: {
            bookingId: '{{userBookingId}}',
          },
        }),
        request({
          name: 'Online Pay',
          method: 'POST',
          path: '/v1/ride/online-pay',
          tokenVar: 'userToken',
          body: {
            bookingId: '{{userBookingId}}',
            paymentMethod: 'RAZORPAY',
          },
        }),
        request({
          name: 'Initiate Ride Payment',
          method: 'POST',
          path: '/v1/ride/payment/initiate',
          tokenVar: 'userToken',
          body: {
            bookingId: '{{userBookingId}}',
          },
        }),
        request({
          name: 'Verify Ride Payment Signature',
          method: 'POST',
          path: '/v1/ride/payment/verify',
          tokenVar: 'userToken',
          body: {
            bookingId: '{{userBookingId}}',
            razorpay_order_id: 'order_HpHx...',
            razorpay_payment_id: 'pay_HpHx...',
            razorpay_signature: 'signature_hash...'
          },
        }),
      ]),
      folder('User Trip Variants', [
        buildRideVariantFolder({
          folderName: 'Airport Ride',
          basePath: '/v1/airport',
          bookingVar: 'airportBookingId',
          includeTrack: true,
        }),
        buildRideVariantFolder({
          folderName: 'Rental Ride',
          basePath: '/v1/rental',
          bookingVar: 'rentalBookingId',
          includeTrack: true,
        }),
        buildRideVariantFolder({
          folderName: 'Outstation Ride',
          basePath: '/v1/outstation',
          bookingVar: 'outstationBookingId',
          includeTrack: true,
          includePauseResume: true,
        }),
        buildRideVariantFolder({
          folderName: 'Parcel Booking',
          basePath: '/v1/parcel',
          bookingVar: 'parcelBookingId',
          includeTrack: false,
        }),
      ]),
      folder('User Utilities', [
        request({
          name: 'Published Content Pages',
          method: 'GET',
          path: '/v1/content/pages',
        }),
        request({
          name: 'Published Content Page',
          method: 'GET',
          path: '/v1/content/pages/{{contentSlug}}',
        }),
        request({
          name: 'Available Promos',
          method: 'POST',
          path: '/v1/promo/available',
          tokenVar: 'userToken',
          body: {
            bookingId: '{{userBookingId}}',
            vehicleCategoryId: '{{vehicleCategoryId}}',
          },
        }),
        request({
          name: 'Applicable Pricing',
          method: 'GET',
          path: '/v1/pricingLookup/applicable',
          query: {
            vehicleCategoryId: '{{vehicleCategoryId}}',
            serviceTypeId: '{{serviceTypeId}}',
          },
        }),
        request({
          name: 'Available Cab',
          method: 'POST',
          path: '/v1/vehicle/available-cab',
          body: {
            pickupLocation: {
              latitude: 28.6139,
              longitude: 77.209,
            },
            dropLocation: {
              latitude: 28.7041,
              longitude: 77.1025,
            },
            vehicleCategoryId: '{{vehicleCategoryId}}',
          },
        }),
        request({
          name: 'Fare Estimate',
          method: 'POST',
          path: '/v1/vehicle/fare-estimate',
          body: {
            pickupLocation: {
              latitude: 28.6139,
              longitude: 77.209,
            },
            dropLocation: {
              latitude: 28.7041,
              longitude: 77.1025,
            },
            vehicleCategoryId: '{{vehicleCategoryId}}',
          },
        }),
        request({
          name: 'Review Submit',
          method: 'POST',
          path: '/v1/review',
          tokenVar: 'userToken',
          body: {
            targetType: 'BOOKING',
            targetId: '{{userBookingId}}',
            rating: 5,
            comment: 'Great ride',
          },
        }),
        request({
          name: 'Review Skip',
          method: 'POST',
          path: '/v1/review/skip',
          tokenVar: 'userToken',
          body: {
            targetType: 'BOOKING',
            targetId: '{{userBookingId}}',
          },
        }),
        request({
          name: 'Review By Target',
          method: 'GET',
          path: '/v1/review/BOOKING/{{userBookingId}}',
        }),
        request({
          name: 'Ride Timeline',
          method: 'GET',
          path: '/v1/rideTimeline/timeline/{{userBookingId}}',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Ride Activity',
          method: 'GET',
          path: '/v1/rideTimeline/activity',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Review Eligibility',
          method: 'GET',
          path: '/v1/rideTimeline/review-eligibility/{{userBookingId}}',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Share Ride',
          method: 'POST',
          path: '/v1/rideTimeline/share',
          tokenVar: 'userToken',
          body: {
            bookingId: '{{userBookingId}}',
            sharedWithPhoneNo: '7000001111',
          },
        }),
        request({
          name: 'Ride Shares',
          method: 'GET',
          path: '/v1/rideTimeline/share/{{userBookingId}}',
          tokenVar: 'userToken',
        }),
        request({
          name: 'Create Emergency Alert',
          method: 'POST',
          path: '/v1/rideTimeline/emergency',
          tokenVar: 'userToken',
          body: {
            bookingId: '{{userBookingId}}',
            reason: 'Need help',
          },
        }),
        request({
          name: 'Emergency Alerts',
          method: 'GET',
          path: '/v1/rideTimeline/emergency',
          tokenVar: 'userToken',
        }),
      ]),
    ]),
    folder('Driver', [
      folder('Driver Profile', [
        request({
          name: 'Register Driver',
          method: 'POST',
          path: '/v1/driver/register',
          body: {
            firstName: 'Smoke',
            lastName: 'Driver',
            profilePic: 'https://example.com/driver.jpg',
            dateOfBirth: '1990-01-01',
            gender: 'OTHER',
            phoneNo: '7000002001',
            countryCode: '+91',
            email: 'smoke.driver{{$timestamp}}@rideswift.com',
            cityId: '{{cityId}}',
          },
          tests: saveAppDriverIdTests,
        }),
        request({ name: 'Driver Me', method: 'GET', path: '/v1/driver/me', tokenVar: 'driverToken' }),
        request({
          name: 'Driver Summary',
          method: 'GET',
          path: '/v1/driver/summary',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'List Drivers',
          method: 'GET',
          path: '/v1/driver',
          tokenVar: 'adminToken',
          query: { page: 1, limit: 10, search: 'Smoke', status: 'ALL' },
        }),
        request({
          name: 'Driver Details',
          method: 'GET',
          path: '/v1/driver/{{driverUid}}',
          tokenVar: 'adminToken',
        }),
        request({
          name: 'Update Driver',
          method: 'PUT',
          path: '/v1/driver/{{driverUid}}',
          tokenVar: 'adminToken',
          body: {
            firstName: 'Smoke',
            lastName: 'Driver Updated',
            profilePic: 'https://example.com/driver-updated.jpg',
            phoneNo: '7000002001',
            countryCode: '+91',
            email: 'smoke.driver{{$timestamp}}@rideswift.com',
            cityId: '{{cityId}}',
          },
        }),
        request({
          name: 'Soft Delete Driver',
          method: 'DELETE',
          path: '/v1/driver/{{driverUid}}/delete',
          tokenVar: 'adminToken',
        }),
        request({
          name: 'Recover Driver',
          method: 'PUT',
          path: '/v1/driver/{{driverUid}}/recover',
          tokenVar: 'adminToken',
        }),
      ]),
      folder('Driver Status', [
        request({ name: 'Get Status', method: 'GET', path: '/v1/driverStatus', tokenVar: 'driverToken' }),
        request({
          name: 'Status Activity',
          method: 'GET',
          path: '/v1/driverStatus/activity',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Toggle Status',
          method: 'PATCH',
          path: '/v1/driverStatus/toggle',
          tokenVar: 'driverToken',
        }),
      ]),
      folder('Driver Vehicle', [
        request({
          name: 'Create Driver Vehicle',
          method: 'POST',
          path: '/v1/driverVehicle/create',
          tokenVar: 'driverToken',
          body: {
            vehicleCategoryId: '{{vehicleCategoryId}}',
            rcNo: 'RC{{$timestamp}}',
            vehiclePlateNo: 'DL{{$timestamp}}',

            vehicleFrontPic: 'https://example.com/front.jpg',
            vehicleBackPic: 'https://example.com/back.jpg',
          },
          tests: saveDriverVehicleIdTests,
        }),
        request({ name: 'All Driver Vehicles', method: 'GET', path: '/v1/driverVehicle', tokenVar: 'driverToken' }),
        request({
          name: 'Approved Driver Vehicles',
          method: 'GET',
          path: '/v1/driverVehicle/approved',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Pending Driver Vehicles',
          method: 'GET',
          path: '/v1/driverVehicle/pending',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Active Driver Vehicle',
          method: 'GET',
          path: '/v1/driverVehicle/active',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Driver Vehicle Details',
          method: 'GET',
          path: '/v1/driverVehicle/{{driverVehicleId}}',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Update Driver Vehicle',
          method: 'PUT',
          path: '/v1/driverVehicle/{{driverVehicleId}}',
          tokenVar: 'driverToken',
          body: {
            vehicleCategoryId: '{{vehicleCategoryId}}',
            rcNo: 'RC{{$timestamp}}',
            vehiclePlateNo: 'DL{{$timestamp}}',

          },
        }),
        request({
          name: 'Delete Driver Vehicle',
          method: 'DELETE',
          path: '/v1/driverVehicle/{{driverVehicleId}}/delete',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Set Default Vehicle',
          method: 'PATCH',
          path: '/v1/driverVehicle/{{driverVehicleId}}/default',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Set Active Vehicle',
          method: 'PATCH',
          path: '/v1/driverVehicle/{{driverVehicleId}}/active',
          tokenVar: 'driverToken',
        }),
      ]),
      folder('Driver Vehicle Documents', [
        request({
          name: 'Vehicle Document Configs',
          method: 'GET',
          path: '/v1/driverVehicleDocument/configs',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Vehicle Documents',
          method: 'GET',
          path: '/v1/driverVehicleDocument',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Vehicle Document Summary',
          method: 'GET',
          path: '/v1/driverVehicleDocument/summary',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Vehicle Document Details',
          method: 'GET',
          path: '/v1/driverVehicleDocument/{{driverVehicleDocumentId}}',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Upsert Vehicle Document',
          method: 'POST',
          path: '/v1/driverVehicleDocument/upsert',
          tokenVar: 'driverToken',
          body: {
            documentConfigId: 'DOC_CONFIG_ID',
            documentNumber: 'DOC-{{$timestamp}}',
            frontImageUrl: 'https://example.com/vehicle-doc-front.jpg',
            backImageUrl: 'https://example.com/vehicle-doc-back.jpg',
          },
          tests: saveFirstObjectIdTests('driverVehicleDocumentId', ['documentId', 'id']),
        }),
        request({
          name: 'Vehicle Document Logs',
          method: 'GET',
          path: '/v1/driverVehicleDocument/{{driverVehicleDocumentId}}/logs',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Resubmit Vehicle Document',
          method: 'POST',
          path: '/v1/driverVehicleDocument/{{driverVehicleDocumentId}}/resubmit',
          tokenVar: 'driverToken',
        }),
      ]),
      folder('Driver Booking', [
        request({
          name: 'Booking Requests',
          method: 'GET',
          path: '/v1/bookingRequest',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Booking Request Details',
          method: 'GET',
          path: '/v1/bookingRequest/{{driverBookingId}}',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Accept Booking Request',
          method: 'POST',
          path: '/v1/bookingRequest/{{driverBookingId}}/accept',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Reject Booking Request',
          method: 'POST',
          path: '/v1/bookingRequest/{{driverBookingId}}/reject',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Driver Active Booking',
          method: 'GET',
          path: '/v1/driverBooking/active',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Driver Booking History',
          method: 'GET',
          path: '/v1/driverBooking/history',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Driver Scheduled Booking',
          method: 'GET',
          path: '/v1/driverBooking/scheduled',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Cancellation Reasons',
          method: 'GET',
          path: '/v1/driverBooking/cancellation-reasons',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Driver Booking Details',
          method: 'GET',
          path: '/v1/driverBooking/{{driverBookingId}}',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Arrived',
          method: 'POST',
          path: '/v1/driverBooking/{{driverBookingId}}/arrived',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Verify OTP / Start',
          method: 'POST',
          path: '/v1/driverBooking/{{driverBookingId}}/verify-otp',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Start Booking Alias',
          method: 'POST',
          path: '/v1/driverBooking/{{driverBookingId}}/start',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Start Return Trip',
          method: 'POST',
          path: '/v1/driverBooking/{{driverBookingId}}/start-return',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'No Show',
          method: 'POST',
          path: '/v1/driverBooking/{{driverBookingId}}/no-show',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Complete Booking',
          method: 'POST',
          path: '/v1/driverBooking/{{driverBookingId}}/complete',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Cash Collect',
          method: 'POST',
          path: '/v1/driverBooking/{{driverBookingId}}/cash-collect',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Cancel Driver Booking',
          method: 'POST',
          path: '/v1/driverBooking/{{driverBookingId}}/cancel',
          tokenVar: 'driverToken',
        }),
      ]),
      folder('Driver Finance', [
        request({ name: 'Wallet', method: 'GET', path: '/v1/driverFinance/wallet', tokenVar: 'driverToken' }),
        request({
          name: 'Wallet History',
          method: 'GET',
          path: '/v1/driverFinance/wallet/history',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Reward History',
          method: 'GET',
          path: '/v1/driverFinance/reward/history',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Redeem Reward Coins',
          method: 'POST',
          path: '/v1/driverFinance/wallet/redeem-reward-coins',
          tokenVar: 'driverToken',
          body: {
            rewardCoins: 50,
          },
        }),
        request({
          name: 'Earnings Summary',
          method: 'GET',
          path: '/v1/driverFinance/earnings/summary',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Recent Earnings',
          method: 'GET',
          path: '/v1/driverFinance/earnings/recent',
          tokenVar: 'driverToken',
        }),
      ]),
      folder('Driver Safety', [
        request({
          name: 'Safety Contacts',
          method: 'GET',
          path: '/v1/driverSafety/contacts',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Create Safety Contact',
          method: 'POST',
          path: '/v1/driverSafety/contacts',
          tokenVar: 'driverToken',
          body: {
            name: 'Safety Contact',
            phoneNo: '7000003333',
          },
        }),
        request({
          name: 'Update Safety Contact',
          method: 'PUT',
          path: '/v1/driverSafety/contacts/{{contactId}}',
          tokenVar: 'driverToken',
          body: {
            name: 'Safety Contact Updated',
            phoneNo: '7000003334',
          },
        }),
        request({
          name: 'Delete Safety Contact',
          method: 'DELETE',
          path: '/v1/driverSafety/contacts/{{contactId}}',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Set Primary Safety Contact',
          method: 'PATCH',
          path: '/v1/driverSafety/contacts/{{contactId}}/primary',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Create SOS Alert',
          method: 'POST',
          path: '/v1/driverSafety/sos',
          tokenVar: 'driverToken',
          body: {
            reason: 'Need immediate help',
          },
        }),
        request({
          name: 'Safety Alerts',
          method: 'GET',
          path: '/v1/driverSafety/alerts',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Safety Alert History',
          method: 'GET',
          path: '/v1/driverSafety/alerts/history',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Safety Alert Details',
          method: 'GET',
          path: '/v1/driverSafety/alerts/{{alertId}}',
          tokenVar: 'driverToken',
        }),
      ]),
      folder('Driver Bank Details', [
        request({
          name: 'Get Bank Details',
          method: 'GET',
          path: '/v1/driverBankDetails',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Upsert Bank Details',
          method: 'PUT',
          path: '/v1/driverBankDetails',
          tokenVar: 'driverToken',
          body: {
            accountHolderName: 'Smoke Driver',
            accountNumber: '1234567890',
            ifscCode: 'SBIN0000001',
            bankName: 'State Bank of India',
          },
        }),
        request({
          name: 'Delete Bank Details',
          method: 'DELETE',
          path: '/v1/driverBankDetails',
          tokenVar: 'driverToken',
        }),
      ]),
      folder('Driver Settings', [
        request({
          name: 'Get Driver Settings',
          method: 'GET',
          path: '/v1/driverSettings',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Upsert Driver Settings',
          method: 'PUT',
          path: '/v1/driverSettings',
          tokenVar: 'driverToken',
          body: {
            autoAcceptTrips: false,
            language: 'en',
          },
        }),
        request({
          name: 'Reset Driver Settings',
          method: 'POST',
          path: '/v1/driverSettings/reset',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Clear End Of Day Destination',
          method: 'DELETE',
          path: '/v1/driverSettings/end-of-day-destination',
          tokenVar: 'driverToken',
        }),
      ]),
      folder('Driver Referral', [
        request({
          name: 'Driver Referral Summary',
          method: 'GET',
          path: '/v1/driverReferral',
          tokenVar: 'driverToken',
          query: { page: 1, limit: 10, search: '' },
        }),
        request({
          name: 'Driver Referral Summary Copy',
          method: 'GET',
          path: '/v1/driverReferral/summary',
          tokenVar: 'driverToken',
        }),
      ]),
      folder('Driver Documents', [
        request({
          name: 'Document Configs',
          method: 'GET',
          path: '/v1/driverDocument/configs',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Driver Documents',
          method: 'GET',
          path: '/v1/driverDocument',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Driver Document Summary',
          method: 'GET',
          path: '/v1/driverDocument/summary',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Driver Document Details',
          method: 'GET',
          path: '/v1/driverDocument/{{documentId}}',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Upsert Driver Document',
          method: 'POST',
          path: '/v1/driverDocument/upsert',
          tokenVar: 'driverToken',
          body: {
            documentConfigId: 'DOC_CONFIG_ID',
            documentNumber: 'DL-{{$timestamp}}',
            frontImageUrl: 'https://example.com/front.jpg',
            backImageUrl: 'https://example.com/back.jpg',
          },
        }),
        request({
          name: 'Driver Document Logs',
          method: 'GET',
          path: '/v1/driverDocument/{{documentId}}/logs',
          tokenVar: 'driverToken',
        }),
        request({
          name: 'Resubmit Driver Document',
          method: 'POST',
          path: '/v1/driverDocument/{{documentId}}/resubmit',
          tokenVar: 'driverToken',
        }),
      ]),
    ]),
    folder('Common & Utilities', [
      folder('File Upload', [
        request({
          name: 'Upload Image or File',
          method: 'POST',
          path: '/v1/upload',
          tokenVar: 'adminToken',
          formData: [
            {
              key: 'image',
              type: 'file',
              src: 'sample-image.jpg',
              description: 'Select an image or file to upload to Firebase Storage',
            },
          ],
        }),
      ]),
      folder('Payment Webhooks', [
        request({
          name: 'Simulate Razorpay Webhook',
          method: 'POST',
          path: '/v1/payment/webhook/razorpay',
          body: {
            entity: 'event',
            account_id: 'acc_BFQ7uprw7asHgv',
            event: 'payment.captured',
            contains: ['payment'],
            payload: {
              payment: {
                entity: {
                  id: 'pay_HpHx...',
                  entity: 'payment',
                  amount: 1000,
                  currency: 'INR',
                  status: 'captured',
                  order_id: 'order_HpHx...',
                  invoice_id: null,
                  international: false,
                  method: 'card',
                  amount_refunded: 0,
                  refund_status: null,
                  captured: true,
                  description: 'RideSwift Booking Payment',
                  card_id: 'card_FEdf...',
                  bank: null,
                  wallet: null,
                  vpa: null,
                  email: 'passenger@rideswift.com',
                  contact: '+919999999999',
                  notes: {
                    bookingId: '{{userBookingId}}',
                    merchantId: '{{merchantId}}'
                  },
                  fee: 2,
                  tax: 0,
                  error_code: null,
                  error_description: null,
                  error_source: null,
                  error_step: null,
                  error_reason: null,
                  acquirer_data: {
                    auth_code: '123456'
                  },
                  created_at: 1618833729
                }
              }
            },
            created_at: 1618833735
          },
        }),
      ]),
    ]),
  ],
};

const environment = {
  name: 'RideSwift Full Backend Local',
  values: environmentVariables,
  _postman_variable_scope: 'environment',
  _postman_exported_at: new Date().toISOString(),
  _postman_exported_using: 'RideSwift Postman Collection Builder',
};

const readme = `# RideSwift Full Postman Collection

Import these two files into Postman:

1. \`docs/postman/merchant-admin.environment.json\`
2. \`docs/postman/merchant-admin.collection.json\`

If you only want the Cab Admin surface area, import the separate admin-only bundle instead:

1. \`docs/postman/rideswift-admin.environment.json\`
2. \`docs/postman/rideswift-admin.collection.json\`

## Setup

- Run \`Admin -> Admin Auth -> Admin Sign In\` first to populate \`adminToken\`.
- Seed the merchant tenant from \`Admin -> Admin Merchant Management -> Create Merchant\`.
- Run \`Merchant -> Merchant Auth -> Merchant Sign In\` to auto-fill \`merchantToken\`.
- Use \`User -> User Auth\` to populate \`userToken\` for passenger flows.
- Use \`User -> User Auth -> Driver Phone Test Login\` to populate \`driverToken\`, and \`Driver -> Driver Profile -> Register Driver\` to populate \`driverUid\` when testing driver flows.
- \`User Trip Variants\` contains Airport, Rental, Outstation, and Parcel booking flows with the same structure as the backend route groups.
- \`Driver Booking\`, \`Driver Finance\`, and \`Driver Safety\` mirror the main driver-side APIs in the backend.

## Notes

- The collection uses fake sample data and Postman dynamic values like \`{{$timestamp}}\`.
- A few requests depend on master data already existing in the database. If a request needs a seed id, populate it from the prerequisite calls or your own existing data.
- Search fields are documented in each request description when the backend list helper exposes a \`search\` query.
- The sample bodies are intentionally complete enough to show what each endpoint expects, but you may still need to swap in real ids from your database.
`;

const adminFolder = collection.item.find((item) => item.name === 'Admin');

if (!adminFolder) {
  throw new Error('Admin folder not found while building the admin-only Postman collection.');
}

const adminCollection = {
  info: {
    _postman_id: 'rideSwift-admin-postman',
    name: 'RideSwift Admin APIs',
    description:
      'Admin-only Postman collection for the Cab Admin surface area. It keeps the Admin folder from the full bundle and focuses on Manage Plans, Manage Merchants, RBAC, Billings, Audit Logs, Vehicle Management, Notifications, Settings, Documents, Directories, Reports, and Zones.',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  variable: collectionVariableEntries,
  item: [adminFolder],
};

const adminEnvironment = {
  name: 'RideSwift Admin Backend Local',
  values: environmentVariables,
  _postman_variable_scope: 'environment',
  _postman_exported_at: new Date().toISOString(),
  _postman_exported_using: 'RideSwift Postman Collection Builder',
};

const adminReadme = `# RideSwift Admin Postman Collection

Import these two files into Postman:

1. \`docs/postman/rideswift-admin.environment.json\`
2. \`docs/postman/rideswift-admin.collection.json\`

## Setup

- Run \`Admin -> Admin Auth -> Admin Sign In\` first to populate \`adminToken\`.
- This bundle is admin-only, so it focuses on the sidebar modules: Manage Plans, Manage Merchants, RBAC, Billings, Audit Logs, Vehicle Management, Notifications, Settings, Documents, Directories, Reports, and Zones.
- If you need the merchant, user, or driver APIs too, import \`merchant-admin.collection.json\` instead.

## Notes

- The collection uses fake sample data and Postman dynamic values like \`{{$timestamp}}\`.
- A few requests depend on master data already existing in the database. If a request needs a seed id, populate it from the prerequisite calls or your own existing data.
- Search fields are documented in each request description when the backend list helper exposes a \`search\` query.
`;

await mkdir(outDir, { recursive: true });
await writeFile(resolve(outDir, 'merchant-admin.collection.json'), `${JSON.stringify(collection, null, 2)}\n`);
await writeFile(resolve(outDir, 'merchant-admin.environment.json'), `${JSON.stringify(environment, null, 2)}\n`);
await writeFile(resolve(outDir, 'README.md'), `${readme}\n`);
await writeFile(resolve(outDir, 'rideswift-admin.collection.json'), `${JSON.stringify(adminCollection, null, 2)}\n`);
await writeFile(resolve(outDir, 'rideswift-admin.environment.json'), `${JSON.stringify(adminEnvironment, null, 2)}\n`);
await writeFile(resolve(outDir, 'rideswift-admin.README.md'), `${adminReadme}\n`);

console.log(`Wrote ${resolve(outDir, 'merchant-admin.collection.json')}`);
console.log(`Wrote ${resolve(outDir, 'merchant-admin.environment.json')}`);
console.log(`Wrote ${resolve(outDir, 'README.md')}`);
console.log(`Wrote ${resolve(outDir, 'rideswift-admin.collection.json')}`);
console.log(`Wrote ${resolve(outDir, 'rideswift-admin.environment.json')}`);
console.log(`Wrote ${resolve(outDir, 'rideswift-admin.README.md')}`);
