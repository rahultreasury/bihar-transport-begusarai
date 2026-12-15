# Production Incident Report

## Root Cause
Production database schema is behind the Prisma schema. The financial_transactions table is missing voucher_number and idempotency_key columns introduced by migration 20261101120000_finance_module_petrol_pump_and_sequences.

## Missing Columns
- financial_transactions.voucher_number
- financial_transactions.idempotency_key

## Migration Status
- Local database has 20261101 applied.
- Local database has not applied 20261031130000_add_assignment_unique_constraints.
- Local database has not applied 20261102120000_accounting_journal_engine.

## Impact
- Finance API fails with Prisma P2022.
- Admin dashboard cards fail due to schema/API mismatch and possibly pending migrations.

## Required Actions
1. Verify production database identity and backup.
2. Apply approved additive migrations to production.
3. Run prisma migrate deploy only after backup verification.
4. Restart backend and verify health.

## Safety
- No migration applied in this investigation.
- No production data modified.
