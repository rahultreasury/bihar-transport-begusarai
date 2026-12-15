# PRODUCTION FINAL RESET EXECUTION PLAN

**Project:** Bihar Transport — Production Business Data Reset  
**Date:** 2026-11-06  
**Target Database:** Neon `production` branch (`br-round-sunset-azup1k92`), database `neondb`  
**Backend:** Render `bihar-transport-begusarai-1`  
**Frontend:** Netlify `bihartransport.in`

---

## 1. TABLE CLASSIFICATION

### 1.1 AUTHENTICATION TABLES — **PRESERVE ALL DATA**

| Table | Purpose | Preserve | Notes |
|-------|---------|----------|-------|
| `users` | Customer, driver, partner, admin login accounts | **YES** | All rows, all columns including `password_hash` |
| `admins` | Admin login accounts | **YES** | All rows, all columns including `password_hash` |
| `password_reset_tokens` | Password reset tokens | **CLEAR** | Delete all rows (obsolete tokens) |
| `otp_verifications` | OTP verification records | **CLEAR** | Delete all rows (obsolete OTPs) |

### 1.2 DRIVER PROFILE TABLES — **PRESERVE LOGIN LINK, RESET OPERATIONAL DATA**

| Table | Purpose | Action | Notes |
|-------|---------|--------|-------|
| `drivers` | Driver profiles linked to `users` via `user_id` | **PARTIAL** | Keep `driver_id`, `user_id`, `driver_name`, `mobile`; NULL out operational fields: `license_number`, `license_expiry`, `profile_image`, `is_available`, `is_verified`, `rating`, `total_deliveries`, `address`, `alternate_mobile`, `city`, `current_balance`, `driver_code`, `joining_date`, `license_class`, `pincode`, `state`, `status`, `total_advance`, `total_expenses`, `total_paid`, `partner_id`, `performance_rating`, `current_vehicle_id`, `transport_owner_id` |

### 1.3 BUSINESS/OPERATIONAL TABLES — **DELETE ALL DATA**

#### Enquiry & Quotation Flow
| Table | Depends On | Cascade Rule |
|-------|------------|--------------|
| `enquiry_events` | `enquiries` | CASCADE |
| `quotations` | `enquiries` | CASCADE |
| `quotation_charges` | `quotations` | CASCADE |
| `quotation_milestones` | `quotations` | CASCADE |
| `quotation_versions` | `quotations` | CASCADE |
| `booking_quotation_snapshots` | `bookings`, `quotations` | CASCADE |
| `enquiries` | `users` (customer), `drivers`, `vehicle_owners`, `partners`, `transport_vehicles`, `admins` | CASCADE from `enquiries` to children |

#### Booking & Delivery Flow
| Table | Depends On | Cascade Rule |
|-------|------------|--------------|
| `booking_events` | `bookings` | CASCADE |
| `booking_assignments` | `bookings`, `drivers`, `transport_vehicles`, `admins` | CASCADE |
| `deliveries` | `bookings`, `drivers`, `transport_vehicles` | CASCADE |
| `reservations` | `bookings`, `enquiries`, `drivers`, `transport_vehicles` | CASCADE |
| `bookings` | `users`, `drivers`, `transport_vehicles`, `partners`, `vehicle_owners` | CASCADE from `bookings` to children |

#### Trip & Dispatch Flow
| Table | Depends On | Cascade Rule |
|-------|------------|--------------|
| `trip_documents` | `trips` | CASCADE |
| `trip_expenses` | `trips` | CASCADE |
| `trip_payments` | `trips` | CASCADE |
| `trip_timeline` | `trips` | CASCADE |
| `trip_dispatches` | `trips`, `eway_bills`, `trip_insurances`, `invoices`, `trip_documents` | CASCADE |
| `eway_bills` | `trips` | CASCADE |
| `trip_insurances` | `trips` | CASCADE |
| `trip_incidents` | `trips` | CASCADE |
| `trip_vehicle_changes` | `trips`, `trip_incidents`, `trip_documents` | CASCADE |
| `vehicle_hires` | `trips`, `bookings`, `transport_vehicles`, `vehicle_owners`, `drivers` | CASCADE |
| `trip_advances` | `trip_financials`, `bookings`, `drivers`, `transport_vehicles`, `vehicle_owners`, `trips` | CASCADE |
| `trip_settlements` | `trip_financials`, `bookings`, `trips` | CASCADE |
| `trip_financials` | `bookings`, `trips` | CASCADE |
| `financial_transactions` | `trip_financials`, `bookings`, `transport_vehicles`, `drivers`, `vehicle_owners`, `invoices`, `trips` | CASCADE |
| `commission_records` | `trip_financials`, `bookings` | CASCADE |
| `invoices` | `bookings`, `trips`, `financial_transactions`, `trip_dispatches` | CASCADE |
| `trips` | `bookings`, `users`, `vehicle_owners`, `transport_vehicles`, `drivers`, `enquiries`, `clients` | CASCADE from `trips` to children |

#### Partner & Financial Flow
| Table | Depends On | Cascade Rule |
|-------|------------|--------------|
| `partner_documents` | `partners` | CASCADE |
| `partner_applications` | `partners`, `users`, `vehicle_owners` | CASCADE |
| `partner_ledger` | `partners`, `bookings` | CASCADE |
| `partner_payments` | `partners`, `settlements` | CASCADE |
| `settlements` | `partners`, `bookings` | CASCADE |
| `partners` | (referenced by many) | — |

#### Driver Operational Data
| Table | Depends On | Cascade Rule |
|-------|------------|--------------|
| `driver_transactions` | `drivers` | CASCADE |
| `driver_timeline` | `drivers` | CASCADE |
| `driver_assignments` | `drivers`, `partners` | CASCADE |
| `vehicle_assignments` | `transport_vehicles`, `drivers` | CASCADE |

#### Vehicle & Owner Data
| Table | Depends On | Cascade Rule |
|-------|------------|--------------|
| `transport_vehicles` | `vehicle_owners`, `partners`, `drivers` | CASCADE from `transport_vehicles` to children |
| `vehicle_owners` | (referenced by many, some RESTRICT) | — |

#### Petrol Pump Data
| Table | Depends On | Cascade Rule |
|-------|------------|--------------|
| `petrol_pump_fuel_transactions` | `petrol_pumps`, `trips`, `transport_vehicles`, `drivers` | CASCADE |
| `petrol_pump_bills` | `petrol_pumps` | CASCADE |
| `petrol_pump_payments` | `petrol_pumps`, `petrol_pump_bills` | CASCADE |
| `petrol_pumps` | — | — |

#### Client & Accounting Data
| Table | Depends On | Cascade Rule |
|-------|------------|--------------|
| `clients` | — | — |
| `journal_lines` | `journal_entries`, `accounting_accounts` | CASCADE |
| `journal_entries` | `accounting_accounts` | CASCADE |
| `accounting_accounts` | — | — |
| `party_opening_balances` | — | — |
| `document_sequences` | — | **RESET** (keep structure, reset `next_value` = 1) |
| `audit_logs` | — | — |

---

## 2. DELETION ORDER (Dependency-Safe)

### Phase 1: Clear Obsolete Auth Tokens (No Dependencies)
```sql
-- Safe to run first - no FK dependencies
TRUNCATE TABLE password_reset_tokens RESTART IDENTITY;
TRUNCATE TABLE otp_verifications RESTART IDENTITY;
```

### Phase 2: Delete Leaf Business Tables (No Children)
```sql
-- Enquiry events (child of enquiries)
TRUNCATE TABLE enquiry_events RESTART IDENTITY;

-- Quotation children (children of quotations)
TRUNCATE TABLE quotation_charges RESTART IDENTITY;
TRUNCATE TABLE quotation_milestones RESTART IDENTITY;
TRUNCATE TABLE quotation_versions RESTART IDENTITY;

-- Booking quotation snapshots (child of bookings + quotations)
TRUNCATE TABLE booking_quotation_snapshots RESTART IDENTITY;

-- Trip leaf tables
TRUNCATE TABLE trip_documents RESTART IDENTITY;
TRUNCATE TABLE trip_expenses RESTART IDENTITY;
TRUNCATE TABLE trip_payments RESTART IDENTITY;
TRUNCATE TABLE trip_timeline RESTART IDENTITY;
TRUNCATE TABLE eway_bills RESTART IDENTITY;
TRUNCATE TABLE trip_insurances RESTART IDENTITY;
TRUNCATE TABLE trip_incidents RESTART IDENTITY;

-- Financial leaf tables
TRUNCATE TABLE commission_records RESTART IDENTITY;
TRUNCATE TABLE financial_transactions RESTART IDENTITY;

-- Partner leaf tables
TRUNCATE TABLE partner_documents RESTART IDENTITY;
TRUNCATE TABLE partner_applications RESTART IDENTITY;
TRUNCATE TABLE partner_payments RESTART IDENTITY;

-- Driver operational leaf tables
TRUNCATE TABLE driver_transactions RESTART IDENTITY;
TRUNCATE TABLE driver_timeline RESTART IDENTITY;
TRUNCATE TABLE driver_assignments RESTART IDENTITY;
TRUNCATE TABLE vehicle_assignments RESTART IDENTITY;

-- Petrol pump leaf tables
TRUNCATE TABLE petrol_pump_fuel_transactions RESTART IDENTITY;
TRUNCATE TABLE petrol_pump_payments RESTART IDENTITY;

-- Accounting leaf tables
TRUNCATE TABLE journal_lines RESTART IDENTITY;

-- Other
TRUNCATE TABLE trip_vehicle_changes RESTART IDENTITY;
TRUNCATE TABLE audit_logs RESTART IDENTITY;
```

### Phase 3: Delete Intermediate Tables
```sql
-- Trip dispatches (depends on eway_bills, trip_insurances, invoices, trip_documents)
TRUNCATE TABLE trip_dispatches RESTART IDENTITY;

-- Quotations (parent of quotation_charges, milestones, versions, snapshots)
TRUNCATE TABLE quotations RESTART IDENTITY;

-- Invoices (child of bookings, trips; parent of financial_transactions, trip_dispatches)
TRUNCATE TABLE invoices RESTART IDENTITY;

-- Trip financials (parent of commission_records, financial_transactions, advances, settlements)
TRUNCATE TABLE trip_financials RESTART IDENTITY;

-- Trip advances (child of trip_financials, bookings, drivers, vehicles, owners, trips)
TRUNCATE TABLE trip_advances RESTART IDENTITY;

-- Trip settlements (child of trip_financials, bookings, trips)
TRUNCATE TABLE trip_settlements RESTART IDENTITY;

-- Partner ledger (child of partners, bookings)
TRUNCATE TABLE partner_ledger RESTART IDENTITY;

-- Settlements (parent of partner_payments, child of partners, bookings)
TRUNCATE TABLE settlements RESTART IDENTITY;

-- Bookings (parent of booking_events, assignments, deliveries, reservations, financials, trips, etc.)
TRUNCATE TABLE bookings RESTART IDENTITY;

-- Enquiries (parent of enquiry_events, quotations, reservations)
TRUNCATE TABLE enquiries RESTART IDENTITY;

-- Reservations (child of bookings, enquiries, drivers, vehicles)
TRUNCATE TABLE reservations RESTART IDENTITY;

-- Vehicle hires (child of trips, bookings, vehicles, owners, drivers)
TRUNCATE TABLE vehicle_hires RESTART IDENTITY;

-- Trips (parent of all trip_* tables)
TRUNCATE TABLE trips RESTART IDENTITY;

-- Transport vehicles (parent of bookings, deliveries, trips, vehicle_hires, assignments, etc.)
TRUNCATE TABLE transport_vehicles RESTART IDENTITY;

-- Partners (parent of documents, applications, ledger, payments, settlements, driver assignments, vehicles)
TRUNCATE TABLE partners RESTART IDENTITY;

-- Vehicle owners (parent of vehicles, drivers (RESTRICT!), bookings, enquiries, trips, vehicle_hires)
-- NOTE: drivers.transport_owner_id has ON DELETE RESTRICT
-- Must NULL out drivers.transport_owner_id first
UPDATE drivers SET transport_owner_id = NULL;
TRUNCATE TABLE vehicle_owners RESTART IDENTITY;

-- Petrol pump bills (parent of payments, child of pumps)
TRUNCATE TABLE petrol_pump_bills RESTART IDENTITY;

-- Petrol pumps
TRUNCATE TABLE petrol_pumps RESTART IDENTITY;

-- Clients
TRUNCATE TABLE clients RESTART IDENTITY;

-- Journal entries (parent of journal_lines)
TRUNCATE TABLE journal_entries RESTART IDENTITY;

-- Accounting accounts
TRUNCATE TABLE accounting_accounts RESTART IDENTITY;

-- Party opening balances
TRUNCATE TABLE party_opening_balances RESTART IDENTITY;
```

### Phase 4: Reset Driver Operational Fields (Preserve Login Link)
```sql
-- Reset operational driver fields, keep driver_id, user_id, driver_name, mobile
UPDATE drivers SET
  license_number = NULL,
  license_expiry = NULL,
  profile_image = NULL,
  is_available = true,
  is_verified = false,
  rating = 0,
  total_deliveries = 0,
  address = NULL,
  alternate_mobile = NULL,
  city = NULL,
  current_balance = 0,
  driver_code = NULL,
  joining_date = NULL,
  license_class = NULL,
  pincode = NULL,
  state = 'Bihar',
  status = 'available',
  total_advance = 0,
  total_expenses = 0,
  total_paid = 0,
  partner_id = NULL,
  performance_rating = 0,
  current_vehicle_id = NULL,
  transport_owner_id = NULL,
  updated_at = now();
```

### Phase 5: Reset Document Sequences (Preserve Structure)
```sql
-- Reset all document sequences to 1
UPDATE document_sequences SET next_value = 1, updated_at = now();
```

---

## 3. VERIFICATION QUERIES (Post-Execution)

### 3.1 Authentication Preservation
```sql
-- Verify users preserved
SELECT role, COUNT(*) FROM users GROUP BY role;
-- Expected: customer, driver, partner, admin counts > 0

-- Verify admins preserved
SELECT COUNT(*) FROM admins;

-- Verify password hashes intact (not displayed)
SELECT user_id, email, length(password_hash) as hash_len FROM users LIMIT 5;
SELECT admin_id, email, length(password_hash) as hash_len FROM admins LIMIT 5;

-- Verify tokens cleared
SELECT COUNT(*) FROM password_reset_tokens; -- Expected: 0
SELECT COUNT(*) FROM otp_verifications; -- Expected: 0
```

### 3.2 Driver Profile Preservation
```sql
-- Verify driver login links preserved
SELECT d.driver_id, d.user_id, d.driver_name, d.mobile, u.email, u.role
FROM drivers d
JOIN users u ON u.user_id = d.user_id
LIMIT 10;

-- Verify operational fields NULLed
SELECT
  COUNT(*) as total_drivers,
  COUNT(license_number) as has_license,
  COUNT(partner_id) as has_partner,
  COUNT(current_vehicle_id) as has_vehicle,
  COUNT(transport_owner_id) as has_owner
FROM drivers;
-- Expected: has_license=0, has_partner=0, has_vehicle=0, has_owner=0
```

### 3.3 Business Data Cleared
```sql
-- Verify all business tables empty
SELECT 'enquiries' as table_name, COUNT(*) as count FROM enquiries
UNION ALL SELECT 'quotations', COUNT(*) FROM quotations
UNION ALL SELECT 'bookings', COUNT(*) FROM bookings
UNION ALL SELECT 'trips', COUNT(*) FROM trips
UNION ALL SELECT 'deliveries', COUNT(*) FROM deliveries
UNION ALL SELECT 'invoices', COUNT(*) FROM invoices
UNION ALL SELECT 'partners', COUNT(*) FROM partners
UNION ALL SELECT 'vehicle_owners', COUNT(*) FROM vehicle_owners
UNION ALL SELECT 'transport_vehicles', COUNT(*) FROM transport_vehicles
UNION ALL SELECT 'clients', COUNT(*) FROM clients
UNION ALL SELECT 'petrol_pumps', COUNT(*) FROM petrol_pumps
UNION ALL SELECT 'financial_transactions', COUNT(*) FROM financial_transactions
UNION ALL SELECT 'audit_logs', COUNT(*) FROM audit_logs;
-- All counts expected: 0
```

### 3.4 Document Sequences Reset
```sql
SELECT document_type, year, next_value FROM document_sequences;
-- All next_value expected: 1
```

---

## 4. RISKS & MITIGATION

| Risk | Impact | Mitigation |
|------|--------|------------|
| `drivers.transport_owner_id` RESTRICT FK | Blocks `vehicle_owners` truncate | NULL out `transport_owner_id` in `drivers` first (Phase 3) |
| Cascade deletion failures | Partial data remains | Use explicit TRUNCATE order; verify counts after each phase |
| Sequence values not reset | Next insert gets high ID | Explicit `RESTART IDENTITY` on TRUNCATE + Phase 5 update |
| `_prisma_migrations` touched | Migration history corrupted | **NEVER** touch `_prisma_migrations` table |
| Password hashes altered | Users cannot login | **NEVER** UPDATE `password_hash` columns |
| JWT_SECRET changed | All tokens invalid | **NEVER** change `JWT_SECRET` env var |

---

## 5. ROLLBACK LIMITATIONS

- **No automated rollback** — TRUNCATE is not transactional in PostgreSQL when used with `RESTART IDENTITY`
- **Backup required** — Full Neon branch backup before execution
- **Point-in-time recovery** — Neon PITR available (7-day retention on production branch)

---

## 6. EXECUTION CHECKLIST

- [ ] Verify production branch ID: `br-round-sunset-azup1k92`
- [ ] Verify database name: `neondb`
- [ ] Create Neon branch backup (Point-in-time restore point)
- [ ] Confirm all 4 login types have accounts: customer, driver, partner, admin
- [ ] Record pre-reset row counts for all tables
- [ ] Execute Phase 1 (Auth tokens)
- [ ] Execute Phase 2 (Leaf tables)
- [ ] Execute Phase 3 (Intermediate tables + vehicle_owners with driver FK handling)
- [ ] Execute Phase 4 (Driver operational fields reset)
- [ ] Execute Phase 5 (Document sequences)
- [ ] Run all verification queries (Section 3)
- [ ] Test all 4 login types authenticate successfully
- [ ] Test driver profile completion workflow
- [ ] Test core APIs: `/api/health`, `/api/ready`, `/api/auth/me`

---

**STOP — THIS PLAN REQUIRES EXPLICIT OWNER APPROVAL BEFORE EXECUTION**

Next document: `PRODUCTION_RESET_FINAL_APPROVAL_CHECKLIST.md` with exact retained account counts and final go/no-go decision.