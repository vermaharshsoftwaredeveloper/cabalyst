import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import {
    contentPageFetchedSuccessfullyMessage,
    contentPagesFetchedSuccessfullyMessage,
    contentPageNotFoundMessage,
    failedToFetchContentPageMessage,
} from '../../../constants/userMessage.constant.js';

const parseMerchantContext = (merchantId = null) => String(merchantId || '').trim();

export const getPublishedContentPagesHelper = async (merchantId = null) => {
    try {
        const resolvedMerchantId = parseMerchantContext(merchantId);

        if (!resolvedMerchantId) {
            return returnFormatter(true, contentPagesFetchedSuccessfullyMessage, {
                rows: [],
                summary: { totalRows: 0, page: 1, limit: 20, totalPages: 1 },
            });
        }

        const pages = await prisma.cmsContent.findMany({
            where: {
                merchantId: resolvedMerchantId,
                status: 'published',
            },
            select: {
                id: true,
                title: true,
                urlSlug: true,
                updatedAt: true,
            },
            orderBy: {
                updatedAt: 'desc',
            },
        });

        return returnFormatter(true, contentPagesFetchedSuccessfullyMessage, {
            rows: pages,
            summary: {
                totalRows: pages.length,
                page: 1,
                limit: pages.length || 20,
                totalPages: 1,
            },
        });
    } catch (error) {
        console.error('getPublishedContentPagesHelper error :', error);
        return returnFormatter(false, failedToFetchContentPageMessage, error);
    }
};

export const getPublishedContentPageBySlugHelper = async (urlSlug, merchantId = null) => {
    try {
        const resolvedMerchantId = parseMerchantContext(merchantId);
        if (!resolvedMerchantId) {
            return returnFormatter(false, contentPageNotFoundMessage, null);
        }

        const page = await prisma.cmsContent.findFirst({
            where: {
                merchantId: resolvedMerchantId,
                status: 'published',
                OR: [{ urlSlug }, { urlSlug: urlSlug.startsWith('/') ? urlSlug : '/' + urlSlug }],
            },
        });

        if (!page) {
            return returnFormatter(false, contentPageNotFoundMessage, null);
        }

        return returnFormatter(true, contentPageFetchedSuccessfullyMessage, page);
    } catch (error) {
        console.error('getPublishedContentPageBySlugHelper error :', error);
        return returnFormatter(false, failedToFetchContentPageMessage, error);
    }
};

export const getMerchantSupportDetailsHelper = async (user, merchantId = null) => {
    try {
        const resolvedMerchantId = parseMerchantContext(merchantId || user?.merchantId);

        if (!resolvedMerchantId) {
            return returnFormatter(false, 'Merchant context required', null);
        }

        const settings = await prisma.merchantSetting.findUnique({
            where: { merchantId: resolvedMerchantId },
        });

        if (!settings) {
            return returnFormatter(false, 'Merchant settings not found', null);
        }

        // Fetch enabled feature keys for merchant
        const featureAccesses = await prisma.merchantFeatureAccess.findMany({
            where: {
                merchantId: resolvedMerchantId,
                enabled: true,
                featureKey: {
                    in: ['LOCAL_RIDE', 'RENTAL', 'OUTSTATION', 'AIRPORT', 'PARCEL'],
                },
            },
            select: { featureKey: true },
        });

        let allowedFeatures = featureAccesses.map((f) => f.featureKey);

        if (allowedFeatures.length === 0) {
            const merchant = await prisma.merchant.findUnique({
                where: { merchantId: resolvedMerchantId },
                include: { currentPlan: true },
            });

            if (merchant?.currentPlan?.services && Array.isArray(merchant.currentPlan.services)) {
                allowedFeatures = merchant.currentPlan.services;
            } else {
                allowedFeatures = ['LOCAL_RIDE', 'RENTAL', 'OUTSTATION', 'AIRPORT', 'PARCEL'];
            }
        }

        const serviceMap = [
            { flag: settings.localRides, key: 'LOCAL_RIDE' },
            { flag: settings.rentalRides, key: 'RENTAL' },
            { flag: settings.outstationRides, key: 'OUTSTATION' },
            { flag: settings.airportRides, key: 'AIRPORT' },
            { flag: settings.parcelDelivery, key: 'PARCEL' },
        ];

        const availableServices = serviceMap
            .filter((s) => s.flag !== false && allowedFeatures.includes(s.key))
            .map((s) => s.key);

        const supportDetails = {
            merchantId: settings.merchantId,
            companyName: settings.companyName || null,
            supportEmail: settings.supportEmail || null,
            supportNumber: settings.supportNumber || null,
            companyAddress: settings.companyAddress || null,
            companyPincode: settings.companyPincode || null,
            companyIcon: settings.companyIcon || null,
            availableServices,
            googleTabManagerKey: settings.googleTabManagerKey || null,
            metaPixelCodeKey: settings.metaPixelCodeKey || null,
        };

        return returnFormatter(true, 'Merchant support details fetched successfully.', supportDetails);
    } catch (error) {
        console.error('getMerchantSupportDetailsHelper error :', error);
        return returnFormatter(false, 'Failed to fetch merchant support details.', error);
    }
};







