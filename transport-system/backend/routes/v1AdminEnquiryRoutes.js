/**
 * v1AdminEnquiryRoutes — Operations Console confirmation API.
 * Mounted at /api/v1/admin/enquiries.
 *
 *   PATCH /:code/confirm — confirm a BTB-XXXXXX transport request.
 *
 * Confirming NEVER mints a new ID: the same referenceCode that the customer
 * received at checkout becomes the booking ID. Status moves to
 * BOOKING_CONFIRMED (or VEHICLE_ASSIGNED when vehicle/driver details ride
 * along), confirmedAt is stamped, a timeline event is appended, and the
 * customer gets a WhatsApp confirmation carrying the unchanged code.
 *
 * Auth: x-api-key header or admin JWT (requireApiKeyOrAdmin), same as the
 * general ops status endpoint.
 */

const crypto = require('crypto');
const express = require('express');
const { body, validationResult } = require('express-validator');
const TransportRequestService = require('../services/TransportRequestService');
const PriceMeterService = require('../services/PriceMeterService');
const VehicleMatchingService = require('../services/VehicleMatchingService');
const realtime = require('../realtime/enquiryRealtime');
const { requireApiKeyOrAdmin } = require('../middleware/v1BookingAuth');
const { logger } = require('../utils/logger');

// No-cache middleware for dynamic admin v1 routes — prevents 304 ETag caching
// so live enquiry counts and rows always return fresh 200 OK JSON payloads.
function noCache(req, res, next) {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
}

const router = express.Router();
const transportService = new TransportRequestService();

function correlationIdFor(req) {
  return req?.correlationId || req?.id || crypto.randomUUID();
}

function sendError(res, status, code, message, req) {
  return res.status(status).json({
    error: { code, message, correlationId: correlationIdFor(req) },
  });
}

router.patch(
  '/:code/confirm',
  noCache,
  requireApiKeyOrAdmin,
  [
    body('status')
      .optional({ nullable: true })
      .isIn(['BOOKING_CONFIRMED', 'VEHICLE_ASSIGNED', 'IN_TRANSIT', 'DELIVERED'])
      .withMessage('Confirming status must be BOOKING_CONFIRMED, VEHICLE_ASSIGNED, IN_TRANSIT or DELIVERED.'),
    body('assignedVehicleNumber')
      .optional({ nullable: true })
      .isLength({ max: 20 })
      .withMessage('Assigned vehicle number must be at most 20 characters.'),
    body('assignedDriverName')
      .optional({ nullable: true })
      .isLength({ max: 100 })
      .withMessage('Assigned driver name must be at most 100 characters.'),
    body('assignedDriverPhone')
      .optional({ nullable: true })
      .matches(/^\+?[0-9]{10,15}$/)
      .withMessage('Assigned driver phone must be an E.164-style number.'),
    body('quotedAmountInr')
      .optional({ nullable: true })
      .isInt({ min: 0 })
      .withMessage('Quoted amount must be a non-negative integer.'),
    body('description')
      .optional({ nullable: true })
      .isLength({ max: 2000 })
      .withMessage('Description must be at most 2000 characters.'),
    body('locationLabel')
      .optional({ nullable: true })
      .isLength({ max: 160 })
      .withMessage('Location label must be at most 160 characters.'),
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return sendError(res, 400, 'VALIDATION_ERROR', errors.array()[0].msg, req);
      }

      const result = await transportService.confirmBooking(
        (req.params.code || '').trim(),
        req.body || {},
        { appOrigin: req.get('origin') || 'http://localhost:5174' }
      );

      if (!result) {
        return sendError(res, 404, 'BOOKING_NOT_FOUND', 'No transport request found for this Request ID.', req);
      }
      if (!result.ok) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          result.errors?.[0]?.message || 'Failed to confirm the booking.',
          req
        );
      }

      // Real-time notifications so admin consoles update instantly.
      const dto = result.enquiry;
      try {
        realtime.emitToAdmins('enquiry:updated', {
          requestId: dto.referenceCode,
          enquiryId: dto.referenceCode,
          bookingId: dto.referenceCode,
          status: dto.status,
          updatedAt: new Date().toISOString(),
        });
        realtime.emitToAdmins('transport:updated', {
          requestId: dto.referenceCode,
          enquiryId: dto.referenceCode,
          bookingId: dto.referenceCode,
          referenceCode: dto.referenceCode,
          status: dto.status,
          updatedAt: new Date().toISOString(),
        });
        if (dto.status === 'BOOKING_CONFIRMED') {
          realtime.emitToAdmins('booking:confirmed', {
            requestId: dto.referenceCode,
            enquiryId: dto.referenceCode,
            bookingId: dto.referenceCode,
            referenceCode: dto.referenceCode,
            status: dto.status,
            updatedAt: new Date().toISOString(),
          });
        }
      } catch (err) {
        logger.warn({ err: err.message }, '[v1-admin-enquiries] confirmation notification failed');
      }

      return res.status(200).json({
        requestId: dto.referenceCode,
        enquiryId: dto.referenceCode,
        bookingId: dto.referenceCode,
        referenceCode: dto.referenceCode,
        data: dto,
        enquiry: dto,
      });
    } catch (err) {
      logger.error('[v1-admin-enquiries PATCH /:code/confirm] unexpected error', {
        err,
        message: err.message,
        code: req.params.code,
      });
      return sendError(
        res,
        err?.code === 'P2002' ? 409 : 500,
        err?.code === 'P2002' ? 'CONFLICT' : 'INTERNAL_ERROR',
        err?.code === 'P2002'
          ? 'A request with this identifier already exists.'
          : 'An unexpected error occurred while confirming the booking.',
        req
      );
    }
  }
);

/**
 * Shared read shape for the Operations Console. Unlike the public DTO this
 * intentionally exposes the customer's full phone number and the customer's
 * latest fare offer so an operator can call them back after a failed match.
 */
async function buildAdminEnquiryPayload(code) {
  const dto = await transportService.getByCode(code);
  if (!dto) return null;

  const offer = PriceMeterService.buildOfferState({
    customerOfferInr: dto.customerOfferInr,
    quotedAmountInr: dto.quotedAmountInr,
    distanceKm: dto.distanceKm,
    vehicleType: dto.vehicleType,
    offerUpdatedAt: dto.offerUpdatedAt,
  });

  let matching = {
    vehicleType: dto.vehicleType || 'Truck',
    candidates: [],
    updatedAt: new Date().toISOString(),
    locked: true,
  };
  if (!dto.isConfirmedBooking && dto.status !== 'CANCELLED') {
    try {
      matching = await VehicleMatchingService.buildMatchingPayload({
        referenceCode: dto.referenceCode,
        vehicleType: dto.vehicleType,
        pickupLat: dto.pickupLat,
        pickupLng: dto.pickupLng,
        offerInr: offer.effectiveOfferInr,
        quotedAmountInr: dto.quotedAmountInr,
        distanceKm: dto.distanceKm,
      });
    } catch (err) {
      logger.warn({ err: err.message }, '[v1-admin-enquiries] matching preview degraded');
    }
  }

  return { ...dto, offer, matching };
}

/**
 * GET /api/v1/admin/enquiries — Operations Console list (TransportRequest).
 * Newest first; `status` accepts a KPI bucket (NEW, AWAITING_QUOTE,
 * QUOTE_SENT, ACCEPTED, REJECTED, CONFIRMED) or a raw lifecycle status.
 */
router.get('/', noCache, requireApiKeyOrAdmin, async (req, res) => {
  try {
    const status = req.query.status;
    // `status=ALL` (or omitted/empty) → all non-deleted rows, newest first.
    const effectiveStatus = !status || status === 'ALL' ? null : status;
    const result = await transportService.listForAdmin({
      status: effectiveStatus,
      search: req.query.search || req.query.q,
      page: req.query.page,
      pageSize: req.query.page_size || req.query.limit,
    });
    // The exact same stats object the /stats endpoint returns, embedded in
    // the list response so the frontend needs no second round-trip.
    const stats = await transportService.statsForAdmin();
    return res.status(200).json({
      success: true,
      data: {
        enquiries: result.rows,
        stats,
        pagination: {
          total: result.total,
          page: result.page,
          page_size: result.pageSize,
          total_pages: result.totalPages,
        },
      },
    });
  } catch (err) {
    logger.error({ err }, '[v1-admin-enquiries GET /] failed');
    return sendError(res, 500, 'INTERNAL_ERROR', 'Unable to load enquiries.', req);
  }
});

/** POST /api/v1/admin/enquiries — Create a new inquiry (status=REQUEST_RECEIVED). */
router.post('/', noCache, requireApiKeyOrAdmin, async (req, res) => {
  try {
    const result = await transportService.createInquiry(
      req.body,
      { idempotencyKey: req.get('X-Idempotency-Key'), appOrigin: req.get('origin') || 'http://localhost:5174' }
    );
    if (!result.ok) {
      return sendError(res, 400, 'VALIDATION_ERROR', result.errors?.[0]?.message || 'Failed to create inquiry.', req);
    }
    return res.status(201).json({
      success: true,
      requestId: result.enquiry.referenceCode,
      enquiryId: result.enquiry.referenceCode,
      bookingId: result.enquiry.referenceCode,
      referenceCode: result.enquiry.referenceCode,
      data: result.enquiry,
      enquiry: result.enquiry,
      whatsappAck: result.whatsappAck,
    });
  } catch (err) {
    logger.error({ err }, '[v1-admin-enquiries POST /] unexpected error');
    return sendError(res, 500, 'INTERNAL_ERROR', 'Unable to create inquiry.', req);
  }
});

/** GET /api/v1/admin/enquiries/stats — KPI counts for the Operations Console. */
router.get('/stats', noCache, requireApiKeyOrAdmin, async (req, res) => {
  try {
    const stats = await transportService.statsForAdmin();
    return res.status(200).json({ success: true, data: { stats } });
  } catch (err) {
    logger.error({ err }, '[v1-admin-enquiries GET /stats] failed');
    return sendError(res, 500, 'INTERNAL_ERROR', 'Unable to load enquiry stats.', req);
  }
});

/** GET /api/v1/admin/enquiries/bookings — confirmed requests only. */
router.get('/bookings', noCache, requireApiKeyOrAdmin, async (req, res) => {
  try {
    const result = await transportService.listForAdmin({
      status: 'CONFIRMED',
      search: req.query.search || req.query.q,
      page: req.query.page,
      pageSize: req.query.page_size || req.query.limit,
    });
    return res.status(200).json({
      success: true,
      data: result.rows,
      pagination: {
        total: result.total,
        page: result.page,
        page_size: result.pageSize,
        total_pages: result.totalPages,
      },
    });
  } catch (err) {
    logger.error({ err }, '[v1-admin-enquiries GET /bookings] failed');
    return sendError(res, 500, 'INTERNAL_ERROR', 'Unable to load bookings.', req);
  }
});

/** GET /api/v1/admin/enquiries/:code — full request + live offer + matches. */
router.get('/:code', noCache, requireApiKeyOrAdmin, async (req, res) => {
  try {
    const payload = await buildAdminEnquiryPayload((req.params.code || '').trim());
    if (!payload) {
      return sendError(res, 404, 'ENQUIRY_NOT_FOUND', 'No transport request found for this Request ID.', req);
    }
    return res.status(200).json({
      success: true,
      data: payload,
      enquiry: payload,
      requestId: payload.referenceCode,
      enquiryId: payload.referenceCode,
      bookingId: payload.referenceCode,
    });
  } catch (err) {
    logger.error({ err, code: req.params.code }, '[v1-admin-enquiries GET /:code] failed');
    return sendError(res, 500, 'INTERNAL_ERROR', 'Unable to load this enquiry.', req);
  }
});

/**
 * PATCH /api/v1/admin/enquiries/:code/assign
 * The ONLY path that may confirm a v1 request with a real vehicle and driver.
 * The customer page never self-confirms; it only renders what this handler
 * persists (and picks it up on its next 8-second poll).
 */
router.patch(
  ['/:code/assign', '/:code/assign-vehicle'],
  noCache,
  requireApiKeyOrAdmin,
  [
    body('assignedVehicleNumber')
      .isLength({ min: 4, max: 20 })
      .withMessage('A registration number is required (4–20 characters).'),
    body('assignedDriverName')
      .isLength({ min: 2, max: 100 })
      .withMessage('A driver name is required (2–100 characters).'),
    body('assignedDriverPhone')
      .matches(/^\+?[0-9][0-9\s-]{8,14}$/)
      .withMessage('A valid driver phone number is required.'),
    body('finalFareInr')
      .optional({ nullable: true })
      .isInt({ min: 0 })
      .withMessage('Final fare must be a non-negative integer.'),
    body('quotedAmountInr')
      .optional({ nullable: true })
      .isInt({ min: 0 })
      .withMessage('Quoted amount must be a non-negative integer.'),
    body('description')
      .optional({ nullable: true })
      .isLength({ max: 2000 })
      .withMessage('Description must be at most 2000 characters.'),
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return sendError(res, 400, 'VALIDATION_ERROR', errors.array()[0].msg, req);
      }

      const code = (req.params.code || '').trim();
      const amountRaw = req.body.finalFareInr ?? req.body.quotedAmountInr;
      const amount = amountRaw != null && amountRaw !== '' ? Math.round(Number(amountRaw)) : null;

      const result = await transportService.confirmBooking(
        code,
        {
          status: 'VEHICLE_ASSIGNED',
          assignedVehicleNumber: String(req.body.assignedVehicleNumber || '').trim().toUpperCase(),
          assignedDriverName: String(req.body.assignedDriverName || '').trim(),
          assignedDriverPhone: req.body.assignedDriverPhone,
          ...(Number.isFinite(amount) ? { quotedAmountInr: amount } : {}),
          description:
            req.body.description ||
            'Operations confirmed a vehicle and driver for this shipment.',
        },
        { appOrigin: req.get('origin') || 'http://localhost:5174' }
      );

      if (!result) {
        return sendError(res, 404, 'ENQUIRY_NOT_FOUND', 'No transport request found for this Request ID.', req);
      }
      if (!result.ok) {
        return sendError(
          res,
          400,
          'VALIDATION_ERROR',
          result.errors?.[0]?.message || 'Unable to assign this vehicle.',
          req
        );
      }

      // Notify every open admin console immediately; the customer page picks
      // the change up on its 8-second poll (and on the next manual refresh).
      try {
        realtime.emitToAdmins('enquiry:updated', {
          requestId: result.enquiry.referenceCode,
          enquiryId: result.enquiry.referenceCode,
          bookingId: result.enquiry.referenceCode,
          status: result.enquiry.status,
          updatedAt: new Date().toISOString(),
        });
        realtime.emitToAdmins('transport:updated', {
          requestId: result.enquiry.referenceCode,
          enquiryId: result.enquiry.referenceCode,
          bookingId: result.enquiry.referenceCode,
          referenceCode: result.enquiry.referenceCode,
          status: result.enquiry.status,
          updatedAt: new Date().toISOString(),
        });
        if (result.enquiry.status === 'BOOKING_CONFIRMED') {
          realtime.emitToAdmins('booking:confirmed', {
            requestId: result.enquiry.referenceCode,
            enquiryId: result.enquiry.referenceCode,
            bookingId: result.enquiry.referenceCode,
            referenceCode: result.enquiry.referenceCode,
            status: result.enquiry.status,
            updatedAt: new Date().toISOString(),
          });
        }
      } catch (err) {
        logger.warn({ err: err.message }, '[v1-admin-enquiries] assignment notification failed');
      }

      const payload = await buildAdminEnquiryPayload(result.enquiry.referenceCode);
      return res.status(200).json({
        success: true,
        message: 'Vehicle and driver assigned. The customer page will update within 8 seconds.',
        data: payload,
        enquiry: payload,
        requestId: payload.referenceCode,
        enquiryId: payload.referenceCode,
        bookingId: payload.referenceCode,
      });
    } catch (err) {
      logger.error({ err, code: req.params.code }, '[v1-admin-enquiries PATCH /:code/assign] failed');
      return sendError(res, 500, 'INTERNAL_ERROR', 'Unable to assign this vehicle right now.', req);
    }
  }
);

module.exports = router;
