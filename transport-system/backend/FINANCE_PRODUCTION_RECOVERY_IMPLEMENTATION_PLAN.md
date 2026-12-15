# Finance Production Recovery Implementation Plan

## Migration Architecture
Prisma migrate deploy applies pending migrations in chronological order. The Finance migration depends on the earlier assignment migration completing. Therefore, it cannot be applied independently without a reviewed migration strategy.

## Files to Create or Modify
- No new files created in this investigation.
- Existing pending migrations must be reviewed before execution.

## SQL Changes
- 20261101 adds nullable unique columns voucher_number and idempotency_key to financial_transactions.
- 20261102 creates accounting_accounts, journal_entries and journal_lines.

## Fresh Database Validation
- Apply all migrations to a fresh isolated PostgreSQL database.
- Run prisma validate, prisma generate and backend tests.

## Existing Database Validation
- Verify production database identity.
- Confirm backup and restore.
- Apply approved migrations only after duplicate assignment remediation.

## CI Workflow Changes
- Use isolated PostgreSQL in GitHub Actions.
- Run prisma migrate deploy.
- Run relevant Finance tests.

## Production Deployment Sequence
1. Verify database identity.
2. Create and verify backup.
3. Resolve assignment conflicts with approval.
4. Apply approved migrations.
5. Restart backend.
6. Verify Finance APIs.

## Remaining Blockers
- Production database identity unverified.
- Assignment duplicate conflicts unresolved.
- Backup restore unverified.

## Verdict
BLOCKED
