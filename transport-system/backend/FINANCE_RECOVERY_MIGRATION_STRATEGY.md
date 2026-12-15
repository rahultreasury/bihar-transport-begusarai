# Finance Recovery Migration Strategy

## Recommended Strategy
Resolve the assignment duplicate conflicts through an approved, record-level remediation process before deploying migrations. Do not bypass Prisma migration ordering.

## Migration Dependency Graph
1. 20261031130000_add_assignment_unique_constraints (blocked by duplicate active assignments)
2. 20261101120000_finance_module_petrol_pump_and_sequences (adds voucher_number, idempotency_key)
3. 20261102120000_accounting_journal_engine (adds journal tables)

## Finance Migration Safety
- Additive only.
- voucher_number and idempotency_key are nullable unique columns.
- Existing financial transaction records are preserved.
- No table recreation or destructive changes.

## Backup and Restore
- Create and verify a database backup before any migration.
- Test restoration in an isolated environment.
- Do not restore over the live database without approval.

## CI Validation
- Apply all migrations to a fresh isolated PostgreSQL database.
- Run backend tests.
- Validate Prisma schema.

## Production Deployment Sequence
1. Verify database identity.
2. Create and verify backup.
3. Obtain approval for assignment remediation.
4. Apply approved migrations.
5. Restart backend.
6. Verify health and Finance APIs.

## Remaining Approval Requirements
- Business approval for assignment duplicate remediation.
- Database administrator approval for migration execution.

## Verdict
BLOCKED
