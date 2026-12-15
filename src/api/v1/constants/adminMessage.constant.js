// only Admin side Mesaage constants are defined here, for user side messages refer to userMessage.constant.js

// service type messages

// Service Type
export const addServiceTypeSuccessMessage = "Service type created successfully";
export const serviceTypeListSuccessMessage = "Service type list fetched successfully";
export const serviceTypeDetailSuccessMessage = "Service type details fetched successfully";
export const serviceTypeUpdateSuccessMessage = "Service type updated successfully";
export const serviceTypeDeleteSuccessMessage = "Service type deleted successfully";
export const serviceTypeStatusUpdateSuccessMessage = "Service type status updated successfully";
export const serviceTypeDropdownSuccessMessage = "Service type dropdown fetched successfully";

export const serviceTypeAlreadyExistsMessage = "Service type already exists";
export const serviceTypeNotFoundMessage = "Service type not found";
export const invalidServiceTypeIdMessage = "Invalid service type id";
export const serviceTypeNameRequiredMessage = "Service type name is required";
export const serviceTypeCodeRequiredMessage = "Service type code is required";
export const invalidServiceTypeCodeMessage = "Invalid service type code";

// Pricing

export const addPricingSuccessMessage = "Pricing rule created successfully";
export const pricingListSuccessMessage = "Pricing rules fetched successfully";
export const pricingDetailSuccessMessage = "Pricing rule details fetched successfully";
export const pricingUpdateSuccessMessage = "Pricing rule updated successfully";
export const pricingDeleteSuccessMessage = "Pricing rule deleted successfully";
export const pricingStatusUpdateSuccessMessage = "Pricing rule status updated successfully";
export const pricingCatalogSuccessMessage = "Pricing catalog fetched successfully";
export const pricingHistorySuccessMessage = "Pricing history fetched successfully";
export const pricingHistoryDetailSuccessMessage = "Pricing history details fetched successfully";
export const pricingCloneSuccessMessage = "Pricing cloned successfully";
export const pricingRestoreSuccessMessage = "Pricing restored successfully";

export const pricingAlreadyExistsMessage = "Pricing already exists for this scope and location";
export const pricingNotFoundMessage = "Pricing rule not found";
export const invalidPricingIdMessage = "Invalid pricing id";
export const pricingCountryIdRequiredMessage = "Country id is required";
export const pricingStateIdRequiredMessage = "State id is required";
export const pricingCityIdRequiredMessage = "City id is required";
export const pricingServiceTypeIdRequiredMessage = "Service type id is required";
export const pricingVehicleCategoryIdRequiredMessage = "Vehicle category id is required";
export const pricingConfigRequiredMessage = "Pricing configuration is required";
export const invalidPricingAmountMessage = "Invalid pricing amount value";
export const invalidPricingScopeMessage = "Invalid pricing scope";
export const pricingScopeRequiredMessage = "Pricing scope is required";
export const pricingParentIdRequiredMessage = "Parent pricing id is required";
export const pricingParentNotFoundMessage = "Parent pricing not found";
export const pricingHistoryNotFoundMessage = "Pricing history not found";
export const pricingHistoryIdRequiredMessage = "Pricing history id is required";
export const invalidOneWayTripPriceHikeMessage = "One way trip price hike percentage must be between 0 and 100";

// Message constants for document configuration operations



export const addDocumentConfigSuccessMessage = "Document configuration created successfully";
export const documentConfigFetchMessage = "Document configuration data";
export const documentConfigUpdateMessage = "Document configuration updated successfully";
export const documentConfigDeleteMessage = "Document configuration deleted successfully";
export const documentConfigStatusUpdateMessage = "Document configuration status updated successfully";
export const documentTypeOptionsFetchMessage = "Document type options fetched successfully";

export const documentConfigNotFoundMessage = "Document configuration not found";
export const documentConfigAlreadyExistMessage = "Document configuration already exists";
export const documentNameRequiredMessage = "Document name is required";
export const documentTargetTypeRequiredMessage = "Document target type is required";
export const invalidDocumentTargetTypeMessage = "Invalid document target type";
export const invalidDocumentConfigMessage = "Invalid document configuration";

export const driverDocumentFetchMessage = "Driver documents fetched successfully";
export const driverDocumentSummaryFetchMessage = "Driver document summary fetched successfully";
export const driverDocumentApproveSuccessMessage = "Driver document approved successfully";
export const driverDocumentRejectSuccessMessage = "Driver document rejected successfully";
export const driverDocumentReuploadRequestedSuccessMessage = "Driver document reupload requested successfully";
export const driverDocumentAlreadyApprovedMessage = "Driver document is already approved";
export const driverDocumentAlreadyRejectedMessage = "Driver document is already rejected";
export const driverDocumentIncompleteMessage = "Document data is incomplete";
export const driverApprovalDocumentsPendingMessage = "Driver cannot be approved until all required documents are approved";
export const rejectionReasonRequiredMessage = "Rejection reason is required";
export const driverDocumentSelectionRequiredMessage = "Please select at least one document to reject along with the rejection reason";
export const driverDocumentNotFoundMessage = "Driver document not found";
export const vehicleDocumentFetchMessage = "Vehicle documents fetched successfully";
export const vehicleDocumentSummaryFetchMessage = "Vehicle document summary fetched successfully";
export const vehicleDocumentApproveSuccessMessage = "Vehicle document approved successfully";
export const vehicleDocumentRejectSuccessMessage = "Vehicle document rejected successfully";
export const vehicleDocumentReuploadRequestedSuccessMessage = "Vehicle document reupload requested successfully";
export const vehicleDocumentAlreadyApprovedMessage = "Vehicle document is already approved";
export const vehicleDocumentAlreadyRejectedMessage = "Vehicle document is already rejected";
export const vehicleDocumentIncompleteMessage = "Vehicle document data is incomplete";
export const vehicleApprovalDocumentsPendingMessage = "Vehicle cannot be approved until all required documents are approved";
export const vehicleDocumentNotFoundMessage = "Vehicle document not found";
export const invalidManageVehicleIdMessage = "Invalid manage vehicle id";
export const manageVehicleNotFoundMessage = "Manage vehicle not found";
export const manageVehicleApproveSuccessMessage = "Vehicle approved successfully";
export const manageVehicleRejectSuccessMessage = "Vehicle rejected successfully";


// commission rule messages

export const addCommissionSuccessMessage = "Commission rule created successfully";
export const commissionFetchMessage = "Commission rule data";
export const commissionUpdateMessage = "Commission rule updated successfully";
export const commissionDeleteMessage = "Commission rule deleted successfully";

export const commissionNotFoundMessage = "Commission rule not found";
export const commissionAlreadyExistMessage = "Commission rule already exists";

// revenue model messages

export const revenueModelFetchMessage = "Revenue model settings fetched successfully";
export const revenueModelUpdateMessage = "Revenue model settings updated successfully";
export const revenueCommissionFetchMessage = "Commission settings fetched successfully";
export const revenueCommissionUpdateMessage = "Commission settings updated successfully";
export const revenuePlatformFeeGstFetchMessage = "Platform fee and GST settings fetched successfully";
export const revenuePlatformFeeGstUpdateMessage = "Platform fee and GST settings updated successfully";
export const revenueSettingsNotFoundMessage = "Revenue settings not found";
export const revenueSettingsValidationFailedMessage = "Revenue settings validation failed";


// platform setting messages

export const addPlatformSettingSuccessMessage = "Platform setting created successfully"
export const platformSettingFetchMessage = "Platform setting data"
export const platformSettingUpdateMessage = "Platform setting updated successfully"
export const platformSettingDeleteMessage = "Platform setting deleted successfully"
export const platformSettingListSuccessMessage = "Platform settings fetched successfully"
export const platformSettingToggleSuccessMessage = "Platform setting toggled successfully"
export const platformSettingBulkUpdateSuccessMessage = "Platform settings updated successfully"
export const platformSettingHistoryFetchSuccessMessage = "Platform setting history fetched successfully"
export const platformSettingSeedSuccessMessage = "Platform settings seeded successfully"

export const platformSettingNotFoundMessage = "Platform setting not found"
export const platformSettingAlreadyExistMessage = "Platform setting already exists"
export const platformSettingInvalidKeyMessage = "Invalid platform setting key"
export const platformSettingInvalidGroupMessage = "Invalid platform setting group"
export const platformSettingValidationFailedMessage = "Platform setting validation failed"
export const platformSettingNoChangesMessage = "No platform setting changes were provided"
export const platformSettingAccessNotFoundMessage = "Platform setting access not found"
export const platformSettingAccessUpdatedMessage = "Platform setting access updated successfully"
export const platformSettingAccessRevokedMessage = "Platform setting access revoked successfully"
export const platformSettingAccessListMessage = "Platform setting access list fetched successfully"
export const platformSettingAccessDeniedMessage = "You do not have access to manage these platform settings"
export const platformSettingAccessTargetInvalidMessage = "Selected admin is not eligible for platform setting access"
export const platformSettingAccessValidationFailedMessage = "Platform setting access validation failed"

// promocode messages

export const addPromoCodeSuccessMessage = "Promo code created successfully";
export const promoCodeListSuccessMessage = "Promo codes fetched successfully";
export const promoCodeDetailSuccessMessage = "Promo code details fetched successfully";
export const promoCodeUpdateMessage = "Promo code updated successfully";
export const promoCodeDeleteMessage = "Promo code deleted successfully";
export const promoCodeStatusUpdateMessage = "Promo code status updated successfully";

export const promoCodeNotFoundMessage = "Promo code not found";
export const promoCodeAlreadyExistMessage = "Promo code already exists";
export const invalidPromoCodeIdMessage = "Invalid promo code id";
export const promoCodeCodeRequiredMessage = "Promo code is required";
export const serviceTypeIdRequiredMessage = "Service type id is required";
export const promoTitleRequiredMessage = "Promo title is required";
export const promoApplicableToRequiredMessage = "Applicable to is required";
export const promoApplicableToInvalidMessage = "Invalid applicable to value";
export const promoDiscountTypeRequiredMessage = "Discount type is required";
export const promoDiscountValueRequiredMessage = "Discount value is required";
export const promoDiscountValueInvalidMessage = "Discount value must be greater than 0";
export const promoMaxDiscountAmountInvalidMessage = "Max discount amount is only allowed for percentage promos";
export const promoMinOrderValueInvalidMessage = "Minimum order value must be 0 or greater";
export const promoUsageLimitInvalidMessage = "Usage limit must be greater than 0";
export const promoMaxUsagePerUserInvalidMessage = "Max usage per user must be greater than 0";
export const promoBookingTypeRequiredMessage = "Booking type is required";
export const promoExpiryDateRequiredMessage = "Expiry date is required";
export const promoDateRangeInvalidMessage = "Valid from must be earlier than expiry date";
export const promoLocationScopeRequiredMessage = "Location scope is required";
export const promoStateRequiredMessage = "State is required for state scoped promo";
export const promoCityRequiredMessage = "City is required for city scoped promo";
export const promoStateNotFoundMessage = "State not found";
export const promoCityNotFoundMessage = "City not found";
export const promoLocationScopeInvalidMessage = "Invalid location scope configuration";
export const promoDeleteBlockedMessage = "Promo code cannot be deleted because it is already linked to usage, bookings or rules";

// reward settings messages

export const rewardSettingsFetchSuccessMessage = "Reward settings fetched successfully";
export const rewardSettingsUpdateSuccessMessage = "Reward settings updated successfully";
export const rewardSettingsInvalidCoinsPerRupeeMessage = "Coins per rupee must be at least 1";
export const rewardSettingsInvalidMaxCoinsPerApplyMessage = "Max coins per apply must be 0 or greater";
export const rewardSettingsInvalidMaxCoinsPerDayMessage = "Max coins per day must be 1 or greater";
export const rewardSettingsInvalidMaxDiscountPercentMessage = "Max discount percent per apply must be between 0 and 100";
export const rewardHistoryFetchSuccessMessage = "Reward history fetched successfully";

// milestone messages

export const milestoneRuleListSuccessMessage = "Milestone rules fetched successfully";
export const milestoneRuleCreateSuccessMessage = "Milestone rule created successfully";
export const milestoneRuleUpdateSuccessMessage = "Milestone rule updated successfully";
export const milestoneRuleDeleteSuccessMessage = "Milestone rule deleted successfully";
export const milestoneRuleNotFoundMessage = "Milestone rule not found";
export const invalidMilestoneRuleIdMessage = "Invalid milestone rule id";
export const invalidMilestoneOwnerTypeMessage = "Invalid milestone owner type";
export const invalidMilestoneMetricTypeMessage = "Invalid milestone metric type";
export const invalidMilestoneThresholdMessage = "Milestone threshold must be at least 1";
export const invalidMilestoneCoinsMessage = "Milestone coins must be 0 or greater";
export const milestoneHistoryFetchSuccessMessage = "Milestone history fetched successfully";

// admin rules(apply rules in promocode) messages

export const addRuleSuccessMessage = "Rule created successfully";
export const ruleFetchMessage = "Rule data";
export const ruleUpdateMessage = "Rule updated successfully";
export const ruleDeleteMessage = "Rule deleted successfully";

export const ruleNotFoundMessage = "Rule not found";
export const ruleAlreadyExistMessage = "Rule already exists";

// -------------- banner ceation messages

export const addBannerSuccessMessage = "Banner created successfully";
export const bannerListSuccessMessage = "Banners fetched successfully";
export const bannerDetailSuccessMessage = "Banner details fetched successfully";
export const bannerUpdateMessage = "Banner updated successfully";
export const bannerDeleteMessage = "Banner deleted successfully";
export const bannerStatusUpdateMessage = "Banner status updated successfully";

export const bannerNotFoundMessage = "Banner not found";
export const bannerAlreadyExistMessage = "Banner already exists";
export const invalidBannerIdMessage = "Invalid banner id";
export const bannerTitleRequiredMessage = "Banner title is required";
export const bannerImageRequiredMessage = "Banner image is required";
export const bannerPositionRequiredMessage = "Banner position is required";
export const bannerAppTargetRequiredMessage = "Banner app target is required";
export const invalidBannerAppTargetMessage = "Invalid banner app target";

// Notification Template
export const addNotificationTemplateSuccessMessage =
  "Notification template created successfully";
export const notificationTemplateFetchMessage =
  "Notification template data";
export const notificationTemplateUpdateMessage =
  "Notification template updated successfully";
export const notificationTemplateDeleteMessage =
  "Notification template deleted successfully";
export const notificationTemplateNotFoundMessage =
  "Notification template not found";
export const notificationTemplateAlreadyExistMessage =
  "Notification template already exists";

// Notification Campaign
export const addNotificationCampaignSuccessMessage =
  "Notification campaign created successfully";
export const notificationCampaignFetchMessage =
  "Notification campaign data";
export const notificationCampaignUpdateMessage =
  "Notification campaign updated successfully";
export const notificationCampaignDeleteMessage =
  "Notification campaign deleted successfully";
export const notificationCampaignNotFoundMessage =
  "Notification campaign not found";
export const notificationCampaignEditRestrictedMessage =
  "Only scheduled notifications can be edited";
export const notificationCampaignDeleteRestrictedMessage =
  "Only scheduled notifications can be deleted";

// Campaign execution
export const notificationCampaignRunSuccessMessage =
  "Notification campaign executed successfully";
export const notificationTargetUserNotFoundMessage =
  "No target users found for this campaign";


  // vehicle category messages

export const addVehicleCategorySuccessMessage = "Vehicle category created successfully";
export const vehicleCategoryListSuccessMessage = "Vehicle category list fetched successfully";
export const vehicleCategoryDetailSuccessMessage = "Vehicle category details fetched successfully";
export const vehicleCategoryUpdateSuccessMessage = "Vehicle category updated successfully";
export const vehicleCategoryDeleteSuccessMessage = "Vehicle category deleted successfully";
export const vehicleCategoryStatusUpdateSuccessMessage = "Vehicle category status updated successfully";
export const vehicleCategoryDropdownSuccessMessage = "Vehicle category dropdown fetched successfully";

export const vehicleCategoryAlreadyExistsMessage = "Vehicle category already exists";
export const vehicleCategoryNotFoundMessage = "Vehicle category not found";
export const invalidVehicleCategoryIdMessage = "Invalid vehicle category id";
export const vehicleCategoryNameRequiredMessage = "Vehicle category name is required";
export const vehicleTypeRequiredMessage = "Vehicle type is required";
export const invalidVehicleTypeMessage = "Invalid vehicle type";
export const invalidFuelTypeMessage = "Invalid fuel type";
export const invalidRegistrationTypeMessage = "Invalid registration type";
export const invalidStatusMessage = "Invalid status";



// Country Directory

export const addCountryDirectorySuccessMessage = "Country directory created successfully";
export const countryDirectoryListSuccessMessage = "Country directory list fetched successfully";
export const countryDirectoryDetailSuccessMessage = "Country directory details fetched successfully";
export const countryDirectoryUpdateSuccessMessage = "Country directory updated successfully";
export const countryDirectoryDeleteSuccessMessage = "Country directory deleted successfully";
export const countryDirectoryStatusUpdateSuccessMessage = "Country directory status updated successfully";
export const countryDirectoryDropdownSuccessMessage = "Country directory dropdown fetched successfully";

export const countryDirectoryAlreadyExistsMessage = "Country directory already exists";
export const countryDirectoryNotFoundMessage = "Country directory not found";
export const invalidCountryDirectoryIdMessage = "Invalid country directory id";
export const countryDirectoryNameRequiredMessage = "Country name is required";
export const countryDirectoryCodeRequiredMessage = "Country code is required";
export const countryDirectoryLanguageRequiredMessage = "Primary language is required";
export const countryDirectoryCurrencyCodeRequiredMessage = "Currency code is required";
export const countryDirectoryCurrencySymbolRequiredMessage = "Currency symbol is required";
export const countryDirectoryLinkedToMarketMessage = "Country directory is linked to market country";
export const countryDirectoryLinkedToRecordsMessage = "Country directory is linked to other records";
export const countryDirectoryBulkUploadSuccessMessage = "Country directory bulk upload completed successfully";
export const bulkUploadPayloadRequiredMessage = "Bulk upload data is required";
export const bulkUploadNoValidRecordsMessage = "No valid records found for bulk upload";

// Market Country 

export const addMarketCountrySuccessMessage = "Market country created successfully";
export const marketCountryListSuccessMessage = "Market country list fetched successfully";
export const marketCountryDetailSuccessMessage = "Market country details fetched successfully";
export const marketCountryUpdateSuccessMessage = "Market country updated successfully";
export const marketCountryDeleteSuccessMessage = "Market country deleted successfully";
export const marketCountryStatusUpdateSuccessMessage = "Market country status updated successfully";
export const marketCountryAvailableCountrySuccessMessage = "Available market countries fetched successfully";

export const marketCountryAlreadyExistsMessage = "Market country already exists";
export const marketCountryNotFoundMessage = "Market country not found";
export const invalidMarketCountryIdMessage = "Invalid market country id ";

// State Directory

export const addStateDirectorySuccessMessage = "State directory created successfully";
export const stateDirectoryListSuccessMessage = "State directory list fetched successfully";
export const stateDirectoryDetailSuccessMessage = "State directory details fetched successfully";
export const stateDirectoryUpdateSuccessMessage = "State directory updated successfully";
export const stateDirectoryDeleteSuccessMessage = "State directory deleted successfully";
export const stateDirectoryBulkUploadSuccessMessage = "State directory bulk upload completed successfully";

export const stateDirectoryAlreadyExistsMessage = "State directory already exists";
export const stateDirectoryNotFoundMessage = "State directory not found";
export const invalidStateDirectoryIdMessage = "Invalid state directory id";
export const stateDirectoryNameRequiredMessage = "State name is required";
export const stateDirectoryCodeRequiredMessage = "State code is required";
export const stateDirectoryCountryIdRequiredMessage = "Country directory id is required";
export const stateDirectoryCountryNotFoundMessage = "Country directory not found for state directory";
export const stateDirectoryLinkedToRecordsMessage = "State directory is linked to other records";

// City Directory

export const addCityDirectorySuccessMessage = "City directory created successfully";
export const cityDirectoryListSuccessMessage = "City directory list fetched successfully";
export const cityDirectoryDetailSuccessMessage = "City directory details fetched successfully";
export const cityDirectoryUpdateSuccessMessage = "City directory updated successfully";
export const cityDirectoryDeleteSuccessMessage = "City directory deleted successfully";
export const cityDirectoryStatusUpdateSuccessMessage = "City directory status updated successfully";
export const cityDirectoryDropdownSuccessMessage = "City directory dropdown fetched successfully";
export const cityDirectoryBulkUploadSuccessMessage = "City directory bulk upload completed successfully";

export const cityDirectoryAlreadyExistsMessage = "City directory already exists";
export const cityDirectoryNotFoundMessage = "City directory not found";
export const invalidCityDirectoryIdMessage = "Invalid city directory id";
export const cityDirectoryNameRequiredMessage = "City name is required";
export const cityDirectoryStateIdRequiredMessage = "State directory id is required";
export const cityDirectoryStateNotFoundMessage = "State directory not found for city directory";
export const cityDirectoryLinkedToRecordsMessage = "City directory is linked to other records";
export const cityDirectoryLatitudeInvalidMessage = "Invalid city latitude";
export const cityDirectoryLongitudeInvalidMessage = "Invalid city longitude";

// admin bookings

export const adminBookingIdRequiredMessage = "Booking id is required";
export const adminBookingTypeInvalidMessage = "Invalid booking type";
export const adminBookingStatusInvalidMessage = "Invalid booking status";
export const adminBookingVehicleCategoryRequiredMessage = "Vehicle category id is required";
export const adminBookingPickupRequiredMessage = "Pickup location is required";
export const adminBookingNotFoundMessage = "Booking not found";
export const adminBookingListSuccessMessage = "Bookings fetched successfully";
export const adminScheduledBookingListSuccessMessage = "Scheduled bookings fetched successfully";
export const adminBookingDetailSuccessMessage = "Booking details fetched successfully";
export const adminBookingCreatedSuccessMessage = "Booking created successfully";
export const adminBookingUpdatedSuccessMessage = "Booking updated successfully";
export const adminBookingCancelledSuccessMessage = "Booking cancelled successfully";
export const adminBookingStatusUpdatedSuccessMessage = "Booking status updated successfully";
export const adminBookingDriverAssignedSuccessMessage = "Driver assigned successfully";
export const adminBookingExportSuccessMessage = "Booking export fetched successfully";
export const marketCountryCountryDirectoryIdRequiredMessage = "Country directory id is required";
export const marketCountryCountryDirectoryNotFoundMessage = "Country directory not found for market country";
export const marketCountryCountryDirectoryInactiveMessage = "Inactive country directory cannot be added to market";
export const marketCountryInvalidLanguageSelectionMessage = "Invalid language selection for market country";
export const marketCountryEnglishDefaultLanguageMissingMessage = "Active ENGLISH language is required in language directory ";

// Language Directory

export const addLanguageDirectorySuccessMessage = "Language directory created successfully";

// Manage Users

export const manageUsersListSuccessMessage = "Users fetched successfully";
export const manageUserDetailSuccessMessage = "User details fetched successfully";
export const manageUserCreateSuccessMessage = "User created successfully";
export const manageUserUpdateSuccessMessage = "User updated successfully";
export const manageUserBlockSuccessMessage = "User blocked successfully";
export const manageUserUnblockSuccessMessage = "User unblocked successfully";
export const manageUserExportSuccessMessage = "Users export generated successfully";

export const manageUserNotFoundMessage = "User not found";
export const invalidManageUserIdMessage = "Invalid user id";
export const manageUserFullNameRequiredMessage = "Full name is required";
export const manageUserPhoneRequiredMessage = "Phone number is required";
export const manageUserEmailInvalidMessage = "Invalid email address";
export const manageUserStatusInvalidMessage = "Invalid status filter";
export const manageUserBlockReasonRequiredMessage = "Block reason is required";
export const manageUserPhoneAlreadyExistsMessage = "Phone number already exists";
export const manageUserEmailAlreadyExistsMessage = "Email already exists";
export const manageUserAlreadyBlockedMessage = "User is already blocked";
export const manageUserAlreadyActiveMessage = "User is already active";
export const manageUserCityNotFoundMessage = "City not found";
export const manageUserRideHistorySuccessMessage = "User ride history fetched successfully";
export const manageUserRideHistoryExportSuccessMessage = "User ride history exported successfully";
export const manageUserWalletTransactionsSuccessMessage = "User wallet transactions fetched successfully";
export const manageUserWalletTransactionsExportSuccessMessage = "User wallet transactions exported successfully";
export const manageUserDateRangeInvalidMessage = "From date cannot be later than to date";

// Manage Drivers

export const manageDriversListSuccessMessage = "Drivers fetched successfully";
export const manageDriverDetailSuccessMessage = "Driver details fetched successfully";
export const manageDriverExportSuccessMessage = "Drivers export generated successfully";
export const manageDriverCreateSuccessMessage = "Driver created successfully";
export const manageDriverUpdateSuccessMessage = "Driver updated successfully";
export const manageDriverApproveSuccessMessage = "Driver approved successfully";
export const manageDriverRejectSuccessMessage = "Driver rejected successfully";
export const manageDriverBlockSuccessMessage = "Driver blocked successfully";
export const manageDriverUnblockSuccessMessage = "Driver unblocked successfully";
export const manageDriverRideHistorySuccessMessage = "Driver ride history fetched successfully";
export const manageDriverRideHistoryExportSuccessMessage = "Driver ride history exported successfully";
export const manageDriverWalletTransactionsSuccessMessage = "Driver wallet transactions fetched successfully";
export const manageDriverWalletTransactionsExportSuccessMessage = "Driver wallet transactions exported successfully";

export const manageDriverNotFoundMessage = "Driver not found";
export const invalidManageDriverIdMessage = "Invalid driver id";
export const manageDriverFirstNameRequiredMessage = "First name is required";
export const manageDriverLastNameRequiredMessage = "Last name is required";
export const manageDriverProfilePicRequiredMessage = "Profile picture is required";
export const manageDriverDateOfBirthRequiredMessage = "Date of birth is required";
export const manageDriverGenderInvalidMessage = "Invalid gender";
export const manageDriverPhoneRequiredMessage = "Phone number is required";
export const manageDriverCountryCodeRequiredMessage = "Country code is required";
export const manageDriverEmailInvalidMessage = "Invalid email address";
export const manageDriverPhoneAlreadyExistsMessage = "Phone number already exists";
export const manageDriverEmailAlreadyExistsMessage = "Email already exists";
export const manageDriverCityNotFoundMessage = "City not found";
export const manageDriverNoUpdateDataMessage = "No driver update data was provided";
export const manageDriverDateRangeInvalidMessage = "From date cannot be later than to date";
export const manageDriverStatusInvalidMessage = "Invalid status filter";
export const manageDriverAlreadyApprovedMessage = "Driver is already approved";
export const manageDriverAlreadyRejectedMessage = "Driver is already rejected";
export const manageDriverAlreadyBlockedMessage = "Driver is already blocked";
export const manageDriverAlreadyActiveMessage = "Driver is already active";

// Language Directory
export const languageDirectoryListSuccessMessage = "Language directory list fetched successfully";
export const languageDirectoryDetailSuccessMessage = "Language directory details fetched successfully";
export const languageDirectoryUpdateSuccessMessage = "Language directory updated successfully";
export const languageDirectoryDeleteSuccessMessage = "Language directory deleted successfully";
export const languageDirectoryStatusUpdateSuccessMessage = "Language directory status updated successfully";
export const languageDirectoryDropdownSuccessMessage = "Language directory dropdown fetched successfully";

export const languageDirectoryAlreadyExistsMessage = "Language directory already exists";
export const languageDirectoryNotFoundMessage = "Language directory not found";
export const invalidLanguageDirectoryIdMessage = "Invalid language directory id";
export const languageDirectoryNameRequiredMessage = "Language name is required";
export const languageDirectoryKeyRequiredMessage = "Language key is required";
export const languageDirectoryCodeRequiredMessage = "Language code is required";
export const invalidDefaultLanguageMessage = "Default language already exists";

// Promotional Referral

export const referralSettingsFetchSuccessMessage = "Referral settings fetched successfully";
export const referralSettingsUpdateSuccessMessage = "Referral settings updated successfully";
export const referralUsageFetchSuccessMessage = "Referral usage fetched successfully";
export const referralConfigNotFoundMessage = "Referral configuration not found";
export const referralBonusAmountInvalidMessage = "Referral bonus amount must be 0 or greater";
export const referralMinRidesInvalidMessage = "Minimum rides for activation must be at least 1";
export const referralMaxPerUserInvalidMessage = "Max referrals per user must be at least 1";
export const invalidReferralTypeMessage = "Invalid referral type";

// Reports

export const adminTripsReportSuccessMessage = "Trips report fetched successfully";
export const adminPromocodeReportSuccessMessage = "Promocode report fetched successfully";
export const adminReportDateRangeInvalidMessage = "From date cannot be later than to date";
