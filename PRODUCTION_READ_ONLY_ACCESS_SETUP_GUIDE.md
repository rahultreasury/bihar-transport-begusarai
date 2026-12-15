# PRODUCTION_READ_ONLY_ACCESS_SETUP_GUIDE.md

**Document Version:** 1.0  
**Classification:** INTERNAL — NEON CONSOLE READ-ONLY ACCESS SETUP  
**Target:** Production branch `production` (ID: `br-round-sunset-azup1k92`)  
**Database:** `neondb`  
**Generated:** 2026-11-06T13:30:00Z  
**Status:** GUIDE — FOR USER EXECUTION VIA NEON CONSOLE

---

## 1. CONNECTIVITY DIAGNOSTICS

### 1.1 Prerequisites Checklist

| Item | Verification Method | Expected |
|------|---------------------|----------|
| Neon Console access | Login at https://console.neon.tech | ✅ Access granted |
| Project visibility | Project "Bihar Transport" visible | ✅ Project listed |
| Branch visibility | Branch `production` (`br-round-sunset-azup1k92`) visible | ✅ Branch listed |
| Compute status | Branch shows "Active" or "Idle" (not "Suspended") | ✅ Active |
| Endpoint reachability | `nslookup ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech` | IP resolves |

### 1.2 Diagnostic Steps (Run in Terminal)

```bash
# 1. DNS Resolution
nslookup ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech
nslookup ep-red-butterfly-azmswhcg.c-3.ap-southeast-1.aws.neon.tech

# 2. TCP Connectivity (port 5432)
nc -zv ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech 5432
nc -zv ep-red-butterfly-azmswhcg.c-3.ap-southeast-1.aws.neon.tech 5432

# 3. SSL Connectivity Test
openssl s_client -connect ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech:5432 -servername ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech < /dev/null

# 4. PostgreSQL Protocol Test (if credentials available)
# psql "postgresql://user:pass@host:5432/neondb?sslmode=require" -c "SELECT 1"
```

### 1.3 Neon Compute Status Interpretation

| Console Status | Meaning | Action |
|----------------|---------|--------|
| **Active** | Compute running, accepting connections | ✅ Ready |
| **Idle** | Compute suspended, auto-wakes on connection | ✅ Will auto-wake |
| **Suspended** | Compute stopped, manual resume required | ⚠️ Click "Resume" |
| **Error** | Compute failed | 🔴 Check Neon status page |

**Note:** P1001 "Can't reach database server" typically means:
- Compute suspended (auto-wake on first connection)
- Network/firewall blocking port 5432
- Incorrect hostname (verify in Neon Console → Connection Details)

---

## 2. READ-ONLY ROLE PROVISIONING REVIEW

### 2.1 Target Role Specification

| Attribute | Value | Rationale |
|-----------|-------|-----------|
| **Role Name** | `ro_audit` | Dedicated, identifiable |
| **LOGIN** | YES | Must connect directly |
| **SUPERUSER** | NO | No elevated privileges |
| **CREATEDB** | NO | Cannot create databases |
| **CREATEROLE** | NO | Cannot create roles |
| **INHERIT** | NO | Explicit grants only |
| **REPLICATION** | NO | No replication access |
| **BYPASSRLS** | NO | Respect row-level security |
| **CONNECTION LIMIT** | 5 | Prevent resource exhaustion |

### 2.2 Required Permissions

| Object | Privilege | Scope |
|--------|-----------|-------|
| Database `neondb` | `CONNECT` | Required for connection |
| Schema `public` | `USAGE` | Required to access tables |
| All tables in `public` | `SELECT` | Read-only data access |
| All sequences in `public` | `SELECT` | Read sequence state |
| Future tables | `SELECT` (default) | Auto-grant for new tables |
| Future sequences | `SELECT` (default) | Auto-grant for new sequences |

### 2.3 Explicitly Denied (Must Verify)

| Privilege | Must Be | Verification |
|-----------|---------|--------------|
| `INSERT` on any table | DENIED | `has_table_privilege('ro_audit', 'users', 'INSERT') = false` |
| `UPDATE` on any table | DENIED | `has_table_privilege('ro_audit', 'users', 'UPDATE') = false` |
| `DELETE` on any table | DENIED | `has_table_privilege('ro_audit', 'users', 'DELETE') = false` |
| `TRUNCATE` on any table | DENIED | `has_table_privilege('ro_audit', 'users', 'TRUNCATE') = false` |
| `CREATE` on schema | DENIED | `has_schema_privilege('ro_audit', 'public', 'CREATE') = false` |
| `CREATE` on database | DENIED | `has_database_privilege('ro_audit', 'neondb', 'CREATE') = false` |
| Role membership in superuser roles | NONE | No `pg_auth_members` link to superuser roles |

### 2.4 Schema Considerations

| Object Type | Action |
|-------------|--------|
| Tables in `public` | `GRANT SELECT ON ALL TABLES IN SCHEMA public TO ro_audit` |
| Sequences in `public` | `GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO ro_audit` |
| Future tables | `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO ro_audit` |
| Future sequences | `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON SEQUENCES TO ro_audit` |
| RLS-enabled tables | Ensure policies allow `SELECT` for `ro_audit` or grant `BYPASSRLS` (requires approval) |
| Views in `public` | `GRANT SELECT` automatically included with tables grant |

### 2.5 Ownership Protection

| Protection | Implementation |
|-------------|----------------|
| `ro_audit` owns no objects | Role created with `NOSUPERUSER NOCREATEDB NOCREATEROLE` |
| No `SECURITY DEFINER` functions owned by `ro_audit` | Verify: `SELECT * FROM pg_proc WHERE proowner = 'ro_audit'::regrole` |
| No `SECURITY DEFINER` functions grant elevated access to `ro_audit` | Review function definitions |

---

## 3. NEON CONSOLE STEP-BY-STEP INSTRUCTIONS

### 3.1 Access Production Branch

1. Open https://console.neon.tech
2. Select project **"Bihar Transport"**
3. In left sidebar, click **Branches**
4. Find branch **`production`** (ID: `br-round-sunset-azup1k92`)
5. Click the branch name to open branch details
6. Verify **Compute status** shows "Active" or "Idle"
   - If "Suspended": Click **Resume** and wait 10-30 seconds

### 3.2 Open SQL Editor

1. In branch details, click **SQL Editor** (left sidebar or top tab)
2. Verify database dropdown shows **`neondb`**
3. Verify role dropdown shows **`neondb_owner`** (or your current role)

### 3.3 Inspect Existing Roles

**Run in SQL Editor:**
```sql
-- List all non-system roles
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
```

**Check for existing read-only roles:**
```sql
SELECT rolname FROM pg_roles 
WHERE rolname IN ('ro_audit', 'readonly', 'ro_user', 'audit_user', 'reporting')
   OR rolname LIKE '%readonly%' OR rolname LIKE '%audit%';
```

**Check role memberships:**
```sql
SELECT 
  mem.rolname AS member,
  r.rolname AS role
FROM pg_auth_members m
JOIN pg_roles r ON r.oid = m.roleid
JOIN pg_roles mem ON mem.oid = m.member
WHERE r.rolname NOT LIKE 'pg_%' AND mem.rolname NOT LIKE 'pg_%'
ORDER BY r.rolname, mem.rolname;
```

### 3.4 Verify Current Permissions (Before Changes)

```sql
-- Current user's table privileges
SELECT 
  t.relname AS table_name,
  has_table_privilege(current_user, t.relname, 'SELECT') AS select,
  has_table_privilege(current_user, t.relname, 'INSERT') AS insert,
  has_table_privilege(current_user, t.relname, 'UPDATE') AS update,
  has_table_privilege(current_user, t.relname, 'DELETE') AS delete,
  has_table_privilege(current_user, t.relname, 'TRUNCATE') AS truncate
FROM pg_class t
JOIN pg_namespace n ON n.oid = t.relnamespace
WHERE n.nspname = 'public' AND t.relkind = 'r'
ORDER BY t.relname;

-- Default privileges
SELECT defaclobjtype, defaclnamespace::regnamespace AS schema, defaclrole::regrole AS role, defaclacl
FROM pg_default_acl WHERE defaclnamespace = 'public'::regnamespace;
```

### 3.5 Provision ro_audit Role (AFTER APPROVAL)

**Step 1: Create Role (password set separately)**
```sql
-- Run in SQL Editor as neondb_owner or superuser
CREATE ROLE ro_audit WITH
  LOGIN
  NOSUPERUSER
  NOCREATEDB
  NOCREATEROLE
  NOINHERIT
  NOREPLICATION
  NOBYPASSRLS
  CONNECTION LIMIT 5;
```

**Step 2: Set Password (via Neon Console UI — NOT in SQL)**
1. In Neon Console → Branches → production → **Roles** tab
2. Find `ro_audit` in the list
3. Click **Edit** (pencil icon)
4. Enter a strong password (generate with password manager)
5. Save — password stored securely in Neon, never in SQL

**Step 3: Grant Permissions**
```sql
-- Database connect
GRANT CONNECT ON DATABASE neondb TO ro_audit;

-- Schema usage
GRANT USAGE ON SCHEMA public TO ro_audit;

-- SELECT on all existing tables
GRANT SELECT ON ALL TABLES IN SCHEMA public TO ro_audit;

-- SELECT on all existing sequences
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO ro_audit;

-- Default privileges for future objects
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO ro_audit;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON SEQUENCES TO ro_audit;

-- Statement timeout
ALTER ROLE ro_audit SET statement_timeout = '30s';
```

### 3.6 Verify Permissions (Run as neondb_owner)

```sql
-- Verify role attributes
SELECT rolname, rolcanlogin, rolsuper, rolcreaterole, rolcreatedb, rolconnlimit
FROM pg_roles WHERE rolname = 'ro_audit';

-- Verify database connect
SELECT has_database_privilege('ro_audit', 'neondb', 'CONNECT') AS can_connect;

-- Verify schema usage
SELECT has_schema_privilege('ro_audit', 'public', 'USAGE') AS can_usage;

-- Verify SELECT on critical tables
SELECT 
  has_table_privilege('ro_audit', 'users', 'SELECT') AS users_select,
  has_table_privilege('ro_audit', 'admins', 'SELECT') AS admins_select,
  has_table_privilege('ro_audit', 'drivers', 'SELECT') AS drivers_select,
  has_table_privilege('ro_audit', 'password_reset_tokens', 'SELECT') AS pwd_tokens_select,
  has_table_privilege('ro_audit', 'otp_verifications', 'SELECT') AS otp_select;

-- Verify write denied
SELECT 
  has_table_privilege('ro_audit', 'users', 'INSERT') AS users_insert,
  has_table_privilege('ro_audit', 'users', 'UPDATE') AS users_update,
  has_table_privilege('ro_audit', 'users', 'DELETE') AS users_delete,
  has_table_privilege('ro_audit', 'users', 'TRUNCATE') AS users_truncate;

-- Verify DDL denied
SELECT 
  has_schema_privilege('ro_audit', 'public', 'CREATE') AS schema_create,
  has_database_privilege('ro_audit', 'neondb', 'CREATE') AS db_create;

-- Verify no superuser membership
SELECT 
  mem.rolname AS member,
  r.rolname AS role
FROM pg_auth_members m
JOIN pg_roles r ON r.oid = m.roleid
JOIN pg_roles mem ON mem.oid = m.member
WHERE mem.rolname = 'ro_audit' AND r.rolsuper = true;
```

### 3.7 Retrieve Connection Details (No Credentials Exposed)

In Neon Console:
1. Go to **Branches** → **production** → **Connection Details**
2. Select role **`ro_audit`** from dropdown
3. Copy the **connection string** (password masked)
3. Save connection string securely (password stored in Neon, not visible)

Connection string format (password hidden in console):
```
postgresql://ro_audit:********@ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require
```

---

## 4. TROUBLESHOOTING

### 4.1 Common Issues

| Symptom | Cause | Resolution |
|---------|-------|------------|
| `P1001: Can't reach database server` | Compute suspended | Resume compute in Neon Console; wait 30s |
| `P1001` after resume | Cold start delay | Wait 30-60s; retry |
| `28P01: invalid password` | Wrong password | Verify password in Neon Console → Roles |
| `42501: permission denied` | Missing grants | Re-run grant statements as owner |
| `42501: permission denied for sequence` | Missing sequence grants | `GRANT SELECT ON ALL SEQUENCES...` |
| `28000: no pg_hba.conf entry` | IP not allowed | Neon handles via SSL; check `sslmode=require` |
| `28000: role "ro_audit" does not exist` | Role not created | Create role first |
| `42501: must be owner of database` | Insufficient privileges | Run as `neondb_owner` or superuser |

### 4.2 Verification Checklist (Post-Provisioning)

| Check | Query | Expected |
|-------|-------|----------|
| Role exists | `SELECT 1 FROM pg_roles WHERE rolname='ro_audit'` | 1 row |
| Can connect | `SELECT has_database_privilege('ro_audit','neondb','CONNECT')` | `true` |
| Schema usage | `SELECT has_schema_privilege('ro_audit','public','USAGE')` | `true` |
| SELECT users | `SELECT has_table_privilege('ro_audit','users','SELECT')` | `true` |
| INSERT denied | `SELECT has_table_privilege('ro_audit','users','INSERT')` | `false` |
| UPDATE denied | `SELECT has_table_privilege('ro_audit','users','UPDATE')` | `false` |
| DELETE denied | `SELECT has_table_privilege('ro_audit','users','DELETE')` | `false` |
| TRUNCATE denied | `SELECT has_table_privilege('ro_audit','users','TRUNCATE')` | `false` |
| CREATE denied | `SELECT has_schema_privilege('ro_audit','public','CREATE')` | `false` |
| No superuser membership | (query in 3.6) | 0 rows |

### 4.3 Test Connection as ro_audit

```bash
# Using the connection string from Neon Console (with actual password)
psql "postgresql://ro_audit:<password>@ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require" -c "
  SELECT current_user, current_database();
  SELECT count(*) FROM users;
  SELECT count(*) FROM admins;
  SELECT count(*) FROM drivers;
  -- Should fail:
  -- INSERT INTO users (email, phone, password_hash, first_name, last_name) VALUES ('test','test','test','test','test');
"
```

---

## 5. SECURITY BEST PRACTICES

### 5.1 Credential Management

| Practice | Implementation |
|----------|----------------|
| Password generation | Use password manager (32+ chars, high entropy) |
| Password storage | Neon Console only (not in scripts, config, or version control) |
| Connection string sharing | Share via secure channel (1Password, Bitwarden, etc.) |
| Rotation schedule | Quarterly or per security policy |
| Access logging | Enable Neon audit logs if available |

### 5.2 Access Control

| Principle | Application |
|-----------|-------------|
| Least privilege | `ro_audit` has only SELECT on required tables |
| No inheritance | `NOINHERIT` prevents privilege escalation |
| Connection limiting | `CONNECTION LIMIT 5` prevents exhaustion |
| Statement timeout | `30s` prevents runaway queries |
| No bypass RLS | Respects row-level security policies |

### 5.3 Monitoring

| Metric | Monitoring Method |
|--------|-------------------|
| Connection count | `SELECT count(*) FROM pg_stat_activity WHERE usename='ro_audit'` |
| Query duration | `pg_stat_statements` (if enabled) |
| Failed logins | Neon Console audit logs |
| Permission changes | Audit `pg_auth_members`, `pg_class` ACLs |

---

## 6. EMERGENCY REVOCATION

If `ro_audit` is compromised:

```sql
-- 1. Immediately disable login
ALTER ROLE ro_audit NOLOGIN;

-- 2. Revoke all privileges
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM ro_audit;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM ro_audit;
REVOKE USAGE ON SCHEMA public FROM ro_audit;
REVOKE CONNECT ON DATABASE neondb FROM ro_audit;

-- 3. Terminate existing connections
SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE usename = 'ro_audit';

-- 4. (Optional) Drop role after connections terminated
-- DROP ROLE ro_audit;
```

---

## 7. APPROVAL CHECKLIST

| Step | Action | Approver | Status |
|------|--------|----------|--------|
| 1 | Production compute active | DevOps | ⬜ |
| 2 | Existing roles inspected | DBA | ⬜ |
| 3 | No existing read-only role | DBA | ⬜ |
| 4 | ro_audit SQL reviewed | DBA + Security | ⬜ |
| 5 | Permissions reviewed (SELECT only) | Security | ⬜ |
| 6 | No write/DDL privileges | Security | ⬜ |
| 7 | Password set via Neon Console | Security | ⬜ |
| 8 | Connection tested | DBA | ⬜ |
| 9 | Verification queries pass | DBA | ⬜ |
| 10 | Emergency revocation documented | DBA | ⬜ |

---

## 8. FINAL NOTES

- **Never execute provisioning SQL without explicit approval**
- **Password must be set via Neon Console UI** — never in SQL or scripts
- **Test connection with ro_audit before sharing credentials**
- **Document all permission grants in change log**
- **Schedule periodic permission reviews (quarterly)**

---

*End of Guide — For Authorized Neon Console Access Only*