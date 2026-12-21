-- Vehicle Hire + Customer Final Quote centralization (step 2 of 2):
-- unified hire terms + itemized customer quote columns on transport_requests.
-- All additive with defaults so existing live rows stay valid; FKs are Int
-- because transport_vehicles.vehicle_id / drivers.driver_id are Int PKs.
--
-- Idempotent: ADD COLUMN IF NOT EXISTS / CREATE INDEX IF NOT EXISTS and
-- catalog-guarded constraints make a replay after partial failure safe.

ALTER TABLE "transport_requests" ADD COLUMN IF NOT EXISTS "hireBillingModel" "HireBillingModel" NOT NULL DEFAULT 'CONTRACT';
ALTER TABLE "transport_requests" ADD COLUMN IF NOT EXISTS "grossVehicleHireInr" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "transport_requests" ADD COLUMN IF NOT EXISTS "commissionInr" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "transport_requests" ADD COLUMN IF NOT EXISTS "netVendorPayableInr" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "transport_requests" ADD COLUMN IF NOT EXISTS "assignedVehicleId" INTEGER;
ALTER TABLE "transport_requests" ADD COLUMN IF NOT EXISTS "assignedDriverId" INTEGER;
ALTER TABLE "transport_requests" ADD COLUMN IF NOT EXISTS "vendorName" VARCHAR(120);
ALTER TABLE "transport_requests" ADD COLUMN IF NOT EXISTS "baseFreightInr" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "transport_requests" ADD COLUMN IF NOT EXISTS "waitingDays" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "transport_requests" ADD COLUMN IF NOT EXISTS "waitingRatePerDayInr" INTEGER NOT NULL DEFAULT 100;
ALTER TABLE "transport_requests" ADD COLUMN IF NOT EXISTS "waitingChargeInr" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "transport_requests" ADD COLUMN IF NOT EXISTS "additionalChargeInr" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "transport_requests" ADD COLUMN IF NOT EXISTS "additionalChargeNote" VARCHAR(160);
ALTER TABLE "transport_requests" ADD COLUMN IF NOT EXISTS "finalQuoteInr" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "transport_requests" ADD COLUMN IF NOT EXISTS "quoteSentAt" TIMESTAMPTZ(6);
ALTER TABLE "transport_requests" ADD COLUMN IF NOT EXISTS "quoteAcceptedAt" TIMESTAMPTZ(6);
ALTER TABLE "transport_requests" ADD COLUMN IF NOT EXISTS "quoteRejectedReason" VARCHAR(200);

ALTER TABLE "transport_requests" ALTER COLUMN "assignedVehicleNumber" TYPE VARCHAR(24);
ALTER TABLE "transport_requests" ALTER COLUMN "assignedDriverPhone" TYPE VARCHAR(20);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'transport_requests_assigned_vehicle_fk'
      AND conrelid = 'transport_requests'::regclass
  ) THEN
    ALTER TABLE "transport_requests" ADD CONSTRAINT "transport_requests_assigned_vehicle_fk"
      FOREIGN KEY ("assignedVehicleId") REFERENCES "transport_vehicles"("vehicle_id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'transport_requests_assigned_driver_fk'
      AND conrelid = 'transport_requests'::regclass
  ) THEN
    ALTER TABLE "transport_requests" ADD CONSTRAINT "transport_requests_assigned_driver_fk"
      FOREIGN KEY ("assignedDriverId") REFERENCES "drivers"("driver_id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_transport_request_nonneg_amounts'
      AND conrelid = 'transport_requests'::regclass
  ) THEN
    ALTER TABLE "transport_requests" ADD CONSTRAINT "chk_transport_request_nonneg_amounts" CHECK (
      "grossVehicleHireInr" >= 0
      AND "commissionInr" >= 0
      AND "netVendorPayableInr" >= 0
      AND "baseFreightInr" >= 0
      AND "waitingDays" >= 0
      AND "waitingRatePerDayInr" >= 0
      AND "waitingChargeInr" >= 0
      AND "additionalChargeInr" >= 0
      AND "finalQuoteInr" >= 0
      AND "commissionInr" <= "grossVehicleHireInr"
    );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "idx_transport_request_assigned_vehicle" ON "transport_requests"("assignedVehicleId");
CREATE INDEX IF NOT EXISTS "idx_transport_request_assigned_driver" ON "transport_requests"("assignedDriverId");
CREATE INDEX IF NOT EXISTS "idx_transport_request_status_created" ON "transport_requests"("status", "createdAt" DESC);
