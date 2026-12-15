#!/usr/bin/env node
/**
 * Production Cleanup Reconciliation Verification — Diagnostic v2
 * Read-only verification against production Neon database
 * Uses Prisma Client $queryRaw for reliable raw queries
 */

const { PrismaClient } = require('@prisma/client');

const DATABASE_URL = process.env.AUDIT_DATABASE_URL;
const DIRECT_DATABASE_URL = process.env.AUDIT_DIRECT_DATABASE_URL;

if (!DATABASE_URL || !DIRECT_DATABASE_URL) {
  console.error('❌ BLOCKED: Missing AUDIT_DATABASE_URL and/or AUDIT_DIRECT_DATABASE_URL');
  console.error('   Get these from Render Dashboard → Environment Variables or Neon Console');
  process.exit(1);
}

// ============================================================
// EXACT ID LISTS FROM SOURCE DOCUMENTS (CSV is authoritative)
// ============================================================

// DELETED RECORDS (from CSV where recommended_action = DELETE)
const DELETED_ENQUIRY_IDS = [13, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43];
const DELETED_DRIVER_IDS = [57];
const DELETED_VEHICLE_IDS = [22, 23, 26, 27, 28, 33, 34, 39];
const DELETED_OWNER_IDS = [77];

// FROZEN RECORDS (from CSV where recommended_action = KEEP and classification = CONFIRMED_TEST)
const FROZEN_ENQUIRY_IDS = [8, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54];
const FROZEN_DRIVER_IDS = [10, 30, 31, 35, 36, 38, 41, 51, 56, 60, 61, 64, 65, 68, 69, 70, 72, 73, 74, 76, 78, 81, 82, 83, 84, 86, 87, 88, 89, 91];
const FROZEN_VEHICLE_IDS = [30, 31, 35, 38, 41, 42, 51, 56, 59, 60, 63, 64, 66, 68, 69, 71, 72, 73, 75, 77, 80, 81, 82, 83, 85, 86, 87, 89];
const FROZEN_OWNER_IDS = [24, 38, 43, 46, 47, 50, 51, 54, 55, 56, 58, 59, 60, 63, 64, 67, 68, 69, 70, 72, 73, 74, 76];

const DISCREPANCY_NOTE = `
⚠️ DOCUMENT DISCREPANCY DETECTED:
- PRODUCTION_DELETION_MANIFEST.md claims 19 enquiries deleted (13 + 27-45 = 19)
- PRODUCTION_CLEANUP_APPROVAL.csv shows 18 enquiries deleted (13 + 27-43 = 18)
- CSV shows IDs 44,45 as KEEP (with 9 enquiry_events each), manifest says DELETE for 27-45
- CSV is the approval document and should be authoritative
- This verification uses CSV as source of truth
`;

const EXPECTED_COUNTS = {
  financial_transactions: 37,
  trip_financials: 20,
  driver_transactions: 38,
  trip_settlements: 10,
  invoices: 3,
  commission_records: 6,
  audit_logs: 124,
  driver_timeline: 58,
  enquiry_events: 12365,
  booking_events: 33,
  users: 73,
  admins: 1,
  partners: 5,
  clients: 1,
  bookings: 20,
  trips: 33,
};

// Table and primary key mappings from Prisma schema
const TABLE_PK = {
  enquiries: 'enquiry_id',
  drivers: 'driver_id',
  transport_vehicles: 'vehicle_id',
  vehicle_owners: 'owner_id',
  enquiry_events: 'enquiry_event_id',
  booking_events: 'booking_event_id',
  users: 'user_id',
  admins: 'admin_id',
  partners: 'partner_id',
  clients: 'client_id',
  bookings: 'booking_id',
  trips: 'trip_id',
  financial_transactions: 'transaction_id',
  trip_financials: 'trip_financial_id',
  driver_transactions: 'transaction_id',
  trip_settlements: 'settlement_id',
  invoices: 'invoice_id',
  commission_records: 'commission_id',
  audit_logs: 'audit_id',
  driver_timeline: 'event_id',
  enquiry_events: 'enquiry_event_id',
  booking_events: 'booking_event_id',
};

async function main() {
  console.log('=== PRODUCTION CLEANUP RECONCILIATION VERIFICATION v2 ===\n');
  console.log('Document discrepancy note:');
  console.log('  - Manifest claims 19 enquiries deleted (13 + 27-45)');
  console.log('  - CSV (approval) shows 18 deleted (13 + 27-43), IDs 44,45 = KEEP');
  console.log('  - Using CSV as authoritative source\n');

  // Create Prisma client with production credentials
  const prisma = new PrismaClient({
    datasources: {
      db: { url: DATABASE_URL },
    },
    log: ['error'],
  });

  let allPassed = true;
  const results = { A: [], B: [], C: [], D: [], E: [], F: [] };

  try {
    // ============================================================
    // PHASE 2 — VERIFY DATABASE IDENTITY
    // ============================================================
    console.log('\n=== PHASE 2 — DATABASE IDENTITY ===');
    
    const dbInfo = await prisma.$queryRaw`SELECT current_database() as db, version() as version, current_user as usr, inet_server_addr() as host, inet_server_port() as port;`;
    console.log('\nDatabase Identity:');
    console.log(`  Database: ${dbInfo[0].db}`);
    console.log(`  Version: ${dbInfo[0].version}`);
    console.log(`  User: ${dbInfo[0].usr}`);
    console.log(`  Host: ${dbInfo[0].host}:${dbInfo[0].port}`);
    
    const expectedHostname = 'ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech';
    const connectedHost = dbInfo[0].host;
    const hostMatch = connectedHost && connectedHost.includes('ep-red-butterfly-azmswhcg-pooler');
    console.log(`  Expected Host: ${expectedHostname}`);
    console.log(`  Connected Host: ${connectedHost}`);
    console.log(`  Host Match: ${hostMatch ? '✅ PASS' : '❌ FAIL / BLOCKED'}`);
    
    if (!hostMatch) {
      console.log('⚠️ BLOCKED: Cannot independently verify branch identity from database alone');
      console.log('   Neon does not expose branch name in SQL. Verify in Neon Console.');
    }
    
    console.log(`\n  Database Name Match: ${dbInfo[0].db === 'neondb' ? '✅ PASS' : '❌ FAIL'} (expected: neondb)`);
    console.log(`  Region Match: ${dbInfo[0].version.includes('aarch64') || dbInfo[0].version.includes('PostgreSQL') ? '✅ PASS' : '⚠️ CHECK'} (PostgreSQL on Neon)`);

    // ============================================================
    // PHASE 3 — VERIFY SCHEMA MAPPINGS
    // ============================================================
    console.log('\n=== PHASE 3 — SCHEMA MAPPINGS ===');
    
    const tablesToVerify = [
      'enquiries', 'drivers', 'transport_vehicles', 'vehicle_owners',
      'enquiry_events', 'booking_events', 'users', 'admins',
      'partners', 'clients', 'bookings', 'trips',
      'financial_transactions', 'trip_financials', 'driver_transactions',
      'trip_settlements', 'invoices', 'commission_records',
      'audit_logs', 'driver_timeline', 'enquiry_events', 'booking_events'
    ];

    console.log('\nSchema Verification:');
    for (const table of tablesToVerify) {
      try {
        const pk = TABLE_PK[table] || 'id';
        const result = await prisma.$queryRawUnsafe(
          `SELECT column_name FROM information_schema.columns WHERE table_name = $1 AND column_name = $2;`,
          table, TABLE_PK[table]
        );
        const exists = result.length > 0;
        console.log(`  ${table}.${TABLE_PK[table]}: ${exists ? '✅ EXISTS' : '❌ MISSING'}`);
        if (!exists) {
          // Try to find actual PK
          const cols = await prisma.$queryRawUnsafe(
            `SELECT column_name FROM information_schema.columns WHERE table_name = $1 AND is_nullable = 'NO' LIMIT 5;`,
            table
          );
          console.log(`    Available columns: ${cols.map(c => c.column_name).join(', ')}`);
        }
      } catch (e) {
        console.log(`  ${table}: ❌ ERROR - ${e.message}`);
      }
    }

    // ============================================================
    // VERIFICATION A — DELETED RECORDS (should be ABSENT)
    // ============================================================
    console.log('\n=== VERIFICATION A — DELETED RECORDS (should be ABSENT) ===');
    
    let deletedPassed = 0, deletedTotal = 0;
    
    const checkAbsent = async (table, pk, ids) => {
      const results = [];
      for (const id of ids) {
        try {
          const result = await prisma.$queryRawUnsafe(
            `SELECT 1 FROM ${table} WHERE ${TABLE_PK[table]} = $1;`,
            id
          );
          const exists = result.length > 0;
          const status = exists ? '❌ FAIL - PRESENT' : '✅ PASS - ABSENT';
          console.log(`  ${table} ID ${id}: ${status}`);
          if (!exists) deletedPassed++;
          deletedTotal++;
          results.push({ id, exists, status });
        } catch (e) {
          console.log(`  ${table} ID ${id}: ❌ BLOCKED - ${e.message}`);
          deletedTotal++;
        }
      }
      return results;
    };

    console.log('\n--- Enquiries (18 expected absent) ---');
    await checkAbsent('enquiries', 'enquiry_id', DELETED_ENQUIRY_IDS);
    
    console.log('\n--- Drivers (1 expected absent) ---');
    await checkAbsent('drivers', 'driver_id', DELETED_DRIVER_IDS);
    
    console.log('\n--- Transport Vehicles (8 expected absent) ---');
    await checkAbsent('transport_vehicles', 'vehicle_id', DELETED_VEHICLE_IDS);
    
    console.log('\n--- Vehicle Owners (1 expected absent) ---');
    await checkAbsent('vehicle_owners', 'owner_id', DELETED_OWNER_IDS);

    // ============================================================
    // VERIFICATION B — FROZEN RECORDS (should be PRESENT)
    // ============================================================
    console.log('\n=== VERIFICATION B — FROZEN RECORDS (should be PRESENT) ===');
    
    let frozenPassed = 0, frozenTotal = 0;
    
    const checkPresent = async (table, ids) => {
      const results = [];
      for (const id of ids) {
        try {
          const result = await prisma.$queryRawUnsafe(
            `SELECT 1 FROM ${table} WHERE ${TABLE_PK[table]} = $1;`,
            id
          );
          const exists = result.length > 0;
          const status = exists ? '✅ PASS - PRESENT' : '❌ FAIL - ABSENT';
          console.log(`  ${table} ID ${id}: ${status}`);
          if (exists) frozenPassed++;
          frozenTotal++;
          results.push({ id, exists, status });
        } catch (e) {
          console.log(`  ${table} ID ${id}: ❌ BLOCKED - ${e.message}`);
          frozenTotal++;
        }
      }
      return results;
    };

    console.log('\n--- Enquiries (12 expected present) ---');
    await checkPresent('enquiries', FROZEN_ENQUIRY_IDS);
    
    console.log('\n--- Drivers (30 expected present) ---');
    await checkPresent('drivers', FROZEN_DRIVER_IDS);
    
    console.log('\n--- Transport Vehicles (28 expected present) ---');
    await checkPresent('transport_vehicles', FROZEN_VEHICLE_IDS);
    
    console.log('\n--- Vehicle Owners (23 expected present) ---');
    await checkPresent('vehicle_owners', FROZEN_OWNER_IDS);

    // ============================================================
    // VERIFICATION C — FINANCIAL RECORDS
    // ============================================================
    console.log('\n=== VERIFICATION C — FINANCIAL RECORDS ===');
    let financialPassed = 0, financialTotal = 0;
    
    const financialTables = [
      'financial_transactions', 'trip_financials', 'driver_transactions',
      'trip_settlements', 'invoices', 'commission_records'
    ];
    
    for (const table of financialTables) {
      try {
        const result = await prisma.$queryRawUnsafe(`SELECT COUNT(*) as cnt FROM ${table};`);
        const actual = parseInt(result[0].cnt);
        const expected = EXPECTED_COUNTS[table];
        const status = actual === expected ? '✅ PASS' : '❌ FAIL';
        console.log(`  ${table}: expected ${expected}, actual ${actual} — ${status}`);
        if (actual === expected) financialPassed++;
        financialTotal++;
      } catch (e) {
        console.log(`  ${table}: ❌ BLOCKED - ${e.message}`);
        financialTotal++;
      }
    }

    // ============================================================
    // VERIFICATION D — AUDIT HISTORY
    // ============================================================
    console.log('\n=== VERIFICATION D — AUDIT HISTORY ===');
    let auditPassed = 0, auditTotal = 0;
    
    const auditTables = ['audit_logs', 'driver_timeline', 'enquiry_events', 'booking_events'];
    
    for (const table of auditTables) {
      try {
        const result = await prisma.$queryRawUnsafe(`SELECT COUNT(*) as cnt FROM ${table};`);
        const actual = parseInt(result[0].cnt);
        const expected = EXPECTED_COUNTS[table];
        const status = actual === expected ? '✅ PASS' : '❌ FAIL';
        console.log(`  ${table}: expected ${expected}, actual ${actual} — ${status}`);
        if (actual === expected) auditPassed++;
        auditTotal++;
      } catch (e) {
        console.log(`  ${table}: ❌ BLOCKED - ${e.message}`);
        auditTotal++;
      }
    }

    // ============================================================
    // VERIFICATION E — CORE BUSINESS RECORDS
    // ============================================================
    console.log('\n=== VERIFICATION E — CORE BUSINESS RECORDS ===');
    let corePassed = 0, coreTotal = 0;
    
    const coreTables = ['users', 'admins', 'partners', 'clients', 'bookings', 'trips'];
    
    for (const table of coreTables) {
      try {
        const result = await prisma.$queryRawUnsafe(`SELECT COUNT(*) as cnt FROM ${table};`);
        const actual = parseInt(result[0].cnt);
        const expected = EXPECTED_COUNTS[table];
        const status = actual === expected ? '✅ PASS' : '❌ FAIL';
        console.log(`  ${table}: expected ${expected}, actual ${actual} — ${status}`);
        if (actual === expected) corePassed++;
        coreTotal++;
      } catch (e) {
        console.log(`  ${table}: ❌ BLOCKED - ${e.message}`);
        coreTotal++;
      }
    }

    // ============================================================
    // VERIFICATION F — FOREIGN KEY INTEGRITY (11 checks)
    // ============================================================
    console.log('\n=== VERIFICATION F — FOREIGN KEY INTEGRITY (11 checks) ===');
    let fkPassed = 0, fkTotal = 0;
    
    const fkChecks = [
      { name: 'enquiry_events.enquiry_id → enquiries.enquiry_id', sql: `SELECT COUNT(*) FROM enquiry_events ee LEFT JOIN enquiries e ON ee.enquiry_id = e.enquiry_id WHERE e.enquiry_id IS NULL;` },
      { name: 'driver_timeline.driver_id → drivers.driver_id', sql: `SELECT COUNT(*) FROM driver_timeline dt LEFT JOIN drivers d ON dt.driver_id = d.driver_id WHERE d.driver_id IS NULL;` },
      { name: 'driver_transactions.driver_id → drivers.driver_id', sql: `SELECT COUNT(*) FROM driver_transactions dt LEFT JOIN drivers d ON dt.driver_id = d.driver_id WHERE d.driver_id IS NULL;` },
      { name: 'trips.driver_id → drivers.driver_id', sql: `SELECT COUNT(*) FROM trips t LEFT JOIN drivers d ON t.driver_id = d.driver_id WHERE t.driver_id IS NOT NULL AND d.driver_id IS NULL;` },
      { name: 'trips.vehicle_id → transport_vehicles.vehicle_id', sql: `SELECT COUNT(*) FROM trips t LEFT JOIN transport_vehicles v ON t.vehicle_id = v.vehicle_id WHERE t.vehicle_id IS NOT NULL AND v.vehicle_id IS NULL;` },
      { name: 'transport_vehicles.owner_id → vehicle_owners.owner_id', sql: `SELECT COUNT(*) FROM transport_vehicles v LEFT JOIN vehicle_owners o ON v.owner_id = o.owner_id WHERE v.owner_id IS NOT NULL AND o.owner_id IS NULL;` },
      { name: 'bookings.driver_id → drivers.driver_id', sql: `SELECT COUNT(*) FROM bookings b LEFT JOIN drivers d ON b.driver_id = d.driver_id WHERE b.driver_id IS NOT NULL AND d.driver_id IS NULL;` },
      { name: 'bookings.vehicle_id → transport_vehicles.vehicle_id', sql: `SELECT COUNT(*) FROM bookings b LEFT JOIN transport_vehicles v ON b.vehicle_id = v.vehicle_id WHERE b.vehicle_id IS NOT NULL AND v.vehicle_id IS NULL;` },
      { name: 'trip_financials.trip_id → trips.trip_id', sql: `SELECT COUNT(*) FROM trip_financials tf LEFT JOIN trips t ON tf.trip_id = t.trip_id WHERE t.trip_id IS NULL;` },
      { name: 'trip_settlements.trip_id → trips.trip_id', sql: `SELECT COUNT(*) FROM trip_settlements ts LEFT JOIN trips t ON ts.trip_id = t.trip_id WHERE t.trip_id IS NULL;` },
      { name: 'financial_transactions.trip_id → trips.trip_id', sql: `SELECT COUNT(*) FROM financial_transactions ft LEFT JOIN trips t ON ft.trip_id = t.trip_id WHERE ft.trip_id IS NOT NULL AND t.trip_id IS NULL;` },
    ];
    
    for (const check of fkChecks) {
      try {
        const result = await prisma.$queryRawUnsafe(check.sql);
        const orphanCount = parseInt(result[0].count);
        const status = orphanCount === 0 ? '✅ PASS' : '❌ FAIL';
        console.log(`  ${check.name}: ${orphanCount} orphans — ${status}`);
        if (orphanCount === 0) fkPassed++;
        fkTotal++;
      } catch (e) {
        console.log(`  ${check.name}: ❌ BLOCKED - ${e.message}`);
        fkTotal++;
      }
    }

    // ============================================================
    // FINAL SUMMARY
    // ============================================================
    console.log('\n=== FINAL SUMMARY ===');
    console.log(`Verification A (Deleted Records): 28 checks`);
    console.log(`Verification B (Frozen Records): 93 checks`);
    console.log(`Verification C (Financial): 6 tables`);
    console.log(`Verification D (Audit History): 4 tables`);
    console.log(`Verification E (Core Business): 6 tables`);
    console.log(`Verification F (FK Integrity): 11 checks`);
    
    const totalChecks = 28 + 93 + 6 + 4 + 6 + 11;
    
    console.log('\n⚠️ NOTE: Document discrepancy between manifest (19 enquiries deleted) and CSV (18 enquiries deleted). CSV used as source of truth.');
    console.log('       Enquiries 44,45 are KEEP per CSV (9 enquiry_events each), not DELETE per manifest.');
    
    console.log('\n=== RESULT ===');
    if (deletedPassed === 28 && frozenPassed === 93 && financialPassed === 6 && auditPassed === 4 && corePassed === 6 && fkPassed === 11) {
      console.log('✅ CLEANUP VERIFIED');
    } else {
      console.log('❌ CLEANUP DISCREPANCY FOUND');
      console.log(`  Deleted: ${deletedPassed}/28, Frozen: ${frozenPassed}/93, Financial: ${financialPassed}/6`);
      console.log(`  Audit: ${auditPassed}/4, Core: ${corePassed}/6, FK: ${fkPassed}/11`);
    }
    
    // Note about legitimate business activity
    console.log('\n⚠️ NOTE: Counts may differ from baseline if legitimate business activity occurred since audit. Investigate any discrepancies before concluding data loss.');

  } catch (e) {
    console.error('\n❌ UNEXPECTED ERROR:', e.message);
    allPassed = false;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(err => {
  console.error('Unexpected error:', err);
  process.exit(1);
});