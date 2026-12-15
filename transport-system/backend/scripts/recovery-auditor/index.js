#!/usr/bin/env node
/**
 * BIHAR TRANSPORT — AUTOMATED DATABASE RECOVERY AUDITOR
 * 
 * Read-only verification system for enquiries 44 and 45 recovery feasibility.
 * Inspects multiple Neon database sources and generates audit report.
 * 
 * Usage:
 *   node scripts/recovery-auditor/index.js
 * 
 * Environment Variables Required:
 *   RECOVERY_TEST_DATABASE_URL, RECOVERY_TEST_DIRECT_DATABASE_URL, RECOVERY_TEST_DB_HOSTNAME
 *   SNAPSHOT_DATABASE_URL, SNAPSHOT_DIRECT_DATABASE_URL, SNAPSHOT_DB_HOSTNAME
 *   AUDIT_DATABASE_URL (optional - production), PROD_DB_POOLED_HOSTNAME, PROD_DB_DIRECT_HOSTNAME
 *   NEON_API_KEY, NEON_PROJECT_ID (optional - for branch inventory)
 */

const fs = require('fs');
const path = require('path');

const { createAllConnections } = require('./connections');
const { getBranchInventory } = require('./branch-inventory');
const { inspectSchema, compareSchemas } = require('./schema-inspector');
const { inspectEnquiries, compareEnquiries } = require('./enquiry-inspector');
const { inspectEvents, compareEvents } = require('./event-inspector');
const { inspectRelationships, compareRelationships } = require('./relationship-inspector');
const { compareWithProduction } = require('./production-comparator');
const { generateReport } = require('./report-generator');
const { STATUS, TARGET_ENQUIRY_IDS } = require('./config');

async function main() {
  console.log('╔════════════════════════════════════════════════════════════════════╗');
  console.log('║  BIHAR TRANSPORT — AUTOMATED DATABASE RECOVERY AUDITOR           ║');
  console.log('║  Read-only verification for enquiries 44 & 45 recovery          ║');
  console.log('╚════════════════════════════════════════════════════════════════════╝');
  console.log('');

  const auditData = {
    sources: {},
    branchInventory: null,
    schemas: {},
    schemaComparison: null,
    enquiries: {},
    enquiryComparison: null,
    events: {},
    eventComparison: null,
    relationships: {},
    relationshipComparison: null,
    productionComparison: null
  };

  // Phase 1: Connect to all sources
  console.log('=== PHASE 1: CONNECTING TO SOURCES ===');
  const { sources, results } = await createAllConnections();
  auditData.sources = sources;

  for (const [sourceKey, result] of Object.entries(results)) {
    const source = sources[sourceKey];
    console.log(`  ${source.config.name}: ${result.success ? '✅ CONNECTED' : '❌ BLOCKED'}`);
    if (!result.success) {
      console.log(`    Reason: ${result.reason}`);
    }
  }
  console.log('');

  // Check if any source is connected
  const connectedSources = Object.values(sources).filter(s => s.isConnected());
  if (connectedSources.length === 0) {
    console.error('❌ NO SOURCES CONNECTED - Cannot proceed with audit');
    process.exit(1);
  }

  // Phase 2: Neon Branch Inventory
  console.log('=== PHASE 2: NEON BRANCH INVENTORY ===');
  auditData.branchInventory = await getBranchInventory(sources);
  if (auditData.branchInventory.configured) {
    console.log(`  API: ✅ Configured (${auditData.branchInventory.branches?.length || 0} branches found)`);
    for (const [sourceKey, branch] of Object.entries(auditData.branchInventory.sourceBranches || {})) {
      console.log(`    ${sourceKey} → ${branch.name} (${branch.id})`);
    }
  } else {
    console.log(`  API: ⚠️ Not configured (${auditData.branchInventory.reason})`);
  }
  console.log('');

  // Phase 3: Schema Inspection
  console.log('=== PHASE 3: SCHEMA INSPECTION ===');
  for (const [sourceKey, source] of Object.entries(sources)) {
    if (!source.isConnected()) continue;
    console.log(`  Inspecting ${source.config.name}...`);
    auditData.schemas[sourceKey] = await inspectSchema(source.client, source.config.name);
    console.log(`    Tables: ${Object.keys(auditData.schemas[sourceKey].tables).length}, Enums: ${Object.keys(auditData.schemas[sourceKey].enums).length}`);
  }
  console.log('');

  // Phase 4: Schema Comparison
  console.log('=== PHASE 4: SCHEMA COMPARISON ===');
  if (Object.keys(auditData.schemas).length >= 2) {
    auditData.schemaComparison = compareSchemas(auditData.schemas);
    console.log(`  Compatible: ${auditData.schemaComparison.compatible ? '✅ YES' : '❌ NO'}`);
    console.log(`  Differences: ${auditData.schemaComparison.differences.length}`);
  } else {
    console.log('  Skipped (insufficient connected sources)');
  }
  console.log('');

  // Phase 5: Enquiry Inspection
  console.log('=== PHASE 5: ENQUIRY INSPECTION (44, 45) ===');
  for (const [sourceKey, source] of Object.entries(sources)) {
    if (!source.isConnected()) continue;
    console.log(`  Inspecting ${source.config.name}...`);
    auditData.enquiries[sourceKey] = await inspectEnquiries(source.client, source.config.name);
    for (const enquiryId of TARGET_ENQUIRY_IDS) {
      const eq = auditData.enquiries[sourceKey].enquiries[enquiryId];
      console.log(`    Enquiry ${enquiryId}: ${eq.exists ? '✅ FOUND' : '❌ ABSENT'} (${eq.status})`);
    }
  }
  console.log('');

  // Phase 6: Enquiry Comparison
  console.log('=== PHASE 6: ENQUIRY CROSS-SOURCE COMPARISON ===');
  if (Object.keys(auditData.enquiries).length >= 1) {
    auditData.enquiryComparison = compareEnquiries(auditData.enquiries);
    for (const enquiryId of TARGET_ENQUIRY_IDS) {
      const comp = auditData.enquiryComparison?.[enquiryId];
      if (comp) {
        console.log(`  Enquiry ${enquiryId}: Present in [${comp.presentIn.join(', ')}], Absent in [${comp.absentIn.join(', ')}]`);
        if (comp.pkConflicts.length > 0) console.log(`    ⚠️ PK Conflicts: ${comp.pkConflicts.length}`);
        if (comp.dataDifferences.length > 0) console.log(`    ⚠️ Data Differences: ${comp.dataDifferences.length}`);
      } else {
        console.log(`  Enquiry ${enquiryId}: Comparison data unavailable`);
      }
    }
  }
  console.log('');

  // Phase 7: Event Inspection
  console.log('=== PHASE 7: EVENT INSPECTION (QUOTATION_SAVED) ===');
  for (const [sourceKey, source] of Object.entries(sources)) {
    if (!source.isConnected()) continue;
    console.log(`  Inspecting ${source.config.name}...`);
    auditData.events[sourceKey] = await inspectEvents(source.client, source.config.name);
    for (const enquiryId of TARGET_ENQUIRY_IDS) {
      const ev = auditData.events[sourceKey].events[enquiryId];
      const match = ev.quotationSavedMatch ? '✅' : '❌';
      console.log(`    Enquiry ${enquiryId}: ${ev.totalCount} events, ${ev.quotationSavedCount} QUOTATION_SAVED ${match}`);
    }
  }
  console.log('');

  // Phase 8: Event Comparison
  console.log('=== PHASE 8: EVENT CROSS-SOURCE COMPARISON ===');
  if (Object.keys(auditData.events).length >= 1) {
    auditData.eventComparison = compareEvents(auditData.events);
    for (const enquiryId of TARGET_ENQUIRY_IDS) {
      const comp = auditData.eventComparison?.[enquiryId];
      if (comp) {
        console.log(`  Enquiry ${enquiryId}: ${comp.idConflicts.length} ID conflicts, ${comp.countMismatches.length} count mismatches`);
      } else {
        console.log(`  Enquiry ${enquiryId}: Comparison data unavailable`);
      }
    }
  }
  console.log('');

  // Phase 9: Relationship Inspection
  console.log('=== PHASE 9: RELATIONSHIP & DEPENDENCY ANALYSIS ===');
  for (const [sourceKey, source] of Object.entries(sources)) {
    if (!source.isConnected()) continue;
    console.log(`  Inspecting ${source.config.name}...`);
    auditData.relationships[sourceKey] = await inspectRelationships(source.client, source.config.name);
    for (const enquiryId of TARGET_ENQUIRY_IDS) {
      const rel = auditData.relationships[sourceKey].relationships[enquiryId];
      console.log(`    Enquiry ${enquiryId}: Bookings=${rel.bookings?.length||0}, Quotes=${rel.quotations?.length||0}, Audits=${rel.auditLogs?.length||0}, Trips=${rel.trips?.length||0}`);
    }
  }
  console.log('');

  // Phase 10: Relationship Comparison
  console.log('=== PHASE 10: RELATIONSHIP CROSS-SOURCE COMPARISON ===');
  if (Object.keys(auditData.relationships).length >= 1) {
    auditData.relationshipComparison = compareRelationships(auditData.relationships);
  }
  console.log('');

  // Phase 11: Production Comparison
  console.log('=== PHASE 11: PRODUCTION COMPARISON ===');
  const productionSource = sources.PRODUCTION;
  if (productionSource?.isConnected()) {
    auditData.productionComparison = await compareWithProduction(sources, productionSource.client);
    console.log('  Production comparison completed');
  } else {
    console.log('  Production not connected - skipping comparison');
    auditData.productionComparison = { comparisons: {}, status: STATUS.BLOCKED, reason: 'Production source not connected' };
  }
  console.log('');

  // Phase 12: Generate Report
  console.log('=== PHASE 12: GENERATING REPORT ===');
  const report = generateReport(auditData);
  
  const outputPath = path.join(__dirname, '..', '..', 'BIHAR_TRANSPORT_RECOVERY_AUDIT.md');
  fs.writeFileSync(outputPath, report);
  console.log(`  Report written to: ${outputPath}`);
  console.log('');

  // Print summary
  console.log('╔════════════════════════════════════════════════════════════════════╗');
  console.log('║  AUDIT COMPLETE                                                  ║');
  console.log('╚════════════════════════════════════════════════════════════════════╝');
  console.log('');
  console.log(`Report: ${outputPath}`);
  console.log('');

  // Cleanup
  for (const source of Object.values(sources)) {
    await source.disconnect();
  }

  console.log('All connections closed. Audit complete.');
}

main().catch(async (error) => {
  console.error('FATAL ERROR:', error);
  process.exit(1);
});