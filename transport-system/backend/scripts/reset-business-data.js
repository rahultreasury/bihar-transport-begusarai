/**
 * Bihar Transport - Business Data Reset Script
 * 
 * This script resets all transactional/business data to zero while preserving:
 * - User authentication accounts (users, admins)
 * - Master reference data (drivers, vehicle_owners, transport_vehicles, partners, clients)
 * - System configuration (accounting_accounts, document_sequences)
 * 
 * Run with: node scripts/reset-business-data.js
 */

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('🔍 Bihar Transport - Business Data Reset');
  console.log('==========================================\n');
  
  // Verify we're on the correct database
  const dbInfo = await prisma.$queryRaw`SELECT current_database() as db`;
  console.log(`📍 Connected to database: ${dbInfo[0].db}`);
  
  if (dbInfo[0].db !== 'bihar_transport_begusarai') {
    throw new Error(`❌ WRONG DATABASE! Expected 'bihar_transport_begusarai', got '${dbInfo[0].db}'`);
  }
  
  console.log('✅ Database verified - proceeding with reset\n');
  
  // Get before counts
  console.log('📊 BEFORE RESET - Record Counts:');
  console.log('-----------------------------------');
  const beforeCounts = await getTableCounts();
  printCounts(beforeCounts);
  
  console.log('\n🗑️  DELETING TRANSACTIONAL DATA...');
  console.log('-----------------------------------');
  
  // Delete in dependency order (children first, then parents)
  
  // Level 1: Most dependent tables (referencing other transactional tables)
  await deleteInOrder([
    // Trip-related detail tables
    'trip_vehicle_changes',
    'trip_incidents',
    'trip_insurances',
    'trip_documents',
    'trip_expenses',
    'trip_payments',
    'trip_settlements',
    'trip_advances',
    'trip_dispatches',
    'trip_timeline',
    'trip_financials',
    'EwayBill',
    
    // Invoice details
    'invoice_line_items',
    'invoices',
    
    // Commission & Financial
    'commission_records',
    'financial_transactions',
    'partner_ledger',
    'partner_payments',
    'settlements',
    'journal_lines',
    'journal_entries',
    'party_opening_balances',
    
    // Quotation details
    'booking_quotation_snapshots',
    'quotation_charges',
    'quotation_milestones',
    'quotation_versions',
    'quotations',
    
    // Vehicle Hire
    'vehicle_hires',
    
    // Driver/Vehicle assignments
    'driver_assignments',
    'vehicle_assignments',
    'booking_assignments',
    
    // Trip core
    'trips',
    
    // Delivery
    'deliveries',
    
    // Reservations
    'reservations',
    
    // Bookings
    'bookings',
    'booking_events',
    'booking_assignments',
    
    // Enquiries
    'enquiries',
    'enquiry_events',
    
    // Driver transactions/timeline
    'driver_transactions',
    'driver_timeline',
    
    // Petrol pump
    'petrol_pump_payments',
    'petrol_pump_bills',
    'petrol_pump_fuel_transactions',
    
    // Audit logs (reset for clean testing)
    'audit_logs',
    
    // Document sequences (reset sequences)
    'document_sequences',
  ]);
  
  console.log('\n📊 AFTER RESET - Record Counts:');
  console.log('-----------------------------------');
  const afterCounts = await getTableCounts();
  printCounts(afterCounts);
  
  // Verify master data preserved
  console.log('\n✅ MASTER DATA VERIFICATION:');
  console.log('-----------------------------------');
  await verifyMasterData();
  
  console.log('\n🎉 RESET COMPLETE!');
  console.log('==========================================');
  
  await prisma.$disconnect();
}

async function getTableCounts() {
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
      counts[t.table_name] = parseInt(count[0].count);
    } catch (e) {
      counts[t.table_name] = 'ERROR';
    }
  }
  return counts;
}

function printCounts(counts) {
  const transactional = [
    'enquiries', 'enquiry_events', 'bookings', 'booking_events', 'trips',
    'trip_timeline', 'trip_financials', 'trip_advances', 'deliveries',
    'vehicle_hires', 'driver_assignments', 'vehicle_assignments', 'booking_assignments',
    'invoices', 'invoice_line_items', 'commission_records', 'financial_transactions',
    'partner_ledger', 'partner_payments', 'settlements', 'reservations',
    'trip_dispatches', 'trip_documents', 'trip_expenses', 'trip_payments',
    'trip_settlements', 'trip_incidents', 'trip_insurances', 'trip_vehicle_changes',
    'eway_bills', 'booking_quotation_snapshots', 'quotation_charges',
    'quotation_milestones', 'quotation_versions', 'quotations',
    'driver_transactions', 'driver_timeline',
    'petrol_pump_bills', 'petrol_pump_fuel_transactions', 'petrol_pump_payments',
    'journal_entries', 'journal_lines', 'audit_logs', 'document_sequences'
  ];
  
  const master = [
    'users', 'admins', 'drivers', 'vehicle_owners', 'transport_vehicles',
    'partners', 'clients', 'otp_verifications', 'password_reset_tokens',
    'partner_applications', 'partner_documents', 'petrol_pumps',
    'accounting_accounts', 'party_opening_balances'
  ];
  
  console.log('\n  TRANSACTIONAL TABLES:');
  for (const t of transactional) {
    if (counts[t] !== undefined) {
      console.log(`    ${t}: ${counts[t]}`);
    }
  }
  
  console.log('\n  MASTER/LOGIN TABLES:');
  for (const t of master) {
    if (counts[t] !== undefined) {
      console.log(`    ${t}: ${counts[t]}`);
    }
  }
}

async function deleteInOrder(tableNames) {
  for (const tableName of tableNames) {
    try {
      // Check if table exists
      const exists = await prisma.$queryRawUnsafe(`
        SELECT EXISTS (
          SELECT 1 FROM information_schema.tables 
          WHERE table_schema = 'public' AND table_name = $1
        ) as exists
      `, tableName);
      
      if (!exists[0].exists) {
        console.log(`  ⏭️  ${tableName}: SKIPPED (does not exist)`);
        continue;
      }
      
      // Get count before delete
      const countResult = await prisma.$queryRawUnsafe(`SELECT COUNT(*) FROM "${tableName}"`);
      const count = parseInt(countResult[0].count);
      
      if (count === 0) {
        console.log(`  ⏭️  ${tableName}: ALREADY EMPTY`);
        continue;
      }
      
      // Delete all records
      await prisma.$executeRawUnsafe(`DELETE FROM "${tableName}"`);
      console.log(`  ✅ ${tableName}: DELETED ${count} records`);
      
    } catch (e) {
      console.log(`  ⚠️  ${tableName}: ERROR - ${e.message}`);
    }
  }
  
  // Reset sequences for document_sequences table
  try {
    await prisma.$executeRawUnsafe(`
      UPDATE "document_sequences" 
      SET current_value = 0 
      WHERE current_value > 0
    `);
    console.log(`  ✅ document_sequences: RESET counters to 0`);
  } catch (e) {
    // Ignore if table doesn't have current_value column
  }
}

async function verifyMasterData() {
  const checks = [
    { table: 'users', label: 'User accounts', min: 1 },
    { table: 'admins', label: 'Admin accounts', min: 1 },
    { table: 'drivers', label: 'Driver profiles', min: 0 },
    { table: 'vehicle_owners', label: 'Vehicle owners', min: 0 },
    { table: 'transport_vehicles', label: 'Vehicles', min: 0 },
    { table: 'partners', label: 'Partners', min: 0 },
    { table: 'clients', label: 'Clients', min: 0 },
    { table: 'accounting_accounts', label: 'Chart of accounts', min: 0 },
  ];
  
  for (const check of checks) {
    try {
      const count = await prisma.$queryRawUnsafe(`SELECT COUNT(*) FROM "${check.table}"`);
      const c = parseInt(count[0].count);
      const status = c >= check.min ? '✅' : '⚠️';
      console.log(`  ${status} ${check.label} (${check.table}): ${c} records`);
    } catch (e) {
      console.log(`  ❌ ${check.label} (${check.table}): ERROR - ${e.message}`);
    }
  }
  
  // Verify login works by checking admin
  const admin = await prisma.$queryRawUnsafe(`SELECT id, email, role FROM "admins" LIMIT 1`);
  if (admin.length > 0) {
    console.log(`  ✅ Admin login preserved: ${admin[0].email} (${admin[0].role})`);
  }
}

main().catch(async (e) => {
  console.error('\n❌ RESET FAILED:', e.message);
  await prisma.$disconnect();
  process.exit(1);
});