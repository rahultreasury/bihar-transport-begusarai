/**
 * Recovery Auditor Report Generator
 * Generates BIHAR_TRANSPORT_RECOVERY_AUDIT.md with PASS/FAIL/PARTIAL/BLOCKED statuses
 */

const { STATUS, TARGET_ENQUIRY_IDS, EXPECTED_QUOTATION_SAVED_COUNT, SOURCE_NAMES } = require('./config');

function generateReport(auditData) {
  const lines = [];
  const now = new Date().toISOString();

  lines.push('# BIHAR_TRANSPORT_RECOVERY_AUDIT.md');
  lines.push('');
  lines.push(`**Generated:** ${now}`);
  lines.push(`**Auditor Version:** 1.0.0`);
  lines.push(`**Target Enquiries:** ${TARGET_ENQUIRY_IDS.join(', ')}`);
  lines.push(`**Expected QUOTATION_SAVED Events per Enquiry:** ${EXPECTED_QUOTATION_SAVED_COUNT}`);
  lines.push('');

  lines.push('---');
  lines.push('');
  lines.push('## 1. SOURCE INVENTORY');
  lines.push('');
  lines.push('| Source | Status | Hostname | Database | User | Connection |');
  lines.push('|--------|--------|----------|----------|------|------------|');

  for (const [sourceKey, source] of Object.entries(auditData.sources)) {
    const status = source.status;
    const identity = source.identity;
    const hostname = identity?.pooledHostname || 'N/A';
    const database = identity?.database || 'N/A';
    const user = identity?.user || 'N/A';
    const connected = identity ? '✅' : '❌';
    lines.push(`| ${source.config.name} | ${status} | ${hostname} | ${database} | ${user} | ${connected} |`);
  }
  lines.push('');

  if (auditData.branchInventory?.configured) {
    lines.push('## 2. NEON BRANCH INVENTORY');
    lines.push('');
    lines.push(`**API Configured:** Yes`);
    lines.push(`**Total Branches:** ${auditData.branchInventory.branches?.length || 0}`);
    lines.push('');
    lines.push('| Branch ID | Name | Parent ID | Created | Status | Primary |');
    lines.push('|-----------|------|-----------|---------|--------|---------|');
    for (const branch of auditData.branchInventory.branches || []) {
      lines.push(`| ${branch.id} | ${branch.name} | ${branch.parentId || 'N/A'} | ${branch.createdAt} | ${branch.status} | ${branch.isPrimary ? 'Yes' : 'No'} |`);
    }
    lines.push('');
    lines.push('### Source Branch Mapping');
    lines.push('');
    for (const [sourceKey, branch] of Object.entries(auditData.branchInventory.sourceBranches || {})) {
      lines.push(`- **${sourceKey}** → Branch: ${branch.name} (${branch.id})`);
    }
    lines.push('');
  } else {
    lines.push('## 2. NEON BRANCH INVENTORY');
    lines.push('');
    lines.push(`**API Configured:** No (${auditData.branchInventory?.reason || 'NEON_API_KEY/NEON_PROJECT_ID not set'})`);
    lines.push('');
  }

  lines.push('## 3. CONNECTION VERIFICATION');
  lines.push('');
  for (const [sourceKey, source] of Object.entries(auditData.sources)) {
    lines.push(`### ${source.config.name}`);
    lines.push('');
    if (source.validation) {
      lines.push(`- **Hostname Validation:** ${source.validation.valid ? '✅ PASS' : '❌ FAIL'}`);
      if (!source.validation.valid) {
        lines.push(`  - Reason: ${source.validation.reason}`);
      }
    }
    if (source.identity) {
      lines.push(`- **Database:** ${source.identity.database}`);
      lines.push(`- **User:** ${source.identity.user}`);
      lines.push(`- **Server:** ${source.identity.serverAddr}:${source.identity.serverPort}`);
      lines.push(`- **PostgreSQL:** ${source.identity.version?.split(',')[0] || 'Unknown'}`);
      lines.push(`- **Pooled:** ${source.identity.isPooled ? 'Yes' : 'No'}`);
    }
    lines.push(`- **Overall Status:** ${source.status}`);
    lines.push('');
  }

  lines.push('## 4. SCHEMA COMPARISON');
  lines.push('');
  if (auditData.schemaComparison) {
    lines.push(`**Overall Compatible:** ${auditData.schemaComparison.compatible ? '✅ YES' : '❌ NO'}`);
    lines.push('');
    if (auditData.schemaComparison.differences.length > 0) {
      lines.push('### Differences Found');
      lines.push('');
      for (const diff of auditData.schemaComparison.differences) {
        lines.push(`- **${diff.type}** (${diff.severity}): Table \`${diff.table}\``);
        if (diff.presentIn && diff.missingIn) {
          lines.push(`  - Present in: ${diff.presentIn.join(', ')}`);
          lines.push(`  - Missing in: ${diff.missingIn.join(', ')}`);
        }
        if (diff.sourceA && diff.sourceB) {
          lines.push(`  - Between: ${diff.sourceA} ↔ ${diff.sourceB}`);
        }
      }
      lines.push('');
    } else {
      lines.push('No schema differences detected across sources.');
      lines.push('');
    }
  } else {
    lines.push('Schema comparison not available (insufficient connected sources).');
    lines.push('');
  }

  lines.push('## 5. ENQUIRY 44 REPORT');
  lines.push('');
  generateEnquiryReport(lines, auditData, 44);

  lines.push('## 6. ENQUIRY 45 REPORT');
  lines.push('');
  generateEnquiryReport(lines, auditData, 45);

  lines.push('## 7. EVENT HISTORY');
  lines.push('');
  for (const enquiryId of TARGET_ENQUIRY_IDS) {
    lines.push(`### Enquiry ${enquiryId} Event Summary`);
    lines.push('');
    lines.push('| Source | Total Events | QUOTATION_SAVED | Expected | Match | Status |');
    lines.push('|--------|--------------|-----------------|----------|-------|--------|');
    for (const [sourceKey, result] of Object.entries(auditData.events || {})) {
      const ev = result.events?.[enquiryId];
      if (ev) {
        const match = ev.quotationSavedMatch ? '✅' : '❌';
        const status = ev.status;
        lines.push(`| ${sourceKey} | ${ev.totalCount} | ${ev.quotationSavedCount} | ${ev.expectedQuotationSavedCount} | ${match} | ${status} |`);
      } else {
        lines.push(`| ${sourceKey} | N/A | N/A | ${EXPECTED_QUOTATION_SAVED_COUNT} | ❌ | ${STATUS.BLOCKED} |`);
      }
    }
    lines.push('');

    lines.push(`#### Event Type Distribution (Enquiry ${enquiryId})`);
    lines.push('');
    lines.push('| Source | Event Types |');
    lines.push('|--------|-------------|');
    for (const [sourceKey, result] of Object.entries(auditData.events || {})) {
      const ev = result.events?.[enquiryId];
      if (ev?.eventTypeCounts) {
        const types = Object.entries(ev.eventTypeCounts).map(([k, v]) => `${k}:${v}`).join(', ');
        lines.push(`| ${sourceKey} | ${types} |`);
      }
    }
    lines.push('');

    lines.push(`#### Original Event IDs (Enquiry ${enquiryId})`);
    lines.push('');
    for (const [sourceKey, result] of Object.entries(auditData.events || {})) {
      const ev = result.events?.[enquiryId];
      if (ev?.originalEventIds) {
        lines.push(`**${sourceKey}:** [${ev.originalEventIds.join(', ')}]`);
      }
    }
    lines.push('');
  }

  lines.push('## 8. DEPENDENCY ANALYSIS');
  lines.push('');
  for (const enquiryId of TARGET_ENQUIRY_IDS) {
    lines.push(`### Enquiry ${enquiryId} Dependencies`);
    lines.push('');
    lines.push('| Source | Bookings | Quotations | Audit Logs | Reservations | Trips | Invoices |');
    lines.push('|--------|----------|------------|------------|--------------|-------|----------|');
    for (const [sourceKey, result] of Object.entries(auditData.relationships || {})) {
      const rel = result.relationships?.[enquiryId];
      if (rel) {
        lines.push(`| ${sourceKey} | ${rel.bookings?.length || 0} | ${rel.quotations?.length || 0} | ${rel.auditLogs?.length || 0} | ${rel.reservations?.length || 0} | ${rel.trips?.length || 0} | ${rel.invoices?.length || 0} |`);
      }
    }
    lines.push('');
  }

  lines.push('## 9. PRODUCTION CONFLICTS');
  lines.push('');
  if (auditData.productionComparison?.comparisons) {
    for (const [sourceKey, comp] of Object.entries(auditData.productionComparison.comparisons)) {
      lines.push(`### ${comp.sourceName} vs Production`);
      lines.push('');
      
      lines.push('#### Enquiry ID Conflicts');
      lines.push('');
      lines.push('| Enquiry | Source Exists | Prod Exists | PK Conflict | Status Conflict |');
      lines.push('|---------|---------------|-------------|-------------|-----------------|');
      for (const [enquiryId, conflict] of Object.entries(comp.enquiryIdConflicts || {})) {
        const pkConflict = conflict.pkConflict ? '❌ YES' : '✅ NO';
        const statusConflict = conflict.statusConflict ? '❌ YES' : '✅ NO';
        lines.push(`| ${enquiryId} | ${conflict.sourceExists ? '✅' : '❌'} | ${conflict.prodExists ? '✅' : '❌'} | ${pkConflict} | ${statusConflict} |`);
      }
      lines.push('');

      lines.push('#### Event ID Conflicts');
      lines.push('');
      for (const [enquiryId, conflict] of Object.entries(comp.eventIdConflicts || {})) {
        lines.push(`**Enquiry ${enquiryId}:** Source=${conflict.sourceCount}, Prod=${conflict.prodCount}, Shared=${conflict.sharedIds?.length || 0}, SourceOnly=${conflict.sourceOnlyIds?.length || 0}, ProdOnly=${conflict.prodOnlyIds?.length || 0}`);
        if (conflict.conflicts?.length > 0) {
          lines.push('Conflicts:');
          for (const c of conflict.conflicts) {
            lines.push(`  - ${c.type}: Event ${c.eventId} (Source: ${c.sourceType}, Prod: ${c.prodType})`);
          }
        }
      }
      lines.push('');

      lines.push('#### Quotation Conflicts');
      lines.push('');
      for (const [enquiryId, conflict] of Object.entries(comp.quotationConflicts || {})) {
        lines.push(`**Enquiry ${enquiryId}:** Source=${conflict.sourceCount}, Prod=${conflict.prodCount}, Shared=${conflict.sharedIds?.length || 0}`);
      }
      lines.push('');

      lines.push('#### Booking Conflicts');
      lines.push('');
      for (const [enquiryId, conflict] of Object.entries(comp.bookingConflicts || {})) {
        lines.push(`**Enquiry ${enquiryId}:** Source=${conflict.sourceCount}, Prod=${conflict.prodCount}, Shared=${conflict.sharedIds?.length || 0}`);
      }
      lines.push('');

      lines.push('#### Sequence Values');
      lines.push('');
      lines.push('| Table | Source Sequence | Prod Sequence | Source Last | Prod Last | Safety |');
      lines.push('|-------|----------------|---------------|-------------|-----------|--------|');
      for (const [table, seq] of Object.entries(comp.sequenceValues || {})) {
        lines.push(`| ${table} | ${seq.sourceSequence || 'N/A'} | ${seq.prodSequence || 'N/A'} | ${seq.sourceLastValue || 'N/A'} | ${seq.prodLastValue || 'N/A'} | ${seq.safeToInsert || 'UNKNOWN'} |`);
      }
      lines.push('');

      lines.push('#### Schema Compatibility');
      lines.push('');
      lines.push('| Table | Compatible | Source Cols | Prod Cols | Missing in Prod | Missing in Source | Type Mismatches |');
      lines.push('|-------|------------|-------------|-----------|-----------------|-------------------|-----------------|');
      for (const [table, compat] of Object.entries(comp.schemaCompatibility || {})) {
        lines.push(`| ${table} | ${compat.compatible ? '✅' : '❌'} | ${compat.sourceColumnCount} | ${compat.prodColumnCount} | ${compat.missingInProd?.length || 0} | ${compat.missingInSource?.length || 0} | ${compat.typeMismatches?.length || 0} |`);
      }
      lines.push('');

      lines.push('#### Dependency Integrity');
      lines.push('');
      const di = comp.dependencyIntegrity || {};
      lines.push(`- Orphaned Bookings: ${di.orphanedBookings || 0}`);
      lines.push(`- Orphaned Quotations: ${di.orphanedQuotations || 0}`);
      lines.push(`- Orphaned Events: ${di.orphanedEvents || 0}`);
      lines.push('');
    }
  } else {
    lines.push('Production comparison not available (AUDIT_DATABASE_URL not configured or connection failed).');
    lines.push('');
  }

  lines.push('## 10. RECOVERY FEASIBILITY');
  lines.push('');
  const feasibility = assessFeasibility(auditData);
  lines.push(feasibility.summary);
  lines.push('');
  lines.push('### Assessment Criteria');
  lines.push('');
  lines.push('| Criterion | Status | Details |');
  lines.push('|-----------|--------|---------|');
  for (const criterion of feasibility.criteria) {
    lines.push(`| ${criterion.name} | ${criterion.status} | ${criterion.details} |`);
  }
  lines.push('');

  lines.push('## 11. REMAINING MANUAL CHECKS');
  lines.push('');
  for (const check of feasibility.manualChecks) {
    lines.push(`- [ ] ${check}`);
  }
  lines.push('');

  lines.push('---');
  lines.push('');
  lines.push('*End of Report*');

  return lines.join('\n');
}

function generateEnquiryReport(lines, auditData, enquiryId) {
  lines.push(`### Enquiry ${enquiryId} Summary`);
  lines.push('');
  lines.push('| Source | Exists | Status | Enquiry Number | Created | Updated | Booking FK | Quotation FK | Price Status | Cancelled |');
  lines.push('|--------|--------|--------|----------------|---------|---------|------------|--------------|--------------|-----------|');
  
  for (const [sourceKey, result] of Object.entries(auditData.enquiries || {})) {
    const eq = result.enquiries?.[enquiryId];
    if (eq?.exists) {
      const d = eq.data;
      lines.push(`| ${sourceKey} | ✅ | ${eq.status} | ${d.enquiry_number} | ${d.created_at} | ${d.updated_at} | ${d.booking_id || 'NULL'} | ${d.quotation_id || 'NULL'} | ${d.price_status} | ${d.cancelled_at ? 'YES' : 'NO'} |`);
    } else {
      lines.push(`| ${sourceKey} | ❌ | ${eq?.status || STATUS.BLOCKED} | N/A | N/A | N/A | N/A | N/A | N/A | N/A |`);
    }
  }
  lines.push('');

  if (auditData.enquiryComparison?.[enquiryId]) {
    const comp = auditData.enquiryComparison[enquiryId];
    lines.push('#### Cross-Source Comparison');
    lines.push('');
    lines.push(`- **Present in:** ${comp.presentIn.join(', ') || 'None'}`);
    lines.push(`- **Absent in:** ${comp.absentIn.join(', ') || 'None'}`);
    if (comp.pkConflicts.length > 0) {
      lines.push(`- **PK Conflicts:** ${comp.pkConflicts.map(c => `${c.sourceA}(PK:${c.pkA}) vs ${c.sourceB}(PK:${c.pkB})`).join('; ')}`);
    }
    if (comp.dataDifferences.length > 0) {
      lines.push(`- **Data Differences:**`);
      for (const diff of comp.dataDifferences) {
        lines.push(`  - ${diff.field}: ${diff.sourceA}=${JSON.stringify(diff.valueA)} vs ${diff.sourceB}=${JSON.stringify(diff.valueB)}`);
      }
    }
    lines.push('');
  }
}

function assessFeasibility(auditData) {
  const criteria = [];
  const manualChecks = [];

  // Check 1: Enquiry 44 in snapshot
  const snapEnquiry44 = auditData.enquiries?.SNAPSHOT?.enquiries?.[44];
  const e44Exists = snapEnquiry44?.exists === true;
  criteria.push({
    name: 'Enquiry 44 exists in snapshot',
    status: e44Exists ? STATUS.PASS : STATUS.FAIL,
    details: e44Exists ? `Found (${snapEnquiry44.data.enquiry_number})` : 'ABSENT from snapshot'
  });

  // Check 2: Enquiry 45 in snapshot
  const snapEnquiry45 = auditData.enquiries?.SNAPSHOT?.enquiries?.[45];
  const e45Exists = snapEnquiry45?.exists === true;
  criteria.push({
    name: 'Enquiry 45 exists in snapshot',
    status: e45Exists ? STATUS.PASS : STATUS.FAIL,
    details: e45Exists ? `Found (${snapEnquiry45.data.enquiry_number})` : 'ABSENT from snapshot'
  });

  // Check 3: Enquiry 44 has 9 QUOTATION_SAVED events
  const snapEvents44 = auditData.events?.SNAPSHOT?.events?.[44];
  const e44EventsOk = snapEvents44?.quotationSavedMatch === true;
  criteria.push({
    name: 'Enquiry 44 has 9 QUOTATION_SAVED events',
    status: e44EventsOk ? STATUS.PASS : STATUS.FAIL,
    details: e44EventsOk ? '9 events found' : `Found ${snapEvents44?.quotationSavedCount || 0} events`
  });

  // Check 4: Enquiry 45 has 9 QUOTATION_SAVED events
  const snapEvents45 = auditData.events?.SNAPSHOT?.events?.[45];
  const e45EventsOk = snapEvents45?.quotationSavedMatch === true;
  criteria.push({
    name: 'Enquiry 45 has 9 QUOTATION_SAVED events',
    status: e45EventsOk ? STATUS.PASS : STATUS.FAIL,
    details: e45EventsOk ? '9 events found' : `Found ${snapEvents45?.quotationSavedCount || 0} events`
  });

  // Check 5: Original PKs preserved
  const pkPreserved = (snapEnquiry44?.data?.enquiry_id === 44) && (snapEnquiry45?.data?.enquiry_id === 45);
  criteria.push({
    name: 'Original PKs preserved (44, 45)',
    status: pkPreserved ? STATUS.PASS : STATUS.FAIL,
    details: pkPreserved ? 'PKs match expected values' : 'PK mismatch detected'
  });

  // Check 6: No production PK conflicts
  let prodConflict = false;
  if (auditData.productionComparison?.comparisons?.SNAPSHOT?.enquiryIdConflicts) {
    for (const [id, conflict] of Object.entries(auditData.productionComparison.comparisons.SNAPSHOT.enquiryIdConflicts)) {
      if (conflict.pkConflict || conflict.statusConflict) {
        prodConflict = true;
      }
    }
  }
  criteria.push({
    name: 'No production PK conflicts',
    status: prodConflict ? STATUS.FAIL : STATUS.PASS,
    details: prodConflict ? 'Conflicts detected with production' : 'No conflicts (or production not checked)'
  });

  // Check 7: Schema compatible
  const schemaCompat = auditData.schemaComparison?.compatible !== false;
  criteria.push({
    name: 'Schema compatible across sources',
    status: schemaCompat ? STATUS.PASS : STATUS.FAIL,
    details: schemaCompat ? 'All target tables compatible' : 'Schema mismatches detected'
  });

  // Check 8: Dependencies clean (no bookings/quotations in snapshot)
  const snapRels44 = auditData.relationships?.SNAPSHOT?.relationships?.[44];
  const snapRels45 = auditData.relationships?.SNAPSHOT?.relationships?.[45];
  const depsClean = (snapRels44?.bookings?.length === 0 && snapRels44?.quotations?.length === 0) &&
                    (snapRels45?.bookings?.length === 0 && snapRels45?.quotations?.length === 0);
  criteria.push({
    name: 'No dependent records in snapshot (bookings/quotations)',
    status: depsClean ? STATUS.PASS : STATUS.PARTIAL,
    details: depsClean ? 'Clean - no FK dependencies' : `Has dependencies: 44(bk=${snapRels44?.bookings?.length},q=${snapRels44?.quotations?.length}) 45(bk=${snapRels45?.bookings?.length},q=${snapRels45?.quotations?.length})`
  });

  // Overall feasibility
  const passCount = criteria.filter(c => c.status === STATUS.PASS).length;
  const failCount = criteria.filter(c => c.status === STATUS.FAIL).length;
  const partialCount = criteria.filter(c => c.status === STATUS.PARTIAL).length;
  const blockedCount = criteria.filter(c => c.status === STATUS.BLOCKED).length;

  let overallStatus = STATUS.FAIL;
  let summary = '';

  if (blockedCount > 0) {
    overallStatus = STATUS.BLOCKED;
    summary = `**Overall Recovery Feasibility: ${overallStatus}** - Some sources blocked, cannot complete assessment.`;
  } else if (failCount > 0) {
    overallStatus = STATUS.FAIL;
    summary = `**Overall Recovery Feasibility: ${overallStatus}** - ${failCount} critical criteria failed. Recovery NOT recommended.`;
  } else if (partialCount > 0) {
    overallStatus = STATUS.PARTIAL;
    summary = `**Overall Recovery Feasibility: ${overallStatus}** - ${partialCount} criteria partial. Recovery possible with caveats.`;
  } else {
    overallStatus = STATUS.PASS;
    summary = `**Overall Recovery Feasibility: ${overallStatus}** - All criteria passed. Recovery technically feasible.`;
  }

  // Manual checks
  manualChecks.push('Verify snapshot branch identity in Neon Console matches expected branch');
  manualChecks.push('Confirm production PKs 44 and 45 are unused before any recovery');
  manualChecks.push('Validate QUOTATION_SAVED event content matches expected business data');
  manualChecks.push('Review audit log entries for enquiries 44 and 45');
  manualChecks.push('Confirm no application-level triggers would fire on insert');
  manualChecks.push('Verify sequence values will not cause conflicts on explicit ID insertion');
  manualChecks.push('Coordinate with DBA for maintenance window if recovery proceeds');
  manualChecks.push('Prepare rollback plan in case of issues');

  return { summary, criteria, manualChecks, overallStatus };
}

module.exports = {
  generateReport
};