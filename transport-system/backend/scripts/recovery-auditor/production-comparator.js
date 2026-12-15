/**
 * Recovery Auditor Production Comparator
 * Read-only comparison of recovery sources against production
 */

const { TARGET_ENQUIRY_IDS, STATUS } = require('./config');

async function compareWithProduction(sources, productionClient) {
  const results = {
    comparisons: {},
    status: STATUS.PASS
  };

  if (!productionClient) {
    results.status = STATUS.BLOCKED;
    results.reason = 'Production client not available';
    return results;
  }

  for (const [sourceKey, source] of Object.entries(sources)) {
    if (!source.isConnected()) continue;

    try {
      const comparison = await compareSourceWithProduction(source.client, productionClient, source.config.name);
      results.comparisons[sourceKey] = comparison;
    } catch (error) {
      results.comparisons[sourceKey] = {
        error: error.message,
        status: STATUS.BLOCKED
      };
      results.status = STATUS.BLOCKED;
    }
  }

  return results;
}

async function compareSourceWithProduction(sourceClient, prodClient, sourceName) {
  const comparison = {
    sourceName,
    enquiryIdConflicts: {},
    eventIdConflicts: {},
    quotationConflicts: {},
    bookingConflicts: {},
    sequenceValues: {},
    schemaCompatibility: {},
    dependencyIntegrity: {},
    status: STATUS.PASS
  };

  for (const enquiryId of TARGET_ENQUIRY_IDS) {
    comparison.enquiryIdConflicts[enquiryId] = await compareEnquiryId(sourceClient, prodClient, enquiryId);
    comparison.eventIdConflicts[enquiryId] = await compareEventIds(sourceClient, prodClient, enquiryId);
    comparison.quotationConflicts[enquiryId] = await compareQuotations(sourceClient, prodClient, enquiryId);
    comparison.bookingConflicts[enquiryId] = await compareBookings(sourceClient, prodClient, enquiryId);
  }

  comparison.sequenceValues = await compareSequences(sourceClient, prodClient);
  comparison.schemaCompatibility = await compareSchemaCompatibility(sourceClient, prodClient);
  comparison.dependencyIntegrity = await checkDependencyIntegrity(sourceClient, prodClient);

  return comparison;
}

async function compareEnquiryId(sourceClient, prodClient, enquiryId) {
  const sourceEnquiry = await sourceClient.$queryRawUnsafe(
    `SELECT enquiry_id, enquiry_number, status, created_at FROM enquiries WHERE enquiry_id = $1;`,
    enquiryId
  ).catch(() => []);

  const prodEnquiry = await prodClient.$queryRawUnsafe(
    `SELECT enquiry_id, enquiry_number, status, created_at FROM enquiries WHERE enquiry_id = $1;`,
    enquiryId
  ).catch(() => []);

  const conflict = {
    enquiryId,
    sourceExists: sourceEnquiry.length > 0,
    prodExists: prodEnquiry.length > 0,
    sourcePk: sourceEnquiry[0]?.enquiry_id,
    prodPk: prodEnquiry[0]?.enquiry_id,
    pkConflict: false,
    statusConflict: false,
    data: {}
  };

  if (sourceEnquiry.length > 0 && prodEnquiry.length > 0) {
    conflict.pkConflict = sourceEnquiry[0].enquiry_id !== prodEnquiry[0].enquiry_id;
    conflict.statusConflict = sourceEnquiry[0].status !== prodEnquiry[0].status;
    conflict.data = {
      source: { number: sourceEnquiry[0].enquiry_number, status: sourceEnquiry[0].status, created: sourceEnquiry[0].created_at },
      prod: { number: prodEnquiry[0].enquiry_number, status: prodEnquiry[0].status, created: prodEnquiry[0].created_at }
    };
  } else if (sourceEnquiry.length > 0) {
    conflict.data = { source: { number: sourceEnquiry[0].enquiry_number, status: sourceEnquiry[0].status, created: sourceEnquiry[0].created_at } };
  } else if (prodEnquiry.length > 0) {
    conflict.data = { prod: { number: prodEnquiry[0].enquiry_number, status: prodEnquiry[0].status, created: prodEnquiry[0].created_at } };
  }

  return conflict;
}

async function compareEventIds(sourceClient, prodClient, enquiryId) {
  const sourceEvents = await sourceClient.$queryRawUnsafe(
    `SELECT enquiry_event_id, event_type, created_at FROM enquiry_events WHERE enquiry_id = $1 ORDER BY enquiry_event_id;`,
    enquiryId
  ).catch(() => []);

  const prodEvents = await prodClient.$queryRawUnsafe(
    `SELECT enquiry_event_id, event_type, created_at FROM enquiry_events WHERE enquiry_id = $1 ORDER BY enquiry_event_id;`,
    enquiryId
  ).catch(() => []);

  const sourceIds = new Set(sourceEvents.map(e => e.enquiry_event_id));
  const prodIds = new Set(prodEvents.map(e => e.enquiry_event_id));

  const conflicts = [];
  for (const id of sourceIds) {
    if (prodIds.has(id)) {
      const s = sourceEvents.find(e => e.enquiry_event_id === id);
      const p = prodEvents.find(e => e.enquiry_event_id === id);
      if (s.event_type !== p.event_type) {
        conflicts.push({
          type: 'TYPE_MISMATCH',
          eventId: id,
          sourceType: s.event_type,
          prodType: p.event_type
        });
      }
    }
  }

  return {
    enquiryId,
    sourceCount: sourceEvents.length,
    prodCount: prodEvents.length,
    sourceIds: Array.from(sourceIds),
    prodIds: Array.from(prodIds),
    sharedIds: Array.from(sourceIds).filter(id => prodIds.has(id)),
    sourceOnlyIds: Array.from(sourceIds).filter(id => !prodIds.has(id)),
    prodOnlyIds: Array.from(prodIds).filter(id => !sourceIds.has(id)),
    conflicts
  };
}

async function compareQuotations(sourceClient, prodClient, enquiryId) {
  const sourceQuotes = await sourceClient.$queryRawUnsafe(
    `SELECT quotation_id, quotation_number, status, total_billing_amount FROM quotations WHERE enquiry_id = $1;`,
    enquiryId
  ).catch(() => []);

  const prodQuotes = await prodClient.$queryRawUnsafe(
    `SELECT quotation_id, quotation_number, status, total_billing_amount FROM quotations WHERE enquiry_id = $1;`,
    enquiryId
  ).catch(() => []);

  const sourceIds = new Set(sourceQuotes.map(q => q.quotation_id));
  const prodIds = new Set(prodQuotes.map(q => q.quotation_id));

  return {
    enquiryId,
    sourceCount: sourceQuotes.length,
    prodCount: prodQuotes.length,
    sourceIds: Array.from(sourceIds),
    prodIds: Array.from(prodIds),
    sharedIds: Array.from(sourceIds).filter(id => prodIds.has(id)),
    sourceOnlyIds: Array.from(sourceIds).filter(id => !prodIds.has(id)),
    prodOnlyIds: Array.from(prodIds).filter(id => !sourceIds.has(id))
  };
}

async function compareBookings(sourceClient, prodClient, enquiryId) {
  const sourceBookings = await sourceClient.$queryRawUnsafe(`
    SELECT b.booking_id, b.booking_number, b.status 
    FROM bookings b
    INNER JOIN enquiries e ON e.booking_id = b.booking_id
    WHERE e.enquiry_id = $1;
  `, enquiryId).catch(() => []);

  const prodBookings = await prodClient.$queryRawUnsafe(`
    SELECT b.booking_id, b.booking_number, b.status 
    FROM bookings b
    INNER JOIN enquiries e ON e.booking_id = b.booking_id
    WHERE e.enquiry_id = $1;
  `, enquiryId).catch(() => []);

  const sourceIds = new Set(sourceBookings.map(b => b.booking_id));
  const prodIds = new Set(prodBookings.map(b => b.booking_id));

  return {
    enquiryId,
    sourceCount: sourceBookings.length,
    prodCount: prodBookings.length,
    sourceIds: Array.from(sourceIds),
    prodIds: Array.from(prodIds),
    sharedIds: Array.from(sourceIds).filter(id => prodIds.has(id)),
    sourceOnlyIds: Array.from(sourceIds).filter(id => !prodIds.has(id)),
    prodOnlyIds: Array.from(prodIds).filter(id => !sourceIds.has(id))
  };
}

async function compareSequences(sourceClient, prodClient) {
  const tables = ['enquiries', 'enquiry_events', 'bookings', 'quotations', 'audit_logs'];
  const sequences = {};

  for (const table of tables) {
    const sourceSeq = await sourceClient.$queryRawUnsafe(`
      SELECT pg_get_serial_sequence($1, $2) as seq
    `, table, getPkColumn(table)).catch(() => []);

    const prodSeq = await prodClient.$queryRawUnsafe(`
      SELECT pg_get_serial_sequence($1, $2) as seq
    `, table, getPkColumn(table)).catch(() => []);

    if (sourceSeq.length > 0 && prodSeq.length > 0 && sourceSeq[0].seq && prodSeq[0].seq) {
      const sourceVal = await sourceClient.$queryRawUnsafe(`SELECT last_value FROM ${sourceSeq[0].seq};`).catch(() => []);
      const prodVal = await prodClient.$queryRawUnsafe(`SELECT last_value FROM ${prodSeq[0].seq};`).catch(() => []);

      sequences[table] = {
        sourceSequence: sourceSeq[0].seq,
        prodSequence: prodSeq[0].seq,
        sourceLastValue: sourceVal[0]?.last_value,
        prodLastValue: prodVal[0]?.last_value,
        safeToInsert: (sourceVal[0]?.last_value || 0) < (prodVal[0]?.last_value || 0) ? 'CHECK_PROD' : 'POTENTIAL_CONFLICT'
      };
    }
  }

  return sequences;
}

function getPkColumn(table) {
  const pkMap = {
    'enquiries': 'enquiry_id',
    'enquiry_events': 'enquiry_event_id',
    'bookings': 'booking_id',
    'quotations': 'quotation_id',
    'audit_logs': 'audit_id'
  };
  return pkMap[table] || 'id';
}

async function compareSchemaCompatibility(sourceClient, prodClient) {
  const targetTables = ['enquiries', 'enquiry_events', 'bookings', 'quotations', 'audit_logs'];
  const compatibility = {};

  for (const table of targetTables) {
    const sourceCols = await sourceClient.$queryRawUnsafe(`
      SELECT column_name, data_type, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1
      ORDER BY ordinal_position;
    `, table).catch(() => []);

    const prodCols = await prodClient.$queryRawUnsafe(`
      SELECT column_name, data_type, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1
      ORDER BY ordinal_position;
    `, table).catch(() => []);

    const compatible = columnsCompatible(sourceCols, prodCols);
    compatibility[table] = {
      compatible,
      sourceColumnCount: sourceCols.length,
      prodColumnCount: prodCols.length,
      missingInProd: sourceCols.filter(sc => !prodCols.some(pc => pc.column_name === sc.column_name)).map(c => c.column_name),
      missingInSource: prodCols.filter(pc => !sourceCols.some(sc => sc.column_name === pc.column_name)).map(c => c.column_name),
      typeMismatches: sourceCols.filter(sc => {
        const pc = prodCols.find(p => p.column_name === sc.column_name);
        return pc && (pc.data_type !== sc.data_type || pc.is_nullable !== sc.is_nullable);
      }).map(c => ({ column: c.column_name, sourceType: c.data_type, prodType: prodCols.find(p => p.column_name === c.column_name)?.data_type }))
    };
  }

  return compatibility;
}

function columnsCompatible(colsA, colsB) {
  if (colsA.length !== colsB.length) return false;
  for (let i = 0; i < colsA.length; i++) {
    if (colsA[i].column_name !== colsB[i].column_name) return false;
    if (colsA[i].data_type !== colsB[i].data_type) return false;
    if (colsA[i].is_nullable !== colsB[i].is_nullable) return false;
  }
  return true;
}

async function checkDependencyIntegrity(sourceClient, prodClient) {
  const integrity = {
    orphanedBookings: 0,
    orphanedQuotations: 0,
    orphanedEvents: 0,
    fkViolations: []
  };

  const orphanedBookings = await sourceClient.$queryRawUnsafe(`
    SELECT COUNT(*)::int as count
    FROM bookings b
    LEFT JOIN enquiries e ON e.booking_id = b.booking_id
    WHERE e.enquiry_id IS NULL;
  `).catch(() => [{ count: 0 }]);
  integrity.orphanedBookings = orphanedBookings[0]?.count || 0;

  const orphanedQuotes = await sourceClient.$queryRawUnsafe(`
    SELECT COUNT(*)::int as count
    FROM quotations q
    LEFT JOIN enquiries e ON e.quotation_id = q.quotation_id
    WHERE e.enquiry_id IS NULL;
  `).catch(() => [{ count: 0 }]);
  integrity.orphanedQuotations = orphanedQuotes[0]?.count || 0;

  const orphanedEvents = await sourceClient.$queryRawUnsafe(`
    SELECT COUNT(*)::int as count
    FROM enquiry_events ee
    LEFT JOIN enquiries e ON e.enquiry_id = ee.enquiry_id
    WHERE e.enquiry_id IS NULL;
  `).catch(() => [{ count: 0 }]);
  integrity.orphanedEvents = orphanedEvents[0]?.count || 0;

  return integrity;
}

module.exports = {
  compareWithProduction,
  compareSourceWithProduction
};