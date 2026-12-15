/**
 * CustomerBillingService.js
 * ============================================================================
 * THE CUSTOMER FINAL BILLING WORKSPACE — Bill of Supply (Exempt) / Tax Invoice.
 *
 * WHAT THIS SERVICE IS
 *   One read model and one writer for the customer-facing final bill raised
 *   from a trip. It lives beside `TripInvoiceService` rather than inventing a
 *   second billing path:
 *
 *     · `getWorkspace()`   reads the LIVE commercial record (trip, booking,
 *                          confirmed quotation snapshot, vehicle(s), LR/GR,
 *                          additional charges, existing bills). Nothing is
 *                          written by a read.
 *     · `generateInvoice()` is the ONLY writer of a Bill of Supply. It reuses
 *                          the invoice that already exists for the trip or its
 *                          booking and rewrites it in one transaction. It never
 *                          creates a FinancialTransaction — a bill is a
 *                          document, not money.
 *     · `sendInvoice()`     records the delivery attempt and flips the
 *                          document to SENT only after a channel accepted it.
 *
 * WHY IT DOES NOT REUSE THE LEGACY BILL PDF PATH
 *   `BillOfSupplyPdf.js` and `ConsolidatedInvoiceService.js` read columns the
 *   schema no longer has (`booking.additional_charges`, `booking.trip`,
 *   `invoice.bill_number`, `invoice.advance_paid`). Rendering those files
 *   crashes. This service reads only columns that exist, and the PDF renderer
 *   (`CustomerBillingPdf.js`) prints the saved row rather than recalculating
 *   the bill.
 *
 * NO DOUBLE BILLING
 *   A trip can appear on ONE invoice line item in the whole database (partial
 *   unique index `uniq_invoice_line_item_trip`). Generation re-validates that
 *   invariant before writing so a helpful error — not a raw P2002 — reaches the
 *   operator.
 */

'use strict';

const { prisma: defaultPrisma } = require('../config/prisma');
const money = require('./finance/money');
const { amountInWords } = require('../utils/amountInWords');
const DocumentNumberService = require('./DocumentNumberService');
const { ValidationError, NotFoundError, ConflictError } = require('../utils/AppError');

/* -------------------------------------------------------------------------- */
/* Public vocabulary                                                          */
/* -------------------------------------------------------------------------- */

const BILL_FORMATS = Object.freeze(['SINGLE_VEHICLE', 'MULTI_VEHICLE']);
const SUPPLY_TYPES = Object.freeze(['EXEMPT_SUPPLY', 'RCM', 'TAXABLE']);

/**
 * The eight disclosures printed in the additional-charges grid. The keys are
 * the persisted JSON contract between the browser, this service and the PDF.
 */
const ADDITIONAL_CHARGE_FIELDS = Object.freeze([
  { key: 'loadingCharges', label: 'Loading Charges' },
  { key: 'unloadingCharges', label: 'Unloading Charges' },
  { key: 'packingCharges', label: 'Packing Charges' },
  { key: 'detentionCharges', label: 'Detention Charges' },
  { key: 'labourCharges', label: 'Labour Charges' },
  { key: 'tollCharges', label: 'Toll Charges' },
  { key: 'parkingCharges', label: 'Parking Charges' },
  { key: 'otherCharges', label: 'Other Charges' },
]);

const DEFAULT_TERMS = Object.freeze([
  '1. Payment is due within 7 days from the invoice date.',
  '2. Interest @ 18% p.a. will be charged on overdue amounts.',
  '3. All disputes are subject to Begusarai jurisdiction only.',
  '4. Goods carried at owner\u2019s risk. Bihar Transport is a transport contractor and commission agent.',
]);

/** Empty charge grid — a real zero for every printed field. */
function emptyAdditionalCharges() {
  return Object.fromEntries(ADDITIONAL_CHARGE_FIELDS.map(({ key }) => [key, 0]));
}

/* -------------------------------------------------------------------------- */
/* Small numeric helpers                                                      */
/* -------------------------------------------------------------------------- */

function round2(value) {
  return money.fromPaise(money.toPaise(value));
}

function readAmount(value, label, { required = false } = {}) {
  if (value === null || value === undefined || value === '') {
    if (required) throw new ValidationError(`${label} is required`);
    return 0;
  }
  let paise;
  try {
    paise = money.toPaiseStrict(value);
  } catch {
    throw new ValidationError(`${label} must be a valid amount`);
  }
  if (paise < 0) throw new ValidationError(`${label} cannot be negative`);
  return money.fromPaise(paise);
}

function readPercent(value, label) {
  if (value === null || value === undefined || value === '') return 0;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 100) {
    throw new ValidationError(`${label} must be between 0 and 100`);
  }
  return Math.round(n * 100) / 100;
}

function parseDate(value, label, { required = false } = {}) {
  if (value === null || value === undefined || value === '') {
    if (required) throw new ValidationError(`${label} is required`);
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new ValidationError(`${label} is not a valid date`);
  return date;
}

function clean(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function addDays(date, days) {
  const d = new Date(date.getTime());
  d.setDate(d.getDate() + days);
  return d;
}

/* -------------------------------------------------------------------------- */
/* Commercial record readers                                                  */
/* -------------------------------------------------------------------------- */

function quotationSnapshotFor(trip) {
  const snapshot = trip?.booking?.booking_quotation_snapshots;
  if (!snapshot) return null;
  return snapshot;
}

function quotationChargesFor(trip) {
  const snapshot = quotationSnapshotFor(trip);
  const quotation = snapshot?.quotations;
  const charges = quotation?.quotation_charges;
  return Array.isArray(charges) ? charges : [];
}

/**
 * Map a real quotation charge onto one of the eight printed categories.
 * An unrecognised real charge is NOT dropped — it lands in "Other Charges" so
 * the printed grid still reconciles with the confirmed quotation total.
 */
function classifyCharge(name) {
  const value = clean(name).toLowerCase();
  if (/load/.test(value) && !/unload/.test(value)) return 'loadingCharges';
  if (/unload/.test(value)) return 'unloadingCharges';
  if (/pack/.test(value)) return 'packingCharges';
  if (/detention|waiting|halting|hold/.test(value)) return 'detentionCharges';
  if (/labour|labor|hamali|loading\s*labour/.test(value)) return 'labourCharges';
  if (/toll|fastag/.test(value)) return 'tollCharges';
  if (/park/.test(value)) return 'parkingCharges';
  return 'otherCharges';
}

function aggregateAdditionalCharges(trips) {
  const totals = emptyAdditionalCharges();
  for (const trip of trips) {
    for (const charge of quotationChargesFor(trip)) {
      const key = classifyCharge(charge.charges_name);
      const amount = readAmount(charge.total ?? 0, 'Quotation charge');
      totals[key] = round2(money.add(totals[key], amount));
    }
  }
  return totals;
}

function deriveSupplyType(trip) {
  const snapshot = quotationSnapshotFor(trip);
  if (!snapshot) return 'EXEMPT_SUPPLY';
  const gstType = clean(snapshot.gst_type).toUpperCase();
  const percent = Number(snapshot.gst_percentage || 0);
  if (gstType === 'RCM' || gstType === 'REVERSE_CHARGE') return 'RCM';
  if (gstType === 'EXEMPT' || gstType === 'NIL' || gstType === 'NONE') return 'EXEMPT_SUPPLY';
  if (percent > 0) return 'TAXABLE';
  return 'EXEMPT_SUPPLY';
}

function deriveGstRate(trip) {
  const snapshot = quotationSnapshotFor(trip);
  return readPercent(snapshot?.gst_percentage ?? 0, 'GST rate');
}

function tripFreight(trip) {
  const snapshot = quotationSnapshotFor(trip);
  if (snapshot) return readAmount(snapshot.total_freight ?? 0, 'Freight');
  return readAmount(trip?.freight_amount ?? 0, 'Freight');
}

function tripVehicleNumber(trip) {
  const current = clean(trip?.vehicle?.vehicle_number);
  if (current) return current;
  const hired = clean(trip?.vehicleHire?.vehicle?.vehicle_number);
  if (hired) return hired;
  const changes = Array.isArray(trip?.trip_vehicle_changes) ? trip.trip_vehicle_changes : [];
  const latest = changes[changes.length - 1];
  return clean(latest?.new_vehicle_number) || null;
}

function tripLrGr(trip) {
  return clean(trip?.dispatch?.lr_gr_number) || null;
}

function tripDateOf(trip) {
  return trip?.trip_date || trip?.created_at || trip?.booking?.pickup_date || null;
}

function routeOf(trip) {
  return {
    from: clean(trip?.pickup_location) || clean(trip?.pickup_city) || null,
    to: clean(trip?.drop_location) || clean(trip?.drop_city) || null,
    fromAddress: clean(trip?.pickup_location) || null,
    toAddress: clean(trip?.drop_location) || null,
  };
}

function billingDescription(trip) {
  return clean(trip?.booking?.goods_description) || 'Transportation Service';
}

/* -------------------------------------------------------------------------- */
/* Customer identity                                                          */
/* -------------------------------------------------------------------------- */

function clientToCustomer(client) {
  if (!client) return null;
  const parts = [
    clean(client.address) || clean(client.billing_address),
    clean(client.city),
    clean(client.state),
    clean(client.pincode),
  ].filter(Boolean);
  return {
    name: clean(client.company_name),
    contactPerson: clean(client.contact_person),
    address: parts.join(', '),
    gstin: clean(client.gst_number),
    mobile: clean(client.phone),
    email: clean(client.email),
    source: 'CLIENT',
  };
}

function userToCustomer(user) {
  if (!user) return null;
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ').trim();
  const parts = [clean(user.address), clean(user.city), clean(user.state), clean(user.pincode)].filter(Boolean);
  return {
    name,
    contactPerson: clean(user.first_name),
    address: parts.join(', '),
    gstin: '',
    mobile: clean(user.phone),
    email: clean(user.email),
    source: 'USER',
  };
}

function enquiryToCustomer(enquiry) {
  if (!enquiry) return null;
  return {
    name: clean(enquiry.customer_name),
    contactPerson: '',
    address: clean(enquiry.pickup_address) || '',
    gstin: '',
    mobile: clean(enquiry.customer_mobile),
    email: clean(enquiry.customer_email),
    source: 'ENQUIRY',
  };
}

function resolveCustomer(trip) {
  const fromTrip = clientToCustomer(trip?.client) || userToCustomer(trip?.user);
  if (fromTrip) return fromTrip;
  const booking = trip?.booking;
  const fromBooking = clientToCustomer(booking?.client) || userToCustomer(booking?.user);
  if (fromBooking) return fromBooking;
  return enquiryToCustomer(booking?.enquiry) || {
    name: '',
    contactPerson: '',
    address: '',
    gstin: '',
    mobile: '',
    email: '',
    source: 'NONE',
  };
}

/* -------------------------------------------------------------------------- */
/* Line items & totals                                                        */
/* -------------------------------------------------------------------------- */

function buildLineItemFromTrip(trip, index = 0) {
  const freight = tripFreight(trip);
  const route = routeOf(trip);
  return {
    tripId: trip.trip_id,
    tripNumber: trip.trip_number,
    tripDate: tripDateOf(trip),
    lrGrNo: tripLrGr(trip),
    fromLocation: route.from,
    toLocation: route.to,
    vehicleNo: tripVehicleNumber(trip),
    description: billingDescription(trip),
    sacCode: '996511',
    qtyLabel: '1 Trip',
    qty: 1,
    rate: freight,
    amount: freight,
    sortOrder: index,
  };
}

/**
 * Recalculate the bill. This is deliberately the ONLY arithmetic used by the
 * writer, the preview and the printed document.
 */
function computeTotals({
  lineItems = [],
  additionalCharges = {},
  supplyType = 'EXEMPT_SUPPLY',
  gstRate = 0,
  placeOfSupply = 'Bihar',
} = {}) {
  const freightPaise = lineItems.reduce(
    (sum, item) => sum + money.toPaise(readAmount(item.amount ?? 0, 'Line amount')),
    0,
  );

  const charges = additionalCharges || {};
  const additionalPaise = ADDITIONAL_CHARGE_FIELDS.reduce(
    (sum, { key }) => sum + money.toPaise(readAmount(charges[key] ?? 0, 'Additional charge')),
    0,
  );

  const totalBeforeTaxPaise = freightPaise + additionalPaise;
  let gstPaise = 0;
  if (supplyType === 'TAXABLE' && gstRate > 0) {
    gstPaise = Math.round((totalBeforeTaxPaise * gstRate) / 100);
  }
  const grandTotalPaise = totalBeforeTaxPaise + gstPaise;

  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  if (gstPaise > 0) {
    const isInterState = clean(placeOfSupply).toLowerCase() !== 'bihar';
    if (isInterState) {
      igst = money.fromPaise(gstPaise);
    } else {
      const half = Math.floor(gstPaise / 2);
      cgst = money.fromPaise(half);
      sgst = money.fromPaise(gstPaise - half);
    }
  }

  return {
    totalFreight: money.fromPaise(freightPaise),
    totalAdditionalCharges: money.fromPaise(additionalPaise),
    totalBeforeTax: money.fromPaise(totalBeforeTaxPaise),
    gstAmount: money.fromPaise(gstPaise),
    cgst,
    sgst,
    igst,
    grandTotal: money.fromPaise(grandTotalPaise),
    amountInWords: amountInWords(money.fromPaise(grandTotalPaise)),
    gstRate: supplyType === 'TAXABLE' ? gstRate : 0,
    supplyType,
  };
}

function normalizeAdditionalCharges(input) {
  const output = emptyAdditionalCharges();
  if (!input || typeof input !== 'object') return output;
  for (const { key } of ADDITIONAL_CHARGE_FIELDS) {
    output[key] = readAmount(input[key] ?? 0, 'Additional charge');
  }
  return output;
}

/* -------------------------------------------------------------------------- */
/* Invoice serialisation                                                      */
/* -------------------------------------------------------------------------- */

function serializeInvoice(invoice, position = null) {
  if (!invoice) return null;
  const lineItems = Array.isArray(invoice.line_items)
    ? invoice.line_items.map((line) => ({
        lineId: line.line_id,
        tripId: line.trip_id,
        srNo: line.sr_no,
        tripDate: line.trip_date,
        lrGrNo: line.lr_gr_no,
        fromLocation: line.from_location,
        toLocation: line.to_location,
        vehicleNo: line.vehicle_no,
        description: line.description,
        sacCode: line.sac_code,
        qtyLabel: line.qty_label,
        qty: line.qty,
        rate: line.rate,
        amount: line.amount,
        sortOrder: line.sort_order,
      }))
    : [];

  const totals = computeTotals({
    lineItems,
    additionalCharges: invoice.additional_charges_json || {},
    supplyType: invoice.supply_type || 'EXEMPT_SUPPLY',
    gstRate: invoice.supply_type === 'TAXABLE' ? Number(invoice.gst_percentage || 0) : 0,
    placeOfSupply: invoice.place_of_supply || 'Bihar',
  });

  return {
    invoiceId: invoice.invoice_id,
    invoiceNumber: invoice.invoice_number,
    status: invoice.status,
    paymentStatus: invoice.payment_status,
    invoiceDate: invoice.invoice_date || invoice.issued_at || invoice.created_at,
    dueDate: invoice.due_at,
    billFormat: invoice.bill_format || 'SINGLE_VEHICLE',
    supplyType: invoice.supply_type || 'EXEMPT_SUPPLY',
    placeOfSupply: invoice.place_of_supply || 'Bihar',
    poWorkOrderNo: invoice.po_work_order_no,
    billingPeriodFrom: invoice.billing_period_from,
    billingPeriodTo: invoice.billing_period_to,
    customer: {
      name: invoice.customer_name || invoice.billing_to || '',
      contactPerson: invoice.customer_contact_person || '',
      address: invoice.customer_address || '',
      gstin: invoice.customer_gstin || invoice.gst_number || '',
      mobile: invoice.customer_mobile || '',
      email: invoice.customer_email || '',
    },
    lineItems,
    additionalCharges: invoice.additional_charges_json || emptyAdditionalCharges(),
    totals,
    notes: invoice.notes || '',
    terms: invoice.terms || DEFAULT_TERMS.join('\n'),
    sentAt: invoice.sent_at,
    whatsappStatus: invoice.whatsapp_status,
    emailStatus: invoice.email_status,
    deliveryLink: invoice.delivery_link,
    pdfGeneratedAt: invoice.pdf_generated_at,
    position,
  };
}

/* -------------------------------------------------------------------------- */
/* Data loaders                                                               */
/* -------------------------------------------------------------------------- */

function tripInclude() {
  return {
    booking: {
      include: {
        client: true,
        user: true,
        enquiry: true,
        booking_quotation_snapshots: {
          include: {
            quotations: {
              include: {
                quotation_charges: { orderBy: { sort_order: 'asc' } },
              },
            },
          },
        },
      },
    },
    client: true,
    user: true,
    vehicle: true,
    driver: true,
    vehicleHire: { include: { vehicle: true } },
    dispatch: true,
    trip_vehicle_changes: { orderBy: { sequence: 'asc' } },
  };
}

class CustomerBillingService {
  constructor(deps = {}) {
    this.prisma = deps.prisma || defaultPrisma;
    this.numbers = new DocumentNumberService({ prisma: this.prisma });
  }

  /* ---------------------------------------------------------------------- */
  /* READ                                                                   */
  /* ---------------------------------------------------------------------- */

  async _loadTrip(tripId, db = this.prisma) {
    const id = Number(tripId);
    if (!Number.isInteger(id) || id <= 0) throw new NotFoundError({ message: 'Trip not found' });
    const trip = await db.trip.findUnique({ where: { trip_id: id }, include: tripInclude() });
    if (!trip) throw new NotFoundError({ message: 'Trip not found' });
    return trip;
  }

  async _loadTrips(tripIds, db = this.prisma) {
    const ids = [...new Set(tripIds.map((id) => Number(id)))].filter((id) => Number.isInteger(id) && id > 0);
    if (ids.length === 0) return [];
    const trips = await db.trip.findMany({ where: { trip_id: { in: ids } }, include: tripInclude() });
    const byId = new Map(trips.map((trip) => [trip.trip_id, trip]));
    return ids.map((id) => byId.get(id)).filter(Boolean);
  }

  async _position(invoice) {
    const payments = await this.prisma.financialTransaction.findMany({
      where: {
        invoice_id: invoice.invoice_id,
        status: { notIn: ['CANCELLED', 'REFUNDED'] },
      },
      orderBy: { transaction_date: 'desc' },
    });
    const receivedPaise = payments.reduce((sum, row) => sum + money.toPaise(row.amount || 0), 0);
    const totalPaise = money.toPaise(invoice.grand_total ?? invoice.total_amount ?? invoice.final_price ?? 0);
    return {
      total: money.fromPaise(totalPaise),
      received: money.fromPaise(receivedPaise),
      balance: money.fromPaise(totalPaise - receivedPaise),
      status: totalPaise - receivedPaise <= 0 ? 'PAID' : receivedPaise > 0 ? 'PARTIALLY_PAID' : 'UNPAID',
      payments,
    };
  }

  async _invoicesFor(trip, selectedTrips = []) {
    const tripIds = [trip.trip_id, ...selectedTrips.map((row) => row.trip_id)];
    const or = [
      { trip_id: { in: tripIds } },
      // A consolidated bill is anchored to its first trip; later trips find it
      // through the invoice line items they already sit on.
      { line_items: { some: { trip_id: { in: tripIds } } } },
    ];
    if (trip.booking_id) or.push({ booking_id: trip.booking_id });

    const invoices = await this.prisma.invoice.findMany({
      where: { OR: or },
      include: { line_items: { orderBy: [{ sort_order: 'asc' }, { sr_no: 'asc' }] } },
      orderBy: [{ invoice_date: 'desc' }, { invoice_id: 'desc' }],
    });

    const out = [];
    for (const invoice of invoices) {
      out.push(serializeInvoice(invoice, await this._position(invoice)));
    }
    return out;
  }

  /**
   * The live extraction the Billing tab renders.
   *
   * @param {number} tripId
   * @param {{tripIds?: Array<number|string>}} [options] additional customer trips
   * @returns {Promise<Object>}
   */
  async getWorkspace(tripId, options = {}) {
    const trip = await this._loadTrip(tripId);
    const extraIds = Array.isArray(options.tripIds)
      ? options.tripIds
      : String(options.tripIds || '')
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean);

    const extras = await this._loadTrips(extraIds.filter((id) => Number(id) !== trip.trip_id));
    for (const extra of extras) {
      if (extra.status === 'CANCELLED') {
        throw new ConflictError({ message: `Trip ${extra.trip_number} is cancelled and cannot be billed.` });
      }
      if (!this._sameCustomer(trip, extra)) {
        throw new ValidationError(`Trip ${extra.trip_number} belongs to a different customer.`);
      }
    }

    const selectedTrips = [trip, ...extras];
    const lineItems = selectedTrips.map((row, index) => buildLineItemFromTrip(row, index));

    const additionalCharges = aggregateAdditionalCharges(selectedTrips);
    const supplyType = deriveSupplyType(trip);
    const gstRate = supplyType === 'TAXABLE' ? deriveGstRate(trip) : 0;

    const route = routeOf(trip);
    const customer = resolveCustomer(trip);
    const invoices = await this._invoicesFor(trip, extras);
    const primaryInvoice =
      invoices.find((invoice) => invoice.status !== 'CANCELLED') || null;
    // A legacy auto-invoice can exist with no line items. Its migration-default
    // text columns are not a reviewed bill; only a document with printed rows
    // is allowed to seed the editor.
    const savedBill = primaryInvoice && primaryInvoice.lineItems.length > 0 ? primaryInvoice : null;

    const vehicleNumbers = new Set();
    for (const row of selectedTrips) {
      const current = tripVehicleNumber(row);
      if (current) vehicleNumbers.add(current);
    }
    const recommendedFormat =
      selectedTrips.length > 1 || vehicleNumbers.size > 1 ? 'MULTI_VEHICLE' : 'SINGLE_VEHICLE';

    const today = new Date();
    const billingPeriodFrom =
      savedBill?.billingPeriodFrom || tripDateOf(trip) || today;
    const billingPeriodTo = savedBill?.billingPeriodTo || today;

    const totals = computeTotals({
      lineItems,
      additionalCharges,
      supplyType,
      gstRate,
      placeOfSupply: 'Bihar',
    });

    return {
      trip: {
        tripId: trip.trip_id,
        tripNumber: trip.trip_number,
        status: trip.status,
        tripDate: tripDateOf(trip),
        bookingId: trip.booking_id,
        bookingNumber: trip.booking?.booking_number || null,
        bookingReference:
          trip.booking?.reference_code || trip.booking?.booking_reference || trip.booking?.booking_number || null,
        clientId: trip.client_id,
        userId: trip.user_id,
        vehicleId: trip.vehicle_id,
        vehicleNumber: tripVehicleNumber(trip),
        lrGrNo: tripLrGr(trip),
        route,
      },
      recommendedFormat,
      defaults: {
        billFormat: savedBill?.billFormat || recommendedFormat,
        supplyType: savedBill?.supplyType || supplyType,
        placeOfSupply: savedBill?.placeOfSupply || 'Bihar',
        poWorkOrderNo:
          savedBill?.poWorkOrderNo ||
          trip.booking?.booking_number ||
          trip.booking?.reference_code ||
          '',
        invoiceDate: savedBill?.invoiceDate || today,
        dueDate: savedBill?.dueDate || addDays(today, 7),
        billingPeriodFrom,
        billingPeriodTo,
        gstRate: savedBill?.totals?.gstRate ?? gstRate,
        notes: savedBill?.notes || '',
        terms: savedBill?.terms || DEFAULT_TERMS.join('\n'),
      },
      customer: savedBill ? { ...customer, ...savedBill.customer } : customer,
      lineItems: savedBill ? savedBill.lineItems : lineItems,
      additionalCharges: savedBill ? savedBill.additionalCharges : additionalCharges,
      totals: savedBill ? savedBill.totals : totals,
      existingInvoices: invoices,
      primaryInvoice,
      eligibleTrips: await this._eligibleTrips(trip, selectedTrips),
      additionalChargeFields: ADDITIONAL_CHARGE_FIELDS,
    };
  }

  _sameCustomer(a, b) {
    if (a.client_id && b.client_id) return a.client_id === b.client_id;
    if (a.user_id && b.user_id) return a.user_id === b.user_id;
    if (a.booking_id && b.booking_id) return a.booking_id === b.booking_id;
    const aEnquiry = a.booking?.enquiry_id;
    const bEnquiry = b.booking?.enquiry_id;
    if (aEnquiry && bEnquiry) return aEnquiry === bEnquiry;
    const aName = clean(a.booking?.enquiry?.customer_name || a.booking?.client?.company_name).toLowerCase();
    const bName = clean(b.booking?.enquiry?.customer_name || b.booking?.client?.company_name).toLowerCase();
    return Boolean(aName && bName && aName === bName);
  }

  async _eligibleTrips(trip, selectedTrips) {
    const excluded = new Set(selectedTrips.map((row) => row.trip_id));
    const where = { status: { not: 'CANCELLED' }, freight_amount: { gt: 0 } };
    const or = [];
    if (trip.client_id) or.push({ client_id: trip.client_id });
    if (trip.user_id) or.push({ user_id: trip.user_id });
    if (trip.booking?.client_id) or.push({ booking: { client_id: trip.booking.client_id } });
    if (trip.booking?.user_id) or.push({ booking: { user_id: trip.booking.user_id } });
    if (or.length === 0) return [];
    where.OR = or;

    const candidates = await this.prisma.trip.findMany({
      where,
      include: {
        vehicle: { select: { vehicle_number: true } },
        dispatch: { select: { lr_gr_number: true } },
        booking: {
          select: {
            booking_id: true,
            booking_number: true,
            reference_code: true,
            goods_description: true,
          },
        },
      },
      orderBy: [{ trip_date: 'desc' }, { trip_id: 'desc' }],
      take: 40,
    });

    if (candidates.length === 0) return [];

    const tripIds = candidates.map((row) => row.trip_id).filter((id) => !excluded.has(id));
    if (tripIds.length === 0) return [];

    const [lineItems, directInvoices, bookingInvoices] = await Promise.all([
      this.prisma.invoiceLineItem.findMany({
        where: { trip_id: { in: tripIds } },
        select: { trip_id: true },
      }),
      this.prisma.invoice.findMany({
        where: { trip_id: { in: tripIds }, status: { not: 'CANCELLED' } },
        select: { trip_id: true },
      }),
      this.prisma.invoice.findMany({
        where: {
          booking_id: {
            in: candidates.map((row) => row.booking_id).filter(Boolean),
          },
          status: { not: 'CANCELLED' },
        },
        select: { booking_id: true },
      }),
    ]);

    const billedTrips = new Set([
      ...lineItems.map((row) => row.trip_id),
      ...directInvoices.map((row) => row.trip_id),
    ]);
    const billedBookings = new Set(bookingInvoices.map((row) => row.booking_id));

    return candidates
      .filter((row) => !excluded.has(row.trip_id))
      .filter((row) => !billedTrips.has(row.trip_id))
      .filter((row) => !(row.booking_id && billedBookings.has(row.booking_id)))
      .slice(0, 25)
      .map((row) => ({
        tripId: row.trip_id,
        tripNumber: row.trip_number,
        tripDate: tripDateOf(row),
        vehicleNo: tripVehicleNumber(row),
        lrGrNo: row.dispatch?.lr_gr_number || null,
        fromLocation: clean(row.pickup_location) || clean(row.pickup_city),
        toLocation: clean(row.drop_location) || clean(row.drop_city),
        bookingNumber: row.booking?.booking_number || null,
        bookingReference: row.booking?.reference_code || null,
        description: clean(row.booking?.goods_description) || 'Transportation Service',
        freight: tripFreight(row),
      }));
  }

  /* ---------------------------------------------------------------------- */
  /* VALIDATION / DRAFT                                                     */
  /* ---------------------------------------------------------------------- */

  async _prepare(trip, payload = {}, existingInvoice = null, { requireCustomer = true } = {}) {
    const billFormat = clean(payload.billFormat || existingInvoice?.bill_format || 'SINGLE_VEHICLE');
    if (!BILL_FORMATS.includes(billFormat)) {
      throw new ValidationError(`billFormat must be one of ${BILL_FORMATS.join(', ')}`);
    }

    const supplyType = clean(payload.supplyType || existingInvoice?.supply_type || 'EXEMPT_SUPPLY').toUpperCase();
    if (!SUPPLY_TYPES.includes(supplyType)) {
      throw new ValidationError(`supplyType must be one of ${SUPPLY_TYPES.join(', ')}`);
    }

    const placeOfSupply = clean(payload.placeOfSupply || existingInvoice?.place_of_supply || 'Bihar') || 'Bihar';
    const gstRate =
      supplyType === 'TAXABLE'
        ? readPercent(
            payload.gstRate ?? existingInvoice?.gst_percentage ?? deriveGstRate(trip),
            'GST rate',
          )
        : 0;

    const rawLineItems = Array.isArray(payload.lineItems) ? payload.lineItems : [];
    if (rawLineItems.length === 0) {
      throw new ValidationError('At least one vehicle/trip line is required');
    }
    if (rawLineItems.length > 50) {
      throw new ValidationError('A bill can carry at most 50 line items');
    }

    const lineItems = [];
    const seenTrips = new Set();
    for (let index = 0; index < rawLineItems.length; index += 1) {
      const raw = rawLineItems[index] || {};
      const tripId = raw.tripId !== null && raw.tripId !== undefined && raw.tripId !== ''
        ? Number(raw.tripId)
        : null;
      if (tripId !== null) {
        if (!Number.isInteger(tripId) || tripId <= 0) {
          throw new ValidationError('Each linked line must reference a valid trip');
        }
        if (seenTrips.has(tripId)) {
          throw new ValidationError('The same trip cannot appear twice on one bill');
        }
        seenTrips.add(tripId);
      }

      const qty = raw.qty === null || raw.qty === undefined || raw.qty === '' ? 1 : Number(raw.qty);
      if (!Number.isFinite(qty) || qty <= 0) throw new ValidationError('Line quantity must be greater than zero');
      const rate = readAmount(raw.rate ?? 0, 'Line rate');
      const amount = raw.amount !== undefined && raw.amount !== null && raw.amount !== ''
        ? readAmount(raw.amount, 'Line amount')
        : round2(money.mul(rate, qty));

      if (amount < 0) throw new ValidationError('Line amount cannot be negative');

      lineItems.push({
        tripId,
        srNo: index + 1,
        sortOrder: index,
        tripDate: parseDate(raw.tripDate, 'Trip date'),
        lrGrNo: clean(raw.lrGrNo) || null,
        fromLocation: clean(raw.fromLocation) || null,
        toLocation: clean(raw.toLocation) || null,
        vehicleNo: clean(raw.vehicleNo) || null,
        description: clean(raw.description) || 'Transportation Service',
        sacCode: clean(raw.sacCode) || '996511',
        qtyLabel: clean(raw.qtyLabel) || '1 Trip',
        qty,
        rate,
        amount,
      });
    }

    const lineSum = lineItems.reduce((sum, item) => sum + item.amount, 0);
    if (lineSum <= 0) {
      throw new ValidationError('The bill records no billable freight — add at least one line with an amount.');
    }

    const additionalCharges = normalizeAdditionalCharges(
      payload.additionalCharges ?? existingInvoice?.additional_charges_json,
    );

    const customerInput = payload.customer || {};
    const fallback = resolveCustomer(trip);
    const customer = {
      name: clean(customerInput.name) || (existingInvoice?.customer_name ?? '') || fallback.name,
      contactPerson:
        clean(customerInput.contactPerson) ||
        (existingInvoice?.customer_contact_person ?? '') ||
        fallback.contactPerson,
      address: clean(customerInput.address) || (existingInvoice?.customer_address ?? '') || fallback.address,
      gstin: clean(customerInput.gstin) || (existingInvoice?.customer_gstin ?? '') || fallback.gstin,
      mobile: clean(customerInput.mobile) || (existingInvoice?.customer_mobile ?? '') || fallback.mobile,
      email: clean(customerInput.email) || (existingInvoice?.customer_email ?? '') || fallback.email,
    };
    if (!customer.name && requireCustomer) {
      throw new ValidationError('Customer name is required on a Bill of Supply');
    }

    const invoiceDate = parseDate(payload.invoiceDate, 'Invoice date') ||
      existingInvoice?.invoice_date ||
      existingInvoice?.issued_at ||
      new Date();
    const dueDate = parseDate(payload.dueDate, 'Due date') || existingInvoice?.due_at || addDays(invoiceDate, 7);
    const billingPeriodFrom =
      parseDate(payload.billingPeriodFrom, 'Billing period start') ||
      existingInvoice?.billing_period_from ||
      invoiceDate;
    const billingPeriodTo =
      parseDate(payload.billingPeriodTo, 'Billing period end') ||
      existingInvoice?.billing_period_to ||
      invoiceDate;
    if (billingPeriodTo < billingPeriodFrom) {
      throw new ValidationError('Billing period end cannot be before its start');
    }

    const totals = computeTotals({
      lineItems,
      additionalCharges,
      supplyType,
      gstRate,
      placeOfSupply,
    });

    return {
      billFormat,
      supplyType,
      placeOfSupply,
      gstRate,
      lineItems,
      additionalCharges,
      customer,
      invoiceDate,
      dueDate,
      billingPeriodFrom,
      billingPeriodTo,
      poWorkOrderNo:
        clean(payload.poWorkOrderNo) ||
        existingInvoice?.po_work_order_no ||
        clean(trip.booking?.booking_number) ||
        clean(trip.booking?.reference_code) ||
        null,
      notes: clean(payload.notes) || clean(existingInvoice?.notes) || '',
      terms: clean(payload.terms) || clean(existingInvoice?.terms) || DEFAULT_TERMS.join('\n'),
      totals,
      tripIds: [...seenTrips],
    };
  }

  async _targetInvoice(trip, db = this.prisma) {
    const or = [
      { trip_id: trip.trip_id },
      { line_items: { some: { trip_id: trip.trip_id } } },
    ];
    if (trip.booking_id) or.push({ booking_id: trip.booking_id });
    return db.invoice.findFirst({
      where: { OR: or },
      include: {
        line_items: true,
        financial_transactions: { select: { transaction_id: true, status: true } },
      },
      orderBy: [{ trip_id: 'desc' }, { invoice_id: 'desc' }],
    });
  }

  /* ---------------------------------------------------------------------- */
  /* WRITE                                                                  */
  /* ---------------------------------------------------------------------- */

  /**
   * Create or update THE bill for this trip/booking.
   * @param {number} tripId
   * @param {Object} payload
   * @param {Object|null} user
   */
  async generateInvoice(tripId, payload = {}, user = null) {
    const trip = await this._loadTrip(tripId);
    if (trip.status === 'CANCELLED') {
      throw new ConflictError({
        message: 'A cancelled consignment cannot be billed. Nothing was carried or earned.',
      });
    }

    const existing = await this._targetInvoice(trip);
    const prepared = await this._prepare(trip, payload, existing);

    // Every trip-linked line must be a real trip owned by this customer.
    const linkedTrips = await this._loadTrips(prepared.tripIds);
    for (const linked of linkedTrips) {
      if (linked.status === 'CANCELLED') {
        throw new ConflictError({ message: `Trip ${linked.trip_number} is cancelled and cannot be billed.` });
      }
      if (linked.trip_id !== trip.trip_id && !this._sameCustomer(trip, linked)) {
        throw new ValidationError(`Trip ${linked.trip_number} belongs to a different customer.`);
      }
    }

    if (existing) {
      if (['SENT', 'PAID', 'PARTIALLY_PAID'].includes(existing.status)) {
        throw new ConflictError({
          message: `Invoice ${existing.invoice_number} is already ${existing.status.toLowerCase()}. It cannot be rewritten.`,
        });
      }
      const payments = (existing.financial_transactions || []).filter(
        (row) => row.status !== 'CANCELLED',
      );
      if (payments.length > 0) {
        throw new ConflictError(
          `Invoice ${existing.invoice_number} already has money recorded against it and cannot be regenerated.`,
        );
      }
    }

    // No trip may already sit on a different bill. Line items carry the
    // authoritative linkage, but an older invoice may still point at a trip
    // through `trip_id` without rows — check both doors.
    if (prepared.tripIds.length > 0) {
      const clash = await this.prisma.invoiceLineItem.findFirst({
        where: {
          trip_id: { in: prepared.tripIds },
          invoice_id: existing ? { not: existing.invoice_id } : undefined,
        },
        select: { trip_id: true },
      });
      if (clash) {
        throw new ConflictError(
          `Trip ${clash.trip_id} is already on another bill. Reverse that bill before re-billing it.`,
        );
      }

      const directClash = await this.prisma.invoice.findFirst({
        where: {
          trip_id: { in: prepared.tripIds },
          invoice_id: existing ? { not: existing.invoice_id } : undefined,
          status: { not: 'CANCELLED' },
        },
        select: { trip_id: true, invoice_number: true },
      });
      if (directClash) {
        throw new ConflictError(
          `Trip ${directClash.trip_id} is already billed as ${directClash.invoice_number}.`,
        );
      }

      const bookingIds = [
        ...new Set(linkedTrips.map((row) => row.booking_id).filter(Boolean)),
      ];
      if (bookingIds.length > 0) {
        const bookingClash = await this.prisma.invoice.findFirst({
          where: {
            booking_id: { in: bookingIds },
            invoice_id: existing ? { not: existing.invoice_id } : undefined,
            status: { not: 'CANCELLED' },
          },
          select: { booking_id: true, invoice_number: true },
        });
        if (bookingClash) {
          throw new ConflictError(
            `Booking ${bookingClash.booking_id} is already billed as ${bookingClash.invoice_number}.`,
          );
        }
      }
    }

    const isBOSNumber = /^BT\/BOS\//.test(existing?.invoice_number || '');
    const reuseNumber = Boolean(isBOSNumber && existing?.status !== 'CANCELLED');
    const draft = String(payload.status || '').toUpperCase() === 'DRAFT';
    const status = draft ? 'DRAFT' : 'GENERATED';
    const now = new Date();

    const invoice = await this.prisma.$transaction(async (tx) => {
      let invoiceNumber = existing?.invoice_number;
      if (!invoiceNumber || !reuseNumber) {
        const allocated = await this.numbers.next('BILL_OF_SUPPLY', { tx, date: prepared.invoiceDate });
        invoiceNumber = allocated.number;
      }

      const data = {
        invoice_number: invoiceNumber,
        // Keep the invoice anchored to the first trip that issued it. A
        // consolidated bill is still found through booking_id and its line
        // items, and moving the anchor later would orphan a dispatch link.
        trip_id: existing?.trip_id ?? trip.trip_id,
        booking_id: existing?.booking_id ?? trip.booking_id ?? null,
        invoice_date: prepared.invoiceDate,
        issued_at: prepared.invoiceDate,
        due_at: prepared.dueDate,
        billing_period_from: prepared.billingPeriodFrom,
        billing_period_to: prepared.billingPeriodTo,
        invoice_type: prepared.billFormat === 'MULTI_VEHICLE' ? 'CONSOLIDATED' : 'SINGLE_TRIP',
        bill_format: prepared.billFormat,
        supply_type: prepared.supplyType,
        place_of_supply: prepared.placeOfSupply,
        po_work_order_no: prepared.poWorkOrderNo,
        customer_name: prepared.customer.name,
        customer_address: prepared.customer.address || null,
        customer_gstin: prepared.customer.gstin || null,
        customer_contact_person: prepared.customer.contactPerson || null,
        customer_mobile: prepared.customer.mobile || null,
        customer_email: prepared.customer.email || null,
        additional_charges_json: prepared.additionalCharges,
        amount_in_words: prepared.totals.amountInWords,
        terms: prepared.terms,
        notes: prepared.notes || null,
        goods_amount: prepared.totals.totalFreight,
        extra_charges: prepared.totals.totalAdditionalCharges,
        taxable_amount: prepared.totals.totalBeforeTax,
        tax_amount: prepared.totals.gstAmount,
        total_amount: prepared.totals.totalBeforeTax,
        grand_total: prepared.totals.grandTotal,
        final_price: prepared.totals.grandTotal,
        gst_type:
          prepared.supplyType === 'EXEMPT_SUPPLY'
            ? 'EXEMPT'
            : prepared.supplyType === 'RCM'
              ? 'RCM'
              : 'FORWARD_CHARGE',
        gst_percentage: prepared.supplyType === 'TAXABLE' ? prepared.gstRate : 0,
        cgst: prepared.totals.cgst,
        sgst: prepared.totals.sgst,
        igst: prepared.totals.igst,
        billing_to: prepared.customer.name,
        gst_number: prepared.customer.gstin || null,
        status,
        payment_status: existing?.payment_status || 'UNPAID',
        document_kind: 'BILL_OF_SUPPLY',
        updated_at: now,
      };

      let saved;
      if (existing) {
        saved = await tx.invoice.update({ where: { invoice_id: existing.invoice_id }, data });
      } else {
        saved = await tx.invoice.create({ data: { ...data, created_at: now } });
      }

      await tx.invoiceLineItem.deleteMany({ where: { invoice_id: saved.invoice_id } });
      for (const line of prepared.lineItems) {
        await tx.invoiceLineItem.create({
          data: {
            invoice_id: saved.invoice_id,
            trip_id: line.tripId,
            sr_no: line.srNo,
            trip_date: line.tripDate,
            lr_gr_no: line.lrGrNo,
            from_location: line.fromLocation,
            to_location: line.toLocation,
            vehicle_no: line.vehicleNo,
            description: line.description,
            sac_code: line.sacCode,
            qty_label: line.qtyLabel,
            qty: line.qty,
            rate: line.rate,
            amount: line.amount,
            sort_order: line.sortOrder,
            created_at: now,
            updated_at: now,
          },
        });
      }

      // Link the billed dispatch when the schema can hold it. `TripDispatch`
      // allows ONE invoice per dispatch and an invoice may own only one
      // dispatch, so a consolidated bill links its primary trip only; every
      // other row keeps its LR/GR number on the invoice line itself.
      await tx.tripDispatch.updateMany({
        where: {
          trip_id: trip.trip_id,
          OR: [{ invoice_id: null }, { invoice_id: saved.invoice_id }],
        },
        data: { invoice_id: saved.invoice_id },
      });

      const eventType = existing ? 'bill_of_supply_updated' : 'bill_of_supply_generated';
      await tx.tripTimeline.create({
        data: {
          trip_id: trip.trip_id,
          event_type: eventType,
          description: `${prepared.billFormat === 'MULTI_VEHICLE' ? 'Consolidated b' : 'B'}ill ${saved.invoice_number} ${existing ? 'updated' : 'generated'}`,
          reference_type: 'invoice',
          reference_id: saved.invoice_id,
          metadata: JSON.stringify({
            invoice_number: saved.invoice_number,
            grand_total: prepared.totals.grandTotal,
            bill_format: prepared.billFormat,
            supply_type: prepared.supplyType,
            line_items: prepared.lineItems.length,
          }),
          created_by: user?.user_id || null,
        },
      });

      await tx.auditLog.create({
        data: {
          user_id: user?.user_id || null,
          user_role: user?.role || 'system',
          action: existing ? 'bill_of_supply_updated' : 'bill_of_supply_generated',
          entity_type: 'Invoice',
          entity_id: saved.invoice_id,
          new_value: JSON.stringify({
            invoice_number: saved.invoice_number,
            trip_id: trip.trip_id,
            grand_total: prepared.totals.grandTotal,
            bill_format: prepared.billFormat,
            supply_type: prepared.supplyType,
          }),
        },
      });

      return saved;
    });

    const full = await this._invoiceWithLines(invoice.invoice_id);
    return {
      invoice: serializeInvoice(full, await this._position(full)),
      created: !existing,
    };
  }

  async _invoiceWithLines(invoiceId, db = this.prisma) {
    const invoice = await db.invoice.findUnique({
      where: { invoice_id: Number(invoiceId) },
      include: { line_items: { orderBy: [{ sort_order: 'asc' }, { sr_no: 'asc' }] } },
    });
    if (!invoice) throw new NotFoundError({ message: 'Invoice not found' });
    return invoice;
  }

  /* ---------------------------------------------------------------------- */
  /* PDF                                                                    */
  /* ---------------------------------------------------------------------- */

  async _pdfContext(invoice) {
    let trip = null;
    if (invoice.trip_id) {
      const rows = await this._loadTrips([invoice.trip_id]);
      trip = rows[0] || null;
    } else if (invoice.booking_id) {
      const bookingTrip = await this.prisma.trip.findFirst({
        where: { booking_id: invoice.booking_id },
        include: tripInclude(),
        orderBy: { trip_id: 'asc' },
      });
      trip = bookingTrip || null;
    }

    const customer = {
      name: invoice.customer_name || invoice.billing_to || '',
      contactPerson: invoice.customer_contact_person || '',
      address: invoice.customer_address || '',
      gstin: invoice.customer_gstin || invoice.gst_number || '',
      mobile: invoice.customer_mobile || '',
      email: invoice.customer_email || '',
    };

    return {
      invoice,
      lineItems: invoice.line_items || [],
      customer,
      trip,
      additionalCharges: invoice.additional_charges_json || emptyAdditionalCharges(),
    };
  }

  async renderInvoicePdf(invoiceId) {
    const invoice = await this._invoiceWithLines(invoiceId);
    const context = await this._pdfContext(invoice);
    const { renderBillOfSupplyPdf } = require('./CustomerBillingPdf');
    const buffer = await renderBillOfSupplyPdf(context);

    await this.prisma.invoice.update({
      where: { invoice_id: invoice.invoice_id },
      data: { pdf_generated_at: new Date(), updated_at: new Date() },
    });

    return {
      buffer,
      invoice,
      fileName: `${invoice.invoice_number.replace(/[\\/]/g, '-')}.pdf`,
    };
  }

  /**
   * Render a DRAFT (not persisted) from exactly what the operator sees.
   * Nothing is written; the customer can never download a preview.
   */
  async renderPreview(tripId, payload = {}) {
    const trip = await this._loadTrip(tripId);
    const existing = await this._targetInvoice(trip);
    const prepared = await this._prepare(trip, payload, existing, { requireCustomer: false });

    const now = new Date();
    const draftLineItems = prepared.lineItems.map((line, index) => ({
      line_id: -(index + 1),
      trip_id: line.tripId,
      sr_no: line.srNo,
      trip_date: line.tripDate,
      lr_gr_no: line.lrGrNo,
      from_location: line.fromLocation,
      to_location: line.toLocation,
      vehicle_no: line.vehicleNo,
      description: line.description,
      sac_code: line.sacCode,
      qty_label: line.qtyLabel,
      qty: line.qty,
      rate: line.rate,
      amount: line.amount,
      sort_order: line.sortOrder,
    }));

    const draftInvoice = {
      invoice_id: existing?.invoice_id || null,
      invoice_number:
        existing && /^BT\/BOS\//.test(existing.invoice_number || '')
          ? existing.invoice_number
          : 'BT/BOS/PREVIEW',
      invoice_date: prepared.invoiceDate,
      issued_at: prepared.invoiceDate,
      due_at: prepared.dueDate,
      billing_period_from: prepared.billingPeriodFrom,
      billing_period_to: prepared.billingPeriodTo,
      bill_format: prepared.billFormat,
      supply_type: prepared.supplyType,
      place_of_supply: prepared.placeOfSupply,
      po_work_order_no: prepared.poWorkOrderNo,
      customer_name: prepared.customer.name,
      customer_contact_person: prepared.customer.contactPerson,
      customer_address: prepared.customer.address,
      customer_gstin: prepared.customer.gstin,
      customer_mobile: prepared.customer.mobile,
      customer_email: prepared.customer.email,
      billing_to: prepared.customer.name,
      gst_number: prepared.customer.gstin,
      additional_charges_json: prepared.additionalCharges,
      amount_in_words: prepared.totals.amountInWords,
      terms: prepared.terms,
      notes: prepared.notes,
      status: 'DRAFT',
      payment_status: existing?.payment_status || 'UNPAID',
      goods_amount: prepared.totals.totalFreight,
      extra_charges: prepared.totals.totalAdditionalCharges,
      taxable_amount: prepared.totals.totalBeforeTax,
      tax_amount: prepared.totals.gstAmount,
      total_amount: prepared.totals.totalBeforeTax,
      grand_total: prepared.totals.grandTotal,
      final_price: prepared.totals.grandTotal,
      gst_type:
        prepared.supplyType === 'EXEMPT_SUPPLY'
          ? 'EXEMPT'
          : prepared.supplyType === 'RCM'
            ? 'RCM'
            : 'FORWARD_CHARGE',
      gst_percentage: prepared.supplyType === 'TAXABLE' ? prepared.gstRate : 0,
      cgst: prepared.totals.cgst,
      sgst: prepared.totals.sgst,
      igst: prepared.totals.igst,
      line_items: draftLineItems,
    };

    const { renderBillOfSupplyPdf } = require('./CustomerBillingPdf');
    const buffer = await renderBillOfSupplyPdf({
      invoice: draftInvoice,
      lineItems: draftLineItems,
      customer: prepared.customer,
      trip,
      additionalCharges: prepared.additionalCharges,
      draft: true,
    });

    return { buffer, invoice: draftInvoice, totals: prepared.totals };
  }

  /* ---------------------------------------------------------------------- */
  /* SEND                                                                   */
  /* ---------------------------------------------------------------------- */

  async sendInvoice(invoiceId, payload = {}, user = null) {
    const invoice = await this._invoiceWithLines(invoiceId);
    if (['CANCELLED'].includes(invoice.status)) {
      throw new ConflictError({ message: 'A cancelled bill cannot be sent.' });
    }
    if (invoice.status === 'DRAFT') {
      throw new ConflictError({ message: 'Generate the bill before sending it to the customer.' });
    }
    if (!invoice.line_items || invoice.line_items.length === 0) {
      throw new ValidationError('Generate the bill before sending it.');
    }

    const context = await this._pdfContext(invoice);
    const { renderBillOfSupplyPdf } = require('./CustomerBillingPdf');
    const pdfBuffer = await renderBillOfSupplyPdf(context);

    const customer = context.customer;
    const mobile = clean(payload.mobile) || customer.mobile;
    const email = clean(payload.email) || customer.email;
    const requested = Array.isArray(payload.channels) && payload.channels.length > 0
      ? payload.channels.map((value) => String(value).toUpperCase())
      : ['WHATSAPP', 'EMAIL'];
    const channels = requested.filter((value) => ['WHATSAPP', 'EMAIL'].includes(value));

    if (channels.includes('WHATSAPP') && !mobile) {
      throw new ValidationError('A mobile number is required to send this bill on WhatsApp.');
    }
    if (channels.includes('EMAIL') && !email) {
      throw new ValidationError('An email address is required to email this bill.');
    }

    const baseUrl = clean(process.env.CUSTOMER_APP_URL || process.env.FRONTEND_URL || process.env.APP_URL)
      || 'http://localhost:5173';
    const reference =
      context.trip?.booking?.reference_code ||
      context.trip?.booking?.booking_reference ||
      context.trip?.booking?.booking_number ||
      String(invoice.booking_id || invoice.trip_id || '');
    const deliveryLink = reference
      ? `${baseUrl.replace(/\/$/, '')}/booking/confirmed/${encodeURIComponent(reference)}`
      : null;

    const results = { whatsapp: null, email: null };
    let anySuccess = false;

    if (channels.includes('WHATSAPP')) {
      const realAdapter = Boolean(
        (process.env.WHATSAPP_API_TOKEN || process.env.WHATSAPP_ACCESS_TOKEN) &&
          process.env.WHATSAPP_PHONE_NUMBER_ID,
      ) || Boolean(
        process.env.TWILIO_ACCOUNT_SID &&
          process.env.TWILIO_AUTH_TOKEN &&
          (process.env.TWILIO_WHATSAPP_FROM || process.env.TWILIO_FROM),
      );

      try {
        const { BookingWhatsAppService } = require('./BookingWhatsAppService');
        const whatsapp = new BookingWhatsAppService();
        const body = [
          'BIHAR TRANSPORT',
          `Bill of Supply ${invoice.invoice_number}`,
          `Amount: Rs ${Number(invoice.grand_total || 0).toLocaleString('en-IN', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}`,
          deliveryLink ? `View & download: ${deliveryLink}` : null,
          'Thank you for choosing Bihar Transport.',
        ]
          .filter(Boolean)
          .join('\n');

        const outcome = await whatsapp.dispatch({
          enquiryId: `invoice-${invoice.invoice_id}`,
          customerPhone: mobile,
          body,
        });

        const success = outcome?.status === 'SENT' || outcome?.status === 'PENDING';
        const channelStatus = success ? (realAdapter ? 'SENT' : 'SIMULATED') : 'FAILED';
        results.whatsapp = {
          status: channelStatus,
          messageId: outcome?.messageId || null,
          error: success ? null : 'WhatsApp provider rejected the message',
          simulated: !realAdapter,
        };
        if (success) anySuccess = true;
      } catch (error) {
        results.whatsapp = {
          status: 'FAILED',
          messageId: null,
          error: String(error?.message || error).slice(0, 500),
          simulated: !realAdapter,
        };
      }
    }

    if (channels.includes('EMAIL')) {
      try {
        // Lazily required: emailService owns the templates and the delivery gate.
        const emailService = require('./emailService');
        const outcome = await emailService.sendCustomerInvoiceEmail({
          to: email,
          invoice,
          customer,
          pdfBuffer,
          deliveryLink,
        });
        const success = outcome?.success === true;
        results.email = {
          status: success ? (outcome.mode === 'production' ? 'SENT' : 'SIMULATED') : 'FAILED',
          messageId: outcome?.messageId || null,
          error: success ? null : outcome?.message || 'Email delivery failed',
          mode: outcome?.mode || null,
        };
        if (success) anySuccess = true;
      } catch (error) {
        results.email = {
          status: 'FAILED',
          messageId: null,
          error: String(error?.message || error).slice(0, 500),
        };
      }
    }

    const now = new Date();
    const attempted = channels.length > 0;

    if (!attempted || !anySuccess) {
      // Record the failures without pretending the document was issued. The
      // bill stays GENERATED and can be retried.
      await this.prisma.invoice.update({
        where: { invoice_id: invoice.invoice_id },
        data: {
          whatsapp_status: results.whatsapp?.status || invoice.whatsapp_status,
          whatsapp_error: results.whatsapp?.error || invoice.whatsapp_error,
          email_status: results.email?.status || invoice.email_status,
          email_error: results.email?.error || invoice.email_error,
          updated_at: now,
        },
      });
      const error = new Error(
        results.whatsapp?.error || results.email?.error || 'No delivery channel was attempted',
      );
      error.statusCode = 502;
      error.details = results;
      throw error;
    }

    // A development machine's WhatsApp adapter is a mock and EMAIL_MODE is
    // usually "development". Recording SENT in that world would put a document
    // in the customer's vault that no network ever carried. The operator can
    // opt into a simulated issue explicitly for demos; otherwise the bill
    // stays GENERATED and the channel columns say SIMULATED.
    const realWhatsApp = results.whatsapp?.status === 'SENT';
    const realEmail = results.email?.status === 'SENT';
    const simulatedOnly = !realWhatsApp && !realEmail;
    const allowSimulated =
      String(process.env.BILLING_ALLOW_SIMULATED_SEND || '').toLowerCase() === 'true';
    const markSent = !simulatedOnly || allowSimulated;

    if (!markSent) {
      await this.prisma.invoice.update({
        where: { invoice_id: invoice.invoice_id },
        data: {
          whatsapp_status: results.whatsapp?.status || null,
          whatsapp_error: results.whatsapp?.error || null,
          email_status: results.email?.status || null,
          email_to: results.email ? email : null,
          email_error: results.email?.error || null,
          updated_at: now,
        },
      });

      const full = await this._invoiceWithLines(invoice.invoice_id);
      return {
        invoice: serializeInvoice(full, await this._position(full)),
        delivery: results,
        deliveryLink,
        sent: false,
        simulated: true,
        message:
          'Delivery was simulated in this environment. The bill remains GENERATED and is not in the customer vault.',
      };
    }

    const timelineTripId = invoice.trip_id || context.trip?.trip_id || null;

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.invoice.update({
        where: { invoice_id: invoice.invoice_id },
        data: {
          status: 'SENT',
          sent_at: now,
          sent_by: user?.user_id || null,
          delivery_link: deliveryLink,
          whatsapp_status: results.whatsapp?.status || null,
          whatsapp_sent_at: results.whatsapp?.status && results.whatsapp.status !== 'FAILED' ? now : null,
          whatsapp_message_id: results.whatsapp?.messageId || null,
          whatsapp_error: results.whatsapp?.error || null,
          email_status: results.email?.status || null,
          email_sent_at: results.email?.status && results.email.status !== 'FAILED' ? now : null,
          email_to: results.email ? email : null,
          email_error: results.email?.error || null,
          updated_at: now,
        },
      });

      if (timelineTripId) {
        await tx.tripTimeline.create({
          data: {
            trip_id: timelineTripId,
            event_type: 'bill_of_supply_sent',
            description: `Bill of Supply ${invoice.invoice_number} sent to the customer`,
            reference_type: 'invoice',
            reference_id: invoice.invoice_id,
            metadata: JSON.stringify({
              invoice_number: invoice.invoice_number,
              channels,
              whatsapp: results.whatsapp?.status || null,
              email: results.email?.status || null,
              delivery_link: deliveryLink,
            }),
            created_by: user?.user_id || null,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          user_id: user?.user_id || null,
          user_role: user?.role || 'system',
          action: 'bill_of_supply_sent',
          entity_type: 'Invoice',
          entity_id: invoice.invoice_id,
          new_value: JSON.stringify({
            invoice_number: invoice.invoice_number,
            channels,
            whatsapp_status: results.whatsapp?.status || null,
            email_status: results.email?.status || null,
            delivery_link: deliveryLink,
            simulated: simulatedOnly,
          }),
        },
      });

      return saved;
    });

    const full = await this._invoiceWithLines(updated.invoice_id);
    return {
      invoice: serializeInvoice(full, await this._position(full)),
      delivery: results,
      deliveryLink,
      sent: true,
      simulated: simulatedOnly,
      message: simulatedOnly
        ? 'Delivery simulated by explicit configuration; the bill was marked SENT.'
        : 'Bill of Supply sent to the customer.',
    };
  }

  /* ---------------------------------------------------------------------- */
  /* CUSTOMER DOCUMENT VAULT                                                */
  /* ---------------------------------------------------------------------- */

  /**
   * Resolve a booking reference (BTB-XXXXXX / booking number / trip number)
   * to the customer's SENT bill. Drafts are invisible to the customer.
   */
  async getCustomerBill(reference) {
    const value = clean(reference);
    if (!value) throw new ValidationError('Booking reference is required');

    const booking = await this.prisma.booking.findFirst({
      where: {
        OR: [
          { reference_code: value },
          { booking_number: value },
          { booking_reference: value },
        ],
      },
      select: { booking_id: true, reference_code: true, booking_number: true },
    });

    let trip = null;
    if (booking) {
      trip = await this.prisma.trip.findFirst({
        where: { booking_id: booking.booking_id },
        select: { trip_id: true, booking_id: true },
        orderBy: { trip_id: 'asc' },
      });
    } else {
      trip = await this.prisma.trip.findFirst({
        where: { trip_number: value },
        select: { trip_id: true, booking_id: true },
      });
    }
    if (!booking && !trip) return null;

    const bookingId = booking?.booking_id || trip?.booking_id || null;
    const bookingTrips = bookingId
      ? await this.prisma.trip.findMany({
          where: { booking_id: bookingId },
          select: { trip_id: true },
        })
      : [];

    const tripIds = [...new Set(
      [trip?.trip_id, ...bookingTrips.map((row) => row.trip_id)].filter(Boolean),
    )];
    const or = [];
    if (tripIds.length > 0) {
      or.push({ trip_id: { in: tripIds } });
      // A consolidated bill may be anchored to another trip but still bills
      // this one through its printed line item.
      or.push({ line_items: { some: { trip_id: { in: tripIds } } } });
    }
    if (bookingId) or.push({ booking_id: bookingId });

    const invoice = await this.prisma.invoice.findFirst({
      where: {
        OR: or,
        sent_at: { not: null },
        status: { notIn: ['CANCELLED', 'DRAFT'] },
      },
      orderBy: [{ sent_at: 'desc' }, { invoice_id: 'desc' }],
    });
    if (!invoice) return null;

    return {
      invoiceId: invoice.invoice_id,
      invoiceNumber: invoice.invoice_number,
      invoiceDate: invoice.invoice_date || invoice.issued_at,
      grandTotal: Number(invoice.grand_total ?? invoice.final_price ?? 0),
      amountInWords: invoice.amount_in_words,
      sentAt: invoice.sent_at,
      status: invoice.status,
      bookingReference: booking?.reference_code || booking?.booking_number || trip?.trip_id,
      reference: booking?.reference_code || booking?.booking_number || reference,
    };
  }

  async getCustomerInvoiceForPdf(reference) {
    const summary = await this.getCustomerBill(reference);
    if (!summary) return null;
    return this.renderInvoicePdf(summary.invoiceId);
  }
}

module.exports = CustomerBillingService;
module.exports.CustomerBillingService = CustomerBillingService;
module.exports.BILL_FORMATS = BILL_FORMATS;
module.exports.SUPPLY_TYPES = SUPPLY_TYPES;
module.exports.ADDITIONAL_CHARGE_FIELDS = ADDITIONAL_CHARGE_FIELDS;
module.exports.DEFAULT_TERMS = DEFAULT_TERMS;
module.exports.computeTotals = computeTotals;
module.exports.emptyAdditionalCharges = emptyAdditionalCharges;
