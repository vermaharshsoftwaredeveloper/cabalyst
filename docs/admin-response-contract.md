# Admin Response Contract

Ye contract admin APIs ke response format ko consistent rakhne ke liye hai.

## Outer Envelope

Har admin API response me ye outer shape rahega:

```json
{
  "status": true,
  "subCode": 200,
  "message": "Success message",
  "error": "",
  "items": {}
}
```

## Payload Rules

### 1) List APIs

List or table style endpoints me:

```json
{
  "items": {
    "rows": [],
    "summary": {
      "totalRows": 0
    }
  }
}
```

Use cases:
- `roles`
- `users`
- `documents`
- `reports`
- merchant-owned APIs like `pricing` and `infoPage` are documented in the merchant contract instead of the admin contract

### 2) Detail APIs

Single record endpoint me:

```json
{
  "items": {
    "item": {}
  }
}
```

### 3) Create / Update APIs

Create ya update ke baad bhi single object return karo:

```json
{
  "items": {
    "item": {}
  }
}
```

### 4) Delete APIs

Delete me usually:

```json
{
  "items": null
}
```

### 5) RBAC APIs

RBAC module ke special shapes:
- permission catalog: `rows`, `matrix`, `summary`
- roles list: `rows`, `summary`
- user access: `item`
- effective permissions: `item`, `permissionMatrix`

## Why This Helps

- frontend ko ek hi pattern follow karna padta hai
- table screens simple ho jaati hain
- detail screens predictable hoti hain
- response contract stable rehta hai
