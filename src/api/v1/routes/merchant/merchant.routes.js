import express from 'express';
import merchantAuthRoutes from './auth/merchantAuth.routes.js';
import merchantDashboardRoutes from './dashboard/merchantDashboard.routes.js';
import merchantBookingsRoutes from './bookings/merchantBookings.routes.js';
import merchantVehiclesRoutes from './vehicles/merchantVehicles.routes.js';
import merchantUsersRoutes from './users/merchantUsers.routes.js';
import merchantDriversRoutes from './drivers/merchantDrivers.routes.js';
import merchantDocumentRulesRoutes from './documentRules/merchantDocumentRules.routes.js';
import merchantPromotionalRoutes from './promotional/promotional.routes.js';
import merchantAuditRoutes from './audit/merchantAudit.routes.js';
import merchantPricingRoutes from './pricing/pricing.routes.js';
import merchantInfoPageRoutes from './infoPages/infoPage.routes.js';
import merchantAccessRoutes from './access/merchantAccess.routes.js';
import merchantAnalyticsRoutes from './analytics/analytics.routes.js';
import merchantNotificationRoutes from './notification/pushNotification.routes.js';
import merchantSubscriptionRoutes from './subscription/merchantSubscription.routes.js';
import merchantWalletRoutes from './wallet/merchantWallet.routes.js';
import merchantDriverSubscriptionRoutes from './driverSubscription/merchantDriverSubscription.routes.js';
import merchantRbacRoutes from './rbac/merchantRbac.routes.js';
import merchantBillingRoutes from './billing/merchantBilling.routes.js';
import merchantReportsRoutes from './reports/merchantReports.routes.js';
import merchantPaymentsRoutes from './payments/merchantPayments.routes.js';
import merchantSettingRoutes from './setting/merchantSetting.routes.js';
import merchantRevenueSettingRoutes from './revenueSetting/merchantRevenueSetting.routes.js';
import merchantCmsRoutes from './cms/merchantCms.routes.js';
import merchantCashCollectionRoutes from './cashCollection/merchantCashCollection.routes.js';
import merchantLeadRoutes from './lead/merchantLead.routes.js';
import merchantTourPackageRoutes from './tourPackage/tourPackage.routes.js';
import merchantIntercityRouteRoutes from './route/merchantRoute.routes.js';
import merchantStorageRoutes from './storage/merchantStorage.routes.js';

import {
    merchantCountryDirectoryRouter,
    merchantStateDirectoryRouter,
    merchantCityDirectoryRouter,
    merchantAirportDirectoryRouter,
} from './directory/merchantDirectory.routes.js';
import marketCountryRoutes from '../admin/marketCountry/marketCountry.routes.js';
import languageDirectoryRoutes from '../admin/languageDirectory/languageDirectory.routes.js';
import zoneRoutes from '../../zone/zone.routes.js';
import geofenceRoutes from '../admin/geofence/geofence.routes.js';

import revenueRoutes from '../admin/revenue/revenue.routes.js';
import commissionRoutes from '../admin/commission/commission.routes.js';
import adminRuleRouter from '../admin/promocode/adminRule.routes.js';

const router = express.Router();

router.use('/auth', merchantAuthRoutes);
router.use('/dashboard', merchantDashboardRoutes);
router.use('/bookings', merchantBookingsRoutes);
router.use('/vehicles', merchantVehiclesRoutes);
router.use('/users', merchantUsersRoutes);
router.use('/drivers', merchantDriversRoutes);
router.use('/document-rules', merchantDocumentRulesRoutes);
router.use('/promotional', merchantPromotionalRoutes);
router.use('/audit-logs', merchantAuditRoutes);
router.use('/pricing', merchantPricingRoutes);
router.use('/infoPage', merchantInfoPageRoutes);
router.use('/access', merchantAccessRoutes);
router.use('/analytics', merchantAnalyticsRoutes);
router.use('/notification', merchantNotificationRoutes);
router.use('/subscription', merchantSubscriptionRoutes);
router.use('/wallet', merchantWalletRoutes);
router.use('/driver-subscriptions', merchantDriverSubscriptionRoutes);
router.use('/rbac', merchantRbacRoutes);
router.use('/billing', merchantBillingRoutes);
router.use('/reports', merchantReportsRoutes);
router.use('/payments', merchantPaymentsRoutes);
router.use('/settings', merchantSettingRoutes);
router.use('/revenueSetting', merchantRevenueSettingRoutes);
router.use('/cms', merchantCmsRoutes);
router.use('/cash-collection', merchantCashCollectionRoutes);
router.use('/leads', merchantLeadRoutes);
router.use('/tour-packages', merchantTourPackageRoutes);
router.use('/routes', merchantIntercityRouteRoutes);
router.use('/storage', merchantStorageRoutes);

router.use('/countryDirectory', merchantCountryDirectoryRouter);
router.use('/cityDirectory', merchantCityDirectoryRouter);
router.use('/stateDirectory', merchantStateDirectoryRouter);
router.use('/airportDirectory', merchantAirportDirectoryRouter);
router.use('/marketCountry', marketCountryRoutes);
router.use('/languageDirectory', languageDirectoryRoutes);
router.use('/zone', zoneRoutes);
router.use('/zones', geofenceRoutes);

router.use('/revenue', revenueRoutes);
router.use('/commission', commissionRoutes);
router.use('/adminRule', adminRuleRouter);

export default router;
