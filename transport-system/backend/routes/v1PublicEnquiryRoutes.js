/**
 * v1PublicEnquiryRoutes — customer-facing fare negotiation endpoints.
 * Mounted at /api/v1/public.
 *
 *   PATCH /enquiries/:code/offer    persist the Price Meter offer
 *   GET   /enquiries/:code/offer    read the current offer + recommendations
 *   GET   /enquiries/:code/matches  the three live fleet partner candidates
 *
 * AUTH
 * Public by design, exactly like GET /api/v1/public/track/:identifier: the
 * Request ID is the bearer token. Enumeration is mitigated by the same
 * per-IP sliding-window limiter pattern used by the tracking route.
 *
 * WRITE SAFETY
 * The offer can only move inside the server-recommended range, is normalised
 * onto the ₹100 step, and is rejected once ops has confirmed the booking.
 * Every accepted change is persisted in PostgreSQL and appended to the
 * lifecycle timeline by CustomerOfferService.
 */

'use strict';

const express = require('express');
const rateLimit = require('express-rate-limit');
const { updateCustomerOffer } = require('../services/CustomerOfferService');
const PriceMeterService = require('../services/PriceMeterService');
const VehicleMatchingService = require('../services/VehicleMatchingService');
const TrackingRepository = require('../repositories/TrackingRepository');
const { prisma } = require('../config/prisma');
const { logger } = require('../utils/logger');

const router = express.Router();

const offerLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  handler(req, res) {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many offer updates. Please wait a moment and retry.',
      },
    });
  },
});

function normalizeCode(value) {
  return String(value || '').trim().replace(/^#+/, '').trim().toUpperCase();
}

function sendError(res, status, code, message) {
  return res.status(status).json({ error: { code, message } });
}

/**
 * Resolve either lifecycle table into the small shape the offer endpoints
 * need. Booking rows are treated as locked: a confirmed booking's fare is
 * controlled by operations.
 */
function describeFound(found) {
  if (!found) return null;
  if (found.source === 'transportRequest') {
    const row = found.row;
    return {
      locked: ['BOOKING_CONFIRMED', 'VEHICLE_ASSIGNED', 'TO_LOADING', 'LOADING', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED', 'QUOTE_SENT', 'QUOTE_REJECTED'].includes(
        row.status
      ),
      referenceCode: row.referenceCode,
      vehicleType: row.vehicleType,
      pickupLat: row.pickupLat,
      pickupLng: row.pickupLng,
      distanceKm: row.distanceKm,
      quotedAmountInr: row.quotedAmountInr,
      customerOfferInr: row.customerOfferInr,
      offerUpdatedAt: row.offerUpdatedAt,
    };
  }
  if (found.source === 'enquiry') {
    const row = found.enquiry;
    return {
      locked: ['CONFIRMED', 'VEHICLE_ASSIGNED', 'DRIVER_ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'CUSTOMER_REJECTED'].includes(
        String(row.status || '').toUpperCase()
      ),
      referenceCode: row.reference_code || row.enquiry_number,
      vehicleType: row.assigned_vehicle_type || row.requested_vehicle_name || 'Truck',
      pickupLat: row.pickup_latitude,
      pickupLng: row.pickup_longitude,
      distanceKm: row.distance_km,
      quotedAmountInr: row.final_quoted_price,
      customerOfferInr: row.customer_offer_inr,
      offerUpdatedAt: row.offer_updated_at,
    };
  }
  return { locked: true };
}

async function buildReadPayload(code) {
  const found = await TrackingRepository.findByIdentifier(prisma, code);
  const described = describeFound(found);
  if (!described) return { status: 404, body: null };
  if (!described.referenceCode) return { status: 404, body: null };

  const offer = PriceMeterService.buildOfferState({
    customerOfferInr: described.customerOfferInr,
    quotedAmountInr: described.quotedAmountInr,
    distanceKm: described.distanceKm,
    vehicleType: described.vehicleType,
    offerUpdatedAt: described.offerUpdatedAt,
  });
  const matching = described.locked
    ? { vehicleType: described.vehicleType, candidates: [], updatedAt: new Date().toISOString() }
    : await VehicleMatchingService.buildMatchingPayload({
        referenceCode: described.referenceCode,
        vehicleType: described.vehicleType,
        pickupLat: described.pickupLat,
        pickupLng: described.pickupLng,
        offerInr: offer.effectiveOfferInr,
        quotedAmountInr: described.quotedAmountInr,
        distanceKm: described.distanceKm,
      });
  return { status: 200, body: { offer, matching, locked: described.locked } };
}

/**
 * PATCH /api/v1/public/enquiries/:code/offer
 * Body: { amountInr: number } (alias: customerOfferInr)
 */
router.patch('/enquiries/:code/offer', offerLimiter, async (req, res) => {
  try {
    const code = normalizeCode(req.params.code);
    if (!code) {
      return sendError(res, 400, 'INVALID_IDENTIFIER', 'A Request ID is required.');
    }
    const rawAmount = req.body?.amountInr ?? req.body?.customerOfferInr;
    if (rawAmount == null || literalEmpty(rawAmount)) {
      return sendError(res, 400, 'INVALID_OFFER', 'amountInr is required.');
    }
    const amount = Number(rawAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return sendError(res, 400, 'INVALID_OFFER', 'amountInr must be a positive number.');
    }

    const result = await updateCustomerOffer(code, amount);
    if (!result.ok) {
      return sendError(res, result.status, result.code, result.message);
    }
    return res.status(200).json({
      success: true,
      data: {
        requestId: code,
        enquiryId: code,
        bookingId: code,
        offer: result.offer,
        matching: result.matching,
      },
    });
  } catch (err) {
    logger.error({ err, code: req.params.code }, '[public-offer] update failed');
    return sendError(res, 500, 'OFFER_UPDATE_FAILED', 'Unable to save your offer right now. Please retry.');
  }
});

/** GET /api/v1/public/enquiries/:code/offer */
router.get('/enquiries/:code/offer', offerLimiter, async (req, res) => {
  try {
    const code = normalizeCode(req.params.code);
    const result = await buildReadPayload(code);
    if (!result.body) {
      return sendError(res, 404, 'REQUEST_NOT_FOUND', 'No transport request found for this Request ID.');
    }
    return res.status(200).json({ success: true, data: result.body });
  } catch (err) {
    logger.error({ err, code: req.params.code }, '[public-offer] read failed');
    return sendError(res, 500, 'OFFER_READ_FAILED', 'Unable to read this offer right now.');
  }
});

/** GET /api/v1/public/enquiries/:code/matches */
router.get('/enquiries/:code/matches', offerLimiter, async (req, res) => {
  try {
    const code = normalizeCode(req.params.code);
    const result = await buildReadPayload(code);
    if (!result.body) {
      return sendError(res, 404, 'REQUEST_NOT_FOUND', 'No transport request found for this Request ID.');
    }
    return res.status(200).json({
      success: true,
      data: {
        requestId: code,
        enquiryId: code,
        bookingId: code,
        matching: result.body.matching,
        offer: result.body.offer,
      },
    });
  } catch (err) {
    logger.error({ err, code: req.params.code }, '[public-offer] matches failed');
    return sendError(res, 500, 'MATCHES_READ_FAILED', 'Unable to load nearby fleet matches right now.');
  }
});

function literalEmpty(value) {
  return typeof value === 'string' && value.trim() === '';
}

module.exports = router;
