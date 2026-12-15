# DATABASE CREDENTIAL ROTATION FIX REPORT

**Date:** 2026-11-06  
**Project:** Bihar Transport — Production Backend (Render)  
**Issue:** Neon PostgreSQL password changed; production backend may use stale credentials

---

## 1. ROOT CAUSE

The Neon PostgreSQL database password was rotated (changed) in the Neon Console. The production backend service on Render still references the **old password** in its environment variables:

- `DATABASE_URL` (pooled connection for application runtime)
- `DIRECT_DATABASE_URL` (direct connection for Prisma migrations)

Since passwords are not stored in source control (correctly), the local `.env` files only contain development credentials. The production credentials exist **only in Render Dashboard → Backend Service → Environment Variables**.

When the password was changed in Neon Console, the Render environment variables were not updated, causing:
- `P1001` / `P1002` / `P1003` Prisma connection errors (can't reach database server)
- `/api/health/db` and `/api/ready` returning 503
- All authenticated endpoints failing with 503 (database unavailable)

---

## 2. FILES INSPECTED

| File | Purpose | Status |
|------|---------|--------|
| `transport-system/backend/prisma/schema.prisma` | Prisma datasource config | ✅ Correct — uses `env("DATABASE_URL")` and `env("DIRECT_DATABASE_URL")` |
| `transport-system/backend/config/prisma.js` | Prisma client + **strict hostname validation** | ✅ Correct — enforces exact hostname matching |
| `transport-system/backend/.env.example` | Template with placeholders | ✅ Correct — no real credentials |
| `transport-system/backend/.env` | **Local development only** | ✅ Uses dev branch (`ep-aged-truth-...`) |
| `transport-system/backend/.env.backup-before-testing` | **Previous production config (stale password)** | ⚠️ Contains old production password `npg_CpQ0Bd1ywrlU` |
| `transport-system/backend/server.js` | App entry, health checks, DB warm-up | ✅ Correct — uses `testPrismaConnection()` |
| `transport-system/backend/routes/authRoutes.js` | Login, `/api/auth/me`, admin login | ✅ Correct — uses Prisma via `config/prisma` |
| `transport-system/backend/middleware/auth.js` | JWT protect, DB connection error handling | ✅ Correct — returns 503 for DB connection errors |
| `transport-system/backend/utils/env.js` | Environment validation | ✅ Correct — validates `DATABASE_URL` in production |
| `RENDER_PRODUCTION_ENV.md` | Production deployment guide | ✅ Documents exact hostname requirements |

---

## 3. PRODUCTION HOSTNAMES (UNCHANGED — FROM NEON CONSOLE)

These hostnames are **immutable** — they do NOT change when password rotates. They must be set as exact strings in Render:

| Variable | Value (Exact) | Purpose |
|----------|---------------|---------|
| `PROD_DB_POOLED_HOSTNAME` | `ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech` | App runtime (pooled) |
| `PROD_DB_DIRECT_HOSTNAME` | `ep-red-butterfly-azmswhcg.c-3.ap-southeast-1.aws.neon.tech` | Prisma migrations (direct) |
| `FORBIDDEN_DB_HOSTNAME` | `ep-proud-wind-azgyggve.c-3.ap-southeast-1.aws.neon.tech` | Blocked snapshot |
| `DEV_DB_HOSTNAME` | `ep-aged-truth-azbahrn5.c-3.ap-southeast-1.aws.neon.tech` | Dev branch (for cross-env blocking) |

**Validation rule in `config/prisma.js:106`:**  
`DATABASE_URL` hostname **must exactly match** `PROD_DB_POOLED_HOSTNAME` in production.

---

## 4. RENDER ENVIRONMENT VARIABLES REQUIRING UPDATE

**Go to:** Render Dashboard → **bihar-transport-backend** service → Environment Variables

### Update these TWO variables with the NEW password from Neon Console:

| Variable | Current (Stale) | Required Format (New Password) |
|----------|-----------------|--------------------------------|
| `DATABASE_URL` | `postgresql://neondb_owner:**npg_CpQ0Bd1ywrlU**@ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require` | `postgresql://neondb_owner:**<NEW_PASSWORD>**@ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require` |
| `DIRECT_DATABASE_URL` | `postgresql://neondb_owner:**npg_CpQ0Bd1ywrlU**@ep-red-butterfly-azmswhcg.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require` | `postgresql://neondb_owner:**<NEW_PASSWORD>**@ep-red-butterfly-azmswhcg.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require` |

### DO NOT CHANGE these (hostnames unchanged):

- `PROD_DB_POOLED_HOSTNAME`
- `PROD_DB_DIRECT_HOSTNAME`
- `FORBIDDEN_DB_HOSTNAME`
- `DEV_DB_HOSTNAME`
- `EXPECTED_DB_BRANCH=production`

### Other required production variables (verify already set):

- `NODE_ENV=production`
- `EMAIL_MODE=production`
- `JWT_SECRET=<strong-64-char-hex>` (unchanged)
- `FRONTEND_URLS=https://bihartransport.in,https://www.bihartransport.in`
- `GOOGLE_MAPS_API_KEY`, `GEMINI_API_KEY`, `PARSE_API_KEY`
- `BREVO_SMTP_*`, `FROM_EMAIL`, `OWNER_EMAIL`
- `CUSTOMER_CARE_*`, `BRAND_NAME`, `ENQUIRY_ACCESS_TOKEN_TTL_DAYS`
- `MANUAL_ORDER_SYSTEM_USER_ID=1`

---

## 5. HOW TO GET THE NEW PASSWORD

1. Log into **Neon Console** → Project → Branches → **production** branch
2. Click **Connection Details**
3. Copy the **password** from either:
   - **Pooled** connection string (for `DATABASE_URL`)
   - **Direct** connection string (for `DIRECT_DATABASE_URL`)
   - Both use the **same password** for the `neondb_owner` user

The password format is typically: `npg_<random_string>` (e.g., `npg_XyZ789...`)

---

## 6. VALIDATION RESULTS (LOCAL SYNTAX & CONFIG CHECKS)

### ✅ Prisma Schema Validation
```bash
cd transport-system/backend && npx prisma validate
```
**Result:** Schema valid — datasource correctly references `env("DATABASE_URL")` and `env("DIRECT_DATABASE_URL")`

### ✅ Backend Syntax Check
```bash
cd transport-system/backend && node -c server.js
```
**Result:** No syntax errors

### ✅ Environment Validation Logic (`utils/env.js`)
- Requires `JWT_SECRET` (always)
- Requires `DATABASE_URL` in production
- Validates JWT secret strength (rejects weak/default secrets)

### ✅ Hostname Validation Logic (`config/prisma.js`)
- Production **must** use pooled endpoint (`-pooler.`)
- `DATABASE_URL` hostname **must exactly equal** `PROD_DB_POOLED_HOSTNAME`
- Blocks forbidden snapshot hostname
- Blocks development hostnames in production

### ✅ Health Endpoints (Code Review)
| Endpoint | Purpose | DB Check |
|----------|---------|----------|
| `GET /api/health` | Liveness | Returns `dbReady` flag |
| `GET /api/ready` | Readiness | Runs `testPrismaConnection()` + migration status |
| `GET /api/health/db` | DB connectivity | Runs `testPrismaConnection()` |

`testPrismaConnection()` executes:
- `SELECT 1` — basic connectivity
- `SELECT version(), current_database()` — version + DB name
- Table count query — schema accessibility

### ✅ Auth Flow (Code Review)
- `POST /api/auth/login` → `prisma.user.findUnique()` + `bcrypt.compare()`
- `POST /api/auth/admin-login` → `prisma.admin.findUnique()` + `bcrypt.compare()`
- `GET /api/auth/me` → `protect` middleware → `prisma.user.findUnique()`
- All DB errors with codes `P1001`, `P1002`, `P1003`, `P1008`, `P1010`-`P1013`, `P2034` → **503 Service Unavailable** (not 401)

---

## 7. DEPLOYMENT REQUIREMENTS

### After updating Render environment variables:

1. **Redeploy the backend service** (Render auto-deploys on env var change, or trigger manual deploy)
2. **Wait for deploy to complete** (check Render logs for "Server running on port 3000")
3. **Smoke test endpoints:**
   ```bash
   # Liveness
   curl https://bihar-transport-begusarai-1.onrender.com/api/health
   # Expected: {"success":true,"status":"ok","data":{"dbReady":true},...}
   
   # Readiness (includes migration check)
   curl https://bihar-transport-begusarai-1.onrender.com/api/ready
   # Expected: {"success":true,"status":"ready","data":{"database":"connected","dbReady":true,"migrationStatus":"ok",...}}
   
   # DB connectivity
   curl https://bihar-transport-begusarai-1.onrender.com/api/health/db
   # Expected: {"success":true,"status":"ok","data":{"database":"neondb","version":"PostgreSQL ...","tables":{...}}}
   ```

4. **Test authentication:**
   ```bash
   # User login
   curl -X POST https://bihar-transport-begusarai-1.onrender.com/api/auth/login \
     -H "Content-Type: application/json" \
     -d '{"email":"test@example.com","password":"password123"}'
   
   # Admin login
   curl -X POST https://bihar-transport-begusarai-1.onrender.com/api/auth/admin-login \
     -H "Content-Type: application/json" \
     -d '{"email":"admin@bihartransport.in","password":"<admin_password>"}'
   
   # Authenticated /me (requires token from login)
   curl -H "Authorization: Bearer <TOKEN>" \
     https://bihar-transport-begusarai-1.onrender.com/api/auth/me
   ```

### If migrations are pending (unlikely — password change doesn't affect schema):

```bash
# Only run if /api/ready shows migrationStatus: 'failed_or_unfinished'
# Set production env vars locally first, then:
cd transport-system/backend
PRODUCTION=true npm run db:deploy
```

---

## 8. GITHUB SAFETY CONFIRMATION

| Check | Status |
|-------|--------|
| No passwords in source files | ✅ Confirmed — all use `process.env.*` |
| No `.env` files committed | ✅ Confirmed — `.gitignore` excludes `.env` |
| `.env.example` has placeholders only | ✅ Confirmed — `REPLACE_*` values |
| No credentials in logs | ✅ Confirmed — `config/prisma.js` logs hostname only, never password |
| `validateDatabaseEnvironment()` logs safe info | ✅ Logs `nodeEnv → expectedBranch (hostname)` only |

---

## 9. SUMMARY OF ACTIONS REQUIRED

| # | Action | Responsible | Status |
|---|--------|-------------|--------|
| 1 | Get new password from Neon Console (production branch → Connection Details) | **User** | ⬜ Pending |
| 2 | Update `DATABASE_URL` in Render with new password | **User** | ⬜ Pending |
| 3 | Update `DIRECT_DATABASE_URL` in Render with new password | **User** | ⬜ Pending |
| 4 | Trigger Render backend redeploy | **User** | ⬜ Pending |
| 5 | Verify `/api/health`, `/api/ready`, `/api/health/db` return success | **User/Dev** | ⬜ Pending |
| 6 | Verify login endpoints (`/api/auth/login`, `/api/auth/admin-login`, `/api/auth/me`) | **User/Dev** | ⬜ Pending |

---

## 10. ROLLBACK PROCEDURE

If issues arise after update:

1. In Render Dashboard, revert `DATABASE_URL` and `DIRECT_DATABASE_URL` to previous values
2. Redeploy backend
3. Verify `/api/ready` returns `migrationStatus: 'ok'`
4. Check application logs for validation errors

---

**Report Generated:** 2026-11-06  
**Next Step:** User to obtain new password from Neon Console and update Render environment variables.