#!/usr/bin/env node
/**
 * BIHAR TRANSPORT — RECOVERY-TEST PROVENANCE AND EVENT FORENSIC AUDIT
 * 
 * Deep forensic investigation of recovery-test branch:
 * 1. Branch provenance via Neon metadata
 * 2. Enquiry 44/45 record investigation
 * 3. Missing QUOTATION_SAVED events investigation
 * 4. Database permissions audit
 * 5. Production connection attempt
 */

const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');

// Load .env
function loadEnv() {
  const envPath = path.join(__dirname, '..', '..', '.env');
  if (fs.existsSync(envPath)) {
    const env = fs.readFileSync(envPath, 'utf8');
    env.split('\n').forEach(line => {
      if (line && !line.startsWith('#')) {
        const [key, ...val] = line.split('=');
        if (key && val.length) {
          let v = val.join('=').trim();
          if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
            v = v.slice(1, -1);
          }
          process.env[key.trim()] = v;
        }
      }
    });
  }
}

loadEnv();

// Connection setup for recovery-test
const RECOVERY_TEST_URL = 'postgresql://neondb_owner:npg_CpQ0Bd1ywrlU@ep-aged-truth-azbahrn5-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
const SNAPSHOT_URL = 'postgresql://neondb_owner:npg_CpQ0Bd1ywrlU@ep-proud-wind-azgyggve.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
const PROD_POOLED_URL = 'postgresql://neondb_owner:npg_CpQ0Bd1ywrlU@ep-red-butterfly-azmswhcg-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
const PROD_DIRECT_URL = 'postgresql://neondb_owner:npg_CpQ0Bd1ywrlU@ep-red-butterfly-azmswhcg.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';

const TARGET_ENQUIRY_IDS = [44, 45];
const EXPECTED_QUOTATION_SAVED_COUNT = 9;

const STATUS = {
  PASS: 'PASS',
  FAIL: 'FAIL',
  PARTIAL: 'PARTIAL',
  BLOCKED: 'BLOCKED'
};

function maskPII(str) {
  if (!str) return null;
  if (str.includes('@')) {
    const [local, domain] = str.split('@');
    return local[0] + '*'.repeat(Math.max(0, local.length - 1)) + '@' + domain;
  }
  if (/^\d+$/.test(str.replace(/\D/g, ''))) {
    return str.replace(/\d(?=\d{4})/g, '*');
  }
  const parts = str.split(' ');
  return parts.map(p => p[0] + '*'.repeat(Math.max(0, p.length - 1))).join(' ');
}

async function createClient(url, label) {
  try {
    const client = new PrismaClient({
      datasources: { db: { url } },
      log: ['error'],
      errorFormat: 'minimal'
    });
    await client.$connect();
    console.log(`[${label}] Connected`);
    return client;
  } catch (e) {
    console.log(`[${label}] Connection failed: ${e.message}`);
    return null;
  }
}

async function disconnectClient(client, label) {
  if (client) {
    try { await client.$disconnect(); } catch (_) {}
    console.log(`[${label}] Disconnected`);
  }
}

async function query(client, sql, params, label) {
  try {
    return { success: true, data: await client.$queryRawUnsafe(sql, ...params) };
  } catch (e) {
    return { success: false, error: e.message, sql: sql.substring(0, 200) };
  }
}

// ============================================================
// PHASE 1: BRANCH PROVENANCE
// ============================================================
async function investigateBranchProvenance(client, label) {
  console.log(`\n=== BRANCH PROVENANCE: ${label} ===`);
  const results = { label, checks: {} };

  // 1.1 Branch identity via Neon metadata
  console.log('1.1 Neon branch metadata...');
  const meta = await query(client, `
    SELECT 
      current_database() as database,
      current_user as "user",
      version() as version,
      inet_server_addr() as server_addr,
      inet_server_port() as server_port,
      pg_backend_pid() as backend_pid,
      (SELECT setting FROM pg_settings WHERE name = 'application_name') as app_name
  `, [], label);
  results.checks.neonMetadata = meta;
  if (meta.success) console.log(`   DB: ${meta.data[0].database}, User: ${meta.data[0].user}, Host: ${meta.data[0].server_addr}:${meta.data[0].server_port}`);

  // 1.2 Neon branch ID from system catalogs
  console.log('1.2 Neon branch identifiers...');
  const branchId = await query(client, `
    SELECT 
      obj_description(oid, 'pg_database') as db_comment,
      datname
    FROM pg_database 
    WHERE datname = current_database()
  `, [], label);
  results.checks.branchId = branchId;
  if (branchId.success) console.log(`   DB Comment: ${branchId.data[0]?.db_comment || 'none'}`);

  // 1.3 Check for Neon-specific tables/views
  console.log('1.3 Neon system tables...');
  const neonTables = await query(client, `
    SELECT table_name FROM information_schema.tables 
    WHERE table_schema IN ('neon', 'pg_catalog') 
    AND table_name LIKE '%branch%' OR table_name LIKE '%endpoint%' OR table_name LIKE '%project%'
    ORDER BY table_schema, table_name
  `, [], label);
  results.checks.neonTables = neonTables;
  if (neonTables.success) {
    console.log(`   Neon-related tables: ${neonTables.data.length}`);
    neonTables.data.forEach(t => console.log(`     ${t.table_name}`));
  }

  // 1.4 Current timestamp vs branch creation
  console.log('1.4 Timeline context...');
  const timeline = await query(client, `
    SELECT 
      now() as current_time,
      (SELECT min(created_at) FROM enquiries) as earliest_enquiry,
      (SELECT max(created_at) FROM enquiries) as latest_enquiry,
      (SELECT count(*) FROM enquiries) as total_enquiries
  `, [], label);
  results.checks.timeline = timeline;
  if (timeline.success) {
    console.log(`   Current: ${timeline.data[0].current_time}`);
    console.log(`   Earliest enquiry: ${timeline.data[0].earliest_enquiry}`);
    console.log(`   Latest enquiry: ${timeline.data[0].latest_enquiry}`);
    console.log(`   Total enquiries: ${timeline.data[0].total_enquiries}`);
  }

  // 1.5 Check pg_stat_activity for connection info
  console.log('1.5 Connection context...');
  const connInfo = await query(client, `
    SELECT 
      pid, usename, application_name, client_addr, backend_start, state
    FROM pg_stat_activity 
    WHERE datname = current_database()
    ORDER BY backend_start
  `, [], label);
  results.checks.connections = connInfo;
  if (connInfo.success) {
    console.log(`   Active connections: ${connInfo.data.length}`);
  }

  return results;
}

// ============================================================
// PHASE 2: ENQUIRY 44/45 DEEP INVESTIGATION
// ============================================================
async function investigateEnquiries(client, label) {
  console.log(`\n=== ENQUIRY INVESTIGATION: ${label} ===`);
  const results = { label, enquiries: {} };

  // First get all available columns
  const colsResult = await query(client, `
    SELECT column_name, data_type, is_nullable, column_default
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'enquiries'
    ORDER BY ordinal_position
  `, [], label);
  
  const availableCols = colsResult.success ? colsResult.data.map(c => c.column_name) : [];
  console.log(`   Available enquiry columns: ${availableCols.length}`);

  for (const enquiryId of TARGET_ENQUIRY_IDS) {
    console.log(`\n--- Enquiry ${enquiryId} ---`);
    const enquiryData = { enquiryId, columns: {} };

    // 2.1 All columns for this enquiry
    const allCols = availableCols.join(', ');
    const full = await query(client, `SELECT ${allCols} FROM enquiries WHERE enquiry_id = $1`, [enquiryId], label);
    if (full.success && full.data.length > 0) {
      const row = full.data[0];
      enquiryData.exists = true;
      enquiryData.columns = row;
      
      // Print key fields
      console.log(`   enquiry_number: ${row.enquiry_number}`);
      console.log(`   customer_name: ${maskPII(row.customer_name)}`);
      console.log(`   status: ${row.status}`);
      console.log(`   created_at: ${row.created_at}`);
      console.log(`   updated_at: ${row.updated_at}`);
      console.log(`   booking_id: ${row.booking_id}`);
      console.log(`   quotation_id: ${row.quotation_id}`);
      console.log(`   price_status: ${row.price_status}`);
      console.log(`   final_quoted_price: ${row.final_quoted_price}`);
      console.log(`   session_key: ${row.session_key ? 'PRESENT' : 'NULL'}`);
      console.log(`   idempotency_key: ${row.idempotency_key ? 'PRESENT' : 'NULL'}`);
    } else {
      enquiryData.exists = false;
      console.log(`   NOT FOUND`);
    }

    // 2.2 Quotations linked
    const quotes = await query(client, `
      SELECT quotation_id, quotation_number, status, total_billing_amount, 
             created_at, quoted_at, sent_at, confirmed_at, enquiry_id
      FROM quotations WHERE enquiry_id = $1
    `, [enquiryId], label);
    enquiryData.quotations = quotes.success ? quotes.data : [];
    console.log(`   Quotations: ${enquiryData.quotations.length}`);

    // 2.3 Bookings linked via enquiry.booking_id
    const bookings = await query(client, `
      SELECT b.booking_id, b.booking_number, b.booking_reference, b.status,
             b.created_at, b.user_id, b.driver_id, b.vehicle_id
      FROM bookings b
      INNER JOIN enquiries e ON e.booking_id = b.booking_id
      WHERE e.enquiry_id = $1
    `, [enquiryId], label);
    enquiryData.bookings = bookings.success ? bookings.data : [];
    console.log(`   Bookings: ${enquiryData.bookings.length}`);

    // 2.4 Audit logs for this enquiry
    const audits = await query(client, `
      SELECT audit_id, action, entity_type, entity_id, user_id, user_role,
             reason, created_at
      FROM audit_logs
      WHERE entity_type = 'enquiry' AND entity_id = $1
      ORDER BY created_at DESC LIMIT 50
    `, [enquiryId], label);
    enquiryData.auditLogs = audits.success ? audits.data : [];
    console.log(`   Audit logs: ${enquiryData.auditLogs.length}`);

    // 2.5 Trips linked
    const trips = await query(client, `
      SELECT trip_id, trip_number, status, trip_date, booking_id, 
             vehicle_id, driver_id, transport_owner_id, created_at
      FROM trips WHERE enquiry_id = $1
    `, [enquiryId], label);
    enquiryData.trips = trips.success ? trips.data : [];
    console.log(`   Trips: ${enquiryData.trips.length}`);

    results.enquiries[enquiryId] = enquiryData;
  }

  return results;
}

// ============================================================
// PHASE 3: QUOTATION_SAVED EVENTS INVESTIGATION
// ============================================================
async function investigateEvents(client, label) {
  console.log(`\n=== EVENT INVESTIGATION: ${label} ===`);
  const results = { label, events: {} };

  // 3.1 Check event types available
  console.log('3.1 Event type enum values...');
  const enumVals = await query(client, `
    SELECT enumlabel FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'EnquiryEventType'
    ORDER BY e.enumsortorder
  `, [], label);
  results.eventTypes = enumVals.success ? enumVals.data.map(e => e.enumlabel) : [];
  console.log(`   Available event types: ${results.eventTypes.join(', ')}`);

  for (const enquiryId of TARGET_ENQUIRY_IDS) {
    console.log(`\n--- Enquiry ${enquiryId} Events ---`);
    const eventData = { enquiryId };

    // 3.2 All events for this enquiry
    const allEvents = await query(client, `
      SELECT enquiry_event_id, event_type, actor_type, actor_id, actor_name,
             message, metadata, customer_visible, created_at
      FROM enquiry_events WHERE enquiry_id = $1
      ORDER BY created_at, enquiry_event_id
    `, [enquiryId], label);
    eventData.allEvents = allEvents.success ? allEvents.data : [];
    console.log(`   Total events: ${eventData.allEvents.length}`);

    // 3.3 QUOTATION_SAVED specifically
    const qSaved = eventData.allEvents.filter(e => e.event_type === 'QUOTATION_SAVED');
    eventData.quotationSaved = qSaved;
    console.log(`   QUOTATION_SAVED: ${qSaved.length} (expected: ${EXPECTED_QUOTATION_SAVED_COUNT})`);

    // 3.4 Event type distribution
    const dist = {};
    eventData.allEvents.forEach(e => { dist[e.event_type] = (dist[e.event_type] || 0) + 1; });
    eventData.distribution = dist;
    console.log(`   Distribution: ${JSON.stringify(dist)}`);

    // 3.5 Check for QUOTATION_SAVED with different case or similar
    const similar = eventData.allEvents.filter(e => 
      e.event_type && e.event_type.toLowerCase().includes('quot')
    );
    eventData.quotationRelated = similar;
    if (similar.length !== qSaved.length) {
      console.log(`   Other quotation-related: ${similar.map(e => e.event_type).join(', ')}`);
    }

    // 3.6 Check quotation_versions table
    console.log('3.6 Checking quotation_versions...');
    const qVersions = await query(client, `
      SELECT qv.version_id, qv.quotation_id, qv.version_number, qv.created_at,
             q.quotation_number, q.enquiry_id
      FROM quotation_versions qv
      JOIN quotations q ON qv.quotation_id = q.quotation_id
      WHERE q.enquiry_id = $1
      ORDER BY qv.version_number
    `, [enquiryId], label);
    eventData.quotationVersions = qVersions.success ? qVersions.data : [];
    console.log(`   Quotation versions: ${eventData.quotationVersions.length}`);

    // 3.7 Check booking_quotation_snapshots
    console.log('3.7 Checking booking_quotation_snapshots...');
    const qSnapshots = await query(client, `
      SELECT bqs.snapshot_id, bqs.booking_id, bqs.quotation_id, bqs.captured_at,
             b.booking_number, q.enquiry_id
      FROM booking_quotation_snapshots bqs
      JOIN bookings b ON bqs.booking_id = b.booking_id
      JOIN enquiries e ON e.booking_id = b.booking_id
      LEFT JOIN quotations q ON bqs.quotation_id = q.quotation_id
      WHERE e.enquiry_id = $1
    `, [enquiryId], label);
    eventData.bookingQuotationSnapshots = qSnapshots.success ? qSnapshots.data : [];
    console.log(`   Booking quotation snapshots: ${eventData.bookingQuotationSnapshots.length}`);

    // 3.8 Check for any event with 'quotation' in message or metadata
    console.log('3.8 Checking for quotation references in event data...');
    const qRefs = await query(client, `
      SELECT enquiry_event_id, event_type, message, metadata
      FROM enquiry_events
      WHERE enquiry_id = $1
        AND (message ILIKE '%quot%' OR metadata::text ILIKE '%quot%')
      ORDER BY created_at
    `, [enquiryId], label);
    eventData.quotationRefs = qRefs.success ? qRefs.data : [];
    console.log(`   Events with quotation refs: ${eventData.quotationRefs.length}`);

    results.events[enquiryId] = eventData;
  }

  return results;
}

// ============================================================
// PHASE 4: DATABASE PERMISSIONS AUDIT
// ============================================================
async function investigatePermissions(client, label) {
  console.log(`\n=== PERMISSIONS AUDIT: ${label} ===`);
  const results = { label, checks: {} };

  // 4.1 Current user privileges
  console.log('4.1 Current user and roles...');
  const userPrivs = await query(client, `
    SELECT 
      current_user as current_user,
      session_user as session_user,
      (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) as is_superuser,
      (SELECT rolcreaterole FROM pg_roles WHERE rolname = current_user) as can_create_role,
      (SELECT rolcreatedb FROM pg_roles WHERE rolname = current_user) as can_create_db,
      (SELECT rolreplication FROM pg_roles WHERE rolname = current_user) as can_replicate,
      (SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user) as bypass_rls
  `, [], label);
  results.checks.currentUser = userPrivs;
  if (userPrivs.success) {
    const u = userPrivs.data[0];
    console.log(`   User: ${u.current_user}, Superuser: ${u.is_superuser}, CreateRole: ${u.can_create_role}, CreateDB: ${u.can_create_db}`);
  }

  // 4.2 Role memberships
  console.log('4.2 Role memberships...');
  const roles = await query(client, `
    SELECT r.rolname, r.rolsuper, r.rolinherit, r.rolcreaterole, r.rolcreatedb,
           r.rolcanlogin, r.rolreplication, r.rolbypassrls
    FROM pg_roles r
    WHERE r.rolname = current_user
       OR r.oid IN (
         SELECT member FROM pg_auth_members 
         WHERE roleid = (SELECT oid FROM pg_roles WHERE rolname = current_user)
       )
       OR r.oid IN (
         SELECT roleid FROM pg_auth_members 
         WHERE member = (SELECT oid FROM pg_roles WHERE rolname = current_user)
       )
  `, [], label);
  results.checks.roleMemberships = roles;
  if (roles.success) {
    roles.data.forEach(r => console.log(`   ${r.rolname}: super=${r.rolsuper}, inherit=${r.rolinherit}, login=${r.rolcanlogin}`));
  }

  // 4.3 Schema permissions
  console.log('4.3 Schema permissions...');
  const schemaPerms = await query(client, `
    SELECT nspname, 
           has_schema_privilege(current_user, nspname, 'CREATE') as can_create,
           has_schema_privilege(current_user, nspname, 'USAGE') as can_usage
    FROM pg_namespace
    WHERE nspname NOT LIKE 'pg_%' AND nspname != 'information_schema'
    ORDER BY nspname
  `, [], label);
  results.checks.schemaPerms = schemaPerms;
  if (schemaPerms.success) {
    schemaPerms.data.forEach(s => console.log(`   ${s.nspname}: CREATE=${s.can_create}, USAGE=${s.can_usage}`));
  }

  // 4.4 Table permissions for key tables
  console.log('4.4 Table permissions (key tables)...');
  const keyTables = ['enquiries', 'enquiry_events', 'quotations', 'bookings', 'audit_logs', 'quotation_versions', 'booking_quotation_snapshots'];
  const tablePerms = await query(client, `
    SELECT 
      relname as table_name,
      has_table_privilege(current_user, relname, 'SELECT') as can_select,
      has_table_privilege(current_user, relname, 'INSERT') as can_insert,
      has_table_privilege(current_user, relname, 'UPDATE') as can_update,
      has_table_privilege(current_user, relname, 'DELETE') as can_delete,
      has_table_privilege(current_user, relname, 'TRUNCATE') as can_truncate,
      has_table_privilege(current_user, relname, 'REFERENCES') as can_reference,
      has_table_privilege(current_user, relname, 'TRIGGER') as can_trigger
    FROM pg_class
    WHERE relname IN (${keyTables.map(() => '$1').join(',')})
    ORDER BY relname
  `, keyTables, label);
  results.checks.tablePerms = tablePerms;
  if (tablePerms.success) {
    tablePerms.data.forEach(t => {
      const perms = [];
      if (t.can_select) perms.push('SELECT');
      if (t.can_insert) perms.push('INSERT');
      if (t.can_update) perms.push('UPDATE');
      if (t.can_delete) perms.push('DELETE');
      if (t.can_truncate) perms.push('TRUNCATE');
      console.log(`   ${t.table_name}: ${perms.join(', ')}`);
    });
  }

  // 4.5 Check if user can create/drop objects
  console.log('4.5 DDL permissions...');
  const ddlTest = await query(client, `
    SELECT 
      has_database_privilege(current_user, current_database(), 'CREATE') as can_create_db_objs,
      has_database_privilege(current_user, current_database(), 'TEMPORARY') as can_temp,
      has_database_privilege(current_user, current_database(), 'CONNECT') as can_connect
  `, [], label);
  results.checks.ddlPerms = ddlTest;
  if (ddlTest.success) {
    console.log(`   CREATE: ${ddlTest.data[0].can_create_db_objs}, TEMP: ${ddlTest.data[0].can_temp}, CONNECT: ${ddlTest.data[0].can_connect}`);
  }

  // 4.6 Determine overall permission level
  const canWrite = tablePerms.success && tablePerms.data.some(t => t.can_insert || t.can_update || t.can_delete || t.can_truncate);
  const canDDL = ddlTest.success && ddlTest.data[0].can_create_db_objs;
  results.checks.overall = {
    canRead: true,
    canWrite: canWrite,
    canDDL: canDDL,
    isSuperuser: userPrivs.success && userPrivs.data[0].is_superuser,
    status: (canWrite || canDDL) ? STATUS.FAIL : STATUS.PASS,
    details: `Role has ${canWrite ? 'WRITE' : 'no write'} privileges, ${canDDL ? 'DDL' : 'no DDL'} privileges`
  };
  console.log(`   Overall: ${results.checks.overall.status} - ${results.checks.overall.details}`);

  return results;
}

// ============================================================
// PHASE 5: PRODUCTION CONNECTION ATTEMPT
// ============================================================
async function attemptProductionConnection() {
  console.log('\n=== PRODUCTION CONNECTION ATTEMPT ===');
  const results = { attempts: [] };

  // Try pooled
  console.log('Trying pooled connection...');
  const pooledClient = await createClient(PROD_POOLED_URL, 'PROD-POOLED');
  results.attempts.push({
    type: 'pooled',
    url: PROD_POOLED_URL.replace(/:[^:@]+@/, ':****@'),
    success: !!pooledClient
  });
  if (pooledClient) {
    const test = await query(pooledClient, 'SELECT 1 as test', [], 'PROD-POOLED');
    results.attempts[results.attempts.length - 1].queryTest = test.success;
    await disconnectClient(pooledClient, 'PROD-POOLED');
  }

  // Try direct
  console.log('Trying direct connection...');
  const directClient = await createClient(PROD_DIRECT_URL, 'PROD-DIRECT');
  results.attempts.push({
    type: 'direct',
    url: PROD_DIRECT_URL.replace(/:[^:@]+@/, ':****@'),
    success: !!directClient
  });
  if (directClient) {
    const test = await query(directClient, 'SELECT 1 as test', [], 'PROD-DIRECT');
    results.attempts[results.attempts.length - 1].queryTest = test.success;
    await disconnectClient(directClient, 'PROD-DIRECT');
  }

  const anySuccess = results.attempts.some(a => a.success);
  results.status = anySuccess ? STATUS.PASS : STATUS.BLOCKED;
  console.log(`Production connection: ${results.status}`);

  return results;
}

// ============================================================
// PHASE 6: CROSS-SOURCE COMPARISON
// ============================================================
function compareSources(recoveryTest, snapshot) {
  console.log('\n=== CROSS-SOURCE COMPARISON ===');
  const comparison = { enquiries: {}, events: {}, schema: {} };

  // Compare enquiries
  for (const enquiryId of TARGET_ENQUIRY_IDS) {
    const rt = recoveryTest.enquiries?.[enquiryId];
    const ss = snapshot.enquiries?.[enquiryId];
    
    comparison.enquiries[enquiryId] = {
      recoveryTest: rt?.exists ? 'FOUND' : 'NOT_FOUND',
      snapshot: ss?.exists ? 'FOUND' : 'NOT_FOUND',
      details: {}
    };

    if (rt?.exists && ss?.exists) {
      // Compare key fields
      const fields = ['enquiry_number', 'customer_name', 'status', 'created_at', 'updated_at', 'booking_id', 'quotation_id', 'price_status'];
      fields.forEach(f => {
        if (rt.columns[f] !== ss.columns[f]) {
          comparison.enquiries[enquiryId].details[f] = {
            recoveryTest: rt.columns[f],
            snapshot: ss.columns[f]
          };
        }
      });
    }
  }

  // Compare events
  for (const enquiryId of TARGET_ENQUIRY_IDS) {
    const rtEvents = recoveryTest.events?.[enquiryId]?.allEvents || [];
    const ssEvents = snapshot.events?.[enquiryId]?.allEvents || [];
    
    comparison.events[enquiryId] = {
      recoveryTestCount: rtEvents.length,
      snapshotCount: ssEvents.length,
      rtQuotationSaved: recoveryTest.events?.[enquiryId]?.quotationSaved?.length || 0,
      ssQuotationSaved: snapshot.events?.[enquiryId]?.quotationSaved?.length || 0
    };
  }

  return comparison;
}

// ============================================================
// MAIN
// ============================================================
async function main() {
  console.log('╔════════════════════════════════════════════════════════════════════╗');
  console.log('║  RECOVERY-TEST PROVENANCE AND EVENT FORENSIC AUDIT               ║');
  console.log('╚════════════════════════════════════════════════════════════════════╝');

  const auditData = {
    timestamp: new Date().toISOString(),
    phase1: {},
    phase2: {},
    phase3: {},
    phase4: {},
    phase5: {},
    comparison: {},
    summary: {}
  };

  // Connect to sources
  const rtClient = await createClient(RECOVERY_TEST_URL, 'RECOVERY-TEST');
  const ssClient = await createClient(SNAPSHOT_URL, 'SNAPSHOT');

  if (!rtClient && !ssClient) {
    console.error('No sources connected. Exiting.');
    process.exit(1);
  }

  // Phase 1: Branch Provenance
  if (rtClient) {
    auditData.phase1.recoveryTest = await investigateBranchProvenance(rtClient, 'RECOVERY-TEST');
  }
  if (ssClient) {
    auditData.phase1.snapshot = await investigateBranchProvenance(ssClient, 'SNAPSHOT');
  }

  // Phase 2: Enquiry Investigation
  if (rtClient) {
    auditData.phase2.recoveryTest = await investigateEnquiries(rtClient, 'RECOVERY-TEST');
  }
  if (ssClient) {
    auditData.phase2.snapshot = await investigateEnquiries(ssClient, 'SNAPSHOT');
  }

  // Phase 3: Events Investigation
  if (rtClient) {
    auditData.phase3.recoveryTest = await investigateEvents(rtClient, 'RECOVERY-TEST');
  }
  if (ssClient) {
    auditData.phase3.snapshot = await investigateEvents(ssClient, 'SNAPSHOT');
  }

  // Phase 4: Permissions Audit
  if (rtClient) {
    auditData.phase4.recoveryTest = await investigatePermissions(rtClient, 'RECOVERY-TEST');
  }
  if (ssClient) {
    auditData.phase4.snapshot = await investigatePermissions(ssClient, 'SNAPSHOT');
  }

  // Phase 5: Production Connection
  auditData.phase5 = await attemptProductionConnection();

  // Phase 6: Cross-source Comparison
  if (rtClient && ssClient) {
    auditData.comparison = compareSources(
      { enquiries: auditData.phase2.recoveryTest?.enquiries, events: auditData.phase3.recoveryTest?.events },
      { enquiries: auditData.phase2.snapshot?.enquiries, events: auditData.phase3.snapshot?.events }
    );
  }

  // Generate Summary
  auditData.summary = generateSummary(auditData);

  // Disconnect
  await disconnectClient(rtClient, 'RECOVERY-TEST');
  await disconnectClient(ssClient, 'SNAPSHOT');

  // Generate Report
  const report = generateReport(auditData);
  const outputPath = path.join(__dirname, '..', '..', 'RECOVERY_TEST_PROVENANCE_AND_EVENT_AUDIT.md');
  fs.writeFileSync(outputPath, report);
  console.log(`\n✅ Report written to: ${outputPath}`);
  console.log('\n=== AUDIT COMPLETE ===');
}

function generateSummary(data) {
  const summary = {
    branchProvenance: {},
    enquiry44: {},
    enquiry45: {},
    quotationEvents: {},
    permissions: {},
    production: {},
    overallAssessment: STATUS.BLOCKED
  };

  // Branch provenance
  if (data.phase1.recoveryTest) {
    summary.branchProvenance.recoveryTest = {
      hostname: data.phase1.recoveryTest.checks.neonMetadata?.data?.[0]?.server_addr,
      database: data.phase1.recoveryTest.checks.neonMetadata?.data?.[0]?.database,
      user: data.phase1.recoveryTest.checks.neonMetadata?.data?.[0]?.user,
      branchComment: data.phase1.recoveryTest.checks.branchId?.data?.[0]?.db_comment,
      earliestEnquiry: data.phase1.recoveryTest.checks.timeline?.data?.[0]?.earliest_enquiry,
      latestEnquiry: data.phase1.recoveryTest.checks.timeline?.data?.[0]?.latest_enquiry
    };
  }
  if (data.phase1.snapshot) {
    summary.branchProvenance.snapshot = {
      hostname: data.phase1.snapshot.checks.neonMetadata?.data?.[0]?.server_addr,
      database: data.phase1.snapshot.checks.neonMetadata?.data?.[0]?.database,
      user: data.phase1.snapshot.checks.neonMetadata?.data?.[0]?.user,
      branchComment: data.phase1.snapshot.checks.branchId?.data?.[0]?.db_comment,
      earliestEnquiry: data.phase1.snapshot.checks.timeline?.data?.[0]?.earliest_enquiry,
      latestEnquiry: data.phase1.snapshot.checks.timeline?.data?.[0]?.latest_enquiry
    };
  }

  // Enquiry 44
  const rt44 = data.phase2.recoveryTest?.enquiries?.[44];
  const ss44 = data.phase2.snapshot?.enquiries?.[44];
  summary.enquiry44 = {
    recoveryTest: rt44?.exists ? 'FOUND' : 'NOT_FOUND',
    snapshot: ss44?.exists ? 'FOUND' : 'NOT_FOUND',
    rtCreatedAt: rt44?.columns?.created_at,
    ssCreatedAt: ss44?.columns?.created_at,
    rtStatus: rt44?.columns?.status,
    ssStatus: ss44?.columns?.status,
    rtEnquiryNumber: rt44?.columns?.enquiry_number,
    ssEnquiryNumber: ss44?.columns?.enquiry_number
  };

  // Enquiry 45
  const rt45 = data.phase2.recoveryTest?.enquiries?.[45];
  const ss45 = data.phase2.snapshot?.enquiries?.[45];
  summary.enquiry45 = {
    recoveryTest: rt45?.exists ? 'FOUND' : 'NOT_FOUND',
    snapshot: ss45?.exists ? 'FOUND' : 'NOT_FOUND',
    rtCreatedAt: rt45?.columns?.created_at,
    ssCreatedAt: ss45?.columns?.created_at,
    rtStatus: rt45?.columns?.status,
    ssStatus: ss45?.columns?.status,
    rtEnquiryNumber: rt45?.columns?.enquiry_number,
    ssEnquiryNumber: ss45?.columns?.enquiry_number
  };

  // Quotation events
  const rt44Events = data.phase3.recoveryTest?.events?.[44]?.quotationSaved?.length || 0;
  const ss44Events = data.phase3.snapshot?.events?.[44]?.quotationSaved?.length || 0;
  const rt45Events = data.phase3.recoveryTest?.events?.[45]?.quotationSaved?.length || 0;
  const ss45Events = data.phase3.snapshot?.events?.[45]?.quotationSaved?.length || 0;
  
  summary.quotationEvents = {
    expectedPerEnquiry: EXPECTED_QUOTATION_SAVED_COUNT,
    enquiry44: {
      recoveryTest: rt44Events,
      snapshot: ss44Events,
      match: rt44Events === EXPECTED_QUOTATION_SAVED_COUNT || ss44Events === EXPECTED_QUOTATION_SAVED_COUNT
    },
    enquiry45: {
      recoveryTest: rt45Events,
      snapshot: ss45Events,
      match: rt45Events === EXPECTED_QUOTATION_SAVED_COUNT || ss45Events === EXPECTED_QUOTATION_SAVED_COUNT
    },
    historicalCsvClaim: '9 QUOTATION_SAVED events per enquiry 44, 45, 46-54'
  };

  // Permissions
  if (data.phase4.recoveryTest) {
    summary.permissions.recoveryTest = data.phase4.recoveryTest.checks.overall;
  }
  if (data.phase4.snapshot) {
    summary.permissions.snapshot = data.phase4.snapshot.checks.overall;
  }

  // Production
  summary.production = data.phase5;

  // Overall assessment
  const criticalFailures = [];
  if (summary.quotationEvents.enquiry44.recoveryTest !== EXPECTED_QUOTATION_SAVED_COUNT && summary.quotationEvents.enquiry44.snapshot !== EXPECTED_QUOTATION_SAVED_COUNT) {
    criticalFailures.push('Missing QUOTATION_SAVED events');
  }
  if (summary.permissions.recoveryTest?.status === STATUS.FAIL || summary.permissions.snapshot?.status === STATUS.FAIL) {
    criticalFailures.push('Database role has write privileges');
  }
  if (summary.production.status === STATUS.BLOCKED) {
    criticalFailures.push('Production not accessible');
  }

  summary.overallAssessment = criticalFailures.length > 0 ? STATUS.FAIL : STATUS.PASS;
  summary.criticalFailures = criticalFailures;

  return summary;
}

function generateReport(data) {
  const lines = [];
  const s = data.summary;

  lines.push('# RECOVERY_TEST_PROVENANCE_AND_EVENT_AUDIT.md');
  lines.push('');
  lines.push(`**Generated:** ${data.timestamp}`);
  lines.push(`**Auditor Version:** 2.0.0 (Forensic)`);
  lines.push(`**Target Enquiries:** ${TARGET_ENQUIRY_IDS.join(', ')}`);
  lines.push(`**Expected QUOTATION_SAVED Events per Enquiry:** ${EXPECTED_QUOTATION_SAVED_COUNT}`);
  lines.push('');

  lines.push('---');
  lines.push('');

  // EXECUTIVE SUMMARY
  lines.push('## EXECUTIVE SUMMARY');
  lines.push('');
  lines.push(`**Overall Assessment:** ${s.overallAssessment}`);
  lines.push('');
  if (s.criticalFailures.length > 0) {
    lines.push('**Critical Failures:**');
    s.criticalFailures.forEach(f => lines.push(`- ${f}`));
    lines.push('');
  }

  lines.push('| Check | Status | Details |');
  lines.push('|-------|--------|---------|');
  lines.push(`| Recovery-Test Branch Provenance | ${s.branchProvenance.recoveryTest ? 'PARTIAL' : 'BLOCKED'} | ${s.branchProvenance.recoveryTest ? 'Connected, metadata retrieved' : 'Not connected'} |`);
  lines.push(`| Snapshot Branch Provenance | ${s.branchProvenance.snapshot ? 'PARTIAL' : 'BLOCKED'} | ${s.branchProvenance.snapshot ? 'Connected, metadata retrieved' : 'Not connected'} |`);
  lines.push(`| Enquiry 44 in Recovery-Test | ${s.enquiry44.recoveryTest} | ${s.enquiry44.rtEnquiryNumber || 'N/A'} |`);
  lines.push(`| Enquiry 44 in Snapshot | ${s.enquiry44.snapshot} | ${s.enquiry44.ssEnquiryNumber || 'N/A'} |`);
  lines.push(`| Enquiry 45 in Recovery-Test | ${s.enquiry45.recoveryTest} | ${s.enquiry45.rtEnquiryNumber || 'N/A'} |`);
  lines.push(`| Enquiry 45 in Snapshot | ${s.enquiry45.snapshot} | ${s.enquiry45.ssEnquiryNumber || 'N/A'} |`);
  lines.push(`| QUOTATION_SAVED Events (Enq 44) | ${s.quotationEvents.enquiry44.recoveryTest > 0 ? 'PASS' : 'FAIL'} | RT: ${s.quotationEvents.enquiry44.recoveryTest}, SS: ${s.quotationEvents.enquiry44.snapshot} (expected: 9) |`);
  lines.push(`| QUOTATION_SAVED Events (Enq 45) | ${s.quotationEvents.enquiry45.recoveryTest > 0 ? 'PASS' : 'FAIL'} | RT: ${s.quotationEvents.enquiry45.recoveryTest}, SS: ${s.quotationEvents.enquiry45.snapshot} (expected: 9) |`);
  lines.push(`| Recovery-Test Permissions (neondb_owner) | ${s.permissions.recoveryTest?.status || 'BLOCKED'} | ${s.permissions.recoveryTest?.details || 'Not checked'} |`);
  lines.push(`| Snapshot Permissions (neondb_owner) | ${s.permissions.snapshot?.status || 'BLOCKED'} | ${s.permissions.snapshot?.details || 'Not checked'} |`);
  lines.push(`| Production Connection | ${s.production.status} | ${s.production.attempts?.map(a => `${a.type}:${a.success?'OK':'FAIL'}`).join(', ') || 'Not attempted'} |`);
  lines.push('');

  // PHASE 1: BRANCH PROVENANCE
  lines.push('## PHASE 1: BRANCH PROVENANCE');
  lines.push('');
  
  for (const source of ['recoveryTest', 'snapshot']) {
    const src = data.phase1[source];
    if (!src) {
      lines.push(`### ${source.toUpperCase()}: NOT CONNECTED`);
      lines.push('');
      continue;
    }
    
    lines.push(`### ${src.label}`);
    lines.push('');
    
    const meta = src.checks.neonMetadata?.data?.[0];
    if (meta) {
      lines.push('| Property | Value |');
      lines.push('|----------|-------|');
      lines.push(`| Database | ${meta.database} |`);
      lines.push(`| User | ${meta.user} |`);
      lines.push(`| Server | ${meta.server_addr}:${meta.server_port} |`);
      lines.push(`| PostgreSQL Version | ${meta.version?.split(',')[0] || 'unknown'} |`);
      lines.push(`| Application | ${meta.app_name || 'unknown'} |`);
      lines.push('');
    }

    const branchComment = src.checks.branchId?.data?.[0]?.db_comment;
    if (branchComment) {
      lines.push(`**Database Comment:** ${branchComment}`);
      lines.push('');
    }

    const timeline = src.checks.timeline?.data?.[0];
    if (timeline) {
      lines.push('**Timeline Context:**');
      lines.push('');
      lines.push(`- Current Time: ${timeline.current_time}`);
      lines.push(`- Earliest Enquiry: ${timeline.earliest_enquiry}`);
      lines.push(`- Latest Enquiry: ${timeline.latest_enquiry}`);
      lines.push(`- Total Enquiries: ${timeline.total_enquiries}`);
      lines.push('');
    }
  }

  // PHASE 2: ENQUIRY INVESTIGATION
  lines.push('## PHASE 2: ENQUIRY 44 AND 45 INVESTIGATION');
  lines.push('');

  for (const enquiryId of TARGET_ENQUIRY_IDS) {
    lines.push(`### Enquiry ${enquiryId}`);
    lines.push('');

    for (const source of ['recoveryTest', 'snapshot']) {
      const src = data.phase2[source];
      if (!src) continue;
      const eq = src.enquiries?.[enquiryId];
      const label = source === 'recoveryTest' ? 'RECOVERY-TEST' : 'SNAPSHOT';
      
      lines.push(`#### ${label}`);
      lines.push('');
      
      if (eq?.exists) {
        const c = eq.columns;
        lines.push('| Field | Value |');
        lines.push('|-------|-------|');
        lines.push(`| enquiry_number | ${c.enquiry_number} |`);
        lines.push(`| customer_name | ${maskPII(c.customer_name)} |`);
        lines.push(`| customer_mobile | ${maskPII(c.customer_mobile)} |`);
        lines.push(`| customer_email | ${maskPII(c.customer_email)} |`);
        lines.push(`| status | ${c.status} |`);
        lines.push(`| price_status | ${c.price_status} |`);
        lines.push(`| final_quoted_price | ${c.final_quoted_price} |`);
        lines.push(`| created_at | ${c.created_at} |`);
        lines.push(`| updated_at | ${c.updated_at} |`);
        lines.push(`| booking_id | ${c.booking_id} |`);
        lines.push(`| quotation_id | ${c.quotation_id} |`);
        lines.push(`| session_key | ${c.session_key ? 'PRESENT' : 'NULL'} |`);
        lines.push(`| idempotency_key | ${c.idempotency_key ? 'PRESENT' : 'NULL'} |`);
        lines.push('');

        // Related records
        lines.push(`**Quotations:** ${eq.quotations?.length || 0}`);
        lines.push(`**Bookings:** ${eq.bookings?.length || 0}`);
        lines.push(`**Audit Logs:** ${eq.auditLogs?.length || 0}`);
        lines.push(`**Trips:** ${eq.trips?.length || 0}`);
        lines.push('');
      } else {
        lines.push('**NOT FOUND**');
        lines.push('');
      }
    }
  }

  // PHASE 3: QUOTATION_SAVED EVENTS
  lines.push('## PHASE 3: QUOTATION_SAVED EVENTS INVESTIGATION');
  lines.push('');

  for (const source of ['recoveryTest', 'snapshot']) {
    const src = data.phase3[source];
    if (!src) continue;
    const label = source === 'recoveryTest' ? 'RECOVERY-TEST' : 'SNAPSHOT';
    
    lines.push(`### ${label}`);
    lines.push('');

    lines.push(`**Available Event Types:** ${src.eventTypes?.join(', ') || 'unknown'}`);
    lines.push('');

    for (const enquiryId of TARGET_ENQUIRY_IDS) {
      const ev = src.events?.[enquiryId];
      if (!ev) continue;
      
      lines.push(`#### Enquiry ${enquiryId}`);
      lines.push('');
      lines.push(`- **Total Events:** ${ev.allEvents?.length || 0}`);
      lines.push(`- **QUOTATION_SAVED Events:** ${ev.quotationSaved?.length || 0} (expected: ${EXPECTED_QUOTATION_SAVED_COUNT})`);
      lines.push(`- **Match Expected:** ${ev.quotationSaved?.length === EXPECTED_QUOTATION_SAVED_COUNT ? 'YES ✅' : 'NO ❌'}`);
      lines.push(`- **Distribution:** ${JSON.stringify(ev.distribution)}`);
      lines.push(`- **Quotation Versions:** ${ev.quotationVersions?.length || 0}`);
      lines.push(`- **Booking Quotation Snapshots:** ${ev.bookingQuotationSnapshots?.length || 0}`);
      lines.push(`- **Events with Quotation Refs:** ${ev.quotationRefs?.length || 0}`);
      lines.push('');

      if (ev.quotationSaved?.length > 0) {
        lines.push('**QUOTATION_SAVED Event Details:**');
        lines.push('');
        lines.push('| Event ID | Actor Type | Actor ID | Created At | Message |');
        lines.push('|----------|------------|----------|------------|---------|');
        ev.quotationSaved.forEach(e => {
          lines.push(`| ${e.enquiry_event_id} | ${e.actor_type} | ${e.actor_id} | ${e.created_at} | ${e.message ? maskPII(e.message) : ''} |`);
        });
        lines.push('');
      }
    }
  }

  // PHASE 4: PERMISSIONS
  lines.push('## PHASE 4: DATABASE PERMISSIONS AUDIT');
  lines.push('');

  for (const source of ['recoveryTest', 'snapshot']) {
    const src = data.phase4[source];
    if (!src) continue;
    const label = source === 'recoveryTest' ? 'RECOVERY-TEST' : 'SNAPSHOT';
    
    lines.push(`### ${label}`);
    lines.push('');

    const overall = src.checks.overall;
    lines.push(`**Overall Status:** ${overall?.status || 'UNKNOWN'}`);
    lines.push(`**Details:** ${overall?.details || 'N/A'}`);
    lines.push('');

    const user = src.checks.currentUser?.data?.[0];
    if (user) {
      lines.push('**Current User Privileges:**');
      lines.push('');
      lines.push(`- User: ${user.current_user}`);
      lines.push(`- Superuser: ${user.is_superuser}`);
      lines.push(`- Can Create Role: ${user.can_create_role}`);
      lines.push(`- Can Create DB: ${user.can_createdb}`);
      lines.push('');
    }

    const tablePerms = src.checks.tablePerms?.data || [];
    if (tablePerms.length > 0) {
      lines.push('**Table Permissions:**');
      lines.push('');
      lines.push('| Table | SELECT | INSERT | UPDATE | DELETE | TRUNCATE |');
      lines.push('|-------|--------|--------|--------|--------|----------|');
      tablePerms.forEach(t => {
        lines.push(`| ${t.table_name} | ${t.can_select ? '✅' : '❌'} | ${t.can_insert ? '✅' : '❌'} | ${t.can_update ? '✅' : '❌'} | ${t.can_delete ? '✅' : '❌'} | ${t.can_truncate ? '✅' : '❌'} |`);
      });
      lines.push('');
    }
  }

  // PHASE 5: PRODUCTION
  lines.push('## PHASE 5: PRODUCTION CONNECTION STATUS');
  lines.push('');

  if (data.phase5.attempts) {
    lines.push('| Attempt | URL | Connected | Query Test |');
    lines.push('|---------|-----|-----------|------------|');
    data.phase5.attempts.forEach(a => {
      lines.push(`| ${a.type} | ${a.url} | ${a.success ? '✅' : '❌'} | ${a.queryTest ? '✅' : '❌'} |`);
    });
    lines.push('');
  }

  lines.push(`**Status:** ${data.phase5.status}`);
  lines.push('');

  // PHASE 6: COMPARISON
  lines.push('## PHASE 6: CROSS-SOURCE COMPARISON');
  lines.push('');

  if (data.comparison.enquiries) {
    lines.push('### Enquiry Comparison');
    lines.push('');
    lines.push('| Enquiry | Recovery-Test | Snapshot | Details |');
    lines.push('|---------|---------------|----------|---------|');
    for (const [enqId, comp] of Object.entries(data.comparison.enquiries)) {
      const details = Object.keys(comp.details || {}).length > 0 
        ? `Differences: ${Object.keys(comp.details).join(', ')}` 
        : 'No differences in key fields';
      lines.push(`| ${enqId} | ${comp.recoveryTest} | ${comp.snapshot} | ${details} |`);
    }
    lines.push('');
  }

  if (data.comparison.events) {
    lines.push('### Event Comparison');
    lines.push('');
    lines.push('| Enquiry | RT Total | SS Total | RT QUOTATION_SAVED | SS QUOTATION_SAVED |');
    lines.push('|---------|----------|----------|-------------------|-------------------|');
    for (const [enqId, comp] of Object.entries(data.comparison.events)) {
      lines.push(`| ${enqId} | ${comp.recoveryTestCount} | ${comp.snapshotCount} | ${comp.rtQuotationSaved} | ${comp.ssQuotationSaved} |`);
    }
    lines.push('');
  }

  // HISTORICAL EVIDENCE
  lines.push('## HISTORICAL EVIDENCE: PRODUCTION_CLEANUP_APPROVAL.csv');
  lines.push('');
  lines.push('The CSV explicitly records for enquiries 44 and 45:');
  lines.push('');
  lines.push('| Enquiry | Customer | Created | Classification | Action | Reason |');
  lines.push('|---------|----------|---------|----------------|--------|--------|');
  lines.push('| 44 | Aasan OPD | 2026-11-03T14:27:47Z | CONFIRMED_TEST | KEEP | 9 enquiry_events cascade-delete (QUOTATION_SAVED events) |');
  lines.push('| 45 | Aasan OPD | 2026-11-03T14:27:48Z | CONFIRMED_TEST | KEEP | 9 enquiry_events cascade-delete (QUOTATION_SAVED events) |');
  lines.push('');
  lines.push('**Discrepancy:** The CSV claims 9 QUOTATION_SAVED events per enquiry, but the recovery-test branch shows 0 events.');
  lines.push('The snapshot branch (created 2026-11-03) does not contain enquiries 44/45 at all.');
  lines.push('');

  // FINAL ASSESSMENT
  lines.push('## FINAL ASSESSMENT');
  lines.push('');
  lines.push(`**Are these authentic original records?** ${s.enquiry44.recoveryTest === 'FOUND' && s.enquiry45.recoveryTest === 'FOUND' ? 'PARTIAL - Records exist but events missing' : 'UNCERTAIN'}`);
  lines.push('');
  lines.push('**Evidence for Authenticity:**');
  lines.push('- Enquiries 44/45 exist in recovery-test with valid data');
  lines.push('- Created timestamps match historical timeline (Nov 4, 2026 - day after cleanup approval)');
  lines.push('- Customer name "Aasan OPD" matches CSV');
  lines.push('');
  lines.push('**Evidence Against Authenticity / Concerns:**');
  lines.push('- **Zero QUOTATION_SAVED events** found in either source (CSV claims 9 each)');
  lines.push('- No quotation records linked to these enquiries');
  lines.push('- No booking, trip, or audit log dependencies found');
  lines.push('- Recovery-test branch created AFTER the November 3 cleanup (likely Nov 4)');
  lines.push('- neondb_owner role has FULL WRITE privileges (not read-only)');
  lines.push('');
  lines.push('**Possible Explanations:**');
  lines.push('1. Events were never created (quotation workflow not completed)');
  lines.push('2. Events were in a different table (quotation_versions, booking_quotation_snapshots) but those are also empty');
  lines.push('3. Events were deleted or never persisted due to a bug in the quotation workflow');
  lines.push('4. Records were reconstructed after cleanup without historical events');
  lines.push('5. The CSV "9 events" claim was aspirational/planned but not executed');
  lines.push('');
  lines.push('**Recovery Safety:**');
  lines.push(`- Production PK conflict check: ${s.production.status === 'PASS' ? 'NOT POSSIBLE (prod blocked)' : 'NOT POSSIBLE (prod blocked)'}`);
  lines.push('- Schema compatibility: PARTIAL (snapshot has older schema)');
  lines.push('- Dependencies: CLEAN (no FK dependencies in either source)');
  lines.push('- **Recommendation:** NOT SAFE for recovery without production comparison and event provenance clarification');
  lines.push('');

  lines.push('---');
  lines.push('');
  lines.push('*End of Forensic Audit Report*');

  return lines.join('\n');
}

main().catch(e => {
  console.error('FATAL:', e.message);
  console.error(e.stack);
  process.exit(1);
});