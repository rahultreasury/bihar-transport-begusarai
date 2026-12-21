-- Reconcile schema drift + production repair for admin list endpoints
-- ============================================================================
-- WHY
--   The production GET /api/admin/enquiries and GET /api/admin/bookings list
--   reads select every scalar column on Enquiry / Booking / their included
--   relations. If a late migration is still pending (or was recorded as
--   applied while its additive columns were never created), Prisma fails with
--   P2022 ("column does not exist") and the endpoint returns HTTP 500.
--
-- SAFETY / BACKWARD COMPATIBILITY
--   * Additive only: every new column is nullable or has a safe default.
--   * Uses ADD COLUMN IF NOT EXISTS / CREATE INDEX IF NOT EXISTS and catalog-
--     guarded constraints, so replay against a fresh or partially repaired DB
--     is a no-op where the object already exists.
--   * NO DROP TABLE, NO DROP COLUMN, NO TRUNCATE, NO data reset. Existing
--     enquiries/bookings/trips rows are preserved.
--   * `enquiries.source` gets DEFAULT 'WEBSITE' for NEW rows only (never
--     admin-created). Existing legacy NULL rows are intentionally left NULL so
--     the service can recover their origin from the immutable ENQUIRY_CREATED
--     audit event (and otherwise conservatively treat them as non-admin).
--   * `invoices.invoice_type` is converted IN PLACE from the legacy InvoiceType
--     enum to TEXT (existing values preserved), then the now-unused enum is
--     dropped. No column drop/re-add.
--   * `bookings.enquiry_id` / `reference_code` uniqueness is only created if
--     the pre-existing data has no duplicate values; duplicates are reported
--     as a NOTICE instead of failing the deploy. Run the read-only duplicate
--     checks in scripts/neon-admin-list-500-diagnostic.sql before deploying.
-- ============================================================================

-- ── 1) Clients workspace (20261207150000 northstar repair) ──────────────────
ALTER TABLE "clients"
  ADD COLUMN IF NOT EXISTS "source" TEXT DEFAULT 'OFFLINE_MANUAL',
  ADD COLUMN IF NOT EXISTS "credit_limit" DECIMAL(14,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "payment_terms" TEXT DEFAULT 'TO_PAY_POD',
  ADD COLUMN IF NOT EXISTS "billing_address" TEXT;

ALTER TABLE "clients"
  ALTER COLUMN "credit_limit" SET DATA TYPE DECIMAL(14,2),
  ALTER COLUMN "payment_terms" SET DEFAULT 'TO_PAY_POD',
  ALTER COLUMN "source" SET DEFAULT 'OFFLINE_MANUAL';

CREATE INDEX IF NOT EXISTS "idx_client_source" ON "clients"("source");

-- ── 2) Bookings / Enquiries columns read by the admin lists ─────────────────
ALTER TABLE "bookings"
  ADD COLUMN IF NOT EXISTS "client_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "reference_code" VARCHAR(32),
  ADD COLUMN IF NOT EXISTS "enquiry_id" INTEGER;

ALTER TABLE "enquiries"
  ADD COLUMN IF NOT EXISTS "client_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "reference_code" VARCHAR(32),
  ADD COLUMN IF NOT EXISTS "source" VARCHAR(32),
  ADD COLUMN IF NOT EXISTS "payment_terms" TEXT,
  ADD COLUMN IF NOT EXISTS "internal_remarks" TEXT,
  ADD COLUMN IF NOT EXISTS "customer_offer_inr" INTEGER,
  ADD COLUMN IF NOT EXISTS "offer_updated_at" TIMESTAMPTZ(6);

-- New enquiries default conservatively to website/non-admin. Legacy NULL rows
-- are not overwritten; isAdminCreatedEnquiry() recovers them from the audit log.
ALTER TABLE "enquiries"
  ALTER COLUMN "source" SET DEFAULT 'WEBSITE';

CREATE INDEX IF NOT EXISTS "idx_bookings_client" ON "bookings"("client_id");
CREATE INDEX IF NOT EXISTS "idx_enquiries_client" ON "enquiries"("client_id");
CREATE INDEX IF NOT EXISTS "idx_enquiries_source" ON "enquiries"("source");

-- Backfill only missing reference codes (exactly the same canonical rules as
-- 20261209170000_single_request_id_reference_code; no existing value is changed).
UPDATE "enquiries"
SET "reference_code" = CASE
  WHEN "enquiry_number" ~ '^BTB-[0-9]{8}-[0-9]+$' THEN "enquiry_number"
  ELSE CONCAT(
    'BTB-',
    TO_CHAR(COALESCE("created_at", now()) AT TIME ZONE 'UTC', 'YYYYMMDD'),
    '-',
    LPAD("enquiry_id"::text, 6, '0')
  )
END
WHERE "reference_code" IS NULL;

UPDATE "bookings" b
SET "reference_code" = e."reference_code",
    "enquiry_id" = e."enquiry_id"
FROM "enquiries" e
WHERE e."booking_id" = b."booking_id"
  AND b."reference_code" IS NULL;

UPDATE "bookings"
SET "reference_code" = CASE
  WHEN "booking_number" LIKE 'BTB-%' AND "booking_number" NOT LIKE 'TEMP-%'
    THEN "booking_number"
  ELSE CONCAT(
    'BTB-',
    TO_CHAR(COALESCE("created_at", now()) AT TIME ZONE 'UTC', 'YYYY'),
    '-',
    LPAD("booking_id"::text, 5, '0')
  )
END
WHERE "reference_code" IS NULL;

-- Unique indexes are created only when the existing data is duplicate-free.
-- On a clean CI database they are always created; on production a duplicate
-- is surfaced as a NOTICE so the migration never aborts mid-deploy.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "enquiries"
    WHERE "reference_code" IS NOT NULL
    GROUP BY "reference_code"
    HAVING COUNT(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "idx_enquiries_reference_code"
      ON "enquiries" ("reference_code");
  ELSE
    RAISE NOTICE 'Skipping idx_enquiries_reference_code: duplicate reference_code values exist';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM "bookings"
    WHERE "reference_code" IS NOT NULL
    GROUP BY "reference_code"
    HAVING COUNT(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "idx_bookings_reference_code"
      ON "bookings" ("reference_code");
  ELSE
    RAISE NOTICE 'Skipping idx_bookings_reference_code: duplicate reference_code values exist';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM "bookings"
    WHERE "enquiry_id" IS NOT NULL
    GROUP BY "enquiry_id"
    HAVING COUNT(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "idx_bookings_enquiry"
      ON "bookings" ("enquiry_id");
  ELSE
    RAISE NOTICE 'Skipping idx_bookings_enquiry: duplicate enquiry_id values exist';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'bookings_client_id_fkey'
      AND conrelid = 'bookings'::regclass
  ) THEN
    ALTER TABLE "bookings"
      ADD CONSTRAINT "bookings_client_id_fkey"
      FOREIGN KEY ("client_id") REFERENCES "clients"("client_id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'enquiries_client_id_fkey'
      AND conrelid = 'enquiries'::regclass
  ) THEN
    ALTER TABLE "enquiries"
      ADD CONSTRAINT "enquiries_client_id_fkey"
      FOREIGN KEY ("client_id") REFERENCES "clients"("client_id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Direct/offline bookings may not have a registered User row. Widening this
-- nullability is backward-compatible and preserves every existing row.
ALTER TABLE "bookings" ALTER COLUMN "user_id" DROP NOT NULL;

-- ── 3) Quotation / enquiry financial fields (20261116120000 repair) ────────
ALTER TABLE "quotations"
  ADD COLUMN IF NOT EXISTS "discount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "final_payable_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "payment_terms" TEXT,
  ADD COLUMN IF NOT EXISTS "internal_remarks" TEXT,
  ADD COLUMN IF NOT EXISTS "confirmed_final_payable_amount" DOUBLE PRECISION;

ALTER TABLE "quotation_versions"
  ADD COLUMN IF NOT EXISTS "discount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "final_payable_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "payment_terms" TEXT,
  ADD COLUMN IF NOT EXISTS "internal_remarks" TEXT;

ALTER TABLE "booking_quotation_snapshots"
  ADD COLUMN IF NOT EXISTS "discount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "final_payable_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "payment_terms" TEXT,
  ADD COLUMN IF NOT EXISTS "internal_remarks" TEXT;

UPDATE "quotations"
SET "final_payable_amount" = "total_billing_amount"
WHERE "final_payable_amount" = 0
  AND "discount" = 0
  AND "total_billing_amount" > 0;

UPDATE "quotation_versions"
SET "final_payable_amount" = "total_billing_amount"
WHERE "final_payable_amount" = 0
  AND "discount" = 0
  AND "total_billing_amount" > 0;

UPDATE "booking_quotation_snapshots"
SET "final_payable_amount" = "total_billing_amount"
WHERE "final_payable_amount" = 0
  AND "discount" = 0
  AND "total_billing_amount" > 0;

ALTER TABLE "quotation_charges"
  ADD COLUMN IF NOT EXISTS "tax_type" VARCHAR(20) DEFAULT 'NO_TAX',
  ADD COLUMN IF NOT EXISTS "tax_rate" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "tax_amount" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- ── 4) Ownerless assignment override audit fields (20261109120000 repair) ───
ALTER TABLE "vehicle_assignments"
  ADD COLUMN IF NOT EXISTS "owner_override" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "owner_override_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "owner_override_by" INTEGER,
  ADD COLUMN IF NOT EXISTS "owner_override_at" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "idx_veh_assign_owner_override"
  ON "vehicle_assignments" ("owner_override")
  WHERE "owner_override" = true;

-- ── 5) Canonical TransportRequest defaults (20261209–20261211 repair) ───────
ALTER TABLE "transport_requests"
  ADD COLUMN IF NOT EXISTS "customerOfferInr" INTEGER,
  ADD COLUMN IF NOT EXISTS "offerUpdatedAt" TIMESTAMPTZ(6);

ALTER TABLE "transport_requests"
  ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP,
  ALTER COLUMN "paymentMilestones" SET DEFAULT '[]'::jsonb,
  ALTER COLUMN "additionalChargeItems" SET DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS "idx_transport_request_offer_updated"
  ON "transport_requests" ("offerUpdatedAt");
CREATE INDEX IF NOT EXISTS "idx_transport_request_assigned_vehicle"
  ON "transport_requests" ("assignedVehicleId");
CREATE INDEX IF NOT EXISTS "idx_transport_request_assigned_driver"
  ON "transport_requests" ("assignedDriverId");
CREATE INDEX IF NOT EXISTS "idx_transport_request_status_created"
  ON "transport_requests" ("status", "createdAt" DESC);

-- ── 6) Invoices + line items (20261215120000 / schema reconciliation) ───────
ALTER TABLE "invoices"
  ADD COLUMN IF NOT EXISTS "invoice_type" TEXT DEFAULT 'SINGLE_TRIP',
  ADD COLUMN IF NOT EXISTS "bill_format" TEXT DEFAULT 'SINGLE_VEHICLE',
  ADD COLUMN IF NOT EXISTS "supply_type" TEXT DEFAULT 'EXEMPT_SUPPLY',
  ADD COLUMN IF NOT EXISTS "place_of_supply" TEXT DEFAULT 'Bihar';

-- Convert invoice_type IN PLACE from the legacy InvoiceType enum to TEXT.
-- Existing values (SINGLE_TRIP / CONSOLIDATED) are preserved.
DO $$
DECLARE
  column_type text;
BEGIN
  SELECT c.udt_name
    INTO column_type
    FROM information_schema.columns c
   WHERE c.table_schema = 'public'
     AND c.table_name = 'invoices'
     AND c.column_name = 'invoice_type';

  IF column_type IS NOT NULL AND column_type <> 'text' THEN
    ALTER TABLE "invoices" ALTER COLUMN "invoice_type" DROP DEFAULT;
    ALTER TABLE "invoices"
      ALTER COLUMN "invoice_type" TYPE TEXT USING "invoice_type"::text;
  END IF;
END $$;

UPDATE "invoices"
SET "invoice_type" = 'SINGLE_TRIP'
WHERE "invoice_type" IS NULL;

ALTER TABLE "invoices"
  ALTER COLUMN "invoice_type" SET DEFAULT 'SINGLE_TRIP',
  ALTER COLUMN "invoice_type" SET NOT NULL,
  ALTER COLUMN "bill_format" DROP NOT NULL,
  ALTER COLUMN "supply_type" DROP NOT NULL,
  ALTER COLUMN "place_of_supply" DROP NOT NULL;

CREATE INDEX IF NOT EXISTS "idx_invoices_type" ON "invoices"("invoice_type");
CREATE INDEX IF NOT EXISTS "idx_invoices_bill_format" ON "invoices"("bill_format");
CREATE INDEX IF NOT EXISTS "idx_invoices_sent_at" ON "invoices"("sent_at");

-- 20261215120000 shape for invoice_line_items (repairs environments where the
-- earlier consolidated-billing table was created with the narrower shape).
ALTER TABLE "invoice_line_items"
  ADD COLUMN IF NOT EXISTS "trip_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "sr_no" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "trip_date" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "lr_gr_no" TEXT,
  ADD COLUMN IF NOT EXISTS "from_location" TEXT,
  ADD COLUMN IF NOT EXISTS "to_location" TEXT,
  ADD COLUMN IF NOT EXISTS "vehicle_no" TEXT,
  ADD COLUMN IF NOT EXISTS "description" TEXT NOT NULL DEFAULT 'Transportation Service',
  ADD COLUMN IF NOT EXISTS "sac_code" TEXT DEFAULT '996511',
  ADD COLUMN IF NOT EXISTS "qty_label" TEXT DEFAULT '1 Trip',
  ADD COLUMN IF NOT EXISTS "qty" DOUBLE PRECISION NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "rate" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "sort_order" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "invoice_line_items"
  ALTER COLUMN "trip_id" DROP NOT NULL,
  ALTER COLUMN "description" SET DEFAULT 'Transportation Service',
  ALTER COLUMN "rate" SET DEFAULT 0,
  ALTER COLUMN "amount" SET DEFAULT 0,
  ALTER COLUMN "sac_code" SET DEFAULT '996511';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'invoice_line_items_trip_id_fkey'
      AND conrelid = 'invoice_line_items'::regclass
  ) THEN
    IF (
      SELECT con.confdeltype
      FROM pg_constraint con
      WHERE con.conname = 'invoice_line_items_trip_id_fkey'
        AND con.conrelid = 'invoice_line_items'::regclass
      LIMIT 1
    ) <> 'n' THEN
      ALTER TABLE "invoice_line_items"
        DROP CONSTRAINT "invoice_line_items_trip_id_fkey";
      ALTER TABLE "invoice_line_items"
        ADD CONSTRAINT "invoice_line_items_trip_id_fkey"
        FOREIGN KEY ("trip_id") REFERENCES "trips"("trip_id")
        ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
  ELSE
    ALTER TABLE "invoice_line_items"
      ADD CONSTRAINT "invoice_line_items_trip_id_fkey"
      FOREIGN KEY ("trip_id") REFERENCES "trips"("trip_id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "idx_invoice_line_items_invoice"
  ON "invoice_line_items"("invoice_id");
CREATE INDEX IF NOT EXISTS "idx_invoice_line_items_trip"
  ON "invoice_line_items"("trip_id");

-- Drop the legacy InvoiceType enum only when no column depends on it anymore.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public'
      AND t.typname = 'InvoiceType'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    JOIN pg_attribute a ON a.atttypid = t.oid
    JOIN pg_class c ON c.oid = a.attrelid
    WHERE n.nspname = 'public'
      AND t.typname = 'InvoiceType'
      AND a.attnum > 0
      AND NOT a.attisdropped
  ) THEN
    DROP TYPE "InvoiceType";
  END IF;
END $$;
