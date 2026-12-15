-- Customer fare negotiation (live Price Meter on /track/:code and
-- /booking/enquiry/:code).
--
-- transport_requests is the v1 canonical lifecycle row; enquiries is the
-- legacy lifecycle row. Both persist the customer's latest committed offer so
-- the Admin Operations Console and the public tracking DTO read the same
-- value. Recommendations are derived at read time from distance + vehicle
-- type, so no pricing columns are stored here.
--
-- Idempotent: ADD COLUMN IF NOT EXISTS makes a replay safe.

ALTER TABLE "transport_requests"
  ADD COLUMN IF NOT EXISTS "customerOfferInr" INTEGER;

ALTER TABLE "transport_requests"
  ADD COLUMN IF NOT EXISTS "offerUpdatedAt" TIMESTAMPTZ(6);

ALTER TABLE "enquiries"
  ADD COLUMN IF NOT EXISTS "customer_offer_inr" INTEGER;

ALTER TABLE "enquiries"
  ADD COLUMN IF NOT EXISTS "offer_updated_at" TIMESTAMPTZ(6);

-- The admin offer board filters open requests by latest offer timestamp.
CREATE INDEX IF NOT EXISTS "idx_transport_request_offer_updated"
  ON "transport_requests" ("offerUpdatedAt");
