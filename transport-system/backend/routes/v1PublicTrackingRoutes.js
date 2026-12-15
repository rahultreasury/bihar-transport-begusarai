/**
 * v1PublicTrackingRoutes — GET /api/v1/public/track/:identifier
 *
 * Public, unauthenticated shipment tracking. The Request ID itself is the
 * lookup token (no requireAuth, no ownership guard — that guard caused the
 * "403 You do not have access to this enquiry" dead-end on /track).
 * Sequential ids make enumeration a threat, so this route carries its own
 * sliding-window limiter: 30 requests / minute / IP, on top of the global
 * limiter in server.js. Responses come from PublicTrackingService, which
 * masks PII before anything leaves the backend.
 */

const express = require('express');
const rateLimit = require('express-rate-limit');
const { getPublicTracking, normalizeIdentifier } = require('../services/PublicTrackingService');
const { logger } = require('../utils/logger');

const router = express.Router();

const trackingLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  handler(req, res) {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many tracking attempts. Please wait a moment and retry.',
      },
    });
  },
});

router.get('/track/:identifier', trackingLimiter, async (req, res) => {
  try {
    const identifier = normalizeIdentifier(req.params.identifier);
    if (!identifier) {
      return res.status(400).json({
        error: { code: 'INVALID_IDENTIFIER', message: 'A Request ID is required.' },
      });
    }

    const dto = await getPublicTracking(identifier);
    if (!dto) {
      return res.status(404).json({
        error: {
          code: 'TRACKING_ID_NOT_FOUND',
          message: 'No shipment or enquiry found for this Request ID. Please check the ID and try again.',
        },
      });
    }

    return res.status(200).json({ success: true, data: dto });
  } catch (err) {
    logger.error({ err, identifier: req.params.identifier }, '[public-track] lookup failed');
    return res.status(500).json({
      error: { code: 'TRACKING_UNAVAILABLE', message: 'Unable to reach tracking server' },
    });
  }
});

module.exports = router;
