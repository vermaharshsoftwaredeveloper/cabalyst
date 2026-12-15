import prisma from '../../../config/db.js';
import {
    getMerchantDocumentState,
    resolveDriverDocumentApprovalCutoff,
} from '../../common/document/merchantDocumentRules.helper.js';
import {
    getActiveVehicleDocumentConfigs,
    getDriverVehicleDocumentState,
} from '../../common/document/driverVehicleDocumentRules.helper.js';
import { formatDriverVehicleDocumentItem } from '../../../formatters/driver/vehicle/driverVehicleDocument.formatter.js';

const vehicleTypeToSuperTypeMap = {
    TWO_WHEELER: 'BIKE',
    THREE_WHEELER: 'AUTO',
    FOUR_WHEELER: 'CAR',
};

/**
 * Calculates and compiles the full onboarding state for a driver,
 * strictly consisting of 2 steps:
 * 1. Personal Onboarding (Personal Details + Personal KYC Documents)
 * 2. Vehicle Onboarding (Vehicle Details + Vehicle Compliance Documents)
 * (Bank details are excluded from onboarding per business rules).
 *
 * @param {string} driverId - Driver's unique ID
 * @param {string|null} merchantId - Associated merchant ID
 * @param {object} tx - Prisma client or transaction instance
 * @returns {Promise<object|null>} Complete onboarding state object
 */
export const getDriverOnboardingStateHelper = async (driverId, merchantId = null, tx = prisma) => {
    if (!driverId) return null;

    const driver = await tx.driverProfile.findUnique({
        where: { driverId },
        include: {
            user: {
                select: {
                    uid: true,
                    displayId: true,
                    fullName: true,
                    email: true,
                    phoneNo: true,
                    countryCode: true,
                    profileImage: true,
                    merchantId: true,
                    userRole: true,
                },
            },
            city: {
                select: {
                    id: true,
                    name: true,
                },
            },
        },
    });

    if (!driver) return null;

    const resolvedMerchantId = merchantId || driver.user?.merchantId || null;
    const approvedAt = resolveDriverDocumentApprovalCutoff(driver);

    // ==========================================
    // STEP 1: Personal Details & Documents
    // ==========================================
    let personalDocState = null;
    if (resolvedMerchantId) {
        personalDocState = await getMerchantDocumentState({
            merchantId: resolvedMerchantId,
            ownerId: driverId,
            targetType: 'DRIVER',
            tx,
            approvedAt,
        });
    }

    if (!personalDocState) {
        personalDocState = {
            rules: [],
            documents: [],
            items: [],
            summary: {
                overallStatus: 'APPROVED',
                totalRequired: 0,
                uploadedRequired: 0,
                approvedRequired: 0,
                pendingRequired: 0,
                rejectedRequired: 0,
                missingRequired: 0,
                allRequiredUploaded: true,
                allRequiredApproved: true,
                blockingDocuments: [],
            },
        };
    }

    // Validate Personal Details completeness
    const isPlaceholderDob = (dob) => {
        if (!dob) return true;
        const d = new Date(dob);
        if (isNaN(d.getTime())) return true;
        return d.getUTCFullYear() === 2000 && d.getUTCMonth() === 0 && d.getUTCDate() === 1;
    };

    const isPlaceholderName = (name) => {
        if (!name || typeof name !== 'string') return true;
        const trimmed = name.trim().toLowerCase();
        return trimmed === '' || trimmed === 'driver' || trimmed === 'new driver';
    };

    const effectiveProfilePic = (driver.profilePic || driver.user?.profileImage || '').trim();
    const hasFirstName = !isPlaceholderName(driver.firstName);
    const hasLastName = Boolean(driver.lastName && driver.lastName.trim().length > 0);
    const hasProfilePic = Boolean(effectiveProfilePic.length > 0);
    const hasDob = !isPlaceholderDob(driver.dateOfBirth);
    const hasGender = Boolean(driver.gender);
    const hasContact = Boolean(driver.user?.phoneNo || driver.user?.email);

    const missingPersonalFields = [];
    if (!hasFirstName) missingPersonalFields.push('First Name');
    if (!hasLastName) missingPersonalFields.push('Last Name');
    if (!hasProfilePic) missingPersonalFields.push('Profile Picture');
    if (!hasDob) missingPersonalFields.push('Date of Birth');
    if (!hasContact) missingPersonalFields.push('Phone or Email');

    const isPersonalDetailsCompleted = Boolean(
        hasFirstName &&
        hasLastName &&
        hasProfilePic &&
        hasDob &&
        hasGender &&
        hasContact
    );

    let personalStatus = 'IN_PROGRESS';
    let isPersonalCompleted = false;

    if (personalDocState.summary.rejectedRequired > 0) {
        personalStatus = 'REJECTED';
        isPersonalCompleted = false;
    } else if (!isPersonalDetailsCompleted) {
        personalStatus = 'IN_PROGRESS';
        isPersonalCompleted = false;
    } else if (personalDocState.summary.allRequiredApproved) {
        personalStatus = 'APPROVED';
        isPersonalCompleted = true;
    } else if (personalDocState.summary.allRequiredUploaded) {
        personalStatus = 'SUBMITTED';
        isPersonalCompleted = true;
    } else if (personalDocState.summary.uploadedRequired > 0) {
        personalStatus = 'IN_PROGRESS';
        isPersonalCompleted = false;
    } else {
        personalStatus = 'IN_PROGRESS';
        isPersonalCompleted = personalDocState.summary.totalRequired === 0 && isPersonalDetailsCompleted;
    }

    // ==========================================
    // STEP 2: Vehicle Details & Documents
    // ==========================================
    const driverVehicle = await tx.driverVehicle.findFirst({
        where: { driverId },
        include: {
            vehicleCategory: {
                select: {
                    id: true,
                    name: true,
                    // superType: true,
                    // icon: true,
                    vehicleType: true,
                    vehicleIcon: true,
                    vehicleImage: true,
                    seatingCapacity: true,
                },
            },
        },
        orderBy: [
            { isDefault: 'desc' },
            { createdAt: 'desc' },
        ],
    });

    let vehicleDetails = null;
    let vehicleDocState = null;
    let vehicleStatus = 'NOT_STARTED';
    let isVehicleCompleted = false;

    if (driverVehicle) {
        if (resolvedMerchantId) {
            vehicleDocState = await getMerchantDocumentState({
                merchantId: resolvedMerchantId,
                ownerId: driverVehicle.driverVehicleId,
                targetType: 'VEHICLE',
                tx,
                filters: {
                    vehicleCategoryId: driverVehicle.vehicleCategoryId,
                },
                approvedAt,
            });
        }

        if (!vehicleDocState || !vehicleDocState.items || vehicleDocState.items.length === 0) {
            vehicleDocState = await getDriverVehicleDocumentState(driverVehicle.driverVehicleId, tx);
        }

        if (!vehicleDocState) {
            vehicleDocState = {
                rules: [],
                documents: [],
                items: [],
                summary: {
                    overallStatus: 'APPROVED',
                    totalRequired: 0,
                    uploadedRequired: 0,
                    approvedRequired: 0,
                    pendingRequired: 0,
                    rejectedRequired: 0,
                    missingRequired: 0,
                    allRequiredUploaded: true,
                    allRequiredApproved: true,
                    blockingDocuments: [],
                },
            };
        }

        const categorySuperType = vehicleTypeToSuperTypeMap[driverVehicle.vehicleCategory?.vehicleType] || 'CAR';
        const categoryIcon = driverVehicle.vehicleCategory?.vehicleIcon || driverVehicle.vehicleCategory?.vehicleImage || null;

        vehicleDetails = {
            driverVehicleId: driverVehicle.driverVehicleId,
            vehicleCategoryId: driverVehicle.vehicleCategoryId,
            categoryName: driverVehicle.vehicleCategory?.name || null,
            superType: categorySuperType,
            category: driverVehicle.vehicleCategory ? {
                ...driverVehicle.vehicleCategory,
                superType: categorySuperType,
                icon: categoryIcon,
            } : null,
            brandName: driverVehicle.brandName || null,
            modelName: driverVehicle.modelName || null,
            vehicleNumber: driverVehicle.vehicleNumber,
            manufacturingYear: driverVehicle.manufacturingYear,
            color: driverVehicle.color || null,
            isDefault: driverVehicle.isDefault,
            isActiveForRide: driverVehicle.isActiveForRide,
            isOnlineEligible: driverVehicle.isOnlineEligible,
            approvalStatus: driverVehicle.approvalStatus,
            operationalStatus: driverVehicle.operationalStatus,
            rejectionReason: driverVehicle.rejectionReason || null,
        };

        if (driverVehicle.approvalStatus === 'APPROVED' && vehicleDocState.summary.allRequiredApproved) {
            vehicleStatus = 'APPROVED';
            isVehicleCompleted = true;
        } else if (driverVehicle.approvalStatus === 'REJECTED' || vehicleDocState.summary.rejectedRequired > 0) {
            vehicleStatus = 'REJECTED';
            isVehicleCompleted = false;
        } else if (vehicleDocState.summary.allRequiredUploaded) {
            vehicleStatus = 'SUBMITTED';
            isVehicleCompleted = true;
        } else if (vehicleDocState.summary.uploadedRequired > 0) {
            vehicleStatus = 'IN_PROGRESS';
            isVehicleCompleted = false;
        } else {
            vehicleStatus = 'IN_PROGRESS';
            isVehicleCompleted = vehicleDocState.summary.totalRequired === 0;
        }
    } else {
        if (resolvedMerchantId) {
            vehicleDocState = await getMerchantDocumentState({
                merchantId: resolvedMerchantId,
                ownerId: null,
                targetType: 'VEHICLE',
                tx,
            });
        }

        if (!vehicleDocState || !vehicleDocState.items || vehicleDocState.items.length === 0) {
            const configs = await getActiveVehicleDocumentConfigs(tx);
            const items = configs.map((config) =>
                formatDriverVehicleDocumentItem({
                    config,
                    document: null,
                    canEdit: true,
                    canResubmit: false,
                })
            );
            const requiredConfigs = configs.filter((c) => c.isRequired);

            vehicleDocState = {
                configs,
                documents: [],
                items,
                summary: {
                    overallStatus: 'NOT_UPLOADED',
                    totalRequired: requiredConfigs.length,
                    uploadedRequired: 0,
                    approvedRequired: 0,
                    pendingRequired: 0,
                    rejectedRequired: 0,
                    missingRequired: requiredConfigs.length,
                    allRequiredUploaded: requiredConfigs.length === 0,
                    allRequiredApproved: requiredConfigs.length === 0,
                    blockingDocuments: requiredConfigs.map((c) => ({
                        documentConfigId: c.documentConfigId,
                        name: c.name,
                        reason: 'Missing required document',
                    })),
                },
            };
        }
        vehicleStatus = 'NOT_STARTED';
        isVehicleCompleted = false;
    }

    // ==========================================
    // OVERALL PROGRESS & STATUS
    // ==========================================
    const normalizedDriverStatus = String(driver.status || '').trim().toUpperCase();
    const normalizedDriverOnboarding = String(driver.onboardingStatus || '').trim().toUpperCase();
    const isApproved = normalizedDriverStatus === 'ACTIVE' && normalizedDriverOnboarding === 'COMPLETED';

    let currentStep = 1;
    let currentStepName = 'PERSONAL';
    let overallStatus = 'IN_PROGRESS';

    if (isApproved) {
        currentStep = null;
        currentStepName = 'COMPLETED';
        overallStatus = 'COMPLETED';
    } else if (normalizedDriverOnboarding === 'REJECTED' || normalizedDriverStatus === 'SUSPENDED') {
        overallStatus = 'REJECTED';
        if (personalStatus === 'REJECTED') {
            currentStep = 1;
            currentStepName = 'PERSONAL';
        } else {
            currentStep = 2;
            currentStepName = 'VEHICLE';
        }
    } else if (!isPersonalCompleted) {
        currentStep = 1;
        currentStepName = 'PERSONAL';
        overallStatus = 'IN_PROGRESS';
    } else if (!isVehicleCompleted) {
        currentStep = 2;
        currentStepName = 'VEHICLE';
        overallStatus = 'IN_PROGRESS';
    } else {
        currentStep = null;
        currentStepName = 'PENDING_APPROVAL';
        overallStatus = 'PENDING_APPROVAL';
    }

    // Auto-sync driverProfile.onboardingStatus in database if in progress
    if (normalizedDriverOnboarding !== 'COMPLETED' && normalizedDriverOnboarding !== 'REJECTED') {
        let nextDbStatus = driver.onboardingStatus;
        if (!isPersonalCompleted && normalizedDriverOnboarding !== 'PERSONAL') {
            nextDbStatus = 'PERSONAL';
        } else if (isPersonalCompleted && !isVehicleCompleted && normalizedDriverOnboarding === 'PERSONAL') {
            nextDbStatus = 'VEHICLE';
        } else if (
            isPersonalCompleted &&
            isVehicleCompleted &&
            (driver.onboardingStatus === 'PERSONAL' || driver.onboardingStatus === 'VEHICLE')
        ) {
            nextDbStatus = 'PENDING';
        }

        if (nextDbStatus !== driver.onboardingStatus) {
            await tx.driverProfile.update({
                where: { driverId },
                data: { onboardingStatus: nextDbStatus },
            });
            driver.onboardingStatus = nextDbStatus;
        }
    }

    const isOnlineEligible = Boolean(
        isApproved &&
        !driver.isBlockedByAdmin &&
        driverVehicle?.approvalStatus === 'APPROVED' &&
        driverVehicle?.isActiveForRide
    );

    return {
        currentStep,
        currentStepName,
        onboardingStatus: driver.onboardingStatus,
        overallStatus,
        isApproved,
        isOnlineEligible,
        isMerchantOwned: Boolean(driver.isMerchantOwned),
        rejectionReason: driver.rejectionReason || null,
        steps: [
            {
                step: 1,
                key: 'PERSONAL',
                title: 'Personal Details & Documents',
                status: personalStatus,
                isCompleted: isPersonalCompleted,
                isMerchantOwned: Boolean(driver.isMerchantOwned),
                personalDetails: {
                    firstName: driver.firstName,
                    lastName: driver.lastName,
                    email: driver.user?.email || null,
                    phoneNo: driver.user?.phoneNo || null,
                    countryCode: driver.user?.countryCode || null,
                    dateOfBirth: driver.dateOfBirth,
                    gender: driver.gender,
                    profilePic: driver.profilePic || driver.user?.profileImage || null,
                    cityId: driver.cityId || null,
                    cityName: driver.city?.name || null,
                    isCompleted: isPersonalDetailsCompleted,
                    missingFields: missingPersonalFields,
                    isMerchantOwned: Boolean(driver.isMerchantOwned),
                },
                documentSummary: personalDocState.summary,
                documents: personalDocState.items,
            },
            {
                step: 2,
                key: 'VEHICLE',
                title: 'Vehicle Registration & Documents',
                status: vehicleStatus,
                isCompleted: isVehicleCompleted,
                vehicleDetails,
                documentSummary: vehicleDocState.summary,
                documents: vehicleDocState.items,
            },
        ],
    };
};
