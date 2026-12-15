# Local Development Environment Configuration

## Required Environment Variables

Create `transport-system/backend/.env` from `.env.example` and configure:

### Core Application
```
NODE_ENV=development
EMAIL_MODE=development
PORT=3000
ENV_STRICT=true
FRONTEND_URL=http://localhost:5174
```

### Database — Exact Hostname Validation (Neon Development Branch)

**The application now validates DATABASE_URL against EXPLICITLY APPROVED hostnames.**
**Hostnames MUST be obtained from Neon Console and set as exact strings.**

```
# Exact development hostname from Neon Console (direct connection, no -pooler.)
# Get from: Neon Console → Project → Branches → bihar-transport-recovery-test → Connection Details → Direct
DEV_DB_HOSTNAME=ep-xxx-xxx-xxx.<region>.aws.neon.tech

# Both DATABASE_URL and DIRECT_DATABASE_URL use the SAME development hostname
DATABASE_URL=postgresql://<user>:<password>@<DEV_DB_HOSTNAME>/neondb?sslmode=require
DIRECT_DATABASE_URL=postgresql://<user>:<password>@<DEV_DB_HOSTNAME>/neondb?sslmode=require

# Environment selector
EXPECTED_DB_BRANCH=development
```

### Production Hostnames (Required Even in Development — For Cross-Env Blocking)

These must be set so the validator can explicitly REJECT production hostnames in development:

```
# Exact production POOLED hostname (has -pooler.) — from Neon Console → production branch → Pooled
PROD_DB_POOLED_HOSTNAME=ep-xxx-xxx-xxx-pooler.<region>.aws.neon.tech

# Exact production DIRECT hostname (no -pooler.) — from Neon Console → production branch → Direct
PROD_DB_DIRECT_HOSTNAME=ep-xxx-xxx-xxx.<region>.aws.neon.tech

# Exact protected snapshot hostname — from Neon Console → pre-finance-recovery-2026-11-03 → Connection Details
FORBIDDEN_DB_HOSTNAME=ep-xxx-xxx-xxx.<region>.aws.neon.tech
```

### Security
```
# Development default (CHANGE for production)
JWT_SECRET=btb_secret_key_2024_change_in_production
JWT_EXPIRE=7d
```

### External APIs (use your development keys)
```
GOOGLE_MAPS_API_KEY=<your-dev-google-maps-api-key>
GEMINI_API_KEY=<your-dev-gemini-api-key>
PARSE_API_KEY=<your-dev-parse-api-key>
```

### Email (Brevo SMTP - development mode logs only)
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
CUSTOMER_CARE_PHOTO=/assets/customer-care.jpg
CUSTOMER_CARE_HOURS=Mon – Sat, 8:00 AM – 8:00 PM
BRAND_NAME=Bihar Transport
ENQUIRY_ACCESS_TOKEN_TTL_DAYS=30
```

### Manual Order System
```
MANUAL_ORDER_SYSTEM_USER_ID=1
```

---

## Getting Exact Hostnames from Neon Console

1. Go to **Neon Console** → Your Project
2. For each branch, click **Connection Details**
3. Copy the **hostname** portion only (not the full connection string):
   - **Development branch** (`bihar-transport-recovery-test`): Use **Direct** connection hostname
   - **Production branch** (`production` / `br-round-sunset-azup1k92`): Copy **both** Pooled and Direct hostnames
   - **Protected snapshot** (`pre-finance-recovery-2026-11-03`): Copy hostname for blocking

**Example hostname format:** `ep-xxx-xxx-xxx.ap-southeast-1.aws.neon.tech` (direct) or `ep-xxx-xxx-xxx-pooler.ap-southeast-1.aws.neon.tech` (pooled)

---

## Validation Rules Enforced at Startup

The application will **FAIL TO START** if:

1. `DATABASE_URL` is missing
2. `EXPECTED_DB_BRANCH` is not set to `development`
3. Any required hostname variable is not set (`DEV_DB_HOSTNAME`, `PROD_DB_POOLED_HOSTNAME`, `PROD_DB_DIRECT_HOSTNAME`, `FORBIDDEN_DB_HOSTNAME`)
4. `DATABASE_URL` hostname does not **exactly match** `DEV_DB_HOSTNAME`
5. `DATABASE_URL` hostname matches `PROD_DB_POOLED_HOSTNAME`, `PROD_DB_DIRECT_HOSTNAME`, or `FORBIDDEN_DB_HOSTNAME`
6. `DATABASE_URL` uses a pooled connection (`-pooler.`) in development

---

## Starting Development Server

```bash
cd transport-system/backend
npm run dev
```

The server will:
1. Validate all required hostname variables are set
2. Verify `EXPECTED_DB_BRANCH=development`
3. Verify `DATABASE_URL` hostname exactly matches `DEV_DB_HOSTNAME`
4. Connect to the development database
5. Start on `http://localhost:3000`

---

## Frontend Development

```bash
cd transport-system/frontend
npm run dev
```

Frontend runs on `http://localhost:5173` (or 5174) and proxies `/api` to backend.

---

## Database Isolation Verification

To verify isolation is working:

1. **Create test record in development**:
   ```bash
   curl -X POST http://localhost:3000/api/test/isolation \
     -H "Content-Type: application/json" \
     -d '{"test": "dev-isolation-check"}'
   ```

2. **Verify it does NOT appear in production** (check production dashboard)

3. **Clean up test record** after verification

---

## Protected Branches (NEVER USE)

| Branch | Reason |
|--------|--------|
| `pre-finance-recovery-2026-11-03` | Protected snapshot — must remain untouched |
| `production` / `br-round-sunset-azup1k92` | Production branch — only for Render |

---

## Troubleshooting

### "PRODUCTION ENVIRONMENT VIOLATION" error
- You're using a production DATABASE_URL in local development
- Fix: Update `.env` with development branch credentials and exact hostnames

### "DEVELOPMENT ENVIRONMENT VIOLATION" error
- DATABASE_URL hostname doesn't match DEV_DB_HOSTNAME, or matches a production/forbidden hostname
- Fix: Ensure all exact hostname variables are set correctly from Neon Console

### "FORBIDDEN: protected snapshot" error
- DATABASE_URL hostname matches FORBIDDEN_DB_HOSTNAME
- Fix: Change to development branch credentials

### Connection refused / timeout
- Verify Neon branch is active (not paused)
- Check credentials are correct
- Ensure IP allowlist in Neon includes your network