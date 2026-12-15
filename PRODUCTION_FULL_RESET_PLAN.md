# PRODUCTION_FULL_RESET_PLAN.md

**Document Version:** 2.0 (Option A — Driver Login Preservation)  
**Classification:** INTERNAL — PRODUCTION DATA RESET PLANNING  
**Target:** Live production database (`bihartransport.in`)  
**Branch:** `br-round-sunset-azup1k92` (Neon PostgreSQL)  
**Generated:** 2026-11-06T12:00:00Z  
**Status:** PLANNING ONLY — NO EXECUTION AUTHORIZED

---

## EXECUTIVE SUMMARY

| Objective | Remove all business/operational data while preserving **all login accounts, password hashes, and authentication identities** including **driver profiles** |
|-----------|--------------------------------------------------------------------------------------------------------------------------------------------------|
| Authentication System | JWT-based (users, drivers, partners, admins) with bcrypt password hashes |
| Preserved Tables | `users` (73), `admins` (1), `drivers` (35), `password_reset_tokens` (0), `otp_verifications` (0) |
| Driver Profile Strategy | **PRESERVE** `drivers` table with authentication-critical fields only; truncate operational fields |
| Deleted Tables | 45+ business/operational/financial tables |
| Foreign Key Strategy | DELETE in dependency order (leaf tables first, root tables last); `drivers` preserved |
| Login Compatibility | ✅ **FULL** — all account types (customer, driver, partner, admin) work unchanged |
| Validation | Post-reset login test for each preserved account type |

---

## PHASE 1: SCHEMA DISCOVERY — AUTHENTICATION TABLES

### 1.1 Core Authentication Tables (MUST PRESERVE)

| Table | Primary Key | Key Columns | Row Count (Pre-Cleanup) | Purpose |
|-------|-------------|-------------|-------------------------|---------|
| `users` | `user_id` | `email`, `phone`, `password_hash`, `role`, `is_active` | 73 | Customer, driver, partner login |
| `admins` | `admin_id` | `email`, `password_hash`, `full_name`, `role`, `is_active` | 1 | Admin panel login |
| `drivers` | `driver_id` | `user_id`, `driver_name`, `mobile`, `status`, `is_available` | 35 | **Driver profile for authentication** |
| `password_reset_tokens` | `id` | `user_id`, `token_hash`, `expires_at`, `used_at` | 0 | Password reset flow |
| `otp_verifications` | `id` | `user_id`, `phone`, `otp_hash`, `expires_at` | 0 | OTP login flow |

### 1.2 Driver Profile — Authentication-Critical Fields (PRESERVE)

| Field | Type | Nullable | Preservation | Purpose |
|-------|------|----------|--------------|---------|
| `driver_id` | Int | NO (PK) | **PRESERVE** | Primary identifier |
| `user_id` | Int | NO (FK) | **PRESERVE** | Links to `users.user_id` |
| `driver_name` | String | NO | **PRESERVE** | Display name for authenticated driver |
| `mobile` | String | NO | **PRESERVE** | Contact/verification |
| `status` | String | NO (default "available") | **PRESERVE** | Driver availability state |
| `is_available` | Boolean | YES (default true) | **PRESERVE** | Quick availability check |
| `is_verified` | Boolean | YES (default false) | **PRESERVE** | Verification status |
| `driver_code` | String | YES (@unique) | **PRESERVE** | Unique driver identifier |
| `profile_image` | String | YES | **PRESERVE** | Avatar for UI |
| `created_at` | DateTime | YES | **PRESERVE** | Account creation timestamp |
| `updated_at` | DateTime | YES | **PRESERVE** | Last update timestamp |

### 1.3 Driver Profile — Operational Fields (TRUNCATE/REMOVE)

| Field | Type | Action | Reason |
|-------|------|--------|--------|
| `license_number` | String? | **SET NULL** | Operational |
| `license_expiry` | String? | **SET NULL** | Operational |
| `license_class` | String? | **SET NULL** | Operational |
| `joining_date` | String? | **SET NULL** | Operational |
| `address` | String? | **SET NULL** | Operational |
| `alternate_mobile` | String? | **SET NULL** | Operational |
| `city` | String? | **SET NULL** | Operational |
| `pincode` | String? | **SET NULL** | Operational |
| `state` | String? | **SET NULL** | Operational |
| `current_balance` | Float? | **SET 0** | Financial — remove |
| `total_advance` | Float? | **SET 0** | Financial — remove |
| `total_expenses` | Float? | **SET 0** | Financial — remove |
| `total_paid` | Float? | **SET 0** | Financial — remove |
| `total_deliveries` | Int? | **SET 0** | Operational counter — reset |
| `rating` | Float? | **SET 0** | Operational — reset |
| `performance_rating` | Float? | **SET 0** | Operational — reset |
| `partner_id` | Int? | **SET NULL** | Business relationship — remove |
| `transport_owner_id` | Int? | **SET NULL** | Business relationship — remove |
| `current_vehicle_id` | Int? | **SET NULL** | Operational — remove |
| `license_class` | String? | **SET NULL** | Operational |

### 1.4 Authentication Dependencies (FK Relationships)

| Child Table | Parent Column | On Delete | Preservation Impact |
|-------------|---------------|-----------|---------------------|
| `password_reset_tokens` | `user_id` → `users.user_id` | CASCADE | Auto-cleaned when user deleted |
| `otp_verifications` | `user_id` → `users.user_id` | CASCADE | Auto-cleaned when user deleted |
| `drivers` | `user_id` → `users.user_id` | CASCADE | **PRESERVED** — driver profile kept |
| `enquiries` | `customer_id` → `users.user_id` | SET NULL | Enquiry deleted, user preserved |
| `trips` | `user_id` → `users.user_id` | (no FK) | Trip deleted, user preserved |

### 1.5 Authentication Code Verification

**Login Flow (authRoutes.js):**
- User login: `prisma.user.findUnique({ where: { email } })` → bcrypt.compare → JWT token
- Admin login: `prisma.admin.findUnique({ where: { email } })` → bcrypt.compare → JWT token (type='admin')
- Driver login: Same as user (role='driver') → joins `driver` table via `prisma.driver.findFirst({ where: { user_id } })`
- Partner login: Same as user (role='partner')

**JWT Token (auth.js):**
- `generateToken(id, type='user')` → `jwt.sign({ id, type }, JWT_SECRET, { expiresIn: '7d' })`
- Token verification: `jwt.verify(token, JWT_SECRET)` → lookup in `users` or `admins` table by `id`

**Conclusion:** Login depends ONLY on:
- `users` table: `user_id`, `email`, `password_hash`, `role`, `is_active`
- `admins` table: `admin_id`, `email`, `password_hash`, `role`, `is_active`
- `drivers` table: `driver_id`, `user_id`, `driver_name`, `mobile`, `status`, `is_available` (for driver endpoints)
- `JWT_SECRET` environment variable (unchanged)

**No session table, no token store, no device tracking** — fully stateless JWT.

---

## PHASE 2: SCHEMA DISCOVERY — ALL TABLES CLASSIFICATION

### 2.1 Complete Table Inventory (from Prisma Schema + Cleanup Reports)

| # | Table | Category | Pre-Cleanup Count | Post-Cleanup Count | Retention Decision |
|---|-------|----------|-------------------|-------------------|-------------------|
| 1 | `users` | **AUTH** | 73 | 73 | **PRESERVE** |
| 2 | `admins` | **AUTH** | 1 | 1 | **PRESERVE** |
| 3 | `drivers` | **AUTH** | 35 | 35 | **PRESERVE (auth fields only)** |
| 4 | `password_reset_tokens` | **AUTH** | 0 | 0 | **PRESERVE** |
| 5 | `otp_verifications` | **AUTH** | 0 | 0 | **PRESERVE** |
| 6 | `enquiries` | Business | 54 | 35 | **DELETE** |
| 7 | `enquiry_events` | Business | 12,311 | 12,365* | **DELETE** |
| 8 | `quotations` | Business | 0 | 0 | **DELETE** |
| 9 | `quotation_charges` | Business | 0 | 0 | **DELETE** |
| 10 | `quotation_milestones` | Business | 0 | 0 | **DELETE** |
| 11 | `quotation_versions` | Business | 0 | 0 | **DELETE** |
| 12 | `booking_quotation_snapshots` | Business | 0 | 0 | **DELETE** |
| 13 | `bookings` | Business | 20 | 8** | **DELETE** |
| 14 | `booking_events` | Business | 33 | 33 | **DELETE** |
| 15 | `booking_assignments` | Business | 4 | 4 | **DELETE** |
| 16 | `trips` | Business | 33 | ~25 | **DELETE** |
| 17 | `trip_timeline` | Business | 0 | 0 | **DELETE** |
| 18 | `trip_advances` | Business | 0 | 0 | **DELETE** |
| 19 | `trip_financials` | Business | 20 | 20 | **DELETE** |
| 20 | `trip_settlements` | Business | 10 | 10 | **DELETE** |
| 21 | `financial_transactions` | Financial | 37 | 37 | **DELETE** |
| 22 | `driver_transactions` | Financial | 38 | 38 | **DELETE** |
| 23 | `driver_timeline` | Business | 58 | 58 | **DELETE** |
| 24 | `driver_assignments` | Business | 0 | 0 | **DELETE** |
| 25 | `vehicle_assignments` | Business | 0 | 0 | **DELETE** |
| 26 | `transport_vehicles` | Business | 39 | 31 | **DELETE** |
| 27 | `vehicle_owners` | Business | 27 | 26 | **DELETE** |
| 28 | `partners` | Business | 5 | 5 | **DELETE** |
| 29 | `partner_ledger` | Financial | 0 | 0 | **DELETE** |
| 30 | `partner_payments` | Financial | 0 | 0 | **DELETE** |
| 31 | `settlements` | Financial | 0 | 0 | **DELETE** |
| 32 | `commission_records` | Financial | 6 | 6 | **DELETE** |
| 33 | `invoices` | Financial | 3 | 3 | **DELETE** |
| 34 | `deliveries` | Business | 14 | 14 | **DELETE** |
| 35 | `audit_logs` | Audit | 124 | 124 | **DELETE** |
| 36 | `booking_archive` | Business | 0 | 0 | **DELETE** |
| 37 | `vehicle_hires` | Business | 0 | 0 | **DELETE** |
| 38 | `partner_applications` | Business | 0 | 0 | **DELETE** |
| 39 | `partner_documents` | Business | 0 | 0 | **DELETE** |
| 40 | `clients` | Business | 1 | 1 | **DELETE** |
| 41 | `eway_bill_records` | Business | 0 | 0 | **DELETE** |

\* `enquiry_events` count increased post-cleanup due to new test data in dev branch  
\** `bookings` post-cleanup count from PRODUCTION_DELETION_MANIFEST.md (8 remaining genuine)

---

## PHASE 3: LOGIN COMPATIBILITY ANALYSIS

### 3.1 What Login Requires (from authRoutes.js + auth.js + driverRoutes.js)

| Login Type | Tables Queried | Columns Used | Preservation Required |
|------------|----------------|--------------|----------------------|
| Customer | `users` | `user_id`, `email`, `password_hash`, `first_name`, `last_name`, `phone`, `role`, `city`, `address`, `is_active` | ✅ YES |
| Driver | `users` + `drivers` | `users.*` + `drivers.driver_id`, `drivers.driver_name`, `drivers.mobile`, `drivers.status`, `drivers.is_available` | ✅ **YES** (drivers preserved) |
| Partner | `users` | Same as customer (role='partner') | ✅ YES |
| Admin | `admins` | `admin_id`, `email`, `password_hash`, `full_name`, `role`, `is_active` | ✅ YES |

### 3.2 Driver Endpoint Requirements (driverRoutes.js)

All driver endpoints require driver profile:
- `GET /api/drivers/available-jobs` → `prisma.driver.findFirst({ where: { user_id } })` → **403 if not found**
- `GET /api/drivers/my-jobs` → **403 if not found**
- `POST /api/drivers/accept-job/:bookingId` → **403 if not found**
- `GET /api/drivers/my-vehicles` → **403 if not found**
- `POST /api/drivers/register-vehicle` → **403 if not found**
- `GET /api/drivers/stats` → **403 if not found**
- `GET /api/drivers/me/trips` → **403 if not found**
- `GET /api/drivers/me/trips/:id` → **403 if not found**
- `PATCH /api/drivers/me/trips/:id/status` → **403 if not found**
- All Phase 5 movement endpoints → **403 if not found**

**Login & `/auth/me`** fetch driver profile optionally (no 403), but **all driver API endpoints require it**.

### 3.3 Frontend Driver Dashboard (DriverDashboard.jsx)

Calls: `driverAPI.getAvailableJobs()`, `getMyJobs()`, `getMyVehicles()`, `getStats()` — **all require driver profile**

### 3.4 Password Reset / OTP Flow
- `password_reset_tokens` and `otp_verifications` are ephemeral (expire in 30 min / consumed)
- Safe to preserve (0 rows currently) or truncate
- **Decision:** Preserve tables, truncate rows (clean slate)

### 3.5 JWT Secret
- `JWT_SECRET` in environment — unchanged
- Existing tokens remain valid until expiry (7 days)
- No token store in database — fully stateless

### 3.6 Compatibility Verdict

| Aspect | Compatible? | Notes |
|--------|-------------|-------|
| Customer login | ✅ YES | All required columns preserved |
| Admin login | ✅ YES | All required columns preserved |
| Partner login | ✅ YES | All required columns preserved |
| **Driver login** | ✅ **YES** | `drivers` table preserved with auth fields |
| **Driver `/auth/me`** | ✅ **YES** | Optional driver profile fetch works |
| **Driver endpoints** | ✅ **YES** | Driver profile exists, no 403 |
| **Driver Dashboard** | ✅ **YES** | All API calls succeed |
| Password reset | ✅ YES | Tables preserved, rows clean |
| OTP login | ✅ YES | Tables preserved, rows clean |
| Session continuity | ✅ YES | JWT stateless, secret unchanged |

---

## PHASE 4: DELETION PLAN — TABLE BY TABLE

### 4.1 Dependency Graph Analysis

**Level 0 (Leaf - No dependents):** Safe to delete first
- `trip_advances` → `trips.trip_id` (CASCADE)
- `trip_financials` → `trips.trip_id` (CASCADE)
- `trip_settlements` → `trips.trip_id` (CASCADE)
- `financial_transactions` → `trips.trip_id` + `bookings.booking_id` (CASCADE)
- `driver_transactions` → `drivers.driver_id` (CASCADE)
- `driver_timeline` → `drivers.driver_id` (CASCADE)
- `trip_timeline` → `trips.trip_id` (CASCADE)
- `booking_events` → `bookings.booking_id` (CASCADE)
- `booking_assignments` → `bookings.booking_id` (CASCADE)
- `booking_quotation_snapshots` → `bookings.booking_id` (CASCADE)
- `quotation_charges` → `quotations.quotation_id` (CASCADE)
- `quotation_milestones` → `quotations.quotation_id` (CASCADE)
- `quotation_versions` → `quotations.quotation_id` (CASCADE)
- `enquiry_events` → `enquiries.enquiry_id` (CASCADE)
- `partner_ledger` → `partners.partner_id` (CASCADE)
- `partner_payments` → `partners.partner_id` (CASCADE)
- `settlements` → `partners.partner_id` (CASCADE)
- `commission_records` → `partners.partner_id` (CASCADE)
- `invoices` → `bookings.booking_id` (CASCADE)
- `deliveries` → `bookings.booking_id` (CASCADE)
- `partner_applications` → `partners.partner_id` (CASCADE)
- `partner_documents` → `partners.partner_id` (CASCADE)
- `driver_assignments` → `drivers.driver_id` (CASCADE)
- `vehicle_assignments` → `transport_vehicles.vehicle_id` (CASCADE)

**Level 1 (Dependents on Level 0):**
- `trips` → referenced by Level 0 (RESTRICT on driver/vehicle, SET NULL on booking)
- `bookings` → referenced by trips (SET NULL), invoices/deliveries (CASCADE)
- `quotations` → referenced by snapshots/versions (CASCADE)
- `enquiries` → referenced by events (CASCADE)

**Level 2 (Root business entities):**
- `transport_vehicles` → referenced by trips (RESTRICT), vehicle_assignments (CASCADE)
- `vehicle_owners` → referenced by vehicles (SET NULL)
- `partners` → referenced by bookings/drivers/vehicles/ledger (various)

**Level 3 (Audit/Config - no business dependents):**
- `audit_logs` → no FK dependents
- `booking_archive` → no FK dependents

**PRESERVED (Level ∞):**
- `drivers` → **PRESERVED** (authentication-critical)
- `users` → **PRESERVED** (core auth)
- `admins` → **PRESERVED** (core auth)
- `password_reset_tokens` → **PRESERVED** (ephemeral auth)
- `otp_verifications` → **PRESERVED** (ephemeral auth)

### 4.2 Deletion Sequence (Safe Order)

| Phase | Tables | Method | Expected Duration | Safety Check |
|-------|--------|--------|-------------------|--------------|
| **1** | `trip_advances`, `trip_financials`, `trip_settlements`, `financial_transactions`, `driver_transactions`, `driver_timeline`, `trip_timeline`, `booking_events`, `booking_assignments`, `booking_quotation_snapshots`, `quotation_charges`, `quotation_milestones`, `quotation_versions`, `enquiry_events`, `partner_ledger`, `partner_payments`, `settlements`, `commission_records`, `invoices`, `deliveries`, `partner_applications`, `partner_documents`, `driver_assignments`, `vehicle_assignments` | `DELETE` (CASCADE from parents) | < 30 sec | Verify 0 rows |
| **2** | `trips` | `DELETE` (after all CASCADE children gone) | < 10 sec | Verify 0 rows |
| **3** | `bookings` | `DELETE` (after trips gone, CASCADE children gone) | < 10 sec | Verify 0 rows |
| **4** | `quotations` | `DELETE` (after snapshots/versions gone) | < 5 sec | Verify 0 rows |
| **5** | `enquiries` | `DELETE` (after events gone) | < 5 sec | Verify 0 rows |
| **6** | `transport_vehicles` | `DELETE` (after trips gone, RESTRICT satisfied) | < 10 sec | Verify 0 rows |
| **7** | `vehicle_owners` | `DELETE` (after vehicles gone, SET NULL satisfied) | < 5 sec | Verify 0 rows |
| **7** | `partners` | `DELETE` (after all dependents gone) | < 5 sec | Verify 0 rows |
| **8** | `clients` | `DELETE` | < 1 sec | Verify 0 rows |
| **9** | `audit_logs`, `booking_archive` | `DELETE` | < 5 sec | Verify 0 rows |

**NOTE:** `drivers` table is **NOT DELETED** — preserved with auth fields only.

### 4.3 Driver Table — Partial Data Reset (Post-Business-Data-Delete)

After all business data is deleted, reset operational fields in `drivers`:

```sql
-- Reset operational fields while preserving authentication fields
UPDATE drivers SET
  license_number = NULL,
  license_expiry = NULL,
  license_class = NULL,
  joining_date = NULL,
  address = NULL,
  alternate_mobile = NULL,
  city = NULL,
  pincode = NULL,
  state = NULL,
  current_balance = 0,
  total_advance = 0,
  total_expenses = 0,
  total_paid = 0,
  total_deliveries = 0,
  rating = 0,
  performance_rating = 0,
  partner_id = NULL,
  transport_owner_id = NULL,
  current_vehicle_id = NULL,
  license_class = NULL,
  updated_at = now()
WHERE 1=1;
```

### 4.4 Table-by-Table Deletion Plan

| Table | Pre-Cleanup Count | Post-Cleanup Count | Retention | FK Dependencies | Post-Reset Count | Effect on Login |
|-------|-------------------|-------------------|-----------|-----------------|------------------|-----------------|
| `users` | 73 | 73 | **PRESERVE** | Referenced by: drivers, enquiries, trips, password_reset_tokens, otp_verifications | 73 | **NONE** — core auth |
| `admins` | 1 | 1 | **PRESERVE** | Referenced by: booking_assignments, enquiries, quotations | 1 | **NONE** — core auth |
| `drivers` | 35 | 35 | **PRESERVE (auth fields only)** | References: users (CASCADE); Referenced by: trips (RESTRICT), driver_transactions, driver_timeline, driver_assignments, bookings, vehicle_assignments | 35 | **NONE** — driver profile preserved |
| `password_reset_tokens` | 0 | 0 | **PRESERVE** (truncate) | References: users (CASCADE) | 0 | **NONE** — ephemeral |
| `otp_verifications` | 0 | 0 | **PRESERVE** (truncate) | References: users (CASCADE) | 0 | **NONE** — ephemeral |
| `enquiries` | 54 | 35 | DELETE | References: users, transport_vehicles, drivers, partners, vehicle_owners, admins, bookings, quotations; Referenced by: enquiry_events (CASCADE) | 0 | None |
| `enquiry_events` | 12,311 | 12,365 | DELETE | References: enquiries (CASCADE) | 0 | None |
| `quotations` | 0 | 0 | DELETE | References: enquiries, admins; Referenced by: quotation_charges, quotation_milestones, quotation_versions, booking_quotation_snapshots | 0 | None |
| `quotation_charges` | 0 | 0 | DELETE | References: quotations (CASCADE) | 0 | None |
| `quotation_milestones` | 0 | 0 | DELETE | References: quotations (CASCADE) | 0 | None |
| `quotation_versions` | 0 | 0 | DELETE | References: quotations, admins (CASCADE) | 0 | None |
| `booking_quotation_snapshots` | 0 | 0 | DELETE | References: bookings, quotations | 0 | None |
| `bookings` | 20 | 8 | DELETE | References: users, drivers, transport_vehicles, partners, vehicle_owners; Referenced by: trips (SET NULL), booking_events, booking_assignments, invoices, deliveries | 0 | None |
| `booking_events` | 33 | 33 | DELETE | References: bookings (CASCADE) | 0 | None |
| `booking_assignments` | 4 | 4 | DELETE | References: bookings, drivers, transport_vehicles, admins | 0 | None |
| `trips` | 33 | ~25 | DELETE | References: bookings, drivers, transport_vehicles, vehicle_owners; Referenced by: trip_advances, trip_financials, trip_settlements, financial_transactions, trip_timeline | 0 | None |
| `trip_timeline` | 0 | 0 | DELETE | References: trips (CASCADE) | 0 | None |
| `trip_advances` | 0 | 0 | DELETE | References: trips, bookings (CASCADE) | 0 | None |
| `trip_financials` | 20 | 20 | DELETE | References: trips (CASCADE) | 0 | None |
| `trip_settlements` | 10 | 10 | DELETE | References: trips (CASCADE) | 0 | None |
| `financial_transactions` | 37 | 37 | DELETE | References: trips, bookings (CASCADE) | 0 | None |
| `driver_transactions` | 38 | 38 | DELETE | References: drivers (CASCADE) | 0 | None |
| `driver_timeline` | 58 | 58 | DELETE | References: drivers (CASCADE) | 0 | None |
| `driver_assignments` | 0 | 0 | DELETE | References: drivers, partners | 0 | None |
| `vehicle_assignments` | 0 | 0 | DELETE | References: transport_vehicles, drivers | 0 | None |
| `transport_vehicles` | 39 | 31 | DELETE | References: vehicle_owners; Referenced by: trips (RESTRICT), vehicle_assignments, vehicle_hires, vehicle_documents | 0 | None |
| `vehicle_owners` | 27 | 26 | DELETE | Referenced by: transport_vehicles (SET NULL), drivers (no FK), partners | 0 | None |
| `partners` | 5 | 5 | DELETE | Referenced by: bookings, drivers, transport_vehicles, partner_ledger, partner_payments, settlements, commission_records, partner_applications, partner_documents | 0 | None |
| `partner_ledger` | 0 | 0 | DELETE | References: partners (CASCADE) | 0 | None |
| `partner_payments` | 0 | 0 | DELETE | References: partners (CASCADE) | 0 | None |
| `settlements` | 0 | 0 | DELETE | References: partners (CASCADE) | 0 | None |
| `commission_records` | 6 | 6 | DELETE | References: partners (CASCADE) | 0 | None |
| `invoices` | 3 | 3 | DELETE | References: bookings (CASCADE) | 0 | None |
| `deliveries` | 14 | 14 | DELETE | References: bookings (CASCADE) | 0 | None |
| `audit_logs` | 124 | 124 | DELETE | No dependents | 0 | None |
| `booking_archive` | 0 | 0 | DELETE | No dependents | 0 | None |
| `vehicle_hires` | 0 | 0 | DELETE | References: transport_vehicles (RESTRICT) | 0 | None |
| `partner_applications` | 0 | 0 | DELETE | References: partners, users (CASCADE) | 0 | None |
| `partner_documents` | 0 | 0 | DELETE | References: partners (CASCADE) | 0 | None |
| `clients` | 1 | 1 | DELETE | No dependents | 0 | None |
| `eway_bill_records` | 0 | 0 | DELETE | Unknown | 0 | None |

---

## PHASE 5: DRIVER PROFILE COMPLETION WORKFLOW (POST-RESET)

### 5.1 Current State After Reset
- `drivers` table exists with 35 records
- Authentication fields populated: `driver_id`, `user_id`, `driver_name`, `mobile`, `status`, `is_available`, `driver_code`, `profile_image`, `is_verified`
- Operational fields reset: `partner_id=NULL`, `transport_owner_id=NULL`, `current_vehicle_id=NULL`, `license_number=NULL`, `total_deliveries=0`, `rating=0`, etc.

### 5.2 Missing Profile Scenarios
| Scenario | Handling |
|----------|----------|
| Driver logs in, profile exists (auth fields only) | ✅ Works — all endpoints succeed |
| Driver logs in, **no driver profile** (user.role='driver' but no drivers row) | ❌ **403 "Driver profile not found"** on all driver endpoints |

### 5.3 Profile Completion/Registration Flow (If Needed)

**Backend Endpoint Needed:** `POST /api/drivers/complete-profile` (or reuse `driver-signup` logic)
- Input: `license_number`, `license_expiry`, `transport_owner_id` (required per driverRoutes.js:112-115)
- Validation: `transport_owner_id` must exist in `vehicle_owners`
- Duplicate prevention: Check `prisma.driver.findFirst({ where: { user_id } })` — if exists, return 409 "Profile already exists"
- Create driver row with auth fields + provided operational fields

**Frontend Flow:**
1. Driver logs in → `/auth/me` returns user data, `driver: null`
2. Frontend detects `driver === null` and `user.role === 'driver'`
3. Show "Complete Your Driver Profile" screen with form
4. On submit → `POST /api/drivers/complete-profile`
5. On success → redirect to Driver Dashboard

**Duplicate Prevention:**
```javascript
// In complete-profile endpoint
const existing = await prisma.driver.findFirst({ where: { user_id: req.user.user_id } });
if (existing) {
  return res.status(409).json({ success: false, message: 'Driver profile already exists' });
}
```

---

## PHASE 6: VALIDATION PLAN

### 6.1 Pre-Reset Baseline Capture

```sql
-- Run before reset, save results
SELECT 'users' as table, count(*) FROM users
UNION ALL SELECT 'admins', count(*) FROM admins
UNION ALL SELECT 'drivers', count(*) FROM drivers
UNION ALL SELECT 'password_reset_tokens', count(*) FROM password_reset_tokens
UNION ALL SELECT 'otp_verifications', count(*) FROM otp_verifications
UNION ALL SELECT 'enquiries', count(*) FROM enquiries
-- ... all business tables
ORDER BY table;
```

### 6.2 Post-Reset Verification Queries

| Check | Query | Expected Result |
|-------|-------|-----------------|
| Auth tables intact | `SELECT count(*) FROM users;` | 73 |
| Auth tables intact | `SELECT count(*) FROM admins;` | 1 |
| Drivers table intact | `SELECT count(*) FROM drivers;` | 35 |
| Driver auth fields populated | `SELECT driver_id, user_id, driver_name, mobile, status, is_available FROM drivers LIMIT 5;` | All non-null |
| Driver operational fields reset | `SELECT driver_id, partner_id, transport_owner_id, current_vehicle_id, license_number, total_deliveries, rating FROM drivers LIMIT 5;` | NULL / 0 |
| Password hashes unchanged | `SELECT user_id, password_hash FROM users LIMIT 5;` | Same hashes |
| Admin hash unchanged | `SELECT admin_id, password_hash FROM admins;` | Same hash |
| Roles preserved | `SELECT role, count(*) FROM users GROUP BY role;` | Same distribution |
| is_active preserved | `SELECT is_active, count(*) FROM users GROUP BY is_active;` | Same |
| Business tables empty | `SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name NOT IN ('users','admins','drivers','password_reset_tokens','otp_verifications','_prisma_migrations') AND (SELECT count(*) FROM table_name) > 0;` | 0 rows |
| No orphaned FKs | `SELECT conname FROM pg_constraint WHERE contype='f' AND NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name=confrelid::regclass);` | No broken FKs |

### 6.3 Functional Login Tests

| Test | Steps | Expected |
|------|-------|----------|
| **Customer Login** | POST `/api/auth/login` with existing customer email/password | 200 OK, JWT token, user data |
| **Admin Login** | POST `/api/auth/admin-login` with admin email/password | 200 OK, JWT token (type='admin'), admin data |
| **Partner Login** | POST `/api/auth/partner-login` with partner email/password | 200 OK, JWT token, user data (role='partner') |
| **Driver Login** | POST `/api/auth/login` with driver email/password | 200 OK, JWT token, user data + driver object |
| **Driver `/auth/me`** | GET `/api/auth/me` with driver JWT | 200 OK, user data + driver object |
| **Driver Profile Status** | GET `/api/drivers/profile-status` with driver JWT | 200 OK, hasProfile=true, isComplete=true |
| **Driver Available Jobs** | GET `/api/drivers/available-jobs` with driver JWT | 200 OK (empty array, no 403) |
| **Driver My Jobs** | GET `/api/drivers/my-jobs` with driver JWT | 200 OK (empty array, no 403) |
| **Driver My Vehicles** | GET `/api/drivers/my-vehicles` with driver JWT | 200 OK (empty array, no 403) |
| **Driver Stats** | GET `/api/drivers/stats` with driver JWT | 200 OK (total_deliveries=0, rating=0) |
| **Driver Trips** | GET `/api/drivers/me/trips` with driver JWT | 200 OK (empty array, no 403) |
| **Driver Profile Completion** | POST `/api/drivers/complete-profile` with valid data | 201 Created, profile created |
| **Driver Profile Status (No Profile)** | GET `/api/drivers/profile-status` (no profile) | 200 OK, hasProfile=false, isComplete=false |
| **Password Reset Request** | POST `/api/auth/forgot-password` with user email | 200 OK, token created in `password_reset_tokens` |
| **Password Reset Execute** | POST `/api/auth/reset-password` with valid token | 200 OK, password_hash updated |
| **OTP Send** | POST `/api/auth/send-otp` with user phone | 200 OK, token created in `otp_verifications` |
| **OTP Verify** | POST `/api/auth/verify-otp` with valid OTP | 200 OK, JWT token |
| **Protected Route** | GET `/api/auth/me` with valid JWT | 200 OK, user data |
| **Admin Protected** | GET `/api/auth/admin/me` with admin JWT | 200 OK, admin data |
| **Invalid Password** | Login with wrong password | 401 Invalid credentials |
| **Deactivated Account** | Login with is_active=false user | 401 Account deactivated |

### 6.4 Data Erasure Verification

| Category | Tables Checked | Method |
|----------|----------------|--------|
| Enquiries | `enquiries`, `enquiry_events` | `SELECT count(*) = 0` |
| Quotations | `quotations`, `quotation_*` | `SELECT count(*) = 0` |
| Bookings | `bookings`, `booking_*` | `SELECT count(*) = 0` |
| Trips | `trips`, `trip_*` | `SELECT count(*) = 0` |
| Vehicles | `transport_vehicles`, `vehicle_*` | `SELECT count(*) = 0` |
| Owners | `vehicle_owners` | `SELECT count(*) = 0` |
| Partners | `partners`, `partner_*` | `SELECT count(*) = 0` |
| Financial | `financial_transactions`, `invoices`, `driver_transactions`, `trip_financials`, `trip_settlements`, `settlements`, `commission_records` | `SELECT count(*) = 0` |
| Audit | `audit_logs` | `SELECT count(*) = 0` |
| Deliveries | `deliveries` | `SELECT count(*) = 0` |
| Driver Operational | `driver_transactions`, `driver_timeline`, `driver_assignments` | `SELECT count(*) = 0` |
| Driver Profile | `drivers` (operational fields) | `partner_id IS NULL, transport_owner_id IS NULL, current_vehicle_id IS NULL, license_number IS NULL, total_deliveries=0, rating=0` |
| Driver Auth Fields | `drivers` (auth fields) | `driver_id, user_id, driver_name, mobile, status, is_available, driver_code, is_verified, created_at` all non-null |

### 6.5 Orphaned Record Check

```sql
-- Check for any remaining FK violations
SELECT
  tc.table_name,
  kcu.column_name,
  ccu.table_name AS foreign_table_name,
  ccu.column_name AS foreign_column_name
FROM information_schema.table_constraints tc
JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name
JOIN information_schema.constraint_column_usage ccu ON tc.constraint_name = ccu.constraint_name
WHERE tc.constraint_type = 'FOREIGN KEY'
  AND tc.table_schema = 'public'
  AND ccu.table_name NOT IN ('users', 'admins', 'drivers', 'password_reset_tokens', 'otp_verifications');
-- Should return 0 rows or only refs to preserved tables
```

---

## PHASE 7: EXECUTION SCRIPT (FOR REVIEW ONLY)

### 7.1 SQL Deletion Script Template

```sql
-- PRODUCTION DATA RESET — EXECUTION SCRIPT (OPTION A)
-- GENERATED: 2026-11-06
-- REVIEW ONLY — DO NOT EXECUTE WITHOUT AUTHORIZATION

BEGIN;

-- Phase 1: Leaf tables (CASCADE children)
DELETE FROM trip_advances;
DELETE FROM trip_financials;
DELETE FROM trip_settlements;
DELETE FROM financial_transactions;
DELETE FROM driver_transactions;
DELETE FROM driver_timeline;
DELETE FROM trip_timeline;
DELETE FROM booking_events;
DELETE FROM booking_assignments;
DELETE FROM booking_quotation_snapshots;
DELETE FROM quotation_charges;
DELETE FROM quotation_milestones;
DELETE FROM quotation_versions;
DELETE FROM enquiry_events;
DELETE FROM partner_ledger;
DELETE FROM partner_payments;
DELETE FROM settlements;
DELETE FROM commission_records;
DELETE FROM invoices;
DELETE FROM deliveries;
DELETE FROM partner_applications;
DELETE FROM partner_documents;
DELETE FROM driver_assignments;
DELETE FROM vehicle_assignments;

-- Phase 2: Trips
DELETE FROM trips;

-- Phase 3: Bookings
DELETE FROM bookings;

-- Phase 4: Quotations
DELETE FROM quotations;

-- Phase 5: Enquiries
DELETE FROM enquiries;

-- Phase 6: Vehicles (RESTRICT on trips now satisfied)
DELETE FROM transport_vehicles;

-- Phase 7: Vehicle Owners
DELETE FROM vehicle_owners;

-- Phase 8: Partners
DELETE FROM partners;

-- Phase 9: Clients & Audit
DELETE FROM clients;
DELETE FROM audit_logs;
DELETE FROM booking_archive;
DELETE FROM vehicle_hires;
DELETE FROM eway_bill_records;

-- Phase 10: Reset driver operational fields (preserve auth fields)
UPDATE drivers SET
  license_number = NULL,
  license_expiry = NULL,
  license_class = NULL,
  joining_date = NULL,
  address = NULL,
  alternate_mobile = NULL,
  city = NULL,
  pincode = NULL,
  state = NULL,
  current_balance = 0,
  total_advance = 0,
  total_expenses = 0,
  total_paid = 0,
  total_deliveries = 0,
  rating = 0,
  performance_rating = 0,
  partner_id = NULL,
  transport_owner_id = NULL,
  current_vehicle_id = NULL,
  updated_at = now()
WHERE 1=1;

-- Phase 11: Clean ephemeral auth tables (optional)
TRUNCATE password_reset_tokens;
TRUNCATE otp_verifications;

-- Verify
SELECT 'users' t, count(*) c FROM users
UNION ALL SELECT 'admins', count(*) FROM admins
UNION ALL SELECT 'drivers', count(*) FROM drivers
UNION ALL SELECT 'enquiries', count(*) FROM enquiries
UNION ALL SELECT 'bookings', count(*) FROM bookings
UNION ALL SELECT 'trips', count(*) FROM trips
UNION ALL SELECT 'transport_vehicles', count(*) FROM transport_vehicles
UNION ALL SELECT 'vehicle_owners', count(*) FROM vehicle_owners
UNION ALL SELECT 'partners', count(*) FROM partners
ORDER BY t;

COMMIT;
```

### 7.2 Rollback Plan

| Scenario | Rollback Action |
|----------|-----------------|
| Partial failure mid-script | `ROLLBACK;` (single transaction) |
| Post-commit issues | Restore from `pre-finance-recovery-2026-11-03` Neon branch |
| Login broken | Verify `users`/`admins`/`drivers` tables intact; check JWT_SECRET |

---

## PHASE 8: RISKS AND MITIGATIONS

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| Driver login breaks (profile missing) | LOW | MEDIUM | `drivers` table preserved with auth fields |
| FK constraint violation | LOW | HIGH | Strict deletion order; verify with dry-run |
| Production credentials wrong | MEDIUM | BLOCKER | Verify credentials before execution |
| JWT_SECRET mismatch | NONE | HIGH | Confirm env var unchanged |
| Orphaned records remain | LOW | MEDIUM | Post-reset FK verification query |
| Data not actually deleted | LOW | HIGH | Post-reset count verification on all tables |
| Driver profile missing for some users | LOW | MEDIUM | Pre-reset audit: `SELECT u.* FROM users u LEFT JOIN drivers d ON u.user_id=d.user_id WHERE u.role='driver' AND d.driver_id IS NULL` |

---

## PHASE 9: SIGN-OFF REQUIREMENTS

| Role | Requirement | Status |
|------|-------------|--------|
| **Business Owner** | Approve data loss (all business data erased, driver auth preserved) | ⬜ PENDING |
| **DBA** | Verify deletion order, FK safety, rollback plan, driver field reset | ⬜ PENDING |
| **Security** | Confirm auth tables preserved, no credential exposure | ⬜ PENDING |
| **DevOps** | Confirm production credentials, Neon branch access | ⬜ PENDING |
| **QA** | Execute validation plan in staging first (including driver login) | ⬜ PENDING |

---

## APPENDIX A: PRESERVED AUTH TABLE SCHEMAS

### `users`
```sql
user_id SERIAL PRIMARY KEY
first_name TEXT NOT NULL
last_name TEXT NOT NULL
email TEXT UNIQUE NOT NULL
phone TEXT UNIQUE NOT NULL
password_hash TEXT NOT NULL
address TEXT
city TEXT
state TEXT DEFAULT 'Bihar'
pincode TEXT
role UserRole DEFAULT 'customer'
is_active BOOLEAN DEFAULT true
created_at TIMESTAMP DEFAULT now()
updated_at TIMESTAMP DEFAULT now()
```

### `admins`
```sql
admin_id SERIAL PRIMARY KEY
username TEXT UNIQUE NOT NULL
email TEXT UNIQUE NOT NULL
password_hash TEXT NOT NULL
full_name TEXT NOT NULL
phone TEXT
role TEXT DEFAULT 'admin'
is_active BOOLEAN DEFAULT true
created_at TIMESTAMP DEFAULT now()
updated_at TIMESTAMP DEFAULT now()
```

### `drivers` (Authentication-Critical Fields Preserved)
```sql
driver_id SERIAL PRIMARY KEY
user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE
driver_name TEXT NOT NULL
mobile TEXT NOT NULL
status TEXT DEFAULT 'available'
is_available BOOLEAN DEFAULT true
is_verified BOOLEAN DEFAULT false
driver_code TEXT UNIQUE
profile_image TEXT
created_at TIMESTAMP DEFAULT now()
updated_at TIMESTAMP DEFAULT now()

-- Operational fields RESET post-cleanup:
-- license_number, license_expiry, license_class, joining_date,
-- address, alternate_mobile, city, pincode, state,
-- current_balance, total_advance, total_expenses, total_paid,
-- total_deliveries, rating, performance_rating,
-- partner_id, transport_owner_id, current_vehicle_id
```

### `password_reset_tokens`
```sql
id SERIAL PRIMARY KEY
user_id INT REFERENCES users(user_id) ON DELETE CASCADE
token_hash TEXT UNIQUE NOT NULL
expires_at TIMESTAMP NOT NULL
used_at TIMESTAMP
created_at TIMESTAMP DEFAULT now()
```

### `otp_verifications`
```sql
id SERIAL PRIMARY KEY
user_id INT REFERENCES users(user_id) ON DELETE CASCADE
phone TEXT NOT NULL
otp_hash TEXT NOT NULL
expires_at TIMESTAMP NOT NULL
attempts INT DEFAULT 0
max_attempts INT DEFAULT 3
verified_at TIMESTAMP
consumed BOOLEAN DEFAULT false
created_at TIMESTAMP DEFAULT now()
updated_at TIMESTAMP DEFAULT now()
```

---

## APPENDIX D: DRIVER PROFILE COMPLETION FLOW (OPTION A)

### D.1 New Endpoints for Post-Reset Profile Completion

| Endpoint | Method | Path | Auth | Role Required | Profile Required | Purpose |
|----------|--------|------|------|---------------|------------------|---------|
| Complete Profile | POST | `/api/drivers/complete-profile` | ✅ JWT | `driver` | ❌ | Create driver profile |
| Profile Status | GET | `/api/drivers/profile-status` | ✅ JWT | `driver` | ❌ | Check profile status |

### D.2 POST /api/drivers/complete-profile

**Purpose:** Create driver profile for authenticated users with `role='driver'` who lack a driver profile after the reset.

**Authentication:** JWT Bearer token (via `protect` middleware)

**Authorization:** User must have `role='driver'` in `users` table

**Request Body:**
```json
{
  "license_number": "string (required)",
  "license_expiry": "string (required, format: YYYY-MM-DD)",
  "transport_owner_id": "integer (required, must exist in vehicle_owners)"
}
```

**Validation:**
- All fields required (express-validator)
- `transport_owner_id` must reference existing `vehicle_owners.owner_id`
- Prevents duplicate profiles (409 Conflict if profile exists)

**Database Transaction:** Uses `prisma.$transaction` for atomic creation

**Created Fields:**
| Field | Source |
|-------|--------|
| `user_id` | `req.user.user_id` (from JWT) |
| `driver_name` | `${req.user.first_name} ${req.user.last_name}` |
| `mobile` | `req.user.phone` |
| `license_number` | Request body |
| `license_expiry` | Request body |
| `transport_owner_id` | Request body (validated) |
| `status` | `'available'` (default) |
| `is_available` | `true` (default) |
| `is_verified` | `false` (default) |
| `driver_code` | Auto-generated: `DRV-{user_id}-{timestamp-base36}` |
| Operational fields | Initialized to defaults (0, NULL, etc.) |

**Responses:**
| Status | Condition |
|--------|-----------|
| 201 | Profile created successfully |
| 400 | Validation error / Transport Owner not found |
| 401 | Invalid/missing JWT |
| 403 | User role is not 'driver' |
| 409 | Driver profile already exists |
| 500 | Server error |

---

### D.3 GET /api/drivers/profile-status

**Purpose:** Check if authenticated driver has a profile and whether it's complete.

**Authentication:** JWT Bearer token (via `protect` middleware)

**Authorization:** User must have `role='driver'` in `users` table

**Response:**
```json
{
  "success": true,
  "data": {
    "hasProfile": true,
    "isComplete": true,
    "driver": {
      "driver_id": 1,
      "driver_name": "John Doe",
      "mobile": "9876543210",
      "status": "available",
      "is_available": true,
      "is_verified": false,
      "driver_code": "DRV-3-ABC123",
      "license_number": "LIC-123",
      "transport_owner_id": 1,
      "created_at": "2026-11-06T06:27:55.304Z"
    },
    "user": {
      "user_id": 3,
      "email": "driver@example.com",
      "first_name": "John",
      "last_name": "Doe",
      "role": "driver"
    }
  }
}
```

**Response Fields:**
| Field | Description |
|-------|-------------|
| `hasProfile` | Boolean: driver profile exists in `drivers` table |
| `isComplete` | Boolean: `hasProfile && license_number && transport_owner_id` |
| `driver` | Driver profile object (null if `hasProfile: false`) |
| `user` | Authenticated user info |

---

### D.4 Frontend Integration (Post-Reset)

**AuthContext Redirect Logic:**
```javascript
// In AuthContext.jsx after login/me fetch
useEffect(() => {
  if (user?.role === 'driver' && !driver) {
    // Redirect to profile completion
    navigate('/driver/complete-profile');
  }
}, [user, driver]);
```

**Profile Completion Page:**
```jsx
function DriverCompleteProfile() {
  const [form, setForm] = useState({ license_number: '', license_expiry: '', transport_owner_id: '' });
  
  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await driverAPI.completeProfile(form);
      if (res.data.success) {
        await fetchMe(); // Refresh user data
        navigate('/driver/dashboard');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to complete profile');
    }
  };
  // ... form UI
}
```

**API Service:**
```javascript
export const driverAPI = {
  // ... existing methods
  completeProfile: (data) => api.post('/drivers/complete-profile', data),
  getProfileStatus: () => api.get('/drivers/profile-status'),
};
```

---

### D.5 Post-Reset Verification (Extended)

| Check | Query | Expected Result |
|-------|-------|-----------------|
| Profile completion endpoint | `POST /api/drivers/complete-profile` with valid data | 201 Created |
| Profile status endpoint (no profile) | `GET /api/drivers/profile-status` (no profile) | 200, hasProfile=false |
| Profile status endpoint (with profile) | `GET /api/drivers/profile-status` (with profile) | 200, hasProfile=true, isComplete=true |
| Duplicate profile prevention | `POST /api/drivers/complete-profile` (duplicate) | 409 Conflict |
| Non-driver access blocked | `POST /api/drivers/complete-profile` with customer token | 403 Forbidden |
| Admin access blocked | `GET /api/drivers/profile-status` with admin token | 403 Forbidden |

---

## APPENDIX B: ENVIRONMENT VARIABLES REQUIRED

| Variable | Purpose | Must Remain Unchanged |
|----------|---------|----------------------|
| `DATABASE_URL` | Production pooled connection | ✅ YES |
| `DIRECT_DATABASE_URL` | Production direct connection | ✅ YES |
| `JWT_SECRET` | Token signing/verification | ✅ YES |
| `JWT_EXPIRE` | Token lifetime (default 7d) | ✅ YES |
| `FRONTEND_URL` | Password reset links | ✅ YES |
| `BREVO_*` | Email service | ✅ YES |

---

## APPENDIX C: PRE-RESET DRIVER AUDIT QUERY

```sql
-- Run BEFORE reset to verify all driver-role users have driver profiles
SELECT 
  u.user_id,
  u.email,
  u.phone,
  u.first_name,
  u.last_name,
  u.role,
  d.driver_id,
  d.driver_name,
  d.mobile,
  d.status
FROM users u
LEFT JOIN drivers d ON u.user_id = d.user_id
WHERE u.role = 'driver'
ORDER BY u.user_id;
-- Expected: All rows have non-null driver_id (no missing profiles)
```

---

**END OF PLAN — READY FOR REVIEW**

*This document is for planning and review only. No execution authorized without explicit sign-off from all required roles. Option A implements full driver login preservation by keeping the `drivers` table with authentication-critical fields while removing all operational data.*