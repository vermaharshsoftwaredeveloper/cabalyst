# Token Tracking System Workflow & API Documentation

This document outlines the architecture, flow, and exact API behaviors for the Merchant Token Tracking System (Google Maps API & MSG91 SMS). 

---

## 1. System Workflow & Architecture

The token tracking system ensures that Merchants can only consume 3rd-party SaaS integrations (Google Maps and SMS) if they have a positive prepaid token balance.

### Core Components
1. **Database Schema (`prisma/schema.prisma`)**:
   - `Merchant` model contains `googleApiTokenBalance` (Int) and `smsTokenBalance` (Int).
   - `TokenConsumptionLog` model logs every single deduction (Audit Ledger) with `tokenType` (GOOGLE_API, SMS), `tokensDeducted`, and `reason`.
2. **Credential Management**:
   - 3rd Party Credentials (MSG91 keys, Google Maps API key) are fetched dynamically from the `AdminSetting` table instead of relying on `.env`.
3. **Tracking Service (`src/api/v1/services/tokenTracking.service.js`)**:
   - `hasEnoughGoogleTokens` / `hasEnoughSmsTokens`: Fast pre-check to ensure balance > 0.
   - `consumeGoogleTokens` / `consumeSmsTokens`: Atomic Prisma `$transaction` that decrements the balance AND creates a `TokenConsumptionLog` concurrently.
4. **Interceptors (`geospatial.js` & `sms.js`)**:
   - These utilities intercept the outbound request. 
   - **Hard Limits**: If `hasEnoughTokens()` is `false`, the utility immediately blocks the outbound network request and throws a localized error.
   - **Asynchronous Logging**: If the outbound request succeeds, the utility triggers `consumeTokens()` asynchronously (`.catch()` wrapped) so it never blocks the main thread's response to the user.

---

## 2. API Error Responses (Hard Limits)

When a Merchant runs out of tokens, the endpoints utilizing these services will gracefully block the action and return specific error payloads to the frontend.

### A. Google Maps API (Insufficient Tokens)
**Triggered during:** Ride Search, Fare Estimates, Outstation Bookings, Rental Bookings, Parcel Bookings, and Reverse Geocoding.

**Example Response Payload (400 Bad Request / 200 OK with Status False):**
```json
{
    "status": false,
    "subCode": 400,
    "message": "Insufficient Google API tokens to calculate fare. Please contact support.",
    "error": "",
    "items": null
}
```

### B. SMS / MSG91 API (Insufficient Tokens)
**Triggered during:** User Login OTP dispatch, Notification SMS dispatches.

**Example Response Payload (400 Bad Request / 200 OK with Status False):**
```json
{
    "status": false,
    "subCode": 400,
    "message": "Insufficient SMS tokens to send OTP. Please contact support.",
    "error": "",
    "items": null
}
```

---

## 3. Future APIs: Token Management (Admin & Merchant)

To complete the ecosystem, the following APIs will be needed for Admins to allocate tokens and for Merchants to view their logs. 

*(Note: These are standard contract designs aligned with the `TokenConsumptionLog` model for when they are implemented).*

### 3.1. Fetch Token Consumption Logs (Merchant / Admin)
**Endpoint:** `GET /v1/merchant/tokens/logs`
**Description:** Fetches the paginated audit ledger of all token deductions for a specific merchant.

**Query Parameters:**
| Parameter | Type | Required | Description | Allowed Values |
|-----------|------|----------|-------------|----------------|
| `page` | Integer | No | Page number (default: 1) | `1` to `N` |
| `limit` | Integer | No | Items per page (default: 10) | `1` to `100` |
| `tokenType` | String | No | Filter by token type | `ALL`, `GOOGLE_API`, `SMS` |

**Response Payload (200 OK):**
```json
{
    "status": true,
    "subCode": 200,
    "message": "Token consumption logs fetched successfully",
    "error": "",
    "items": {
        "logs": [
            {
                "id": "123e4567-e89b-12d3-a456-426614174000",
                "tokenType": "GOOGLE_API",
                "tokensDeducted": 1,
                "reason": "Google Maps API Call - Fare Estimate",
                "createdAt": "2026-10-09T10:00:00.000Z"
            },
            {
                "id": "987e6543-e21b-12d3-a456-426614174000",
                "tokenType": "SMS",
                "tokensDeducted": 1,
                "reason": "SMS Sent - OTP Login",
                "createdAt": "2026-10-09T09:30:00.000Z"
            }
        ],
        "pagination": {
            "totalItems": 150,
            "totalPages": 15,
            "currentPage": 1,
            "limit": 10
        }
    }
}
```

### 3.2. Top-Up Merchant Tokens (Admin Only)
**Endpoint:** `POST /v1/admin/merchants/tokens/top-up`
**Description:** Allows a Super Admin to manually credit or debit tokens to a merchant's account.

**Request Body (JSON):**

| Field | Type | Required | Description | Allowed Values |
|-------|------|----------|-------------|----------------|
| `merchantId` | String (UUID) | Yes | The ID of the merchant receiving tokens | Valid Merchant ID |
| `tokenType` | String | Yes | Which balance to top up | `GOOGLE_API`, `SMS` |
| `amount` | Integer | Yes | The amount of tokens to add (can be negative to deduct) | Any non-zero integer |
| `reason` | String | Yes | Justification for the manual top-up | E.g., "Monthly Plan Allocation" |

**Copy-Pasteable Request Payload:**
```json
{
    "merchantId": "a1b2c3d4-e5f6-7a8b-9c0d-123456789abc",
    "tokenType": "GOOGLE_API",
    "amount": 500,
    "reason": "Monthly Premium SaaS Plan Allocation"
}
```

**Response Payload (200 OK):**
```json
{
    "status": true,
    "subCode": 200,
    "message": "Tokens topped up successfully",
    "error": "",
    "items": {
        "merchantId": "a1b2c3d4-e5f6-7a8b-9c0d-123456789abc",
        "newBalance": {
            "googleApiTokenBalance": 500,
            "smsTokenBalance": 120
        }
    }
}
```
