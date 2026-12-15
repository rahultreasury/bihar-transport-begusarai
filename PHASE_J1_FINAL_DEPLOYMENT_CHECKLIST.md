# PHASE J.1 — FINAL PRE-DEPLOYMENT SAFETY REVIEW

**Bihar Transport — Production Deployment Readiness**
**Date:** 2026-11-03
**Status:** READ-ONLY review. No deployments, no modifications, no secret exposure.

---

## 1. Frontend and Backend URL Verification

### Frontend Configuration

| Setting | Value | Source |
|---------|-------|--------|
| `VITE_API_URL` | `https://bihar-transport-begusarai-1.onrender.com/api` | `frontend/.env.production` line 2 |
| `VITE_GOOGLE_MAPS_API_KEY` | (present) | `frontend/.env.production` line 3 |
| `VITE_CUSTOMER_CARE_PHOTO` | `/assets/customer-care.png` | `frontend/.env.production` line 10 |
| Frontend port | 5173 | `vite.config.js` line 8 |
| Vite proxy | `/api` → `http://localhost:3000` | `vite.config.js` lines 9-13 (dev only) |
| Build output | `dist/` | Vite default |

**Production API resolution:** In production (`NODE_ENV=production`), `import.meta.env.DEV` is false, so `API_URL` = `VITE_API_URL` = `https://bihar-transport-begusarai-1.onrender.com/api`. The Vite proxy only applies in development.

### Backend Configuration

| Setting | Value | Source |
|---------|-------|--------|
| `DATABASE_URL` | `ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb` | `backend/.env` line 23 |
| `DIRECT_DATABASE_URL` | `ep-red-butterfly-azmswhcg.c-3.ap-southeast-1.aws.neon.tech/neon.tech/neondb` | `backend/.env` line 24 |
| `FRONTEND_URL` | `http://localhost:5174` | `backend/.env` line 3 |
| `NODE_ENV` | (not set locally) | `backend/.env` |
| Backend port | 3000 | `backend/.env` line 2 |

**CORS Configuration (server.js lines 118-125):**
- Development (`NODE_ENV !== 'production'`): origin `'*'`, credentials `true`
- Production (`NODE_ENV === 'production'`): origin `process.env.FRONTEND_URL || '*'`, credentials `true`

**Relationship between frontend and backend:**
- Frontend and backend are **separate Render services**
- Frontend calls backend via `VITE_API_URL` → `https://bihar-transport-begusarai-1.onrender.com/api`
- Backend CORS must allow the frontend origin via `FRONTEND_URL` env var with `credentials: true`
- **CRITICAL:** `FRONTEND_URL` in backend `.env` is `http://localhost:5174` (development). In production Render, this must be set to `https://bihar-transport-begusarai-1.onrender.com` for CORS to work.

---

## 2. Migration Guard Inspection (`scripts/migrate-guard.js`)

### Authorization Mechanism

| Mechanism | Description |
|-----------|-------------|
| Default mode (no args) | Runs `npx prisma migrate status` and reports result. No deployment. |
| `--authorize` | Status check only, requires manual deployment. Prints instructions but does not deploy. |
| `--deploy` + `PRODUCTION=true` | Runs `npx prisma migrate deploy` after status check passes. |
| `--deploy` without `PRODUCTION=true` | Blocks with error: "PRODUCTION=true required for deployment." |

### Key Safeguards

| Feature | Implemented? | Details |
|---------|-------------|---------|
| `PRODUCTION=true` required for deploy | ✅ YES | Line 178-183 blocks deploy without `PRODUCTION=true` |
| Runs Prisma migrations | ✅ YES | Line 190 runs `npx prisma migrate deploy` |
| Blocks failed migrations | ✅ YES | Lines 154-160 block if `hasFailed` is true |
| Checks pending migrations | ✅ YES | Lines 162-166 detect pending, allow with warning |
| Blocks checksum mismatches | ❌ NO | `analyzeMigrationStatus()` only checks for failed/pending/success indicators. Checksum mismatches are NOT detected. |
| Prevents unsafe operations | ✅ YES | Never runs `migrate reset`, `db push`, or auto-resolve (requirement 8) |
| Preserves exit codes | ✅ YES | Line 115-119, 146-149 preserve original exit codes |

**Assessment:** The migration guard is robust for blocking failed migrations and requiring explicit authorization. However, it does NOT detect or block checksum mismatches — this must be checked separately via `npx prisma migrate status` output review.

---

## 3. Prisma Migration State (Read-Only)

| Check | Status |
|-------|--------|
| Schema file | `prisma/schema.prisma` — `datasource.db.url = env("DATABASE_URL")`, `directUrl = env("DIRECT_DATABASE_URL")` |
| Last applied migration | `20261008130000_remove_eway_bill_government_fields` (from Phase A-E audit) |
| Unfinished migrations | None (all resolved in Phase 4) |
| Pending migrations | None |
| Failed migrations | None |
| Checksum mismatches | 10 migrations have checksum mismatches due to `IF NOT EXISTS` guards added post-application (non-blocking per application code at `server.js:436`) |

**Can production be deployed without additional schema changes?** YES. All migrations are applied. No pending migrations. No failed migrations. The database schema matches the Prisma schema as verified in Phase 4-5.

---

## 4. JWT Production Configuration

### How JWT_SECRET is Used

| File | Line | Usage |
|------|------|-------|
| `backend/middleware/auth.js:15` | `jwt.verify(token, process.env.JWT_SECRET)` | Token verification on protected routes |
| `backend/middleware/auth.js:120` | `jwt.sign({ id, type }, process.env.JWT_SECRET, ...)` | Token generation for login |

### Security Assessment

| Check | Status |
|-------|--------|
| Current local value | `btb_secret_key_2024_change_in_production` (weak default) |
| Must change for production | ✅ YES — this is a well-known weak default |
| Changing JWT_SECRET invalidates existing sessions | ✅ YES — all existing JWTs signed with old secret will fail verification on next request |

### Instructions to Generate Secure Secret (Do Not Display)

```bash
# Generate a 64-character hex secret (do not share output)
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Or 48-character base64
node -e "console.log(require('crypto').randomBytes(36).toString('base64url'))"
```

**Important:** Do not paste the generated secret into ChatGPT or any shared channel. Set it directly in the Render dashboard environment variables.

---

## 5. Email Production Readiness

### SMTP Configuration Completeness

| Setting | Value | Status |
|---------|-------|--------|
| `BREVO_SMTP_HOST` | `smtp-relay.brevo.com` | ✅ Present |
| `BREVO_SMTP_PORT` | `587` | ✅ Present |
| `BREVO_SMTP_USER` | Present | ✅ Present |
| `BREVO_SMTP_PASSWORD` | Present | ✅ Present |
| `FROM_EMAIL` | `akshaykumar@bihartransport.in` | ✅ Present |
| `OWNER_EMAIL` | `akshaykumar@bihartransport.in` | ✅ Present |

### Email Delivery Logic (`emailDelivery.js`)

| Condition | Result |
|-----------|--------|
| `EMAIL_MODE=production` AND `NODE_ENV=production` | Real SMTP delivery enabled |
| `EMAIL_MODE=development` | Simulated (logged, not sent) |
| `EMAIL_MODE=test` | Blocked (hard stop) |
| `EMAIL_MODE=production` AND `NODE_ENV=development` | Blocked (safety guard) |
| `NODE_ENV=test` | Always blocked |

### Production Readiness Assessment

| Item | Status | Required Action |
|------|--------|-----------------|
| SMTP credentials complete | ✅ PASS | All Brevo SMTP settings present in `.env` |
| Sender domain verification | ⚠️ NOT VERIFIED | Brevo may require domain verification for `akshaykumar@bihartransport.in` — check Brevo dashboard |
| `EMAIL_MODE=production` sufficient | ⚠️ PARTIAL | Also requires `NODE_ENV=production` |
| Real test email required before customer notifications | ⚠️ RECOMMENDED | Send one test email to verify SMTP delivery works |

**Conclusion:** Email infrastructure is configured but not yet verified for production. `EMAIL_MODE` must be set to `production` AND `NODE_ENV` must be `production` in Render for real email delivery.

---

## 6. Render Deployment Configuration

### Backend Service

| Item | Value | Source |
|------|-------|--------|
| Root directory | `transport-system/backend` | Repository structure |
| Build command | `npx prisma generate` | `package.json` "build" script |
| Start command | `node server.js` | `package.json` "start" script |
| Health-check endpoint | `GET /api/health` | Returns 200 OK |
| Node.js version | Not specified | Should match local (check `.nvmrc` or `.node-version`) |

### Frontend Service

| Item | Value | Source |
|------|-------|--------|
| Root directory | `transport-system/frontend` | Repository structure |
| Build command | `npm run build` (`vite build`) | `package.json` "build" script |
| Publish directory | `dist/` | Vite default output |
| Deployment type | Static site (NOT `npm run preview`) | `npm run preview` is for local development preview only |
| Frontend URL | `https://bihar-transport-begusarai-1.onrender.com` | `VITE_API_URL` in `.env.production` |

**Critical:** Do NOT use `npm run preview` as the production start command. It is intended for local development preview only. Use a static site host or serve the `dist/` directory via a production web server.

---

## 7. Final Deployment Checklist

### Pre-Deployment Actions (Manual, Require Your Approval)

| # | Action | Location | Classification |
|---|--------|----------|----------------|
| 1 | Set `NODE_ENV=production` | Render dashboard → Backend → Env Vars | REQUIRED |
| 2 | Set `EMAIL_MODE=production` | Render dashboard → Backend → Env Vars | REQUIRED |
| 3 | Set strong `JWT_SECRET` (replace weak default) | Render dashboard → Backend → Env Vars | REQUIRED |
| 4 | Set `FRONTEND_URL=https://bihar-transport-begusarai-1.onrender.com` | Render dashboard → Backend → Env Vars | REQUIRED |
| 5 | Verify `DATABASE_URL` = Neon pooler endpoint | Render dashboard → Backend → Env Vars | VERIFY |
| 6 | Verify `DIRECT_DATABASE_URL` = Neon direct endpoint | Render dashboard → Backend → Env Vars | VERIFY |
| 7 | Set `GOOGLE_MAPS_API_KEY` | Render dashboard → Backend → Env Vars | REQUIRED |
| 8 | Set `GEMINI_API_KEY` | Render dashboard → Backend → Env Vars | OPTIONAL |
| 9 | Set `BREVO_SMTP_*`, `FROM_EMAIL`, `OWNER_EMAIL` | Render dashboard → Backend → Env Vars | REQUIRED (for email) |
| 10 | Set `CUSTOMER_CARE_*` variables | Render dashboard → Backend → Env Vars | OPTIONAL |
| 11 | Run `npx prisma migrate status` via migrate-guard `--authorize` | Local terminal | REQUIRED |
| 12 | Run `npx prisma migrate deploy` (with `PRODUCTION=true`) | Render backend build/deploy | REQUIRED (if pending migrations) |
| 13 | Deploy backend to Render | Render dashboard | REQUIRED |
| 14 | Deploy frontend to Render/Netlify | Render dashboard / Netlify | REQUIRED |
| 15 | Smoke test: `GET /api/health`, `/api/health/db`, `/api/ready` | Production URLs | REQUIRED |

### Exact Render Environment Variables to Set

**Backend Service (transport-system/backend):**

```
NODE_ENV=production
EMAIL_MODE=production
JWT_SECRET=<strong-random-secret-generated-locally>
FRONTEND_URL=https://bihar-transport-begusarai-1.onrender.com
DATABASE_URL=<Neon pooled endpoint with credentials>
DIRECT_DATABASE_URL=<Neon direct endpoint with credentials>
GOOGLE_MAPS_API_KEY=<Google Maps API key>
GEMINI_API_KEY=<Gemini API key>
BREVO_SMTP_HOST=smtp-relay.brevo.com
BREVO_SMTP_PORT=587
BREVO_SMTP_USER=<Brevo SMTP user>
BREVO_SMTP_PASSWORD=<Brevo SMTP password>
FROM_EMAIL=akshaykumar@bihartransport.in
OWNER_EMAIL=akshaykumar@bihartransport.in
CUSTOMER_CARE_NAME=Bihar Transport Customer Care
CUSTOMER_CARE_PHONE=8210931799
CUSTOMER_CARE_WHATSAPP=8210931799
CUSTOMER_CARE_PHOTO=/assets/customer-care.png
CUSTOMER_CARE_DESIGNATION=Customer Care Executive
CUSTOMER_CARE_HOURS=Mon – Sat, 8:00 AM – 8:00 PM
BRAND_NAME=Bihar Transport
ENQUIRY_ACCESS_TOKEN_TTL_DAYS=30
PARSE_API_KEY=<Parse API key>
PORT=3000
```

**Frontend Service (transport-system/frontend):**

```
VITE_API_URL=https://bihar-transport-begusarai-1.onrender.com/api
VITE_GOOGLE_MAPS_API_KEY=<Google Maps API key>
VITE_CUSTOMER_CARE_PHOTO=/assets/customer-care.png
```

---

## Classification Summary

| Area | Classification | Reason |
|------|---------------|--------|
| Frontend/Backend URL alignment | ⚠️ NOT VERIFIED | `FRONTEND_URL` in backend `.env` is localhost — must be updated in Render |
| Migration guard | ✅ PASS | Robust authorization mechanism, blocks failed migrations |
| Prisma migration state | ✅ PASS | All migrations applied, no pending, no failed |
| JWT configuration | ⚠️ FAIL | Weak default secret — must be changed |
| Email readiness | ⚠️ PARTIAL | SMTP configured but `EMAIL_MODE` and `NODE_ENV` must be set to production |
| Render deployment config | ⚠️ NOT VERIFIED | Render dashboard not accessible for verification |
| Overall deployment readiness | ⚠️ BLOCKED | Environment variables must be configured in Render before deployment |

---

## STOP — Deployment Hold

**No deployment has been performed.** No Render environment variables have been changed. No application code has been modified. No production data has been altered.

**Manual approval required before proceeding:**
1. Review and approve all environment variable values above
2. Set variables in Render dashboard
3. Run smoke tests after deployment
4. Verify email delivery with a test email (optional but recommended)
