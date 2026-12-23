/**
 * Database connectivity-error classification shared by the auth middleware,
 * list controllers and the centralized error handler.
 *
 * ONLY genuinely transient connection / pool failures are retryable and mapped
 * to 503 "temporarily unavailable". Permanent failures (missing column/table,
 * prepared-statement conflicts, invalid URL/credentials, schema errors) must
 * surface as 500 with their real code logged — never be masked as an outage.
 */

// Prisma error codes that represent a temporary connection/pool problem.
const TRANSIENT_DB_ERROR_CODES = new Set([
  'P1001', // Can't reach database server
  'P1002', // Database server was reached but timed out
  'P1008', // Operations timed out
  'P1017', // Server has closed the connection
  'P2024', // Timed out fetching a new connection from the connection pool
  // Lower-level socket / network errors surfaced by the driver.
  'ECONNRESET',
  'ECONNREFUSED',
  'EPIPE',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EAI_AGAIN',
  // PostgreSQL SQLSTATEs for connection loss / server shutdown / startup.
  '08000',
  '08003',
  '08006',
  '08P01',
  '57P01',
  '57P03',
]);

// Kept as an alias for older imports; only transient errors belong here.
const DB_CONNECTION_ERROR_CODES = TRANSIENT_DB_ERROR_CODES;

const PERMANENT_DB_CODE_PATTERN = /^P\d{4}$/;

const PERMANENT_DB_MESSAGE_PATTERNS = [
  /authentication failed/i,
  /password authentication failed/i,
  /access denied/i,
  /permission denied/i,
  /does not exist/i,
  /invalid\s+(?:database|connection|prisma)\s+(?:string|url|url format)/i,
  /schema validation/i,
  /prepared statement .* already exists/i,
  /invalid sql statement name/i,
  /\b(?:P1000|P1003|P1004|P1009|P1010|P1011|P1012|P1013|P2010|P2021|P2022)\b/,
];

const TRANSIENT_DB_MESSAGE_PATTERNS = [
  /can't reach database server/i,
  /can't reach the database server/i,
  /database server was reached but timed out/i,
  /timed out fetching a new connection/i,
  /timed out fetching a connection from the connection pool/i,
  /server has closed the connection/i,
  /connection (?:closed|reset|refused|terminated) unexpectedly/i,
  /connection terminated/i,
  /socket hang up/i,
  /read\s+ECONNRESET/i,
  /operations timed out/i,
  /\b(?:ECONNRESET|ECONNREFUSED|EPIPE|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|EAI_AGAIN)\b/,
];

function isTransientDbError(err) {
  if (!err) return false;
  const name = typeof err.name === 'string' ? err.name : '';
  const primaryCode = err.code === undefined || err.code === null ? '' : String(err.code).trim();
  const initCode =
    err.errorCode === undefined || err.errorCode === null ? '' : String(err.errorCode).trim();
  const code = primaryCode || initCode;

  if (code && TRANSIENT_DB_ERROR_CODES.has(code)) return true;

  // Known Prisma request errors with a non-transient Pxxxx code are permanent.
  if (PERMANENT_DB_CODE_PATTERN.test(code)) return false;

  const message = typeof err.message === 'string' ? err.message : '';
  if (PERMANENT_DB_MESSAGE_PATTERNS.some((re) => re.test(message))) return false;

  if (name === 'PrismaClientInitializationError') {
    // Only connectivity/timeout initialization failures are retryable; an
    // invalid URL, failed auth or schema mismatch must never be retried/masked.
    return TRANSIENT_DB_MESSAGE_PATTERNS.some((re) => re.test(message));
  }

  // A non-transient explicit code (e.g. 42P05, 26000, 23505) is not a
  // connectivity failure even if its message mentions a connection.
  if (code && !TRANSIENT_DB_ERROR_CODES.has(code)) {
    if (/^[A-Z0-9_]+$/i.test(code) || /^\d{5}$/.test(code)) return false;
  }

  return TRANSIENT_DB_MESSAGE_PATTERNS.some((re) => re.test(message));
}

/** Backward-compatible name used by controllers/errorHandler. */
const isDatabaseConnectionError = isTransientDbError;

/**
 * Strip connection strings, credentials and DB hostnames from an error message
 * so it can be logged in one concise, secret-free line.
 */
function sanitizeDbErrorMessage(message) {
  return String(message || '')
    .replace(/postgres(?:ql)?:\/\/[^\s"'<>]+/gi, '[REDACTED_URL]')
    .replace(/\b(password|passwd|pwd)=[^&\s]+/gi, '$1=[REDACTED]')
    .replace(/\/\/[^/\s:@]+:[^/\s@]+@/g, '//[REDACTED]@')
    .replace(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.aws\.neon\.tech(?::\d+)?/gi, '[REDACTED_HOST]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

function getDbErrorCode(err) {
  if (!err) return 'none';
  const code = err.code ?? err.errorCode;
  if (code !== undefined && code !== null && String(code).trim() !== '') return String(code).trim();
  return 'none';
}

function sanitizeDbErrorSummary(err) {
  return {
    name: (err && err.name ? String(err.name) : 'Error'),
    code: getDbErrorCode(err),
    message: sanitizeDbErrorMessage(err && err.message),
  };
}

module.exports = {
  TRANSIENT_DB_ERROR_CODES,
  DB_CONNECTION_ERROR_CODES,
  isTransientDbError,
  isDatabaseConnectionError,
  getDbErrorCode,
  sanitizeDbErrorMessage,
  sanitizeDbErrorSummary,
};
