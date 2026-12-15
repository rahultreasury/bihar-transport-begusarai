/**
 * Recovery Auditor Event Inspector
 * Inspects enquiry_events for QUOTATION_SAVED and other event types
 */

const { TARGET_ENQUIRY_IDS, EXPECTED_QUOTATION_SAVED_COUNT, STATUS } = require('./config');

async function inspectEvents(client, sourceName) {
  const results = {
    sourceName,
    events: {},
    status: STATUS.PASS
  };

  for (const enquiryId of TARGET_ENQUIRY_IDS) {
    try {
      const allEvents = await client.$queryRawUnsafe(`
        SELECT 
          enquiry_event_id, enquiry_id, event_type, actor_type, actor_id, actor_name,
          message, metadata, customer_visible, created_at
        FROM enquiry_events 
        WHERE enquiry_id = $1 
        ORDER BY created_at, enquiry_event_id;
      `, enquiryId);

      const quotationSavedEvents = allEvents.filter(e => e.event_type === 'QUOTATION_SAVED');
      const eventTypeCounts = {};
      allEvents.forEach(e => {
        eventTypeCounts[e.event_type] = (eventTypeCounts[e.event_type] || 0) + 1;
      });

      const originalEventIds = allEvents.map(e => e.enquiry_event_id);
      const quotationSavedEventIds = quotationSavedEvents.map(e => e.enquiry_event_id);

      results.events[enquiryId] = {
        exists: allEvents.length > 0,
        totalCount: allEvents.length,
        quotationSavedCount: quotationSavedEvents.length,
        expectedQuotationSavedCount: EXPECTED_QUOTATION_SAVED_COUNT,
        quotationSavedMatch: quotationSavedEvents.length === EXPECTED_QUOTATION_SAVED_COUNT,
        eventTypeCounts,
        allEvents: allEvents.map(e => ({
          enquiry_event_id: e.enquiry_event_id,
          event_type: e.event_type,
          actor_type: e.actor_type,
          actor_id: e.actor_id,
          actor_name: e.actor_name ? '[REDACTED]' : null,
          message: e.message ? '[REDACTED]' : null,
          created_at: e.created_at
        })),
        quotationSavedEvents: quotationSavedEvents.map(e => ({
          enquiry_event_id: e.enquiry_event_id,
          event_type: e.event_type,
          actor_type: e.actor_type,
          actor_id: e.actor_id,
          created_at: e.created_at
        })),
        originalEventIds,
        quotationSavedEventIds,
        status: allEvents.length > 0 ? STATUS.PASS : STATUS.FAIL
      };

      if (quotationSavedEvents.length !== EXPECTED_QUOTATION_SAVED_COUNT) {
        results.status = STATUS.PARTIAL;
      }
    } catch (error) {
      results.events[enquiryId] = {
        exists: false,
        totalCount: 0,
        quotationSavedCount: 0,
        error: error.message,
        status: STATUS.BLOCKED
      };
      results.status = STATUS.BLOCKED;
    }
  }

  return results;
}

function compareEvents(eventResults) {
  const sources = Object.keys(eventResults);
  const comparison = {};

  for (const enquiryId of TARGET_ENQUIRY_IDS) {
    comparison[enquiryId] = {
      presentIn: [],
      absentIn: [],
      idConflicts: [],
      countMismatches: [],
      typeDistributionDifferences: []
    };

    for (const source of sources) {
      const result = eventResults[source]?.events?.[enquiryId];
      if (result?.exists) {
        comparison[enquiryId].presentIn.push(source);
      } else {
        comparison[enquiryId].absentIn.push(source);
      }
    }

    if (comparison[enquiryId].presentIn.length >= 2) {
      const firstSource = comparison[enquiryId].presentIn[0];
      const firstEvents = eventResults[firstSource].events[enquiryId];

      for (const otherSource of comparison[enquiryId].presentIn.slice(1)) {
        const otherEvents = eventResults[otherSource].events[enquiryId];

        const idConflict = compareEventIds(firstEvents, otherEvents, firstSource, otherSource);
        comparison[enquiryId].idConflicts.push(...idConflict);

        if (firstEvents.totalCount !== otherEvents.totalCount) {
          comparison[enquiryId].countMismatches.push({
            sourceA: firstSource,
            sourceB: otherSource,
            countA: firstEvents.totalCount,
            countB: otherEvents.totalCount
          });
        }

        if (firstEvents.quotationSavedCount !== otherEvents.quotationSavedCount) {
          comparison[enquiryId].countMismatches.push({
            sourceA: firstSource,
            sourceB: otherSource,
            field: 'quotationSavedCount',
            countA: firstEvents.quotationSavedCount,
            countB: otherEvents.quotationSavedCount
          });
        }

        const typeDiff = compareEventTypeCounts(
          firstEvents.eventTypeCounts, 
          otherEvents.eventTypeCounts, 
          firstSource, 
          otherSource
        );
        comparison[enquiryId].typeDistributionDifferences.push(...typeDiff);
      }
    }
  }

  return comparison;
}

function compareEventIds(eventsA, eventsB, sourceA, sourceB) {
  const conflicts = [];
  const idsA = new Set(eventsA.originalEventIds);
  const idsB = new Set(eventsB.originalEventIds);

  for (const id of idsA) {
    if (idsB.has(id)) {
      const eventA = eventsA.allEvents.find(e => e.enquiry_event_id === id);
      const eventB = eventsB.allEvents.find(e => e.enquiry_event_id === id);
      if (eventA && eventB && eventA.event_type !== eventB.event_type) {
        conflicts.push({
          type: 'TYPE_MISMATCH_SAME_ID',
          eventId: id,
          sourceA,
          sourceB,
          typeA: eventA.event_type,
          typeB: eventB.event_type
        });
      }
    }
  }

  for (const id of idsA) {
    if (!idsB.has(id)) {
      conflicts.push({
        type: 'ID_MISSING_IN_B',
        eventId: id,
        sourceA,
        sourceB
      });
    }
  }

  for (const id of idsB) {
    if (!idsA.has(id)) {
      conflicts.push({
        type: 'ID_MISSING_IN_A',
        eventId: id,
        sourceA,
        sourceB
      });
    }
  }

  return conflicts;
}

function compareEventTypeCounts(countsA, countsB, sourceA, sourceB) {
  const differences = [];
  const allTypes = new Set([...Object.keys(countsA), ...Object.keys(countsB)]);

  for (const type of allTypes) {
    const countA = countsA[type] || 0;
    const countB = countsB[type] || 0;
    if (countA !== countB) {
      differences.push({
        eventType: type,
        sourceA,
        sourceB,
        countA,
        countB
      });
    }
  }
  return differences;
}

module.exports = {
  inspectEvents,
  compareEvents
};