/**
 * v1BookingsRoutes
 * ---------------------------------------------------------------------------
 * Versioned booking enquiry API (mounted at /api/v1/bookings).
 *
 * ROUTES
 *   POST  /enquiries          — create a new transport request (idempotent via X-Idempotency-Key)
 *   GET   /enquiries/:code    — lookup by request code (BTB-XXXXXX or bare digits)
 *   PATCH /enquiries/:code/status — ops / partner dispatch status transition
 *
 * AUTH
 *   POST /enquiries — X-Idempotency-Key optional (UUID v4 when sent; the
 *     server mints a fallback key when it is missing or malformed). Public
 *     otherwise.
 *   GET  /enquiries/:code — public lookup (the /track page queries by code).
 *   PATCH /enquiries/:code/status — protected by API key (x-api-key) or admin JWT.
 */

const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const TransportRequestService = require('../services/TransportRequestService');
const { logger } = require('../utils/logger');
const { requireApiKeyOrAdmin } = require('../middleware/v1BookingAuth');

// Service instance. A single instance shares the Prisma client; the WhatsApp
// dispatcher's persistStatus callback closes over the same instance's repo.
const bookingService = new TransportRequestService();

/** Per-request correlation id, echoed as X-Request-Id and in error bodies. */
router.use((req, res, next) => {
  req.correlationId =
    req.correlationId || req.id || req.headers['x-request-id'] || crypto.randomUUID();
  res.setHeader('X-Request-Id', String(req.correlationId));
  return next();
});

/**
 * Extract the X-Idempotency-Key header. The header is OPTIONAL: a missing or
 * malformed value gets a fresh server-generated UUID v4 so the write path
 * always has a key to persist (never a NOT NULL crash) — clients that send a
 * well-formed UUID v4 keep full replay protection.
 */
function extractIdempotencyKey(req, res, next) {
  const raw = req.headers['x-idempotency-key'] || req.headers['X-Idempotency-Key'] || '';
  const key = String(raw || '').trim();
  const uuidRegex =
    /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$/;
  if (key && uuidRegex.test(key)) {
    req.idempotencyKey = key;
    req.idempotencyKeyGenerated = false;
  } else {
    req.idempotencyKey = crypto.randomUUID();
    req.idempotencyKeyGenerated = true;
  }
  return next();
}

function correlationIdFor(req) {
  return req?.correlationId || req?.id || crypto.randomUUID();
}

function sendError(res, code, { code: errCode, message }, req) {
  res.status(code).json({
    error: { code: errCode, message, correlationId: correlationIdFor(req) },
  });
}

/**
 * Map unexpected Prisma/PostgreSQL failures onto the API error envelope:
 * unique collisions → 409, payload validation → 400, database connection
 * failures → 503, everything else → 500.
 */
function sendUnexpectedError(res, err, req, fallbackMessage) {
  let status = 500;
  let code = 'INTERNAL_ERROR';
  let message = fallbackMessage;
  if (err?.code === 'P2002') {
    status = 409;
    code = 'CONFLICT';
    message = 'A request with this identifier already exists.';
  } else if (err?.name === 'PrismaClientValidationError') {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'The request payload is invalid.';
  } else if (
    ['P1001', 'P1002', 'P1008', 'P1010', 'P1011', 'P1012', 'P1013', 'P2024', 'P2034'].includes(err?.code)
  ) {
    status = 503;
    code = 'SERVICE_UNAVAILABLE';
    message = 'Database temporarily unavailable. Please try again shortly.';
  }
  return sendError(res, status, { code, message }, req);
}

/**
 * POST /api/v1/bookings/enquiries
 * Create a new transport request.
 * Idempotent on X-Idempotency-Key: if the key was already processed, the
 * existing enquiry is returned with 200 OK (never 201 again).
 */
router.post(
  '/enquiries',
  extractIdempotencyKey,
  async (req, res) => {
    try {
      const result = await bookingService.createEnquiry(req.body || {}, {
        idempotencyKey: req.idempotencyKey,
        appOrigin: req.get('origin') || 'http://localhost:5174',
      });

      if (!result.ok) {
        return sendError(res, 400, {
          code: 'VALIDATION_ERROR',
          message: result.errors?.[0]?.message || 'Invalid request payload.',
        }, req);
      }

      if (!result.isNew) {
        // Idempotent replay — return 200 OK with the existing enquiry.
        const ref = result.enquiry.referenceCode;
        return res.status(200).json({
          requestId: ref,
          enquiryId: ref,
          bookingId: ref,
          referenceCode: ref,
          enquiry: result.enquiry,
          data: result.enquiry,
          whatsappAck: result.whatsappAck,
        });
      }

      // New enquiry — 201 Created. Alias guarantee: requestId === enquiryId
      // === bookingId === referenceCode (the one unified BTB-XXXXXX).
      const ref = result.enquiry.referenceCode;
      return res.status(201).json({
        requestId: ref,
        enquiryId: ref,
        bookingId: ref,
        referenceCode: ref,
        enquiry: result.enquiry,
        data: result.enquiry,
        whatsappAck: result.whatsappAck,
      });
    } catch (err) {
      logger.error('[v1-bookings POST /enquiries] unexpected error', {
        err,
        message: err.message,
      });
      return sendUnexpectedError(
        res,
        err,
        req,
        'An unexpected error occurred while processing your request.'
      );
    }
  }
);

/**
 * GET /api/v1/bookings/enquiries/:code
 * Lookup an enquiry by request code.
 * Accepts both "BTB-482915" and "482915" (auto-normalized).
 */
router.get(
  '/enquiries/:code',
  async (req, res) => {
    try {
      const code = (req.params.code || '').trim();
      const row = await bookingService.getByCode(code);

      if (!row) {
        return sendError(res, 404, {
          code: 'BOOKING_NOT_FOUND',
          message: 'No transport request found for this Request ID.',
        }, req);
      }

      return res.status(200).json(row);
    } catch (err) {
      logger.error('[v1-bookings GET /enquiries/:code] unexpected error', {
        err,
        message: err.message,
        code: req.params.code,
      });
      return sendUnexpectedError(
        res,
        err,
        req,
        'An unexpected error occurred while retrieving the request.'
      );
    }
  }
);

/**
 * GET /api/v1/bookings/enquiries/by-idempotency/:key
 * Public recovery endpoint: when the client times out (ERR_CANCELED /
 * ECONNABORTED) it queries whether the server actually committed the booking
 * right as the request timed out. If found, the client redirects to
 * /booking/enquiry/:code instead of showing an error banner.
 * No auth required — the key is the same one the client sent originally.
 */
router.get(
  '/enquiries/by-idempotency/:key',
  async (req, res) => {
    try {
      const row = await bookingService.getByIdempotencyKey(req.params.key);
      if (!row) {
        return res.status(404).json({
          error: { code: 'IDEM_KEY_NOT_FOUND', message: 'No committed enquiry found for this idempotency key.' },
        });
      }
      return res.status(200).json({
        requestId: row.referenceCode,
        enquiryId: row.referenceCode,
        bookingId: row.referenceCode,
        referenceCode: row.referenceCode,
        enquiry: row,
        data: row,
      });
    } catch (err) {
      logger.error('[v1-bookings GET /enquiries/by-idempotency] unexpected error', {
        err,
        message: err.message,
      });
      return res.status(503).json({
        error: { code: 'SERVICE_UNAVAILABLE', message: 'Database temporarily unavailable.' },
      });
    }
  }
);

/**
 * PATCH /api/v1/bookings/enquiries/:code/status
 * Operations / partner dispatch endpoint — protected by API key or admin auth.
 */
router.patch(
  '/enquiries/:code/status',
  requireApiKeyOrAdmin,
  [
    body('status')
      .isIn([
        'REQUEST_RECEIVED',
        'UNDER_REVIEW',
        'QUOTE_PREPARED',
        'QUOTE_SENT',
        'CUSTOMER_ACCEPTED',
        'BOOKING_CONFIRMED',
        'VEHICLE_ASSIGNED',
        'IN_TRANSIT',
        'DELIVERED',
        'CANCELLED',
      ])
      .withMessage(
        'Status must be a valid TransportRequest lifecycle status.'
      ),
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
        return sendError(res, 400, {
          code: 'VALIDATION_ERROR',
          message: errors.array()[0].msg,
        }, req);
      }

      const normalizedCode = (req.params.code || '').trim();
      const payload = req.body || {};

      const result = await bookingService.updateStatus(normalizedCode, payload, {
        appOrigin: req.get('origin') || 'http://localhost:5174',
      });

      if (!result) {
        return sendError(res, 404, {
          code: 'BOOKING_NOT_FOUND',
          message: 'No transport request found for this Request ID.',
        }, req);
      }

      if (!result.ok) {
        return sendError(res, 400, {
          code: 'VALIDATION_ERROR',
          message: result.errors?.[0]?.message || 'Failed to update status.',
        }, req);
      }

      return res.status(200).json(result.enquiry);
    } catch (err) {
      logger.error('[v1-bookings PATCH /enquiries/:code/status] unexpected error', {
        err,
        message: err.message,
      });
      return sendUnexpectedError(
        res,
        err,
        req,
        'An unexpected error occurred while updating the request status.'
      );
    }
  }
);

module.exports = router;
