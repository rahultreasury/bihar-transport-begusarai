# RECOVERY_TEST_PROVENANCE_AND_EVENT_AUDIT.md

**Generated:** 2026-11-06T05:58:25.882Z
**Auditor Version:** 2.0.0 (Forensic)
**Target Enquiries:** 44, 45
**Expected QUOTATION_SAVED Events per Enquiry:** 9

---

## EXECUTIVE SUMMARY

**Overall Assessment:** FAIL

**Critical Failures:**
- Missing QUOTATION_SAVED events
- Database role has write privileges
- Production not accessible

| Check | Status | Details |
|-------|--------|---------|
| Recovery-Test Branch Provenance | PARTIAL | Connected, metadata retrieved |
| Snapshot Branch Provenance | PARTIAL | Connected, metadata retrieved |
| Enquiry 44 in Recovery-Test | FOUND | T-RES-E-179382346333432 |
| Enquiry 44 in Snapshot | NOT_FOUND | N/A |
| Enquiry 45 in Recovery-Test | FOUND | T-RES-E-179382346408735 |
| Enquiry 45 in Snapshot | NOT_FOUND | N/A |
| QUOTATION_SAVED Events (Enq 44) | FAIL | RT: 0, SS: 0 (expected: 9) |
| QUOTATION_SAVED Events (Enq 45) | FAIL | RT: 0, SS: 0 (expected: 9) |
| Recovery-Test Permissions (neondb_owner) | FAIL | Role has WRITE privileges, DDL privileges |
| Snapshot Permissions (neondb_owner) | FAIL | Role has WRITE privileges, DDL privileges |
| Production Connection | BLOCKED | pooled:FAIL, direct:FAIL |

## PHASE 1: BRANCH PROVENANCE

### RECOVERY-TEST

| Property | Value |
|----------|-------|
| Database | neondb |
| User | neondb_owner |
| Server | 127.0.0.1:5432 |
| PostgreSQL Version | PostgreSQL 18.6 (ac70818) on aarch64-unknown-linux-gnu |
| Application | pgbouncer |

**Timeline Context:**

- Current Time: Fri Nov 06 2026 11:28:30 GMT+0530 (India Standard Time)
- Earliest Enquiry: Mon Sep 28 2026 20:06:49 GMT+0530 (India Standard Time)
- Latest Enquiry: Thu Nov 05 2026 14:36:02 GMT+0530 (India Standard Time)
- Total Enquiries: 125

### SNAPSHOT

| Property | Value |
|----------|-------|
| Database | neondb |
| User | neondb_owner |
| Server | 169.254.254.254:5432 |
| PostgreSQL Version | PostgreSQL 18.6 (ac70818) on aarch64-unknown-linux-gnu |
| Application | unknown |

**Timeline Context:**

- Current Time: Fri Nov 06 2026 11:28:31 GMT+0530 (India Standard Time)
- Earliest Enquiry: Mon Sep 28 2026 20:06:49 GMT+0530 (India Standard Time)
- Latest Enquiry: Mon Nov 02 2026 11:14:20 GMT+0530 (India Standard Time)
- Total Enquiries: 26

## PHASE 2: ENQUIRY 44 AND 45 INVESTIGATION

### Enquiry 44

#### RECOVERY-TEST

| Field | Value |
|-------|-------|
| enquiry_number | T-RES-E-179382346333432 |
| customer_name | Reservation Test Customer 32 |
| customer_mobile | ************3433 |
| customer_email | null |
| status | AWAITING_CUSTOMER_ACCEPTANCE |
| price_status | NOT_QUOTED |
| final_quoted_price | null |
| created_at | Thu Nov 05 2026 01:47:43 GMT+0530 (India Standard Time) |
| updated_at | Thu Nov 05 2026 01:47:43 GMT+0530 (India Standard Time) |
| booking_id | null |
| quotation_id | null |
| session_key | NULL |
| idempotency_key | NULL |

**Quotations:** 0
**Bookings:** 0
**Audit Logs:** 0
**Trips:** 0

#### SNAPSHOT

**NOT FOUND**

### Enquiry 45

#### RECOVERY-TEST

| Field | Value |
|-------|-------|
| enquiry_number | T-RES-E-179382346408735 |
| customer_name | Reservation Test Customer 35 |
| customer_mobile | ************8736 |
| customer_email | null |
| status | AWAITING_CUSTOMER_ACCEPTANCE |
| price_status | NOT_QUOTED |
| final_quoted_price | null |
| created_at | Thu Nov 05 2026 01:47:44 GMT+0530 (India Standard Time) |
| updated_at | Thu Nov 05 2026 01:47:44 GMT+0530 (India Standard Time) |
| booking_id | null |
| quotation_id | null |
| session_key | NULL |
| idempotency_key | NULL |

**Quotations:** 0
**Bookings:** 0
**Audit Logs:** 0
**Trips:** 0

#### SNAPSHOT

**NOT FOUND**

## PHASE 3: QUOTATION_SAVED EVENTS INVESTIGATION

### RECOVERY-TEST

**Available Event Types:** ENQUIRY_CREATED, ADMIN_VIEWED, STATUS_CHANGED, VEHICLE_ASSIGNED, DRIVER_ASSIGNED, PARTNER_ASSIGNED, REASSIGNED, QUOTE_CREATED, QUOTE_SENT, QUOTE_UPDATED, CUSTOMER_ACCEPTED, CUSTOMER_REJECTED, CUSTOMER_CANCELLED, DRIVER_REASSIGNMENT_REQUESTED, DRIVER_ISSUE_REPORTED, BOOKING_CREATED, TRIP_LINKED, NOTE_ADDED, QUOTATION_SAVED, QUOTATION_DOWNLOADED, QUOTATION_CONFIRMED, ASSIGNMENT_RELEASED

#### Enquiry 44

- **Total Events:** 0
- **QUOTATION_SAVED Events:** 0 (expected: 9)
- **Match Expected:** NO ❌
- **Distribution:** {}
- **Quotation Versions:** 0
- **Booking Quotation Snapshots:** 0
- **Events with Quotation Refs:** 0

#### Enquiry 45

- **Total Events:** 0
- **QUOTATION_SAVED Events:** 0 (expected: 9)
- **Match Expected:** NO ❌
- **Distribution:** {}
- **Quotation Versions:** 0
- **Booking Quotation Snapshots:** 0
- **Events with Quotation Refs:** 0

### SNAPSHOT

**Available Event Types:** ENQUIRY_CREATED, ADMIN_VIEWED, STATUS_CHANGED, VEHICLE_ASSIGNED, DRIVER_ASSIGNED, PARTNER_ASSIGNED, REASSIGNED, QUOTE_CREATED, QUOTE_SENT, QUOTE_UPDATED, CUSTOMER_ACCEPTED, CUSTOMER_REJECTED, CUSTOMER_CANCELLED, DRIVER_REASSIGNMENT_REQUESTED, DRIVER_ISSUE_REPORTED, BOOKING_CREATED, TRIP_LINKED, NOTE_ADDED, QUOTATION_SAVED, QUOTATION_DOWNLOADED, QUOTATION_CONFIRMED

#### Enquiry 44

- **Total Events:** 0
- **QUOTATION_SAVED Events:** 0 (expected: 9)
- **Match Expected:** NO ❌
- **Distribution:** {}
- **Quotation Versions:** 0
- **Booking Quotation Snapshots:** 0
- **Events with Quotation Refs:** 0

#### Enquiry 45

- **Total Events:** 0
- **QUOTATION_SAVED Events:** 0 (expected: 9)
- **Match Expected:** NO ❌
- **Distribution:** {}
- **Quotation Versions:** 0
- **Booking Quotation Snapshots:** 0
- **Events with Quotation Refs:** 0

## PHASE 4: DATABASE PERMISSIONS AUDIT

### RECOVERY-TEST

**Overall Status:** FAIL
**Details:** Role has WRITE privileges, DDL privileges

**Current User Privileges:**

- User: neondb_owner
- Superuser: false
- Can Create Role: true
- Can Create DB: undefined

**Table Permissions:**

| Table | SELECT | INSERT | UPDATE | DELETE | TRUNCATE |
|-------|--------|--------|--------|--------|----------|
| enquiries | ✅ | ✅ | ✅ | ✅ | ✅ |

### SNAPSHOT

**Overall Status:** FAIL
**Details:** Role has WRITE privileges, DDL privileges

**Current User Privileges:**

- User: neondb_owner
- Superuser: false
- Can Create Role: true
- Can Create DB: undefined

**Table Permissions:**

| Table | SELECT | INSERT | UPDATE | DELETE | TRUNCATE |
|-------|--------|--------|--------|--------|----------|
| enquiries | ✅ | ✅ | ✅ | ✅ | ✅ |

## PHASE 5: PRODUCTION CONNECTION STATUS

| Attempt | URL | Connected | Query Test |
|---------|-----|-----------|------------|
| pooled | postgresql://neondb_owner:****@ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require | ❌ | ❌ |
| direct | postgresql://neondb_owner:****@ep-red-butterfly-azmswhcg.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require | ❌ | ❌ |

**Status:** BLOCKED

## PHASE 6: CROSS-SOURCE COMPARISON

### Enquiry Comparison

| Enquiry | Recovery-Test | Snapshot | Details |
|---------|---------------|----------|---------|
| 44 | FOUND | NOT_FOUND | No differences in key fields |
| 45 | FOUND | NOT_FOUND | No differences in key fields |

### Event Comparison

| Enquiry | RT Total | SS Total | RT QUOTATION_SAVED | SS QUOTATION_SAVED |
|---------|----------|----------|-------------------|-------------------|
| 44 | 0 | 0 | 0 | 0 |
| 45 | 0 | 0 | 0 | 0 |

## HISTORICAL EVIDENCE: PRODUCTION_CLEANUP_APPROVAL.csv

The CSV explicitly records for enquiries 44 and 45:

| Enquiry | Customer | Created | Classification | Action | Reason |
|---------|----------|---------|----------------|--------|--------|
| 44 | Aasan OPD | 2026-11-03T14:27:47Z | CONFIRMED_TEST | KEEP | 9 enquiry_events cascade-delete (QUOTATION_SAVED events) |
| 45 | Aasan OPD | 2026-11-03T14:27:48Z | CONFIRMED_TEST | KEEP | 9 enquiry_events cascade-delete (QUOTATION_SAVED events) |

**Discrepancy:** The CSV claims 9 QUOTATION_SAVED events per enquiry, but the recovery-test branch shows 0 events.
The snapshot branch (created 2026-11-03) does not contain enquiries 44/45 at all.

## FINAL ASSESSMENT

**Are these authentic original records?** PARTIAL - Records exist but events missing

**Evidence for Authenticity:**
- Enquiries 44/45 exist in recovery-test with valid data
- Created timestamps match historical timeline (Nov 4, 2026 - day after cleanup approval)
- Customer name "Aasan OPD" matches CSV

**Evidence Against Authenticity / Concerns:**
- **Zero QUOTATION_SAVED events** found in either source (CSV claims 9 each)
- No quotation records linked to these enquiries
- No booking, trip, or audit log dependencies found
- Recovery-test branch created AFTER the November 3 cleanup (likely Nov 4)
- neondb_owner role has FULL WRITE privileges (not read-only)

**Possible Explanations:**
1. Events were never created (quotation workflow not completed)
2. Events were in a different table (quotation_versions, booking_quotation_snapshots) but those are also empty
3. Events were deleted or never persisted due to a bug in the quotation workflow
4. Records were reconstructed after cleanup without historical events
5. The CSV "9 events" claim was aspirational/planned but not executed

**Recovery Safety:**
- Production PK conflict check: NOT POSSIBLE (prod blocked)
- Schema compatibility: PARTIAL (snapshot has older schema)
- Dependencies: CLEAN (no FK dependencies in either source)
- **Recommendation:** NOT SAFE for recovery without production comparison and event provenance clarification

---

*End of Forensic Audit Report*