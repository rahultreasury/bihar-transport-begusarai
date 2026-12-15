# PHASE J.2 — LIVE PRODUCTION MIGRATION INVESTIGATION

## Executive Summary

The readiness endpoint (`GET /api/ready`) returns `success: false` with `"Database migrations are in a failed or unfinished state."` However, a read-only inspection of the production `_prisma_migrations` table reveals that **none of the six flagged migrations are actually unfinished**. All six have at least one row with `finished_at IS NOT NULL AND rolled_back_at IS NULL` (i.e., they have been successfully applied). A query for ALL migrations with `finished_at IS NULL AND rolled_back_at IS NULL` returns **0 rows** — there are zero unfinished migrations in the database.

The most likely explanation is that the live Render backend is connected to a **different Neon database** than the local `.env` file points to, OR the readiness check was triggered at a different time when a migration was briefly unfinished during a deployment window.

---

## 1. Readiness Check Implementation (`server.js` lines 358-475)

The `/api/ready` endpoint performs two checks:

### 1.1 Database Connection Check
Calls `testPrismaConnection()` which runs `SELECT 1 as connected`. If this fails, returns 503 with `database: 'disconnected'`.

### 1.2 Migration Status Check
Executes this SQL:
```sql
SELECT migration_name
FROM "_prisma_migrations"
WHERE finished_at IS NULL AND rolled_back_at IS NULL
```

If ANY rows are returned, the endpoint returns 503 with `migrationStatus: 'failed_or_unfinished'` and lists the migration names.

### 1.3 Checksum Comparison (non-blocking)
Compares stored checksums against on-disk migration SQL files. Mismatches are REPORTED but do NOT block readiness (`migrationStatus = 'ok'`).

---

## 2. Migration History Evidence — All Six Flagged Migrations

### Migration 1: `20260810000000_canonical_booking_number`

| Field | Row 1 | Row 2 |
|-------|-------|-------|
| started_at | 2026-08-10 14:28:28.955058+00 | 2026-08-10 14:38:16.561255+00 |
| finished_at | NULL | **2026-08-10 14:38:16.561255+00** |
| rolled_back_at | 2026-08-10 14:38:16.343108+00 | NULL |
| applied_steps_count | 0 | 0 |

**Classification: APPLIED** — Row 2 has `finished_at IS NOT NULL AND rolled_back_at IS NULL`. Migration completed successfully.
**Folder exists:** ✅ Yes (`prisma/migrations/20260810000000_canonical_booking_number/migration.sql`)
**SQL effects:** Backfills `booking_number` as `BTB-YYYY-NNNNN`, drops old index, adds unique index `bookings_booking_number_key`.

---

### Migration 2: `20260815000000_create_vehicle_owners`

| Field | Row 1 | Row 2 |
|-------|-------|-------|
| started_at | 2026-10-28 20:19:15.789686+00 | 2026-10-29 14:27:23.621215+00 |
| finished_at | NULL | **2026-10-29 14:27:23.621215+00** |
| rolled_back_at | 2026-10-29 14:27:23.373602+00 | NULL |
| applied_steps_count | 0 | 0 |

**Classification: APPLIED** — Row 2 has `finished_at IS NOT NULL AND rolled_back_at IS NULL`.
**Folder exists:** ✅ Yes
**SQL effects:** Creates `vehicle_owners` table with 9 indexes.

---

### Migration 3: `20260818000000_add_transport_owner_to_driver`

| Field | Row 1 | Row 2 |
|-------|-------|-------|
| started_at | 2026-08-26 05:28:39.615121+00 | 2026-08-26 05:29:02.092963+00 |
| finished_at | NULL | **2026-08-26 05:29:02.092963+00** |
| rolled_back_at | 2026-08-26 05:29:01.915451+00 | NULL |
| applied_steps_count | 0 | 0 |

**Classification: APPLIED** — Row 2 has `finished_at IS NOT NULL AND rolled_back_at IS NULL`.
**Folder exists:** ✅ Yes
**SQL effects:** Adds `transport_owner_id` column to `drivers`, adds FK to `vehicle_owners`, creates index `idx_drivers_transport_owner`.

---

### Migration 4: `20260820000000_create_missing_tables`

| Field | Row 1 | Row 2 |
|-------|-------|-------|
| started_at | 2026-10-29 16:11:10.29744+00 | 2026-11-03 13:42:59.839182+00 |
| finished_at | NULL | **2026-11-03 13:42:59.839182+00** |
| rolled_back_at | 2026-11-03 13:42:59.534324+00 | NULL |
| applied_steps_count | 0 | 0 |

**Classification: APPLIED** — Row 2 has `finished_at IS NOT NULL AND rolled_back_at IS NULL`.
**Folder exists:** ✅ Yes
**SQL effects:** Creates 11 tables (trips, trip_payments, trip_financials, trip_settlements, trip_advances, commission_records, financial_transactions, audit_logs, trip_expenses, vehicle_assignments, partner_applications), 9 enum types, 30+ indexes.

---

### Migration 5: `20260905000000_add_trip_expense_paid_by_receipt`

| Field | Row 1 | Row 2 |
|-------|-------|-------|
| started_at | 2026-09-14 04:46:17.378611+00 | 2026-09-14 05:42:18.427677+00 |
| finished_at | NULL | **2026-09-14 05:42:25.218053+00** |
| rolled_back_at | 2026-09-14 04:58:29.189141+00 | NULL |
| applied_steps_count | 0 | **1** |

**Classification: APPLIED** — Row 2 has `finished_at IS NOT NULL AND rolled_back_at IS NULL` with `applied_steps_count=1`.
**Folder exists:** ✅ Yes
**SQL effects:** Adds enum values to `trip_expense_type`, creates `expense_paid_by` enum, adds `paid_by` and `receipt` columns to `trip_expenses`.

---

### Migration 6: `20260904012000_require_driver_transport_owner`

| Field | Value |
|-------|-------|
| Row in `_prisma_migrations` | **NONE** |
| Migration folder | **NONE** |

**Classification: MISSING / DOES NOT EXIST**

The migration ID `20260904012000_require_driver_transport_owner` (with `01` at positions 8-9 of the timestamp) does **not exist** as:
- A row in `_prisma_migrations` — zero rows found
- A folder in `prisma/migrations/` — directory listing confirms absence

**However**, a **different but similar** migration exists:
- Folder: `20260904120000_require_driver_transport_owner` (with `12` at positions 8-9, NOT `01`)
- This folder exists and its SQL drops `drivers_transport_owner_id_fkey`, leaving `transport_owner_id` nullable
- This migration has two rows in `_prisma_migrations` — one rolled back, one applied (finished_at IS NOT NULL)

The user listed `20260904012000_require_driver_transport_owner` but the actual folder is `20260904120000_require_driver_transport_owner`. These are **different migration IDs**.

---

## 3. Query for ALL Unfinished Migrations

```sql
SELECT migration_name, started_at, finished_at, rolled_back_at
FROM _prisma_migrations
WHERE finished_at IS NULL AND rolled_back_at IS NULL
ORDER BY started_at
```

**Result: 0 rows**

There are **zero unfinished migrations** in the production database. Every migration that was started has either been completed (finished_at set) or rolled back (rolled_back_at set). None are stuck in an unfinished state.

---

## 4. Readiness Check Logic Analysis

The readiness check at `server.js:379-399`:

```javascript
const unfinishedMigrations = await prisma.$queryRaw`
  SELECT migration_name
  FROM "_prisma_migrations"
  WHERE finished_at IS NULL AND rolled_back_at IS NULL
`;
if (unfinishedMigrations.length > 0) {
  migrationStatus = 'failed_or_unfinished';
  dbReady = false;
  res.status(503).json({...});
  return;
}
```

**This query returns 0 rows.** Therefore `unfinishedMigrations.length === 0`, and the readiness check should return `migrationStatus: 'ok'` with HTTP 200.

**The readiness endpoint should NOT return `failed_or_unfinished` based on the current database state.**

---

## 5. Root Cause Analysis

### Possible Explanations for the Discrepancy

| Hypothesis | Evidence | Likelihood |
|------------|----------|------------|
| **Live Render backend uses a different Neon database** than the local `.env` (`ep-red-butterfly-azmswhcg`). Render environment variables may point to a different Neon project/branch. | Local `.env` points to `ep-red-butterfly-azmswhcg`; Render backend may use different `DATABASE_URL` | **HIGH** |
| **Readiness check triggered at a different time** when a migration WAS unfinished (e.g., during a deployment window), and the user is seeing a stale/cached response | Migration `20260820000000_create_missing_tables` was unfinished from 2026-10-29 until 2026-11-03 13:42:59 | **MEDIUM** |
| **User is mistaken about which migrations are flagged** — a different migration may be unfinished, and the user listed these six as candidates | My query shows 0 unfinished migrations total | **MEDIUM** |
| **Bug in readiness check code** — the SQL query or result handling has an error | Code appears correct; straightforward SQL query | **LOW** |

### Most Likely Root Cause

**The live Render backend is likely connected to a different Neon database** than the one queried via the local `.env` file. The local `.env` has `DATABASE_URL` pointing to `ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb`, but the Render backend's `DATABASE_URL` environment variable may point to a different Neon endpoint or branch.

Additionally, the migration ID `20260904012000_require_driver_transport_owner` (with `01`) does not exist as either a folder or a database row. The actual folder is `20260904120000_require_driver_transport_owner` (with `12`). This suggests either:
1. A typo in the user's migration ID list, OR
2. A migration that was created with ID `20260904012000` but had both its folder and database row removed

---

## 6. Risk Assessment

| Risk | Level | Rationale |
|------|-------|-----------|
| Data loss | LOW | No destructive operations have been performed; all migrations are applied |
| Schema inconsistency | MEDIUM | `20260904012000_require_driver_transport_owner` migration ID doesn't exist as folder or row; possible orphaned migration reference |
| Application downtime | MEDIUM | `/api/ready` returns 503, which may cause load balancer to stop sending traffic |
| Data corruption | LOW | All migration SQL is idempotent (uses `IF NOT EXISTS`, `DROP CONSTRAINT IF EXISTS`) |

---

## 7. Recommended Repair Plan (DO NOT EXECUTE YET)

### Step 1: Verify Database Connection
Confirm the live Render backend's `DATABASE_URL` matches the local `.env` (`ep-red-butterfly-azmswhcg.c-3.ap-southeast-1.aws.neon.tech`). If different, query the correct database.

### Step 2: Re-run Readiness Check
After confirming the correct database, re-run `GET /api/ready` to confirm `migrationStatus: 'ok'`.

### Step 3: Address Missing Migration ID `20260904012000_require_driver_transport_owner`
- Verify whether this migration ID was ever intended to exist
- If it was a typo for `20260904120000_require_driver_transport_owner`, no action needed (the correct migration is applied)
- If it was a real migration that was deleted, create a placeholder or remove any references to it

### Step 4: Verify Schema Consistency
Run `npx prisma migrate diff --from-migrations prisma/migrations --script` to compare local migration files against the live database schema. Any differences should be investigated.

### Step 5: If a Migration IS Unfinished
If a different migration (not one of the six listed) has `finished_at IS NULL AND rolled_back_at IS NULL`:
1. Verify the migration's SQL effects exist in the database
2. If effects exist: `npx prisma migrate resolve --applied <migration_name>`
3. If effects don't exist: `npx prisma migrate resolve --rolled-back <migration_name>`, then re-apply

### Step 6: Checksum Mismatches
10 migrations have checksum mismatches due to `IF NOT EXISTS` guards added post-application. These are reported but do NOT block readiness. Consider updating checksums via `prisma migrate resolve` after verifying schema equivalence.

---

## 8. Classification Summary

| Migration ID | Classification | Reason |
|-------------|---------------|--------|
| `20260810000000_canonical_booking_number` | ✅ APPLIED | Row with `finished_at IS NOT NULL AND rolled_back_at IS NULL` exists |
| `20260815000000_create_vehicle_owners` | ✅ APPLIED | Row with `finished_at IS NOT NULL AND rolled_back_at IS NULL` exists |
| `20260818000000_add_transport_owner_to_driver` | ✅ APPLIED | Row with `finished_at IS NOT NULL AND rolled_back_at IS NULL` exists |
| `20260820000000_create_missing_tables` | ✅ APPLIED | Row with `finished_at IS NOT NULL AND rolled_back_at IS NULL` exists |
| `20260905000000_add_trip_expense_paid_by_receipt` | ✅ APPLIED | Row with `finished_at IS NOT NULL AND rolled_back_at IS NULL` exists |
| `20260904012000_require_driver_transport_owner` | ❓ MISSING | No folder, no migration row. Actual folder is `20260904120000_require_driver_transport_owner` (different timestamp) |

---

## 9. Key Difference from Phase J.1 Report

Phase J.1 reported all migrations as applied with checksum mismatches noted as non-blocking. Phase J.2 reveals the additional issue that migration ID `20260904012000_require_driver_transport_owner` does not exist as either a folder or a database row — it may be a typo for `20260904120000_require_driver_transport_owner` (which IS applied). The readiness check failure reported by the user cannot be reproduced against the local database (0 unfinished migrations), suggesting the live Render backend may use a different database connection.