# BIHAR_TRANSPORT_RECOVERY_AUDIT.md

**Generated:** 2026-11-06T05:50:34.785Z
**Auditor Version:** 1.0.0
**Target Enquiries:** 44, 45
**Expected QUOTATION_SAVED Events per Enquiry:** 9

---

## 1. SOURCE INVENTORY

| Source | Status | Hostname | Database | User | Connection |
|--------|--------|----------|----------|------|------------|
| bihar-transport-recovery-test | PASS | ep-aged-truth-azbahrn5-pooler.c-3.ap-southeast-1.aws.neon.tech | neondb | neondb_owner | ✅ |
| pre-finance-recovery-2026-11-03 | PASS | ep-proud-wind-azgyggve.c-3.ap-southeast-1.aws.neon.tech | neondb | neondb_owner | ✅ |
| production | BLOCKED | N/A | N/A | N/A | ❌ |

## 2. NEON BRANCH INVENTORY

**API Configured:** No (NEON_API_KEY and/or NEON_PROJECT_ID not configured)

## 3. CONNECTION VERIFICATION

### bihar-transport-recovery-test

- **Hostname Validation:** ✅ PASS
- **Database:** neondb
- **User:** neondb_owner
- **Server:** 127.0.0.1:5432
- **PostgreSQL:** PostgreSQL 18.6 (ac70818) on aarch64-unknown-linux-gnu
- **Pooled:** Yes
- **Overall Status:** PASS

### pre-finance-recovery-2026-11-03

- **Hostname Validation:** ✅ PASS
- **Database:** neondb
- **User:** neondb_owner
- **Server:** 169.254.254.254:5432
- **PostgreSQL:** PostgreSQL 18.6 (ac70818) on aarch64-unknown-linux-gnu
- **Pooled:** No
- **Overall Status:** PASS

### production

- **Hostname Validation:** ❌ FAIL
  - Reason: Missing env vars: AUDIT_DATABASE_URL
- **Overall Status:** BLOCKED

## 4. SCHEMA COMPARISON

**Overall Compatible:** ✅ YES

### Differences Found

- **MISSING_TABLE** (HIGH): Table `accounting_accounts`
  - Present in: RECOVERY_TEST
  - Missing in: SNAPSHOT
- **COLUMN_MISMATCH** (HIGH): Table `bookings`
  - Between: RECOVERY_TEST ↔ SNAPSHOT
- **MISSING_TABLE** (HIGH): Table `document_sequences`
  - Present in: RECOVERY_TEST
  - Missing in: SNAPSHOT
- **COLUMN_MISMATCH** (HIGH): Table `enquiries`
  - Between: RECOVERY_TEST ↔ SNAPSHOT
- **COLUMN_MISMATCH** (HIGH): Table `financial_transactions`
  - Between: RECOVERY_TEST ↔ SNAPSHOT
- **MISSING_TABLE** (HIGH): Table `journal_entries`
  - Present in: RECOVERY_TEST
  - Missing in: SNAPSHOT
- **MISSING_TABLE** (HIGH): Table `journal_lines`
  - Present in: RECOVERY_TEST
  - Missing in: SNAPSHOT
- **MISSING_TABLE** (HIGH): Table `party_opening_balances`
  - Present in: RECOVERY_TEST
  - Missing in: SNAPSHOT
- **COLUMN_MISMATCH** (HIGH): Table `password_reset_tokens`
  - Between: RECOVERY_TEST ↔ SNAPSHOT
- **MISSING_TABLE** (HIGH): Table `petrol_pump_bills`
  - Present in: RECOVERY_TEST
  - Missing in: SNAPSHOT
- **MISSING_TABLE** (HIGH): Table `petrol_pump_fuel_transactions`
  - Present in: RECOVERY_TEST
  - Missing in: SNAPSHOT
- **MISSING_TABLE** (HIGH): Table `petrol_pump_payments`
  - Present in: RECOVERY_TEST
  - Missing in: SNAPSHOT
- **MISSING_TABLE** (HIGH): Table `petrol_pumps`
  - Present in: RECOVERY_TEST
  - Missing in: SNAPSHOT
- **COLUMN_MISMATCH** (HIGH): Table `trip_advances`
  - Between: RECOVERY_TEST ↔ SNAPSHOT
- **COLUMN_MISMATCH** (HIGH): Table `trips`
  - Between: RECOVERY_TEST ↔ SNAPSHOT

## 5. ENQUIRY 44 REPORT

### Enquiry 44 Summary

| Source | Exists | Status | Enquiry Number | Created | Updated | Booking FK | Quotation FK | Price Status | Cancelled |
|--------|--------|--------|----------------|---------|---------|------------|--------------|--------------|-----------|
| RECOVERY_TEST | ✅ | PASS | T-RES-E-179382346333432 | Thu Nov 05 2026 01:47:43 GMT+0530 (India Standard Time) | Thu Nov 05 2026 01:47:43 GMT+0530 (India Standard Time) | NULL | NULL | NOT_QUOTED | NO |
| SNAPSHOT | ❌ | FAIL | N/A | N/A | N/A | N/A | N/A | N/A | N/A |

#### Cross-Source Comparison

- **Present in:** RECOVERY_TEST
- **Absent in:** SNAPSHOT

## 6. ENQUIRY 45 REPORT

### Enquiry 45 Summary

| Source | Exists | Status | Enquiry Number | Created | Updated | Booking FK | Quotation FK | Price Status | Cancelled |
|--------|--------|--------|----------------|---------|---------|------------|--------------|--------------|-----------|
| RECOVERY_TEST | ✅ | PASS | T-RES-E-179382346408735 | Thu Nov 05 2026 01:47:44 GMT+0530 (India Standard Time) | Thu Nov 05 2026 01:47:44 GMT+0530 (India Standard Time) | NULL | NULL | NOT_QUOTED | NO |
| SNAPSHOT | ❌ | FAIL | N/A | N/A | N/A | N/A | N/A | N/A | N/A |

#### Cross-Source Comparison

- **Present in:** RECOVERY_TEST
- **Absent in:** SNAPSHOT

## 7. EVENT HISTORY

### Enquiry 44 Event Summary

| Source | Total Events | QUOTATION_SAVED | Expected | Match | Status |
|--------|--------------|-----------------|----------|-------|--------|
| RECOVERY_TEST | 0 | 0 | 9 | ❌ | FAIL |
| SNAPSHOT | 0 | 0 | 9 | ❌ | FAIL |

#### Event Type Distribution (Enquiry 44)

| Source | Event Types |
|--------|-------------|
| RECOVERY_TEST |  |
| SNAPSHOT |  |

#### Original Event IDs (Enquiry 44)

**RECOVERY_TEST:** []
**SNAPSHOT:** []

### Enquiry 45 Event Summary

| Source | Total Events | QUOTATION_SAVED | Expected | Match | Status |
|--------|--------------|-----------------|----------|-------|--------|
| RECOVERY_TEST | 0 | 0 | 9 | ❌ | FAIL |
| SNAPSHOT | 0 | 0 | 9 | ❌ | FAIL |

#### Event Type Distribution (Enquiry 45)

| Source | Event Types |
|--------|-------------|
| RECOVERY_TEST |  |
| SNAPSHOT |  |

#### Original Event IDs (Enquiry 45)

**RECOVERY_TEST:** []
**SNAPSHOT:** []

## 8. DEPENDENCY ANALYSIS

### Enquiry 44 Dependencies

| Source | Bookings | Quotations | Audit Logs | Reservations | Trips | Invoices |
|--------|----------|------------|------------|--------------|-------|----------|
| RECOVERY_TEST | 0 | 0 | 0 | 0 | 0 | 0 |
| SNAPSHOT | 0 | 0 | 0 | 0 | 0 | 0 |

### Enquiry 45 Dependencies

| Source | Bookings | Quotations | Audit Logs | Reservations | Trips | Invoices |
|--------|----------|------------|------------|--------------|-------|----------|
| RECOVERY_TEST | 0 | 0 | 0 | 0 | 0 | 0 |
| SNAPSHOT | 0 | 0 | 0 | 0 | 0 | 0 |

## 9. PRODUCTION CONFLICTS

## 10. RECOVERY FEASIBILITY

**Overall Recovery Feasibility: FAIL** - 5 critical criteria failed. Recovery NOT recommended.

### Assessment Criteria

| Criterion | Status | Details |
|-----------|--------|---------|
| Enquiry 44 exists in snapshot | FAIL | ABSENT from snapshot |
| Enquiry 45 exists in snapshot | FAIL | ABSENT from snapshot |
| Enquiry 44 has 9 QUOTATION_SAVED events | FAIL | Found 0 events |
| Enquiry 45 has 9 QUOTATION_SAVED events | FAIL | Found 0 events |
| Original PKs preserved (44, 45) | FAIL | PK mismatch detected |
| No production PK conflicts | PASS | No conflicts (or production not checked) |
| Schema compatible across sources | PASS | All target tables compatible |
| No dependent records in snapshot (bookings/quotations) | PASS | Clean - no FK dependencies |

## 11. REMAINING MANUAL CHECKS

- [ ] Verify snapshot branch identity in Neon Console matches expected branch
- [ ] Confirm production PKs 44 and 45 are unused before any recovery
- [ ] Validate QUOTATION_SAVED event content matches expected business data
- [ ] Review audit log entries for enquiries 44 and 45
- [ ] Confirm no application-level triggers would fire on insert
- [ ] Verify sequence values will not cause conflicts on explicit ID insertion
- [ ] Coordinate with DBA for maintenance window if recovery proceeds
- [ ] Prepare rollback plan in case of issues

---

*End of Report*