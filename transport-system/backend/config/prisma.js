/**
 * Shared Prisma Client
 *
 * Singleton Prisma instance for the entire backend. Every route, controller
 * and service imports this module so the process keeps one connection pool
 * (connection_limit 20, pool_timeout 10s, idle_timeout 30s — Neon/serverless
 * friendly; all waits fit inside the 25s client request timeout).
 *
 * Usage:
 *   const { prisma } = require('../config/prisma');
 *   const users = await prisma.user.findMany();
 */

const { PrismaClient } = require('@prisma/client');

const globalForPrisma = globalThis;

/**
 * Normalize hostname for comparison: lowercase, remove trailing dot.
 * @param {string} hostname
 * @returns {string}
 */
function normalizeHostname(hostname) {
  return hostname.toLowerCase().replace(/\.$/, '');
}

/**
 * Validate that DATABASE_URL matches an explicitly approved hostname.
 * Hostnames must be provided via environment variables — no pattern matching.
 * @throws {Error} If environment/database mismatch detected
 */
function validateDatabaseEnvironment() {
  const databaseUrl = process.env.DATABASE_URL;
  const expectedBranch = process.env.EXPECTED_DB_BRANCH;
  const nodeEnv = process.env.NODE_ENV || 'development';

  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not set. Configure the correct Neon branch for this environment.');
  }

  if (!expectedBranch) {
    throw new Error('EXPECTED_DB_BRANCH is not set. Must be "development" or "production".');
  }

  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL is not a valid PostgreSQL connection string.');
  }

  const hostname = normalizeHostname(parsed.hostname);

  // Exact approved hostnames from Neon Console — MUST be set via environment variables
  // Development (direct connection, no pooler)
  const devHostname = process.env.DEV_DB_HOSTNAME
    ? normalizeHostname(process.env.DEV_DB_HOSTNAME)
    : null;

  // Production pooled (application runtime)
  const prodPooledHostname = process.env.PROD_DB_POOLED_HOSTNAME
    ? normalizeHostname(process.env.PROD_DB_POOLED_HOSTNAME)
    : null;

  // Production direct (migrations)
  const prodDirectHostname = process.env.PROD_DB_DIRECT_HOSTNAME
    ? normalizeHostname(process.env.PROD_DB_DIRECT_HOSTNAME)
    : null;

  // Protected snapshot (always blocked)
  const forbiddenHostname = process.env.FORBIDDEN_DB_HOSTNAME
    ? normalizeHostname(process.env.FORBIDDEN_DB_HOSTNAME)
    : null;

  // Validate required hostnames are configured
  if (nodeEnv === 'production' || expectedBranch === 'production') {
    if (!prodPooledHostname) {
      throw new Error('PROD_DB_POOLED_HOSTNAME is not set. Production requires explicit approved pooled hostname.');
    }
    if (!prodDirectHostname) {
      throw new Error('PROD_DB_DIRECT_HOSTNAME is not set. Production requires explicit approved direct hostname.');
    }
  } else {
    if (!devHostname) {
      throw new Error('DEV_DB_HOSTNAME is not set. Development requires explicit approved direct hostname.');
    }
  }

  if (!forbiddenHostname) {
    console.warn('[prisma] WARNING: FORBIDDEN_DB_HOSTNAME not set. Protected snapshot blocking relies on manual configuration.');
  }

  const isPooled = hostname.includes('-pooler.');

  if (nodeEnv === 'production' || expectedBranch === 'production') {
    // Production must use pooled connection
    if (!isPooled) {
      throw new Error(
        `PRODUCTION ENVIRONMENT VIOLATION: DATABASE_URL uses direct connection (${hostname}). ` +
        `Production must use Neon pooled endpoint (-pooler.). ` +
        `Configure PROD_DB_POOLED_HOSTNAME and use pooled DATABASE_URL.`
      );
    }

    // Must match exactly the approved production pooled hostname
    if (hostname !== prodPooledHostname) {
      throw new Error(
        `PRODUCTION ENVIRONMENT VIOLATION: DATABASE_URL hostname "${hostname}" does not match approved production pooled hostname "${prodPooledHostname}". ` +
        `Verify PROD_DB_POOLED_HOSTNAME in environment and DATABASE_URL in Neon Console.`
      );
    }

    // Ensure it's not the forbidden snapshot
    if (forbiddenHostname && hostname === forbiddenHostname) {
      throw new Error(
        `FORBIDDEN: DATABASE_URL points to protected snapshot (${forbiddenHostname}). ` +
        `This branch must never be used for active connections.`
      );
    }
  } else {
    // Development: must match exactly the approved development hostname
    if (hostname !== devHostname) {
      throw new Error(
        `DEVELOPMENT ENVIRONMENT VIOLATION: DATABASE_URL hostname "${hostname}" does not match approved development hostname "${devHostname}". ` +
        `Verify DEV_DB_HOSTNAME in environment and DATABASE_URL in Neon Console.`
      );
    }

    // Ensure it's not the forbidden snapshot
    if (forbiddenHostname && hostname === forbiddenHostname) {
      throw new Error(
        `FORBIDDEN: DATABASE_URL points to protected snapshot (${forbiddenHostname}). ` +
        `This branch must never be used for active connections.`
      );
    }

    // Ensure it's not a production hostname
    if (prodPooledHostname && hostname === prodPooledHostname) {
      throw new Error(
        `DEVELOPMENT ENVIRONMENT VIOLATION: DATABASE_URL matches production pooled hostname. ` +
        `Development must use development branch only.`
      );
    }
    if (prodDirectHostname && hostname === prodDirectHostname) {
      throw new Error(
        `DEVELOPMENT ENVIRONMENT VIOLATION: DATABASE_URL matches production direct hostname. ` +
        `Development must use development branch only.`
      );
    }
  }

  console.log(`[prisma] Environment validation passed: ${nodeEnv} → ${expectedBranch} (${hostname})`);
}

// Run validation at module load time — but skip in test mode where
// mock repositories are injected and no real DB connection should happen.
if (process.env.NODE_ENV !== 'test') {
  validateDatabaseEnvironment();
}

// HARD SAFETY GUARD: in test mode, never construct a real PrismaClient.
// Return a Proxy stub that throws on any actual DB operation unless a test
// has installed a mock. Tests stub by assigning `prisma.booking = stub` (or
// mutating delegate methods), so the Proxy's `set` trap stores those onto
// the target and `get` returns them first. If a code path reaches the real
// delegate without a mock installed, it throws instead of touching Neon.
let prisma;
if (process.env.NODE_ENV === 'test') {
  delete process.env.DATABASE_URL;
  delete process.env.DIRECT_DATABASE_URL;
  delete process.env.EXPECTED_DB_BRANCH;

  const store = {};
  const blocked = new Proxy(store, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === '$connect' || prop === '$disconnect') {
        return async () => { throw new Error('[SAFETY GUARD] Real DB blocked in test mode.'); };
      }
      if (prop === '$on' || prop === '$extends') return () => {};
      if (prop === '$transaction') {
        return async () => { throw new Error('[SAFETY GUARD] Real DB transactions blocked in test mode.'); };
      }
      if (typeof prop === 'string' && prop.startsWith('$')) {
        return async () => { throw new Error(`[SAFETY GUARD] Real DB operation '${prop}' blocked in test mode.`); };
      }
      // Model delegates (prisma.vehicle, prisma.driver, ...) — return a
      // per-model proxy so property access doesn't crash, but any call throws.
      return new Proxy({}, {
        get(_t, method) {
          return async () => {
            throw new Error(
              `[SAFETY GUARD] Real PrismaClient blocked in test mode. ` +
              `Mock repositories in memory only. Attempted: ${String(prop)}.${String(method)}`
            );
          };
        },
      });
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  });
  prisma = blocked;
} else {
  // Prevent multiple instances during hot-reload in development
  prisma = globalForPrisma.prisma || new PrismaClient({
    log: process.env.NODE_ENV === 'development'
      ? ['query', 'warn', 'error']
      : ['warn', 'error'],
      // Connection pool configuration:
    // - connection_limit/max: up to 20 concurrent connections
    // - pool_timeout: wait up to 10s for a connection from the pool (fails before the 25s client timeout)
    // - idle_timeout: close idle connections after 30s (neon/serverless-friendly)
    // - connect_timeout: wait up to 15s for an initial connection (Neon cold-start friendly, still under the client timeout)
    // - pgbouncer=true on a Neon `-pooler.` host: required under PgBouncer
    //   transaction pooling (Prisma cannot rely on connection-scoped prepared
    //   statements there). Trade-off: Prisma wraps each query in
    //   BEGIN/DEALLOCATE ALL/SELECT/COMMIT, so per-query round trips increase;
    //   keep the pool/connect waits and the client timeout above that cost.
    datasources: {
      db: {
        url: process.env.DATABASE_URL
          ? (() => {
              try {
                const u = new URL(process.env.DATABASE_URL);
                if (u.hostname.includes('-pooler.') && !u.searchParams.has('pgbouncer')) {
                  u.searchParams.set('pgbouncer', 'true');
                }
                if (!u.searchParams.has('connection_limit')) u.searchParams.set('connection_limit', '20');
                if (!u.searchParams.has('pool_timeout')) u.searchParams.set('pool_timeout', '10');
                if (!u.searchParams.has('idle_timeout')) u.searchParams.set('idle_timeout', '30');
                if (!u.searchParams.has('connect_timeout')) u.searchParams.set('connect_timeout', '15');
                return u.toString();
              } catch {
                return process.env.DATABASE_URL;
              }
            })()
      : undefined,
      },
    },
  });
  }

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

// Handle Prisma connection errors gracefully
prisma.$on('error', (e) => {
  console.error('[prisma] Client error:', e.message);
});

/**
 * Test PostgreSQL connectivity via Prisma with retry logic for Neon cold-start.
 * @returns {Promise<{success: boolean, message: string, data?: object}>}
 */
async function testPrismaConnection(maxRetries = 3, retryDelayMs = 5000) {
  let lastError;
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      // Execute a simple query to verify connection
      const result = await prisma.$queryRaw`SELECT 1 as connected`;
      const connected = result[0]?.connected === 1 || result[0]?.connected === '1' || result[0]?.connected === true;

      // Get PostgreSQL version and the actual database name (never hardcode —
      // the same code runs against local, staging and Neon production).
      const versionResult = await prisma.$queryRaw`SELECT version() AS version, current_database() AS database`;
      const version = versionResult[0]?.version || 'unknown';
      const databaseName = versionResult[0]?.database || 'unknown';

      // Get table counts (batch in single query to avoid pool exhaustion)
      let counts = {};
      try {
        const tableCounts = await prisma.$queryRawUnsafe(`
          SELECT tablename as table_name,
                 (SELECT COUNT(*)::int FROM information_schema.tables WHERE table_schema='public') as total_tables
          FROM pg_catalog.pg_tables
          WHERE schemaname='public'
          ORDER BY tablename
        `);
        counts = { totalTables: tableCounts.length };
      } catch {
        counts = { totalTables: 'unknown' };
      }

      return {
        success: true,
        message: '✅ Prisma client connected to PostgreSQL successfully',
        data: {
          database: databaseName,
          version,
          tables: counts,
        },
      };
    } catch (error) {
      lastError = error;
      const isConnectionError = error.name === 'PrismaClientInitializationError' || 
                               error.code && ['P1001', 'P1002', 'P1003', 'P1008', 'P1010', 'P1011', 'P1012', 'P1013', 'P2034'].includes(error.code);
      
      if (isConnectionError && attempt < maxRetries) {
        console.log(`[prisma] Connection attempt ${attempt} failed, retrying in ${retryDelayMs}ms...`);
        await new Promise(resolve => setTimeout(resolve, retryDelayMs));
        continue;
      }
      
      return {
        success: false,
        message: `❌ Prisma client connection failed: ${error.message}`,
        data: null,
      };
    }
  }
  
  return {
    success: false,
    message: `❌ Prisma client connection failed after ${maxRetries} attempts: ${lastError.message}`,
    data: null,
  };
}

module.exports = {
  prisma,
  testPrismaConnection,
};

