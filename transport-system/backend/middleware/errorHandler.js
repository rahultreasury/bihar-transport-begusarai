const {
  AppError,
} = require('../utils/AppError');
const { logger } = require('../utils/logger');
const { isDatabaseConnectionError } = require('../utils/dbErrors');

function isAppError(err) {
  return err instanceof AppError || (err && typeof err === 'object' && err.errorCode && err.statusCode);
}

function toErrorDetails(err) {
  if (isAppError(err) && err && Array.isArray(err.details)) return err.details;
  return [];
}

function requestPath(req) {
  const raw = (req && (req.originalUrl || req.url || req.path)) || '';
  if (typeof raw !== 'string') return '';
  const queryIndex = raw.indexOf('?');
  return queryIndex === -1 ? raw : raw.slice(0, queryIndex);
}

module.exports = function errorHandler(err, req, res, next) {
  // eslint-disable-line no-unused-vars
  const requestId = err?.requestId || (req && req.id) || null;
  const path = requestPath(req);

  // Database connection failures are infrastructure issues, not application
  // errors. Return 503 so clients know to retry, and never treat them as
  // authentication failures (401) or generic server errors (500).
  if (isDatabaseConnectionError(err)) {
    const timestamp = new Date().toISOString();
    logger.error(
      {
        requestId,
        method: req.method,
        route: `${req.method} ${path}`,
        url: path,
        statusCode: 503,
        errorCode: 'SERVICE_UNAVAILABLE',
        code: err?.code,
        userId: req.user?.user_id || null,
        err: {
          name: err?.name,
          message: err?.message,
          code: err?.code,
          stack: err?.stack,
        },
      },
      'request.error'
    );
    return res.status(503).json({
      success: false,
      error: 'Database temporarily unavailable. Please try again shortly.',
      message: 'Database temporarily unavailable. Please try again shortly.',
      errorCode: 'SERVICE_UNAVAILABLE',
      details: [],
      timestamp,
      requestId,
    });
  }

  const statusCode = isAppError(err) ? err.statusCode : 500;
  const errorCode = isAppError(err) ? err.errorCode : 'INTERNAL_ERROR';
  const message = isAppError(err) ? err.message : 'Internal server error';
  const details = toErrorDetails(err);

  const timestamp = new Date().toISOString();

  // Structured logging: capture request id, method, sanitized route/url, and
  // error context. Query strings are never logged here because they may carry
  // customer search terms/PII; list controllers log allow-listed, redacted
  // query params separately. Internal error details stay server-side only.
  logger.error(
    {
      requestId,
      method: req.method,
      route: `${req.method} ${path}`,
      url: path,
      statusCode,
      errorCode,
      code: err?.code,
      userId: req.user?.user_id || null,
      err: {
        name: err?.name,
        message: err?.message,
        code: err?.code,
        stack: err?.stack,
      },
    },
    'request.error'
  );

  // Never leak stack traces, SQL, database/driver error text, or PII in
  // responses. Only explicit AppError messages (validation/business errors)
  // are client-safe; every unexpected failure returns a generic message.
  res.status(statusCode).json({
    success: false,
    error: message,
    message,
    errorCode,
    details,
    timestamp,
    requestId,
  });
};

