const jwt = require('jsonwebtoken');
const { prisma } = require('../config/prisma');
const {
  isTransientDbError,
  getDbErrorCode,
  sanitizeDbErrorSummary,
} = require('../utils/dbErrors');

// Backward-compatible export used by routes/controllers. Only genuinely
// transient connection/pool errors return true; permanent DB errors stay 500.
const isDatabaseConnectionError = isTransientDbError;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Monotonic millisecond clock for dev-only `[PERF]` request timings. */
const hrNow = () => Number(process.hrtime.bigint()) / 1e6;

/** Record + log authentication DB latency in development only (never logs query strings/tokens). */
function recordAuthPerf(req, startedAt, dbStartedAt, kind, extra = '') {
  if (process.env.NODE_ENV !== 'production') {
    const now = hrNow();
    const dbMs = Math.max(0, now - dbStartedAt);
    const totalMs = Math.max(0, now - startedAt);
    req._perf = { start: startedAt, authMs: totalMs, authDbMs: dbMs, authKind: kind };
    const route = `${req.method} ${String(req.originalUrl || req.url || '').split('?')[0]}`;
    console.log(
      `[PERF] auth(${kind}) ${route} db=${dbMs.toFixed(1)}ms total=${totalMs.toFixed(1)}ms${extra}`
    );
  }
}

// ── Admin auth lookup: short-TTL cache + singleflight ──────────────────────
// Page loads fire /auth/admin/me, /admin/enquiries and /stats together. Each
// used to do its own prisma.admin.findUnique on remote Neon. This cache holds
// only minimal identity fields (never passwords/hashes) for a short TTL, and
// coalesces concurrent lookups for the same admin_id into ONE DB query.
// Failed lookups / errors are NEVER cached.
const ADMIN_AUTH_SELECT = Object.freeze({
  admin_id: true,
  full_name: true,
  email: true,
  role: true,
});
const DEFAULT_ADMIN_AUTH_CACHE_TTL_MS = 30000;
const MAX_ADMIN_AUTH_CACHE_TTL_MS = 60000;

function resolveAdminAuthCacheTtlMs() {
  const raw = process.env.AUTH_ADMIN_CACHE_TTL_MS;
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return DEFAULT_ADMIN_AUTH_CACHE_TTL_MS;
  }
  const parsed = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(parsed) || parsed < 0) return DEFAULT_ADMIN_AUTH_CACHE_TTL_MS;
  return Math.min(parsed, MAX_ADMIN_AUTH_CACHE_TTL_MS);
}

const adminAuthCacheTtlMs = resolveAdminAuthCacheTtlMs();
const adminAuthCache = new Map();
const adminAuthInFlight = new Map();
let adminAuthCacheGeneration = 0;

function readCachedAdmin(adminId) {
  if (adminAuthCacheTtlMs <= 0) return null;
  const key = String(adminId);
  const entry = adminAuthCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    adminAuthCache.delete(key);
    return null;
  }
  return { ...entry.admin };
}

function writeCachedAdmin(admin) {
  if (adminAuthCacheTtlMs <= 0 || !admin || admin.admin_id === undefined || admin.admin_id === null) {
    return;
  }
  adminAuthCache.set(String(admin.admin_id), {
    admin: {
      admin_id: admin.admin_id,
      full_name: admin.full_name,
      email: admin.email,
      role: admin.role,
    },
    expiresAt: Date.now() + adminAuthCacheTtlMs,
  });
}

/**
 * Invalidate cached admin auth identity. Call from any in-process admin
 * update/deactivate/delete/role/password/logout path. With no argument it
 * clears all entries. In-flight lookups started before invalidation will not
 * repopulate the cache.
 */
function invalidateAdminAuthCache(adminId) {
  adminAuthCacheGeneration += 1;
  if (adminId === undefined || adminId === null) {
    adminAuthCache.clear();
  } else {
    adminAuthCache.delete(String(adminId));
  }
}

/** Seed the cache from a freshly verified admin (e.g. admin-login success). */
function primeAdminAuthCache(admin) {
  writeCachedAdmin(admin);
}

function loadAdminForAuth(adminId) {
  const cached = readCachedAdmin(adminId);
  if (cached) return Promise.resolve({ admin: cached, cacheHit: true });

  const key = String(adminId);
  const existing = adminAuthInFlight.get(key);
  if (existing) return existing;

  const generation = adminAuthCacheGeneration;
  const request = withDbRetry(() =>
    prisma.admin.findUnique({
      where: { admin_id: adminId },
      select: ADMIN_AUTH_SELECT,
    })
  )
    .then((admin) => {
      if (admin && generation === adminAuthCacheGeneration) writeCachedAdmin(admin);
      return { admin, cacheHit: false };
    })
    .finally(() => {
      if (adminAuthInFlight.get(key) === request) adminAuthInFlight.delete(key);
    });

  adminAuthInFlight.set(key, request);
  return request;
}

// ── Retry policy for transient auth DB failures ────────────────────────────
// Bounded exponential-ish backoff: 500ms → 1500ms → 3000ms (capped). The
// elapsed budget keeps a slow pool timeout from turning into a >25s client hang.
const DEFAULT_DB_RETRY_ATTEMPTS = 4;
const DEFAULT_DB_RETRY_BASE_DELAY_MS = 500;
const MAX_DB_RETRY_DELAY_MS = 3000;
const DEFAULT_DB_RETRY_MAX_ELAPSED_MS = 12000;

/**
 * Retry a read-only auth lookup only when Neon is waking up, a pooled
 * connection was dropped (P1017) or the pool is briefly saturated. Permanent
 * errors (P2022 missing column, 42P05, auth/schema failures) are thrown
 * immediately with their real code intact.
 */
async function withDbRetry(
  operation,
  {
    attempts = DEFAULT_DB_RETRY_ATTEMPTS,
    baseDelayMs = DEFAULT_DB_RETRY_BASE_DELAY_MS,
    maxDelayMs = MAX_DB_RETRY_DELAY_MS,
    maxElapsedMs = DEFAULT_DB_RETRY_MAX_ELAPSED_MS,
  } = {}
) {
  let lastError;
  const startedAt = Date.now();
  const safeAttempts = Number.isInteger(attempts) && attempts > 0 ? attempts : 1;
  const base = Math.max(0, Number(baseDelayMs) || 0);
  const cap = Math.max(0, Number(maxDelayMs) || 0);

  for (let attempt = 1; attempt <= safeAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (!isTransientDbError(error) || attempt >= safeAttempts) {
        try {
          error.authAttempts = attempt;
        } catch {
          /* frozen error object — attempt metadata is best-effort */
        }
        throw error;
      }

      const delay = Math.min(base * 3 ** (attempt - 1), cap);
      const elapsedMs = Date.now() - startedAt;
      if (Number.isFinite(maxElapsedMs) && maxElapsedMs > 0 && elapsedMs + delay >= maxElapsedMs) {
        try {
          error.authAttempts = attempt;
        } catch {
          /* ignore */
        }
        console.warn(
          `[AUTH] Transient DB error code=${getDbErrorCode(error)} name=${error.name || 'Error'} attempts=${attempt} elapsedMs=${elapsedMs} — retry budget exhausted`
        );
        throw error;
      }

      const code = getDbErrorCode(error);
      const p1017Note =
        code === 'P1017'
          ? ' (closed pooled connection; Prisma will reconnect on the next attempt)'
          : '';
      console.warn(
        `[AUTH] Transient DB error code=${code} name=${error.name || 'Error'}; retry ${attempt + 1}/${safeAttempts} in ${delay}ms${p1017Note}`
      );
      await sleep(delay);
    }
  }

  try {
    lastError.authAttempts = safeAttempts;
  } catch {
    /* ignore */
  }
  throw lastError;
}

// Protect routes - verify JWT token (for users and drivers)
const protect = async (req, res, next) => {
  let token;
  const perfStart = hrNow();
  let perfDbStart = null;

  console.log('[AUTH] protect middleware entered');

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      token = req.headers.authorization.split(' ')[1];

      console.log('[AUTH] Token extracted, verifying...');
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      console.log('[AUTH] Token decoded, type:', decoded.type, 'id:', decoded.id);

      // Check if it's an admin token (has type: 'admin') or user token
      if (decoded.type === 'admin') {
        console.log('[AUTH] Looking up admin by id:', decoded.id);
        // Get admin from token via Prisma
        const dbStart = hrNow();
        perfDbStart = dbStart;
        const { admin, cacheHit } = await loadAdminForAuth(decoded.id);
        recordAuthPerf(req, perfStart, dbStart, 'admin', cacheHit ? ' cache=hit' : ' cache=miss');

        if (!admin) {
          console.log('[AUTH] Admin not found for id:', decoded.id);
          return res.status(401).json({
            success: false,
            message: 'Admin not found',
          });
        }

        console.log('[AUTH] Admin found:', admin.full_name, 'role:', admin.role);
        req.user = {
          kind: 'admin',
          user_id: admin.admin_id,
          first_name: admin.full_name,
          email: admin.email,
          role: admin.role,
        };
        console.log('[AUTH] Calling next() for admin');
        next();
        return;
      } else {
        console.log('[AUTH] Looking up user by id:', decoded.id);
        // Get user from token via Prisma
        const dbStart = hrNow();
        perfDbStart = dbStart;
        const user = await withDbRetry(() =>
          prisma.user.findUnique({
            where: { user_id: decoded.id },
            select: {
              user_id: true,
              first_name: true,
              last_name: true,
              email: true,
              phone: true,
              role: true,
            },
          })
        );
        recordAuthPerf(req, perfStart, dbStart, 'user');

        if (!user) {
          console.log('[AUTH] User not found for id:', decoded.id);
          return res.status(401).json({
            success: false,
            message: 'User not found',
          });
        }

        console.log('[AUTH] User found:', user.first_name, 'role:', user.role);
        req.user = {
          kind: 'user',
          user_id: user.user_id,
          first_name: user.first_name,
          last_name: user.last_name,
          email: user.email,
          phone: user.phone,
          role: user.role,
        };
        console.log('[AUTH] Calling next() for user');
        next();
        return;
      }
    } catch (error) {
      const route = `${req.method} ${String(req.originalUrl || req.url || '').split('?')[0]}`;
      const elapsedMs = Math.max(0, hrNow() - perfStart);
      const attempts =
        error && Number.isInteger(error.authAttempts) && error.authAttempts > 0
          ? error.authAttempts
          : 1;
      const safeError = sanitizeDbErrorSummary(error);
      const transient = isTransientDbError(error);

      // One concise, secret-free line for every auth failure. Transient DB
      // failures include the real Prisma/DB code and attempts so a 503 is
      // always diagnosable; permanent failures are never masked as 503.
      console.error(
        `[AUTH] ${transient ? '503 auth unavailable' : 'auth failed'} route="${route}" name=${safeError.name} code=${safeError.code} attempts=${attempts} elapsedMs=${elapsedMs.toFixed(0)} detail="${safeError.message}"`
      );

      if (process.env.NODE_ENV !== 'production') {
        const dbMs = perfDbStart == null ? null : Math.max(0, hrNow() - perfDbStart);
        console.log(
          `[PERF] auth(error) ${route} db=${dbMs == null ? 'n/a' : `${dbMs.toFixed(1)}ms`} total=${elapsedMs.toFixed(1)}ms code=${safeError.code} attempts=${attempts}`
        );
      }

      // Database connection failures are infrastructure issues, not auth failures.
      // Never treat a temporarily unreachable database as proof of invalid credentials.
      if (transient) {
        return res.status(503).json({
          success: false,
          message: 'Authentication service temporarily unavailable. Please try again shortly.',
          errorCode: 'SERVICE_UNAVAILABLE',
        });
      }

      // JWT verification failures (expired, malformed, wrong secret, etc.) are
      // genuine authentication failures.
      if (
        error.name === 'JsonWebTokenError' ||
        error.name === 'TokenExpiredError' ||
        error.name === 'NotBeforeError'
      ) {
        return res.status(401).json({
          success: false,
          message: 'Not authorized, token failed',
        });
      }

      // Unexpected/permanent internal error (P2022, 42P05, schema/auth config)
      // — do not leak details, do not treat as 401, do not mask as a 503 outage.
      return res.status(500).json({
        success: false,
        message: 'Internal server error',
      });
    }
  }

  if (!token) {
    console.log('[AUTH] No token provided');
    return res.status(401).json({
      success: false,
      message: 'Not authorized, no token',
    });
  }
};

// Admin middleware
const adminOnly = (req, res, next) => {
  if (req.user && (req.user.role === 'admin' || req.user.role === 'super_admin' || req.user.role === 'operator')) {
    next();
  } else {
    return res.status(403).json({
      success: false,
      message: 'Access denied. Admin only.',
    });
  }
};

// Generate JWT token (for users and drivers)
const generateToken = (id, type = 'user') => {
  return jwt.sign({ id, type }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE || '7d',
  });
};

module.exports = {
  protect,
  adminOnly,
  generateToken,
  isDatabaseConnectionError,
  withDbRetry,
  invalidateAdminAuthCache,
  primeAdminAuthCache,
};
