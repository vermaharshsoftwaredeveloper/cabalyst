# Master Pricing Charges & Units Specification

## Overview & Scope
This document provides the definitive, empirical reference for all pricing fields, surcharges, and calculation units across all 5 service types supported by the RideSwift platform:
- **`LOCAL`**: Point-to-point urban rides.
- **`PARCEL`**: Package delivery with weight/category add-ons.
- **`AIRPORT`**: Airport transfer rides with flight, airport, and terminal integrations.
- **`OUTSTATION`**: Intercity multi-day/one-way/round-trip rides.
- **`RENTAL`**: Hourly package rentals with fixed durations and fixed distances.

---

## Master Pricing Charges & Units Table

| Pricing Charge / Field | Applicable Services | Calculated in Minutes, Hours, or Other? | Calculation Formula in Code | Exact Source Code Reference |
| :--- | :--- | :--- | :--- | :--- |
| **`perMinCharge`** | `LOCAL`, `PARCEL`, `AIRPORT`, `OUTSTATION` | **Minutes** | `durationMin * perMinCharge`<br>*(For Outstation: `max(durationMin - freeTime, 0) * perMinCharge`)* | [userPricingCalculator.helper.js:L24](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L24)<br>[userPricingCalculator.helper.js:L89](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L89) |
| **`freeTime`** | `OUTSTATION` | **Minutes** | Deducted from trip duration before per-minute billing: `max(durationMin - freeTime, 0)` | [userPricingCalculator.helper.js:L88](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L88) |
| **`waitingChargePerMin`** | `LOCAL`, `PARCEL`, `AIRPORT`, `OUTSTATION`, `RENTAL` | **Minutes** | `waitingMin * waitingChargePerMin` | [userPricingCalculator.helper.js:L25](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L25)<br>[userPricingCalculator.helper.js:L90](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L90)<br>[userPricingCalculator.helper.js:L159](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L159) |
| **`waitingChargeAfterMin`** | `LOCAL`, `PARCEL`, `AIRPORT`, `OUTSTATION` | **Minutes** | Grace period threshold in minutes before waiting fee starts accruing | [pricing.rules.js:L27](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/merchant/pricing/pricing.rules.js#L27) |
| **`cancellationFeeAfterMin`** | All Services | **Minutes** | Free cancellation grace period window in minutes from booking confirmation | [pricing.rules.js:L29](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/merchant/pricing/pricing.rules.js#L29) |
| **`haltCharge`** | `OUTSTATION` only | **Minutes** (`haltDurationMin`) | `haltChargeRate * Number(haltDurationMin \|\| 0)` | [userPricingCalculator.helper.js:L93-L95](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L93-L95) |
| **`fixedHours`** | `RENTAL` only | **Hours** | Package base duration in hours (e.g. 2, 4, 8 hrs) | [userPricingCalculator.helper.js:L146](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L146) |
| **`rateAfterFixedTime`** | `RENTAL` only | **Hours** (`extraHours`) | `extraHours * rateAfterFixedTime`<br>where `extraHours = max((durationMin / 60) - fixedHours, 0)` | [userPricingCalculator.helper.js:L162-L165](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L162-L165) |
| **`nightCharge`** | `LOCAL`, `PARCEL`, `AIRPORT`, `OUTSTATION`, `RENTAL` | **Nights (Per Night)** | `nightChargeRate * max(tripNights, 0)` | [userPricingCalculator.helper.js:L26-L27](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L26-L27)<br>[userPricingCalculator.helper.js:L98-L99](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L98-L99)<br>[userPricingCalculator.helper.js:L151-L152](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L151-L152) |
| **`driverAllowancePerDay`** | `OUTSTATION` only | **Days (Per Day)** | `driverAllowancePerDay * tripDays` | [userPricingCalculator.helper.js:L91](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L91)<br>[userPricingCalculator.helper.js:L113](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L113) |
| **`weatherCharge`** | `LOCAL`, `PARCEL`, `AIRPORT`, `RENTAL`, `OUTSTATION` | **Neither (Flat Surcharge)** | `isAdverseWeather ? weatherChargeRate : 0` | [userPricingCalculator.helper.js:L35-L36](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L35-L36)<br>[userPricingCalculator.helper.js:L105-L106](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L105-L106)<br>[userPricingCalculator.helper.js:L154-L155](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L154-L155) |
| **`peakHourCharge`** | `LOCAL`, `PARCEL`, `OUTSTATION` *(0 for Airport & Rental)* | **Neither (Flat Surcharge)** | Added directly to subtotal when ride is within peak time window | [userPricingCalculator.helper.js:L31](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L31)<br>[userPricingCalculator.helper.js:L103](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L103) |
| **`baseFare`** | `OUTSTATION`, `LOCAL`, `PARCEL`, `AIRPORT` | **Neither (Flat Base)** | Added directly to ride subtotal | [userPricingCalculator.helper.js:L22](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L22)<br>[userPricingCalculator.helper.js:L85](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L85) |
| **`minimumFare`** | `LOCAL`, `PARCEL`, `AIRPORT` | **Neither (Flat Floor)** | `max(rawSubtotal, minimumFare)` | [userPricingCalculator.helper.js:L38-L56](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L38-L56) |
| **`packageFare`** | `RENTAL` only | **Neither (Flat Package Base)** | Base cost of the package covering `fixedHours` & `fixedKm` | [userPricingCalculator.helper.js:L144](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L144) |
| **`perKmCharge`** | `LOCAL`, `PARCEL`, `AIRPORT`, `OUTSTATION` | **Neither (Per Km)** | `distanceKm * perKmCharge` | [userPricingCalculator.helper.js:L23](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L23)<br>[userPricingCalculator.helper.js:L86](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L86) |
| **`rateAfterFixedKm`** | `RENTAL` only | **Neither (Per Km)** | `max(distanceKm - fixedKm, 0) * rateAfterFixedKm` | [userPricingCalculator.helper.js:L164](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L164) |
| **`extraKmCharge`** | `OUTSTATION` only | **Neither (Per Km)** | Surcharge rate per km for distance traveled beyond scheduled route | [pricing.rules.js:L20](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/merchant/pricing/pricing.rules.js#L20) |
| **`airportSurcharge`** | `AIRPORT` only | **Neither (Flat Fee)** | Fixed pickup/drop surcharge at airport | [userPricingCalculator.helper.js:L33](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L33) |
| **`parkingCharge`** | `AIRPORT`, `OUTSTATION` | **Neither (Flat Fee / Per Day)** | Airport: Flat fee<br>Outstation: `daysCount * parkingCharge` | [userPricingCalculator.helper.js:L34](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L34)<br>[outstationRide.helper.js:L661](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/outstation/outstationRide.helper.js#L661) |
| **`cancellationFee`** | All Services | **Neither (Flat Fee)** | Fixed fee assessed upon late cancellation | [userPricingCalculator.helper.js:L101](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L101) |
| **`weightSurchargePerKg`** | `PARCEL` only | **Neither (Per Kg)** | `ceil(weightKg) * weightSurchargePerKg` | [parcelBooking.helper.js:L267-L276](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/parcel/parcelBooking.helper.js#L267-L276) |
| **`insuranceChargePer100`**| `PARCEL` only | **Neither (Per 100 Value)** | `ceil(parcelValue / 100) * insuranceChargePer100` | [parcelBooking.helper.js:L256-L265](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/parcel/parcelBooking.helper.js#L256-L265) |
| **`fragileItemSurcharge`** | `PARCEL` only | **Neither (Flat Fee)** | Fixed fee when `isFragile` or `parcelCategory === 'FRAGILE'` | [parcelBooking.helper.js:L245-L254](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/parcel/parcelBooking.helper.js#L245-L254) |
| **`codCharge`** | `PARCEL` only | **Neither (Flat Fee)** | Fixed fee when payment is on delivery (`payAt === 'DROP'`) | [parcelBooking.helper.js:L278-L287](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/parcel/parcelBooking.helper.js#L278-L287) |
| **`meetAndGreetFee`** | `AIRPORT` | **Disabled (Always 0)** | Explicitly set to `0` in calculation engine | [userPricingCalculator.helper.js:L37](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L37) |

---

## Breakdown by Unit of Measurement

### 1. Calculated in MINUTES
- **`perMinCharge`**: Billed per minute elapsed during the trip.
- **`freeTime`**: Duration in minutes excluded before calculating per-minute charge in Outstation.
- **`waitingChargePerMin`**: Billed per minute elapsed while waiting for passenger.
- **`waitingChargeAfterMin`**: Free waiting window in minutes before waiting fees begin.
- **`cancellationFeeAfterMin`**: Free cancellation grace window in minutes from confirmation.
- **`haltCharge`**: Multiplied by vehicle halt duration in minutes (`haltDurationMin`).

### 2. Calculated in HOURS
- **`fixedHours`**: Package base included duration in hours (Rental).
- **`rateAfterFixedTime`**: Multiplied by additional elapsed hours beyond `fixedHours` (`extraHours = max((durationMin / 60) - fixedHours, 0)`).

### 3. Calculated in DAYS / NIGHTS
- **`driverAllowancePerDay`**: Multiplied by number of trip days (`tripDays`).
- **`nightCharge`**: Multiplied by number of overnight trip nights (`tripNights`).

### 4. FLAT / Distance / Weight / Value Based (Neither Minutes nor Hours)
- **Flat Surcharges / Fees**: `weatherCharge`, `peakHourCharge`, `baseFare`, `minimumFare`, `packageFare`, `airportSurcharge`, `parkingCharge`, `cancellationFee`, `fragileItemSurcharge`, `codCharge`.
- **Per Kilometer**: `perKmCharge`, `rateAfterFixedKm`, `extraKmCharge`, `tollEstimatePerKm`.
- **Weight / Value**: `weightSurchargePerKg` (per kg), `insuranceChargePer100` (per 100 currency units of declared value).

---

## Notable Codebase Inconsistencies & Ground Truths

1. **`rateAfterFixedTime` (Hours vs. Minutes):**
   - **Engine Truth:** [userPricingCalculator.helper.js#L162-L165](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L162-L165) divides `durationMin` by 60 and multiplies the extra hours by `rateAfterFixedTime`.
   - **Documentation / Response Discrepancy:** Storybook docs label it as `Currency / Min`, and booking helpers label it as `extraMinuteCharge`.

2. **`haltCharge` (Minutes vs. Nights):**
   - **Engine Truth:** [userPricingCalculator.helper.js#L93-L95](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L93-L95) calculates `haltChargeRate * Number(haltDurationMin || 0)` (per minute of halt duration).
   - **Documentation Discrepancy:** Storybook docs label it as `Currency / Night` (*"Overnight vehicle halt / parking fee"*).

3. **`weatherCharge` (Flat vs. Duration):**
   - **Engine Truth:** [userPricingCalculator.helper.js#L35-L36](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/pricing/userPricingCalculator.helper.js#L35-L36) applies a flat one-time surcharge if `isAdverseWeather` is true, without any duration multiplier.
