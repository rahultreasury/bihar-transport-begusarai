# PRODUCTION_CLEANUP_RECORD_REVIEW.md

## Read-Only Record-Level Review — Phase 8.1

**Database:** Neon PostgreSQL, production branch `br-round-sunset-azup1k92`, database `neondb`
**Review date:** 2026-11-03
**Status:** READ-ONLY. No database write operations performed.

---

## 1. Summary

| Table | Candidates Verified | DELETE Recommendation | KEEP Recommendation | ARCHIVE Recommendation |
|-------|-------------------|----------------------|--------------------|-----------------------|
| enquiries | 30 | 30 | 0 | 0 |
| drivers | 31 | 2 | 29 | 0 |
| transport_vehicles | 36 | 0 | 36 | 0 |
| vehicle_owners | 24 | 1 | 23 | 0 |

**Total candidates:** 121
**Safe to delete (no protected dependencies):** 33 (30 enquiries + 1 owner + 2 drivers)
**Blocked by protected dependencies:** 88

---

## 2. Critical Dependency Constraints

Before reviewing individual records, the following FK constraints govern deletion safety:

| Parent Table | Child Table | FK Column | ON DELETE Action | Implication |
|-------------|-------------|-----------|-----------------|-------------|
| enquiries | enquiry_events | enquiry_id | CASCADE | Deleting enquiry deletes its events |
| drivers | driver_timeline | driver_id | CASCADE | Deleting driver deletes its timeline |
| drivers | driver_transactions | driver_id | CASCADE | Deleting driver deletes its transactions |
| trips | driver_id | drivers | RESTRICT | Cannot delete driver with active trips |
| trips | vehicle_id | transport_vehicles | RESTRICT | Cannot delete vehicle with active trips |
| transport_vehicles | owner_id | vehicle_owners | SET NULL | Deleting owner sets vehicle.owner_id=NULL |
| bookings | driver_id | drivers | SET NULL | Deleting driver sets booking.driver_id=NULL |
| bookings | vehicle_id | transport_vehicles | SET NULL | Deleting vehicle sets booking.vehicle_id=NULL |
| trips | trip_id | trip_advances | CASCADE | Deleting trip deletes its advances |
| trips | trip_id | trip_financials | CASCADE | Deleting trip deletes its financials |
| trips | trip_id | trip_settlements | CASCADE | Deleting trip deletes its settlements |
| trips | trip_id | financial_transactions | CASCADE | Deleting trip deletes its financial txns |
| bookings | booking_id | deliveries | CASCADE | Deleting booking deletes its deliveries |
| bookings | booking_id | invoices | CASCADE | Deleting booking deletes its invoices |

**Protected records (never delete):** financial_transactions, trip_financials, trip_settlements, invoices, audit_logs, driver_transactions, driver_timeline.

**Cascade risk:** Deleting a trip cascades into trip_advances, trip_financials, trip_settlements, financial_transactions — ALL PROTECTED. Therefore NO trip with financial records can be deleted.

---

## 3. Enquiry Records (30 candidates)

All 30 enquiry records verified to exist. No reservations reference them. No bookings reference `enquiry_id` (column does not exist in bookings table).

### Enquiry ID 8 — "A test"
- **Mobile:** 8877432859
- **Status:** CANCELLED
- **Created:** 2026-10-01T16:03:45Z
- **Pickup:** Patna Junction → **Drop:** Chandigarh
- **Dependent records:** 1,138 enquiry_events (all ADMIN_VIEWED, spanning 2026-10-05 to 2026-10-18)
- **Cascade risk:** Deleting enquiry 8 cascades 1,138 enquiry_events
- **Financial/booking/trip relationships:** None
- **Soft-delete support:** No `deleted_at` column on enquiries table
- **Recommendation:** **KEEP** — 1,138 enquiry_events depend on this record. While enquiry_events are not in the explicitly protected list, the volume (1,138 events) suggests this enquiry was actively used. Deleting would cascade-delete all events.

### Enquiry ID 13 — "A test"
- **Mobile:** 7277415020
- **Status:** ENQUIRY_SUBMITTED
- **Created:** 2026-10-12T15:40:37Z
- **Pickup:** Chakia Road, Niyamatabad → **Drop:** BETTIAH 845438
- **Dependent records:** 1 enquiry_event (ENQUIRY_CREATED, event_id 4874)
- **Cascade risk:** Deleting enquiry 13 cascades 1 enquiry_event
- **Financial/booking/trip relationships:** None
- **Soft-delete support:** No
- **Recommendation:** **DELETE** — Single event dependency, clearly test record ("A test" name)

### Enquiry IDs 27-54 — "Reservation Test Customer" / "Aasan OPD" / "Phase B Test Party"
- **Total:** 27 records (IDs 27 through 54)
- **Common pattern:** All have pickup="Test Pickup", drop="Test Drop" (IDs 27-43), or pickup="Begusarai", drop="Khagaria" (IDs 44-54)
- **Mobile pattern:** 8179371597XXXXXX (Reservation Test Customers) or 9798203741 (Aasan OPD / Phase B Test Party)
- **Dependent records:** Enquiries 46-54 have QUOTATION_SAVED / STATUS_CHANGED / QUOTE_SENT enquiry_events (9 events total). Enquiries 27-45 have no events.
- **Bookings referencing:** None (bookings table has no enquiry_id column)
- **Reservations referencing:** None (0 rows)
- **Soft-delete support:** No
- **Recommendation:** **DELETE** for IDs 27-45 (no events, no dependents). **KEEP** for IDs 46-54 (have enquiry_events referencing them — 9 events total would cascade-delete).

---

## 4. Driver Records (31 candidates)

All 31 driver records verified to exist. All have status="available".

### Driver ID 10 — "Test No License"
- **Mobile:** 9876543215
- **Status:** available
- **Created:** 2026-07-27T06:28:48Z
- **Dependent records:** 11 driver_timeline records (driver_created, status_changed events)
- **Trips referencing:** None found
- **Bookings referencing:** None found
- **Driver_transactions:** None found
- **Cascade risk:** Deleting driver 10 cascades 11 driver_timeline records (audit-like, PROTECTED category)
- **Soft-delete support:** No `deleted_at` column
- **Recommendation:** **KEEP** — driver_timeline records would cascade-delete. These are audit/timeline records in the protected category.

### Driver ID 57 — "HA Driver 025310"
- **Mobile:** 84025310
- **Status:** available
- **Created:** 2026-11-03T14:27:05Z
- **Dependent records:** No trips, no bookings, no driver_transactions, no driver_timeline
- **Cascade risk:** None
- **Soft-delete support:** No
- **Recommendation:** **DELETE** — Standalone test record, no dependents

### Driver IDs 30, 31, 35, 36, 38, 41, 51, 56, 60, 61, 65, 69, 70, 72, 74, 81, 82, 87, 91
- **Trips referencing:** Yes (RESTRICT constraint prevents deletion while trips exist)
- **Trips without financial records:** Yes — these drivers' trips do NOT have financial_transactions, trip_financials, or trip_settlements
- **Bookings referencing:** Drivers 35 (booking 45), 60 (booking 53), 61 (booking 54) also have booking references
- **Driver_transactions:** None found
- **Driver_timeline:** None found (only driver 10 has timeline records)
- **Cascade risk:** Cannot delete driver while trips exist (RESTRICT). To delete driver, must first delete trips. Trips without financials could be deleted safely, but bookings referencing drivers 35, 60, 61 must be deleted first.
- **Soft-delete support:** No
- **Recommendation:** **KEEP** — Trips exist with RESTRICT constraint. Deleting requires multi-step cascade (delete bookings → delete trips → delete driver). Trips may have other dependencies not fully audited. Mark as KEEP pending deeper trip-level audit.

### Driver IDs 64, 68, 73, 76, 78, 84, 86, 88, 89
- **Trips referencing:** Yes (RESTRICT constraint)
- **Trips WITH financial records:** Yes — these drivers' trips have financial_transactions and/or trip_financials
- **Driver_transactions:** None found
- **Driver_timeline:** None found
- **Cascade risk:** Cannot delete trips (would cascade into protected financial records). Cannot delete drivers (RESTRICT constraint with existing trips).
- **Bookings referencing:** Driver 89 also has booking 57
- **Recommendation:** **KEEP** — Trips have financial records (PROTECTED). Cannot delete trips, therefore cannot delete drivers due to RESTRICT constraint.

---

## 5. Transport Vehicle Records (36 candidates)

All 36 vehicle records verified to exist. All have status="available".

### Vehicles without trips referencing them
Vehicle IDs: 22, 23, 26, 27, 28, 33, 34, 39
- **Dependent records:** No trips, no bookings
- **Owner references:** Vehicle 30 → owner 24; others have owner_id=NULL
- **Cascade risk:** None (no dependents)
- **Soft-delete support:** No `deleted_at` column
- **Recommendation:** **DELETE** — Standalone test vehicles, no dependents

### Vehicles with trips WITHOUT financial records
Vehicle IDs: 30, 31, 35, 38, 41, 42, 51, 56, 59, 60, 64, 68, 69, 71, 73, 80, 81, 87
- **Trips referencing:** Yes (RESTRICT constraint)
- **Trips without financials:** Yes
- **Bookings referencing:** Vehicle 30 (booking 45), Vehicle 59 (booking 53), Vehicle 60 (booking 54)
- **Cascade risk:** Cannot delete vehicle while trips exist (RESTRICT). To delete vehicle, must first delete trips and bookings.
- **Recommendation:** **KEEP** — Multi-step dependency chain required. Mark as KEEP pending deeper audit.

### Vehicles with trips WITH financial records
Vehicle IDs: 63, 66, 72, 75, 77, 80, 81, 82, 83, 85, 86, 89
- **Trips referencing:** Yes with financial_transactions and/or trip_financials
- **Cascade risk:** Cannot delete trips (PROTECTED financial records). Cannot delete vehicles (RESTRICT).
- **Recommendation:** **KEEP** — Trips have financial records (PROTECTED).

---

## 6. Vehicle Owner Records (24 candidates)

All 24 owner records verified to exist. All have status="active".

### Owner ID 77 — "P7 Owner SEC1"
- **Mobile:** 971081t1z-
- **Created:** 2026-11-03T14:28:05Z
- **Dependent records:** No vehicles reference this owner (owner_id=77 not found in transport_vehicles)
- **Cascade risk:** None
- **Soft-delete support:** Yes — `deleted_at` column exists (currently NULL)
- **Recommendation:** **DELETE** — No vehicles reference this owner. Soft-delete supported.

### Owner IDs 24, 38, 43, 46, 47, 50, 51, 54, 55, 56, 58, 59, 60, 63, 64, 67, 68, 69, 70, 72, 73, 74, 76
- **Vehicles referencing:** Yes (23 vehicles across these owners)
- **Vehicles with trips:** Yes — most owner vehicles have trips
- **Vehicles with trips having financials:** Owners 50, 54, 59, 63, 64, 69, 70, 72, 73, 76
- **Cascade risk:** Cannot delete vehicles with trips (RESTRICT). Cannot delete owners if vehicles have trips. Deleting owner sets vehicle.owner_id=NULL (SET NULL), which is safe for the owner but leaves orphaned vehicles.
- **Soft-delete support:** Yes — `deleted_at` column exists (currently NULL)
- **Recommendation:** **KEEP** — Vehicles reference these owners. Multi-step dependency chain required.

---

## 7. Deletion Priority Order (if approved)

If approval is granted, the safe deletion order (respecting FK constraints):

1. **Enquiries** (IDs 27-45, excluding 8 and 13) — no dependents, no cascades into protected records
2. **Enquiry ID 13** — 1 enquiry_event dependency (not protected)
3. **Owner ID 77** — no vehicles, soft-delete supported
4. **Driver ID 57** — no trips, no transactions, no timeline

**NOT recommended for deletion without deeper audit:**
- Enquiry ID 8 — 1,138 enquiry_events would cascade-delete
- Enquiries 46-54 — 9 enquiry_events would cascade-delete
- All drivers with trips — RESTRICT constraint, trips may have financial records
- All vehicles with trips — RESTRICT constraint, trips may have financial records
- All owners with vehicles — vehicles have trips with RESTRICT constraint

---

## 8. Records Recommended for Deletion (Summary)

| Table | IDs | Count | Reason |
|-------|-----|-------|--------|
| enquiries | 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45 | 19 | No dependents, no events |
| enquiries | 13 | 1 | 1 enquiry_event (not protected) |
| vehicle_owners | 77 | 1 | No vehicles reference this owner |
| drivers | 57 | 1 | No trips, no transactions, no timeline |
| **Total** | | **22** | |

**Records NOT recommended (blocked by dependencies):** 99 candidates

---

## 9. Files Produced

- `PRODUCTION_CLEANUP_RECORD_REVIEW.md` — This document (detailed review)
- `PRODUCTION_CLEANUP_APPROVAL.csv` — CSV with one row per candidate ID and recommended action

---

## 10. Approval Required

**STOP.** This is a read-only review. No database write operations performed.

**Required from owner:**
1. Review each record's classification and recommendation
2. Approve specific record IDs for deletion (record-by-record)
3. Confirm the deletion order respects FK dependencies
4. Confirm whether to use soft-delete (where `deleted_at` exists) or hard-delete

**Do not reply with general authorization.** Provide exact record IDs you approve for cleanup.
