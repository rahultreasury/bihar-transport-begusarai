/**
 * CustomerOfferService — persists the customer's live fare offer.
 *
 * Kept separate from TransportRequestService because the same negotiation is
 * available on BOTH lifecycle tables:
 *
 *   v1      transport_requests  (BTB-XXXXXX, the checkout flow)
 *   legacy  enquiries           (BTB-YYYYMMDD-NNNNNN, the older intake flow)
 *
 * The route that calls this service is public and unauthenticated — the
 * Request ID is the bearer token, exactly like GET /api/v1/public/track.
 * Validation, persistence and the admin notification all happen here; the
 * HTTP layer only maps the result onto status codes.
 */

'use strict';

const { prisma: defaultPrisma } = require('../config/prisma');
const TrackingRepository = require('../repositories/TrackingRepository');
const PriceMeterService = require('./PriceMeterService');
const VehicleMatchingService = require('./VehicleMatchingService');
const realtime = require('../realtime/enquiryRealtime');
const { logger } = require('../utils/logger');

const LEGACY_TERMINAL = new Set([
  'CONFIRMED',
  'VEHICLE_ASSIGNED',
  'DRIVER_ASSIGNED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
  'CUSTOMER_REJECTED',
]);

const V1_TERMINAL = new Set([
  'BOOKING_CONFIRMED',
  'VEHICLE_ASSIGNED',
  'IN_TRANSIT',
  'DELIVERED',
  'CANCELLED',
]);

function formatINR(amount) {
  return `₹${Number(amount || 0).toLocaleString('en-IN')}`;
}

function fail(status, code, message) {
  return { ok: false, status, code, message };
}

/**
 * @param {string} rawCode
 * @param {number} amountInr
 * @param {object} [deps]
 * @param {object} [deps.prisma]
 * @returns {Promise<{ok:true, offer:object, matching:object}|{ok:false,status:number,code:string,message:string}>}
 */
async function updateCustomerOffer(rawCode, amountInr, deps = {}) {
  const client = deps.prisma || defaultPrisma;
  const found = await TrackingRepository.findByIdentifier(client, rawCode);
  if (!found) {
    return fail(404, 'REQUEST_NOT_FOUND', 'No transport request or enquiry found for this Request ID.');
  }

  if (found.source === 'booking') {
    return fail(
      409,
      'OFFER_LOCKED',
      'This booking is already confirmed. The final fare is controlled by the operations team.'
    );
  }

  if (found.source === 'transportRequest') {
    return updateV1Offer(client, found.row, amountInr);
  }

  return updateLegacyOffer(client, found.enquiry, amountInr);
}

async function updateV1Offer(client, row, amountInr) {
  if (V1_TERMINAL.has(row.status)) {
    return fail(
      409,
      'OFFER_LOCKED',
      'A vehicle has already been confirmed. The final fare is controlled by the operations team.'
    );
  }

  const range = PriceMeterService.recommendFare({
    distanceKm: row.distanceKm,
    vehicleType: row.vehicleType,
    quotedAmountInr: row.quotedAmountInr,
  });
  const rounded = PriceMeterService.clampOffer(amountInr, range);
  if (rounded == null) {
    return fail(400, 'INVALID_OFFER', 'Offer amount must be a valid number.');
  }
  if (rounded < range.recommendedMinInr || rounded > range.capInr) {
    return fail(
      400,
      'OFFER_OUT_OF_RANGE',
      `Offer must be between ${formatINR(range.recommendedMinInr)} and ${formatINR(range.capInr)}.`
    );
  }

  const previous = Number(row.customerOfferInr) || null;
  const changed = previous !== rounded;
  const now = new Date();

  const updated = await client.$transaction(async (tx) => {
    await tx.transportRequest.update({
      where: { id: row.id },
      data: { customerOfferInr: rounded, offerUpdatedAt: now },
    });
    if (changed) {
      await tx.transportTimelineEvent.create({
        data: {
          requestId: row.id,
          stage: 'OFFER_UPDATED',
          title: previous ? 'Fare Offer Revised' : 'Fare Offer Added',
          description: `Customer set a fare offer of ${formatINR(rounded)} for this route.`,
          locationLabel: row.pickupAddress ? String(row.pickupAddress).slice(0, 160) : null,
          occurredAt: now,
        },
      });
    }
    return tx.transportRequest.findUnique({ where: { id: row.id } });
  });

  const offerState = PriceMeterService.buildOfferState({
    customerOfferInr: updated?.customerOfferInr ?? rounded,
    quotedAmountInr: updated?.quotedAmountInr ?? row.quotedAmountInr,
    distanceKm: updated?.distanceKm ?? row.distanceKm,
    vehicleType: updated?.vehicleType ?? row.vehicleType,
    offerUpdatedAt: updated?.offerUpdatedAt ?? now,
  });
  const matching = await VehicleMatchingService.buildMatchingPayload(
    {
      referenceCode: row.referenceCode,
      vehicleType: row.vehicleType,
      pickupLat: row.pickupLat,
      pickupLng: row.pickupLng,
      offerInr: rounded,
      quotedAmountInr: row.quotedAmountInr,
      distanceKm: row.distanceKm,
    },
    { prisma: client }
  );

  // Push an instant admin-console notification. Socket failure can never roll
  // back a persisted offer — polling remains the safety net.
  try {
    realtime.emitToAdmins('offer:updated', {
      requestId: row.referenceCode,
      enquiryId: row.referenceCode,
      bookingId: row.referenceCode,
      customerOfferInr: rounded,
      previousOfferInr: previous,
      vehicleType: row.vehicleType,
      updatedAt: now.toISOString(),
    });
  } catch (err) {
    logger.warn({ err: err.message }, '[customer-offer] admin notification failed');
  }

  return { ok: true, offer: offerState, matching };
}

async function updateLegacyOffer(client, enquiry, amountInr) {
  const status = String(enquiry.status || '').toUpperCase();
  if (LEGACY_TERMINAL.has(status)) {
    return fail(
      409,
      'OFFER_LOCKED',
      'A vehicle has already been confirmed. The final fare is controlled by the operations team.'
    );
  }

  const range = PriceMeterService.recommendFare({
    distanceKm: enquiry.distance_km,
    vehicleType: enquiry.assigned_vehicle_type || enquiry.requested_vehicle_name,
    quotedAmountInr: enquiry.final_quoted_price,
  });
  const rounded = PriceMeterService.clampOffer(amountInr, range);
  if (rounded == null) {
    return fail(400, 'INVALID_OFFER', 'Offer amount must be a valid number.');
  }
  if (rounded < range.recommendedMinInr || rounded > range.capInr) {
    return fail(
      400,
      'OFFER_OUT_OF_RANGE',
      `Offer must be between ${formatINR(range.recommendedMinInr)} and ${formatINR(range.capInr)}.`
    );
  }

  const previous = Number(enquiry.customer_offer_inr) || null;
  const changed = previous !== rounded;
  const now = new Date();

  const updated = await client.$transaction(async (tx) => {
    await tx.enquiry.update({
      where: { enquiry_id: enquiry.enquiry_id },
      data: { customer_offer_inr: rounded, offer_updated_at: now },
    });
    if (changed) {
      await tx.enquiryEvent.create({
        data: {
          enquiry_id: enquiry.enquiry_id,
          event_type: 'QUOTE_UPDATED',
          actor_type: 'CUSTOMER',
          message: `Customer updated their fare offer to ${formatINR(rounded)} for this route.`,
          metadata: { offerInr: rounded, previousOfferInr: previous, source: 'PRICE_METER' },
          customer_visible: true,
        },
      });
    }
    return tx.enquiry.findUnique({ where: { enquiry_id: enquiry.enquiry_id } });
  });

  const offerState = PriceMeterService.buildOfferState({
    customerOfferInr: updated?.customer_offer_inr ?? rounded,
    quotedAmountInr: updated?.final_quoted_price ?? enquiry.final_quoted_price,
    distanceKm: updated?.distance_km ?? enquiry.distance_km,
    vehicleType:
      updated?.assigned_vehicle_type ||
      updated?.requested_vehicle_name ||
      enquiry.assigned_vehicle_type ||
      enquiry.requested_vehicle_name,
    offerUpdatedAt: updated?.offer_updated_at ?? now,
  });
  const matching = await VehicleMatchingService.buildMatchingPayload(
    {
      referenceCode: enquiry.reference_code || enquiry.enquiry_number,
      vehicleType:
        enquiry.assigned_vehicle_type || enquiry.requested_vehicle_name || 'Truck',
      pickupLat: enquiry.pickup_latitude,
      pickupLng: enquiry.pickup_longitude,
      offerInr: rounded,
      quotedAmountInr: enquiry.final_quoted_price,
      distanceKm: enquiry.distance_km,
    },
    { prisma: client }
  );

  try {
    await realtime.emitToEnquiry(enquiry.enquiry_id, 'quote:updated', {
      customerOfferInr: rounded,
    });
    await realtime.emitEnquiryToAdmins(enquiry.enquiry_id, 'enquiry:updated');
  } catch (err) {
    logger.warn({ err: err.message }, '[customer-offer] legacy notification failed');
  }

  return { ok: true, offer: offerState, matching };
}

module.exports = {
  updateCustomerOffer,
  V1_TERMINAL,
  LEGACY_TERMINAL,
};
