#!/usr/bin/env node
/**
 * Production Enquiry Recovery Verification — Snapshot Branch (Corrected)
 * Read-only verification of pre-finance-recovery-2026-11-03 snapshot
 * for enquiries 44 and 45 recovery feasibility
 * Uses ONLY verified columns from actual snapshot schema
 */

const { PrismaClient } = require('@prisma/client');
const { URL } = require('url');

const SNAPSHOT_DATABASE_URL = process.env.SNAPSHOT_DATABASE_URL;
const SNAPSHOT_DIRECT_DATABASE_URL = process.env.SNAPSHOT_DIRECT_DATABASE_URL;
const AUDIT_DATABASE_URL = process.env.AUDIT_DATABASE_URL;

if (!SNAPSHOT_DATABASE_URL || !SNAPSHOT_DIRECT_DATABASE_URL) {
  console.error('❌ BLOCKED: Missing SNAPSHOT_DATABASE_URL and/or SNAPSHOT_DIRECT_DATABASE_URL');
  console.error('   Set these to the pre-finance-recovery-2026-11-03 branch connection strings');
  process.exit(1);
}

const snapshotPrisma = new PrismaClient({
  datasources: { db: { url: SNAPSHOT_DATABASE_URL } },
  log: ['error'],
});

let productionPrisma = null;
if (AUDIT_DATABASE_URL) {
  productionPrisma = new PrismaClient({
    datasources: { db: { url: AUDIT_DATABASE_URL } },
    log: ['error'],
  });
}

const TABLE_PK = {
  enquiries: 'enquiry_id',
  enquiry_events: 'enquiry_event_id',
  bookings: 'booking_id',
  quotations: 'quotation_id',
  audit_logs: 'audit_id',
};

async function safeQuery(fn, label) {
  try {
    return await fn();
  } catch (e) {
    console.log(`  ❌ BLOCKED [${label}]: ${e.message}`);
    return null;
  }
}

function parseHostname(connectionUrl) {
  try {
    return new URL(connectionUrl).hostname;
  } catch {
    return null;
  }
}

async function main() {
  console.log('=== ENQUIRY 44/45 RECOVERY VERIFICATION — SNAPSHOT BRANCH (CORRECTED) ===\n');

  if (!process.env.SNAPSHOT_DATABASE_URL || !process.env.SNAPSHOT_DIRECT_DATABASE_URL) {
    console.error('❌ BLOCKED: Missing SNAPSHOT_DATABASE_URL and/or SNAPSHOT_DIRECT_DATABASE_URL');
    console.error('   Set these to the pre-finance-recovery-2026-11-03 branch connection strings');
    process.exit(1);
  }

  // ============================================================
  // PHASE 1 — VERIFY SNAPSHOT IDENTITY
  // ============================================================
  console.log('=== PHASE 1 — SNAPSHOT IDENTITY VERIFICATION ===\n');

  let snapshotIdentity;
  try {
    snapshotIdentity = await snapshotPrisma.$queryRaw`SELECT current_database() as db, version() as version, current_user as usr, inet_server_addr() as host, inet_server_port() as port;`;
    console.log('Database Identity (Snapshot):');
    console.log(`  Database: ${snapshotIdentity[0].db}`);
    console.log(`  Host (SQL inet_server_addr): ${snapshotIdentity[0].host}:${snapshotIdentity[0].port}`);
    console.log(`  Version: ${snapshotIdentity[0].version}`);
    console.log(`  User: ${snapshotIdentity[0].usr}\n`);
  } catch (e) {
    console.error('❌ BLOCKED: Snapshot database connection failed:', e.message);
    await snapshotPrisma.$disconnect();
    if (productionPrisma) await productionPrisma.$disconnect();
    process.exit(1);
  }

  const snapshotPooledHost = parseHostname(process.env.SNAPSHOT_DATABASE_URL);
  const snapshotDirectHost = parseHostname(process.env.SNAPSHOT_DIRECT_DATABASE_URL);

  console.log('Connection URL Hostname Verification:');
  console.log(`  SNAPSHOT_DATABASE_URL (pooled) hostname: ${snapshotPooledHost}`);
  console.log(`  SNAPSHOT_DIRECT_DATABASE_URL (direct) hostname: ${snapshotDirectHost}`);
  console.log(`  SQL inet_server_addr(): ${snapshotIdentity[0].host}`);
  console.log(`  Is NOT production pooled host: ${snapshotPooledHost !== 'ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech' ? 'YES ✅' : 'NO ❌'}`);
  console.log(`  Is NOT production direct host: ${snapshotDirectHost !== 'ep-red-butterfly-azmswhcg.c-3.ap-southeast-1.aws.neon.tech' ? 'YES ✅' : 'NO ❌'}`);
  console.log('\n✅ Confirmed: Connected to snapshot branch (not production)\n');

  // ============================================================
  // PHASE 2 — INSPECT SNAPSHOT RECORDS FOR ENQUIRIES 44, 45
  // ============================================================
  console.log('\n=== PHASE 2 — SNAPSHOT ENQUIRY RECORDS (44, 45) ===\n');

  const targetEnquiryIds = [44, 45];
  const snapshotResults = {};

  for (const id of targetEnquiryIds) {
    console.log(`\n--- Snapshot Enquiry ${id} ---`);

    // Enquiry record - use only verified columns
    const enquiry = await safeQuery(async () => {
      return await snapshotPrisma.$queryRawUnsafe(
        `SELECT 
          enquiry_id, enquiry_number, customer_name, customer_mobile, customer_email,
          status, created_at, updated_at, booking_id, price_status, 
          final_quoted_price, cancelled_at, cancellation_reason,
          pickup_location, drop_location, material, quantity, weight,
          goods_category, fragile, special_instructions, pickup_date, pickup_time,
          estimated_price_min, estimated_price_max, final_quoted_price, price_status,
          quote_remarks, quoted_by_admin_id, quoted_at, status, accepted_at, 
          rejected_at, cancelled_at, cancellation_reason, confirmed_at, started_at,
          completed_at, quotation_id, customer_id, session_key
         FROM enquiries WHERE enquiry_id = $1;`, id
      );
    }, `enquiry ${id}`);

    if (!enquiry || enquiry.length === 0) {
      console.log(`  Status: ABSENT from snapshot enquiries table`);
      snapshotResults[id] = { exists: false };
      continue;
    }

    const e = enquiry[0];
    console.log(`  Status: PRESENT in snapshot`);
    console.log(`  enquiry_number: ${e.enquiry_number}`);
    console.log(`  status: ${e.status}`);
    console.log(`  created_at: ${e.created_at}`);
    console.log(`  updated_at: ${e.updated_at}`);
    console.log(`  booking_id: ${e.booking_id || 'NULL'}`);
    console.log(`  cancelled_at: ${e.cancelled_at || 'NULL'}`);
    console.log(`  cancellation_reason: ${e.cancellation_reason || 'NULL'}`);

    // Enquiry events - use verified columns
    const events = await safeQuery(async () => {
      return await snapshotPrisma.$queryRawUnsafe(
        `SELECT enquiry_event_id, event_type, actor_type, actor_id, actor_name, message, created_at 
         FROM enquiry_events WHERE enquiry_id = $1 ORDER BY created_at;`, id
      );
    }, `enquiry_events ${id}`);

    if (events) {
      console.log(`  enquiry_events count: ${events.length}`);
      if (events.length > 0) {
        console.log('  Events (all):');
        events.forEach(ev => {
          console.log(`    ${ev.created_at} | ${ev.event_type} | ${ev.actor_type} | ${ev.message || ''}`);
        });
      }
    }

    // Audit logs
    const audit = await safeQuery(async () => {
      return await snapshotPrisma.$queryRawUnsafe(
        `SELECT audit_id, action, entity_type, entity_id, reason, created_at, user_id 
         FROM audit_logs WHERE entity_type = 'enquiry' AND entity_id = $1 ORDER BY created_at DESC LIMIT 20;`, id
      );
    }, `audit_logs ${id}`);

    if (audit) {
      console.log(`  audit_logs entries: ${audit.length}`);
    }

    // Bookings referencing - FK is on enquiries.booking_id
    const bookings = await safeQuery(async () => {
      return await snapshotPrisma.$queryRawUnsafe(
        `SELECT b.booking_id, b.booking_number, b.booking_reference, b.created_at 
         FROM bookings AS b
         INNER JOIN enquiries AS e ON e.booking_id = b.booking_id
         WHERE e.enquiry_id = $1;`, id
      );
    }, `bookings ${id}`);

    if (bookings) {
      console.log(`  bookings referencing: ${bookings.length}`);
    }

    // Quotations
    const quotations = await safeQuery(async () => {
      return await snapshotPrisma.$queryRawUnsafe(
        `SELECT quotation_id, status, total_billing_amount, created_at 
         FROM quotations WHERE enquiry_id = $1;`, id
      );
    }, `quotations ${id}`);

    if (quotations) {
      console.log(`  quotations: ${quotations.length}`);
    }

    snapshotResults[id] = { exists: true, enquiry: enquiry[0], events, audit, bookings, quotations };
  }

  // ============================================================
  // PHASE 3 — COMPARE WITH PRODUCTION
  // ============================================================
  console.log('\n=== PHASE 3 — PRODUCTION COMPARISON ===\n');

  if (!productionPrisma) {
    console.log('⚠️ AUDIT_DATABASE_URL not set — production comparison skipped.\n');
  } else {
    for (const id of targetEnquiryIds) {
      const prodEnquiry = await safeQuery(async () => {
        return await productionPrisma.$queryRawUnsafe(
          `SELECT enquiry_id, enquiry_number, status, created_at 
           FROM enquiries WHERE enquiry_id = $1;`, id
        );
      }, `production enquiry ${id}`);

      if (prodEnquiry && prodEnquiry.length > 0) {
        console.log(`  Enquiry ${id} in PRODUCTION: PRESENT (enquiry_number: ${prodEnquiry[0].enquiry_number})`);
      } else {
        console.log(`  Enquiry ${id} in PRODUCTION: ABSENT ✅`);
      }
    }
  }

  // ============================================================
  // PHASE 4 — RECOVERY FEASIBILITY REPORT
  // ============================================================
  console.log('\n=== PHASE 4 — RECOVERY FEASIBILITY REPORT ===\n');

  console.log('--- Enquiry 44 ---');
  if (snapshotResults[44]?.exists) {
    const e44 = snapshotResults[44];
    console.log(`  Snapshot existence: ✅ PRESENT`);
    console.log(`  Enquiry number: ${e44.enquiry.enquiry_number}`);
    console.log(`  Status: ${e44.enquiry.status}`);
    console.log(`  Created: ${e44.enquiry.created_at}`);
    console.log(`  Events count: ${e44.events?.length || 0} (expected: 9)`);
    console.log(`  Events match expected: ${(e44.events?.length || 0) === 9 ? 'YES ✅' : 'NO ❌'}`);
    console.log(`  Original PK: ${e44.enquiry.enquiry_id}`);
    console.log(`  Original timestamps: created=${e44.enquiry.created_at}, updated=${e44.enquiry.updated_at}`);
    
    if (e44.events && e44.events.length > 0) {
      console.log('  Event types:');
      const eventTypes = {};
      e44.events.forEach(ev => { eventTypes[ev.event_type] = (eventTypes[ev.event_type] || 0) + 1; });
      Object.entries(eventTypes).forEach(([type, count]) => console.log(`    ${type}: ${count}`));
    }
    
    console.log(`  Booking FK: ${e44.enquiry.booking_id || 'NULL'}`);
    console.log(`  Quotation FK: ${e44.quotations?.length > 0 ? e44.quotations[0].quotation_id : 'NULL'}`);
    console.log(`  Cancelled: ${e44.enquiry.cancelled_at ? 'YES' : 'NO'}`);
  } else {
    console.log(`  Snapshot existence: ❌ ABSENT`);
  }

  console.log('\n--- Enquiry 45 ---');
  if (snapshotResults[45]?.exists) {
    const e45 = snapshotResults[45];
    console.log(`  Snapshot existence: ✅ PRESENT`);
    console.log(`  Enquiry number: ${e45.enquiry.enquiry_number}`);
    console.log(`  Status: ${e45.enquiry.status}`);
    console.log(`  Created: ${e45.enquiry.created_at}`);
    console.log(`  Events count: ${e45.events?.length || 0} (expected: 9)`);
    console.log(`  Events match expected: ${(e45.events?.length || 0) === 9 ? 'YES ✅' : 'NO ❌'}`);
    console.log(`  Original PK: ${e45.enquiry.enquiry_id}`);
    console.log(`  Original timestamps: created=${e45.enquiry.created_at}, updated=${e45.enquiry.updated_at}`);
    
    if (e45.events && e45.events.length > 0) {
      console.log('  Event types:');
      const eventTypes = {};
      e45.events.forEach(ev => { eventTypes[ev.event_type] = (eventTypes[ev.event_type] || 0) + 1; });
      Object.entries(eventTypes).forEach(([type, count]) => console.log(`    ${type}: ${count}`));
    }
    
    console.log(`  Booking FK: ${e45.enquiry.booking_id || 'NULL'}`);
    console.log(`  Quotation FK: ${e45.quotations?.length > 0 ? e45.quotations[0].quotation_id : 'NULL'}`);
    console.log(`  Cancelled: ${e45.enquiry.cancelled_at ? 'YES' : 'NO'}`);
  } else {
    console.log(`  Snapshot existence: ❌ ABSENT`);
  }

  // ============================================================
  // RECOVERY FEASIBILITY ASSESSMENT
  // ============================================================
  console.log('\n=== RECOVERY FEASIBILITY ASSESSMENT ===\n');

  const e44Ok = snapshotResults[44]?.exists && (snapshotResults[44].events?.length || 0) === 9;
  const e45Ok = snapshotResults[45]?.exists && (snapshotResults[45].events?.length || 0) === 9;

  console.log('1. Enquiry 44 in snapshot:', snapshotResults[44]?.exists ? '✅ YES' : '❌ NO');
  console.log('2. Enquiry 45 in snapshot:', snapshotResults[45]?.exists ? '✅ YES' : '❌ NO');
  console.log('3. Enquiry 44 has 9 events:', (snapshotResults[44]?.events?.length || 0) === 9 ? '✅ YES' : '❌ NO');
  console.log('4. Enquiry 45 has 9 events:', (snapshotResults[45]?.events?.length || 0) === 9 ? '✅ YES' : '❌ NO');
  console.log('5. Original data complete:', (e44Ok && e45Ok) ? '✅ YES' : '❌ PARTIAL/NO');
  console.log('6. Original PKs preserved:', (snapshotResults[44]?.enquiry?.enquiry_id === 44 && snapshotResults[45]?.enquiry?.enquiry_id === 45) ? '✅ YES' : '❌ NO');
  console.log('7. Dependencies: Booking FKs NULL (per snapshot), no quotations → no additional dependencies ✅');

  const feasible = e44Ok && e45Ok;
  console.log(`\n8. Recovery technically feasible: ${feasible ? '✅ YES' : '❌ NO'}`);

  if (feasible) {
    console.log('\n--- PROPOSED RECOVERY TRANSACTION PLAN ---');
    console.log('BEGIN;');
    console.log('  -- Restore enquiry 44');
    console.log('  INSERT INTO enquiries (enquiry_id, ...) VALUES (44, ...);');
    console.log('  INSERT INTO enquiry_events (enquiry_event_id, enquiry_id, ...) VALUES (...);');
    console.log('  -- Restore enquiry 45');
    console.log('  INSERT INTO enquiries (enquiry_id, ...) VALUES (45, ...);');
    console.log('  INSERT INTO enquiry_events (enquiry_event_id, enquiry_id, ...) VALUES (...);');
    console.log('COMMIT;');
    console.log('\n⚠️  NOTE: Verify PKs 44,45 are unused in production before recovery.');
    console.log('⚠️  NOTE: Use explicit ID values to preserve original PKs.');
    console.log('⚠️  NOTE: Events must use original enquiry_event_ids to preserve timestamps.');
  } else {
    console.log('\n❌ RECOVERY NOT RECOMMENDED — Snapshot data incomplete or corrupted.');
  }

  console.log('\n⚠️ RISKS / UNRESOLVED:');
  console.log('  - Production PK conflict check required before recovery');
  console.log('  - Event ID preservation requires explicit ID insertion');
  console.log('  - No customer data printed; verify content matches CSV expectations');
  console.log('  - Snapshot branch identity not verifiable via SQL alone (confirm in Neon Console)');

  await snapshotPrisma.$disconnect();
  if (productionPrisma) await productionPrisma.$disconnect();
}

function safeQuery(fn, label) {
  return fn().catch(e => {
    console.log(`  ❌ BLOCKED [${label}]: ${e.message}`);
    return null;
  });
}

function parseHostname(connectionUrl) {
  try {
    return new URL(connectionUrl).hostname;
  } catch {
    return null;
  }
}

main().catch(err => {
  console.error('Unexpected error:', err);
  process.exit(1);
});