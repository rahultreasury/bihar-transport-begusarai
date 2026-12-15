-- Add BookingEnquiry and ShipmentTimelineEvent tables
--
-- WHY THIS MIGRATION EXISTS
--   New models for the booking checkout / live enquiry radar / shipment
--   tracking features. BookingEnquiry stores the customer transport request
--   with a 6-digit requestCode (BTB-XXXXXX), idempotency key, coordinates,
--   and the full status lifecycle. ShipmentTimelineEvent records each
--   milestone (Request Received → Finding Your Transport → Booking Confirmed
--   → Vehicle Assigned → In Transit → Delivered) with timestamps and notes.
--
-- BACKWARD COMPATIBILITY
--   * Only adds new tables; no existing tables are modified or dropped
--   * Safe to apply against production databases that already have data
--   * Tables are new, so no row migration or data transformation is required

-- 1. Create booking_enquiries table
CREATE TABLE IF NOT EXISTS "booking_enquiries" (
  "id"            TEXT        NOT NULL PRIMARY KEY DEFAULT (gen_random_uuid()),
  "requestCode"   TEXT        NOT NULL UNIQUE,
  "idempotencyKey" TEXT      NOT NULL UNIQUE,
  "customerName"  TEXT        NOT NULL,
  "customerPhone" TEXT        NOT NULL,              -- E.164 format +91XXXXXXXXXX
  "vehicleType"   TEXT        NOT NULL,
  "pickupAddress" TEXT        NOT NULL,
  "pickupLat"     DOUBLE PRECISION NOT NULL,
  "pickupLng"     DOUBLE PRECISION NOT NULL,
  "dropAddress"   TEXT        NOT NULL,
  "dropLat"       DOUBLE PRECISION NOT NULL,
  "dropLng"       DOUBLE PRECISION NOT NULL,
  "distanceKm"    INTEGER     NOT NULL,
  "pickupDate"    DATE        NOT NULL,
  "pickupTime"    TEXT        NOT NULL,
  "materialGoods" TEXT        NOT NULL,
  "quantity"      TEXT        NULL,
  "approxWeight"  TEXT        NOT NULL,
  "goodsCategory" TEXT        NOT NULL,
  "handling"      TEXT        NOT NULL,
  "specialInstructions" TEXT NULL,
  "status"        TEXT        NOT NULL DEFAULT 'SEARCHING_VEHICLE',
  "isBooked"      BOOLEAN     NOT NULL DEFAULT false,
  "assignedVehicleNumber" TEXT NULL,
  "assignedDriverName" TEXT NULL,
  "assignedDriverPhone" TEXT NULL,
  "quotedAmountInr" INTEGER NULL,
  "whatsappAckStatus" TEXT    NOT NULL DEFAULT 'PENDING', -- PENDING | SENT | FAILED
  "whatsappMessageId" TEXT NULL,
  "createdAt"     TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt"     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Create shipment_timeline_events table
CREATE TABLE IF NOT EXISTS "shipment_timeline_events" (
  "id"            TEXT        NOT NULL PRIMARY KEY DEFAULT (gen_random_uuid()),
  "enquiryId"     TEXT        NOT NULL,
  "stage"         TEXT        NOT NULL,
  "title"         TEXT        NOT NULL,
  "description"   TEXT        NOT NULL,
  "locationLabel" TEXT NULL,
  "occurredAt"    TIMESTAMPTZ NOT NULL,

  CONSTRAINT "fk_shipment_timeline_enquiry"
    FOREIGN KEY ("enquiryId") REFERENCES "booking_enquiries"("id") ON DELETE CASCADE
);

-- 3. Composite index on (enquiryId, occurredAt ASC) for ordered timeline retrieval
CREATE UNIQUE INDEX IF NOT EXISTS "booking_enquiries_requestCode_unique" ON "booking_enquiries"("requestCode");
CREATE UNIQUE INDEX IF NOT EXISTS "booking_enquiries_idempotencyKey_unique" ON "booking_enquiries"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "idx_booking_enquiry_status" ON "booking_enquiries"("status");
CREATE INDEX IF NOT EXISTS "idx_booking_enquiry_phone" ON "booking_enquiries"("customerPhone");
CREATE INDEX IF NOT EXISTS "idx_booking_enquiry_idempotency" ON "booking_enquiries"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "idx_booking_enquiry_created" ON "booking_enquiries"("createdAt");
CREATE INDEX IF NOT EXISTS "idx_shipment_timeline_enquiry_ordered" ON "shipment_timeline_events"("enquiryId", "occurredAt" ASC);

-- 4. Helper function and trigger to keep updatedAt current on every row update
CREATE OR REPLACE FUNCTION handle_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updatedAt = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER handle_booking_enquiry_updated_at
  BEFORE UPDATE ON "booking_enquiries"
  FOR EACH ROW EXECUTE FUNCTION handle_updated_at();

-- 5. Index on enquiryId FK for fast cascade deletes
CREATE INDEX IF NOT EXISTS "idx_shipment_timeline_enquiry_fk" ON "shipment_timeline_events"("enquiryId");