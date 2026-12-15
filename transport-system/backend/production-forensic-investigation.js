#!/usr/bin/env node
/**
 * Production Data Integrity Forensic Investigation
 * Read-only deep-dive into specific discrepancies
 */

const { PrismaClient } = require('@prisma/client');

const DATABASE_URL = process.env.AUDIT_DATABASE_URL;
const DIRECT_DATABASE_URL = process.env.AUDIT_DIRECT_DATABASE_URL;

if (!DATABASE_URL || !DIRECT_DATABASE_URL) {
  console.error('❌ BLOCKED: Missing AUDIT_DATABASE_URL and/or AUDIT_DIRECT_DATABASE_URL');
  process.exit(1);
}

const prisma = new PrismaClient({
  datasources: { db: { url: DATABASE_URL } },
  log: ['error'],
});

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
  console.log('=== PRODUCTION DATA INTEGRITY FORENSIC INVESTIGATION ===\n');

  try {
    // ============================================================
    // DATABASE IDENTITY
    // ============================================================
    console.log('=== DATABASE IDENTITY ===');
    const dbInfo = await prisma.$queryRaw`SELECT current_database() as db, version() as version, current_user as usr, inet_server_addr() as host, inet_server_port() as port;`;
    console.log(`Database: ${dbInfo[0].db}`);
    console.log(`Host: ${dbInfo[0].host}:${dbInfo[0].port}`);
    console.log(`Version: ${dbInfo[0].version}`);
    console.log(`User: ${dbInfo[0].usr}\n`);

    // ============================================================
    // ISSUE 1 — ENQUIRY DISCREPANCIES
    // ============================================================
    console.log('\n=== ISSUE 1 — ENQUIRY DISCREPANCIES ===');
    
    const disputedEnquiryIds = [13, 44, 45];
    
    for (const id of disputedEnquiryIds) {
      console.log(`\n--- Enquiry ${id} ---`);
      
      // Check existence and full record
      const enquiry = await prisma.$queryRawUnsafe(
        `SELECT * FROM enquiries WHERE enquiry_id = $1;`, id
      );
      
      if (enquiry.length === 0) {
        console.log(`  Status: ABSENT from enquiries table`);
      } else {
        console.log(`  Status: PRESENT in enquiries table`);
        console.log(`  enquiry_number: ${enquiry[0].enquiry_number}`);
        console.log(`  customer_name: ${enquiry[0].customer_name}`);
        console.log(`  status: ${enquiry[0].status}`);
        console.log(`  created_at: ${enquiry[0].created_at}`);
        console.log(`  updated_at: ${enquiry[0].updated_at}`);
      }
      
      // Check enquiry_events
      const events = await prisma.$queryRawUnsafe(
        `SELECT enquiry_event_id, event_type, actor_type, actor_id, created_at, description 
         FROM enquiry_events WHERE enquiry_id = $1 ORDER BY created_at;`, id
      );
      console.log(`  enquiry_events count: ${events.length}`);
      if (events.length > 0) {
        console.log('  Events (latest 5):');
        events.slice(-5).forEach(e => {
          console.log(`    ${e.created_at} | ${e.event_type} | ${e.actor_type} | ${e.description || ''}`);
        });
      }
      
      // Check audit_logs for this enquiry
      const audit = await prisma.$queryRawUnsafe(
        `SELECT audit_id, action, entity_type, entity_id, created_at, user_id 
         FROM audit_logs WHERE entity_type = 'enquiry' AND entity_id = $1 ORDER BY created_at DESC LIMIT 10;`, id
      );
      console.log(`  audit_logs entries: ${audit.length}`);
      if (audit.length > 0) {
        audit.forEach(a => console.log(`    ${a.created_at} | ${a.action} | user:${a.user_id}`));
      }
      
      // Check bookings referencing this enquiry
      const bookings = await prisma.$queryRawUnsafe(
        `SELECT booking_id, booking_number, created_at FROM bookings WHERE enquiry_id = $1;`, id
      );
      console.log(`  bookings referencing: ${bookings.length}`);
      
      // Check for soft-delete column
      const hasDeletedAt = await prisma.$queryRawUnsafe(
        `SELECT column_name FROM information_schema.columns WHERE table_name = 'enquiries' AND column_name = 'deleted_at';`
      );
      console.log(`  Soft-delete (deleted_at): ${hasDeletedAt.length > 0 ? 'EXISTS' : 'NOT EXIST'}`);
      if (hasDeletedAt.length > 0) {
        const deletedAt = await prisma.$queryRawUnsafe(`SELECT deleted_at FROM enquiries WHERE enquiry_id = $1;`, id);
        console.log(`    deleted_at value: ${deletedAt[0]?.deleted_at || 'NULL'}`);
      }
    }

    // ============================================================
    // ISSUE 2 — FINANCIAL FOREIGN-KEY ORPHANS
    // ============================================================
    console.log('\n=== ISSUE 2 — FINANCIAL FOREIGN-KEY ORPHANS ===');
    
    // trip_financials orphans
    console.log('\n--- trip_financials orphans (trip_id not in trips) ---');
    const tfOrphans = await prisma.$queryRawUnsafe(`
      SELECT tf.trip_financial_id, tf.trip_id, tf.booking_id, tf.status, tf.created_at, tf.updated_at
      FROM trip_financials tf
      LEFT JOIN trips t ON tf.trip_id = t.trip_id
      WHERE t.trip_id IS NULL AND tf.trip_id IS NOT NULL;
    `);
    console.log(`Total orphan trip_financials: ${tfOrphans.length}`);
    tfOrphans.forEach(f => {
      console.log(`  trip_financial_id: ${f.trip_financial_id} | trip_id: ${f.trip_id} | booking_id: ${f.booking_id} | status: ${f.status} | created: ${f.created_at}`);
    });
    
    // Check if referenced trips exist in audit or archive
    for (const f of tfOrphans) {
      const audit = await prisma.$queryRawUnsafe(
        `SELECT audit_id, action, entity_type, created_at FROM audit_logs WHERE entity_type = 'trip' AND entity_id = $1 ORDER BY created_at DESC LIMIT 5;`, f.trip_id
      );
      console.log(`    trip_id ${f.trip_id} audit_logs: ${audit.length} entries`);
      if (audit.length > 0) audit.forEach(a => console.log(`      ${a.created_at} | ${a.action}`));
    }
    
    // trip_settlements orphans
    console.log('\n--- trip_settlements orphans (trip_id not in trips) ---');
    const tsOrphans = await prisma.$queryRawUnsafe(`
      SELECT ts.settlement_id, ts.trip_id, ts.booking_id, ts.driver_settlement_status, ts.created_at, ts.updated_at
      FROM trip_settlements ts
      LEFT JOIN trips t ON ts.trip_id = t.trip_id
      WHERE t.trip_id IS NULL AND ts.trip_id IS NOT NULL;
    `);
    console.log(`Total orphan trip_settlements: ${tsOrphans.length}`);
    tsOrphans.forEach(s => {
      console.log(`  settlement_id: ${s.settlement_id} | trip_id: ${s.trip_id} | booking_id: ${s.booking_id} | status: ${s.driver_settlement_status} | created: ${s.created_at}`);
    });
    
    for (const s of tsOrphans) {
      const audit = await prisma.$queryRawUnsafe(
        `SELECT audit_id, action, entity_type, created_at FROM audit_logs WHERE entity_type = 'trip' AND entity_id = $1 ORDER BY created_at DESC LIMIT 5;`, s.trip_id
      );
      console.log(`    trip_id ${s.trip_id} audit_logs: ${audit.length} entries`);
      if (audit.length > 0) audit.forEach(a => console.log(`      ${a.created_at} | ${a.action}`));
    }
    
    // Check if any other tables reference these financial records
    console.log('\n--- Cross-references for orphan financial records ---');
    for (const f of tfOrphans) {
      const ftRefs = await prisma.$queryRawUnsafe(
        `SELECT COUNT(*) as cnt FROM financial_transactions WHERE trip_financial_id = $1;`, f.trip_financial_id
      );
      console.log(`  trip_financials ${f.trip_financial_id} referenced by financial_transactions: ${ftRefs[0].cnt}`);
    }
    for (const s of tsOrphans) {
      const ftRefs = await prisma.$queryRawUnsafe(
        `SELECT COUNT(*) as cnt FROM financial_transactions WHERE trip_id = $1;`, s.trip_id
      );
      console.log(`  trip_id ${s.trip_id} referenced by financial_transactions: ${ftRefs[0].cnt}`);
    }

    // ============================================================
    // ISSUE 3 — HISTORICAL COUNT DIFFERENCES
    // ============================================================
    console.log('\n=== ISSUE 3 — HISTORICAL COUNT DIFFERENCES WITH TIMESTAMPS ===');
    
    const countTables = [
      { table: 'financial_transactions', pk: 'transaction_id', baseline: 37, current: 45 },
      { table: 'trip_financials', pk: 'trip_financial_id', baseline: 20, current: 37 },
      { table: 'driver_transactions', pk: 'transaction_id', baseline: 38, current: 38 },
      { table: 'trip_settlements', pk: 'settlement_id', baseline: 10, current: 12 },
      { table: 'invoices', pk: 'invoice_id', baseline: 3, current: 3 },
      { table: 'commission_records', pk: 'commission_id', baseline: 6, current: 6 },
      { table: 'audit_logs', pk: 'audit_id', baseline: 124, current: 295 },
      { table: 'driver_timeline', pk: 'event_id', baseline: 58, current: 58 },
      { table: 'enquiry_events', pk: 'enquiry_event_id', baseline: 12365, current: 12507 },
      { table: 'booking_events', pk: 'booking_event_id', baseline: 33, current: 38 },
      { table: 'users', pk: 'user_id', baseline: 73, current: 128 },
      { table: 'admins', pk: 'admin_id', baseline: 1, current: 1 },
      { table: 'partners', pk: 'partner_id', baseline: 5, current: 5 },
      { table: 'clients', pk: 'client_id', baseline: 1, current: 1 },
      { table: 'bookings', pk: 'booking_id', baseline: 20, current: 34 },
      { table: 'trips', pk: 'trip_id', baseline: 33, current: 53 },
    ];
    
    console.log('\n--- New records since baseline (by created_at) ---');
    for (const t of countTables) {
      if (t.current > t.baseline) {
        try {
          // Find created_at column
          const col = await prisma.$queryRawUnsafe(
            `SELECT column_name FROM information_schema.columns WHERE table_name = $1 AND column_name IN ('created_at', 'createdat', 'created');`, t.table
          );
          if (col.length > 0) {
            const createdCol = col[0].column_name;
            const newRecords = await prisma.$queryRawUnsafe(
              `SELECT ${t.pk}, ${createdCol} FROM ${t.table} ORDER BY ${createdCol} DESC LIMIT 20;`, 
            );
            console.log(`\n  ${t.table}: +${t.current - t.baseline} records (baseline: ${t.baseline}, current: ${t.current})`);
            console.log(`  Latest ${Math.min(5, newRecords.length)} records:`);
            newRecords.slice(0, 5).forEach(r => console.log(`    ${r[t.pk]} | ${r[createdCol]}`));
          } else {
            console.log(`\n  ${t.table}: +${t.current - t.baseline} records (no created_at column found)`);
          }
        } catch (e) {
          console.log(`\n  ${t.table}: +${t.current - t.baseline} records (query error: ${e.message})`);
        }
      }
    }

    // ============================================================
    // ISSUE 4 — PRODUCTION BRANCH CONFIRMATION
    // ============================================================
    console.log('\n=== ISSUE 4 — PRODUCTION BRANCH CONFIRMATION ===');
    console.log(`Database: ${dbInfo[0].db}`);
    console.log(`Host: ${dbInfo[0].host}:${dbInfo[0].port}`);
    console.log(`Expected: ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech`);
    console.log(`Match: ${dbInfo[0].host && dbInfo[0].host.includes('ep-red-butterfly-azmswhcg-pooler') ? 'YES' : 'NO'}`);
    console.log('\n⚠️ NOTE: SQL cannot determine Neon branch name. Branch identity must be confirmed in Neon Console.');
    console.log('   Verify in Neon Console → Project → Branches that this host corresponds to "production" / "br-round-sunset-azup1k92".');

    // ============================================================
    // ADDITIONAL: Trip ID analysis for orphans
    // ============================================================
    console.log('\n=== ADDITIONAL: Trip ID analysis for orphans ===');
    const tfOrphanTrips = (await prisma.$queryRawUnsafe(`
      SELECT DISTINCT trip_id FROM trip_financials tf LEFT JOIN trips t ON tf.trip_id = t.trip_id WHERE t.trip_id IS NULL AND tf.trip_id IS NOT NULL;
    `)).map(r => r.trip_id);
    
    const tsOrphanTrips = (await prisma.$queryRawUnsafe(`
      SELECT DISTINCT trip_id FROM trip_settlements ts LEFT JOIN trips t ON ts.trip_id = t.trip_id WHERE t.trip_id IS NULL AND ts.trip_id IS NOT NULL;
    `)).map(r => r.trip_id);
    
    console.log(`Unique orphan trip_ids in trip_financials: [${tfOrphanTrips.join(', ')}]`);
    console.log(`Unique orphan trip_ids in trip_settlements: [${tsOrphanTrips.join(', ')}]`);
    
    // Check if these trip IDs exist anywhere else
    for (const tid of [...new Set([...tfOrphanTrips, ...tsOrphanTrips])]) {
      const inBookings = await prisma.$queryRawUnsafe(`SELECT booking_id FROM bookings WHERE trip_id = $1;`, tid);
      const inTrips = await prisma.$queryRawUnsafe(`SELECT trip_id FROM trips WHERE trip_id = $1;`, tid);
      const inTripFinancials = await prisma.$queryRawUnsafe(`SELECT trip_financial_id FROM trip_financials WHERE trip_id = $1;`, tid);
      const inTripSettlements = await prisma.$queryRawUnsafe(`SELECT settlement_id FROM trip_settlements WHERE trip_id = $1;`, tid);
      const inFinancialTxns = await prisma.$queryRawUnsafe(`SELECT transaction_id FROM financial_transactions WHERE trip_id = $1;`, tid);
      const inAudit = await prisma.$queryRawUnsafe(`SELECT COUNT(*) as cnt FROM audit_logs WHERE entity_type = 'trip' AND entity_id = $1;`, tid);
      
      console.log(`  trip_id ${tid}: trips=${inTrips.length}, bookings=${inBookings.length}, trip_financials=${inTripFinancials.length}, trip_settlements=${inTripSettlements.length}, financial_txns=${inFinancialTxns.length}, audit_logs=${inAudit[0].cnt}`);
    }

  } catch (e) {
    console.error('\n❌ ERROR:', e.message);
    console.error(e.stack);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(err => {
  console.error('Unexpected error:', err);
  process.exit(1);
});