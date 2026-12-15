# PRODUCTION_READ_ONLY_ROLE_PLAN.md

**Document Version:** 1.0  
**Classification:** INTERNAL — PRODUCTION READ-ONLY ROLE PROVISIONING  
**Target:** Live production database (`bihartransport.in`)  
**Branch:** `br-round-sunset-azup1k92` (Neon PostgreSQL)  
**Generated:** 2026-11-06T13:10:00Z  
**Status:** PLANNING ONLY — CANNOT EXECUTE UNTIL PRODUCTION CONNECTIVITY ESTABLISHED

---

## EXECUTIVE SUMMARY

| Item | Status |
|------|--------|
| Production connectivity | **NOT ESTABLISHED** — credentials unavailable |
| Existing roles inspection | **PENDING** — requires production connection |
| ro_audit role creation | **PLANNED** — SQL prepared for review |
| Permission grants | **PLANNED** — SQL prepared for review |
| Verification | **PENDING** — requires production connection |

**This plan cannot be executed until production database credentials are provided and connectivity is established.**

---

## 1. EXISTING ROLES INSPECTION (TO BE RUN ON PRODUCTION)

### 1.1 List All Roles and Attributes

```sql
-- Run on production to inspect existing roles
SELECT 
  rolname,
  rolsuper,
  rolinherit,
  rolcreaterole,
  rolcreatedb,
  rolcanlogin,
  rolreplication,
  rolbypassrls,
  rolconnlimit,
  rolvaliduntil
FROM pg_roles
WHERE rolname NOT LIKE 'pg_%'
ORDER BY rolname;
```

### 1.2 Check for Existing Read-Only Roles

```sql
-- Check if ro_audit or similar read-only role exists
SELECT 
  rolname,
  rolcanlogin,
  rolsuper,
  rolbypassrls
FROM pg_roles
WHERE rolname IN ('ro_audit', 'readonly', 'ro_user', 'audit_user', 'reporting')
   OR rolname LIKE '%readonly%'
   OR rolname LIKE '%audit%'
ORDER BY rolname;
```

### 1.3 Inspect Current User Privileges on Schema

```sql
-- Check current schema permissions for all roles
SELECT 
  nspname AS schema_name,
  rolname AS role_name,
  has_schema_privilege(rolname, nspname, 'USAGE') AS has_usage,
  has_schema_privilege(rolname, nspname, 'CREATE') AS has_create
FROM pg_namespace n
JOIN pg_roles r ON r.rolname NOT LIKE 'pg_%'
WHERE nspname = 'public'
ORDER BY nspname, rolname;
```

### 1.4 Inspect Table-Level Privileges

```sql
-- Check table-level SELECT/INSERT/UPDATE/DELETE privileges
SELECT 
  t.relname AS table_name,
  r.rolname AS role_name,
  has_table_privilege(r.rolname, t.relname, 'SELECT') AS can_select,
  has_table_privilege(r.rolname, t.relname, 'INSERT') AS can_insert,
  has_table_privilege(r.rolname, t.relname, 'UPDATE') AS can_update,
  has_table_privilege(r.rolname, t.relname, 'DELETE') AS can_delete,
  has_table_privilege(r.rolname, t.relname, 'TRUNCATE') AS can_truncate,
  has_table_privilege(r.rolname, t.relname, 'REFERENCES') AS can_reference,
  has_table_privilege(r.rolname, t.relname, 'TRIGGER') AS can_trigger
FROM pg_class t
JOIN pg_namespace n ON n.oid = t.relnamespace
JOIN pg_roles r ON r.rolname NOT LIKE 'pg_%' AND r.rolcanlogin
WHERE n.nspname = 'public'
  AND t.relkind = 'r'
ORDER BY t.relname, r.rolname;
```

### 1.5 Check Column-Level Privileges (if any)

```sql
-- Check for column-level grants
SELECT 
  t.relname AS table_name,
  a.attname AS column_name,
  r.rolname AS grantee,
  p.privilege_type
FROM information_schema.column_privileges p
JOIN pg_class t ON t.relname = p.table_name
JOIN pg_roles r ON r.rolname = p.grantee
WHERE p.table_schema = 'public'
ORDER BY t.relname, a.attname, r.rolname;
```

### 1.6 Check Default Privileges

```sql
-- Check default privileges for future objects
SELECT 
  dp.defaclobjtype AS object_type,
  n.nspname AS schema_name,
  r.rolname AS role_name,
  dp.defaclacl AS privileges
FROM pg_default_acl dp
JOIN pg_namespace n ON n.oid = dp.defaclnamespace
JOIN pg_roles r ON r.oid = dp.defaclrole
WHERE n.nspname = 'public'
ORDER BY n.nspname, r.rolname;
```

---

## 2. RO_AUDIT ROLE CREATION PLAN

### 2.1 Role Creation SQL (IF NOT EXISTS)

```sql
-- Create dedicated read-only audit role
-- Password to be set via Neon Console or secure secret management
-- DO NOT embed password in this script

CREATE ROLE ro_audit WITH
  LOGIN
  NOSUPERUSER
  NOCREATEDB
  NOCREATEROLE
  NOINHERIT
  NOREPLICATION
  NOBYPASSRLS
  CONNECTION LIMIT 5;
-- PASSWORD '<set-via-neon-console-or-secret-manager>';
```

**Security Notes:**
- `NOINHERIT` — role does not inherit privileges from other roles; explicit grants only
- `CONNECTION LIMIT 5` — limits concurrent audit connections
- Password must be set via Neon Console or injected via secure secret management (never in script)

### 2.2 Grant Database CONNECT

```sql
-- Grant connection to the production database
GRANT CONNECT ON DATABASE neondb TO ro_audit;
```

### 2.3 Grant Schema USAGE

```sql
-- Grant USAGE on public schema (required to access tables)
GRANT USAGE ON SCHEMA public TO ro_audit;
```

### 2.4 Grant SELECT on All Existing Tables

```sql
-- Grant SELECT on all existing tables in public schema
GRANT SELECT ON ALL TABLES IN SCHEMA public TO ro_audit;
```

### 2.4.1 Explicit Per-Table Grants (Alternative if blanket grant fails)

```sql
-- If blanket grant not preferred, grant per table (run after inspection)
-- Authentication tables (MUST PRESERVE)
GRANT SELECT ON users TO ro_audit;
GRANT SELECT ON admins TO ro_audit;
GRANT SELECT ON drivers TO ro_audit;
GRANT SELECT ON password_reset_tokens TO ro_audit;
GRANT SELECT ON otp_verifications TO ro_audit;

-- Business tables (for audit purposes)
GRANT SELECT ON enquiries TO ro_audit;
GRANT SELECT ON enquiry_events TO ro_audit;
GRANT SELECT ON quotations TO ro_audit;
GRANT SELECT ON quotation_charges TO ro_audit;
GRANT SELECT ON quotation_milestones TO ro_audit;
GRANT SELECT ON quotation_versions TO ro_audit;
GRANT SELECT ON booking_quotation_snapshots TO ro_audit;
GRANT SELECT ON bookings TO ro_audit;
GRANT SELECT ON booking_events TO ro_audit;
GRANT SELECT ON booking_assignments TO ro_audit;
GRANT SELECT ON trips TO ro_audit;
GRANT SELECT ON trip_timeline TO ro_audit;
GRANT SELECT ON trip_advances TO ro_audit;
GRANT SELECT ON trip_financials TO ro_audit;
GRANT SELECT ON trip_settlements TO ro_audit;
GRANT SELECT ON financial_transactions TO ro_audit;
GRANT SELECT ON driver_transactions TO ro_audit;
GRANT SELECT ON driver_timeline TO ro_audit;
GRANT SELECT ON driver_assignments TO ro_audit;
GRANT SELECT ON vehicle_assignments TO ro_audit;
GRANT SELECT ON transport_vehicles TO ro_audit;
GRANT SELECT ON vehicle_owners TO ro_audit;
GRANT SELECT ON partners TO ro_audit;
GRANT SELECT ON partner_ledger TO ro_audit;
GRANT SELECT ON partner_payments TO ro_audit;
GRANT SELECT ON settlements TO ro_audit;
GRANT SELECT ON commission_records TO ro_audit;
GRANT SELECT ON invoices TO ro_audit;
GRANT SELECT ON deliveries TO ro_audit;
GRANT SELECT ON audit_logs TO ro_audit;
GRANT SELECT ON booking_archive TO ro_audit;
GRANT SELECT ON vehicle_hires TO ro_audit;
GRANT SELECT ON partner_applications TO ro_audit;
GRANT SELECT ON partner_documents TO ro_audit;
GRANT SELECT ON clients TO ro_audit;
GRANT SELECT ON eway_bill_records TO ro_audit;
-- Add any additional tables found during inspection
```

### 2.5 Grant SELECT on All Sequences

```sql
-- Grant SELECT on sequences (for audit queries that need last_value)
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO ro_audit;
```

### 2.6 Configure Default Privileges for Future Objects

```sql
-- Ensure future tables/sequences automatically grant SELECT to ro_audit
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO ro_audit;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON SEQUENCES TO ro_audit;
```

---

## 3. SECURITY HARDENING

### 3.1 Prevent Role Escalation

```sql
-- Ensure ro_audit cannot modify roles or create objects
-- Already enforced by: NOSUPERUSER, NOCREATEDB, NOCREATEROLE
-- Verify:
SELECT 
  rolname,
  rolsuper,
  rolcreaterole,
  rolcreatedb
FROM pg_roles
WHERE rolname = 'ro_audit';
```

### 3.2 Restrict to Read-Only Transaction (Optional)

```sql
-- Optional: Force read-only transactions for this role
-- ALTER ROLE ro_audit SET default_transaction_read_only = on;
-- Note: This may interfere with some SELECT queries that use temporary tables
```

### 3.3 Set Statement Timeout

```sql
-- Optional: Prevent long-running queries
ALTER ROLE ro_audit SET statement_timeout = '30s';
```

### 3.4 Row-Level Security (If Enabled)

```sql
-- If RLS is enabled on any tables, grant SELECT through policies
-- Check RLS status:
SELECT 
  schemaname,
  tablename,
  rowsecurity
FROM pg_tables
WHERE schemaname = 'public' AND rowsecurity = true;

-- If RLS enabled, create policies or grant BYPASSRLS (NOT RECOMMENDED)
-- ALTER ROLE ro_audit BYPASSRLS; -- ONLY if absolutely necessary and approved
```

---

## 4. PERMISSION VERIFICATION QUERIES (RUN AFTER GRANTS)

### 4.1 Verify Role Attributes

```sql
SELECT 
  rolname,
  rolcanlogin,
  rolsuper,
  rolcreaterole,
  rolcreatedb,
  noconnectionlimit,
  rolbypassrls
FROM pg_roles
WHERE rolname = 'ro_audit';
```

### 4.2 Verify Database CONNECT

```sql
SELECT has_database_privilege('ro_audit', 'neondb', 'CONNECT') AS can_connect;
```

### 4.3 Verify Schema USAGE

```sql
SELECT has_schema_privilege('ro_audit', 'public', 'USAGE') AS can_usage;
```

### 4.4 Verify SELECT on Critical Tables

```sql
-- Test authentication tables (must all return true)
SELECT 
  has_table_privilege('ro_audit', 'users', 'SELECT') AS users_select,
  has_table_privilege('ro_audit', 'admins', 'SELECT') AS admins_select,
  has_table_privilege('ro_audit', 'drivers', 'SELECT') AS drivers_select,
  has_table_privilege('ro_audit', 'password_reset_tokens', 'SELECT') AS pwd_tokens_select,
  has_table_privilege('ro_audit', 'otp_verifications', 'SELECT') AS otp_select;
```

### 4.5 Verify No Write Privileges

```sql
-- Must all return false
SELECT 
  has_table_privilege('ro_audit', 'users', 'INSERT') AS users_insert,
  has_table_privilege('ro_audit', 'users', 'UPDATE') AS users_update,
  has_table_privilege('ro_audit', 'users', 'DELETE') AS users_delete,
  has_table_privilege('ro_audit', 'users', 'TRUNCATE') AS users_truncate,
  has_table_privilege('ro_audit', 'drivers', 'INSERT') AS drivers_insert,
  has_table_privilege('ro_audit', 'drivers', 'UPDATE') AS drivers_update,
  has_table_privilege('ro_audit', 'drivers', 'DELETE') AS drivers_delete,
  has_table_privilege('ro_audit', 'drivers', 'TRUNCATE') AS drivers_truncate;
```

### 4.6 Verify No DDL Privileges

```sql
-- Must all return false
SELECT 
  has_schema_privilege('ro_audit', 'public', 'CREATE') AS schema_create,
  has_database_privilege('ro_audit', 'neondb', 'CREATE') AS db_create,
  has_database_privilege('ro_audit', 'neondb', 'TEMP') AS db_temp;
```

### 4.7 Test Actual SELECT Queries

```sql
-- Test actual data access (run as ro_audit role)
SET ROLE ro_audit;

-- Should work
SELECT count(*) FROM users;
SELECT count(*) FROM admins;
SELECT count(*) FROM drivers;
SELECT count(*) FROM password_reset_tokens;
SELECT count(*) FROM otp_verifications;

-- Should fail (if attempted)
-- INSERT INTO users (...) VALUES (...); -- Should error: permission denied
-- UPDATE users SET ...; -- Should error: permission denied

RESET ROLE;
```

### 4.8 Verify Default Privileges

```sql
SELECT 
  defaclobjtype,
  defaclnamespace::regnamespace AS schema_name,
  defaclrole::regrole AS role_name,
  defaclacl
FROM pg_default_acl
WHERE defaclrole = 'ro_audit'::regrole
  AND defaclnamespace = 'public'::regnamespace;
```

---

## 5. PASSWORD MANAGEMENT

### 5.1 Secure Password Setting (Neon Console)

```bash
# Option 1: Via Neon Console (recommended)
# 1. Go to Neon Console → Project → Branches → production
# 2. Click "Connection Details" → "Edit" on role
# 3. Set password for ro_audit

# Option 2: Via SQL (if password already known/generated securely)
-- ALTER ROLE ro_audit WITH PASSWORD '<secure-password>';
-- DO NOT store password in this script or version control
```

### 5.2 Connection String Format

```
postgresql://ro_audit:<password>@ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require
```

---

## 6. REVOCATION PLAN (IF COMPROMISED)

```sql
-- Emergency revocation
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM ro_audit;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM ro_audit;
REVOKE USAGE ON SCHEMA public FROM ro_audit;
REVOKE CONNECT ON DATABASE neondb FROM ro_audit;
ALTER ROLE ro_audit NOLOGIN;
-- DROP ROLE ro_audit; -- Only after all connections terminated
```

---

## 7. APPROVAL CHECKLIST

| Step | Description | Reviewer | Approved |
|------|-------------|----------|----------|
| 1 | Existing roles inspected | DBA | ⬜ |
| 2 | No existing read-only role found | DBA | ⬜ |
| 3 | ro_audit role creation SQL reviewed | DBA + Security | ⬜ |
| 4 | Permission grants reviewed (SELECT only) | DBA + Security | ⬜ |
| 5 | No write/DDL privileges granted | Security | ⬜ |
| 6 | Default privileges configured | DBA | ⬜ |
| 6 | Password set via Neon Console (not in script) | Security | ⬜ |
| 7 | Connection string tested with ro_audit | DBA | ⬜ |
| 8 | Verification queries all pass | DBA | ⬜ |
| 9 | Emergency revocation plan documented | DBA | ⬜ |

---

## 8. EXECUTION ORDER (WHEN APPROVED)

```sql
-- 1. Create role (password set separately)
CREATE ROLE ro_audit WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 5;

-- 2. Grant database connect
GRANT CONNECT ON DATABASE neondb TO ro_audit;

-- 3. Grant schema usage
GRANT USAGE ON SCHEMA public TO ro_audit;

-- 4. Grant SELECT on all existing tables
GRANT SELECT ON ALL TABLES IN SCHEMA public TO ro_audit;

-- 5. Grant SELECT on all sequences
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO ro_audit;

-- 6. Set default privileges for future objects
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO ro_audit;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON SEQUENCES TO ro_audit;

-- 7. Set statement timeout (optional)
ALTER ROLE ro_audit SET statement_timeout = '30s';

-- 8. Password set via Neon Console (not in script)

-- 9. Run verification queries (Section 4)
```

---

## 8. DOCUMENT CONTROL

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-11-06 | Audit Pipeline | Initial plan |

---

**THIS PLAN IS FOR REVIEW ONLY. NO SQL SHOULD BE EXECUTED ON PRODUCTION UNTIL EXPLICIT APPROVAL IS GIVEN BY DBA AND SECURITY TEAM.**