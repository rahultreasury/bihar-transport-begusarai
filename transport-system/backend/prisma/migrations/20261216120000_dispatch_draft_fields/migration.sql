-- ============================================================================
-- DISPATCH WORKSPACE — DRAFT / CHECKLIST / SEPARATE CHARGE LEDGER FIELDS
-- ============================================================================
--
-- STRICTLY ADDITIVE. Every statement is ADD COLUMN IF NOT EXISTS, so this file
-- is safe to re-run and never drops, rewrites or deletes existing dispatch data.
--
-- These columns let the Dispatch workspace save all entered paperwork BEFORE
-- the vehicle leaves (draft row with status = 'PENDING') without changing the
-- Trip stage, and keep company charges (billed to the customer) separate from
-- vendor charges (owed to the vehicle vendor) so the two ledgers can never be
-- mixed into one duplicate total at settlement time.

ALTER TABLE "trip_dispatches"
  ADD COLUMN IF NOT EXISTS "dispatch_date"        TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "dispatch_time"        TEXT,
  ADD COLUMN IF NOT EXISTS "invoice_date"         TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "invoice_number"       TEXT,
  ADD COLUMN IF NOT EXISTS "actual_weight"        DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "actual_weight_unit"   TEXT,
  ADD COLUMN IF NOT EXISTS "party_invoice_status" TEXT,
  ADD COLUMN IF NOT EXISTS "lr_gr_status"         TEXT,
  ADD COLUMN IF NOT EXISTS "eway_bill_status"     TEXT,
  ADD COLUMN IF NOT EXISTS "other_docs_status"    TEXT,
  ADD COLUMN IF NOT EXISTS "eway_bill_mandatory"  BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS "company_charges"      JSONB,
  ADD COLUMN IF NOT EXISTS "vendor_charges"       JSONB;
