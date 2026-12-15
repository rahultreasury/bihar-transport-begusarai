/**
 * bookingEnquiryAPI.js
 * ---------------------------------------------------------------------------
 * Frontend client for the /api/v1/bookings/enquiries namespace.
 *
 * This is a focused, versioned API client for the booking checkout flow:
 *   • POST /api/v1/bookings/enquiries — create with X-Idempotency-Key
 *   • GET  /api/v1/bookings/enquiries/:code — lookup by code (BTB-XXXXXX or digits)
 *   • GET  /api/v1/bookings/enquiries/by-idempotency/:key — recovery lookup after timeout
 */

import api from './api';

/**
 * Generate a UUID v4 for the idempotency key.
 * In production, the client generates one per checkout session and reuses it
 * on retry. Here we generate a random UUID v4 using crypto.randomUUID().
 */
export function generateIdempotencyKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  // Fallback for older environments (should never run in a browser with React 18+)
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Normalize a request code for display or storage.
 *
 * Accepts the current serial id ("BTB-2507", "btb-2507", "#BTB-2507"), the
 * bare serial ("2507"), and historical short/dated forms ("BTB-7K2QF",
 * "BTB-20261209-002024"). Returns the canonical upper-case string.
 */
export function normalizeRequestCode(code) {
  if (!code) return null;
  const str = String(code).trim().replace(/^#+/, '').trim().toUpperCase();
  if (!str) return null;
  if (/^\d+$/.test(str)) return `BTB-${str}`;
  if (/^BTB-\d+$/.test(str)) return str;
  if (/^BTB-[0-9A-Z]{5}$/.test(str)) return str;
  if (/^BTB-\d{4}-\d+$/.test(str) || /^BTB-\d{8}-\d+$/.test(str)) return str;
  return null;
}

/**
 * Build the full tracking URL for a request code (for sharing).
 */
export function buildTrackUrl(requestCode, origin = window.location.origin) {
  const norm = normalizeRequestCode(requestCode);
  return `${origin}/track/${encodeURIComponent(norm || '')}`;
}

/**
 * Create a new booking enquiry.
 * @param {Object} payload — booking form data
 * @param {string} idempotencyKey — UUID v4 generated per checkout session
 * @returns {Promise<AxiosResponse>} response with { enquiry, whatsappAck }
 */
export const bookingEnquiryAPI = {
  create: async (payload, idempotencyKey) => {
    const headers = {};
    if (idempotencyKey) headers['X-Idempotency-Key'] = idempotencyKey;
    return api.post('/v1/bookings/enquiries', payload, { headers });
  },

  /**
   * Lookup an enquiry by request code.
   * @param {string} code — "BTB-482915" or "482915"
   * @returns {Promise<AxiosResponse>} response with full BookingEnquiryDTO
   */
  get: async (code) => {
    const norm = normalizeRequestCode(code);
    return api.get(`/v1/bookings/enquiries/${encodeURIComponent(norm || code)}`);
  },

  /**
   * Recovery lookup by idempotency key.
   * Used when the initial POST times out (ERR_CANCELED / ECONNABORTED /
   * Network Error) to check if the server actually committed the booking
   * right as the request timed out. Uses a shorter 5s timeout to fail fast.
   * @param {string} idempotencyKey — the same UUID v4 sent on the original POST
   * @returns {Promise<AxiosResponse|null>} response with { requestId, ... } or null if not found
   */
  recoverByIdempotencyKey: async (idempotencyKey) => {
    if (!idempotencyKey) return null;
    try {
      const response = await api.get(
        `/v1/bookings/enquiries/by-idempotency/${encodeURIComponent(idempotencyKey)}`,
        { timeout: 5000 }
      );
      return response;
    } catch (err) {
      if (err?.response?.status === 404) return null;
      throw err;
    }
  },
};

/**
 * Extract the created enquiry data from a successful create response.
 * @param {AxiosResponse} response
 * @returns {{enquiry: Object|null, requestCode: string|null, whatsappAck: Object}}
 */
export function extractCreatedEnquiry(response) {
  const data = response?.data || {};
  const enquiry = data.enquiry || data.data || null;
  const requestCode =
    enquiry?.referenceCode || enquiry?.requestCode || data.requestCode || data.requestId || null;
  const whatsappAck = data.whatsappAck || { status: 'PENDING' };
  return { enquiry, requestCode, whatsappAck };
}

/**
 * Status helpers for the confirmation / tracking pages.
 */
export function isBooked(status) {
  const booked = new Set([
    'BOOKING_CONFIRMED',
    'VEHICLE_ASSIGNED',
    'IN_TRANSIT',
    'DELIVERED',
  ]);
  return booked.has(status);
}

export function isUnbookedSearching(status) {
  return [
    'REQUEST_RECEIVED',
    'SEARCHING_VEHICLE',
    'UNDER_REVIEW',
    'QUOTE_PREPARED',
    'QUOTE_SENT',
    'CUSTOMER_ACCEPTED',
  ].includes(status);
}

export function getStatusDisplay(status) {
  switch (status) {
    case 'REQUEST_RECEIVED':
      return { badge: 'Not Yet Booked — Finding Truck', variant: 'searching' };
    case 'SEARCHING_VEHICLE':
      return { badge: 'Not Yet Booked — Finding Truck', variant: 'searching' };
    case 'UNDER_REVIEW':
      return { badge: 'Not Yet Booked — Finding Truck', variant: 'searching' };
    case 'QUOTE_PREPARED':
      return { badge: 'Quote Ready', variant: 'searching' };
    case 'QUOTE_SENT':
      return { badge: 'Quote Sent — Awaiting Approval', variant: 'searching' };
    case 'CUSTOMER_ACCEPTED':
      return { badge: 'Quote Accepted — Confirming', variant: 'searching' };
    case 'BOOKING_CONFIRMED':
      return { badge: 'Booked & Confirmed', variant: 'booked' };
    case 'VEHICLE_ASSIGNED':
      return { badge: 'Vehicle Assigned', variant: 'booked' };
    case 'IN_TRANSIT':
      return { badge: 'In Transit', variant: 'transit' };
    case 'DELIVERED':
      return { badge: 'Delivered', variant: 'delivered' };
    case 'CANCELLED':
      return { badge: 'Cancelled', variant: 'cancelled' };
    default:
      return { badge: status, variant: 'unknown' };
  }
}

/**
 * The canonical lifecycle stage definitions, matching the backend's
 * LIFECYCLE_STAGES order.
 */
export const LIFECYCLE_STAGES = [
  {
    stage: 'REQUEST_RECEIVED',
    title: 'Request Received',
    description: 'Your transport request has been received and logged.',
  },
  {
    stage: 'UNDER_REVIEW',
    title: 'Finding Your Transport',
    description:
      'We are broadcasting your route to verified fleet partners and matching the best truck near pickup.',
  },
  {
    stage: 'QUOTE_PREPARED',
    title: 'Quote Prepared',
    description: 'Our dispatch team has prepared a quote for your route.',
  },
  {
    stage: 'QUOTE_SENT',
    title: 'Quote Sent',
    description: 'Your quote has been sent for approval.',
  },
  {
    stage: 'CUSTOMER_ACCEPTED',
    title: 'Quote Accepted',
    description: 'You approved the quote. We are confirming your booking.',
  },
  {
    stage: 'BOOKING_CONFIRMED',
    title: 'Booking Confirmed',
    description: 'A vehicle has been confirmed for your shipment.',
  },
  {
    stage: 'VEHICLE_ASSIGNED',
    title: 'Vehicle Assigned',
    description: 'Your truck and driver have been assigned and are on the way to pickup.',
  },
  {
    stage: 'IN_TRANSIT',
    title: 'In Transit',
    description: 'Your shipment has been loaded and is on its way to the destination.',
  },
  {
    stage: 'DELIVERED',
    title: 'Delivered',
    description: 'Your shipment has been delivered to the drop location.',
  },
];

/**
 * Build a timeline view array from the backend response's `timeline` field
 * (which already contains the merged six-stage + event data).
 */
export function buildTimelineView(timeline) {
  return (timeline || []).map((item) => ({
    stage: item.stage,
    title: item.title,
    description: item.description,
    locationLabel: item.locationLabel,
    occurredAt: item.occurredAt,
    completed: item.completed === true,
    active: item.active === true,
    event: item.event || null,
  }));
}

export default bookingEnquiryAPI;
