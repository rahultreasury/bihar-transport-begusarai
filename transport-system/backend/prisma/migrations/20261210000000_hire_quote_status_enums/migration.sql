-- Vehicle Hire + Customer Final Quote centralization (step 1 of 2):
-- lifecycle enum additions + the hire billing-model enum.
-- Kept separate from the column migration because ALTER TYPE ... ADD VALUE
-- values cannot be used inside the same transaction that creates them.

ALTER TYPE "TransportRequestStatus" ADD VALUE IF NOT EXISTS 'QUOTE_REJECTED';
ALTER TYPE "TransportRequestStatus" ADD VALUE IF NOT EXISTS 'TO_LOADING';
ALTER TYPE "TransportRequestStatus" ADD VALUE IF NOT EXISTS 'LOADING';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'HireBillingModel') THEN
    CREATE TYPE "HireBillingModel" AS ENUM ('CONTRACT', 'COMMISSION');
  END IF;
END
$$;
