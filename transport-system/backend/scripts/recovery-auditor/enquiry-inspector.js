/**
 * Recovery Auditor Enquiry Inspector
 * Inspects enquiries 44 and 45 across all sources
 */

const { TARGET_ENQUIRY_IDS, STATUS } = require('./config');

const ENQUIRY_ALL_COLUMNS = [
  'enquiry_id', 'enquiry_number', 'customer_name', 'customer_mobile', 'customer_email',
  'session_key', 'idempotency_key',
  'pickup_location', 'pickup_address', 'pickup_latitude', 'pickup_longitude',
  'drop_location', 'drop_address', 'drop_latitude', 'drop_longitude',
  'distance_km', 'requested_vehicle_id', 'requested_vehicle_name',
  'assigned_vehicle_id', 'assigned_driver_id', 'assigned_partner_id', 'assigned_owner_id',
  'assigned_vehicle_number', 'assigned_vehicle_type', 'assigned_driver_name',
  'driver_assigned_at', 'vehicle_assigned_at',
  'material', 'quantity', 'quantity_unit', 'weight', 'weight_unit',
  'goods_category', 'fragile', 'special_instructions',
  'pickup_date', 'pickup_time',
  'estimated_price_min', 'estimated_price_max', 'final_quoted_price',
  'price_status', 'quote_remarks',
  'quoted_by_admin_id', 'quoted_at',
  'status', 'accepted_at', 'rejected_at', 'cancelled_at', 'cancellation_reason',
  'confirmed_at', 'started_at', 'completed_at',
  'booking_id', 'quotation_id', 'customer_id',
  'created_at', 'updated_at'
];

async function getAvailableEnquiryColumns(client) {
  try {
    const cols = await client.$queryRawUnsafe(`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'enquiries'
    `);
    return new Set(cols.map(c => c.column_name));
  } catch {
    return new Set(ENQUIRY_ALL_COLUMNS);
  }
}

async function inspectEnquiries(client, sourceName) {
  const results = {
    sourceName,
    enquiries: {},
    status: STATUS.PASS
  };

  const availableCols = await getAvailableEnquiryColumns(client);
  const selectCols = ENQUIRY_ALL_COLUMNS.filter(c => availableCols.has(c)).join(', ');

  for (const enquiryId of TARGET_ENQUIRY_IDS) {
    try {
      const enquiry = await client.$queryRawUnsafe(
        `SELECT ${selectCols} FROM enquiries WHERE enquiry_id = $1;`,
        enquiryId
      );

      if (enquiry.length === 0) {
        results.enquiries[enquiryId] = {
          exists: false,
          status: STATUS.FAIL,
          reason: 'Enquiry not found'
        };
        continue;
      }

      const e = enquiry[0];
      results.enquiries[enquiryId] = {
        exists: true,
        status: STATUS.PASS,
        data: sanitizeEnquiry(e)
      };
    } catch (error) {
      results.enquiries[enquiryId] = {
        exists: false,
        status: STATUS.BLOCKED,
        reason: error.message
      };
      results.status = STATUS.BLOCKED;
    }
  }

  return results;
}

function sanitizeEnquiry(e) {
  return {
    enquiry_id: e.enquiry_id,
    enquiry_number: e.enquiry_number,
    customer_name: maskName(e.customer_name),
    customer_mobile: maskPhone(e.customer_mobile),
    customer_email: maskEmail(e.customer_email),
    session_key: e.session_key ? '[REDACTED]' : null,
    idempotency_key: e.idempotency_key ? '[REDACTED]' : null,
    pickup_location: e.pickup_location,
    pickup_address: e.pickup_address ? '[REDACTED]' : null,
    pickup_latitude: e.pickup_latitude,
    pickup_longitude: e.pickup_longitude,
    drop_location: e.drop_location,
    drop_address: e.drop_address ? '[REDACTED]' : null,
    drop_latitude: e.drop_latitude,
    drop_longitude: e.drop_longitude,
    distance_km: e.distance_km,
    requested_vehicle_id: e.requested_vehicle_id,
    requested_vehicle_name: e.requested_vehicle_name,
    assigned_vehicle_id: e.assigned_vehicle_id,
    assigned_driver_id: e.assigned_driver_id,
    assigned_partner_id: e.assigned_partner_id,
    assigned_owner_id: e.assigned_owner_id,
    assigned_vehicle_number: e.assigned_vehicle_number,
    assigned_vehicle_type: e.assigned_vehicle_type,
    assigned_driver_name: e.assigned_driver_name ? '[REDACTED]' : null,
    driver_assigned_at: e.driver_assigned_at,
    vehicle_assigned_at: e.vehicle_assigned_at,
    material: e.material,
    quantity: e.quantity,
    quantity_unit: e.quantity_unit,
    weight: e.weight,
    weight_unit: e.weight_unit,
    goods_category: e.goods_category,
    fragile: e.fragile,
    special_instructions: e.special_instructions ? '[REDACTED]' : null,
    pickup_date: e.pickup_date,
    pickup_time: e.pickup_time,
    estimated_price_min: e.estimated_price_min,
    estimated_price_max: e.estimated_price_max,
    final_quoted_price: e.final_quoted_price,
    price_status: e.price_status,
    quote_remarks: e.quote_remarks ? '[REDACTED]' : null,
    quoted_by_admin_id: e.quoted_by_admin_id,
    quoted_at: e.quoted_at,
    status: e.status,
    accepted_at: e.accepted_at,
    rejected_at: e.rejected_at,
    cancelled_at: e.cancelled_at,
    cancellation_reason: e.cancellation_reason ? '[REDACTED]' : null,
    confirmed_at: e.confirmed_at,
    started_at: e.started_at,
    completed_at: e.completed_at,
    booking_id: e.booking_id,
    quotation_id: e.quotation_id,
    customer_id: e.customer_id,
    created_at: e.created_at,
    updated_at: e.updated_at
  };
}

function maskName(name) {
  if (!name) return null;
  const parts = name.split(' ');
  return parts.map(p => p[0] + '*'.repeat(Math.max(0, p.length - 1))).join(' ');
}

function maskPhone(phone) {
  if (!phone) return null;
  return phone.replace(/\d(?=\d{4})/g, '*');
}

function maskEmail(email) {
  if (!email) return null;
  const [local, domain] = email.split('@');
  if (!domain) return '[REDACTED]';
  return local[0] + '*'.repeat(Math.max(0, local.length - 1)) + '@' + domain;
}

function compareEnquiries(enquiryResults) {
  const sources = Object.keys(enquiryResults);
  const comparison = {};

  for (const enquiryId of TARGET_ENQUIRY_IDS) {
    comparison[enquiryId] = {
      presentIn: [],
      absentIn: [],
      pkConflicts: [],
      dataDifferences: []
    };

    for (const source of sources) {
      const result = enquiryResults[source]?.enquiries?.[enquiryId];
      if (result?.exists) {
        comparison[enquiryId].presentIn.push(source);
      } else {
        comparison[enquiryId].absentIn.push(source);
      }
    }

    if (comparison[enquiryId].presentIn.length >= 2) {
      const firstSource = comparison[enquiryId].presentIn[0];
      const firstData = enquiryResults[firstSource].enquiries[enquiryId].data;
      
      for (const otherSource of comparison[enquiryId].presentIn.slice(1)) {
        const otherData = enquiryResults[otherSource].enquiries[enquiryId].data;
        
        if (firstData.enquiry_id !== otherData.enquiry_id) {
          comparison[enquiryId].pkConflicts.push({
            sourceA: firstSource,
            sourceB: otherSource,
            pkA: firstData.enquiry_id,
            pkB: otherData.enquiry_id
          });
        }

        const diff = compareEnquiryData(firstData, otherData, firstSource, otherSource);
        comparison[enquiryId].dataDifferences.push(...diff);
      }
    }
  }

  return comparison;
}

function compareEnquiryData(dataA, dataB, sourceA, sourceB) {
  const differences = [];
  const keys = ['enquiry_number', 'status', 'created_at', 'updated_at', 'booking_id', 'quotation_id', 'customer_id', 'price_status', 'final_quoted_price'];
  
  for (const key of keys) {
    if (JSON.stringify(dataA[key]) !== JSON.stringify(dataB[key])) {
      differences.push({
        field: key,
        sourceA,
        sourceB,
        valueA: dataA[key],
        valueB: dataB[key]
      });
    }
  }
  return differences;
}

module.exports = {
  inspectEnquiries,
  compareEnquiries,
  sanitizeEnquiry
};