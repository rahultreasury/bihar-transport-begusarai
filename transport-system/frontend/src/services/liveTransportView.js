/**
 * liveTransportView.js — pure adapter from either tracking DTO shape to the
 * canonical view model consumed by <LiveTransportStatusView />.
 *
 * Accepted inputs:
 *   • Public TrackingDetailDTO (GET /api/v1/public/track/:identifier)
 *     { referenceCode|requestCode, currentStage, isConfirmedBooking,
 *       route{...}, shipment{...}, quote{...}, vehicleAndDriver{...},
 *       timeline[{stage,label,description,state,timestamp}] }
 *   • TransportRequest DTO (GET /api/v1/bookings/enquiries/:code, also the
 *     shape EnquiryConfirmation adapts internally)
 *     { referenceCode|requestCode, status, isConfirmedBooking|isBooked,
 *       pickupAddress..., assignedVehicleNumber..., quotedAmountInr,
 *       timeline[{stage,title,description,completed,active,occurredAt}] }
 *
 * Customer PII is masked here so the shared view is safe to render from
 * either source: name → "First L.", phone → "+91 ******1234".
 */

const V1_TO_PUBLIC_STAGE = {
  REQUEST_RECEIVED: 'REQUEST_RECEIVED',
  SEARCHING_VEHICLE: 'UNDER_REVIEW',
  UNDER_REVIEW: 'UNDER_REVIEW',
  QUOTE_PREPARED: 'QUOTE_PREPARED',
  QUOTE_SENT: 'QUOTE_SENT',
  CUSTOMER_ACCEPTED: 'CUSTOMER_ACCEPTED',
  BOOKING_CONFIRMED: 'CONFIRMED',
  CONFIRMED: 'CONFIRMED',
  VEHICLE_ASSIGNED: 'VEHICLE_ASSIGNED',
  IN_TRANSIT: 'IN_TRANSIT',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
};

export function maskCustomerName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return `${parts[0]}.`;
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

export function maskCustomerPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 4) return '';
  return `+91 ******${digits.slice(-4)}`;
}

/**
 * Collapse the 9 DTO stages into the 7 customer-facing steps
 * (Quote Prepared, Quote Sent & Customer Accepted are one step). State =
 * CURRENT if any member is current, COMPLETED if all members completed,
 * else UPCOMING.
 */
export function mergeDisplaySteps(timeline = []) {
  const byStage = {};
  for (const step of timeline) {
    if (step && step.stage) byStage[step.stage] = step;
  }
  const groups = [
    { key: 'received', label: 'Request Received', stages: ['REQUEST_RECEIVED'] },
    { key: 'review', label: 'Finding Your Transport', stages: ['UNDER_REVIEW'] },
    {
      key: 'quote',
      label: 'Quote & Confirmation',
      stages: ['QUOTE_PREPARED', 'QUOTE_SENT', 'CUSTOMER_ACCEPTED'],
    },
    { key: 'confirmed', label: 'Booking Confirmed', stages: ['CONFIRMED'] },
    { key: 'vehicle', label: 'Vehicle Assigned', stages: ['VEHICLE_ASSIGNED'] },
    { key: 'transit', label: 'In Transit', stages: ['IN_TRANSIT'] },
    { key: 'delivered', label: 'Delivered', stages: ['DELIVERED'] },
  ];
  return groups.map((group) => {
    const steps = group.stages.map((s) => byStage[s]).filter(Boolean);
    let state = 'UPCOMING';
    if (steps.some((s) => s.state === 'CURRENT')) state = 'CURRENT';
    else if (steps.length > 0 && steps.every((s) => s.state === 'COMPLETED')) state = 'COMPLETED';
    const timestamp = [...steps].reverse().find((s) => s.timestamp)?.timestamp || null;
    const description = [...steps].reverse().find((s) => s.description)?.description || '';
    return { ...group, state, timestamp, description };
  });
}

function pillAndHeadline(stage, isConfirmedBooking, assigned) {
  if (stage === 'CANCELLED') {
    return { pillLabel: 'CANCELLED', pillTone: 'red', headline: 'This request was cancelled' };
  }
  if (isConfirmedBooking) {
    const labels = {
      CONFIRMED: 'BOOKING CONFIRMED',
      VEHICLE_ASSIGNED: 'VEHICLE ASSIGNED',
      IN_TRANSIT: 'IN TRANSIT',
      DELIVERED: 'DELIVERED',
    };
    return {
      pillLabel: labels[stage] || 'BOOKING CONFIRMED',
      pillTone: 'emerald',
      headline: assigned
        ? 'Your booking is confirmed & vehicle assigned'
        : 'Your booking is confirmed',
    };
  }
  return {
    pillLabel: stage === 'REQUEST_RECEIVED' ? 'REQUEST RECEIVED' : 'FINDING VEHICLE',
    pillTone: 'amber',
    headline: 'Your transport request is being processed',
  };
}

function normalizeV1Timeline(timeline = []) {
  return timeline
    .map((step) => {
      if (!step || !step.stage) return null;
      const stage = V1_TO_PUBLIC_STAGE[step.stage] || step.stage;
      let state = 'UPCOMING';
      if (step.state) state = step.state;
      else if (step.completed) state = 'COMPLETED';
      else if (step.active) state = 'CURRENT';
      return {
        stage,
        label: step.label || step.title || stage,
        description: step.description || '',
        state,
        timestamp: step.timestamp || step.occurredAt || null,
      };
    })
    .filter(Boolean);
}

function isPublicDto(dto) {
  return Boolean(dto.currentStage || (dto.route && typeof dto.route === 'object' && 'pickupLabel' in dto.route));
}

/**
 * @param {object} dto public TrackingDetailDTO or TransportRequest DTO
 * @returns {object|null} canonical LiveTransportViewModel
 */
export function toLiveViewModel(dto) {
  if (!dto || typeof dto !== 'object') return null;

  if (isPublicDto(dto)) {
    const stage = dto.currentStage || 'REQUEST_RECEIVED';
    const isConfirmedBooking = dto.isConfirmedBooking ?? dto.isBooked ?? false;
    const vd = dto.vehicleAndDriver || {};
    const { pillLabel, pillTone, headline } = pillAndHeadline(stage, isConfirmedBooking, Boolean(vd.assigned));
    return {
      referenceCode: dto.referenceCode || dto.requestCode || dto.bookingId || '',
      stage,
      isConfirmedBooking: Boolean(isConfirmedBooking),
      cancelled: stage === 'CANCELLED',
      pillLabel,
      pillTone,
      headline,
      pickupLabel: dto.route?.pickupLabel || '',
      dropLabel: dto.route?.dropLabel || '',
      distanceKm: dto.route?.distanceKm ?? null,
      pickupDate: dto.route?.pickupDate || null,
      pickupTime: dto.route?.pickupTime || null,
      pickupLat: dto.route?.pickupLat ?? null,
      pickupLng: dto.route?.pickupLng ?? null,
      dropLat: dto.route?.dropLat ?? null,
      dropLng: dto.route?.dropLng ?? null,
      vehicleType: dto.shipment?.vehicleType || '',
      materialGoods: dto.shipment?.materialGoods || '',
      approxWeight: dto.shipment?.approxWeight || '',
      quote: dto.quote || { status: 'PENDING', amountInr: null },
      offer: dto.offer || null,
      matching: dto.matching || null,
      vehicleAndDriver: {
        assigned: Boolean(vd.assigned),
        vehicleNumber: vd.vehicleNumber || null,
        driverName: vd.driverName || null,
        driverPhone: vd.driverPhone || null,
      },
      customerName: dto.customerName || '',
      customerPhoneMasked: dto.customerPhoneMasked || '',
      steps: mergeDisplaySteps(normalizeV1Timeline(dto.timeline || [])),
      updatedAt: dto.updatedAt || null,
    };
  }

  const rawStatus = dto.v1Status || dto.status || 'REQUEST_RECEIVED';
  const stage = V1_TO_PUBLIC_STAGE[rawStatus] || 'REQUEST_RECEIVED';
  const isConfirmedBooking =
    dto.isConfirmedBooking ?? dto.isBooked ?? ['BOOKING_CONFIRMED', 'VEHICLE_ASSIGNED', 'IN_TRANSIT', 'DELIVERED'].includes(rawStatus);
  const assigned = Boolean(dto.assignedVehicleNumber || dto.assignedDriverName);
  const { pillLabel, pillTone, headline } = pillAndHeadline(stage, Boolean(isConfirmedBooking), assigned);
  return {
    referenceCode: dto.referenceCode || dto.requestCode || dto.bookingId || dto.requestId || '',
    stage,
    isConfirmedBooking: Boolean(isConfirmedBooking),
    cancelled: stage === 'CANCELLED',
    pillLabel,
    pillTone,
    headline,
    pickupLabel: dto.pickupAddress || dto.route?.pickup_address || '',
    dropLabel: dto.dropAddress || dto.route?.drop_address || '',
    distanceKm: dto.distanceKm ?? dto.route?.distance_km ?? null,
    pickupDate: dto.pickupDate || dto.schedule?.pickup_date || null,
    pickupTime: dto.pickupTime || dto.schedule?.pickup_time || null,
    pickupLat: dto.pickupLat ?? dto.route?.pickup_latitude ?? null,
    pickupLng: dto.pickupLng ?? dto.route?.pickup_longitude ?? null,
    dropLat: dto.dropLat ?? dto.route?.drop_latitude ?? null,
    dropLng: dto.dropLng ?? dto.route?.drop_longitude ?? null,
    vehicleType: dto.vehicleType || dto.vehicle?.requested_vehicle_name || '',
    materialGoods: dto.materialGoods || dto.shipment?.material || '',
    approxWeight: dto.approxWeight || dto.shipment?.weight || '',
    quote: {
      status: dto.quotedAmountInr != null ? 'SENT' : 'PENDING',
      amountInr: dto.quotedAmountInr ?? dto.pricing?.final_quoted_price ?? null,
    },
    offer: dto.offer || null,
    matching: dto.matching || null,
    vehicleAndDriver: {
      assigned,
      vehicleNumber: dto.assignedVehicleNumber || dto.assignment?.vehicle_number || null,
      driverName: dto.assignedDriverName || dto.assignment?.driver_name || null,
      driverPhone: dto.assignedDriverPhone || null,
    },
    customerName: maskCustomerName(dto.customerName),
    customerPhoneMasked: maskCustomerPhone(dto.customerPhone),
    steps: mergeDisplaySteps(normalizeV1Timeline(dto.timeline || dto.timelineEvents || [])),
    updatedAt: dto.updatedAt || dto.updated_at || null,
  };
}
