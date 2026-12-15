# PHASE J.4 — LIVE READINESS DIAGNOSTIC

## Read-Only Production Readiness Investigation

**Date:** 2026-11-03
**Database:** Neon PostgreSQL, production branch `br-round-sunset-azup1k92`
**Status:** READ-ONLY. No deployments, no modifications, no Render access.

---

## 1. Live Readiness Response

**Result: CANNOT BE RETRIEVED**

I do not have access to the Render dashboard or the live Render backend URL from this environment. The `GET /api/ready` endpoint cannot be called locally because:

- The Render service URL is not available locally
- Render environment variables (including `DATABASE_URL`) are not inspectable from this environment
- No Render API key or dashboard access is configured locally

The user reported that `GET /api/ready` returns `success: false` with `"Database migrations are in a failed or unfinished state."`, but this response could not be directly verified from this environment.

---

## 2. Readiness Check Implementation (`server.js:358-475`)

### Readiness Logic

The `/api/ready` endpoint performs the following checks in order:

| Step | Check | Failure Result |
|------|-------|----------------|
| 1 | `testPrismaConnection()` — `SELECT 1` | HTTP 503, `database: 'disconnected'` |
| 2 | `SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL` | HTTP 503, `migrationStatus: 'failed_or_unfinished'` |
| 3 | Checksum comparison of applied migrations vs on-disk SQL files | HTTP 200, `checksumStatus: 'mismatch'` (non-blocking) |
| 4 | All checks pass | HTTP 200, `migrationStatus: 'ok'` |

### Critical Code Locations

| File | Line | Purpose |
|------|------|---------|
| `server.js:379-383` | Unfinished migration query | `SELECT ... WHERE finished_at IS NULL AND rolled_back_at IS NULL` |
| `server.js:384-399` | Readiness failure handler | Returns 503 if any unfinished migrations found |
| `server.js:416-438` | Checksum comparison | Compares stored checksum vs on-disk file hash |
| `server.js:438` | Checksum status | `mismatch` if any mismatch, `ok` otherwise |
| `server.js:439` | Migration status | Set to `'ok'` if no unfinished migrations |

### Important Design Decision

The code explicitly states (lines 363-373):

> A migration only blocks readiness when it is UNFINISHED AND UNRESOLVED (finished_at IS NULL AND rolled_back_at IS NULL). Records with rolled_back_at set are NORMAL Prisma history: they are failed attempts that were reconciled with `prisma migrate resolve --rolled-back`.

Checksum mismatches are explicitly documented as **non-blocking** (lines 407-415):

> Checksum mismatches are REPORTED but do NOT block readiness: several historical migrations were edited after application (to add IF NOT EXISTS guards), so their recorded checksums are stale while the applied database state is verified correct.

---

## 3. Local Database Migration State (Reference)

Since I cannot query the live Render database, here is the local database state for comparison:

| Check | Value |
|-------|-------|
| Total migration rows | 52 |
| Unfinished migrations (`finished_at IS NULL AND rolled_back_at IS NULL`) | **0** |
| Failed migrations (rolled back, no corresponding applied row) | None |
| Rolled-back migrations (with corresponding applied row) | Several historical |
| Migration `20260810000000_canonical_booking_number` | APPLIED (row 2 finished) |
| Migration `20260815000000_create_vehicle_owners` | APPLIED (row 2 finished) |
| Migration `20260818000000_add_transport_owner_to_driver` | APPLIED (row 2 finished) |
| Migration `20260820000000_create_missing_tables` | APPLIED (row 2 finished) |
| Migration `20260905000000_add_trip_expense_paid_by_receipt` | APPLIED (row 2 finished) |
| Migration `20260904012000_require_driver_transport_owner` | **DOES NOT EXIST** — no folder, no DB row |
| Actual folder `20260904120000_require_driver_transport_owner` | APPLIED |

---

## 4. Live Database Queries (Not Accessible)

The following read-only queries were requested but **cannot be executed** against the live Render database:

```sql
SELECT COUNT(*) AS total_migrations
FROM "_prisma_migrations";
```

```sql
SELECT migration_name, started_at, finished_at, rolled_back_at
FROM "_prisma_migrations"
WHERE finished_at IS NULL
  AND rolled_back_at IS NULL;
```

```sql
SELECT migration_name, COUNT(*) AS rows,
       MAX(finished_at) AS latest_finished_at
FROM "_prisma_migrations"
GROUP BY migration_name
ORDER BY migration_name;
```

**Reason:** No access to Render dashboard, Render database connection, or Render shell environment. The local `.env` `DATABASE_URL` cannot be assumed to match Render's `DATABASE_URL` without dashboard verification.

---

## 5. Deployed Commit

**Cannot be determined from this environment.**

- Latest local commit: `c0cb89f` — `fix: resolve production driver dashboard stats`
- Render deployed commit: **Unknown** — Render dashboard not accessible
- The local repository may be ahead of, behind, or diverged from the deployed Render service

---

## 6. Server.js Readiness Implementation Comparison

### Local `server.js` Readiness Code

The local `server.js` readiness check:

1. **Calls `testPrismaConnection()`** — verifies DB connectivity
2. **Queries unfinished migrations** — `SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL`
3. **If unfinished found → 503** with `failed_or_unfinished`
4. **Compares checksums** — reported but non-blocking
5. **If all pass → 200** with `migrationStatus: 'ok'`

### Potential Deployment Discrepancy

The deployed Render backend may be running a **different version of `server.js`** than the local version. Specifically:

- The local `server.js` has fixes for `checksumStatus` and `checksumMismatches` scoping bugs (fixed in Phase 5.1)
- If Render is running an older version, the readiness check could behave differently
- The deployed commit SHA is unknown and cannot be compared

---

## 7. Root Cause Analysis

### Possible Explanations for Readiness Failure

| Hypothesis | Evidence | Can Verify Locally? |
|------------|----------|---------------------|
| Render backend uses different Neon database than local `.env` | User confirmed Render DB URLs match local (but this claim cannot be independently verified) | ❌ No |
| Different migration is unfinished in Render's DB (not one of six listed) | Local query shows 0 unfinished; Render's DB not accessible | ❌ No |
| Render backend running older `server.js` with different readiness logic | Local code shows correct logic; deployed version unknown | ❌ No |
| Stale/cached readiness response | Endpoint executes fresh SQL each request | ❓ Possible but unconfirmed |
| Migration ID typo (`20260904012000` vs actual `20260904120000`) | Confirmed — `20260904012000` does not exist; `20260904120000` does | ✅ Locally confirmed |

### Most Likely Explanation

**The readiness check failure may be caused by a migration unfinished in Render's database that is different from the six the user listed.** The local database shows 0 unfinished migrations, but Render's database may have a different state if:

1. Render's `DATABASE_URL` points to a different Neon branch
2. A migration was applied locally but not yet deployed to Render
3. A migration failed during Render's deploy and was never resolved

Without access to Render's database or logs, this cannot be confirmed.

---

## 8. Recommended Next Action (Manual, Requires User Action)

Since I cannot access Render's dashboard or database, the user must perform these steps:

| Step | Action | Location |
|------|--------|----------|
| 1 | Call `GET /api/ready` on the live Render backend and capture the complete response body | Render service URL |
| 2 | Check Render dashboard → Service → Environment Variables → `DATABASE_URL` and `DIRECT_DATABASE_URL` | Render dashboard |
| 3 | Verify both match local `.env` hostnames (`ep-red-butterfly-azmswhcg`) | Compare locally |
| 4 | Open Render dashboard → Service → Shell/Console | Render dashboard |
| 5. Run the three read-only SQL queries against Render's database | Render console |
| 6. If unfinished migrations found, identify the exact migration names | Render database query output |
| 7. If migration `20260904012000_require_driver_transport_owner` appears, verify it's a typo for `20260904120000_require_driver_transport_owner` | Compare locally |

---

## 9. Conclusion

**Root cause cannot be confirmed from this environment.**

The local database shows all migrations applied with zero unfinished records. The readiness check code is correct and would return `migrationStatus: 'ok'` against the local database. The failure reported by the user on the live Render backend cannot be reproduced locally because:

1. Render dashboard access is not available
2. Render's `DATABASE_URL` cannot be verified against local `.env`
3. Render's `_prisma_migrations` table cannot be queried
4. The deployed commit SHA on Render is unknown

**The user must inspect the Render dashboard directly to determine why `/api/ready` reports migration failures.**
