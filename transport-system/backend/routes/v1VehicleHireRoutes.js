/**
 * v1VehicleHireRoutes — centralized Vehicle Hire + Customer Final Quote API.
 *
 *   Admin (requireApiKeyOrAdmin):
 *     GET  /api/v1/admin/vehicle-hire                      real-time hire feed + KPIs
 *     POST /api/v1/admin/vehicle-hire/:code/hire-and-quote hire real vehicle+driver,
 *                                                          soft-reserve it, send itemized quote
 *     GET  /api/v1/admin/fleet/assignable                  real available fleet for the drawer
 *
 *   Public (code-as-token, strict rate limit):
 *     POST /api/v1/public/enquiries/:code/accept-quote     QUOTE_SENT → BOOKING_CONFIRMED (same ID)
 *     POST /api/v1/public/enquiries/:code/reject-quote     QUOTE_SENT → QUOTE_REJECTED (release)
 *
 * The legacy Trip-bound hire API at /api/vehicle-hire/* is a separate module
 * and is deliberately untouched; this file owns ONLY the TransportRequest
 * (BTB-XXXXXX) hire-and-quote lifecycle.
 */

'use strict';

const crypto = require('crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const { body, validationResult } = require('express-validator');
const VehicleHireQuoteService = require('../services/VehicleHireQuoteService');
const VehicleHireWorkflowService = require('../services/VehicleHireWorkflowService');
const { requireApiKeyOrAdmin } = require('../middleware/v1BookingAuth');
const realtime = require('../realtime/enquiryRealtime');
const { logger } = require('../utils/logger');

// No-cache middleware for dynamic admin v1 routes — prevents 304 ETag caching
// so live hire-feed counts and rows always return fresh 200 OK JSON payloads.
function noCache(req, res, next) {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
}

const adminRouter = express.Router();
const fleetRouter = express.Router();
const publicRouter = express.Router();

const service = new VehicleHireQuoteService({
  legacyHireService: new VehicleHireWorkflowService(),
});

function correlationIdFor(req) {
  return req?.correlationId || req?.id || crypto.randomUUID();
}

function sendError(res, status, code, message, req) {
  return res.status(status).json({
    error: { code, message, correlationId: correlationIdFor(req) },
  });
}

/**
 * Canonical v1 feed envelope: rows/kpis/counts/pagination nested under `data`.
 * Flat `rows`/`counts`/`pagination` aliases are retained so older clients (and
 * the legacy /api/vehicle-hire alias) keep working without a coordinated
 * deploy. Everything is JSON-safe before it reaches res.json().
 */
function feedEnvelope(rows, kpis, counts, pagination) {
  return VehicleHireQuoteService.toJsonSafe({
    success: true,
    data: { rows, kpis, counts, pagination },
    rows,
    counts,
    pagination,
  });
}

function emitEnquiryUpdated(enquiry) {
  try {
    realtime.emitToAdmins('enquiry:updated', {
      requestId: enquiry.referenceCode,
      enquiryId: enquiry.referenceCode,
      bookingId: enquiry.referenceCode,
      status: enquiry.status,
      updatedAt: new Date().toISOString(),
    });
    realtime.emitToAdmins('transport:updated', {
      requestId: enquiry.referenceCode,
      enquiryId: enquiry.referenceCode,
      bookingId: enquiry.referenceCode,
      referenceCode: enquiry.referenceCode,
      status: enquiry.status,
      updatedAt: new Date().toISOString(),
    });
    if (enquiry.status === 'BOOKING_CONFIRMED') {
      realtime.emitToAdmins('booking:confirmed', {
        requestId: enquiry.referenceCode,
        enquiryId: enquiry.referenceCode,
        bookingId: enquiry.referenceCode,
        referenceCode: enquiry.referenceCode,
        status: enquiry.status,
        updatedAt: new Date().toISOString(),
      });
    }
  } catch (err) {
    logger.warn({ err: err.message }, '[v1-vehicle-hire] realtime emit failed');
  }
}

const quoteLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler(req, res) {
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests. Please wait a minute and try again.',
      },
    });
  },
});

/* ── GET /api/v1/admin/vehicle-hire — unified Vehicle Hire queue ──────────
   ONE dataset for /admin/vehicle-hire: incoming TransportRequest enquiries
   merged with legacy trip hires (see listUnifiedVehicleHire). Response
   shape matches the legacy list ({success,data,counts,pagination}) so the
   existing table/KPI/filter UI consumes it unchanged. The TransportRequest-
   only feed (listVehicleHireFeed) remains available via ?feed=quotes. */
adminRouter.get('/', noCache, requireApiKeyOrAdmin, async (req, res) => {
  try {
    if (String(req.query.feed || '').toLowerCase() === 'quotes') {
      const feed = await service.listVehicleHireFeed({
        q: req.query.q || req.query.search,
        date: req.query.date,
        status: req.query.status,
        billingModel: req.query.billingModel,
        vehicleType: req.query.vehicleType,
        page: req.query.page,
        pageSize: req.query.page_size || req.query.limit,
      });
      return res.status(200).json(
        feedEnvelope(
          feed.rows,
          feed.kpis,
          feed.counts,
          {
            page: feed.pagination.page,
            limit: feed.pagination.limit,
            total: feed.pagination.total,
            totalPages: feed.pagination.totalPages,
          }
        )
      );
    }

    const unified = await service.listUnifiedVehicleHire({
      search: req.query.search || req.query.q || '',
      tripDate: req.query.trip_date || req.query.date || '',
      vehicleType: req.query.vehicle_type || req.query.vehicleType || '',
      businessModel: req.query.business_model || req.query.billingModel || '',
      status: (() => {
        if (req.query.trip_status) return String(req.query.trip_status).toUpperCase();
        if (req.query.hire_state) {
          const hs = String(req.query.hire_state).toUpperCase();
          if (hs === 'WAITING_FOR_VEHICLE' || hs === 'VEHICLE_ASSIGNED') return 'WAITING';
          if (hs === 'VEHICLE_HIRED') return 'HIRED';
        }
        return req.query.status || 'ALL';
      })(),
      page: req.query.page,
      limit: req.query.limit || req.query.page_size,
    });
    const counts = unified.counts || {};
    const kpis = {
      waitingCount: counts.waiting ?? 0,
      hiredCount: counts.hired ?? 0,
      toLoadingCount: counts.to_loading ?? 0,
      quoteSentCount: counts.statuses?.quotesent ?? counts.statuses?.quoteSentCount ?? 0,
      grossVehicleHireTotal: counts.gross_hire ?? 0,
      commissionTotal: counts.commission_amount ?? 0,
      netVendorPayableTotal: counts.net_vendor_payable ?? 0,
    };
    return res.status(200).json(
      feedEnvelope(unified.rows, kpis, counts, unified.pagination)
    );
  } catch (err) {
    // Exact log line used by ops runbooks. `err.code` is the Prisma error code
    // (P2022 = missing column → run `npx prisma migrate deploy`).
    console.error('[VehicleHireFeed] failed:', err);
    logger.error(
      { err, code: err?.code, meta: err?.meta },
      '[v1-vehicle-hire GET /] failed'
    );
    return sendError(res, 500, 'INTERNAL_ERROR', 'Unable to load the vehicle hire feed.', req);
  }
});

/* ── GET /api/v1/admin/fleet/assignable — real fleet for the drawer ─────── */
fleetRouter.get('/assignable', requireApiKeyOrAdmin, async (req, res) => {
  try {
    const fleet = await service.listAssignableFleet({
      q: req.query.q || req.query.search,
      vehicleType: req.query.vehicleType || req.query.type,
    });
    return res.status(200).json({ success: true, data: fleet });
  } catch (err) {
    logger.error({ err }, '[v1-fleet GET /assignable] failed');
    return sendError(res, 500, 'INTERNAL_ERROR', 'Unable to load the assignable fleet.', req);
  }
});

/* ── GET /api/v1/admin/fleet/connected-search — bidirectional fleet ──────
   Returns { vehicles[], drivers[], owners[] } with cross-links so the
   frontend Combobox can auto-pair a vehicle with its driver/owner on
   selection and vice-versa. Supports q (search), ownerId filter, and
   tripId exclusion so a trip doesn't self-block its own fleet. */
fleetRouter.get('/connected-search', noCache, requireApiKeyOrAdmin, async (req, res) => {
  try {
    const result = await service.searchConnectedPairedFleet({
      q: req.query.q || req.query.search,
      ownerId: req.query.ownerId ? Number(req.query.ownerId) : null,
      tripId: req.query.tripId ? Number(req.query.tripId) : null,
    });
    return res.status(200).set('Cache-Control', 'no-store').json({ success: true, data: result, ...result });
  } catch (err) {
    logger.error({ err }, '[v1-fleet GET /connected-search] failed');
    return sendError(res, 500, 'INTERNAL_ERROR', 'Unable to load connected fleet.', req);
  }
});

/* ── POST /api/v1/admin/fleet/trips/:tripId/vehicle-hire — transactional
   hire: locks vehicle/driver/owner rows with FOR UPDATE, creates the
   vehicleHire record, moves the trip to VEHICLE HIRED status, and
   mirrors the assignment onto the booking/enquiry so /admin/bookings and
   /track/:code see BOOKING_CONFIRMED. */
fleetRouter.post(
  '/trips/:tripId/vehicle-hire',
  requireApiKeyOrAdmin,
  [
    body('vehicleId').optional({ nullable: true }).isInt({ min: 1 }).withMessage('Vehicle ID must be a positive integer.'),
    body('driverId').optional({ nullable: true }).isInt({ min: 1 }).withMessage('Driver ID must be a positive integer.'),
    body('ownerId').optional({ nullable: true }).isInt({ min: 1 }).withMessage('Owner ID must be a positive integer.'),
    body('billingModel')
      .optional({ nullable: true })
      .isIn(['CONTRACT', 'COMMISSION'])
      .withMessage('Billing model must be CONTRACT or COMMISSION.'),
    body('grossHireInr').optional({ nullable: true }).isInt({ min: 0 }).withMessage('Gross hire must be a non-negative integer.'),
    body('commissionInr').optional({ nullable: true }).isInt({ min: 0 }).withMessage('Commission must be a non-negative integer.'),
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return sendError(res, 400, 'VALIDATION_ERROR', errors.array()[0].msg, req);
      }

      const tripId = Number(req.params.tripId);
      const { vehicleId, driverId, ownerId, billingModel, grossHireInr, commissionInr } = req.body || {};

      // ── Validate inputs against the SAME paired fleet the workspace shows ──
      // The connected-search projection is the single source of truth: a
      // vehicle and driver are only valid together, exactly as auto-connected
      // in the UI, and the current trip is never allowed to self-block.
      const connected = await service.searchConnectedPairedFleet({ tripId });

      const selectedUnit = (connected.pairedUnits || []).find(
        (p) => String(p.vehicleId) === String(vehicleId) && String(p.driverId) === String(driverId)
      );
      const selectedOwner = ownerId
        ? (connected.owners || []).find((o) => String(o.ownerId) === String(ownerId))
        : null;

      if (!selectedUnit) {
        return sendError(
          res,
          400,
          'PAIR_NOT_AVAILABLE',
          'Selected vehicle and driver are not an available paired unit.',
          req
        );
      }
      if (ownerId && selectedUnit.ownerId && String(ownerId) !== String(selectedUnit.ownerId)) {
        return sendError(
          res,
          400,
          'OWNER_MISMATCH',
          'Selected vendor does not own this vehicle and driver pair.',
          req
        );
      }

      const vehicle = { vehicleId: selectedUnit.vehicleId };
      const driver = { driverId: selectedUnit.driverId };
      const owner = selectedOwner
        ? { ownerId: selectedOwner.ownerId }
        : (selectedUnit.ownerId ? { ownerId: selectedUnit.ownerId } : null);

      // ── Run the transactional hire ───────────────────────────────────
      const result = await service.hireVehicleTrip(tripId, {
        vehicleId: vehicle.vehicleId,
        driverId: driver.driverId,
        ownerId: owner?.ownerId || null,
        billingModel: billingModel || 'CONTRACT',
        grossHireInr: grossHireInr || null,
        commissionInr: commissionInr || null,
      }, req.user || null);

      if (!result) {
        return sendError(res, 404, 'TRIP_NOT_FOUND', 'Trip not found or not in hire-ready state.', req);
      }

      return res.status(200).json({
        success: true,
        message: 'Vehicle hired to trip successfully.',
        hire: result.hire,
        trip: result.trip,
        nextOperational: result.nextOperational,
      });
    } catch (err) {
      logger.error({ err, tripId }, '[v1-fleet POST /trips/:tripId/vehicle-hire] failed');
      return sendError(res, 500, 'INTERNAL_ERROR', 'Unable to hire vehicle for trip right now.', req);
    }
  }
);

/* ── GET /api/v1/admin/vehicle-hire/:code — single TransportRequest ────────
   Resolves by referenceCode (BTB-903658) or numeric id. Used by the
   full-page workspace at /admin/vehicle-hire/:code. */
adminRouter.get('/:code', noCache, requireApiKeyOrAdmin, async (req, res) => {
  try {
    const raw = String(req.params.code || '').trim();
    const { prisma } = require('../config/prisma');
    const where = /^\d+$/.test(raw)
      ? { OR: [{ referenceCode: raw }, { id: Number(raw) }] }
      : { referenceCode: raw };
    const row = await prisma.transportRequest.findFirst({
      where,
      include: { assignedVehicle: true, assignedDriver: true, timelineEvents: { orderBy: { occurredAt: 'asc' } } },
    });
    if (!row) {
      return sendError(res, 404, 'ENQUIRY_NOT_FOUND', 'No transport request found for this Request ID.', req);
    }
    const { toEnquiryDTO } = require('../services/TransportRequestService');
    return res.status(200).json({ success: true, data: toEnquiryDTO(row) });
  } catch (err) {
    logger.error({ err, code: req.params.code }, '[v1-vehicle-hire GET /:code] failed');
    return sendError(res, 500, 'INTERNAL_ERROR', 'Unable to load this request.', req);
  }
});

/* ── POST /api/v1/admin/vehicle-hire/:code/send-quote ───────────────────────
   Transitions the request to QUOTE_SENT with structured quotation fields.
   No vehicle or driver required. Persists all structured quote fields,
   timeline event, WhatsApp + socket emit (post-commit, non-blocking). */
adminRouter.post(
  '/:code/send-quote',
  requireApiKeyOrAdmin,
  [
    body('rateType').optional({ nullable: true }).isIn(['FIXED', 'PER_KM', 'PER_TON']).withMessage('Rate type must be FIXED, PER_KM, or PER_TON.'),
    body('unitRateInr').optional({ nullable: true }).isInt({ min: 0 }).withMessage('Unit rate must be non-negative.'),
    body('gstType').optional({ nullable: true }).isIn(['RCM', 'FCM', 'NONE']).withMessage('GST type must be RCM, FCM, or NONE.'),
    body('gstRatePercent').optional({ nullable: true }).isInt({ min: 0, max: 100 }).withMessage('GST rate percent must be 0-100.'),
    body('quotationValidityDays').optional({ nullable: true }).isInt({ min: 1, max: 365 }).withMessage('Validity days must be 1-365.'),
    body('paymentScheduleType').optional({ nullable: true }).isIn(['FULL_ADVANCE', 'BOOKING_LOADING_BALANCE', 'CUSTOM']).withMessage('Invalid payment schedule type.'),
    body('paymentMilestones').optional({ nullable: true }).isArray().withMessage('Payment milestones must be an array.'),
    body('additionalChargeItems').optional({ nullable: true }).isArray().withMessage('Additional charge items must be an array.'),
    body('preparedByName').optional({ nullable: true }).isLength({ max: 100 }).withMessage('Prepared by name must be at most 100 characters.'),
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return sendError(res, 400, 'VALIDATION_ERROR', errors.array()[0].msg, req);
      }

      const result = await service.sendQuote((req.params.code || '').trim(), req.body || {}, {
        appOrigin: req.get('origin') || 'http://localhost:5174',
      });

      if (!result) {
        return sendError(res, 404, 'ENQUIRY_NOT_FOUND', 'No transport request found for this Request ID.', req);
      }
      if (!result.ok && result.conflict) {
        return sendError(res, 409, result.conflict.code, result.conflict.message, req);
      }
      if (!result.ok) {
        return sendError(res, 400, 'VALIDATION_ERROR', result.errors?.[0]?.message || 'Unable to send final quote.', req);
      }

      emitEnquiryUpdated(result.enquiry);
      const dto = result.enquiry || result;
      return res.status(200).json({
        success: true,
        message: 'Final quotation sent to the customer.',
        requestId: dto.referenceCode,
        enquiryId: dto.referenceCode,
        bookingId: dto.referenceCode,
        referenceCode: dto.referenceCode,
        data: dto,
        enquiry: dto,
        totalBillingAmountInr: result.totalBillingAmountInr,
      });
    } catch (err) {
      logger.error({ err, code: req.params.code }, '[v1-vehicle-hire POST /:code/send-quote] failed');
      return sendError(res, 500, 'INTERNAL_ERROR', 'Unable to send final quote right now.', req);
    }
  }
);

/* ── POST /api/v1/admin/vehicle-hire/:code/save-quote-draft ─────────────────
   Persists structured quotation config without changing status to QUOTE_SENT
   or sending WhatsApp. Used by "Save Draft" button in Quotation Builder. */
adminRouter.post(
  '/:code/save-quote-draft',
  requireApiKeyOrAdmin,
  [
    body('rateType').optional({ nullable: true }).isIn(['FIXED', 'PER_KM', 'PER_TON']).withMessage('Rate type must be FIXED, PER_KM, or PER_TON.'),
    body('unitRateInr').optional({ nullable: true }).isInt({ min: 0 }).withMessage('Unit rate must be non-negative.'),
    body('gstType').optional({ nullable: true }).isIn(['RCM', 'FCM', 'NONE']).withMessage('GST type must be RCM, FCM, or NONE.'),
    body('gstRatePercent').optional({ nullable: true }).isInt({ min: 0, max: 100 }).withMessage('GST rate percent must be 0-100.'),
    body('quotationValidityDays').optional({ nullable: true }).isInt({ min: 1, max: 365 }).withMessage('Validity days must be 1-365.'),
    body('paymentScheduleType').optional({ nullable: true }).isIn(['FULL_ADVANCE', 'BOOKING_LOADING_BALANCE', 'CUSTOM']).withMessage('Invalid payment schedule type.'),
    body('paymentMilestones').optional({ nullable: true }).isArray().withMessage('Payment milestones must be an array.'),
    body('additionalChargeItems').optional({ nullable: true }).isArray().withMessage('Additional charge items must be an array.'),
    body('preparedByName').optional({ nullable: true }).isLength({ max: 100 }).withMessage('Prepared by name must be at most 100 characters.'),
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return sendError(res, 400, 'VALIDATION_ERROR', errors.array()[0].msg, req);
      }

      const result = await service.saveQuoteDraft((req.params.code || '').trim(), req.body || {});

      if (!result) {
        return sendError(res, 404, 'ENQUIRY_NOT_FOUND', 'No transport request found for this Request ID.', req);
      }
      if (!result.ok) {
        return sendError(res, 400, 'VALIDATION_ERROR', result.errors?.[0]?.message || 'Unable to save quote draft.', req);
      }
      return res.status(200).json({
        success: true,
        message: 'Quote draft saved.',
        totalBillingAmountInr: result.totalBillingAmountInr,
      });
    } catch (err) {
      logger.error({ err, code: req.params.code }, '[v1-vehicle-hire POST /:code/save-quote-draft] failed');
      return sendError(res, 500, 'INTERNAL_ERROR', 'Unable to save quote draft right now.', req);
    }
  }
);

/* ── POST /api/v1/admin/vehicle-hire/:code/hire-and-quote ──────────────────
   Backward-compatible alias: delegates to sendQuote without requiring
   vehicleId/driverId. Keeps same behavior of soft-reserving fleet when
   vehicleId/driverId ARE provided. */
adminRouter.post(
  '/:code/hire-and-quote',
  requireApiKeyOrAdmin,
  [
    body('vehicleId').optional({ nullable: true }).isInt({ min: 1 }).withMessage('Vehicle ID must be a positive integer.'),
    body('driverId').optional({ nullable: true }).isInt({ min: 1 }).withMessage('Driver ID must be a positive integer.'),
    body('billingModel')
      .optional({ nullable: true })
      .isIn(['CONTRACT', 'COMMISSION'])
      .withMessage('Billing model must be CONTRACT or COMMISSION.'),
    body('grossVehicleHireInr').optional({ nullable: true }).isInt({ min: 0 }).withMessage('Gross vehicle hire must be a non-negative integer.'),
    body('commissionInr').optional({ nullable: true }).isInt({ min: 0 }).withMessage('Commission must be a non-negative integer.'),
    body('baseFreightInr').optional({ nullable: true }).isInt({ min: 0 }).withMessage('Base freight must be a non-negative integer.'),
    body('waitingDays').optional({ nullable: true }).isInt({ min: 0 }).withMessage('Waiting days must be a non-negative integer.'),
    body('additionalChargeInr').optional({ nullable: true }).isInt({ min: 0 }).withMessage('Additional charges must be a non-negative integer.'),
    body('additionalChargeNote').optional({ nullable: true }).isLength({ max: 160 }).withMessage('Additional charge note must be at most 160 characters.'),
    // ── Structured quotation fields ──
    body('rateType').optional({ nullable: true }).isIn(['FIXED', 'PER_KM', 'PER_TON']).withMessage('Rate type must be FIXED, PER_KM, or PER_TON.'),
    body('unitRateInr').optional({ nullable: true }).isInt({ min: 0 }).withMessage('Unit rate must be non-negative.'),
    body('gstType').optional({ nullable: true }).isIn(['RCM', 'FCM', 'NONE']).withMessage('GST type must be RCM, FCM, or NONE.'),
    body('gstRatePercent').optional({ nullable: true }).isInt({ min: 0, max: 100 }).withMessage('GST rate percent must be 0-100.'),
    body('quotationValidityDays').optional({ nullable: true }).isInt({ min: 1, max: 365 }).withMessage('Validity days must be 1-365.'),
    body('paymentScheduleType').optional({ nullable: true }).isIn(['FULL_ADVANCE', 'BOOKING_LOADING_BALANCE', 'CUSTOM']).withMessage('Invalid payment schedule type.'),
    body('paymentMilestones').optional({ nullable: true }).isArray().withMessage('Payment milestones must be an array.'),
    body('additionalChargeItems').optional({ nullable: true }).isArray().withMessage('Additional charge items must be an array.'),
    body('preparedByName').optional({ nullable: true }).isLength({ max: 100 }).withMessage('Prepared by name must be at most 100 characters.'),
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return sendError(res, 400, 'VALIDATION_ERROR', errors.array()[0].msg, req);
      }

      // Delegate to sendQuote — it handles both cases (with/without vehicle/driver)
      const result = await service.sendQuote((req.params.code || '').trim(), req.body || {}, {
        appOrigin: req.get('origin') || 'http://localhost:5174',
      });

      if (!result) {
        return sendError(res, 404, 'ENQUIRY_NOT_FOUND', 'No transport request found for this Request ID.', req);
      }
      if (!result.ok && result.conflict) {
        return sendError(res, 409, result.conflict.code, result.conflict.message, req);
      }
      if (!result.ok) {
        return sendError(res, 400, 'VALIDATION_ERROR', result.errors?.[0]?.message || 'Unable to send final quote.', req);
      }

      emitEnquiryUpdated(result.enquiry);
      const dto = result.enquiry || result;
      return res.status(200).json({
        success: true,
        message: 'Final quotation sent to the customer.',
        requestId: dto.referenceCode,
        enquiryId: dto.referenceCode,
        bookingId: dto.referenceCode,
        referenceCode: dto.referenceCode,
        data: dto,
        enquiry: dto,
        totalBillingAmountInr: result.totalBillingAmountInr,
      });
    } catch (err) {
      logger.error({ err, code: req.params.code }, '[v1-vehicle-hire POST /:code/hire-and-quote] failed');
      return sendError(res, 500, 'INTERNAL_ERROR', 'Unable to send final quote right now.', req);
    }
  }
);

/* ── POST /api/v1/public/enquiries/:code/accept-quote ───────────────────── */
publicRouter.post('/enquiries/:code/accept-quote', quoteLimiter, async (req, res) => {
  try {
    const result = await service.acceptQuote((req.params.code || '').trim(), {
      appOrigin: req.get('origin') || 'http://localhost:5174',
    });
    if (!result) {
      return sendError(res, 404, 'ENQUIRY_NOT_FOUND', 'No transport request found for this Request ID.', req);
    }
    if (!result.ok && result.conflict) {
      return sendError(res, 409, result.conflict.code, result.conflict.message, req);
    }
    emitEnquiryUpdated(result.enquiry);
    const dto = result.enquiry;
    return res.status(200).json({
      success: true,
      requestId: dto.referenceCode,
      enquiryId: dto.referenceCode,
      bookingId: dto.referenceCode,
      referenceCode: dto.referenceCode,
      data: dto,
      enquiry: dto,
    });
  } catch (err) {
    logger.error({ err, code: req.params.code }, '[v1-public POST accept-quote] failed');
    return sendError(res, 500, 'INTERNAL_ERROR', 'Unable to accept this quote right now.', req);
  }
});

/* ── POST /api/v1/public/enquiries/:code/reject-quote ───────────────────── */
publicRouter.post(
  '/enquiries/:code/reject-quote',
  quoteLimiter,
  [body('reason').optional({ nullable: true }).isLength({ max: 200 }).withMessage('Reason must be at most 200 characters.')],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return sendError(res, 400, 'VALIDATION_ERROR', errors.array()[0].msg, req);
      }
      const result = await service.rejectQuote((req.params.code || '').trim(), {
        reason: req.body?.reason,
      });
      if (!result) {
        return sendError(res, 404, 'ENQUIRY_NOT_FOUND', 'No transport request found for this Request ID.', req);
      }
      if (!result.ok && result.conflict) {
        return sendError(res, 409, result.conflict.code, result.conflict.message, req);
      }
      emitEnquiryUpdated(result.enquiry);
      const dto = result.enquiry;
      return res.status(200).json({
        success: true,
        requestId: dto.referenceCode,
        enquiryId: dto.referenceCode,
        bookingId: dto.referenceCode,
        referenceCode: dto.referenceCode,
        data: dto,
        enquiry: dto,
      });
    } catch (err) {
      logger.error({ err, code: req.params.code }, '[v1-public POST reject-quote] failed');
      return sendError(res, 500, 'INTERNAL_ERROR', 'Unable to decline this quote right now.', req);
    }
  }
);

module.exports = { adminRouter, fleetRouter, publicRouter };
