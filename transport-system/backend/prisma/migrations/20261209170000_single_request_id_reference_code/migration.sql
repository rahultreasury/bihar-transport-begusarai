-- Single-ID architecture: one immutable reference_code per order.
--
-- Request ID = Enquiry ID = Booking ID = reference_code (VARCHAR(32)) for the
-- entire lifecycle. Legacy enquiries keep their dated identity
-- (BTB-YYYYMMDD-NNNNNN, derived from enquiry_id + created_at); v1 enquiries
-- carry BTB-XXXXXX. When an enquiry is converted to a booking, the booking
-- copies the EXACT same reference_code (and enquiry_id link) — a second
-- Booking ID is never generated.
--
-- Backfill order matters: enquiries first, then bookings linked to enquiries
-- copy from them, then any remaining standalone bookings fall back to their
-- canonical booking_number (BTB-YYYY-NNNNN) or a derived dated code.
-- Idempotent: safe to re-run (column/index IF NOT EXISTS, backfill WHERE NULL).

ALTER TABLE "enquiries" ADD COLUMN IF NOT EXISTS "reference_code" VARCHAR(32);
ALTER TABLE "bookings" ADD COLUMN IF NOT EXISTS "reference_code" VARCHAR(32);
ALTER TABLE "bookings" ADD COLUMN IF NOT EXISTS "enquiry_id" INTEGER;

-- 1. Enquiries: preserve the canonical enquiry_number when it is already a
--    dated BTB code; otherwise derive BTB-YYYYMMDD-NNNNNN from the PK.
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

-- 2. Bookings linked to an enquiry: copy the enquiry's exact reference_code
--    and enforce the bookings.enquiry_id = enquiries.id link.
UPDATE "bookings" b
SET "reference_code" = e."reference_code",
    "enquiry_id" = e."enquiry_id"
FROM "enquiries" e
WHERE e."booking_id" = b."booking_id"
  AND b."reference_code" IS NULL;

-- 3. Remaining standalone bookings: prefer the canonical booking_number;
--    derive BTB-YYYY-NNNNN from the PK when only a TEMP placeholder exists.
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

CREATE UNIQUE INDEX IF NOT EXISTS "idx_enquiries_reference_code" ON "enquiries" ("reference_code");
CREATE UNIQUE INDEX IF NOT EXISTS "idx_bookings_reference_code" ON "bookings" ("reference_code");
CREATE UNIQUE INDEX IF NOT EXISTS "idx_bookings_enquiry" ON "bookings" ("enquiry_id");
