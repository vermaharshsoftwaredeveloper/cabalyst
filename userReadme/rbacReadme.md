# RideSwift RBAC Readme

Ye file RideSwift ke RBAC ka single simple reference hai.
Iske baad alag-alag RBAC docs ki zarurat nahi honi chahiye.

## 1) RBAC Kya Hai

RBAC ka simple matlab:

- `Role` = user ka type
- `Permission` = kya kaam kar sakta hai
- `Ownership` = kis apne data par kaam kar sakta hai
- `Audit` = kisne kya change kiya

RideSwift me RBAC do part me chalta hai:

- admin side = role + permission based
- driver/passenger side = role + own data / workflow based

## 2) Final Roles

Final roles ye hain:

- `SUPER_ADMIN`
- `ADMIN`
- `STAFF`
- `DRIVER`
- `PASSENGER`

### Role meaning

- `SUPER_ADMIN` = sab kuch manage kar sakta hai
- `ADMIN` = backoffice access
- `STAFF` = limited internal access
- `DRIVER` = apni rides, docs, earnings
- `PASSENGER` = apni bookings, profile, wallet

## 3) Current Flow

Har request me ye flow chalta hai:

1. token verify hota hai
2. user DB se load hota hai
3. role normalize hota hai
4. active/inactive check hota hai
5. permission group load hota hai
6. route/action permission check hota hai
7. ownership ya workflow check hota hai
8. sensitive action ka audit log banta hai

### One line flow

`Auth -> Role -> Permission Group -> Route Permission -> Ownership -> Audit`

## 4) Permissions Kaise Hain

Permission simple format me hoti hai:

`module.action`

### Example

- `users.read`
- `users.create`
- `users.update`
- `users.block`
- `drivers.approve`
- `drivers.reject`
- `bookings.read`
- `bookings.cancel`
- `reports.export`
- `roles.create`
- `roles.update`
- `permissions.manage`

### Rule

- role sirf access group hai
- permission exact kaam hai
- admin ko permission group assign hota hai

## 5) Main Admin Modules

Admin side me current modules ye hain:

- `USERS`
- `DRIVERS`
- `BOOKINGS`
- `REPORTS`
- `SETTINGS`
- `ROLES`
- `PERMISSIONS`
- `AUDIT`
- `PROMOTIONS`
- `PRICING`
- `DOCUMENTS`
- `NOTIFICATIONS`
- `VEHICLES`

## 6) Important Middleware

Ye middleware use hote hain:

- `authMiddleware`
- `requireAnyRole(...)`
- `requirePermission(...)`
- `requirePermissionSet(...)`
- `requireActiveAccount()`
- `requireOwnership(...)`

### Kaam

- `authMiddleware` user ko identify karta hai
- `requireAnyRole(...)` broad role gate lagata hai
- `requirePermission(...)` exact module/action check karta hai
- `requirePermissionSet(...)` multiple permission check karta hai
- `requireActiveAccount()` inactive account ko rokta hai
- `requireOwnership(...)` own/assigned resource verify karta hai

## 7) Admin APIs

### RBAC APIs

- `GET /admin/rbac/permissions`
- `POST /admin/rbac/permissions/seed`
- `GET /admin/rbac/roles`
- `POST /admin/rbac/roles`
- `GET /admin/rbac/roles/:id`
- `PATCH /admin/rbac/roles/:id`
- `DELETE /admin/rbac/roles/:id`
- `GET /admin/rbac/users`
- `GET /admin/rbac/users/:id/access-groups`
- `PUT /admin/rbac/users/:id/access-groups`
- `GET /admin/rbac/users/:id/effective-permissions`
- `GET /admin/rbac/audit-logs`
- `GET /admin/rbac/audit-logs/:id`

### Business admin APIs

- `/admin/users`
- `/admin/drivers`
- `/admin/bookings`
- `/admin/reports`
- `/admin/settings`
- `/admin/documents`
- `/admin/promotions`
- `/admin/vehicles`
- `/admin/notifications`
- `/admin/pricing`
- `/admin/commission`
- `/admin/infoPages`
- `/admin/promocode`

## 8) User And Driver Rules

### Passenger

- apni profile dekh sakta hai
- apni bookings dekh sakta hai
- apni booking cancel kar sakta hai sirf valid status me
- apna wallet aur payments dekh sakta hai

### Driver

- apni profile dekh sakta hai
- assigned booking hi dekh/accept/start/complete kar sakta hai
- apne docs aur earnings dekh sakta hai

## 9) Response Format

Admin APIs ka response mostly same pattern me aata hai:

- list APIs -> `rows` + `summary`
- detail APIs -> `item`
- create/update APIs -> `item`
- delete APIs -> `null`

### Example

```json
{
  "status": true,
  "subCode": 200,
  "message": "Success",
  "error": "",
  "items": {
    "rows": [],
    "summary": {}
  }
}
```

## 10) Security Rules

- `SUPER_ADMIN` protected hai
- permission token me hardcode nahi hoti
- admin route pe exact permission check hota hai
- driver/passenger ko admin route access nahi milta
- sensitive changes ka audit log banta hai

## 11) Seed Flow

Default RBAC data seed karne ke liye:

- `yarn prisma:seed`
- `yarn rbac:seed`

Seed me:

- permissions master
- default groups
- `SUPER_ADMIN`
- `ADMIN`
- `STAFF`

## 12) Practical Summary

Simple words me:

- role batata hai user ka type
- permission batati hai kya kaam kar sakta hai
- ownership batati hai kis data par kaam kar sakta hai
- audit batata hai kisne kya change kiya

## 13) Final Note

RBAC me koi naya change ho to isi file ko update karo.
Alag-alag RBAC readme docs rakhne ki zarurat nahi hai.
