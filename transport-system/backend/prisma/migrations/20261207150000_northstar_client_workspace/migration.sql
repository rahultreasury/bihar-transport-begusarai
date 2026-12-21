-- Northstar Clients workspace
-- Additive schema changes only: direct client links on bookings/enquiries,
-- canonical source/payment-term values and Decimal credit limits.
-- No records are created; existing rows are normalised and linked below.
--
-- IDEMPOTENCY / REPAIR NOTE (2026-12 production incident):
--   The original version of this migration altered clients.credit_limit /
--   payment_terms / source and added bookings.client_id / enquiries.client_id
--   without first creating the columns. On databases built only from the
--   committed migration history, the four clients columns did not exist and
--   this migration failed mid-way (Prisma P3009), blocking every later
--   migration while the dev database happened to contain the columns from
--   manual drift. Every statement below is now safe to re-run against a
--   partially applied database, and the missing clients columns are created
--   idempotently before they are altered.

-- AlterTable: create the clients columns this migration (and schema.prisma)
-- expects. These were never created by an earlier committed migration.
ALTER TABLE "clients"
  ADD COLUMN IF NOT EXISTS "source" TEXT DEFAULT 'OFFLINE_MANUAL',
  ADD COLUMN IF NOT EXISTS "credit_limit" DECIMAL(14,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "payment_terms" TEXT DEFAULT 'TO_PAY_POD',
  ADD COLUMN IF NOT EXISTS "billing_address" TEXT;

-- AlterTable: normalise existing column definitions to the canonical shape
-- declared in prisma/schema.prisma.
ALTER TABLE "clients"
  ALTER COLUMN "credit_limit" SET DATA TYPE DECIMAL(14,2),
  ALTER COLUMN "payment_terms" SET DEFAULT 'TO_PAY_POD',
  ALTER COLUMN "source" SET DEFAULT 'OFFLINE_MANUAL';

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN IF NOT EXISTS "client_id" INTEGER;

-- AlterTable
ALTER TABLE "enquiries" ADD COLUMN IF NOT EXISTS "client_id" INTEGER;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "idx_bookings_client" ON "bookings"("client_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "idx_enquiries_client" ON "enquiries"("client_id");

-- CreateIndex (declared by schema.prisma Client model; never created before)
CREATE INDEX IF NOT EXISTS "idx_client_source" ON "clients"("source");

-- AddForeignKey (PostgreSQL has no ADD CONSTRAINT IF NOT EXISTS — guard via DO)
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
END $$;

DO $$
BEGIN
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

-- Normalise existing client vocabulary to the canonical omnichannel values.
UPDATE "clients" SET "source" = 'OFFLINE_MANUAL' WHERE "source" = 'MANUAL';
UPDATE "clients" SET "source" = 'OMNICHANNEL' WHERE "source" = 'HYBRID';

UPDATE "clients" SET "payment_terms" = 'ADVANCE'      WHERE "payment_terms" = 'Advance';
UPDATE "clients" SET "payment_terms" = 'TO_PAY_POD'   WHERE "payment_terms" = 'To-Pay on POD';
UPDATE "clients" SET "payment_terms" = 'NET_7'        WHERE "payment_terms" = '7 Days';
UPDATE "clients" SET "payment_terms" = 'NET_15'       WHERE "payment_terms" = '15 Days';
UPDATE "clients" SET "payment_terms" = 'NET_30'       WHERE "payment_terms" = '30 Days';

-- Link existing bookings through the trip that already carries the client.
UPDATE "bookings" AS b
SET "client_id" = t."client_id"
FROM (
  SELECT "booking_id", MIN("client_id") AS "client_id"
  FROM "trips"
  WHERE "booking_id" IS NOT NULL AND "client_id" IS NOT NULL
  GROUP BY "booking_id"
) AS t
WHERE b."booking_id" = t."booking_id"
  AND b."client_id" IS NULL;

-- Link existing enquiries by the normalised 10-digit mobile.
UPDATE "enquiries" AS e
SET "client_id" = c."client_id"
FROM "clients" AS c
WHERE e."client_id" IS NULL
  AND c."deleted_at" IS NULL
  AND right(regexp_replace(c."phone", '\D', '', 'g'), 10) = right(regexp_replace(e."customer_mobile", '\D', '', 'g'), 10)
  AND right(regexp_replace(e."customer_mobile", '\D', '', 'g'), 10) ~ '^[6-9][0-9]{9}$';

-- If a booking was linked above, make sure its trips carry the same client.
UPDATE "trips" AS t
SET "client_id" = b."client_id"
FROM "bookings" AS b
WHERE t."booking_id" = b."booking_id"
  AND t."client_id" IS NULL
  AND b."client_id" IS NOT NULL;
