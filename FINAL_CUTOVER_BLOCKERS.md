# BIHAR TRANSPORT — FINAL CUTOVER BLOCKERS (UPDATED)

**Date:** 2026-11-05  
**Status:** BLOCKED — REQUIRES MANUAL VERIFICATION (4 BLOCKERS REMAINING)

---

## CONFIRMED PRODUCTION ARCHITECTURE

| Component | Platform | URL | Status |
|-----------|----------|-----|--------|
| **Frontend** | Netlify | `https://bihartransport.in` | ✅ CONFIRMED — HTTPS active, custom domain configured |
| **Backend** | Render | `https://bihar-transport-begusarai-1.onrender.com` | ✅ CONFIRMED — Render service URL |
| **Production DB** | Neon | `production` / `br-round-sunset-azup1k92` branch | ✅ CONFIRMED — requires exact hostnames |
| **Development DB** | Neon | `bihar-transport-recovery-test` branch | ✅ CONFIRMED — requires exact hostname |

**CORS Configuration:** Backend accepts `https://bihartransport.in` (and `https://www.bihartransport.in` if used)

**Frontend Build:** Netlify builds from `transport-system/frontend` → `dist` with SPA redirect (`/* → /index.html 200`)

---

## DECISION: C. BLOCKED BY MISSING INFORMATION (4 BLOCKERS REMAINING)

**Frontend domain confirmed — removed Blocker 2 (Frontend Domain). Remaining: 4 blockers.**

---

## BLOCKER 1: NEON EXACT HOSTNAMES (4 Required)

**Required from you:** Copy exact hostnames from **Neon Console → Project → Branches → Connection Details**

| Variable | Branch | Connection Type | Example Format | Status |
|----------|--------|-----------------|----------------|--------|
| `DEV_DB_HOSTNAME` | `bihar-transport-recovery-test` | **Direct** (no `-pooler.`) | `ep-xxx-xxx-xxx.ap-southeast-1.aws.neon.tech` | ❌ MISSING |
| `PROD_DB_POOLED_HOSTNAME` | `production` / `br-round-sunset-azup1k92` | **Pooled** (has `-pooler.`) | `ep-xxx-xxx-xxx-pooler.ap-southeast-1.aws.neon.tech` | ❌ MISSING |
| `PROD_DB_DIRECT_HOSTNAME` | `production` / `br-round-sunset-azup1k92` | **Direct** (no `-pooler.`) | `ep-xxx-xxx-xxx.ap-southeast-1.aws.neon.tech` | ❌ MISSING |
| `FORBIDDEN_DB_HOSTNAME` | `pre-finance-recovery-2026-11-03` | Any | `ep-xxx-xxx-xxx.ap-southeast-1.aws.neon.tech` | ❌ MISSING |

**Action:**
1. Open Neon Console → Your Project
2. For each branch above, click **Connection Details**
3. Copy the **hostname only** (not full connection string)
4. Provide all 4 hostnames

**Why:** The validation in `config/prisma.js` enforces **exact hostname matching** — no pattern matching. Without these, the app will fail to start in both dev and prod.

---

## BLOCKER 2: MANUAL ORDER SYSTEM USER VERIFICATION

**Required from you:** Run this read-only query against the **production database** (Neon Console SQL Editor or Render shell):

```sql
SELECT user_id, email, role, is_active, created_at
FROM users
WHERE user_id = 1;
```

**Expected Result:**
- `user_id`: 1
- `role`: `customer` (or equivalent non-admin role)
- `is_active`: `true`
- Email: valid customer email

**If missing:** Create a dedicated system customer user in production, note its `user_id`, and update `MANUAL_ORDER_SYSTEM_USER_ID` to that value.

**Why:** `ManualOrderService._resolveSystemUserId()` validates existence but not role. If user 1 doesn't exist or is an admin, manual order creation will fail.

---

## BLOCKER 3: BREVO DOMAIN VERIFICATION

**Required from you:** Verify `bihartransport.in` domain in **Brevo Dashboard → Domains**.

**Action:**
1. Log into Brevo (Sendinblue)
2. Go to **Settings → Domains**
3. Confirm `bihartransport.in` shows **Verified** (green checkmark)
4. If not verified, complete DNS verification (TXT/CNAME records)

**Why:** `FROM_EMAIL` and `OWNER_EMAIL` use `akshaykumar@bihartransport.in`. Unverified domains may be rejected by Brevo SMTP.

---

## BLOCKER 4: JWT_SECRET GENERATION

**Required from you:** Generate a strong production secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

**Output:** 64-character hex string (e.g., `a1b2c3d4e5f6...`)

**Action:** Provide this value for Render backend `JWT_SECRET`.

**Why:** Current local `.env` uses weak default `btb_secret_key_2024_change_in_production`. Production must have unique strong secret.

---

## NON-BLOCKING (Can Fix Post-Deploy)

| Item | Action | Priority |
|------|--------|----------|
| Migration status verification | Run `npx prisma migrate status` against prod endpoint after env vars set | HIGH |
| Email delivery test | Create test booking → verify `OWNER_EMAIL` receives real email | MEDIUM |
| Isolation test | Create test record in dev → confirm not in prod | MEDIUM |
| Documentation sync | Update any remaining docs with exact hostnames | LOW |

---

## RENDER CONFIGURATION CHECKLIST (After Blockers Resolved)

### Backend Service Environment Variables (Render Dashboard)

```bash
# Core
NODE_ENV=production
EMAIL_MODE=production
PORT=3000

# Exact Hostname Validation (from Blocker 1)
DEV_DB_HOSTNAME=<from Neon Console dev branch direct>
PROD_DB_POOLED_HOSTNAME=<from Neon Console prod branch pooled>
PROD_DB_DIRECT_HOSTNAME=<from Neon Console prod branch direct>
FORBIDDEN_DB_HOSTNAME=<from Neon Console snapshot branch>

# Connection Strings (using approved hostnames)
DATABASE_URL=postgresql://<user>:<pass>@<PROD_DB_POOLED_HOSTNAME>/neondb?sslmode=require&channel_binding=require
DIRECT_DATABASE_URL=postgresql://<user>:<pass>@<PROD_DB_DIRECT_HOSTNAME>/neondb?sslmode=require&channel_binding=require

# Environment
EXPECTED_DB_BRANCH=production

# Security (from Blocker 4)
JWT_SECRET=<generated 64-char hex>

# CORS — EXACT CONFIRMED ORIGINS
FRONTEND_URLS=https://bihartransport.in,https://www.bihartransport.in

# External APIs
GOOGLE_MAPS_API_KEY=<your-key>
GEMINI_API_KEY=<your-key>
PARSE_API_KEY=<your-key>

# Email (from Blocker 3)
BREVO_SMTP_HOST=smtp-relay.brevo.com
BREVO_SMTP_PORT=587
BREVO_SMTP_USER=<your-user>
BREVO_SMTP_PASSWORD=<your-pass>
FROM_EMAIL=akshaykumar@bihartransport.in
OWNER_EMAIL=akshaykumar@bihartransport.in

# Customer Care
CUSTOMER_CARE_NAME=Bihar Transport Customer Care
CUSTOMER_CARE_DESIGNATION=Customer Care Executive
CUSTOMER_CARE_PHONE=8210931799
CUSTOMER_CARE_WHATSAPP=8210931799
CUSTOMER_CARE_PHOTO=/assets/customer-care.png
CUSTOMER_CARE_HOURS=Mon – Sat, 8:00 AM – 8:00 PM
BRAND_NAME=Bihar Transport
ENQUIRY_ACCESS_TOKEN_TTL_DAYS=30

# Manual Orders (from Blocker 2)
MANUAL_ORDER_SYSTEM_USER_ID=1
```

### Frontend Service Environment Variables (Netlify Dashboard)

```bash
VITE_API_URL=https://bihar-transport-begusarai-1.onrender.com/api
VITE_GOOGLE_MAPS_API_KEY=<same-as-backend>
VITE_CUSTOMER_CARE_PHOTO=/assets/customer-care.png
```

**Critical:** Set `VITE_API_URL` in **Netlify Dashboard → Site Settings → Environment Variables** (not in Render).

---

## NETLIFY CONFIGURATION VERIFICATION

| Setting | Value | Status |
|---------|-------|--------|
| **Base directory** | `transport-system/frontend` | ✅ `netlify.toml:2` |
| **Build command** | `npm run build` | ✅ `netlify.toml:3` |
| **Publish directory** | `dist` | ✅ `netlify.toml:4` |
| **SPA redirect** | `/* → /index.html 200` | ✅ `netlify.toml:6-9` + `public/_redirects` |
| **Asset caching** | `/assets/* → Cache-Control: max-age=31536000` | ✅ `public/_headers` |
| **HTTPS** | Active on `bihartransport.in` | ✅ CONFIRMED |
| **Custom domain** | `bihartransport.in` | ✅ CONFIRMED |
| **VITE_API_URL** | Must be set in Netlify Dashboard | ⚠️ **PENDING** |

**Netlify Build Config** (`netlify.toml`):
```toml
[build]
base = "transport-system/frontend"
command = "npm run build"
publish = "dist"

[[redirects]]
from = "/*"
to = "/index.html"
status = 200
```

---

## DEPLOYMENT SEQUENCE (After All Blockers Resolved)

1. **Set all backend env vars** in Render Dashboard (Backend Service → Environment Variables)
2. **Set all frontend env vars** in Netlify Dashboard (Site Settings → Environment Variables)
3. **Deploy backend** → wait for build (Render → Manual Deploy)
4. **Run migration status check:**
   ```bash
   # In Render shell or locally with prod env vars:
   cd transport-system/backend
   npx prisma migrate status
   ```
   Expected: All migrations applied, 0 pending, 0 failed
5. **If status clean, run migration deploy:**
   ```bash
   PRODUCTION=true npm run db:deploy
   ```
6. **Deploy frontend** (Netlify → Trigger Deploy)
7. **Smoke test production:**
   - `GET https://bihar-transport-begusarai-1.onrender.com/api/health` → 200 OK
   - `GET https://bihar-transport-begusarai-1.onrender.com/api/health/db` → 200 OK
   - `GET https://bihar-transport-begusarai-1.onrender.com/api/ready` → 200 OK, `migrationStatus: 'ok'`
   - `GET https://bihar-transport-begusarai-1.onrender.com/api/admin/dashboard` (with admin JWT) → 200 OK
8. **Test real email delivery** (create test booking → verify owner email)
9. **Verify isolation** (create test in dev → confirm not in prod)

---

## SUMMARY

| Blocker | Required From You | Where |
|---------|-------------------|-------|
| 1. Neon Hostnames | 4 exact hostnames | Neon Console |
| 2. Manual Order User | Query result for user_id=1 | Neon Console / Render shell |
| 3. Brevo Domain | Verification status | Brevo Dashboard |
| 4. JWT Secret | 64-char hex string | Local terminal |

**Frontend domain CONFIRMED** — `https://bihartransport.in` on Netlify  
**Backend URL CONFIRMED** — `https://bihar-transport-begusarai-1.onrender.com` on Render

**No deployment will occur until all 4 blockers are resolved.**

---

*Updated: 2026-11-05*  
*All validation logic implemented in `config/prisma.js` and `server.js` — exact hostname matching and multi-origin CORS enforced at startup*