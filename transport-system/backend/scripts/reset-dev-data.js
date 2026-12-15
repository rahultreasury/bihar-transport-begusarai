#!/usr/bin/env node
/**
 * ============================================================
 * Bihar Transport — Development Database Wipe (Zeroed-Out State)
 * ============================================================
 * 
 * Hard safety rules enforced:
 * 1. STRICT ENVIRONMENT LOCK: Requires EXPECTED_DB_BRANCH=development
 *    and DATABASE_URL pointing to ep-aged-truth-azbahrn5 ONLY.
 *    ABORTS immediately if any production hostname detected.
 * 2. NO MORE AI DUMMY DATA: Does NOT run seed scripts or insert
 *    dummy bookings/trips/enquiries/vehicles/drivers/owners.
 * 3. PRESERVE SYSTEM LOGIN & SCHEMA:
 *    - NEVER truncates _prisma_migrations
 *    - PRESERVES System Administrator (admins table)
 *    - PRESERVES system user referenced by MANUAL_ORDER_SYSTEM_USER_ID
 *    - PRESERVES/RE-INITIALIZES default accounting ledger accounts
 *      via JournalService.ensureDefaultAccounts()
 * 
 * USAGE:
 *   node scripts/reset-dev-data.js --confirm-dev-wipe
 * 
 * DRY RUN (default, no --confirm-dev-wipe): prints counts only
 */

'use strict';

require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const JournalService = require('../services/JournalService');

const prisma = new PrismaClient();
const journalService = new JournalService({ prisma });

const args = process.argv.slice(2);
const confirmWipe = args.includes('--confirm-dev-wipe');
const DRY_RUN = !confirmWipe;
const RESET_BATCH_ID = `reset-dev-data-${Date.now()}`;

// ============================================================
// HARD ENVIRONMENT VALIDATION (matches config/prisma.js logic)
// ============================================================
function normalizeHostname(hostname) {
  return hostname.toLowerCase().replace(/\.$/, '');
}

function validateDevelopmentEnvironment() {
  const databaseUrl = process.env.DATABASE_URL;
  const expectedBranch = process.env.EXPECTED_DB_BRANCH;
  const devHostname = process.env.DEV_DB_HOSTNAME;
  const prodPooledHostname = process.env.PROD_DB_POOLED_HOSTNAME;
  const prodDirectHostname = process.env.PROD_DB_DIRECT_HOSTNAME;

  console.log('🔒 ENVIRONMENT VALIDATION');
  console.log('==========================');
  console.log(`EXPECTED_DB_BRANCH: ${expectedBranch}`);
  console.log(`NODE_ENV: ${process.env.NODE_ENV || 'development'}`);

  if (!databaseUrl) {
    throw new Error('FATAL: DATABASE_URL is not set');
  }

  if (expectedBranch !== 'development') {
    throw new Error(`FATAL: EXPECTED_DB_BRANCH must be 'development', got '${expectedBranch}'`);
  }

  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('FATAL: DATABASE_URL is not a valid PostgreSQL connection string');
  }

  const hostname = normalizeHostname(parsed.hostname);
  console.log(`DATABASE_URL hostname: ${hostname}`);

  if (!devHostname) {
    throw new Error('FATAL: DEV_DB_HOSTNAME is not set in environment');
  }
  const approvedDevHostname = normalizeHostname(devHostname);
  console.log(`Approved dev hostname: ${approvedDevHostname}`);

  // Must match exactly the approved development hostname
  if (hostname !== approvedDevHostname) {
    throw new Error(
      `FATAL: DATABASE_URL hostname "${hostname}" does not match approved development hostname "${approvedDevHostname}". ` +
      `Expected: ep-aged-truth-azbahrn5.c-3.ap-southeast-1.aws.neon.tech`
    );
  }

  // Ensure it's not a production hostname
  if (prodPooledHostname && hostname === normalizeHostname(prodPooledHostname)) {
    throw new Error('FATAL: DATABASE_URL matches production pooled hostname. Development must use development branch only.');
  }
  if (prodDirectHostname && hostname === normalizeHostname(prodDirectHostname)) {
    throw new Error('FATAL: DATABASE_URL matches production direct hostname. Development must use development branch only.');
  }

  // Ensure it's not pooled (development must use direct)
  if (hostname.includes('-pooler.')) {
    throw new Error('FATAL: DATABASE_URL uses pooled connection. Development must use direct connection.');
  }

  console.log('✅ Environment validation PASSED: Development branch confirmed\n');
  return hostname;
}

// ============================================================
// TABLE CATEGORIZATION FROM schema.prisma @@map values
// ============================================================

// System/Auth tables to PRESERVE (never truncate)
const PRESERVE_TABLES = [
  '_prisma_migrations',
  'admins',                    // keep System Administrator
  'accounting_accounts',       // keep default ledger accounts
  'document_sequences',        // keep numbering counters (will be reset to 1)
];

// Users table: preserve ONLY admin/system user IDs, delete all customer/driver/partner users
// This is handled specially in deleteUsersPreservingSystem()

// All operational & entity tables to WIPE COMPLETELY (TRUNCATE ... CASCADE)
const TABLES_TO_TRUNCATE = [
  // Timeline/Events/Audit (leaf tables first)
  'trip_timeline',
  'enquiry_events',
  'audit_logs',
  'otp_verifications',
  'password_reset_tokens',
  'booking_events',
  'enquiry_event',           // Note: schema uses enquiry_events, but check both
  'booking_event',           // schema uses booking_events

  // Incidents/Documents/Assignments/Reservations
  'trip_incidents',
  'trip_documents',
  'booking_assignments',
  'reservations',
  'deliveries',
  'driver_assignments',
  'vehicle_assignments',

  // Financial/Ledger (leaf first)
  'invoice_line_items',      // if exists (not in schema but safe)
  'invoices',
  'financial_transactions',
  'trip_advances',
  'trip_settlements',
  'trip_expenses',
  'commission_records',
  'trip_financials',
  'trip_payments',
  'partner_ledger',
  'partner_payments',
  'settlements',
  'journal_entries',
  'journal_lines',
  'party_opening_balances',
  'petrol_pump_fuel_transactions',
  'petrol_pump_bills',
  'petrol_pump_payments',

  // Core Shipment Lifecycle
  'vehicle_hires',
  'trip_dispatches',
  'trips',
  'bookings',
  'quotations',
  'enquiries',
  'booking_quotation_snapshots',
  'quotation_charges',
  'quotation_milestones',
  'quotation_versions',

  // Master entity tables (will be TRUNCATED - all test data removed)
  'drivers',
  'transport_vehicles',
  'vehicle_owners',
  'partners',
  'partner_applications',
  'clients',
  'petrol_pumps',
  'eway_bills',
  'trip_insurances',
  'trip_vehicle_changes',
  'driver_transactions',
  'driver_timeline',

  // Sequences/counters (reset to 1)
  'document_sequences',
];

// Note: 'users' table is handled specially - we DELETE non-system users only
// 'admins' table is PRESERVED entirely

function formatCount(n) {
  return String(n).padStart(8, ' ');
}

async function getAllTableCounts() {
  const tables = await prisma.$queryRawUnsafe(`
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
    AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);
  
  const counts = {};
  for (const t of tables) {
    try {
      const count = await prisma.$queryRawUnsafe(`SELECT COUNT(*) FROM "${t.table_name}"`);
      counts[t.table_name] = Number(count[0].count);
    } catch (e) {
      counts[t.table_name] = `ERROR: ${e.message}`;
    }
  }
  return counts;
}

async function printCounts(counts, label) {
  console.log(`\n📊 ${label}`);
  console.log('─'.repeat(50));
  for (const [table, count] of Object.entries(counts).sort()) {
    console.log(`  ${table}: ${formatCount(count)}`);
  }
}

// ============================================================
// MAIN CLEANUP LOGIC
// ============================================================

async function truncateOperationalTables() {
  console.log('\n🗑️  DELETING OPERATIONAL & ENTITY TABLES (Prisma deleteMany)');
  console.log('============================================================\n');
  
  // Map table names to Prisma model names (camelCase)
  const modelMap = {
    'trip_timeline': 'tripTimeline',
    'enquiry_events': 'enquiryEvent',
    'audit_logs': 'auditLog',
    'otp_verifications': 'otpVerification',
    'password_reset_tokens': 'passwordResetToken',
    'booking_events': 'bookingEvent',
    'trip_incidents': 'trip_incidents',
    'trip_documents': 'tripDocument',
    'booking_assignments': 'bookingAssignment',
    'reservations': 'reservation',
    'deliveries': 'delivery',
    'driver_assignments': 'driverAssignment',
    'vehicle_assignments': 'vehicleAssignment',
    'invoice_line_items': 'invoiceLineItem',
    'invoices': 'invoice',
    'financial_transactions': 'financialTransaction',
    'trip_advances': 'tripAdvance',
    'trip_settlements': 'tripSettlement',
    'trip_expenses': 'tripExpense',
    'commission_records': 'commissionRecord',
    'trip_financials': 'tripFinancial',
    'trip_payments': 'tripPayment',
    'partner_ledger': 'partnerLedger',
    'partner_payments': 'partnerPayment',
    'settlements': 'settlement',
    'journal_entries': 'journalEntry',
    'journal_lines': 'journalLine',
    'party_opening_balances': 'partyOpeningBalance',
    'petrol_pump_fuel_transactions': 'petrolPumpFuelTransaction',
    'petrol_pump_bills': 'petrolPumpBill',
    'petrol_pump_payments': 'petrolPumpPayment',
    'vehicle_hires': 'vehicleHire',
    'trip_dispatches': 'tripDispatch',
    'trips': 'trip',
    'bookings': 'booking',
    'quotations': 'quotations',
    'enquiries': 'enquiry',
    'booking_quotation_snapshots': 'booking_quotation_snapshots',
    'quotation_charges': 'quotation_charges',
    'quotation_milestones': 'quotation_milestones',
    'quotation_versions': 'quotation_versions',
    'drivers': 'driver',
    'transport_vehicles': 'transportVehicle',
    'vehicle_owners': 'vehicleOwner',
    'partners': 'partner',
    'partner_applications': 'partnerApplication',
    'clients': 'client',
    'petrol_pumps': 'petrolPump',
    'eway_bills': 'ewayBill',
    'trip_insurances': 'tripInsurance',
    'trip_vehicle_changes': 'trip_vehicle_changes',
    'driver_transactions': 'driverTransaction',
    'driver_timeline': 'driverTimeline',
    'document_sequences': 'documentSequence',
    'enquiry_followups': 'enquiryFollowup',
    'partner_documents': 'partnerDocument',
  };
  
  // Order: leaf tables first (no FK dependencies), then parents
  // This respects foreign key constraints
  const deletionOrder = [
    // Level 1: Leaf tables (no outgoing FKs to other operational tables)
    'trip_timeline', 'enquiry_events', 'audit_logs', 'otp_verifications',
    'password_reset_tokens', 'booking_events', 'trip_incidents', 'trip_documents',
    'booking_assignments', 'reservations', 'deliveries', 'driver_assignments',
    'vehicle_assignments', 'invoice_line_items',
    
    // Level 2: Tables that reference level 1 or are intermediate
    'invoices', 'financial_transactions', 'trip_advances', 'trip_settlements',
    'trip_expenses', 'commission_records', 'trip_financials', 'trip_payments',
    'partner_ledger', 'partner_payments', 'settlements', 'journal_entries',
    'journal_lines', 'party_opening_balances', 'petrol_pump_fuel_transactions',
    'petrol_pump_bills', 'petrol_pump_payments',
    
    // Level 3: Core shipment lifecycle
    'vehicle_hires', 'trip_dispatches', 'trips', 'bookings', 'quotations',
    'enquiries', 'booking_quotation_snapshots', 'quotation_charges',
    'quotation_milestones', 'quotation_versions',
    
    // Level 4: Master entity tables
    'drivers', 'transport_vehicles', 'vehicle_owners', 'partners',
    'partner_applications', 'clients', 'petrol_pumps', 'eway_bills',
    'trip_insurances', 'trip_vehicle_changes', 'driver_transactions',
    'driver_timeline', 'enquiry_followups', 'partner_documents',
    
    // Level 5: Sequences (reset to 1)
    'document_sequences',
  ];
  
  // Filter to only tables that exist
  const existingTables = await prisma.$queryRawUnsafe(`
    SELECT table_name FROM information_schema.tables 
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
  `);
  const existingTableNames = new Set(existingTables.map(t => t.table_name));
  
  const tablesToDelete = deletionOrder.filter(t => existingTableNames.has(t));
  
  console.log(`Tables to delete (${tablesToDelete.length}):`);
  for (const t of tablesToDelete) {
    console.log(`  - ${t}`);
  }
  console.log('');

  if (DRY_RUN) {
    for (const table of tablesToDelete) {
      try {
        const count = await prisma.$queryRawUnsafe(`SELECT COUNT(*) FROM "${table}"`);
        console.log(`  [DRY RUN] Would DELETE ALL from ${table} (${formatCount(count[0].count)} rows)`);
      } catch (e) {
        console.log(`  [DRY RUN] Would DELETE ALL from ${table} (ERROR counting: ${e.message})`);
      }
    }
    return;
  }

  // Execute deleteMany in order using Prisma models
  for (const table of tablesToDelete) {
    const modelName = modelMap[table];
    if (!modelName) {
      console.log(`  ⚠️  No Prisma model mapping for ${table}, trying raw SQL...`);
      try {
        await prisma.$executeRawUnsafe(`DELETE FROM "${table}";`);
        console.log(`  ✅ DELETED (raw SQL) ${table}`);
      } catch (e) {
        console.error(`  ❌ Failed to DELETE ${table}: ${e.message}`);
        throw e;
      }
      continue;
    }
    
    const model = prisma[modelName];
    if (!model || typeof model.deleteMany !== 'function') {
      console.log(`  ⚠️  Model ${modelName} not found or no deleteMany, trying raw SQL...`);
      try {
        await prisma.$executeRawUnsafe(`DELETE FROM "${table}";`);
        console.log(`  ✅ DELETED (raw SQL) ${table}`);
      } catch (e) {
        console.error(`  ❌ Failed to DELETE ${table}: ${e.message}`);
        throw e;
      }
      continue;
    }
    
    try {
      const result = await model.deleteMany({});
      console.log(`  ✅ DELETED ${formatCount(result.count)} rows from ${table}`);
    } catch (e) {
      // If deleteMany fails due to FK, try raw SQL with CASCADE
      console.log(`  ⚠️  deleteMany failed for ${table}, trying raw SQL DELETE...`);
      try {
        await prisma.$executeRawUnsafe(`DELETE FROM "${table}";`);
        console.log(`  ✅ DELETED (raw SQL) ${table}`);
      } catch (e2) {
        console.error(`  ❌ Failed to DELETE ${table}: ${e2.message}`);
        throw e2;
      }
    }
  }
}

async function deleteUsersPreservingSystem() {
  console.log('\n👥 CLEANING USERS TABLE (preserving system accounts)');
  console.log('====================================================\n');
  
  const manualOrderUserId = process.env.MANUAL_ORDER_SYSTEM_USER_ID;
  console.log(`MANUAL_ORDER_SYSTEM_USER_ID from .env: ${manualOrderUserId || 'NOT SET'}`);
  
  // Find System Administrator user_id (linked to admin)
  const systemAdmin = await prisma.admin.findUnique({
    where: { email: 'admin@bihartransport.com' },
    select: { admin_id: true }
  });
  
  // Get user_ids to preserve
  const preserveUserIds = new Set();
  
  // 1. Preserve MANUAL_ORDER_SYSTEM_USER_ID if valid
  if (manualOrderUserId && !isNaN(parseInt(manualOrderUserId))) {
    preserveUserIds.add(parseInt(manualOrderUserId));
    console.log(`  Preserving MANUAL_ORDER_SYSTEM_USER_ID: ${manualOrderUserId}`);
  }
  
  // 2. Find user linked to System Administrator (if any)
  // Check if there's a user with role='admin' that corresponds
  const adminUsers = await prisma.user.findMany({
    where: { role: 'admin' },
    select: { user_id: true, email: true, first_name: true, last_name: true }
  });
  for (const u of adminUsers) {
    preserveUserIds.add(u.user_id);
    console.log(`  Preserving admin user: ${u.email} (user_id=${u.user_id})`);
  }
  
  if (DRY_RUN) {
    const totalUsers = await prisma.user.count();
    const toDelete = await prisma.user.count({
      where: { user_id: { notIn: Array.from(preserveUserIds) } }
    });
    console.log(`  [DRY RUN] Total users: ${totalUsers}`);
    console.log(`  [DRY RUN] Would DELETE ${toDelete} non-system users`);
    console.log(`  [DRY RUN] Would PRESERVE ${preserveUserIds.size} system user(s): ${Array.from(preserveUserIds).join(', ')}`);
    return;
  }
  
  // Delete all users except preserved ones
  const deleted = await prisma.user.deleteMany({
    where: {
      user_id: { notIn: Array.from(preserveUserIds) }
    }
  });
  
  console.log(`  ✅ Deleted ${formatCount(deleted.count)} non-system users`);
  console.log(`  ✅ Preserved ${preserveUserIds.size} system user(s): ${Array.from(preserveUserIds).join(', ')}`);
}

async function resetDocumentSequences() {
  console.log('\n🔢 RESETTING DOCUMENT SEQUENCES');
  console.log('================================\n');
  
  if (DRY_RUN) {
    const sequences = await prisma.documentSequence.findMany();
    for (const seq of sequences) {
      console.log(`  [DRY RUN] Would reset ${seq.document_type} (year ${seq.year}) from ${seq.next_value} to 1`);
    }
    if (sequences.length === 0) {
      console.log('  [DRY RUN] No document sequences found (will be created on first use)');
    }
    return;
  }
  
  // Reset all sequences to 1
  const result = await prisma.documentSequence.updateMany({
    data: { next_value: 1 }
  });
  
  console.log(`  ✅ Reset ${result.count} document sequence(s) to 1`);
  
  // Verify
  const sequences = await prisma.documentSequence.findMany();
  for (const seq of sequences) {
    console.log(`     ${seq.document_type} (${seq.year}): next_value = ${seq.next_value}`);
  }
}

async function reinitializeDefaultAccounts() {
  console.log('\n📒 RE-INITIALIZING DEFAULT ACCOUNTING ACCOUNTS');
  console.log('===============================================\n');
  
  if (DRY_RUN) {
    const accounts = await prisma.accountingAccount.findMany();
    console.log(`  [DRY RUN] Current accounts: ${accounts.length}`);
    for (const acc of accounts) {
      console.log(`     ${acc.account_code}: ${acc.account_name} (${acc.account_type})`);
    }
    console.log('  [DRY RUN] Would ensure all 10 default accounts exist');
    return;
  }
  
  // Call JournalService.ensureDefaultAccounts() - this is idempotent
  await journalService.ensureDefaultAccounts(prisma);
  
  const accounts = await prisma.accountingAccount.findMany({ orderBy: { account_code: 'asc' } });
  console.log(`  ✅ Default accounts ensured (${accounts.length} total):`);
  for (const acc of accounts) {
    console.log(`     ${acc.account_code}: ${acc.account_name} (${acc.account_type})`);
  }
}

async function verifyAdminUser() {
  console.log('\n👤 VERIFYING SYSTEM ADMINISTRATOR');
  console.log('==================================\n');
  
  const admin = await prisma.admin.findUnique({
    where: { email: 'admin@bihartransport.com' },
    select: { admin_id: true, email: true, full_name: true, role: true, is_active: true, username: true }
  });
  
  if (!admin) {
    console.log('  ❌ CRITICAL: System Administrator NOT FOUND!');
    if (!DRY_RUN) {
      throw new Error('Admin user missing after cleanup - this should never happen');
    }
  } else {
    console.log(`  ✅ System Administrator verified:`);
    console.log(`     admin_id: ${admin.admin_id}`);
    console.log(`     username: ${admin.username}`);
    console.log(`     email: ${admin.email}`);
    console.log(`     full_name: ${admin.full_name}`);
    console.log(`     role: ${admin.role}`);
    console.log(`     is_active: ${admin.is_active}`);
  }
  
  return admin;
}

async function verifySystemUser() {
  console.log('\n👤 VERIFYING MANUAL ORDER SYSTEM USER');
  console.log('======================================\n');
  
  const manualOrderUserId = process.env.MANUAL_ORDER_SYSTEM_USER_ID;
  if (!manualOrderUserId || isNaN(parseInt(manualOrderUserId))) {
    console.log('  ⚠️  MANUAL_ORDER_SYSTEM_USER_ID not set or invalid in .env');
    return;
  }
  
  const userId = parseInt(manualOrderUserId);
  const user = await prisma.user.findUnique({
    where: { user_id: userId },
    select: { user_id: true, email: true, first_name: true, last_name: true, role: true, is_active: true }
  });
  
  if (!user) {
    console.log(`  ❌ WARNING: Manual order system user (user_id=${userId}) NOT FOUND!`);
    console.log('     Manual order creation in admin panel may fail.');
  } else {
    console.log(`  ✅ Manual order system user verified:`);
    console.log(`     user_id: ${user.user_id}`);
    console.log(`     email: ${user.email}`);
    console.log(`     name: ${user.first_name} ${user.last_name}`);
    console.log(`     role: ${user.role}`);
    console.log(`     is_active: ${user.is_active}`);
  }
}

async function printFinalVerification(counts) {
  console.log('\n' + '='.repeat(60));
  console.log('📊 FINAL VERIFICATION SUMMARY');
  console.log('='.repeat(60));
  
  const operationalTables = [
    'enquiries', 'quotations', 'bookings', 'trips', 'vehicle_hires',
    'invoices', 'financial_transactions', 'clients', 'vehicle_owners',
    'transport_vehicles', 'drivers', 'partners', 'partner_applications',
    'reservations', 'deliveries', 'trip_timeline', 'audit_logs',
    'booking_events', 'booking_assignments', 'enquiry_events',
    'otp_verifications', 'password_reset_tokens',
    'trip_advances', 'trip_settlements', 'trip_expenses',
    'trip_financials', 'trip_payments', 'commission_records',
    'settlements', 'partner_ledger', 'partner_payments',
    'journal_entries', 'journal_lines', 'party_opening_balances',
    'petrol_pump_fuel_transactions', 'petrol_pump_bills', 'petrol_pump_payments',
    'driver_transactions', 'driver_timeline', 'driver_assignments',
    'vehicle_assignments', 'trip_documents', 'trip_incidents',
    'trip_dispatches', 'eway_bills', 'trip_insurances',
    'trip_vehicle_changes', 'booking_quotation_snapshots',
    'quotation_charges', 'quotation_milestones', 'quotation_versions',
    'petrol_pumps',
  ];
  
  console.log('\n--- Operational & Entity Tables (MUST BE 0) ---');
  let allZero = true;
  for (const table of operationalTables) {
    const count = counts[table];
    if (count === undefined) continue;
    const isZero = count === 0 || count === '0';
    const status = isZero ? '✅' : '❌';
    if (!isZero) allZero = false;
    console.log(`  ${status} ${table}: ${formatCount(count)}`);
  }
  
  console.log('\n--- System Tables (PRESERVED) ---');
  const systemTables = ['admins', 'users', 'accounting_accounts', 'document_sequences', '_prisma_migrations'];
  for (const table of systemTables) {
    const count = counts[table];
    if (count === undefined) continue;
    console.log(`  🔒 ${table}: ${formatCount(count)}`);
  }
  
  console.log('\n' + '='.repeat(60));
  if (allZero) {
    console.log('✅ SUCCESS: ALL OPERATIONAL TABLES ARE AT ZERO');
    console.log('✅ Clean zeroed-out state achieved for manual testing');
  } else {
    console.log('❌ FAILURE: Some operational tables still have data');
  }
  console.log('='.repeat(60) + '\n');
  
  return allZero;
}

async function main() {
  console.log('╔══════════════════════════════════════════════════════════════╗');
  console.log('║  Bihar Transport — Development Database Wipe                ║');
  console.log('║  Zeroed-out state for manual testing at localhost:5173/admin ║');
  console.log('╚══════════════════════════════════════════════════════════════╝\n');
  
  console.log(`Mode: ${DRY_RUN ? 'DRY RUN (read-only)' : 'CONFIRMED — WILL PERMANENTLY DELETE DATA'}`);
  console.log(`Batch ID: ${RESET_BATCH_ID}`);
  console.log(`Timestamp: ${new Date().toISOString()}\n`);
  
  if (DRY_RUN) {
    console.log('⚠️  DRY RUN MODE - No data will be deleted');
    console.log('   Run with --confirm-dev-wipe to execute the wipe\n');
  } else {
    console.log('⚠️  CONFIRMED MODE - DATA WILL BE PERMANENTLY DELETED');
    console.log('   This action cannot be undone\n');
  }
  
  // Step 0: Hard environment validation
  validateDevelopmentEnvironment();
  
  // Step 1: Get initial counts
  console.log('📊 INITIAL TABLE COUNTS');
  console.log('========================\n');
  const initialCounts = await getAllTableCounts();
  printCounts(initialCounts, 'BEFORE WIPE');
  
  // Step 2: Execute cleanup
  if (!DRY_RUN) {
    await truncateOperationalTables();
    await deleteUsersPreservingSystem();
    await resetDocumentSequences();
    await reinitializeDefaultAccounts();
  } else {
    // Dry run previews
    await truncateOperationalTables();
    await deleteUsersPreservingSystem();
    await resetDocumentSequences();
    await reinitializeDefaultAccounts();
  }
  
  // Step 3: Verify preserved accounts
  await verifyAdminUser();
  await verifySystemUser();
  
  // Step 4: Get final counts
  console.log('\n📊 FINAL TABLE COUNTS');
  console.log('======================\n');
  const finalCounts = await getAllTableCounts();
  printCounts(finalCounts, 'AFTER WIPE');
  
  // Step 5: Final verification
  const success = await printFinalVerification(finalCounts);
  
  if (DRY_RUN) {
    console.log('\n⚠️  This was a DRY RUN - no data was actually deleted');
    console.log('   Run with --confirm-dev-wipe to execute the wipe');
    console.log('\n   Example:');
    console.log('   node scripts/reset-dev-data.js --confirm-dev-wipe\n');
  } else if (success) {
    console.log('\n✅ DEVELOPMENT DATABASE WIPE COMPLETE');
    console.log('   All operational/entity tables zeroed out');
    console.log('   System Administrator login preserved');
    console.log('   Manual order system user preserved');
    console.log('   Default accounting accounts initialized');
    console.log('   Document sequences reset to 1');
    console.log('   Ready for manual testing at http://localhost:5173/admin\n');
  } else {
    console.log('\n❌ WIPE COMPLETED WITH ISSUES - Review output above');
    process.exit(1);
  }
}

main()
  .catch(async (e) => {
    console.error('\n❌ WIPE FAILED:', e.message);
    console.error(e.stack);
    await prisma.$disconnect();
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });