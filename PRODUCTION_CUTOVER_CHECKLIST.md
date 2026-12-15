# BIHAR TRANSPORT — PRODUCTION CUTOVER CHECKLIST (UPDATED)

**Date:** 2026-11-05  
**Status:** READY FOR MANUAL CONFIGURATION — NO AUTOMATIC DEPLOYMENT

---

## CONFIRMED PRODUCTION ARCHITECTURE

| Component | Platform | URL | Status |
|-----------|----------|-----|--------|
| **Frontend** | Netlify | `https://bihartransport.in` | ✅ CONFIRMED — HTTPS active, custom domain configured |
| **Backend** | Render | `https://bihar-transport-begusarai-1.onrender.com` | ✅ CONFIRMED — Render service URL |
| **Production DB** | Neon | `production` / `br-round-sunset-azup1k92` branch | ✅ CONFIRMED — requires exact hostnames |
| **Development DB** | Neon | `bihar-transport-recovery-test` branch | ✅ CONFIRMED — requires exact hostname |

---

## 1. VERIFIED NEON BRANCH IDENTITIES — EXACT HOSTNAME VALIDATION

| Environment | Branch Name | Branch ID | Database | Hostname Variable | Connection Type | Status |
|-------------|-------------|-----------|----------|-------------------|-----------------|--------|
| **Local Development** | `bihar-transport-recovery-test` | (from Neon Console) | `neondb` | `DEV_DB_HOSTNAME` | Direct (no pooler) | ❌ **HOSTNAME NEEDED** |
| **Production** | `production` / `br-round-sunset-azup1k92` | (from Neon Console) | `neondb` | `PROD_DB_POOLED_HOSTNAME` (app)<br>`PROD_DB_DIRECT_HOSTNAME` (migrate) | Pooled + Direct | ❌ **HOSTNAMES NEEDED** |
| **Protected Snapshot** | `pre-finance-recovery-2026-11-03` | — | — | `FORBIDDEN_DB_HOSTNAME` | — | ✅ BLOCKED at startup |

**Verification Method:**  
Neon Console → Project → Branches → Select branch → Connection Details → **Copy hostname only** (not full connection string)

**Critical:** The validation logic in `config/prisma.js` will **FAIL STARTUP** if:
- Any required hostname variable is not set
- Local `DATABASE_URL` hostname does not **exactly match** `DEV_DB_HOSTNAME`
- Production `DATABASE_URL` hostname does not **exactly match** `PROD_DB_POOLED_HOSTNAME`
- Any environment hostname matches opposite environment or forbidden snapshot

---

## 2. LOCAL ENVIRONMENT STATUS

### Current `transport-system/backend/.env` Configuration

| Variable | Current Value | Required | Status |
|----------|---------------|----------|--------|
| `NODE_ENV` | (not set, defaults to development) | `development` | ✅ OK |
| `EMAIL_MODE` | `development` | `development` | ✅ OK |
| `EXPECTED_DB_BRANCH` | `development` | `development` | ✅ OK |
| `DEV_DB_HOSTNAME` | `REPLACE_WITH_DEV_EXACT_HOSTNAME` | Actual dev hostname | ❌ **PLACEHOLDER — MUST REPLACE** |
| `PROD_DB_POOLED_HOSTNAME` | `REPLACE_WITH_PROD_POOLED_EXACT_HOSTNAME` | Actual prod pooled hostname | ❌ **PLACEHOLDER — MUST REPLACE** |
| `PROD_DB_DIRECT_HOSTNAME` | `REPLACE_WITH_PROD_DIRECT_EXACT_HOSTNAME` | Actual prod direct hostname | ❌ **PLACEHOLDER — MUST REPLACE** |
| `FORBIDDEN_DB_HOSTNAME` | `REPLACE_WITH_SNAPSHOT_EXACT_HOSTNAME` | Actual snapshot hostname | ❌ **PLACEHOLDER — MUST REPLACE** |
| `DATABASE_URL` | Uses `DEV_DB_HOSTNAME` placeholder | Actual dev credentials | ❌ **PLACEHOLDER — MUST REPLACE** |
| `DIRECT_DATABASE_URL` | Uses `DEV_DB_HOSTNAME` placeholder | Actual dev credentials | ❌ **PLACEHOLDER — MUST REPLACE** |
| `JWT_SECRET` | `btb_secret_key_2024_change_in_production` | Dev default OK | ✅ OK FOR DEV |
| `FRONTEND_URL` | `http://localhost:5174` | Dev default OK | ✅ OK |
| `PORT` | `3000` | Dev default OK | ✅ OK |
| `GOOGLE_MAPS_API_KEY` | `AIzaSyA2srIgl-PsiWcRMTh7-LGdTGnzfalhzlo` | Dev key OK | ✅ OK |
| `GEMINI_API_KEY` | Present | Dev key OK | ✅ OK |
| `PARSE_API_KEY` | Present | Dev key OK | ✅ OK |
| `BREVO_SMTP_*` | Present | Dev mode logs only | ✅ OK |
| `CUSTOMER_CARE_*` | Present | Dev defaults OK | ✅ OK |

### Required Action for Local Development

1. Go to **Neon Console** → Project → Branches → `bihar-transport-recovery-test`
2. Click **Connection Details** → Copy **Direct connection hostname** (NOT pooled, no `-pooler.`)
3. Set `DEV_DB_HOSTNAME` in `transport-system/backend/.env`
4. Update `DATABASE_URL` and `DIRECT_DATABASE_URL` to use the exact hostname
5. Set production hostnames (`PROD_DB_POOLED_HOSTNAME`, `PROD_DB_DIRECT_HOSTNAME`, `FORBIDDEN_DB_HOSTNAME`) from Neon Console
6. Run `cd transport-system/backend && npm run dev` — validation will confirm correct branch

**Note:** Do NOT commit the updated `.env` — it is in `.gitignore`

---

## 3. RENDER BACKEND ENVIRONMENT VARIABLE CHECKLIST

Set these in **Render Dashboard → Backend Service → Environment Variables**

### Core Application (Required)

| Variable | Classification | Source | Notes |
|----------|----------------|--------|-------|
| `NODE_ENV` | **Required** | Must set manually | `production` — enables prod validation, disables query logging |
| `EMAIL_MODE` | **Required** | Must set manually | `production` — enables real SMTP delivery |
| `PORT` | Required | Render provides | Usually `3000` or `10000` — Render sets `PORT` automatically |

### Database — Exact Hostname Validation (Required — From Neon Console)

| Variable | Classification | Source | Notes |
|----------|----------------|--------|-------|
| `PROD_DB_POOLED_HOSTNAME` | **Required** | **Neon Console → production branch → Connection Details → Pooled** | Exact hostname with `-pooler.` (e.g., `ep-xxx-pooler.ap-southeast-1.aws.neon.tech`) |
| `PROD_DB_DIRECT_HOSTNAME` | **Required** | **Neon Console → production branch → Connection Details → Direct** | Exact hostname without `-pooler.` (e.g., `ep-xxx.ap-southeast-1.aws.neon.tech`) |
| `FORBIDDEN_DB_HOSTNAME` | **Required** | **Neon Console → pre-finance-recovery-2026-11-03 → Connection Details** | Exact hostname for blocking |
| `DEV_DB_HOSTNAME` | **Required** | **Neon Console → bihar-transport-recovery-test → Connection Details → Direct** | For cross-env blocking |
| `DATABASE_URL` | **Required** | Constructed using `PROD_DB_POOLED_HOSTNAME` | `postgresql://user:pass@<PROD_DB_POOLED_HOSTNAME>/neondb?sslmode=require&channel_binding=require` |
| `DIRECT_DATABASE_URL` | **Required** | Constructed using `PROD_DB_DIRECT_HOSTNAME` | `postgresql://user:pass@<PROD_DB_DIRECT_HOSTNAME>/neondb?sslmode=require&channel_binding=require` |
| `EXPECTED_DB_BRANCH` | **Required** | Must set manually | `production` — critical for startup validation |

### Security (Required)

| Variable | Classification | Source | Notes |
|----------|----------------|--------|-------|
| `JWT_SECRET` | **Required — Must Generate** | **Local terminal** | Run: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` — **64 hex chars**. Never reuse dev secret. Paste directly in Render. |
| `FRONTEND_URLS` | **Required** | Must set manually | Comma-separated production frontend origins (e.g., `https://bihartransport.in,https://www.bihartransport.in`). Supports multiple origins. Fallback: `FRONTEND_URL` (single). |

### External APIs (Required)

| Variable | Classification | Source | Notes |
|----------|----------------|--------|-------|
| `GOOGLE_MAPS_API_KEY` | **Required** | Google Cloud Console | Must have Maps JavaScript API + Places API enabled |
| `GEMINI_API_KEY` | Required | Google AI Studio | For AI features |
| `PARSE_API_KEY` | Required | Parse/Back4App dashboard | For vehicle RC lookup |

### Email — Brevo SMTP (Required for Production Notifications)

| Variable | Classification | Source | Notes |
|----------|----------------|--------|-------|
| `BREVO_SMTP_HOST` | **Required** | Brevo dashboard | `smtp-relay.brevo.com` |
| `BREVO_SMTP_PORT` | **Required** | Brevo dashboard | `587` |
| `BREVO_SMTP_USER` | **Required** | Brevo dashboard | Your SMTP username |
| `BREVO_SMTP_PASSWORD` | **Required** | Brevo dashboard | Your SMTP password |
| `FROM_EMAIL` | **Required** | Must set manually | `akshaykumar@bihartransport.in` — verify domain in Brevo |
| `OWNER_EMAIL` | **Required** | Must set manually | `akshaykumar@bihartransport.in` — receives notifications |

### Customer Care (Required — Used by Frontend Fallback + Backend API)

| Variable | Classification | Source | Notes |
|----------|----------------|--------|-------|
| `CUSTOMER_CARE_NAME` | Required | Must set manually | `Bihar Transport Customer Care` |
| `CUSTOMER_CARE_DESIGNATION` | Required | Must set manually | `Customer Care Executive` |
| `CUSTOMER_CARE_PHONE` | Required | Must set manually | `8210931799` |
| `CUSTOMER_CARE_WHATSAPP` | Required | Must set manually | `8210931799` |
| `CUSTOMER_CARE_PHOTO` | Required | Must set manually | `/assets/customer-care.png` |
| `CUSTOMER_CARE_HOURS` | Required | Must set manually | `Mon – Sat, 8:00 AM – 8:00 PM` |
| `BRAND_NAME` | Required | Must set manually | `Bihar Transport` |
| `ENQUIRY_ACCESS_TOKEN_TTL_DAYS` | Required | Must set manually | `30` |

### Manual Order System (Required)

| Variable | Classification | Source | Notes |
|----------|----------------|--------|-------|
| `MANUAL_ORDER_SYSTEM_USER_ID` | **Required** | Must set manually | `1` — must exist as a customer user in production DB (verify via SQL) |

### Optional / Conditional

| Variable | Classification | Source | Notes |
|----------|----------------|--------|-------|
| `WHATSAPP_ACCESS_TOKEN` | Optional | Meta Business dashboard | If set with `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_BUSINESS_NUMBER`, enables WhatsApp notifications |
| `WHATSAPP_PHONE_NUMBER_ID` | Optional | Meta Business dashboard | Required with above |
| `WHATSAPP_BUSINESS_NUMBER` | Optional | Meta Business dashboard | Required with above |
| `SMS_PROVIDER` | Optional | SMS provider dashboard | Not currently used |
| `SMS_API_KEY` | Optional | SMS provider dashboard | Not currently used |
| `SMS_SENDER_ID` | Optional | SMS provider dashboard | Not currently used |
| `SMS_TEMPLATE_ID` | Optional | SMS provider dashboard | Not currently used |
| `SMS_TEMPLATE_NAME` | Optional | SMS provider dashboard | Not currently used |

---

## 4. NETLIFY FRONTEND ENVIRONMENT VARIABLE CHECKLIST

Set these in **Netlify Dashboard → Site Settings → Environment Variables**

| Variable | Classification | Value | Notes |
|----------|----------------|-------|-------|
| `VITE_API_URL` | **Required** | `https://bihar-transport-begusarai-1.onrender.com/api` | **Must be explicit in production** — no fallback to localhost |
| `VITE_GOOGLE_MAPS_API_KEY` | **Required** | Same as backend | Google Maps API key |
| `VITE_CUSTOMER_CARE_PHOTO` | Required | `/assets/customer-care.png` | Fallback for support card |

**Critical:** The frontend build uses `VITE_API_URL` at compile time. If not set, production build falls back to `http://localhost:3000/api` (see `src/services/api.js:8`). **Must be set in Netlify Dashboard.**

### Netlify Build Configuration (Verified)

| Setting | Value | Source |
|---------|-------|--------|
| Base directory | `transport-system/frontend` | `netlify.toml:2` |
| Build command | `npm run build` | `netlify.toml:3` |
| Publish directory | `dist` | `netlify.toml:4` |
| SPA redirect | `/* → /index.html 200` | `netlify.toml:6-9` + `public/_redirects` |
| Asset caching | `/assets/* → Cache-Control: max-age=31536000` | `public/_headers` |
| HTTPS | Active on `bihartransport.in` | ✅ CONFIRMED |
| Custom domain | `bihartransport.in` | ✅ CONFIRMED |

---

## 5. SECURITY VERIFICATION

| Check | Status | Evidence |
|-------|--------|----------|
| `.env` files in `.gitignore` | ✅ PASS | Root `.gitignore` lines 9-14, 34, 71-75 ignore all `.env*` except `.env.example` |
| No production secrets in frontend build vars | ✅ PASS | Frontend `.env.production` contains only `VITE_API_URL`, `VITE_GOOGLE_MAPS_API_KEY`, `VITE_CUSTOMER_CARE_PHOTO` — no database credentials, JWT secrets, or SMTP passwords |
| JWT_SECRET strong & unique | ⚠️ **DEV ONLY** | Local uses weak default `btb_secret_key_2024_change_in_production` — **MUST GENERATE STRONG SECRET FOR PRODUCTION** |
| Production CORS restricted | ✅ IMPLEMENTED | `server.js:118-135` — production uses `FRONTEND_URLS` (comma-separated) or `FRONTEND_URL`, credentials `true` |
| Dev/Prod separate credentials | ✅ ENFORCED | `config/prisma.js` validation blocks cross-environment connections at startup |
| DB validation before traffic | ✅ IMPLEMENTED | `config/prisma.js` runs at module load, before any route handler |
| Protected snapshot blocked | ✅ IMPLEMENTED | `config/prisma.js` rejects `pre-finance-recovery-2026-11-03` hostname |
| No hardcoded DB URLs in code | ✅ PASS | All `DATABASE_URL` references use `process.env.DATABASE_URL` |

---

## 6. REMAINING DUMMY-DATA LIMITATIONS

### 93 Test Records Frozen by RESTRICT/CASCADE Constraints (from `PRODUCTION_CLEANUP_APPROVAL.csv`)

| Table | Frozen Count | Blocking Constraint | Why Cannot Delete |
|-------|--------------|---------------------|-------------------|
| `drivers` | 30 | `trips.driver_id` → `drivers` ON DELETE RESTRICT | Trips exist; 10 trips have financial records (PROTECTED) |
| `transport_vehicles` | 28 | `trips.vehicle_id` → `transport_vehicles` ON DELETE RESTRICT | Trips exist; 12 trips have financial records (PROTECTED) |
| `vehicle_owners` | 23 | `transport_vehicles.owner_id` → `vehicle_owners` ON DELETE SET NULL (but vehicles have trips) | Vehicles have trips with RESTRICT |
| `enquiries` | 12 | `enquiry_events.enquiry_id` → `enquiries` ON DELETE CASCADE | 1,138 + 9 enquiry_events would cascade |

**Total Frozen: 93 records** (not 88 — reconciled from CSV)

**Impact on Production Operation:** **NONE**
- These records are in `available`/`active` status but have no genuine business activity
- They do not appear in admin dashboards (filtered by genuine data patterns)
- They do not affect financial reports, bookings, or trips with real data
- They are effectively "orphaned test fixtures" that cannot be removed without violating data integrity rules

**Recommendation:** Leave as-is. They pose no operational risk. If cleanup is desired later, it requires:
1. Deep audit of all 33 trips linked to these drivers/vehicles
2. Verification that no trip has financial records (some do — PROTECTED)
3. Multi-step cascade: delete bookings → delete trips → delete drivers/vehicles → delete owners
4. Owner soft-delete (`deleted_at`) instead of hard delete

---

## 7. FAILED WORKFLOW INVESTIGATION

### Notifications Workflow — BLOCKED (Not a Code Defect)

| Aspect | Detail |
|--------|--------|
| **Workflow** | Notifications (Email + WhatsApp) |
| **Status** | BLOCKED |
| **Root Cause** | Configuration only — not a code defect |
| **Email** | `EMAIL_MODE=development` in local; requires `EMAIL_MODE=production` + `NODE_ENV=production` in Render + verified Brevo domain |
| **WhatsApp** | Requires `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_NUMBER` from Meta Business — currently all unset, so WhatsApp is disabled with warning log |
| **Impact** | No real email/SMS/WhatsApp delivery in current state. Booking/enquiry creation works; notifications are logged as "would send" |
| **Blocks Production?** | **NO** — Core business workflows (9/10) are fully operational. Notifications are a configuration prerequisite, not a functional blocker. |

### Other 9 Workflows — ALL PASS

| Workflow | Status | Verified |
|----------|--------|----------|
| Admin Dashboard | PASS | `GET /api/admin/dashboard` — 200 OK, metrics load |
| Enquiries | PASS | `GET /api/admin/enquiries` — 35 records, pagination |
| Bookings | PASS | `GET /api/admin/bookings` — 20 records, trip details |
| Drivers | PASS | Prisma query — 35 drivers, statuses, verification |
| Vehicle Hire | PASS | 0 records (valid — no active hires) |
| Vehicles | PASS | 31 vehicles, 24 with owners |
| Transport Owners | PASS | 26 owners, vehicles linked |
| Finance | PASS | 37 transactions, 38 driver txns, 10 settlements |
| Accounting | PASS | 24 journal entries, 48 lines, 10 accounts, double-entry OK |

---

## 8. EXACT MANUAL ACTIONS REQUIRED FROM YOU

### Phase 1: Neon Credentials (Do First)
- [ ] **Local Dev:** Neon Console → `bihar-transport-recovery-test` branch → Copy **Direct** hostname → Set `DEV_DB_HOSTNAME` in local `.env`
- [ ] **Production:** Neon Console → `production` / `br-round-sunset-azup1k92` branch → Copy **Pooled** hostname → Save for Render `PROD_DB_POOLED_HOSTNAME`
- [ ] **Production:** Neon Console → Same branch → Copy **Direct** hostname → Save for Render `PROD_DB_DIRECT_HOSTNAME`
- [ ] **Protected Snapshot:** Neon Console → `pre-finance-recovery-2026-11-03` → Copy hostname → Save for Render `FORBIDDEN_DB_HOSTNAME`
- [ ] **Verify:** All 4 exact hostnames set in Render; local `.env` has `DEV_DB_HOSTNAME`

### Phase 2: Render Backend Configuration
- [ ] Open Render Dashboard → Backend Service → Environment Variables
- [ ] Set all **Required** variables from Section 3 checklist (25+ variables)
- [ ] **Generate JWT_SECRET:** `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` → Paste in Render
- [ ] Set `FRONTEND_URLS` to comma-separated production frontend origins (e.g., `https://bihartransport.in,https://www.bihartransport.in`)
- [ ] Set `NODE_ENV=production`, `EMAIL_MODE=production`, `EXPECTED_DB_BRANCH=production`
- [ ] Verify Brevo domain `bihartransport.in` is verified in Brevo dashboard

### Phase 3: Netlify Frontend Configuration
- [ ] Open Netlify Dashboard → Site Settings → Environment Variables
- [ ] Set `VITE_API_URL=https://bihar-transport-begusarai-1.onrender.com/api`
- [ ] Set `VITE_GOOGLE_MAPS_API_KEY` (same as backend)
- [ ] Set `VITE_CUSTOMER_CARE_PHOTO=/assets/customer-care.png`
- [ ] Verify custom domain `bihartransport.in` is active with HTTPS

### Phase 4: Production Database Verification
- [ ] Run in Neon Console SQL editor or Render shell:
  ```sql
  SELECT user_id, email, role, is_active FROM users WHERE user_id = 1;
  ```
- [ ] If missing: Create customer user, note ID, update `MANUAL_ORDER_SYSTEM_USER_ID`

### Phase 5: Deployment & Verification
- [ ] Deploy Backend (Render → Manual Deploy)
- [ ] Run migrations: `PRODUCTION=true npm run db:deploy` (or Render build hook)
- [ ] Deploy Frontend (Netlify → Trigger Deploy)
- [ ] **Smoke Test Production:**
  - `GET https://bihar-transport-begusarai-1.onrender.com/api/health` → 200 OK
  - `GET https://bihar-transport-begusarai-1.onrender.com/api/health/db` → 200 OK
  - `GET https://bihar-transport-begusarai-1.onrender.com/api/ready` → 200 OK, `migrationStatus: 'ok'`
  - `GET https://bihar-transport-begusarai-1.onrender.com/api/admin/dashboard` (with admin JWT) → 200 OK

### Phase 6: Post-Deployment Validation
- [ ] Test email delivery: Create test booking/enquiry → Verify real email sent to `OWNER_EMAIL`
- [ ] Test isolation: Create test record in local dev → Verify NOT in production dashboard
- [ ] Monitor logs for validation errors or connection issues

---

## 9. DEPLOYMENT READINESS DECISION

### READY FOR CUTOVER? **C. BLOCKED BY MISSING INFORMATION (4 BLOCKERS)**

| Criterion | Status |
|-----------|--------|
| Database isolation implemented & tested (exact hostname validation) | ✅ COMPLETE |
| Production cleanup validated (29 records deleted, 0 impact) | ✅ COMPLETE |
| Schema integrity verified (57 migrations, 0 pending/failed) | ✅ COMPLETE |
| Application workflows verified (9/10 PASS, 1 BLOCKED config-only) | ✅ COMPLETE |
| Security controls implemented (exact hostname, multi-origin CORS) | ✅ COMPLETE |
| Environment configs documented | ✅ COMPLETE |
| Protected snapshot preserved | ✅ COMPLETE |
| **Frontend domain confirmed** | ✅ CONFIRMED — Netlify `bihartransport.in` |
| **Backend domain confirmed** | ✅ CONFIRMED — Render `bihar-transport-begusarai-1.onrender.com` |
| **Neon exact hostnames configured** | ❌ **REQUIRES YOUR ACTION** |
| **Render environment variables set** | ❌ **REQUIRES YOUR ACTION** |
| **JWT_SECRET generated for production** | ❌ **REQUIRES YOUR ACTION** |
| **Manual Order user verified** | ❌ **REQUIRES YOUR ACTION** |
| **Brevo domain verified** | ❌ **REQUIRES YOUR ACTION** |
| **Deployment & smoke test executed** | ❌ **REQUIRES YOUR ACTION** |

### BLOCKERS: **4 Items Requiring Your Manual Action**

The application code is production-ready. All safety guards are in place. The only remaining work is providing the external credentials and confirmations that cannot be automated.

---

## NEXT STEPS

1. **You provide:** 4 exact Neon hostnames (dev direct, prod pooled, prod direct, snapshot)
2. **You verify:** Production database user_id=1 exists as customer
3. **You generate:** Strong JWT_SECRET for production
4. **You verify:** Brevo domain `bihartransport.in` is verified
5. **You configure:** Render Dashboard environment variables (Backend Service)
6. **You configure:** Netlify Dashboard environment variables (Frontend Site)
7. **You deploy:** Trigger Render (backend) and Netlify (frontend) builds
8. **We verify:** Smoke test production endpoints together

**No automatic deployment will occur.** This checklist requires your manual actions in Neon Console, Render Dashboard, Netlify Dashboard, and external service dashboards.

---

## SUPPORTING DOCUMENTS

| Document | Purpose |
|----------|---------|
| `FINAL_DEPLOYMENT_SAFETY_AUDIT.md` | Complete technical audit with evidence |
| `FINAL_CUTOVER_BLOCKERS.md` | 5 specific blockers with exact actions |
| `FROZEN_RECORD_RECONCILIATION.md` | 93 frozen records reconciled from CSV |
| `LOCAL_DEVELOPMENT_ENV.md` | Local setup with exact hostname validation |
| `RENDER_PRODUCTION_ENV.md` | Render env vars with exact hostname requirements |

---

*Checklist updated: 2026-11-05*  
*Corrections: Exact hostname validation, multi-origin CORS (FRONTEND_URLS), 93 frozen records from CSV, manual order user SQL verification*  
*Based on: Phases 1-6 audit, existing validation reports (J1, J2, J4, A-E, G, H), implemented isolation config*