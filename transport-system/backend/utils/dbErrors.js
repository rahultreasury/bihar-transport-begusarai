/**
 * Database connection-error classification shared by the centralized error
 * handler and list controllers (so an outage still returns 503, not 500).
 */

// Prisma / PostgreSQL connection-error codes that indicate the database is
// temporarily unreachable. These MUST be treated as infrastructure failures
// (503 Service Unavailable), never as invalid credentials (401) or generic
// server errors (500).
const DB_CONNECTION_ERROR_CODES = new Set([
  'P1001', // Can't reach database server
  'P1002', // Database connection timed out
  'P1003', // Database connection was closed
  'P1008', // Operations timed out
  'P1010', // Can't reach database server (connection limit)
  'P1011', // Connection acquisition timed out
  'P1012', // Connection pool timeout
  'P1013', // Connection closed
  'P2024', // Timed out fetching a connection from the pool (Neon wakeup/load)
  'P2034', // Too many database connections
]);

function isDatabaseConnectionError(err) {
  if (!err) return false;
  if (err.code && DB_CONNECTION_ERROR_CODES.has(String(err.code))) return true;
  if (err.name === 'PrismaClientInitializationError') return true;
  if (typeof err.message === 'string' && err.message.includes("Can't reach database server")) return true;
  return false;
}

module.exports = {
  DB_CONNECTION_ERROR_CODES,
  isDatabaseConnectionError,
};
