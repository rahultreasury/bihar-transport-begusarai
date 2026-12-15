-- Structured Final Quotation Fields for /admin/vehicle-hire/:code Quotation Builder
--
-- Adds vendor-hire + customer quotation fields to the v1 TransportRequest row,
-- enabling deterministic backend math, payment milestones, GST/RCM config, and
-- downloadable PDF quotations. All columns are ADD COLUMN IF NOT EXISTS for
-- idempotent replay; existing rows remain valid.
--
-- Stored fields (per referenceCode / requestId):
--   rateType        VARCHAR(20)    NOT NULL DEFAULT 'FIXED'       (FIXED | PER_KM | PER_TON)
--   unitRateInr     INTEGER        NOT NULL DEFAULT 0
--   gstType         VARCHAR(20)    NOT NULL DEFAULT 'RCM'           (RCM | FCM | NONE)
--   gstRatePercent  INTEGER        NOT NULL DEFAULT 5               (0 | 5 | 12 | 18)
--   gstOnFreightInr INTEGER        NOT NULL DEFAULT 0
--   quotationValidityDays INTEGER NOT NULL DEFAULT 15
--   quoteValidUntil   TIMESTAMPTZ(6) NULL
--   preparedByName    VARCHAR(100)   NULL
--   paymentScheduleType VARCHAR(30) NOT NULL DEFAULT 'BOOKING_LOADING_BALANCE'  (FULL_ADVANCE | BOOKING_LOADING_BALANCE | CUSTOM)
--   paymentMilestones JSONB NOT NULL DEFAULT '[]'  (array of { id, label, mode, value, triggerStage, isAutoBalance? })
--   additionalChargeItems JSONB NOT NULL DEFAULT '[]' (array of { id, name, rateInr, quantity, unitLabel, taxPercent, taxAmountInr, lineTotalInr })
--   additionalChargesTaxInr INTEGER NOT NULL DEFAULT 0
--   totalBillingAmountInr INTEGER NOT NULL DEFAULT 0
--
-- Behaviour:
--   - GST RCM:  gstOnFreightInr stored, but 0 added to totalBillingAmountInr ("tax payable by recipient, not billed")
--   - GST FCM:  gstOnFreightInr added to totalBillingAmountInr
--   - GST NONE: gstOnFreightInr = 0
--   - Extra validation: non-balance milestones must sum <= totalBillingAmountInr
--     (400 Bad Request if fixed/percentage advances exceed total billing amount)
--     Auto-compute final "Balance at unloading" milestone as:
--       totalBillingAmountInr - sumOfPriorMilestones

ALTER TABLE "transport_requests"
  ADD COLUMN IF NOT EXISTS "rateType" VARCHAR(20) NOT NULL DEFAULT 'FIXED';

ALTER TABLE "transport_requests"
  ADD COLUMN IF NOT EXISTS "unitRateInr" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "transport_requests"
  ADD COLUMN IF NOT EXISTS "gstType" VARCHAR(20) NOT NULL DEFAULT 'RCM';

ALTER TABLE "transport_requests"
  ADD COLUMN IF NOT EXISTS "gstRatePercent" INTEGER NOT NULL DEFAULT 5;

ALTER TABLE "transport_requests"
  ADD COLUMN IF NOT EXISTS "gstOnFreightInr" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "transport_requests"
  ADD COLUMN IF NOT EXISTS "quotationValidityDays" INTEGER NOT NULL DEFAULT 15;

ALTER TABLE "transport_requests"
  ADD COLUMN IF NOT EXISTS "quoteValidUntil" TIMESTAMPTZ(6);

ALTER TABLE "transport_requests"
  ADD COLUMN IF NOT EXISTS "preparedByName" VARCHAR(100);

ALTER TABLE "transport_requests"
  ADD COLUMN IF NOT EXISTS "paymentScheduleType" VARCHAR(30) NOT NULL DEFAULT 'BOOKING_LOADING_BALANCE';

ALTER TABLE "transport_requests"
  ADD COLUMN IF NOT EXISTS "paymentMilestones" JSONB NOT NULL DEFAULT '[]';

ALTER TABLE "transport_requests"
  ADD COLUMN IF NOT EXISTS "additionalChargeItems" JSONB NOT NULL DEFAULT '[]';

ALTER TABLE "transport_requests"
  ADD COLUMN IF NOT EXISTS "additionalChargesTaxInr" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "transport_requests"
  ADD COLUMN IF NOT EXISTS "totalBillingAmountInr" INTEGER NOT NULL DEFAULT 0;

-- Index for fast lookup of quotations by validity and status
CREATE INDEX IF NOT EXISTS "idx_transport_request_quote_valid_until"
  ON "transport_requests" ("quoteValidUntil")
  WHERE "quoteValidUntil" IS NOT NULL;