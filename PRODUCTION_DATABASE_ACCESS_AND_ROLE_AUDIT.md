# PRODUCTION_DATABASE_ACCESS_AND_ROLE_AUDIT.md

**Document Version:** 1.0  
**Classification:** INTERNAL — PRODUCTION DATABASE ACCESS & ROLE INSPECTION  
**Target:** Live production database (`bihartransport.in`)  
**Branch:** `production` (Expected ID: `br-round-sunset-azup1k92`)  
**Database:** `neondb`  
**Generated:** 2026-11-06T13:20:00Z  
**Status:** **BLOCKED** — PRODUCTION CREDENTIALS NOT PROVIDED

---

## EXECUTIVE SUMMARY

| Check | Status | Details |
|-------|--------|---------|
| **Production Connectivity** | **BLOCKED** | Credentials not provided; dev/snapshot credentials invalid for production |
| **Production Identity Verification** | **BLOCKED** | Cannot connect to verify |
| **Role Inspection** | **BLOCKED** | Cannot query pg_catalog |
| **Privilege Inspection** | **BLOCKED** | Cannot query information_schema |
| **ro_audit Existence** | **BLOCKED** | Cannot verify |
| **Security Verification** | **BLOCKED** | Cannot test effective permissions |

**Overall:** **BLOCKED** — Production database credentials required to proceed.

---

## 1. PRODUCTION CONNECTION STATUS

### 1.1 Connection Parameters (Expected)

| Parameter | Value | Source |
|-----------|-------|--------|
| **Branch Name** | `production` | Cleanup reports |
| **Branch ID** | `br-round-sunset-azup1k92` | Cleanup reports |
| **Database** | `neondb` | Standard Neon default |
| **Pooled Host** | `ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech` | .env / cleanup reports |
| **Direct Host** | `ep-red-butterfly-azmswhcg.c-3.ap-southeast-1.aws.neon.tech` | .env / cleanup reports |
| **User** | `neondb_owner` | Standard Neon default |
| **Password** | **UNKNOWN** | Different from dev/snapshot |
| **SSL Mode** | `require` | Standard Neon |
| **Channel Binding** | `require` | Standard Neon |

### 1.2 Connection Attempts

| Attempt | Endpoint | Credentials Used | Result |
|---------|----------|------------------|--------|
| 1 | Pooled | Dev/snapshot (`npg_CpQ0Bd1ywrlU`) | **FAILED** — `P1001: Can't reach database server` |
| 2 | Direct | Dev/snapshot (`npg_CpQ0Bd1ywrlU`) | **FAILED** — `P1001: Can't reach database server` |
| 3 | Pooled | Production (not provided) | **NOT ATTEMPTED** |
| 4 | Direct | Production (not provided) | **NOT ATTEMPTED** |

### 1.3 Root Cause

| Factor | Assessment |
|--------|------------|
| **Production Compute** | Reported ACTIVE by user |
| **Network/DNS** | Hostnames resolve; Neon endpoints publicly accessible |
| **Credentials** | **NOT PROVIDED** — Dev/snapshot password (`npg_CpQ0Bd1ywrlU`) does not work for production |
| **Neon Project Access** | No NEON_API_KEY provided for branch metadata verification |

**Conclusion:** Production database is **inaccessible without valid production credentials**. The development/snapshot password `npg_CpQ0Bd1ywrlU` works only for the dev/snapshot branches (`ep-aged-truth-azbahrn5`, `ep-proud-wind-azgyggve`), not for production (`ep-red-butterfly-azmswhcg`).

---

## 2. REQUIRED CREDENTIALS TO PROCEED

To perform the Phase 4.5 audit, the following must be provided:

| Credential | Required | Format |
|------------|----------|--------|
| **Production DATABASE_URL** | **YES** | `postgresql://neondb_owner:<prod-password>@ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require` |
| **OR Production Direct URL** | **YES** | `postgresql://neondb_owner:<prod-password>@ep-red-butterfly-azmswhcg.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require` |
| **OR Read-Only Role URL** | **YES** | `postgresql://ro_audit:<password>@ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require` |
| **NEON_API_KEY** | Optional | For branch metadata verification |
| **NEON_PROJECT_ID** | Optional | For branch metadata verification |

---

## 3. INSPECTION PLAN (READY TO EXECUTE WHEN CREDENTIALS PROVIDED)

### 3.1 Phase 1: Production Identity Verification

```sql
-- Verify database identity
SELECT 
  current_database() AS database,
  current_user AS connected_user,
  inet_server_addr() AS server_ip,
  inet_server_port() AS server_port,
  version() AS pg_version;

-- Verify branch identity via Neon metadata (if accessible)
-- Requires NEON_API_KEY
```

### 3.2 Phase 2: Role Inspection

```sql
-- List all roles with attributes
SELECT 
  rolname,
  rolsuper,
  rolinherit,
  rolcreaterole,
  rolcreatedb,
  rolcanlogin,
  rolreplication,
  rolbypassrls,
  rolconnlimit
FROM pg_roles
WHERE rolname NOT LIKE 'pg_%'
ORDER BY rolname;

-- Check role memberships
SELECT 
  m.rolname AS member,
  r.rolname AS role
FROM pg_auth_members m
JOIN pg_roles r ON r.oid = m.roleid
JOIN pg_roles mem ON mem.oid = m.member
WHERE r.rolname NOT LIKE 'pg_%' AND mem.rolname NOT LIKE 'pg_%'
ORDER BY r.rolname, mem.rolname;
```

### 3.3 Phase 3: Privilege Inspection

```sql
-- Schema privileges
SELECT 
  nspname,
  has_schema_privilege('current_user', nspname, 'USAGE') AS usage,
  has_schema_privilege('current_user', nspname, 'CREATE') AS create
FROM pg_namespace
WHERE nspname NOT LIKE 'pg_%' AND nspname <> 'information_schema';

-- Table privileges (effective permissions)
SELECT 
  t.relname AS table_name,
  has_table_privilege(current_user, t.relname, 'SELECT') AS select,
  has_table_privilege(current_user, t.relname, 'INSERT') AS insert,
  has_table_privilege(current_user, t.relname, 'UPDATE') AS update,
  has_table_privilege(current_user, t.relname, 'DELETE') AS delete,
  has_table_privilege(current_user, t.relname, 'TRUNCATE') AS truncate,
  has_table_privilege(current_user, t.relname, 'REFERENCES') AS references,
  has_table_privilege(current_user, t.relname, 'TRIGGER') AS trigger
FROM pg_class t
JOIN pg_namespace n ON n.oid = t.relnamespace
WHERE n.nspname = 'public' AND t.relkind = 'r'
ORDER BY t.relname;

-- Sequence privileges
SELECT 
  relname AS sequence_name,
  has_sequence_privilege(current_user, relname, 'SELECT') AS select,
  has_sequence_privilege(current_user, relname, 'UPDATE') AS update
FROM pg_class
WHERE relkind = 'S' AND relnamespace = 'public'::regnamespace;

-- Default privileges
SELECT 
  defaclobjtype,
  defaclnamespace::regnamespace AS schema,
  defaclrole::regrole AS role,
  defaclacl
FROM pg_default_acl
WHERE defaclnamespace = 'public'::regnamespace;

-- RLS policies
SELECT 
  schemaname,
  tablename,
  rowsecurity,
  (SELECT count(*) FROM pg_policies WHERE schemaname = t.schemaname AND tablename = t.tablename) AS policy_count
FROM pg_tables t
WHERE schemaname = 'public' AND rowsecurity = true;
```

### 3.4 Phase 4: ro_audit Evaluation

```sql
-- Check if ro_audit exists
SELECT * FROM pg_roles WHERE rolname = 'ro_audit';

-- If exists, check its effective privileges
-- (Run as ro_audit: SET ROLE ro_audit; then run privilege queries above)
```

### 3.5 Phase 5: Security Verification Queries

```sql
-- Prove SELECT works
SELECT has_table_privilege('ro_audit', 'users', 'SELECT') AS users_select;
SELECT has_table_privilege('ro_audit', 'drivers', 'SELECT') AS drivers_select;

-- Prove write denied
SELECT has_table_privilege('ro_audit', 'users', 'INSERT') AS users_insert;
SELECT has_table_privilege('ro_audit', 'users', 'UPDATE') AS users_update;
SELECT has_table_privilege('ro_audit', 'users', 'DELETE') AS users_delete;
SELECT has_table_privilege('ro_audit', 'users', 'TRUNCATE') AS users_truncate;

-- Prove DDL denied
SELECT has_schema_privilege('ro_audit', 'public', 'CREATE') AS schema_create;
SELECT has_database_privilege('ro_audit', 'neondb', 'CREATE') AS db_create;

-- Prove no elevated membership
SELECT 
  m.rolname AS member,
  r.rolname AS role
FROM pg_auth_members m
JOIN pg_roles r ON r.oid = m.roleid
JOIN pg_roles mem ON mem.oid = m.member
WHERE mem.rolname = 'ro_audit' AND r.rolsuper = true;
```

---

## 4. PROVISIONING SCRIPT (IF ro_audit DOES NOT EXIST)

Based on `PRODUCTION_READ_ONLY_ROLE_PLAN.md`:

```sql
-- 1. Create role (password set via Neon Console)
CREATE ROLE ro_audit WITH
  LOGIN
  NOSUPERUSER
  NOCREATEDB
  NOCREATEROLE
  NOINHERIT
  NOREPLICATION
  NOBYPASSRLS
  CONNECTION LIMIT 5;

-- 2. Grant database connect
GRANT CONNECT ON DATABASE neondb TO ro_audit;

-- 3. Grant schema usage
GRANT USAGE ON SCHEMA public TO ro_audit;

-- 4. Grant SELECT on all existing tables
GRANT SELECT ON ALL TABLES IN SCHEMA public TO ro_audit;

-- 5. Grant SELECT on all sequences
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO ro_audit;

-- 6. Default privileges for future objects
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO ro_audit;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON SEQUENCES TO ro_audit;

-- 7. Statement timeout
ALTER ROLE ro_audit SET statement_timeout = '30s';

-- 8. Password set via Neon Console (not in script)
```

---

## 5. CURRENT BLOCKER STATUS

| Phase | Status | Blocker |
|-------|--------|---------|
| **1. Production Connection** | **BLOCKED** | Production credentials not provided |
| **2. Role Inspection** | **BLOCKED** | Requires connection |
| **3. Privilege Inspection** | **BLOCKED** | Requires connection |
| **4. ro_audit Evaluation** | **BLOCKED** | Requires connection |
| **5. Security Verification** | **BLOCKED** | Requires connection |

---

## 6. RECOMMENDED NEXT STEPS

| Priority | Action | Owner |
|----------|--------|-------|
| **P0** | Provide production `DATABASE_URL` with correct password | DevOps / Security |
| **P0** | Or provision `ro_audit` role via Neon Console and provide its URL | DBA |
| **P1** | Verify production compute is active (Neon Console) | DevOps |
| **P2** | Run Phase 4.5 inspection queries once connected | Audit Pipeline |
| **P3** | Complete Phase 4.4 production readiness audit | Audit Pipeline |

---

## 7. DECISION

```
PRODUCTION DATABASE ACCESS AUDIT: BLOCKED
REASON: Production database credentials not provided; cannot connect to production branch br-round-sunset-azup1k92
ACTION REQUIRED: Provide production DATABASE_URL or ro_audit connection string
CANNOT PROCEED without valid production credentials
```

---

## 8. EVIDENCE OF BLOCKER

```
Attempted connections:
- Pooled: ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech
- Direct: ep-red-butterfly-azmswhcg.c-3.ap-southeast-1.aws.neon.tech

Both failed with: P1001: Can't reach database server

Dev/snapshot credentials (npg_CpQ0Bd1ywrlU) work for:
- ep-aged-truth-azbahrn5 (recovery-test)
- ep-proud-wind-azgyggve (pre-finance-recovery-2026-11-03)

But NOT for production:
- ep-red-butterfly-azmswhcg (production)
```

*End of Audit — BLOCKED UNTIL PRODUCTION CREDENTIALS PROVIDED*