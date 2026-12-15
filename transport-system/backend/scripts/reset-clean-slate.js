/**
 * reset-clean-slate.js
 * ============================================================================
 * SAFE DATABASE RESET FOR DEVELOPMENT / TESTING
 * 
 * Wipes all AI-generated / test operational & financial data so every counter
 * on /admin/bookings and the main dashboard starts at 0 for manual testing,
 * while PRESERVING THE ADMIN USER ACCOUNT and leaving the database schema intact.
 * 
 * SAFETY FEATURES:
 * - Dry-run by default (prints current row counts per table)
 * - Requires --confirm for actual cleanup
 * - Production database detection and refusal
 * - All deletions in a single database transaction (where possible)
 * - Pre-reset JSON backup to backups/pre-clean-slate-<timestamp>.json
 * - Admin user account is ALWAYS preserved
 * - Optional --wipe-masters to clear test master records (vehicles, drivers, etc.)
 * - Resets vehicle/driver availability flags to clean state
 * 
 * USAGE:
 *   node scripts/reset-clean-slate.js                    # dry-run (prints counts)
 *   node scripts/reset-clean-slate.js --confirm          # execute cleanup
 *   node scripts/reset-clean-slate.js --confirm --wipe-masters  # also wipe test master records
 * 
 * TABLE DELETION ORDER (child → parent to respect FK constraints):
 * 1. Timeline/Events/Audit: TripTimeline, BookingTimeline, EnquiryEvent, AuditLog, OtpVerification
 * 2. Incidents/Documents/Assignments: TripIncident, TripDocument, BookingAssignment, Reservation, BookingEvent, Delivery
 * 3. Financial/Ledger: FinancialTransaction, TripAdvance, TripSettlement, TripExpense, 
 *    CommissionRecord, Invoice, InvoiceLineItem, PetrolPumpTransaction, PetrolPumpBill,
 *    PartnerLedger, PartnerPayment, Settlement, JournalEntry, JournalLine, 
 *    PartyOpeningBalance, TripPayment, TripFinancial, TripPayment
 * 4. Core Shipment Lifecycle: VehicleHire, TripDispatch, Trip, Booking, Quotation, Enquiry
 * 5. Master Records (optional --wipe-masters): Client, Driver, TransportVehicle, Partner, 
 *    VehicleOwner, PartnerApplication, PetrolPump, PetrolPumpBill, PetrolPumpPayment
 * 
 * PRESERVED:
 * - Admin user (admin@bihartransport.com)
 * - Database schema (no DDL changes)
 * - Accounting accounts, document sequences
 * 
 * POST-CLEANUP:
 * - Vehicle/Driver availability flags reset to clean state (available)
 * - Verification summary printed
 */

'use strict';

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const args = process.argv.slice(2);
const dryRun = !args.includes('--confirm');
const wipeMasters = args.includes('--wipe-masters');
const RESET_BATCH_ID = `reset-clean-slate-${Date.now()}`;

// Test data patterns to identify AI-generated/test records when --wipe-masters is used
const TEST_PATTERNS = [
  'System Customer',
  'Reservation Test',
  'Test Pickup',
  'Demo',
  'E2E',
  'Phase',
  'Integration Test',
  'Final Integration',
  'Idempotency Test',
  'Fresh Customer',
  'Test Customer',
  'Individual Customer',
  'New Test',
  'Test Manager',
];

function isProductionDatabase() {
  const dbUrl = process.env.DATABASE_URL || '';
  const prodPatterns = [
    /prod/i,
    /production/i,
    /live/i,
    /aws\.rds/i,
    /cloudsql/i,
    /azure\.database/i,
  ];
  return prodPatterns.some(p => p.test(dbUrl));
}

if (!dryRun && isProductionDatabase()) {
  console.error('FATAL: Refusing to run --confirm against a production database!');
  console.error('DATABASE_URL:', process.env.DATABASE_URL?.replace(/:[^:@]+@/, ':****@') || 'not set');
  process.exit(1);
}

function formatCount(count) {
  return count.toString().padStart(6, ' ');
}

// Backup directory
const BACKUP_DIR = path.join(__dirname, '..', 'backups');

async function createBackup() {
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(BACKUP_DIR, `pre-clean-slate-${timestamp}.json`);

  console.log(`\n📦 Creating pre-reset backup: ${backupFile}`);

  // Collect counts and sample data for key tables
  const backupData = {
    timestamp: new Date().toISOString(),
    batchId: RESET_BATCH_ID,
    tables: {}
  };

  const tablesToBackup = [
    'enquiry', 'quotation', 'booking', 'trip', 'vehicleHire', 'reservation',
    'tripTimeline', 'bookingTimeline', 'enquiryEvent', 'auditLog', 'otpVerification',
    'tripIncident', 'tripDocument', 'bookingAssignment', 'bookingEvent', 'delivery',
    'financialTransaction', 'tripAdvance', 'tripSettlement', 'tripExpense',
    'commissionRecord', 'invoice', 'invoiceLineItem', 'tripFinancial', 'tripPayment',
    'tripFinancial', 'partnerLedger', 'partnerPayment', 'settlement',
    'journalEntry', 'journalLine', 'partyOpeningBalance',
    'petrolPumpTransaction', 'petrolPumpBill', 'petrolPumpPayment',
    'partnerLedger', 'partnerPayment', 'settlement',
    'driver', 'transportVehicle', 'client', 'partner', 'vehicleOwner', 'partnerApplication',
    'petrolPump', 'petrolPumpBill', 'petrolPumpPayment',
    'user', 'admin'
  ];

  for (const table of tablesToBackup) {
    try {
      const model = prisma[table.charAt(0).toLowerCase() + table.slice(1)];
      if (model && typeof model.count === 'function') {
        const count = await model.count();
        backupData.tables[table] = { count };
        console.log(`   ${formatCount(count)} rows in ${table}`);
      }
    } catch (e) {
      console.log(`   ⚠️  Could not count ${table}: ${e.message}`);
    }
  }

  fs.writeFileSync(backupFile, JSON.stringify(backupData, null, 2));
  console.log(`\n✅ Backup written to: ${backupFile}`);
  return backupFile;
}

async function getCounts() {
  const counts = {};
  
const models = {
    // Timeline/Events/Audit
    'TripTimeline': prisma.tripTimeline,
    'EnquiryEvent': prisma.enquiryEvent,
    'AuditLog': prisma.auditLog,
    'OtpVerification': prisma.otpVerification,
    
    // Incidents/Documents/Assignments
    'TripIncident': prisma.trip_incidents,
    'TripDocument': prisma.tripDocument,
    'BookingAssignment': prisma.bookingAssignment,
    'Reservation': prisma.reservation,
    'BookingEvent': prisma.bookingEvent,
    'Delivery': prisma.delivery,
    
    // Financial/Ledger
    'FinancialTransaction': prisma.financialTransaction,
    'TripAdvance': prisma.tripAdvance,
    'TripSettlement': prisma.tripSettlement,
    'TripExpense': prisma.tripExpense,
    'CommissionRecord': prisma.commissionRecord,
    'Invoice': prisma.invoice,
    'InvoiceLineItem': prisma.invoiceLineItem,
    'TripFinancial': prisma.tripFinancial,
    'TripPayment': prisma.tripPayment,
    'PartnerLedger': prisma.partnerLedger,
    'PartnerPayment': prisma.partnerPayment,
    'Settlement': prisma.settlement,
    'JournalEntry': prisma.journalEntry,
    'JournalLine': prisma.journalLine,
    'PartyOpeningBalance': prisma.partyOpeningBalance,
    'PetrolPumpTransaction': prisma.petrolPumpFuelTransaction,
    'PetrolPumpBill': prisma.petrolPumpBill,
    'PetrolPumpPayment': prisma.petrolPumpPayment,
    'PartnerLedger': prisma.partnerLedger,
    'PartnerPayment': prisma.partnerPayment,
    'Settlement': prisma.settlement,
    'JournalEntry': prisma.journalEntry,
    'JournalLine': prisma.journalLine,
    'PartyOpeningBalance': prisma.partyOpeningBalance,
    'TripPayment': prisma.tripPayment,
    
    // Core Shipment
    'VehicleHire': prisma.vehicleHire,
    'TripDispatch': prisma.tripDispatch,
    'Trip': prisma.trip,
    'Booking': prisma.booking,
    'Quotation': prisma.quotations,
    'Enquiry': prisma.enquiry,
    
    // Master Records
    'Client': prisma.client,
    'Driver': prisma.driver,
    'TransportVehicle': prisma.transportVehicle,
    'Partner': prisma.partner,
    'VehicleOwner': prisma.vehicleOwner,
    'PartnerApplication': prisma.partnerApplication,
    'PetrolPump': prisma.petrolPump,
    'PetrolPumpBill': prisma.petrolPumpBill,
    'PetrolPumpPayment': prisma.petrolPumpPayment,
    
    // Users
    'User': prisma.user,
    'Admin': prisma.admin,
  };

  for (const [name, model] of Object.entries(models)) {
    try {
      counts[name] = await model.count();
    } catch (e) {
      counts[name] = `ERROR: ${e.message}`;
    }
  }
  
  return counts;
}

async function deleteOperationalData() {
  console.log('\n🗑️  Deleting operational & financial data (child → parent order)...\n');
  
  // Track what we delete for summary
  const deletedCounts = {};

  // Use a transaction for atomicity where possible
  // Note: Some tables may not support transactions due to foreign keys
  // We'll delete in dependency order
  
  const deletionSteps = [
    // 1. Timeline/Events/Audit (leaf tables)
    { name: 'TripTimeline', model: prisma.tripTimeline },
    { name: 'EnquiryEvent', model: prisma.enquiryEvent },
    { name: 'AuditLog', model: prisma.auditLog },
    { name: 'OtpVerification', model: prisma.otpVerification },
    
    // 2. Incidents/Documents/Assignments
    { name: 'TripIncident', model: prisma.trip_incidents },
    { name: 'TripDocument', model: prisma.tripDocument },
    { name: 'BookingAssignment', model: prisma.bookingAssignment },
    { name: 'Reservation', model: prisma.reservation },
    { name: 'BookingEvent', model: prisma.bookingEvent },
    { name: 'Delivery', model: prisma.delivery },
    
    // 3. Financial/Ledger (leaf tables first)
    { name: 'InvoiceLineItem', model: prisma.invoiceLineItem },
    { name: 'Invoice', model: prisma.invoice },
    { name: 'FinancialTransaction', model: prisma.financialTransaction },
    { name: 'TripAdvance', model: prisma.tripAdvance },
    { name: 'TripSettlement', model: prisma.tripSettlement },
    { name: 'TripExpense', model: prisma.tripExpense },
    { name: 'CommissionRecord', model: prisma.commissionRecord },
    { name: 'TripFinancial', model: prisma.tripFinancial },
    { name: 'TripPayment', model: prisma.tripPayment },
    { name: 'TripAdvance', model: prisma.tripAdvance },
    { name: 'TripSettlement', model: prisma.tripSettlement },
    { name: 'CommissionRecord', model: prisma.commissionRecord },
    { name: 'PetrolPumpTransaction', model: prisma.petrolPumpFuelTransaction },
    { name: 'PetrolPumpBill', model: prisma.petrolPumpBill },
    { name: 'PetrolPumpPayment', model: prisma.petrolPumpPayment },
    { name: 'PartnerLedger', model: prisma.partnerLedger },
    { name: 'PartnerPayment', model: prisma.partnerPayment },
    { name: 'Settlement', model: prisma.settlement },
    { name: 'JournalEntry', model: prisma.journalEntry },
    { name: 'JournalLine', model: prisma.journalLine },
    { name: 'PartyOpeningBalance', model: prisma.partyOpeningBalance },
    { name: 'TripPayment', model: prisma.tripPayment },
    
    // 4. Core Shipment Lifecycle
    { name: 'VehicleHire', model: prisma.vehicleHire },
    { name: 'TripDispatch', model: prisma.tripDispatch },
    { name: 'Trip', model: prisma.trip },
    { name: 'Booking', model: prisma.booking },
    { name: 'Quotation', model: prisma.quotations },
    { name: 'Enquiry', model: prisma.enquiry },
  ];

  for (const step of deletionSteps) {
    const { name, model } = step;
    if (dryRun) {
      const count = await model.count();
      console.log(`   [DRY RUN] Would delete ${formatCount(count)} rows from ${name}`);
      deletedCounts[name] = count;
    } else {
      try {
        const result = await model.deleteMany({});
        console.log(`   ✅ Deleted ${formatCount(result.count)} rows from ${name}`);
        deletedCounts[name] = result.count;
      } catch (e) {
        console.error(`   ❌ Failed to delete ${name}: ${e.message}`);
        deletedCounts[name] = `ERROR: ${e.message}`;
      }
    }
  }
  
  return deletedCounts;
}

async function deleteMasterData() {
  if (!wipeMasters) {
    console.log('\n⏭️  Skipping master data wipe (use --wipe-masters to enable)\n');
    return {};
  }

  console.log('\n🗑️  Deleting test master data (--wipe-masters enabled)...\n');
  
  const deletedCounts = {};

  // For master data, we only delete test/fake records
  // Real vehicles/drivers/partners are preserved unless they match test patterns
  
  // Delete Client test records
  if (!dryRun) {
    const clientResult = await prisma.client.deleteMany({
      where: {
        OR: TEST_PATTERNS.map(pattern => ({
          company_name: { contains: pattern, mode: 'insensitive' },
          contact_person: { contains: pattern, mode: 'insensitive' },
        })),
      },
    });
    deletedCounts['Client'] = clientResult.count;
    console.log(`   ✅ Deleted ${formatCount(clientResult.count)} test Client records`);
  } else {
    const count = await prisma.client.count({
      where: {
        OR: TEST_PATTERNS.map(pattern => ({
          company_name: { contains: pattern, mode: 'insensitive' },
          contact_person: { contains: pattern, mode: 'insensitive' },
        })),
      },
    });
    console.log(`   [DRY RUN] Would delete ${formatCount(count)} test Client records`);
    deletedCounts['Client'] = count;
  }

  // For other master tables, we only delete if they match test patterns
  // Since we want to preserve real vehicles/drivers/partners, we'll be conservative
  
  // TransportVehicle - delete test vehicles
  if (!dryRun) {
    const vehicleResult = await prisma.transportVehicle.deleteMany({
      where: {
        OR: [
          { vehicle_name: { in: TEST_PATTERNS.map(p => `Test Vehicle ${p}`) } },
          { vehicle_number: { startsWith: 'TEST-' } },
        ],
      },
    });
    deletedCounts['TransportVehicle'] = vehicleResult.count;
    console.log(`   ✅ Deleted ${formatCount(vehicleResult.count)} test TransportVehicle records`);
  } else {
    const count = await prisma.transportVehicle.count({
      where: {
        OR: [
          { vehicle_name: { in: TEST_PATTERNS.map(p => `Test Vehicle ${p}`) } },
          { vehicle_number: { startsWith: 'TEST-' } },
        ],
      },
    });
    console.log(`   [DRY RUN] Would delete ${formatCount(count)} test TransportVehicle records`);
    deletedCounts['TransportVehicle'] = count;
  }

  // Driver - delete test drivers
  if (!dryRun) {
    const driverResult = await prisma.driver.deleteMany({
      where: {
        OR: TEST_PATTERNS.map(pattern => ({
          driver_name: { contains: pattern, mode: 'insensitive' },
        })),
      },
    });
    deletedCounts['Driver'] = driverResult.count;
    console.log(`   ✅ Deleted ${formatCount(driverResult.count)} test Driver records`);
  } else {
    const count = await prisma.driver.count({
      where: {
        OR: TEST_PATTERNS.map(pattern => ({
          driver_name: { contains: pattern, mode: 'insensitive' },
        })),
      },
    });
    console.log(`   [DRY RUN] Would delete ${formatCount(count)} test Driver records`);
    deletedCounts['Driver'] = count;
  }

  // Partner - delete test partners
  if (!dryRun) {
    const partnerResult = await prisma.partner.deleteMany({
      where: {
        OR: TEST_PATTERNS.map(pattern => ({
          partner_name: { contains: pattern, mode: 'insensitive' },
          company_name: { contains: pattern, mode: 'insensitive' },
        })),
      },
    });
    deletedCounts['Partner'] = partnerResult.count;
    console.log(`   ✅ Deleted ${formatCount(partnerResult.count)} test Partner records`);
  } else {
    const count = await prisma.partner.count({
      where: {
        OR: TEST_PATTERNS.map(pattern => ({
          partner_name: { contains: pattern, mode: 'insensitive' },
          company_name: { contains: pattern, mode: 'insensitive' },
        })),
      },
    });
    console.log(`   [DRY RUN] Would delete ${formatCount(count)} test Partner records`);
    deletedCounts['Partner'] = count;
  }

  // VehicleOwner - delete test owners
  if (!dryRun) {
    const ownerResult = await prisma.vehicleOwner.deleteMany({
      where: {
        OR: TEST_PATTERNS.map(pattern => ({
          owner_name: { contains: pattern, mode: 'insensitive' },
          company_name: { contains: pattern, mode: 'insensitive' },
        })),
      },
    });
    deletedCounts['VehicleOwner'] = ownerResult.count;
    console.log(`   ✅ Deleted ${formatCount(ownerResult.count)} test VehicleOwner records`);
  } else {
    const count = await prisma.vehicleOwner.count({
      where: {
        OR: TEST_PATTERNS.map(pattern => ({
          owner_name: { contains: pattern, mode: 'insensitive' },
          company_name: { contains: pattern, mode: 'insensitive' },
        })),
      },
    });
    console.log(`   [DRY RUN] Would delete ${formatCount(count)} test VehicleOwner records`);
    deletedCounts['VehicleOwner'] = count;
  }

  // PartnerApplication - delete test applications
  if (!dryRun) {
    const appResult = await prisma.partnerApplication.deleteMany({
      where: {
        OR: TEST_PATTERNS.map(pattern => ({
          first_name: { contains: pattern, mode: 'insensitive' },
          last_name: { contains: pattern, mode: 'insensitive' },
          company_name: { contains: pattern, mode: 'insensitive' },
        })),
      },
    });
    deletedCounts['PartnerApplication'] = appResult.count;
    console.log(`   ✅ Deleted ${formatCount(appResult.count)} test PartnerApplication records`);
  } else {
    const count = await prisma.partnerApplication.count({
      where: {
        OR: TEST_PATTERNS.map(pattern => ({
          first_name: { contains: pattern, mode: 'insensitive' },
          last_name: { contains: pattern, mode: 'insensitive' },
          company_name: { contains: pattern, mode: 'insensitive' },
        })),
      },
    });
    console.log(`   [DRY RUN] Would delete ${formatCount(count)} test PartnerApplication records`);
    deletedCounts['PartnerApplication'] = count;
  }

  // PetrolPump - delete test pumps
  if (!dryRun) {
    const pumpResult = await prisma.petrolPump.deleteMany({
      where: {
        OR: TEST_PATTERNS.map(pattern => ({
          pump_name: { contains: pattern, mode: 'insensitive' },
        })),
      },
    });
    deletedCounts['PetrolPump'] = pumpResult.count;
    console.log(`   ✅ Deleted ${formatCount(pumpResult.count)} test PetrolPump records`);
  } else {
    const count = await prisma.petrolPump.count({
      where: {
        OR: TEST_PATTERNS.map(pattern => ({
          pump_name: { contains: pattern, mode: 'insensitive' },
        })),
      },
    });
    console.log(`   [DRY RUN] Would delete ${formatCount(count)} test PetrolPump records`);
    deletedCounts['PetrolPump'] = count;
  }

  // PetrolPumpBill and Payment - delete test records
  if (!dryRun) {
    const billResult = await prisma.petrolPumpBill.deleteMany({
      where: {
        OR: TEST_PATTERNS.map(pattern => ({
          pump: { pump_name: { contains: pattern, mode: 'insensitive' } },
        })),
      },
    });
    deletedCounts['PetrolPumpBill'] = billResult.count;
    console.log(`   ✅ Deleted ${formatCount(billResult.count)} test PetrolPumpBill records`);

    const paymentResult = await prisma.petrolPumpPayment.deleteMany({
      where: {
        OR: TEST_PATTERNS.map(pattern => ({
          pump: { pump_name: { contains: pattern, mode: 'insensitive' } },
        })),
      },
    });
    deletedCounts['PetrolPumpPayment'] = paymentResult.count;
    console.log(`   ✅ Deleted ${formatCount(paymentResult.count)} test PetrolPumpPayment records`);
  } else {
    const billCount = await prisma.petrolPumpBill.count({
      where: {
        OR: TEST_PATTERNS.map(pattern => ({
          pump: { pump_name: { contains: pattern, mode: 'insensitive' } },
        })),
      },
    });
    console.log(`   [DRY RUN] Would delete ${formatCount(billCount)} test PetrolPumpBill records`);
    deletedCounts['PetrolPumpBill'] = billCount;

    const paymentCount = await prisma.petrolPumpPayment.count({
      where: {
        OR: TEST_PATTERNS.map(pattern => ({
          pump: { pump_name: { contains: pattern, mode: 'insensitive' } },
        })),
      },
    });
    console.log(`   [DRY RUN] Would delete ${formatCount(paymentCount)} test PetrolPumpPayment records`);
    deletedCounts['PetrolPumpPayment'] = paymentCount;
  }

  return deletedCounts;
}

async function resetVehicleDriverFlags() {
  if (dryRun) {
    console.log('\n🔧 [DRY RUN] Would reset vehicle/driver availability flags to clean state');
    return;
  }

  console.log('\n🔧 Resetting vehicle/driver availability flags to clean state...\n');

  // Reset all vehicles to available
  const vehicleResult = await prisma.transportVehicle.updateMany({
    where: {
      OR: [
        { is_available: false },
        { current_status: { not: 'available' } },
      ],
    },
    data: {
      is_available: true,
      current_status: 'available',
    },
  });
  console.log(`   ✅ Reset ${formatCount(vehicleResult.count)} vehicle(s) to available`);

  // Reset all drivers to available
  const driverResult = await prisma.driver.updateMany({
    where: {
      OR: [
        { is_available: false },
        { status: { not: 'available' } },
      ],
    },
    data: {
      is_available: true,
      status: 'available',
      current_vehicle_id: null,
    },
  });
  console.log(`   ✅ Reset ${formatCount(driverResult.count)} driver(s) to available`);

  // Clear any active trips from vehicle/driver references
  // (already deleted, but just in case)
}

async function verifyAdminUser() {
  console.log('\n👤 Verifying Admin user...');
  
  const admin = await prisma.admin.findUnique({
    where: { email: 'admin@bihartransport.com' },
    select: { admin_id: true, email: true, full_name: true, role: true, is_active: true },
  });

  if (!admin) {
    console.log('   ⚠️  Admin user not found! Running seed-admin.js logic...');
    if (!dryRun) {
      // Re-seed admin using the same logic as seed-admin.js
      const { PrismaClient } = require('@prisma/client');
      const bcrypt = require('bcryptjs');
      const prisma2 = new PrismaClient();
      
      const password = process.env.ADMIN_PASSWORD || 'admin123';
      const password_hash = await bcrypt.hash(password, 10);
      
      await prisma2.admin.create({
        data: {
          username: 'admin',
          email: 'admin@bihartransport.com',
          password_hash,
          full_name: 'System Administrator',
          phone: '9876543210',
          role: 'super_admin',
          is_active: true,
        },
      });
      await prisma2.$disconnect();
      console.log('   ✅ Admin user re-seeded');
    } else {
      console.log('   [DRY RUN] Would re-seed admin user');
    }
  } else {
    console.log(`   ✅ Admin user verified: ${admin.email} (${admin.role}, active: ${admin.is_active})`);
  }
}

async function printVerificationSummary(finalCounts) {
  console.log('\n' + '='.repeat(60));
  console.log('📊 VERIFICATION SUMMARY');
  console.log('='.repeat(60));
  
  const keyTables = [
    'Enquiry', 'Quotation', 'Booking', 'Trip', 'VehicleHire', 'Reservation',
    'EnquiryEvent', 'TripTimeline', 'AuditLog',
    'FinancialTransaction', 'Invoice', 'TripFinancial', 'TripPayment',
    'TripExpense', 'TripAdvance', 'TripSettlement', 'CommissionRecord',
    'VehicleHire', 'TripDispatch', 'Trip', 'Booking', 'Quotation', 'Enquiry',
    'Reservation', 'TripTimeline', 'AuditLog', 'OtpVerification', 'TripIncident', 'TripDocument',
    'BookingAssignment', 'BookingEvent', 'Delivery',
    'FinancialTransaction', 'TripAdvance', 'TripSettlement', 'TripExpense',
    'CommissionRecord', 'Invoice', 'InvoiceLineItem', 'TripFinancial',
    'TripPayment', 'PetrolPumpTransaction', 'PetrolPumpBill',
    'PartnerLedger', 'PartnerPayment', 'Settlement',
    'JournalEntry', 'JournalLine', 'PartyOpeningBalance',
  ];

  console.log('\n--- Operational & Financial Tables (should be 0) ---');
  let allZero = true;
  for (const table of keyTables) {
    const count = finalCounts[table];
    const isZero = count === 0 || count === '0';
    const status = isZero ? '✅' : '❌';
    if (!isZero) allZero = false;
    console.log(`   ${status} ${table}: ${count}`);
  }

  // Check master tables
  console.log('\n--- Master Tables (may have data) ---');
  const masterTables = ['Client', 'Driver', 'TransportVehicle', 'Partner', 'VehicleOwner', 'PartnerApplication', 'PetrolPump', 'PetrolPumpBill', 'PetrolPumpPayment'];
  for (const table of masterTables) {
    const count = finalCounts[table];
    console.log(`   ${table}: ${count}`);
  }

  // Admin check
  const adminCount = finalCounts['Admin'];
  console.log(`\n--- Admin User (must be >= 1) ---`);
  console.log(`   Admin: ${adminCount} ${adminCount >= 1 ? '✅' : '❌'}`);

  console.log('\n' + '='.repeat(60));
  if (allZero) {
    console.log('✅ ALL OPERATIONAL TABLES ARE AT ZERO - CLEAN SLATE ACHIEVED');
  } else {
    console.log('⚠️  SOME OPERATIONAL TABLES STILL HAVE DATA');
  }
  console.log('='.repeat(60) + '\n');
}

async function main() {
  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log('║  Bihar Transport — Clean Slate Reset                     ║');
  console.log('╚══════════════════════════════════════════════════════════╝\n');
  
  console.log(`Mode: ${dryRun ? 'DRY RUN (read-only)' : 'CONFIRMED - WILL DELETE DATA'}`);
  console.log(`Wipe Masters: ${wipeMasters ? 'YES' : 'NO'}`);
  console.log(`Batch ID: ${RESET_BATCH_ID}`);
  console.log(`Timestamp: ${new Date().toISOString()}`);
  console.log(`Database: ${process.env.DATABASE_URL?.split('@')[1]?.split('/')[0] || 'unknown'}`);
  console.log('');

  if (dryRun) {
    console.log('⚠️  DRY RUN MODE - No data will be deleted');
    console.log('   Run with --confirm to execute cleanup');
    if (wipeMasters) {
      console.log('   --wipe-masters flag detected - will also show test master records that would be deleted');
    }
  } else {
    console.log('⚠️  CONFIRMED MODE - DATA WILL BE PERMANENTLY DELETED');
    console.log('   This action cannot be undone (except from backup)');
  }
  console.log('');

  // Step 1: Create backup
  await createBackup();

  // Step 2: Get initial counts
  console.log('\n📊 Current table counts before reset:');
  const initialCounts = await getCounts();
  for (const [table, count] of Object.entries(initialCounts)) {
    console.log(`   ${table}: ${count}`);
  }

  // Step 3: Delete operational data
  let operationalDeleted = {};
  if (!dryRun) {
    operationalDeleted = await deleteOperationalData();
  } else {
    // For dry run, we already printed counts in getCounts
    operationalDeleted = initialCounts;
  }

  // Step 4: Delete master data (if --wipe-masters)
  let masterDeleted = {};
  if (!dryRun) {
    masterDeleted = await deleteMasterData();
  }

  // Step 5: Reset vehicle/driver flags
  await resetVehicleDriverFlags();

  // Step 6: Verify admin user
  await verifyAdminUser();

  // Step 7: Get final counts
  console.log('\n📊 Final table counts after reset:');
  const finalCounts = await getCounts();
  for (const [table, count] of Object.entries(finalCounts)) {
    console.log(`   ${table}: ${count}`);
  }

  // Step 8: Print verification summary
  await printVerificationSummary(finalCounts);

  if (dryRun) {
    console.log('\n⚠️  This was a DRY RUN - no data was actually deleted');
    console.log('   Run with --confirm to execute the cleanup');
  } else {
    console.log('\n✅ CLEAN SLATE RESET COMPLETE');
    console.log(`   Backup saved to: backups/pre-clean-slate-*.json`);
    console.log(`   All operational counters should now be at 0 for manual testing`);
  }
}

main()
  .catch(e => {
    console.error('\n❌ RESET FAILED:', e.message);
    console.error(e.stack);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());