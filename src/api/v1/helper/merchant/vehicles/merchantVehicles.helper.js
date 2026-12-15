import crypto from "crypto";
import { z } from "zod";
import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { formatMerchantDocumentItem, formatMerchantDocumentRule } from "../../../formatters/merchant/document/merchantDocument.formatter.js";
import { writeMerchantAuditLog } from "../audit/merchantAudit.helper.js";
import {
    getActiveMerchantDocumentRules,
    validateMerchantDocumentPayloadAgainstRule,
} from "../../common/document/merchantDocumentRules.helper.js";
import {
    merchantVehicleMessages,
} from "../../../constants/merchantVehicleMessage.constant.js";
import {
    isValidVehicleType,
    isValidFuelType,
    isValidRegistrationType,
} from "../../../formatters/admin/vehicle/vehicleCategory.formatter.js";

const vehicleIdSchema = z.string().min(1, merchantVehicleMessages.invalidId);
const categoryIdSchema = z.string().min(1, merchantVehicleMessages.invalidCategoryId);

const vehicleDocumentSchema = z.object({
    documentConfigId: z.string().min(1, merchantVehicleMessages.invalidDocumentPayload),
    documentNumber: z.string().optional().nullable(),
    frontImageUrl: z.string().optional().nullable(),
    backImageUrl: z.string().optional().nullable(),
    expiryDate: z.union([z.string(), z.date()]).optional().nullable(),
});

const createVehicleSchema = z.object({
    rcNo: z.string().optional().nullable(),
    vehiclePlateNo: z.string().min(1, merchantVehicleMessages.plateRequired),
    vehicleFrontPic: z.string().optional().nullable(),
    vehicleBackPic: z.string().optional().nullable(),
    vehicleLeftPic: z.string().optional().nullable(),
    vehicleRightPic: z.string().optional().nullable(),
    vehicleRegistrationDate: z.union([z.string(), z.date()]).optional().nullable(),

    vehicleCategoryId: z.string().min(1, merchantVehicleMessages.categoryRequired),
    driverId: z.string().optional().nullable(),
    documents: z.array(vehicleDocumentSchema).optional().nullable(),
    merchantDocuments: z.array(vehicleDocumentSchema).optional().nullable(),
    fuelType: z.string().optional().nullable(),
    registrationType: z.string().optional().nullable(),
    isMerchantOwned: z.boolean().optional(),
    vehicleModel: z.string().optional().nullable(),
    isActive: z.boolean().optional(),
});

const updateVehicleSchema = createVehicleSchema.partial();

const toDate = (value) => (value instanceof Date ? value : new Date(value));

const toSafeDate = (value) => {
    const date = toDate(value);
    return Number.isNaN(date.getTime()) ? null : date;
};

const normalizeCategoryStatus = (category) =>
    String(category?.status || "").toUpperCase() === "ACTIVE" && Boolean(category?.isActive);

const vehicleTypeToSuperTypeMap = {
    TWO_WHEELER: "BIKE",
    THREE_WHEELER: "AUTO",
    FOUR_WHEELER: "CAR",
};

const getVehicleCategoryOrFail = async (vehicleCategoryId, merchantId) => {
    const vehicleCategory = await prisma.vehicleCategoryMaster.findUnique({
        where: { id: vehicleCategoryId },
    });

    if (!vehicleCategory || (vehicleCategory.merchantId && vehicleCategory.merchantId !== merchantId)) {
        return returnFormatter(false, merchantVehicleMessages.categoryNotFound, null);
    }

    if (!normalizeCategoryStatus(vehicleCategory)) {
        return returnFormatter(false, merchantVehicleMessages.categoryInactive, null);
    }

    return returnFormatter(true, null, vehicleCategory);
};

const getVehicleCreateRules = async (merchantId, vehicleCategoryId) => {
    return getActiveMerchantDocumentRules(merchantId, "VEHICLE", prisma, {
        vehicleCategoryId,
    });
};

const normalizeVehicleDocumentPayload = (document = {}) => ({
    documentConfigId: String(document.documentConfigId || document.ruleItemId || document.id || "").trim(),
    documentNumber:
        document.documentNumber === undefined || document.documentNumber === null || document.documentNumber === ""
            ? null
            : String(document.documentNumber).trim(),
    frontImageUrl: document.frontImageUrl || null,
    backImageUrl: document.backImageUrl || null,
    expiryDate: toSafeDate(document.expiryDate),
});

const normalizeVehicleDocumentPayloads = (documents = []) =>
    (Array.isArray(documents) ? documents : []).map((document) => normalizeVehicleDocumentPayload(document));

const getVehicleDocumentInclude = {
    ruleItem: {
        include: {
            rule: true,
        },
    },
};

const formatCreatedVehicleDocument = (document) =>
    formatMerchantDocumentItem({
        config: {
            documentConfigId: document.ruleItemId,
            ruleItemId: document.ruleItemId,
            name: document.ruleItem?.title || document.ruleItem?.name || "",
            key: document.ruleItem?.documentKey || "",
            targetType: document.ruleItem?.rule?.targetType || "VEHICLE",
            isRequired: document.ruleItem?.isRequired ?? true,
            documentNumberRequired: document.ruleItem?.documentNumberRequired ?? false,
            frontImageRequired: document.ruleItem?.frontImageRequired ?? true,
            backImageRequired: document.ruleItem?.backImageRequired ?? false,
            expiryRequired: document.ruleItem?.expiryRequired ?? false,
            expiryAlertBeforeDays: null,
            isEditableByEntity: document.ruleItem?.isEditable ?? true,
            verificationType: "MANUAL",
            sortOrder: document.ruleItem?.sortOrder ?? null,
        },
        document,
        canEdit: true,
        canResubmit: false,
    });

const buildVehicleDocumentRuleState = (rules = []) => {
    const ruleItemMap = new Map();
    const requiredRuleItems = new Set();

    rules.forEach((rule) => {
        (rule.items || []).forEach((item) => {
            const itemData = {
                ...item,
                ruleId: rule.ruleId,
                targetType: rule.targetType,
            };
            ruleItemMap.set(item.ruleItemId, itemData);
            ruleItemMap.set(rule.ruleId, itemData);

            if (item.isRequired) {
                requiredRuleItems.add(item.ruleItemId);
            }
        });
    });

    return { ruleItemMap, requiredRuleItems: Array.from(requiredRuleItems) };
};

const validateVehicleDocumentsForCreate = (documents, rules, isMerchantOwned = false) => {
    const normalizedDocuments = normalizeVehicleDocumentPayloads(documents);

    if (!normalizedDocuments.length) {
        const hasRequiredDocuments = rules.some((rule) => (rule.items || []).some((item) => item.isRequired));

        if (hasRequiredDocuments && !isMerchantOwned) {
            return returnFormatter(false, merchantVehicleMessages.documentsRequired, null);
        }

        return returnFormatter(true, null, {
            documents: [],
            documentRows: [],
        });
    }

    if (!rules.length) {
        return returnFormatter(false, merchantVehicleMessages.documentsRequired, null);
    }

    const { ruleItemMap, requiredRuleItems } = buildVehicleDocumentRuleState(rules);
    const submittedRuleItems = new Set();
    const documentRows = [];

    for (const document of normalizedDocuments) {
        if (!document.documentConfigId) {
            return returnFormatter(false, merchantVehicleMessages.invalidDocumentPayload, null);
        }

        const config = ruleItemMap.get(document.documentConfigId);
        if (!config) {
            return returnFormatter(false, merchantVehicleMessages.documentRuleMismatch, null);
        }

        if (submittedRuleItems.has(config.ruleItemId) || submittedRuleItems.has(config.ruleId)) {
            return returnFormatter(false, merchantVehicleMessages.documentRuleMismatch, null);
        }

        const validation = validateMerchantDocumentPayloadAgainstRule(config, document);
        if (!validation.status) {
            return validation;
        }

        submittedRuleItems.add(config.ruleItemId);
        submittedRuleItems.add(config.ruleId);
        documentRows.push({
            merchantId: null,
            vehicleId: null,
            ruleId: config.ruleId,
            ruleItemId: config.ruleItemId,
            documentNumber: document.documentNumber,
            frontImageUrl: document.frontImageUrl,
            backImageUrl: document.backImageUrl,
            expiryDate: document.expiryDate,
            status: "APPROVED",
        });
    }

    const missingRequired = requiredRuleItems.filter((ruleItemId) => !submittedRuleItems.has(ruleItemId));
    if (missingRequired.length && !isMerchantOwned) {
        return returnFormatter(false, merchantVehicleMessages.missingRequiredDocuments, missingRequired);
    }

    return returnFormatter(true, null, {
        documents: normalizedDocuments,
        documentRows,
    });
};

const resolveAdminUserId = (adminUser) =>
    (typeof adminUser === "string" ? adminUser : adminUser?.uid || adminUser?.id || null);

const resolveActorId = (user) => resolveAdminUserId(user);

const resolveMasterCategoryId = async (tx, categoryId, categoryName) => {
    if (!categoryId) return null;
    const masterCat = await tx.vehicleCategoryMaster.findUnique({
        where: { id: categoryId },
        select: { id: true },
    }).catch(() => null);
    if (masterCat) return masterCat.id;

    if (categoryName) {
        const matched = await tx.vehicleCategoryMaster.findFirst({
            where: { name: { equals: categoryName, mode: "insensitive" } },
            select: { id: true },
        }).catch(() => null);
        if (matched) return matched.id;
    }
    return null;
};

const getVehicleInclude = {

    vehicleCategory: {
        select: {
            id: true,
            name: true,
            superType: true,
        },
    },
    driverProfile: {
        select: {
            driverId: true,
            firstName: true,
            lastName: true,
            profilePic: true,
            status: true,
            user: {
                select: {
                    uid: true,
                    displayId: true,
                    fullName: true,
                    merchantId: true,
                },
            },
        },
    },
    merchant: {
        select: {
            merchantId: true,
            code: true,
            name: true,
        },
    },
    merchantDocuments: {
        include: getVehicleDocumentInclude,
        orderBy: {
            createdAt: "asc",
        },
    },
};

const buildVehicleWhere = ({ merchantId, search, status }) => {
    const where = {
        ...(merchantId ? { merchantId } : {}),
    };

    if (status === "BLOCKED" || status === "INACTIVE") {
        where.isActive = false;
    } else if (status === "ACTIVE") {
        where.isActive = true;
    }

    if (search) {
        const searchUpper = search.toUpperCase();
        const validFuelTypes = ["PETROL", "DIESEL", "CNG", "ELECTRIC", "HYBRID"];
        const validRegistrationTypes = ["COMMERCIAL", "PRIVATE"];

        where.OR = [
            { rcNo: { contains: search, mode: "insensitive" } },
            { vehiclePlateNo: { contains: search, mode: "insensitive" } },
            { vehicleModel: { contains: search, mode: "insensitive" } },
            { vehicleCategory: { is: { name: { contains: search, mode: "insensitive" } } } },
            { driverProfile: { is: { firstName: { contains: search, mode: "insensitive" } } } },
            { driverProfile: { is: { lastName: { contains: search, mode: "insensitive" } } } },
            { driverProfile: { is: { user: { is: { fullName: { contains: search, mode: "insensitive" } } } } } },
            { driverProfile: { is: { user: { is: { displayId: { contains: search, mode: "insensitive" } } } } } },
            { driverProfile: { is: { user: { is: { phoneNo: { contains: search, mode: "insensitive" } } } } } },
            ...(validFuelTypes.includes(searchUpper) ? [{ fuelType: { equals: searchUpper } }] : []),
            ...(validRegistrationTypes.includes(searchUpper) ? [{ registrationType: { equals: searchUpper } }] : []),
        ];
    }

    return where;
};

const ensureVehicleExists = async (vehicleId, merchantId) => {
    const vehicle = await prisma.vehicle.findFirst({
        where: {
            vehicleId,
            ...(merchantId ? { merchantId } : {}),
        },
        include: getVehicleInclude,
    });

    if (!vehicle) {
        return returnFormatter(false, merchantVehicleMessages.notFound, null);
    }

    return returnFormatter(true, null, vehicle);
};

const ensureDriverBelongsToMerchant = async (driverId, merchantId) => {
    const driver = await prisma.driverProfile.findFirst({
        where: {
            driverId,
            user: {
                is: {
                    merchantId,
                },
            },
        },
        select: {
            driverId: true,
            vehicleId: true,
            user: {
                select: {
                    merchantId: true,
                },
            },
        },
    });

    if (!driver) {
        return returnFormatter(false, merchantVehicleMessages.sameMerchantRequired, null);
    }

    return returnFormatter(true, null, driver);
};

const createAuditLog = async (tx, adminUser, action, entityId, oldValue, newValue) => {
    const performedBy = typeof adminUser === 'string' ? adminUser : adminUser?.uid || null;
    const merchantId = typeof adminUser === 'string' ? adminUser : adminUser?.merchantId || null;

    await writeMerchantAuditLog(tx, {
        merchantId,
        action,
        entityId,
        oldValue,
        newValue,
        performedBy,
    });
};

const formatVehicleCategory = (category) => ({
    id: category.id,
    name: category.name,
    vehicleType: category.vehicleType,
    seatingCapacity: category.seatingCapacity ?? null,
    vehicleImage: category.vehicleImage ?? null,
    vehicleIcon: category.vehicleIcon ?? null,
    vehicleModel: category.vehicleModel ?? null,
    vehiclesIncluded: category.vehiclesIncluded ?? null,
    status: category.status,
    isActive: category.isActive,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
});

export const getMerchantVehicleCategoriesHelper = async (query = {}, merchantId) => {
    try {
        const page = Math.max(Number(query?.page || 1), 1);
        const limit = Math.max(Number(query?.limit || 50), 1);
        const search = String(query?.search || "").trim();
        const vehicleType = String(query?.vehicleType || "").trim().toUpperCase();

        const where = {
            status: "ACTIVE",
            ...(vehicleType ? { vehicleType } : {}),
        };

        if (search) {
            where.name = {
                contains: search,
                mode: "insensitive",
            };
        }

        const allItems = await prisma.vehicleCategoryMaster.findMany({
            where,
            orderBy: { name: "asc" },
        });

        const globalCategoriesMap = new Map();
        for (const item of allItems) {
            if (item.merchantId === null) {
                globalCategoriesMap.set(item.name.toLowerCase(), item);
            }
        }

        const uniqueItemsMap = new Map();
        for (const item of allItems) {
            const existing = uniqueItemsMap.get(item.name.toLowerCase());
            // Prioritize the merchant's own clone. If not, fallback to global or another merchant's category
            if (!existing || item.merchantId === merchantId || (item.merchantId === null && existing.merchantId !== merchantId)) {
                // If it doesn't belong to this merchant, it's considered INACTIVE for them until cloned
                if (item.merchantId !== merchantId) {
                    item.isActive = false;
                } else {
                    // If merchant clone has no vehiclesIncluded or images, inherit from global template
                    const globalCat = globalCategoriesMap.get(item.name.toLowerCase());
                    if (globalCat) {
                        if (!item.vehiclesIncluded && globalCat.vehiclesIncluded) {
                            item.vehiclesIncluded = globalCat.vehiclesIncluded;
                        }
                        if (!item.vehicleImage && globalCat.vehicleImage) {
                            item.vehicleImage = globalCat.vehicleImage;
                        }
                        if (!item.vehicleIcon && globalCat.vehicleIcon) {
                            item.vehicleIcon = globalCat.vehicleIcon;
                        }
                        if (!item.vehicleModel && globalCat.vehicleModel) {
                            item.vehicleModel = globalCat.vehicleModel;
                        }
                    }
                }
                uniqueItemsMap.set(item.name.toLowerCase(), item);
            }
        }

        let filteredItems = Array.from(uniqueItemsMap.values());

        // Hardcode showAll to true by default so merchants can see all categories to activate them
        const showAll = query?.showAll === "false" ? false : true;
        
        if (!showAll) {
            filteredItems = filteredItems.filter(item => item.isActive === true);
        } else if (query?.isActive !== undefined) {
            const activeFilter = query.isActive === "true" || query.isActive === true;
            filteredItems = filteredItems.filter(item => item.isActive === activeFilter);
        }

        const total = filteredItems.length;
        const items = filteredItems.slice((page - 1) * limit, page * limit);

        return returnFormatter(true, merchantVehicleMessages.categoryListSuccess, {
            items: items.map(formatVehicleCategory),
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit) || 1,
            },
            merchantId,
        });
    } catch (error) {
        console.error("getMerchantVehicleCategoriesHelper error :", error);
        return returnFormatter(false, "Failed to fetch merchant vehicle categories", error);
    }
};

export const getMerchantVehicleCategoryRulesHelper = async (vehicleCategoryId, merchantId) => {
    try {
        const parsedId = categoryIdSchema.safeParse(vehicleCategoryId);
        if (!parsedId.success) {
            return returnFormatter(false, merchantVehicleMessages.invalidCategoryId, parsedId.error.issues);
        }

        const categoryResult = await getVehicleCategoryOrFail(vehicleCategoryId, merchantId);
        if (!categoryResult.status) return categoryResult;

        const rules = await getVehicleCreateRules(merchantId, vehicleCategoryId);

        return returnFormatter(true, merchantVehicleMessages.categoryDetailSuccess, {
            category: formatVehicleCategory(categoryResult.data),
            rules: rules.map(formatMerchantDocumentRule),
            ruleCount: rules.length,
        });
    } catch (error) {
        console.error("getMerchantVehicleCategoryRulesHelper error :", error);
        return returnFormatter(false, "Failed to fetch merchant vehicle category rules", error);
    }
};

export const getMerchantVehicleCreateConfigHelper = async (query = {}, merchantId) => {
    try {
        const vehicleCategoryId = String(query?.vehicleCategoryId || query?.categoryId || "").trim();

        if (vehicleCategoryId) {
            return getMerchantVehicleCategoryRulesHelper(vehicleCategoryId, merchantId);
        }

        const categoriesResult = await getMerchantVehicleCategoriesHelper(query, merchantId);
        if (!categoriesResult.status) return categoriesResult;

        return returnFormatter(true, merchantVehicleMessages.createConfigSuccess, {
            categories: categoriesResult.data.items,
            pagination: categoriesResult.data.pagination,
            merchantId,
        });
    } catch (error) {
        console.error("getMerchantVehicleCreateConfigHelper error :", error);
        return returnFormatter(false, "Failed to fetch merchant vehicle create config", error);
    }
};

const formatMerchantVehicleResponse = (vehicle, masterCategoryMap = new Map()) => {
    if (!vehicle) return null;
    const formattedDocs = (vehicle.merchantDocuments || []).map(formatCreatedVehicleDocument);
    const docsToReturn = vehicle.documents && vehicle.documents.length ? vehicle.documents : formattedDocs;

    const categoryNameLower = vehicle.vehicleCategory?.name?.toLowerCase();
    const mappedMasterId = categoryNameLower && masterCategoryMap?.get ? masterCategoryMap.get(categoryNameLower) : null;

    const res = {
        vehicleId: vehicle.vehicleId,
        vehiclePlateNo: vehicle.vehiclePlateNo,
        rcNo: vehicle.rcNo || null,
        rcPic: vehicle.rcPic || null,
        vehicleFrontPic: vehicle.vehicleFrontPic || null,
        vehicleBackPic: vehicle.vehicleBackPic || null,
        vehicleLeftPic: vehicle.vehicleLeftPic || null,
        vehicleRightPic: vehicle.vehicleRightPic || null,
        vehicleRegistrationDate: vehicle.vehicleRegistrationDate || null,
        verified: Boolean(vehicle.verified),
        isActive: Boolean(vehicle.isActive),
        vehicleModel: vehicle.vehicleModel || null,
        isMerchantOwned: Boolean(vehicle.isMerchantOwned),

        fuelType: vehicle.fuelType || null,
        registrationType: vehicle.registrationType || null,

        vehicleCategory: vehicle.vehicleCategory ? {
            ...vehicle.vehicleCategory,
            id: mappedMasterId || vehicle.vehicleCategory.id,
        } : null,
        driverProfile: vehicle.driverProfile ? {
            driverId: vehicle.driverProfile.driverId,
            firstName: vehicle.driverProfile.firstName,
            lastName: vehicle.driverProfile.lastName,
            profilePic: vehicle.driverProfile.profilePic || null,
            status: vehicle.driverProfile.status,
            user: vehicle.driverProfile.user || null,
        } : null,
        merchant: vehicle.merchant || null,
        documents: docsToReturn,
    };

    if (vehicle.category) res.category = vehicle.category;
    if (vehicle.createRules) res.createRules = vehicle.createRules;

    return res;
};

const getMerchantMasterCategoryMap = async (merchantId) => {
    const allMasters = await prisma.vehicleCategoryMaster.findMany({
        where: {
            status: "ACTIVE",
            OR: [{ merchantId: null }, ...(merchantId ? [{ merchantId }] : [])],
        },
        orderBy: { name: "asc" },
    });

    const masterMap = new Map();
    for (const item of allMasters) {
        const key = item.name.toLowerCase();
        if (!masterMap.has(key) || item.merchantId === merchantId) {
            masterMap.set(key, item.id);
        }
    }
    return masterMap;
};

export const getMerchantVehiclesHelper = async (query, merchantId) => {
    try {
        const page = Math.max(Number(query?.page || 1), 1);
        const limit = Math.max(Number(query?.limit || 10), 1);
        const search = String(query?.search || "").trim();
        const status = String(query?.status || "ALL").trim().toUpperCase();

        const where = buildVehicleWhere({ merchantId, search, status });
        const [items, total, masterCategoryMap] = await Promise.all([
            prisma.vehicle.findMany({
                where,
                include: getVehicleInclude,
                orderBy: { vehicleRegistrationDate: "desc" },
                skip: (page - 1) * limit,
                take: limit,
            }),
            prisma.vehicle.count({ where }),
            getMerchantMasterCategoryMap(merchantId),
        ]);

        return returnFormatter(true, merchantVehicleMessages.listSuccess, {
            items: items.map((v) => formatMerchantVehicleResponse(v, masterCategoryMap)),
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit) || 1,
            },
        });
    } catch (error) {
        console.error("getMerchantVehiclesHelper error :", error);
        return returnFormatter(false, "Failed to fetch merchant vehicles", error);
    }
};

export const getMerchantVehicleDetailHelper = async (vehicleId, merchantId) => {
    try {
        const parsedId = vehicleIdSchema.safeParse(vehicleId);
        if (!parsedId.success) {
            return returnFormatter(false, merchantVehicleMessages.invalidId, parsedId.error.issues);
        }

        const result = await ensureVehicleExists(vehicleId, merchantId);
        if (!result.status) return result;

        const masterCategoryMap = await getMerchantMasterCategoryMap(merchantId);
        return returnFormatter(true, merchantVehicleMessages.detailSuccess, formatMerchantVehicleResponse(result.data, masterCategoryMap));
    } catch (error) {
        console.error("getMerchantVehicleDetailHelper error :", error);
        return returnFormatter(false, "Failed to fetch merchant vehicle details", error);
    }
};

export const createMerchantVehicleHelper = async (body, adminUser, merchantId) => {
    try {
        const payloadResult = createVehicleSchema.safeParse(body);
        if (!payloadResult.success) {
            return returnFormatter(false, payloadResult.error.issues?.[0]?.message || "Validation failed", payloadResult.error.issues);
        }

        const payload = payloadResult.data;
        const parsedDate = payload.vehicleRegistrationDate ? toSafeDate(payload.vehicleRegistrationDate) : null;

        // Validation against MerchantSetting minAllowedYear if configured
        if (parsedDate && merchantId) {
            const setting = await prisma.merchantSetting.findUnique({
                where: { merchantId },
                select: { minAllowedYear: true },
            });
            if (setting?.minAllowedYear) {
                const regYear = parsedDate.getFullYear();
                if (regYear < setting.minAllowedYear) {
                    return returnFormatter(
                        false,
                        `Vehicle registration year cannot be older than ${setting.minAllowedYear}`,
                        null
                    );
                }
            }
        }

        if (payload.vehiclePlateNo) {
            const existingPlate = await prisma.vehicle.findFirst({
                where: {
                    vehiclePlateNo: { equals: payload.vehiclePlateNo, mode: "insensitive" }
                }
            });
            if (existingPlate) {
                return returnFormatter(false, `Vehicle with number plate ${payload.vehiclePlateNo} already exists`);
            }
        }

        if (payload.rcNo) {
            const existingRcNo = await prisma.vehicle.findFirst({
                where: {
                    rcNo: { equals: payload.rcNo, mode: "insensitive" }
                }
            });
            if (existingRcNo) {
                return returnFormatter(false, `Vehicle with RC number ${payload.rcNo} already exists`);
            }
        }

        const categoryResult = await getVehicleCategoryOrFail(payload.vehicleCategoryId, merchantId);
        if (!categoryResult.status) return categoryResult;

        let vehicleCategory = await prisma.vehicleCategory.findFirst({
            where: {
                name: categoryResult.data.name,
            },
            select: {
                id: true,
            },
        });

        if (!vehicleCategory) {
            vehicleCategory = await prisma.vehicleCategory.create({
                data: {
                    name: categoryResult.data.name,
                    superType: vehicleTypeToSuperTypeMap[categoryResult.data.vehicleType] || "CAR",
                    isActive: true,
                },
                select: {
                    id: true,
                },
            });
        }

        const categoryRules = await getVehicleCreateRules(merchantId, payload.vehicleCategoryId);
        const documentValidation = validateVehicleDocumentsForCreate(
            payload.documents || payload.merchantDocuments || [],
            categoryRules,
            payload.isMerchantOwned === true
        );

        if (!documentValidation.status) {
            return documentValidation;
        }

        if (payload.driverId) {
            const driverResult = await ensureDriverBelongsToMerchant(payload.driverId, merchantId);
            if (!driverResult.status) return driverResult;

            const existingVehicle = driverResult.data.vehicleId || await prisma.driverVehicle.findFirst({
                where: { driverId: payload.driverId }
            });

            if (existingVehicle) {
                return returnFormatter(false, "Driver already has an assigned vehicle. Please unassign first.", null);
            }
        }

        const reviewerId = resolveAdminUserId(adminUser) || "MERCHANT";
        const reviewedAt = new Date();

        const created = await prisma.$transaction(async (tx) => {
            const vehicle = await tx.vehicle.create({
                data: {
                    vehicleId: crypto.randomUUID(),
                    rcNo: payload.rcNo || null,
                    vehiclePlateNo: payload.vehiclePlateNo,
                    vehicleFrontPic: payload.vehicleFrontPic || null,
                    vehicleBackPic: payload.vehicleBackPic || null,
                    vehicleLeftPic: payload.vehicleLeftPic || null,
                    vehicleRightPic: payload.vehicleRightPic || null,
                    vehicleRegistrationDate: parsedDate,

                    vehicleCategoryId: vehicleCategory.id,
                    merchantId,
                    verified: true,
                    isMerchantOwned: true,
                    fuelType: payload.fuelType || null,
                    registrationType: payload.registrationType || null,
                    vehicleModel: payload.vehicleModel || null,
                    isActive: payload.isActive ?? true,
                },
                include: getVehicleInclude,
            });

            const documentRows = (documentValidation.data?.documentRows || []).map((document) => ({
                ...document,
                merchantId,
                vehicleId: vehicle.vehicleId,
                status: "APPROVED",
                reviewedBy: reviewerId,
                reviewedAt,
            }));

            if (documentRows.length) {
                await tx.merchantVehicleDocument.createMany({
                    data: documentRows,
                });
            }

            if (payload.driverId) {
                await tx.driverProfile.update({
                    where: { driverId: payload.driverId },
                    data: {
                        vehicleId: vehicle.vehicleId,
                    },
                });

                const masterCatId = await resolveMasterCategoryId(tx, vehicleCategory.id, vehicleCategory.name);
                if (masterCatId) {
                    await tx.driverVehicle.upsert({
                        where: { driverVehicleId: vehicle.vehicleId },
                        create: {
                            driverVehicleId: vehicle.vehicleId,
                            driverId: payload.driverId,
                            vehicleCategoryId: masterCatId,
                            vehicleNumber: payload.vehiclePlateNo.trim().toUpperCase(),
                            modelName: payload.vehicleModel || null,
                            manufacturingYear: parsedDate ? new Date(parsedDate).getFullYear() : new Date().getFullYear(),
                            isDefault: true,
                            isActiveForRide: true,
                            isOnlineEligible: true,
                            approvalStatus: "APPROVED",
                            operationalStatus: "ACTIVE",
                            approvedBy: resolveAdminUserId(adminUser) || "MERCHANT",
                            approvedAt: new Date(),
                        },
                        update: {
                            driverId: payload.driverId,
                            vehicleCategoryId: masterCatId,
                            vehicleNumber: payload.vehiclePlateNo.trim().toUpperCase(),
                            modelName: payload.vehicleModel || null,
                            isDefault: true,
                            isActiveForRide: true,
                            isOnlineEligible: true,
                            operationalStatus: "ACTIVE",
                            approvalStatus: "APPROVED",
                        },
                    }).catch(() => null);
                }
            }

            await createAuditLog(tx, adminUser, "CREATE_VEHICLE", vehicle.vehicleId, null, vehicle);

            const createdVehicle = vehicle;

            return createdVehicle
                ? {
                    ...createdVehicle,
                    category: formatVehicleCategory(categoryResult.data),
                    createRules: categoryRules,
                    documents: documentRows.length
                        ? (await tx.merchantVehicleDocument.findMany({
                            where: {
                                merchantId,
                                vehicleId: vehicle.vehicleId,
                            },
                            include: getVehicleDocumentInclude,
                            orderBy: {
                                createdAt: "asc",
                            },
                        })).map(formatCreatedVehicleDocument)
                        : [],
                }
                : null;
        }, {
            maxWait: 10000,
            timeout: 20000,
        });

        return returnFormatter(true, merchantVehicleMessages.createSuccess, formatMerchantVehicleResponse(created));
    } catch (error) {
        console.error("createMerchantVehicleHelper error :", error);
        return returnFormatter(false, "Failed to create merchant vehicle", error);
    }
};

export const updateMerchantVehicleHelper = async (vehicleId, body, adminUser, merchantId) => {
    try {
        const parsedId = vehicleIdSchema.safeParse(vehicleId);
        if (!parsedId.success) {
            return returnFormatter(false, merchantVehicleMessages.invalidId, parsedId.error.issues);
        }

        const payloadResult = updateVehicleSchema.safeParse(body);
        if (!payloadResult.success) {
            return returnFormatter(false, payloadResult.error.issues?.[0]?.message || "Validation failed", payloadResult.error.issues);
        }

        const payload = payloadResult.data;
        const existing = await ensureVehicleExists(vehicleId, merchantId);
        if (!existing.status) return existing;

        if (payload.vehicleRegistrationDate !== undefined && merchantId) {
            const regDate = toSafeDate(payload.vehicleRegistrationDate);
            if (regDate) {
                const setting = await prisma.merchantSetting.findUnique({
                    where: { merchantId },
                    select: { minAllowedYear: true },
                });
                if (setting?.minAllowedYear && regDate.getFullYear() < setting.minAllowedYear) {
                    return returnFormatter(
                        false,
                        `Vehicle registration year cannot be older than ${setting.minAllowedYear}`,
                        null
                    );
                }
            }
        }

        if (!Object.keys(payload).length) {
            return returnFormatter(false, merchantVehicleMessages.noUpdateData, null);
        }

        if (payload.vehiclePlateNo && payload.vehiclePlateNo !== existing.data.vehiclePlateNo) {
            const existingPlate = await prisma.vehicle.findFirst({
                where: {
                    vehiclePlateNo: { equals: payload.vehiclePlateNo, mode: "insensitive" },
                    vehicleId: { not: vehicleId }
                }
            });
            if (existingPlate) {
                return returnFormatter(false, `Vehicle with number plate ${payload.vehiclePlateNo} already exists`);
            }
        }

        let targetCategoryId = undefined;

        if (payload.vehicleCategoryId) {
            const categoryResult = await getVehicleCategoryOrFail(payload.vehicleCategoryId, merchantId);
            if (!categoryResult.status) return categoryResult;

            let vehicleCategory = await prisma.vehicleCategory.findFirst({
                where: {
                    name: categoryResult.data.name,
                },
                select: {
                    id: true,
                },
            });

            if (!vehicleCategory) {
                vehicleCategory = await prisma.vehicleCategory.create({
                    data: {
                        name: categoryResult.data.name,
                        superType: vehicleTypeToSuperTypeMap[categoryResult.data.vehicleType] || "CAR",
                        isActive: true,
                    },
                    select: {
                        id: true,
                    },
                });
            }

            targetCategoryId = vehicleCategory.id;
        }

        if (payload.driverId) {
            const driverResult = await ensureDriverBelongsToMerchant(payload.driverId, merchantId);
            if (!driverResult.status) return driverResult;

            const existingVehicle = (driverResult.data.vehicleId && driverResult.data.vehicleId !== vehicleId) || await prisma.driverVehicle.findFirst({
                where: {
                    driverId: payload.driverId,
                    driverVehicleId: { not: vehicleId }
                }
            });

            if (existingVehicle) {
                return returnFormatter(false, "Driver already has an assigned vehicle. Please unassign first.", null);
            }
        }

        const updated = await prisma.$transaction(async (tx) => {
            if (payload.driverId !== undefined && payload.driverId !== existing.data.driverProfile?.driverId) {
                if (existing.data.driverProfile?.driverId) {
                    await tx.driverProfile.update({
                        where: { driverId: existing.data.driverProfile.driverId },
                        data: { vehicleId: null },
                    });
                    await tx.driverVehicle.deleteMany({
                        where: { driverVehicleId: vehicleId, driverId: existing.data.driverProfile.driverId },
                    }).catch(() => null);
                }

                if (payload.driverId) {
                    await tx.driverProfile.update({
                        where: { driverId: payload.driverId },
                        data: { vehicleId },
                    });
                }
            }

            await tx.vehicle.update({
                where: { vehicleId },
                data: {
                    ...(payload.rcNo !== undefined ? { rcNo: payload.rcNo } : {}),
                    ...(payload.vehiclePlateNo !== undefined ? { vehiclePlateNo: payload.vehiclePlateNo } : {}),
                    ...(payload.vehicleFrontPic !== undefined ? { vehicleFrontPic: payload.vehicleFrontPic } : {}),
                    ...(payload.vehicleBackPic !== undefined ? { vehicleBackPic: payload.vehicleBackPic } : {}),
                    ...(payload.vehicleLeftPic !== undefined ? { vehicleLeftPic: payload.vehicleLeftPic || null } : {}),
                    ...(payload.vehicleRightPic !== undefined ? { vehicleRightPic: payload.vehicleRightPic || null } : {}),
                    ...(payload.vehicleRegistrationDate !== undefined
                        ? { vehicleRegistrationDate: toSafeDate(payload.vehicleRegistrationDate) || existing.data.vehicleRegistrationDate }
                        : {}),

                    ...(targetCategoryId !== undefined ? { vehicleCategoryId: targetCategoryId } : {}),
                    ...(payload.isMerchantOwned !== undefined ? { isMerchantOwned: payload.isMerchantOwned } : {}),
                    ...(payload.fuelType !== undefined ? { fuelType: payload.fuelType || null } : {}),
                    ...(payload.registrationType !== undefined ? { registrationType: payload.registrationType || null } : {}),
                    ...(payload.vehicleModel !== undefined ? { vehicleModel: payload.vehicleModel || null } : {}),
                    ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
                },
            });

            await createAuditLog(tx, adminUser, "UPDATE_VEHICLE", vehicleId, existing.data, payload);

            return tx.vehicle.findUnique({
                where: { vehicleId },
                include: getVehicleInclude,
            });
        });

        return returnFormatter(true, merchantVehicleMessages.updateSuccess, formatMerchantVehicleResponse(updated));
    } catch (error) {
        console.error("updateMerchantVehicleHelper error :", error);
        return returnFormatter(false, "Failed to update merchant vehicle", error);
    }
};

export const toggleMerchantVehicleStatusHelper = async (vehicleId, body = {}, adminUser, merchantId) => {
    try {
        const parsedId = vehicleIdSchema.safeParse(vehicleId);
        if (!parsedId.success) {
            return returnFormatter(false, merchantVehicleMessages.invalidId, parsedId.error.issues);
        }

        const existing = await ensureVehicleExists(vehicleId, merchantId);
        if (!existing.status) return existing;

        const reqBody = body || {};
        const isActive = reqBody.isActive !== undefined ? Boolean(reqBody.isActive) : !existing.data.isActive;

        if (existing.data.isActive === isActive) {
            return returnFormatter(true, isActive ? merchantVehicleMessages.alreadyActive : merchantVehicleMessages.alreadyBlocked, formatMerchantVehicleResponse(existing.data));
        }

        const updated = await prisma.$transaction(async (tx) => {
            if (!isActive && existing.data.driverProfile?.driverId) {
                await tx.driverProfile.update({
                    where: { driverId: existing.data.driverProfile.driverId },
                    data: { vehicleId: null },
                });
            }

            await tx.vehicle.update({
                where: { vehicleId },
                data: {
                    isActive,
                },
            });

            await createAuditLog(tx, adminUser || merchantId, isActive ? "UNBLOCK_VEHICLE" : "BLOCK_VEHICLE", vehicleId, existing.data, { isActive });

            return tx.vehicle.findUnique({
                where: { vehicleId },
                include: getVehicleInclude,
            });
        });

        return returnFormatter(true, isActive ? merchantVehicleMessages.unblockSuccess : merchantVehicleMessages.blockSuccess, formatMerchantVehicleResponse(updated));
    } catch (error) {
        console.error("toggleMerchantVehicleStatusHelper error :", error);
        return returnFormatter(false, "Failed to toggle merchant vehicle status", error);
    }
};

export const assignMerchantVehicleDriverHelper = async (vehicleId, body, adminUser, merchantId) => {
    try {
        const parsedId = vehicleIdSchema.safeParse(vehicleId);
        if (!parsedId.success) {
            return returnFormatter(false, merchantVehicleMessages.invalidId, parsedId.error.issues);
        }

        const driverId = String(body?.driverId || "").trim();
        if (!driverId) {
            return returnFormatter(false, merchantVehicleMessages.driverRequired, null);
        }

        const vehicleResult = await ensureVehicleExists(vehicleId, merchantId);
        if (!vehicleResult.status) return vehicleResult;

        if (vehicleResult.data.driverProfile?.driverId) {
            return returnFormatter(false, "A driver is already assigned to this vehicle. Please unassign or change driver instead.", null);
        }

        const driverResult = await ensureDriverBelongsToMerchant(driverId, merchantId);
        if (!driverResult.status) return driverResult;

        const isOwned = await prisma.driverProfile.findFirst({
            where: { driverId, isMerchantOwned: true },
            select: { driverId: true },
        });
        if (!isOwned) {
            return returnFormatter(false, "Only merchant-owned drivers can be assigned to vehicles", null);
        }

        const existingAssignedVehicle = (driverResult.data.vehicleId && driverResult.data.vehicleId !== vehicleId) || await prisma.driverVehicle.findFirst({
            where: {
                driverId,
                driverVehicleId: { not: vehicleId }
            }
        });

        if (existingAssignedVehicle) {
            return returnFormatter(false, "Driver already has an assigned vehicle. Please unassign first.", null);
        }

        const updated = await prisma.$transaction(async (tx) => {
            await tx.driverProfile.update({
                where: { driverId },
                data: { vehicleId },
            });

            const vData = vehicleResult.data;
            if (vData) {
                const plateNo = (vData.vehiclePlateNo || "").trim().toUpperCase();
                const regDate = vData.vehicleRegistrationDate;
                const mfgYear = regDate ? new Date(regDate).getFullYear() : new Date().getFullYear();
                const rawCatId = vData.vehicleCategoryId || vData.vehicleCategory?.id;
                const masterCatId = await resolveMasterCategoryId(tx, rawCatId, vData.vehicleCategory?.name);

                if (masterCatId && plateNo) {
                    await tx.driverVehicle.upsert({
                        where: { driverVehicleId: vehicleId },
                        create: {
                            driverVehicleId: vehicleId,
                            driverId,
                            vehicleCategoryId: masterCatId,
                            vehicleNumber: plateNo,
                            modelName: vData.vehicleModel || null,
                            manufacturingYear: mfgYear,
                            isDefault: true,
                            isActiveForRide: true,
                            isOnlineEligible: true,
                            approvalStatus: "APPROVED",
                            operationalStatus: "ACTIVE",
                            approvedBy: resolveAdminUserId(adminUser) || "MERCHANT",
                            approvedAt: new Date(),
                        },
                        update: {
                            driverId,
                            vehicleCategoryId: masterCatId,
                            isDefault: true,
                            isActiveForRide: true,
                            isOnlineEligible: true,
                            operationalStatus: "ACTIVE",
                            approvalStatus: "APPROVED",
                        },
                    }).catch(() => null);
                }
            }

            await createAuditLog(tx, adminUser, "ASSIGN_VEHICLE_DRIVER", vehicleId, vehicleResult.data, {
                driverId,
            });

            return tx.vehicle.findUnique({
                where: { vehicleId },
                include: getVehicleInclude,
            });
        });

        return returnFormatter(true, merchantVehicleMessages.assignDriverSuccess, formatMerchantVehicleResponse(updated));
    } catch (error) {
        console.error("assignMerchantVehicleDriverHelper error :", error);
        return returnFormatter(false, "Failed to assign driver to merchant vehicle", error);
    }
};

export const unassignMerchantVehicleDriverHelper = async (vehicleId, adminUser, merchantId) => {
    try {
        const parsedId = vehicleIdSchema.safeParse(vehicleId);
        if (!parsedId.success) {
            return returnFormatter(false, merchantVehicleMessages.invalidId, parsedId.error.issues);
        }

        const existing = await ensureVehicleExists(vehicleId, merchantId);
        if (!existing.status) return existing;

        if (!existing.data.driverProfile?.driverId) {
            return returnFormatter(false, "No driver is currently assigned to this vehicle.", null);
        }

        const updated = await prisma.$transaction(async (tx) => {
            await tx.driverProfile.update({
                where: { driverId: existing.data.driverProfile.driverId },
                data: { vehicleId: null },
            });

            await tx.driverVehicle.deleteMany({
                where: { driverVehicleId: vehicleId },
            }).catch(() => null);

            await createAuditLog(tx, adminUser, "UNASSIGN_VEHICLE_DRIVER", vehicleId, existing.data, {
                driverId: existing.data.driverProfile.driverId,
            });

            return tx.vehicle.findUnique({
                where: { vehicleId },
                include: getVehicleInclude,
            });
        });

        return returnFormatter(true, merchantVehicleMessages.unassignDriverSuccess, formatMerchantVehicleResponse(updated));
    } catch (error) {
        console.error("unassignMerchantVehicleDriverHelper error :", error);
        return returnFormatter(false, "Failed to unassign driver from merchant vehicle", error);
    }
};

export const changeMerchantVehicleDriverHelper = async (vehicleId, body, adminUser, merchantId) => {
    try {
        const parsedId = vehicleIdSchema.safeParse(vehicleId);
        if (!parsedId.success) {
            return returnFormatter(false, merchantVehicleMessages.invalidId, parsedId.error.issues);
        }

        const driverId = String(body?.driverId || body?.newDriverId || "").trim();
        if (!driverId) {
            return returnFormatter(false, merchantVehicleMessages.driverRequired, null);
        }

        const vehicleResult = await ensureVehicleExists(vehicleId, merchantId);
        if (!vehicleResult.status) return vehicleResult;

        if (!vehicleResult.data.isActive) {
            return returnFormatter(false, "Inactive merchant vehicle cannot be reassigned.", null);
        }

        if (!vehicleResult.data.driverProfile?.driverId) {
            return returnFormatter(false, "No driver is assigned to this vehicle to change. Use assign driver instead.", null);
        }

        if (vehicleResult.data.driverProfile.driverId === driverId) {
            return returnFormatter(false, "This driver is already assigned to the vehicle.", null);
        }

        const newDriverResult = await ensureDriverBelongsToMerchant(driverId, merchantId);
        if (!newDriverResult.status) return newDriverResult;

        const isOwned = await prisma.driverProfile.findFirst({
            where: { driverId, isMerchantOwned: true },
            select: { driverId: true },
        });
        if (!isOwned) {
            return returnFormatter(false, "Only merchant-owned drivers can be assigned to vehicles", null);
        }

        const newDriverHasVehicle = (newDriverResult.data.vehicleId && newDriverResult.data.vehicleId !== vehicleId) || await prisma.driverVehicle.findFirst({
            where: {
                driverId,
                driverVehicleId: { not: vehicleId }
            }
        });

        if (newDriverHasVehicle) {
            return returnFormatter(false, "Driver already has an assigned vehicle. Please unassign first.", null);
        }

        const currentDriverId = vehicleResult.data.driverProfile?.driverId || null;

        const updated = await prisma.$transaction(async (tx) => {
            if (currentDriverId && currentDriverId !== driverId) {
                await tx.driverProfile.update({
                    where: { driverId: currentDriverId },
                    data: { vehicleId: null },
                });
                await tx.driverVehicle.deleteMany({
                    where: { driverVehicleId: vehicleId, driverId: currentDriverId },
                }).catch(() => null);
            }

            await tx.driverProfile.update({
                where: { driverId },
                data: { vehicleId },
            });

            await tx.driverVehicle.updateMany({
                where: { driverVehicleId: vehicleId },
                data: {
                    driverId,
                    isDefault: true,
                    isActiveForRide: true,
                    isOnlineEligible: true,
                    operationalStatus: "ACTIVE",
                    approvalStatus: "APPROVED",
                },
            }).catch(() => null);

            await createAuditLog(tx, adminUser, "CHANGE_VEHICLE_DRIVER", vehicleId, vehicleResult.data, {
                previousDriverId: currentDriverId,
                newDriverId: driverId,
            });

            return tx.vehicle.findUnique({
                where: { vehicleId },
                include: getVehicleInclude,
            });
        });

        return returnFormatter(true, merchantVehicleMessages.changeDriverSuccess, formatMerchantVehicleResponse(updated));
    } catch (error) {
        console.error("changeMerchantVehicleDriverHelper error :", error);
        return returnFormatter(false, "Failed to change merchant vehicle driver", error);
    }
};

export const exportMerchantVehiclesHelper = async (query, merchantId) => {
    try {
        const result = await getMerchantVehiclesHelper({ ...query, page: 1, limit: 1000 }, merchantId);
        if (!result.status) return result;

        return returnFormatter(true, merchantVehicleMessages.exportSuccess, result.data.items);
    } catch (error) {
        console.error("exportMerchantVehiclesHelper error :", error);
        return returnFormatter(false, "Failed to export merchant vehicles", error);
    }
};

export const createCategorySuggestionHelper = async (body, merchantId) => {
    try {
        const name = body?.name?.trim();
        const vehicleType = body?.vehicleType;
        const seatingCapacity = body?.seatingCapacity ? Number(body.seatingCapacity) : null;
        const description = body?.description?.trim() || null;
        const vehicleImage = body?.vehicleImage ? String(body.vehicleImage).trim() : null;
        const vehicleIcon = body?.vehicleIcon ? String(body.vehicleIcon).trim() : null;

        if (!name) {
            return returnFormatter(false, "Category name is required");
        }

        if (!vehicleType) {
            return returnFormatter(false, "Vehicle type is required");
        }

        if (!isValidVehicleType(vehicleType)) {
            return returnFormatter(false, "Invalid vehicle type");
        }

        // Check if category name already exists in VehicleCategoryMaster (case-insensitive)
        const existingMaster = await prisma.vehicleCategoryMaster.findFirst({
            where: {
                name: {
                    equals: name,
                    mode: "insensitive",
                },
            },
        });

        if (existingMaster) {
            return returnFormatter(false, "Vehicle category already exists in master");
        }

        // Check if category suggestion is already pending
        const existingSuggestion = await prisma.vehicleCategorySuggestion.findFirst({
            where: {
                name: {
                    equals: name,
                    mode: "insensitive",
                },
                status: "PENDING",
            },
        });

        if (existingSuggestion) {
            return returnFormatter(false, "A suggestion with this category name is already pending approval");
        }

        const newSuggestion = await prisma.vehicleCategorySuggestion.create({
            data: {
                merchantId,
                name,
                vehicleType,
                seatingCapacity,
                description,
                vehicleImage,
                vehicleIcon,
                status: "PENDING",
            },
        });

        return returnFormatter(true, "Category suggestion submitted successfully", newSuggestion);
    } catch (error) {
        console.error("createCategorySuggestionHelper error :", error);
        return returnFormatter(false, "Failed to submit category suggestion", error);
    }
};

export const getCategorySuggestionsHelper = async (query = {}, merchantId) => {
    try {
        const page = Math.max(Number(query?.page || 1), 1);
        const limit = Math.max(Number(query?.limit || 10), 1);
        const search = String(query?.search || "").trim();
        const status = query?.status ? String(query.status).toUpperCase() : null;

        const where = {
            merchantId,
            ...(status ? { status } : {}),
        };

        if (search) {
            where.name = {
                contains: search,
                mode: "insensitive",
            };
        }

        const [items, total] = await Promise.all([
            prisma.vehicleCategorySuggestion.findMany({
                where,
                orderBy: { createdAt: "desc" },
                skip: (page - 1) * limit,
                take: limit,
            }),
            prisma.vehicleCategorySuggestion.count({ where }),
        ]);

        return returnFormatter(true, "Category suggestions list fetched successfully", {
            items,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit) || 1,
            },
        });
    } catch (error) {
        console.error("getCategorySuggestionsHelper error :", error);
        return returnFormatter(false, "Failed to fetch category suggestions", error);
    }
};

export const getCategorySuggestionDetailsHelper = async (id, merchantId) => {
    try {
        const suggestion = await prisma.vehicleCategorySuggestion.findFirst({
            where: {
                id,
                merchantId,
            },
        });

        if (!suggestion) {
            return returnFormatter(false, "Category suggestion not found");
        }

        return returnFormatter(true, "Category suggestion details fetched successfully", suggestion);
    } catch (error) {
        console.error("getCategorySuggestionDetailsHelper error :", error);
        return returnFormatter(false, "Failed to fetch category suggestion details", error);
    }
};

export const updateCategorySuggestionHelper = async (id, body, merchantId) => {
    try {
        const suggestion = await prisma.vehicleCategorySuggestion.findFirst({
            where: {
                id,
                merchantId,
            },
        });

        if (!suggestion) {
            return returnFormatter(false, "Category suggestion not found");
        }

        if (suggestion.status !== "PENDING") {
            return returnFormatter(false, `Only pending suggestions can be edited. Current status is ${suggestion.status}`);
        }

        const data = {};

        if (body?.name !== undefined) {
            const name = body.name?.trim();
            if (!name) {
                return returnFormatter(false, "Category name cannot be empty");
            }
            // If name is changed, verify it does not conflict
            if (name.toLowerCase() !== suggestion.name.toLowerCase()) {
                // Check in master
                const existingMaster = await prisma.vehicleCategoryMaster.findFirst({
                    where: {
                        name: {
                            equals: name,
                            mode: "insensitive",
                        },
                    },
                });

                if (existingMaster) {
                    return returnFormatter(false, "Vehicle category already exists in master");
                }

                // Check in pending suggestions
                const existingSuggestion = await prisma.vehicleCategorySuggestion.findFirst({
                    where: {
                        name: {
                            equals: name,
                            mode: "insensitive",
                        },
                        status: "PENDING",
                        id: { not: id },
                    },
                });

                if (existingSuggestion) {
                    return returnFormatter(false, "A suggestion with this category name is already pending approval");
                }
            }
            data.name = name;
        }

        if (body?.vehicleType !== undefined) {
            if (!isValidVehicleType(body.vehicleType)) {
                return returnFormatter(false, "Invalid vehicle type");
            }
            data.vehicleType = body.vehicleType;
        }

        if (body?.seatingCapacity !== undefined) {
            data.seatingCapacity = body.seatingCapacity ? Number(body.seatingCapacity) : null;
        }

        if (body?.description !== undefined) {
            data.description = body.description?.trim() || null;
        }

        if (body?.vehicleImage !== undefined) {
            data.vehicleImage = body.vehicleImage ? String(body.vehicleImage).trim() : null;
        }

        if (body?.vehicleIcon !== undefined) {
            data.vehicleIcon = body.vehicleIcon ? String(body.vehicleIcon).trim() : null;
        }

        const updated = await prisma.vehicleCategorySuggestion.update({
            where: { id },
            data,
        });

        return returnFormatter(true, "Category suggestion updated successfully", updated);
    } catch (error) {
        console.error("updateCategorySuggestionHelper error :", error);
        return returnFormatter(false, "Failed to update category suggestion", error);
    }
};

export const updateMerchantVehicleCategoryHelper = async (categoryId, body, merchantId) => {
    try {
        const adminCategory = await prisma.vehicleCategoryMaster.findUnique({
            where: { id: categoryId }
        });

        if (!adminCategory) {
            return returnFormatter(false, "Category not found");
        }

        if (adminCategory.merchantId && adminCategory.merchantId !== merchantId) {
            // We will allow customizing it by creating a clone for this merchant.
        }

        const newName = body.name?.trim() || adminCategory.name;
        const newVehicleType = body.vehicleType || adminCategory.vehicleType;
        const newSeatingCapacity = body.seatingCapacity !== undefined ? (body.seatingCapacity ? Number(body.seatingCapacity) : null) : adminCategory.seatingCapacity;
        const newIsActive = body.isActive !== undefined ? Boolean(body.isActive) : adminCategory.isActive;
        const newVehiclesIncluded = body.vehiclesIncluded !== undefined ? (body.vehiclesIncluded ? String(body.vehiclesIncluded).trim() : null) : adminCategory.vehiclesIncluded;

        if (body.vehicleType && !isValidVehicleType(body.vehicleType)) {
            return returnFormatter(false, "Invalid vehicle type");
        }

        if (adminCategory.merchantId === merchantId) {
            if (newName !== adminCategory.name) {
                const existing = await prisma.vehicleCategoryMaster.findFirst({
                    where: {
                        name: { equals: newName, mode: "insensitive" },
                        merchantId,
                        id: { not: categoryId }
                    }
                });
                if (existing) {
                    return returnFormatter(false, "You already have a category with this name");
                }
            }

            const updated = await prisma.vehicleCategoryMaster.update({
                where: { id: categoryId },
                data: {
                    name: newName,
                    vehicleType: newVehicleType,
                    seatingCapacity: newSeatingCapacity,
                    ...(body.vehiclesIncluded !== undefined ? { vehiclesIncluded: newVehiclesIncluded } : {}),
                    isActive: newIsActive
                }
            });
            return returnFormatter(true, "Category updated successfully", formatVehicleCategory(updated));
        }

        const existingClone = await prisma.vehicleCategoryMaster.findFirst({
            where: {
                name: { equals: newName, mode: "insensitive" },
                merchantId
            }
        });

        if (existingClone) {
            const updated = await prisma.vehicleCategoryMaster.update({
                where: { id: existingClone.id },
                data: {
                    seatingCapacity: newSeatingCapacity,
                    vehicleType: newVehicleType,
                    ...(body.vehiclesIncluded !== undefined ? { vehiclesIncluded: newVehiclesIncluded } : {}),
                    isActive: newIsActive
                }
            });
            return returnFormatter(true, "Category updated successfully", formatVehicleCategory(updated));
        }

        const cloned = await prisma.vehicleCategoryMaster.create({
            data: {
                merchantId,
                name: newName,
                vehicleType: newVehicleType,
                seatingCapacity: newSeatingCapacity,
                vehicleImage: adminCategory.vehicleImage ?? null,
                vehicleIcon: adminCategory.vehicleIcon ?? null,
                vehicleModel: adminCategory.vehicleModel ?? null,
                vehiclesIncluded: newVehiclesIncluded ?? adminCategory.vehiclesIncluded ?? null,
                status: "ACTIVE",
                isActive: newIsActive,
                createdBy: merchantId,
                updatedBy: merchantId
            }
        });

        return returnFormatter(true, "Category customized successfully", formatVehicleCategory(cloned));
    } catch (error) {
        console.error("updateMerchantVehicleCategoryHelper error :", error);
        return returnFormatter(false, "Failed to customize category", error);
    }
};

export const toggleMerchantVehicleCategoryActiveHelper = async (categoryId, merchantId) => {
    try {
        if (!categoryId) {
            return returnFormatter(false, "Category ID is required", null);
        }

        const category = await prisma.vehicleCategoryMaster.findUnique({
            where: { id: categoryId },
        });

        if (!category) {
            return returnFormatter(false, "Category not found", null);
        }

        // Case C: Belongs to some other merchant
        // We will allow customizing it by creating a clone for this merchant.
        if (category.merchantId && category.merchantId !== merchantId) {
            // Handled in Case A fallback
        }

        // Case B: Merchant's own category — toggle directly
        if (category.merchantId === merchantId) {
            const updated = await prisma.vehicleCategoryMaster.update({
                where: { id: categoryId },
                data: { isActive: !category.isActive },
            });
            return returnFormatter(true, `Category ${updated.isActive ? "activated" : "deactivated"} successfully`, formatVehicleCategory(updated));
        }

        // Case A: Global category (merchantId: null)
        // Check if merchant already has a clone
        const existingClone = await prisma.vehicleCategoryMaster.findFirst({
            where: {
                name: { equals: category.name, mode: "insensitive" },
                merchantId,
            },
        });

        if (existingClone) {
            // Toggle existing clone
            const updated = await prisma.vehicleCategoryMaster.update({
                where: { id: existingClone.id },
                data: { isActive: !existingClone.isActive },
            });
            return returnFormatter(true, `Category ${updated.isActive ? "activated" : "deactivated"} successfully`, formatVehicleCategory(updated));
        }

        // No clone exists — create one with toggled isActive
        // Because global categories are INACTIVE by default for merchants, toggling creates it as ACTIVE.
        const cloned = await prisma.vehicleCategoryMaster.create({
            data: {
                merchantId,
                name: category.name,
                vehicleType: category.vehicleType,
                seatingCapacity: category.seatingCapacity ?? null,
                vehicleImage: category.vehicleImage ?? null,
                vehicleIcon: category.vehicleIcon ?? null,
                vehicleModel: category.vehicleModel ?? null,
                vehiclesIncluded: category.vehiclesIncluded ?? null,
                status: "ACTIVE",
                isActive: true,
                createdBy: merchantId,
                updatedBy: merchantId,
            },
        });

        return returnFormatter(true, `Category ${cloned.isActive ? "activated" : "deactivated"} successfully`, formatVehicleCategory(cloned));
    } catch (error) {
        console.error("toggleMerchantVehicleCategoryActiveHelper error :", error);
        return returnFormatter(false, "Failed to toggle category status", error);
    }
};

