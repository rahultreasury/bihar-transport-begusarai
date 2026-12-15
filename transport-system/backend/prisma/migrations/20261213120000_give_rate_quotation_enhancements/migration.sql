-- Give Rate quotation builder support
--
-- 1. Rate types now distinguish a fixed trip rate from a distance or weight
--    basis, matching the customer's quotation screen:
--      FIXED | PER_KM | PER_TON
--    PER_UNIT is retained for existing rows/callers.
--
-- 2. Every additional-charge line carries its own tax disclosure. The
--    quotation-level `additional_charges_tax` remains the authoritative sum,
--    computed by QuotationService from these rows.

ALTER TYPE "QuotationRateType" ADD VALUE IF NOT EXISTS 'PER_KM';
ALTER TYPE "QuotationRateType" ADD VALUE IF NOT EXISTS 'PER_TON';

ALTER TABLE "quotation_charges"
  ADD COLUMN IF NOT EXISTS "tax_type" VARCHAR(20) DEFAULT 'NO_TAX';

ALTER TABLE "quotation_charges"
  ADD COLUMN IF NOT EXISTS "tax_rate" DOUBLE PRECISION;

ALTER TABLE "quotation_charges"
  ADD COLUMN IF NOT EXISTS "tax_amount" DOUBLE PRECISION NOT NULL DEFAULT 0;
