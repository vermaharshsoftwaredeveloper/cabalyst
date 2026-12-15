# Merchant Vehicle API Documentation

The Merchant Vehicle module lets a merchant manage its fleet: browse vehicle categories, inspect document requirements, create vehicles, map drivers, block/unblock vehicles, export fleet data, and submit category suggestions.

All endpoints are served under `/v1/merchant/vehicles`.

---

## Authentication and Access

Every endpoint below requires:

* `Authorization: Bearer <merchant-access-token>`
* An active user account
* Role: `MERCHANT_OWNER`, `MERCHANT_ADMIN`, or `MERCHANT_STAFF`
* An active merchant context and the merchant's `WEB_ACCESS` feature enabled

The merchant is resolved from the authenticated token. Do **not** send `merchantId` in request body/query; a merchant can only access its own records.

## Common Response Wrapper

All success responses use this envelope:

```json
{
  "status": true,
  "subCode": 200,
  "message": "Success message",
  "error": "",
  "items": {}
}
```

Create APIs return `subCode: 201`. Validation/business-rule failures return `400`; inaccessible records normally return `404`; authentication/permission failures return `401` or `403`.

> [!NOTE]
> The response formatter converts values in fields named `status` and `targetType` to camel case. For example, database values `ACTIVE`, `PENDING`, and `VEHICLE` appear as `active`, `pending`, and `vehicle` in responses. Request enum values must be sent in uppercase.

---

## Enums

| Field | Allowed request values |
|---|---|
| `vehicleType` | `TWO_WHEELER`, `THREE_WHEELER`, `FOUR_WHEELER` |
| `fuelType` | `PETROL`, `DIESEL`, `CNG`, `ELECTRIC`, `HYBRID` |
| `registrationType` | `PRIVATE`, `COMMERCIAL` |
| Vehicle list `status` filter | `ALL`, `ACTIVE`, `BLOCKED` |
| Category suggestion `status` filter | `PENDING`, `APPROVED`, `REJECTED` |

---

## Vehicle Creation Flow

1. Fetch categories using `GET /categories`.
2. After selecting a category, fetch its document rules using `GET /categories/:id/rules` or `GET /create-config?vehicleCategoryId=:id`.
3. Create the vehicle using `POST /create`, including applicable documents and an optional driver assignment.
4. Use list/detail APIs to show the fleet and use mapping/block APIs to manage operations.

---

## API Reference

### 1. List Vehicle Categories

Returns active global categories and active categories customized by the current merchant. If global and merchant categories have the same name, the merchant category is preferred.

* **URL**: `/v1/merchant/vehicles/categories`
* **Method**: `GET`
* **Query Parameters**:
  * `page` (number, optional, default: `1`)
  * `limit` (number, optional, default: `50`)
  * `search` (string, optional; case-insensitive category-name search)
  * `vehicleType` (enum, optional: `TWO_WHEELER`, `THREE_WHEELER`, `FOUR_WHEELER`)
* **Response Body**:

  ```json
  {
    "status": true,
    "subCode": 200,
    "message": "Merchant vehicle categories fetched successfully",
    "error": "",
    "items": {
      "items": [
        {
          "id": "vehicle-category-master-id",
          "name": "Sedan",
          "vehicleType": "FOUR_WHEELER",
          "seatingCapacity": 4,
          "status": "active",
          "isActive": true,
          "createdAt": "2026-08-17T00:00:00.000Z",
          "updatedAt": "2026-08-17T00:00:00.000Z"
        }
      ],
      "pagination": { "page": 1, "limit": 50, "total": 1, "totalPages": 1 },
      "merchantId": "merchant-id"
    }
  }
  ```

---

### 2. Customize a Vehicle Category

Updates a category owned by the merchant. If the selected category is global, the system creates (or updates) a merchant-specific clone/override.

* **URL**: `/v1/merchant/vehicles/categories/update/:id`
* **Method**: `PUT`
* **Path Parameters**:
  * `id` (string, required; category ID received from `/categories`)
* **Headers**: `Content-Type: application/json`
* **Request Body**: All fields are optional.

  ```json
  {
    "name": "Sedan Premium",
    "vehicleType": "FOUR_WHEELER",
    "seatingCapacity": 5
  }
  ```

* **Response Body**:

  ```json
  {
    "status": true,
    "subCode": 200,
    "message": "Category customized successfully",
    "error": "",
    "items": {
      "id": "merchant-category-id",
      "name": "Sedan Premium",
      "vehicleType": "FOUR_WHEELER",
      "seatingCapacity": 5,
      "status": "active",
      "isActive": true
    }
  }
  ```

---

### 3. Get Category Document Rules

Returns active merchant document rules of target type `VEHICLE` that apply to the selected category. Category-generic rules and category-specific rules are both included.

* **URL**: `/v1/merchant/vehicles/categories/:id/rules`
* **Method**: `GET`
* **Path Parameters**:
  * `id` (string, required; vehicle category master ID)
* **Response Body**:

  ```json
  {
    "status": true,
    "subCode": 200,
    "message": "Merchant vehicle category fetched successfully",
    "error": "",
    "items": {
      "category": {
        "id": "vehicle-category-master-id",
        "name": "Sedan",
        "vehicleType": "FOUR_WHEELER",
        "seatingCapacity": 4,
        "status": "active",
        "isActive": true
      },
      "rules": [
        {
          "ruleId": "rule-id",
          "id": "rule-id",
          "title": "Registration Certificate",
          "targetType": "vehicle",
          "isActive": true,
          "isRequired": true,
          "isEditable": true,
          "documentNumberRequired": true,
          "frontImageRequired": true,
          "backImageRequired": false,
          "expiryRequired": false,
          "sortOrder": 1
        }
      ],
      "ruleCount": 1
    }
  }
  ```

---

### 4. Get Vehicle Create Configuration

This is a convenience API for the create screen.

* **URL**: `/v1/merchant/vehicles/create-config`
* **Method**: `GET`
* **Query Parameters**:
  * `vehicleCategoryId` (string, optional; alternatively `categoryId`)
  * `page`, `limit`, `search`, `vehicleType` (optional; used only when no category ID is supplied)
* **Behavior**:
  * Without a category ID: returns `{ categories, pagination, merchantId }`.
  * With a category ID: returns the exact same category-and-rules payload as API 3.

Example:

```http
GET /v1/merchant/vehicles/create-config?vehicleCategoryId=vehicle-category-master-id
```

---

### 5. Create Merchant Vehicle

Creates a physical merchant vehicle and optionally saves vehicle documents and assigns one merchant driver in the same database transaction.

* **URL**: `/v1/merchant/vehicles/create`
* **Method**: `POST`
* **Headers**: `Content-Type: application/json`
* **Request Body**:

  ```json
  {
    "rcNo": "RC-123456",
    "vehiclePlateNo": "MP09AB1234",
    "vehicleFrontPic": "https://cdn.example.com/front.jpg",
    "vehicleBackPic": "https://cdn.example.com/back.jpg",
    "vehicleLeftPic": "https://cdn.example.com/left.jpg",
    "vehicleRightPic": "https://cdn.example.com/right.jpg",
    "vehicleRegistrationDate": "2024-06-01",
    "globalVehicleId": "global-vehicle-id",
    "vehicleCategoryId": "vehicle-category-master-id",
    "driverId": "merchant-driver-id",
    "isMerchantOwned": true,
    "minAllowedYear": 2020,
    "fuelType": "ELECTRIC",
    "registrationType": "COMMERCIAL",
    "documents": [
      {
        "documentConfigId": "rule-item-id",
        "documentNumber": "RC-123456",
        "frontImageUrl": "https://cdn.example.com/rc-front.jpg",
        "backImageUrl": "https://cdn.example.com/rc-back.jpg",
        "expiryDate": "2035-01-01"
      }
    ]
  }
  ```

* **Required Fields**:
  * `vehiclePlateNo`
  * `vehicleCategoryId`
* **Optional Fields**:
  * All other fields shown above.
  * `merchantDocuments` may be sent instead of `documents` with the same array structure.
* **Business Rules**:
  * The plate number and optional RC number are database-unique.
  * Category must be active and accessible to the current merchant.
  * If `driverId` is supplied, it must belong to this merchant and cannot already be mapped to another vehicle.
  * Category document rules decide whether number/front image/back image/expiry date are required.
  * For a vehicle with `isMerchantOwned: false`, every required document must be supplied.
  * `isMerchantOwned: true` permits creation without required documents.
* **Response Body** (`201 Created`):

  ```json
  {
    "status": true,
    "subCode": 201,
    "message": "Merchant vehicle created successfully",
    "error": "",
    "items": {
      "vehicleId": "vehicle-uuid",
      "vehiclePlateNo": "MP09AB1234",
      "verified": false,
      "isBlockedByMerchant": false,
      "blockReason": null,
      "blockedAt": null,
      "unblockedAt": null,
      "isMerchantOwned": true,
      "minAllowedYear": 2020,
      "fuelType": "ELECTRIC",
      "registrationType": "COMMERCIAL",
      "globalVehicle": {
        "id": "global-vehicle-id",
        "brand": "Tata",
        "modelName": "Nexon",
        "year": 2024
      },
      "vehicleCategory": {
        "id": "legacy-category-id",
        "name": "Sedan",
        "superType": "CAR"
      },
      "driverProfile": null,
      "merchant": { "merchantId": "merchant-id", "code": "MRC001", "name": "Merchant Name" },
      "rcNo": "RC-123456",
      "vehicleFrontPic": "https://cdn.example.com/front.jpg",
      "vehicleRegistrationDate": "2024-06-01T00:00:00.000Z",
      "category": { "id": "vehicle-category-master-id", "name": "Sedan", "vehicleType": "FOUR_WHEELER" },
      "createRules": [],
      "documents": []
    }
  }
  ```

---

### 6. List Merchant Vehicles

Returns paginated physical vehicles belonging to the authenticated merchant.

* **URL**: `/v1/merchant/vehicles/get-all`
* **Method**: `GET`
* **Query Parameters**:
  * `page` (number, optional, default: `1`)
  * `limit` (number, optional, default: `10`)
  * `search` (string, optional; searches RC number, plate number, brand, and model name)
  * `status` (enum, optional, default: `ALL`)
    * `ALL`: all merchant vehicles
    * `ACTIVE`: vehicles where `isBlockedByMerchant` is `false`
    * `BLOCKED`: vehicles where `isBlockedByMerchant` is `true`
* **Response Body**:

  ```json
  {
    "status": true,
    "subCode": 200,
    "message": "Merchant vehicles fetched successfully",
    "error": "",
    "items": {
      "items": [
        {
          "vehicleId": "vehicle-uuid",
          "vehiclePlateNo": "MP09AB1234",
          "verified": false,
          "isBlockedByMerchant": false,
          "blockReason": null,
          "blockedAt": null,
          "unblockedAt": null,
          "isMerchantOwned": true,
          "minAllowedYear": 2020,
          "fuelType": "ELECTRIC",
          "registrationType": "COMMERCIAL",
          "globalVehicle": { "id": "global-vehicle-id", "brand": "Tata", "modelName": "Nexon", "year": 2024 },
          "vehicleCategory": { "id": "legacy-category-id", "name": "Sedan", "superType": "CAR" },
          "driverProfile": null,
          "merchant": { "merchantId": "merchant-id", "code": "MRC001", "name": "Merchant Name" }
        }
      ],
      "pagination": { "page": 1, "limit": 10, "total": 1, "totalPages": 1 }
    }
  }
  ```

`globalVehicle` is the platform model catalog record (for example Tata/Nexon/2024); the parent vehicle is the merchant's actual physical vehicle with its registration plate and RC details.

---

### 7. Get Vehicle Details

* **URL**: `/v1/merchant/vehicles/details/:id`
* **Method**: `GET`
* **Path Parameters**:
  * `id` (string, required; merchant `vehicleId`)
* **Response Body**: Returns one vehicle object with the same fields as an item returned by API 6, including optional RC, images, and registration date when stored.

> [!NOTE]
> This detail endpoint does not load or return the vehicle-document submissions.

---

### 8. Update Vehicle

* **URL**: `/v1/merchant/vehicles/update/:id`
* **Method**: `PUT`
* **Path Parameters**:
  * `id` (string, required; merchant `vehicleId`)
* **Headers**: `Content-Type: application/json`
* **Request Body**: Any subset of create fields can be sent.

  ```json
  {
    "vehiclePlateNo": "MP09AB9999",
    "rcNo": "RC-NEW-123",
    "fuelType": "CNG",
    "registrationType": "COMMERCIAL",
    "vehicleLeftPic": null,
    "driverId": "merchant-driver-id"
  }
  ```

* **Behavior**:
  * At least one accepted field must be sent.
  * Sending a different `driverId` unassigns the currently mapped driver and assigns the supplied driver.
  * Sending `driverId: null` unassigns the current driver.
  * `documents` and `merchantDocuments` are accepted by validation but are **not** updated/saved by this API.
* **Response Body**: Updated vehicle object, same shape as API 6 item.

---

### 9. Block Vehicle

Blocks a merchant vehicle and detaches its currently assigned driver.

* **URL**: `/v1/merchant/vehicles/block/:id`
* **Method**: `PATCH`
* **Path Parameters**:
  * `id` (string, required; merchant `vehicleId`)
* **Headers**: `Content-Type: application/json`
* **Request Body**:

  ```json
  {
    "reason": "Documents under verification"
  }
  ```

`blockReason` is also accepted. If neither key is supplied, the reason is `Blocked by merchant`.

* **Response Body**: Updated vehicle object with `isBlockedByMerchant: true`, `blockReason`, and `blockedAt`.

---

### 10. Unblock Vehicle

* **URL**: `/v1/merchant/vehicles/unblock/:id`
* **Method**: `PATCH`
* **Path Parameters**:
  * `id` (string, required; merchant `vehicleId`)
* **Request Body**: None.
* **Response Body**: Updated vehicle object with `isBlockedByMerchant: false`, `blockReason: null`, `blockedAt: null`, and `unblockedAt` set.

> [!NOTE]
> Unblocking does not automatically reassign the driver removed during blocking.

---

### 11. Assign Driver to Vehicle

* **URL**: `/v1/merchant/vehicles/assign-driver/:id`
* **Method**: `PATCH`
* **Path Parameters**:
  * `id` (string, required; merchant `vehicleId`)
* **Headers**: `Content-Type: application/json`
* **Request Body**:

  ```json
  {
    "driverId": "merchant-driver-id"
  }
  ```

* **Business Rules**:
  * Driver must belong to the same merchant.
  * Driver cannot already be assigned to another vehicle.
  * If this vehicle has a different current driver, that driver is unassigned first.
* **Response Body**: Updated vehicle object with `driverProfile` populated.

---

### 12. Unassign Driver from Vehicle

* **URL**: `/v1/merchant/vehicles/unassign-driver/:id`
* **Method**: `PATCH`
* **Path Parameters**:
  * `id` (string, required; merchant `vehicleId`)
* **Request Body**: None.
* **Response Body**: Updated vehicle object with `driverProfile: null`.

This endpoint is idempotent: it returns success even when the vehicle has no assigned driver.

---

### 13. Change Vehicle Driver

Atomically replaces the existing driver with a new driver.

* **URL**: `/v1/merchant/vehicles/change-driver/:id`
* **Method**: `PATCH`
* **Path Parameters**:
  * `id` (string, required; merchant `vehicleId`)
* **Headers**: `Content-Type: application/json`
* **Request Body**:

  ```json
  {
    "driverId": "new-merchant-driver-id"
  }
  ```

`newDriverId` is also accepted as an alias.

* **Business Rules**:
  * The vehicle cannot be merchant-blocked.
  * New driver must belong to the same merchant.
  * Existing driver is unassigned and new driver is assigned in one transaction.
* **Response Body**: Updated vehicle object with the new `driverProfile`.

---

### 14. Export Merchant Vehicles

Returns up to 1,000 vehicles for the authenticated merchant. This endpoint returns JSON data; it does not generate a CSV/file response.

* **URL**: `/v1/merchant/vehicles/export`
* **Method**: `GET`
* **Query Parameters**:
  * `search` (string, optional; same fields as API 6)
  * `status` (enum, optional: `ALL`, `ACTIVE`, `BLOCKED`)
* **Response Body**:

  ```json
  {
    "status": true,
    "subCode": 200,
    "message": "Merchant vehicles exported successfully",
    "error": "",
    "items": {
      "items": [
        { "vehicleId": "vehicle-uuid", "vehiclePlateNo": "MP09AB1234" }
      ],
      "summary": { "totalRows": 1 }
    }
  }
  ```

---

### 15. Create Vehicle Category Suggestion

Submits a request for a category not available in the master category list.

* **URL**: `/v1/merchant/vehicles/category-suggestions`
* **Method**: `POST`
* **Headers**: `Content-Type: application/json`
* **Request Body**:

  ```json
  {
    "name": "Electric SUV",
    "vehicleType": "FOUR_WHEELER",
    "seatingCapacity": 6,
    "description": "Required for the electric fleet"
  }
  ```

* **Required Fields**:
  * `name`
  * `vehicleType`
* **Business Rules**:
  * A matching master category cannot already exist.
  * Another suggestion with the same name cannot be pending.
  * New suggestions start with status `PENDING` (returned as `pending`).
* **Response Body**: Created suggestion object (`201 Created`).

---

### 16. List Category Suggestions

* **URL**: `/v1/merchant/vehicles/category-suggestions`
* **Method**: `GET`
* **Query Parameters**:
  * `page` (number, optional, default: `1`)
  * `limit` (number, optional, default: `10`)
  * `search` (string, optional; case-insensitive category-name search)
  * `status` (enum, optional: `PENDING`, `APPROVED`, `REJECTED`)
* **Response Body**:

  ```json
  {
    "status": true,
    "subCode": 200,
    "message": "Category suggestions list fetched successfully",
    "error": "",
    "items": {
      "items": [
        {
          "id": "suggestion-id",
          "merchantId": "merchant-id",
          "name": "Electric SUV",
          "vehicleType": "FOUR_WHEELER",
          "seatingCapacity": 6,
          "description": "Required for the electric fleet",
          "status": "pending",
          "rejectionReason": null,
          "approvedBy": null,
          "rejectedBy": null,
          "createdAt": "2026-08-17T00:00:00.000Z",
          "updatedAt": "2026-08-17T00:00:00.000Z"
        }
      ],
      "pagination": { "page": 1, "limit": 10, "total": 1, "totalPages": 1 }
    }
  }
  ```

---

### 17. Get Category Suggestion Detail

* **URL**: `/v1/merchant/vehicles/category-suggestions/:id`
* **Method**: `GET`
* **Path Parameters**:
  * `id` (string, required; suggestion ID)
* **Response Body**: Returns the same suggestion object as one item in API 16.

---

## Current Implementation Notes

> [!WARNING]
> **Category update bug:** Category browse/create APIs use `VehicleCategoryMaster.id`, but the `Vehicle` table relates to the legacy `VehicleCategory.id`. During vehicle creation the server maps by category name. During `PUT /update/:id`, however, it saves the supplied master category ID directly into the legacy relation field. Updating `vehicleCategoryId` can therefore fail with a foreign-key error. Do not send `vehicleCategoryId` in the update API until this mapping is fixed.

> [!WARNING]
> **Required-document flow gap:** The rules response exposes `ruleId`, but not `ruleItemId`. Vehicle document storage expects a rule-item ID. The frontend does not currently receive the reliable `documentConfigId` needed to submit required documents. The rules response should include each rule's `items[]` with `ruleItemId`.

> [!NOTE]
> The code contains a category-suggestion update helper, but no `PUT`/`PATCH /category-suggestions/:id` route is registered. Suggestion editing is currently unavailable over HTTP.

> [!NOTE]
> `fuelType` and `registrationType` have database enum constraints, but the request Zod schema only checks that they are strings. Clients must send only the enum values listed above to avoid a database validation error.
