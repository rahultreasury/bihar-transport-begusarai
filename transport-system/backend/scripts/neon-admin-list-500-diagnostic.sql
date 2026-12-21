-- ============================================================================
-- READ-ONLY production diagnostic for:
--   HTTP 500 on GET /api/admin/enquiries and GET /api/admin/bookings
--
-- Safe to paste into the Neon SQL Editor (or run with psql). Every statement
-- is a SELECT against catalogs / aggregate counts. No INSERT/UPDATE/DELETE,
-- no DDL, no customer PII (no names, phones, emails or addresses are read).
--
-- Recommended order:
--   1. migration_state_summary
--   2. failed_or_unfinished_migrations (with logs / timestamps)
--   3. pending_migrations_20261207_to_20261216
--   4. expected_columns_summary  (missing_columns must be [])
--   5. expected_objects_summary  (missing_objects must be [])
--   6. expected_enums_summary    (missing_enum_labels must be [])
--   7. clients_column_details
--   8. row_count_snapshot
--   9. duplicate checks before any UNIQUE index (must return zero rows)
-- ============================================================================


-- 1) Migration-state overview ------------------------------------------------
-- Before recovery expect failed_unfinished_rows >= 1 (20261207150000...).
-- After `prisma migrate resolve --rolled-back` + deploy expect:
--   failed_unfinished_rows = 0, finished_rows = distinct_migrations.
SELECT
  count(*)                                                          AS migration_rows,
  count(DISTINCT migration_name)                                    AS distinct_migrations,
  count(*) FILTER (WHERE finished_at IS NOT NULL)                   AS finished_rows,
  count(*) FILTER (WHERE finished_at IS NULL
                     AND rolled_back_at IS NULL)                    AS failed_unfinished_rows,
  count(*) FILTER (WHERE finished_at IS NULL
                     AND rolled_back_at IS NOT NULL)                AS rolled_back_rows,
  max(finished_at)                                                  AS last_finished_at
FROM _prisma_migrations;


-- 2) Failed / unfinished migration rows --------------------------------------
-- Expected before recovery: the stuck northstar_client_workspace migration.
-- `logs` explains which statement failed and must be resolved (rolled back)
-- before `prisma migrate deploy` can apply pending migrations.
SELECT
  migration_name,
  started_at,
  finished_at,
  rolled_back_at,
  applied_steps_count,
  logs
FROM _prisma_migrations
WHERE finished_at IS NULL
  AND rolled_back_at IS NULL
ORDER BY started_at DESC;


-- 3) State of the post-20261207 migration chain ------------------------------
-- These migrations are blocked while 20261207150000... is failed.
WITH expected(migration_name, seq) AS (
  VALUES
    ('20261207150000_northstar_client_workspace', 1),
    ('20261209120000_booking_enquiry_shipment_timeline', 2),
    ('20261209133000_transport_request_canonical', 3),
    ('20261209170000_single_request_id_reference_code', 4),
    ('20261209180000_widen_transport_request_reference_code', 5),
    ('20261210000000_hire_quote_status_enums', 6),
    ('20261210000100_vehicle_hire_quote_fields', 7),
    ('20261210120000_customer_offer_price_meter', 8),
    ('20261211000000_structured_final_quotation', 9),
    ('20261213120000_give_rate_quotation_enhancements', 10),
    ('20261215120000_bill_of_supply_workspace', 11),
    ('20261216120000_dispatch_draft_fields', 12)
),
latest AS (
  SELECT DISTINCT ON (migration_name)
    migration_name,
    started_at,
    finished_at,
    rolled_back_at,
    applied_steps_count
  FROM _prisma_migrations
  ORDER BY migration_name, started_at DESC NULLS LAST
)
SELECT
  e.seq,
  e.migration_name,
  CASE
    WHEN l.migration_name IS NULL       THEN 'PENDING'
    WHEN l.finished_at IS NOT NULL      THEN 'APPLIED'
    WHEN l.rolled_back_at IS NOT NULL   THEN 'ROLLED_BACK_PENDING_REAPPLY'
    ELSE                                     'FAILED_NEEDS_RESOLVE'
  END AS state,
  l.started_at,
  l.finished_at,
  l.rolled_back_at,
  l.applied_steps_count
FROM expected e
LEFT JOIN latest l ON l.migration_name = e.migration_name
ORDER BY e.seq;


-- 4) Expected columns for the two list endpoints + pending migrations --------
-- Summary row: missing_columns must be [] on a fully migrated database.
WITH expected(table_name, column_name, added_by) AS (
  VALUES
    -- 20261207150000_northstar_client_workspace
    ('clients', 'source', '20261207150000'),
    ('clients', 'credit_limit', '20261207150000'),
    ('clients', 'payment_terms', '20261207150000'),
    ('clients', 'billing_address', '20261207150000'),
    ('bookings', 'client_id', '20261207150000'),
    ('enquiries', 'client_id', '20261207150000'),

    -- 20261209170000_single_request_id_reference_code
    ('enquiries', 'reference_code', '20261209170000'),
    ('bookings', 'reference_code', '20261209170000'),
    ('bookings', 'enquiry_id', '20261209170000'),

    -- 20261209133000_transport_request_canonical + later transport_request columns
    ('transport_requests', 'id', '20261209133000'),
    ('transport_requests', 'referenceCode', '20261209133000'),
    ('transport_requests', 'idempotencyKey', '20261209133000'),
    ('transport_requests', 'customerName', '20261209133000'),
    ('transport_requests', 'customerPhone', '20261209133000'),
    ('transport_requests', 'vehicleType', '20261209133000'),
    ('transport_requests', 'pickupAddress', '20261209133000'),
    ('transport_requests', 'pickupLat', '20261209133000'),
    ('transport_requests', 'pickupLng', '20261209133000'),
    ('transport_requests', 'dropAddress', '20261209133000'),
    ('transport_requests', 'dropLat', '20261209133000'),
    ('transport_requests', 'dropLng', '20261209133000'),
    ('transport_requests', 'distanceKm', '20261209133000'),
    ('transport_requests', 'pickupDate', '20261209133000'),
    ('transport_requests', 'pickupTime', '20261209133000'),
    ('transport_requests', 'materialGoods', '20261209133000'),
    ('transport_requests', 'quantity', '20261209133000'),
    ('transport_requests', 'approxWeight', '20261209133000'),
    ('transport_requests', 'goodsCategory', '20261209133000'),
    ('transport_requests', 'handling', '20261209133000'),
    ('transport_requests', 'specialInstructions', '20261209133000'),
    ('transport_requests', 'status', '20261209133000'),
    ('transport_requests', 'isConfirmedBooking', '20261209133000'),
    ('transport_requests', 'quotedAmountInr', '20261209133000'),
    ('transport_requests', 'assignedVehicleNumber', '20261209133000'),
    ('transport_requests', 'assignedDriverName', '20261209133000'),
    ('transport_requests', 'assignedDriverPhone', '20261209133000'),
    ('transport_requests', 'confirmedAt', '20261209133000'),
    ('transport_requests', 'whatsappAckStatus', '20261209133000'),
    ('transport_requests', 'whatsappMessageId', '20261209133000'),
    ('transport_requests', 'createdAt', '20261209133000'),
    ('transport_requests', 'updatedAt', '20261209133000'),
    ('transport_timeline_events', 'id', '20261209133000'),
    ('transport_timeline_events', 'requestId', '20261209133000'),
    ('transport_timeline_events', 'stage', '20261209133000'),
    ('transport_timeline_events', 'title', '20261209133000'),
    ('transport_timeline_events', 'description', '20261209133000'),
    ('transport_timeline_events', 'locationLabel', '20261209133000'),
    ('transport_timeline_events', 'occurredAt', '20261209133000'),

    -- 20261210000100_vehicle_hire_quote_fields
    ('transport_requests', 'hireBillingModel', '20261210000100'),
    ('transport_requests', 'grossVehicleHireInr', '20261210000100'),
    ('transport_requests', 'commissionInr', '20261210000100'),
    ('transport_requests', 'netVendorPayableInr', '20261210000100'),
    ('transport_requests', 'assignedVehicleId', '20261210000100'),
    ('transport_requests', 'assignedDriverId', '20261210000100'),
    ('transport_requests', 'vendorName', '20261210000100'),
    ('transport_requests', 'baseFreightInr', '20261210000100'),
    ('transport_requests', 'waitingDays', '20261210000100'),
    ('transport_requests', 'waitingRatePerDayInr', '20261210000100'),
    ('transport_requests', 'waitingChargeInr', '20261210000100'),
    ('transport_requests', 'additionalChargeInr', '20261210000100'),
    ('transport_requests', 'additionalChargeNote', '20261210000100'),
    ('transport_requests', 'finalQuoteInr', '20261210000100'),
    ('transport_requests', 'quoteSentAt', '20261210000100'),
    ('transport_requests', 'quoteAcceptedAt', '20261210000100'),
    ('transport_requests', 'quoteRejectedReason', '20261210000100'),

    -- 20261210120000_customer_offer_price_meter
    ('transport_requests', 'customerOfferInr', '20261210120000'),
    ('transport_requests', 'offerUpdatedAt', '20261210120000'),
    ('enquiries', 'customer_offer_inr', '20261210120000'),
    ('enquiries', 'offer_updated_at', '20261210120000'),

    -- 20261211000000_structured_final_quotation
    ('transport_requests', 'rateType', '20261211000000'),
    ('transport_requests', 'unitRateInr', '20261211000000'),
    ('transport_requests', 'gstType', '20261211000000'),
    ('transport_requests', 'gstRatePercent', '20261211000000'),
    ('transport_requests', 'gstOnFreightInr', '20261211000000'),
    ('transport_requests', 'quotationValidityDays', '20261211000000'),
    ('transport_requests', 'quoteValidUntil', '20261211000000'),
    ('transport_requests', 'preparedByName', '20261211000000'),
    ('transport_requests', 'paymentScheduleType', '20261211000000'),
    ('transport_requests', 'paymentMilestones', '20261211000000'),
    ('transport_requests', 'additionalChargeItems', '20261211000000'),
    ('transport_requests', 'additionalChargesTaxInr', '20261211000000'),
    ('transport_requests', 'totalBillingAmountInr', '20261211000000'),

    -- 20261213120000_give_rate_quotation_enhancements
    ('quotation_charges', 'tax_type', '20261213120000'),
    ('quotation_charges', 'tax_rate', '20261213120000'),
    ('quotation_charges', 'tax_amount', '20261213120000'),

    -- 20261215120000_bill_of_supply_workspace
    ('invoices', 'invoice_type', '20261215120000'),
    ('invoices', 'bill_format', '20261215120000'),
    ('invoices', 'supply_type', '20261215120000'),
    ('invoices', 'place_of_supply', '20261215120000'),
    ('invoice_line_items', 'line_id', '20261215120000'),
    ('invoice_line_items', 'invoice_id', '20261215120000'),
    ('invoice_line_items', 'trip_id', '20261215120000'),
    ('invoice_line_items', 'description', '20261215120000'),

    -- 20261216120000_dispatch_draft_fields
    ('trip_dispatches', 'dispatch_date', '20261216120000'),
    ('trip_dispatches', 'dispatch_time', '20261216120000'),
    ('trip_dispatches', 'company_charges', '20261216120000'),
    ('trip_dispatches', 'vendor_charges', '20261216120000')
),
checked AS (
  SELECT
    e.table_name,
    e.column_name,
    e.added_by,
    c.column_name IS NOT NULL AS present,
    c.data_type,
    c.udt_name
  FROM expected e
  LEFT JOIN information_schema.columns c
    ON c.table_schema = 'public'
   AND c.table_name = e.table_name
   AND c.column_name = e.column_name
)
SELECT
  count(*) AS columns_checked,
  count(*) FILTER (WHERE present) AS columns_present,
  count(*) FILTER (WHERE NOT present) AS columns_missing,
  coalesce(
    json_agg(
      json_build_object(
        'table', table_name,
        'column', column_name,
        'added_by', added_by
      )
      ORDER BY table_name, column_name
    ) FILTER (WHERE NOT present),
    '[]'::json
  ) AS missing_columns
FROM checked;


-- 5) Expected tables, indexes and constraints --------------------------------
-- Summary row: missing_objects must be [] on a fully migrated database.
WITH expected(kind, object_name, table_name, added_by) AS (
  VALUES
    -- Tables created by pending migrations
    ('table', 'transport_requests', 'transport_requests', '20261209133000'),
    ('table', 'transport_timeline_events', 'transport_timeline_events', '20261209133000'),
    ('table', 'invoice_line_items', 'invoice_line_items', '20261215120000'),

    -- Indexes
    ('index', 'idx_client_source', 'clients', '20261207150000'),
    ('index', 'idx_bookings_client', 'bookings', '20261207150000'),
    ('index', 'idx_enquiries_client', 'enquiries', '20261207150000'),
    ('index', 'idx_enquiries_reference_code', 'enquiries', '20261209170000'),
    ('index', 'idx_bookings_reference_code', 'bookings', '20261209170000'),
    ('index', 'idx_bookings_enquiry', 'bookings', '20261209170000'),
    ('index', 'transport_requests_referenceCode_key', 'transport_requests', '20261209133000'),
    ('index', 'transport_requests_idempotencyKey_key', 'transport_requests', '20261209133000'),
    ('index', 'idx_transport_request_status', 'transport_requests', '20261209133000'),
    ('index', 'idx_transport_request_phone', 'transport_requests', '20261209133000'),
    ('index', 'idx_transport_request_idempotency', 'transport_requests', '20261209133000'),
    ('index', 'idx_transport_request_created', 'transport_requests', '20261209133000'),
    ('index', 'idx_transport_timeline_request_ordered', 'transport_timeline_events', '20261209133000'),
    ('index', 'idx_transport_request_assigned_vehicle', 'transport_requests', '20261210000100'),
    ('index', 'idx_transport_request_assigned_driver', 'transport_requests', '20261210000100'),
    ('index', 'idx_transport_request_status_created', 'transport_requests', '20261210000100'),
    ('index', 'idx_transport_request_offer_updated', 'transport_requests', '20261210120000'),
    ('index', 'idx_transport_request_quote_valid_until', 'transport_requests', '20261211000000'),
    ('index', 'idx_invoices_bill_format', 'invoices', '20261215120000'),
    ('index', 'idx_invoices_sent_at', 'invoices', '20261215120000'),
    ('index', 'idx_invoice_line_items_invoice', 'invoice_line_items', '20261215120000'),
    ('index', 'idx_invoice_line_items_trip', 'invoice_line_items', '20261215120000'),
    ('index', 'uniq_invoice_line_item_trip', 'invoice_line_items', '20261215120000'),

    -- Constraints (FK / CHECK / PK)
    ('constraint', 'bookings_client_id_fkey', 'bookings', '20261207150000'),
    ('constraint', 'enquiries_client_id_fkey', 'enquiries', '20261207150000'),
    ('constraint', 'transport_requests_pkey', 'transport_requests', '20261209133000'),
    ('constraint', 'transport_timeline_events_pkey', 'transport_timeline_events', '20261209133000'),
    ('constraint', 'transport_timeline_events_requestId_fkey', 'transport_timeline_events', '20261209133000'),
    ('constraint', 'transport_requests_assigned_vehicle_fk', 'transport_requests', '20261210000100'),
    ('constraint', 'transport_requests_assigned_driver_fk', 'transport_requests', '20261210000100'),
    ('constraint', 'chk_transport_request_nonneg_amounts', 'transport_requests', '20261210000100'),
    ('constraint', 'invoice_line_items_invoice_id_fkey', 'invoice_line_items', '20261215120000'),
    ('constraint', 'invoice_line_items_trip_id_fkey', 'invoice_line_items', '20261215120000')
),
checked AS (
  SELECT
    e.kind,
    e.object_name,
    e.table_name,
    e.added_by,
    CASE e.kind
      WHEN 'table' THEN to_regclass(format('public.%I', e.table_name)) IS NOT NULL
      WHEN 'index' THEN to_regclass(format('public.%I', e.object_name)) IS NOT NULL
      WHEN 'constraint' THEN EXISTS (
        SELECT 1
        FROM pg_constraint con
        WHERE con.conname = e.object_name
          AND con.conrelid = to_regclass(format('public.%I', e.table_name))
      )
      ELSE false
    END AS present
  FROM expected e
)
SELECT
  count(*) AS objects_checked,
  count(*) FILTER (WHERE present) AS objects_present,
  count(*) FILTER (WHERE NOT present) AS objects_missing,
  coalesce(
    json_agg(
      json_build_object(
        'kind', kind,
        'name', object_name,
        'table', table_name,
        'added_by', added_by
      )
      ORDER BY kind, object_name
    ) FILTER (WHERE NOT present),
    '[]'::json
  ) AS missing_objects
FROM checked;


-- 6) Expected enum labels ----------------------------------------------------
-- Summary row: missing_enum_labels must be [] on a fully migrated database.
WITH expected(enum_name, label, added_by) AS (
  VALUES
    ('TransportRequestStatus', 'REQUEST_RECEIVED', '20261209133000'),
    ('TransportRequestStatus', 'UNDER_REVIEW', '20261209133000'),
    ('TransportRequestStatus', 'QUOTE_PREPARED', '20261209133000'),
    ('TransportRequestStatus', 'QUOTE_SENT', '20261209133000'),
    ('TransportRequestStatus', 'CUSTOMER_ACCEPTED', '20261209133000'),
    ('TransportRequestStatus', 'BOOKING_CONFIRMED', '20261209133000'),
    ('TransportRequestStatus', 'VEHICLE_ASSIGNED', '20261209133000'),
    ('TransportRequestStatus', 'IN_TRANSIT', '20261209133000'),
    ('TransportRequestStatus', 'DELIVERED', '20261209133000'),
    ('TransportRequestStatus', 'CANCELLED', '20261209133000'),
    ('TransportRequestStatus', 'QUOTE_REJECTED', '20261210000000'),
    ('TransportRequestStatus', 'TO_LOADING', '20261210000000'),
    ('TransportRequestStatus', 'LOADING', '20261210000000'),
    ('WhatsAppAckStatus', 'PENDING', '20261209133000'),
    ('WhatsAppAckStatus', 'SENT', '20261209133000'),
    ('WhatsAppAckStatus', 'FAILED', '20261209133000'),
    ('HireBillingModel', 'CONTRACT', '20261210000000'),
    ('HireBillingModel', 'COMMISSION', '20261210000000'),
    ('QuotationRateType', 'FIXED', 'pre-existing'),
    ('QuotationRateType', 'PER_UNIT', 'pre-existing'),
    ('QuotationRateType', 'PER_KM', '20261213120000'),
    ('QuotationRateType', 'PER_TON', '20261213120000')
),
checked AS (
  SELECT
    e.enum_name,
    e.label,
    e.added_by,
    EXISTS (
      SELECT 1
      FROM pg_type t
      JOIN pg_namespace n ON n.oid = t.typnamespace
      JOIN pg_enum en ON en.enumtypid = t.oid
      WHERE n.nspname = 'public'
        AND t.typname = e.enum_name
        AND en.enumlabel = e.label
    ) AS present
  FROM expected e
)
SELECT
  count(*) AS enum_labels_checked,
  count(*) FILTER (WHERE present) AS enum_labels_present,
  count(*) FILTER (WHERE NOT present) AS enum_labels_missing,
  coalesce(
    json_agg(
      json_build_object(
        'enum', enum_name,
        'label', label,
        'added_by', added_by
      )
      ORDER BY enum_name, label
    ) FILTER (WHERE NOT present),
    '[]'::json
  ) AS missing_enum_labels
FROM checked;


-- 7) clients repaired columns: type / default evidence ------------------------
-- Before repair expect 0 rows; after repair expect source/credit_limit/
-- payment_terms/billing_address with credit_limit DECIMAL(14,2).
SELECT
  column_name,
  data_type,
  udt_name,
  numeric_precision,
  numeric_scale,
  is_nullable,
  column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'clients'
  AND column_name IN ('source', 'credit_limit', 'payment_terms', 'billing_address')
ORDER BY column_name;


-- 8) Safe aggregate row counts (no PII) --------------------------------------
-- Useful to confirm the real data is intact (e.g. 44 enquiries/bookings/trips)
-- and that the list endpoints are failing on schema, not on missing data.
SELECT
  (SELECT count(*) FROM enquiries)                                      AS enquiries_total,
  (SELECT count(*) FROM enquiries WHERE status = 'ENQUIRY_SUBMITTED')   AS enquiries_new,
  (SELECT count(*) FROM bookings)                                       AS bookings_total,
  (SELECT count(*) FROM bookings WHERE archived_at IS NULL)             AS bookings_active,
  (SELECT count(*) FROM trips)                                          AS trips_total,
  (SELECT count(*) FROM clients)                                        AS clients_total,
  (SELECT max(created_at) FROM enquiries)                               AS latest_enquiry_at,
  (SELECT max(created_at) FROM bookings)                                AS latest_booking_at;


-- 9) Duplicate guards before any UNIQUE index -------------------------------
-- Every query below is read-only. A zero-row result (or duplicate_rows = 0)
-- means it is safe to create the matching UNIQUE index. If any rows are
-- returned, resolve those duplicates manually BEFORE deploying migrations;
-- 20261221130000_reconcile_admin_list_schema_repair intentionally skips the
-- three booking/enquiry UNIQUE indexes when duplicates exist, but no data is
-- ever deleted automatically.
--
-- 9a) bookings.enquiry_id — required for idx_bookings_enquiry -----------------
SELECT
  enquiry_id,
  COUNT(*) AS duplicate_rows
FROM bookings
WHERE enquiry_id IS NOT NULL
GROUP BY enquiry_id
HAVING COUNT(*) > 1
ORDER BY duplicate_rows DESC, enquiry_id;

-- 9b) enquiries.reference_code — required for idx_enquiries_reference_code ---
SELECT
  reference_code,
  COUNT(*) AS duplicate_rows
FROM enquiries
WHERE reference_code IS NOT NULL
GROUP BY reference_code
HAVING COUNT(*) > 1
ORDER BY duplicate_rows DESC, reference_code;

-- 9c) bookings.reference_code — required for idx_bookings_reference_code -----
SELECT
  reference_code,
  COUNT(*) AS duplicate_rows
FROM bookings
WHERE reference_code IS NOT NULL
GROUP BY reference_code
HAVING COUNT(*) > 1
ORDER BY duplicate_rows DESC, reference_code;

-- 9d) Existing natural keys that also guard booking/enquiry identity ----------
SELECT 'enquiries.enquiry_number' AS key_name, enquiry_number AS duplicate_value, COUNT(*) AS duplicate_rows
FROM enquiries
GROUP BY enquiry_number
HAVING COUNT(*) > 1
UNION ALL
SELECT 'bookings.booking_number', booking_number, COUNT(*)
FROM bookings
GROUP BY booking_number
HAVING COUNT(*) > 1
UNION ALL
SELECT 'bookings.booking_reference', booking_reference, COUNT(*)
FROM bookings
WHERE booking_reference IS NOT NULL
GROUP BY booking_reference
HAVING COUNT(*) > 1
ORDER BY key_name, duplicate_rows DESC, duplicate_value;

-- 9e) Optional pending-migration tables. Run these only if the table exists
-- (see section 5); a missing table is created by the pending migration.
--
-- invoice_line_items.trip_id — required for uniq_invoice_line_item_trip:
--   SELECT trip_id, COUNT(*) AS duplicate_rows
--   FROM invoice_line_items
--   WHERE trip_id IS NOT NULL
--   GROUP BY trip_id
--   HAVING COUNT(*) > 1
--   ORDER BY duplicate_rows DESC, trip_id;
--
-- transport_requests.referenceCode / idempotencyKey — unique keys:
--   SELECT 'referenceCode' AS key_name, "referenceCode" AS duplicate_value, COUNT(*) AS duplicate_rows
--   FROM transport_requests GROUP BY "referenceCode" HAVING COUNT(*) > 1
--   UNION ALL
--   SELECT 'idempotencyKey', "idempotencyKey", COUNT(*)
--   FROM transport_requests GROUP BY "idempotencyKey" HAVING COUNT(*) > 1;
