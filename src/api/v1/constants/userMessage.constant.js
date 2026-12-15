

// user message constants
 export const USER_ID_REQUIRED_MESSAGE = 'User ID (uid) is required.';
export const USER_NOT_FOUND_MESSAGE = 'User not found.';
export const USER_MARKED_FOR_DELETION_MESSAGE = 'User marked for deletion successfully.';
export const FAILED_TO_MARK_USER_FOR_DELETION_MESSAGE = 'Failed to mark user for deletion.';
export const USER_ACCOUNT_NOT_MARKED_FOR_DELETION_MESSAGE = 'User account is not marked for deletion.';
export const USER_ACCOUNT_RECOVERED_MESSAGE = 'User account recovered successfully.';
export const FAILED_TO_RECOVER_USER_ACCOUNT_MESSAGE = 'Failed to recover user account.';
export const PROFILE_RETRIEVED_SUCCESSFULLY_MESSAGE = 'Profile retrieved successfully.';
export const FAILED_TO_RETRIEVE_PROFILE_MESSAGE = 'Failed to retrieve profile.';

export const userIdRequiredMessage = 'User ID (uid) is required.';
export const userMarkedForDeletionSuccessMessage = 'User marked for deletion successfully.';
export const failedToMarkUserForDeletionMessage = 'Failed to mark user for deletion.';
export const userAccountRecoveredSuccessMessage = 'User account recovered successfully.';
export const failedToRecoverUserAccountMessage = 'Failed to recover user account.';
export const userAccountNotMarkedForDeletionMessage = 'User account is not marked for deletion.';
export const profileRetrievedSuccessMessage = 'Profile retrieved successfully.';

// passenger message constants

export const passengerOnlyOnboardingMessage = 'This onboarding endpoint is for passengers only.';
export const passengerOnboardingAlreadyCompletedMessage = 'Onboarding already completed for this user.';
export const passengerValidationFailedMessage = 'Validation failed';
export const invalidReferralCodeMessage = 'Invalid referral code provided.';
export const referralUsageLimitReachedMessage = 'Referral usage limit reached for this code.';
export const passengerProfileCreatedSuccessMessage = 'Passenger profile created successfully';
export const failedToCompletePassengerOnboardingMessage = 'Failed to complete passenger onboarding.';

export const passengerProfileNotFoundMessage = 'Passenger profile not found.';
export const passengerProfileFetchedSuccessMessage = 'Profile fetched successfully.';
export const failedToFetchPassengerProfileMessage = 'Failed to fetch profile.';

export const passengerProfileUpdatedSuccessMessage = 'Profile updated successfully.';
export const emailOrPhoneAlreadyInUseMessage = 'Email or phone number is already in use.';
export const profileNotFoundToUpdateMessage = 'Profile not found to update.';
export const failedToUpdatePassengerProfileMessage = 'Failed to update profile.';

// auth message constants

export const firebaseIdTokenAndRoleRequiredMessage = 'Firebase ID token and role are required.';
export const tokenDoesNotContainPhoneNumberMessage = 'Token does not contain a phone number.';
export const authenticationSuccessfulMessage = 'Authentication successful.';
export const firebaseTokenExpiredMessage = 'Firebase token has expired.';
export const firebaseTokenVerificationFailedMessage = 'Firebase token verification failed.';

export const phoneNoAndRoleRequiredForTestLoginMessage = 'phoneNo and role are required for test login.';
export const testLoginSuccessfulMessage = 'TEST LOGIN SUCCESSFUL';
export const testLoginFailedMessage = 'Test login failed.';

export const emailPasswordAndRoleRequiredMessage = 'email, password and role is required';
export const userAlreadyExistsMessage = 'User already exists';
export const otpSentToEmailMessage = 'OTP sent to email';
export const failedToSendOtpMessage = 'Failed to send OTP';
export const emailOtpAuthRequiredMessage = 'Email OTP authentication is enabled for this merchant. Please use OTP authentication.';
export const emailOtpAuthDisabledMessage = 'Email OTP authentication is not enabled for this merchant.';

export const emailOtpPasswordRolePhoneRequiredMessage = 'email, otp, role, phone-no is required';
export const otpExpiredOrNotFoundMessage = 'OTP expired or not found';
export const invalidOtpMessage = 'Invalid OTP';
export const signupVerifiedMessage = 'Signup verified';
export const failedToVerifyOtpMessage = 'Failed to verify OTP';

export const emailAndPasswordRequiredMessage = 'email & password required';
export const userNotFoundOrPasswordNotRegisteredMessage = 'User not found or not registered with password';
export const invalidCredentialsMessage = 'Invalid credentials';
export const signinSuccessfulMessage = 'Signin successful';
export const signinFailedMessage = 'Signin failed';

export const authorizationTokenNotFoundMessage = 'Authorization token not found.';
export const signedOutSuccessfullyMessage = 'Signed out successfully.';
export const signOutErrorMessage = 'An error occurred during sign out.';

export const authSuccessfulMessage = 'Auth successful';
export const socialAuthFailedMessage = 'Social auth failed';
export const socialIdTokenRequiredMessage = 'Firebase ID token is required for social auth.';
export const socialProviderRequiredMessage = 'Social provider is required.';
export const merchantPublicAuthNotAllowedMessage = 'Merchant roles cannot use public authentication endpoints.';
export const accountInactiveMessage = 'Account is inactive.';

export const validationFailedMessage = 'Validation failed';
export const userNotFoundMessage = 'User not found';
export const passwordResetLinkSentMessage = 'Password reset link sent to your email.';
export const internalServerErrorMessage = 'Internal server error';
export const tokenRequiredMessage = 'Token is required';
export const invalidTokenFormatMessage = 'Invalid token format';
export const invalidTokenSignatureMessage = 'Invalid token signature';
export const ipMismatchMessage = 'IP mismatch';
export const tokenNotFoundOrAlreadyUsedMessage = 'Token not found or already used';
export const invalidTokenMessage = 'Invalid token';
export const tokenExpiredMessage = 'Token expired';
export const passwordResetSuccessfulMessage = 'Password reset successful';
export const resetTokenAlreadyUsedOrExpiredMessage = 'This reset token has already been used or expired.';
export const tokenValidMessage = 'Token valid';
export const failedToRetrieveProfileMessage = 'Failed to retrieve profile';

// user profile message constants(me in qubcab)

export const unauthorizedUserDataNotFoundMessage = 'Unauthorized: User data not found.';
export const userProfileNotFoundMessage = 'User profile not found.';
export const tokenValidUserDataMessage = 'Token is valid, here is your user data.';
export const failedToFetchUserDataMessage = 'Failed to fetch user data.';

export const fcmTokenRequiredMessage = 'FCM token is required';
export const userAuthenticationInvalidMessage = 'User authentication is invalid.';
export const fcmTokenUpdatedSuccessfullyMessage = 'FCM token updated successfully.';
export const fcmTokenConflictMessage = 'A conflict occurred while updating the token. Please try again.';
export const failedToUpdateFcmTokenMessage = 'Failed to update FCM token.';

export const accountAlreadyMarkedForDeletionMessage = 'Your account is already marked for deletion.';
export const accountMarkedForDeletionSuccessMessage = 'Your account has been marked for deletion and will be permanently removed in 30 days.';
export const failedToProcessAccountDeletionMessage = 'Failed to process your account deletion request.';

export const accountAlreadyActiveMessage = 'Your account is already active and not marked for deletion.';
export const accountRecoveredSuccessfullyMessage = 'Your account has been successfully recovered.';
export const failedToProcessAccountRecoveryMessage = 'Failed to process your account recovery request.';

export const allLocationFieldsRequiredMessage = 'All fields (name, address, latitude, longitude) are required.';
export const locationNotFoundOrNoPermissionEditMessage = 'Location not found or you do not have permission to edit it.';
export const locationNotFoundOrNoPermissionDeleteMessage = 'Location not found or you do not have permission to delete it.';
export const locationDeletedSuccessfullyMessage = 'Location deleted successfully.';

// Favorite Locations (no name label, only create/list/delete)
export const favoriteLocationFieldsRequiredMessage = 'Fields (address, latitude, longitude) are required.';
export const favoriteLocationAddedMessage = 'Favorite location added successfully.';
export const favoriteLocationsFetchedMessage = 'Favorite locations fetched successfully.';
export const favoriteLocationNotFoundMessage = 'Favorite location not found or you do not have permission to delete it.';
export const favoriteLocationDeletedMessage = 'Favorite location deleted successfully.';

// Saved Locations (name, address, coordinates, optional mobileNumber)
export const savedLocationFieldsRequiredMessage = 'Fields (name, address, latitude, longitude) are required.';
export const savedLocationNameAlreadyExistsMessage = 'A saved location with this name already exists.';
export const savedLocationCreatedMessage = 'Saved location created successfully.';
export const savedLocationsFetchedMessage = 'Saved locations fetched successfully.';
export const savedLocationNotFoundOrNoPermissionMessage = 'Saved location not found or you do not have permission to access it.';
export const savedLocationUpdatedMessage = 'Saved location updated successfully.';
export const savedLocationDeletedMessage = 'Saved location deleted successfully.';

export const notificationHistoryNotAvailableMessage = 'Notification history is not available for this user role.';
export const notificationHistoryFetchedSuccessfullyMessage = 'Notification history fetched successfully.';
export const failedToFetchNotificationHistoryMessage = 'Failed to fetch notification history.';
export const failedToFetchUnreadCountMessage = 'Failed to fetch unread count.';
export const cannotMarkNotificationsReadForRoleMessage = 'Cannot mark notifications as read for this user role.';
export const allNotificationsMarkedAsReadMessage = 'All notifications marked as read.';
export const failedToMarkNotificationsAsReadMessage = 'Failed to mark notifications as read.';
export const invalidNotificationIdMessage = 'Invalid notification ID format.';
export const notificationMarkedAsReadMessage = 'Notification marked as read.';
export const notificationNotFoundOrNoPermissionMessage = 'Notification not found or you do not have permission to update it.';
export const failedToMarkNotificationAsReadMessage = 'Failed to mark notification as read.';

export const bookingIdAndMessageRequiredMessage = 'Booking ID and message are required.';
export const bookingNotFoundMessage = 'Booking not found.';
export const unauthorizedToSendBookingMessageMessage = 'You are not authorized to send messages for this booking.';
export const driverNotFoundForBookingMessage = 'Driver not found for this booking.';
export const passengerNotFoundForBookingMessage = 'Passenger not found for this booking.';
export const userRoleCannotSendNotificationMessage = 'Your user role cannot send this notification.';
export const notificationSentSuccessfullyMessage = 'Notification sent successfully.';

export const walletNotFoundForUserMessage = 'Wallet not found for this user.';
export const failedToFetchWalletMessage = 'Failed to fetch wallet.';
export const failedToFetchWalletHistoryMessage = 'Failed to fetch wallet history.';
export const paymentMethodAddedSuccessfullyMessage = 'Payment method added successfully.';
export const paymentMethodsFetchedSuccessfullyMessage = 'Payment methods fetched successfully.';
export const paymentMethodDeletedSuccessfullyMessage = 'Payment method deleted successfully.';
export const paymentMethodDefaultUpdatedSuccessfullyMessage = 'Default payment method updated successfully.';
export const paymentMethodNotFoundMessage = 'Payment method not found or you do not have permission to access it.';
export const paymentMethodValidationFailedMessage = 'Payment method validation failed.';
export const failedToManagePaymentMethodMessage = 'Failed to manage payment method.';

export const emergencyContactAddedSuccessfullyMessage = 'Emergency contact added successfully.';
export const emergencyContactUpdatedSuccessfullyMessage = 'Emergency contact updated successfully.';
export const emergencyContactsFetchedSuccessfullyMessage = 'Emergency contacts fetched successfully.';
export const emergencyContactAlreadyExistsMessage = 'Emergency contact with this phone number already exists.';
export const emergencyContactDeletedSuccessfullyMessage = 'Emergency contact deleted successfully.';
export const emergencyContactNotFoundMessage = 'Emergency contact not found or you do not have permission to access it.';
export const emergencyContactMaxLimitReachedMessage = 'Maximum limit of 10 emergency contacts reached. Please remove an existing contact to add a new one.';
export const emergencyContactValidationFailedMessage = 'Emergency contact validation failed.';
export const failedToManageEmergencyContactMessage = 'Failed to manage emergency contacts.';

export const userSettingsFetchedSuccessfullyMessage = 'User settings fetched successfully.';
export const userSettingsUpdatedSuccessfullyMessage = 'User settings updated successfully.';
export const failedToManageUserSettingsMessage = 'Failed to manage user settings.';

export const contentPageFetchedSuccessfullyMessage = 'Content page fetched successfully.';
export const contentPagesFetchedSuccessfullyMessage = 'Content pages fetched successfully.';
export const contentPageNotFoundMessage = 'Content page not found.';
export const failedToFetchContentPageMessage = 'Failed to fetch content pages.';


//------------------commom location data message constants------------------

export const failedToFetchStatesMessage = 'Failed to fetch states';
export const cityNotFoundMessage = 'City not found';
export const failedToFetchCityDetailsMessage = 'Failed to fetch city details';
export const failedToFetchAllCitiesMessage = 'Failed to fetch all cities';
export const failedToSaveDraftMessage = 'Failed to save draft';

export const locationSavedSuccessfullyMessage = 'Location saved successfully';
export const internalServerErrorWhileSavingAddressMessage = 'Internal server error while saving address';
export const recentAddressesFetchedSuccessfullyMessage = 'Recent addresses fetched successfully';
export const recentAddressesFetchFailedMessage = 'Failed to fetch recent addresses';
export const recentSearchesFetchedSuccessfullyMessage = 'Recent searches fetched successfully.';
export const failedToFetchRecentSearchesMessage = 'Failed to fetch recent searches.';

//--------------  user vehicle messages  ---------------------------


export const vehicleCategoriesFetchedSuccessfullyMessage = 'Vehicle categories fetched successfully.';

export const fareEstimatesFetchedSuccessfullyMessage = 'Fare estimates fetched successfully.';
export const nearbyDriversFetchedSuccessfullyMessage = 'drivers found within 5 km.';

export const pleaseProvideStateNameMessage = 'Please provide a stateName in the request body.';
export const failedToFetchDataMessage = 'Failed to fetch data.';
export const pleaseProvideLatitudeLongitudeMessage = 'Please provide latitude (lat) and longitude (lng).';
export const invalidLatitudeLongitudeFormatMessage = 'Invalid latitude or longitude format.';
export const serviceNotAvailableMessagePrefix = 'Service not available. No supported state or city found within';
export const failedToDeterminePickupCoordinatesMessage = 'Failed to determine pickup coordinates. Lat/Long or City ID is required.';
export const couldNotDetermineStateMessage = 'Could not determine the state from the provided pickup coordinates.';
export const dropLocationRequiredMessage = 'Drop location is required for this booking type.';
export const internalSystemErrorDropCoordinatesMissingMessage = 'Internal system error: Drop coordinates missing.';
export const failedToFetchNearbyDriversMessage = 'Failed to fetch nearby drivers.';

// vehicle

export const availableCabFetchedSuccessfullyMessage = 'Available cabs fetched successfully';
export const fareEstimatedSuccessfullyMessage = 'Fare estimated successfully';
export const vehicleCategoryNotFoundMessage = 'Vehicle category not found';
export const pricingNotConfiguredMessage = 'Pricing not configured for selected vehicle category';
export const pickupAndDropCoordinatesRequiredMessage = 'Pickup and drop coordinates are required';
export const invalidBookingTypeMessage = 'Invalid booking type';
export const stateDetectionFailedMessage = 'Could not determine pickup state';
export const noVehicleAvailableMessage = 'No vehicle category available for this service';
export const fareEstimateFailedMessage = 'Failed to estimate fare';
export const availableCabFetchFailedMessage = 'Failed to fetch available cabs';
export const serviceCurrentlyDisabledMessage = 'This service is currently disabled.';
export const bookingFeatureDisabledMessage = 'This booking feature is currently disabled.';
export const rideFeatureDisabledMessage = 'This ride type is currently disabled.';
export const paymentMethodDisabledMessage = 'This payment method is currently disabled.';
export const driverBookingActionsDisabledMessage = 'Driver booking actions are currently disabled.';
export const driverBackToBackTripsDisabledMessage = 'Back-to-back trips are currently disabled.';
export const driverInAppChatDisabledMessage = 'Driver in-app chat is currently disabled.';
export const driverPauseRideDisabledMessage = 'Driver pause ride and shop/stop are currently disabled.';
export const referralProgramDisabledMessage = 'Referral program is currently disabled.';



//----------------------- ride booking messages -----------------------

export const bookingCreatedSuccessfullyMessage = 'Ride booked successfully.';
export const bookingCancelledSuccessfullyMessage = 'Booking cancelled successfully.';
export const bookingStatusFetchedSuccessfullyMessage = 'Booking status fetched successfully.';
export const bookingHistoryFetchedSuccessfullyMessage = 'Booking history fetched successfully.';
export const scheduledRideFetchedSuccessfullyMessage = 'Scheduled rides fetched successfully.';

export const bookingCancellationFailedMessage = 'Failed to cancel booking.';
export const bookingCreationFailedMessage = 'Failed to create booking.';
export const bookingStatusFetchFailedMessage = 'Failed to fetch booking status.';
export const bookingHistoryFetchFailedMessage = 'Failed to fetch booking history.';
export const scheduledRideFetchFailedMessage = 'Failed to fetch scheduled rides.';

export const invalidBookingStatusMessage = 'Booking cannot be cancelled in current status.';
export const pickupAndDropRequiredMessage = 'Pickup and drop locations are required.';
export const vehicleCategoryRequiredMessage = 'Vehicle category is required.';
export const bookingIdRequiredMessage = 'Booking ID is required.';

export const driverRatedSuccessfullyMessage = 'Driver rated successfully.';
export const ratingSkippedSuccessfullyMessage = 'Rating skipped successfully.';
export const promoCodeAppliedSuccessfullyMessage = 'Promo code applied successfully.';
export const driverLocationFetchedSuccessfullyMessage = 'Driver location fetched successfully.';
export const paymentInitiatedSuccessfullyMessage = 'Payment initiated successfully.';

export const ratingFailedMessage = 'Failed to submit rating.';
export const promoCodeInvalidMessage = 'Invalid promo code.';
export const promoCodeExpiredMessage = 'Promo code expired.';
export const promoCodeMinOrderValueMessage = 'Minimum order value not met for this promo code.';
export const promoCodeUserUsageLimitReachedMessage = 'Promo code usage limit reached for this user.';
export const driverLocationFetchFailedMessage = 'Failed to fetch driver location.';
export const paymentInitiationFailedMessage = 'Failed to initiate payment.';

// ride

export const rideBookedSuccessfullyMessage = 'Ride booked successfully';
export const activeBookingFetchedSuccessfullyMessage = 'Active booking fetched successfully';
export const bookingDetailsFetchedSuccessfullyMessage = 'Booking details fetched successfully';
export const activeBookingNotFoundMessage = 'No active booking found';
export const invalidBookingPayloadMessage = 'Invalid booking payload';
export const bookingFetchFailedMessage = 'Failed to fetch booking';

// ride timeline constant messages

export const bookingTimelineFetchedSuccessfullyMessage = 'Booking timeline fetched successfully';
export const bookingTimelineNotFoundMessage = 'Booking timeline not found';
export const activityFetchedSuccessfullyMessage = 'Activity fetched successfully';
export const reviewEligibilityFetchedSuccessfullyMessage = 'Review eligibility fetched successfully';
export const rideSharedSuccessfullyMessage = 'Ride shared successfully.';
export const rideShareFetchSuccessfullyMessage = 'Ride shares fetched successfully.';
export const emergencyAlertCreatedSuccessfullyMessage = 'Emergency alert created successfully.';
export const emergencyAlertsFetchedSuccessfullyMessage = 'Emergency alerts fetched successfully.';
export const invalidRideSharePayloadMessage = 'Invalid ride share payload.';
export const invalidEmergencyAlertPayloadMessage = 'Invalid emergency alert payload.';
export const failedToShareRideMessage = 'Failed to share ride.';
export const failedToFetchRideSharesMessage = 'Failed to fetch ride shares.';
export const failedToCreateEmergencyAlertMessage = 'Failed to create emergency alert.';
export const failedToFetchEmergencyAlertsMessage = 'Failed to fetch emergency alerts.';


// ----------------------- Parcel booking Messages --------------------------

export const parcelFareEstimatedSuccessfullyMessage = 'Parcel fare estimated successfully.';
export const parcelBookedSuccessfullyMessage = 'Parcel booked successfully.';
export const parcelFetchedSuccessfullyMessage = 'Parcel booking fetched successfully.';
export const parcelHistoryFetchedSuccessfullyMessage = 'Parcel booking history fetched successfully.';
export const parcelCancelledSuccessfullyMessage = 'Parcel booking cancelled successfully.';
export const parcelStatusFetchedSuccessfullyMessage = 'Parcel booking status fetched successfully.';

export const parcelBookingNotFoundMessage = 'Parcel booking not found.';
export const invalidParcelBookingStatusMessage = 'Parcel booking cannot be cancelled in current status.';
export const senderDetailsRequiredMessage = 'Sender details are required.';
export const paymentMethodRequiredMessage = 'Payment method is required.';
export const parcelCategoryRequiredMessage = 'Parcel category is required.';
export const parcelBookingCreationFailedMessage = 'Failed to create parcel booking.';
export const parcelBookingFetchFailedMessage = 'Failed to fetch parcel booking.';
export const parcelHistoryFetchFailedMessage = 'Failed to fetch parcel history.';
export const parcelBookingCancellationFailedMessage = 'Failed to cancel parcel booking.';
export const parcelFareEstimateFailedMessage = 'Failed to estimate parcel fare.';

// Update
export const parcelUpdatedSuccessfullyMessage = 'Parcel booking updated successfully.';
export const parcelUpdateNotAllowedMessage = 'Parcel booking cannot be updated in current status.';
export const parcelUpdateFailedMessage = 'Failed to update parcel booking.';

// Track
export const parcelTrackingFetchedSuccessfullyMessage = 'Parcel tracking fetched successfully.';
export const parcelTrackingFetchFailedMessage = 'Failed to fetch parcel tracking.';

// Promo
export const promoAppliedSuccessfullyMessage = 'Promo code applied successfully.';
export const promoApplyFailedMessage = 'Failed to apply promo code.';
export const promoRemovedSuccessfullyMessage = 'Promo code removed successfully.';
export const promoRemoveFailedMessage = 'Failed to remove promo code.';
export const invalidPromoCodeMessage = 'Invalid promo code.';
export const promoCodeDisabledMessage = 'Promo code is disabled.';
export const promoCodeNotStartedMessage = 'Promo code is not active yet.';
export const promoCodeUsageLimitReachedMessage = 'Promo code usage limit reached.';
export const promoCodeLocationMismatchMessage = 'Promo code is not valid for this location.';
export const promoCodeBookingTypeMismatchMessage = 'Promo code is not valid for this service.';
export const promoListFetchedSuccessfullyMessage = 'Available promos fetched successfully.';
export const promoListFetchFailedMessage = 'Failed to fetch available promos.';

// Rewards
export const rewardAppliedSuccessfullyMessage = 'Reward coins applied successfully.';
export const rewardApplyFailedMessage = 'Failed to apply reward coins.';
export const rewardRemovedSuccessfullyMessage = 'Reward coins removed successfully.';
export const rewardRemoveFailedMessage = 'Failed to remove reward coins.';
export const rewardRedemptionDisabledMessage = 'Reward redemption is currently disabled.';
export const rewardCoinsInvalidMessage = 'Invalid reward coin amount.';
export const rewardCoinsInsufficientMessage = 'Insufficient reward coins.';
export const rewardDashboardFetchedMessage = 'Reward dashboard fetched successfully.';
export const rewardHistoryFetchedMessage = 'Reward history fetched successfully.';


//---------------------- airport --------------

export const airportRideFareEstimatedSuccessfullyMessage = 'Airport ride fare estimated successfully.';
export const airportRideBookedSuccessfullyMessage = 'Airport ride booked successfully.';
export const airportRideFetchedSuccessfullyMessage = 'Airport ride fetched successfully.';
export const airportRideHistoryFetchedSuccessfullyMessage = 'Airport ride history fetched successfully.';
export const airportRideCancelledSuccessfullyMessage = 'Airport ride cancelled successfully.';
export const airportRideUpdatedSuccessfullyMessage = 'Airport ride updated successfully.';
export const airportRideStatusFetchedSuccessfullyMessage = 'Airport ride status fetched successfully.';
export const airportRideTrackingFetchedSuccessfullyMessage = 'Airport ride tracking fetched successfully.';
export const airportRidePromoAppliedSuccessfullyMessage = 'Airport ride promo applied successfully.';

export const airportRideCreationFailedMessage = 'Failed to create airport ride.';
export const airportRideFetchFailedMessage = 'Failed to fetch airport ride.';
export const airportRideHistoryFetchFailedMessage = 'Failed to fetch airport ride history.';
export const airportRideCancellationFailedMessage = 'Failed to cancel airport ride.';
export const airportRideUpdateFailedMessage = 'Failed to update airport ride.';
export const airportRideStatusFetchFailedMessage = 'Failed to fetch airport ride status.';
export const airportRideTrackingFetchFailedMessage = 'Failed to fetch airport ride tracking.';
export const airportRidePromoApplyFailedMessage = 'Failed to apply airport ride promo.';

export const airportRideNotFoundMessage = 'Airport ride not found.';
export const invalidAirportRideStatusMessage = 'Airport ride cannot be cancelled in current status.';
export const airportRideUpdateNotAllowedMessage = 'Airport ride cannot be updated in current status.';
export const airportRideBookingIdRequiredMessage = 'Airport ride booking ID is required.';
export const airportRideVehicleCategoryRequiredMessage = 'Vehicle category is required.';
export const airportRidePickupRequiredMessage = 'Pickup location is required.';
export const airportRideDropRequiredMessage = 'Drop location is required.';
export const airportRideAirportRequiredMessage = 'Airport is required.';
export const airportRideTripTypeRequiredMessage = 'Trip type is required.';
export const airportRidePaymentMethodRequiredMessage = 'Payment method is required.';
export const airportRideScheduleRequiredMessage = 'Scheduled date is required.';
export const invalidAirportRideScheduleMessage = 'Scheduled date must be between 30 minutes and 30 days from now.';
export const invalidAirportPromoCodeMessage = 'Invalid promo code.';
export const airportPromoCodeLocationMismatchMessage = 'Promo code is not valid for this airport ride location.';
export const invalidAirportMessage = 'Invalid airport selected.';
export const invalidAirportTerminalMessage = 'Invalid airport terminal selected.';
export const airportTerminalNotBelongsMessage = 'Selected terminal does not belong to selected airport.';

//---------------------- rental --------------

export const rentalRideFareEstimatedSuccessfullyMessage = 'Rental ride fare estimated successfully.';
export const rentalRideBookedSuccessfullyMessage = 'Rental ride booked successfully.';
export const rentalRideFetchedSuccessfullyMessage = 'Rental ride fetched successfully.';
export const rentalRideHistoryFetchedSuccessfullyMessage = 'Rental ride history fetched successfully.';
export const rentalRideCancelledSuccessfullyMessage = 'Rental ride cancelled successfully.';
export const rentalRideUpdatedSuccessfullyMessage = 'Rental ride updated successfully.';
export const rentalRideStatusFetchedSuccessfullyMessage = 'Rental ride status fetched successfully.';
export const rentalRideTrackingFetchedSuccessfullyMessage = 'Rental ride tracking fetched successfully.';

export const rentalRideCreationFailedMessage = 'Failed to create rental ride.';
export const rentalRideFetchFailedMessage = 'Failed to fetch rental ride.';
export const rentalRideHistoryFetchFailedMessage = 'Failed to fetch rental ride history.';
export const rentalRideCancellationFailedMessage = 'Failed to cancel rental ride.';
export const rentalRideUpdateFailedMessage = 'Failed to update rental ride.';
export const rentalRideStatusFetchFailedMessage = 'Failed to fetch rental ride status.';
export const rentalRideTrackingFetchFailedMessage = 'Failed to fetch rental ride tracking.';

export const rentalRideNotFoundMessage = 'Rental ride not found.';
export const invalidRentalRideStatusMessage = 'Rental ride cannot be cancelled in current status.';
export const rentalRideUpdateNotAllowedMessage = 'Rental ride cannot be updated in current status.';
export const rentalRideBookingIdRequiredMessage = 'Rental ride booking ID is required.';
export const rentalRideVehicleCategoryRequiredMessage = 'Vehicle category is required.';
export const rentalRidePickupRequiredMessage = 'Pickup location is required.';
export const rentalRidePaymentMethodRequiredMessage = 'Payment method is required.';
export const rentalPackageRequiredMessage = 'Rental package is required.';
export const invalidRentalScheduleMessage = 'Scheduled date must be between 30 minutes and 30 days from now.';

export const outstationRideFareEstimatedSuccessfullyMessage = 'Outstation ride fare estimated successfully.';
export const outstationRideBookedSuccessfullyMessage = 'Outstation ride booked successfully.';
export const outstationRideFetchedSuccessfullyMessage = 'Outstation ride fetched successfully.';
export const outstationRideHistoryFetchedSuccessfullyMessage = 'Outstation ride history fetched successfully.';
export const outstationRideCancelledSuccessfullyMessage = 'Outstation ride cancelled successfully.';
export const outstationRideUpdatedSuccessfullyMessage = 'Outstation ride updated successfully.';
export const outstationRideStatusFetchedSuccessfullyMessage = 'Outstation ride status fetched successfully.';
export const outstationRideTrackingFetchedSuccessfullyMessage = 'Outstation ride tracking fetched successfully.';

export const outstationRideCreationFailedMessage = 'Failed to create outstation ride.';
export const outstationRideFetchFailedMessage = 'Failed to fetch outstation ride.';
export const outstationRideHistoryFetchFailedMessage = 'Failed to fetch outstation ride history.';
export const outstationRideCancellationFailedMessage = 'Failed to cancel outstation ride.';
export const outstationRideUpdateFailedMessage = 'Failed to update outstation ride.';
export const outstationRideStatusFetchFailedMessage = 'Failed to fetch outstation ride status.';
export const outstationRideTrackingFetchFailedMessage = 'Failed to fetch outstation ride tracking.';
export const outstationRidePauseSuccessfullyMessage = 'Outstation ride paused successfully.';
export const outstationRideResumeSuccessfullyMessage = 'Outstation ride resumed successfully.';
export const outstationRidePauseFailedMessage = 'Failed to pause outstation ride.';
export const outstationRideResumeFailedMessage = 'Failed to resume outstation ride.';

export const outstationRideNotFoundMessage = 'Outstation ride not found.';
export const invalidOutstationRideStatusMessage = 'Outstation ride cannot be cancelled in current status.';
export const outstationRideUpdateNotAllowedMessage = 'Outstation ride cannot be updated in current status.';
export const outstationRidePauseNotAllowedMessage = 'Outstation ride cannot be paused in current status.';
export const outstationRideResumeNotAllowedMessage = 'Outstation ride cannot be resumed in current status.';
export const outstationRideBookingIdRequiredMessage = 'Outstation ride booking ID is required.';
export const outstationRideVehicleCategoryRequiredMessage = 'Vehicle category is required.';
export const outstationRidePickupRequiredMessage = 'Pickup location is required.';
export const outstationRideDropRequiredMessage = 'Drop location is required.';
export const outstationRidePaymentMethodRequiredMessage = 'Payment method is required.';
export const outstationTripModeRequiredMessage = 'Outstation trip mode is required.';
export const outstationRidePauseReasonRequiredMessage = 'Pause reason is required.';
export const invalidOutstationScheduleMessage = 'Departure date must be between 30 minutes and 60 days from now.';
export const invalidOutstationReturnDateMessage = 'Return date must be after departure date for round trip rides.';
