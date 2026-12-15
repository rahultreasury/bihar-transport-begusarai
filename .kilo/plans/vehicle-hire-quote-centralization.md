# Plan: Centralize Vehicle Hiring + Customer Final Quote in `/admin/vehicle-hire`

## Objective
Move ALL vehicle-assignment + final-quote logic out of `/admin/enquiries/:code` into a single
Vehicle Hire workspace at `/admin/vehicle-hire`, driven by real `TransportRequest` rows, with a
customer quote-acceptance step (`QUOTE_SENT -> BOOKING_CONFIRMED`) that promotes the order into
`/admin/bookings`, preserving one immutable ID end-to-end
(`requestId === enquiryId === bookingId === referenceCode`, e.g. `BTB-903658`).

**Hard constraint (unchanged):** never create/seed/insert dummy enquiries, bookings, vehicles, or
drivers. All fleet data comes from real `transport_vehicles` / `drivers` rows. All automated tests
mock Prisma repositories in memory.

---

## Ground truth from inspection (adapts the spec to this codebase)

| Spec assumption | Reality in repo | Adaptation |
|---|---|---|
| `vehicles.id` / `drivers.id` UUID FKs | `TransportVehicle.vehicle_id Int @id`, `Driver.driver_id Int @id` | `assignedVehicleId Int?` → `transport_vehicles.vehicle_id`; `assignedDriverId Int?` → `drivers.driver_id` |
| `vehicles.status` enum | `TransportVehicle.current_status String? @default("available")`, lowercase values in use (`available`, `maintenance`, `inactive`, `booking_confirmed`, `driver_assigned`, `on_trip`) | Use lowercase `'reserved'` as the soft-reserve value; no enum migration needed on vehicles. `Driver.status` String likewise (`'on_trip'` already used) |
| Lifecycle already has `QUOTE_REJECTED`, `TO_LOADING`, `LOADING` | `TransportRequestStatus` enum: `REQUEST_RECEIVED, UNDER_REVIEW, QUOTE_PREPARED, QUOTE_SENT, CUSTOMER_ACCEPTED, BOOKING_CONFIRMED, VEHICLE_ASSIGNED, IN_TRANSIT, DELIVERED, CANCELLED` — the three new values do **not** exist | Migration adds `QUOTE_REJECTED`, `TO_LOADING`, `LOADING` to the PG enum. Note: legacy Trip workflow uses `TO_LOADING_POINT`/`AT_LOADING_POINT` on the *Trip* table — unrelated, untouched |
| `/admin/vehicle-hire` is a blank slate | It already exists: `AdminVehicleHireList.jsx` (1454 lines) + route at `App.jsx:511`, fed by legacy `GET /api/vehicle-hire/trips` (`VehicleHireWorkflowService`, Trip-bound `VehicleHire` rows requiring `trip_id @unique`) | **Merge, don't replace:** add the new TransportRequest "Pending Quote & Hire" feed + `HireAndQuoteDrawer` into the existing page; trip rows keep their existing deep-links. Legacy `/api/vehicle-hire/*` (639-line routes file, `protect+adminOnly`) stays untouched |
| Assign UI lives in `V1EnquiryWorkspace.jsx` | No such file. Actual: `AdminEnquiries.jsx` (580 lines, v1 list, row click → `/admin/enquiries/:code`) and `AdminEnquiryWorkspace.jsx` (legacy workspace; has 0 matches for `saveQuote\|sendQuote` — root cause of 5 pre-existing frontend test failures) | Confirm which component `App.jsx` mounts at `/admin/enquiries/:code` during implementation; strip/replace its assign+quote form with read-only summary + CTA either way |
| Customer live view is `LiveTransportStatusView` | Not found. `TrackBooking.jsx` (411 lines) has **zero** quote/offer UI; public DTO comes from `PublicTrackingService.buildTransportRequestTracking` (~line 336) which already exposes `vehicleNumber/driverName/driverPhone` + `quote.amountInr = quotedAmountInr` | Locate the component rendering `/track/:code` and `/booking/enquiry/:code` (check `components/tracking/`), add `QuoteAcceptanceCard` there; extend the DTO with itemized fields |
| `GET /api/v1/admin/bookings` may not exist | `v1AdminEnquiryRoutes` already mounts `GET /bookings` → `listForAdmin({status:'CONFIRMED'})` where KPI bucket `CONFIRMED = [BOOKING_CONFIRMED, VEHICLE_ASSIGNED, IN_TRANSIT, DELIVERED]` | Reuse this mount for the strict spec filter, extended with `TO_LOADING`, `LOADING` |
| Availability = status flags only | `FleetAvailabilityService.js` (1233 lines) is the source of truth: a pair is dispatch-available only if driver+vehicle are linked AND neither is on an active Trip/Hire/Booking | New assignable-fleet queries must ALSO exclude vehicles/drivers with active Trip (`trip` rows), active `VehicleHire`, or confirmed `Booking` — status string alone is not sufficient. But per spec, an unassigned vehicle + pool driver may be *paired* in one hire action (see Backend §2) |

Verified-good existing machinery to reuse (do not reinvent):
- `TransportRequestService.confirmBooking/updateStatus` — atomic update + timeline append + post-commit WhatsApp dispatch pattern (`BookingWhatsAppService.dispatch({enquiryId, customerPhone, body})`, non-blocking, persists `whatsappAckStatus`).
- `requireApiKeyOrAdmin` (`x-api-key` or admin JWT `type|role=admin`) for all admin v1 routes.
- `v1PublicEnquiryRoutes` pattern: code-as-bearer-token + `express-rate-limit` (`offerLimiter`, 60/min). Accept/reject gets a stricter limiter.
- `toEnquiryDTO` already emits the single-ID alias triple; new fields are added there once and flow to admin list/detail automatically.

---

## 1. Database migration — `prisma/migrations/<ts>_vehicle_hire_quote_centralization/migration.sql`

**`transport_requests` additions** (all additive, defaults keep the 2 live rows valid):
```sql
ALTER TYPE "TransportRequestStatus" ADD VALUE IF NOT EXISTS 'QUOTE_REJECTED';
ALTER TYPE "TransportRequestStatus" ADD VALUE IF NOT EXISTS 'TO_LOADING';
ALTER TYPE "TransportRequestStatus" ADD VALUE IF NOT EXISTS 'LOADING';

CREATE TYPE "HireBillingModel" AS ENUM ('CONTRACT','COMMISSION');

ALTER TABLE "transport_requests" ADD COLUMN
  "hireBillingModel"       "HireBillingModel" NOT NULL DEFAULT 'CONTRACT',
  "grossVehicleHireInr"    INTEGER NOT NULL DEFAULT 0,
  "commissionInr"          INTEGER NOT NULL DEFAULT 0,
  "netVendorPayableInr"    INTEGER NOT NULL DEFAULT 0,
  "assignedVehicleId"      INTEGER,
  "assignedDriverId"       INTEGER,
  "vendorName"             VARCHAR(120),
  "baseFreightInr"         INTEGER NOT NULL DEFAULT 0,
  "waitingDays"            INTEGER NOT NULL DEFAULT 0,
  "waitingRatePerDayInr"   INTEGER NOT NULL DEFAULT 100,
  "waitingChargeInr"       INTEGER NOT NULL DEFAULT 0,
  "additionalChargeInr"    INTEGER NOT NULL DEFAULT 0,
  "additionalChargeNote"   VARCHAR(160),
  "finalQuoteInr"          INTEGER NOT NULL DEFAULT 0,
  "quoteSentAt"            TIMESTAMPTZ(6),
  "quoteAcceptedAt"        TIMESTAMPTZ(6),
  "quoteRejectedReason"    VARCHAR(200);

-- FKs (Int, matching real PKs) + backfill link to existing denormalized snapshots not attempted
ALTER TABLE "transport_requests"
  ADD CONSTRAINT "transport_requests_assigned_vehicle_fk"
    FOREIGN KEY ("assignedVehicleId") REFERENCES "transport_vehicles"("vehicle_id") ON DELETE SET NULL,
  ADD CONSTRAINT "transport_requests_assigned_driver_fk"
    FOREIGN KEY ("assignedDriverId") REFERENCES "drivers"("driver_id") ON DELETE SET NULL;

-- Check constraints (defense-in-depth; service also validates)
ALTER TABLE "transport_requests" ADD CONSTRAINT "chk_tr_nonneg_amounts" CHECK (
  "grossVehicleHireInr" >= 0 AND "commissionInr" >= 0 AND "netVendorPayableInr" >= 0
  AND "baseFreightInr" >= 0 AND "waitingDays" >= 0 AND "waitingRatePerDayInr" >= 0
  AND "waitingChargeInr" >= 0 AND "additionalChargeInr" >= 0 AND "finalQuoteInr" >= 0
  AND "commissionInr" <= "grossVehicleHireInr");

CREATE INDEX "idx_transport_request_assigned_vehicle" ON "transport_requests"("assignedVehicleId");
CREATE INDEX "idx_transport_request_assigned_driver"  ON "transport_requests"("assignedDriverId");
CREATE INDEX "idx_transport_request_status_created"  ON "transport_requests"("status", "createdAt" DESC);
```
Existing `assignedVehicleNumber VARCHAR(20)` → widen to `VARCHAR(24)` per spec; `assignedDriverPhone VARCHAR(15)` → `VARCHAR(20)`.
No change to `transport_vehicles.current_status` / `drivers.status` (free-form strings; `'reserved'`/`'on_trip'` are values, not DDL).

**Prisma schema** (`schema.prisma:2260` TransportRequest): add the fields above + relations
`assignedVehicle TransportVehicle? @relation(fields:[assignedVehicleId], references:[vehicle_id])`,
`assignedDriver Driver? @relation(fields:[assignedDriverId], references:[driver_id])`, new enum
`HireBillingModel`, three new `TransportRequestStatus` values. Regenerate client (`prisma generate`),
apply with `prisma migrate deploy` against Neon (no `migrate dev` seeding; no data backfill beyond defaults).

---

## 2. Backend — new service `services/VehicleHireQuoteService.js`

Single owner of the hire-and-quote + accept/reject transactions. Constructed with injectable
`prisma` + `whatsappService` (same DI pattern as `TransportRequestService`) so tests can pass
in-memory fakes. All money math server-side only — client-sent totals are ignored/recomputed.

### 2a. `listAssignableFleet({ q, vehicleType })` — backs `GET /api/v1/admin/fleet/assignable`
- **Vehicles:** `is_available = true`, `current_status = 'available'`, and NOT on an active trip/hire
  (exclude `vehicle_id IN (SELECT vehicle_id FROM trips WHERE status IN active-set)` and active
  `vehicle_hires`, mirroring `FleetAvailabilityService` exclusion logic). Include currently-paired
  driver (`driver_id` → name/phone) when present.
- **Type matching:** normalize both sides (lowercase, strip non-alphanumerics — handles
  `"17 ft Truck"` vs `"Truck"` vs `"17FT"`). Return `exactMatches[]` (normalized type equals the
  enquiry's requested type, or `q` hits number/name) and `otherAvailable[]` (everything else);
  UI renders exact group first, others behind "Other available vehicles".
- **Drivers:** `status = 'available'`, `is_available = true`, not on active trip/hire/booking;
  annotate `pairedVehicleNumber` (via `current_vehicle_id`) or `inNoVehiclePool: true`.
  When a vehicle is selected the UI filters to `pairedWithSelectedVehicle || inNoVehiclePool`.
- Free-text `q` searches vehicle_number/name/type and driver name/mobile/code.

### 2b. `hireAndQuote(code, input)` — backs `POST /api/v1/admin/vehicle-hire/:code/hire-and-quote`
Input validated at route (express-validator) AND re-validated in service:
`vehicleId Int>0, driverId Int>0, billingModel ∈ {CONTRACT, COMMISSION}, grossVehicleHireInr Int≥0,
commissionInr Int≥0 (≤ gross), baseFreightInr Int≥0, waitingDays Int≥0, additionalChargeInr Int≥0,
additionalChargeNote ≤160`.
Server computes: `waitingChargeInr = waitingDays * 100` (rate pinned to 100),
`netVendorPayableInr = billingModel==='COMMISSION' ? gross - commission : gross`,
`finalQuoteInr = baseFreightInr + waitingChargeInr + additionalChargeInr`.

One `prisma.$transaction` with advisory-ordered row locks via `$queryRaw … FOR UPDATE`:
1. Lock the `transport_requests` row (`WHERE "referenceCode" = $code FOR UPDATE`). Not found → `null` (route → 404).
   Reject if status is `CANCELLED`/`DELIVERED`/`BOOKING_CONFIRMED`+ (`409 ALREADY_BOOKED`); re-hire from
   `QUOTE_SENT` is allowed only when reusing the same vehicle (idempotent re-quote) — otherwise the
   previously reserved vehicle is released inside the same tx.
2. Lock vehicle row `FOR UPDATE`; verify `current_status='available'` OR (`current_status='reserved'`
   AND already linked to this request). Also re-check no active trip/hire. Else `409 VEHICLE_UNAVAILABLE`.
3. Lock driver row `FOR UPDATE`; verify available + not on active trip/hire. Else `409 DRIVER_UNAVAILABLE`.
4. Persist: vehicle `current_status='reserved'`, `driver_id = driverId` (link pairing);
   driver `current_vehicle_id = vehicleId` (unique col — guaranteed free by step 3 checks).
5. Update request: all hire fields + itemized quote + snapshots
   (`assignedVehicleNumber/DriverName/DriverPhone` from locked rows, `vendorName` from
   `VehicleOwner.owner_name` via vehicle `owner_id`), `status='QUOTE_SENT'`, `quoteSentAt=NOW()`,
   `quotedAmountInr = finalQuoteInr` (keeps legacy offer/quote surfaces consistent), `isConfirmedBooking=false`.
6. Append `TransportTimelineEvent(stage='QUOTE_SENT', title='Vehicle Matched & Final Quote Sent',
   description='Vehicle <num> (<driver>) allocated. Final Quote: ₹<finalQuoteInr en-IN>')`.
Post-commit (same fire-and-forget pattern as `updateStatus`): WhatsApp via `BookingWhatsAppService.dispatch`
with itemized body (Base + Waiting ₹100/day ×N + Additional = Final) + track link. Failure never rolls back.
Returns `{ ok, enquiry: toEnquiryDTO(row) }` — same `referenceCode`, never minted anew.

### 2c. `acceptQuote(code)` / `rejectQuote(code, reason?)` — public endpoints
- `acceptQuote`: tx locks request row; `status !== 'QUOTE_SENT'` → `{ conflict: true }` (route → 409).
  Sets `status='BOOKING_CONFIRMED'`, `quoteAcceptedAt=confirmedAt=NOW()`, `isConfirmedBooking=true`;
  vehicle `current_status='on_trip'`; driver `status='on_trip'` (and `is_available=false` per existing
  convention); timeline event `BOOKING_CONFIRMED` / "Final Quote Accepted • Booking Confirmed".
  Post-commit WhatsApp to customer + driver (driver via `assignedDriverPhone`).
- `rejectQuote`: only from `QUOTE_SENT` (else 409); `status='QUOTE_REJECTED'`, `quoteRejectedReason`;
  vehicle back to `'available'` (driver pairing left intact — pairing ≠ reservation);
  timeline event; ops notification = realtime `enquiry:updated` emit (existing pattern).
- `releaseReservation(requestId)` helper used by both re-hire (§2b step 1) and reject.

### 2d. `listVehicleHireFeed({ q, date, status, billingModel, vehicleType, page, pageSize })`
- Pool (default): `REQUEST_RECEIVED, UNDER_REVIEW, QUOTE_SENT, BOOKING_CONFIRMED, VEHICLE_ASSIGNED,
  TO_LOADING, LOADING, IN_TRANSIT, DELIVERED`; `createdAt DESC`. `status=WAITING` →
  `REQUEST_RECEIVED|UNDER_REVIEW` plus rows with `assignedVehicleId IS NULL`; `HIRED` →
  `VEHICLE_ASSIGNED`; `COMPLETED` → `DELIVERED`. `q` searches referenceCode/customer/phone/pickup/
  drop/assignedVehicleNumber/assignedDriverName. `date` = pickupDate equality (day range).
- KPIs computed over the same filtered set (single `groupBy`/aggregate pass):
  `waitingCount, hiredCount (VEHICLE_ASSIGNED+TO_LOADING), toLoadingCount, grossVehicleHireTotal,
  commissionTotal, netVendorPayableTotal`.
- Rows returned via extended `toEnquiryDTO` (adds hire + itemized fields below).

`toEnquiryDTO` extension (TransportRequestService.js:254): expose `hireBillingModel, grossVehicleHireInr,
commissionInr, netVendorPayableInr, vendorName, assignedVehicleId, assignedDriverId, baseFreightInr,
waitingDays, waitingRatePerDayInr, waitingChargeInr, additionalChargeInr, additionalChargeNote,
finalQuoteInr, quoteSentAt, quoteAcceptedAt, quoteRejectedReason` (all `?? null/0` safe for legacy rows).
Also add `QUOTE_REJECTED/TO_LOADING/LOADING` to `VALID_STATUSES`; `TO_LOADING/LOADING` join
`CONFIRMED` KPI bucket; `QUOTE_REJECTED` joins `REJECTED` bucket. Timeline view: `QUOTE_REJECTED`
renders as terminal-rejected (stage def added; stepper marks prior stages completed, rejected stage active-red).

---

## 3. Backend — routes (new file `routes/v1VehicleHireRoutes.js`, mounted in `server.js`)

| Route | Auth | Notes |
|---|---|---|
| `GET /api/v1/admin/vehicle-hire` | `requireApiKeyOrAdmin` | §2d feed + KPIs envelope `{success,data:{rows,kpis,pagination}}` |
| `POST /api/v1/admin/vehicle-hire/:code/hire-and-quote` | `requireApiKeyOrAdmin` | §2b; 404 not-found, 409 conflict codes `VEHICLE_UNAVAILABLE/DRIVER_UNAVAILABLE/ALREADY_BOOKED`, 400 validation |
| `GET /api/v1/admin/fleet/assignable` | `requireApiKeyOrAdmin` | §2a; supports `?q=&vehicleType=` |
| `POST /api/v1/public/enquiries/:code/accept-quote` | public + strict limiter (10/min/IP, code-as-token) | §2c; 409 if not `QUOTE_SENT` |
| `POST /api/v1/public/enquiries/:code/reject-quote` | public + strict limiter | §2c; optional `{reason}` ≤200 |

- `GET /api/v1/admin/bookings`: reuse existing `/api/v1/admin/enquiries/bookings` handler, extend
  `CONFIRMED` bucket with `TO_LOADING, LOADING` (single source of truth — list filter and any
  bookings KPI can never diverge). This satisfies "accepted quotes appear in Bookings instantly"
  because accept flips status in the same tx.
- Accept/reject routes go in `v1PublicEnquiryRoutes.js` next to `/offer` (same code-normalization +
  limiter conventions) or in the new file mounted at `/api/v1/public` — implementer's choice, prefer
  the new file to keep the quote lifecycle cohesive.
- Public tracking DTO (`PublicTrackingService.buildTransportRequestTracking`, ~:336): extend `quote`
  object to `{ status, amountInr: finalQuoteInr ?? quotedAmountInr, itemized: { baseFreightInr,
  waitingDays, waitingRatePerDayInr, waitingChargeInr, additionalChargeInr, additionalChargeNote,
  finalQuoteInr }, quoteSentAt, quoteAcceptedAt }`; `assignedVehicle` gains `vehicleType` +
  `vehicleName` (snapshot from locked rows at hire time — store `assignedVehicleType` snapshot column?
  Decision: derive from vehicle row via `assignedVehicleId` include when present, fall back to
  `enquiry.vehicleType`; no extra column). Driver phone: already exposed today — keep parity, no new exposure.

---

## 4. Frontend

### 4a. Enquiries (`AdminEnquiries.jsx`)
- Each row gains a **`Give Final Quote →`** button (`stopPropagation`); row click also routes there
  per spec ("clicking any enquiry row or quote CTA route directly to
  `/admin/vehicle-hire?hireEnquiry=${referenceCode}`"). Keep a secondary affordance (e.g. eye icon)
  for the read-only detail if operators need it — flag in review.
- Remove the assign form from the enquiry detail workspace (`AdminEnquiryWorkspace.jsx` — confirm
  mount at `/admin/enquiries/:code` in `App.jsx` first): replace with read-only summary card
  (customer, route, vehicle type, offer, status, assigned snapshot if any) + primary CTA
  **`Open in Vehicle Hire & Give Final Quote →`**. This also resolves the 5 pre-existing failing
  quote-editing tests if they assert the removed form — update those tests to the new contract
  (genuinely obsolete behaviour, not a regression).
- API client (`api.js` / `enquiryAPI.js`): add `getVehicleHireFeed(params)`, `hireAndQuote(code, body)`,
  `getAssignableFleet(params)`, `acceptQuote(code)`, `rejectQuote(code, reason)` in the existing v1 style.

### 4b. Vehicle Hire page (`AdminVehicleHireList.jsx` — extend in place)
- New TransportRequest feed section (above existing trip-hire table, visually distinct "Pending
  Quote & Hire" panel): polls `GET /api/v1/admin/vehicle-hire` every **8s** + on `visibilitychange/
  focus` + manual Refresh (same pause-on-hidden pattern as enquiries auto-refresh); KPI chips row
  (Waiting / Hired / To Loading / Gross Hire ₹ / Commission ₹ / Net Payable ₹); filters `q, date,
  status, billingModel, vehicleType` wired to query params.
- `?hireEnquiry=<code>` handling: on mount and on search-param change, find/select the row (fetch
  detail via `GET /api/v1/admin/enquiries/:code` if not in current page) and open
  `<HireAndQuoteDrawer/>`; clearing drawer removes the param via `setSearchParams` (no navigation jump).
- New components (in `components/admin-premium/vehicle-hire/`):
  - `HireAndQuoteDrawer.jsx` — three sections per spec: (1) trip/customer summary incl. live offer
    (`customerOfferInr`, pre-fill Base Freight from effective offer), (2) fleet hiring,
    (3) quote calculator; submit CTA label `Hire Vehicle & Send Final Quote (₹X,XXX)` with live total.
  - `FleetAssignCombobox.jsx` — async search (`GET /api/v1/admin/fleet/assignable?q=` debounced),
    renders `exactMatches` group first ("Exact type match"), `otherAvailable` collapsible;
    shows number, type, capacity, paired driver when present. Selecting a vehicle resets driver.
  - `DriverSelectCombobox.jsx` — drivers filtered to paired-with-selected-vehicle or
    `inNoVehiclePool`; shows name, phone (masked middle), paired vehicle number.
  - Hire terms inputs: `Billing Model` segmented CONTRACT/COMMISSION, Gross ₹, Commission ₹
    (disabled+zeroed for CONTRACT), auto **Net Vendor Payable** (mirrors server calc exactly).
  - `ItemizedQuoteCalculator.jsx` — Base Freight ₹, Waiting stepper (`− 1 day × ₹100 +`, shows
    `+₹100/day` hint and line total), Additional Charges ₹ + note, live Final Quote total with
    itemized breakdown lines. Pure presentational + controlled state; formatting via existing
    `enquiryFormat` helpers (`₹` en-IN grouping).
- Validation mirror: non-negative ints, commission ≤ gross (for COMMISSION), vehicle+driver required;
  server remains authoritative (409s surface as inline drawer errors, incl. "just taken by another
  operator" copy for `VEHICLE_UNAVAILABLE`).
- On success: close drawer, toast, feed refetches (row now shows `QUOTE_SENT` + reserved vehicle chip).

### 4c. Customer pages (`/track/:code`, `/booking/enquiry/:code`)
- Locate the live-status component(s) (check `components/tracking/` + the component mounted for
  both routes — they share `PublicTrackingService` DTO polling already).
- New `QuoteAcceptanceCard.jsx`: rendered when `status === 'QUOTE_SENT'` — reserved truck number,
  vehicle type, driver name (+ tap-to-call phone, parity with existing DTO exposure), itemized quote
  (Base; Waiting line only if `waitingChargeInr > 0` showing `N day(s) × ₹100`; Additional only if
  `> 0` with note; **Total Final Quote** bold), green CTA
  **`Accept Final Quote & Confirm Booking (₹X,XXX)`** → `POST accept-quote` → immediate transition to
  BOOKING CONFIRMED state (optimistic + next poll confirms), secondary
  **Request Revision / Decline** → inline reason prompt → `POST reject-quote` → card swaps to
  "Quote declined — our team will call you" terminal state. 409 from server → friendly
  "quote already actioned" refresh. After acceptance the existing confirmed-booking UI takes over
  (vehicle/driver now `ON_TRIP`).

---

## 5. Tests (in-memory mocks only — zero DB writes)

Runner is `node --test` (existing convention), hand-mocked Prisma in memory. New/updated:
- `VehicleHireQuoteService.hireAndQuote`: happy path (CONTRACT + COMMISSION math, waiting calc,
  finalQuote calc), vehicle-not-available 409, driver-unavailable 409, already-reserved-for-other-request
  409, idempotent re-quote same vehicle, release-old-vehicle on re-hire, snapshot fields persisted,
  timeline event shape, WhatsApp dispatched post-commit (mock sender assertion), referenceCode unchanged.
- `acceptQuote/rejectQuote`: 409 guards (wrong status), accept flips vehicle/driver to `on_trip`,
  reject releases vehicle to `available`, quoteAcceptedAt stamped.
- `listAssignableFleet`: exact/other grouping with type normalization (`"17 ft Truck"` vs `"Truck"`),
  active-trip exclusion, pool-driver annotation.
- `listVehicleHireFeed`: WAITING bucket semantics, KPI aggregates over filtered set.
- Route-level (supertest-style or direct handler) smoke for validation errors + auth refusal.
- Frontend: update the 5 pre-existing quote-editing tests to the read-only-summary contract;
  add drawer calculator math test (waiting stepper, commission net-payable) if a component test
  harness exists, else covered by service tests + build.
- Pre-existing unrelated failures (`shipmentTrackingLifecycle.test.js` Prisma fixture drift) untouched.

## 6. Verification (acceptance walkthrough, real data only)
1. `prisma migrate deploy` + `prisma generate` on Neon; confirm migration additive-only (2 live
   `transport_requests` rows intact, defaults applied).
2. Backend targeted tests pass; frontend `vite build` passes.
3. Manual: `/admin/enquiries` → **Give Final Quote →** on `BTB-903658` → lands on
   `/admin/vehicle-hire?hireEnquiry=BTB-903658`, drawer opens pre-populated (Rahul raj,
   Patna Junction → Begampur, 17 ft Truck, ₹4,400 offer).
4. Pick a **real** available vehicle+driver, +1 waiting day, hire-and-quote → status `QUOTE_SENT`,
   vehicle `reserved`, row **absent** from `/admin/bookings`.
5. `/track/BTB-903658` as customer → quote card shows itemized total → **Accept** → `BOOKING_CONFIRMED`
   same ID, `BTB-903658` now in `/admin/bookings`, vehicle/driver `on_trip`.
6. Reject path on a second real enquiry if one is in `QUOTE_SENT` (do not fabricate one).

## Risks / decisions baked in (confirm at review)
1. **Page merge vs replace** for `/admin/vehicle-hire`: plan merges into existing trip-hire page.
   Replacing it would break the Trip hire workflow (`/admin/trips/:tripId/vehicle-hire` shares the
   list's deep-links) — merge is the safe default.
2. **`TO_LOADING`/`LOADING`** are new TransportRequest statuses with no writer yet (Trip workflow owns
   loading states today). This plan adds them to the enum + bookings bucket only; status writers for
   them are out of scope (future trip-provisioning bridge).
3. **No legacy `VehicleHire`/`Trip` rows created** by hire-and-quote — the v1 flow stays
   TransportRequest-only until customer acceptance; creating Trip provisioning at accept-time is a
   follow-up integration decision, not assumed here.
4. **Driver phone on public DTO** already exposed pre-change; kept for parity. Flag if ops wants it masked.
5. Row-click behaviour change on `/admin/enquiries` (detail → vehicle hire): spec-mandated; detail
   remains reachable via explicit button/visual affordance.
