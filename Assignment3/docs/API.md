# Clinic Queue REST API

Base URL: `/api`. All bodies are JSON. Every error response looks like this:

```json
{ "error": "Readable message", "fields": { "initials": "Initials must be 2 or 3 letters." } }
```

`fields` is only present on validation errors (422).

## Conventions

| Topic | Rule |
| --- | --- |
| Authentication | Signing in sets an `httpOnly`, `SameSite=Strict` cookie named `cq_session` holding a JWT (HS256, 8 hours). Browsers send it automatically. |
| CSRF | Every `POST`, `PATCH` and `DELETE` must have `Content-Type: application/json`, otherwise the API returns **415**. HTML forms cannot send that type across sites without a CORS preflight, which this API never approves. |
| Roles | `patient` (self-registered) and `staff` (seeded only; nobody can register as staff). |
| Token numbers | Path parameter `:number` is the numeric part of the label, e.g. `117` for `A-117`. |
| Rate limit | `/auth/login` and `/auth/register`: 20 requests per 15 minutes per IP (**429** after that). |

### Status codes used

| Code | Meaning here |
| --- | --- |
| 200 | OK |
| 201 | Created (`Location` header points to the new token) |
| 204 | Done, no body (logout, delete) |
| 400 | Malformed request: bad JSON, unknown field, non-numeric token number |
| 401 | Not signed in, or wrong username/password |
| 403 | Signed in but not allowed (wrong role or not the owner) |
| 404 | Token or route does not exist |
| 409 | Conflicts with the current state: illegal status change, counter busy, nobody waiting, second active token, username taken |
| 413 | Body larger than 10 kB |
| 415 | Write request that is not JSON |
| 422 | Validation failed (see `fields`) |
| 429 | Too many sign-in attempts |
| 500 | Unexpected server error (details are logged, never sent) |

## Auth

### `POST /auth/register`
Creates a **patient** account and signs it in. A `role` in the body is ignored.

```json
{ "username": "new.patient", "password": "at-least-8", "initials": "NP" }
```
**201** `{ "user": { "id", "username", "role": "patient", "initials" } }` · **409** username taken · **422** invalid fields

### `POST /auth/login`
```json
{ "username": "staff1", "password": "staff-demo-2026" }
```
**200** `{ "user": {...} }` · **400** missing fields · **401** wrong username or password

### `POST /auth/logout`
**204**. Clears the cookie.

### `GET /auth/me`
**200** `{ "user": {...} }` · **401** not signed in

## Tickets (sign-in required)

A ticket as returned by the API:

```json
{
  "number": 117, "label": "A-117",
  "initials": "ZN",
  "visit": "General",
  "status": "waiting",
  "priority": false,
  "counter": null,
  "issuedAt": "...", "calledAt": null, "closedAt": null,
  "walkIn": false,
  "mine": false,
  "position": 3,
  "estimatedWait": 16
}
```

- `initials` is `null` when a patient looks at someone else's token.
- `position` and `estimatedWait` are only set for waiting tokens. The estimate is `ceil(position / openCounters) × avgMinutes`.
- Single-token responses for staff or the owner also include `history: [{ status, at, counter }]`.

### `GET /tickets`
Query parameters, all optional:

| Param | Example | Effect |
| --- | --- | --- |
| `status` | `waiting,called` | one or more statuses, comma-separated |
| `visit` | `Vaccination` | one visit type |
| `q` | `11`, `A-117`, `zn` | token number prefix; staff can also search initials |
| `mine` | `true` | only the caller's own tokens |

**200** `{ "tickets": [...], "counts": { "waiting", "called", "done", "cancelled" }, "settings": { "avgMinutes", "openCounters" } }`.
`counts` covers the whole queue, ignoring the filters. **400** unknown status or visit.

### `GET /tickets/:number`
**200** `{ "ticket": {...} }` · **400** not a number · **404** not found

### `POST /tickets`
- Patient: `{ "visit": "General" }`. Initials come from the account. **409** if the patient already has a waiting or called token (also enforced by a unique partial index).
- Staff (walk-in): `{ "initials": "ZK", "visit": "Follow-up" }`. The token has no owner.

**201** `{ "ticket": {...} }` + `Location: /api/tickets/119` · **422** invalid fields. Rejected requests do not use up a token number.

### `PATCH /tickets/:number`
Body: any of `status`, `priority`, `counter` (`counter` only together with `status: "called"`).

| Who | Allowed |
| --- | --- |
| Patient | only `{ "status": "cancelled" }` on **their own** token (else **403**) |
| Staff | `{ "status": "called", "counter": 2 }`, `{ "status": "done" }`, `{ "status": "cancelled" }`, `{ "priority": true }` |

Status rules: `waiting → called | cancelled`, `called → done | cancelled`. Anything else is **409**.
A counter serves one patient at a time: calling to a busy counter is **409**. Priority can only change while waiting (**409**).
Two staff saving the same token at once: the second gets **409** (optimistic concurrency).

**200** `{ "ticket": {...} }`

### `DELETE /tickets/:number` (staff)
Only `done` or `cancelled` tokens. **204** · **403** patient · **404** · **409** still active

### `POST /queue/next` (staff)
```json
{ "counter": 1 }
```
Atomically claims the first waiting token (priority first, then oldest) and calls it to the counter, so two desks can never call the same patient.
**200** `{ "ticket": {...} }` · **409** nobody waiting, or the counter is busy · **422** counter outside `1..openCounters`

## Settings

### `GET /settings` (sign-in required)
**200** `{ "settings": { "avgMinutes": 8, "openCounters": 2 } }`

### `PATCH /settings` (staff)
```json
{ "avgMinutes": 7, "openCounters": 3 }
```
`avgMinutes` 1–60, `openCounters` 1–6, whole numbers. **200** · **400** unknown key · **403** · **422** out of range

## Summary (staff)

### `GET /stats/today`
Built with one MongoDB aggregation (`$facet`) over today's tokens.

```json
{
  "issued": 18,
  "status": { "waiting": 3, "called": 1, "done": 12, "cancelled": 2 },
  "cancelRate": 11,
  "avgWait": 9.8, "avgService": 7.1, "longestWait": 20.2,
  "oldestWaitingSince": "...",
  "configuredMinutes": 8,
  "visits": [{ "visit": "General", "issued": 9, "served": 6, "avgWait": 10.5 }],
  "hours": [{ "hour": 19, "issued": 3 }]
}
```
Times are in minutes. **401** · **403** patient

## Public

### `GET /board`
No sign-in. Token numbers and counters only, **never initials**.

```json
{
  "serving": [{ "label": "A-114", "counter": 1, "calledAt": "..." }],
  "next": [{ "label": "A-116", "priority": true }],
  "waitingCount": 3,
  "newcomerWait": 16,
  "settings": { "avgMinutes": 8, "openCounters": 2 }
}
```

### `GET /events`
Server-sent events. Sends `event: queue` with `{ "kind": "called", "label": "A-117", "at": "..." }` whenever the queue changes, so open screens refetch at once. Clients fall back to polling every 10 s if the stream drops.

### `GET /health`
**200** `{ "ok": true }`

## Semester project additions

### `POST /tickets/:number/feedback` (patient, owner only)
Body `{ "rating": 1-5, "comment": "optional, ≤300 chars" }`. Only for your own token once it is `done`, and only once.
**201** `{ ticket }` with `feedback` · **403** not your token (staff included) · **409** not done yet / already rated · **422** bad rating or comment

### `POST /tickets/:number/notes` (staff)
Body `{ "text": "1-300 chars" }`. Adds a private note (`{ text, author, at }`). Notes are returned on `GET /tickets/:number` for staff only and are never shown to patients.
**201** `{ ticket }` with `notes` · **403** patient · **422** empty or too long

### `PATCH /settings` (staff): new fields
- `intakeOpen` (boolean). When `false`, patients get **409** on `POST /tickets`. Staff walk-ins still work.
- `announcement` (string, ≤200 chars, `""` clears it). Shown on `/board` and the patient page.

Both are included in every `settings` object (`/settings`, `/tickets`, `/board`).

### `GET /stats/today`: new fields
```json
{
  "feedback": {
    "count": 11, "avgRating": 4.1,
    "stars": [{ "rating": 5, "n": 5 }, { "rating": 4, "n": 4 }],
    "recent": [{ "label": "A-104", "rating": 3, "comment": "...", "at": "..." }]
  },
  "counters": [{ "counter": 1, "served": 6, "avgService": 7.2, "avgWait": 10.1 }]
}
```

### `GET /stats/export.csv` (staff)
Downloads today's tokens as CSV (token, initials, visit, status, priority, walk-in, counter, times, wait/visit minutes, rating, comment, staff notes). Cells starting with `= + - @` are prefixed with `'` so spreadsheets never run them as formulas.
**200** `text/csv` · **401** · **403** patient

### Appointments (sign-in required)
Slots are 30 minutes, 09:00 to 17:00, Monday to Saturday, in the server's time zone. Each slot takes 2 bookings.

```json
{ "id": "...", "visit": "General", "slot": "...", "status": "booked", "checkInFrom": "...", "checkInUntil": "...", "token": null }
```
`status` is `booked`, `checked-in`, `cancelled` or `missed` (not checked in within 15 minutes after the slot). Staff also get `initials`.

| Endpoint | Who | Result |
| --- | --- | --- |
| `GET /appointments` | patient | **200** own latest 20 `{ appointments }` |
| `GET /appointments?date=2026-12-28` | staff | **200** everyone on that day · **400** missing or invalid date |
| `GET /appointments/slots?date=2026-12-28` | signed in | **200** `{ slots: [{ slot, free }] }` · **400** |
| `POST /appointments` `{ "visit", "slot" }` | patient | **201** · **403** staff · **409** slot full, or already has an upcoming booking · **422** not an available time (up to 14 days ahead), or bad visit |
| `POST /appointments/:id/cancel` | owner or staff | **200** · **403** · **404** · **409** no longer upcoming |
| `POST /appointments/:id/check-in` | owner or staff | **201** `{ appointment, ticket }` with a priority token · **403** · **404** · **409** too early, missed, already used, or the patient has an active token |

Check-in works while `intakeOpen` is `false`.

### `POST /tickets/:number/hold` and `DELETE /tickets/:number/hold` (owner or staff)
`POST { "minutes": 10 | 20 | 30 }` lets a waiting patient step away; `DELETE` ends it early. While `heldUntil` is in the future the token has no `position`, is skipped by `POST /queue/next` and is not on the board. It returns to its old place when the time runs out. Staff can still call it directly with `PATCH`.
**200** `{ ticket }` · **403** not your token · **409** not waiting · **422** other durations

Tickets now also include `heldUntil`, and `appointment` (the booked time; staff and owner only).
