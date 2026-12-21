-- Canonical TransportRequest identity (supersedes 20261209120000).
-- The pre-canonical tables were never deployed with data, so this migration
-- drops them (idempotently) and creates the single-source-of-truth tables:
-- one immutable BTB-XXXXXX referenceCode is Request ID = Enquiry ID =
-- Booking ID for the whole lifecycle.
--
-- Idempotent: guards enum/table/index/constraint creation with IF NOT EXISTS
-- / catalog checks so a re-run after a partial failure is safe.

DROP TABLE IF EXISTS "transport_timeline_events" CASCADE;
DROP TABLE IF EXISTS "shipment_timeline_events" CASCADE;
DROP TABLE IF EXISTS "transport_requests" CASCADE;
DROP TABLE IF EXISTS "booking_enquiries" CASCADE;
DROP TYPE IF EXISTS "BookingEnquiryStatus" CASCADE;
DROP TYPE IF EXISTS "TransportRequestStatus" CASCADE;
DROP TYPE IF EXISTS "WhatsAppAckStatus" CASCADE;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'TransportRequestStatus') THEN
    CREATE TYPE "TransportRequestStatus" AS ENUM (
      'REQUEST_RECEIVED',
      'UNDER_REVIEW',
      'QUOTE_PREPARED',
      'QUOTE_SENT',
      'CUSTOMER_ACCEPTED',
      'BOOKING_CONFIRMED',
      'VEHICLE_ASSIGNED',
      'IN_TRANSIT',
      'DELIVERED',
      'CANCELLED'
    );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'WhatsAppAckStatus') THEN
    CREATE TYPE "WhatsAppAckStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "transport_requests" (
    "id" TEXT NOT NULL,
    "referenceCode" VARCHAR(12) NOT NULL,
    "idempotencyKey" VARCHAR(64) NOT NULL,
    "customerName" VARCHAR(100) NOT NULL,
    "customerPhone" VARCHAR(15) NOT NULL,
    "vehicleType" VARCHAR(50) NOT NULL,
    "pickupAddress" TEXT NOT NULL,
    "pickupLat" DOUBLE PRECISION NOT NULL,
    "pickupLng" DOUBLE PRECISION NOT NULL,
    "dropAddress" TEXT NOT NULL,
    "dropLat" DOUBLE PRECISION NOT NULL,
    "dropLng" DOUBLE PRECISION NOT NULL,
    "distanceKm" INTEGER NOT NULL,
    "pickupDate" DATE NOT NULL,
    "pickupTime" VARCHAR(10) NOT NULL,
    "materialGoods" VARCHAR(120) NOT NULL,
    "quantity" VARCHAR(60),
    "approxWeight" VARCHAR(40) NOT NULL,
    "goodsCategory" VARCHAR(80) NOT NULL,
    "handling" VARCHAR(40) NOT NULL,
    "specialInstructions" TEXT,
    "status" "TransportRequestStatus" NOT NULL DEFAULT 'REQUEST_RECEIVED',
    "isConfirmedBooking" BOOLEAN NOT NULL DEFAULT false,
    "quotedAmountInr" INTEGER,
    "assignedVehicleNumber" VARCHAR(20),
    "assignedDriverName" VARCHAR(100),
    "assignedDriverPhone" VARCHAR(15),
    "confirmedAt" TIMESTAMPTZ(6),
    "whatsappAckStatus" "WhatsAppAckStatus" NOT NULL DEFAULT 'PENDING',
    "whatsappMessageId" VARCHAR(100),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transport_requests_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "transport_timeline_events" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "stage" VARCHAR(40) NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "description" TEXT NOT NULL,
    "locationLabel" VARCHAR(160),
    "occurredAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "transport_timeline_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "transport_requests_referenceCode_key" ON "transport_requests"("referenceCode");
CREATE UNIQUE INDEX IF NOT EXISTS "transport_requests_idempotencyKey_key" ON "transport_requests"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "idx_transport_request_status" ON "transport_requests"("status");
CREATE INDEX IF NOT EXISTS "idx_transport_request_phone" ON "transport_requests"("customerPhone");
CREATE INDEX IF NOT EXISTS "idx_transport_request_idempotency" ON "transport_requests"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "idx_transport_request_created" ON "transport_requests"("createdAt");
CREATE INDEX IF NOT EXISTS "idx_transport_timeline_request_ordered" ON "transport_timeline_events"("requestId", "occurredAt" ASC);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'transport_timeline_events_requestId_fkey'
      AND conrelid = 'transport_timeline_events'::regclass
  ) THEN
    ALTER TABLE "transport_timeline_events"
      ADD CONSTRAINT "transport_timeline_events_requestId_fkey"
      FOREIGN KEY ("requestId") REFERENCES "transport_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
