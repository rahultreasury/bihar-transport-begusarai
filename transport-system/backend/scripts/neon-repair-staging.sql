-- Neon staging repair SQL (read-only until executed manually)
-- Target: br-twilight-term-az7u6jn3 / neondb
-- All statements are idempotent and data-preserving.

-- 1. Ensure trip_advances has trip_id column.
ALTER TABLE "trip_advances"
  ADD COLUMN IF NOT EXISTS "trip_id" INTEGER;

-- 2. Make trip_financial_id and booking_id nullable to match Prisma schema.
ALTER TABLE "trip_advances"
  ALTER COLUMN "trip_financial_id" DROP NOT NULL;

ALTER TABLE "trip_advances"
  ALTER COLUMN "booking_id" DROP NOT NULL;

-- 3. Ensure advance adjustment columns exist.
ALTER TABLE "trip_advances"
  ADD COLUMN IF NOT EXISTS "adjusted_amount" DOUBLE PRECISION DEFAULT 0;

ALTER TABLE "trip_advances"
  ADD COLUMN IF NOT EXISTS "adjusted_at" TIMESTAMP(3);

ALTER TABLE "trip_advances"
  ADD COLUMN IF NOT EXISTS "adjustment_reference" TEXT;

-- 4. Ensure trip_id foreign key exists.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'trip_advances_trip_id_fkey'
  ) THEN
    ALTER TABLE "trip_advances"
      ADD CONSTRAINT "trip_advances_trip_id_fkey"
      FOREIGN KEY ("trip_id") REFERENCES "trips"("trip_id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 5. Ensure assignment occupancy columns exist.
ALTER TABLE "trips"
  ADD COLUMN IF NOT EXISTS "assignment_start_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "assignment_end_at" TIMESTAMPTZ;

-- 6. Ensure btree_gist extension is available.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 7. Ensure GiST exclusion constraints exist.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'trips_vehicle_time_exclude'
  ) THEN
    ALTER TABLE "trips"
      ADD CONSTRAINT "trips_vehicle_time_exclude"
      EXCLUDE USING gist (
        "vehicle_id" WITH =,
        tstzrange("assignment_start_at", "assignment_end_at", '[)') WITH &&
      )
      WHERE (
        "vehicle_id" IS NOT NULL
        AND "assignment_start_at" IS NOT NULL
        AND "assignment_end_at" IS NOT NULL
        AND "status" IN ('PENDING','ASSIGNED','TO_LOADING_POINT','AT_LOADING_POINT','LOADED','DISPATCHED','IN_TRANSIT','DELIVERED')
      );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'trips_driver_time_exclude'
  ) THEN
    ALTER TABLE "trips"
      ADD CONSTRAINT "trips_driver_time_exclude"
      EXCLUDE USING gist (
        "driver_id" WITH =,
        tstzrange("assignment_start_at", "assignment_end_at", '[)') WITH &&
      )
      WHERE (
        "driver_id" IS NOT NULL
        AND "assignment_start_at" IS NOT NULL
        AND "assignment_end_at" IS NOT NULL
        AND "status" IN ('PENDING','ASSIGNED','TO_LOADING_POINT','AT_LOADING_POINT','LOADED','DISPATCHED','IN_TRANSIT','DELIVERED')
      );
  END IF;
END $$;

-- 8. Ensure trip-expense enum variants exist on both naming variants.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'trip_expense_type') THEN
    ALTER TYPE "trip_expense_type" ADD VALUE IF NOT EXISTS 'LABOUR';
    ALTER TYPE "trip_expense_type" ADD VALUE IF NOT EXISTS 'DOCUMENTATION';
    ALTER TYPE "trip_expense_type" ADD VALUE IF NOT EXISTS 'PARKING';
    ALTER TYPE "trip_expense_type" ADD VALUE IF NOT EXISTS 'LOCAL_TRANSPORT';
    ALTER TYPE "trip_expense_type" ADD VALUE IF NOT EXISTS 'CUSTOMER_RELATED';
    ALTER TYPE "trip_expense_type" ADD VALUE IF NOT EXISTS 'COMMUNICATION';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'TripExpenseType') THEN
    ALTER TYPE "TripExpenseType" ADD VALUE IF NOT EXISTS 'LABOUR';
    ALTER TYPE "TripExpenseType" ADD VALUE IF NOT EXISTS 'DOCUMENTATION';
    ALTER TYPE "TripExpenseType" ADD VALUE IF NOT EXISTS 'PARKING';
    ALTER TYPE "TripExpenseType" ADD VALUE IF NOT EXISTS 'LOCAL_TRANSPORT';
    ALTER TYPE "TripExpenseType" ADD VALUE IF NOT EXISTS 'CUSTOMER_RELATED';
    ALTER TYPE "TripExpenseType" ADD VALUE IF NOT EXISTS 'COMMUNICATION';
  END IF;
END $$;
