# Render Production Environment Configuration

## Required Environment Variables for Backend Service

Set these in **Render Dashboard → Backend Service → Environment Variables**:

### Core Application
```
NODE_ENV=production
EMAIL_MODE=production
PORT=3000
```

### Database — Exact Hostname Validation (Neon Production Branch)

**The application now validates DATABASE_URL against EXPLICITLY APPROVED hostnames.**
**Hostnames MUST be obtained from Neon Console and set as exact strings.**

```
# Exact production POOLED hostname (has -pooler.) — for application runtime
# Get from: Neon Console → Project → Branches → production → Connection Details → Pooled
PROD_DB_POOLED_HOSTNAME=ep-xxx-xxx-xxx-pooler.<region>.aws.neon.tech

# Exact production DIRECT hostname (no -pooler.) — for Prisma migrations
# Get from: Neon Console → Project → Branches → production → Connection Details → Direct
PROD_DB_DIRECT_HOSTNAME=ep-xxx-xxx-xxx.<region>.aws.neon.tech

# Exact protected snapshot hostname — for explicit blocking
# Get from: Neon Console → Project → Branches → pre-finance-recovery-2026-11-03 → Connection Details
FORBIDDEN_DB_HOSTNAME=ep-xxx-xxx-xxx.<region>.aws.neon.tech

# Actual connection strings (use the approved hostnames above)
# DATABASE_URL uses the POOLED hostname
DATABASE_URL=postgresql://<user>:<password>@<PROD_DB_POOLED_HOSTNAME>/neondb?sslmode=require&channel_binding=require

# DIRECT_DATABASE_URL uses the DIRECT hostname
DIRECT_DATABASE_URL=postgresql://<user>:<password>@<PROD_DB_DIRECT_HOSTNAME>/neondb?sslmode=require&channel_binding=require

# Environment selector — REQUIRED
EXPECTED_DB_BRANCH=production
```

### Development Hostnames (Required Even in Production — For Cross-Env Blocking)

These must be set so the validator can explicitly REJECT development hostnames in production:

```
# Exact development hostname (no -pooler.) — from Neon Console → bihar-transport-recovery-test → Direct
DEV_DB_HOSTNAME=ep-xxx-xxx-xxx.<region>.aws.neon.tech
```

### Security
```
# Generate with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
JWT_SECRET=<strong-64-char-hex-secret>

# CORS — EXACT CONFIRMED ORIGINS (comma-separated)
FRONTEND_URLS=https://bihartransport.in,https://www.bihartransport.in
```

### External APIs
```
GOOGLE_MAPS_API_KEY=<your-google-maps-api-key>
GEMINI_API_KEY=<your-gemini-api-key>
PARSE_API_KEY=<your-parse-api-key>
```

### Email (Brevo SMTP)
```
BREVO_SMTP_HOST=smtp-relay.brevo.com
BREVO_SMTP_PORT=587
BREVO_SMTP_USER=<your-brevo-smtp-user>
BREVO_SMTP_PASSWORD=<your-brevo-smtp-password>
FROM_EMAIL=akshaykumar@bihartransport.in
OWNER_EMAIL=akshaykumar@bihartransport.in
```

### Customer Care
```
CUSTOMER_CARE_NAME=Bihar Transport Customer Care
CUSTOMER_CARE_DESIGNATION=Customer Care Executive
CUSTOMER_CARE_PHONE=8210931799
CUSTOMER_CARE_WHATSAPP=8210931799
CUSTOMER_CARE_PHOTO=/assets/customer-care.png
CUSTOMER_CARE_HOURS=Mon – Sat, 8:00 AM – 8:00 PM
BRAND_NAME=Bihar Transport
ENQUIRY_ACCESS_TOKEN_TTL_DAYS=30
```

### Manual Order System
```
MANUAL_ORDER_SYSTEM_USER_ID=1
```

---

## Required Environment Variables for Frontend Service

Set these in **Netlify Dashboard → Site Settings → Environment Variables**:

```
VITE_API_URL=https://bihar-transport-begusarai-1.onrender.com/api
VITE_GOOGLE_MAPS_API_KEY=<your-google-maps-api-key>
VITE_CUSTOMER_CARE_PHOTO=/assets/customer-care.png
```

---

## Getting Exact Hostnames from Neon Console

1. Go to **Neon Console** → Your Project
2. For each branch, click **Connection Details**
3. Copy the **hostname** portion only (not the full connection string):
   - **Production branch** (`production` / `br-round-sunset-azup1k92`): Copy **both** Pooled and Direct hostnames
   - **Development branch** (`bihar-transport-recovery-test`): Copy Direct hostname
   - **Protected snapshot** (`pre-finance-recovery-2026-11-03`): Copy hostname for blocking

**Example hostname format:**
- Direct: `ep-xxx-xxx-xxx.ap-southeast-1.aws.neon.tech`
- Pooled: `ep-xxx-xxx-xxx-pooler.ap-southeast-1.aws.neon.tech`

---

## Validation Rules Enforced at Startup

The application will **FAIL TO START** if:

1. `DATABASE_URL` is missing
2. `EXPECTED_DB_BRANCH` is not set to `production`
3. Any required hostname variable is not set (`PROD_DB_POOLED_HOSTNAME`, `PROD_DB_DIRECT_HOSTNAME`, `FORBIDDEN_DB_HOSTNAME`, `DEV_DB_HOSTNAME`)
4. `DATABASE_URL` hostname does not **exactly match** `PROD_DB_POOLED_HOSTNAME`
5. `DATABASE_URL` uses a direct connection (non-pooled) in production
6. `DATABASE_URL` hostname matches `DEV_DB_HOSTNAME` or `FORBIDDEN_DB_HOSTNAME`

---

## Domain Configuration — CONFIRMED

| Component | Platform | URL |
|-----------|----------|-----|
| **Frontend** | Netlify | `https://bihartransport.in` (and `https://www.bihartransport.in`) |
| **Backend** | Render | `https://bihar-transport-begusarai-1.onrender.com` |

**CORS Configuration:** Backend accepts `FRONTEND_URLS=https://bihartransport.in,https://www.bihartransport.in` (comma-separated)

**Frontend API URL:** `VITE_API_URL=https://bihar-transport-begusarai-1.onrender.com/api` (set in Netlify Dashboard)

---

## Deployment Checklist

- [ ] Obtain exact hostnames from Neon Console for all 4 branches (prod pooled, prod direct, dev, snapshot)
- [ ] Set all 6 hostname variables in Render Dashboard (Backend)
- [ ] Set connection strings using the approved hostnames
- [ ] Set `EXPECTED_DB_BRANCH=production`
- [ ] Generate strong `JWT_SECRET` (64 hex chars): `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
- [ ] Set `FRONTEND_URLS=https://bihartransport.in,https://www.bihartransport.in`
- [ ] Set `NODE_ENV=production` and `EMAIL_MODE=production`
- [ ] Set Brevo SMTP credentials (verify `bihartransport.in` domain in Brevo)
- [ ] Set Netlify frontend env vars: `VITE_API_URL=https://bihar-transport-begusarai-1.onrender.com/api`
- [ ] Run `PRODUCTION=true npm run db:deploy` (migrate-guard with PRODUCTION=true) after deploy
- [ ] Smoke test: `GET /api/health`, `/api/health/db`, `/api/ready`

---

## Migration Safety — Read-Only Status Check

**Do NOT run `db:deploy` until status is verified against the exact production endpoint.**

To check migration status without deploying:
```bash
# Set production environment variables first, then:
cd transport-system/backend
npx prisma migrate status
```

Expected result: All migrations applied, 0 pending, 0 failed.

Only if status is clean, run deployment:
```bash
PRODUCTION=true npm run db:deploy
```

---

## Rollback Procedure

If production deployment fails:

1. Revert Render environment variables to previous values
2. Redeploy previous backend version
3. Verify `/api/ready` returns `migrationStatus: 'ok'`
4. Check application logs for validation errors

---

## Notes

- **Never** use the development `DATABASE_URL` in Render production
- **Never** use the production `DATABASE_URL` in local development
- **Exact hostname matching** is now enforced — no pattern matching
- Protected snapshot `pre-finance-recovery-2026-11-03` is blocked at application startup
- **Frontend domain confirmed** — `bihartransport.in` on Netlify
- **Backend URL confirmed** — `bihar-transport-begusarai-1.onrender.com` on Render
- **CORS** accepts both `bihartransport.in` and `www.bihartransport.in`