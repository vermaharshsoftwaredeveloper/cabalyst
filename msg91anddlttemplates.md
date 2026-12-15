================================================================================
WHITE-LABEL MSG91 & DLT SMS TEMPLATES — SOS, BOOKINGS, AND BOOK FOR OTHERS
Sender ID / Header : NISVCE (or your approved 6-char DLT Header)
API Used in Backend: MSG91 Flow API v5 (https://control.msg91.com/api/v5/flow/)
Brand Variable     : ##merchantName## (Merchant's Business Name, max 30 chars)
================================================================================


--------------------------------------------------------------------------------
1. SOS ALERTS (Passenger SOS & Driver SOS)
--------------------------------------------------------------------------------

[TEMPLATE 1A] SOS Alert to Emergency Contact (Passenger or Driver)
DLT Category     : Transactional / Service Implicit
Backend Trigger  : createEmergencyAlertHelper & createDriverSafetyAlertHelper
Notes            : When Passenger hits SOS -> counterpartyRole = "Driver" (Driver Name & Phone).
                   When Driver hits SOS    -> counterpartyRole = "Passenger" (Passenger Name & Phone).

DLT Text:
EMERGENCY SOS ALERT from {#var#} ({#var#}). Ride ID: {#var#}. {#var#}: {#var#} ({#var#}), Vehicle: {#var#}. Live location: {#var#}{#var#}. Please check immediately. - {#var#}

MSG91 Flow Text:
EMERGENCY SOS ALERT from ##senderName## (##senderPhone##). Ride ID: ##bookingDisplayId##. ##counterpartyRole##: ##counterpartyName## (##counterpartyPhone##), Vehicle: ##vehicleInfo##. Live location: ##mapUrl1####mapUrl2##. Please check immediately. - ##merchantName##

Sample Variables JSON (Passenger Hit SOS -> Driver Details Included):
{
  "mobiles": "919876543210",
  "senderName": "Rahul Verma",
  "senderPhone": "+919876543210",
  "bookingDisplayId": "TRP-1042",
  "counterpartyRole": "Driver",
  "counterpartyName": "Vikram Singh",
  "counterpartyPhone": "+919123456789",
  "vehicleInfo": "Swift Dzire MP09AB1234",
  "mapUrl1": "https://maps.google.com/?q=22.71",
  "mapUrl2": "96,75.8577",
  "merchantName": "Metro Fleet Cabs"
}

Sample SMS Output (Passenger SOS):
EMERGENCY SOS ALERT from Rahul Verma (+919876543210). Ride ID: TRP-1042. Driver: Vikram Singh (+919123456789), Vehicle: Swift Dzire MP09AB1234. Live location: https://maps.google.com/?q=22.7196,75.8577. Please check immediately. - Metro Fleet Cabs

Sample SMS Output (Driver SOS):
EMERGENCY SOS ALERT from Vikram Singh (+919123456789). Ride ID: TRP-1042. Passenger: Rahul Verma (+919876543210), Vehicle: Swift Dzire MP09AB1234. Live location: https://maps.google.com/?q=22.7196,75.8577. Please check immediately. - Metro Fleet Cabs


[TEMPLATE 1B] SOS Alert to Merchant Owner / Admin
DLT Category     : Transactional / Service Implicit
Backend Trigger  : createEmergencyAlertHelper & createDriverSafetyAlertHelper (Merchant alert)

DLT Text:
URGENT SOS: {#var#} {#var#} ({#var#}) triggered SOS on Booking {#var#}. {#var#}: {#var#} ({#var#}), Vehicle: {#var#}. Location: {#var#}{#var#}. Open Merchant Dashboard immediately. - {#var#}

MSG91 Flow Text:
URGENT SOS: ##roleLabel## ##senderName## (##senderPhone##) triggered SOS on Booking ##bookingDisplayId##. ##counterpartyRole##: ##counterpartyName## (##counterpartyPhone##), Vehicle: ##vehicleInfo##. Location: ##mapUrl1####mapUrl2##. Open Merchant Dashboard immediately. - ##merchantName##

Sample Variables JSON:
{
  "mobiles": "919988776655",
  "roleLabel": "PASSENGER",
  "senderName": "Rahul Verma",
  "senderPhone": "+919876543210",
  "bookingDisplayId": "TRP-1042",
  "counterpartyRole": "Driver",
  "counterpartyName": "Vikram Singh",
  "counterpartyPhone": "+919123456789",
  "vehicleInfo": "Swift Dzire MP09AB1234",
  "mapUrl1": "https://maps.google.com/?q=22.71",
  "mapUrl2": "96,75.8577",
  "merchantName": "Metro Fleet Cabs"
}

Sample SMS Output:
URGENT SOS: PASSENGER Rahul Verma (+919876543210) triggered SOS on Booking TRP-1042. Driver: Vikram Singh (+919123456789), Vehicle: Swift Dzire MP09AB1234. Location: https://maps.google.com/?q=22.7196,75.8577. Open Merchant Dashboard immediately. - Metro Fleet Cabs


--------------------------------------------------------------------------------
2. BOOKINGS (Passenger Self Booking Lifecycle)
--------------------------------------------------------------------------------

[TEMPLATE 2A] Booking Confirmed + Start Ride OTP (To Passenger)
DLT Category     : Service Implicit
Backend Trigger  : createUnifiedBookingHelper / createWebBookingHelper / createAdminManualBookingHelper

DLT Text:
Hi {#var#}, your {#var#} booking {#var#} is confirmed. Pickup: {#var#}. Share Ride OTP {#var#} with driver to start trip. - {#var#}

MSG91 Flow Text:
Hi ##passengerName##, your ##serviceType## booking ##bookingDisplayId## is confirmed. Pickup: ##pickupShort##. Share Ride OTP ##rideOtp## with driver to start trip. - ##merchantName##

Sample Variables JSON:
{
  "mobiles": "919876543210",
  "passengerName": "Aditi Sharma",
  "serviceType": "LOCAL RIDE",
  "bookingDisplayId": "TRP-1042",
  "pickupShort": "Vijay Nagar, Indore",
  "rideOtp": "4829",
  "merchantName": "Metro Fleet Cabs"
}

Sample SMS Output:
Hi Aditi Sharma, your LOCAL RIDE booking TRP-1042 is confirmed. Pickup: Vijay Nagar, Indore. Share Ride OTP 4829 with driver to start trip. - Metro Fleet Cabs


[TEMPLATE 2B] Driver Assigned to Booking (To Passenger)
DLT Category     : Service Implicit
Backend Trigger  : acceptDriverBookingRequestHelper / assignBookingDriverHelper / updateBookingHelper

DLT Text:
Driver assigned for booking {#var#}! Driver: {#var#} ({#var#}), Vehicle: {#var#}. Ride Start OTP: {#var#}. Track: {#var#}{#var#} - {#var#}

MSG91 Flow Text:
Driver assigned for booking ##bookingDisplayId##! Driver: ##driverName## (##driverPhone##), Vehicle: ##vehicleInfo##. Ride Start OTP: ##rideOtp##. Track: ##trackUrl1####trackUrl2## - ##merchantName##

Sample Variables JSON:
{
  "mobiles": "919876543210",
  "bookingDisplayId": "TRP-1042",
  "driverName": "Vikram Singh",
  "driverPhone": "+919123456789",
  "vehicleInfo": "MP09CA4567",
  "rideOtp": "4829",
  "trackUrl1": "https://metrofleetcabs.in/t/",
  "trackUrl2": "tk_abc123xyz",
  "merchantName": "Metro Fleet Cabs"
}

Sample SMS Output:
Driver assigned for booking TRP-1042! Driver: Vikram Singh (+919123456789), Vehicle: MP09CA4567. Ride Start OTP: 4829. Track: https://metrofleetcabs.in/t/tk_abc123xyz - Metro Fleet Cabs


[TEMPLATE 2C] New Ride Assigned Manually by Merchant (To Driver)
DLT Category     : Service Implicit
Backend Trigger  : assignBookingDriverHelper / createAdminManualBookingHelper (with driverId)

DLT Text:
New {#var#} trip {#var#} assigned to you. Pickup: {#var#}. Customer: {#var#}. Est. Fare: Rs.{#var#}. Open Driver App to proceed. - {#var#}

MSG91 Flow Text:
New ##serviceType## trip ##bookingDisplayId## assigned to you. Pickup: ##pickupShort##. Customer: ##customerName##. Est. Fare: Rs.##fare##. Open Driver App to proceed. - ##merchantName##

Sample Variables JSON:
{
  "mobiles": "919123456789",
  "serviceType": "AIRPORT",
  "bookingDisplayId": "AIR-2091",
  "pickupShort": "Indore Airport T2",
  "customerName": "Aditi Sharma",
  "fare": "540.00",
  "merchantName": "Metro Fleet Cabs"
}

Sample SMS Output:
New AIRPORT trip AIR-2091 assigned to you. Pickup: Indore Airport T2. Customer: Aditi Sharma. Est. Fare: Rs.540.00. Open Driver App to proceed. - Metro Fleet Cabs


[TEMPLATE 2D] Booking Cancelled (To Passenger)
DLT Category     : Service Implicit
Backend Trigger  : cancelBookingHelper / cancelDriverBookingHelper

DLT Text:
Your booking {#var#} has been cancelled ({#var#}). For any assistance, please contact support. - {#var#}

MSG91 Flow Text:
Your booking ##bookingDisplayId## has been cancelled (##reason##). For any assistance, please contact support. - ##merchantName##

Sample Variables JSON:
{
  "mobiles": "919876543210",
  "bookingDisplayId": "TRP-1042",
  "reason": "Cancelled by user",
  "merchantName": "Metro Fleet Cabs"
}

Sample SMS Output:
Your booking TRP-1042 has been cancelled (Cancelled by user). For any assistance, please contact support. - Metro Fleet Cabs


[TEMPLATE 2E] Ride Completed / Payment Receipt (To Passenger)
DLT Category     : Service Implicit
Backend Trigger  : completeDriverBookingHelper / completeRideHelper

DLT Text:
Trip {#var#} completed! Total Fare: Rs.{#var#} via {#var#}. Thank you for riding with {#var#}. You may download your invoice from the app.

MSG91 Flow Text:
Trip ##bookingDisplayId## completed! Total Fare: Rs.##finalFare## via ##paymentMethod##. Thank you for riding with ##merchantName##. You may download your invoice from the app.

Sample Variables JSON:
{
  "mobiles": "919876543210",
  "bookingDisplayId": "TRP-1042",
  "finalFare": "265.00",
  "paymentMethod": "ONLINE",
  "merchantName": "Metro Fleet Cabs"
}

Sample SMS Output:
Trip TRP-1042 completed! Total Fare: Rs.265.00 via ONLINE. Thank you for riding with Metro Fleet Cabs. You may download your invoice from the app.


--------------------------------------------------------------------------------
3. BOOK FOR OTHERS (Sent to bookedForPhone when bookedFor === 'OTHER')
--------------------------------------------------------------------------------

[TEMPLATE 3A] Ride Booked For Someone Else (To bookedForPhone at Booking Creation)
DLT Category     : Service Implicit
Backend Trigger  : Booking created where bookedFor === 'OTHER' && bookedForPhone
Notes            : Detailed SMS since the rider may not have the app installed. Includes fare,
                   payment mode, OTP, and clarifies driver & live tracking link will arrive via SMS.

DLT Text:
Hi {#var#}, {#var#} has booked a {#var#} ride for you (ID: {#var#}). Pickup: {#var#}. Drop: {#var#}. Est. Fare: Rs.{#var#} ({#var#}). Share Ride OTP {#var#} with the driver to start your trip. Driver details and live tracking link will be sent via SMS once assigned (no app required). - {#var#}

MSG91 Flow Text:
Hi ##riderName##, ##bookedByName## has booked a ##serviceType## ride for you (ID: ##bookingDisplayId##). Pickup: ##pickupShort##. Drop: ##dropShort##. Est. Fare: Rs.##fare## (##paymentMethod##). Share Ride OTP ##rideOtp## with the driver to start your trip. Driver details and live tracking link will be sent via SMS once assigned (no app required). - ##merchantName##

Sample Variables JSON:
{
  "mobiles": "919911223344",
  "riderName": "Priya Patel",
  "bookedByName": "Rahul Verma",
  "serviceType": "LOCAL RIDE",
  "bookingDisplayId": "TRP-1045",
  "pickupShort": "Palasia Square, Indore",
  "dropShort": "Rajwada, Indore",
  "fare": "249.00",
  "paymentMethod": "CASH",
  "rideOtp": "7314",
  "merchantName": "Metro Fleet Cabs"
}

Sample SMS Output:
Hi Priya Patel, Rahul Verma has booked a LOCAL RIDE ride for you (ID: TRP-1045). Pickup: Palasia Square, Indore. Drop: Rajwada, Indore. Est. Fare: Rs.249.00 (CASH). Share Ride OTP 7314 with the driver to start your trip. Driver details and live tracking link will be sent via SMS once assigned (no app required). - Metro Fleet Cabs


[TEMPLATE 3B] Driver Assigned for Book-For-Others Ride (To bookedForPhone)
DLT Category     : Service Implicit
Backend Trigger  : Driver assigned/accepted where bookedFor === 'OTHER' && bookedForPhone

DLT Text:
Hi {#var#}, driver {#var#} ({#var#}, Vehicle: {#var#}) is on the way for ride {#var#} booked by {#var#}. OTP: {#var#}. Track: {#var#}{#var#} - {#var#}

MSG91 Flow Text:
Hi ##riderName##, driver ##driverName## (##driverPhone##, Vehicle: ##vehicleInfo##) is on the way for ride ##bookingDisplayId## booked by ##bookedByName##. OTP: ##rideOtp##. Track: ##trackUrl1####trackUrl2## - ##merchantName##

Sample Variables JSON:
{
  "mobiles": "919911223344",
  "riderName": "Priya Patel",
  "driverName": "Vikram Singh",
  "driverPhone": "+919123456789",
  "vehicleInfo": "MP09CA4567",
  "bookingDisplayId": "TRP-1045",
  "bookedByName": "Rahul Verma",
  "rideOtp": "7314",
  "trackUrl1": "https://metrofleetcabs.in/t/",
  "trackUrl2": "tk_xyz789",
  "merchantName": "Metro Fleet Cabs"
}

Sample SMS Output:
Hi Priya Patel, driver Vikram Singh (+919123456789, Vehicle: MP09CA4567) is on the way for ride TRP-1045 booked by Rahul Verma. OTP: 7314. Track: https://metrofleetcabs.in/t/tk_xyz789 - Metro Fleet Cabs
