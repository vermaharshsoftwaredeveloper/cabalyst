# Admin Response Contract Checklist

Ye checklist admin APIs ke response format ko uniform rakhne ke liye hai.

## 1) Outer Envelope

Har admin API response ka outer shape same rahe:

```json
{
  "status": true,
  "subCode": 200,
  "message": "Success",
  "error": "",
  "items": {}
}
```

## 2) List APIs

List ya table screen ke liye:

- `rows`
- `summary`

### Example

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

- users list
- drivers list
- roles list
- pricing list
- reports list
- documents list

## 3) Detail APIs

Single record ke liye:

```json
{
  "items": {
    "item": {}
  }
}
```

Use cases:

- user detail
- driver detail
- role detail
- document detail
- pricing detail

## 4) Create / Update APIs

Create ya update ke baad:

```json
{
  "items": {
    "item": {}
  }
}
```

## 5) Delete APIs

Delete ke baad usually:

```json
{
  "items": null
}
```

## 6) Special RBAC Shapes

RBAC module me:

- permission catalog = `rows`, `matrix`, `summary`
- roles list = `rows`, `summary`
- user access = `item`
- effective permissions = `item`

## 7) Safe Rule

Backend me jo data list hai, usko `rows` me do.
Jo single object hai, usko `item` me do.
Isse frontend ko same pattern milega.

## 8) What To Check Before Merge

- list API me `rows` aa raha hai ya nahi
- detail API me `item` aa raha hai ya nahi
- create/update API me response broken to nahi
- `summary.totalRows` mil raha hai ya nahi
- export/download API untouched hai ya nahi

## 9) Quick Smoke

- `GET` list endpoints
- `GET` detail endpoints
- `POST` create endpoint
- `PATCH` update endpoint
- `DELETE` endpoint

## 10) Final Reminder

Is checklist ka purpose:

- response contract same rakhna
- frontend confusion kam karna
- future changes safe rakhna
