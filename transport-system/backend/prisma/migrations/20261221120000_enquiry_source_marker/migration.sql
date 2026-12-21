-- Enquiry origin marker
-- ============================================================================
-- WHY
--   The admin "Create Inquiry" screen and the public website form post to the
--   same endpoint. Before this column the only durable evidence of who created
--   an enquiry was the ENQUIRY_CREATED audit event, so an admin-created enquiry
--   could not be distinguished from a website enquiry by a simple persisted
--   read — and the direct-booking path must never trust a client-supplied
--   `source` field.
--
-- VALUES
--   ADMIN_PANEL  authenticated admin created the enquiry
--   WEBSITE      customer-facing form / guest / logged-in customer
--   NULL         legacy row created before this migration. Origin is recovered
--                from ENQUIRY_CREATED metadata by the service; it is never
--                back-filled by guessing.
--
-- SAFETY
--   Additive and idempotent. No existing row is rewritten, no column is
--   dropped, no table is truncated. Re-running this file is a no-op.

ALTER TABLE "enquiries"
  ADD COLUMN IF NOT EXISTS "source" VARCHAR(32);

CREATE INDEX IF NOT EXISTS "idx_enquiries_source"
  ON "enquiries" ("source");
