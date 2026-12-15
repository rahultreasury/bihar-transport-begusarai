-- Northstar Clients workspace
-- Additive schema changes only: direct client links on bookings/enquiries,
-- canonical source/payment-term values and Decimal credit limits.
-- No records are created; existing rows are normalised and linked below.

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "client_id" INTEGER;

-- AlterTable
ALTER TABLE "clients" ALTER COLUMN "credit_limit" SET DATA TYPE DECIMAL(14,2),
ALTER COLUMN "payment_terms" SET DEFAULT 'TO_PAY_POD',
ALTER COLUMN "source" SET DEFAULT 'OFFLINE_MANUAL';

-- AlterTable
ALTER TABLE "enquiries" ADD COLUMN     "client_id" INTEGER;

-- CreateIndex
CREATE INDEX "idx_bookings_client" ON "bookings"("client_id");

-- CreateIndex
CREATE INDEX "idx_enquiries_client" ON "enquiries"("client_id");

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("client_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("client_id") ON DELETE SET NULL ON UPDATE CASCADE;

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
