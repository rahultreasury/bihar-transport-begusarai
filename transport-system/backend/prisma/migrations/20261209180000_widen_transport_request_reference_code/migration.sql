-- Widen transport_requests.referenceCode to VARCHAR(32) so it matches the
-- single-ID reference_code width on enquiries/bookings (VARCHAR(32)).
-- BTB-XXXXXX codes fit either width; this aligns the canonical request
-- table with the rest of the single-ID architecture.

ALTER TABLE "transport_requests" ALTER COLUMN "referenceCode" TYPE VARCHAR(32);
