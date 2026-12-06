/**
 * testEmailRoutes.js
 * GET /api/test/email — sends a test email using emailService and returns SMTP response.
 * In production (NODE_ENV === 'production'), this endpoint is disabled (returns 404).
 * In development, it requires super_admin authentication + adminLimiter rate limiting.
 */

const express = require('express');
const { sendTestEmail } = require('../services/emailService');
const { protect } = require('../middleware/auth');
const rateLimit = require('express-rate-limit');

const router = express.Router();

// Admin limiter (same config as other admin routes)
const adminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests, please try again later.' },
});

// In production, disable the test email endpoint entirely
if (process.env.NODE_ENV === 'production') {
  router.get('/test/email', (req, res) => {
    return res.status(404).json({
      success: false,
      message: 'Endpoint not available in production',
    });
  });
} else {
  // Development: require super_admin auth + rate limiting
  router.get(
    '/test/email',
    protect,
    adminLimiter,
    async (req, res) => {
      // Only super_admin can trigger test emails
      if (req.user.kind !== 'admin' || req.user.role !== 'super_admin') {
        return res.status(403).json({
          success: false,
          message: 'Access denied. Super admin only.',
        });
      }

      try {
        const result = await sendTestEmail();

        if (result.success) {
          return res.json({
            success: true,
            smtpResponse: `Test email sent successfully — messageId=${result.messageId || 'unknown'}`,
            message: result.message,
          });
        }

        // Failure from sendTestEmail (e.g. missing env vars or SMTP error)
        return res.status(500).json({
          success: false,
          smtpResponse: null,
          error: result.message || 'Unknown error',
          details: result.error || result.message || null,
        });
      } catch (err) {
        // Unexpected error (shouldn't happen since sendTestEmail catches internally)
        return res.status(500).json({
          success: false,
          smtpResponse: null,
          error: err.message,
          details: err.stack,
        });
      }
    }
  );
}

module.exports = router;

