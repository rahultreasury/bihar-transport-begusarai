-- Vehicle Hire + Customer Final Quote centralization (step 2 of 2):
-- unified hire terms + itemized customer quote columns on transport_requests.
-- All additive with defaults so existing live rows stay valid; FKs are Int
-- because transport_vehicles.vehicle_id / drivers.driver_id are Int PKs.

ALTER TABLE "transport_requests" ADD COLUMN "hireBillingModel" "HireBillingModel" NOT NULL DEFAULT 'CONTRACT';
ALTER TABLE "transport_requests" ADD COLUMN "grossVehicleHireInr" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "transport_requests" ADD COLUMN "commissionInr" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "transport_requests" ADD COLUMN "netVendorPayableInr" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "transport_requests" ADD COLUMN "assignedVehicleId" INTEGER;
ALTER TABLE "transport_requests" ADD COLUMN "assignedDriverId" INTEGER;
ALTER TABLE "transport_requests" ADD COLUMN "vendorName" VARCHAR(120);
ALTER TABLE "transport_requests" ADD COLUMN "baseFreightInr" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "transport_requests" ADD COLUMN "waitingDays" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "transport_requests" ADD COLUMN "waitingRatePerDayInr" INTEGER NOT NULL DEFAULT 100;
ALTER TABLE "transport_requests" ADD COLUMN "waitingChargeInr" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "transport_requests" ADD COLUMN "additionalChargeInr" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "transport_requests" ADD COLUMN "additionalChargeNote" VARCHAR(160);
ALTER TABLE "transport_requests" ADD COLUMN "finalQuoteInr" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "transport_requests" ADD COLUMN "quoteSentAt" TIMESTAMPTZ(6);
ALTER TABLE "transport_requests" ADD COLUMN "quoteAcceptedAt" TIMESTAMPTZ(6);
ALTER TABLE "transport_requests" ADD COLUMN "quoteRejectedReason" VARCHAR(200);

ALTER TABLE "transport_requests" ALTER COLUMN "assignedVehicleNumber" TYPE VARCHAR(24);
ALTER TABLE "transport_requests" ALTER COLUMN "assignedDriverPhone" TYPE VARCHAR(20);

ALTER TABLE "transport_requests" ADD CONSTRAINT "transport_requests_assigned_vehicle_fk"
  FOREIGN KEY ("assignedVehicleId") REFERENCES "transport_vehicles"("vehicle_id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "transport_requests" ADD CONSTRAINT "transport_requests_assigned_driver_fk"
  FOREIGN KEY ("assignedDriverId") REFERENCES "drivers"("driver_id")
  ON DELETE SET NULL ON UPDATE CASCADE;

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

CREATE INDEX "idx_transport_request_assigned_vehicle" ON "transport_requests"("assignedVehicleId");
CREATE INDEX "idx_transport_request_assigned_driver" ON "transport_requests"("assignedDriverId");
CREATE INDEX "idx_transport_request_status_created" ON "transport_requests"("status", "createdAt" DESC);
