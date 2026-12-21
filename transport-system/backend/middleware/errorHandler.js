const {
  AppError,
} = require('../utils/AppError');
const { logger } = require('../utils/logger');
const { isDatabaseConnectionError } = require('../utils/dbErrors');
const {
  requestPath,
  safeQueryForLog,
  DEFAULT_SAFE_QUERY_KEYS,
  buildServerErrorLogPayload,
} = require('../utils/requestDiagnostics');

function isAppError(err) {
  return err instanceof AppError || (err && typeof err === 'object' && err.errorCode && err.statusCode);
}

function toErrorDetails(err) {
  if (isAppError(err) && err && Array.isArray(err.details)) return err.details;
  return [];
}

function logRequestError(req, { requestId, path, statusCode, errorCode, err }) {
  const method = (req && req.method) || 'GET';
  const sanitizedQuery = safeQueryForLog(
    (req && req.query) || {},
    DEFAULT_SAFE_QUERY_KEYS
  );
  const payload = buildServerErrorLogPayload({
    requestId,
    method,
    path,
    sanitizedQuery,
    err,
  });
  const log =
    req && req.log && typeof req.log.error === 'function' ? req.log : logger;
  log.error(
    {
      ...payload,
      route: `${payload.method} ${path}`,
      url: path,
      statusCode,
      errorCode,
      // Backward-compatible aliases.
      code: payload.errCode,
      userId: req?.user?.user_id || null,
      err: {
        name: payload.errName,
        code: payload.errCode,
        meta: payload.errMeta,
        message: payload.errMessage,
        stack: payload.errStack,
      },
    },
    'request.error'
  );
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
    logRequestError(req, {
      requestId,
      path,
      statusCode: 503,
      errorCode: 'SERVICE_UNAVAILABLE',
      err,
    });
    if (requestId && res && typeof res.setHeader === 'function') {
      res.setHeader('X-Request-Id', requestId);
    }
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

  logRequestError(req, {
    requestId,
    path,
    statusCode,
    errorCode,
    err,
  });

  if (requestId && res && typeof res.setHeader === 'function') {
    res.setHeader('X-Request-Id', requestId);
  }

  // Unexpected server errors (Prisma, SQL, driver crashes, etc.) return ONLY
  // the generic error + correlation id. Never leak stack traces, SQL, database
  // error text, credentials or customer PII in responses.
  if (!isAppError(err)) {
    return res.status(500).json({
      error: 'Internal server error',
      requestId,
    });
  }

  // Explicit AppError validation/business errors keep their client-safe
  // message and structured contract.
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
