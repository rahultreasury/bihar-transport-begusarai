/**
 * QuotationService.js
 * ---------------------------------------------------------------------------
 * PHASE B — THE REAL QUOTATION / RATE MODULE.
 * Client document: "Bihar Transport — Complete Transport Software Workflow"
 * Section §2 "QUOTATION / RATE", §3 "PARTY CONFIRMS".
 *
 * WHY THIS EXISTS
 *   Before Phase B the repository had TWO competing quote paths:
 *     • Admin  : QuoteWorkspace → BOOKING quote endpoints → bookings.final_price
 *     • Customer: EnquiryService → ENQUIRY  → enquiries.final_quoted_price
 *   Two entities, two price columns, two truths. The client document is explicit
 *   about the real workflow:
 *
 *       ENQUIRY → GIVE RATE → RATE QUOTED → CONFIRM ORDER → ORDER CONFIRMED
 *
 *   and about the three quotation actions:
 *       • "Save Quotation — saves the rate."
 *       • "If the customer wants time, use Send Quotation and leave the enquiry
 *          open."
 *       • "If the customer confirms on the call, select Confirm Order right there
 *          on the quotation screen."
 *
 *   So THIS service is the ONE canonical quotation path, and it hangs off the
 *   ENQUIRY. The Booking is never the commercial source — it receives an
 *   immutable financial snapshot (BookingQuotationSnapshot) at conversion.
 *
 * SERVER-AUTHORITATIVE MONEY — THE SINGLE MOST IMPORTANT PROPERTY
 *   Nothing the browser sends about money is trusted. total_freight,
 *   charge.total, total_additional_charges, schedule_total,
 *   schedule_remaining and total_billing_amount are computed here from the
 *   operator's raw inputs and OVERWRITE whatever arrived. The frontend may
 *   preview a total for UX; the server value is the one that is stored, returned
 *   and printed on the PDF.
 *
 * GST ARITHMETIC
 *   The Give Rate workflow has one explicit rule:
 *     • RCM / Exempt — GST is disclosed on the quotation but is NOT added to
 *       the amount Bihar Transport bills (the recipient pays it under RCM).
 *     • Forward Charge (FCM) — GST is part of the total billing amount.
 *   Additional-charge tax is always part of the total because it is billed by
 *   the operator. Every figure is recomputed from persisted/validated inputs;
 *   see calculateTotals().
 *
 * SEPARATION FROM OTHER FINANCIAL SYSTEMS
 *   Save / Send / Download touch ONLY Enquiry + Quotation + Booking snapshot.
 *   A quotation says WHAT WAS AGREED AND WHEN — it is not money received.
 *
 *   Confirm Order has exactly ONE narrow exception: it ensures the confirmed
 *   booking has a single receivable memo in TripFinancial + FinancialTransaction,
 *   keyed idempotently by booking_id. It is an ADJUSTMENT / PENDING entry, never
 *   a CUSTOMER_PAYMENT, so it cannot inflate cash received. It does not touch
 *   TripAdvance, TripSettlement, PartnerPayment, PartnerLedger, or any customer
 *   payment allocation. Actual payment recording remains a later phase.
 *
 * EXISTING SECURITY IS PRESERVED, NOT WEAKENED
 *   • Save/Update/Send/Download are admin-only (protect + adminOnly at the route).
 *   • Customer-facing reads go through EnquiryService.assertCustomerAccess and
 *     the existing isQuoteVisibleToCustomer() gate — a DRAFT quotation is never
 *     visible to a customer, and a SENT quotation is visible but still not
 *     converted.
 *   • Send and Confirm Order are idempotent (conditional updates + unique
 *     constraints), so a double-click or a retry can never create two orders.
 */

const { prisma } = require('../config/prisma');
const { logger } = require('../utils/logger');
const { ValidationError, NotFoundError, ConflictError } = require('../utils/AppError');
const { assertTransition, shortestPath } = require('../utils/EnquiryStateMachine');
const { ensureBookingConfirmedLedger } = require('./BookingLedgerService');
const AutoBillingWhatsAppService = require('./AutoBillingWhatsAppService');

/** Absolute rupee ceiling for anything the client types in. */
const MAX_QUOTE_AMOUNT = 100_000_000;
/** A quotation below this is not a commercial offer. */
const MIN_QUOTE_AMOUNT = 1;
/** Upper bound for a validity period, in days. */
const MAX_VALIDITY_DAYS = 3650;
/** Custom schedules are capped so a pathological payload cannot create unbounded rows. */
const MAX_MILESTONES = 50;
const MAX_CHARGES = 100;

const RATE_TYPES = new Set(['FIXED', 'PER_UNIT', 'PER_KM', 'PER_TON']);
const GST_TYPES = new Set(['RCM', 'FORWARD_CHARGE', 'EXEMPT']);
const CHARGE_TAX_TYPES = new Set(['GST', 'NO_TAX']);
const SCHEDULE_TYPES = new Set([
  'FULL_PAYMENT_IN_ADVANCE',
  'BOOKING_ADVANCE_BALANCE',
  'CUSTOM',
]);
const MILESTONE_AMOUNT_TYPES = new Set(['FIXED', 'PERCENTAGE']);

/** Client-facing labels (client document §2 wording). */
const SCHEDULE_LABELS = {
  FULL_PAYMENT_IN_ADVANCE: 'Full Payment in Advance',
  BOOKING_ADVANCE_BALANCE: 'Booking Amount + Advance After Loading + Balance at Unloading',
  CUSTOM: 'Custom Schedule',
};

/**
 * Money is rounded to 2 decimals at every boundary.
 * Doing it once here keeps the DB, the API and the PDF byte-identical.
 */
function round2(n) {
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Convert the enquiry's persisted weight into tonnes for a PER_TON rate.
 * Storage is unit-aware (`weight` + `weight_unit`), so the conversion belongs
 * here rather than in the browser. Falls back to quantity when the enquiry
 * recorded a tonnage there and left weight blank.
 */
function weightInTons({ weight, weight_unit, quantity, quantity_unit }) {
  const unit = String(weight_unit || quantity_unit || 'kg').trim().toLowerCase();
  const raw = Number(weight ?? quantity);
  if (!Number.isFinite(raw) || raw <= 0) return 0;

  if (['ton', 'tons', 'tonne', 'tonnes', 't'].includes(unit)) return round2(raw);
  if (['kg', 'kgs', 'kilogram', 'kilograms'].includes(unit)) return round2(raw / 1000);
  if (['quintal', 'quintals', 'qtl'].includes(unit)) return round2(raw / 10);
  // Unknown unit: treat as tonnes only when the caller explicitly chose a
  // ton-like label; otherwise there is no trustworthy basis for a per-ton rate.
  return 0;
}

/** Parse a number strictly. Returns null when absent/unparseable. */
function num(value, field, { min = null, max = null } = {}) {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(n)) {
    throw new ValidationError({ message: `${field} must be a number` });
  }
  if (min !== null && n < min) {
    throw new ValidationError({ message: `${field} must be at least ${min}` });
  }
  if (max !== null && n > max) {
    throw new ValidationError({ message: `${field} must not exceed ${max}` });
  }
  return n;
}

function requireEnum(value, allowed, field) {
  const v = String(value ?? '').trim().toUpperCase();
  if (!allowed.has(v)) {
    throw new ValidationError({
      message: `${field} must be one of: ${[...allowed].join(', ')}`,
    });
  }
  return v;
}

function optionalString(value, field, max = 200) {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  if (!s) return null;
  if (s.length > max) {
    throw new ValidationError({ message: `${field} must be ${max} characters or fewer` });
  }
  return s;
}

/**
 * QuotationService
 */
class QuotationService {
  constructor(deps = {}) {
    this.prisma = deps.prisma || prisma;
    // Injected so tests can prove Confirm Order reuses the EXISTING, already
    // secured acceptance path instead of a second order-creation mechanism.
    this.enquiryService = deps.enquiryService || null;
    this.autoBilling = deps.autoBilling || new AutoBillingWhatsAppService({ prisma });
  }

  // =========================================================================
  // INTERNAL — calculations (pure, exported for unit testing)
  // =========================================================================

  /**
   * Additional charge line totals (client document §2):
   *   "Charges Name / Rate / Quantity / Total"  e.g. Detention 1500 × 2 Days = 3000
   *
   * `total` is IGNORED from the caller — it is always rate × quantity.
   *
   * @param {Array<object>} input
   * @returns {{charges: Array, total: number, tax: number}}
   */
  static normaliseCharges(input) {
    if (input === null || input === undefined) return { charges: [], total: 0, tax: 0 };
    if (!Array.isArray(input)) {
      throw new ValidationError({ message: 'additional_charges must be an array' });
    }
    if (input.length > MAX_CHARGES) {
      throw new ValidationError({
        message: `A quotation may carry at most ${MAX_CHARGES} additional charges`,
      });
    }

    const charges = input.map((row, index) => {
      if (!row || typeof row !== 'object') {
        throw new ValidationError({ message: `additional_charges[${index}] must be an object` });
      }
      const charges_name = optionalString(row.charges_name, `additional_charges[${index}].charges_name`, 120);
      if (!charges_name) {
        throw new ValidationError({
          message: `additional_charges[${index}].charges_name is required`,
        });
      }
      const rate = num(row.rate, `additional_charges[${index}].rate`, { min: 0, max: MAX_QUOTE_AMOUNT });
      if (rate === null) {
        throw new ValidationError({ message: `additional_charges[${index}].rate is required` });
      }
      const quantity = num(row.quantity, `additional_charges[${index}].quantity`, { min: 0, max: 1_000_000 });
      if (quantity === null) {
        throw new ValidationError({ message: `additional_charges[${index}].quantity is required` });
      }
      // "2 Days" is stored as quantity = 2, quantity_unit = 'Days'. Never the
      // string "2 Days" inside a numeric field.
      const quantity_unit = optionalString(row.quantity_unit, `additional_charges[${index}].quantity_unit`, 30);

      // Per-line tax: the browser may send GST/NO_TAX and a rate. Anything
      // unset is NO_TAX, which keeps historical callers (which only sent an
      // aggregate tax) exactly as they were.
      const tax_type = row.tax_type
        ? requireEnum(row.tax_type, CHARGE_TAX_TYPES, `additional_charges[${index}].tax_type`)
        : 'NO_TAX';
      const tax_rate = tax_type === 'GST'
        ? num(row.tax_rate, `additional_charges[${index}].tax_rate`, { min: 0, max: 100 })
        : null;
      if (tax_type === 'GST' && tax_rate === null) {
        throw new ValidationError({
          message: `additional_charges[${index}].tax_rate is required when tax_type is GST`,
        });
      }

      const lineTotal = round2(rate * quantity);
      const tax_amount = tax_type === 'GST'
        ? Math.round((lineTotal * tax_rate) / 100)
        : 0;

      return {
        charges_name,
        rate: round2(rate),
        quantity: round2(quantity),
        quantity_unit,
        tax_type,
        tax_rate,
        tax_amount,
        total: lineTotal, // server-authoritative, pre-tax
        sort_order: index,
      };
    });

    const total = round2(charges.reduce((sum, c) => sum + c.total, 0));
    const tax = round2(charges.reduce((sum, c) => sum + c.tax_amount, 0));
    return { charges, total, tax };
  }

  /**
   * Payment schedule (client document §2).
   *
   *   • "Full Payment in Advance"
   *   • "Booking Amount + Advance After Loading + Balance at Unloading"
   *   • "Custom Schedule"
   *
   * THE OPTION-2 RULE, READ LITERALLY (this is the part that is easy to get
   * wrong and would double-charge the customer):
   *
   *   "enter Booking Amount: ₹2,000 and Advance After Loading: 80% of freight,
   *    including the booking amount. The balance is calculated automatically."
   *
   * "INCLUDING THE BOOKING AMOUNT" means the advance after loading is the TOTAL
   * collected by that point, not an ADDITIONAL top-up. So on ₹6,000 freight:
   *
   *      80% of 6000                = 4800   ← target collected by loading
   *      booking amount             = 2000
   *      ADDITIONAL advance required= 2800   ← NOT 4800 (that would be 6800)
   *      remaining at unloading     = 1200
   *
   * We model that explicitly: the booking is a DUE POINT worth `booking_amount`,
   * and the loading milestone is worth `advance_target − booking_amount`.
   *
   * @returns {{milestones: Array, scheduleTotal: number, scheduleRemaining: number}}
   */
  static buildSchedule({ scheduleType, freight, totalBillingAmount, bookingAmount, advancePercentage, milestones }) {
    // ── Option 1 ────────────────────────────────────────────────────────────
    if (scheduleType === 'FULL_PAYMENT_IN_ADVANCE') {
      const amount = round2(totalBillingAmount);
      return {
        milestones: [
          {
            due_point: 'Full Payment in Advance',
            amount_type: 'FIXED',
            amount_value: amount,
            computed_amount: amount,
            remaining_balance: 0,
            sort_order: 0,
          },
        ],
        scheduleTotal: amount,
        scheduleRemaining: 0,
      };
    }

    // ── Option 2 ────────────────────────────────────────────────────────────
    if (scheduleType === 'BOOKING_ADVANCE_BALANCE') {
      const booking = round2(bookingAmount || 0);
      if (booking <= 0) {
        throw new ValidationError({
          message: 'booking_amount is required and must be greater than 0 for this payment schedule',
        });
      }
      if (booking > freight) {
        throw new ValidationError({
          message: 'booking_amount must not exceed the freight amount',
        });
      }

      const pct = round2(advancePercentage === null || advancePercentage === undefined ? 100 : advancePercentage);
      if (pct <= 0 || pct > 100) {
        throw new ValidationError({
          message: 'advance_after_loading_percentage must be greater than 0 and at most 100',
        });
      }

      // Target collected by the time loading is finished, as a share of FREIGHT
      // (the client says "80% of freight", not "80% of the billing amount").
      const advanceTarget = round2((freight * pct) / 100);

      // The advance INCLUDES the booking, so the extra advance needed at
      // loading is the difference. Never simply add booking + advance.
      const additionalAdvance = round2(advanceTarget - booking);

      if (additionalAdvance < 0) {
        throw new ValidationError({
          message:
            `advance_after_loading_percentage of ${pct}% (₹${advanceTarget}) is less than the booking amount of ₹${booking}. ` +
            'The advance must include the booking amount, so it cannot be smaller than it.',
        });
      }

      // Whatever is not collected against freight by unloading stays outstanding
      // and is added to the billing total (e.g. additional charges).
      const balance = round2(totalBillingAmount - advanceTarget);

      const rows = [
        {
          due_point: 'Booking Amount',
          amount_type: 'FIXED',
          amount_value: booking,
          computed_amount: booking,
          remaining_balance: 0, // filled in below
          sort_order: 0,
        },
        {
          due_point: 'Advance After Loading',
          amount_type: 'FIXED',
          amount_value: additionalAdvance,
          computed_amount: additionalAdvance,
          remaining_balance: 0,
          sort_order: 1,
        },
        {
          due_point: 'Balance at Unloading',
          amount_type: 'FIXED',
          amount_value: balance,
          computed_amount: balance,
          remaining_balance: 0,
          sort_order: 2,
        },
      ];

      let running = round2(totalBillingAmount);
      rows.forEach((row) => {
        running = round2(running - row.computed_amount);
        row.remaining_balance = running;
      });

      // Guard: option 2 must never schedule more than the billing amount.
      const scheduleTotal = round2(rows.reduce((s, r) => s + r.computed_amount, 0));
      if (scheduleTotal > totalBillingAmount + 0.01) {
        throw new ValidationError({
          message:
            `Payment schedule totals ₹${scheduleTotal}, which exceeds the total billing amount of ₹${totalBillingAmount}.`,
        });
      }

      return { milestones: rows, scheduleTotal, scheduleRemaining: round2(totalBillingAmount - scheduleTotal) };
    }

    // ── Option 3 ────────────────────────────────────────────────────────────
    // "For Custom Schedule, add milestones, choose when each is due, and enter a
    //  fixed amount or percentage. The software shows the remaining balance."
    if (!Array.isArray(milestones) || milestones.length === 0) {
      throw new ValidationError({
        message: 'A custom payment schedule requires at least one milestone',
      });
    }
    if (milestones.length > MAX_MILESTONES) {
      throw new ValidationError({
        message: `A custom payment schedule may carry at most ${MAX_MILESTONES} milestones`,
      });
    }

    const rows = [];
    let running = round2(totalBillingAmount);

    milestones.forEach((row, index) => {
      if (!row || typeof row !== 'object') {
        throw new ValidationError({ message: `milestones[${index}] must be an object` });
      }
      const due_point = optionalString(row.due_point, `milestones[${index}].due_point`, 120);
      if (!due_point) {
        throw new ValidationError({ message: `milestones[${index}].due_point is required` });
      }
      const amount_type = requireEnum(row.amount_type || 'FIXED', MILESTONE_AMOUNT_TYPES, `milestones[${index}].amount_type`);

      const raw = num(row.amount_value, `milestones[${index}].amount_value`, { min: 0 });
      if (raw === null) {
        throw new ValidationError({ message: `milestones[${index}].amount_value is required` });
      }

      let computed;
      if (amount_type === 'PERCENTAGE') {
        if (raw <= 0 || raw > 100) {
          throw new ValidationError({
            message: `milestones[${index}].amount_value percentage must be greater than 0 and at most 100`,
          });
        }
        // Percentage is taken of the total billing amount. The base is
        // "NOT SPECIFIED IN CLIENT DOCUMENT"; this choice is documented in the
        // final report and must be confirmed with the client.
        computed = round2((totalBillingAmount * raw) / 100);
      } else {
        if (raw <= 0) {
          throw new ValidationError({
            message: `milestones[${index}].amount_value must be greater than 0`,
          });
        }
        computed = round2(raw);
      }

      running = round2(running - computed);
      rows.push({
        due_point,
        amount_type,
        amount_value: round2(raw),
        computed_amount: computed,
        remaining_balance: running,
        sort_order: index,
      });
    });

    const scheduleTotal = round2(rows.reduce((s, r) => s + r.computed_amount, 0));

    // "Do not allow a custom schedule to silently exceed the quotation amount."
    if (scheduleTotal > totalBillingAmount + 0.01) {
      throw new ValidationError({
        message:
          `Custom payment schedule totals ₹${scheduleTotal}, which exceeds the total billing amount of ₹${totalBillingAmount}.`,
      });
    }

    return { milestones: rows, scheduleTotal, scheduleRemaining: round2(totalBillingAmount - scheduleTotal) };
  }

  /**
   * The canonical money calculation.
   *
   *   total_freight            = freight (rate × distance / weight for PER_KM
   *                              and PER_TON; already resolved by the caller)
   *   total_additional_charges = Σ (rate × quantity)       [pre-tax]
   *   additional_charges_tax   = Σ line tax                 [per-line GST]
   *   gst_amount               = round(total_freight × gst_percentage / 100)
   *
   * GST INCLUSION RULE (client document §2):
   *   • RCM / Exempt → GST is disclosed on the quotation but is NOT added to
   *     the amount Bihar Transport bills (the recipient pays it under RCM).
   *   • Forward Charge (FCM) → GST is part of the total billing amount.
   *
   * Additional-charge tax is always part of the billed total, because it is
   * charged by the operator on the customer's bill.
   */
  static calculateTotals({ freight, chargesTotal, additionalChargesTax, gstPercentage, gstType }) {
    const total_freight = round2(freight);
    const total_additional_charges = round2(chargesTotal || 0);
    const tax = round2(additionalChargesTax || 0);

    // The Give Rate formula rounds GST to the whole rupee. Keeping the same
    // rounding on both sides means the browser preview and the persisted
    // total can never differ by a paisa.
    const gst =
      gstType && gstType !== 'EXEMPT' && gstPercentage !== null && gstPercentage !== undefined
        ? Math.round((total_freight * gstPercentage) / 100)
        : 0;

    const gstAddedToTotal = gstType === 'FORWARD_CHARGE' ? gst : 0;
    const total_billing_amount = round2(
      total_freight + gstAddedToTotal + total_additional_charges + tax,
    );

    return {
      total_freight,
      total_additional_charges,
      additional_charges_tax: tax,
      gst_amount: gst,
      gst_added_to_total: gstAddedToTotal,
      total_billing_amount,
    };
  }

  // =========================================================================
  // INTERNAL — persistence helpers
  // =========================================================================

  /**
   * Build the quotation number from the enquiry's unified reference code.
   *
   * A quotation belongs 1:1 to an enquiry, so it shares the SAME
   * `BTB-{serial}` identifier as the enquiry, the request, and the
   * booking created on confirmation. No second ID is ever minted.
   *
   * @param {object} enquiry - enquiry row with reference_code/enquiry_number
   * @returns {string} e.g. "BTB-2507"
   */
  static buildQuotationNumber(enquiry) {
    const code =
      enquiry?.reference_code ||
      (enquiry?.enquiry_id ? `BTB-${enquiry.enquiry_id}` : null) ||
      enquiry?.enquiry_number;
    if (!code) {
      throw new Error('enquiry reference_code is required to build a quotation number');
    }
    return code.trim().toUpperCase().replace(/^#+/, '');
  }

  /** The full relation graph the API and the PDF both read. */
  static QUOTATION_INCLUDE() {
    return {
      quotation_charges: { orderBy: { sort_order: 'asc' } },
      quotation_milestones: { orderBy: { sort_order: 'asc' } },
    };
  }

  async loadQuotation(enquiryId) {
    return this.prisma.quotations.findUnique({
      where: { enquiry_id: enquiryId },
      include: QuotationService.QUOTATION_INCLUDE(),
    });
  }

  /** Guard: an enquiry must exist and must still be quotable. */
  async assertQuotableEnquiry(enquiryId) {
    const enquiry = await this.prisma.enquiry.findUnique({
      where: { enquiry_id: enquiryId },
      select: {
        enquiry_id: true,
        enquiry_number: true,
        reference_code: true,
        status: true,
        booking_id: true,
        source: true,
        distance_km: true,
        weight: true,
        weight_unit: true,
        quantity: true,
        quantity_unit: true,
      },
    });
    if (!enquiry) {
      throw new NotFoundError({ message: 'Enquiry not found' });
    }
    return enquiry;
  }

  /**
   * A quotation is no longer editable once the customer has been shown it or the
   * enquiry has become an order — the money is then a commitment, not a draft.
   */
  static assertEditable(quotation) {
    if (!quotation) return;
    if (quotation.status === 'CONVERTED') {
      throw new ConflictError({
        message: 'This quotation has already been converted into an order and can no longer be edited.',
      });
    }
  }

  // =========================================================================
  // CREATE / UPDATE  —  client document §2 "[Save Quotation]"
  // =========================================================================

  /**
   * Save (create-or-update) the ONE canonical quotation for an enquiry.
   *
   * IDEMPOTENT & SAFE FOR RETRIES
   *   `Quotation.enquiry_id` is @unique and the enquiry ↔ quotation link is
   *   @unique, so two concurrent saves cannot produce two quotations: the second
   *   either finds the existing row (→ update) or loses the unique race and
   *   falls back to a re-read. The money is always recomputed server-side, so a
   *   retried request is safe to replay.
   *
   * A quotation that has already been SENT or CONVERTED is never silently
   * overwritten — a QuotationVersion row freezes the previous numbers first.
   *
   * @param {number} enquiryId
   * @param {object} input
   * @param {{adminId?:number}} [admin]
   * @returns {Promise<object>} the persisted quotation
   */
  async saveQuotation(enquiryId, input, admin = {}) {
    const enquiry = await this.assertQuotableEnquiry(enquiryId);
    if (enquiry.booking_id) {
      throw new ConflictError({
        message: 'This enquiry has already been converted into an order, so its quotation is locked.',
      });
    }

    const existing = await this.loadQuotation(enquiryId);
    QuotationService.assertEditable(existing);

    const prepared = this._prepareQuotation(enquiry, input, admin, existing);

    const saved = await this.prisma.$transaction((tx) =>
      this._persistQuotation(tx, { enquiry, existing, prepared, admin, input })
    );

    // A DRAFT quote is internal — the customer must never see a number that was
    // not deliberately sent to them. Mirrors the existing enquiry rule.
    await this._recordEvent(enquiry.enquiry_id, 'QUOTATION_SAVED', {
      message: `Quotation ${saved.quotation_number} saved — total billing amount ₹${saved.total_billing_amount.toLocaleString('en-IN')}`,
      metadata: {
        quotation_id: saved.quotation_id,
        total_billing_amount: saved.total_billing_amount,
        schedule_total: saved.schedule_total,
      },
      customerVisible: false,
    });

    // Sync enquiry.price_status to match quotation status for consistency.
    // DRAFT/RATE_QUOTED -> QUOTED (prepared but not sent)
    // SENT -> SENT (handled in sendQuotation)
    // CONVERTED -> ACCEPTED (handled in confirmOrder)
    if (saved.status === 'DRAFT' || saved.status === 'RATE_QUOTED') {
      await this.prisma.enquiry.update({
        where: { enquiry_id: enquiry.enquiry_id },
        data: { price_status: 'QUOTED' },
      });
    }

    logger.info(
      { enquiryId: enquiry.enquiry_id, quotationId: saved.quotation_id, adminId: admin.adminId },
      'quotation.saved',
    );

    return saved;
  }

  /**
   * Validate the operator's raw inputs and recompute every figure
   * server-side. Shared by saveQuotation() and the atomic admin direct-book
   * conversion so the stored money is produced by exactly one code path.
   */
  _prepareQuotation(enquiry, input, admin, existing) {
    // ── Validate the operator's inputs ──────────────────────────────────────
    const rate_type = requireEnum(input.rate_type || 'FIXED', RATE_TYPES, 'rate_type');

    const rateInput = num(input.rate, 'rate', { min: 0, max: MAX_QUOTE_AMOUNT });

    // Resolve the freight basis SERVER-SIDE. The browser previews this same
    // arithmetic; the stored value is always the one computed here.
    let freight;
    let rate;
    if (rate_type === 'PER_KM') {
      if (rateInput === null || rateInput <= 0) {
        throw new ValidationError({ message: 'rate is required for a per-km quotation' });
      }
      const distance = Number(enquiry.distance_km);
      if (!Number.isFinite(distance) || distance <= 0) {
        throw new ValidationError({
          message: 'This enquiry has no stored distance, so a per-km rate cannot be applied.',
        });
      }
      rate = rateInput;
      freight = round2(rate * distance);
    } else if (rate_type === 'PER_TON') {
      if (rateInput === null || rateInput <= 0) {
        throw new ValidationError({ message: 'rate is required for a per-ton quotation' });
      }
      const tons = weightInTons(enquiry);
      if (!tons) {
        throw new ValidationError({
          message: 'This enquiry has no usable tonnage, so a per-ton rate cannot be applied.',
        });
      }
      rate = rateInput;
      freight = round2(rate * tons);
    } else {
      // FIXED / PER_UNIT keep the historical contract: `freight` is the
      // caller-provided freight basis and wins if both it and `rate` are sent.
      // Newer clients (Give Rate) send both with the same value; the stored
      // freight is always the validated input, never a client total.
      const freightInput = num(input.freight, 'freight', { min: 0, max: MAX_QUOTE_AMOUNT });
      if (freightInput === null) {
        throw new ValidationError({ message: 'freight is required' });
      }
      freight = freightInput;
      rate = rateInput ?? freightInput;
    }

    if (freight < MIN_QUOTE_AMOUNT) {
      throw new ValidationError({ message: `freight must be at least ₹${MIN_QUOTE_AMOUNT}` });
    }

    const gst_type = input.gst_type
      ? requireEnum(input.gst_type, GST_TYPES, 'gst_type')
      : null;
    const gst_percentage =
      gst_type === null || gst_type === 'EXEMPT'
        ? null
        : num(input.gst_percentage, 'gst_percentage', { min: 0, max: 100 });
    if (gst_type && gst_type !== 'EXEMPT' && gst_percentage === null) {
      throw new ValidationError({ message: 'gst_percentage is required when gst_type is set' });
    }

    const { charges, total: chargesTotal, tax: lineTaxTotal } = QuotationService.normaliseCharges(
      input.additional_charges,
    );
    // A row-level tax disclosure supersedes the legacy aggregate. If the caller
    // sent no per-line tax at all, the aggregate is preserved verbatim so the
    // existing Phase B clients and tests keep working.
    const hasLineTax =
      Array.isArray(input.additional_charges) &&
      input.additional_charges.some(
        (row) => row && (row.tax_type !== undefined || row.tax_rate !== undefined),
      );
    const additional_charges_tax = hasLineTax
      ? lineTaxTotal
      : num(input.additional_charges_tax, 'additional_charges_tax', {
          min: 0,
          max: MAX_QUOTE_AMOUNT,
        }) ?? 0;

    const validity_days =
      num(input.validity_days, 'validity_days', { min: 1, max: MAX_VALIDITY_DAYS }) ?? 15;
    const valid_until = new Date(Date.now() + validity_days * 24 * 60 * 60 * 1000);

    const payment_schedule_type = requireEnum(
      input.payment_schedule_type || 'FULL_PAYMENT_IN_ADVANCE',
      SCHEDULE_TYPES,
      'payment_schedule_type',
    );
    const booking_amount = num(input.booking_amount, 'booking_amount', { min: 0, max: MAX_QUOTE_AMOUNT });
    const advance_after_loading_percentage = num(
      input.advance_after_loading_percentage,
      'advance_after_loading_percentage',
      { min: 0, max: 100 },
    );

    const remarks = optionalString(input.remarks, 'remarks', 1000);

    // ── Server-authoritative money ──────────────────────────────────────────
    const totals = QuotationService.calculateTotals({
      freight,
      chargesTotal,
      additionalChargesTax: additional_charges_tax,
      gstPercentage: gst_percentage,
      gstType: gst_type,
    });

    const schedule = QuotationService.buildSchedule({
      scheduleType: payment_schedule_type,
      freight: totals.total_freight,
      totalBillingAmount: totals.total_billing_amount,
      bookingAmount: booking_amount,
      advancePercentage: advance_after_loading_percentage,
      milestones: input.milestones,
    });

    const data = {
      rate_type,
      rate,
      freight: round2(freight),
      total_freight: totals.total_freight,
      gst_type,
      gst_percentage,
      gst_amount: totals.gst_amount,
      total_additional_charges: totals.total_additional_charges,
      additional_charges_tax: totals.additional_charges_tax,
      total_billing_amount: totals.total_billing_amount,
      validity_days,
      valid_until: valid_until ?? null,
      payment_schedule_type,
      booking_amount: payment_schedule_type === 'BOOKING_ADVANCE_BALANCE' ? booking_amount ?? 0 : null,
      advance_after_loading_percentage:
        payment_schedule_type === 'BOOKING_ADVANCE_BALANCE'
          ? advance_after_loading_percentage ?? 100
          : null,
      schedule_total: schedule.scheduleTotal,
      schedule_remaining: schedule.scheduleRemaining,
      remarks,
      quoted_at: existing?.quoted_at ?? new Date(),
      quoted_by_admin_id: existing?.quoted_by_admin_id ?? admin.adminId ?? null,
      updated_by_admin_id: admin.adminId ?? null,
    };

    // A freshly saved rate means the rate exists — client status "RATE QUOTED".
    // The status only ever advances; a later save never demotes a sent quote
    // back to draft.
    const nextStatus = existing && existing.status !== 'DRAFT' ? existing.status : 'RATE_QUOTED';

    // Saving a rate is also the moment the ENQUIRY becomes a prepared quote.
    // Only a quotation that is still internal (RATE_QUOTED) advances the
    // enquiry, and only forward: editing an already-sent quote must never pull
    // the enquiry back out of AWAITING_CUSTOMER_ACCEPTANCE.
    const quoteReadyPath =
      nextStatus === 'RATE_QUOTED' && !['QUOTE_READY', 'AWAITING_CUSTOMER_ACCEPTANCE'].includes(enquiry.status)
        ? shortestPath(enquiry.status, 'QUOTE_READY')
        : null;
    if (quoteReadyPath) {
      let cursor = enquiry.status;
      for (const next of quoteReadyPath) {
        assertTransition(cursor, next);
        cursor = next;
      }
    }

    return { data, charges, schedule, nextStatus, quoteReadyPath };
  }

  /**
   * Persist a prepared quotation inside a caller-owned transaction (freeze
   * prior version, upsert row, replace charge/milestone rows, advance the
   * enquiry to QUOTE_READY when applicable).
   */
  async _persistQuotation(tx, { enquiry, existing, prepared, admin, input }) {
    const { data, charges, schedule, nextStatus, quoteReadyPath } = prepared;
    // Freeze the previous numbers before they are overwritten, so the audit
    // trail keeps every amount the customer was ever shown.
    if (existing && (existing.status === 'SENT' || existing.status === 'CONVERTED')) {
      const last = await tx.quotation_versions.findFirst({
        where: { quotation_id: existing.quotation_id },
        orderBy: { version_number: 'desc' },
        select: { version_number: true },
      });
      await tx.quotation_versions.create({
        data: {
          quotation_id: existing.quotation_id,
          version_number: (last?.version_number ?? 0) + 1,
          rate_type: existing.rate_type,
          rate: existing.rate,
          freight: existing.freight,
          total_freight: existing.total_freight,
          gst_type: existing.gst_type,
          gst_percentage: existing.gst_percentage,
          gst_amount: existing.gst_amount,
          total_additional_charges: existing.total_additional_charges,
          additional_charges_tax: existing.additional_charges_tax,
          total_billing_amount: existing.total_billing_amount,
          validity_days: existing.validity_days,
          payment_schedule_type: existing.payment_schedule_type,
          booking_amount: existing.booking_amount,
          advance_after_loading_percentage: existing.advance_after_loading_percentage,
          schedule_total: existing.schedule_total,
          schedule_remaining: existing.schedule_remaining,
          remarks: existing.remarks,
          changed_by_admin_id: admin.adminId ?? null,
          change_reason: optionalString(input.change_reason, 'change_reason', 255),
        },
      });
    }

    let quotation;
    if (existing) {
      quotation = await tx.quotations.update({
        where: { quotation_id: existing.quotation_id },
        data: { ...data, status: nextStatus },
        include: QuotationService.QUOTATION_INCLUDE(),
      });
    } else {
      // The quotation_number IS the enquiry's canonical BTB-{serial} code
      // (Request ID = Enquiry ID = Quotation ID = Booking ID), which is
      // known BEFORE the insert — no placeholder and no second update are
      // needed. The code is never derived from Math.random(), a UUID, a
      // date or client input.
      const inserted = await tx.quotations.create({
        data: {
          ...data,
          enquiry_id: enquiry.enquiry_id,
          status: nextStatus,
          quotation_number: QuotationService.buildQuotationNumber(enquiry),
          updated_at: new Date(),
        },
        select: { quotation_id: true },
      });

      quotation = { quotation_id: inserted.quotation_id };
    }

    // Exactly one canonical quotation per enquiry, enforced by the DB.
    if (!existing) {
      await tx.enquiry.update({
        where: { enquiry_id: enquiry.enquiry_id },
        data: { quotation_id: quotation.quotation_id },
      });
    }

    // Charges and milestones are replaced wholesale: the operator's list is
    // the truth, so a removed line must actually disappear.
    await tx.quotation_charges.deleteMany({ where: { quotation_id: quotation.quotation_id } });
    if (charges.length) {
      await tx.quotation_charges.createMany({
        data: charges.map((c) => ({ ...c, quotation_id: quotation.quotation_id, updated_at: new Date() })),
      });
    }

    await tx.quotation_milestones.deleteMany({ where: { quotation_id: quotation.quotation_id } });
    if (schedule.milestones.length) {
      await tx.quotation_milestones.createMany({
        data: schedule.milestones.map((m) => ({ ...m, quotation_id: quotation.quotation_id, updated_at: new Date() })),
      });
    }

    // Saving a rate moves the enquiry to QUOTE_READY (the status the
    // enquiries list renders as "Rate quoted"). The conditional update keeps
    // a concurrent send/confirm from being overwritten by this save.
    if (quoteReadyPath && quoteReadyPath.length > 0) {
      const last = quoteReadyPath[quoteReadyPath.length - 1];
      const claimed = await tx.enquiry.updateMany({
        where: { enquiry_id: enquiry.enquiry_id, status: enquiry.status },
        data: { status: last },
      });
      if (claimed.count > 0) {
        let previous = enquiry.status;
        for (const stage of quoteReadyPath) {
          await this._recordEvent(
            enquiry.enquiry_id,
            'STATUS_CHANGED',
            {
              message:
                stage === 'QUOTE_READY'
                  ? 'Final quote prepared'
                  : `Status updated to ${stage.replace(/_/g, ' ').toLowerCase()}`,
              metadata: { from: previous, to: stage },
            },
            tx,
          );
          previous = stage;
        }
      }
    }

    // Re-read inside the transaction so the returned object carries the
    // charges and milestones that were written a moment ago. Returning the
    // pre-write row would hand the caller an empty list while the database
    // holds the real one.
    return tx.quotations.findUnique({
      where: { quotation_id: quotation.quotation_id },
      include: QuotationService.QUOTATION_INCLUDE(),
    });
  }

  // =========================================================================
  // READ
  // =========================================================================

  /**
   * Read the persisted quotation. `null` when the enquiry has never been quoted.
   */
  async getQuotation(enquiryId) {
    await this.assertQuotableEnquiry(enquiryId);
    return this.loadQuotation(enquiryId);
  }

  /**
   * Customer-facing projection.
   *
   * This reuses the EXISTING visibility gate rather than inventing a second
   * rule: a quotation is only ever shown to the customer once it has been sent,
   * and even then the enquiry is still open. The caller has already proven
   * ownership via EnquiryService.assertCustomerAccess.
   *
   * @returns {object|null}
   */
  async getQuotationForCustomer(enquiry, { isVisibleToCustomer }) {
    const quotation = await this.loadQuotation(enquiry.enquiry_id);
    if (!quotation) return null;

    // THE GATE IS THE QUOTATION'S OWN PUBLISHED STATUS.
    //
    // A DRAFT or RATE_QUOTED quotation is never returned — the money simply is
    // not in the payload. SENT/CONVERTED means an authenticated admin
    // deliberately published it, which is exactly the same guarantee the legacy
    // enquiry-status gate provided, expressed against the new canonical source.
    //
    // The enquiry-status gate is still honoured when a caller passes it
    // explicitly, so the legacy behaviour cannot be widened by this method.
    const published = quotation.status === 'SENT' || quotation.status === 'CONVERTED';
    const notExplicitlyBlocked = isVisibleToCustomer !== false;
    if (!published || !notExplicitlyBlocked) return null;

    return {
      quotation_id: quotation.quotation_id,
      quotation_number: quotation.quotation_number,
      status: quotation.status,
      rate_type: quotation.rate_type,
      rate: quotation.rate,
      freight: quotation.freight,
      total_freight: quotation.total_freight,
      gst_type: quotation.gst_type,
      gst_percentage: quotation.gst_percentage,
      gst_amount: quotation.gst_amount,
      total_additional_charges: quotation.total_additional_charges,
      additional_charges_tax: quotation.additional_charges_tax,
      total_billing_amount: quotation.total_billing_amount,
      validity_days: quotation.validity_days,
      valid_until: quotation.valid_until,
      payment_schedule_type: quotation.payment_schedule_type,
      payment_schedule_label: SCHEDULE_LABELS[quotation.payment_schedule_type] || null,
      booking_amount: quotation.booking_amount,
      advance_after_loading_percentage: quotation.advance_after_loading_percentage,
      schedule_total: quotation.schedule_total,
      schedule_remaining: quotation.schedule_remaining,
      remarks: quotation.remarks,
      additional_charges: quotation.quotation_charges,
      milestones: quotation.quotation_milestones,
      quoted_at: quotation.quoted_at,
      sent_at: quotation.sent_at,
      confirmed_at: quotation.confirmed_at,
      // Explicit so the customer UI can never infer that receiving a quote
      // means an order exists.
      converted: quotation.status === 'CONVERTED',
    };
  }

  // =========================================================================
  // SEND  —  client document §2 "[Send Quotation]"
  // =========================================================================

  /**
   * Publish the PERSISTED quotation to the customer.
   *
   * Guarantees, in order:
   *   1. the enquiry exists and has not become an order
   *   2. a quotation exists
   *   3. it is not already converted
   *   4. the amounts are recalculated from the stored rows — the payload carries
   *      NO money at all, so an unsaved or client-side figure cannot be sent
   *   5. the status move is CLAIMED with a conditional update, so a
   *      double-click or two racing admins produce ONE send
   *
   * The enquiry is deliberately NOT advanced to an order: client document §2 —
   * "If the customer wants time, use Send Quotation and leave the enquiry open."
   *
   * @returns {Promise<{quotation: object, alreadySent: boolean}>}
   */
  async sendQuotation(enquiryId, admin = {}) {
    const enquiry = await this.assertQuotableEnquiry(enquiryId);
    const quotation = await this.loadQuotation(enquiryId);

    if (!quotation) {
      throw new NotFoundError({
        message: 'Save the quotation before sending it to the customer.',
      });
    }
    if (quotation.status === 'CONVERTED') {
      throw new ConflictError({
        message: 'This quotation has already been converted into an order.',
      });
    }
    if (quotation.total_billing_amount <= 0) {
      throw new ValidationError({ message: 'The quotation has no billing amount to send.' });
    }

    // Re-derive the amounts from the rows that are actually stored. If someone
    // edited the rows behind the service's back, the sent figures still match
    // what is on file rather than what the caller claimed.
    const charges = [...quotation.quotation_charges].sort((a, b) => a.sort_order - b.sort_order);
    const chargesTotal = round2(charges.reduce((sum, c) => sum + c.total, 0));
    const totals = QuotationService.calculateTotals({
      freight: quotation.freight,
      chargesTotal,
      additionalChargesTax: quotation.additional_charges_tax,
      gstPercentage: quotation.gst_percentage,
      gstType: quotation.gst_type,
    });

    if (quotation.status === 'SENT') {
      // Idempotent: a repeated send returns the same published quotation.
      return { quotation, alreadySent: true };
    }

    const now = new Date();

    // ── ONE TRANSACTION FOR THE WHOLE PUBLISH (Batch 2B, Phase 4) ───────────
    // Everything a "send" means happens together or not at all:
    //   1. the quotation claim (DRAFT/RATE_QUOTED → SENT),
    //   2. the enquiry's pricing axis (price_status SENT, quoted_at/quoted_by),
    //   3. the enquiry's OPERATIONAL advance to AWAITING_CUSTOMER_ACCEPTANCE,
    //   4. every timeline event, including the status walk.
    // Before this change steps 2–4 were separate write threads with separate
    // failure domains: a crash between them could leave a quotation marked SENT
    // with its timeline silent, or a timeline pointing at a send that never
    // landed. A failed send now writes NOTHING and changes NOTHING.
    const result = await this.prisma.$transaction(async (tx) => {
      const claim = await tx.quotations.updateMany({
        where: { quotation_id: quotation.quotation_id, status: { in: ['DRAFT', 'RATE_QUOTED'] } },
        data: {
          status: 'SENT',
          sent_at: now,
          sent_by_admin_id: admin.adminId ?? null,
          updated_by_admin_id: admin.adminId ?? null,
          // Re-persisted from the authoritative re-derivation.
          gst_amount: totals.gst_amount,
          total_additional_charges: totals.total_additional_charges,
          total_billing_amount: totals.total_billing_amount,
        },
      });

      if (claim.count === 0) {
        // Race: another send has just won. Nothing was written here; the caller
        // decides how to answer after re-reading.
        return { raceLost: true };
      }

      // The pricing axis reflects that a quote now exists.
      await tx.enquiry.updateMany({
        where: { enquiry_id: enquiryId },
        data: {
          price_status: 'SENT',
          quoted_at: quotation.quoted_at ?? now,
          quoted_by_admin_id: admin.adminId ?? quotation.quoted_by_admin_id ?? null,
        },
      });

      // ── THE OPERATIONAL ADVANCE (Batch 2B, Phase 4) ───────────────────────
      // Sending IS the customer-learn-the-price moment, so the enquiry moves to
      // AWAITING_CUSTOMER_ACCEPTANCE — the exact stage the whole acceptance
      // machinery (timeline, reservation release, `confirmOrder`) knows. "When
      // appropriate" is decided by the STATE MACHINE, not by this file:
      //   • the enquiry walks every legal stage between its current status and
      //     AWAITING_CUSTOMER_ACCEPTANCE, each hop validated with
      //     assertTransition() before anything is written;
      //   • a status already past the quote stage (CUSTOMER_ACCEPTED,
      //     CONFIRMED, closed) is left untouched — no backward move;
      //   • an unreachable target (no legal path, terminal state) does not
      //     refuse the PUBLISH — the document was genuinely sent and the
      //     pricing axis records it — it only refuses the STATUS MOVE, and no
      //     false "status changed" event is spun for it.
      const fresh = await tx.enquiry.findUnique({
        where: { enquiry_id: enquiryId },
        select: { status: true },
      });
      const statusPath = fresh ? shortestPath(fresh.status, 'AWAITING_CUSTOMER_ACCEPTANCE') : null;
      let advanced = false;
      if (statusPath && statusPath.length > 0) {
        let cursor = fresh.status;
        for (const next of statusPath) {
          assertTransition(cursor, next);
          cursor = next;
        }

        const last = statusPath[statusPath.length - 1];
        await tx.enquiry.update({
          where: { enquiry_id: enquiryId },
          data: { status: last },
        });
        advanced = true;

        // The walk is recorded, so the timeline is honest about how the
        // enquiry got here (QUOTED → AWAITING, not one silent jump).
        let previous = fresh.status;
        for (const stage of statusPath) {
          await this._recordEvent(enquiryId, 'STATUS_CHANGED', {
            message: stage === 'QUOTE_READY'
              ? 'Final quote prepared'
              : `Status updated to ${stage.replace(/_/g, ' ').toLowerCase()}`,
            metadata: { from: previous, to: stage },
          }, tx);
          previous = stage;
        }
      }

      await this._recordEvent(enquiryId, 'QUOTE_SENT', {
        message: `Quotation ${quotation.quotation_number} sent to the customer`,
        metadata: {
          quotation_id: quotation.quotation_id,
          total_billing_amount: totals.total_billing_amount,
          enquiry_status_after: statusPath && statusPath.length > 0
            ? statusPath[statusPath.length - 1]
            : fresh?.status || null,
        },
        customerVisible: true,
      }, tx);

      return { raceLost: false, advanced, statusAfter: statusPath && statusPath.length > 0 ? statusPath[statusPath.length - 1] : fresh?.status || null };
    });

    if (result.raceLost) {
      const current = await this.loadQuotation(enquiryId);
      if (current && current.status === 'SENT') {
        return { quotation: current, alreadySent: true };
      }
      throw new ConflictError({ message: 'This quotation changed while sending. Please refresh.' });
    }

    logger.info(
      { enquiryId, quotationId: quotation.quotation_id, adminId: admin.adminId, advanced: result.advanced },
      'quotation.sent',
    );

    return { quotation: await this.loadQuotation(enquiryId), alreadySent: false };
  }

  // =========================================================================
  // ADMIN-CREATED ENQUIRY → DIRECT BOOKING
  //
  // Website enquiries must still follow Send Quotation → customer acceptance.
  // An enquiry created by an authenticated admin is different: the operator is
  // already speaking to the customer, so "Save Rate & Create Booking" records
  // the rate and the customer's acceptance together, atomically.
  // =========================================================================

  /**
   * Save the rate AND convert the admin-created enquiry into exactly one
   * Booking in a single database transaction.
   *
   * @param {number} enquiryId
   * @param {object} input - the same quotation payload the Save button posts
   * @param {{adminId?:number, adminName?:string}} admin
   */
  async saveRateAndCreateBooking(enquiryId, input, admin = {}) {
    return this._adminDirectBooking(enquiryId, { input, admin });
  }

  /**
   * Confirm an already-saved quotation for an admin-created enquiry without
   * requiring a separate Send step. Used by the legacy "Confirm order" action
   * so an existing RATE_QUOTED row (e.g. BTB-2509) can be converted.
   */
  async confirmAdminCreatedQuotation(enquiryId, admin = {}) {
    return this._adminDirectBooking(enquiryId, { input: null, admin });
  }

  /**
   * THE ATOMIC ADMIN CONVERSION CORE.
   *
   * ORDER OF OPERATIONS (all inside one transaction):
   *   1. SELECT ... FOR UPDATE on the enquiry row — serialises double-submits.
   *   2. Re-read the enquiry + quotation inside the lock.
   *   3. Verify admin origin from PERSISTED state only (enquiries.source or the
   *      legacy ENQUIRY_CREATED event). A website enquiry is rejected here.
   *   4. If a Booking already exists, return it (idempotent replay).
   *   5. Save/reuse the quotation, recomputing every amount server-side.
   *   6. Create the Booking through the shared EnquiryService/BookingService.
   *   7. Link the reservation Trip or provision a PENDING vehicle trip.
   *   8. Write the immutable quotation snapshot, mark the quotation CONVERTED,
   *      advance the enquiry to CONFIRMED, and record the audit events.
   *
   * POST-COMMIT: one idempotent receivable ledger entry, the existing instant
   * Bill of Supply trigger, and the realtime fan-out. None of these can create
   * a second Booking.
   *
   * @private
   */
  async _adminDirectBooking(enquiryId, { input, admin }) {
    const id = Number(enquiryId);
    if (!Number.isInteger(id) || id <= 0) {
      throw new ValidationError({ message: 'Invalid enquiry id' });
    }
    if (!this.enquiryService) {
      throw new Error('QuotationService requires an enquiryService for direct booking.');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      // Row-level lock. A double-click / two racing admins now queue here; the
      // second one re-reads a booking_id that is already set and returns it
      // instead of creating a duplicate.
      await tx.$queryRaw`SELECT "enquiry_id" FROM "enquiries" WHERE "enquiry_id" = ${id} FOR UPDATE`;

      const enquiry = await tx.enquiry.findUnique({
        where: { enquiry_id: id },
        include: {
          booking: {
            select: {
              booking_id: true,
              booking_number: true,
              reference_code: true,
              status: true,
            },
          },
        },
      });
      if (!enquiry) throw new NotFoundError({ message: 'Enquiry not found' });

      const existingQuotation = await tx.quotations.findUnique({
        where: { enquiry_id: id },
        include: QuotationService.QUOTATION_INCLUDE(),
      });

      // ── Strict persisted-origin check ────────────────────────────────────
      // Never trusts a client-supplied `source`, `skipSendCheck` or role. Run
      // BEFORE the idempotent replay so a website-originated enquiry can never
      // use the admin direct-booking endpoint at all.
      const adminCreated = await this.enquiryService.isAdminCreatedEnquiry(enquiry, tx);
      if (!adminCreated) {
        throw new ConflictError({
          message:
            'This enquiry came from the website. Send the quotation and let the customer accept it — only admin-created enquiries can be booked directly.',
        });
      }

      // ── Idempotent replay ────────────────────────────────────────────────
      if (enquiry.booking_id) {
        const booking =
          enquiry.booking ||
          (await tx.booking.findUnique({
            where: { booking_id: enquiry.booking_id },
            select: {
              booking_id: true,
              booking_number: true,
              reference_code: true,
              status: true,
            },
          }));
        return { enquiry, booking, quotation: existingQuotation, alreadyBooked: true };
      }

      if (existingQuotation && existingQuotation.status === 'CONVERTED') {
        throw new ConflictError({
          message:
            'This quotation is marked converted but has no linked booking. Please contact support before retrying.',
        });
      }

      // ── Save the rate, or reuse the persisted one ────────────────────────
      let quotation;
      if (input) {
        const prepared = this._prepareQuotation(enquiry, input, admin, existingQuotation);
        quotation = await this._persistQuotation(tx, {
          enquiry,
          existing: existingQuotation,
          prepared,
          admin,
          input,
        });
      } else {
        if (!existingQuotation) {
          throw new NotFoundError({
            message: 'Save the quotation before confirming it.',
          });
        }
        quotation = existingQuotation;
      }

      const finalPrice = round2(quotation.total_billing_amount);
      if (!(finalPrice > 0)) {
        throw new ValidationError({
          message: 'The quotation has no billing amount to confirm.',
        });
      }

      // The save above may have advanced the enquiry to QUOTE_READY. Re-read
      // the authoritative status so the conversion path and its events start
      // from where the row actually is.
      const fresh = await tx.enquiry.findUnique({
        where: { enquiry_id: id },
        select: { status: true, accepted_at: true },
      });
      const fromStatus = fresh?.status || enquiry.status;

      const path = shortestPath(fromStatus, 'CONFIRMED');
      if (!path) {
        throw new ConflictError({
          message: `This enquiry cannot be confirmed from its current status (${fromStatus}).`,
        });
      }
      let cursor = fromStatus;
      for (const next of path) {
        assertTransition(cursor, next);
        cursor = next;
      }

      const now = new Date();

      // ── ONE Booking, through the existing shared service ────────────────
      const booking = await this.enquiryService.createAcceptedBookingForEnquiry(
        enquiry,
        finalPrice,
        {
          tx,
          admin,
          confirmationSource: 'ADMIN',
          invoicePolicy: 'DEFER',
        }
      );

      // ── ONE Trip: reuse the reservation, else vehicle-pending ───────────
      // The reservation trip already carries the vehicle/driver the operator
      // assigned before quoting. If none exists, the shared provisioning
      // service creates the normal PENDING "waiting for vehicle" trip.
      const linked = await tx.trip.updateMany({
        where: { enquiry_id: id, booking_id: null },
        data: { booking_id: booking.booking_id, status: 'ASSIGNED', updated_at: now },
      });
      if (linked.count === 0) {
        await this.enquiryService.tripProvisioning.ensureTripForBooking(
          booking.booking_id,
          { tx, sourceType: 'MANUAL', actorId: admin.adminId ?? null }
        );
      }

      // ── Immutable financial snapshot for operational execution ──────────
      await tx.booking_quotation_snapshots.upsert({
        where: { booking_id: booking.booking_id },
        create: {
          booking_id: booking.booking_id,
          quotation_id: quotation.quotation_id,
          rate_type: quotation.rate_type,
          rate: quotation.rate,
          freight: quotation.freight,
          total_freight: quotation.total_freight,
          gst_type: quotation.gst_type,
          gst_percentage: quotation.gst_percentage,
          gst_amount: quotation.gst_amount,
          total_additional_charges: quotation.total_additional_charges,
          additional_charges_tax: quotation.additional_charges_tax,
          total_billing_amount: quotation.total_billing_amount,
          validity_days: quotation.validity_days,
          payment_schedule_type: quotation.payment_schedule_type,
          schedule_total: quotation.schedule_total,
          schedule_remaining: quotation.schedule_remaining,
        },
        update: {},
      });

      // ── Quotation becomes the agreed, converted document ────────────────
      const converted = await tx.quotations.update({
        where: { quotation_id: quotation.quotation_id },
        data: {
          status: 'CONVERTED',
          confirmed_at: now,
          confirmed_total_billing_amount: finalPrice,
          updated_by_admin_id: admin.adminId ?? null,
        },
        include: QuotationService.QUOTATION_INCLUDE(),
      });

      // ── Enquiry becomes the confirmed order ─────────────────────────────
      const updated = await tx.enquiry.update({
        where: { enquiry_id: id },
        data: {
          status: 'CONFIRMED',
          booking_id: booking.booking_id,
          final_quoted_price: finalPrice,
          quote_remarks: quotation.remarks ?? null,
          price_status: 'ACCEPTED',
          accepted_at: fresh?.accepted_at || now,
          confirmed_at: now,
        },
      });

      // ── Audit trail: every hop is recorded, no silent jump ──────────────
      let previous = fromStatus;
      for (const stage of path) {
        await this._recordEvent(
          id,
          'STATUS_CHANGED',
          {
            message:
              stage === 'QUOTE_READY'
                ? 'Final quote prepared'
                : `Status updated to ${stage.replace(/_/g, ' ').toLowerCase()}`,
            metadata: { from: previous, to: stage },
          },
          tx
        );
        previous = stage;
      }

      if (input) {
        await this._recordEvent(
          id,
          'QUOTATION_SAVED',
          {
            message: `Quotation ${quotation.quotation_number} saved — total billing amount ₹${converted.total_billing_amount.toLocaleString('en-IN')}`,
            metadata: {
              quotation_id: quotation.quotation_id,
              total_billing_amount: converted.total_billing_amount,
              schedule_total: converted.schedule_total,
            },
            customerVisible: false,
          },
          tx
        );
      }

      await this._recordEvent(
        id,
        'CUSTOMER_ACCEPTED',
        {
          message: `Customer accepted quotation ${quotation.quotation_number} on the call — booking ${booking.booking_number} created`,
          metadata: {
            final_quoted_price: finalPrice,
            booking_id: booking.booking_id,
            booking_number: booking.booking_number,
            confirmation_source: 'ADMIN',
          },
          customerVisible: true,
        },
        tx
      );

      await this._recordEvent(
        id,
        'BOOKING_CREATED',
        {
          message: `Booking ${booking.booking_number} created`,
          metadata: {
            booking_id: booking.booking_id,
            booking_number: booking.booking_number,
          },
          customerVisible: true,
        },
        tx
      );

      await this._recordEvent(
        id,
        'QUOTATION_CONFIRMED',
        {
          message: `Quotation ${quotation.quotation_number} confirmed — order ${booking.booking_number} created`,
          metadata: {
            quotation_id: quotation.quotation_id,
            booking_id: booking.booking_id,
            booking_number: booking.booking_number,
            total_billing_amount: finalPrice,
          },
          customerVisible: true,
        },
        tx
      );

      return { enquiry: updated, booking, quotation: converted, alreadyBooked: false };
    }, {
      // This conversion performs the quotation write, Booking creation, Trip
      // provisioning and the full audit trail in ONE transaction. On a remote
      // Postgres (Neon) that legitimately takes more than Prisma's 5s default;
      // the extended timeout keeps the all-or-nothing guarantee instead of
      // expiring mid-conversion.
      timeout: 60000,
      maxWait: 15000,
    });

    // ── COMMITTED ──────────────────────────────────────────────────────────
    // Everything below is idempotent and can never create a second Booking.

    await this._ensureBookingLedger(result.booking, result.quotation, admin);

    if (!result.alreadyBooked && result.booking && result.booking.booking_id) {
      setImmediate(() => {
        this.autoBilling
          .triggerInstantBillAndWhatsApp({
            bookingId: result.booking.booking_id,
            triggerSource: 'RATE_ACCEPTANCE',
            admin: { adminId: admin.adminId, adminName: admin.adminName },
          })
          .catch((err) => {
            logger.error(
              { err: err.message, bookingId: result.booking.booking_id },
              'auto_billing.admin_direct_booking_failed'
            );
          });
      });
    }

    try {
      await this.enquiryService._broadcastAfterChange(id, 'booking:confirmed');
    } catch (err) {
      logger.warn(
        { err: err.message, enquiryId: id },
        'quotation.admin_direct_realtime_failed'
      );
    }

    logger.info(
      {
        enquiryId: id,
        quotationId: result.quotation?.quotation_id ?? null,
        bookingId: result.booking?.booking_id ?? null,
        alreadyBooked: result.alreadyBooked,
        adminId: admin.adminId ?? null,
      },
      result.alreadyBooked
        ? 'quotation.admin_direct_booking_replay'
        : 'quotation.admin_direct_booking_created'
    );

    return {
      ...result,
      alreadyConfirmed: Boolean(result.alreadyBooked),
      alreadyBooked: Boolean(result.alreadyBooked),
    };
  }

  // =========================================================================
  // CONFIRM ORDER  —  client document §3 "PARTY CONFIRMS"
  // =========================================================================


  /**
   * Confirm the order from the quotation and convert the enquiry into exactly
   * one Booking.
   *
   * DELEGATES TO THE EXISTING, ALREADY-SECURED ACCEPTANCE PATH
   *   EnquiryService.customerAccept() is the repository's canonical, idempotent
   *   conversion: it atomically claims the status transition with a conditional
   *   update, creates exactly one Booking, links it back to the enquiry via the
   *   unique `booking_id`, and releases the claim if booking creation fails.
   *
   *   Phase B does NOT re-implement any of that and does NOT create a second
   *   order-confirmation mechanism. This method only:
   *     1. verifies the quotation is publishable and current
   *     2. takes the booking price from the PERSISTED quotation
   *     3. calls the existing acceptance path once
   *     4. records the financial snapshot + marks the quotation CONVERTED
   *
   * IDEMPOTENT
   *   If the enquiry already has a Booking, the existing path returns
   *   `alreadyAccepted` and no second order is created. Retrying this endpoint
   *   is safe.
   *
   * @param {number} enquiryId
   * @param {{user?:object, sessionKey?:string, admin?:object, reason?:string}} ctx
   */
  async confirmOrder(enquiryId, ctx = {}) {
    const enquiry = await this.assertQuotableEnquiry(enquiryId);
    const quotation = await this.loadQuotation(enquiryId);

    // Already converted: return the existing Booking (200) instead of a 409 or
    // a duplicate. This also covers the case where the Booking exists but the
    // quotation row could not be loaded.
    if (enquiry.booking_id) {
      const booking = await this.prisma.booking.findUnique({
        where: { booking_id: enquiry.booking_id },
        select: {
          booking_id: true,
          booking_number: true,
          reference_code: true,
          status: true,
        },
      });
      if (!booking) {
        throw new ConflictError({
          message:
            'This enquiry is linked to a booking that could not be found. Please contact support.',
        });
      }
      if (quotation) await this._ensureBookingLedger(booking, quotation, ctx.admin);
      return {
        enquiry,
        booking,
        quotation,
        alreadyConfirmed: true,
        alreadyBooked: true,
      };
    }

    if (!quotation) {
      throw new NotFoundError({ message: 'There is no quotation to confirm.' });
    }

    // ADMIN-CREATED ENQUIRIES — direct confirmation.
    //
    // An operator created this enquiry and took the customer's acceptance on
    // the call. Both RATE_QUOTED (saved, never sent) and SENT (QUOTE_SENT,
    // awaiting customer acceptance) are valid starting points for the atomic
    // admin conversion; a stale page must not need a separate Send step.
    // Origin is verified from persisted DB state inside the conversion; a
    // website enquiry still hits the unsent guard below.
    if (
      this.enquiryService &&
      ['RATE_QUOTED', 'SENT'].includes(quotation.status) &&
      (await this.enquiryService.isAdminCreatedEnquiry(enquiry))
    ) {
      return this.confirmAdminCreatedQuotation(enquiryId, ctx.admin || {});
    }

    // The legacy Confirm Order action is only allowed after a quotation has
    // been published. The Give Rate screen offers "Confirm order" as a direct
    // action for an operator taking the customer's confirmation on the call,
    // so its dedicated endpoint passes `allowUnsent: true`.
    if (
      quotation.status !== 'SENT' &&
      quotation.status !== 'CONVERTED' &&
      !(ctx.allowUnsent && quotation.status === 'RATE_QUOTED')
    ) {
      throw new ConflictError({
        message: 'This quotation has not been sent yet. Send it to the customer first.',
      });
    }

    // Already an order → the existing path's own idempotency handles it and
    // returns the original Booking. No duplicate is possible. The ledger
    // assertion runs again so a confirmation whose ledger write failed can be
    // repaired by a retry without creating a second booking.
    if (quotation.status === 'CONVERTED' && enquiry.booking_id) {
      const booking = await this.prisma.booking.findUnique({
        where: { booking_id: enquiry.booking_id },
        select: {
          booking_id: true,
          booking_number: true,
          reference_code: true,
          status: true,
        },
      });
      if (booking) await this._ensureBookingLedger(booking, quotation, ctx.admin);
      const fresh = await this.assertQuotableEnquiry(enquiryId);
      return { enquiry: fresh, booking, quotation, alreadyConfirmed: true };
    }

    // Direct confirmation: the operator saved a rate and the customer agreed on
    // the call. Publish the persisted quotation first (it is now the document
    // the customer is being confirmed against) without requiring a separate
    // Send action.
    if (quotation.status === 'RATE_QUOTED') {
      const now = new Date();
      await this.prisma.quotations.update({
        where: { quotation_id: quotation.quotation_id },
        data: {
          status: 'SENT',
          sent_at: now,
          sent_by_admin_id: ctx.admin?.adminId ?? null,
          updated_by_admin_id: ctx.admin?.adminId ?? null,
        },
      });
      quotation.status = 'SENT';
      quotation.sent_at = now;
    }

    if (!this.enquiryService) {
      throw new Error('QuotationService requires an enquiryService to confirm an order.');
    }

    // The existing path reads `enquiries.final_quoted_price` for the booking
    // price. We set it from the PERSISTED quotation — never from the request
    // body — so the order is always worth exactly what the customer was sent.
    const billingAmount = round2(quotation.total_billing_amount);

    await this.prisma.enquiry.update({
      where: { enquiry_id: enquiryId },
      data: {
        final_quoted_price: billingAmount,
        quote_remarks: quotation.remarks ?? null,
        price_status: 'QUOTED',
      },
    });

    const fresh = await this.prisma.enquiry.findUnique({
      where: { enquiry_id: enquiryId },
      select: { status: true },
    });

    // Bring the enquiry to AWAITING_CUSTOMER_ACCEPTANCE — the only state the
    // existing customerAccept() accepts from.
    //
    // WHY NOT adminSendQuote()?
    //   The legacy send path refuses to publish unless a vehicle AND a driver
    //   are already committed (EnquiryStateMachine.hasRequiredAssignment:
    //   "a price for a load with no truck is not a quotation the company can
    //   honour").
    //
    //   That rule CONTRADICTS the client document, whose workflow is
    //       ORDER CONFIRMED → WAITING FOR VEHICLE → VEHICLE HIRED
    //   i.e. the vehicle is sourced AFTER the order is confirmed. Requiring a
    //   truck before an order may exist would deadlock the client's workflow.
    //
    //   We therefore do NOT weaken hasRequiredAssignment(); it still governs the
    //   legacy path exactly as before. Instead we advance the status HERE using
    //   the SAME state machine and the SAME atomic conditional-claim pattern:
    //     • the transition is validated with assertTransition(), so an illegal
    //       jump is still impossible;
    //     • the write is a conditional updateMany, so two concurrent confirms
    //       cannot both win;
    //     • the conversion itself is still performed by the untouched,
    //       already-secured customerAccept().
    const path = shortestPath(fresh.status, 'AWAITING_CUSTOMER_ACCEPTANCE');
    if (!path) {
      throw new ConflictError({
        message: `This enquiry cannot reach the customer-acceptance stage from its current status (${fresh.status}).`,
      });
    }

    if (path.length > 0) {
      // Validate EVERY hop against the state machine before writing anything,
      // so no intermediate status is silently skipped.
      let cursor = fresh.status;
      for (const next of path) {
        assertTransition(cursor, next);
        cursor = next;
      }

      const last = path[path.length - 1];
      const claim = await this.prisma.enquiry.updateMany({
        where: { enquiry_id: enquiryId, status: fresh.status },
        data: { status: last },
      });
      if (claim.count === 0) {
        throw new ConflictError({
          message: 'This enquiry changed while confirming. Please refresh and try again.',
        });
      }
    }

    // ONE conversion core. EnquiryService.adminConfirmOrder() and
    // EnquiryService.customerAccept() both delegate to the same private
    // _convertEnquiryToOrder(), so there is exactly one order-creation
    // implementation with one atomic claim and one unique booking.
    const result = await this.enquiryService.adminConfirmOrder(enquiryId, {
      adminId: ctx.admin?.adminId ?? null,
      adminName: ctx.admin?.adminName ?? 'Bihar Transport Admin',
    });

    const booking = result.booking;

    // Freeze the agreed money and snapshot it onto the order. This is a
    // SNAPSHOT for operational execution — the Quotation remains the
    // commercial record.
    if (booking && booking.booking_id) {
      await this.prisma.$transaction(async (tx) => {
        await tx.booking_quotation_snapshots.upsert({
          where: { booking_id: booking.booking_id },
          create: {
            booking_id: booking.booking_id,
            quotation_id: quotation.quotation_id,
            rate_type: quotation.rate_type,
            rate: quotation.rate,
            freight: quotation.freight,
            total_freight: quotation.total_freight,
            gst_type: quotation.gst_type,
            gst_percentage: quotation.gst_percentage,
            gst_amount: quotation.gst_amount,
            total_additional_charges: quotation.total_additional_charges,
            additional_charges_tax: quotation.additional_charges_tax,
            total_billing_amount: quotation.total_billing_amount,
            validity_days: quotation.validity_days,
            payment_schedule_type: quotation.payment_schedule_type,
            schedule_total: quotation.schedule_total,
            schedule_remaining: quotation.schedule_remaining,
          },
          update: {},
        });

        await tx.quotations.update({
          where: { quotation_id: quotation.quotation_id },
          data: {
            status: 'CONVERTED',
            confirmed_at: new Date(),
            confirmed_total_billing_amount: quotation.total_billing_amount,
          },
        });

        // Sync enquiry.price_status to ACCEPTED when quotation is converted
        await tx.enquiry.update({
          where: { enquiry_id: enquiryId },
          data: { price_status: 'ACCEPTED' },
        });
      });

      await this._recordEvent(enquiryId, 'QUOTATION_CONFIRMED', {
        message: `Quotation ${quotation.quotation_number} confirmed — order ${booking.booking_number} created`,
        metadata: {
          quotation_id: quotation.quotation_id,
          booking_id: booking.booking_id,
          booking_number: booking.booking_number,
          total_billing_amount: quotation.total_billing_amount,
        },
        customerVisible: true,
      });

      logger.info(
        {
          enquiryId,
          quotationId: quotation.quotation_id,
          bookingId: booking.booking_id,
          alreadyAccepted: Boolean(result.alreadyAccepted),
        },
        'quotation.confirmed_order',
      );

      // Trigger instant Bill of Supply + WhatsApp (non-blocking, fire-and-forget)
      // This runs AFTER the transaction commits so the invoice can be created
      setImmediate(() => {
        this.autoBilling.triggerInstantBillAndWhatsApp({
          bookingId: booking.booking_id,
          triggerSource: 'RATE_ACCEPTANCE',
          admin: { adminId: ctx.admin?.adminId, adminName: ctx.admin?.adminName },
        }).catch(err => {
          logger.error({ err: err.message, bookingId: booking.booking_id }, 'auto_billing.rate_acceptance_failed');
        });
      });
    }

    // ONE idempotent ledger entry per confirmed booking, keyed by the booking
    // id. This records the agreed receivable; it is not a cash receipt and it
    // never touches the payment-allocation totals.
    await this._ensureBookingLedger(booking, quotation, ctx.admin);

    return {
      enquiry: result.enquiry,
      booking,
      quotation: await this.loadQuotation(enquiryId),
      alreadyConfirmed: Boolean(result.alreadyAccepted),
    };
  }

  /**
   * Ensure the confirmed order has exactly ONE financial ledger entry.
   *
   * Anchor: TripFinancial is unique by booking_id, and FinancialTransaction's
   * idempotency_key is unique. A retry therefore reuses both the per-booking
   * financial anchor and the single ADJUSTMENT row instead of posting again.
   *
   * Classification: ADJUSTMENT / DEBIT / PENDING. It is a receivable memo for
   * the confirmed quotation amount, deliberately NOT a CUSTOMER_PAYMENT (which
   * the finance reporting layer treats as cash received).
   *
   * @private
   */
  async _ensureBookingLedger(booking, quotation, admin = {}) {
    if (!booking || !booking.booking_id) return null;

    const amount = round2(quotation?.total_billing_amount ?? booking.final_price ?? 0);
    if (!(amount > 0)) return null;

    const reference =
      booking.reference_code || booking.booking_number || booking.booking_reference || null;
    const idempotencyKey = `booking-confirmed:${reference || booking.booking_id}`;

    try {
      return await ensureBookingConfirmedLedger({
        prisma: this.prisma,
        booking,
        amount,
        quotation,
        admin,
      });
    } catch (err) {
      logger.error(
        { err: err.message, bookingId: booking.booking_id, idempotencyKey },
        'quotation.confirmed_ledger_failed',
      );
      throw err;
    }
  }

  // =========================================================================
  // INTERNAL — audit
  // =========================================================================

  /**
   * Write an EnquiryEvent when the audit architecture is available.
   * Never fatal: a missing event must not fail a commercial operation.
   */
  async _recordEvent(enquiryId, eventType, { message, metadata, customerVisible = false }, tx = null) {
    /**
     * TWO FAILURE POLICIES, AND WHY THEY DIFFER (Batch 2B, Phase 4)
     *
     *   With a `tx`: the caller is mid-transaction — the status change this
     *   event describes is being written in the SAME transaction. An event
     *   write that throws MUST propagate so the whole thing rolls back —
     *   a failed transition must never leave a success event behind, and a
     *   reached status must never lack its event. Swallowing here would
     *   re-create exactly the inconsistency the transaction exists to remove.
     *
     *   Without a `tx`: the fire-and-forget audit notifications that used to
     *   run best-effort keep that behavior. A logging hiccup never blocks a
     *   save, and there is no state change it is supposed to be atomically
     *   tied to.
     */
    try {
      const eventService = require('./EnquiryEventService');
      const svc = eventService.default || eventService;
      const add = svc.addEvent || (svc.instance && svc.instance.addEvent);
      if (typeof add === 'function') {
        await add.call(svc, {
          enquiryId,
          eventType,
          actorType: 'ADMIN',
          message,
          metadata,
          customerVisible,
        }, tx);
      }
    } catch (err) {
      if (tx) throw err; // inside a transaction — roll the state change back
      logger.warn({ err: err.message, enquiryId, eventType }, 'quotation.event_write_failed');
    }
  }
}

module.exports = QuotationService;
module.exports.round2 = round2;
module.exports.SCHEDULE_LABELS = SCHEDULE_LABELS;
