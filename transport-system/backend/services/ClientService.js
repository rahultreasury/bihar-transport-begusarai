/**
 * ClientService — Northstar omnichannel client & commission workspace.
 *
 * One commercial identity per shipper. Online portal bookings, offline manual
 * orders, enquiries, trips, vehicle hires and receipts all roll up here.
 *
 * FINANCIAL DISCIPLINE
 *   Every rupee calculation goes through services/finance/money.js. Rupee
 *   values are converted to integer paise at the boundary, combined, and
 *   converted back only for presentation/storage. No raw floating-point
 *   addition is used for billing, receipts, outstanding, vendor cost,
 *   commission or margin.
 *
 * SOURCE OF TRUTH
 *   Booking.client_id / Enquiry.client_id are the explicit links. Trips keep
 *   their existing client_id. A booking with no direct link is still attached
 *   through its trip (legacy records), and mobile matching is used only as a
 *   safe fallback.
 */

const ClientRepository = require('../repositories/ClientRepository');
const money = require('./finance/money');
const { ValidationError, NotFoundError } = require('../utils/AppError');
const { prisma } = require('../config/prisma');
const { logger } = require('../utils/logger');
const commissionPolicy = require('../config/commissionPolicy');
const CommissionCalculator = require('./CommissionCalculator');
const CommissionRecordRepository = require('../repositories/CommissionRecordRepository');

const ACTIVE_TRIP_STATUSES = new Set([
  'PENDING',
  'ASSIGNED',
  'IN_TRANSIT',
  'TO_LOADING_POINT',
  'AT_LOADING_POINT',
  'LOADED',
  'DISPATCHED',
]);
const DELIVERED_TRIP_STATUSES = new Set(['DELIVERED', 'COMPLETED']);
const ONLINE_SOURCES = new Set(['ONLINE_PORTAL', 'ONLINE', 'CUSTOMER', 'PORTAL', 'WEBSITE']);
const OFFLINE_SOURCES = new Set(['MANUAL', 'ADMIN', 'OFFLINE', 'OFFLINE_MANUAL', 'DIRECT', 'WALK_IN', 'PHONE']);
const CUSTOMER_PAYMENT_TYPES = new Set(['CUSTOMER_PAYMENT', 'CLIENT_PAYMENT']);
const PAYMENT_TERM_DAYS = {
  ADVANCE: 0,
  TO_PAY_POD: 0,
  NET_7: 7,
  NET_15: 15,
  NET_30: 30,
};
const VALID_PAYMENT_TERMS = Object.keys(PAYMENT_TERM_DAYS);
const VALID_SOURCES = ['ONLINE_PORTAL', 'OFFLINE_MANUAL', 'ENQUIRY', 'OMNICHANNEL'];
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

let syncInFlight = null;
let lastSyncAt = 0;
let lastSyncResult = null;
const SYNC_TTL_MS = 60_000;

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function moneyValue(value) {
  return money.fromPaise(money.toPaise(value ?? 0));
}

function sumMoney(values) {
  return values.reduce((total, value) => money.add(total, moneyValue(value)), 0);
}

function moneyPct(numerator, denominator) {
  const d = money.toPaise(moneyValue(denominator));
  if (d === 0) return 0;
  const n = money.toPaise(moneyValue(numerator));
  return Math.round((n / d) * 1000) / 10;
}

function toDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function maxDate(...values) {
  const dates = values.map(toDate).filter(Boolean).map((d) => d.getTime());
  return dates.length ? new Date(Math.max(...dates)) : null;
}

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(date, days) {
  const d = toDate(date);
  if (!d) return null;
  const copy = new Date(d);
  copy.setDate(copy.getDate() + Number(days || 0));
  return copy;
}

function clean(value, maxLength = 500) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!text) return null;
  return text.length > maxLength ? text.slice(0, maxLength) : text;
}

function normalizeSource(source) {
  return ClientRepository.normalizeSource(source);
}

function normalizePaymentTerms(value, fallback = 'TO_PAY_POD') {
  return ClientRepository.normalizePaymentTerms(value, fallback);
}

function paymentTermDays(value) {
  const key = normalizePaymentTerms(value);
  return PAYMENT_TERM_DAYS[key] ?? 0;
}

function normalizeMobile(value) {
  return ClientRepository.normalizeMobile(value);
}

function invoiceList(invoices) {
  if (!invoices) return [];
  return Array.isArray(invoices) ? invoices.filter(Boolean) : [invoices].filter(Boolean);
}

function invoiceAmount(invoice) {
  if (!invoice) return 0;
  const candidates = [invoice.grand_total, invoice.total_amount, invoice.final_price];
  for (const candidate of candidates) {
    const amount = moneyValue(candidate);
    if (amount > 0) return amount;
  }
  return 0;
}

function invoiceDate(invoice) {
  return toDate(invoice?.invoice_date || invoice?.issued_at || invoice?.created_at || invoice?.due_at);
}

function latestInvoice(invoices) {
  return invoiceList(invoices)
    .filter((invoice) => String(invoice?.status || '').toUpperCase() !== 'CANCELLED')
    .sort((a, b) => (invoiceDate(b)?.getTime() || 0) - (invoiceDate(a)?.getTime() || 0))[0] || null;
}

function latestInvoiceFrom(booking, trips = []) {
  const all = [];
  if (booking) all.push(...invoiceList(booking.invoices));
  for (const trip of trips) all.push(...invoiceList(trip.invoices));
  return latestInvoice(all);
}

function bookingBillAmount(booking, trips = []) {
  const invoice = latestInvoiceFrom(booking, trips);
  if (invoice) {
    const amount = invoiceAmount(invoice);
    if (amount > 0) return amount;
  }
  const bookingAmount = moneyValue(booking?.final_price ?? booking?.estimated_price);
  if (bookingAmount > 0) return bookingAmount;
  return sumMoney(trips.map((trip) => trip.freight_amount));
}

function tripBillAmount(trip, booking = null) {
  const invoice = latestInvoiceFrom(booking, [trip]);
  if (invoice) {
    const amount = invoiceAmount(invoice);
    if (amount > 0) return amount;
  }
  if (booking) {
    const amount = moneyValue(booking.final_price ?? booking.estimated_price);
    if (amount > 0) return amount;
  }
  return moneyValue(trip?.freight_amount);
}

function vendorCostFor(trips = []) {
  return sumMoney(
    trips.map((trip) => {
      const hire = trip?.vehicleHire;
      if (!hire) return 0;
      return hire.gross_hire ?? hire.rate_value ?? 0;
    })
  );
}

function isDelivered(trip, booking = null) {
  if (trip) {
    if (DELIVERED_TRIP_STATUSES.has(String(trip.status || '').toUpperCase())) return true;
    if (trip.trip_delivered_date) return true;
  }
  if (booking) {
    const status = String(booking.status || '').toLowerCase();
    if (status === 'delivered' || status === 'completed') return true;
    if (booking.delivered_at) return true;
    const deliveryStatus = String(booking.delivery?.current_status || '').toLowerCase();
    if (deliveryStatus === 'delivered') return true;
  }
  return false;
}

function isOnlineBooking(booking) {
  if (!booking) return false;
  const source = String(booking.confirmation_source || '').toUpperCase();
  if (ONLINE_SOURCES.has(source)) return true;
  if (OFFLINE_SOURCES.has(source)) return false;
  return Boolean(booking.user_id) && !source;
}

function tripIsOnline(trip) {
  return String(trip?.source_type || '').toUpperCase() === 'ONLINE_BOOKING';
}

function effectiveSource(storedSource, bookings = [], trips = [], enquiries = []) {
  let hasOnline = false;
  let hasOffline = false;

  for (const booking of bookings) {
    if (isOnlineBooking(booking)) hasOnline = true;
    else hasOffline = true;
  }
  for (const trip of trips) {
    if (tripIsOnline(trip)) hasOnline = true;
    else hasOffline = true;
  }
  const hasEnquiry = enquiries.length > 0;

  if (hasOnline && (hasOffline || hasEnquiry)) return 'OMNICHANNEL';
  if (hasOffline && hasEnquiry) return 'OMNICHANNEL';
  if (hasOnline) return 'ONLINE_PORTAL';
  if (hasOffline) return 'OFFLINE_MANUAL';
  if (hasEnquiry) return 'ENQUIRY';
  return normalizeSource(storedSource);
}

function paymentStatusFor({ billing, received, outstanding, overdueAmount }) {
  if (billing <= 0) return 'No Billing';
  if (outstanding <= 0) return 'Settled';
  if (overdueAmount > 0) return 'Overdue';
  if (received > 0) return 'Partial';
  return 'Pending';
}

function isLivePayment(tx) {
  if (!tx) return false;
  if (!CUSTOMER_PAYMENT_TYPES.has(String(tx.transaction_type || '').toUpperCase())) return false;
  if (String(tx.direction || '').toUpperCase() !== 'CREDIT') return false;
  const status = String(tx.status || '').toUpperCase();
  return status !== 'CANCELLED' && status !== 'REFUNDED';
}

function collectCustomerPayments(transactions = []) {
  const byId = new Map();
  const reversals = [];

  for (const tx of transactions) {
    if (!tx) continue;
    if (String(tx.transaction_type || '').toUpperCase() === 'REVERSAL') {
      reversals.push(tx);
      continue;
    }
    if (isLivePayment(tx) && tx.transaction_id != null) {
      byId.set(Number(tx.transaction_id), tx);
    }
  }

  for (const reversal of reversals) {
    if (String(reversal.status || '').toUpperCase() === 'CANCELLED') continue;
    let original = null;
    try {
      const metadata = typeof reversal.metadata === 'string' ? JSON.parse(reversal.metadata) : reversal.metadata;
      const originalId = Number(metadata?.original_transaction_id);
      if (Number.isFinite(originalId)) original = byId.get(originalId);
    } catch {
      original = null;
    }
    if (!original && reversal.reference_number) {
      original = [...byId.values()].find((tx) => tx.reference_number === reversal.reference_number);
    }
    if (original) {
      byId.delete(Number(original.transaction_id));
      const remaining = money.sub(original.amount, reversal.amount || original.amount);
      if (remaining > 0) byId.set(Number(original.transaction_id), { ...original, amount: remaining });
    }
  }

  return [...byId.values()].sort(
    (a, b) => (toDate(a.transaction_date || a.created_at)?.getTime() || 0) - (toDate(b.transaction_date || b.created_at)?.getTime() || 0)
  );
}

function transactionsOf(booking, trips = []) {
  const all = [];
  if (booking) all.push(...(booking.financialTransactions || []));
  for (const trip of trips) all.push(...(trip.financialTransactions || []));
  return all;
}

function laneOf(record) {
  const pickup = record?.pickup_city || record?.pickup_location || '';
  const drop = record?.drop_city || record?.drop_location || '';
  if (!pickup && !drop) return '—';
  return `${pickup || '—'} → ${drop || '—'}`;
}

function topLane(records) {
  const counts = new Map();
  for (const record of records) {
    const lane = laneOf(record?.booking || record);
    if (!lane || lane === '—') continue;
    counts.set(lane, (counts.get(lane) || 0) + 1);
  }
  let best = '—';
  let bestCount = 0;
  for (const [lane, count] of counts) {
    if (count > bestCount) {
      best = lane;
      bestCount = count;
    }
  }
  return best;
}

function latestByDate(records, getDate) {
  return [...records].sort((a, b) => {
    const da = toDate(getDate(a))?.getTime() || 0;
    const db = toDate(getDate(b))?.getTime() || 0;
    return db - da;
  })[0] || null;
}

class ClientService {
  constructor(deps = {}) {
    this.prisma = deps.prisma || prisma;
    this.repo = deps.repo || new ClientRepository(this.prisma);
  }

  // ──────────────────────────────────────────────────────────────────────
  // Normalisation / validation
  // ──────────────────────────────────────────────────────────────────────

  normalizeMobile(value) {
    return normalizeMobile(value);
  }

  normalizeSource(source) {
    return normalizeSource(source);
  }

  mergeSources(currentSource, newSource) {
    return ClientRepository.mergeSources(currentSource, newSource);
  }

  normalizePaymentTerms(value, fallback = 'TO_PAY_POD') {
    return normalizePaymentTerms(value, fallback);
  }

  _validateGstin(value) {
    if (!value) return null;
    const gstin = String(value).trim().toUpperCase();
    if (!GSTIN_RE.test(gstin)) throw new ValidationError('GSTIN must be a valid 15-character Indian GSTIN');
    return gstin;
  }

  _validatePan(value) {
    if (!value) return null;
    const pan = String(value).trim().toUpperCase();
    if (!PAN_RE.test(pan)) throw new ValidationError('PAN must be a valid 10-character PAN');
    return pan;
  }

  _paymentTerms(value, fallback = 'TO_PAY_POD') {
    const terms = normalizePaymentTerms(value, fallback);
    if (!VALID_PAYMENT_TERMS.includes(terms)) {
      throw new ValidationError(`Payment terms must be one of: ${VALID_PAYMENT_TERMS.join(', ')}`);
    }
    return terms;
  }

  // ──────────────────────────────────────────────────────────────────────
  // Auto-capture / linking
  // ──────────────────────────────────────────────────────────────────────

  async findOrCreateByPhone(normalizedPhone, clientData = {}, source = 'ONLINE_PORTAL', tx = null) {
    const phone = normalizeMobile(normalizedPhone);
    if (!phone) throw new ValidationError('Valid 10-digit Indian mobile number required');

    const data = {
      company_name: clientData.company_name || clientData.companyName || null,
      contact_person: clientData.contact_person || clientData.contactPerson || null,
      email: clientData.email || null,
      address: clientData.address || null,
      city: clientData.city || null,
      state: clientData.state || 'Bihar',
      gst_number: clientData.gst_number || clientData.gstNumber || clientData.gstin || null,
      pan_number: clientData.pan_number || clientData.panNumber || clientData.pan || null,
      bank_account: clientData.bank_account || null,
      bank_ifsc: clientData.bank_ifsc || null,
      bank_name: clientData.bank_name || null,
      upi_id: clientData.upi_id || null,
      source: normalizeSource(source),
      billing_address: clientData.billing_address || clientData.billingAddress || null,
      notes: clientData.notes || null,
    };

    // Only carry commercial terms when the caller explicitly supplied them.
    // An online booking must never silently reset an offline client's agreed
    // credit limit or payment terms.
    if (clientData.credit_limit !== undefined || clientData.creditLimit !== undefined) {
      data.credit_limit = num(clientData.credit_limit ?? clientData.creditLimit);
    }
    if (clientData.payment_terms !== undefined || clientData.paymentTerms !== undefined) {
      data.payment_terms = this._paymentTerms(
        clientData.payment_terms ?? clientData.paymentTerms,
        'TO_PAY_POD'
      );
    }

    return this.repo.findOrCreateByPhone(phone, data, tx);
  }

  /**
   * Link one booking / enquiry / trip to the client identified by mobile.
   * Booking and enquiry now have their own client_id column, so there is no
   * synthetic mobile column and no duplicate client creation.
   */
  async linkClientToRecord(normalizedPhone, recordType, recordId, source = 'ONLINE_PORTAL', clientData = {}) {
    if (!normalizedPhone) return null;
    const client = await this.findOrCreateByPhone(normalizedPhone, clientData, source);

    if (recordType === 'booking') {
      await this.prisma.booking.update({
        where: { booking_id: recordId },
        data: {
          client_id: client.client_id,
          ...(normalizedPhone ? { mobile_snapshot: normalizedPhone } : {}),
        },
      });
      await this.prisma.trip.updateMany({
        where: { booking_id: recordId },
        data: { client_id: client.client_id },
      });
    } else if (recordType === 'enquiry') {
      await this.prisma.enquiry.update({
        where: { enquiry_id: recordId },
        data: { client_id: client.client_id, customer_mobile: normalizedPhone },
      });
      const enquiry = await this.prisma.enquiry.findUnique({
        where: { enquiry_id: recordId },
        select: { booking_id: true },
      });
      if (enquiry?.booking_id) {
        await this.prisma.booking.update({
          where: { booking_id: enquiry.booking_id },
          data: { client_id: client.client_id },
        });
        await this.prisma.trip.updateMany({
          where: { booking_id: enquiry.booking_id },
          data: { client_id: client.client_id },
        });
      }
    } else if (recordType === 'trip') {
      const trip = await this.prisma.trip.update({
        where: { trip_id: recordId },
        data: { client_id: client.client_id },
        select: { booking_id: true },
      });
      if (trip?.booking_id) {
        await this.prisma.booking.update({
          where: { booking_id: trip.booking_id },
          data: { client_id: client.client_id, mobile_snapshot: normalizedPhone },
        });
      }
    }

    return client;
  }

  /**
   * Safe, idempotent backfill. It NEVER creates clients: it only attaches
   * existing rows to an existing client by explicit trip link or normalised
   * mobile. Called on list refresh (throttled) and by POST /backfill.
   */
  async syncUnlinkedRecords({ force = false } = {}) {
    const now = Date.now();
    if (!force && lastSyncResult && now - lastSyncAt < SYNC_TTL_MS) return lastSyncResult;
    if (syncInFlight) return syncInFlight;

    syncInFlight = (async () => {
      // Every client that exists in the books gets a stable human-facing code.
      // This is a normalisation of real records, never a demo-data insert.
      const missingCodes = await this.prisma.client.findMany({
        where: {
          deleted_at: null,
          OR: [{ client_code: null }, { client_code: '' }],
        },
        select: { client_id: true },
        take: 5000,
      });
      let codesAssigned = 0;
      for (const missing of missingCodes) {
        try {
          await this.prisma.client.update({
            where: { client_id: missing.client_id },
            data: { client_code: `CLI-${String(missing.client_id).padStart(5, '0')}` },
          });
          codesAssigned += 1;
        } catch (err) {
          if (err?.code !== 'P2002') throw err;
        }
      }

      const { map } = await this.repo.phoneToClientMap();
      let bookingsUpdated = 0;
      let enquiriesUpdated = 0;
      let tripsUpdated = 0;
      const affectedClientIds = new Set();

      const bookings = await this.prisma.booking.findMany({
        where: { client_id: null },
        select: {
          booking_id: true,
          mobile_snapshot: true,
          user: { select: { phone: true } },
          trips: { where: { client_id: { not: null } }, select: { client_id: true } },
        },
        take: 5000,
      });

      for (const booking of bookings) {
        const linkedTripClient = booking.trips?.find((trip) => trip.client_id)?.client_id;
        const phone = normalizeMobile(booking.mobile_snapshot || booking.user?.phone);
        const clientId = linkedTripClient || (phone ? map.get(phone) : null);
        if (!clientId) continue;

        await this.prisma.booking.update({
          where: { booking_id: booking.booking_id },
          data: {
            client_id: clientId,
            ...(phone && !booking.mobile_snapshot ? { mobile_snapshot: phone } : {}),
          },
        });
        await this.prisma.trip.updateMany({
          where: { booking_id: booking.booking_id, client_id: null },
          data: { client_id: clientId },
        });
        bookingsUpdated += 1;
        affectedClientIds.add(clientId);
      }

      const enquiries = await this.prisma.enquiry.findMany({
        where: { client_id: null },
        select: {
          enquiry_id: true,
          customer_mobile: true,
          booking_id: true,
          booking: { select: { booking_id: true, client_id: true, trips: { select: { client_id: true } } } },
        },
        take: 5000,
      });

      for (const enquiry of enquiries) {
        const phone = normalizeMobile(enquiry.customer_mobile);
        const clientId =
          enquiry.booking?.client_id ||
          enquiry.booking?.trips?.find((trip) => trip.client_id)?.client_id ||
          (phone ? map.get(phone) : null);
        if (!clientId) continue;

        await this.prisma.enquiry.update({
          where: { enquiry_id: enquiry.enquiry_id },
          data: { client_id: clientId },
        });
        if (enquiry.booking?.booking_id) {
          await this.prisma.booking.update({
            where: { booking_id: enquiry.booking.booking_id },
            data: { client_id: clientId },
          });
        }
        enquiriesUpdated += 1;
        affectedClientIds.add(clientId);
      }

      // Trips whose booking is linked but trip itself is not.
      const orphanTrips = await this.prisma.trip.findMany({
        where: { client_id: null, booking: { client_id: { not: null } } },
        select: { trip_id: true, booking: { select: { client_id: true } } },
        take: 5000,
      });
      for (const trip of orphanTrips) {
        if (!trip.booking?.client_id) continue;
        await this.prisma.trip.update({
          where: { trip_id: trip.trip_id },
          data: { client_id: trip.booking.client_id },
        });
        tripsUpdated += 1;
        affectedClientIds.add(trip.booking.client_id);
      }

      // Persist the source upgrade for clients whose links changed.
      for (const clientId of affectedClientIds) {
        await this._refreshClientSource(clientId).catch((err) => {
          logger.warn({ err: err.message, clientId }, 'client.source_refresh_failed');
        });
      }

      const result = {
        codesAssigned,
        bookingsUpdated,
        enquiriesUpdated,
        tripsUpdated,
        clientsProcessed: map.size,
        clientsTouched: affectedClientIds.size,
      };
      lastSyncAt = Date.now();
      lastSyncResult = result;
      return result;
    })();

    try {
      return await syncInFlight;
    } finally {
      syncInFlight = null;
    }
  }

  async _refreshClientSource(clientId) {
    const [client, bookings, trips, enquiryCount] = await Promise.all([
      this.prisma.client.findUnique({
        where: { client_id: clientId },
        select: { client_id: true, source: true },
      }),
      this.prisma.booking.findMany({
        where: { client_id: clientId },
        select: { booking_id: true, confirmation_source: true, user_id: true },
      }),
      this.prisma.trip.findMany({
        where: { client_id: clientId },
        select: { trip_id: true, source_type: true },
      }),
      this.prisma.enquiry.count({ where: { client_id: clientId } }),
    ]);
    if (!client) return;

    const source = effectiveSource(
      client.source,
      bookings,
      trips,
      enquiryCount > 0 ? [{ enquiry_id: 1 }] : []
    );
    if (source !== normalizeSource(client.source)) {
      await this.prisma.client.update({
        where: { client_id: clientId },
        data: { source },
      });
    }
  }

  async _getLatestCommissionRecord(bookingId) {
    const commissionRepo = new CommissionRecordRepository(this.prisma);
    return commissionRepo.findLatestByBookingId(bookingId);
  }

  async backfillClientLinks() {
    return this.syncUnlinkedRecords({ force: true });
  }

  // ──────────────────────────────────────────────────────────────────────
  // Bulk aggregation
  // ──────────────────────────────────────────────────────────────────────

  async _loadRecords(clientIds) {
    const ids = [...new Set(clientIds.map(Number).filter((id) => Number.isInteger(id) && id > 0))];
    if (!ids.length) return { clients: [], trips: [], bookings: [], enquiries: [], payments: [] };

    const clients = await this.prisma.client.findMany({
      where: { client_id: { in: ids }, deleted_at: null },
    });
    const phones = clients.map((client) => normalizeMobile(client.phone)).filter(Boolean);

    const [trips, bookings, enquiries, payments] = await Promise.all([
      this.prisma.trip.findMany({
        where: { client_id: { in: ids } },
        include: {
          booking: {
            include: {
              invoices: true,
              delivery: { select: { current_status: true, actual_delivery_time: true } },
            },
          },
          vehicle: { select: { vehicle_number: true, vehicle_type: true, vehicle_name: true } },
          driver: { select: { driver_name: true } },
          vehicleHire: {
            select: {
              hire_id: true,
              gross_hire: true,
              commission_amount: true,
              commission_rate: true,
              net_vendor_payable: true,
              status: true,
            },
          },
          invoices: true,
          financialTransactions: true,
        },
      }),
      this.prisma.booking.findMany({
        where: {
          OR: [
            { client_id: { in: ids } },
            { trips: { some: { client_id: { in: ids } } } },
          ],
        },
        include: {
          invoices: true,
          financialTransactions: true,
          delivery: { select: { current_status: true, actual_delivery_time: true } },
          trips: { select: { trip_id: true, client_id: true } },
        },
      }),
      this.prisma.enquiry.findMany({
        where: {
          OR: [
            { client_id: { in: ids } },
            ...(phones.length ? [{ customer_mobile: { in: phones } }] : []),
          ],
        },
        include: {
          booking: { select: { booking_id: true, booking_number: true } },
        },
        orderBy: { created_at: 'desc' },
      }),
      this.prisma.financialTransaction.findMany({
        where: {
          transaction_type: { in: ['CUSTOMER_PAYMENT', 'CLIENT_PAYMENT', 'REVERSAL'] },
          OR: [
            { client_id: { in: ids } },
            { booking: { client_id: { in: ids } } },
            { trip: { client_id: { in: ids } } },
          ],
        },
      }),
    ]);

    return { clients, trips, bookings, enquiries, payments };
  }

  _contextFor(client, records) {
    const clientId = client.client_id;
    const trips = records.trips.filter((trip) => trip.client_id === clientId);
    const bookings = records.bookings.filter(
      (booking) =>
        booking.client_id === clientId ||
        (booking.trips || []).some((trip) => trip.client_id === clientId)
    );
    const phone = normalizeMobile(client.phone);
    const enquiries = records.enquiries.filter(
      (enquiry) => enquiry.client_id === clientId || (phone && normalizeMobile(enquiry.customer_mobile) === phone)
    );
    const bookingIds = new Set(bookings.map((booking) => booking.booking_id));
    const tripIds = new Set(trips.map((trip) => trip.trip_id));
    const payments = records.payments.filter(
      (payment) =>
        payment.client_id === clientId ||
        (payment.booking_id != null && bookingIds.has(payment.booking_id)) ||
        (payment.trip_id != null && tripIds.has(payment.trip_id)) ||
        // A receipt linked to a booking through the trip (no client_id on the
        // transaction) still belongs to this client's Khata.
        (payment.trip_id != null && trips.some((trip) => trip.trip_id === payment.trip_id))
    );
    return { client, trips, bookings, enquiries, payments };
  }

  async _buildMetrics(client, records) {
    const ctx = this._contextFor(client, records);
    const today = startOfToday();
    const terms = normalizePaymentTerms(client.payment_terms);

    const bookingIds = new Set(ctx.bookings.map((booking) => booking.booking_id));
    const tripsByBooking = new Map();
    for (const trip of ctx.trips) {
      if (!trip.booking_id || !bookingIds.has(trip.booking_id)) continue;
      if (!tripsByBooking.has(trip.booking_id)) tripsByBooking.set(trip.booking_id, []);
      tripsByBooking.get(trip.booking_id).push(trip);
    }

    const orders = [];
    const postedPaymentIds = new Set();
    let billing = 0;
    let received = 0;
    let vendorCost = 0;
    let awaitingRaw = 0;
    let dueRaw = 0;
    let overdueRaw = 0;

    const pushOrder = async ({
      booking = null,
      trip = null,
      trips = [],
      bill,
      payments,
      delivered,
    }) => {
      // A receipt can be joined through both its booking and its trip. Count
      // each transaction once across the whole client.
      const unseenPayments = payments.filter(
        (tx) => tx?.transaction_id == null || !postedPaymentIds.has(Number(tx.transaction_id))
      );
      const orderPayments = collectCustomerPayments(unseenPayments);
      const orderReceived = sumMoney(orderPayments.map((tx) => tx.amount));
      const orderBill = moneyValue(bill);
      const orderVendor = vendorCostFor(trips);
      const outstanding = money.max(0, money.sub(orderBill, orderReceived));

      // Commission per Bihar Transport's 5% fixed brokerage policy.
      // Use persisted CommissionRecord if available, otherwise calculate 5% of bill.
      let orderCommission;
      const bookingId = booking?.booking_id || trip?.booking_id;
      if (bookingId) {
        const commissionRecord = await this._getLatestCommissionRecord(bookingId);
        if (commissionRecord && commissionRecord.commission_amount != null) {
          orderCommission = moneyValue(commissionRecord.commission_amount);
        } else {
          // No persisted record yet — calculate 5% on freight (bill) via policy.
          orderCommission = CommissionCalculator.computeCommission({
            base: orderBill,
            rate: commissionPolicy.DEFAULT_COMMISSION_PERCENTAGE,
            type: commissionPolicy.DEFAULT_COMMISSION_TYPE,
          });
        }
      } else {
        orderCommission = CommissionCalculator.computeCommission({
          base: orderBill,
          rate: commissionPolicy.DEFAULT_COMMISSION_PERCENTAGE,
          type: commissionPolicy.DEFAULT_COMMISSION_TYPE,
        });
      }

      const invoice = latestInvoiceFrom(booking, trips);
      const dueBase =
        invoice?.due_at ||
        invoice?.invoice_date ||
        trip?.trip_date ||
        booking?.confirmed_at ||
        booking?.created_at;
      const dueDate = addDays(dueBase, paymentTermDays(terms));
      const isOverdue = Boolean(delivered && dueDate && dueDate < today && outstanding > 0);

      if (!delivered) awaitingRaw = money.add(awaitingRaw, outstanding);
      else {
        dueRaw = money.add(dueRaw, outstanding);
        if (isOverdue) overdueRaw = money.add(overdueRaw, outstanding);
      }

      for (const tx of orderPayments) {
        if (tx.transaction_id != null) postedPaymentIds.add(Number(tx.transaction_id));
      }

      billing = money.add(billing, orderBill);
      received = money.add(received, orderReceived);
      vendorCost = money.add(vendorCost, orderVendor);

      const date =
        trip?.trip_date ||
        trip?.created_at ||
        booking?.confirmed_at ||
        booking?.created_at ||
        null;

      orders.push({
        kind: trip ? 'TRIP' : 'BOOKING',
        booking,
        trip,
        trips,
        date,
        bill: orderBill,
        received: orderReceived,
        outstanding,
        vendorCost: orderVendor,
        commissionEarned: orderCommission,
        delivered,
        dueDate,
        overdueAmount: isOverdue ? outstanding : 0,
        awaitingPodAmount: !delivered ? outstanding : 0,
        invoice,
        payments: orderPayments,
        lane: laneOf(trip || booking),
        bookingNumber: booking?.booking_number || null,
        tripNumber: trip?.trip_number || null,
        source: trip ? (tripIsOnline(trip) ? 'Online' : 'Offline') : (isOnlineBooking(booking) ? 'Online' : 'Offline'),
      });
    };

    for (const booking of ctx.bookings) {
      const trips = tripsByBooking.get(booking.booking_id) || [];
      const bill = bookingBillAmount(booking, trips);
      const delivered = trips.length
        ? trips.every((trip) => isDelivered(trip, booking))
        : isDelivered(null, booking);
      await pushOrder({
        booking,
        trip: trips[0] || null,
        trips,
        bill,
        payments: transactionsOf(booking, trips),
        delivered,
      });
    }

    const bookedTripIds = new Set(
      [...tripsByBooking.values()].flat().map((trip) => trip.trip_id)
    );
    for (const trip of ctx.trips) {
      if (bookedTripIds.has(trip.trip_id)) continue;
      const bill = tripBillAmount(trip, trip.booking);
      await pushOrder({
        booking: trip.booking || null,
        trip,
        trips: [trip],
        bill,
        payments: transactionsOf(trip.booking, [trip]),
        delivered: isDelivered(trip, trip.booking),
      });
    }

    // Client-level receipts not attached to a row still reduce the debt.
    const standalonePayments = collectCustomerPayments(
      ctx.payments.filter((tx) => {
        if (tx.transaction_id == null) return true;
        return !postedPaymentIds.has(Number(tx.transaction_id));
      })
    );
    const standaloneReceived = sumMoney(standalonePayments.map((tx) => tx.amount));
    if (standaloneReceived > 0) {
      received = money.add(received, standaloneReceived);
      let remaining = standaloneReceived;
      const dueReduction = money.min(dueRaw, remaining);
      dueRaw = money.sub(dueRaw, dueReduction);
      remaining = money.sub(remaining, dueReduction);
      if (remaining > 0) awaitingRaw = money.max(0, money.sub(awaitingRaw, remaining));
      overdueRaw = money.min(overdueRaw, dueRaw);
    }

    const totalOutstanding = money.max(0, money.sub(billing, received));
    let awaitingPodAmount = money.min(awaitingRaw, totalOutstanding);
    let overdueOrDueAmount = money.sub(totalOutstanding, awaitingPodAmount);
    let overdueAmount = money.min(overdueRaw, overdueOrDueAmount);
    if (overdueRaw > overdueOrDueAmount) overdueRaw = overdueOrDueAmount;
    overdueAmount = money.min(overdueRaw, overdueOrDueAmount);

    // Sum per-order commissions (each already at 5% policy rate)
    const commissionEarned = orders.reduce(
      (sum, order) => money.add(sum, order.commissionEarned || 0),
      0
    );
    const commissionMarginPct = moneyPct(commissionEarned, billing);
    const paymentStatus = paymentStatusFor({
      billing,
      received,
      outstanding: totalOutstanding,
      overdueAmount,
    });

    const allRecords = [...ctx.trips.map((trip) => ({ ...trip, booking: trip.booking })), ...ctx.bookings];
    const lastActivityAt = maxDate(
      ...ctx.trips.map((trip) => trip.created_at || trip.trip_date),
      ...ctx.bookings.map((booking) => booking.created_at || booking.confirmed_at),
      ...ctx.enquiries.map((enquiry) => enquiry.created_at)
    );
    const latestGoodsRecord = latestByDate(
      [...ctx.trips, ...ctx.bookings],
      (record) => record?.trip_date || record?.created_at
    );
    const latestGoods =
      ctx.bookings
        .slice()
        .sort((a, b) => (toDate(b.created_at)?.getTime() || 0) - (toDate(a.created_at)?.getTime() || 0))
        .find((booking) => booking.goods_description)?.goods_description ||
      latestGoodsRecord?.goods_description ||
      latestGoodsRecord?.notes ||
      '—';

    const onlineTripsCount =
      ctx.trips.filter(tripIsOnline).length +
      ctx.bookings.filter((booking) => !tripsByBooking.has(booking.booking_id) && isOnlineBooking(booking)).length;
    const offlineTripsCount =
      ctx.trips.filter((trip) => !tripIsOnline(trip)).length +
      ctx.bookings.filter((booking) => !tripsByBooking.has(booking.booking_id) && !isOnlineBooking(booking)).length;

    const activeTrips = ctx.trips.filter((trip) =>
      ACTIVE_TRIP_STATUSES.has(String(trip.status || '').toUpperCase())
    ).length;
    const active = activeTrips > 0 || (lastActivityAt && today.getTime() - lastActivityAt.getTime() <= 30 * 24 * 60 * 60 * 1000);
    const source = effectiveSource(client.source, ctx.bookings, ctx.trips, ctx.enquiries);
    const totalTrips = ctx.trips.length + ctx.bookings.filter((booking) => !tripsByBooking.has(booking.booking_id)).length;

    const pendingOrders = orders
      .filter((order) => order.outstanding > 0)
      .sort((a, b) => (toDate(b.date)?.getTime() || 0) - (toDate(a.date)?.getTime() || 0))
      .slice(0, 6)
      .map((order) => ({
        bookingNumber: order.bookingNumber,
        tripNumber: order.tripNumber,
        amount: order.outstanding,
        date: order.date,
        lane: order.lane,
      }));

    const row = {
      id: client.client_id,
      client_id: client.client_id,
      clientCode: client.client_code,
      client_code: client.client_code,
      name: client.company_name,
      company_name: client.company_name,
      contactPerson: client.contact_person,
      contact_person: client.contact_person,
      mobile: client.phone,
      phone: client.phone,
      email: client.email,
      city: client.city,
      state: client.state,
      gstin: client.gst_number,
      gst_number: client.gst_number,
      pan: client.pan_number,
      pan_number: client.pan_number,
      billingAddress: client.billing_address,
      billing_address: client.billing_address,
      notes: client.notes,
      source,
      creditLimit: moneyValue(client.credit_limit),
      credit_limit: moneyValue(client.credit_limit),
      paymentTerms: terms,
      payment_terms: terms,
      status: client.status,
      isActive: client.is_active,
      totalTrips,
      totalBookings: totalTrips,
      activeTrips,
      activeTripsCount: activeTrips,
      onlineTripsCount,
      onlineBookingsCount: onlineTripsCount,
      offlineTripsCount,
      manualBookingsCount: offlineTripsCount,
      enquiriesCount: ctx.enquiries.length,
      totalEnquiriesCount: ctx.enquiries.length,
      topRoute: topLane(ctx.trips.length ? ctx.trips : ctx.bookings),
      topLane: topLane(ctx.trips.length ? ctx.trips : ctx.bookings),
      lastGoods: latestGoods,
      billing,
      totalBilled: billing,
      received,
      totalReceived: received,
      outstanding: totalOutstanding,
      outstandingAmount: totalOutstanding,
      awaitingPodAmount,
      overdueAmount,
      dueAmount: overdueOrDueAmount,
      vendorCost,
      totalTruckHireCost: vendorCost,
      commissionEarned,
      commissionMarginPct,
      commissionPercent: commissionMarginPct,
      avgCommissionMarginPct: commissionMarginPct,
      paymentStatus,
      active,
      isActiveAccount: Boolean(active),
      lastActivityAt,
      pendingOrders,
      createdAt: client.created_at,
      updatedAt: client.updated_at,
    };

    return {
      row,
      ctx,
      orders,
      standalonePayments,
      metrics: {
        billing,
        received,
        outstanding: totalOutstanding,
        awaitingPodAmount,
        overdueOrDueAmount,
        overdueAmount,
        vendorCost,
        commissionEarned,
        commissionMarginPct,
      },
    };
  }

  async _aggregate(clients) {
    const ids = clients.map((client) => client.client_id);
    const records = await this._loadRecords(ids);
    const analyses = [];
    for (const client of clients) {
      const analysis = await this._buildMetrics(client, records);
      analyses.push(analysis);
    }
    return analyses;
  }

  // ──────────────────────────────────────────────────────────────────────
  // List + KPIs
  // ──────────────────────────────────────────────────────────────────────

  async getClientListWithKPIs(filters = {}) {
    try {
      await this.syncUnlinkedRecords();
    } catch (err) {
      logger.warn({ err: err.message }, 'client.sync_unlinked_failed');
    }

    const clients = await this.repo.findAllForAggregation(filters);
    let analyses = await this._aggregate(clients);
    let rows = analyses.map((analysis) => analysis.row);

    const sourceFilter = String(filters.source || '').toUpperCase();
    if (sourceFilter && sourceFilter !== 'ALL') {
      const canonical = normalizeSource(sourceFilter);
      rows = rows.filter((row) => row.source === canonical);
      analyses = analyses.filter((analysis) => analysis.row.source === canonical);
    }

    // Card filter: all | active | outstanding | commission
    const cardFilter = String(filters.cardFilter || filters.filter || '').toLowerCase();
    if (cardFilter === 'active') {
      analyses = analyses.filter((analysis) => analysis.row.active);
    } else if (cardFilter === 'outstanding') {
      analyses = analyses.filter((analysis) => analysis.row.outstanding > 0);
    } else if (cardFilter === 'commission') {
      analyses = analyses.filter((analysis) => analysis.row.commissionEarned > 0);
    }

    const dueFilter = String(filters.dueFilter || filters.paymentFilter || '').toLowerCase();
    if (dueFilter === 'due' || dueFilter === 'outstanding') {
      analyses = analyses.filter((analysis) => analysis.row.outstanding > 0);
    } else if (dueFilter === 'overdue') {
      analyses = analyses.filter((analysis) => analysis.row.overdueAmount > 0);
    } else if (dueFilter === 'settled' || dueFilter === 'paid') {
      analyses = analyses.filter((analysis) => analysis.row.billing > 0 && analysis.row.outstanding <= 0);
    }

    // Sort by: recent | outstanding | commission | billing | trips
    const sortBy = String(filters.sortBy || filters.sort_by || 'created_at');
    const sortOrder = String(filters.sort_order || 'desc').toLowerCase() === 'asc' ? 1 : -1;
    const sortMap = {
      created_at: (row) => toDate(row.createdAt)?.getTime() || 0,
      recent: (row) => toDate(row.createdAt)?.getTime() || 0,
      name: (row) => String(row.name || '').toLowerCase(),
      billing: (row) => row.billing,
      totalBilled: (row) => row.billing,
      received: (row) => row.received,
      outstanding: (row) => row.outstanding,
      outstandingAmount: (row) => row.outstanding,
      commissionEarned: (row) => row.commissionEarned,
      commission: (row) => row.commissionEarned,
      totalTrips: (row) => row.totalTrips,
      activeTrips: (row) => row.activeTrips,
      trips: (row) => row.totalTrips,
    };
    const sortFn = sortMap[sortBy] || sortMap.created_at;
    analyses.sort((a, b) => {
      const av = sortFn(a.row);
      const bv = sortFn(b.row);
      if (typeof av === 'string' || typeof bv === 'string') {
        return String(av).localeCompare(String(bv)) * sortOrder;
      }
      return (av - bv) * sortOrder;
    });

    const total = analyses.length;
    const page = Math.max(1, parseInt(filters.page, 10) || 1);
    const limit = Math.min(Math.max(1, parseInt(filters.limit, 10) || 20), 1000);
    const pages = Math.ceil(total / limit) || 0;
    const start = (page - 1) * limit;
    const paged = analyses.slice(start, start + limit);

    const allRows = rows;
    const totalBilled = sumMoney(allRows.map((row) => row.billing));
    const totalReceived = sumMoney(allRows.map((row) => row.received));
    const totalOutstanding = sumMoney(allRows.map((row) => row.outstanding));
    const awaitingPodAmount = sumMoney(allRows.map((row) => row.awaitingPodAmount));
    const overdueOrDueAmount = sumMoney(allRows.map((row) => row.dueAmount));
    const overdueAmount = sumMoney(allRows.map((row) => row.overdueAmount));
    const totalCommissionEarned = sumMoney(allRows.map((row) => row.commissionEarned));
    const commissionMarginPct = moneyPct(totalCommissionEarned, totalBilled);

    const kpis = {
      totalClients: allRows.length,
      onlineClientsCount: allRows.filter((row) => row.source === 'ONLINE_PORTAL').length,
      offlineClientsCount: allRows.filter((row) => row.source === 'OFFLINE_MANUAL').length,
      omnichannelClientsCount: allRows.filter((row) => row.source === 'OMNICHANNEL').length,
      enquiryClientsCount: allRows.filter((row) => row.source === 'ENQUIRY').length,
      activeClients: allRows.filter((row) => row.active).length,
      totalBilled,
      totalReceived,
      totalOutstanding,
      awaitingPodAmount,
      overdueOrDueAmount,
      overdueAmount,
      totalCommissionEarned,
      avgCommissionMarginPct: commissionMarginPct,

      // Compatibility aliases used by older dashboards/tests.
      onlineClients: allRows.filter((row) => row.source === 'ONLINE_PORTAL').length,
      offlineClients: allRows.filter((row) => row.source === 'OFFLINE_MANUAL').length,
      hybridClients: allRows.filter((row) => row.source === 'OMNICHANNEL').length,
      totalReceivable: totalOutstanding,
      overdueOutstanding: overdueAmount,
      avgCommissionPercent: commissionMarginPct,
    };

    return {
      clients: paged.map((analysis) => analysis.row),
      pagination: { page, limit, total, pages, hasMore: page < pages },
      kpis,
    };
  }

  async getClientSummary(clientId) {
    const client = await this.repo.findById(clientId);
    if (!client) throw new NotFoundError('Client not found');
    const [analysis] = await this._aggregate([client]);
    return analysis?.row || null;
  }

  // ──────────────────────────────────────────────────────────────────────
  // 360° history
  // ──────────────────────────────────────────────────────────────────────

  _ledgerFor(analysis) {
    const debits = [];
    const credits = [];

    for (const order of analysis.orders) {
      if (order.bill <= 0) continue;
      debits.push({
        id: `debit-${order.kind}-${order.booking?.booking_id || order.trip?.trip_id || Math.random()}`,
        date: order.date || order.booking?.created_at || null,
        particulars: `Freight · ${order.bookingNumber || order.tripNumber || 'Order'}`,
        reference: order.bookingNumber || order.tripNumber || null,
        tripNumber: order.tripNumber,
        bookingNumber: order.bookingNumber,
        type: 'DEBIT',
        debit: order.bill,
        credit: 0,
      });
    }

    for (const order of analysis.orders) {
      for (const payment of order.payments || []) {
        credits.push({
          id: `credit-${payment.transaction_id ?? `${order.bookingNumber}-${payment.amount}`}`,
          date: payment.transaction_date || payment.created_at || order.date,
          particulars: `Receipt · ${payment.payment_method || payment.purpose || 'Payment'}`,
          reference: payment.voucher_number || payment.reference_number || null,
          bookingNumber: order.bookingNumber,
          tripNumber: order.tripNumber,
          type: 'CREDIT',
          debit: 0,
          credit: moneyValue(payment.amount),
        });
      }
    }

    for (const payment of analysis.standalonePayments) {
      credits.push({
        id: `credit-standalone-${payment.transaction_id}`,
        date: payment.transaction_date || payment.created_at,
        particulars: `Receipt · ${payment.payment_method || payment.purpose || 'Payment'}`,
        reference: payment.voucher_number || payment.reference_number || null,
        type: 'CREDIT',
        debit: 0,
        credit: moneyValue(payment.amount),
      });
    }

    const entries = [...debits, ...credits].sort((a, b) => {
      const da = toDate(a.date)?.getTime() || 0;
      const db = toDate(b.date)?.getTime() || 0;
      if (da !== db) return da - db;
      return (a.type === 'DEBIT' ? -1 : 1);
    });

    let running = 0;
    const ledger = entries.map((entry) => {
      running = money.add(running, money.sub(entry.debit, entry.credit));
      return { ...entry, balance: running };
    });

    return {
      totals: {
        billed: analysis.metrics.billing,
        received: analysis.metrics.received,
        outstanding: analysis.metrics.outstanding,
        debitCount: debits.length,
        creditCount: credits.length,
      },
      ledger,
      entries: ledger,
      payments: credits,
    };
  }

  _historyRows(analysis) {
    return analysis.orders
      .map((order) => {
        const trip = order.trip;
        const booking = order.booking;
        const delivered = order.delivered;
        const podStatus = delivered
          ? 'POD Collected'
          : booking?.delivery?.current_status || trip?.status || 'Awaiting POD';
        const hasVehicleHire = trip?.vehicleHire || (order.trips && order.trips.some(t => t.vehicleHire));
        const commissionStatus = hasVehicleHire ? 'Confirmed' : 'Policy 5% (Pending Vehicle)';
        return {
          id: [booking?.booking_id, trip?.trip_id].filter(Boolean).join('-'),
          kind: order.kind,
          booking_id: booking?.booking_id || null,
          booking_number: booking?.booking_number || null,
          trip_id: trip?.trip_id || null,
          trip_number: trip?.trip_number || null,
          date: order.date || booking?.created_at || null,
          created_at: booking?.created_at || order.date || null,
          pickup_city: trip?.pickup_city || booking?.pickup_city || null,
          drop_city: trip?.drop_city || booking?.drop_city || null,
          pickup_location: trip?.pickup_location || booking?.pickup_location || null,
          drop_location: trip?.drop_location || booking?.drop_location || null,
          route: order.lane,
          goods: booking?.goods_description || trip?.notes || null,
          goods_description: booking?.goods_description || trip?.notes || null,
          vehicle_number: trip?.vehicle?.vehicle_number || booking?.truck_number_snapshot || null,
          vehicle_type: trip?.vehicle?.vehicle_type || booking?.vehicle_type_required || null,
          driver_name: trip?.driver?.driver_name || booking?.driver_name_snapshot || null,
          status: trip?.status || booking?.status || null,
          booking_status: booking?.status || null,
          pod_status: podStatus,
          freight: order.bill,
          clientFreight: order.bill,
          truck_hire_cost: order.vendorCost,
          truckHireCost: order.vendorCost,
          commission: order.commissionEarned,
          commissionRatePct: commissionPolicy.DEFAULT_COMMISSION_PERCENTAGE,
          commissionStatus,
          net_commission: order.commissionEarned,
          received: order.received,
          outstanding: order.outstanding,
          awaitingPodAmount: order.awaitingPodAmount,
          overdueAmount: order.overdueAmount,
          paymentStatus: paymentStatusFor({
            billing: order.bill,
            received: order.received,
            outstanding: order.outstanding,
            overdueAmount: order.overdueAmount,
          }),
          invoice_number: order.invoice?.invoice_number || null,
          invoice_status: order.invoice?.payment_status || order.invoice?.status || null,
          source: order.source,
          confirmation_source: booking?.confirmation_source || (trip ? trip.source_type : null),
          quote_status: booking?.quote_status || null,
        };
      })
      .sort((a, b) => (toDate(b.date)?.getTime() || 0) - (toDate(a.date)?.getTime() || 0));
  }

  async getClientHistory(clientId) {
    const client = await this.prisma.client.findFirst({
      where: { client_id: clientId, deleted_at: null },
    });
    if (!client) throw new NotFoundError('Client not found');

    const [analysis] = await this._aggregate([client]);
    if (!analysis) throw new NotFoundError('Client not found');

    const row = analysis.row;
    const ledger = this._ledgerFor(analysis);
    const creditLimit = row.creditLimit;
    const creditUtilizationPct = creditLimit > 0
      ? Math.round((money.toPaise(row.outstanding) / money.toPaise(creditLimit)) * 1000) / 10
      : 0;

    const enquiries = analysis.ctx.enquiries.map((enquiry) => ({
      enquiry_id: enquiry.enquiry_id,
      enquiry_number: enquiry.enquiry_number,
      customer_name: enquiry.customer_name,
      customer_mobile: enquiry.customer_mobile,
      status: enquiry.status,
      price_status: enquiry.price_status,
      final_quoted_price: moneyValue(enquiry.final_quoted_price),
      estimated_price_min: moneyValue(enquiry.estimated_price_min),
      estimated_price_max: moneyValue(enquiry.estimated_price_max),
      pickup_location: enquiry.pickup_location,
      drop_location: enquiry.drop_location,
      material: enquiry.material,
      requested_vehicle_name: enquiry.requested_vehicle_name,
      created_at: enquiry.created_at,
      quoted_at: enquiry.quoted_at,
      accepted_at: enquiry.accepted_at,
      confirmed_at: enquiry.confirmed_at,
      booking_id: enquiry.booking_id,
      booking_number: enquiry.booking?.booking_number || null,
      converted: Boolean(enquiry.booking_id),
    }));

    return {
      profile: {
        id: client.client_id,
        client_id: client.client_id,
        client_code: client.client_code,
        clientCode: client.client_code,
        company_name: client.company_name,
        name: client.company_name,
        contact_person: client.contact_person,
        contactPerson: client.contact_person,
        phone: client.phone,
        mobile: client.phone,
        email: client.email,
        address: client.address,
        city: client.city,
        state: client.state,
        gst_number: client.gst_number,
        gstin: client.gst_number,
        pan_number: client.pan_number,
        pan: client.pan_number,
        source: row.source,
        credit_limit: creditLimit,
        creditLimit,
        payment_terms: row.paymentTerms,
        paymentTerms: row.paymentTerms,
        billing_address: client.billing_address,
        billingAddress: client.billing_address,
        notes: client.notes,
        status: client.status,
        is_active: client.is_active,
        created_at: client.created_at,
        totalTrips: row.totalTrips,
        activeTrips: row.activeTrips,
        enquiriesCount: row.enquiriesCount,
      },
      summary: {
        totalBilled: row.billing,
        totalReceived: row.received,
        outstandingAmount: row.outstanding,
        awaitingPodAmount: row.awaitingPodAmount,
        overdueAmount: row.overdueAmount,
        commissionEarned: row.commissionEarned,
        commissionMarginPct: row.commissionMarginPct,
        creditLimit,
        creditUtilizationPct,
        paymentStatus: row.paymentStatus,
        activeTrips: row.activeTrips,
        totalTrips: row.totalTrips,
      },
      bookingsAndTrips: this._historyRows(analysis),
      enquiries,
      ledger: {
        ...ledger,
        party: {
          party_type: 'CLIENT',
          client_id: client.client_id,
          name: client.company_name,
          contact_person: client.contact_person,
          mobile: client.phone,
          email: client.email,
          address: [client.address, client.city, client.state].filter(Boolean).join(', ') || null,
          gst_number: client.gst_number,
        },
      },
    };
  }

  // ──────────────────────────────────────────────────────────────────────
  // CRUD
  // ──────────────────────────────────────────────────────────────────────

  _mapInput(data = {}) {
    return {
      company_name: clean(data.company_name ?? data.name, 180),
      contact_person: clean(data.contact_person ?? data.contactPerson, 180),
      phone: clean(data.phone ?? data.mobile, 20),
      email: clean(data.email, 180),
      address: clean(data.address, 400),
      city: clean(data.city, 120),
      state: clean(data.state, 120) || 'Bihar',
      gst_number: this._validateGstin(data.gst_number ?? data.gstin),
      pan_number: this._validatePan(data.pan_number ?? data.pan),
      bank_account: clean(data.bank_account, 40),
      bank_ifsc: clean(data.bank_ifsc, 20),
      bank_name: clean(data.bank_name, 120),
      upi_id: clean(data.upi_id, 120),
      status: ['active', 'inactive', 'suspended'].includes(data.status) ? data.status : 'active',
      notes: clean(data.notes, 1000),
      source: normalizeSource(data.source),
      credit_limit: data.credit_limit !== undefined || data.creditLimit !== undefined
        ? Math.max(0, num(data.credit_limit ?? data.creditLimit))
        : 0,
      payment_terms: this._paymentTerms(data.payment_terms ?? data.paymentTerms, 'TO_PAY_POD'),
      billing_address: clean(data.billing_address ?? data.billingAddress, 400),
    };
  }

  async createClient(data) {
    const input = this._mapInput(data);
    if (!input.company_name) throw new ValidationError('Client name is required');

    const normalizedPhone = normalizeMobile(input.phone);
    if (!normalizedPhone) throw new ValidationError('Valid 10-digit Indian mobile number required');

    const existingByCompany = await this.repo.findByCompanyName(input.company_name);
    if (existingByCompany) {
      const err = new Error('A client with this company name already exists');
      err.code = 'CLIENT_ALREADY_EXISTS';
      err.data = {
        client_id: existingByCompany.client_id,
        client_code: existingByCompany.client_code,
        company_name: existingByCompany.company_name,
      };
      throw err;
    }

    const existingByPhone = await this.repo.findByPhone(normalizedPhone);
    if (existingByPhone) {
      const err = new Error('A client with this phone number already exists');
      err.code = 'CLIENT_ALREADY_EXISTS';
      err.data = {
        client_id: existingByPhone.client_id,
        client_code: existingByPhone.client_code,
        company_name: existingByPhone.company_name,
      };
      throw err;
    }

    if (input.email) {
      const matches = await this.repo.searchForLookup(input.email);
      const duplicate = matches.find(
        (client) => String(client.email || '').toLowerCase() === input.email.toLowerCase()
      );
      if (duplicate) {
        const err = new Error('A client with this email already exists');
        err.code = 'CLIENT_ALREADY_EXISTS';
        err.data = {
          client_id: duplicate.client_id,
          client_code: duplicate.client_code,
          company_name: duplicate.company_name,
        };
        throw err;
      }
    }

    const created = await this.repo.create({
      ...input,
      phone: normalizedPhone,
      is_active: true,
    });
    return created;
  }

  async updateClient(clientId, data) {
    const existing = await this.repo.findById(clientId);
    if (!existing) throw new NotFoundError('Client not found');

    // Only map fields supplied by the caller. Never re-validate existing
    // legacy values (older clients may carry placeholder GST/PAN strings).
    const updateData = {};
    const source = data;

    if (source.name !== undefined || source.company_name !== undefined) {
      const companyName = clean(source.company_name ?? source.name, 180);
      if (!companyName) throw new ValidationError('Client name cannot be empty');
      await this._assertUniqueCompany(companyName, clientId);
      updateData.company_name = companyName;
    }
    if (source.contactPerson !== undefined || source.contact_person !== undefined) {
      updateData.contact_person = clean(source.contactPerson ?? source.contact_person, 180);
    }
    if (source.mobile !== undefined || source.phone !== undefined) {
      const phone = normalizeMobile(source.mobile ?? source.phone);
      if (!phone) throw new ValidationError('Valid 10-digit Indian mobile number required');
      const duplicate = await this.repo.findByPhone(phone);
      if (duplicate && duplicate.client_id !== clientId) {
        const err = new Error('A client with this phone number already exists');
        err.code = 'CLIENT_ALREADY_EXISTS';
        err.data = { client_id: duplicate.client_id, client_code: duplicate.client_code, company_name: duplicate.company_name };
        throw err;
      }
      updateData.phone = phone;
    }
    if (source.email !== undefined) {
      const email = clean(source.email, 180);
      if (email) {
        const matches = await this.repo.searchForLookup(email);
        const duplicate = matches.find(
          (client) =>
            client.client_id !== clientId &&
            String(client.email || '').toLowerCase() === email.toLowerCase()
        );
        if (duplicate) {
          const err = new Error('A client with this email already exists');
          err.code = 'CLIENT_ALREADY_EXISTS';
          err.data = { client_id: duplicate.client_id, client_code: duplicate.client_code, company_name: duplicate.company_name };
          throw err;
        }
      }
      updateData.email = email;
    }

    const fieldMap = [
      ['address', 'address'],
      ['city', 'city'],
      ['state', 'state'],
      ['gst_number', 'gst_number'],
      ['gstin', 'gst_number'],
      ['pan_number', 'pan_number'],
      ['pan', 'pan_number'],
      ['bank_account', 'bank_account'],
      ['bank_ifsc', 'bank_ifsc'],
      ['bank_name', 'bank_name'],
      ['upi_id', 'upi_id'],
      ['notes', 'notes'],
      ['billing_address', 'billing_address'],
      ['billingAddress', 'billing_address'],
      ['status', 'status'],
      ['source', 'source'],
      ['payment_terms', 'payment_terms'],
      ['paymentTerms', 'payment_terms'],
      ['credit_limit', 'credit_limit'],
      ['creditLimit', 'credit_limit'],
    ];
    const seen = new Set();
    for (const [incomingKey, column] of fieldMap) {
      if (source[incomingKey] === undefined || seen.has(column)) continue;
      seen.add(column);
      if (column === 'gst_number') updateData[column] = this._validateGstin(source[incomingKey]);
      else if (column === 'pan_number') updateData[column] = this._validatePan(source[incomingKey]);
      else if (column === 'payment_terms') updateData[column] = this._paymentTerms(source[incomingKey], existing.payment_terms || 'TO_PAY_POD');
      else if (column === 'credit_limit') updateData[column] = Math.max(0, num(source[incomingKey]));
      else if (column === 'source') updateData[column] = normalizeSource(source[incomingKey]);
      else if (column === 'status') {
        if (!['active', 'inactive', 'suspended'].includes(source[incomingKey])) {
          throw new ValidationError('Status must be active, inactive or suspended');
        }
        updateData[column] = source[incomingKey];
        updateData.is_active = source[incomingKey] === 'active';
      } else updateData[column] = clean(source[incomingKey], column === 'notes' ? 1000 : 400);
    }

    return this.repo.update(clientId, updateData);
  }

  async _assertUniqueCompany(companyName, clientId) {
    const duplicate = await this.repo.findByCompanyName(companyName);
    if (duplicate && duplicate.client_id !== clientId) {
      const err = new Error('A client with this company name already exists');
      err.code = 'CLIENT_ALREADY_EXISTS';
      err.data = { client_id: duplicate.client_id, client_code: duplicate.client_code, company_name: duplicate.company_name };
      throw err;
    }
  }

  async deactivateClient(clientId) {
    const existing = await this.repo.findById(clientId);
    if (!existing) throw new NotFoundError('Client not found');
    return this.repo.deactivate(clientId);
  }

  async reactivateClient(clientId) {
    const existing = await this.repo.findById(clientId);
    if (!existing) throw new NotFoundError('Client not found');
    return this.repo.reactivate(clientId);
  }

  async getClientProfile(clientId) {
    const client = await this.prisma.client.findFirst({
      where: { client_id: clientId, deleted_at: null },
    });
    if (!client) throw new NotFoundError('Client not found');
    const [analysis] = await this._aggregate([client]);
    return analysis?.row || null;
  }

  async searchForLookup(search = '') {
    return this.repo.searchForLookup(search);
  }

  async countActiveClients() {
    return this.repo.countActive();
  }

  async listClients(filters = {}) {
    return this.repo.findAll(filters);
  }

  async getOutstandingSummary() {
    const allClients = await this.repo.findAllForAggregation({});
    const analyses = await this._aggregate(allClients);

    const items = [];
    let totalOutstanding = 0;
    let podPendingAmount = 0;
    let overdueAmount = 0;

    for (const analysis of analyses) {
      const row = analysis.row;
      const ctx = analysis.ctx;

      if (row.outstanding <= 0) continue;

      for (const order of analysis.orders) {
        if (order.outstanding <= 0) continue;

        const invoice = order.invoice;
        const dueCategory = !order.delivered
          ? 'POD_PENDING'
          : order.overdueAmount > 0
            ? 'OVERDUE'
            : 'DUE';

        const amount = order.outstanding;
        totalOutstanding = money.add(totalOutstanding, amount);
        if (!order.delivered) podPendingAmount = money.add(podPendingAmount, amount);
        if (order.overdueAmount > 0) overdueAmount = money.add(overdueAmount, order.overdueAmount);

        items.push({
          bookingId: order.booking?.booking_id || order.trip?.booking_id || null,
          orderNumber: order.bookingNumber || order.tripNumber || '—',
          clientId: row.client_id,
          clientName: row.name || row.company_name,
          mobile: row.mobile || row.phone,
          route: order.lane,
          tripDate: order.date,
          podStatus: order.pod_status || order.status || 'Awaiting POD',
          billedAmount: order.bill,
          receivedAmount: order.received,
          outstandingAmount: amount,
          dueCategory,
        });
      }
    }

    items.sort((a, b) => num(b.outstandingAmount) - num(a.outstandingAmount));

    return {
      totalOutstanding,
      podPendingAmount,
      overdueAmount,
      count: items.length,
      items,
    };
  }

  async getCommissionSummary() {
    const allClients = await this.repo.findAllForAggregation({});
    const analyses = await this._aggregate(allClients);

    const items = [];
    let totalBilled = 0;
    let totalHireCost = 0;
    let totalCommissionEarned = 0;

    for (const analysis of analyses) {
      const row = analysis.row;

      if (row.commissionEarned <= 0 && row.vendorCost <= 0) continue;

      for (const order of analysis.orders) {
        const billed = order.bill;
        const hireCost = order.vendorCost;
        // Use the per-order commission already calculated at 5% policy rate
        const commission = order.commissionEarned;
        const marginPct = billed > 0 ? moneyPct(commission, billed) : 0;

        totalBilled = money.add(totalBilled, billed);
        totalHireCost = money.add(totalHireCost, hireCost);
        totalCommissionEarned = money.add(totalCommissionEarned, commission);

        // Determine commission status: if there's a VehicleHire, it's "Confirmed", else "Policy 5% (Pending Vehicle)"
        const hasVehicleHire = order.trip?.vehicleHire || (order.trips && order.trips.some(t => t.vehicleHire));
        const commissionStatus = hasVehicleHire ? 'Confirmed' : 'Policy 5% (Pending Vehicle)';

        items.push({
          bookingId: order.booking?.booking_id || order.trip?.booking_id || null,
          orderNumber: order.bookingNumber || order.tripNumber || '—',
          clientId: row.client_id,
          clientName: row.name || row.company_name,
          mobile: row.mobile || row.phone,
          route: order.lane,
          tripDate: order.date,
          freightBilled: billed,
          truckHireCost: hireCost,
          commissionEarned: commission,
          commissionRatePct: commissionPolicy.DEFAULT_COMMISSION_PERCENTAGE,
          commissionStatus,
          marginPct,
        });
      }
    }

    items.sort((a, b) => num(b.commissionEarned) - num(a.commissionEarned));
    const avgMarginPct = totalBilled > 0 ? moneyPct(totalCommissionEarned, totalBilled) : 0;

    return {
      totalBilled,
      totalHireCost,
      totalCommissionEarned,
      avgMarginPct,
      count: items.length,
      items,
    };
  }
}

module.exports = ClientService;
module.exports._private = {
  moneyValue,
  sumMoney,
  moneyPct,
  effectiveSource,
  latestInvoice,
  invoiceAmount,
  bookingBillAmount,
  tripBillAmount,
  vendorCostFor,
  collectCustomerPayments,
  paymentStatusFor,
  isDelivered,
  paymentTermDays,
  normalizeSource,
  normalizePaymentTerms,
  normalizeMobile,
  laneOf,
};
