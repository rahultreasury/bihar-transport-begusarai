# Finance Recovery Executable Solution

## Recommended Strategy
Create a reviewed, additive Finance recovery migration with an earlier timestamp than the blocked assignment migration, while making the existing Finance migration idempotent. This allows production Finance schema compatibility without modifying assignment records or marking migrations as applied manually.

## Migration Files
- New migration: 20261030120000_finance_columns_recovery
- Existing migration: 20261101120000_finance_module_petrol_pump_and_sequences (make additive statements idempotent)
- Existing migration: 20261102120000_accounting_journal_engine (make additive statements idempotent)

## SQL Changes
- ALTER TABLE financial_transactions ADD COLUMN IF NOT EXISTS voucher_number TEXT;
- ALTER TABLE financial_transactions ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
- CREATE UNIQUE INDEX IF NOT EXISTS ... (only if safe)
- Journal tables created with IF NOT EXISTS.

## Fresh Database Validation
- Apply all migrations from scratch in isolated PostgreSQL.
- Run prisma validate and generate.
- Run Finance tests.

## Existing Database Validation
- Verify production database identity.
- Create and verify backup.
- Apply approved migration sequence.
- Verify voucher_number and idempotency_key exist.

## CI Workflow Changes
- Use isolated PostgreSQL.
- Run prisma migrate deploy.
- Run Finance tests.

## Production Deployment Sequence
1. Verify database identity.
2. Create and verify backup.
3. Apply approved migrations.
4. Restart backend.
5. Verify Finance APIs.

## Remaining Approval Requirements
- Database administrator approval.
- Business approval for assignment remediation.

## Verdict
READY FOR REVIEW
