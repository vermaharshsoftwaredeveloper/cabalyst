import { Router } from 'express';
import authMiddleware from './middlewares/auth.middleware.js';
import firebaseAuthMiddleware from './middlewares/firebaseAuth.middleware.js';
import { resolveMerchantContext, requireMerchantAppAccess, extractMerchantTenant } from './middlewares/merchant.middleware.js';
import { requireActiveAccount, requireAnyRole } from './middlewares/permission.middleware.js';
import { me, signOut } from './controller/user/auth/auth.controller.js';

 // admin routes

import adminPlanRoutes from './routes/admin/plan/plan.routes.js';
import adminDashboardRoutes from './routes/admin/dashboard/dashboard.routes.js';
import pushNotificationRouter from './routes/admin/notification/pushNotification.routes.js';
import vehicleCategoryRoutes from './routes/admin/vehicle/vehicleCategory.routes.js';
import manageMerchantsRoutes from './routes/admin/manageMerchants/manageMerchants.routes.js';
import adminBillingsRoutes from './routes/admin/billings/adminBillings.routes.js';
import rbacRoutes from './routes/admin/rbac/rbac.routes.js';
import merchantRoutes from './routes/merchant/merchant.routes.js';
import uploadRoutes from './routes/common/upload/upload.routes.js';
import webrtcRoutes from './routes/common/webrtc/webrtc.routes.js';
import paymentWebhookRoutes from './routes/common/paymentWebhook.routes.js';
import faqRoutes from './routes/common/faq/faq.routes.js';
import revenueRoutes from './routes/admin/revenue/revenue.routes.js';
import commissionRoutes from './routes/admin/commission/commission.routes.js';
import platformSettingRoutes from './routes/admin/setting/platformSetting.routes.js';
import adminSettingRoutes from './routes/admin/setting/adminSetting.routes.js';
import reportsRoutes from './routes/admin/reports/reports.routes.js';
import adminDocumentRoutes from './routes/admin/document/document.routes.js';
import adminAuthRoutes from './routes/admin/auth/adminAuth.routes.js';


// user routes

import userRoutes from './routes/user/user/user.routes.js';
import passengerRoutes from './routes/user/user/passenger.routes.js';
import authRoutes from './routes/user/auth/auth.routes.js';

import commonLocationRoutes from './routes/user/commonLocation/location.routes.js';

import profileRoutes from './routes/user/userProfile/profile.routes.js';
import contentRoutes from './routes/user/content/content.routes.js';
import enquiryRoutes from './routes/user/enquiry/enquiry.routes.js';
import publicLeadRoutes from './routes/public/lead/publicLead.routes.js';
import publicTourPackageRoutes from './routes/public/tourPackage/publicTourPackage.routes.js';
import tenantCmsRoutes from './routes/user/cms/tenantCms.routes.js';
import promoRoutes from './routes/user/promo/promo.routes.js';

import rideBookingRoutes from './routes/user/ride/rideBooking.routes.js';
import unifiedBookingRoutes from './routes/user/booking/unifiedBooking.routes.js';
import userPaymentRoutes from './routes/user/payment/userPayment.routes.js';
import userWalletRoutes from './routes/user/wallet/userWallet.routes.js';

import reviewRoutes from './routes/user/ride/review.routes.js';

import rideTimelineRoutes from './routes/user/ride/rideTimeline.routes.js';
import userPricingRoutes from './routes/user/pricing/userPricing.routes.js';
import airportRideRoutes from './routes/user/airport/airportRide.routes.js';
import rentalRideRoutes from './routes/user/rental/rentalRide.routes.js';
import outstationRideRoutes from './routes/user/outstation/outstationRide.routes.js';
import userVehicleRoutes from './routes/user/vehicle/userVehicle.routes.js';

// driver routes

import driverAuthRoutes from './routes/driver/auth/driverAuth.routes.js';
import driverProfileRoutes from './routes/driver/driverProfile/driverProfile.routes.js';
import driverStatusRoutes from './routes/driver/driverProfile/driverStatus.routes.js';

import driverVehicleRoutes from './routes/driver/vehicle/driverVehicle.routes.js';
import driverVehicleDocumentRoutes from './routes/driver/vehicle/driverVehicleDocument.routes.js';

import bookingRequestRoutes from './routes/driver/booking/bookingRequest.routes.js';

import driverBookingRoutes from './routes/driver/booking/driverBooking.routes.js';
import driverFinanceRoutes from './routes/driver/finance/driverFinance.routes.js';
import driverSafetyRoutes from './routes/driver/safety/driverSafety.routes.js';
import driverBankDetailsRoutes from './routes/driver/bankDetails/driverBankDetails.routes.js';
import driverSettingsRoutes from './routes/driver/settings/driverSettings.routes.js';
import driverReferralRoutes from './routes/driver/referral/driverReferral.routes.js';
import driverDocumentRoutes from './routes/driver/document/driverDocument.routes.js';
import driverSubscriptionRoutes from './routes/driver/subscription/driverSubscription.routes.js';
import driverMilestoneRoutes from './routes/driver/milestone/driverMilestone.routes.js';
import driverBannerRoutes from './routes/driver/banner/driverBanner.routes.js';


// parcel routes

import parcelBookingRoutes from './routes/user/parcel/parcelBooking.routes.js';



const router = Router();
const adminOnly = [authMiddleware, requireActiveAccount(), requireAnyRole(['ADMIN', 'SUPER_ADMIN', 'STAFF'])];
const driverOnly = [authMiddleware, requireActiveAccount(), requireAnyRole(['DRIVER'])];
const driverAppOnly = [
    ...driverOnly,
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
];
const driverAccountGate = [
    authMiddleware,
    requireAnyRole(['DRIVER']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
];
const authenticatedUser = [firebaseAuthMiddleware];


///------------------------- admin routes ----------------------------

router.use("/dashboard", ...adminOnly, adminDashboardRoutes);
router.use("/plan", ...adminOnly, adminPlanRoutes);
router.use("/notification", ...adminOnly, pushNotificationRouter);
router.use("/vehicleCategory", vehicleCategoryRoutes);
router.use("/manageMerchants", ...adminOnly, manageMerchantsRoutes);
router.use("/billings", ...adminOnly, adminBillingsRoutes);
router.use("/rbac", ...adminOnly, rbacRoutes);
router.use("/revenue", ...adminOnly, revenueRoutes);
router.use("/commission", ...adminOnly, commissionRoutes);
router.use("/setting", ...adminOnly, platformSettingRoutes);
router.use("/admin-settings", ...adminOnly, adminSettingRoutes);
router.use("/reports", ...adminOnly, reportsRoutes);
router.use("/document", ...adminOnly, adminDocumentRoutes);
router.get(['/admin/auth/me', '/aadmin/auth/me'], ...adminOnly, me);
router.post(['/admin/auth/logout', '/aadmin/auth/logout'], ...adminOnly, signOut);
router.use("/admin/auth", adminAuthRoutes);

router.use('/merchant', merchantRoutes);
router.use('/upload', uploadRoutes);
router.use('/webrtc', webrtcRoutes);
router.use('/payment/webhook', paymentWebhookRoutes);
router.use('/faqs', faqRoutes);


///------------------------- user routes ----------------------------

router.use("/user/vehicle", userVehicleRoutes);
router.use("/auth", authRoutes);
router.use("/user/auth", authRoutes);
router.use("/user/location", commonLocationRoutes);
router.use("/user", ...authenticatedUser, userRoutes);
router.use("/passenger", ...authenticatedUser, passengerRoutes);


router.use("/location", commonLocationRoutes);

router.use(["/profile", "/user/profile", "/passenger/profile"], ...authenticatedUser, profileRoutes);
router.use("/content",contentRoutes);
router.use("/enquiry", enquiryRoutes);
router.use(["/public/lead", "/lead"], publicLeadRoutes);
router.use(["/public/tour-packages", "/tour-packages"], publicTourPackageRoutes);
router.use("/promo", ...authenticatedUser, promoRoutes);

router.use("/ride", rideBookingRoutes);
router.use(["/booking", "/user/booking", "/passenger/booking"], unifiedBookingRoutes);
router.use("/payment", userPaymentRoutes);
router.use("/wallet", userWalletRoutes);
router.use("/rideTimeline", ...authenticatedUser, rideTimelineRoutes);
router.use("/pricingLookup", userPricingRoutes);
router.use("/review", reviewRoutes);
router.use("/airport", airportRideRoutes);
router.use("/rental", rentalRideRoutes);
router.use("/outstation", outstationRideRoutes);
router.use("/vehicle", userVehicleRoutes);

router.use("/cms/tenant-cms", tenantCmsRoutes);

///------------------------- driver routes ----------------------------

router.use("/driver/auth", driverAuthRoutes);
router.use("/driver", driverProfileRoutes);

router.use("/driverStatus", ...driverAppOnly, driverStatusRoutes);

router.use("/driverVehicle", ...driverAccountGate, driverVehicleRoutes);
router.use("/driverVehicleDocument", ...driverAccountGate, driverVehicleDocumentRoutes);

router.use("/bookingRequest",bookingRequestRoutes);

router.use(["/driverBooking", "/driver/booking"], driverBookingRoutes);

router.use(["/driverFinance", "/driver/finance"], ...driverAppOnly, driverFinanceRoutes);

router.use("/driverSafety", ...driverAppOnly, driverSafetyRoutes);

router.use("/driverBankDetails", ...driverAppOnly, driverBankDetailsRoutes);

router.use("/driverSettings", ...driverAppOnly, driverSettingsRoutes);

router.use("/driverReferral", ...driverAppOnly, driverReferralRoutes);

router.use(["/driverDocument", "/driver/document"], ...driverAccountGate, driverDocumentRoutes);
router.use("/driverSubscription", ...driverAppOnly, driverSubscriptionRoutes);
router.use(["/driverMilestone", "/driver/milestone"], ...driverAppOnly, driverMilestoneRoutes);
router.use(["/driverBanner", "/driver/banner", "/driver/banners"], ...driverAppOnly, driverBannerRoutes);


// user parcel routes

router.use("/parcel", parcelBookingRoutes);

///========================= MULTI-TENANT USER & DRIVER ROUTES (/v1/:merchantId) =========================
const tenantRouter = Router({ mergeParams: true });

// tenant user routes
tenantRouter.use("/auth", authRoutes);
tenantRouter.use("/user/auth", authRoutes);
tenantRouter.use("/user/location", commonLocationRoutes);
tenantRouter.use("/user", ...authenticatedUser, userRoutes);
tenantRouter.use("/passenger", ...authenticatedUser, passengerRoutes);
tenantRouter.use("/location", commonLocationRoutes);
tenantRouter.use(["/profile", "/user/profile", "/passenger/profile"], ...authenticatedUser, profileRoutes);
tenantRouter.use("/content", contentRoutes);
tenantRouter.use("/enquiry", enquiryRoutes);
tenantRouter.use(["/public/lead", "/lead"], publicLeadRoutes);
tenantRouter.use(["/public/tour-packages", "/tour-packages"], publicTourPackageRoutes);
tenantRouter.use("/cms", tenantCmsRoutes);
tenantRouter.use("/promo", ...authenticatedUser, promoRoutes);
tenantRouter.use("/ride", rideBookingRoutes);
tenantRouter.use(["/booking", "/user/booking", "/passenger/booking"], unifiedBookingRoutes);
tenantRouter.use("/payment", userPaymentRoutes);
tenantRouter.use("/wallet", userWalletRoutes);
tenantRouter.use("/rideTimeline", ...authenticatedUser, rideTimelineRoutes);
tenantRouter.use("/pricingLookup", userPricingRoutes);
tenantRouter.use("/review", reviewRoutes);
tenantRouter.use("/airport", airportRideRoutes);
tenantRouter.use("/rental", rentalRideRoutes);
tenantRouter.use("/outstation", outstationRideRoutes);
tenantRouter.use("/vehicle", userVehicleRoutes);
tenantRouter.use("/parcel", parcelBookingRoutes);

// tenant driver routes
tenantRouter.use("/driver/auth", driverAuthRoutes);
tenantRouter.use("/driver", driverProfileRoutes);
tenantRouter.use("/driverStatus", ...driverAppOnly, driverStatusRoutes);
tenantRouter.use("/driverVehicle", ...driverAccountGate, driverVehicleRoutes);
tenantRouter.use("/driverVehicleDocument", ...driverAccountGate, driverVehicleDocumentRoutes);
tenantRouter.use("/bookingRequest", bookingRequestRoutes);
tenantRouter.use(["/driverBooking", "/driver/booking"], driverBookingRoutes);
tenantRouter.use(["/driverFinance", "/driver/finance"], ...driverAppOnly, driverFinanceRoutes);
tenantRouter.use("/driverSafety", ...driverAppOnly, driverSafetyRoutes);
tenantRouter.use("/driverBankDetails", ...driverAppOnly, driverBankDetailsRoutes);
tenantRouter.use("/driverSettings", ...driverAppOnly, driverSettingsRoutes);
tenantRouter.use("/driverReferral", ...driverAppOnly, driverReferralRoutes);
tenantRouter.use(["/driverDocument", "/driver/document"], ...driverAccountGate, driverDocumentRoutes);
tenantRouter.use("/driverSubscription", ...driverAppOnly, driverSubscriptionRoutes);
tenantRouter.use(["/driverMilestone", "/driver/milestone"], ...driverAppOnly, driverMilestoneRoutes);
tenantRouter.use(["/driverBanner", "/driver/banner", "/driver/banners"], ...driverAppOnly, driverBannerRoutes);
tenantRouter.use("/vehicleCategory", vehicleCategoryRoutes);
tenantRouter.use("/webrtc", webrtcRoutes);
tenantRouter.use("/faqs", faqRoutes);

router.use("/:merchantId", extractMerchantTenant, tenantRouter);

export default router;






