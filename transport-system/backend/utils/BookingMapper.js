/**
 * BookingMapper
 * Centralized mapping from Prisma Booking rows (with relations) to
 * the flattened API response shape.
 *
 * This is the SINGLE source of truth for booking response formatting.
 * No route or service should build booking response objects inline.
 *
 * SECURITY: Financial fields are role-specific.
 * - ADMIN: Sees final_price (customer fare)
 * - TRANSPORT_OWNER: Does NOT see final_price
 * - DRIVER: Does NOT see final_price
 */

const { resolveEffectiveStage, STAGE_INDEX } = require('./orderStage');

/**
 * Flatten a Booking row (fetched with BookingInclude) into the standard
 * API response shape.
 * WARNING: This includes final_price which is customer fare.
 * Only use this for ADMIN views or when financial visibility is authorized.
 *
 * Hydration: the latest linked Trip is returned with its Vehicle / Driver /
 * Owner relations, and the resolved `vehicle`, `driver`, `operational_stage`
 * and `data_attention` fields are additive. Every existing field keeps its
 * original name and value (with snapshot fallbacks widened, never removed).
 *
 * @param {Object} b - Prisma Booking row with relations
 * @returns {Object}
 */
function flattenBooking(b) {
  const input = b || {};
  const latestTrip = Array.isArray(input.trips) && input.trips.length > 0 ? input.trips[0] : null;
  const tripVehicle = latestTrip?.vehicle || null;
  const tripDriver = latestTrip?.driver || null;
  const tripOwner = latestTrip?.transportOwner || null;
  const client = input.client || null;

  // Prefer the booking-level relation (the canonical assignment row) and fall
  // back to the linked trip's relation so assignments created on the Trip are
  // visible on the order list as well.
  const vehicleRelation = input.vehicle || tripVehicle || null;
  const driverRelation = input.driver || tripDriver || null;

  const vehicleId =
    input.vehicle_id ??
    vehicleRelation?.vehicle_id ??
    tripVehicle?.vehicle_id ??
    latestTrip?.vehicle_id ??
    null;
  const driverId =
    input.driver_id ??
    driverRelation?.driver_id ??
    tripDriver?.driver_id ??
    latestTrip?.driver_id ??
    null;

  const vehicleNumber = vehicleRelation?.vehicle_number ?? input.truck_number_snapshot ?? null;
  const vehicleName = vehicleRelation?.vehicle_name ?? null;
  const vehicleType = vehicleRelation?.vehicle_type ?? null;

  const driverUser = driverRelation?.user || null;
  const driverName =
    driverRelation?.driver_name ||
    [driverRelation?.user?.first_name, driverRelation?.user?.last_name].filter(Boolean).join(' ') ||
    input.driver_name_snapshot ||
    null;
  const driverUserPhone = input.driver?.user?.phone || driverUser?.phone || null;
  // `mobile_snapshot` is only a driver fallback when a driver is actually
  // linked. On some offline bookings it mirrors the customer's phone, so using
  // it unconditionally would invent a driver for an unassigned order.
  const hasDriverIdentity = Boolean(
    driverId || driverRelation || tripDriver?.driver_id || input.driver_name_snapshot
  );
  const driverMobile = hasDriverIdentity
    ? driverRelation?.mobile || tripDriver?.mobile || input.mobile_snapshot || driverUserPhone || null
    : null;
  const driverPhone = hasDriverIdentity
    ? driverUserPhone || driverRelation?.mobile || tripDriver?.mobile || input.mobile_snapshot || null
    : null;

  const customerUserName =
    [input.user?.first_name, input.user?.last_name].filter(Boolean).join(' ') || null;
  const clientName = client?.contact_person || client?.company_name || null;
  const customerName = customerUserName || clientName || null;
  const customerPhone = input.user?.phone || client?.phone || null;
  const customerEmail = input.user?.email || client?.email || null;
  const customerAddress =
    input.user?.address ||
    client?.address ||
    [client?.city, client?.state].filter(Boolean).join(', ') ||
    null;

  const tripOwnerName = tripOwner?.company_name || tripOwner?.owner_name || null;
  const assignedOwnerName =
    input.partner_name_snapshot ||
    input.vehicleOwner?.company_name ||
    input.vehicleOwner?.owner_name ||
    input.partner?.partner_name ||
    input.partner?.owner_name ||
    tripOwnerName ||
    null;

  const deliveryStatus = input.delivery?.current_status ?? null;
  const hasVehicle = Boolean(vehicleId);
  const hasDriver = Boolean(driverId);
  const stageInput = {
    quote_status: input.quote_status,
    status: input.status,
    delivery_current_status: deliveryStatus,
  };
  const resolvedStage = resolveEffectiveStage(stageInput, latestTrip, { hasVehicle, hasDriver });
  const bookingOnlyStage = resolveEffectiveStage(stageInput, null, { hasVehicle, hasDriver });

  // Data-attention flags mirror the repository's DATA_ATTENTION filter.
  const attentionReasons = [];
  if (!(customerName || input.user_id || input.client_id)) {
    attentionReasons.push('missing_customer');
  }
  if (
    resolvedStage.state !== 'blocked' &&
    resolvedStage.index >= STAGE_INDEX.VEHICLE_HIRED &&
    resolvedStage.index <= STAGE_INDEX.POD
  ) {
    if (!hasVehicle) attentionReasons.push('missing_vehicle');
    if (!hasDriver) attentionReasons.push('missing_driver');
  }
  if (
    resolvedStage.state !== 'blocked' &&
    bookingOnlyStage.state !== 'blocked' &&
    resolvedStage.index > bookingOnlyStage.index
  ) {
    attentionReasons.push('stage_lag');
  }

  const hydratedTrip = latestTrip
    ? {
        ...latestTrip,
        vehicle_number: latestTrip.vehicle?.vehicle_number ?? latestTrip.vehicle_number ?? null,
        driver_name: latestTrip.driver?.driver_name ?? latestTrip.driver_name ?? null,
        driver_mobile: latestTrip.driver?.mobile ?? latestTrip.driver_mobile ?? null,
        transport_owner_name: tripOwnerName,
        transport_owner_mobile: tripOwner?.mobile ?? null,
      }
    : null;

  return {
    booking_id: input.booking_id,
    booking_reference: input.booking_reference,
    booking_number: input.booking_number,
    // THE SINGLE customer-facing identifier inherited from the enquiry. For an
    // enquiry-origin booking this equals the enquiry/reference code, not the
    // internal BTB booking number. Standalone bookings mirror booking_number.
    reference_code: input.reference_code || input.booking_reference || input.booking_number,
    // Canonical frontend-facing field (camelCase). booking_number /
    // booking_reference are kept for backward compatibility.
    bookingNumber: input.booking_number,
    user_id: input.user_id,
    client_id: input.client_id ?? client?.client_id ?? null,
    driver_id: driverId,
    vehicle_id: vehicleId,
    pickup_location: input.pickup_location,
    pickup_address: input.pickup_address,
    pickup_city: input.pickup_city,
    pickup_state: input.pickup_state,
    pickup_pincode: input.pickup_pincode,
    pickup_date: input.pickup_date,
    pickup_time: input.pickup_time,
    drop_location: input.drop_location,
    drop_address: input.drop_address,
    drop_city: input.drop_city,
    drop_state: input.drop_state,
    drop_pincode: input.drop_pincode,
    goods_description: input.goods_description,
    goods_type: input.goods_type,
    goods_weight_kg: input.goods_weight_kg,
    goods_volume: input.goods_volume,
    number_of_items: input.number_of_items,
    fragile: input.fragile,
    quantity_unit: input.quantity_unit,
    weight_unit: input.weight_unit,
    special_instructions: input.special_instructions ?? null,
    vehicle_type_required: input.vehicle_type_required,
    estimated_distance_km: input.estimated_distance_km,
    estimated_price: input.estimated_price,
    final_price: input.final_price, // ADMIN ONLY - customer fare
    status: input.status,
    quote_status: input.quote_status,
    confirmation_source: input.confirmation_source ?? null,
    quote_remarks: input.quote_remarks,
    quote_sent_at: input.quote_sent_at,
    quote_accepted_at: input.quote_accepted_at,
    quote_rejected_at: input.quote_rejected_at,
    quote_valid_until: input.quote_valid_until,
    created_at: input.created_at,
    updated_at: input.updated_at,
    confirmed_at: input.confirmed_at,
    driver_assigned_at: input.driver_assigned_at,
    pickup_completed_at: input.pickup_completed_at,
    delivered_at: input.delivered_at,
    // Vehicle info from the assigned TransportVehicle relation (booking row,
    // then the latest linked Trip), with the legacy snapshot as last resort.
    vehicle_id: vehicleId,
    vehicle_number: vehicleNumber,
    vehicle_name: vehicleName,
    vehicle_type: vehicleType,
    // Driver info (relation first, then snapshot taken at assignment time)
    driver_name: driverName,
    driver_mobile: driverMobile,
    driver_name_snapshot: input.driver_name_snapshot ?? null,
    truck_number_snapshot: input.truck_number_snapshot ?? null,
    owner_name_snapshot: input.partner_name_snapshot ?? null,
    mobile_snapshot: input.mobile_snapshot ?? null,

    /* ── The PERSISTED owner / partner of the assignment ────────────────
     * The admin ENQUIRY workspace shows "Owner / Partner" for the assigned
     * vehicle. Returning only `owner_name_snapshot` meant a booking assigned to
     * a self-owned driver (or to a VehicleOwner rather than a Partner) showed
     * "—". These relations are read straight from the live schema relations so
     * the page always has the real owner, with the snapshot as a fallback.
     */
    vehicle_owner_id: input.vehicleOwner?.owner_id ?? null,
    vehicle_owner_name: input.vehicleOwner?.company_name || input.vehicleOwner?.owner_name || null,
    vehicle_owner_phone: input.vehicleOwner?.mobile ?? null,
    partner_id: input.partner?.partner_id ?? null,
    partner_name: input.partner?.partner_name ?? null,
    partner_owner_name: input.partner?.owner_name ?? null,
    transport_owner_id: latestTrip?.transport_owner_id ?? null,
    transport_owner_name: tripOwnerName,
    transport_owner_mobile: tripOwner?.mobile ?? null,
    // One resolved label the UI can render without guessing.
    assigned_owner_name: assignedOwnerName,
    customer_first_name: input.user?.first_name ?? null,
    customer_last_name: input.user?.last_name ?? null,
    customer_email: customerEmail,
    customer_phone: customerPhone,
    customer_address: customerAddress,
    customer_name: customerName,
    customer_linked: Boolean(customerName || customerPhone || input.user_id || input.client_id),
    client_name: client?.company_name ?? null,
    client_contact_person: client?.contact_person ?? null,
    client_phone: client?.phone ?? null,
    driver_user_id: input.driver?.user_id ?? driverRelation?.user_id ?? null,
    driver_first_name: input.driver?.user?.first_name ?? driverUser?.first_name ?? null,
    driver_last_name: input.driver?.user?.last_name ?? driverUser?.last_name ?? null,
    driver_phone: driverPhone,
    // Delivery info
    delivery_current_status: deliveryStatus,
    delivery_status_description: input.delivery?.status_description ?? null,
    current_status: deliveryStatus,
    status_description: input.delivery?.status_description ?? null,
    estimated_pickup_time: input.delivery?.estimated_pickup_time ?? null,
    estimated_delivery_time: input.delivery?.estimated_delivery_time ?? null,
    actual_pickup_time: input.delivery?.actual_pickup_time ?? null,
    actual_delivery_time: input.delivery?.actual_delivery_time ?? null,
    delivery_otp: input.delivery?.delivery_otp ?? null,
    otp_verified: input.delivery?.otp_verified ?? null,
    recipient_name: input.delivery?.recipient_name ?? null,
    delivery_notes: input.delivery?.delivery_notes ?? null,
    // Hydrated relations — additive, deeply null-safe.
    client: client
      ? {
          client_id: client.client_id ?? null,
          client_code: client.client_code ?? null,
          company_name: client.company_name ?? null,
          contact_person: client.contact_person ?? null,
          phone: client.phone ?? null,
          email: client.email ?? null,
          address: client.address ?? null,
          city: client.city ?? null,
          state: client.state ?? null,
        }
      : null,
    vehicle: {
      vehicle_id: vehicleId,
      vehicle_number: vehicleNumber,
      vehicle_name: vehicleName,
      vehicle_type: vehicleType,
      capacity_kg: vehicleRelation?.capacity_kg ?? null,
      capacity_volume: vehicleRelation?.capacity_volume ?? null,
      vehicle_make: vehicleRelation?.vehicle_make ?? null,
      vehicle_model: vehicleRelation?.vehicle_model ?? null,
      current_status: vehicleRelation?.current_status ?? null,
      source: input.vehicle ? 'booking' : tripVehicle ? 'trip' : null,
    },
    driver: {
      driver_id: driverId,
      user_id: input.driver?.user_id ?? driverRelation?.user_id ?? null,
      driver_name: driverName,
      mobile: driverMobile,
      phone: driverPhone,
      license_number: driverRelation?.license_number ?? null,
      rating: driverRelation?.rating ?? null,
      total_deliveries: driverRelation?.total_deliveries ?? null,
      source: input.driver ? 'booking' : tripDriver ? 'trip' : null,
    },
    // Effective operational stage resolved from quote → booking → delivery →
    // trip, identical to the frontend's resolveOrder() projection.
    operational_stage: {
      key: resolvedStage.stage,
      label: resolvedStage.label,
      index: resolvedStage.index,
      state: resolvedStage.state,
      blocked: resolvedStage.blocked,
      blocked_reason: resolvedStage.blocked_reason,
    },
    data_attention: attentionReasons.length > 0,
    attention_reasons: attentionReasons,
    // Trip info (most recent trip, hydrated with vehicle/driver/owner)
    trip: hydratedTrip,
    trips: Array.isArray(input.trips) ? input.trips : [],
  };
}

/**
 * Flatten a Booking row for the admin booking detail view.
 * Includes additional fields like driver user info.
 *
 * @param {Object} b - Prisma Booking row with relations
 * @returns {Object}
 */
function flattenBookingAdminDetail(b) {
  const base = flattenBooking(b);
  return {
    ...base,
    driver_id: b.driver?.driver_id ?? null,
    license_number: b.driver?.license_number ?? null,
    rating: b.driver?.rating ?? null,
    total_deliveries: b.driver?.total_deliveries ?? null,
    vehicle_make: null,
    vehicle_model: null,
    capacity_kg: null,
    per_km_rate: null,
  };
}

/**
 * Flatten a Booking row for the driver's available jobs view.
 * SECURITY: Does NOT include final_price (customer fare) or any BT margin data.
 * Driver sees only trip/payment information relevant to them.
 *
 * @param {Object} b - Prisma Booking row with relations
 * @returns {Object}
 */
function flattenBookingForDriver(b) {
  return {
    booking_id: b.booking_id,
    booking_reference: b.booking_reference,
    booking_number: b.booking_number,
    // Canonical frontend-facing field (camelCase). booking_number /
    // booking_reference are kept for backward compatibility.
    bookingNumber: b.booking_number,
    user_id: b.user_id,
    driver_id: b.driver_id,
    vehicle_id: b.vehicle_id,
    pickup_location: b.pickup_location,
    pickup_address: b.pickup_address,
    pickup_city: b.pickup_city,
    pickup_state: b.pickup_state,
    pickup_pincode: b.pickup_pincode,
    pickup_date: b.pickup_date,
    pickup_time: b.pickup_time,
    drop_location: b.drop_location,
    drop_address: b.drop_address,
    drop_city: b.drop_city,
    drop_state: b.drop_state,
    drop_pincode: b.drop_pincode,
    goods_description: b.goods_description,
    goods_type: b.goods_type,
    goods_weight_kg: b.goods_weight_kg,
    goods_volume: b.goods_volume,
    number_of_items: b.number_of_items,
    fragile: b.fragile,
    quantity_unit: b.quantity_unit,
    weight_unit: b.weight_unit,
    vehicle_type_required: b.vehicle_type_required,
    estimated_distance_km: b.estimated_distance_km,
    estimated_price: b.estimated_price,
    // NO final_price - driver must NOT see customer fare
    status: b.status,
    created_at: b.created_at,
    updated_at: b.updated_at,
    confirmed_at: b.confirmed_at,
    driver_assigned_at: b.driver_assigned_at,
    pickup_completed_at: b.pickup_completed_at,
    delivered_at: b.delivered_at,
    customer_first_name: b.user?.first_name ?? null,
    customer_last_name: b.user?.last_name ?? null,
    customer_phone: b.user?.phone ?? null,
    customer_address: b.user?.address ?? null,
    vehicle_number: b.vehicle?.vehicle_number ?? null,
    vehicle_name: b.vehicle?.vehicle_name ?? null,
    vehicle_type: b.vehicle?.vehicle_type ?? null,
    vehicle_make: b.vehicle?.vehicle_make ?? null,
    vehicle_model: b.vehicle?.vehicle_model ?? null,
    current_status: b.delivery?.current_status ?? null,
    status_description: b.delivery?.status_description ?? null,
    estimated_pickup_time: b.delivery?.estimated_pickup_time ?? null,
    estimated_delivery_time: b.delivery?.estimated_delivery_time ?? null,
    actual_pickup_time: b.delivery?.actual_pickup_time ?? null,
    actual_delivery_time: b.delivery?.actual_delivery_time ?? null,
    delivery_otp: b.delivery?.delivery_otp ?? null,
  };
}

/**
 * Flatten a Booking row for transport owner view.
 * SECURITY: Does NOT include final_price (customer fare) or any BT margin data.
 * Owner sees only their business/settlement information.
 *
 * @param {Object} b - Prisma Booking row with relations
 * @returns {Object}
 */
function flattenBookingForTransportOwner(b) {
  return {
    booking_id: b.booking_id,
    booking_reference: b.booking_reference,
    booking_number: b.booking_number,
    bookingNumber: b.booking_number,
    user_id: b.user_id,
    driver_id: b.driver_id,
    vehicle_id: b.vehicle_id,
    pickup_location: b.pickup_location,
    pickup_address: b.pickup_address,
    pickup_city: b.pickup_city,
    pickup_state: b.pickup_state,
    pickup_pincode: b.pickup_pincode,
    pickup_date: b.pickup_date,
    pickup_time: b.pickup_time,
    drop_location: b.drop_location,
    drop_address: b.drop_address,
    drop_city: b.drop_city,
    drop_state: b.drop_state,
    drop_pincode: b.drop_pincode,
    goods_description: b.goods_description,
    goods_type: b.goods_type,
    goods_weight_kg: b.goods_weight_kg,
    goods_volume: b.goods_volume,
    number_of_items: b.number_of_items,
    fragile: b.fragile,
    quantity_unit: b.quantity_unit,
    weight_unit: b.weight_unit,
    vehicle_type_required: b.vehicle_type_required,
    estimated_distance_km: b.estimated_distance_km,
    estimated_price: b.estimated_price,
    // NO final_price - owner must NOT see customer fare
    status: b.status,
    created_at: b.created_at,
    updated_at: b.updated_at,
    confirmed_at: b.confirmed_at,
    driver_assigned_at: b.driver_assigned_at,
    pickup_completed_at: b.pickup_completed_at,
    delivered_at: b.delivered_at,
    vehicle_number: b.vehicle?.vehicle_number ?? null,
    vehicle_name: b.vehicle?.vehicle_name ?? null,
    vehicle_type: b.vehicle?.vehicle_type ?? null,
    driver_name: b.driver?.driver_name ?? null,
    driver_mobile: b.driver?.mobile ?? null,
    current_status: b.delivery?.current_status ?? null,
    status_description: b.delivery?.status_description ?? null,
  };
}

/**
 * Flatten a Booking row for the Partner's trips view.
 * SECURITY: Does NOT include final_price (customer fare) or any BT margin data.
 * Partner sees their business-relevant information including commission.
 *
 * @param {Object} b - Prisma Booking row with relations
 * @returns {Object}
 */
function flattenBookingForPartner(b) {
  return {
    booking_id: b.booking_id,
    booking_reference: b.booking_reference,
    booking_number: b.booking_number,
    bookingNumber: b.booking_number,
    user_id: b.user_id,
    driver_id: b.driver_id,
    vehicle_id: b.vehicle_id,
    pickup_location: b.pickup_location,
    pickup_address: b.pickup_address,
    pickup_city: b.pickup_city,
    pickup_state: b.pickup_state,
    pickup_pincode: b.pickup_pincode,
    pickup_date: b.pickup_date,
    pickup_time: b.pickup_time,
    drop_location: b.drop_location,
    drop_address: b.drop_address,
    drop_city: b.drop_city,
    drop_state: b.drop_state,
    drop_pincode: b.drop_pincode,
    goods_description: b.goods_description,
    goods_type: b.goods_type,
    goods_weight_kg: b.goods_weight_kg,
    goods_volume: b.goods_volume,
    number_of_items: b.number_of_items,
    fragile: b.fragile,
    quantity_unit: b.quantity_unit,
    weight_unit: b.weight_unit,
    vehicle_type_required: b.vehicle_type_required,
    estimated_distance_km: b.estimated_distance_km,
    estimated_price: b.estimated_price,
    // NO final_price - partner must NOT see customer fare
    status: b.status,
    quote_status: b.quote_status,
    confirmation_source: b.confirmation_source ?? null,
    created_at: b.created_at,
    updated_at: b.updated_at,
    confirmed_at: b.confirmed_at,
    driver_assigned_at: b.driver_assigned_at,
    pickup_completed_at: b.pickup_completed_at,
    delivered_at: b.delivered_at,
    // Vehicle info from assigned TransportVehicle relation.
    vehicle_number: b.vehicle?.vehicle_number ?? null,
    vehicle_name: b.vehicle?.vehicle_name ?? null,
    vehicle_type: b.vehicle?.vehicle_type ?? null,
    // Driver info
    driver_name: b.driver?.driver_name ?? null,
    driver_mobile: b.driver?.mobile ?? null,
    // Partner commission info (their earnings)
    commission_percentage: b.commission_percentage ?? 0,
    commission_amount: b.commission_amount ?? 0,
    commission_type: b.commission_type ?? 'percentage',
    // Settlement info
    settlement_status: b.settlement_status ?? 'pending',
    // Delivery info
    current_status: b.delivery?.current_status ?? null,
    status_description: b.delivery?.status_description ?? null,
    estimated_pickup_time: b.delivery?.estimated_pickup_time ?? null,
    estimated_delivery_time: b.delivery?.estimated_delivery_time ?? null,
    actual_pickup_time: b.delivery?.actual_pickup_time ?? null,
    actual_delivery_time: b.delivery?.actual_delivery_time ?? null,
    delivery_otp: b.delivery?.delivery_otp ?? null,
    otp_verified: b.delivery?.otp_verified ?? null,
    recipient_name: b.delivery?.recipient_name ?? null,
    delivery_notes: b.delivery?.delivery_notes ?? null,
  };
}

/**
 * Flatten a Trip row (with relations) into a partner-safe shape.
 *
 * A Trip is a first-class trip record (the "Booking as the trip record"
 * architecture). The partner can only see trips whose transport owner is
 * linked to their own partner account — this mapper is only ever applied to
 * trips that have already been scoped by ownership.
 *
 * SECURITY: excludes BT-internal margin fields (bt_commission, bt_margin)
 * and customer-only financial fields (freight_amount is the customer fare,
 * so it is excluded from the partner view; the partner sees only their
 * commission share).
 *
 * @param {Object} t - Prisma Trip row with relations
 * @returns {Object}
 */
function flattenTripForPartner(t) {
  return {
    trip_id: t.trip_id,
    trip_number: t.trip_number,
    booking_id: t.booking_id ?? null,
    source_type: t.source_type ?? null,
    pickup_location: t.pickup_location ?? null,
    pickup_city: t.pickup_city ?? null,
    drop_location: t.drop_location ?? null,
    drop_city: t.drop_city ?? null,
    distance_km: t.distance_km ?? null,
    trip_date: t.trip_date ?? null,
    expected_delivery_date: t.expected_delivery_date ?? null,
    trip_delivered_date: t.trip_delivered_date ?? null,
    status: t.status ?? null,
    created_at: t.created_at ?? null,
    updated_at: t.updated_at ?? null,
    completed_at: t.completed_at ?? null,
    cancelled_at: t.cancelled_at ?? null,
    notes: t.notes ?? null,
    // Route convenience
    route: [t.pickup_city, t.drop_city].filter(Boolean).join(' → ') || null,
    // Vehicle info from assigned TransportVehicle relation.
    vehicle_id: t.vehicle?.vehicle_id ?? null,
    vehicle_number: t.vehicle?.vehicle_number ?? null,
    vehicle_name: t.vehicle?.vehicle_name ?? null,
    vehicle_type: t.vehicle?.vehicle_type ?? null,
    // Driver info
    driver_id: t.driver?.driver_id ?? null,
    driver_name: t.driver?.driver_name ?? null,
    driver_mobile: t.driver?.mobile ?? null,
    driver_license: t.driver?.license_number ?? null,
    // Transport Owner (linked to this partner)
    transport_owner_id: t.transportOwner?.owner_id ?? t.transport_owner_id ?? null,
    transport_owner_name: t.transportOwner?.owner_name ?? null,
    transport_owner_company: t.transportOwner?.company_name ?? null,
    // Client / customer info (read-only, no financials)
    user_id: t.user?.user_id ?? null,
    customer_name: [t.user?.first_name, t.user?.last_name]
      .filter(Boolean)
      .join(' ') || null,
    customer_phone: t.user?.phone ?? null,
    client_id: t.client?.client_id ?? null,
    offline_client_name: t.client?.company_name ?? null,
    // Linked booking (if any)
    booking_number: t.booking?.booking_number ?? null,
    booking_status: t.booking?.status ?? null,
  };
}

/**
 * Flatten a Trip row for the authenticated driver's trips view.
 * SECURITY: excludes customer-only financial fields (freight_amount is the
 * customer fare, so it is excluded). Driver sees only their operational
 * trip data — route, vehicle, status, and their own payout.
 *
 * @param {Object} t - Prisma Trip row with relations
 * @returns {Object}
 */
function flattenTripForDriver(t) {
  return {
    trip_id: t.trip_id,
    trip_number: t.trip_number,
    booking_id: t.booking_id ?? null,
    source_type: t.source_type ?? null,
    pickup_location: t.pickup_location ?? null,
    pickup_city: t.pickup_city ?? null,
    drop_location: t.drop_location ?? null,
    drop_city: t.drop_city ?? null,
    distance_km: t.distance_km ?? null,
    trip_date: t.trip_date ?? null,
    expected_delivery_date: t.expected_delivery_date ?? null,
    trip_delivered_date: t.trip_delivered_date ?? null,
    status: t.status ?? null,
    created_at: t.created_at ?? null,
    updated_at: t.updated_at ?? null,
    completed_at: t.completed_at ?? null,
    cancelled_at: t.cancelled_at ?? null,
    notes: t.notes ?? null,
    // Route convenience
    route: [t.pickup_city, t.drop_city].filter(Boolean).join(' → ') || null,
    // Vehicle info from assigned TransportVehicle relation.
    vehicle_id: t.vehicle?.vehicle_id ?? null,
    vehicle_number: t.vehicle?.vehicle_number ?? null,
    vehicle_name: t.vehicle?.vehicle_name ?? null,
    vehicle_type: t.vehicle?.vehicle_type ?? null,
    // Driver info (this IS the authenticated driver)
    driver_id: t.driver?.driver_id ?? null,
    driver_name: t.driver?.driver_name ?? null,
    driver_mobile: t.driver?.mobile ?? null,
    // Transport Owner (read-only, for context)
    transport_owner_id: t.transportOwner?.owner_id ?? t.transport_owner_id ?? null,
    transport_owner_name: t.transportOwner?.owner_name ?? null,
    // Client / customer info (read-only, no financials)
    user_id: t.user?.user_id ?? null,
    customer_name: [t.user?.first_name, t.user?.last_name]
      .filter(Boolean)
      .join(' ') || null,
    customer_phone: t.user?.phone ?? null,
    client_id: t.client?.client_id ?? null,
    offline_client_name: t.client?.company_name ?? null,
    // Linked booking (if any)
    booking_number: t.booking?.booking_number ?? null,
    booking_status: t.booking?.status ?? null,
  };
}

module.exports = {
  flattenBooking,
  flattenBookingAdminDetail,
  flattenBookingForDriver,
  flattenBookingForTransportOwner,
  flattenBookingForPartner,
  flattenTripForPartner,
  flattenTripForDriver,
};
