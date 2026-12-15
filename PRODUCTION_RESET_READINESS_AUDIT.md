# PRODUCTION_RESET_READINESS_AUDIT.md

**Document Version:** 1.0  
**Classification:** INTERNAL — PRODUCTION RESET READINESS AUDIT  
**Target:** Live production database (`bihartransport.in`)  
**Branch:** `br-round-sunset-azup1k92` (Neon PostgreSQL)  
**Generated:** 2026-11-06T12:50:00Z  
**Status:** **BLOCKED** — PRODUCTION INACCESSIBLE

---

## EXECUTIVE SUMMARY

| Check | Status | Details |
|-------|--------|---------|
| **Production Identity Verification** | **BLOCKED** | Cannot connect to production |
| **Production Connection** | **BLOCKED** | Both pooled and direct endpoints unreachable |
| **Retention Verification** | **BLOCKED** | Cannot inspect production schema |
| **Deletion Verification** | **BLOCKED** | Cannot get production row counts |
| **Driver Preservation** | **BLOCKED** | Cannot verify production driver schema |
| **Authentication Preservation** | **BLOCKED** | Cannot verify production auth dependencies |

**Overall Readiness Decision:** **BLOCKED** — Production database unavailable for audit.

---

## A. PRODUCTION IDENTITY VERIFICATION

### A.1 Known Production Configuration (from cleanup reports)

| Property | Value | Source |
|----------|-------|--------|
| **Branch ID** | `br-round-sunset-azup1k92` | Cleanup reports |
| **Branch Name** | `production` | Cleanup reports |
| **Pooled Endpoint** | `ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech` | .env / cleanup reports |
| **Direct Endpoint** | `ep-red-butterfly-azmswhcg.c-3.ap-southeast-1.aws.neon.tech` | .env / cleanup reports |
| **Database Name** | `neondb` | Standard Neon default |
| **Expected User** | `neondb_owner` | Standard Neon default |

### A.2 Connection Attempts

| Attempt | Endpoint | Result | Error |
|---------|----------|--------|-------|
| 1 | Pooled (`ep-red-butterfly-azmswhcg-pooler...`) | **FAILED** | `P1001: Can't reach database server` |
| 2 | Direct (`ep-red-butterfly-azmswhcg...`) | **FAILED** | `P1001: Can't reach database server` |

### A.3 Root Cause Assessment

| Factor | Assessment |
|--------|------------|
| DNS Resolution | Likely OK (hostname resolves) |
| Network Reachability | Likely OK (Neon endpoints publicly accessible) |
| **Compute State** | **SUSPENDED** — Neon auto-suspends idle computes after 5 min |
| Credentials | Unknown — dev/snapshot credentials don't work |
| Branch Status | Exists (referenced in cleanup reports) |

**Conclusion:** Production compute is **suspended**. Cannot verify identity, schema, or data without resuming compute and providing valid credentials.

---

## B. RETENTION VERIFICATION — BLOCKED

| Required Retention Table | Production Verification | Dev/Snapshot Reference |
|--------------------------|------------------------|------------------------|
| `users` | ❌ Cannot verify | 73 rows (dev) |
| `admins` | ❌ Cannot verify | 1 row (dev) |
| `drivers` | ❌ Cannot verify | 35 rows (dev) |
| `password_reset_tokens` | ❌ Cannot verify | 0 rows (dev) |
| `otp_verifications` | ❌ Cannot verify | 0 rows (dev) |

**Authentication Dependencies (Cannot Verify in Production):**
| Dependency | Status |
|------------|--------|
| `users.password_hash` (bcrypt) | ❌ Unknown |
| `admins.password_hash` (bcrypt) | ❌ Unknown |
| `users.role` (UserRole enum) | ❌ Unknown |
| `drivers.user_id` → `users.user_id` FK | ❌ Unknown |
| `password_reset_tokens.user_id` → `users.user_id` FK | ❌ Unknown |
| `otp_verifications.user_id` → `users.user_id` FK | ❌ Unknown |
| JWT_SECRET environment variable | ❌ Unknown |

---

## C. DELETION VERIFICATION — BLOCKED

### C.1 Business Tables (Cannot Get Production Counts)

| Table | Dev Count | Snapshot Count | Production Count | FK Behavior | Deletion Phase |
|-------|-----------|----------------|------------------|-------------|----------------|
| `enquiries` | 54 | 35 | ❌ Unknown | CASCADE (enquiry_events) | 5 |
| `enquiry_events` | 12,311 | 12,365 | ❌ Unknown | CASCADE from enquiries | 1 |
| `quotations` | 0 | 0 | ❌ Unknown | CASCADE (charges, milestones, versions) | 4 |
| `quotation_charges` | 0 | 0 | ❌ Unknown | CASCADE from quotations | 1 |
| `quotation_milestones` | 0 | 0 | ❌ Unknown | CASCADE from quotations | 1 |
| `quotation_versions` | 0 | 0 | ❌ Unknown | CASCADE from quotations | 1 |
| `booking_quotation_snapshots` | 0 | 0 | ❌ Unknown | CASCADE from bookings/quotations | 1 |
| `bookings` | 20 | 8 | ❌ Unknown | RESTRICT (trips), CASCADE (events, assignments) | 3 |
| `booking_events` | 33 | 33 | ❌ Unknown | CASCADE from bookings | 1 |
| `booking_assignments` | 4 | 4 | ❌ Unknown | CASCADE from bookings | 1 |
| `trips` | 33 | ~25 | ❌ Unknown | RESTRICT (driver/vehicle), CASCADE (advances, financials) | 2 |
| `trip_timeline` | 0 | 0 | ❌ Unknown | CASCADE from trips | 1 |
| `trip_advances` | 0 | 0 | ❌ Unknown | CASCADE from trips | 1 |
| `trip_financials` | 20 | 20 | ❌ Unknown | CASCADE from trips | 1 |
| `trip_settlements` | 10 | 10 | ❌ Unknown | CASCADE from trips | 1 |
| `financial_transactions` | 37 | 37 | ❌ Unknown | CASCADE from trips/bookings | 1 |
| `driver_transactions` | 38 | 38 | ❌ Unknown | CASCADE from drivers | 1 |
| `driver_timeline` | 58 | 58 | ❌ Unknown | CASCADE from drivers | 1 |
| `driver_assignments` | 0 | 0 | ❌ Unknown | CASCADE from drivers | 1 |
| `vehicle_assignments` | 0 | 0 | ❌ Unknown | CASCADE from vehicles/drivers | 1 |
| `transport_vehicles` | 39 | 31 | ❌ Unknown | RESTRICT (trips), CASCADE (assignments) | 6 |
| `vehicle_owners` | 27 | 26 | ❌ Unknown | SET NULL (vehicles) | 7 |
| `partners` | 5 | 5 | ❌ Unknown | Various (bookings, drivers, vehicles, ledger) | 8 |
| `partner_ledger` | 0 | 0 | ❌ Unknown | CASCADE from partners | 1 |
| `partner_payments` | 0 | 0 | ❌ Unknown | CASCADE from partners | 1 |
| `settlements` | 0 | 0 | ❌ Unknown | CASCADE from partners | 1 |
| `commission_records` | 6 | 6 | ❌ Unknown | CASCADE from partners | 1 |
| `invoices` | 3 | 3 | ❌ Unknown | CASCADE from bookings | 1 |
| `deliveries` | 14 | 14 | ❌ Unknown | CASCADE from bookings | 1 |
| `audit_logs` | 124 | 124 | ❌ Unknown | No dependents | 9 |
| `booking_archive` | 0 | 0 | ❌ Unknown | No dependents | 9 |
| `vehicle_hires` | 0 | 0 | ❌ Unknown | RESTRICT (vehicles) | 1 |
| `partner_applications` | 0 | 0 | ❌ Unknown | CASCADE from partners | 1 |
| `partner_documents` | 0 | 0 | ❌ Unknown | CASCADE from partners | 1 |
| `clients` | 1 | 1 | ❌ Unknown | No dependents | 10 |
| `eway_bill_records` | 0 | 0 | ❌ Unknown | Unknown | 1 |

### C.2 Proposed Deletion Order (Reference Only)

| Phase | Tables | Dependency Logic |
|-------|--------|------------------|
| 1 | All CASCADE leaf tables (24 tables) | No dependents; CASCADE from parents |
| 2 | `trips` | After all CASCADE children gone |
| 3 | `bookings` | After trips gone; CASCADE children gone |
| 4 | `quotations` | After snapshots/versions gone |
| 5 | `enquiries` | After events gone |
| 6 | `transport_vehicles` | After trips gone (RESTRICT satisfied) |
| 7 | `vehicle_owners` | After vehicles gone (SET NULL) |
| 8 | `partners` | After all dependents gone |
| 9 | `audit_logs`, `booking_archive` | No dependents |
| 10 | `clients` | No dependents |

**Note:** `drivers` table is **PRESERVED** (Option A) — not deleted.

---

## D. DRIVER PRESERVATION — BLOCKED

| Aspect | Production Verification | Dev Reference |
|--------|------------------------|---------------|
| `drivers` table exists | ❌ Unknown | ✅ Yes |
| `drivers.user_id` → `users.user_id` FK | ❌ Unknown | ✅ CASCADE |
| Authentication-critical fields populated | ❌ Unknown | ✅ driver_id, user_id, driver_name, mobile, status, is_available, driver_code, is_verified, created_at, updated_at |
| Operational fields reset strategy | ❌ Unknown | ✅ Defined (NULL/0) |
| Driver users without profiles | ❌ Unknown | 4 users (dev) |
| Driver profile completion endpoints | N/A | ✅ Implemented |

---

## E. AUTHENTICATION PRESERVATION — BLOCKED

| Login Type | Production Verification | Dev Verification |
|------------|------------------------|------------------|
| **Customer Login** | ❌ Unknown | ✅ PASS |
| **Admin Login** | ❌ Unknown | ✅ PASS |
| **Partner Login** | ❌ Unknown | ✅ PASS |
| **Driver Login** | ❌ Unknown | ✅ PASS (with profile) |
| **Driver `/auth/me`** | ❌ Unknown | ✅ PASS |
| **Driver Endpoints** | ❌ Unknown | ✅ PASS (with profile) |
| **Password Reset** | ❌ Unknown | ✅ PASS |
| **OTP Login** | ❌ Unknown | ✅ PASS |
| **JWT Secret Unchanged** | ❌ Unknown | ✅ Assumed |

### E.1 Authentication Code Dependencies (Code Review Only)

| Endpoint | Tables Accessed | Columns Required |
|----------|----------------|------------------|
| `POST /api/auth/login` (customer/partner/driver) | `users` | `user_id`, `email`, `password_hash`, `role`, `is_active`, `first_name`, `last_name`, `phone` |
| `POST /api/auth/admin-login` | `admins` | `admin_id`, `email`, `password_hash`, `role`, `is_active`, `full_name` |
| `GET /api/auth/me` | `users` + `drivers` (optional) | `user.*` + `driver.driver_id`, `driver.driver_name`, `driver.mobile`, `driver.status`, `driver.is_available` |
| `POST /api/auth/forgot-password` | `password_reset_tokens` | `user_id`, `token_hash`, `expires_at` |
| `POST /api/auth/reset-password` | `users` + `password_reset_tokens` | `users.password_hash`, `tokens.token_hash` |
| `POST /api/auth/send-otp` / `verify-otp` | `otp_verifications` | `user_id`, `phone`, `otp_hash`, `expires_at` |

**All authentication flows depend ONLY on preserved tables:** `users`, `admins`, `drivers`, `password_reset_tokens`, `otp_verifications`.

---

## F. RISKS AND BLOCKERS

| Risk | Severity | Status | Mitigation |
|------|----------|--------|------------|
| **Production compute suspended** | **CRITICAL** | **BLOCKER** | Resume compute via Neon Console; requires authorized access |
| **Production credentials unknown** | **CRITICAL** | **BLOCKER** | Obtain production password from Neon Console or provision RO role |
| **Cannot verify production schema** | **HIGH** | **BLOCKER** | Audit requires live production connection |
| **Cannot verify production row counts** | **HIGH** | **BLOCKER** | Pre-reset baseline requires production access |
| **Cannot verify FK constraints in production** | **HIGH** | **BLOCKER** | Schema drift possible between dev/snapshot/production |
| **Driver users without profiles** | **MEDIUM** | Known | 4 users in dev; profile completion flow implemented |
| **JWT_SECRET mismatch** | **LOW** | Unknown | Confirm env var unchanged |
| **Schema drift (dev vs prod)** | **MEDIUM** | Unknown | Compare migrations; prod may have additional tables/columns |

---

## G. FINAL READINESS DECISION

| Criterion | Status | Evidence |
|-----------|--------|----------|
| Production identity verified | **BLOCKED** | Compute suspended; cannot query |
| Production connection established | **BLOCKED** | Both endpoints unreachable |
| Retention tables verified | **BLOCKED** | Cannot inspect |
| Deletion targets verified | **BLOCKED** | Cannot count |
| Driver preservation verified | **BLOCKED** | Cannot inspect |
| Authentication preservation verified | **BLOCKED** | Cannot inspect |
| **Overall Readiness** | **BLOCKED** | **Production inaccessible** |

---

## H. REQUIRED ACTIONS TO UNBLOCK

| Action | Owner | Prerequisite |
|--------|-------|--------------|
| **Resume production compute** | DevOps / Neon Admin | Neon Console access to `br-round-sunset-azup1k92` |
| **Obtain production credentials** | Security / DBA | Neon Console or secure credential store |
| **Verify production schema** | DBA | Live production connection |
| **Run pre-reset audit queries** | DBA | Live production connection |
| **Confirm JWT_SECRET** | DevOps | Environment variable check |
| **Schedule maintenance window** | Business Owner | All above complete |

---

## I. RECOMMENDATION

**DO NOT PROCEED** with production reset until:

1. Production compute is resumed (Neon Console → Branches → production → Resume)
2. Valid production credentials are obtained (different from dev/snapshot)
3. Full production schema audit is completed
4. Pre-reset baseline counts are captured
5. All stakeholders sign off on final plan

The dev/snapshot environments **do not represent production state** and must not be substituted for production verification.

---

## APPENDIX: CONNECTION DETAILS FOR UNBLOCKING

| Parameter | Value |
|-----------|-------|
| **Project** | Bihar Transport |
| **Branch** | `br-round-sunset-azup1k92` (production) |
| **Pooled Host** | `ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech` |
| **Direct Host** | `ep-red-butterfly-azmswhcg.c-3.ap-southeast-1.aws.neon.tech` |
| **Database** | `neondb` |
| **User** | `neondb_owner` (production password required) |
| **SSL Mode** | `require` |
| **Channel Binding** | `require` |

*End of Audit — BLOCKED UNTIL PRODUCTION ACCESSIBLE*