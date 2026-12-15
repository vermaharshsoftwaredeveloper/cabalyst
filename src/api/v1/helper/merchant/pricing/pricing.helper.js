import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import {
  addPricingSuccessMessage,
  pricingListSuccessMessage,
  pricingDetailSuccessMessage,
  pricingUpdateSuccessMessage,
  pricingDeleteSuccessMessage,
  pricingStatusUpdateSuccessMessage,
  pricingCatalogSuccessMessage,
  pricingAlreadyExistsMessage,
  pricingNotFoundMessage,
  pricingCountryIdRequiredMessage,
  pricingStateIdRequiredMessage,
  pricingCityIdRequiredMessage,
  pricingServiceTypeIdRequiredMessage,
  pricingVehicleCategoryIdRequiredMessage,
  pricingConfigRequiredMessage,
  invalidServiceTypeIdMessage,
  countryDirectoryNotFoundMessage,
  serviceTypeNotFoundMessage,
  vehicleCategoryNotFoundMessage,
  invalidStatusMessage,
  invalidPricingIdMessage,
  pricingParentIdRequiredMessage,
  pricingParentNotFoundMessage,
  pricingHistorySuccessMessage,
  pricingHistoryDetailSuccessMessage,
  pricingHistoryNotFoundMessage,
  pricingRestoreSuccessMessage,
  pricingCloneSuccessMessage
} from "../../../constants/adminMessage.constant.js";
import {
  buildPricingConfig,
  getPricingServiceSchema,
  pricingCatalogFormatter,
  pricingCreateFormatter,
  pricingHistoryFormatter,
  pricingListFormatter,
  pricingStatusFormatter,
  pricingTemplateFormatter,
  pricingUpdateFormatter,
  pricingServiceSchemas
} from "../../../formatters/merchant/pricing/pricing.formatter.js";
import { buildPricingKey, normalizePricingScope, pricingScopes } from "./pricing.rules.js";
import { validatePricingConfigPayload, validatePricingScopePayload } from "./pricing.validator.js";
import { writeMerchantAuditLog } from "../audit/merchantAudit.helper.js";

const pricingInclude = {
  country: { select: { countryId: true, name: true, code: true, currencyCode: true, currencySymbol: true } },
  state: { select: { id: true, name: true, code: true, countryId: true } },
  city: { select: { id: true, name: true, stateId: true, isActive: true } },
  serviceType: { select: { id: true, name: true, code: true } },
  vehicleCategory: { select: { id: true, name: true, vehicleType: true, status: true } },
  parentPricing: { select: { pricingRuleId: true, pricingKey: true, scope: true, version: true } }
};

const historyInclude = {
  pricingRule: {
    select: {
      pricingRuleId: true,
      merchantId: true,
      pricingKey: true,
      scope: true,
      countryId: true,
      stateId: true,
      cityId: true,
      serviceTypeId: true,
      vehicleCategoryId: true,
      version: true,
      isActive: true
    }
  }
};

const pricingModel = () => prisma.pricingRule;
const historyModel = () => prisma.pricingRuleHistory;
const merchantContextRequiredMessage = "Invalid merchant token.";
const resolveServiceTypeId = async (body) => {
  if (body?.serviceType) {
    let code = String(body.serviceType).trim().toUpperCase();
    if (code === "LOCAL_RIDE") {
      code = "LOCAL";
    }
    const sType = await prisma.serviceTypeMaster.findFirst({
      where: { code, isActive: true }
    });
    return sType?.id || null;
  }
  return body?.serviceTypeId || null;
};

const fmt = (r) => {
  let serviceTypeStr = r.serviceType?.code || null;
  if (serviceTypeStr === "LOCAL") {
    serviceTypeStr = "LOCAL_RIDE";
  }
  return {
    pricingRuleId: r.pricingRuleId,
    merchantId: r.merchantId,
    pricingKey: r.pricingKey,
    scope: r.scope === "GLOBAL" ? "COUNTRY" : r.scope,
    countryId: r.countryId,
    stateId: r.stateId ?? null,
    cityId: r.cityId ?? null,
    serviceTypeId: r.serviceTypeId,
    vehicleCategoryId: r.vehicleCategoryId,
    parentPricingId: r.parentPricingId ?? null,
    version: r.version,
    pricingConfig: r.pricingConfig,
    isActive: r.isActive,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    createdBy: r.createdBy,
    updatedBy: r.updatedBy,
    country: r.country || null,
    state: r.state || null,
    city: r.city || null,
    serviceType: serviceTypeStr,
    serviceTypeDetail: r.serviceType || null,
    vehicleCategory: r.vehicleCategory || null,
    parentPricing: r.parentPricing || null
  };
};
const hist = (r) => ({
  pricingRuleHistoryId: r.pricingRuleHistoryId,
  pricingRuleId: r.pricingRuleId,
  version: r.version,
  changeType: r.changeType || null,
  oldSnapshot: r.oldSnapshot,
  newSnapshot: r.newSnapshot,
  changedBy: r.changedBy,
  changeReason: r.changeReason,
  createdAt: r.createdAt,
  pricingRule: r.pricingRule || null
});
const requireMerchantContext = (merchantId = null) =>
  merchantId ? null : returnFormatter(false, merchantContextRequiredMessage);
const findById = (pricingRuleId, merchantId = null) =>
  merchantId
    ? pricingModel().findFirst({ where: { pricingRuleId, merchantId }, include: pricingInclude })
    : pricingModel().findUnique({ where: { pricingRuleId }, include: pricingInclude });
const saveHistory = (data) => historyModel().create({ data });
const buildWhere = (p, excludeId = null) => {
  const where = {};
  if (excludeId) where.pricingRuleId = { not: excludeId };
  if (p.merchantId) where.merchantId = p.merchantId;
  if (p.scope) where.scope = p.scope;
  if (p.countryId) where.countryId = p.countryId;
  if (p.stateId) where.stateId = p.stateId;
  if (p.cityId) where.cityId = p.cityId;
  if (p.serviceTypeId) where.serviceTypeId = p.serviceTypeId;
  if (p.vehicleCategoryId) where.vehicleCategoryId = p.vehicleCategoryId;
  if (p.isActive !== undefined && p.isActive !== "") where.isActive = p.isActive === true || p.isActive === "true";
  if (p.search) {
    where.OR = [
      { pricingKey: { contains: p.search, mode: "insensitive" } },
      { country: { is: { name: { contains: p.search, mode: "insensitive" } } } },
      { country: { is: { code: { contains: p.search, mode: "insensitive" } } } },
      { state: { is: { name: { contains: p.search, mode: "insensitive" } } } },
      { city: { is: { name: { contains: p.search, mode: "insensitive" } } } },
      { serviceType: { is: { name: { contains: p.search, mode: "insensitive" } } } },
      // Commented out to prevent Prisma enum check crash on partial match searches:
      // { serviceType: { is: { code: normalizePricingScope(p.search) } } },
      { vehicleCategory: { is: { name: { contains: p.search, mode: "insensitive" } } } }
    ];
  }
  return where;
};
const duplicateWhere = (p, excludeId = null) => ({
  ...(excludeId ? { pricingRuleId: { not: excludeId } } : {}),
  merchantId: p.merchantId,
  scope: p.scope,
  countryId: p.countryId,
  ...(p.stateId !== undefined ? { stateId: p.stateId } : {}),
  ...(p.cityId !== undefined ? { cityId: p.cityId } : {}),
  serviceTypeId: p.serviceTypeId,
  vehicleCategoryId: p.vehicleCategoryId
});
async function ensureMastersExist({ countryId, stateId, cityId, serviceTypeId, vehicleCategoryId, scope, merchantId = null }) {
  const [country, state, city, serviceType, vehicleCategory] = await Promise.all([
    prisma.countryDirectory.findUnique({ where: { countryId }, select: { countryId: true, name: true, code: true, isActive: true } }),
    stateId ? prisma.state.findUnique({ where: { id: stateId }, select: { id: true, name: true, code: true, countryId: true } }) : Promise.resolve(null),
    cityId ? prisma.city.findUnique({ where: { id: cityId }, select: { id: true, name: true, stateId: true, isActive: true } }) : Promise.resolve(null),
    prisma.serviceTypeMaster.findUnique({ where: { id: serviceTypeId }, select: { id: true, name: true, code: true, isActive: true } }),
    prisma.vehicleCategoryMaster.findUnique({ where: { id: vehicleCategoryId }, select: { id: true, name: true, isActive: true, status: true, merchantId: true } })
  ]);
  if (!country || !country.isActive) return returnFormatter(false, countryDirectoryNotFoundMessage);
  if (!serviceType || !serviceType.isActive) return returnFormatter(false, serviceTypeNotFoundMessage);
  if (!vehicleCategory) return returnFormatter(false, vehicleCategoryNotFoundMessage);

  let activeState = vehicleCategory.isActive;
  let statusState = vehicleCategory.status;

  if (vehicleCategory.merchantId === null && merchantId) {
    const customCategory = await prisma.vehicleCategoryMaster.findFirst({
      where: {
        name: vehicleCategory.name,
        merchantId: merchantId
      },
      select: { isActive: true, status: true }
    });
    if (customCategory) {
      activeState = customCategory.isActive;
      statusState = customCategory.status;
    }
  }

  if (!activeState || statusState !== "ACTIVE") return returnFormatter(false, vehicleCategoryNotFoundMessage);
  if ((scope === "STATE" || scope === "CITY") && !state) return returnFormatter(false, pricingStateIdRequiredMessage);
  if (state && state.countryId !== countryId) return returnFormatter(false, pricingStateIdRequiredMessage);
  if (scope === "CITY") {
    if (!city) return returnFormatter(false, pricingCityIdRequiredMessage);
    if (city.stateId !== stateId) return returnFormatter(false, pricingCityIdRequiredMessage);
  }
  return returnFormatter(true, "", { country, state, city, serviceType, vehicleCategory });
}
async function resolveParentPricing({ merchantId, scope, countryId, stateId, cityId, serviceTypeId, vehicleCategoryId, parentPricingId }) {
  if (scope === "GLOBAL") return returnFormatter(true, "", null);
  if (parentPricingId) {
    const parent = await findById(parentPricingId, merchantId);
    /* Commented out parent pricing validations:
    if (!parent) return returnFormatter(false, pricingParentNotFoundMessage);
    if (parent.countryId !== countryId || parent.serviceTypeId !== serviceTypeId || parent.vehicleCategoryId !== vehicleCategoryId) return returnFormatter(false, pricingParentNotFoundMessage);
    if (scope === "STATE" && parent.scope !== "GLOBAL") return returnFormatter(false, pricingParentNotFoundMessage);
    if (scope === "CITY" && !["GLOBAL", "STATE"].includes(parent.scope)) return returnFormatter(false, pricingParentNotFoundMessage);
    if (scope === "CITY" && parent.scope === "STATE" && parent.stateId !== stateId) return returnFormatter(false, pricingParentNotFoundMessage);
    */
    return returnFormatter(true, "", parent || null);
  }
  const query = scope === "STATE"
    ? { merchantId, scope: "GLOBAL", countryId, serviceTypeId, vehicleCategoryId }
    : { merchantId, scope: "STATE", countryId, stateId, serviceTypeId, vehicleCategoryId };
  let parent = await pricingModel().findFirst({ where: query, include: pricingInclude });
  if (!parent && scope === "CITY") {
    parent = await pricingModel().findFirst({ where: { merchantId, scope: "GLOBAL", countryId, serviceTypeId, vehicleCategoryId }, include: pricingInclude });
  }
  // Commented out parent pricing required check:
  // if (!parent) return returnFormatter(false, pricingParentNotFoundMessage);
  return returnFormatter(true, "", parent || null);
}
function buildPricingPayload({ payload, scope, serviceCode, parentPricing }) {
  const baseConfig = parentPricing?.pricingConfig || {};
  const validation = validatePricingConfigPayload(payload, serviceCode, baseConfig);
  if (!validation.status) return validation;
  const stateId = scope === "GLOBAL" ? null : payload.stateId;
  const cityId = scope === "CITY" ? payload.cityId : null;
  return returnFormatter(true, "", {
    pricingConfig: validation.data,
    pricingKey: buildPricingKey({ scope, countryId: payload.countryId, stateId, cityId, serviceTypeId: payload.serviceTypeId, vehicleCategoryId: payload.vehicleCategoryId }),
    stateId,
    cityId
  });
}
function createHistoryInput({ pricingRuleId, version, changeType, oldSnapshot, newSnapshot, changedBy = null, changeReason = null }) {
  return { pricingRuleId, version, changeType, oldSnapshot, newSnapshot, changedBy, changeReason };
}

async function getPricingCatalogData(countryId = "", stateId = "") {
  const [countries, serviceTypes, vehicleCategories, states, cities] = await Promise.all([
    prisma.countryDirectory.findMany({
      where: { isActive: true },
      select: { countryId: true, name: true, code: true, currencyCode: true, currencySymbol: true },
      orderBy: { name: "asc" }
    }),
    prisma.serviceTypeMaster.findMany({
      where: { isActive: true },
      select: { id: true, name: true, code: true, description: true, sortOrder: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }]
    }),
    prisma.vehicleCategoryMaster.findMany({
      where: { isActive: true, status: "ACTIVE" },
      select: { id: true, name: true, vehicleType: true },
      orderBy: { name: "asc" }
    }),
    countryId ? prisma.state.findMany({
      where: { countryId },
      select: { id: true, name: true, code: true, countryId: true },
      orderBy: { name: "asc" }
    }) : Promise.resolve([]),
    stateId ? prisma.city.findMany({
      where: { stateId },
      select: { id: true, name: true, stateId: true, latitude: true, longitude: true, isActive: true },
      orderBy: { name: "asc" }
    }) : (countryId ? prisma.city.findMany({
      where: { state: { is: { countryId } } },
      select: { id: true, name: true, stateId: true, latitude: true, longitude: true, isActive: true },
      orderBy: { name: "asc" }
    }) : Promise.resolve([]))
  ]);
  return { countries, states, cities, serviceTypes, vehicleCategories, serviceFieldSchema: pricingServiceSchemas, scopes: pricingScopes };
}

async function createPricingCore(body, userId = null, merchantId = null, cloneSource = null) {
  const merchantContextError = requireMerchantContext(merchantId);
  if (merchantContextError) return merchantContextError;

  const resolvedId = await resolveServiceTypeId(body);
  const formattedBody = { ...body, serviceTypeId: resolvedId || body.serviceTypeId };
  const payload = pricingCreateFormatter(formattedBody, userId);
  const scopeValidation = validatePricingScopePayload(payload);
  if (!scopeValidation.status) return scopeValidation;
  const scope = normalizePricingScope(scopeValidation.data);
  const mastersResult = await ensureMastersExist({
    countryId: payload.countryId,
    stateId: scope === "GLOBAL" ? null : payload.stateId,
    cityId: scope === "CITY" ? payload.cityId : null,
    serviceTypeId: payload.serviceTypeId,
    vehicleCategoryId: payload.vehicleCategoryId,
    scope,
    merchantId
  });
  if (!mastersResult.status) return mastersResult;
  const parentResolution = scope === "GLOBAL" ? returnFormatter(true, "", null) : await resolveParentPricing({
    merchantId,
    scope,
    countryId: payload.countryId,
    stateId: payload.stateId,
    cityId: payload.cityId,
    serviceTypeId: payload.serviceTypeId,
    vehicleCategoryId: payload.vehicleCategoryId,
    parentPricingId: payload.parentPricingId || cloneSource
  });
  if (!parentResolution.status) return parentResolution;
  const parentPricing = parentResolution.data;
  const serviceCode = mastersResult.data.serviceType.code;
  const buildResult = buildPricingPayload({ payload, scope, serviceCode, parentPricing });
  if (!buildResult.status) return buildResult;
  const duplicate = await pricingModel().findFirst({
    where: duplicateWhere({ merchantId, scope, countryId: payload.countryId, stateId: buildResult.data.stateId ?? null, cityId: buildResult.data.cityId ?? null, serviceTypeId: payload.serviceTypeId, vehicleCategoryId: payload.vehicleCategoryId })
  });
  if (duplicate) return returnFormatter(false, pricingAlreadyExistsMessage);
  const created = await pricingModel().create({
    data: {
      merchantId,
      pricingKey: buildResult.data.pricingKey,
      scope,
      countryId: payload.countryId,
      ...(scope !== "GLOBAL" ? { stateId: buildResult.data.stateId } : {}),
      ...(scope === "CITY" ? { cityId: buildResult.data.cityId } : {}),
      serviceTypeId: payload.serviceTypeId,
      vehicleCategoryId: payload.vehicleCategoryId,
      parentPricingId: parentPricing?.pricingRuleId || null,
      version: 1,
      pricingConfig: buildResult.data.pricingConfig,
      isActive: payload.isActive,
      createdBy: payload.createdBy,
      updatedBy: payload.updatedBy
    },
    include: pricingInclude
  });
  await saveHistory(createHistoryInput({ pricingRuleId: created.pricingRuleId, version: created.version, changeType: cloneSource ? "CLONE" : "CREATE", oldSnapshot: {}, newSnapshot: fmt(created), changedBy: userId, changeReason: payload.changeReason }));
  await writeMerchantAuditLog(prisma, {
    merchantId,
    performedBy: userId,
    action: cloneSource ? "CLONE_PRICING" : "CREATE_PRICING",
    entityId: created.pricingRuleId,
    oldValue: null,
    newValue: fmt(created)
  });
  return returnFormatter(true, cloneSource ? pricingCloneSuccessMessage : addPricingSuccessMessage, fmt(created));
}

async function updatePricingCore(id, body, userId = null, merchantId = null, changeType = "UPDATE") {
  const merchantContextError = requireMerchantContext(merchantId);
  if (merchantContextError) return merchantContextError;

  const existingPricing = await findById(id, merchantId);
  if (!existingPricing) return returnFormatter(false, pricingNotFoundMessage);
  const resolvedId = await resolveServiceTypeId(body);
  const formattedBody = { ...body, serviceTypeId: resolvedId || body.serviceTypeId };
  const payload = pricingUpdateFormatter(formattedBody, userId);
  if (payload.scope && payload.scope !== existingPricing.scope) return returnFormatter(false, invalidPricingIdMessage);
  const scope = existingPricing.scope;
  const countryId = payload.countryId ?? existingPricing.countryId;
  const stateId = scope === "GLOBAL" ? null : (payload.stateId ?? existingPricing.stateId);
  const cityId = scope === "CITY" ? (payload.cityId ?? existingPricing.cityId) : null;
  const serviceTypeId = payload.serviceTypeId ?? existingPricing.serviceTypeId;
  const vehicleCategoryId = payload.vehicleCategoryId ?? existingPricing.vehicleCategoryId;
  const mastersResult = await ensureMastersExist({ countryId, stateId: scope === "GLOBAL" ? null : stateId, cityId: scope === "CITY" ? cityId : null, serviceTypeId, vehicleCategoryId, scope, merchantId });
  if (!mastersResult.status) return mastersResult;
  const serviceCode = mastersResult.data.serviceType.code;
  let parentPricing = null;
  if (payload.parentPricingId) {
    const parentResolution = await resolveParentPricing({ merchantId, scope, countryId, stateId, cityId, serviceTypeId, vehicleCategoryId, parentPricingId: payload.parentPricingId });
    if (!parentResolution.status) return parentResolution;
    parentPricing = parentResolution.data;
  } else if (scope !== "GLOBAL") {
    const parentResolution = await resolveParentPricing({ merchantId, scope, countryId, stateId, cityId, serviceTypeId, vehicleCategoryId });
    if (!parentResolution.status) return parentResolution;
    parentPricing = parentResolution.data;
  }
  const buildResult = buildPricingPayload({
    payload: { ...payload, countryId, stateId, cityId, serviceTypeId, vehicleCategoryId },
    scope,
    serviceCode,
    parentPricing: parentPricing || { pricingConfig: existingPricing.pricingConfig }
  });
  if (!buildResult.status) return buildResult;
  const duplicate = await pricingModel().findFirst({ where: duplicateWhere({ merchantId, scope, countryId, stateId, cityId, serviceTypeId, vehicleCategoryId }, id) });
  if (duplicate) return returnFormatter(false, pricingAlreadyExistsMessage);
  const oldSnapshot = fmt(existingPricing);
  const updated = await pricingModel().update({
    where: { pricingRuleId: id },
    data: {
      pricingKey: buildResult.data.pricingKey,
      scope,
      countryId,
      stateId: buildResult.data.stateId,
      cityId: buildResult.data.cityId,
      serviceTypeId,
      vehicleCategoryId,
      parentPricingId: parentPricing?.pricingRuleId ?? existingPricing.parentPricingId,
      version: existingPricing.version + 1,
      pricingConfig: buildResult.data.pricingConfig,
      ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
      updatedBy: userId
    },
    include: pricingInclude
  });
  await saveHistory(createHistoryInput({ pricingRuleId: updated.pricingRuleId, version: updated.version, changeType, oldSnapshot, newSnapshot: fmt(updated), changedBy: userId, changeReason: payload.changeReason }));
  await writeMerchantAuditLog(prisma, {
    merchantId,
    performedBy: userId,
    action: changeType === "RESTORE" ? "RESTORE_PRICING" : "UPDATE_PRICING",
    entityId: updated.pricingRuleId,
    oldValue: oldSnapshot,
    newValue: fmt(updated)
  });
  return returnFormatter(true, pricingUpdateSuccessMessage, fmt(updated));
}

async function changePricingStatusCore(id, body, userId = null, merchantId = null) {
  const merchantContextError = requireMerchantContext(merchantId);
  if (merchantContextError) return merchantContextError;

  const existingPricing = await findById(id, merchantId);
  if (!existingPricing) return returnFormatter(false, pricingNotFoundMessage);
  const payload = pricingStatusFormatter(body, userId);
  if (payload.isActive === undefined || typeof payload.isActive !== "boolean") return returnFormatter(false, invalidStatusMessage);
  const updated = await pricingModel().update({
    where: { pricingRuleId: id },
    data: { isActive: payload.isActive, updatedBy: userId },
    include: pricingInclude
  });
  await saveHistory(createHistoryInput({ pricingRuleId: updated.pricingRuleId, version: updated.version + 1, changeType: "STATUS_CHANGE", oldSnapshot: fmt(existingPricing), newSnapshot: fmt(updated), changedBy: userId, changeReason: payload.changeReason }));
  await writeMerchantAuditLog(prisma, {
    merchantId,
    performedBy: userId,
    action: "UPDATE_PRICING_STATUS",
    entityId: updated.pricingRuleId,
    oldValue: fmt(existingPricing),
    newValue: fmt(updated)
  });
  return returnFormatter(true, pricingStatusUpdateSuccessMessage, fmt(updated));
}

async function deletePricingCore(id, userId = null, merchantId = null) {
  const merchantContextError = requireMerchantContext(merchantId);
  if (merchantContextError) return merchantContextError;

  const existingPricing = await findById(id, merchantId);
  if (!existingPricing) return returnFormatter(false, pricingNotFoundMessage);
  await pricingModel().delete({ where: { pricingRuleId: id } });
  await writeMerchantAuditLog(prisma, {
    merchantId,
    performedBy: userId,
    action: "DELETE_PRICING",
    entityId: id,
    oldValue: existingPricing,
    newValue: null
  });
  return returnFormatter(true, pricingDeleteSuccessMessage, {});
}

async function getParentOrExistingPricing(payload, merchantId = null) {
  const merchantContextError = requireMerchantContext(merchantId);
  if (merchantContextError) return merchantContextError;

  if (payload.pricingRuleId) {
    const current = await findById(payload.pricingRuleId, merchantId);
    if (!current) return returnFormatter(false, pricingNotFoundMessage);
    return returnFormatter(true, "", current);
  }
  const scopeValidation = validatePricingScopePayload(payload);
  if (!scopeValidation.status) return scopeValidation;
  const scope = normalizePricingScope(scopeValidation.data);
  if (payload.parentPricingId) {
    const parent = await findById(payload.parentPricingId, merchantId);
    if (!parent) return returnFormatter(false, pricingParentNotFoundMessage);
    return returnFormatter(true, "", parent);
  }
  if (scope === "GLOBAL") {
    return returnFormatter(true, "", await pricingModel().findFirst({ where: { merchantId, scope: "GLOBAL", countryId: payload.countryId, serviceTypeId: payload.serviceTypeId, vehicleCategoryId: payload.vehicleCategoryId }, include: pricingInclude }));
  }
  if (scope === "STATE") {
    const current = await pricingModel().findFirst({ where: { merchantId, scope: "STATE", countryId: payload.countryId, stateId: payload.stateId, serviceTypeId: payload.serviceTypeId, vehicleCategoryId: payload.vehicleCategoryId }, include: pricingInclude });
    if (current) return returnFormatter(true, "", current);
    return returnFormatter(true, "", await pricingModel().findFirst({ where: { merchantId, scope: "GLOBAL", countryId: payload.countryId, serviceTypeId: payload.serviceTypeId, vehicleCategoryId: payload.vehicleCategoryId }, include: pricingInclude }));
  }
  const cityCurrent = await pricingModel().findFirst({ where: { merchantId, scope: "CITY", countryId: payload.countryId, stateId: payload.stateId, cityId: payload.cityId, serviceTypeId: payload.serviceTypeId, vehicleCategoryId: payload.vehicleCategoryId }, include: pricingInclude });
  if (cityCurrent) return returnFormatter(true, "", cityCurrent);
  const stateParent = await pricingModel().findFirst({ where: { merchantId, scope: "STATE", countryId: payload.countryId, stateId: payload.stateId, serviceTypeId: payload.serviceTypeId, vehicleCategoryId: payload.vehicleCategoryId }, include: pricingInclude });
  if (stateParent) return returnFormatter(true, "", stateParent);
  return returnFormatter(true, "", await pricingModel().findFirst({ where: { merchantId, scope: "GLOBAL", countryId: payload.countryId, serviceTypeId: payload.serviceTypeId, vehicleCategoryId: payload.vehicleCategoryId }, include: pricingInclude }));
}

export {
  fmt as formatPricingRecord,
  hist as formatPricingHistoryRecord,
  getPricingCatalogData,
  createPricingCore,
  updatePricingCore,
  changePricingStatusCore,
  deletePricingCore,
  getParentOrExistingPricing,
  findById,
  historyInclude
};

export async function getPricingCatalogHelper(query) {
  const payload = pricingCatalogFormatter(query);
  const data = await getPricingCatalogData(payload.countryId, payload.stateId);
  return returnFormatter(true, pricingCatalogSuccessMessage, data);
}

export async function createPricingHelper(body, userId = null, merchantId = null) {
  return createPricingCore(body, userId, merchantId);
}

export async function getAllPricingHelper(query, merchantId = null) {
  const merchantContextError = requireMerchantContext(merchantId);
  if (merchantContextError) return merchantContextError;

  const resolvedId = await resolveServiceTypeId(query);
  const formattedQuery = { ...query, serviceTypeId: resolvedId || query.serviceTypeId };
  const payload = pricingListFormatter(formattedQuery);
  const skip = (payload.page - 1) * payload.limit;
  const where = buildWhere({ ...payload, merchantId });
  const [items, total] = await Promise.all([
    pricingModel().findMany({ where, skip, take: payload.limit, include: pricingInclude, orderBy: [{ createdAt: "desc" }, { updatedAt: "desc" }] }),
    pricingModel().count({ where })
  ]);
  return returnFormatter(true, pricingListSuccessMessage, {
    items: items.map(fmt),
    pagination: { page: payload.page, limit: payload.limit, total, totalPages: Math.ceil(total / payload.limit) }
  });
}

export async function getPricingDetailsHelper(id, merchantId = null) {
  const merchantContextError = requireMerchantContext(merchantId);
  if (merchantContextError) return merchantContextError;

  const pricing = await findById(id, merchantId);
  if (!pricing) return returnFormatter(false, pricingNotFoundMessage);
  return returnFormatter(true, pricingDetailSuccessMessage, fmt(pricing));
}

export async function updatePricingHelper(id, body, userId = null, merchantId = null) {
  return updatePricingCore(id, body, userId, merchantId);
}

export async function changePricingStatusHelper(id, body, userId = null, merchantId = null) {
  return changePricingStatusCore(id, body, userId, merchantId);
}

export async function deletePricingHelper(id, userId = null, merchantId = null) {
  return deletePricingCore(id, userId, merchantId);
}


export async function getPricingTemplateHelper(query, merchantId = null) {
  const merchantContextError = requireMerchantContext(merchantId);
  if (merchantContextError) return merchantContextError;

  const resolvedId = await resolveServiceTypeId(query);
  const formattedQuery = { ...query, serviceTypeId: resolvedId || query.serviceTypeId };
  const payload = pricingTemplateFormatter(formattedQuery);
  const parentOrExisting = await getParentOrExistingPricing(payload, merchantId);
  if (!parentOrExisting.status) return parentOrExisting;
  const scopeValidation = validatePricingScopePayload(payload);
  if (!scopeValidation.status) return scopeValidation;
  const scope = normalizePricingScope(scopeValidation.data);
  const currentPricing = payload.pricingRuleId ? parentOrExisting.data : null;
  const parentPricing = payload.pricingRuleId ? null : (await getParentOrExistingPricing({
    ...payload,
    scope,
    pricingRuleId: "",
    parentPricingId: payload.parentPricingId || ""
  }, merchantId)).data;
  const serviceCode = currentPricing?.serviceType?.code || parentPricing?.serviceType?.code || "";
  return returnFormatter(true, pricingDetailSuccessMessage, {
    scope: scope === "GLOBAL" ? "COUNTRY" : scope,
    pricingRule: currentPricing ? fmt(currentPricing) : null,
    parentPricing: parentPricing ? fmt(parentPricing) : null,
    pricingConfig: parentPricing?.pricingConfig || currentPricing?.pricingConfig || null,
    serviceFieldSchema: getPricingServiceSchema(serviceCode) || null,
    scopes: pricingScopes
  });
}

export async function getPricingHistoryHelper(pricingRuleId, query, merchantId = null) {
  const merchantContextError = requireMerchantContext(merchantId);
  if (merchantContextError) return merchantContextError;

  if (!pricingRuleId) return returnFormatter(false, invalidPricingIdMessage);
  const pricing = await findById(pricingRuleId, merchantId);
  if (!pricing) return returnFormatter(false, pricingNotFoundMessage);

  const payload = pricingHistoryFormatter(query);
  const skip = (payload.page - 1) * payload.limit;
  const [items, total] = await Promise.all([
    historyModel().findMany({ where: { pricingRuleId }, skip, take: payload.limit, include: historyInclude, orderBy: { createdAt: "desc" } }),
    historyModel().count({ where: { pricingRuleId } })
  ]);
  return returnFormatter(true, pricingHistorySuccessMessage, {
    items: items.map(hist),
    pagination: { page: payload.page, limit: payload.limit, total, totalPages: Math.ceil(total / payload.limit) }
  });
}

export async function getPricingHistoryDetailsHelper(historyId, merchantId = null) {
  const merchantContextError = requireMerchantContext(merchantId);
  if (merchantContextError) return merchantContextError;

  const history = await historyModel().findFirst({
    where: {
      pricingRuleHistoryId: historyId,
      pricingRule: {
        is: {
          merchantId,
        },
      },
    },
    include: historyInclude,
  });
  if (!history) return returnFormatter(false, pricingHistoryNotFoundMessage);
  return returnFormatter(true, pricingHistoryDetailSuccessMessage, hist(history));
}

export async function restorePricingHelper(historyId, userId = null, merchantId = null) {
  const merchantContextError = requireMerchantContext(merchantId);
  if (merchantContextError) return merchantContextError;

  const history = await historyModel().findFirst({
    where: {
      pricingRuleHistoryId: historyId,
      pricingRule: {
        is: {
          merchantId,
        },
      },
    },
    include: historyInclude,
  });
  if (!history) return returnFormatter(false, pricingHistoryNotFoundMessage);
  const currentPricing = await findById(history.pricingRuleId, merchantId);
  if (!currentPricing) return returnFormatter(false, pricingNotFoundMessage);
  const restoreSnapshot = history.oldSnapshot && Object.keys(history.oldSnapshot || {}).length ? history.oldSnapshot : history.newSnapshot;
  const restoreScope = normalizePricingScope(restoreSnapshot.scope || currentPricing.scope);
  const restoreCountryId = restoreSnapshot.countryId || currentPricing.countryId;
  const restoreStateId = restoreScope === "GLOBAL" ? null : (restoreSnapshot.stateId ?? currentPricing.stateId);
  const restoreCityId = restoreScope === "CITY" ? (restoreSnapshot.cityId ?? currentPricing.cityId) : null;
  const restoreServiceTypeId = restoreSnapshot.serviceTypeId || currentPricing.serviceTypeId;
  const restoreVehicleCategoryId = restoreSnapshot.vehicleCategoryId || currentPricing.vehicleCategoryId;
  const mastersResult = await ensureMastersExist({ countryId: restoreCountryId, stateId: restoreScope === "GLOBAL" ? null : restoreStateId, cityId: restoreScope === "CITY" ? restoreCityId : null, serviceTypeId: restoreServiceTypeId, vehicleCategoryId: restoreVehicleCategoryId, scope: restoreScope, merchantId });
  if (!mastersResult.status) return mastersResult;
  const serviceCode = mastersResult.data.serviceType.code;
  let parentPricing = null;
  if (restoreScope !== "GLOBAL") {
    const parentResolution = await resolveParentPricing({ merchantId, scope: restoreScope, countryId: restoreCountryId, stateId: restoreStateId, cityId: restoreCityId, serviceTypeId: restoreServiceTypeId, vehicleCategoryId: restoreVehicleCategoryId, parentPricingId: restoreSnapshot.parentPricingId || currentPricing.parentPricingId });
    if (!parentResolution.status) return parentResolution;
    parentPricing = parentResolution.data;
  }
  const buildResult = buildPricingPayload({
    payload: {
      countryId: restoreCountryId,
      stateId: restoreStateId,
      cityId: restoreCityId,
      serviceTypeId: restoreServiceTypeId,
      vehicleCategoryId: restoreVehicleCategoryId,
      pricingInput: restoreSnapshot.pricingConfig || currentPricing.pricingConfig
    },
    scope: restoreScope,
    serviceCode,
    parentPricing: parentPricing || { pricingConfig: restoreSnapshot.pricingConfig || currentPricing.pricingConfig }
  });
  if (!buildResult.status) return buildResult;
  const updated = await pricingModel().update({
    where: { pricingRuleId: currentPricing.pricingRuleId },
    data: {
      pricingKey: buildPricingKey({ scope: restoreScope, countryId: restoreCountryId, stateId: restoreStateId, cityId: restoreCityId, serviceTypeId: restoreServiceTypeId, vehicleCategoryId: restoreVehicleCategoryId }),
      scope: restoreScope,
      countryId: restoreCountryId,
      stateId: buildResult.data.stateId,
      cityId: buildResult.data.cityId,
      serviceTypeId: restoreServiceTypeId,
      vehicleCategoryId: restoreVehicleCategoryId,
      parentPricingId: parentPricing?.pricingRuleId ?? currentPricing.parentPricingId,
      version: currentPricing.version + 1,
      pricingConfig: buildResult.data.pricingConfig,
      isActive: restoreSnapshot.isActive ?? currentPricing.isActive,
      updatedBy: userId
    },
    include: pricingInclude
  });
  await saveHistory(createHistoryInput({ pricingRuleId: updated.pricingRuleId, version: updated.version, changeType: "RESTORE", oldSnapshot: fmt(currentPricing), newSnapshot: fmt(updated), changedBy: userId, changeReason: `restored from history ${historyId}` }));
  await writeMerchantAuditLog(prisma, {
    merchantId,
    performedBy: userId,
    action: "RESTORE_PRICING",
    entityId: updated.pricingRuleId,
    oldValue: fmt(currentPricing),
    newValue: fmt(updated)
  });
  return returnFormatter(true, pricingRestoreSuccessMessage, fmt(updated));
}

export async function getRentalPackagesHelper(query = {}, merchantId = null) {
  try {
    const { vehicleCategoryId, stateId, cityId, search } = query;

    // 1. Fetch all vehicle categories for the merchant to check which ones are active
    const categories = await prisma.vehicleCategoryMaster.findMany({
      where: {
        status: "ACTIVE",
        OR: [
          { merchantId: null },
          { merchantId },
        ],
      }
    });

    // De-duplicate by name (merchant-specific category overrides global)
    const uniqueMap = new Map();
    for (const cat of categories) {
      const existing = uniqueMap.get(cat.name.toLowerCase());
      if (!existing || cat.merchantId === merchantId) {
        uniqueMap.set(cat.name.toLowerCase(), cat);
      }
    }

    // Filter active categories
    const activeCategoryMasterIds = Array.from(uniqueMap.values())
      .filter(cat => cat.isActive === true)
      .map(cat => cat.id);

    // 2. Fetch all active RENTAL pricing rules matching the active categories
    const pricingRules = await prisma.pricingRule.findMany({
      where: {
        merchantId,
        isActive: true,
        serviceType: { code: "RENTAL" },
        vehicleCategoryId: { in: activeCategoryMasterIds },
        ...(vehicleCategoryId ? { vehicleCategoryId } : {}),
        ...(stateId ? { stateId } : {}),
        ...(cityId ? { cityId } : {}),
      },
      include: {
        vehicleCategory: true,
        city: true,
        state: true,
      },
    });

    // 3. Map and format rules into package objects
    const packages = pricingRules.map(rule => {
      const config = rule.pricingConfig || {};
      return {
        pricingRuleId: rule.pricingRuleId,
        packageName: config.packageName || `${config.fixedHours || 0} hr / ${config.fixedKm || 0} km package`,
        packageFare: Number(config.packageFare || 0),
        fixedKm: Number(config.fixedKm || 0),
        fixedHours: Number(config.fixedHours || 0),
        rateAfterFixedKm: Number(config.rateAfterFixedKm || 0),
        rateAfterFixedTime: Number(config.rateAfterFixedTime || 0),
        vehicleCategory: rule.vehicleCategory ? {
          id: rule.vehicleCategory.id,
          name: rule.vehicleCategory.name,
        } : null,
        cityId: rule.cityId,
        stateId: rule.stateId,
        cityName: rule.city?.name || null,
        stateName: rule.state?.name || null,
      };
    });

    // 4. Apply search filter in-memory if provided
    let filteredPackages = packages;
    if (search) {
      const queryStr = String(search).toLowerCase().trim();
      filteredPackages = packages.filter(p => {
        return (
          (p.packageName && p.packageName.toLowerCase().includes(queryStr)) ||
          (p.vehicleCategory?.name && p.vehicleCategory.name.toLowerCase().includes(queryStr)) ||
          (p.cityName && p.cityName.toLowerCase().includes(queryStr)) ||
          (p.stateName && p.stateName.toLowerCase().includes(queryStr)) ||
          String(p.fixedHours).includes(queryStr) ||
          String(p.fixedKm).includes(queryStr)
        );
      });
    }

    return returnFormatter(true, "Rental packages retrieved successfully", filteredPackages);
  } catch (error) {
    console.error("getRentalPackagesHelper error:", error);
    return returnFormatter(false, "Failed to retrieve rental packages", error);
  }
}

