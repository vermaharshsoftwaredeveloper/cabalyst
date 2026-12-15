# RideSwift Service Variants Pricing Calculation Formulas & Engine Specification

## 1. Global Scope Resolution & Rule Priority Hierarchy
When a user requests a quote or books any ride, `resolveApplicablePricingRule` resolves the merchant's active `PricingRule` for the composite key `(merchantId, serviceTypeId, vehicleCategoryId)`.

The lookup executes the following fallback cascade:
1. **CITY Scope**: Evaluated first if pickup city is identified.
2. **STATE Scope**: Evaluated if no active city rule exists, or if only pickup state is identified.
3. **GLOBAL Scope**: Evaluated as the merchant's default nationwide fallback.
4. **Explicit `pricingRuleId` (Rental Packages)**: If a specific package or rule ID is passed, it looks up that exact record directly. If not found, it fails immediately to prevent assigning an incorrect package.

---

## 2. Universal Currency & Precision Rule
- All currency calculations adhere strictly to `toRound2(value)` (2 decimal places).
- Every intermediate multiplication or addition is rounded before being summed into the subtotal.

---

## 3. Variant 1: LOCAL (Point-to-Point City Rides)

### Applicable Files
- Engine: `src/api/v1/helper/user/pricing/userPricingCalculator.helper.js` (`calculateCommonRidePricing`)
- Schema: `src/api/v1/formatters/merchant/pricing/pricing.formatter.js` (`pricingServiceSchemas.LOCAL`)

### Configuration Fields
| Field Name | Type | Required | Units | Description |
| :--- | :--- | :--- | :--- | :--- |
| `perKmCharge` | Float | Yes | Per Km | Rate per kilometer driven |
| `perMinCharge` | Float | Yes | Per Minute | Rate per minute of trip duration |
| `minimumFare` | Float | Yes | Flat Floor | Minimum subtotal threshold |
| `baseFare` | Float | No | Flat Base | Boarding fare (defaults to 0) |
| `waitingChargePerMin` | Float | No | Per Minute | Waiting fee per minute |
| `waitingChargeAfterMin` | Float | No | Minutes | Free waiting threshold window |
| `nightCharge` | Float | No | Per Night | Night driving surcharge rate |
| `peakHourCharge` | Float | No | Flat Fee | High-demand surge fee |
| `weatherCharge` | Float | No | Flat Fee | Adverse weather fee |
| `cancellationFee` | Float | No | Flat Fee | Late cancellation penalty fee |

### Calculation Formulas
```text
distanceCharge = round2(distanceKm * perKmCharge)
timeCharge     = round2(durationMin * perMinCharge)
waitingCharge  = round2(max(waitingMin - waitingChargeAfterMin, 0) * waitingChargePerMin)
nightCharge    = round2(tripNights * nightChargeRate)
peakHourCharge = round2(pricingConfig.peakHourCharge || 0)
weatherCharge  = isAdverseWeather ? round2(weatherChargeRate) : 0

rawSubtotal = round2(
    baseFare +
    distanceCharge +
    timeCharge +
    waitingCharge +
    nightCharge +
    peakHourCharge +
    weatherCharge
)

minimumFareAdjustment = rawSubtotal < minimumFare 
    ? round2(minimumFare - rawSubtotal) 
    : 0

subtotal = round2(rawSubtotal + minimumFareAdjustment)
tripFare = max(subtotal - discount, 0)
finalFare = round2(tripFare + previousCancellationFee)
```

### Real-World Payload Preview
```json
{
  "serviceCode": "LOCAL",
  "baseFare": 20.00,
  "distanceCharge": 95.50,
  "timeCharge": 36.00,
  "waitingCharge": 0.00,
  "nightCharge": 0.00,
  "peakHourCharge": 25.00,
  "airportSurcharge": 0.00,
  "parkingCharge": 0.00,
  "weatherCharge": 0.00,
  "meetAndGreetFee": 0.00,
  "minimumFare": 60.00,
  "minimumFareAdjustment": 0.00,
  "subtotal": 176.50,
  "discount": 0.00,
  "tripFare": 176.50,
  "previousCancellationFee": 0.00,
  "finalFare": 176.50
}
```

---

## 4. Variant 2: PARCEL (Courier & Package Delivery)

### Applicable Files
- Engine: `src/api/v1/helper/user/parcel/parcelBooking.helper.js` (`calculateParcelFare` + `calculateParcelAddonChargesFromConfig`)
- Base Engine: `src/api/v1/helper/user/pricing/userPricingCalculator.helper.js` (`calculateCommonRidePricing`)
- Schema: `src/api/v1/formatters/merchant/pricing/pricing.formatter.js` (`pricingServiceSchemas.PARCEL`)

### Configuration Fields
| Field Name | Type | Required | Units | Description |
| :--- | :--- | :--- | :--- | :--- |
| `perKmCharge` | Float | Yes | Per Km | Base transport rate per km |
| `perMinCharge` | Float | Yes | Per Minute | Base transport rate per minute |
| `minimumFare` | Float | Yes | Flat Floor | Minimum base delivery floor |
| `weightSurchargePerKg` | Float | No | Per Kg | Surcharge per kg of parcel weight |
| `codCharge` | Float | No | Flat Fee | Cash On Delivery handling surcharge |
| `fragileItemSurcharge` | Float | No | Flat Fee | Fragile package handling surcharge |
| `insuranceChargePer100` | Float | No | Per 100 Value | Insurance charge per 100 declared parcel value |
| `maxWeightInKg` | Float | No | Kilograms | Max weight permissible |

### Calculation Formulas
```text
// 1. Base Transportation Component
baseDelivery = calculateCommonRidePricing(distanceKm, durationMin, ...)

// 2. Add-on Surcharges
appliedCharges = []
if (isFragile || parcelCategory === 'FRAGILE') {
    appliedCharges.push(fragileItemSurcharge)
}
if (parcelValue > 0 && insuranceChargePer100 > 0) {
    appliedCharges.push(ceil(parcelValue / 100) * insuranceChargePer100)
}
if (weightKg > 0 && weightSurchargePerKg > 0) {
    appliedCharges.push(ceil(weightKg) * weightSurchargePerKg)
}
if (payAt === 'DROP' && codCharge > 0) {
    appliedCharges.push(codCharge)
}

parcelHandlingCharge = round2(sum(appliedCharges))
subtotal = round2(baseDelivery.subtotal + parcelHandlingCharge)
tripFare = max(subtotal - discount, 0)
finalFare = round2(tripFare + previousCancellationFee)
```

### Real-World Payload Preview
```json
{
  "serviceCode": "PARCEL",
  "baseFare": 15.00,
  "distanceCharge": 65.00,
  "timeCharge": 22.00,
  "minimumFare": 50.00,
  "minimumFareAdjustment": 0.00,
  "parcelHandlingCharge": 55.00,
  "appliedCharges": [
    {
      "chargeCode": "FRAGILE_ITEM_SURCHARGE",
      "calculationType": "FIXED",
      "amount": 20.00,
      "unitValue": 1
    },
    {
      "chargeCode": "WEIGHT_SURCHARGE",
      "calculationType": "PER_UNIT",
      "amount": 25.00,
      "unitValue": 1
    },
    {
      "chargeCode": "COD_CHARGE",
      "calculationType": "FIXED",
      "amount": 10.00,
      "unitValue": 1
    }
  ],
  "subtotal": 157.00,
  "discount": 0.00,
  "tripFare": 157.00,
  "finalFare": 157.00
}
```

---

## 5. Variant 3: AIRPORT (Airport Transfers)

### Applicable Files
- Engine: `src/api/v1/helper/user/airport/airportRide.helper.js` (`airportRideFareEstimateHelper`)
- Base Engine: `src/api/v1/helper/user/pricing/userPricingCalculator.helper.js` (`calculateCommonRidePricing`)
- Schema: `src/api/v1/formatters/merchant/pricing/pricing.formatter.js` (`pricingServiceSchemas.AIRPORT`)

### Configuration Fields
| Field Name | Type | Required | Units | Description |
| :--- | :--- | :--- | :--- | :--- |
| `perKmCharge` | Float | Yes | Per Km | Rate per kilometer driven |
| `perMinCharge` | Float | Yes | Per Minute | Rate per minute of transit |
| `minimumFare` | Float | Yes | Flat Floor | Minimum airport trip floor fare |
| `airportSurcharge` | Float | No | Flat Fee | Airport entry/terminal access fee |
| `parkingCharge` | Float | No | Flat Fee | Terminal parking fee |
| `advancePayment` | Object | No | Config | Advance payment split config |
| `meetAndGreetFee` | Float | No | - | Hardcoded strictly to 0 |
| `peakHourCharge` | Float | No | - | Hardcoded strictly to 0 |

### Calculation Formulas
```text
// Codebase Rules: Airport zeroes peak surge and meet & greet fee
peakHourCharge  = 0
meetAndGreetFee = 0

distanceCharge   = round2(distanceKm * perKmCharge)
timeCharge       = round2(durationMin * perMinCharge)
waitingCharge    = round2(waitingMin * waitingChargePerMin)
nightCharge      = round2(tripNights * nightChargeRate)
airportSurcharge = round2(pricingConfig.airportSurcharge || 0)
parkingCharge    = round2(pricingConfig.parkingCharge || 0)
weatherCharge    = isAdverseWeather ? round2(weatherChargeRate) : 0

rawSubtotal = round2(
    baseFare +
    distanceCharge +
    timeCharge +
    waitingCharge +
    nightCharge +
    airportSurcharge +
    parkingCharge +
    weatherCharge
)

minimumFareAdjustment = rawSubtotal < minimumFare 
    ? round2(minimumFare - rawSubtotal) 
    : 0

subtotal = round2(rawSubtotal + minimumFareAdjustment)
tripFare = max(subtotal - discount, 0)
finalFare = round2(tripFare + previousCancellationFee)

// Advance Payment Calculation
advanceRule = isScheduled 
    ? (advancePayment.schedule || advancePayment.bookNow)
    : (advancePayment.bookNow || advancePayment.schedule)

requiredAdvanceAmount = advanceRule.type === 'PERCENTAGE'
    ? round2((finalFare * advanceRule.value) / 100)
    : min(round2(advanceRule.value), finalFare)

remainingAmount = round2(finalFare - requiredAdvanceAmount)
```

### Real-World Payload Preview
```json
{
  "serviceCode": "AIRPORT",
  "baseFare": 30.00,
  "distanceCharge": 350.00,
  "timeCharge": 90.00,
  "waitingCharge": 0.00,
  "nightCharge": 50.00,
  "peakHourCharge": 0.00,
  "airportSurcharge": 100.00,
  "parkingCharge": 50.00,
  "weatherCharge": 0.00,
  "meetAndGreetFee": 0.00,
  "minimumFare": 250.00,
  "minimumFareAdjustment": 0.00,
  "subtotal": 670.00,
  "discount": 0.00,
  "tripFare": 670.00,
  "finalFare": 670.00,
  "advancePayment": {
    "isAdvanceRequired": true,
    "requiredAdvanceAmount": 134.00,
    "remainingAmount": 536.00,
    "ruleApplied": {
      "mode": "SCHEDULE",
      "type": "PERCENTAGE",
      "value": 20
    }
  }
}
```

---

## 6. Variant 4: OUTSTATION (Intercity Trips)

### Applicable Files
- Engine: `src/api/v1/helper/user/pricing/userPricingCalculator.helper.js` (`calculateOutstationPricing`)
- Service Helper: `src/api/v1/helper/user/outstation/outstationRide.helper.js` (`calculateOutstationFare`)
- Schema: `src/api/v1/formatters/merchant/pricing/pricing.formatter.js` (`pricingServiceSchemas.OUTSTATION`)

### Configuration Fields
| Field Name | Type | Required | Units | Description |
| :--- | :--- | :--- | :--- | :--- |
| `baseFare` | Float | Yes | Flat Base | Base starting fare |
| `perKmCharge` | Float | Yes | Per Km | Rate per kilometer |
| `perMinCharge` | Float | Yes | Per Minute | Rate per billable minute |
| `freeTime` | Float | Yes | Minutes | Minutes excluded before per-minute charges start |
| `driverAllowancePerDay` | Float | Yes | Per Day | Daily food and stay allowance for driver |
| `haltCharge` | Float | Yes | Per Minute | Surcharge per minute of vehicle halt/pause |
| `extraKmCharge` | Float | Yes | Per Km | Rate per extra kilometer |
| `nightCharge` | Float | No | Per Night | Overnight road travel surcharge |
| `oneWayTripPriceHikeInPercentage` | Float | No | Percent (0-100) | Percentage hike applied ONLY to ONE_WAY trips |
| `advancePayment` | Object | No | Config | Advance payment split config |

### Calculation Formulas
```text
// 1. Distance & Duration Multipliers
if (tripMode === 'ROUND_TRIP') {
    effectiveDistance = distanceKm * 2
    effectiveDuration = durationMin * 2
} else {
    effectiveDistance = distanceKm
    effectiveDuration = durationMin
}

// 2. Day Count
daysCount = explicitDays || (tripMode === 'ROUND_TRIP' && returnDate ? max(1, ceil((returnDate - departureDate) / 86400000)) : 1)

// 3. Billable Duration
billableDuration = max(effectiveDuration - freeTime, 0)

// 4. Base Rate Surcharges
distanceCharge  = round2(effectiveDistance * perKmCharge)
timeCharge      = round2(billableDuration * perMinCharge)
waitingCharge   = round2(waitingMin * waitingChargePerMin)
driverAllowance = round2(driverAllowancePerDay * daysCount)
haltCharge      = round2(haltChargeRate * haltDurationMin)
nightCharge     = round2(nightChargeRate * tripNights)
weatherCharge   = isAdverseWeather ? round2(weatherChargeRate) : 0

rawSubtotal = round2(
    baseFare +
    distanceCharge +
    timeCharge +
    waitingCharge +
    driverAllowance +
    haltCharge +
    nightCharge +
    peakHourCharge +
    weatherCharge
)

// 5. ONE_WAY Trip Price Hike Calculation
isOneWay = String(tripMode || 'ONE_WAY').toUpperCase() === 'ONE_WAY'
validHikePercentage = isOneWay ? min(max(pricingConfig.oneWayTripPriceHikeInPercentage || 0, 0), 100) : 0

oneWayTripPriceHikeAmount = (isOneWay && validHikePercentage > 0)
    ? round2((rawSubtotal * validHikePercentage) / 100)
    : 0

subtotal = round2(rawSubtotal + oneWayTripPriceHikeAmount)
tripFare = max(subtotal - discount, 0)
finalFare = round2(tripFare + previousCancellationFee)
```

### Real-World Payload Preview (ONE_WAY with 50% Hike)
```json
{
  "serviceCode": "OUTSTATION",
  "tripMode": "ONE_WAY",
  "daysCount": 1,
  "estimatedDistanceKm": 240.00,
  "baseFare": 250.00,
  "distanceCharge": 2880.00,
  "timeCharge": 0.00,
  "freeTime": 60.00,
  "driverAllowance": 400.00,
  "haltCharge": 0.00,
  "nightCharge": 0.00,
  "peakHourCharge": 0.00,
  "oneWayTripPriceHikeInPercentage": 50.00,
  "oneWayTripPriceHikeAmount": 1765.00,
  "subtotal": 5295.00,
  "discount": 0.00,
  "tripFare": 5295.00,
  "finalFare": 5295.00,
  "advancePayment": {
    "isAdvanceRequired": true,
    "requiredAdvanceAmount": 1323.75,
    "remainingAmount": 3971.25,
    "ruleApplied": {
      "mode": "SCHEDULE",
      "type": "PERCENTAGE",
      "value": 25
    }
  }
}
```

---

## 7. Variant 5: RENTAL (Hourly Packages)

### Applicable Files
- Engine: `src/api/v1/helper/user/pricing/userPricingCalculator.helper.js` (`calculateRentalPricing`)
- Service Helper: `src/api/v1/helper/user/rental/rentalRide.helper.js` (`calculateRentalFare`)
- Schema: `src/api/v1/formatters/merchant/pricing/pricing.formatter.js` (`pricingServiceSchemas.RENTAL`)

### Configuration Fields
| Field Name | Type | Required | Units | Description |
| :--- | :--- | :--- | :--- | :--- |
| `packageName` | String | Yes | Name | Package name (e.g., "4 Hours 40 Kms") |
| `packageFare` | Float | Yes | Flat Base | Flat base cost of package |
| `fixedKm` | Float | Yes | Kilometers | Kilometers included in package |
| `fixedHours` | Float | Yes | Hours | Hours included in package |
| `rateAfterFixedKm` | Float | Yes | Per Km | Surcharge per extra kilometer exceeded |
| `rateAfterFixedTime` | Float | Yes | Per Hour | Surcharge per extra hour exceeded |
| `advancePayment` | Object | No | Config | Advance payment split config |
| `peakHourCharge` | Float | No | - | Hardcoded strictly to 0 |

### Calculation Formulas
```text
// Codebase Rule: Rental zeroes peak surge
peakHourCharge = 0

// 1. Extra Distance and Duration Overages
extraKm    = max(distanceKm - fixedKm, 0)
extraHours = max((durationMin / 60) - fixedHours, 0)

// 2. Overage Surcharges
distanceCharge = round2(extraKm * rateAfterFixedKm)
timeCharge     = round2(extraHours * rateAfterFixedTime)
waitingCharge  = round2(waitingMin * waitingChargePerMin)
nightCharge    = round2(tripNights * nightChargeRate)
weatherCharge  = isAdverseWeather ? round2(weatherChargeRate) : 0

subtotal = round2(
    packageFare +
    distanceCharge +
    timeCharge +
    waitingCharge +
    nightCharge +
    weatherCharge
)

tripFare = max(subtotal - discount, 0)
finalFare = round2(tripFare + previousCancellationFee)
```

### Real-World Payload Preview
```json
{
  "serviceCode": "RENTAL",
  "packageName": "4 Hours 40 Kms",
  "packageFare": 550.00,
  "fixedKm": 40.00,
  "fixedHours": 4.00,
  "distanceCharge": 110.00,
  "timeCharge": 75.00,
  "extraKm": 10.00,
  "extraHours": 1.00,
  "waitingCharge": 0.00,
  "nightCharge": 0.00,
  "weatherCharge": 0.00,
  "peakHourCharge": 0.00,
  "subtotal": 735.00,
  "discount": 0.00,
  "tripFare": 735.00,
  "finalFare": 735.00,
  "advancePayment": {
    "isAdvanceRequired": true,
    "requiredAdvanceAmount": 150.00,
    "remainingAmount": 585.00,
    "ruleApplied": {
      "mode": "BOOK_NOW",
      "type": "FIXED",
      "value": 150
    }
  }
}
```
