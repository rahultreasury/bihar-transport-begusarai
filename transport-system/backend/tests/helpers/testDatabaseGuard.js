/**
 * tests/helpers/testDatabaseGuard.js
 * ============================================================================
 * TEST DATABASE ISOLATION GUARD
 * 
 * This module MUST be required by ALL test files that access the database.
 * It enforces strict test database isolation to prevent:
 * - Test fixtures running against production database
 * - Test data polluting development/production databases
 * - Accidental data loss in business-critical environments
 * 
 * USAGE:
 *   // At the TOP of every test file that uses Prisma:
 *   require('../helpers/testDatabaseGuard');
 *   const { prisma } = require('../../config/prisma');
 * 
 *   // Or use the factory for custom test databases:
 *   const { createTestPrismaClient } = require('../helpers/testDatabaseGuard');
 */

const { PrismaClient } = require('@prisma/client');
const { URL } = require('url');

/**
 * Validates that the current environment is safe for test execution.
 * Throws an error if the database connection points to production.
 */
function validateTestEnvironment() {
  const databaseUrl = process.env.DATABASE_URL;
  const expectedBranch = process.env.EXPECTED_DB_BRANCH;
  const nodeEnv = process.env.NODE_ENV;

  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not set. Cannot validate test environment.');
  }

  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL is not a valid PostgreSQL connection string.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  const isPooled = hostname.includes('-pooler.');

  // Production hostnames (from .env.example)
  const prodPooledHostname = process.env.PROD_DB_POOLED_HOSTNAME
    ? process.env.PROD_DB_POOLED_HOSTNAME.toLowerCase().replace(/\.$/, '')
    : 'ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech';
  
  const prodDirectHostname = process.env.PROD_DB_DIRECT_HOSTNAME
    ? process.env.PROD_DB_DIRECT_HOSTNAME.toLowerCase().replace(/\.$/, '')
    : 'ep-red-butterfly-azmswhcg.c-3.ap-southeast-1.aws.neon.tech';

  // Forbidden snapshot hostname
  const forbiddenHostname = process.env.FORBIDDEN_DB_HOSTNAME
    ? process.env.FORBIDDEN_DB_HOSTNAME.toLowerCase().replace(/\.$/, '')
    : 'ep-proud-wind-azgyggve.c-3.ap-southeast-1.aws.neon.tech';

  // Development hostname
  const devHostname = process.env.DEV_DB_HOSTNAME
    ? process.env.DEV_DB_HOSTNAME.toLowerCase().replace(/\.$/, '')
    : 'localhost';

  // 1. Block production hostnames
  if (hostname === prodPooledHostname || hostname === prodDirectHostname) {
    throw new Error(
      `🚫 TEST EXECUTION BLOCKED: DATABASE_URL points to PRODUCTION database (${hostname}).\n` +
      `Tests must NEVER run against production. Use a test database instead.\n` +
      `Set DATABASE_URL to a test database connection string.`
    );
  }

  // 2. Block forbidden snapshot
  if (hostname === forbiddenHostname) {
    throw new Error(
      `🚫 TEST EXECUTION BLOCKED: DATABASE_URL points to PROTECTED SNAPSHOT (${hostname}).\n` +
      `This branch must never be used for active connections.`
    );
  }

  // 3. Validate NODE_ENV
  if (nodeEnv === 'production') {
    throw new Error(
      `🚫 TEST EXECUTION BLOCKED: NODE_ENV is 'production'.\n` +
      `Tests must run with NODE_ENV=test or NODE_ENV=development.`
    );
  }

  // 4. Validate expected branch
  if (expectedBranch === 'production') {
    throw new Error(
      `🚫 TEST EXECUTION BLOCKED: EXPECTED_DB_BRANCH is 'production'.\n` +
      `Tests must run with EXPECTED_DB_BRANCH=development or a test branch.`
    );
  }

  // 5. Warn if using development database for tests (not ideal but allowed)
  if (hostname === devHostname && nodeEnv === 'test') {
    console.warn(
      `⚠️  TEST WARNING: Using development database (${hostname}) for tests.\n` +
      `Consider using a dedicated test database for better isolation.`
    );
  }

  console.log(`✅ Test environment validation passed: ${nodeEnv} → ${expectedBranch || 'unknown'} (${hostname})`);
  return true;
}

/**
 * Creates a PrismaClient configured for test database usage.
 * Use this for tests that need complete isolation.
 * 
 * @param {Object} options
 * @param {string} options.testDatabaseUrl - Optional custom test database URL
 * @returns {PrismaClient}
 */
function createTestPrismaClient(options = {}) {
  const testDatabaseUrl = options.testDatabaseUrl || process.env.TEST_DATABASE_URL;
  
  if (!testDatabaseUrl) {
    throw new Error(
      'TEST_DATABASE_URL environment variable is required for isolated test database.\n' +
      'Set TEST_DATABASE_URL to a dedicated test database connection string.'
    );
  }

  // Validate the test database URL is not production
  try {
    const parsed = new URL(testDatabaseUrl);
    const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
    
    const prodPooledHostname = process.env.PROD_DB_POOLED_HOSTNAME
      ? process.env.PROD_DB_POOLED_HOSTNAME.toLowerCase().replace(/\.$/, '')
      : 'ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech';
    
    const prodDirectHostname = process.env.PROD_DB_DIRECT_HOSTNAME
      ? process.env.PROD_DB_DIRECT_HOSTNAME.toLowerCase().replace(/\.$/, '')
      : 'ep-red-butterfly-azmswhcg.c-3.ap-southeast-1.aws.neon.tech';
    
    if (hostname === prodPooledHostname || hostname === prodDirectHostname) {
      throw new Error('TEST_DATABASE_URL must not point to production database');
    }
  } catch (e) {
    if (e.message.includes('production')) throw e;
    throw new Error('TEST_DATABASE_URL is not a valid PostgreSQL connection string');
  }

  return new PrismaClient({
    datasources: {
      db: {
        url: testDatabaseUrl,
      },
    },
    log: ['warn', 'error'],
  });
}

/**
 * Creates a test database transaction that rolls back after each test.
 * Use this for tests that need database isolation without a separate database.
 * 
 * @param {PrismaClient} prisma - Prisma client instance
 * @returns {Object} { transaction, rollback, commit }
 */
async function createTestTransaction(prisma) {
  // Start a transaction
  const transaction = await prisma.$transaction(async (tx) => {
    // The transaction will be committed unless we throw
    // We return the tx client for use in tests
    return tx;
  }, {
    isolationLevel: 'Serializable', // Highest isolation
    timeout: 30000,
  });

  // For true rollback behavior, we need to use a different approach
  // This is a placeholder - actual implementation depends on test needs
  return {
    client: prisma,
    async rollback() {
      // In a real implementation, this would rollback the transaction
      // For now, we log a warning
      console.warn('Test transaction rollback requested - manual cleanup may be needed');
    },
    async commit() {
      // Commit is automatic in Prisma transactions
    },
  };
}

/**
 * Cleanup function to remove test data from database.
 * Use with CAUTION - only for test databases!
 * 
 * @param {PrismaClient} prisma - Prisma client instance
 * @param {string[]} testDataPatterns - Patterns to identify test data
 */
async function cleanupTestData(prisma, testDataPatterns = []) {
  const patterns = testDataPatterns.length > 0 ? testDataPatterns : [
    'T-RES-E-',
    'T-RES-V-',
    'T-RES-B-',
    'Reservation Test',
    'Test Pickup',
    'Test Drop',
    'example.invalid',
  ];

  console.log('🧹 Cleaning up test data...');

  // Delete in dependency order
  // 1. Enquiry events
  await prisma.enquiryEvent.deleteMany({
    where: {
      enquiry: {
        OR: patterns.map(p => ({
          customer_name: { contains: p, mode: 'insensitive' },
        })).concat(patterns.map(p => ({
          enquiry_number: { startsWith: p },
        }))).concat(patterns.map(p => ({
          pickup_location: { contains: p, mode: 'insensitive' },
        }))).concat(patterns.map(p => ({
          drop_location: { contains: p, mode: 'insensitive' },
        }))),
      },
    },
  });

  // 2. Reservations
  await prisma.reservation.deleteMany({
    where: {
      enquiry: {
        OR: patterns.map(p => ({
          customer_name: { contains: p, mode: 'insensitive' },
        })).concat(patterns.map(p => ({
          enquiry_number: { startsWith: p },
        }))),
      },
    },
  });

  // 3. Enquiries
  await prisma.enquiry.deleteMany({
    where: {
      OR: patterns.map(p => ({
        customer_name: { contains: p, mode: 'insensitive' },
      })).concat(patterns.map(p => ({
        enquiry_number: { startsWith: p },
      }))).concat(patterns.map(p => ({
        pickup_location: { contains: p, mode: 'insensitive' },
      }))).concat(patterns.map(p => ({
        drop_location: { contains: p, mode: 'insensitive' },
      }))),
    },
  });

  // 4. Test bookings
  await prisma.booking.deleteMany({
    where: {
      OR: [
        { booking_number: { startsWith: 'T-RES-B-' } },
        { pickup_location: 'Test Pickup' },
        { drop_location: 'Test Drop' },
      ],
    },
  });

  // 5. Test vehicles
  await prisma.transportVehicle.deleteMany({
    where: { vehicle_number: { startsWith: 'T-RES-V-' } },
  });

  // 6. Test drivers
  await prisma.driver.deleteMany({
    where: { driver_name: { contains: 'Reservation Test Driver', mode: 'insensitive' } },
  });

  // 7. Test users
  await prisma.user.deleteMany({
    where: { email: { contains: 'example.invalid', mode: 'insensitive' } },
  });

  console.log('✅ Test data cleanup complete');
}

// Run validation immediately when this module is loaded
validateTestEnvironment();

module.exports = {
  validateTestEnvironment,
  createTestPrismaClient,
  createTestTransaction,
  cleanupTestData,
};