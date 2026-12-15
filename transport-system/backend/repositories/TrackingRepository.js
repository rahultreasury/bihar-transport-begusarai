/**
 * TrackingRepository — deterministic identifier resolution for public
 * tracking (GET /api/v1/public/track/:identifier).
 *
 * Single-ID architecture: Request ID = Enquiry ID = Booking ID =
 * reference_code for the whole lifecycle. One identifier therefore resolves
 * the same order across every table:
 *
 *   1. bookings.reference_code / booking_number / booking_reference = exactCode
 *      (a confirmed/booked row wins outright)
 *   2. transport_requests.referenceCode = BTB-XXXXXX (v1 short-code namespace)
 *   3. bookings.enquiry_id = numericId
 *      OR bookings.booking_id = numericId
 *   4. enquiries: reference_code = exactCode
 *      OR enquiry_number = exactCode
 *      OR enquiry_id = numericId
 *      OR reference_code LIKE '%-' || padded6     (legacy suffix search)
 *
 * Step 2 sits between the two booking steps so a v1 BTB-XXXXXX code can
 * never be shadowed by an unrelated legacy numeric PK, while an exact
 * reference_code match on a confirmed booking always wins. Returns null
 * only when NO table contains a match — the caller maps that to 404.
 * There is deliberately no 403 path: the ID itself is the lookup token.
 */

const LEGACY_ENQUIRY_INCLUDE = {
  assignedDriver: { select: { driver_name: true, mobile: true } },
  assignedVehicle: { select: { vehicle_number: true } },
  events: {
    where: { customer_visible: true },
    orderBy: { created_at: 'asc' },
    select: { event_type: true, created_at: true },
  },
};

const BOOKING_INCLUDE = {
  driver: { select: { driver_name: true, mobile: true } },
  vehicle: { select: { vehicle_number: true } },
  enquiry: { include: LEGACY_ENQUIRY_INCLUDE },
};

/**
 * Normalize + classify a raw tracking identifier.
 *
 * Accepts, case-insensitively and with an optional leading '#' (pasted from
 * WhatsApp/email, e.g. "#BTB-2507" or its URL form %23BTB-2507):
 *   BTB-{serial}         current id      -> exactCode (no numeric PK fallback)
 *   BTB-YYYYMMDD-NNNNNN  legacy dated    -> exactCode + numeric suffix
 *   BTB-XXXXX            legacy short id -> exactCode only
 *   BTB-XXXXXX (6 digits) v1 short code  -> exactCode + v1ExactCode
 *   BTB-YYYY-NNNNN       booking number  -> exactCode only (suffix is NOT a PK)
 *   ENQ-NNNNN            admin alias     -> numericId
 *   2507 / 2024 / 482915 raw numeric     -> exactCode (BTB-<digits>) + numericId
 *                                          + padded6 (+ v1 code for 6 digits)
 *
 * @param {string} rawInput
 * @returns {{normalized:string, exactCode:string|null, numericId:number|null,
 *            padded6:string|null, v1ExactCode:string|null, kind:string}}
 */
function parseIdentifier(rawInput) {
  const normalized = String(rawInput || '').trim().replace(/^#+/, '').trim().toUpperCase();
  const parsed = {
    normalized,
    exactCode: null,
    numericId: null,
    padded6: null,
    v1ExactCode: null,
    kind: 'exact',
  };
  if (!normalized) return parsed;

  const legacyDated = normalized.match(/^BTB-(\d{8})-(\d+)$/);
  if (legacyDated) {
    parsed.kind = 'legacy-dated';
    parsed.exactCode = normalized;
    parsed.numericId = parseInt(legacyDated[2], 10);
    parsed.padded6 = legacyDated[2].padStart(6, '0');
    return parsed;
  }

  // Current canonical id: BTB-{serial}. Exact lookup wins; a serial is never
  // treated as a raw PK fallback. The 6-digit form is also the legacy v1
  // namespace, so keep its v1 fallback for old transport requests.
  const serial = normalized.match(/^BTB-(\d+)$/);
  if (serial) {
    parsed.kind = 'serial';
    parsed.exactCode = normalized;
    if (serial[1].length === 6 && serial[1][0] !== '0') {
      parsed.numericId = parseInt(serial[1], 10);
      parsed.padded6 = serial[1];
      parsed.v1ExactCode = normalized;
    }
    return parsed;
  }

  // Previous short id: BTB-XXXXX (five uppercase alphanumerics).
  const shortAlnum = normalized.match(/^BTB-([A-Z0-9]{5})$/);
  if (shortAlnum) {
    parsed.kind = 'short-alnum';
    parsed.exactCode = normalized;
    return parsed;
  }

  if (/^BTB-\d{4}-\d+$/.test(normalized)) {
    parsed.kind = 'booking-year';
    parsed.exactCode = normalized;
    return parsed;
  }

  const adminAlias = normalized.match(/^ENQ-(?:\d{4}-)?(\d+)$/);
  if (adminAlias) {
    parsed.kind = 'admin-alias';
    parsed.numericId = parseInt(adminAlias[1], 10);
    parsed.padded6 = String(parsed.numericId).padStart(6, '0');
    return parsed;
  }

  if (/^\d{1,10}$/.test(normalized)) {
    parsed.kind = 'numeric';
    parsed.numericId = parseInt(normalized, 10);
    parsed.padded6 = normalized.padStart(6, '0');
    // Bare serial: /track/2507 must resolve BTB-2507. Exact lookup runs first;
    // the PK / legacy suffix fallbacks below only run if no such row exists.
    parsed.exactCode = `BTB-${normalized}`;
    if (/^\d{6}$/.test(normalized) && normalized[0] !== '0') {
      parsed.v1ExactCode = `BTB-${normalized}`;
    }
    return parsed;
  }

  parsed.exactCode = normalized;
  return parsed;
}

async function findFirst(client, model, where, include) {
  if (client[model] && typeof client[model].findFirst === 'function') {
    return client[model].findFirst({ where, include });
  }
  return null;
}

/**
 * Resolve any supported identifier to its stored record.
 *
 * @param {object} client Prisma client (or test fake with the same surface)
 * @param {string} rawInput identifier exactly as supplied by the customer
 * @returns {Promise<null|
 *   {source:'booking', booking:object, enquiry:object|null} |
 *   {source:'transportRequest', row:object} |
 *   {source:'enquiry', enquiry:object}>}
 */
async function findByIdentifier(client, rawInput) {
  const parsed = parseIdentifier(rawInput);
  if (!parsed.normalized) return null;
  const { exactCode, numericId, padded6, v1ExactCode } = parsed;

  // The transport_requests table may not exist on environments where its
  // migration has not been deployed yet (P2021). Degrade to "not found"
  // for v1-shaped identifiers instead of erroring the whole lookup.
  let v1TableMissing = false;
  const v1ByCode = async (code) => {
    if (v1TableMissing || !client.transportRequest) return null;
    try {
      return await client.transportRequest.findUnique({
        where: { referenceCode: code },
        include: {
          timelineEvents: { orderBy: { occurredAt: 'asc' } },
          assignedVehicle: { select: { vehicle_id: true, vehicle_number: true, vehicle_type: true, vehicle_name: true } },
          assignedDriver: { select: { driver_id: true, driver_name: true, mobile: true } },
        },
      });
    } catch (err) {
      if (err && err.code === 'P2021') {
        v1TableMissing = true;
        return null;
      }
      throw err;
    }
  };

  const bookingByConditions = async (conditions) => {
    if (!conditions.length || !client.booking) return null;
    const found = await findFirst(client, 'booking', { OR: conditions }, BOOKING_INCLUDE);
    if (found) return found;
    // Fallback for clients/fakes without findFirst on the exact columns.
    if (typeof client.booking.findUnique === 'function') {
      for (const cond of conditions) {
        if (cond.booking_number) {
          const row = await client.booking.findUnique({
            where: { booking_number: cond.booking_number },
            include: BOOKING_INCLUDE,
          });
          if (row) return row;
        }
      }
    }
    return null;
  };

  const withLinkedEnquiry = async (booking) => {
    if (!booking) return null;
    let enquiry = booking.enquiry || null;
    if (!enquiry && client.enquiry && typeof client.enquiry.findUnique === 'function') {
      enquiry = await client.enquiry.findUnique({
        where: { booking_id: booking.booking_id },
        include: LEGACY_ENQUIRY_INCLUDE,
      });
    }
    return { source: 'booking', booking, enquiry };
  };

  // 1. Bookings by exact reference (confirmed bookings win outright). The
  //    lifecycle ID is mirrored into reference_code, and historical rows may
  //    only carry booking_number / booking_reference.
  if (exactCode) {
    const booking = await bookingByConditions([
      { reference_code: exactCode },
      { booking_number: exactCode },
      { booking_reference: exactCode },
    ]);
    if (booking) return withLinkedEnquiry(booking);
  }

  // 2. v1 transport requests (BTB-XXXXXX namespace).
  if (v1ExactCode) {
    const row = await v1ByCode(v1ExactCode);
    if (row) return { source: 'transportRequest', row };
  }

  // 3. Bookings by numeric identity / legacy booking_number.
  const bookingConditions = [];
  if (numericId != null) {
    bookingConditions.push({ enquiry_id: numericId }, { booking_id: numericId });
  }
  if (exactCode && parsed.kind === 'booking-year') {
    bookingConditions.push({ booking_number: exactCode });
  }
  if (bookingConditions.length) {
    const booking = await bookingByConditions(bookingConditions);
    if (booking) return withLinkedEnquiry(booking);
  }

  // 4. Enquiries: exact reference_code/enquiry_number, PK, then suffix.
  const enquiryConditions = [];
  if (exactCode) {
    enquiryConditions.push({ reference_code: exactCode }, { enquiry_number: exactCode });
  }
  if (numericId != null) {
    enquiryConditions.push({ enquiry_id: numericId });
  }
  if (padded6) {
    enquiryConditions.push({ reference_code: { endsWith: `-${padded6}` } });
  }
  if (enquiryConditions.length && client.enquiry) {
    let enquiry = await findFirst(
      client,
      'enquiry',
      { OR: enquiryConditions },
      LEGACY_ENQUIRY_INCLUDE
    );
    if (!enquiry && typeof client.enquiry.findUnique === 'function') {
      if (exactCode) {
        enquiry = await client.enquiry.findUnique({
          where: { enquiry_number: exactCode },
          include: LEGACY_ENQUIRY_INCLUDE,
        });
      }
      if (!enquiry && numericId != null) {
        enquiry = await client.enquiry.findUnique({
          where: { enquiry_id: numericId },
          include: LEGACY_ENQUIRY_INCLUDE,
        });
      }
    }
    if (enquiry) return { source: 'enquiry', enquiry };
  }

  return null;
}

module.exports = {
  parseIdentifier,
  findByIdentifier,
  LEGACY_ENQUIRY_INCLUDE,
  BOOKING_INCLUDE,
};
