
// driver related message constants

export const allDriverRegistrationFieldsRequiredMessage =
    'firstName, lastName, profilePic, dateOfBirth, gender, phoneNo, countryCode and password are required.';

export const driverAlreadyExistsMessage =
    'Driver already exists with the provided phone number or email.';

export const driverRegisteredSuccessfullyMessage = 'Driver registered successfully.';

export const failedToRegisterDriverMessage = 'Failed to register driver.';

export const driverIdRequiredMessage = 'Driver ID (uid) is required.';

export const driverNotFoundMessage = 'Driver not found.';

export const driverFetchedSuccessfullyMessage = 'Driver fetched successfully.';
export const driverMeFetchedSuccessfullyMessage = 'Driver profile fetched successfully.';
export const driverSummaryFetchedSuccessfullyMessage = 'Driver summary fetched successfully.';
export const driverDashboardSummaryFetchedSuccessfullyMessage = 'Driver dashboard summary fetched successfully.';

export const allDriversFetchedSuccessfullyMessage = 'All drivers fetched successfully.';

export const failedToFetchDriverMessage = 'Failed to fetch driver.';
export const failedToFetchDriverSummaryMessage = 'Failed to fetch driver summary.';
export const failedToFetchDriverDashboardSummaryMessage = 'Failed to fetch driver dashboard summary.';
export const driverAuthenticationRequiredMessage = 'Driver authentication is required.';

export const failedToFetchDriversMessage = 'Failed to fetch drivers.';

export const failedToUpdateDriverMessage = 'Failed to update driver.';

export const driverUpdatedSuccessfullyMessage = 'Driver updated successfully.';

export const noDriverUpdateDataMessage = 'No driver update data was provided.';

export const driverValidationFailedMessage = 'Validation failed.';

export const driverMarkedForDeletionSuccessMessage = 'Driver marked for deletion successfully.';

export const failedToMarkDriverForDeletionMessage = 'Failed to mark driver for deletion.';

export const driverAccountRecoveredSuccessMessage = 'Driver account recovered successfully.';

export const failedToRecoverDriverAccountMessage = 'Failed to recover driver account.';

export const driverAccountNotMarkedForDeletionMessage =
    'Driver account is not marked for deletion.';


    // driver status

    export const driverStatusFetchedSuccessMessage = "Driver status fetched successfully";
export const driverStatusActivityFetchedSuccessMessage = "Driver activity fetched successfully";
export const driverOnlineSuccessMessage = "Driver is now online";
export const driverOfflineSuccessMessage = "Driver is now offline";

export const invalidDriverMessage = "Invalid driver";
export const invalidToggleStatusMessage = "isOnline must be provided as boolean";
export const driverBlockedMessage = "Driver is blocked by admin";
export const driverInactiveMessage = "Driver account is not active";
export const driverOnboardingIncompleteMessage = "Driver onboarding is not completed";
export const driverVehicleMissingMessage = "Driver vehicle is not linked";
export const driverMustBeOnlineMessage = "Driver must be online to accept booking requests.";
export const driverStatusUpdateFailedMessage = "Failed to update driver status";
export const driverStatusFetchFailedMessage = "Failed to fetch driver status";

// Driver Vehicle

export const driverVehicleCreatedSuccessMessage = "Driver vehicle created successfully.";
export const driverVehicleFetchedSuccessMessage = "Driver vehicle fetched successfully.";
export const allDriverVehiclesFetchedSuccessMessage = "Driver vehicles fetched successfully.";
export const driverVehicleUpdatedSuccessMessage = "Driver vehicle updated successfully.";
export const driverVehicleDeletedSuccessMessage = "Driver vehicle deleted successfully.";
export const driverVehicleSetDefaultSuccessMessage = "Default vehicle updated successfully.";
export const driverVehicleSetActiveSuccessMessage = "Active vehicle updated successfully.";
export const approvedDriverVehiclesFetchedSuccessMessage = "Approved vehicles fetched successfully.";
export const pendingDriverVehiclesFetchedSuccessMessage = "Pending vehicles fetched successfully.";
export const activeDriverVehicleFetchedSuccessMessage = "Active vehicle fetched successfully.";

export const driverVehicleIdRequiredMessage = "Driver vehicle id is required.";
export const vehicleCategoryIdRequiredMessage = "Vehicle category id is required.";
export const vehicleNumberRequiredMessage = "Vehicle number is required.";
export const manufacturingYearRequiredMessage = "Manufacturing year is required.";
export const invalidManufacturingYearMessage = "Invalid manufacturing year.";
export const vehicleCategoryNotFoundMessage = "Vehicle category not found.";
export const inactiveVehicleCategoryMessage = "Selected vehicle category is inactive.";
export const vehicleNumberAlreadyExistsMessage = "Vehicle number already exists.";
export const driverVehicleNotFoundMessage = "Driver vehicle not found.";
export const adsNotAllowedForCategoryMessage = "Ads are not allowed for this vehicle category.";
export const minimumAllowedYearValidationMessage = "Vehicle manufacturing year is below minimum allowed year.";
export const noDriverVehicleUpdateDataMessage = "No driver vehicle update data was provided.";
export const cannotActivateUnapprovedVehicleMessage = "Only approved vehicle can be set active.";
export const cannotActivateIneligibleVehicleMessage = "Vehicle is not eligible to go online.";
export const cannotActivateVehicleDocumentsPendingMessage = "Vehicle documents are not fully approved.";
export const noActiveDriverVehicleFoundMessage = "No active vehicle found.";

// Driver Booking Request

export const driverBookingRequestsFetchedSuccessMessage = "Driver booking requests fetched successfully.";
export const driverBookingRequestFetchedSuccessMessage = "Driver booking request fetched successfully.";
export const driverBookingRequestAcceptedSuccessMessage = "Booking request accepted successfully.";
export const driverBookingRequestRejectedSuccessMessage = "Booking request rejected successfully.";
export const driverBookingActionsDisabledMessage = "Driver booking actions are disabled.";

export const bookingRequestIdRequiredMessage = "Booking request id is required.";
export const bookingRequestNotFoundMessage = "Booking request not found.";
export const bookingAlreadyAssignedMessage = "Booking is already assigned to another driver.";
export const bookingNotEligibleForAcceptMessage = "Booking is not eligible for accept.";
export const bookingRequestAlreadyRespondedMessage = "Booking request is already responded.";
export const driverNotAvailableForBookingMessage = "Driver is not available to accept booking.";

export const bookingRequestFetchFailedMessage = "Failed to fetch booking requests.";
export const bookingRequestAcceptFailedMessage = "Failed to accept booking request.";
export const bookingRequestRejectFailedMessage = "Failed to reject booking request.";
export const driverCashRideWalletBalanceInsufficientMessage =
    "Driver wallet balance is too low to accept this cash ride.";
export const driverCashRideCollectionSuccessMessage = "Cash payment collected successfully.";
export const driverCashRideCollectionFailedMessage = "Failed to collect cash payment.";
export const driverCashRideCollectionOnlyMessage = "Only cash bookings can be collected with this action.";
export const driverCashRideCollectionAfterCompleteMessage =
    "Cash payment can only be collected after ride completion.";
export const driverCashRideCollectionInProgressMessage = "Cash payment collection is already in progress.";
export const parcelPickupPaymentPendingMessage =
    "Payment is pending at pickup. Please collect cash payment or switch payment to drop before starting the ride.";
export const driverParcelPayAtSwitchedSuccessMessage = "Parcel payment location switched to Drop successfully.";
export const driverParcelPayAtAlreadyDropMessage = "Payment location is already set to Drop.";
export const driverParcelPayAtSwitchOnlyParcelMessage = "Only parcel bookings support switching payment location.";
export const driverParcelPayAtSwitchOnlyCashMessage = "Payment location can only be switched for cash bookings.";
export const driverParcelPayAtSwitchAlreadyPaidMessage = "Cash payment has already been collected and settled.";
export const driverParcelPayAtSwitchInvalidStatusMessage =
    "Cannot switch payment location for a completed or cancelled booking.";
export const driverParcelPayAtSwitchFailedMessage = "Failed to switch payment location to drop.";


// Driver Active Booking

export const driverActiveBookingFetchedSuccessMessage = "Driver active booking fetched successfully.";
export const driverBookingFetchedSuccessMessage = "Driver booking fetched successfully.";
export const driverBookingHistoryFetchedSuccessMessage = "Driver booking history fetched successfully.";
export const driverScheduledBookingFetchedSuccessfullyMessage = "Driver scheduled booking fetched successfully.";
export const driverCancellationReasonsFetchedSuccessfullyMessage = "Driver cancellation reasons fetched successfully.";

export const bookingIdRequiredMessage = "Booking id is required.";
export const driverActiveBookingNotFoundMessage = "No active booking found for driver.";
export const driverBookingNotFoundMessage = "Driver booking not found.";
export const driverBookingHistoryNotFoundMessage = "No driver booking history found.";
export const driverScheduledBookingNotFoundMessage = "No scheduled booking found for driver.";

export const driverActiveBookingFetchFailedMessage = "Failed to fetch driver active booking.";
export const driverBookingFetchFailedMessage = "Failed to fetch driver booking.";
export const driverBookingHistoryFetchFailedMessage = "Failed to fetch driver booking history.";
export const driverScheduledBookingFetchFailedMessage = "Failed to fetch driver scheduled booking.";
export const driverCancellationReasonsFetchFailedMessage = "Failed to fetch driver cancellation reasons.";

// Driver Finance

export const driverWalletFetchedSuccessfullyMessage = "Driver wallet fetched successfully.";
export const driverWalletHistoryFetchedSuccessfullyMessage = "Driver wallet history fetched successfully.";
export const driverEarningsSummaryFetchedSuccessfullyMessage = "Driver earnings summary fetched successfully.";
export const driverRecentEarningsFetchedSuccessfullyMessage = "Driver recent earnings fetched successfully.";
export const driverRewardRedeemedSuccessfullyMessage = "Driver reward coins redeemed successfully.";

export const driverWalletNotFoundMessage = "Driver wallet not found.";
export const driverWalletHistoryNotFoundMessage = "No driver wallet history found.";

export const driverWalletFetchFailedMessage = "Failed to fetch driver wallet.";
export const driverWalletHistoryFetchFailedMessage = "Failed to fetch driver wallet history.";
export const driverEarningsSummaryFetchFailedMessage = "Failed to fetch driver earnings summary.";
export const driverRecentEarningsFetchFailedMessage = "Failed to fetch driver recent earnings.";
export const driverRewardRedeemFailedMessage = "Failed to redeem driver reward coins.";
export const driverRewardRedeemInvalidCoinsMessage = "Redeem coins must be greater than 0.";

// Driver Safety

export const driverSafetyContactsFetchedSuccessfullyMessage = "Driver safety contacts fetched successfully.";
export const driverSafetyContactAddedSuccessfullyMessage = "Driver safety contact added successfully.";
export const driverSafetyContactUpdatedSuccessfullyMessage = "Driver safety contact updated successfully.";
export const driverSafetyContactDeletedSuccessfullyMessage = "Driver safety contact deleted successfully.";
export const driverSafetyContactPrimaryUpdatedSuccessfullyMessage = "Driver safety primary contact updated successfully.";
export const driverSafetyAlertsFetchedSuccessfullyMessage = "Driver safety alerts fetched successfully.";
export const driverSafetyAlertFetchedSuccessfullyMessage = "Driver safety alert fetched successfully.";
export const driverSafetyAlertCreatedSuccessfullyMessage = "Driver safety alert created successfully.";

export const driverSafetyContactNotFoundMessage = "Driver safety contact not found.";
export const driverSafetyAlertNotFoundMessage = "Driver safety alert not found.";
export const driverSafetyContactValidationFailedMessage = "Driver safety contact validation failed.";
export const driverSafetyAlertValidationFailedMessage = "Driver safety alert validation failed.";
export const driverSafetyContactLimitReachedMessage = "Driver can only keep up to 5 emergency contacts.";
export const driverSafetyContactDuplicatePhoneMessage = "Driver safety contact with this phone number already exists.";
export const driverSafetyInvalidContactIdMessage = "Driver safety contact id is invalid.";
export const driverSafetyInvalidAlertIdMessage = "Driver safety alert id is invalid.";

export const failedToManageDriverSafetyMessage = "Failed to manage driver safety.";

// Driver Bank Details
export const driverBankDetailsFetchedSuccessfullyMessage = "Driver bank details fetched successfully.";
export const driverBankDetailsUpdatedSuccessfullyMessage = "Driver bank details updated successfully.";
export const driverBankDetailsDeletedSuccessfullyMessage = "Driver bank details deleted successfully.";
export const driverBankDetailsNotFoundMessage = "Driver bank details not found.";
export const driverBankDetailsFetchFailedMessage = "Failed to fetch driver bank details.";
export const driverBankDetailsUpdateFailedMessage = "Failed to update driver bank details.";
export const driverBankDetailsDeleteFailedMessage = "Failed to delete driver bank details.";
export const driverBankDetailsValidationFailedMessage = "Driver bank details validation failed.";

// Driver Settings
export const driverSettingsFetchedSuccessfullyMessage = "Driver settings fetched successfully.";
export const driverSettingsUpdatedSuccessfullyMessage = "Driver settings updated successfully.";
export const driverSettingsResetSuccessfullyMessage = "Driver settings reset successfully.";
export const driverSettingsEndOfDayDestinationClearedSuccessfullyMessage = "End-of-day destination cleared successfully.";
export const driverSettingsNotFoundMessage = "Driver settings not found.";
export const driverSettingsFetchFailedMessage = "Failed to fetch driver settings.";
export const driverSettingsUpdateFailedMessage = "Failed to update driver settings.";
export const driverSettingsValidationFailedMessage = "Driver settings validation failed.";
export const driverSettingsLanguageNotFoundMessage = "Selected language was not found.";
export const driverSettingsLanguageInactiveMessage = "Selected language is inactive.";

// Driver Referral
export const driverReferralFetchedSuccessfullyMessage = "Driver referral details fetched successfully.";
export const driverReferralFetchFailedMessage = "Failed to fetch driver referral details.";
export const driverReferralHistoryFetchedSuccessfullyMessage = "Driver referral history fetched successfully.";
export const driverReferralHistoryFetchFailedMessage = "Failed to fetch driver referral history.";

// Driver Documents

export const driverDocumentConfigsFetchedSuccessfullyMessage = "Driver document configs fetched successfully.";
export const driverDocumentsFetchedSuccessfullyMessage = "Driver documents fetched successfully.";
export const driverDocumentSummaryFetchedSuccessfullyMessage = "Driver document summary fetched successfully.";
export const driverDocumentSavedSuccessfullyMessage = "Driver document saved successfully.";
export const driverDocumentResubmittedSuccessfullyMessage = "Driver document resubmitted successfully.";
export const driverDocumentLogsFetchedSuccessfullyMessage = "Driver document logs fetched successfully.";

export const driverDocumentIdRequiredMessage = "Driver document id is required.";
export const driverDocumentNotFoundMessage = "Driver document not found.";
export const documentConfigIdRequiredMessage = "Document config id is required.";
export const inactiveDocumentConfigMessage = "Inactive document configuration cannot be used.";
export const documentNumberRequiredByRuleMessage = "Document number is required.";
export const frontImageRequiredByRuleMessage = "Front image is required.";
export const backImageRequiredByRuleMessage = "Back image is required.";
export const expiryDateRequiredByRuleMessage = "Expiry date is required.";
export const approvedDocumentNotEditableMessage = "Approved document is not editable.";
export const driverDocumentResubmitNotAllowedMessage = "Only rejected or reupload-requested documents can be resubmitted.";
export const driverDocumentValidationFailedMessage = "Driver document validation failed.";
export const failedToManageDriverDocumentsMessage = "Failed to manage driver documents.";

// Driver Vehicle Documents

export const driverVehicleDocumentConfigsFetchedSuccessfullyMessage = "Driver vehicle document configs fetched successfully.";
export const driverVehicleDocumentsFetchedSuccessfullyMessage = "Driver vehicle documents fetched successfully.";
export const driverVehicleDocumentSummaryFetchedSuccessfullyMessage = "Driver vehicle document summary fetched successfully.";
export const driverVehicleDocumentSavedSuccessfullyMessage = "Driver vehicle document saved successfully.";
export const driverVehicleDocumentResubmittedSuccessfullyMessage = "Driver vehicle document resubmitted successfully.";
export const driverVehicleDocumentLogsFetchedSuccessfullyMessage = "Driver vehicle document logs fetched successfully.";

export const driverVehicleDocumentIdRequiredMessage = "Driver vehicle document id is required.";
export const driverVehicleDocumentNotFoundMessage = "Driver vehicle document not found.";
export const driverVehicleDocumentResubmitNotAllowedMessage = "Only rejected or reupload-requested vehicle documents can be resubmitted.";
export const failedToManageDriverVehicleDocumentsMessage = "Failed to manage driver vehicle documents.";

// Driver Ride Lifecycle

export const driverBookingArrivedSuccessMessage = "Driver marked booking as arrived successfully.";
export const driverBookingStartedSuccessMessage = "Driver started the ride successfully.";
export const driverBookingReturnStartedSuccessMessage = "Driver started the return trip successfully.";
export const driverBookingCompletedSuccessMessage = "Driver completed the ride successfully.";
export const driverBookingCancelledSuccessMessage = "Driver cancelled the ride successfully.";
export const driverBookingNoShowSuccessMessage = "Driver marked rider as no-show successfully.";

export const rideOtpRequiredMessage = "Ride OTP is required.";
export const invalidRideOtpMessage = "Invalid ride OTP.";

export const bookingNotEligibleForArrivedMessage = "Booking is not eligible for arrived update.";
export const bookingArrivedTooEarlyForScheduledRideMessage = "Scheduled booking cannot be marked arrived yet.";
export const bookingNotEligibleForStartMessage = "Booking is not eligible for ride start.";
export const bookingNotEligibleForReturnStartMessage = "Booking is not eligible for return trip start.";
export const bookingNotEligibleForCompleteMessage = "Booking is not eligible for ride completion.";
export const bookingNotEligibleForCancelMessage = "Booking is not eligible for cancel.";
export const bookingNotEligibleForNoShowMessage = "Booking is not eligible for no-show.";

export const cancelReasonRequiredMessage = "Cancel reason is required.";
export const cancelNoteRequiredMessage = "Cancel note is required for other reason.";

export const driverBookingArrivedFailedMessage = "Failed to mark booking as arrived.";
export const driverBookingStartFailedMessage = "Failed to start ride.";
export const driverBookingReturnStartFailedMessage = "Failed to start return trip.";
export const driverBookingCompleteFailedMessage = "Failed to complete ride.";
export const driverBookingCancelFailedMessage = "Failed to cancel ride.";
export const driverBookingNoShowFailedMessage = "Failed to mark rider as no-show.";

// Driver Milestone Messages
export const driverMilestonesFetchedSuccessMessage = "Driver milestones fetched successfully.";
export const driverMilestoneHistoryFetchedSuccessMessage = "Driver milestone history fetched successfully.";
export const driverMilestoneDetailsFetchedSuccessMessage = "Driver milestone details fetched successfully.";
export const driverMilestoneNotFoundMessage = "Driver milestone rule not found.";
export const driverMilestoneAlreadyAchievedMessage = "Milestone already achieved.";
export const driverMilestoneThresholdNotMetMessage = "Milestone ride threshold has not been reached yet.";
export const driverMilestoneClaimedSuccessMessage = "Milestone claimed and reward coins credited successfully.";
export const driverMilestonesFetchFailedMessage = "Failed to fetch driver milestones.";
export const driverMilestoneHistoryFetchFailedMessage = "Failed to fetch driver milestone history.";
export const driverMilestoneDetailsFetchFailedMessage = "Failed to fetch driver milestone details.";
export const driverMilestoneClaimFailedMessage = "Failed to claim driver milestone.";

// Driver In-App Banner Messages
export const driverBannersFetchedSuccessMessage = "Driver banners fetched successfully.";
export const driverBannerDetailsFetchedSuccessMessage = "Driver banner details fetched successfully.";
export const driverBannerNotFoundMessage = "Driver banner not found.";
export const driverBannerIdRequiredMessage = "Banner ID is required.";
export const failedToFetchDriverBannersMessage = "Failed to fetch driver banners.";
export const failedToFetchDriverBannerDetailsMessage = "Failed to fetch driver banner details.";
