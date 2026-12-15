#!/usr/bin/env node
/**
 * Production Data Integrity Forensic Investigation v3
 * Read-only deep-dive with correct column mappings and qualified SQL
 */

const { PrismaClient } = require('@prisma/client');
const { URL } = require('url');

const DATABASE_URL = process.env.AUDIT_DATABASE_URL;
const DIRECT_DATABASE_URL = process.env.AUDIT_DIRECT_DATABASE_URL;

if (!DATABASE_URL || !DIRECT_DATABASE_URL) {
  console.error('❌ BLOCKED: Missing AUDIT_DATABASE_URL and/or AUDIT_DIRECT_DATABASE_URL');
  console.error('   Get these from Render Dashboard → Environment Variables or Neon Console');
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

const COLUMNS = {
  enquiries: ['enquiry_id', 'enquiry_number', 'customer_name', 'status', 'created_at', 'updated_at', 'booking_id'],
  enquiry_events: ['enquiry_event_id', 'event_type', 'actor_type', 'actor_id', 'actor_name', 'message', 'created_at'],
  audit_logs: ['audit_id', 'action', 'entity_type', 'entity_id', 'reason', 'created_at', 'user_id'],
  bookings: ['booking_id', 'booking_number', 'booking_reference', 'created_at'],
  trips: ['trip_id', 'trip_number', 'trip_status', 'created_at', 'updated_at'],
  trip_financials: ['trip_financial_id', 'trip_id', 'booking_id', 'status', 'notes', 'created_at', 'updated_at'],
  trip_settlements: ['settlement_id', 'trip_id', 'booking_id', 'driver_settlement_status', 'driver_settlement_notes', 'owner_settlement_notes', 'created_at', 'updated_at'],
  financial_transactions: ['transaction_id', 'trip_financial_id', 'trip_id', 'booking_id', 'transaction_type', 'amount', 'notes', 'purpose', 'created_at', 'updated_at'],
};

function parseHostname(connectionUrl) {
  try {
    return new URL(connectionUrl).hostname;
  } catch {
    return null;
  }
}

async function safeQuery(fn, label) {
  try {
    return await fn();
  } catch (e) {
    console.log(`  ❌ BLOCKED [${label}]: ${e.message}`);
    return null;
  }
}

async function main() {
  console.log('=== PRODUCTION DATA INTEGRITY FORENSIC INVESTIGATION v3 ===\n');

  if (!process.env.AUDIT_DATABASE_URL || !process.env.AUDIT_DIRECT_DATABASE_URL) {
    console.error('❌ BLOCKED: Missing AUDIT_DATABASE_URL and/or AUDIT_DIRECT_DATABASE_URL');
    process.exit(1);
  }

  const prisma = new PrismaClient({
    datasources: { db: { url: process.env.AUDIT_DATABASE_URL } },
    log: ['error'],
  });

  let databaseIdentity;
  try {
    databaseIdentity = await prisma.$queryRaw`SELECT current_database() as db, version() as version, current_user as usr, inet_server_addr() as host, inet_server_port() as port;`;
    console.log('=== DATABASE IDENTITY ===');
    console.log(`Database: ${databaseIdentity[0].db}`);
    console.log(`SQL inet_server_addr(): ${databaseIdentity[0].host}:${databaseIdentity[0].port}`);
    console.log(`Version: ${databaseIdentity[0].version}`);
    console.log(`User: ${databaseIdentity[0].usr}\n`);
  } catch (e) {
    console.error('❌ BLOCKED: Database connection failed:', e.message);
    await prisma.$disconnect();
    process.exit(1);
  }

  // Parse hostnames from connection URLs
  const pooledHostname = parseHostname(process.env.AUDIT_DATABASE_URL);
  const directHostname = parseHostname(process.env.AUDIT_DIRECT_DATABASE_URL);
  const expectedPooledHostname = 'ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech';

  console.log('=== CONNECTION URL HOSTNAME VERIFICATION ===');
  console.log(`AUDIT_DATABASE_URL hostname: ${pooledHostname}`);
  console.log(`AUDIT_DIRECT_DATABASE_URL hostname: ${directHostname}`);
  console.log(`Expected production pooled hostname: ${expectedPooledHostname}`);
  console.log(`Pooled URL matches expected: ${pooledHostname === expectedPooledHostname ? 'YES' : 'NO'}`);
  console.log(`SQL inet_server_addr(): ${databaseIdentity[0].host}`);
  console.log(`SQL host matches pooled URL: ${databaseIdentity[0].host && pooledHostname && databaseIdentity[0].host === pooledHostname ? 'YES' : 'NO'}`);
  console.log('\n⚠️ SQL cannot determine Neon branch name. Verify in Neon Console → Branches that this host = "production" / "br-round-sunset-azup1k92".\n');

  // ============================================================
  // ISSUE 1 — ENQUIRY DISCREPANCIES (13, 44, 45)
  // ============================================================
  console.log('\n=== ISSUE 1 — ENQUIRY DISCREPANCIES (13, 44, 45) ===\n');

  const disputedEnquiryIds = [13, 44, 45];

  for (const id of disputedEnquiryIds) {
    console.log(`\n--- Enquiry ${id} ---`);

    // Enquiry record
    const enquiry = await safeQuery(async () => {
      return await prisma.$queryRawUnsafe(
        `SELECT ${COLUMNS.enquiries.join(', ')} FROM enquiries WHERE enquiry_id = $1;`, id
      );
    }, `enquiry ${id}`);

    if (!enquiry || enquiry.length === 0) {
      console.log(`  Status: ABSENT from enquiries table`);
    } else {
      console.log(`  Status: PRESENT`);
      console.log(`  enquiry_number: ${enquiry[0].enquiry_number}`);
      console.log(`  status: ${enquiry[0].status}`);
      console.log(`  created_at: ${enquiry[0].created_at}`);
      console.log(`  updated_at: ${enquiry[0].updated_at}`);
      console.log(`  booking_id (FK to bookings): ${enquiry[0].booking_id || 'NULL'}`);
    }

    // Enquiry events
    const events = await safeQuery(async () => {
      return await prisma.$queryRawUnsafe(
        `SELECT ${COLUMNS.enquiry_events.join(', ')} FROM enquiry_events WHERE enquiry_id = $1 ORDER BY created_at;`, id
      );
    }, `enquiry_events ${id}`);

    if (events) {
      console.log(`  enquiry_events count: ${events.length}`);
      if (events.length > 0) {
        console.log('  Events (latest 5):');
        events.slice(-5).forEach(e => {
          console.log(`    ${e.created_at} | ${e.event_type} | ${e.actor_type} | ${e.message || ''}`);
        });
      }
    }

    // Audit logs for this enquiry
    const audit = await safeQuery(async () => {
      return await prisma.$queryRawUnsafe(
        `SELECT ${COLUMNS.audit_logs.join(', ')} FROM audit_logs WHERE entity_type = 'enquiry' AND entity_id = $1 ORDER BY created_at DESC LIMIT 10;`, id
      );
    }, `audit_logs ${id}`);

    if (audit) {
      console.log(`  audit_logs entries: ${audit.length}`);
      if (audit.length > 0) {
        audit.forEach(a => console.log(`    ${a.created_at} | ${a.action} | reason: ${a.reason || 'NULL'} | user:${a.user_id}`));
      }
    }

    // Bookings referencing this enquiry via enquiries.booking_id
    const bookings = await safeQuery(async () => {
      return await prisma.$queryRawUnsafe(
        `SELECT b.${COLUMNS.bookings.join(', b.')} 
         FROM bookings AS b
         INNER JOIN enquiries AS e ON e.booking_id = b.booking_id
         WHERE e.enquiry_id = $1;`, id
      );
    }, `bookings referencing enquiry ${id}`);

    if (bookings) {
      console.log(`  bookings referencing this enquiry: ${bookings.length}`);
      if (bookings.length > 0) {
        bookings.forEach(b => console.log(`    booking_id: ${b.booking_id} | booking_number: ${b.booking_number} | created_at: ${b.created_at}`));
      }
    }

    // Soft-delete check
    const hasDeletedAt = await safeQuery(async () => {
      return await prisma.$queryRawUnsafe(
        `SELECT column_name FROM information_schema.columns WHERE table_name = 'enquiries' AND column_name = 'deleted_at';`
      );
    }, `deleted_at check`);

    if (hasDeletedAt) {
      console.log(`  Soft-delete (deleted_at): ${hasDeletedAt.length > 0 ? 'EXISTS' : 'NOT EXIST'}`);
      if (hasDeletedAt.length > 0) {
        const deletedAt = await safeQuery(async () => {
          return await prisma.$queryRawUnsafe(`SELECT deleted_at FROM enquiries WHERE enquiry_id = $1;`, id);
        }, `deleted_at value`);
        if (deletedAt) console.log(`    deleted_at value: ${deletedAt[0]?.deleted_at || 'NULL'}`);
      }
    }
  }

  // ============================================================
  // ISSUE 2 — FINANCIAL FOREIGN-KEY ORPHANS
  // ============================================================
  console.log('\n=== ISSUE 2 — FINANCIAL FOREIGN-KEY ORPHANS ===\n');

  // trip_financials orphans (qualified columns)
  console.log('\n--- trip_financials orphans (tf.trip_id not in trips) ---');
  const tfOrphans = await safeQuery(async () => {
    return await prisma.$queryRawUnsafe(`
      SELECT ${COLUMNS.trip_financials.map(c => `tf.${c}`).join(', ')}
      FROM trip_financials AS tf
      LEFT JOIN trips AS t ON t.trip_id = tf.trip_id
      WHERE t.trip_id IS NULL AND tf.trip_id IS NOT NULL;
    `);
  }, 'trip_financials orphans');

  if (tfOrphans) {
    console.log(`Total orphan trip_financials: ${tfOrphans.length}`);
    tfOrphans.forEach(f => {
      console.log(`  trip_financial_id: ${f.trip_financial_id} | trip_id: ${f.trip_id} | booking_id: ${f.booking_id} | status: ${f.status} | notes: ${f.notes || 'NULL'} | created: ${f.created_at}`);
    });

    for (const f of tfOrphans) {
      const audit = await safeQuery(async () => {
        return await prisma.$queryRawUnsafe(
          `SELECT ${COLUMNS.audit_logs.join(', ')} FROM audit_logs WHERE entity_type = 'trip' AND entity_id = $1 ORDER BY created_at DESC LIMIT 5;`, f.trip_id
        );
      }, `audit trip ${f.trip_id}`);

      if (audit) {
        console.log(`    trip_id ${f.trip_id} audit_logs: ${audit.length} entries`);
        if (audit.length > 0) audit.forEach(a => console.log(`      ${a.created_at} | ${a.action} | reason: ${a.reason || 'NULL'}`));
      }
    }
  }

  // trip_settlements orphans (qualified columns)
  console.log('\n--- trip_settlements orphans (ts.trip_id not in trips) ---');
  const tsOrphans = await safeQuery(async () => {
    return await prisma.$queryRawUnsafe(`
      SELECT ${COLUMNS.trip_settlements.map(c => `ts.${c}`).join(', ')}
      FROM trip_settlements AS ts
      LEFT JOIN trips AS t ON t.trip_id = ts.trip_id
      WHERE t.trip_id IS NULL AND ts.trip_id IS NOT NULL;
    `);
  }, 'trip_settlements orphans');

  if (tsOrphans) {
    console.log(`Total orphan trip_settlements: ${tsOrphans.length}`);
    tsOrphans.forEach(s => {
      console.log(`  settlement_id: ${s.settlement_id} | trip_id: ${s.trip_id} | booking_id: ${s.booking_id} | driver_status: ${s.driver_settlement_status} | driver_notes: ${s.driver_settlement_notes || 'NULL'} | owner_notes: ${s.owner_settlement_notes || 'NULL'} | created: ${s.created_at}`);
    });

    for (const s of tsOrphans) {
      const audit = await safeQuery(async () => {
        return await prisma.$queryRawUnsafe(
          `SELECT ${COLUMNS.audit_logs.join(', ')} FROM audit_logs WHERE entity_type = 'trip' AND entity_id = $1 ORDER BY created_at DESC LIMIT 5;`, s.trip_id
        );
      }, `audit trip ${s.trip_id}`);

      if (audit) {
        console.log(`    trip_id ${s.trip_id} audit_logs: ${audit.length} entries`);
        if (audit.length > 0) audit.forEach(a => console.log(`      ${a.created_at} | ${a.action} | reason: ${a.reason || 'NULL'}`));
      }
    }

    // Cross-references
    console.log('\n--- Cross-references for orphan financial records ---');
    for (const f of tfOrphans) {
      const refs = await safeQuery(async () => {
        return await prisma.$queryRawUnsafe(
          `SELECT COUNT(*) as cnt FROM financial_transactions WHERE trip_financial_id = $1;`, f.trip_financial_id
        );
      }, `ft refs ${f.trip_financial_id}`);

      if (refs) console.log(`  trip_financials ${f.trip_financial_id} → financial_transactions: ${refs[0].cnt}`);
    }
    for (const s of tsOrphans) {
      const refs = await safeQuery(async () => {
        return await prisma.$queryRawUnsafe(
          `SELECT COUNT(*) as cnt FROM financial_transactions WHERE trip_id = $1;`, s.trip_id
        );
      }, `ft refs trip ${s.trip_id}`);

      if (refs) console.log(`  trip_id ${s.trip_id} → financial_transactions: ${refs[0].cnt}`);
    }
  }

  // ============================================================
  // ISSUE 3 — HISTORICAL COUNT DIFFERENCES
  // ============================================================
  console.log('\n=== ISSUE 3 — HISTORICAL COUNT DIFFERENCES ===\n');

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
        const col = await safeQuery(async () => {
          return await prisma.$queryRawUnsafe(
            `SELECT column_name FROM information_schema.columns WHERE table_name = $1 AND column_name IN ('created_at', 'createdat', 'created');`, t.table
          );
        }, `created_at check ${t.table}`);

        if (col && col.length > 0) {
          const createdCol = col[0].column_name;
          const newRecords = await safeQuery(async () => {
            return await prisma.$queryRawUnsafe(
              `SELECT ${t.pk}, ${createdCol} FROM ${t.table} ORDER BY ${createdCol} DESC LIMIT 20;`
            );
          }, `new records ${t.table}`);

          if (newRecords) {
            console.log(`\n  ${t.table}: +${t.current - t.baseline} (baseline: ${t.baseline}, current: ${t.current})`);
            console.log(`  Latest ${Math.min(5, newRecords.length)}:`);
            newRecords.slice(0, 5).forEach(r => console.log(`    ${r[t.pk]} | ${r[createdCol]}`));
          }
        } else {
          console.log(`\n  ${t.table}: +${t.current - t.baseline} (no created_at column)`);
        }
      } catch (e) {
        console.log(`\n  ${t.table}: +${t.current - t.baseline} (error: ${e.message})`);
      }
    }
  }

  // ============================================================
  // ISSUE 4 — PRODUCTION BRANCH CONFIRMATION
  // ============================================================
  console.log('\n=== ISSUE 4 — PRODUCTION BRANCH CONFIRMATION ===');
  console.log(`Database: ${databaseIdentity[0].db}`);
  console.log(`SQL inet_server_addr(): ${databaseIdentity[0].host}:${databaseIdentity[0].port}`);
  console.log(`Connection URL (pooled) hostname: ${parseHostname(process.env.AUDIT_DATABASE_URL)}`);
  console.log(`Connection URL (direct) hostname: ${parseHostname(process.env.AUDIT_DIRECT_DATABASE_URL)}`);
  console.log(`Expected pooled hostname: ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech`);
  console.log(`Pooled URL matches expected: ${parseHostname(process.env.AUDIT_DATABASE_URL) === 'ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech' ? 'YES' : 'NO'}`);
  console.log(`SQL host matches pooled URL: ${databaseIdentity[0].host && parseHostname(process.env.AUDIT_DATABASE_URL) && databaseIdentity[0].host === parseHostname(process.env.AUDIT_DATABASE_URL) ? 'YES' : 'NO'}`);
  console.log('\n⚠️ SQL cannot determine Neon branch name. Verify in Neon Console → Branches that this host = "production" / "br-round-sunset-azup1k92".\n');

  // ============================================================
  // ADDITIONAL: Orphan trip_id cross-analysis
  // ============================================================
  console.log('\n=== ADDITIONAL: Orphan Trip ID Cross-Analysis ===');
  const tfOrphanTrips = (await safeQuery(async () => {
    return await prisma.$queryRawUnsafe(`
      SELECT DISTINCT tf.trip_id
      FROM trip_financials AS tf
      LEFT JOIN trips AS t ON t.trip_id = tf.trip_id
      WHERE t.trip_id IS NULL AND tf.trip_id IS NOT NULL;
    `);
  }, 'tf orphan trips')) || [];

  const tsOrphanTrips = (await safeQuery(async () => {
    return await prisma.$queryRawUnsafe(`
      SELECT DISTINCT ts.trip_id
      FROM trip_settlements AS ts
      LEFT JOIN trips AS t ON t.trip_id = ts.trip_id
      WHERE t.trip_id IS NULL AND ts.trip_id IS NOT NULL;
    `);
  }, 'ts orphan trips')) || [];

  const tfTripIds = tfOrphanTrips.map(r => r.trip_id);
  const tsTripIds = tsOrphanTrips.map(r => r.trip_id);
  console.log(`Unique orphan trip_ids in trip_financials: [${tfTripIds.join(', ')}]`);
  console.log(`Unique orphan trip_ids in trip_settlements: [${tsTripIds.join(', ')}]`);

  for (const tid of [...new Set([...tfTripIds, ...tsTripIds])]) {
    const inBookings = await safeQuery(async () => {
      return await prisma.$queryRawUnsafe(`SELECT ${COLUMNS.bookings.join(', ')} FROM bookings WHERE trip_id = $1;`, tid);
    }, `bookings ${tid}`);

    const inTrips = await safeQuery(async () => {
      return await prisma.$queryRawUnsafe(`SELECT ${COLUMNS.trips.join(', ')} FROM trips WHERE trip_id = $1;`, tid);
    }, `trips ${tid}`);

    const inTF = await safeQuery(async () => {
      return await prisma.$queryRawUnsafe(`SELECT ${COLUMNS.trip_financials.join(', ')} FROM trip_financials WHERE trip_id = $1;`, tid);
    }, `tf ${tid}`);

    const inTS = await safeQuery(async () => {
      return await prisma.$queryRawUnsafe(`SELECT ${COLUMNS.trip_settlements.join(', ')} FROM trip_settlements WHERE trip_id = $1;`, tid);
    }, `ts ${tid}`);

    const inFT = await safeQuery(async () => {
      return await prisma.$queryRawUnsafe(`SELECT ${COLUMNS.financial_transactions.join(', ')} FROM financial_transactions WHERE trip_id = $1;`, tid);
    }, `ft ${tid}`);

    const inAudit = await safeQuery(async () => {
      return await prisma.$queryRawUnsafe(`SELECT COUNT(*) as cnt FROM audit_logs WHERE entity_type = 'trip' AND entity_id = $1;`, tid);
    }, `audit ${tid}`);

    console.log(`  trip_id ${tid}: trips=${inTrips?.length || 0}, bookings=${inBookings?.length || 0}, tf=${inTF?.length || 0}, ts=${inTS?.length || 0}, ft=${inFT?.length || 0}, audit=${inAudit?.[0]?.cnt || 0}`);
  }

  // ============================================================
  // FINAL SUMMARY
  // ============================================================
  console.log('\n=== FORENSIC INVESTIGATION COMPLETE ===');
  console.log('\n⚠️ NOTE: Enquiry 44,45 discrepancy - CSV says KEEP (9 events each), Manifest says DELETE. CSV is approval authority.');

  await prisma.$disconnect();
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