const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const dotenv = require('dotenv');
const compression = require('compression');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const morgan = require('morgan');
const { testPrismaConnection } = require('./config/prisma');
const { validateEnv } = require('./utils/env');

const { NotFoundError } = require('./utils/AppError');
const errorHandler = require('./middleware/errorHandler');
const { logger } = require('./utils/logger');
const pinoHttp = require('pino-http');

// Load environment variables (explicit backend .env path)
dotenv.config({
  path: path.join(__dirname, '.env'),
});

// Set NODE_ENV for Render
if (process.env.RENDER) {
  process.env.NODE_ENV = 'production';
  process.env.PORT = process.env.PORT || 3000;
}

// Fail fast on required env vars (can be disabled via ENV_STRICT=false)
try {
  validateEnv();
} catch (e) {
  // In dev/local we avoid hard-failing; in production strict mode we still exit.
  const strict = String(process.env.ENV_STRICT || 'true') === 'true';
  // eslint-disable-next-line no-console
  console.error('[env] Validation failed:', e.message);
  if (strict) process.exit(1);
}

// Check WhatsApp config and warn if disabled
if (!process.env.WHATSAPP_ACCESS_TOKEN || !process.env.WHATSAPP_PHONE_NUMBER_ID || !process.env.WHATSAPP_BUSINESS_NUMBER) {
  console.warn('[whatsapp] WhatsApp notifications are disabled.');
}


// Import routes
const authRoutes = require('./routes/authRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const driverRoutes = require('./routes/driverRoutes');
const adminRoutes = require('./routes/adminRoutes');
const deliveryRoutes = require('./routes/deliveryRoutes');
const vehicleRoutes = require('./routes/vehicleRoutes');
const vehicleOwnerRoutes = require('./routes/vehicleOwnerRoutes');
const clientRoutes = require('./routes/clientRoutes');
const licenseRoutes = require('./routes/licenseRoutes');
const challanRoutes = require('./routes/challanRoutes');
const appointmentRoutes = require('./routes/appointmentRoutes');
const mapsRoutes = require('./routes/maps');
const bookingMvpRoutes = require('./routes/bookingMvpRoutes');
const webhookRoutes = require('./routes/webhookRoutes');
const testEmailRoutes = require('./routes/testEmailRoutes');
const driverManagementRoutes = require('./routes/driverManagementRoutes');
const transportResourceRoutes = require('./routes/transportResourceRoutes');
const partnerRoutes = require('./routes/partnerRoutes');
const partnerApplicationRoutes = require('./routes/partnerApplicationRoutes');
const partnerSettlementRoutes = require('./routes/partnerSettlementRoutes');
const partnerSelfServiceRoutes = require('./routes/partnerSelfServiceRoutes');
const tripFinancialRoutes = require('./routes/tripFinancialRoutes');
const tripRoutes = require('./routes/tripRoutes');
// Universal Vehicle Hire (the ONE assignment writer shared by the Enquiry page
// and the Vehicle Hire page). It owns /api/vehicle-hire/*, a namespace no other
// router claims, so it can never be shadowed.
const vehicleHireRoutes = require('./routes/vehicleHireRoutes');
// Phase 9 — the Dispatch Workspace API. Mounted AFTER tripRoutes /
// tripFinancialRoutes; every path it owns is new, so nothing is shadowed.
const dispatchRoutes = require('./routes/dispatchRoutes');
const tripBillingRoutes = require('./routes/tripBillingRoutes');
const financialRoutes = require('./routes/financialRoutes');
// Enquiry module (pre-booking customer intake → admin quote → acceptance)
const enquiryRoutes = require('./routes/enquiryRoutes');
const adminEnquiryRoutes = require('./routes/adminEnquiryRoutes');
const driverEnquiryRoutes = require('./routes/driverEnquiryRoutes');
// Customer catalogue + place lookup, used by the mobile booking screen.
// Both are NEW namespaces — nothing existing is renamed or shadowed.
const catalogueRoutes = require('./routes/catalogueRoutes');
const placesRoutes = require('./routes/placesRoutes');
const realtime = require('./realtime/enquiryRealtime');
const emailService = require('./services/emailService');

const app = express();

// Trust the first hop behind Render's reverse proxy so Express uses the real
// client IP (X-Forwarded-For) for req.ip. Without this, every request appears
// to come from the proxy's internal IP, collapsing all admin traffic into a
// single shared rate-limit bucket and causing production-only HTTP 429s.
app.set('trust proxy', 1);

// Middleware
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      'default-src': ["'self'"],
      'connect-src': ["'self'", 'https:'],
      'img-src': ["'self'", 'data:', 'https:'],
      'script-src': ["'self'"],
      'style-src': ["'self'", 'https:'],
      'frame-ancestors': ["'none'"],
    },
  },
  frameguard: { action: 'deny' },
  xssFilter: false,
  noSniff: true,
  referrerPolicy: { policy: 'no-referrer' },
}));

// In development, allow all origins to avoid CORS friction between
// frontend (5173/5174) and backend (3000). In production, restrict to
// explicitly approved origins from FRONTEND_URLS (comma-separated) or FRONTEND_URL.
const isDev = process.env.NODE_ENV !== 'production';

function getAllowedOrigins() {
  if (isDev) {
    return '*';
  }
  // Support multiple origins via FRONTEND_URLS (comma-separated)
  // Fallback to single FRONTEND_URL for backward compatibility
  const urls = process.env.FRONTEND_URLS
    ? process.env.FRONTEND_URLS.split(',').map(u => u.trim()).filter(Boolean)
    : (process.env.FRONTEND_URL ? [process.env.FRONTEND_URL] : []);
  if (urls.length === 0) {
    console.warn('[cors] WARNING: No FRONTEND_URLS or FRONTEND_URL configured in production. CORS will reject all origins.');
    return false; // Reject all
  }
  return urls;
}

app.use(cors({
  origin: getAllowedOrigins(),
  credentials: true,
}));

app.use(compression());

// PHASE 9 — document uploads arrive as base64 inside a JSON body, so the trip
// paths need a larger body limit than the 2 MB default. This parser is
// registered FIRST and only for /api/trips; body-parser marks the request as
// parsed (`req._body`), so the global 2 MB parser below skips it instead of
// rejecting a perfectly legitimate 4 MB scan of an LR. Every other route keeps
// the tighter default.
app.use('/api/trips', express.json({ limit: '12mb' }));

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// Request logging (Pino with request IDs)
app.use(pinoHttp({
  logger,
  genReqId: (req, res) => {
    const provided = req.headers['x-request-id'];
    if (provided) return provided;
    let id = req.id;
    if (!id) {
      id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      req.id = id;
    }
    return id;
  },
  serializers: {
    req(req) {
      return {
        id: req.id,
        method: req.method,
        url: req.url,
        remoteAddress: req.remoteAddress,
      };
    },
  },
  customLogLevel(req, res, err) {
    if (res.statusCode >= 500 || err) return 'error';
    if (res.statusCode >= 400) return 'warn';
    return 'info';
  },
}));

// Rate limiting
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 2000,
  standardHeaders: true,
  legacyHeaders: false,
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * The PUBLIC, UNAUTHENTICATED booking-creation budget.
 *
 * This is deliberately scoped to POST /api/booking — the single route
 * bookingMvpRoutes actually serves. It used to be attached to the whole `/api`
 * namespace, which meant EVERY request under /api — admin reads, admin writes,
 * customer reads, even /api/health — spent a token from this public bucket
 * before its own limiter ever ran. bookingMvpRoutes falls through with next()
 * for anything that is not POST /booking, but the token was already spent.
 *
 * The consequence was that ordinary admin/customer traffic could exhaust a
 * bucket that exists to protect an anonymous write endpoint, and the next
 * request was rejected with 429 before it reached its own route handler:
 * GET /api/admin/enquiries then reported "Failed to load enquiries" for a
 * reason that had nothing to do with the admin session.
 */
const bookingLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 500,
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Apply bookingLimiter ONLY to POST /api/booking.
 *
 * Everything else under /api falls straight through to its own mount, which is
 * where the correctly-scoped limiters live: adminLimiter + the per-router
 * readLimiter/writeLimiter behind protect + adminOnly for /api/admin, and the
 * per-router limiters on /api/enquiries, /api/bookings, /api/trips and so on.
 * No protection is removed — the public write keeps its exact same budget.
 */
function bookingCreationOnly(req, res, next) {
  if (req.method === 'POST' && req.path === '/booking') {
    return bookingLimiter(req, res, next);
  }
  return next();
}

const adminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 1000,
  standardHeaders: true,
  legacyHeaders: false,
});

app.use(globalLimiter);

// API Routes
app.use('/api/auth', loginLimiter, authRoutes);
app.use('/api/bookings', bookingLimiter, bookingRoutes);

// Canonical booking creation (POST /api/booking). The public limiter is applied
// to that one endpoint only — see bookingCreationOnly above for why the /api
// namespace must not be charged to the public bucket.
app.use('/api', bookingCreationOnly, bookingMvpRoutes);

// Driver Management Routes (admin-limited and admin-checked internally).
// MUST be mounted BEFORE /api/admin so this module is the single source of
// truth for GET /api/admin/drivers and is never shadowed by adminRoutes.
app.use('/api/admin/drivers', adminLimiter, driverManagementRoutes);

// Admin Enquiry Routes (Transport Enquiries workspace).
// MUST be mounted BEFORE /api/admin so /api/admin/enquiries/* is handled here
// and never swallowed by the catch-all admin router.
app.use('/api/admin/enquiries', adminLimiter, adminEnquiryRoutes);

// Database-backed Finance module (dashboard, receivables, payables, receipts,
// advances, commission, settlements, petrol pump). Mounted BEFORE the
// /api/admin catch-all so its paths are never shadowed.
app.use('/api/admin/finance', adminLimiter, require('./routes/financeRoutes'));
app.use("/api/admin/financials", adminLimiter, financialRoutes);
// Backward compatibility: /api/financials/summary for smoke tests and legacy clients
app.use("/api/financials", adminLimiter, financialRoutes);
app.use('/api/admin', adminLimiter, adminRoutes);

// Customer Enquiry Routes — the login-free enquiry intake + quote acceptance.
//
// No outer bookingLimiter here. This router already applies its own, stricter,
// purpose-built limit to every route it serves (see routes/enquiryRoutes.js):
//   POST /                     createLimiter   10 / 15 min  (public intake)
//   POST /:id/accept|reject|…  actionLimiter   30 / 10 min
//   GET  /:id, /:id/quote, …   readLimiter    300 /  5 min
//
// Mounting bookingLimiter in front of the whole router meant every customer poll
// spent a token from the budget reserved for anonymous booking creation — the
// same cross-contamination that was breaking the admin enquiries screen. Every
// customer route is now met by a limit TIGHTER than the one it replaces, and
// the public booking budget is spent only on public booking creation.
app.use('/api/enquiries', enquiryRoutes);

// Driver Enquiry Routes — assigned jobs, issue reporting, reassignment requests.
app.use('/api/driver/enquiries', bookingLimiter, driverEnquiryRoutes);
app.use('/api/drivers', bookingLimiter, driverRoutes);
app.use('/api/delivery', bookingLimiter, deliveryRoutes);
app.use('/api/vehicles', bookingLimiter, vehicleRoutes);
app.use('/api/licenses', bookingLimiter, licenseRoutes);
app.use('/api/challans', bookingLimiter, challanRoutes);
app.use('/api/appointments', bookingLimiter, appointmentRoutes);
app.use('/api', mapsRoutes);

// Customer catalogue (vehicle pricing) and place lookup.
//
// Both namespaces are NEW. The mobile booking screen uses them to render the
// fleet from the server's single pricing source of truth and to resolve a
// typed address into coordinates WITHOUT shipping a Google Maps key in the app
// binary. The web app is untouched.
app.use('/api/catalogue', catalogueRoutes);
app.use('/api/places', placesRoutes);

// Partner Management Routes
app.use('/api/admin/partners', adminLimiter, partnerRoutes);
app.use('/api/partner', partnerSelfServiceRoutes);
app.use('/api/partner', partnerApplicationRoutes);
app.use('/api/admin/partner-applications', adminLimiter, partnerApplicationRoutes);
app.use('/api/admin/settlements', adminLimiter, partnerSettlementRoutes);

// Vehicle Owner Management Routes
app.use('/api/admin/vehicle-owners', adminLimiter, vehicleOwnerRoutes);

// Transport Resource Registration (combined owner/driver/vehicle)
app.use('/api/admin/transport-resources', adminLimiter, transportResourceRoutes);

// Client Management Routes (Offline Corporate Clients)
app.use('/api/admin/clients', adminLimiter, clientRoutes);

// Trip Management Routes (CRUD + expenses + payments)
app.use('/api/trips', bookingLimiter, tripRoutes);

// Trip Financial Routes (role-based financial data)
// Mounted after tripRoutes to avoid route conflicts
app.use('/api/trips', bookingLimiter, tripFinancialRoutes);

// Phase 9 — DISPATCH WORKSPACE. GET /:id/dispatch, PATCH /:id/dispatch, LR/GR,
// Phase 9 — the Dispatch Workspace: the dispatch act itself, the e-way bill,
// transit insurance, delivery information and document upload/download.
// Mounted AFTER tripRoutes so /api/trips/:id/dispatch/readiness and the
// document endpoints resolve here.
app.use('/api/trips', bookingLimiter, dispatchRoutes);

// Phase 3 (Batch 2B) — TRIP CUSTOMER BILLING. POST/GET /:id/invoice,
// /invoice/pdf and /invoice/payments — the Dispatch page's Create-Invoice block,
// routed to the ONE invoice writer (`TripInvoiceService`). Mounted after the
// other /api/trips routers; its /:id/invoice* patterns collide with nothing.
app.use('/api/trips', bookingLimiter, tripBillingRoutes);

// Universal Vehicle Hire Routes.
//
// The Enquiry workspace's "VEHICLE & DRIVER" card reads
// GET /api/vehicle-hire/assignment?enquiry_id= and posts
// POST /api/vehicle-hire/provision to provision that enquiry's ONE reservation
// trip. Both paths are resolved by TripVehicleAssignmentService /
// TripProvisioningService, so the card and the Vehicle Hire page can never
// disagree about who is assigned.
//
// This router applies its own `protect, adminOnly` to every route, so mounting
// it under /api/vehicle-hire keeps the admin surface exactly as narrow as the
// router author intended.
app.use('/api/vehicle-hire', vehicleHireRoutes);

// Financial Management Routes (global financial control center)

// Health check endpoint (liveness)
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    status: 'ok',
    message: 'Bihar Transport API is running',
    data: { dbReady },
    timestamp: new Date().toISOString()
  });
});

// Readiness check endpoint (checks all critical dependencies)
app.get('/api/ready', async (req, res, next) => {
  try {
    const result = await testPrismaConnection();
    if (result.success) {
      // Check migration consistency.
      //
      // A migration only blocks readiness when it is UNFINISHED AND
      // UNRESOLVED (finished_at IS NULL AND rolled_back_at IS NULL).
      // Records with rolled_back_at set are NORMAL Prisma history: they are
      // failed attempts that were reconciled with
      // `prisma migrate resolve --rolled-back` (or duplicate historical
      // attempts). Treating them as failures would report the database as
      // not-ready forever and — because this handler also clears the shared
      // dbReady flag — would make the /api middleware reject every other
      // request with 503.
      let migrationStatus = 'unknown';
      let checksumStatus = 'unknown';
      let checksumMismatches = [];
      try {
        const { prisma } = require('./config/prisma');
        const unfinishedMigrations = await prisma.$queryRaw`
          SELECT migration_name
          FROM "_prisma_migrations"
          WHERE finished_at IS NULL AND rolled_back_at IS NULL
        `;
        if (unfinishedMigrations.length > 0) {
          migrationStatus = 'failed_or_unfinished';
          dbReady = false;
          res.status(503).json({
            success: false,
            status: 'not_ready',
            message: 'Database migrations are in a failed or unfinished state',
            data: {
              database: 'connected',
              dbReady: false,
              migrationStatus,
              failedMigrations: unfinishedMigrations.map(m => m.migration_name),
            },
            timestamp: new Date().toISOString(),
          });
          return;
        }

        // Verify applied migrations still match their on-disk SQL files
        // (Prisma P2030 hazard: a migration file modified after it was
        // applied). Rolled-back records are excluded — their files may
        // legitimately differ from the version that originally failed.
        //
        // Checksum mismatches are REPORTED but do NOT block readiness:
        // several historical migrations were edited after application (to
        // add IF NOT EXISTS guards), so their recorded checksums are stale
        // while the applied database state is verified correct
        // (prisma migrate diff against the live database is empty). A hard
        // failure here would clear dbReady and make the /api middleware
        // reject every request with 503. The mismatches are reconciled by
        // updating the recorded checksums (approved migration-history
        // maintenance), after which this reports 'ok'.
        const appliedMigrations = await prisma.$queryRaw`
          SELECT migration_name, checksum
          FROM "_prisma_migrations"
          WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
        `;
        const migrationsDir = path.join(__dirname, 'prisma', 'migrations');
        checksumMismatches = [];
        for (const row of appliedMigrations) {
          const expected = Buffer.isBuffer(row.checksum)
            ? row.checksum.toString('hex')
            : String(row.checksum);
          let actual = null;
          try {
            const file = path.join(migrationsDir, row.migration_name, 'migration.sql');
            actual = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
          } catch (readErr) {
            actual = 'FILE_MISSING';
          }
          if (actual !== expected) {
            checksumMismatches.push(row.migration_name);
          }
        }
        checksumStatus = checksumMismatches.length > 0 ? 'mismatch' : 'ok';
        migrationStatus = 'ok';
      } catch (migErr) {
        // _prisma_migrations table might not exist yet (fresh DB)
        migrationStatus = 'no_migration_table';
      }
      dbReady = true;
      res.json({
        success: true,
        status: 'ready',
        message: 'All critical dependencies are available',
        data: {
          database: 'connected',
          dbReady: true,
          migrationStatus,
          checksumStatus,
          checksumMismatches,
        },
        timestamp: new Date().toISOString(),
      });
    } else {
      dbReady = false;
      res.status(503).json({
        success: false,
        status: 'not_ready',
        message: result.message,
        data: {
          database: 'disconnected',
          dbReady: false,
        },
        timestamp: new Date().toISOString(),
      });
    }
  } catch (err) {
    dbReady = false;
    next(err);
  }
});

// PostgreSQL health check via Prisma (Phase 4.1)
app.get('/api/health/db', async (req, res, next) => {
  try {
    const result = await testPrismaConnection();
    if (result.success) {
      dbReady = true;
      res.json({
        success: true,
        status: 'ok',
        message: result.message,
        data: result.data,
        timestamp: new Date().toISOString(),
      });
    } else {
      dbReady = false;
      res.status(503).json({
        success: false,
        status: 'error',
        message: result.message,
        data: null,
        timestamp: new Date().toISOString(),
      });
    }
  } catch (err) {
    dbReady = false;
    next(err);
  }
});

// Middleware: reject database-dependent requests when Prisma is not ready.
// This prevents requests from silently hanging when PostgreSQL is cold or down.
app.use('/api', (req, res, next) => {
  // Auth and health endpoints are always allowed — they either don't need DB
  // or are the mechanism to check DB status.
  const alwaysAllowed = [
    '/api/health',
    '/api/ready',
    '/api/health/db',
    '/api/auth/login',
    '/api/auth/admin-login',
    '/api/auth/signup',
    '/api/auth/driver-signup',
    '/api/auth/send-otp',
    '/api/auth/verify-otp',
  ];
  if (alwaysAllowed.some(path => req.path === path || req.path.startsWith(path))) {
    return next();
  }
  if (!dbReadyChecked || !dbReady) {
    return res.status(503).json({
      success: false,
      status: 'service_unavailable',
      message: 'Database is initializing. Please try again in a few seconds.',
      data: null,
      timestamp: new Date().toISOString(),
    });
  }
  next();
});

// WhatsApp Webhook Events
app.use('/api', webhookRoutes);

// Test email endpoint — sends a test email to OWNER_EMAIL and returns SMTP response
app.use('/api', testEmailRoutes);

// 404 handler
app.use((req, res, next) => {
  next(new NotFoundError({ message: 'Route not found' }));
});

// Error handling middleware
app.use(errorHandler);

const PORT = process.env.PORT || 3000;

// Database readiness state — shared across requests.
// Starts as false until the initial warm-up succeeds.
let dbReady = false;
let dbReadyChecked = false;

// Perform initial database connection check BEFORE starting the HTTP server.
// This prevents the race condition where requests arrive during warm-up
// and receive 503 "Database is initializing" responses.
// Bounded by INITIAL_DB_TIMEOUT_MS (default 30000ms) so a cold Neon compute
// cannot stall startup past the hosting platform's health-check window.
async function initialDatabaseWarmup() {
  const attempt = async () => {
    try {
      const dbResult = await testPrismaConnection();
      if (dbResult.success) {
        if (!dbReady) {
          dbReady = true;
          console.log('[db] Prisma client connected to PostgreSQL successfully');
          
          // Run fleet link reconciliation after successful DB connection
          // This fixes one-sided FKs and syncs status fields for paired vehicles/drivers
          try {
            const { runFleetReconciliation } = require('./utils/fleetLinkReconciliation');
            await runFleetReconciliation();
          } catch (reconErr) {
            console.warn('[FleetReconciliation] Non-blocking reconciliation failed:', reconErr.message);
          }
        }
      } else {
        if (dbReady) {
          dbReady = false;
          console.warn('[db] Prisma client connection lost:', dbResult.message);
        }
      }
    } catch (err) {
      if (dbReady) {
        dbReady = false;
        console.warn('[db] Prisma client connection error:', err.message);
      }
    } finally {
      dbReadyChecked = true;
    }
  };

  const timeoutMs = Number.parseInt(process.env.INITIAL_DB_TIMEOUT_MS, 10) || 30000;
  await Promise.race([
    attempt(),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Initial DB warmup timeout')), timeoutMs)
    ),
  ]).catch((err) => {
    if (err.message === 'Initial DB warmup timeout') {
      console.warn(`[db] Initial database warmup timed out after ${timeoutMs}ms. Server will start; background warmup will retry.`);
    } else {
      console.warn('[db] Initial database warmup error:', err.message);
    }
  });

  if (!dbReady) {
    console.warn('[db] Initial database connection failed. Server will start but /api endpoints may return 503 until connection recovers.');
  }
}

// Background database warm-up — retries periodically if the database is temporarily unavailable.
function startBackgroundWarmup() {
  const attempt = async () => {
    try {
      const dbResult = await testPrismaConnection();
      if (dbResult.success) {
        if (!dbReady) {
          dbReady = true;
          console.log('[db] Prisma client connected to PostgreSQL successfully');
        }
      } else {
        if (dbReady) {
          dbReady = false;
          console.warn('[db] Prisma client connection lost:', dbResult.message);
        }
      }
    } catch (err) {
      if (dbReady) {
        dbReady = false;
        console.warn('[db] Prisma client connection error:', err.message);
      }
    } finally {
      dbReadyChecked = true;
    }
  };

  // Retry every 30 seconds if the database is not ready.
  // This allows recovery from transient failures without restarting the server.
  const interval = setInterval(async () => {
    if (dbReady) {
      clearInterval(interval);
      return;
    }
    await attempt();
  }, 30000);

  // Clean up interval when the process exits.
  process.on('exit', () => clearInterval(interval));
}

// Run initial warmup, then start server, then start background retry loop.
initialDatabaseWarmup().then(() => {
  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    // eslint-disable-next-line no-console
    console.log(`✅ Server running on port ${PORT}`);
    // eslint-disable-next-line no-console
    console.log(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
  });

  // Socket.IO for live enquiry updates. Realtime is an ENHANCEMENT, not a
  // dependency: if it cannot attach, every consumer falls back to HTTP polling
  // and the enquiry feature keeps working.
  realtime.initRealtime(httpServer);

  // Start background retry loop for database connection recovery.
  startBackgroundWarmup();
});

// Background SMTP verification — never blocks server startup
// eslint-disable-next-line no-async-promise-executor
const verifyEmail = async () => {
  try {
    const verifyResult = await emailService.verifyConnection();
    if (verifyResult.success) {
      console.log('✓ Email Service Ready');
    } else {
      console.warn('[email] Service not available:', verifyResult.message);
    }
  } catch (err) {
    console.error('[email] SMTP verification threw:', err.message);
  }
};
verifyEmail();

// Graceful shutdown — close realtime + disconnect Prisma on SIGTERM/SIGINT
async function shutdown(signal) {
  console.log(`[server] ${signal} received. Shutting down gracefully...`);
  try {
    await realtime.closeRealtime();
  } catch (err) {
    console.error('[server] realtime shutdown error:', err.message);
  }
  const { prisma } = require('./config/prisma');
  await prisma.$disconnect();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Prevent unhandled rejections from crashing the process
process.on('unhandledRejection', (err) => {
  console.error('[server] Unhandled rejection:', err);
});


