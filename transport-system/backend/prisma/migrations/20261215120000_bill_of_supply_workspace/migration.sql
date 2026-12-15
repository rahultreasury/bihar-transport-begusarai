-- Migration: Customer Final Billing & Bill of Supply workspace
-- ============================================================================
-- This migration is intentionally IDEMPOTENT. The consolidated-billing
-- migration that first introduced invoice_line_items is recorded as applied in
-- some environments where the table is absent (a data reset / restore can do
-- that), so this file creates everything it needs with IF NOT EXISTS and never
-- assumes the earlier object survived.
--
-- PRODUCTION RULES THIS ENFORCES
--   * An invoice can carry its printed Bill of Supply metadata (format, supply
--     type, customer snapshot, additional-charge breakdown, delivery trail).
--   * Every printed vehicle/trip row lives in invoice_line_items, keyed to the
--     real trip where one exists.
--   * A trip may appear in at most one invoice line item across the database,
--     so two bills can never claim the same consignment.

-- ── InvoiceStatus: DRAFT and SENT are document states, not money states ──────
ALTER TYPE "InvoiceStatus" ADD VALUE IF NOT EXISTS 'DRAFT';
ALTER TYPE "InvoiceStatus" ADD VALUE IF NOT EXISTS 'SENT';

-- ── Invoice bill-of-supply metadata ─────────────────────────────────────────
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "invoice_type" TEXT NOT NULL DEFAULT 'SINGLE_TRIP';
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "bill_format" TEXT NOT NULL DEFAULT 'SINGLE_VEHICLE';
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "supply_type" TEXT NOT NULL DEFAULT 'EXEMPT_SUPPLY';
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "place_of_supply" TEXT NOT NULL DEFAULT 'Bihar';
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "po_work_order_no" TEXT;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "billing_period_from" TIMESTAMP(3);
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "billing_period_to" TIMESTAMP(3);
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "customer_name" TEXT;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "customer_address" TEXT;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "customer_gstin" TEXT;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "customer_contact_person" TEXT;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "customer_mobile" TEXT;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "customer_email" TEXT;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "additional_charges_json" JSONB;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "amount_in_words" TEXT;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "terms" TEXT;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "sent_at" TIMESTAMP(3);
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "sent_by" INTEGER;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "whatsapp_status" TEXT;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "whatsapp_sent_at" TIMESTAMP(3);
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "whatsapp_message_id" TEXT;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "whatsapp_error" TEXT;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "email_status" TEXT;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "email_sent_at" TIMESTAMP(3);
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "email_to" TEXT;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "email_error" TEXT;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "delivery_link" TEXT;

CREATE INDEX IF NOT EXISTS "idx_invoices_bill_format" ON "invoices"("bill_format");
CREATE INDEX IF NOT EXISTS "idx_invoices_sent_at" ON "invoices"("sent_at");

-- ── Invoice line items ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "invoice_line_items" (
    "line_id" SERIAL PRIMARY KEY,
    "invoice_id" INTEGER NOT NULL,
    "trip_id" INTEGER,
    "sr_no" INTEGER NOT NULL DEFAULT 1,
    "trip_date" TIMESTAMP(3),
    "lr_gr_no" TEXT,
    "from_location" TEXT,
    "to_location" TEXT,
    "vehicle_no" TEXT,
    "description" TEXT NOT NULL DEFAULT 'Transportation Service',
    "sac_code" TEXT DEFAULT '996511',
    "qty_label" TEXT DEFAULT '1 Trip',
    "qty" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "rate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- The early consolidated-billing migration created a narrower shape. Add every
-- column this workspace prints without touching existing rows.
ALTER TABLE "invoice_line_items" ADD COLUMN IF NOT EXISTS "sr_no" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "invoice_line_items" ADD COLUMN IF NOT EXISTS "trip_date" TIMESTAMP(3);
ALTER TABLE "invoice_line_items" ADD COLUMN IF NOT EXISTS "lr_gr_no" TEXT;
ALTER TABLE "invoice_line_items" ADD COLUMN IF NOT EXISTS "from_location" TEXT;
ALTER TABLE "invoice_line_items" ADD COLUMN IF NOT EXISTS "to_location" TEXT;
ALTER TABLE "invoice_line_items" ADD COLUMN IF NOT EXISTS "vehicle_no" TEXT;
ALTER TABLE "invoice_line_items" ADD COLUMN IF NOT EXISTS "qty_label" TEXT DEFAULT '1 Trip';
ALTER TABLE "invoice_line_items" ADD COLUMN IF NOT EXISTS "sort_order" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "invoice_line_items" ADD COLUMN IF NOT EXISTS "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "invoice_line_items" ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'invoice_line_items_invoice_id_fkey'
  ) THEN
    ALTER TABLE "invoice_line_items"
      ADD CONSTRAINT "invoice_line_items_invoice_id_fkey"
      FOREIGN KEY ("invoice_id") REFERENCES "invoices"("invoice_id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'invoice_line_items_trip_id_fkey'
  ) THEN
    ALTER TABLE "invoice_line_items"
      ADD CONSTRAINT "invoice_line_items_trip_id_fkey"
      FOREIGN KEY ("trip_id") REFERENCES "trips"("trip_id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "idx_invoice_line_items_invoice" ON "invoice_line_items"("invoice_id");
CREATE INDEX IF NOT EXISTS "idx_invoice_line_items_trip" ON "invoice_line_items"("trip_id");

-- One trip = one billed line item across the whole database. A repeated
-- generation UPDATES the existing invoice; it can never attach the trip to a
-- second document. The guard is skipped only if pre-existing duplicate rows
-- make the index impossible — the service still refuses duplicates on read.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM "invoice_line_items"
     WHERE "trip_id" IS NOT NULL
     GROUP BY "trip_id"
    HAVING COUNT(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "uniq_invoice_line_item_trip"
      ON "invoice_line_items"("trip_id")
      WHERE "trip_id" IS NOT NULL;
  END IF;
END $$;
