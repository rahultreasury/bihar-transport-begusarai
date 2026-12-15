-- Read-only verification queries for Neon staging repair.

SELECT current_database(), current_user, version();

SELECT COUNT(*) AS total,
       COUNT(*) FILTER (WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS successful,
       COUNT(*) FILTER (WHERE finished_at IS NULL AND rolled_back_at IS NULL) AS unfinished,
       COUNT(*) FILTER (WHERE rolled_back_at IS NOT NULL) AS rolled_back
FROM _prisma_migrations;

SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'trip_advances'
  AND column_name IN ('trip_financial_id','booking_id','trip_id','adjusted_amount','adjusted_at','adjustment_reference')
ORDER BY column_name;

SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'trips'
  AND column_name IN ('assignment_start_at','assignment_end_at');

SELECT conname, contype
FROM pg_constraint
WHERE conname IN ('trips_vehicle_time_exclude','trips_driver_time_exclude');

SELECT extname FROM pg_extension WHERE extname = 'btree_gist';

SELECT typname, count(*) AS value_count
FROM pg_type t
JOIN pg_enum e ON t.oid = e.enumtypid
WHERE typname IN ('trip_expense_type','TripExpenseType')
GROUP BY typname;
