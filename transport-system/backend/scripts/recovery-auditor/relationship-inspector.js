/**
 * Recovery Auditor Relationship Inspector
 * Analyzes foreign keys, bookings, quotations, audit logs, and dependencies
 */

const { TARGET_ENQUIRY_IDS, STATUS } = require('./config');

async function inspectRelationships(client, sourceName) {
  const results = {
    sourceName,
    relationships: {},
    status: STATUS.PASS
  };

  for (const enquiryId of TARGET_ENQUIRY_IDS) {
    try {
      const relationships = await inspectEnquiryRelationships(client, enquiryId);
      results.relationships[enquiryId] = relationships;
    } catch (error) {
      results.relationships[enquiryId] = {
        error: error.message,
        status: STATUS.BLOCKED
      };
      results.status = STATUS.BLOCKED;
    }
  }

  return results;
}

async function inspectEnquiryRelationships(client, enquiryId) {
  const rels = {
    enquiryId,
    bookings: [],
    quotations: [],
    auditLogs: [],
    reservations: [],
    trips: [],
    invoices: [],
    status: STATUS.PASS
  };

  const bookings = await client.$queryRawUnsafe(`
    SELECT 
      b.booking_id, b.booking_number, b.booking_reference, b.status,
      b.created_at, b.user_id, b.driver_id, b.vehicle_id,
      b.partner_id, b.vehicle_owner_id, b.settlement_id
    FROM bookings b
    INNER JOIN enquiries e ON e.booking_id = b.booking_id
    WHERE e.enquiry_id = $1;
  `, enquiryId);

  rels.bookings = bookings.map(b => ({
    booking_id: b.booking_id,
    booking_number: b.booking_number,
    booking_reference: b.booking_reference,
    status: b.status,
    created_at: b.created_at,
    user_id: b.user_id,
    driver_id: b.driver_id,
    vehicle_id: b.vehicle_id,
    partner_id: b.partner_id,
    vehicle_owner_id: b.vehicle_owner_id,
    settlement_id: b.settlement_id
  }));

  const quotations = await client.$queryRawUnsafe(`
    SELECT 
      q.quotation_id, q.quotation_number, q.status, q.total_billing_amount,
      q.enquiry_id, q.created_at, q.quoted_at, q.sent_at, q.confirmed_at
    FROM quotations q
    WHERE q.enquiry_id = $1;
  `, enquiryId);

  rels.quotations = quotations.map(q => ({
    quotation_id: q.quotation_id,
    quotation_number: q.quotation_number,
    status: q.status,
    total_billing_amount: q.total_billing_amount,
    created_at: q.created_at,
    quoted_at: q.quoted_at,
    sent_at: q.sent_at,
    confirmed_at: q.confirmed_at
  }));

  const auditLogs = await client.$queryRawUnsafe(`
    SELECT 
      audit_id, action, entity_type, entity_id, user_id, user_role,
      reason, created_at
    FROM audit_logs
    WHERE entity_type = 'enquiry' AND entity_id = $1
    ORDER BY created_at DESC LIMIT 50;
  `, enquiryId);

  rels.auditLogs = auditLogs.map(a => ({
    audit_id: a.audit_id,
    action: a.action,
    entity_type: a.entity_type,
    entity_id: a.entity_id,
    user_id: a.user_id,
    user_role: a.user_role,
    reason: a.reason ? '[REDACTED]' : null,
    created_at: a.created_at
  }));

  const reservations = await client.$queryRawUnsafe(`
    SELECT 
      r.reservation_id, r.booking_id, r.driver_id, r.vehicle_id,
      r.enquiry_id, r.status, r.expires_at, r.created_at
    FROM reservations r
    WHERE r.enquiry_id = $1;
  `, enquiryId);

  rels.reservations = reservations.map(r => ({
    reservation_id: r.reservation_id,
    booking_id: r.booking_id,
    driver_id: r.driver_id,
    vehicle_id: r.vehicle_id,
    enquiry_id: r.enquiry_id,
    status: r.status,
    expires_at: r.expires_at,
    created_at: r.created_at
  }));

  const trips = await client.$queryRawUnsafe(`
    SELECT 
      t.trip_id, t.trip_number, t.status, t.trip_date,
      t.booking_id, t.enquiry_id, t.vehicle_id, t.driver_id,
      t.transport_owner_id, t.created_at
    FROM trips t
    WHERE t.enquiry_id = $1;
  `, enquiryId);

  rels.trips = trips.map(t => ({
    trip_id: t.trip_id,
    trip_number: t.trip_number,
    status: t.status,
    trip_date: t.trip_date,
    booking_id: t.booking_id,
    enquiry_id: t.enquiry_id,
    vehicle_id: t.vehicle_id,
    driver_id: t.driver_id,
    transport_owner_id: t.transport_owner_id,
    created_at: t.created_at
  }));

  const invoices = await client.$queryRawUnsafe(`
    SELECT 
      i.invoice_id, i.invoice_number, i.status, i.grand_total,
      i.booking_id, i.trip_id, i.created_at, i.issued_at
    FROM invoices i
    INNER JOIN bookings b ON i.booking_id = b.booking_id
    INNER JOIN enquiries e ON e.booking_id = b.booking_id
    WHERE e.enquiry_id = $1;
  `, enquiryId).catch(() => []);

  rels.invoices = invoices.map(i => ({
    invoice_id: i.invoice_id,
    invoice_number: i.invoice_number,
    status: i.status,
    grand_total: i.grand_total,
    booking_id: i.booking_id,
    trip_id: i.trip_id,
    created_at: i.created_at,
    issued_at: i.issued_at
  }));

  return rels;
}

function compareRelationships(relationshipResults) {
  const sources = Object.keys(relationshipResults);
  const comparison = {};

  for (const enquiryId of TARGET_ENQUIRY_IDS) {
    comparison[enquiryId] = {
      bookingConflicts: [],
      quotationConflicts: [],
      auditLogDifferences: [],
      dependencySummary: {}
    };

    for (const source of sources) {
      const rels = relationshipResults[source]?.relationships?.[enquiryId];
      if (rels) {
        comparison[enquiryId].dependencySummary[source] = {
          bookingCount: rels.bookings?.length || 0,
          quotationCount: rels.quotations?.length || 0,
          auditLogCount: rels.auditLogs?.length || 0,
          reservationCount: rels.reservations?.length || 0,
          tripCount: rels.trips?.length || 0,
          invoiceCount: rels.invoices?.length || 0
        };
      }
    }

    if (sources.length >= 2) {
      const firstSource = sources[0];
      const firstRels = relationshipResults[firstSource]?.relationships?.[enquiryId];
      
      for (const otherSource of sources.slice(1)) {
        const otherRels = relationshipResults[otherSource]?.relationships?.[enquiryId];
        if (!firstRels || !otherRels) continue;

        compareBookingIds(firstRels.bookings, otherRels.bookings, firstSource, otherSource, comparison[enquiryId].bookingConflicts);
        compareQuotationIds(firstRels.quotations, otherRels.quotations, firstSource, otherSource, comparison[enquiryId].quotationConflicts);
        compareAuditLogs(firstRels.auditLogs, otherRels.auditLogs, firstSource, otherSource, comparison[enquiryId].auditLogDifferences);
      }
    }
  }

  return comparison;
}

function compareBookingIds(bookingsA, bookingsB, sourceA, sourceB, conflicts) {
  const idsA = new Set(bookingsA.map(b => b.booking_id));
  const idsB = new Set(bookingsB.map(b => b.booking_id));

  for (const id of idsA) {
    if (idsB.has(id)) {
      const bA = bookingsA.find(b => b.booking_id === id);
      const bB = bookingsB.find(b => b.booking_id === id);
      if (bA.booking_number !== bB.booking_number) {
        conflicts.push({
          type: 'BOOKING_NUMBER_MISMATCH',
          bookingId: id,
          sourceA, sourceB,
          numberA: bA.booking_number,
          numberB: bB.booking_number
        });
      }
    } else {
      conflicts.push({
        type: 'BOOKING_MISSING_IN_B',
        bookingId: id,
        sourceA, sourceB
      });
    }
  }

  for (const id of idsB) {
    if (!idsA.has(id)) {
      conflicts.push({
        type: 'BOOKING_MISSING_IN_A',
        bookingId: id,
        sourceA, sourceB
      });
    }
  }
}

function compareQuotationIds(quotationsA, quotationsB, sourceA, sourceB, conflicts) {
  const idsA = new Set(quotationsA.map(q => q.quotation_id));
  const idsB = new Set(quotationsB.map(q => q.quotation_id));

  for (const id of idsA) {
    if (idsB.has(id)) {
      const qA = quotationsA.find(q => q.quotation_id === id);
      const qB = quotationsB.find(q => q.quotation_id === id);
      if (qA.quotation_number !== qB.quotation_number) {
        conflicts.push({
          type: 'QUOTATION_NUMBER_MISMATCH',
          quotationId: id,
          sourceA, sourceB,
          numberA: qA.quotation_number,
          numberB: qB.quotation_number
        });
      }
    } else {
      conflicts.push({
        type: 'QUOTATION_MISSING_IN_B',
        quotationId: id,
        sourceA, sourceB
      });
    }
  }

  for (const id of idsB) {
    if (!idsA.has(id)) {
      conflicts.push({
        type: 'QUOTATION_MISSING_IN_A',
        quotationId: id,
        sourceA, sourceB
      });
    }
  }
}

function compareAuditLogs(logsA, logsB, sourceA, sourceB, differences) {
  const countA = logsA.length;
  const countB = logsB.length;
  
  if (countA !== countB) {
    differences.push({
      type: 'COUNT_MISMATCH',
      sourceA, sourceB,
      countA, countB
    });
  }

  const actionsA = new Set(logsA.map(l => l.action));
  const actionsB = new Set(logsB.map(l => l.action));
  
  for (const action of actionsA) {
    if (!actionsB.has(action)) {
      differences.push({
        type: 'ACTION_MISSING_IN_B',
        action,
        sourceA, sourceB
      });
    }
  }
  for (const action of actionsB) {
    if (!actionsA.has(action)) {
      differences.push({
        type: 'ACTION_MISSING_IN_A',
        action,
        sourceA, sourceB
      });
    }
  }
}

module.exports = {
  inspectRelationships,
  compareRelationships
};