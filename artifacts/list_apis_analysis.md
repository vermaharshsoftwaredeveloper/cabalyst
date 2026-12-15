# Rideswift SaaS Backend - List & Get All APIs Audit Report

This report contains a comprehensive scan of all `GET` List/Get-All APIs across the **Merchant Side**, **User (Passenger) Side**, and **Driver Side**.
Each API has been analyzed for the presence of **Pagination**, **Search**, **Date Range Filters (`fromDate` to `toDate`)**, and other query filters, along with a description of its purpose.

---

## MERCHANT SIDE APIs (Total: 63 APIs)

| Endpoint Path | Pagination | Search | `fromDate` / `toDate` | Other Filters | Purpose / Why Created |
| :--- | :---: | :---: | :---: | :--- | :--- |
| `/api/v1/merchant/access/audit-logs` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `role`, `active`, `merchantId` | List merchant access audit logs - Manage / view merchantAccess list. |
| `/api/v1/merchant/access/grants` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `role`, `active`, `merchantId` | List merchant access grants - Manage / view merchantAccess list. |
| `/api/v1/merchant/analytics/drivers` | ❌ No | ❌ No | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `role`, `assigned`, `active`, `cityId`, `merchantId` | Get drivers analytics - Manage / view analytics list. |
| `/api/v1/merchant/analytics/export` | ❌ No | ❌ No | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `role`, `assigned`, `active`, `cityId`, `merchantId` | Export analytics - Manage / view analytics list. |
| `/api/v1/merchant/audit/` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `role`, `merchantId` | List merchant audit logs - Manage / view merchantAudit list. |
| `/api/v1/merchant/billing/invoices` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `merchantId` | Get billing invoices - Manage / view merchantBilling list. |
| `/api/v1/merchant/billing/invoices/export` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `merchantId` | Export billing invoices - Manage / view merchantBilling list. |
| `/api/v1/merchant/billing/overview` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `merchantId` | Billing & Accounts routes |
| `/api/v1/merchant/billing/payouts` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `merchantId` | Get billing payouts - Manage / view merchantBilling list. |
| `/api/v1/merchant/billing/settlements` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `merchantId` | Get billing settlements - Manage / view merchantBilling list. |
| `/api/v1/merchant/bookings/export` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `assigned`, `cityId`, `merchantId` | Export bookings - Manage / view merchantBookings list. |
| `/api/v1/merchant/bookings/get-all` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `assigned`, `cityId`, `merchantId` | Get all bookings - Manage / view merchantBookings list. |
| `/api/v1/merchant/bookings/scheduled/get-all` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `assigned`, `cityId`, `merchantId` | Get scheduled bookings - Manage / view merchantBookings list. |
| `/api/v1/merchant/documentRules/get-all` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `active`, `merchantId` | Get all merchant document rules - Manage / view merchantDocumentRules list. |
| `/api/v1/merchant/drivers/export` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `role`, `active`, `cityId`, `merchantId` | Export manage drivers - Manage / view merchantDrivers list. |
| `/api/v1/merchant/drivers/get-all` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `role`, `active`, `cityId`, `merchantId` | Get all manage drivers - Manage / view merchantDrivers list. |
| `/api/v1/merchant/drivers/ride-history` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `role`, `active`, `cityId`, `merchantId` | Get manage driver ride history - Manage / view merchantDrivers list. |
| `/api/v1/merchant/drivers/ride-history/export` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `role`, `active`, `cityId`, `merchantId` | Export manage driver ride history - Manage / view merchantDrivers list. |
| `/api/v1/merchant/drivers/wallet-transactions` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `role`, `active`, `cityId`, `merchantId` | Get manage driver wallet transactions - Manage / view merchantDrivers list. |
| `/api/v1/merchant/drivers/wallet-transactions/export` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `role`, `active`, `cityId`, `merchantId` | Export manage driver wallet transactions - Manage / view merchantDrivers list. |
| `/api/v1/merchant/infoPages/all` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `role`, `merchantId` | Merchant info page controller.get all info pages - Manage / view infoPage list. |
| `/api/v1/merchant/notification/all` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `role`, `merchantId` | Get all notifications list |
| `/api/v1/merchant/payments/export` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `role`, `active`, `merchantId` | Export payments - Manage / view merchantPayments list. |
| `/api/v1/merchant/payments/overview` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `role`, `active`, `merchantId` | Get payments overview - Manage / view merchantPayments list. |
| `/api/v1/merchant/payments/transactions` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `role`, `active`, `merchantId` | Get payments transactions - Manage / view merchantPayments list. |
| `/api/v1/merchant/pricing/catalog` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `active`, `cityId`, `merchantId` | Get pricing catalog - Manage / view pricing list. |
| `/api/v1/merchant/pricing/list` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `active`, `cityId`, `merchantId` | Get all pricing - Manage / view pricing list. |
| `/api/v1/merchant/pricing/template` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `active`, `cityId`, `merchantId` | Get pricing template - Manage / view pricing list. |
| `/api/v1/merchant/promotional/banner/get-all` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `active`, `merchantId` | Get all banners - Manage / view banner list. |
| `/api/v1/merchant/promotional/milestone/achievements` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `active`, `merchantId` | Get milestone history - Manage / view milestone list. |
| `/api/v1/merchant/promotional/milestone/history` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `active`, `merchantId` | Get milestone history - Manage / view milestone list. |
| `/api/v1/merchant/promotional/milestone/list` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `active`, `merchantId` | List milestone rules - Manage / view milestone list. |
| `/api/v1/merchant/promotional/promocode/get-all` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `active`, `cityId`, `merchantId` | Get all promo codes - Manage / view promocode list. |
| `/api/v1/merchant/promotional/referral/history` | ❌ No | ❌ No | ❌ No Date Filters | `status`, `type`, `merchantId` | Get referral usage history - Manage / view referral list. |
| `/api/v1/merchant/promotional/referral/usage-history` | ❌ No | ❌ No | ❌ No Date Filters | `status`, `type`, `merchantId` | Get referral usage history - Manage / view referral list. |
| `/api/v1/merchant/promotional/reward/history` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `role`, `merchantId` | Get reward history - Manage / view reward list. |
| `/api/v1/merchant/promotional/reward/settings` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `role`, `merchantId` | Get reward settings - Manage / view reward list. |
| `/api/v1/merchant/promotional/reward/transactions` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `role`, `merchantId` | Get reward history - Manage / view reward list. |
| `/api/v1/merchant/rbac/audit-logs` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `role`, `assigned`, `active`, `merchantId` | Audit Log APIs |
| `/api/v1/merchant/rbac/audit-logs/export` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `role`, `assigned`, `active`, `merchantId` | Export admin audit logs - Manage / view merchantRbac list. |
| `/api/v1/merchant/rbac/roles` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `role`, `assigned`, `active`, `merchantId` | Role/Group APIs |
| `/api/v1/merchant/rbac/users` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `role`, `assigned`, `active`, `merchantId` | List admin users - Manage / view merchantRbac list. |
| `/api/v1/merchant/reports/cancelled` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `active`, `merchantId` | Get cancelled report - Manage / view merchantReports list. |
| `/api/v1/merchant/reports/drivers` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `active`, `merchantId` | Get drivers report - Manage / view merchantReports list. |
| `/api/v1/merchant/reports/export` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `active`, `merchantId` | Export report - Manage / view merchantReports list. |
| `/api/v1/merchant/reports/promocodes` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `active`, `merchantId` | Get promocodes report - Manage / view merchantReports list. |
| `/api/v1/merchant/reports/referrals` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `active`, `merchantId` | Get referrals report - Manage / view merchantReports list. |
| `/api/v1/merchant/reports/revenue` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `active`, `merchantId` | Get revenue report - Manage / view merchantReports list. |
| `/api/v1/merchant/reports/trips` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `active`, `merchantId` | Get trips report - Manage / view merchantReports list. |
| `/api/v1/merchant/users/export` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `role`, `active`, `cityId`, `merchantId` | Export manage users - Manage / view merchantUsers list. |
| `/api/v1/merchant/users/get-all` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `role`, `active`, `cityId`, `merchantId` | Get all manage users - Manage / view merchantUsers list. |
| `/api/v1/merchant/users/ride-history` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `role`, `active`, `cityId`, `merchantId` | Get manage user ride history - Manage / view merchantUsers list. |
| `/api/v1/merchant/users/ride-history/export` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `role`, `active`, `cityId`, `merchantId` | Export manage user ride history - Manage / view merchantUsers list. |
| `/api/v1/merchant/users/wallet-transactions` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `role`, `active`, `cityId`, `merchantId` | Get manage user wallet transactions - Manage / view merchantUsers list. |
| `/api/v1/merchant/users/wallet-transactions/export` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `role`, `active`, `cityId`, `merchantId` | Export manage user wallet transactions - Manage / view merchantUsers list. |
| `/api/v1/merchant/vehicles/categories` | ✅ Yes | ✅ Yes | ⚠️ Only `toDate` Present | `status`, `type`, `assigned`, `active`, `cityId`, `merchantId` | Get merchant vehicle categories - Manage / view merchantVehicles list. |
| `/api/v1/merchant/vehicles/category-suggestions` | ✅ Yes | ✅ Yes | ⚠️ Only `toDate` Present | `status`, `type`, `assigned`, `active`, `cityId`, `merchantId` | Get category suggestions - Manage / view merchantVehicles list. |
| `/api/v1/merchant/vehicles/create-config` | ✅ Yes | ✅ Yes | ⚠️ Only `toDate` Present | `status`, `type`, `assigned`, `active`, `cityId`, `merchantId` | Get merchant vehicle create config - Manage / view merchantVehicles list. |
| `/api/v1/merchant/vehicles/export` | ✅ Yes | ✅ Yes | ⚠️ Only `toDate` Present | `status`, `type`, `assigned`, `active`, `cityId`, `merchantId` | Export merchant vehicles - Manage / view merchantVehicles list. |
| `/api/v1/merchant/vehicles/get-all` | ✅ Yes | ✅ Yes | ⚠️ Only `toDate` Present | `status`, `type`, `assigned`, `active`, `cityId`, `merchantId` | Get all merchant vehicles - Manage / view merchantVehicles list. |
| `/api/v1/merchant/wallet/overview` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `merchantId` | Wallet & API Usage routes |
| `/api/v1/merchant/wallet/token-usage` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `merchantId` | Get merchant token usage - Manage / view merchantWallet list. |
| `/api/v1/merchant/wallet/transactions` | ✅ Yes | ✅ Yes | ✅ Both (`fromDate` & `toDate` Present) | `status`, `type`, `merchantId` | Get merchant wallet transactions - Manage / view merchantWallet list. |

---

## USER SIDE APIs (Total: 25 APIs)

| Endpoint Path | Pagination | Search | `fromDate` / `toDate` | Other Filters | Purpose / Why Created |
| :--- | :---: | :---: | :---: | :--- | :--- |
| `/api/v1/airport/history` | ❌ No | ✅ Yes | ❌ No Date Filters | `status`, `type`, `assigned`, `active`, `cityId`, `merchantId` | Get airport ride history - Manage / view airportRide list. |
| `/api/v1/content/pages` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `merchantId` | Get published content pages - Manage / view content list. |
| `/api/v1/location/cities` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `cityId` | Get all cities - Manage / view location list. |
| `/api/v1/location/recent-addresses` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `cityId` | Get recent addresses - Manage / view location list. |
| `/api/v1/location/states` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `cityId` | GET all states and cities also by :id |
| `/api/v1/location/states/:stateId/cities` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `cityId` | Get cities by state id - Manage / view location list. |
| `/api/v1/outstation/history` | ❌ No | ✅ Yes | ❌ No Date Filters | `status`, `type`, `active`, `cityId`, `merchantId` | Get outstation ride history - Manage / view outstationRide list. |
| `/api/v1/parcel/history` | ❌ No | ✅ Yes | ❌ No Date Filters | `status`, `type`, `assigned`, `cityId`, `merchantId` | Get parcel history - Manage / view parcelBooking list. |
| `/api/v1/passenger/referral` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `role`, `merchantId` | Get passenger referral summary - Manage / view passenger list. |
| `/api/v1/passenger/referral/summary` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `role`, `merchantId` | Get passenger referral summary - Manage / view passenger list. |
| `/api/v1/profile/` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `role`, `active` | Me controller - Manage / view profile list. |
| `/api/v1/profile/emergency-contacts` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `role`, `active` | emergency contact APIs |
| `/api/v1/profile/locations` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `role`, `active` | Get favorite locations - Manage / view profile list. |
| `/api/v1/profile/notifications` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `role`, `active` | notifications api |
| `/api/v1/profile/notifications/unread-count` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `role`, `active` | Get unread count - Manage / view profile list. |
| `/api/v1/profile/payment-methods` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `role`, `active` | Get payment methods - Manage / view profile list. |
| `/api/v1/profile/reward/history` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `role`, `active` | Get reward history - Manage / view profile list. |
| `/api/v1/profile/settings` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `role`, `active` | settings APIs |
| `/api/v1/profile/wallet` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `role`, `active` | Get wallet - Manage / view profile list. |
| `/api/v1/profile/wallet/history` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `role`, `active` | Get wallet history - Manage / view profile list. |
| `/api/v1/rental/history` | ❌ No | ✅ Yes | ❌ No Date Filters | `status`, `type`, `active`, `cityId`, `merchantId` | Get rental ride history - Manage / view rentalRide list. |
| `/api/v1/review/:targetType/:targetId` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `role` | Get reviews by target - Manage / view review list. |
| `/api/v1/ride/active` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `active`, `cityId`, `merchantId` | Get active booking - Manage / view rideBooking list. |
| `/api/v1/ride/history` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `active`, `cityId`, `merchantId` | Get booking history - Manage / view rideBooking list. |
| `/api/v1/ride/scheduled` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `active`, `cityId`, `merchantId` | Get scheduled ride - Manage / view rideBooking list. |

---

## DRIVER SIDE APIs (Total: 23 APIs)

| Endpoint Path | Pagination | Search | `fromDate` / `toDate` | Other Filters | Purpose / Why Created |
| :--- | :---: | :---: | :---: | :--- | :--- |
| `/api/v1/bookingRequest/` | ❌ No | ✅ Yes | ❌ No Date Filters | `status`, `type`, `role`, `assigned`, `active`, `merchantId` | Get all driver booking requests - Manage / view bookingRequest list. |
| `/api/v1/driver/` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `role`, `active`, `cityId`, `merchantId` | Get all drivers - Manage / view driverProfile list. |
| `/api/v1/driver/me` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `role`, `active`, `cityId`, `merchantId` | Get driver me - Manage / view driverProfile list. |
| `/api/v1/driver/summary` | ✅ Yes | ✅ Yes | ❌ No Date Filters | `status`, `type`, `role`, `active`, `cityId`, `merchantId` | Get driver summary - Manage / view driverProfile list. |
| `/api/v1/driverBooking/active` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `active` | Get driver active booking - Manage / view driverBooking list. |
| `/api/v1/driverBooking/cancellation-reasons` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `active` | Get driver cancellation reasons - Manage / view driverBooking list. |
| `/api/v1/driverBooking/history` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `active` | Get driver booking history - Manage / view driverBooking list. |
| `/api/v1/driverBooking/scheduled` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `active` | Get driver scheduled booking - Manage / view driverBooking list. |
| `/api/v1/driverDocument/` | ❌ No | ❌ No | ❌ No Date Filters | `status`, `type`, `role`, `active`, `merchantId` | Get driver documents - Manage / view driverDocument list. |
| `/api/v1/driverFinance/earnings/recent` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `merchantId` | Get driver recent earnings - Manage / view driverFinance list. |
| `/api/v1/driverFinance/earnings/summary` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `merchantId` | Get driver earnings summary - Manage / view driverFinance list. |
| `/api/v1/driverFinance/reward/history` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `merchantId` | Get driver reward history - Manage / view driverFinance list. |
| `/api/v1/driverFinance/wallet` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `merchantId` | Get driver wallet - Manage / view driverFinance list. |
| `/api/v1/driverFinance/wallet/history` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `merchantId` | Get driver wallet history - Manage / view driverFinance list. |
| `/api/v1/driverReferral/` | ❌ No | ✅ Yes | ❌ No Date Filters | `status`, `type`, `merchantId` | Get driver referral summary - Manage / view driverReferral list. |
| `/api/v1/driverSafety/alerts` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `active` | Get driver safety alerts - Manage / view driverSafety list. |
| `/api/v1/driverSafety/alerts/history` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `active` | Get driver safety alert history - Manage / view driverSafety list. |
| `/api/v1/driverSafety/contacts` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `active` | Get driver safety contacts - Manage / view driverSafety list. |
| `/api/v1/driverSettings/` | ❌ No | ❌ No | ❌ No Date Filters | `status`, `type`, `active` | Get driver settings - Manage / view driverSettings list. |
| `/api/v1/driverStatus/` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `active` | Get driver status - Manage / view driverStatus list. |
| `/api/v1/driverStatus/activity` | ✅ Yes | ❌ No | ❌ No Date Filters | `status`, `type`, `active` | Get driver status activity - Manage / view driverStatus list. |
| `/api/v1/driverVehicle/` | ❌ No | ❌ No | ❌ No Date Filters | `status`, `type`, `active` | Get all driver vehicles - Manage / view driverVehicle list. |
| `/api/v1/driverVehicleDocument/` | ❌ No | ❌ No | ❌ No Date Filters | `status`, `type`, `role`, `active`, `merchantId` | Get driver vehicle documents - Manage / view driverVehicleDocument list. |

---

## Audit Methodology & Details
- **Brace Counting parser**: Used custom brace counting logic to extract function bodies from JS routes and controllers.
- **Helper function resolver**: Tracked imports across route, controller, and helper/service files to find the exact database queries and parameter definitions.
- **Filter Detection**: Checked queries destructured from `req.query`, Prisma schema inputs, and Zod validator schemas for `fromDate`, `toDate`, `page`, `limit`, `search`, and other query conditions.
