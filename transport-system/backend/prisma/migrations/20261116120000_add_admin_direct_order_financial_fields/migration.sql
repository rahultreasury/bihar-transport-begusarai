-- Admin direct-order + final quotation financial fields.
--
-- Add-only and idempotent: every statement guards on IF NOT EXISTS so this
-- migration can be replayed against a database that already received the
-- columns through a manual deploy without changing any existing row.
--
-- `total_billing_amount` remains the GROSS quotation total. `discount` and the
-- server-computed `final_payable_amount` are additive; existing quotations keep
-- their current totals (discount defaults to 0, so final payable equals gross).

ALTER TABLE "enquiries"
  ADD COLUMN IF NOT EXISTS "payment_terms" TEXT,
  ADD COLUMN IF NOT EXISTS "internal_remarks" TEXT;

ALTER TABLE "quotations"
  ADD COLUMN IF NOT EXISTS "discount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "final_payable_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "payment_terms" TEXT,
  ADD COLUMN IF NOT EXISTS "internal_remarks" TEXT,
  ADD COLUMN IF NOT EXISTS "confirmed_final_payable_amount" DOUBLE PRECISION;

-- Backfill only rows that have never been written by the new code path. A
-- quotation with a real total but a zero final payable (created before this
-- migration) is safely treated as "no discount".
UPDATE "quotations"
SET "final_payable_amount" = "total_billing_amount"
WHERE "final_payable_amount" = 0 AND "total_billing_amount" > 0;

ALTER TABLE "quotation_versions"
  ADD COLUMN IF NOT EXISTS "discount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "final_payable_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "payment_terms" TEXT,
  ADD COLUMN IF NOT EXISTS "internal_remarks" TEXT;

UPDATE "quotation_versions"
SET "final_payable_amount" = "total_billing_amount"
WHERE "final_payable_amount" = 0 AND "total_billing_amount" > 0;

ALTER TABLE "booking_quotation_snapshots"
  ADD COLUMN IF NOT EXISTS "discount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "final_payable_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "payment_terms" TEXT,
  ADD COLUMN IF NOT EXISTS "internal_remarks" TEXT;

UPDATE "booking_quotation_snapshots"
SET "final_payable_amount" = "total_billing_amount"
WHERE "final_payable_amount" = 0 AND "total_billing_amount" > 0;
