# REST API Specification — `/api/v1`

**Status:** Draft SOT; approval required before implementation.  
**JSON casing:** `snake_case` on the wire, matching `demoData.sql`.  
**Timezone:** `Asia/Jakarta`; timestamps use RFC 3339 with offset, dates use `YYYY-MM-DD`.

## Standard response envelope

Every JSON success and error response uses this shape:

```json
{
  "success": true,
  "message": "Data berhasil dimuat.",
  "data": {},
  "meta": null
}
```

`data` is an object, array, or `null`. Paginated list `meta` is `{ "page": 1, "page_size": 20, "total_items": 3, "total_pages": 1 }`; otherwise `meta: null`. Error example:

```json
{
  "success": false,
  "message": "Validasi gagal.",
  "data": { "fields": { "paid_amount": "Pembayaran kurang dari total." } },
  "meta": { "request_id": "req-example" }
}
```

## HTTP status codes

| Code | Meaning |
|---|---|
| 200 | Read/update/action succeeded |
| 201 | Resource created |
| 204 | Reserved for explicitly bodyless integrations; normal API still returns envelope |
| 400 | Malformed request/query |
| 401 | Missing, invalid, expired token or invalid login |
| 403 | Authenticated role not allowed |
| 404 | Resource not found |
| 409 | Duplicate code, insufficient stock, illegal state transition, or duplicate finalization |
| 422 | Field validation/business input invalid |
| 429 | Rate limit exceeded |
| 500 | Unexpected server error, generic message only |
| 503 | Database unavailable/not ready |

## Authentication and common conventions
- Login: `POST /auth/login` with username/password. Protected endpoints require `Authorization: Bearer <JWT>`.
- JWT subject is `user_id`; claims include `username` and role. Enforce account active state and role in middleware. Password hash/secret never appear in responses.
- Public endpoints are only health and login. All remaining endpoints require bearer authentication.
- Collection endpoints accept `page` (default 1), `page_size` (default 20, max 100), optional `q`, and documented filters. Sort field values must be allowlisted.
- Create/update schemas reject unknown fields, trim text and enforce money/quantity constraints from PRD.
- IDs for the examples below match rows seeded by `demoData.sql`. Dynamic IDs use the same `SP-...`, `JS-...`, `SRV-...`, `TRX-...` formats where generated.

## Endpoint catalog

### Health and authentication

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/health` | Public | Liveness + database readiness |
| POST | `/auth/login` | Public, rate limited | Create JWT session |
| GET | `/auth/me` | Bearer | Current user profile |
| POST | `/auth/logout` | Bearer | Revoke session/token when revocation strategy is enabled |

`GET /health` response (503 if DB is not ready):

```json
{"success":true,"message":"API siap.","data":{"status":"ok","database":"connected","timestamp":"2026-12-25T10:00:00+07:00"},"meta":null}
```

`POST /auth/login` request and response:

```json
{"username":"kasir01","password":"<password>"}
```

```json
{"success":true,"message":"Login berhasil.","data":{"access_token":"<jwt>","token_type":"Bearer","expires_in":3600,"user":{"user_id":2,"username":"kasir01","full_name":"Kasir","role":"Kasir"}},"meta":null}
```

`GET /auth/me` returns `{ "user_id": 2, "username": "kasir01", "full_name": "Kasir", "role": "Kasir" }` in `data`.

### Users (Admin)

| Method | Path | Purpose |
|---|---|---|
| GET | `/users` | Search/paginate users |
| POST | `/users` | Create account |
| GET | `/users/{user_id}` | Read account |
| PATCH | `/users/{user_id}` | Change name, role, active state |
| PATCH | `/users/{user_id}/password` | Set new password; body is never echoed |

Create request: `{"username":"kasir01","password":"<secret>","full_name":"Kasir Pagi","role":"Kasir"}`. Response 201 includes user ID and public fields only. Deactivation uses `PATCH /users/{user_id}` with `{"is_active":false}`. Cannot deactivate the last active Admin.

### Spareparts (Admin writes; Admin/Kasir read)

| Method | Path | Purpose |
|---|---|---|
| GET | `/spareparts` | Search/filter/paginate; optional `stock_status=Tersedia|Menipis|Habis` |
| POST | `/spareparts` | Create |
| GET | `/spareparts/{sparepart_id}` | Detail |
| PATCH | `/spareparts/{sparepart_id}` | Update fields |
| DELETE | `/spareparts/{sparepart_id}` | Soft deactivate; preserve history |

`GET /spareparts?stock_status=Menipis&page=1&page_size=20` example item:

```json
{"success":true,"message":"Daftar sparepart berhasil dimuat.","data":[{"sparepart_id":"SP-002","name":"Selang Radiator Universal","category":"Sparepart","purchase_price":60000,"selling_price":85000,"stock_quantity":3,"minimum_stock":5,"stock_status":"Menipis","is_active":true}],"meta":{"page":1,"page_size":20,"total_items":1,"total_pages":1}}
```

Create body: `{"sparepart_id":"SP-006","name":"Tutup Radiator 1.1","category":"Sparepart","purchase_price":35000,"selling_price":50000,"stock_quantity":10,"minimum_stock":3}`. Response data echoes persisted fields plus `stock_status` and `is_active`.

### Services (Admin writes; Admin/Kasir read)

| Method | Path | Purpose |
|---|---|---|
| GET | `/services` | Search/paginate active services |
| POST | `/services` | Create |
| GET | `/services/{service_id}` | Detail |
| PATCH | `/services/{service_id}` | Update |
| DELETE | `/services/{service_id}` | Soft deactivate |

Create body: `{"service_id":"JS-005","name":"Pemeriksaan Kebocoran","description":"Pemeriksaan sambungan radiator.","price":65000,"estimated_duration":"30–45 menit"}`. Seed example from detail: `GET /services/JS-001` returns `Servis / Kuras Radiator`, description `Pengurasan dan penggantian cairan radiator.`, price `150000`, estimated_duration `60–90 menit`.

### Customers and service orders

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/customers` | Bearer | Search customer records |
| GET | `/customers/{customer_id}` | Bearer | Customer with vehicles |
| POST | `/service-orders` | Admin/Kasir | Register customer, vehicle, service and complaint |
| GET | `/service-orders` | Admin/Kasir | Queue/history; filter `status`, `from`, `to`, `q` |
| GET | `/service-orders/{service_order_id}` | Admin/Kasir | Detail including parts/finalization |
| PATCH | `/service-orders/{service_order_id}/status` | Admin/Kasir | Change allowed work status |
| PUT | `/service-orders/{service_order_id}/parts` | Admin/Kasir | Replace assigned sparepart quantities before finalization |

Create request:

```json
{"customer":{"name":"Nadia Putri","phone":"081234567890"},"vehicle":{"plate_number":"AG 1234 AB","brand":"Toyota","model":"Avanza"},"service_id":"JS-001","complaint":"Radiator cepat panas","service_date":"2026-12-25"}
```

Response 201:

```json
{"success":true,"message":"Pendaftaran servis berhasil.","data":{"service_order_id":"SRV-NEW001","customer":{"customer_id":264,"name":"Nadia Putri","phone":"081234567890"},"vehicle":{"vehicle_id":264,"plate_number":"AG 1234 AB","brand":"Toyota","model":"Avanza"},"service":{"service_id":"JS-001","name":"Servis / Kuras Radiator","price":150000},"complaint":"Radiator cepat panas","service_date":"2026-12-25","status":"Menunggu","parts":[],"finalized_transaction_id":null},"meta":null}
```

Status request: `{"status":"Sedang dikerjakan"}`. Only values `Menunggu`, `Sedang dikerjakan`, `Selesai` are accepted; finalized order status/parts are immutable. Parts request: `{"items":[{"sparepart_id":"SP-001","quantity":1},{"sparepart_id":"SP-003","quantity":2}]}`. This records intended use and does not decrement stock yet.

### POS, payment and finalization

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/transactions/sales` | Admin/Kasir | Validate cart, collect payment, atomically decrement stock and create paid sale |
| POST | `/service-orders/{service_order_id}/finalize` | Admin/Kasir | Atomically bill completed service and used parts, decrement stock, link transaction |

Sale request (client never supplies authoritative item prices/totals):

```json
{"customer":{"name":"Andi Saputra","phone":null},"items":[{"item_type":"Sparepart","reference_id":"SP-001","quantity":2},{"item_type":"Jasa Servis","reference_id":"JS-004","quantity":1}],"paid_amount":150000}
```

Response 201 example: total is computed from seed prices (2 × 45,000 + 50,000):

```json
{"success":true,"message":"Pembayaran berhasil.","data":{"transaction_id":"TRX-NEW001","transaction_type":"Penjualan","transaction_date":"2026-12-25T10:20:00+07:00","customer":{"customer_id":265,"name":"Andi Saputra"},"status":"Lunas","subtotal":140000,"total":140000,"paid_amount":150000,"change_amount":10000,"items":[{"item_type":"Sparepart","reference_id":"SP-001","name_snapshot":"Tutup Radiator 0.9","quantity":2,"unit_price":45000,"line_total":90000},{"item_type":"Jasa Servis","reference_id":"JS-004","name_snapshot":"Pengecekan Radiator","quantity":1,"unit_price":50000,"line_total":50000}]},"meta":null}
```

Finalize request: `{"paid_amount":200000}`. It requires order `Selesai` and not previously finalized. Service order `SRV-0263` is already `Selesai` in the fixture; it has no assigned parts. Finalization response uses the same transaction shape with `transaction_type":"Servis"` and `service_order_id":"SRV-0263"`. Insufficient payment is 422; insufficient stock or duplicate finalization is 409; no partial writes are allowed.

### Transaction history and receipt

| Method | Path | Purpose |
|---|---|---|
| GET | `/transactions` | Search/filter/paginate; query `type`, `status`, `from`, `to`, `q` |
| GET | `/transactions/{transaction_id}` | Full persisted snapshot for detail/receipt |
| GET | `/transactions/{transaction_id}/receipt` | Printable receipt model; same transaction snapshot plus workshop identity |

`GET /transactions/TRX-1201` returns the known fixture fields `transaction_id: TRX-1201`, `transaction_type: Penjualan`, `transaction_date: 2026-12-11T10:24:00+07:00`, customer `Andi Saputra`, `total: 128000`, `status: Lunas`, `items: []`, `subtotal: null`, `paid_amount: null`, `change_amount: null`, `detail_available: false`. The nulls/empty item list explicitly represent absent source data.

Receipt example for that legacy transaction:

```json
{"success":true,"message":"Nota transaksi berhasil dimuat.","data":{"workshop":{"name":"Bengkel Radiator Sony Jaya","location":"Kabupaten Kediri"},"transaction_id":"TRX-1201","transaction_type":"Penjualan","transaction_date":"2026-12-11T10:24:00+07:00","customer_name":"Andi Saputra","cashier_name":null,"service_order":null,"items":[],"subtotal":null,"total":128000,"paid_amount":null,"change_amount":null,"status":"Lunas","detail_available":false},"meta":null}
```

### Dashboard and reports

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/dashboard/summary` | Admin/Kasir | Counts, today revenue, active service queue, stock alerts |
| GET | `/reports/revenue` | Admin/Kasir | `period=day|month|custom`, date/month/from/to |
| GET | `/reports/stock-alerts` | Admin/Kasir | Current stock status and summary |

`GET /reports/stock-alerts` seed-aligned example:

```json
{"success":true,"message":"Alert stok berhasil dimuat.","data":{"summary":{"tersedia":3,"menipis":1,"habis":1},"items":[{"sparepart_id":"SP-002","name":"Selang Radiator Universal","stock_quantity":3,"minimum_stock":5,"stock_status":"Menipis"},{"sparepart_id":"SP-004","name":"Klem Selang Radiator","stock_quantity":0,"minimum_stock":5,"stock_status":"Habis"}]},"meta":null}
```

Revenue example `GET /reports/revenue?period=custom&from=2026-12-10&to=2026-12-11`: fixtures produce total `391000`, 3 paid transactions, while sparepart/service split is `null` or zero plus `detail_unavailable_amount: 391000` because no transaction item rows exist. New complete transactions are split by `transaction_items.item_type`.

## Authorization summary

| Endpoint family | Public | Admin | Kasir |
|---|---:|---:|---:|
| Health/login | Yes | Yes | Yes |
| Own profile/logout | No | Yes | Yes |
| User administration | No | Yes | No |
| Sparepart/service read | No | Yes | Yes |
| Sparepart/service writes | No | Yes | No |
| POS/service orders/history/reports | No | Yes | Yes |

## Error examples

Insufficient stock uses 409:

```json
{"success":false,"message":"Stok tidak mencukupi.","data":{"fields":{"SP-002":"Tersedia 3, diminta 4."}},"meta":{"request_id":"req-example"}}
```

Missing/expired token uses 401 with `data:null`. A role failure uses 403. Unknown IDs use 404. Do not return SQL text, stack traces, token contents or password details.
