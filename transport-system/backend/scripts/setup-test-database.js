/**
 * scripts/setup-test-database.js
 * ============================================================================
 * TEST DATABASE SETUP SCRIPT
 * 
 * Creates and configures an isolated test database for running automated tests.
 * This script:
 * 1. Creates a test database (if using PostgreSQL with CREATE DATABASE privileges)
 * 2. Runs all migrations against the test database
 * 3. Seeds minimal reference data needed for tests
 * 4. Outputs the TEST_DATABASE_URL for use in CI/test runs
 * 
 * USAGE:
 *   # Using local PostgreSQL
 *   node scripts/setup-test-database.js
 * 
 *   # Using Neon (requires API access)
 *   # The script will output the connection string for a Neon branch
 * 
 * REQUIREMENTS:
 * - PostgreSQL superuser or createdb privileges (for local)
 * - Or Neon API access (for cloud)
 * - Prisma migrations must be committed to git
 */

require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const BACKEND_DIR = path.resolve(__dirname, '..');
const PRISMA_DIR = path.join(BACKEND_DIR, 'prisma');

async function main() {
  console.log('🔧 Test Database Setup');
  console.log('========================\n');

  // Check if TEST_DATABASE_URL is already set
  if (process.env.TEST_DATABASE_URL) {
    console.log('TEST_DATABASE_URL is already set:');
    console.log(`  ${maskPassword(process.env.TEST_DATABASE_URL)}`);
    console.log('\nRun migrations against existing test database...');
    await runMigrations(process.env.TEST_DATABASE_URL);
    await seedTestReferenceData(process.env.TEST_DATABASE_URL);
    return;
  }

  // Determine database strategy
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL not set. Cannot determine database provider.');
  }

  const parsed = new URL(databaseUrl);
  const isNeon = parsed.hostname.includes('neon.tech');
  const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';

  let testDatabaseUrl;

  if (isNeon) {
    testDatabaseUrl = await setupNeonTestBranch();
  } else if (isLocal) {
    testDatabaseUrl = await setupLocalTestDatabase(parsed);
  } else {
    throw new Error(`Unsupported database provider: ${parsed.hostname}`);
  }

  // Run migrations
  await runMigrations(testDatabaseUrl);

  // Seed reference data
  await seedTestReferenceData(testDatabaseUrl);

  // Output the test database URL
  console.log('\n✅ Test database ready!');
  console.log('========================');
  console.log('TEST_DATABASE_URL:');
  console.log(`  ${testDatabaseUrl}`);
  console.log('\nAdd this to your test environment:');
  console.log(`  export TEST_DATABASE_URL="${testDatabaseUrl}"`);
  console.log('\nOr add to backend/.env.test:');
  console.log(`  TEST_DATABASE_URL="${testDatabaseUrl}"`);
}

async function setupLocalTestDatabase(parsedMainUrl) {
  console.log('Setting up local test database...');

  const dbName = 'bihar_transport_test';
  const adminUrl = `postgresql://${parsedMainUrl.username}:${parsedMainUrl.password}@${parsedMainUrl.hostname}:${parsedMainUrl.port}/postgres`;

  // Create test database
  try {
    const { Client } = require('pg');
    const adminClient = new Client({ connectionString: adminUrl });
    await adminClient.connect();

    // Terminate existing connections to test database
    await adminClient.query(`
      SELECT pg_terminate_backend(pid)
      FROM pg_stat_activity
      WHERE datname = '${dbName}' AND pid <> pg_backend_pid()
    `);

    // Drop if exists
    await adminClient.query(`DROP DATABASE IF EXISTS "${dbName}"`);
    console.log(`  Dropped existing test database: ${dbName}`);

    // Create new test database
    await adminClient.query(`CREATE DATABASE "${dbName}"`);
    console.log(`  Created test database: ${dbName}`);

    await adminClient.end();
  } catch (e) {
    console.error('Failed to create test database:', e.message);
    throw new Error('Could not create local test database. Ensure PostgreSQL user has CREATEDB privilege.');
  }

  // Build test database URL
  const testUrl = `postgresql://${parsedMainUrl.username}:${parsedMainUrl.password}@${parsedMainUrl.hostname}:${parsedMainUrl.port}/${dbName}?sslmode=disable`;
  return testUrl;
}

async function setupNeonTestBranch() {
  console.log('Setting up Neon test branch...');
  console.log('Note: This requires Neon API access. For CI, create the branch manually in Neon Console.');

  // For Neon, we recommend creating a dedicated test branch in Neon Console
  // and setting TEST_DATABASE_URL to that branch's connection string
  const projectId = process.env.NEON_PROJECT_ID;
  const apiKey = process.env.NEON_API_KEY;

  if (!projectId || !apiKey) {
    console.warn('NEON_PROJECT_ID and NEON_API_KEY not set.');
    console.warn('Please create a test branch manually in Neon Console:');
    console.warn('1. Go to Neon Console → Your Project → Branches');
    console.warn('2. Create a new branch named "test" from "development"');
    console.warn('3. Copy the connection string (Direct)');
    console.warn('4. Set TEST_DATABASE_URL to that connection string');
    throw new Error('Neon API credentials not configured. Set TEST_DATABASE_URL manually.');
  }

  // Create branch via Neon API
  try {
    const response = await fetch(`https://console.neon.tech/api/v2/projects/${projectId}/branches`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        branch: {
          name: 'test',
          parent_branch: 'development',
        },
      }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(`Neon API error: ${JSON.stringify(error)}`);
    }

    const branch = await response.json();
    console.log(`  Created Neon branch: ${branch.branch.name} (${branch.branch.id})`);

    // Get connection string
    const connResponse = await fetch(
      `https://console.neon.tech/api/v2/projects/${projectId}/branches/${branch.branch.id}/connection_uris?role=admin`,
      {
        headers: { 'Authorization': `Bearer ${apiKey}` },
      }
    );

    const connData = await connResponse.json();
    const testUrl = connData.uris[0].uri;
    console.log(`  Got connection string for test branch`);

    return testUrl;
  } catch (e) {
    console.error('Failed to create Neon test branch:', e.message);
    throw new Error('Could not create Neon test branch. Set TEST_DATABASE_URL manually.');
  }
}

async function runMigrations(databaseUrl) {
  console.log('\nRunning migrations against test database...');

  // Set DATABASE_URL for Prisma
  process.env.DATABASE_URL = databaseUrl;
  process.env.DIRECT_DATABASE_URL = databaseUrl;
  process.env.EXPECTED_DB_BRANCH = 'test';

  // Disable environment validation for test database
  process.env.DEV_DB_HOSTNAME = 'test-override';
  process.env.PROD_DB_POOLED_HOSTNAME = 'test-override';
  process.env.PROD_DB_DIRECT_HOSTNAME = 'test-override';
  process.env.FORBIDDEN_DB_HOSTNAME = 'test-override';
  process.env.ENV_STRICT = 'false';

  try {
    execSync('npx prisma migrate deploy', {
      cwd: BACKEND_DIR,
      stdio: 'inherit',
      env: { ...process.env, DATABASE_URL: databaseUrl, DIRECT_DATABASE_URL: databaseUrl },
    });
    console.log('✅ Migrations applied successfully');
  } catch (e) {
    throw new Error(`Migration failed: ${e.message}`);
  }
}

async function seedTestReferenceData(databaseUrl) {
  console.log('\nSeeding minimal reference data for tests...');

  const prisma = new PrismaClient({
    datasources: { db: { url: databaseUrl } },
  });

  try {
    // Seed admin user (for auth tests)
    const bcrypt = require('bcryptjs');
    const adminPassword = await bcrypt.hash('testadmin123', 10);

    await prisma.admin.upsert({
      where: { email: 'admin@bihartransport.com' },
      update: { password_hash: adminPassword },
      create: {
        username: 'admin',
        email: 'admin@bihartransport.com',
        password_hash: adminPassword,
        full_name: 'Test Administrator',
        phone: '9876543210',
        role: 'super_admin',
        is_active: true,
      },
    });
    console.log('  ✅ Admin user seeded');

    // Seed a test partner (for partner tests)
    await prisma.partner.upsert({
      where: { partner_code: 'TEST-PARTNER-001' },
      update: {},
      create: {
        partner_code: 'TEST-PARTNER-001',
        partner_name: 'Test Transport Partner',
        owner_name: 'Test Owner',
        mobile: '9876543210',
        city: 'Patna',
        state: 'Bihar',
        status: 'active',
        is_active: true,
      },
    });
    console.log('  ✅ Test partner seeded');

    // Seed a test vehicle owner
    await prisma.vehicleOwner.upsert({
      where: { owner_code: 'TEST-OWNER-001' },
      update: {},
      create: {
        owner_code: 'TEST-OWNER-001',
        owner_name: 'Test Vehicle Owner',
        mobile: '9876543211',
        city: 'Patna',
        state: 'Bihar',
        status: 'active',
        is_active: true,
      },
    });
    console.log('  ✅ Test vehicle owner seeded');

    // Seed a test vehicle
    await prisma.transportVehicle.upsert({
      where: { vehicle_number: 'TEST-VEH-001' },
      update: {},
      create: {
        vehicle_number: 'TEST-VEH-001',
        vehicle_type: 'truck',
        vehicle_name: 'Test Vehicle',
        is_available: true,
        is_verified: true,
        current_status: 'available',
        owner_id: 1, // Will reference the test owner
      },
    });
    console.log('  ✅ Test vehicle seeded');

    // Seed a test driver user
    const driverPassword = await bcrypt.hash('testdriver123', 10);
    const driverUser = await prisma.user.upsert({
      where: { email: 'testdriver@bihartransport.test' },
      update: { password_hash: driverPassword },
      create: {
        first_name: 'Test',
        last_name: 'Driver',
        email: 'testdriver@bihartransport.test',
        phone: '9876543212',
        password_hash: driverPassword,
        role: 'driver',
        is_active: true,
      },
    });

    // Seed a test driver
    await prisma.driver.upsert({
      where: { driver_code: 'TEST-DRV-001' },
      update: { user_id: driverUser.user_id },
      create: {
        user_id: driverUser.user_id,
        driver_name: 'Test Driver',
        mobile: '9876543212',
        driver_code: 'TEST-DRV-001',
        status: 'available',
        is_available: true,
        is_verified: true,
      },
    });
    console.log('  ✅ Test driver seeded');

    console.log('✅ Reference data seeded successfully');
  } catch (e) {
    console.error('Failed to seed reference data:', e.message);
    throw e;
  } finally {
    await prisma.$disconnect();
  }
}

function maskPassword(url) {
  try {
    const parsed = new URL(url);
    if (parsed.password) {
      parsed.password = '***';
    }
    return parsed.toString();
  } catch {
    return url;
  }
}

main().catch(async (e) => {
  console.error('\n❌ Setup failed:', e.message);
  process.exit(1);
});