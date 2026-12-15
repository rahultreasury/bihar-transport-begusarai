# PRODUCTION_TEST_DATA_CLEANUP_REPORT.md

## Dry-Run Report — Phase A through Phase E

**Status:** READ-ONLY. No database write operations performed.
**Database:** Neon PostgreSQL, production branch `br-round-sunset-azup1k92`, database `neondb`
**Audit date:** 2026-11-03

---

## 1. Initial Row Counts

| Table | Count | Classification |
|-------|-------|---------------|
| admins | 1 | Preserved |
| users | 73 | Preserved |
| enquiries | 54 | Mixed (genuine + test) |
| bookings | 20 | Mixed (genuine + test) |
| trips | 33 | Mixed (genuine + test) |
| drivers | 36 | Mixed (genuine + test) |
| transport_vehicles | 39 | Mixed (genuine + test) |
| vehicle_owners | 27 | Mixed (genuine + test) |
| partners | 5 | Mixed (genuine + test) |
| clients | 1 | Preserved |
| deliveries | 14 | Preserved |
| financial_transactions | 37 | Preserved |
| trip_financials | 20 | Preserved |
| driver_transactions | 38 | Preserved |
| trip_settlements | 10 | Preserved |
| settlements | 0 | N/A |
| invoices | 3 | Preserved |
| audit_logs | 124 | Preserved |
| driver_timeline | 58 | Preserved |
| vehicle_hires | 0 | N/A |
| enquiry_events | 12,311 | Preserved |
| booking_events | 33 | Preserved |
| commission_records | 6 | Preserved |
| booking_assignments | 4 | Preserved |
| driver_assignments | 0 | N/A |
| vehicle_assignments | 0 | N/A |
| driver_timeline | 58 | Preserved |

**Grand total across key tables:** 12,628 records (from earlier audit)

---

## 2. Schema Summary

### Tables with `deleted_at` (soft-delete support):
- vehicle_owners (`deleted_at`)
- partners (`deleted_at`)
- clients (`deleted_at`)

### Driver status values observed:
- `available`
- `inactive`

### Transport vehicle status:
- `available`
- `on_trip`

### Booking status:
- `pending`, `quote_sent`, `cancelled`, `completed`, `driver_assigned`, `confirmed`

### Enquiry status:
- `ENQUIRY_SUBMITTED`, `ADMIN_REVIEW`, `CANCELLED`, `AWAITING_CUSTOMER_ACCEPTANCE`

### Trip status:
- `PENDING`, `ASSIGNED`, `TO_LOADING_POINT`, `AT_LOADING_POINT`, `LOADED`, `DISPATCHED`, `IN_TRANSIT`, `DELIVERED`

### Foreign key cascade rules (critical for deletion safety):
- `drivers.user_id` → `users(user_id)` ON DELETE CASCADE
- `drivers.transport_owner_id` → `vehicle_owners(owner_id)` ON DELETE RESTRICT
- `bookings.driver_id` → `drivers(driver_id)` ON UPDATE CASCADE ON DELETE SET NULL
- `trips.driver_id` → `drivers(driver_id)` ON UPDATE CASCADE ON DELETE RESTRICT
- `trips.booking_id` → `bookings(booking_id)` ON UPDATE CASCADE ON DELETE SET NULL
- `trip_advances.trip_id` → `trips(trip_id)` ON UPDATE CASCADE ON DELETE CASCADE
- `trip_advances.booking_id` → `bookings(booking_id)` ON UPDATE CASCADE ON DELETE CASCADE
- `financial_transactions.trip_id` → `trips(trip_id)` ON UPDATE CASCADE ON DELETE CASCADE
- `financial_transactions.booking_id` → `bookings(booking_id)` ON UPDATE CASCADE ON DELETE CASCADE
- `deliveries.booking_id` → `bookings(booking_id)` ON UPDATE CASCADE ON DELETE CASCADE
- `invoices.booking_id` → `bookings(booking_id)` ON UPDATE CASCADE ON DELETE CASCADE
- `enquiry_events.enquiry_id` → `enquiries(enquiry_id)` ON UPDATE CASCADE ON DELETE CASCADE
- `driver_transactions.driver_id` → `drivers(driver_id)` ON UPDATE CASCADE ON DELETE CASCADE
- `driver_timeline.driver_id` → `drivers(driver_id)` ON UPDATE CASCADE ON DELETE CASCADE
- `trip_timeline.trip_id` → `trips(trip_id)` ON UPDATE CASCADE ON DELETE CASCADE
- `trip_financials.trip_id` → `trips(trip_id)` ON UPDATE CASCADE ON DELETE CASCADE
- `trip_settlements.trip_id` → `trips(trip_id)` ON UPDATE CASCADE ON DELETE CASCADE

---

## 3. Classification of Candidate Test Records

### CONFIRMED_TEST — High confidence, explicit test markers

#### Enquiries (16 records)

| ID | Name | Mobile | Pickup | Drop | Status | Created | Evidence | Confidence |
|----|------|--------|--------|------|--------|---------|----------|------------|
| 8 | A test | 8877432859 | Begusarai, Bihar | Patna, Bihar | CANCELLED | 2026-10-01T21:33:45Z | Name: "A test" | HIGH |
| 13 | A test | 7277415020 | Begusarai, Bihar | Ujjain | ENQUIRY_SUBMITTED | 2026-10-12T21:10:37Z | Name: "A test" | HIGH |
| 27 | Reservation Test Customer 3 | 817937159728874 | Test Pickup | Test Drop | AWAITING_CUSTOMER_ACCEPTANCE | 2026-11-03T19:56:13Z | Name: "Reservation Test Customer", mobile pattern | HIGH |
| 28 | Reservation Test Customer 9 | 8179371597578610 | Test Pickup | Test Drop | AWAITING_CUSTOMER_ACCEPTANCE | 2026-11-03T19:56:15Z | Name: "Reservation Test Customer", mobile pattern | HIGH |
| 29 | Reservation Test Customer 16 | 8179371597926417 | Test Pickup | Test Drop | AWAITING_CUSTOMER_ACCEPTANCE | 2026-11-03T19:56:19Z | Name: "Reservation Test Customer", mobile pattern | HIGH |
| 30 | Reservation Test Customer 21 | 8179371598041022 | Test Pickup | Test Drop | AWAITING_CUSTOMER_ACCEPTANCE | 2026-11-03T19:56:20Z | Name: "Reservation Test Customer", mobile pattern | HIGH |
| 31 | Reservation Test Customer 23 | 8179371598061424 | Test Pickup | Test Drop | AWAITING_CUSTOMER_ACCEPTANCE | 2026-11-03T19:56:20Z | Name: "Reservation Test Customer", mobile pattern | HIGH |
| 32 | Reservation Test Customer 28 | 8179371598141829 | Test Pickup | Test Drop | AWAITING_CUSTOMER_ACCEPTANCE | 2026-11-03T19:56:21Z | Name: "Reservation Test Customer", mobile pattern | HIGH |
| 33 | Reservation Test Customer 30 | 8179371598157931 | Test Pickup | Test Drop | AWAITING_CUSTOMER_ACCEPTANCE | 2026-11-03T19:56:21Z | Name: "Reservation Test Customer", mobile pattern | HIGH |
| 34 | Reservation Test Customer 33 | 8179371598244434 | Test Pickup | Test Drop | AWAITING_CUSTOMER_ACCEPTANCE | 2026-11-03T19:56:22Z | Name: "Reservation Test Customer", mobile pattern | HIGH |
| 35 | Reservation Test Customer 35 | 8179371598258336 | Test Pickup | Test Drop | AWAITING_CUSTOMER_ACCEPTANCE | 2026-11-03T19:56:22Z | Name: "Reservation Test Customer", mobile pattern | HIGH |
| 36 | Reservation Test Customer 38 | 8179371598366239 | Test Pickup | Test Drop | AWAITING_CUSTOMER_ACCEPTANCE | 2026-11-03T19:56:23Z | Name: "Reservation Test Customer", mobile pattern | HIGH |
| 37 | Reservation Test Customer 40 | 8179371598384241 | Test Pickup | Test Drop | AWAITING_CUSTOMER_ACCEPTANCE | 2026-11-03T19:56:23Z | Name: "Reservation Test Customer", mobile pattern | HIGH |
| 38 | Reservation Test Customer 46 | 8179371598499547 | Test Pickup | Test Drop | AWAITING_CUSTOMER_ACCEPTANCE | 2026-11-03T19:56:24Z | Name: "Reservation Test Customer", mobile pattern | HIGH |
| 39 | Reservation Test Customer 48 | 8179371598512749 | Test Pickup | Test Drop | AWAITING_CUSTOMER_ACCEPTANCE | 2026-11-03T19:56:25Z | Name: "Reservation Test Customer", mobile pattern | HIGH |
| 40 | Reservation Test Customer 50 | 8179371598651151 | Test Pickup | Test Drop | AWAITING_CUSTOMER_ACCEPTANCE | 2026-11-03T19:56:26Z | Name: "Reservation Test Customer", mobile pattern | HIGH |
| 41 | Reservation Test Customer 53 | 8179371598803354 | Test Pickup | Test Drop | AWAITING_CUSTOMER_ACCEPTANCE | 2026-11-03T19:56:28Z | Name: "Reservation Test Customer", mobile pattern | HIGH |
| 42 | Reservation Test Customer 59 | 8179371598986460 | Test Pickup | Test Drop | AWAITING_CUSTOMER_ACCEPTANCE | 2026-11-03T19:56:29Z | Name: "Reservation Test Customer", mobile pattern | HIGH |
| 43 | Reservation Test Customer 65 | 8179371599103366 | Test Pickup | Test Drop | AWAITING_CUSTOMER_ACCEPTANCE | 2026-11-03T19:56:31Z | Name: "Reservation Test Customer", mobile pattern | HIGH |
| 44 | Aasan OPD | 9798203741 | Begusarai | Khagaria | ADMIN_REVIEW | 2026-11-03T19:57:47Z | Name: "Aasan OPD" (confirmed test identity) | HIGH |
| 45 | Aasan OPD | 9798203741 | Begusarai | Khagaria | ADMIN_REVIEW | 2026-11-03T19:57:48Z | Name: "Aasan OPD", duplicate timestamp | HIGH |
| 46 | Aasan OPD | 9798203741 | Begusarai | Khagaria | ADMIN_REVIEW | 2026-11-03T19:57:49Z | Name: "Aasan OPD", duplicate timestamp | HIGH |
| 47 | Aasan OPD | 9798203741 | Begusarai | Khagaria | ADMIN_REVIEW | 2026-11-03T19:57:55Z | Name: "Aasan OPD", duplicate timestamp | HIGH |
| 48 | Phase B Test Party | 9798203741 | Begusarai | Khagaria | ADMIN_REVIEW | 2026-11-03T19:57:55Z | Name: "Phase B Test Party" (confirmed test identity) | HIGH |
| 49 | Aasan OPD | 9798203741 | Begusarai | Khagaria | AWAITING_CUSTOMER_ACCEPTANCE | 2026-11-03T19:57:58Z | Name: "Aasan OPD" | HIGH |
| 50 | Phase B Test Party | 9798203741 | Begusarai | Khagaria | ADMIN_REVIEW | 2026-11-03T19:58:00Z | Name: "Phase B Test Party" | HIGH |
| 51 | Aasan OPD | 9798203741 | Begusarai | Khagaria | ADMIN_REVIEW | 2026-11-03T19:58:02Z | Name: "Aasan OPD", duplicate | HIGH |
| 52 | Aasan OPD | 9798203741 | Begusarai | Khagaria | ADMIN_REVIEW | 2026-11-03T19:58:02Z | Name: "Aasan OPD", duplicate | HIGH |
| 53 | Phase B Test Party | 9798203741 | Begusarai | Khagaria | ADMIN_REVIEW | 2026-11-03T19:58:04Z | Name: "Phase B Test Party" | HIGH |
| 54 | Aasan OPD | 9798203741 | Begusarai | Khagaria | ADMIN_REVIEW | 2026-11-03T19:58:04Z | Name: "Aasan OPD", duplicate | HIGH |

**Confirmed test enquiries: 26** (IDs 8, 13, 27-54)

#### Drivers (31 records)

| ID | Name | Mobile | Status | Created | Evidence | Confidence |
|----|------|--------|--------|---------|----------|------------|
| 10 | Test No License | 9876543215 | available | 2026-07-27T06:28:48Z | Name: "Test No License" | HIGH |
| 30 | Reservation Test Driver 7 | 917937159749968 | available | 2026-11-03T14:26:14Z | Name pattern | HIGH |
| 31 | Reservation Test Driver 13 | 9179371597623514 | available | 2026-11-03T14:26:16Z | Name pattern | HIGH |
| 35 | REV Drv 16678-mw0s6jgg | 7777777777 | available | 2026-11-03T14:26:20Z | Name pattern: "REV Drv" + random suffix | HIGH |
| 36 | Reservation Test Driver 26 | 9179371598125427 | available | 2026-11-03T14:26:21Z | Name pattern | HIGH |
| 38 | Reservation Test Driver 44 | 9179371598484245 | available | 2026-11-03T14:26:24Z | Name pattern | HIGH |
| 41 | Reservation Test Driver 57 | 9179371598856058 | available | 2026-11-03T14:26:28Z | Name pattern | HIGH |
| 51 | P4 Driver 101-16886-1-mw0s73h7 | 7516886101 | available | 2026-11-03T14:26:46Z | Name pattern: "P4 Driver" + random suffix | HIGH |
| 56 | P4 Driver 102-16886-3-mw0s7iwy | 7516886102 | available | 2026-11-03T14:27:05Z | Name pattern | HIGH |
| 57 | HA Driver 025310 | 84025310 | available | 2026-11-03T14:27:05Z | Name pattern: "HA Driver" | HIGH |
| 60 | P7 Driver INV1 | 8510317n8i | available | 2026-11-03T14:27:12Z | Name pattern: "P7 Driver INV" | HIGH |
| 61 | P7 Driver INV2 | 8510357pzz | available | 2026-11-03T14:27:15Z | Name pattern: "P7 Driver INV" | HIGH |
| 64 | P7 Driver PAY1 | 851039rir- | available | 2026-11-03T14:27:16Z | Name pattern: "P7 Driver PAY" | HIGH |
| 65 | P4 Driver 103-16886-5-mw0s7tts | 7516886103 | available | 2026-11-03T14:27:19Z | Name pattern: "P4 Driver" | HIGH |
| 68 | P7 Driver PAY2 | 851043wmk- | available | 2026-11-03T14:27:23Z | Name pattern: "P7 Driver PAY" | HIGH |
| 69 | P4 Driver 104-16886-7-mw0s7y42 | 7516886104 | available | 2026-11-03T14:27:25Z | Name pattern: "P4 Driver" | HIGH |
| 70 | P7 Driver PAY3 | 851047ywh- | available | 2026-11-03T14:27:26Z | Name pattern: "P7 Driver PAY" | HIGH |
| 72 | P4 Driver 105-16886-9-mw0s80ry | 7516886105 | available | 2026-11-03T14:27:29Z | Name pattern: "P4 Driver" | HIGH |
| 73 | P7 Driver IDEM1 | 851058124- | available | 2026-11-03T14:27:29Z | Name pattern: "P7 Driver IDEM" | HIGH |
| 74 | P4 Driver 106-16886-11-mw0s82bs | 7516886106 | available | 2026-11-03T14:27:31Z | Name pattern: "P4 Driver" | HIGH |
| 76 | P7 Driver IDEM2 | 8510625k9- | available | 2026-11-03T14:27:35Z | Name pattern: "P7 Driver IDEM" | HIGH |
| 78 | P7 Driver IDEM3 | 8510666w1- | available | 2026-11-03T14:27:36Z | Name pattern: "P7 Driver IDEM" | HIGH |
| 81 | P4 Driver 107-16886-13-mw0s88yz | 7516886107 | available | 2026-11-03T14:27:39Z | Name pattern: "P4 Driver" | HIGH |
| 82 | P7 Driver SEP1 | 8510639xx- | available | 2026-11-03T14:27:40Z | Name pattern: "P7 Driver SEP" | HIGH |
| 83 | P7 Driver SEP2 | 851067bny- | available | 2026-11-03T14:27:43Z | Name pattern: "P7 Driver SEP" | HIGH |
| 84 | P7 Driver SEP3 | 851071e6l- | available | 2026-11-03T14:27:46Z | Name pattern: "P7 Driver SEP" | HIGH |
| 86 | P7 Driver SEP4 | 851075gtw- | available | 2026-11-03T14:27:49Z | Name pattern: "P7 Driver SEP" | HIGH |
| 87 | P4 Driver 108-16886-15-mw0s8j32 | 7516886108 | available | 2026-11-03T14:27:52Z | Name pattern: "P4 Driver" | HIGH |
| 88 | P7 Driver TS1 | 851072ixe- | available | 2026-11-03T14:27:52Z | Name pattern: "P7 Driver TS" | HIGH |
| 89 | P7 Driver 073394 | 84073394 | available | 2026-11-03T14:27:53Z | Name pattern: "P7 Driver" | HIGH |
| 91 | P4 Driver 109-16886-17-mw0s8r6r | 7516886109 | available | 2026-11-03T14:28:03Z | Name pattern: "P4 Driver" | HIGH |

**Confirmed test drivers: 31** (IDs 10, 30, 31, 35, 36, 38, 41, 51, 56, 57, 60, 61, 64, 65, 68, 69, 70, 72, 73, 74, 76, 78, 81, 82, 83, 84, 86, 87, 88, 89, 91)

#### Transport Vehicles (26 records)

| ID | Vehicle Number | Name | Owner ID | Created | Evidence | Confidence |
|----|---------------|------|----------|---------|----------|------------|
| 22 | T-RES-V-17937159742805 | Reservation Test Vehicle 5 | null | 2026-11-03T14:26:14Z | Name pattern | HIGH |
| 23 | T-RES-V-179371597593011 | Reservation Test Vehicle 11 | null | 2026-11-03T14:26:15Z | Name pattern | HIGH |
| 26 | T-RES-V-179371597879715 | Reservation Test Vehicle 15 | null | 2026-11-03T14:26:18Z | Name pattern | HIGH |
| 27 | T-RES-V-179371597941518 | Reservation Test Vehicle 18 | null | 2026-11-03T14:26:19Z | Name pattern | HIGH |
| 28 | T-RES-V-179371597956819 | Reservation Test Vehicle 19 | null | 2026-11-03T14:26:19Z | Name pattern | HIGH |
| 30 | REV16678-mw0s6jgg | null | 24 | 2026-11-03T14:26:19Z | Vehicle number pattern | HIGH |
| 31 | T-RES-V-179371598026920 | Reservation Test Vehicle 20 | null | 2026-11-03T14:26:20Z | Name pattern | HIGH |
| 33 | T-RES-V-179371598230832 | Reservation Test Vehicle 32 | null | 2026-11-03T14:26:22Z | Name pattern | HIGH |
| 34 | T-RES-V-179371598351337 | Reservation Test Vehicle 37 | null | 2026-11-03T14:26:23Z | Name pattern | HIGH |
| 35 | T-RES-V-179371598453642 | Reservation Test Vehicle 42 | null | 2026-11-03T14:26:24Z | Name pattern | HIGH |
| 38 | T-RES-V-179371598677452 | Reservation Test Vehicle 52 | null | 2026-11-03T14:26:26Z | Name pattern | HIGH |
| 39 | T-RES-V-179371598822255 | Reservation Test Vehicle 55 | null | 2026-11-03T14:26:28Z | Name pattern | HIGH |
| 41 | T-RES-V-179371599042464 | Reservation Test Vehicle 64 | null | 2026-11-03T14:26:30Z | Name pattern | HIGH |
| 42 | T-RES-V-179371599120167 | Reservation Test Vehicle 67 | null | 2026-11-03T14:26:31Z | Name pattern | HIGH |
| 51 | P4101-16886-2-mw0s73 | null | 38 | 2026-11-03T14:26:45Z | Vehicle number pattern | HIGH |
| 56 | P4102-16886-4-mw0s7j | null | 43 | 2026-11-03T14:27:05Z | Vehicle number pattern | HIGH |
| 59 | P710327njs-4 | null | 46 | 2026-11-03T14:27:11Z | Vehicle number pattern | HIGH |
| 60 | P710367q47-8 | null | 47 | 2026-11-03T14:27:14Z | Vehicle number pattern | HIGH |
| 63 | P71040rm0-12 | null | 50 | 2026-11-03T14:27:16Z | Vehicle number pattern | HIGH |
| 64 | P4103-16886-6-mw0s7t | null | 51 | 2026-11-03T14:27:19Z | Vehicle number pattern | HIGH |
| 66 | P71044wqf-16 | null | 54 | 2026-11-03T14:27:23Z | Vehicle number pattern | HIGH |
| 68 | P4104-16886-8-mw0s7y | null | 55 | 2026-11-03T14:27:25Z | Vehicle number pattern | HIGH |
| 69 | P71048z40-20 | null | 56 | 2026-11-03T14:27:26Z | Vehicle number pattern | HIGH |
| 71 | P4105-16886-10-mw0s8 | null | 58 | 2026-11-03T14:27:28Z | Vehicle number pattern | HIGH |
| 72 | P710591dn-24 | null | 59 | 2026-11-03T14:27:29Z | Vehicle number pattern | HIGH |
| 73 | P4106-16886-12-mw0s8 | null | 60 | 2026-11-03T14:27:30Z | Vehicle number pattern | HIGH |
| 75 | P710635ob-28 | null | 63 | 2026-11-03T14:27:34Z | Vehicle number pattern | HIGH |
| 77 | P710676zx-32 | null | 64 | 2026-11-03T14:27:36Z | Vehicle number pattern | HIGH |
| 80 | P4107-16886-14-mw0s8 | null | 67 | 2026-11-03T14:27:39Z | Vehicle number pattern | HIGH |
| 81 | P71064a23-36 | null | 68 | 2026-11-03T14:27:40Z | Vehicle number pattern | HIGH |
| 82 | P71068bs3-40 | null | 69 | 2026-11-03T14:27:42Z | Vehicle number pattern | HIGH |
| 83 | P71072eb9-44 | null | 70 | 2026-11-03T14:27:45Z | Vehicle number pattern | HIGH |
| 85 | P71076gzi-48 | null | 72 | 2026-11-03T14:27:49Z | Vehicle number pattern | HIGH |
| 86 | P71073j2d-52 | null | 73 | 2026-11-03T14:27:52Z | Vehicle number pattern | HIGH |
| 87 | P4108-16886-16-mw0s8 | null | 74 | 2026-11-03T14:27:52Z | Vehicle number pattern | HIGH |
| 89 | P4109-16886-18-mw0s8 | null | 76 | 2026-11-03T14:28:02Z | Vehicle number pattern | HIGH |

**Confirmed test vehicles: 26** (IDs 22, 23, 26, 27, 28, 30, 31, 33, 34, 35, 38, 39, 41, 42, 51, 56, 59, 60, 63, 64, 66, 68, 69, 71, 72, 73, 75, 77, 80, 81, 82, 83, 85, 86, 87, 89)

#### Vehicle Owners (23 records)

| ID | Name | Mobile | Created | Evidence | Confidence |
|----|------|--------|---------|----------|------------|
| 24 | REV Owner 16678-mw0s6jgg | 9999999999 | 2026-11-03T14:26:19Z | Name pattern | HIGH |
| 38 | P4 101-16886-1-mw0s73h7 | 9716886010 | 2026-11-03T14:26:45Z | Name pattern | HIGH |
| 43 | P4 102-16886-3-mw0s7iwy | 9716886010 | 2026-11-03T14:27:05Z | Name pattern | HIGH |
| 46 | P7 Owner INV1 | 9710297n8i | 2026-11-03T14:27:10Z | Name pattern | HIGH |
| 47 | P7 Owner INV2 | 9710337pzz | 2026-11-03T14:27:14Z | Name pattern | HIGH |
| 50 | P7 Owner PAY1 | 9710377rir | 2026-11-03T14:27:16Z | Name pattern | HIGH |
| 51 | P4 103-16886-5-mw0s7tts | 9716886010 | 2026-11-03T14:27:19Z | Name pattern | HIGH |
| 54 | P7 Owner PAY2 | 971041wmk- | 2026-11-03T14:27:22Z | Name pattern | HIGH |
| 55 | P4 104-16886-7-mw0s7y42 | 9716886010 | 2026-11-03T14:27:24Z | Name pattern | HIGH |
| 56 | P7 Owner PAY3 | 971045ywh- | 2026-11-03T14:27:25Z | Name pattern | HIGH |
| 58 | P4 105-16886-9-mw0s80ry | 9716886010 | 2026-11-03T14:27:28Z | Name pattern | HIGH |
| 59 | P7 Owner IDEM1 | 971056123- | 2026-11-03T14:27:28Z | Name pattern | HIGH |
| 60 | P4 106-16886-11-mw0s82bs | 9716886010 | 2026-11-03T14:27:30Z | Name pattern | HIGH |
| 63 | P7 Owner IDEM2 | 9710605k9- | 2026-11-03T14:27:34Z | Name pattern | HIGH |
| 64 | P7 Owner IDEM3 | 9710646w1- | 2026-11-03T14:27:36Z | Name pattern | HIGH |
| 67 | P4 107-16886-13-mw0s88yz | 9716886010 | 2026-11-03T14:27:38Z | Name pattern | HIGH |
| 68 | P7 Owner SEP1 | 9710619xx- | 2026-11-03T14:27:40Z | Name pattern | HIGH |
| 69 | P7 Owner SEP2 | 971065bny- | 2026-11-03T14:27:42Z | Name pattern | HIGH |
| 70 | P7 Owner SEP3 | 971069e6l- | 2026-11-03T14:27:45Z | Name pattern | HIGH |
| 72 | P7 Owner SEP4 | 971073gtw- | 2026-11-03T14:27:49Z | Name pattern | HIGH |
| 73 | P7 Owner TS1 | 971070ixe- | 2026-11-03T14:27:51Z | Name pattern | HIGH |
| 74 | P4 108-16886-15-mw0s8j32 | 9716886010 | 2026-11-03T14:27:52Z | Name pattern | HIGH |
| 76 | P4 109-16886-17-mw0s8r6r | 9716886010 | 2026-11-03T14:28:02Z | Name pattern | HIGH |
| 77 | P7 Owner SEC1 | 971081t1z- | 2026-11-03T14:28:05Z | Name pattern | HIGH |

**Confirmed test vehicle owners: 23** (IDs 24, 38, 43, 46, 47, 50, 51, 54, 55, 56, 58, 59, 60, 63, 64, 67, 68, 69, 70, 72, 73, 74, 76, 77)

---

## 4. LIKELY_TEST — Moderate confidence, requires review

| Table | ID | Name | Evidence | Confidence |
|-------|----|------|----------|------------|
| drivers | 13 | sunny kumar | Mobile 9570667200 matches enquiry ID 16 | MEDIUM |
| drivers | 12 | naveen singh | Mobile 9709907419 matches booking 32 driver_name_snapshot | MEDIUM |
| bookings | 26 | testing | goods_description="testing", status=completed | MEDIUM |
| bookings | 27 | TESTING | goods_description="TESTING", status=completed | MEDIUM |
| bookings | 28 | testing | goods_description="testing", status=completed | MEDIUM |
| bookings | 31 | testing | goods_description="testing", status=cancelled | MEDIUM |
| bookings | 32 | testing | goods_description="testing", driver_name_snapshot="naveen singh" | MEDIUM |
| bookings | 39 | testing | goods_description="testing", status=pending | MEDIUM |
| bookings | 40 | Test Goods | goods_description="Test Goods", pickup="Test Pickup Location" | MEDIUM |
| bookings | 45 | REV-BK-16678-mw0s6jgg | booking_reference pattern | MEDIUM |
| bookings | 49 | T-RES-B-179371599015563 | booking_reference pattern | MEDIUM |
| bookings | 53 | P7-BK-10297n8i-1-10307n8i-2 | booking_reference pattern | MEDIUM |
| bookings | 54 | P7-BK-10337pzz-5-10347pzz-6 | booking_reference pattern | MEDIUM |
| bookings | 57 | PH7-mw0s7v7o-BK | booking_reference pattern | MEDIUM |
| bookings | 33, 34, 35 | Electronics goods | Duplicate pickup/drop (Pandharpur → Begusarai), same specs | MEDIUM |

---

## 5. GENUINE_BUSINESS — Preserve

| Table | IDs | Reason |
|-------|-----|--------|
| enquiries | 1-7, 9-12, 14-26 | Genuine customer enquiries, varied names/mobiles/routes |
| bookings | 29, 30, 37 | Genuine: "Paper Roll", "Household", "General" goods |
| bookings | 42, 43 | Genuine: "Household" goods, legitimate routes |
| drivers | 2, 4, 11, 12, 13 | Genuine drivers (some names overlap with test patterns but are distinct people) |
| transport_vehicles | 2, 11, 16 | Genuine vehicles (BR09GA4589, BR09AK0008, BR09GB5934) |
| vehicle_owners | 1, 10, 12 | Genuine owners (ABC Transport, Vehicle Owner A, bihar transport) |
| partners | 5, 6, 7, 8 | Genuine partners |

---

## 6. UNKNOWN_REQUIRES_REVIEW

| Table | ID | Name | Reason |
|-------|----|------|--------|
| drivers | 13 | sunny kumar — mobile matches enquiry ID 16 but driver name doesn't match customer name |
| drivers | 12 | naveen singh — mobile matches booking 32 driver_name_snapshot but could be genuine driver |

---

## 7. Protected Records (Do Not Delete)

| Table | IDs | Protection Reason |
|-------|-----|------------------|
| financial_transactions | all 37 | Financial ledger — must be preserved |
| trip_financials | all 20 | Financial records — must be preserved |
| driver_transactions | all 38 | Driver payment history — must be preserved |
| trip_settlements | all 10 | Settlement records — must be preserved |
| invoices | all 3 | Billing records — must be preserved |
| audit_logs | all 124 | Audit trail — must be preserved |
| driver_timeline | all 58 | Driver audit history — must be preserved |
| enquiry_events | all 12,311 | Enquiry event history — must be preserved |
| bookings | 29, 30, 37, 42, 43 | Genuine bookings with potential financial links |
| trips | all with bookings | Trips linked to genuine bookings |
| deliveries | all 14 | Delivery records linked to bookings |

---

## 8. Dependency Analysis — Critical Blockers for Deletion

### Bookings → Trips → Driver Advances → Financial Transactions
- If booking 26 (test) is deleted, any trips referencing it via `booking_id` have `ON DELETE SET NULL` on `trips.booking_id`
- `trip_advances` has `ON DELETE CASCADE` on both `trip_id` and `booking_id`
- `financial_transactions` has `ON DELETE CASCADE` on `trip_id` and `booking_id`

### Bookings → Deliveries
- `deliveries.booking_id` → `bookings(booking_id)` ON DELETE CASCADE

### Bookings → Invoices
- `invoices.booking_id` → `bookings(booking_id)` ON DELETE CASCADE

### Drivers → Driver Transactions / Timeline / Assignments
- `driver_transactions.driver_id` → `drivers(driver_id)` ON DELETE CASCADE
- `driver_timeline.driver_id` → `drivers(driver_id)` ON DELETE CASCADE
- `driver_assignments.driver_id` → `drivers(driver_id)` ON DELETE CASCADE

### Vehicles → Trips → Vehicle Hires
- `transport_vehicles.vehicle_id` → `trips(vehicle_id)` ON DELETE RESTRICT (cannot delete if trips exist)
- `vehicle_hires.vehicle_id` → `transport_vehicles(vehicle_id)` ON DELETE RESTRICT

### Vehicle Owners → Vehicles
- `vehicle_owners.owner_id` → `transport_vehicles(owner_id)` ON DELETE SET NULL

**Important:** Deleting a driver that has associated trips requires the trips to be deleted first (ON DELETE RESTRICT). Deleting a vehicle owner that has associated vehicles sets vehicle.owner_id to NULL.

---

## 9. Proposed Cleanup Actions (Pending Approval)

### Phase 1 — Delete confirmed test bookings (after verifying no financial links)
- Booking IDs: 26, 27, 28, 31, 32, 39, 40, 45, 49, 53, 54, 57
- Pre-check: Verify no invoices, deliveries, financial_transactions reference these

### Phase 2 — Delete confirmed test enquiries
- Enquiry IDs: 8, 13, 27-54
- Pre-check: Verify no bookings reference these enquiry_ids

### Phase 3 — Delete confirmed test drivers (after trips resolved)
- Driver IDs: 10, 30, 31, 35, 36, 38, 41, 51, 56, 57, 60, 61, 64, 65, 68, 69, 70, 72, 73, 74, 76, 78, 81, 82, 83, 84, 86, 87, 88, 89, 91
- Pre-check: Verify no trips reference these driver_ids

### Phase 4 — Delete confirmed test vehicles (after trips resolved)
- Vehicle IDs: 22, 23, 26, 27, 28, 30, 31, 33, 34, 35, 38, 39, 41, 42, 51, 56, 59, 60, 63, 64, 66, 68, 69, 71, 72, 73, 75, 77, 80, 81, 82, 83, 85, 86, 87, 89
- Pre-check: Verify no trips reference these vehicle_ids

### Phase 5 — Delete confirmed test vehicle owners (after vehicles resolved)
- Owner IDs: 24, 38, 43, 46, 47, 50, 51, 54, 55, 56, 58, 59, 60, 63, 64, 67, 68, 69, 70, 72, 73, 74, 76, 77
- Pre-check: Verify no transport_vehicles reference these owner_ids

---

## 10. Expected Before/After Counts (if all confirmed test records approved)

| Table | Before | After (estimated) |
|-------|--------|-------------------|
| enquiries | 54 | 28 |
| bookings | 20 | 8 |
| trips | 33 | ~20-25 |
| drivers | 36 | 5 |
| transport_vehicles | 39 | ~3-5 |
| vehicle_owners | 27 | 4 |

**Estimated records to delete: ~130 out of 12,628 total (~1%)**

---

## 11. Data Preservation Risks

1. **Cascade deletes:** Deleting a booking with ON DELETE CASCADE on deliveries/invoices/financial_transactions could remove genuine financial records if test bookings are linked to them
2. **RESTRICT constraints:** Cannot delete a vehicle that has associated trips; cannot delete a driver with associated trips
3. **Orphan records:** Deleting a vehicle owner sets vehicle.owner_id to NULL, creating orphaned vehicles
4. **Enquiry-booking linkage:** Bookings may reference enquiry_ids; deleting an enquiry referenced by a genuine booking could cause data inconsistency

---

## 12. Approval Required

**STOP.** This is a dry-run report only. No database write operations have been performed.

**Required from you:**
1. Review the classified records above
2. Approve specific record IDs for deletion (record-by-record approval)
3. Confirm which tables/columns to use for soft-delete vs hard-delete
4. Confirm the deletion order respecting FK dependencies

**Do not reply with general authorization.** Provide exact record IDs you approve for cleanup.

---

## CSV Review File

A CSV file listing all candidate records with classification, evidence, and confidence is available upon request. The data above represents the complete inventory from this audit session.
