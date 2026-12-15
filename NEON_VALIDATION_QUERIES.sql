-- NEON_VALIDATION_QUERIES.sql
-- Read-only validation for Neon staging-candidate branch br-twilight-term-az7u6jn3.
-- Run with DIRECT_DATABASE_URL after repair and after each migration batch.

-- 1. Identity
SELECT current_database() AS database_name,
       current_user AS database_user,
       version() AS postgres_version;

SHOW neon.branch_id;

-- 2. Migration history summary
SELECT COUNT(*) AS total_records,
       COUNT(*) FILTER (WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS successful,
       COUNT(*) FILTER (WHERE finished_at IS NULL AND rolled_back_at IS NULL) AS unfinished,
       COUNT(*) FILTER (WHERE rolled_back_at IS NOT NULL) AS rolled_back
FROM _prisma_migrations;

-- 3. Missing migration check (must return 0 rows after repair)
SELECT m.migration_name
FROM (VALUES
  ('20261018120000_add_assignment_released_event'),
  ('20261028140000_add_partially_paid_invoice_status'),
  ('20261028150000_reconcile_schema_equivalence'),
  ('20261031130000_add_assignment_unique_constraints'),
  ('20261101120000_finance_module_petrol_pump_and_sequences'),
  ('20261102120000_accounting_journal_engine'),
  ('20261103120000_drop_assignment_global_unique_constraints'),
  ('20261104120000_add_assignment_time_windows')
) AS m(migration_name)
WHERE NOT EXISTS (
  SELECT 1 FROM _prisma_migrations p
  WHERE p.migration_name = m.migration_name
    AND p.finished_at IS NOT NULL
    AND p.rolled_back_at IS NULL
);

-- 4. Failed migration check (must be resolved/rolled back or applied, not unfinished)
SELECT migration_name, finished_at, rolled_back_at, applied_steps_count, checksum
FROM _prisma_migrations
WHERE migration_name = '20260820000000_create_missing_tables'
ORDER BY started_at;

-- 5. trip_advances columns and nullability
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_name = 'trip_advances'
  AND column_name IN ('trip_financial_id','booking_id','trip_id','adjusted_amount','adjusted_at','adjustment_reference')
ORDER BY column_name;

-- 6. trip_advances foreign keys
SELECT conname, pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid = 'trip_advances'::regclass
  AND contype = 'f'
ORDER BY conname;

-- 7. trips occupancy columns
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'trips'
  AND column_name IN ('assignment_start_at','assignment_end_at')
ORDER BY column_name;

-- 8. btree_gist extension
SELECT extname, extversion
FROM pg_extension
WHERE extname = 'btree_gist';

-- 9. GiST exclusion constraints
SELECT conname, pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conname IN ('trips_vehicle_time_exclude','trips_driver_time_exclude')
ORDER BY conname;

-- 10. Trip-expense enums
SELECT t.typname, count(e.enumlabel) AS value_count,
       string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder) AS values
FROM pg_type t
JOIN pg_enum e ON t.oid = e.enumtypid
WHERE t.typname IN ('trip_expense_type','TripExpenseType','expense_paid_by','ExpensePaidBy')
GROUP BY t.typname
ORDER BY t.typname;

-- 11. Enquiry and invoice enums
SELECT t.typname, string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder) AS values
FROM pg_type t
JOIN pg_enum e ON t.oid = e.enumtypid
WHERE t.typname IN ('EnquiryEventType','InvoiceStatus')
GROUP BY t.typname
ORDER BY t.typname;

-- 12. Finance and accounting objects
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN (
    'petrol_pumps','petrol_pump_fuel_transactions','petrol_pump_bills',
    'petrol_pump_payments','document_sequences','opening_balances',
    'accounting_accounts','journal_entries','journal_lines'
  )
ORDER BY table_name;

-- 13. Core table counts
SELECT 'trips' AS table_name, count(*) AS row_count FROM trips
UNION ALL SELECT 'trip_advances', count(*) FROM trip_advances
UNION ALL SELECT 'trip_expenses', count(*) FROM trip_expenses
UNION ALL SELECT 'trip_financials', count(*) FROM trip_financials
UNION ALL SELECT 'trip_settlements', count(*) FROM trip_settlements
UNION ALL SELECT 'vehicle_hires', count(*) FROM vehicle_hires
UNION ALL SELECT 'enquiries', count(*) FROM enquiries
UNION ALL SELECT 'bookings', count(*) FROM bookings
ORDER BY table_name;

-- 14. Data integrity: trip advances linked to trips
SELECT count(*) AS total_advances,
       count(*) FILTER (WHERE trip_id IS NOT NULL) AS advances_with_trip,
       count(*) FILTER (WHERE trip_financial_id IS NULL) AS advances_without_financial,
       count(*) FILTER (WHERE booking_id IS NULL) AS advances_without_booking
FROM trip_advances;

-- 15. Occupancy windows for active trips
SELECT count(*) AS active_trips,
       count(*) FILTER (WHERE assignment_start_at IS NOT NULL AND assignment_end_at IS NOT NULL) AS with_window,
       count(*) FILTER (WHERE assignment_start_at IS NULL OR assignment_end_at IS NULL) AS missing_window
FROM trips
WHERE status IN ('PENDING','ASSIGNED','TO_LOADING_POINT','AT_LOADING_POINT','LOADED','DISPATCHED','IN_TRANSIT','DELIVERED');

-- 16. Duplicate active assignment check (must be empty)
SELECT vehicle_id, count(*) AS active_count
FROM trips
WHERE vehicle_id IS NOT NULL
  AND status IN ('PENDING','ASSIGNED','TO_LOADING_POINT','AT_LOADING_POINT','LOADED','DISPATCHED','IN_TRANSIT','DELIVERED')
GROUP BY vehicle_id
HAVING count(*) > 1;

SELECT driver_id, count(*) AS active_count
FROM trips
WHERE driver_id IS NOT NULL
  AND status IN ('PENDING','ASSIGNED','TO_LOADING_POINT','AT_LOADING_POINT','LOADED','DISPATCHED','IN_TRANSIT','DELIVERED')
GROUP BY driver_id
HAVING count(*) > 1;

-- 17. Assignment-related indexes
SELECT indexname, indexdef
FROM pg_indexes
WHERE tablename = 'trips'
  AND (indexname ILIKE '%assignment%' OR indexname ILIKE '%unique_active%')
ORDER BY indexname;

-- 18. Foreign key coverage for trip_advances
SELECT conname
FROM pg_constraint
WHERE conrelid = 'trip_advances'::regclass
  AND contype = 'f'
ORDER BY conname;

-- 19. Application smoke-test queries

-- Bookings available for assignment
SELECT booking_id, status, created_at
FROM bookings
ORDER BY created_at DESC
LIMIT 5;

-- Trips with assignment and resources
SELECT trip_id, trip_number, status, vehicle_id, driver_id,
       assignment_start_at, assignment_end_at
FROM trips
ORDER BY trip_id DESC
LIMIT 10;

-- Vehicle hire workflow rows
SELECT vehicle_hire_id, trip_id, vehicle_id, driver_id, billing_to, business_model, rate_basis, created_at
FROM vehicle_hires
ORDER BY created_at DESC
LIMIT 5;

-- Finance rows
SELECT transaction_id, transaction_type, amount, created_at
FROM financial_transactions
ORDER BY created_at DESC
LIMIT 5;

-- Advances and settlements
SELECT advance_id, trip_id, booking_id, trip_financial_id, amount, adjusted_amount, status
FROM trip_advances
ORDER BY advance_id DESC
LIMIT 10;

SELECT settlement_id, trip_id, booking_id, driver_settlement_status, driver_settlement_amount
FROM trip_settlements
ORDER BY settlement_id DESC
LIMIT 10;

-- 20. Schema drift check: unused lowercase trip-expense type
SELECT c.table_name, c.column_name
FROM information_schema.columns c
WHERE c.udt_name = 'trip_expense_type';
