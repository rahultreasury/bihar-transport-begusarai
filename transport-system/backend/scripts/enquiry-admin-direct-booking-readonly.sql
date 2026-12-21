-- READ-ONLY diagnostics for the admin-created enquiry → direct booking flow.
-- Nothing in this file writes, updates, drops or truncates anything.
--
-- Run after applying migration 20261221120000_enquiry_source_marker.

-- 1. Persisted origin distribution.
SELECT
  COALESCE(e."source", '(legacy NULL)') AS origin,
  COUNT(*) AS enquiries
FROM "enquiries" e
GROUP BY COALESCE(e."source", '(legacy NULL)')
ORDER BY enquiries DESC;

-- 2. Legacy admin-created enquiries that are READY for direct booking but
--    still have no Booking. This is the list the operator may convert from
--    Give Rate → "Save Rate & Create Booking". It is deliberately read-only:
--    no row is changed by this query.
SELECT
  e."enquiry_id",
  e."reference_code" AS enquiry_reference,
  e."enquiry_number",
  e."customer_name",
  e."status" AS enquiry_status,
  e."price_status",
  q."quotation_id",
  q."quotation_number",
  q."status" AS quotation_status,
  q."total_billing_amount",
  e."created_at"
FROM "enquiries" e
JOIN "quotations" q ON q."enquiry_id" = e."enquiry_id"
WHERE e."booking_id" IS NULL
  AND e."source" IS NULL
  AND e."status" IN ('QUOTE_READY', 'AWAITING_CUSTOMER_ACCEPTANCE', 'CUSTOMER_ACCEPTED')
  AND q."status" IN ('RATE_QUOTED', 'SENT')
  AND EXISTS (
    SELECT 1
    FROM "enquiry_events" ev
    WHERE ev."enquiry_id" = e."enquiry_id"
      AND ev."event_type" = 'ENQUIRY_CREATED'
      AND ev."actor_type" = 'ADMIN'
      AND (
        LOWER(COALESCE(ev."metadata"->>'source', '')) IN ('admin_panel', 'manual')
        OR ev."metadata"->>'created_by_admin_id' IS NOT NULL
      )
  )
ORDER BY e."created_at" DESC;

-- 3. Guardrail: website-originated enquiries must never appear as ready for
--    direct booking. Returns zero rows when the separation is correct.
SELECT
  e."enquiry_id",
  e."reference_code",
  e."source",
  e."status"
FROM "enquiries" e
JOIN "quotations" q ON q."enquiry_id" = e."enquiry_id"
WHERE e."booking_id" IS NULL
  AND e."source" = 'WEBSITE'
  AND q."status" IN ('RATE_QUOTED', 'SENT')
ORDER BY e."created_at" DESC;

-- 4. Duplicate-booking guardrail: every enquiry must have at most one Booking.
--    Returns zero rows when the single-booking rule holds.
SELECT
  e."enquiry_id",
  e."reference_code",
  COUNT(b."booking_id") AS bookings
FROM "enquiries" e
JOIN "bookings" b ON b."enquiry_id" = e."enquiry_id"
GROUP BY e."enquiry_id", e."reference_code"
HAVING COUNT(b."booking_id") > 1;
