/**
 * Request diagnostics + safe serialization helpers for admin list endpoints.
 *
 *   - Short server-owned request ids for error responses/log correlation.
 *   - Allow-listed, length-capped query snapshots so search terms (which may
 *     contain customer PII) are never written to logs.
 *   - Structured error logging without leaking stack/SQL to the client.
 *   - JSON-safe value conversion for BigInt / Prisma.Decimal / Date / Json.
 */

const crypto = require('crypto');

/** Generate a short, unpredictable, server-owned request id. */
function newRequestId() {
  return `req_${crypto.randomBytes(4).toString('hex')}`;
}

/** Extract the pathname (never the query string) from an Express request. */
function requestPath(req) {
  const raw = req && (req.originalUrl || req.url || req.path);
  if (typeof raw !== 'string') return '';
  const queryIndex = raw.indexOf('?');
  return queryIndex === -1 ? raw : raw.slice(0, queryIndex);
}

/** Conservative allow-list for generic error-handler query snapshots. */
const DEFAULT_SAFE_QUERY_KEYS = [
  'page', 'page_size', 'limit', 'status', 'filter', 'quote_status',
  'price_status', 'sort', 'sort_by', 'sort_order', 'pickup_date',
  'pickup_date_from', 'pickup_date_to', 'date_from', 'date_to',
  'price_min', 'price_max', 'stage', 'assignment', 'archived', 'cardFilter',
];

/**
 * Build the canonical structured server-error log payload.
 * Never includes raw query strings, SQL result rows, headers or credentials.
 *
 * @param {Object} ctx
 * @param {string|null} ctx.requestId
 * @param {string} [ctx.method]
 * @param {string} [ctx.path]
 * @param {Record<string, any>} [ctx.sanitizedQuery]
 * @param {*} ctx.err
 * @returns {Object}
 */
function buildServerErrorLogPayload({ requestId, method = 'GET', path = '', sanitizedQuery = {}, err }) {
  const error = err && typeof err === 'object' ? err : null;
  let errMeta = null;
  if (error && error.meta !== undefined && error.meta !== null) {
    try {
      errMeta = toJsonSafe(error.meta);
    } catch (e) {
      errMeta = null;
    }
  }
  return {
    requestId: requestId || null,
    method: String(method || 'GET').toUpperCase(),
    path: typeof path === 'string' ? path : '',
    sanitizedQuery: sanitizedQuery && typeof sanitizedQuery === 'object' ? sanitizedQuery : {},
    errName: error && error.name ? String(error.name) : null,
    errCode: error && error.code !== undefined ? error.code : null,
    errMeta,
    errMessage:
      error && error.message !== undefined && error.message !== null
        ? String(error.message)
        : String(err),
    errStack: error && error.stack ? String(error.stack) : null,
  };
}

/**
 * Attach a server-owned request id to an arbitrary thrown value.
 * Normal Error objects keep their identity/stack; frozen objects and thrown
 * primitives are wrapped so the request id survives to the error handler.
 *
 * @param {*} err
 * @param {string} requestId
 * @returns {Error & { requestId: string }}
 */
function attachRequestId(err, requestId) {
  if (err && typeof err === 'object') {
    try {
      err.requestId = requestId;
      // Sloppy-mode assignment to a frozen/sealed object fails silently.
      if (err.requestId === requestId) return err;
    } catch (e) {
      // Frozen / non-extensible error object — fall through to a wrapper.
    }
  }
  const wrapped = new Error(
    err && typeof err === 'object' && typeof err.message === 'string'
      ? err.message
      : typeof err === 'string' && err
        ? err
        : 'Request failed'
  );
  if (err && typeof err === 'object') {
    if (typeof err.name === 'string') wrapped.name = err.name;
    if (err.code !== undefined) wrapped.code = err.code;
  }
  wrapped.requestId = requestId;
  return wrapped;
}

/**
 * Build a log-safe snapshot of an Express `req.query` object.
 * Only allow-listed keys are kept, values are truncated, and free-text
 * search parameters are explicitly marked `[redacted]`.
 *
 * @param {Record<string, any>} query
 * @param {string[]} allowKeys
 * @returns {Record<string, any>}
 */
function safeQueryForLog(query, allowKeys = []) {
  const src = query && typeof query === 'object' ? query : {};
  const out = {};
  const REDACTED_KEYS = new Set(['search', 'q']);

  for (const key of allowKeys) {
    if (!Object.prototype.hasOwnProperty.call(src, key)) continue;
    const value = src[key];
    if (value === undefined || value === null || value === '') continue;

    // Free-text search terms can contain customer names / phone numbers.
    if (REDACTED_KEYS.has(key)) {
      out[key] = '[redacted]';
    } else if (typeof value === 'string') {
      out[key] = value.length > 120 ? `${value.slice(0, 120)}…` : value;
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      out[key] = value;
    } else if (Array.isArray(value)) {
      out[key] = `[array:${value.length}]`;
    } else {
      out[key] = '[object]';
    }
  }

  // Always record that a free-text search was supplied, never its value.
  for (const key of REDACTED_KEYS) {
    if (
      Object.prototype.hasOwnProperty.call(src, key) &&
      typeof src[key] === 'string' &&
      src[key] !== ''
    ) {
      out[key] = '[redacted]';
    }
  }

  return out;
}

/**
 * Log structured details for a failed admin list request. Never pass the raw
 * query or error object straight to the logger.
 *
 * @param {{ error: Function }} logger - pino-style logger
 * @param {Object} ctx
 * @param {string} ctx.requestId
 * @param {string} [ctx.route]
 * @param {string} [ctx.path]
 * @param {string} [ctx.method]
 * @param {Record<string, any>} ctx.query
 * @param {string[]} ctx.allowKeys
 * @param {Error & { code?: string, name?: string, meta?: any }} ctx.err
 * @param {string} [ctx.tag]
 */
function logEndpointError(
  logger,
  { requestId, route, path, method = 'GET', query, allowKeys, err, tag }
) {
  const errorCode = err && err.code !== undefined ? err.code : null;
  const errorName = err && err.name ? err.name : null;
  const errorMessage = err && err.message ? err.message : String(err);
  const stack = err && err.stack ? err.stack : null;
  const safeQuery = safeQueryForLog(query, allowKeys);
  let resolvedPath = typeof path === 'string' ? path : '';
  if (!resolvedPath && typeof route === 'string') {
    resolvedPath = route.replace(/^[A-Z]+\s+/, '');
  }
  const payload = buildServerErrorLogPayload({
    requestId,
    method,
    path: resolvedPath,
    sanitizedQuery: safeQuery,
    err,
  });

  logger.error(
    {
      ...payload,
      // Backward-compatible aliases / nested object for existing log queries.
      route: route || `${payload.method} ${resolvedPath}`.trim(),
      params: safeQuery,
      errorCode,
      errorName,
      errorMessage,
      stack,
      err: {
        code: errorCode,
        name: errorName,
        meta: payload.errMeta,
        message: errorMessage,
        stack,
      },
    },
    tag || 'admin.list.endpoint.error'
  );
}

/**
 * Recursively convert a value into a JSON-safe plain value.
 * Preserves shapes (field names unchanged) while handling:
 *   - BigInt            -> number when safe, otherwise decimal string
 *   - Prisma.Decimal    -> string via its toJSON (default Prisma behaviour)
 *   - Date              -> ISO-8601 string
 *   - NaN / Infinity    -> null
 *   - undefined fields  -> omitted (arrays: null), matching JSON.stringify
 *   - circular objects  -> null (never throw)
 *
 * @param {*} value
 * @returns {*}
 */
function toJsonSafe(value) {
  return convert(value, new WeakSet(), 0);
}

function convert(value, seen, depth) {
  if (value === null || value === undefined) return value === undefined ? undefined : null;

  const t = typeof value;
  if (t === 'string' || t === 'boolean') return value;
  if (t === 'number') return Number.isFinite(value) ? value : null;
  if (t === 'bigint') {
    return value <= BigInt(Number.MAX_SAFE_INTEGER) && value >= BigInt(Number.MIN_SAFE_INTEGER)
      ? Number(value)
      : value.toString();
  }
  if (t === 'function' || t === 'symbol') return undefined;

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }

  if (depth > 25) return null;

  if (seen.has(value)) return null;
  seen.add(value);

  try {
    if (Array.isArray(value)) {
      return value.map((item) => {
        const converted = convert(item, seen, depth + 1);
        return converted === undefined ? null : converted;
      });
    }

    // Buffer / typed arrays are not part of these APIs — stringify safely.
    if (ArrayBuffer.isView(value)) {
      return Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('base64');
    }

    // Prisma.Decimal (decimal.js) exposes toJSON() returning its canonical
    // decimal string. Do not rely on constructor.name (minified in the
    // generated client) — honour any custom toJSON like JSON.stringify does.
    if (typeof value.toJSON === 'function' && value.toJSON !== Object.prototype.toJSON) {
      let json;
      try {
        json = value.toJSON();
      } catch (e) {
        return null;
      }
      if (json === value) return null;
      return convert(json, seen, depth + 1);
    }

    const out = {};
    for (const key of Object.keys(value)) {
      const converted = convert(value[key], seen, depth + 1);
      if (converted !== undefined) out[key] = converted;
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

module.exports = {
  newRequestId,
  requestPath,
  DEFAULT_SAFE_QUERY_KEYS,
  buildServerErrorLogPayload,
  attachRequestId,
  safeQueryForLog,
  logEndpointError,
  toJsonSafe,
};
