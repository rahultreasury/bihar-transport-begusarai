/**
 * CanonicalFinancialService
 * Single source of truth for ALL financial calculations in the system.
 *
 * This service consolidates duplicate calculation logic from:
 * - TripFinancialCalculationService
 * - TripFinancialService
 * - TripTransactionService
 *
 * All financial values are derived from FinancialTransaction records.
 * No other source of truth is used.
 *
 * BUSINESS RULES:
 * - Customer/Client payments are CREDIT (money in to BT)
 * - Owner/Driver advances are DEBIT (money out from BT)
 * - Owner/Driver settlements are DEBIT (money out from BT)
 * - Customer Due = Freight - Total Customer/Client Payments
 * - Owner Due = Owner Share - Owner Advances - Owner Settlements
 * - Driver Due = Driver Agreed Pay - Driver Advances - Driver Settlements
 * - Expenses are EXCLUDED from trip financial calculations
 */

const { prisma: defaultPrisma } = require('../config/prisma');
const money = require('./finance/money');
const commissionPolicy = require('../config/commissionPolicy');
const CommissionCalculator = require('./CommissionCalculator');
const TripInvoiceService = require('./TripInvoiceService');
const { ValidationError, NotFoundError } = require('../utils/AppError');

// Enum values the transaction search box matches exactly (case-insensitive).
// Enum columns cannot use `contains`, so a term that names a known enum value
// is matched with equality instead.
const TRANSACTION_TYPE_SEARCH_VALUES = [
  'CUSTOMER_PAYMENT', 'DRIVER_ADVANCE', 'FUEL_ADVANCE', 'OWNER_ADVANCE',
  'DRIVER_SETTLEMENT', 'OWNER_SETTLEMENT', 'COMMISSION', 'ADJUSTMENT',
  'REFUND', 'CLIENT_PAYMENT', 'TRIP_EXPENSE', 'EXPENSE_REIMBURSEMENT', 'REVERSAL',
];
const TRANSACTION_PARTY_SEARCH_VALUES = [
  'BIHAR_TRANSPORT', 'CUSTOMER', 'CLIENT', 'TRANSPORT_OWNER', 'DRIVER', 'VENDOR', 'OTHER',
];

class CanonicalFinancialService {
  constructor(options = {}) {
    this.prisma = options.prisma || defaultPrisma;
  }

  // ============================================================
  // TRANSACTION AGGREGATION (single source of truth)
  // ============================================================

  /**
   * Does this row represent money that actually stayed in the books?
   *
   * PHASE 7 — WHY ONLY TWO STATUSES ARE EXCLUDED
   *   `PaymentStatus` is PENDING | PARTIAL | PAID | CANCELLED | REFUNDED, and
   *   the aggregation used to ignore the column entirely, so a payment the
   *   user had cancelled or refunded still counted as cash collected.
   *
   *   Only CANCELLED and REFUNDED are excluded. They are the two states that
   *   unambiguously mean the money did not stay. PENDING and PARTIAL are
   *   deliberately still counted, because the client has NOT defined their
   *   treatment and silently re-classifying them would move balances that
   *   exist today — including a real OWNER_SETTLEMENT row on the live
   *   database. Excluding them would quietly re-open the vendor side, which
   *   this phase must never do.
   *
   * @param {Object} tx
   * @returns {boolean}
   */
  _isLiveMoney(tx) {
    return tx.status !== 'CANCELLED' && tx.status !== 'REFUNDED';
  }

  /**
   * Parse the JSON payload stored in FinancialTransaction.metadata.
   *
   * `metadata` is a TEXT column holding a JSON string. A row written by an
   * older path (or hand-edited) may not be valid JSON, and a single bad row
   * must never throw inside a balance calculation.
   *
   * @param {string|null|undefined} raw
   * @returns {Object|null}
   */
  _parseMetadata(raw) {
    if (raw == null) return null;
    if (typeof raw === 'object') return raw;
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }

  /**
   * Aggregate financial values from FinancialTransaction records.
   * This is the ONLY place where transaction aggregation happens.
   *
   * @param {Array} transactions - FinancialTransaction records
   * @returns {Object} Aggregated values
   */
  _aggregateTransactions(transactions) {
    const result = {
      totalDriverAdvances: 0,
      totalFuelAdvances: 0,
      totalOwnerAdvances: 0,
      totalCustomerPayments: 0,
      totalClientPayments: 0,
      totalOwnerSettlements: 0,
      totalDriverSettlements: 0,
      totalExpenses: 0,
      totalCommission: 0,
    };

    // PHASE 7 — reversals. The repository ALREADY writes a REVERSAL row with
    // the opposite direction (TripTransactionService.createReversal), but the
    // switch below had no REVERSAL case, so a reversed customer payment kept
    // counting as collected forever. That is a direct contradiction: the
    // persisted ledger said "money given back" while the balance said
    // "money received".
    //
    // A REVERSAL row does not repeat the original's type, so it is resolved
    // against the original it points at — by `original_transaction_id` first,
    // then by `reference_number`, which is the same reconciliation key the
    // idempotency index uses. Anything we cannot resolve is left alone rather
    // than guessed at, and the result is floored at zero so a reversal can
    // never manufacture a negative receivable.
    const byId = new Map();
    for (const tx of transactions) {
      if (tx && tx.transaction_id != null) byId.set(Number(tx.transaction_id), tx);
    }

    const reversalsByReference = new Map();
    for (const tx of transactions) {
      if (!tx || tx.transaction_type !== 'REVERSAL') continue;
      const meta = this._parseMetadata(tx.metadata);
      const originalId = Number(meta?.original_transaction_id);
      let original = Number.isFinite(originalId) ? byId.get(originalId) : null;
      if (!original && tx.reference_number) {
        const bucket = reversalsByReference.get(tx.reference_number) || [];
        bucket.push(tx);
        reversalsByReference.set(tx.reference_number, bucket);
        continue;
      }
      if (original) this._applyReversal(result, original, tx);
    }

    // Second pass: reversals that could not be resolved by id are matched to
    // a customer payment carrying the same reference.
    for (const [reference, pending] of reversalsByReference.entries()) {
      for (const reversal of pending) {
        const original = transactions.find(
          (t) =>
            t &&
            t.transaction_type !== 'REVERSAL' &&
            t.reference_number === reference &&
            (t.transaction_type === 'CUSTOMER_PAYMENT' || t.transaction_type === 'CLIENT_PAYMENT')
        );
        if (original) this._applyReversal(result, original, reversal);
      }
    }

    for (const tx of transactions) {
      if (!tx) continue;
      if (tx.transaction_type === 'REVERSAL') continue; // already applied above
      if (!this._isLiveMoney(tx)) continue;

      const amount = tx.amount || 0;

      switch (tx.transaction_type) {
        case 'DRIVER_ADVANCE':
          result.totalDriverAdvances += amount;
          break;
        case 'FUEL_ADVANCE':
          result.totalFuelAdvances += amount;
          break;
        case 'OWNER_ADVANCE':
          result.totalOwnerAdvances += amount;
          break;
        case 'CUSTOMER_PAYMENT':
          if (tx.direction === 'CREDIT') {
            result.totalCustomerPayments += amount;
          }
          break;
        case 'CLIENT_PAYMENT':
          if (tx.direction === 'CREDIT') {
            result.totalClientPayments += amount;
          }
          break;
        case 'OWNER_SETTLEMENT':
          result.totalOwnerSettlements += amount;
          break;
        case 'DRIVER_SETTLEMENT':
          result.totalDriverSettlements += amount;
          break;
        case 'TRIP_EXPENSE':
          result.totalExpenses += amount;
          break;
        case 'COMMISSION':
          result.totalCommission += amount;
          break;
      }
    }

    // Floor every bucket at zero: a reversal can only ever give money back,
    // never create a receivable that the ledger does not support.
    for (const key of Object.keys(result)) {
      if (result[key] < 0) result[key] = 0;
    }

    return result;
  }

  /**
   * Subtract a reversed transaction from the matching aggregate bucket.
   * @private
   */
  _applyReversal(result, original, reversal) {
    if (!this._isLiveMoney(reversal)) return;
    const amount = reversal.amount || original.amount || 0;
    switch (original.transaction_type) {
      case 'CUSTOMER_PAYMENT':
        result.totalCustomerPayments -= amount;
        break;
      case 'CLIENT_PAYMENT':
        result.totalClientPayments -= amount;
        break;
      case 'DRIVER_ADVANCE':
        result.totalDriverAdvances -= amount;
        break;
      case 'FUEL_ADVANCE':
        result.totalFuelAdvances -= amount;
        break;
      case 'OWNER_ADVANCE':
        result.totalOwnerAdvances -= amount;
        break;
      case 'OWNER_SETTLEMENT':
        result.totalOwnerSettlements -= amount;
        break;
      case 'DRIVER_SETTLEMENT':
        result.totalDriverSettlements -= amount;
        break;
      case 'TRIP_EXPENSE':
        result.totalExpenses -= amount;
        break;
      case 'COMMISSION':
        result.totalCommission -= amount;
        break;
      default:
        break;
    }
  }

  // ============================================================
  // TRIP FINANCIAL CALCULATION
  // ============================================================

  /**
   * Calculate complete financial summary for a trip.
   * All values derived from FinancialTransaction records.
   *
   * @param {number} tripId - Trip ID
   * @returns {Promise<Object>} Complete financial summary
   */
  async calculateTripFinancials(tripId) {
    const trip = await this.prisma.trip.findUnique({
      where: { trip_id: tripId },
      include: {
        financialTransactions: true,
        payments: true,
        client: { select: { client_id: true, company_name: true } },
        driver: { select: { driver_id: true, driver_name: true } },
        transportOwner: { select: { owner_id: true, owner_name: true } },
        vehicleHire: {
          select: {
            hire_id: true,
            gross_hire: true,
            commission_amount: true,
            commission_type: true,
            commission_rate: true,
            net_vendor_payable: true,
            status: true,
          },
        },
      },
    });

    if (!trip) {
      throw new NotFoundError('Trip not found');
    }

    return this._computeTripFinancials(trip);
  }

  /**
   * Compute trip financials from a trip object with transactions.
   * @param {Object} trip - Prisma trip row with financialTransactions
   * @returns {Object} Financial summary
   */
  _computeTripFinancials(trip) {
    const freightAmount = money.fromPaise(money.toPaise(trip.freight_amount || 0));
    const driverAgreedPay = money.fromPaise(money.toPaise(trip.driver_payment || 0));

    // ── BILLING SOURCE (§2) ────────────────────────────────────────────────
    // Customer billing total comes from the latest non-cancelled invoice
    // (final_price is the authoritative amount column). When no invoice
    // exists, the trip's own freight_amount is unbilled revenue — shown
    // separately so management can identify revenue not yet invoiced.
    const invoices = (trip.invoices || []).filter(
      (inv) => inv && inv.status !== 'CANCELLED'
    );
    const latestInvoice = invoices.length
      ? invoices.reduce((a, b) => {
          const da = a.invoice_date ? new Date(a.invoice_date).getTime() : 0;
          const db = b.invoice_date ? new Date(b.invoice_date).getTime() : 0;
          return db > da ? b : a;
        })
      : null;
    const billedAmount = latestInvoice ? money.fromPaise(money.toPaise(latestInvoice.final_price || 0)) : 0;
    const unbilledFreight = money.max(0, money.sub(freightAmount, billedAmount));
    const invoiceStatus = latestInvoice ? latestInvoice.payment_status : null;
    const invoiceNumber = latestInvoice ? latestInvoice.invoice_number : null;

    // Commission: compute net vendor payable as gross hire − commission.
    // Never trust the stored net_vendor_payable column directly — it may have
    // been written before commission was applied, or may disagree with the
    // stored commission amount. The identity gross − commission ≡ net must
    // hold by construction, not by stored data.
    let btCommission, ownerShare, commissionRate, commissionType;
    const vehicleHire = trip.vehicleHire;
    if (vehicleHire) {
      const grossHire = money.fromPaise(money.toPaise(vehicleHire.gross_hire || trip.freight_amount || 0));
      btCommission = money.fromPaise(money.toPaise(vehicleHire.commission_amount || 0));
      ownerShare = money.max(0, money.sub(grossHire, btCommission));
      commissionRate = Number(vehicleHire.commission_rate) || 0;
      commissionType = vehicleHire.commission_type;
    } else {
      // Fall back to computing from freight_amount (legacy path)
      const derived = CommissionCalculator.deriveCommission({ trip });
      btCommission = derived.commissionAmount;
      ownerShare = derived.ownerShare;
      commissionRate = derived.commissionRate;
      commissionType = derived.commissionType;
    }

    // Aggregate from FinancialTransaction records (canonical ledger)
    const transactions = trip.financialTransactions || [];
    const txCalc = this._aggregateTransactions(transactions);

    // TripPayment rows are a LEGACY fallback only, for payments recorded before
    // the FinancialTransaction ledger was populated.
    //
    // PHASE 7 — WHY THIS IS NOW AN `if`, NOT A `Math.max`
    //   It used to be `Math.max(ledger, tripPayments)`. That silently undid a
    //   reversal: once a payment has been written to BOTH tables (which
    //   TripService.addPayment does), reversing the ledger row leaves the
    //   TripPayment row untouched, and the max() brought the reversed amount
    //   straight back — so a refunded payment still read as collected.
    //
    //   The fallback now applies ONLY when the canonical ledger holds no
    //   customer payment row for this trip at all, which is exactly the case
    //   it was written for. Whenever the ledger has spoken, the ledger is the
    //   answer, and there is exactly one authoritative number.
    let tripPaymentFallback = 0;
    let ledgerHasCustomerPayments = false;
    for (const tx of transactions) {
      if (
        tx &&
        (tx.transaction_type === 'CUSTOMER_PAYMENT' || tx.transaction_type === 'CLIENT_PAYMENT')
      ) {
        ledgerHasCustomerPayments = true;
        break;
      }
    }
    if (!ledgerHasCustomerPayments && trip.payments && trip.payments.length > 0) {
      for (const p of trip.payments) {
        const cat = (p.payment_category || '').toUpperCase();
        if (cat === 'CLIENT_PAYMENT' || cat === 'CUSTOMER_PAYMENT' || cat === 'CUSTOMER') {
          tripPaymentFallback = money.add(tripPaymentFallback, money.fromPaise(money.toPaise(p.amount || 0)));
        }
      }
    }

    // Customer/Client payments: the canonical ledger is authoritative.
    const customerCollected = ledgerHasCustomerPayments
      ? txCalc.totalCustomerPayments + txCalc.totalClientPayments
      : tripPaymentFallback;

    // §2 — Customer outstanding is freight minus payments received.
    // An unbilled trip still creates a receivable (the customer owes the
    // freight regardless of whether an invoice has been generated); the
    // unbilled portion is shown separately so management can identify
    // revenue not yet invoiced.
    const customerDue = Math.max(0, freightAmount - customerCollected);

    // Owner payable
    const ownerPaid = txCalc.totalOwnerSettlements + txCalc.totalOwnerAdvances;
    const ownerDue = Math.max(0, ownerShare - ownerPaid);

    // Driver payable
    const driverPaid = txCalc.totalDriverSettlements + txCalc.totalDriverAdvances + txCalc.totalFuelAdvances;
    const driverDue = Math.max(0, driverAgreedPay - driverPaid);

    // Payment status — based on freight vs collected (the actual debt)
    const customerPaymentStatus = this._paymentStatus(freightAmount, customerCollected);
    const ownerPaymentStatus = this._paymentStatus(ownerShare, ownerPaid);
    const driverPaymentStatus = this._paymentStatus(driverAgreedPay, driverPaid);

    return {
      tripId: trip.trip_id,
      tripNumber: trip.trip_number,
      status: trip.status,
      sourceType: trip.source_type,
      clientId: trip.client_id,
      clientName: trip.client?.company_name || null,
      driverId: trip.driver_id,
      driverName: trip.driver?.driver_name || null,
      ownerId: trip.transport_owner_id,
      ownerName: trip.transportOwner?.owner_name || null,

      // 1. Freight / GMV — raw trip freight (unbilled basis)
      freight: freightAmount,
      // 2. Billed amount — from latest non-cancelled invoice final_price
      billedAmount,
      // 3. Unbilled freight — freight with no invoice yet
      unbilledFreight,
      // 4. BT Commission
      btCommission,
      commissionRate,
      commissionType,
      // 5. Owner Share
      ownerShare,
      // 6. Customer Amount Collected
      customerCollected,
      // 7. Customer Amount Due (against billed invoices only)
      customerDue,
      customerPaymentStatus,
      // Invoice reference
      invoiceStatus,
      invoiceNumber,
      // 8. Owner Amount Paid
      ownerPaid,
      // 9. Owner Amount Due
      ownerDue,
      ownerPaymentStatus,
      // 10. Driver Agreed Pay
      driverAgreedPay,
      // 11. Driver Amount Paid
      driverPaid,
      // 12. Driver Amount Due
      driverDue,
      driverPaymentStatus,

      // Transaction counts
      transactionCount: transactions.length,
      advanceCount: transactions.filter(t =>
        t.transaction_type === 'DRIVER_ADVANCE' ||
        t.transaction_type === 'FUEL_ADVANCE' ||
        t.transaction_type === 'OWNER_ADVANCE'
      ).length,
      settlementCount: transactions.filter(t =>
        t.transaction_type === 'DRIVER_SETTLEMENT' ||
        t.transaction_type === 'OWNER_SETTLEMENT'
      ).length,

      // Advance / settlement AMOUNTS (canonical ledger, live money only).
      // calculateGlobalFinancials accumulates these into the dashboard's
      // totalAdvances / totalSettlements cards; without them those cards read
      // 0 even when the ledger holds the money.
      totalDriverAdvances: txCalc.totalDriverAdvances || 0,
      totalFuelAdvances: txCalc.totalFuelAdvances || 0,
      totalOwnerAdvances: txCalc.totalOwnerAdvances || 0,
      totalDriverSettlements: txCalc.totalDriverSettlements || 0,
      totalOwnerSettlements: txCalc.totalOwnerSettlements || 0,
    };
  }

  // ============================================================
  // CLIENT FINANCIAL CALCULATION
  // ============================================================

  /**
   * Calculate financial summary for a client.
   * All values derived from FinancialTransaction records.
   *
   * @param {number} clientId - Client ID
   * @returns {Promise<Object>} Client financial summary
   */
  async calculateClientFinancials(clientId) {
    const client = await this.prisma.client.findUnique({
      where: { client_id: clientId },
      include: {
        trips: {
          include: {
            financialTransactions: true,
            invoices: true,
          },
        },
      },
    });

    if (!client) {
      throw new NotFoundError('Client not found');
    }

    const trips = client.trips || [];
    let totalFreight = 0;
    let totalBilled = 0;
    let totalUnbilled = 0;
    let totalPaid = 0;
    let totalOutstanding = 0;
    let totalTrips = trips.length;
    let activeTrips = 0;

    const tripSummaries = [];

    for (const trip of trips) {
      const tripFinancials = this._computeTripFinancials(trip);
      totalFreight += tripFinancials.freight;
      totalBilled += tripFinancials.billedAmount;
      totalUnbilled += tripFinancials.unbilledFreight;
      totalPaid += tripFinancials.customerCollected;
      totalOutstanding += tripFinancials.customerDue;

      // Count active trips (not completed, cancelled, or delivered)
      const activeStatuses = ['ASSIGNED', 'IN_TRANSIT', 'PENDING', 'LOADING', 'UNLOADING'];
      if (activeStatuses.includes(trip.status)) {
        activeTrips++;
      }

      tripSummaries.push({
        tripId: trip.trip_id,
        tripNumber: trip.trip_number,
        status: trip.status,
        freight: tripFinancials.freight,
        billed: tripFinancials.billedAmount,
        unbilled: tripFinancials.unbilledFreight,
        paid: tripFinancials.customerCollected,
        due: tripFinancials.customerDue,
        outstanding: tripFinancials.customerDue + tripFinancials.unbilledFreight,
        paymentStatus: tripFinancials.customerPaymentStatus,
        invoiceStatus: tripFinancials.invoiceStatus,
        invoiceNumber: tripFinancials.invoiceNumber,
      });
    }

    return {
      clientId: client.client_id,
      companyName: client.company_name,
      contactPerson: client.contact_person,
      phone: client.phone,
      email: client.email,
      status: client.status,
      totalTrips,
      activeTrips,
      totalFreight,
      totalBilled,
      totalUnbilled,
      totalPaid,
      totalOutstanding,
      paymentStatus: this._paymentStatus(totalFreight, totalPaid),
      trips: tripSummaries,
    };
  }

  // ============================================================
  // GLOBAL FINANCIAL SUMMARY
  // ============================================================

  /**
   * Calculate global financial summary across all trips.
   *
   * @returns {Promise<Object>} Global financial summary
   */
  async calculateGlobalFinancials() {
    const trips = await this.prisma.trip.findMany({
      include: {
        financialTransactions: true,
        payments: true,
        invoices: true,
        vehicleHire: {
          select: {
            hire_id: true,
            gross_hire: true,
            commission_amount: true,
            commission_type: true,
            commission_rate: true,
            net_vendor_payable: true,
            status: true,
          },
        },
      },
    });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    let totalFreight = 0;
    let totalBilledAmount = 0;
    let totalUnbilledFreight = 0;
    let totalCustomerCollected = 0;
    let totalCustomerDue = 0;
    let totalOwnerShare = 0;
    let totalOwnerPaid = 0;
    let totalOwnerDue = 0;
    let totalDriverAgreedPay = 0;
    let totalDriverPaid = 0;
    let totalDriverDue = 0;
    let totalBtCommission = 0;
    let totalAdvancesAmount = 0;
    let totalSettlementsAmount = 0;
    let todayCollections = 0;
    let todayPayments = 0;

    for (const trip of trips) {
      const f = this._computeTripFinancials(trip);
      totalFreight += f.freight;
      totalBilledAmount += f.billedAmount;
      totalUnbilledFreight += f.unbilledFreight;
      totalCustomerCollected += f.customerCollected;
      totalCustomerDue += f.customerDue;
      totalOwnerShare += f.ownerShare;
      totalOwnerPaid += f.ownerPaid;
      totalOwnerDue += f.ownerDue;
      totalDriverAgreedPay += f.driverAgreedPay;
      totalDriverPaid += f.driverPaid;
      totalDriverDue += f.driverDue;
      totalBtCommission += f.btCommission;
      totalAdvancesAmount += (f.totalDriverAdvances || 0) + (f.totalFuelAdvances || 0) + (f.totalOwnerAdvances || 0);
      totalSettlementsAmount += (f.totalOwnerSettlements || 0) + (f.totalDriverSettlements || 0);

      // Today's collections (customer payments)
      for (const tx of trip.financialTransactions || []) {
        if (this._isLiveMoney(tx) &&
            (tx.transaction_type === 'CUSTOMER_PAYMENT' || tx.transaction_type === 'CLIENT_PAYMENT') &&
            tx.transaction_date &&
            new Date(tx.transaction_date) >= today &&
            new Date(tx.transaction_date) < tomorrow) {
          todayCollections += Number(tx.amount) || 0;
        }
        // Today's payments (advances + settlements paid out)
        if (this._isLiveMoney(tx) &&
            (tx.transaction_type === 'DRIVER_ADVANCE' || tx.transaction_type === 'OWNER_ADVANCE' ||
             tx.transaction_type === 'FUEL_ADVANCE' || tx.transaction_type === 'DRIVER_SETTLEMENT' ||
             tx.transaction_type === 'OWNER_SETTLEMENT') &&
            tx.transaction_date &&
            new Date(tx.transaction_date) >= today &&
            new Date(tx.transaction_date) < tomorrow) {
          todayPayments += Number(tx.amount) || 0;
        }
      }
    }

    return {
      totalTrips: trips.length,
      totalFreight,
      totalBilledAmount,
      totalUnbilledFreight,
      totalBtCommission,
      totalOwnerShare,
      // Receivables (what customers/clients owe BT)
      //   totalReceivable = freight − collected (includes both billed and unbilled)
      totalReceivable: totalCustomerDue,
      totalReceived: totalCustomerCollected,
      // Payables (what BT owes owners/drivers)
      totalOwnerPayable: totalOwnerDue,
      totalOwnerPaid,
      totalDriverPayable: totalDriverDue,
      totalDriverPaid,
      totalPayable: totalOwnerDue + totalDriverDue,
      totalPaid: totalOwnerPaid + totalDriverPaid,
      // Advances (as amounts)
      totalAdvances: totalAdvancesAmount,
      // Settlements (as amounts)
      totalSettlements: totalSettlementsAmount,
      // Today's activity
      todayCollections,
      todayPayments,
      // Net position
      netPosition: totalCustomerDue - (totalOwnerDue + totalDriverDue),
    };
  }

  // ============================================================
  // RECEIVABLES (who owes BT)
  // ============================================================

  /**
   * Get receivables grouped by client.
   *
   * STATUS FILTER (§2) — "who still owes us money"
   *   ALL             every active client, including a clean balance
   *   DUE             outstanding > 0 — the "Client Due" view
   *   UNPAID          nothing collected at all
   *   PARTIALLY_PAID  something collected, balance remains
   *   OVERDUE         balance remains AND the trip is older than 30 days
   *   DUE_SOON        balance remains AND the trip is inside the next 7 days
   *
   * SORT (§15)
   *   OUTSTANDING_DESC / OUTSTANDING_ASC / OLDEST_DUE / NEWEST
   *
   * Every filter is applied AFTER the per-client balance is computed from the
   * same `_computeTripFinancials` the summary uses, so the total of whatever is
   * returned still reconciles with the dashboard.
   *
   * @param {object} [filters]
   * @returns {Promise<Array>} Receivables by client
   */
  async getReceivablesByClient(filters = {}) {
    // RECONCILIATION FIX #2 — an INACTIVE client is still a DEBTOR.
    //
    // This read used to carry `where: { is_active: true }`, so the moment an
    // operator deactivated a customer, whatever they owed vanished from the
    // receivables screen while the dashboard kept counting it. On the live
    // database that was ₹45,000 owed by a deactivated client — real money the
    // business is still chasing, made invisible by a status flag.
    //
    // `is_active` now travels with the row instead of filtering it, so the UI
    // can mark the party without the balance ever disappearing.
    const clients = await this.prisma.client.findMany({
      include: {
        trips: {
          include: {
            financialTransactions: true,
          },
        },
      },
    });

    const receivables = [];
    const term = String(filters.search || '').trim().toLowerCase();

    for (const client of clients) {
      const clientFinancials = this.calculateClientFinancials(client.client_id);
      const summary = await clientFinancials;

      if (summary.totalOutstanding > 0) {
        receivables.push({
          clientId: client.client_id,
          companyName: client.company_name,
          contactPerson: client.contact_person,
          phone: client.phone,
          totalTrips: summary.totalTrips,
          totalFreight: summary.totalFreight,
          totalPaid: summary.totalPaid,
          outstanding: summary.totalOutstanding,
          paymentStatus: summary.paymentStatus,
          // Travels with the row rather than filtering it — see the note on the
          // client read above.
          is_active: client.is_active,
          // The most recent trip date is what "Overdue" and "Due Soon" are
          // measured against, so it travels with the row rather than being
          // recomputed by the browser.
          lastTripDate: (() => {
            const dates = client.trips
              .map((t) => t.trip_date)
              .filter((d) => d && !Number.isNaN(new Date(d).getTime()))
              .map((d) => new Date(d).getTime());
            return dates.length ? new Date(Math.max(...dates)).toISOString() : null;
          })(),
        });
      }
    }

    // ── THE PARTIES WITH NO `Client` RECORD ───────────────────────────────
    // RECONCILIATION FIX — why this block exists.
    //
    // `calculateGlobalFinancials()` sums `customerDue` across EVERY trip, but
    // this method used to walk only `Client` rows. A trip placed by an enquiry,
    // a guest, or any source that does not carry a `client_id` therefore owed
    // money that no receivables row could ever show. On the live database that
    // was ₹5,28,000 of an ₹8,88,000 receivable — the dashboard said one thing
    // and the only screen meant to justify it could not add up to it.
    //
    // A receivables screen whose job is "who do I collect from" must never drop
    // a party because their master record is missing. Those trips are grouped by
    // the customer identity the trip actually carries (`user_id`), or by the
    // order when there is not even that, and reported honestly as un-attributed
    // rather than quietly omitted.
    const unattributed = await this.prisma.trip.findMany({
      where: { client_id: null },
      include: { financialTransactions: true, user: true, booking: true },
    });

    if (unattributed.length) {
      const byParty = new Map();
      for (const trip of unattributed) {
        const f = this._computeTripFinancials(trip);
        const key = trip.user_id ? `user:${trip.user_id}` : `order:${trip.booking_id || trip.trip_id}`;
        if (!byParty.has(key)) {
          const u = trip.user;
          const who = u ? [u.first_name, u.last_name].filter(Boolean).join(' ') : null;
          byParty.set(key, {
            partyKey: key,
            clientId: null,
            userId: trip.user_id || null,
            companyName: who || `Order ${trip.booking?.booking_number || trip.trip_number}`,
            clientCode: trip.booking?.booking_number || trip.trip_number,
            contactPerson: who,
            phone: u ? u.phone : null,
            unlinked: true,
            totalTrips: 0,
            totalFreight: 0,
            totalBilled: 0,
            totalUnbilled: 0,
            totalPaid: 0,
            outstanding: 0,
            paymentStatus: null,
            lastTripDate: null,
          });
        }
        const entry = byParty.get(key);
        entry.totalTrips += 1;
        entry.totalFreight += f.freight;
        entry.totalBilled += f.billedAmount;
        entry.totalUnbilled += f.unbilledFreight;
        entry.totalPaid += f.customerCollected;
        entry.outstanding += f.customerDue;
        entry.paymentStatus = this._paymentStatus(entry.totalFreight, entry.totalPaid);
        const t = trip.trip_date ? new Date(trip.trip_date).getTime() : null;
        if (Number.isFinite(t)) {
          entry.lastTripDate = entry.lastTripDate
            ? new Date(Math.max(new Date(entry.lastTripDate).getTime(), t)).toISOString()
            : new Date(t).toISOString();
        }
      }
      receivables.push(...byParty.values());
    }

    // ── SEARCH ────────────────────────────────────────────────────────────
    const searched = term
      ? receivables.filter((r) => [r.companyName, r.clientCode, r.contactPerson, r.phone]
        .some((v) => String(v || '').toLowerCase().includes(term)))
      : receivables;

    // ── STATUS FILTER (§2) ─────────────────────────────────────────────────
    const now = Date.now();
    const DAY = 24 * 60 * 60 * 1000;
    const status = String(filters.status || 'ALL').toUpperCase();
    const requireOutstanding = filters.requireOutstanding === true;

    const filtered = searched.filter((r) => {
      const outstanding = Number(r.outstanding) || 0;
      // If requireOutstanding is set (e.g., client-due page), always filter to outstanding > 0
      if (requireOutstanding && outstanding <= 0) return false;
      if (status === 'ALL') return true;
      if (status === 'DUE') return outstanding > 0;
      if (status === 'UNPAID') return outstanding > 0 && (Number(r.totalPaid) || 0) === 0;
      if (status === 'PARTIALLY_PAID') {
        return outstanding > 0 && (Number(r.totalPaid) || 0) > 0 && (Number(r.totalFreight) || 0) > 0;
      }
      // The age buckets need a date. A client with a balance but no dated trip
      // is reported as DUE rather than dropped — dropping money silently is
      // the one thing a receivables screen must never do.
      const ref = r.lastTripDate ? new Date(r.lastTripDate).getTime() : null;
      if (!Number.isFinite(ref)) return outstanding > 0;
      const days = (now - ref) / DAY;
      if (status === 'OVERDUE') return outstanding > 0 && days > 30;
      if (status === 'DUE_SOON') {
        const daysUntil = (ref - now) / DAY;
        return outstanding > 0 && daysUntil >= 0 && daysUntil <= 7;
      }
      return true;
    });

    // ── SORT (§15) ─────────────────────────────────────────────────────────
    const sort = String(filters.sort || 'OUTSTANDING_DESC').toUpperCase();
    const ageOf = (r) => (r.lastTripDate ? new Date(r.lastTripDate).getTime() : Number.MAX_SAFE_INTEGER);
    const sorted = [...filtered];
    if (sort === 'OUTSTANDING_ASC') sorted.sort((a, b) => a.outstanding - b.outstanding);
    else if (sort === 'OLDEST_DUE') sorted.sort((a, b) => ageOf(a) - ageOf(b));
    else if (sort === 'NEWEST') sorted.sort((a, b) => ageOf(b) - ageOf(a));
    else sorted.sort((a, b) => b.outstanding - a.outstanding);

    return sorted;
  }

  // ============================================================
  // PAYABLES (whom BT owes)
  // ============================================================

  /**
   * Get payables grouped by owner and driver.
   *
   * @returns {Promise<Object>} Payables by owner and driver
   */
  async getPayables() {
    const trips = await this.prisma.trip.findMany({
      include: {
        financialTransactions: true,
        driver: { select: { driver_id: true, driver_name: true } },
        transportOwner: { select: { owner_id: true, owner_name: true } },
      },
    });

    const ownerPayables = new Map();
    const driverPayables = new Map();

    for (const trip of trips) {
      const f = this._computeTripFinancials(trip);

      // Owner payables
      if (f.ownerDue > 0) {
        const key = f.ownerId;
        if (!ownerPayables.has(key)) {
          ownerPayables.set(key, {
            ownerId: f.ownerId,
            ownerName: f.ownerName,
            totalShare: 0,
            totalPaid: 0,
            totalDue: 0,
            tripCount: 0,
          });
        }
        const entry = ownerPayables.get(key);
        entry.totalShare += f.ownerShare;
        entry.totalPaid += f.ownerPaid;
        entry.totalDue += f.ownerDue;
        entry.tripCount += 1;
      }

      // Driver payables
      if (f.driverDue > 0) {
        const key = f.driverId;
        if (!driverPayables.has(key)) {
          driverPayables.set(key, {
            driverId: f.driverId,
            driverName: f.driverName,
            totalAgreedPay: 0,
            totalPaid: 0,
            totalDue: 0,
            tripCount: 0,
          });
        }
        const entry = driverPayables.get(key);
        entry.totalAgreedPay += f.driverAgreedPay;
        entry.totalPaid += f.driverPaid;
        entry.totalDue += f.driverDue;
        entry.tripCount += 1;
      }
    }

    return {
      owners: Array.from(ownerPayables.values()).sort((a, b) => b.totalDue - a.totalDue),
      drivers: Array.from(driverPayables.values()).sort((a, b) => b.totalDue - a.totalDue),
    };
  }

  // ============================================================
  // TRANSACTIONS
  // ============================================================

  /**
   * Get all financial transactions with optional filters.
   *
   * @param {Object} filters - Filter criteria
   * @returns {Promise<Array>} Transactions
   */
  async getTransactions(filters = {}) {
    const where = {};

    if (filters.trip_id) where.trip_id = parseInt(filters.trip_id);
    if (filters.client_id) where.client_id = parseInt(filters.client_id);
    if (filters.transaction_type) where.transaction_type = filters.transaction_type;
    if (filters.from_party) where.from_party = filters.from_party;
    if (filters.to_party) where.to_party = filters.to_party;
    if (filters.driver_id) where.driver_id = parseInt(filters.driver_id);
    if (filters.transport_owner_id) where.transport_owner_id = parseInt(filters.transport_owner_id);
    if (filters.payment_status) where.status = filters.payment_status;
    if (filters.payment_method) where.payment_method = filters.payment_method;

    if (filters.date_from || filters.date_to) {
      where.transaction_date = {};
      if (filters.date_from) where.transaction_date.gte = new Date(filters.date_from);
      if (filters.date_to) where.transaction_date.lte = new Date(filters.date_to);
    }

    // SEARCH — one box across reference number, notes, trip number and
    // booking number. Enum columns (transaction_type, from_party, to_party)
    // cannot use `contains`; they are matched EXACTLY when the term names a
    // known enum value, so searching "advance" or "DRIVER_ADVANCE" still
    // finds the advance rows without building an invalid Prisma filter.
    const term = String(filters.search || '').trim();
    if (term) {
      const or = [
        { reference_number: { contains: term, mode: 'insensitive' } },
        { notes: { contains: term, mode: 'insensitive' } },
        { trip: { trip_number: { contains: term, mode: 'insensitive' } } },
        { booking: { booking_number: { contains: term, mode: 'insensitive' } } },
      ];
      const upper = term.toUpperCase();
      if (TRANSACTION_TYPE_SEARCH_VALUES.includes(upper)) {
        or.push({ transaction_type: upper });
      }
      if (TRANSACTION_PARTY_SEARCH_VALUES.includes(upper)) {
        or.push({ from_party: upper }, { to_party: upper });
      }
      where.OR = or;
    }

    // ORDER BY — only whitelisted columns reach the query builder, so a
    // query-string value can never become an arbitrary sort expression.
    const SORTABLE = {
      transaction_date: 'transaction_date',
      amount: 'amount',
      reference: 'reference_number',
      type: 'transaction_type',
    };
    const sortColumn = SORTABLE[String(filters.orderBy || '').toLowerCase()];
    const direction = String(filters.orderDirection || '').toLowerCase() === 'asc' ? 'asc' : 'desc';

    // PAGINATION. Totals are counted by the DATABASE, not by slicing rows in
    // JavaScript — a ledger can be far larger than what a browser should ever
    // be asked to hold (requirement: never load every transaction to total it).
    const hasPage = filters.page !== undefined && filters.page !== null && filters.page !== '';
    const limit = hasPage
      ? Math.min(Math.max(parseInt(filters.limit, 10) || 25, 1), 200)
      : undefined;
    const page = hasPage ? Math.max(parseInt(filters.page, 10) || 1, 1) : undefined;
    const skip = hasPage ? (page - 1) * limit : undefined;

    const orderBy = sortColumn ? { [sortColumn]: direction } : { transaction_date: direction };

    const [rows, total] = await Promise.all([
      this.prisma.financialTransaction.findMany({
        where,
        orderBy,
        ...(hasPage ? { skip, take: limit } : {}),
        include: {
          trip: { select: { trip_id: true, trip_number: true, status: true } },
          booking: { select: { booking_id: true, booking_number: true } },
        },
      }),
      hasPage ? this.prisma.financialTransaction.count({ where }) : Promise.resolve(null),
    ]);

    // Backwards compatible: with no `page`, this returns exactly the array it
    // always did. With a page, it returns the envelope the drill-downs consume.
    if (!hasPage) return rows;

    return {
      rows,
      pagination: {
        page,
        limit,
        total: total ?? rows.length,
        totalPages: limit ? Math.max(Math.ceil((total ?? rows.length) / limit), 1) : 1,
      },
    };
  }

  // ============================================================
  // LEDGERS — a party's own running balance
  // ============================================================

  /**
   * THE RECURRING RULE BEHIND BOTH LEDGERS
   *
   *   opening balance
   *   + everything this party's current trips owe / are owed
   *   − everything actually paid
   *   = closing balance
   *
   * The three are NEVER collapsed. Requirement: "trip calculation", "previous
   * ledger balance" and "actual payment" are three different facts, and an
   * operator reconciling money needs to see all three on one screen. So each
   * ledger row states which of the three it is.
   */

  /** Money IN to BT from a client. Positive balance = the client owes us. */
  static CLIENT_DEBIT = 'DEBIT';
  /** Money OUT of BT to a provider. Positive balance = we owe them. */
  static PROVIDER_CREDIT = 'CREDIT';

  /**
   * The client-side ledger for ONE customer.
   *
   * Runs off the SAME `_computeTripFinancials` the dashboard totals use, so the
   * ledger's closing balance always equals that customer's row in the
   * receivables list — reconciliation by construction, not by coincidence.
   *
   * @param {number} clientId
   * @param {object} [filters]
   * @returns {Promise<object>}
   */
  async getClientLedger(clientId, filters = {}) {
    const id = parseInt(clientId, 10);
    if (!Number.isInteger(id) || id <= 0) {
      throw new ValidationError({ message: 'A valid clientId is required' });
    }

    const client = await this.prisma.client.findUnique({
      where: { client_id: id },
      select: {
        client_id: true,
        company_name: true,
        contact_person: true,
        phone: true,
        email: true,
        address: true,
        city: true,
        state: true,
        gst_number: true,
      },
    });
    if (!client) throw new NotFoundError({ message: 'Client not found' });

    const trips = await this.prisma.trip.findMany({
      where: { client_id: id },
      include: { financialTransactions: true, vehicle: true, driver: true },
      orderBy: { trip_date: 'asc' },
    });

    let billed = 0;
    let received = 0;
    const rows = [];

    for (const trip of trips) {
      const f = this._computeTripFinancials(trip);
      billed += f.freight;
      received += f.customerCollected;
      rows.push({
        trip_id: trip.trip_id,
        trip_number: trip.trip_number,
        trip_date: trip.trip_date,
        trip_status: trip.status,
        vehicle_number: trip.vehicle?.vehicle_number || null,
        driver_name: trip.driver?.driver_name || null,
        billed: f.freight,
        received: f.customerCollected,
        // NOT PAID until the balance reaches zero — a part payment leaves a
        // real remaining amount, which is the whole point of the column.
        due: f.customerDue,
        status: this._paymentStatus(f.freight, f.customerCollected),
      });
    }

    const outstanding = billed - received;

    // Running balance, oldest → newest, so the ledger reads like a statement.
    let running = 0;
    const ledger = rows.map((r) => {
      running += r.due;
      return {
        date: r.trip_date,
        particulars: `Transport · ${r.trip_number}`,
        trip_id: r.trip_id,
        trip_number: r.trip_number,
        debit: r.billed,
        credit: r.received,
        balance: running,
      };
    });

    const payments = await this.getTransactions({
      client_id: id,
      transaction_type: { in: ['CUSTOMER_PAYMENT', 'CLIENT_PAYMENT'] },
      orderBy: 'transaction_date',
      orderDirection: 'asc',
    });

    return {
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
      totals: {
        // billed = every trip's freight, EVER — not just this month's.
        previousBalance: billed - received,
        currentReceivable: outstanding,
        billed,
        received,
        tripCount: rows.length,
        paymentCount: payments.length,
      },
      trips: rows,
      // Payments are a separate list so "how much has this customer actually
      // paid" is answerable without reading the trips.
      payments,
      ledger,
    };
  }

  /**
   * The provider-side ledger for ONE vehicle owner.
   *
   * Signs follow the ledger convention: for a VENDOR, a credit INCREASES what
   * we owe them (a hire we engaged) and a debit REDUCES it (a payment we made).
   * The closing balance is therefore "we owe them ₹X", which is what the
   * payables list shows — so the two always agree.
   *
   * @param {number} ownerId
   * @param {object} [filters]
   * @returns {Promise<object>}
   */
  async getVendorLedger(ownerId, filters = {}) {
    const id = parseInt(ownerId, 10);
    if (!Number.isInteger(id) || id <= 0) {
      throw new ValidationError({ message: 'A valid ownerId is required' });
    }

    const owner = await this.prisma.vehicleOwner.findUnique({
      where: { owner_id: id },
      select: { owner_id: true, owner_name: true, company_name: true, owner_type: true, mobile: true, city: true },
    });
    if (!owner) throw new NotFoundError({ message: 'Vehicle owner not found' });

    const trips = await this.prisma.trip.findMany({
      where: { transport_owner_id: id },
      include: {
        financialTransactions: true,
        vehicle: true,
        vehicleHire: true,
        tripSettlements: true,
        tripAdvances: true,
      },
      orderBy: { trip_date: 'asc' },
    });

    let gross = 0;
    let commission = 0;
    let net = 0;
    let paid = 0;
    const rows = [];

    for (const trip of trips) {
      const f = this._computeTripFinancials(trip);
      gross += f.ownerShare;
      commission += f.btCommission;
      net += f.ownerDue;
      paid += f.ownerPaid;
      rows.push({
        trip_id: trip.trip_id,
        trip_number: trip.trip_number,
        trip_date: trip.trip_date,
        trip_status: trip.status,
        vehicle_number: trip.vehicle?.vehicle_number || null,
        vehicle_name: trip.vehicle?.vehicle_name || null,
        // Gross, commission and net are stored and reported as THREE figures.
        // `net = gross − commission` is an identity the backend never overwrites.
        gross_hire: f.ownerShare,
        commission: f.btCommission,
        net_payable: f.ownerShare - f.btCommission,
        paid: f.ownerPaid,
        balance: f.ownerDue,
        status: this._paymentStatus(f.ownerShare - f.btCommission, f.ownerPaid),
      });
    }

    const payments = await this.getTransactions({
      transport_owner_id: id,
      orderBy: 'transaction_date',
      orderDirection: 'asc',
    });

    // Running balance: each hire increases what we owe, each payment reduces it.
    let running = 0;
    const ledger = [];
    for (const r of rows) {
      running += r.net_payable;
      ledger.push({
        date: r.trip_date,
        particulars: `Vehicle hire · ${r.trip_number}`,
        trip_id: r.trip_id,
        trip_number: r.trip_number,
        debit: null,
        credit: r.net_payable,
        balance: running,
      });
    }
    for (const p of payments) {
      // Only money that actually left the business reduces what we owe.
      const isOutgoing = p.transaction_type === 'OWNER_PAYMENT'
        || p.transaction_type === 'OWNER_ADVANCE'
        || p.transaction_type === 'OWNER_SETTLEMENT'
        || String(p.from_party || '').toUpperCase().includes('BHAR');
      const amount = money.fromPaise(money.toPaise(p.amount || 0));
      if (!isOutgoing) continue;
      running = money.sub(running, amount);
      ledger.push({
        date: p.transaction_date,
        particulars: `${p.transaction_type.replace(/_/g, ' ')} · ${p.reference_number || '—'}`,
        trip_id: p.trip_id,
        trip_number: p.trip?.trip_number || null,
        debit: amount,
        credit: null,
        balance: running,
      });
    }
    ledger.sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));

    return {
      party: {
        party_type: 'VEHICLE_OWNER',
        owner_id: owner.owner_id,
        name: owner.company_name || owner.owner_name,
        owner_type: owner.owner_type,
        mobile: owner.mobile,
        city: owner.city,
      },
      totals: {
        gross_hire: gross,
        commission,
        // The identity the spec pins down, asserted rather than assumed.
        net_vendor_payable: gross - commission,
        paid,
        outstanding: net,
        tripCount: rows.length,
      },
      trips: rows,
      payments,
      ledger,
    };
  }

  /**
   * The driver-side ledger for ONE driver.
   *
   * Mirrors getVendorLedger on the provider side: what the driver has earned
   * (agreed pay per trip) is a credit, everything BT has already paid out
   * (advances + settlements, from the canonical ledger) is a debit, and the
   * running balance is what BT still owes the driver. Trip rows and payment
   * rows come from the same _computeTripFinancials the dashboard and the
   * payables list use, so a driver's ledger can never disagree with the
   * driver payable shown next to it.
   *
   * @param {number} driverId
   * @param {object} [filters]
   * @returns {Promise<object>}
   */
  async getDriverLedger(driverId, filters = {}) {
    const id = parseInt(driverId, 10);
    if (!Number.isInteger(id) || id <= 0) {
      throw new ValidationError({ message: 'A valid driverId is required' });
    }

    const driver = await this.prisma.driver.findUnique({
      where: { driver_id: id },
      select: {
        driver_id: true,
        driver_name: true,
        driver_code: true,
        mobile: true,
        transport_owner_id: true,
        transportOwner: { select: { owner_id: true, owner_name: true, company_name: true } },
        current_vehicle_id: true,
        currentVehicle: { select: { vehicle_id: true, vehicle_number: true } },
      },
    });
    if (!driver) throw new NotFoundError({ message: 'Driver not found' });

    const trips = await this.prisma.trip.findMany({
      where: { driver_id: id },
      include: { financialTransactions: true, vehicle: true },
      orderBy: { trip_date: 'asc' },
    });

    let agreed = 0;
    let paid = 0;
    const rows = [];
    for (const trip of trips) {
      const f = this._computeTripFinancials(trip);
      agreed += f.driverAgreedPay;
      paid += f.driverPaid;
      rows.push({
        trip_id: trip.trip_id,
        trip_number: trip.trip_number,
        trip_date: trip.trip_date,
        trip_status: trip.status,
        vehicle_number: trip.vehicle?.vehicle_number || null,
        agreed_pay: f.driverAgreedPay,
        paid: f.driverPaid,
        due: f.driverDue,
        status: this._paymentStatus(f.driverAgreedPay, f.driverPaid),
      });
    }

    const payments = await this.getTransactions({
      driver_id: id,
      transaction_type: { in: ['DRIVER_ADVANCE', 'FUEL_ADVANCE', 'DRIVER_SETTLEMENT'] },
      orderBy: 'transaction_date',
      orderDirection: 'asc',
    });

    // Running balance: each trip's agreed pay increases what BT owes the
    // driver; every advance/settlement actually paid out reduces it.
    let running = 0;
    const ledger = [];
    for (const r of rows) {
      running = money.add(running, r.agreed_pay);
      ledger.push({
        date: r.trip_date,
        particulars: `Driver pay · ${r.trip_number}`,
        trip_id: r.trip_id,
        trip_number: r.trip_number,
        debit: null,
        credit: r.agreed_pay,
        balance: running,
      });
    }
    for (const p of payments) {
      // Only money that actually left the business reduces what we owe.
      const amount = money.fromPaise(money.toPaise(p.amount || 0));
      running = money.sub(running, amount);
      ledger.push({
        date: p.transaction_date,
        particulars: `${p.transaction_type.replace(/_/g, ' ')} · ${p.reference_number || '—'}`,
        trip_id: p.trip_id,
        trip_number: p.trip?.trip_number || null,
        debit: amount,
        credit: null,
        balance: running,
      });
    }
    ledger.sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));

    const paymentRows = Array.isArray(payments) ? payments : [];

    return {
      party: {
        party_type: 'DRIVER',
        driver_id: driver.driver_id,
        name: driver.driver_name,
        driver_code: driver.driver_code,
        mobile: driver.mobile,
        transport_owner: driver.transportOwner
          ? (driver.transportOwner.company_name || driver.transportOwner.owner_name)
          : null,
        vehicle_number: driver.currentVehicle?.vehicle_number || null,
      },
      totals: {
        totalAgreedPay: agreed,
        totalPaid: paid,
        outstanding: agreed - paid,
        tripCount: rows.length,
        paymentCount: paymentRows.length,
      },
      trips: rows,
      // Alias: the driver profile modal renders the payout rows under
      // `transactions` (advanceGiven etc.), the ledger view under `payments`.
      transactions: paymentRows,
      payments: paymentRows,
      ledger,
    };
  }

  /**
   * COMMISSION EARNED, per trip.
   *
   * §9 requires gross hire, commission and net vendor payable to be preserved
   * as three separate values, with `net = gross − commission`. They are read
   * from the same `_computeTripFinancials` the payables list uses, so a
   * commission drill-down can never disagree with the provider payable shown
   * next to it.
   *
   * @param {object} [filters]
   */
  async getCommissionEarned(filters = {}) {
    const trips = await this.prisma.trip.findMany({
      include: { financialTransactions: true, vehicle: true, transportOwner: true },
      orderBy: { trip_date: 'desc' },
    });

    const rows = [];
    let totalGross = 0;
    let totalCommission = 0;

    for (const trip of trips) {
      const f = this._computeTripFinancials(trip);
      const gross = f.ownerShare;
      const commission = f.btCommission;
      totalGross += gross;
      totalCommission += commission;
      rows.push({
        trip_id: trip.trip_id,
        trip_number: trip.trip_number,
        trip_date: trip.trip_date,
        vehicle_number: trip.vehicle?.vehicle_number || null,
        vehicle_name: trip.vehicle?.vehicle_name || null,
        vendor_name: trip.transportOwner?.company_name || trip.transportOwner?.owner_name || null,
        gross_vehicle_hire: gross,
        commission,
        // `gross − commission`, computed here for display only; it is never
        // written back over the gross.
        net_vendor_payable: gross - commission,
        commission_rate: gross > 0 ? Math.round((commission / gross) * 10000) / 100 : null,
        status: commission > 0 ? 'EARNED' : 'NO_COMMISSION',
      });
    }

    const term = String(filters.search || '').trim().toLowerCase();
    const searched = term
      ? rows.filter((r) => [r.trip_number, r.vehicle_number, r.vendor_name]
        .some((v) => String(v || '').toLowerCase().includes(term)))
      : rows;

    return {
      totals: {
        gross_vehicle_hire: totalGross,
        total_commission: totalCommission,
        trip_count: rows.length,
      },
      commission: searched,
    };
  }

  // ============================================================
  // CLIENT STATEMENT
  // ============================================================

  /**
   * Get client statement (chronological financial events).
   *
   * @param {number} clientId - Client ID
   * @returns {Promise<Object>} Client statement
   */
  async getClientStatement(clientId) {
    const client = await this.prisma.client.findUnique({
      where: { client_id: clientId },
    });

    if (!client) {
      throw new NotFoundError('Client not found');
    }

    const transactions = await this.prisma.financialTransaction.findMany({
      where: { client_id: clientId },
      orderBy: { transaction_date: 'asc' },
      include: {
        trip: { select: { trip_id: true, trip_number: true } },
        booking: { select: { booking_id: true, booking_number: true } },
      },
    });

    const statement = [];
    let runningBalance = 0;

    for (const tx of transactions) {
      const amount = tx.amount || 0;
      const isDebit = tx.direction === 'DEBIT';
      const isCredit = tx.direction === 'CREDIT';

      // For client statement:
      // DEBIT = money BT is owed (increases client balance)
      // CREDIT = money client paid (decreases client balance)
      if (isDebit) {
        runningBalance += amount;
      } else if (isCredit) {
        runningBalance -= amount;
      }

      statement.push({
        date: tx.transaction_date || tx.created_at,
        transactionId: tx.transaction_id,
        type: tx.transaction_type,
        tripNumber: tx.trip?.trip_number || null,
        description: tx.purpose,
        debit: isDebit ? amount : 0,
        credit: isCredit ? amount : 0,
        balance: runningBalance,
        paymentMethod: tx.payment_method,
        reference: tx.reference_number,
      });
    }

    return {
      clientId: client.client_id,
      companyName: client.company_name,
      currentBalance: runningBalance,
      transactionCount: transactions.length,
      statement,
    };
  }

  // ============================================================
  // HELPERS
  // ============================================================

  /**
   * Record a client/customer payment for a trip.
   * Creates a FinancialTransaction (CREDIT, CLIENT_PAYMENT or CUSTOMER_PAYMENT).
   * This is the ONLY way to record client payments - ensures single source of truth.
   *
   * PHASE 7 — IDEMPOTENCY
   *   `reference_number` is the payment's own transaction reference, and it is
   *   the idempotency key: a double click, a browser retry, a network retry or
   *   a duplicate gateway callback all carry the SAME reference, so the second
   *   and later attempts resolve to the payment that already exists instead of
   *   moving money twice. The database enforces the same rule via
   *   financial_tx_customer_payment_reference_key.
   *
   *   A payment with NO reference is still accepted — offline cash collection
   *   legitimately has none — it simply carries no key, so it cannot be
   *   de-duplicated and the caller must not retry it blindly.
   *
   * PHASE 7 — WHY EVERYTHING HAPPENS INSIDE ONE TRANSACTION
   *   The outstanding check, the TripFinancial lookup and the insert now all
   *   run on the SAME `tx`. They previously read through `this.prisma` from
   *   inside a `$transaction` callback, so the "is there enough due?" decision
   *   and the write were never actually atomic: two concurrent requests could
   *   both pass the check and both write, over-collecting the trip. The trip's
   *   own ledger row is taken with a row lock so the second request waits and
   *   then sees the first one's money.
   *
   * @param {number} tripId
   * @param {Object} paymentData
   * @returns {Promise<Object>}
   */
  async recordClientPayment(tripId, paymentData, user = null) {
    const { amount, payment_method, reference_number, notes, transaction_date, client_id, source_type } = paymentData;

    if (!amount || amount <= 0) {
      throw new ValidationError('Valid payment amount is required');
    }

    // Validate trip exists
    const trip = await this.prisma.trip.findUnique({
      where: { trip_id: tripId },
      select: { trip_id: true, trip_number: true, freight_amount: true, source_type: true, client_id: true, booking_id: true },
    });

    if (!trip) {
      throw new NotFoundError('Trip not found');
    }

    // Determine source type
    const effectiveSourceType = source_type || trip.source_type;
    const effectiveClientId = client_id || trip.client_id;

    // Validate: if OFFLINE_CLIENT, client_id must be present
    if (effectiveSourceType === 'OFFLINE_CLIENT' && !effectiveClientId) {
      throw new ValidationError('Client ID is required for offline client payment');
    }

    // Determine transaction type and parties
    const isClientPayment = effectiveSourceType === 'OFFLINE_CLIENT' && effectiveClientId;
    const transactionType = isClientPayment ? 'CLIENT_PAYMENT' : 'CUSTOMER_PAYMENT';
    const fromParty = isClientPayment ? 'CLIENT' : 'CUSTOMER';

    const paymentAmount = parseFloat(amount);
    const reference = reference_number ? String(reference_number).trim() || null : null;

    return this.prisma.$transaction(async (tx) => {
      // ── Idempotency: a repeated request with the same reference is the
      //    SAME payment, so return the original rather than moving money again.
      if (reference) {
        const existing = await tx.financialTransaction.findFirst({
          where: {
            trip_id: tripId,
            reference_number: reference,
            transaction_type: { in: ['CUSTOMER_PAYMENT', 'CLIENT_PAYMENT'] },
            status: { not: 'CANCELLED' },
          },
        });
        if (existing) return { ...existing, idempotentReplay: true };
      }

      // ── Find or create the trip's ledger row, taking a row lock so a
      //    concurrent payment for the same trip serialises behind this one.
      //
      // PHASE 7 — WHY THE LOOKUP IS BY TRIP *OR* BOOKING
      //   A TripFinancial is the ledger for a movement, and it can be created
      //   either from the Trip or from the Booking (`booking_id` is @unique,
      //   `trip_id` is not). `BookingService.confirmBooking()` creates it
      //   booking-first, so a booking-linked trip already has a row keyed by
      //   booking with `trip_id` still NULL. Looking up by `trip_id` alone
      //   missed that row and tried to insert a second one for the same
      //   booking — which the unique constraint rejected, so a real customer
      //   payment against any booking-linked trip returned 500.
      //
      //   The Trip wins when both resolve (a Trip may exist with no Booking);
      //   otherwise the Booking's own ledger row is used. This is the same
      //   "trip wins, else booking" rule TripAdvanceService._resolveTarget
      //   already applies.
      let tripFinancial = await tx.tripFinancial.findFirst({
        where: { trip_id: tripId },
        select: { trip_financial_id: true },
      });
      let resolvedBy = 'trip';

      if (!tripFinancial && trip.booking_id) {
        tripFinancial = await tx.tripFinancial.findFirst({
          where: { booking_id: trip.booking_id },
          select: { trip_financial_id: true },
        });
        resolvedBy = 'booking';
      }

      if (!tripFinancial) {
        tripFinancial = await tx.tripFinancial.create({
          data: {
            booking_id: trip.booking_id || null,
            trip_id: tripId,
            status: 'CALCULATED',
            customer_fare: trip.freight_amount || 0,
            calculated_at: new Date(),
          },
          select: { trip_financial_id: true },
        });
      } else {
        // Row lock. Plain SELECT does not block a concurrent writer, which is
        // exactly the race that let two requests both pass the due check.
        // Degrades to no-lock on clients that cannot take one (the repository's
        // unit-double fakes); serialization on real PostgreSQL is proven by the
        // Batch 2B DB suites.
        if (typeof tx.$queryRaw === 'function') {
          await tx.$queryRaw`SELECT trip_financial_id FROM trip_financials WHERE trip_financial_id = ${tripFinancial.trip_financial_id} FOR UPDATE`;
        }
      }
      void resolvedBy;

      // ── Re-derive the outstanding INSIDE the transaction, from the canonical
      //    ledger, so the limit and the write are decided against one snapshot.
      const existingTx = await tx.financialTransaction.findMany({
        where: { trip_id: tripId },
        select: {
          transaction_id: true,
          transaction_type: true,
          amount: true,
          direction: true,
          status: true,
          metadata: true,
          reference_number: true,
        },
      });

      const tripPayments = await tx.tripPayment.findMany({
        where: { trip_id: tripId },
        select: { amount: true, payment_category: true },
      });

      const ledger = this._aggregateTransactions(existingTx);
      const ledgerHasCustomerPayments = existingTx.some(
        (t) => t.transaction_type === 'CUSTOMER_PAYMENT' || t.transaction_type === 'CLIENT_PAYMENT'
      );

      let legacyCollected = 0;
      if (!ledgerHasCustomerPayments) {
        for (const p of tripPayments) {
          const cat = (p.payment_category || '').toUpperCase();
          if (cat === 'CLIENT_PAYMENT' || cat === 'CUSTOMER_PAYMENT' || cat === 'CUSTOMER') {
            legacyCollected = money.add(legacyCollected, money.fromPaise(money.toPaise(p.amount || 0)));
          }
        }
      }

      const collected = ledgerHasCustomerPayments
        ? ledger.totalCustomerPayments + ledger.totalClientPayments
        : legacyCollected;
      const outstanding = money.max(0, money.sub(money.fromPaise(money.toPaise(trip.freight_amount || 0)), collected));

      if (paymentAmount > outstanding) {
        throw new ValidationError(
          `Payment amount (₹${paymentAmount}) exceeds outstanding customer due (₹${outstanding})`
        );
      }

      // ── The single authoritative money row, and (Batch 2B, Phase 2) the
      //    bill it pays. The receipt carries `invoice_id` and the invoice's own
      //    state (payment_status + InvoiceStatus enum) is reconciled inside
      //    THIS transaction, so an invoice can never claim UNPAID after the
      //    money is in, or claim PAID before it is. The stamp and the
      //    reconciliation are the same one `TripService.addPayment` and
      //    `TripInvoiceService.recordCustomerPayment` use — one mapping, three
      //    entry points, no second accounting system.
      const created = await tx.financialTransaction.create({
        data: {
          trip_financial_id: tripFinancial.trip_financial_id,
          booking_id: trip.booking_id || null,
          trip_id: tripId,
          transaction_type: transactionType,
          amount: paymentAmount,
          direction: 'CREDIT',
          from_party: fromParty,
          to_party: 'BIHAR_TRANSPORT',
          purpose: 'Freight Payment',
          payment_method: payment_method || 'cash',
          reference_number: reference,
          transaction_date: transaction_date ? new Date(transaction_date) : new Date(),
          status: 'PAID',
          client_id: effectiveClientId || null,
          notes: notes || null,
          created_by: user?.user_id || null,
          metadata: JSON.stringify({
            source_type: effectiveSourceType,
            client_id: effectiveClientId || null,
          }),
        },
      });

      // The bill this consignment already has (trip-linked first, then the
      // booking's bill). When there is none there is nothing to reconcile —
      // an unpaid, un-billed trip is a legitimate state. Clients without an
      // invoice model at all (the repository's unit-double fakes) skip both
      // the stamp and the reconciliation: the money row itself is unchanged,
      // and the invoice reconciliation is proven against real PostgreSQL by
      // tests/batch2bInvoiceStatus.db.test.js.
      if (tx.invoice) {
        let invoiceForTrip = await tx.invoice.findFirst({ where: { trip_id: tripId } });
        if (!invoiceForTrip && trip.booking_id) {
          invoiceForTrip = await tx.invoice.findFirst({ where: { booking_id: trip.booking_id } });
        }
        if (invoiceForTrip) {
          await tx.financialTransaction.update({
            where: { transaction_id: created.transaction_id },
            data: { invoice_id: invoiceForTrip.invoice_id },
          });
          const recon = await TripInvoiceService.reconcileInvoiceStatus({
            prisma: tx,
            invoiceId: invoiceForTrip.invoice_id,
          });
          return {
            ...created,
            invoice_id: invoiceForTrip.invoice_id,
            invoice_payment_status: recon.paymentStatus,
            invoice_status: recon.status,
            invoice_balance: recon.balance,
          };
        }
      }
      return created;
    });
  }

  /**
   * Determine payment status from amount vs collected.
   */
  _paymentStatus(totalAmount, collected) {
    if (collected >= totalAmount && totalAmount > 0) return 'PAID';
    if (collected > 0) return 'PARTIAL';
    return 'PENDING';
  }

  /**
   * Format currency for display.
   */
  formatCurrency(amount) {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount || 0);
  }

  // ============================================================
  // BOOKINGS & VEHICLE HIRING FINANCIAL OPERATIONS
  // ============================================================

  /**
   * Get unified Bookings + Vehicle Hiring financial operations feed.
   * This is the live operational view for admins to record receipts, pay vendors, etc.
   *
   * @param {Object} params - Query parameters
   * @param {string} [params.search] - Search across booking/trip numbers, client, vehicle
   * @param {string} [params.scope] - 'all' | 'pending_collection' | 'pending_hire' | 'vendor_payable'
   * @param {string} [params.from] - Start date (YYYY-MM-DD)
   * @param {string} [params.to] - End date (YYYY-MM-DD)
   * @param {number} [params.page=1] - Page number
   * @param {number} [params.limit=50] - Page size
   * @returns {Promise<Object>} Paginated operations feed with real financial figures
   */
  async getOperationsFeed(params = {}) {
    const { search, scope = 'all', from, to, page = 1, limit = 50 } = params;

    // Build base where clause for active bookings/trips
    const baseWhere = {
      archived_at: null,
      NOT: { status: { in: ['cancelled'] } },
    };

    if (from || to) {
      const dateFilters = [];
      if (from) {
        dateFilters.push({ created_at: { gte: new Date(from) } });
        dateFilters.push({ pickup_date: { gte: new Date(from) } });
      }
      if (to) {
        const toDate = new Date(to);
        toDate.setHours(23, 59, 59, 999);
        dateFilters.push({ created_at: { lte: toDate } });
        dateFilters.push({ pickup_date: { lte: toDate } });
      }
      baseWhere.OR = dateFilters;
    }

    // Fetch bookings with all related data
    const bookings = await this.prisma.booking.findMany({
      where: {
        ...baseWhere,
        OR: search ? [
          { booking_number: { contains: search, mode: 'insensitive' } },
          { booking_reference: { contains: search, mode: 'insensitive' } },
          { trips: { some: { trip_number: { contains: search, mode: 'insensitive' } } } },
          { pickup_city: { contains: search, mode: 'insensitive' } },
          { drop_city: { contains: search, mode: 'insensitive' } },
          { goods_description: { contains: search, mode: 'insensitive' } },
          { customer_first_name: { contains: search, mode: 'insensitive' } },
          { customer_last_name: { contains: search, mode: 'insensitive' } },
          { mobile_snapshot: { contains: search, mode: 'insensitive' } },
        ] : undefined,
      },
      include: {
        trips: {
          include: {
            vehicleHire: {
              include: {
                vehicle: { select: { vehicle_number: true, vehicle_type: true } },
                vendor: { select: { owner_id: true, owner_name: true, company_name: true } },
                driver: { select: { driver_id: true, driver_name: true } },
              },
            },
            client: { select: { client_id: true, company_name: true, contact_person: true, phone: true } },
            vehicle: { select: { vehicle_number: true, vehicle_type: true } },
            transportOwner: { select: { owner_id: true, owner_name: true, company_name: true } },
            driver: { select: { driver_id: true, driver_name: true } },
            financialTransactions: {
              orderBy: { transaction_date: 'desc' },
              take: 10,
            },
            payments: {
              orderBy: { payment_date: 'desc' },
              take: 10,
            },
            tripAdvances: {
              orderBy: { created_at: 'desc' },
              take: 5,
            },
            tripSettlements: {
              orderBy: { created_at: 'desc' },
              take: 5,
            },
          },
        },
        client: { select: { client_id: true, company_name: true, contact_person: true, phone: true } },
        user: { select: { first_name: true, last_name: true, phone: true } },
      },
      orderBy: { created_at: 'desc' },
      take: 500, // Fetch more for in-memory filtering and pagination
    });

    // Process each booking to compute real financial figures
    const operations = [];

    for (const booking of bookings) {
      const trip = booking.trips?.[0];
      if (!trip) continue; // Only show bookings with trips (operational orders)

      // Get vehicle hire info
      const vehicleHire = trip.vehicleHire;
      const vehicle = trip.vehicle || vehicleHire?.vehicle;
      const vendor = trip.transportOwner || vehicleHire?.vendor;
      const driver = trip.driver || vehicleHire?.driver;

      // Client info
      const client = booking.client || trip.client || booking.user;

      // Compute customer side financials
      const freightAmount = Number(booking.final_price || booking.estimated_price || trip.freight_amount || 0);

      // Get customer payments from FinancialTransaction
      const customerPayments = trip.financialTransactions?.filter(tx =>
        (tx.transaction_type === 'CUSTOMER_PAYMENT' || tx.transaction_type === 'CLIENT_PAYMENT') &&
        tx.direction === 'CREDIT' &&
        tx.status !== 'cancelled' && tx.status !== 'refunded'
      ) || [];

      const clientReceived = customerPayments.reduce((sum, tx) => money.add(sum, Number(tx.amount || 0)), 0);
      const clientBalanceDue = money.max(0, money.sub(freightAmount, clientReceived));
      const clientPaymentStatus = clientReceived >= freightAmount && freightAmount > 0 ? 'Paid'
        : clientReceived > 0 ? 'Partial' : 'Pending';

      // Get TripPayments (client payments)
      const tripClientPayments = trip.payments?.filter(p =>
        p.payment_category === 'CLIENT_PAYMENT' && p.amount
      ) || [];
      const tripClientReceived = tripClientPayments.reduce((sum, p) => money.add(sum, Number(p.amount || 0)), 0);

      // Combine both sources (avoid double-counting by using the larger)
      const totalClientReceived = money.max(clientReceived, tripClientReceived);

      // Vehicle Hire / Vendor Side
      let grossVehicleHire = 0;
      let vendorPaid = 0;
      let vendorBalancePayable = 0;
      let vendorPaymentStatus = 'No Hire';

      if (vehicleHire) {
        grossVehicleHire = Number(vehicleHire.gross_hire || 0);

        // Vendor advances
        const vendorAdvances = trip.financialTransactions?.filter(tx =>
          tx.transaction_type === 'OWNER_ADVANCE' && tx.direction === 'DEBIT' &&
          tx.status !== 'cancelled' && tx.status !== 'refunded'
        ) || [];
        const ownerAdvancesSum = vendorAdvances.reduce((sum, tx) => money.add(sum, Number(tx.amount || 0)), 0);

        // Vendor settlements
        const vendorSettlements = trip.financialTransactions?.filter(tx =>
          tx.transaction_type === 'OWNER_SETTLEMENT' && tx.direction === 'DEBIT' &&
          tx.status !== 'cancelled' && tx.status !== 'refunded'
        ) || [];
        const ownerSettlementsSum = vendorSettlements.reduce((sum, tx) => money.add(sum, Number(tx.amount || 0)), 0);

        // Driver advances (part of vendor payable if driver is paid by vendor)
        const driverAdvances = trip.financialTransactions?.filter(tx =>
          tx.transaction_type === 'DRIVER_ADVANCE' && tx.direction === 'DEBIT' &&
          tx.status !== 'cancelled' && tx.status !== 'refunded'
        ) || [];
        const driverAdvancesSum = driverAdvances.reduce((sum, tx) => money.add(sum, Number(tx.amount || 0)), 0);

        // Driver settlements
        const driverSettlements = trip.financialTransactions?.filter(tx =>
          tx.transaction_type === 'DRIVER_SETTLEMENT' && tx.direction === 'DEBIT' &&
          tx.status !== 'cancelled' && tx.status !== 'refunded'
        ) || [];
        const driverSettlementsSum = driverSettlements.reduce((sum, tx) => money.add(sum, Number(tx.amount || 0)), 0);

        // Also check TripAdvance and TripSettlement records
        const tripOwnerAdvances = trip.tripAdvances?.filter(a =>
          a.advance_type === 'OWNER_ADVANCE' && a.amount
        ) || [];
        const tripOwnerAdvancesSum = tripOwnerAdvances.reduce((sum, a) => money.add(sum, Number(a.amount || 0)), 0);

        const tripDriverAdvances = trip.tripAdvances?.filter(a =>
          a.advance_type === 'DRIVER_ADVANCE' && a.amount
        ) || [];
        const tripDriverAdvancesSum = tripDriverAdvances.reduce((sum, a) => money.add(sum, Number(a.amount || 0)), 0);

        const tripOwnerSettlements = trip.tripSettlements?.filter(s =>
          s.settlement_type === 'OWNER_SETTLEMENT' && s.amount
        ) || [];
        const tripOwnerSettlementsSum = tripOwnerSettlements.reduce((sum, s) => money.add(sum, Number(s.amount || 0)), 0);

        const tripDriverSettlements = trip.tripSettlements?.filter(s =>
          s.settlement_type === 'DRIVER_SETTLEMENT' && s.amount
        ) || [];
        const tripDriverSettlementsSum = tripDriverSettlements.reduce((sum, s) => money.add(sum, Number(s.amount || 0)), 0);

        // Use the larger of FinancialTransaction vs TripAdvance/Settlement
        const totalOwnerAdvances = money.max(ownerAdvancesSum, tripOwnerAdvancesSum);
        const totalDriverAdvances = money.max(driverAdvancesSum, tripDriverAdvancesSum);
        const totalOwnerSettlements = money.max(ownerSettlementsSum, tripOwnerSettlementsSum);
        const totalDriverSettlements = money.max(driverSettlementsSum, tripDriverSettlementsSum);

        vendorPaid = money.add(
          money.add(totalOwnerAdvances, totalDriverAdvances),
          money.add(totalOwnerSettlements, totalDriverSettlements)
        );
        vendorBalancePayable = money.max(0, money.sub(grossVehicleHire, vendorPaid));

        vendorPaymentStatus = vendorPaid >= grossVehicleHire && grossVehicleHire > 0 ? 'Paid'
          : vendorPaid > 0 ? 'Partial' : 'Pending';
      }

      // Commission (5% fixed policy)
      const commissionRatePct = commissionPolicy.DEFAULT_COMMISSION_PERCENTAGE;
      const commissionAmount = Number(vehicleHire?.commission_amount || money.percent(freightAmount, commissionPolicy.DEFAULT_COMMISSION_PERCENTAGE));

      // Transaction count
      const transactionCount = (trip.financialTransactions?.length || 0) +
        (trip.payments?.length || 0) +
        (trip.advances?.length || 0) +
        (trip.settlements?.length || 0);

      // Operational status
      let operationalStatus = trip.status || 'Waiting';
      if (vehicleHire) {
        if (['ACTIVE', 'COMPLETED'].includes(vehicleHire.status)) {
          operationalStatus = 'Vehicle Hired';
          if (trip.status === 'IN_TRANSIT') operationalStatus = 'In Transit';
          else if (trip.status === 'DELIVERED') operationalStatus = 'Delivered';
        }
      }

      const operation = {
        bookingId: booking.booking_id,
        tripId: trip.trip_id,
        vehicleHireId: vehicleHire?.hire_id || null,
        orderNumber: booking.booking_number,
        tripNumber: trip.trip_number,
        tripDate: trip.trip_date,
        operationalStatus,
        clientId: client?.client_id || null,
        clientName: client?.company_name || client?.contact_person || `${booking.customer_first_name || ''} ${booking.customer_last_name || ''}`.trim() || '—',
        clientMobile: client?.phone || booking.mobile_snapshot || booking.customer_phone || '—',
        route: `${booking.pickup_city || trip.pickup_city || '—'} → ${booking.drop_city || trip.drop_city || '—'}`,
        goodsSummary: booking.goods_description || trip.goods_description || '—',
        vehicleNumber: vehicle?.vehicle_number || vehicleHire?.vehicle?.vehicle_number || 'Pending Assignment',
        vendorName: vendor?.company_name || vendor?.owner_name || driver?.driver_name || 'Unassigned',
        vendorId: vendor?.owner_id || driver?.driver_id || null,

        // Customer side
        clientFreight: freightAmount,
        clientReceived: totalClientReceived,
        clientBalanceDue,
        clientPaymentStatus,

        // Vehicle Hire / Vendor side
        grossVehicleHire,
        vendorPaid,
        vendorBalancePayable,
        vendorPaymentStatus,

        // Commission
        commissionAmount,
        commissionRatePct,

        transactionCount,
      };

      // Apply scope filter
      let include = true;
      if (scope === 'pending_collection' && clientBalanceDue <= 0) include = false;
      if (scope === 'pending_hire' && vehicleHire) include = false;
      if (scope === 'vendor_payable' && (!vehicleHire || vendorBalancePayable <= 0)) include = false;

      if (include) {
        operations.push(operation);
      }
    }

    // Sort by tripDate desc (newest first)
    operations.sort((a, b) => new Date(b.tripDate || 0) - new Date(a.tripDate || 0));

    // Pagination
    const total = operations.length;
    const start = (page - 1) * limit;
    const paged = operations.slice(start, start + limit);

    return {
      data: paged,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        pages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get complete transaction ledger for a specific booking/trip.
   *
   * @param {Object} params - { bookingId, tripId, bookingNumber, tripNumber }
   * @returns {Promise<Object>} Complete commercial summary + all transactions
   */
  async getOperationLedger({ bookingId, tripId, bookingNumber, tripNumber }) {
    let booking, trip;

    if (bookingNumber) {
      booking = await this.prisma.booking.findUnique({
        where: { booking_number: bookingNumber },
        include: { trip: true },
      });
      if (booking) trip = booking.trip;
    } else if (tripNumber) {
      trip = await this.prisma.trip.findUnique({
        where: { trip_number: tripNumber },
        include: { booking: true },
      });
      if (trip) booking = trip.booking;
    } else if (bookingId) {
      booking = await this.prisma.booking.findUnique({
        where: { booking_id: Number(bookingId) },
        include: { trip: true },
      });
      if (booking) trip = booking.trip;
    } else if (tripId) {
      trip = await this.prisma.trip.findUnique({
        where: { trip_id: Number(tripId) },
        include: { booking: true },
      });
      if (trip) booking = trip.booking;
    }

    if (!trip) {
      throw new NotFoundError('Trip not found');
    }

    // Fetch all related data
    const [vehicleHire, financialTransactions, tripPayments, tripAdvances, tripSettlements, commissionRecord] = await Promise.all([
      this.prisma.vehicleHire.findUnique({ where: { trip_id: trip.trip_id }, include: { vehicle: true, vendor: true, driver: true } }),
      this.prisma.financialTransaction.findMany({
        where: { trip_id: trip.trip_id },
        orderBy: { transaction_date: 'asc' },
      }),
      this.prisma.tripPayment.findMany({
        where: { trip_id: trip.trip_id },
        orderBy: { payment_date: 'asc' },
      }),
      this.prisma.tripAdvance.findMany({
        where: { trip_id: trip.trip_id },
        orderBy: { created_at: 'asc' },
      }),
      this.prisma.tripSettlement.findMany({
        where: { trip_id: trip.trip_id },
        orderBy: { created_at: 'asc' },
      }),
      this.prisma.commissionRecord.findFirst({ where: { trip_id: trip.trip_id } }),
    ]);

    // Compute summary
    const freightAmount = Number(booking?.final_price || booking?.estimated_price || trip.freight_amount || 0);
    const grossHire = Number(vehicleHire?.gross_hire || 0);
    const commissionAmount = Number(vehicleHire?.commission_amount || commissionRecord?.commission_amount || (freightAmount * 0.05));
    const commissionRatePct = 5;

    // Customer payments
    const customerPayments = financialTransactions.filter(tx =>
      (tx.transaction_type === 'CUSTOMER_PAYMENT' || tx.transaction_type === 'CLIENT_PAYMENT') &&
      tx.direction === 'CREDIT' &&
      tx.status !== 'CANCELLED' && tx.status !== 'REFUNDED'
    );
    const clientReceived = customerPayments.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
    const tripClientPayments = tripPayments.filter(p => p.payment_category === 'CLIENT_PAYMENT');
    const tripClientReceived = tripClientPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const totalClientReceived = Math.max(clientReceived, tripClientReceived);

    // Vendor payments
    const vendorAdvances = financialTransactions.filter(tx =>
      tx.transaction_type === 'OWNER_ADVANCE' && tx.direction === 'DEBIT' &&
      tx.status !== 'CANCELLED' && tx.status !== 'REFUNDED'
    );
    const ownerAdvancesSum = vendorAdvances.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);

    const vendorSettlements = financialTransactions.filter(tx =>
      tx.transaction_type === 'OWNER_SETTLEMENT' && tx.direction === 'DEBIT' &&
      tx.status !== 'CANCELLED' && tx.status !== 'REFUNDED'
    );
    const ownerSettlementsSum = vendorSettlements.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);

    const driverAdvances = financialTransactions.filter(tx =>
      tx.transaction_type === 'DRIVER_ADVANCE' && tx.direction === 'DEBIT' &&
      tx.status !== 'CANCELLED' && tx.status !== 'REFUNDED'
    );
    const driverAdvancesSum = driverAdvances.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);

    const driverSettlements = financialTransactions.filter(tx =>
      tx.transaction_type === 'DRIVER_SETTLEMENT' && tx.direction === 'DEBIT' &&
      tx.status !== 'CANCELLED' && tx.status !== 'REFUNDED'
    );
    const driverSettlementsSum = driverSettlements.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);

    const tripOwnerAdvances = tripAdvances.filter(a => a.advance_type === 'OWNER_ADVANCE');
    const tripOwnerAdvancesSum = tripOwnerAdvances.reduce((sum, a) => sum + Number(a.amount || 0), 0);
    const tripDriverAdvances = tripAdvances.filter(a => a.advance_type === 'DRIVER_ADVANCE');
    const tripDriverAdvancesSum = tripDriverAdvances.reduce((sum, a) => sum + Number(a.amount || 0), 0);

    const tripOwnerSettlements = tripSettlements.filter(s => s.settlement_type === 'OWNER_SETTLEMENT');
    const tripOwnerSettlementsSum = tripOwnerSettlements.reduce((sum, s) => sum + Number(s.amount || 0), 0);
    const tripDriverSettlements = tripSettlements.filter(s => s.settlement_type === 'DRIVER_SETTLEMENT');
    const tripDriverSettlementsSum = tripDriverSettlements.reduce((sum, s) => sum + Number(s.amount || 0), 0);

    const totalVendorPaid = Math.max(ownerAdvancesSum, tripOwnerAdvancesSum) +
      Math.max(driverAdvancesSum, tripDriverAdvancesSum) +
      Math.max(ownerSettlementsSum, tripOwnerSettlementsSum) +
      Math.max(driverSettlementsSum, tripDriverSettlementsSum);

    // Build unified transaction list
    const unifiedTransactions = [];

    // FinancialTransactions
    for (const tx of financialTransactions) {
      let side = 'UNKNOWN';
      let direction = tx.direction;
      if (['CUSTOMER_PAYMENT', 'CLIENT_PAYMENT'].includes(tx.transaction_type)) side = 'CUSTOMER';
      else if (['OWNER_ADVANCE', 'OWNER_SETTLEMENT'].includes(tx.transaction_type)) side = 'VENDOR';
      else if (['DRIVER_ADVANCE', 'DRIVER_SETTLEMENT'].includes(tx.transaction_type)) side = 'VENDOR';
      else if (tx.transaction_type === 'COMMISSION') side = 'COMMISSION';
      else if (tx.transaction_type === 'TRIP_EXPENSE') side = 'EXPENSE';
      else if (tx.transaction_type === 'REVERSAL') side = 'REVERSAL';

      unifiedTransactions.push({
        transactionId: tx.transaction_id,
        voucherNumber: tx.voucher_number,
        date: tx.transaction_date,
        side,
        transactionType: tx.transaction_type,
        direction,
        amount: Number(tx.amount || 0),
        paymentMethod: tx.payment_method,
        referenceNumber: tx.reference_number,
        notes: tx.notes,
        status: tx.status,
        source: 'FINANCIAL_TRANSACTION',
      });
    }

    // TripPayments
    for (const p of tripPayments) {
      unifiedTransactions.push({
        transactionId: p.payment_id,
        voucherNumber: `TP-${String(p.payment_id).padStart(6, '0')}`,
        date: p.payment_date,
        side: p.payment_category === 'CLIENT_PAYMENT' ? 'CUSTOMER' : 'VENDOR',
        transactionType: p.payment_category,
        direction: 'CREDIT',
        amount: Number(p.amount || 0),
        paymentMethod: p.payment_method,
        referenceNumber: p.reference,
        notes: p.notes,
        status: 'PAID',
        source: 'TRIP_PAYMENT',
      });
    }

    // TripAdvances
    for (const a of tripAdvances) {
      unifiedTransactions.push({
        transactionId: a.advance_id,
        voucherNumber: `TA-${String(a.advance_id).padStart(6, '0')}`,
        date: a.created_at,
        side: a.advance_type === 'OWNER_ADVANCE' ? 'VENDOR' : 'VENDOR',
        transactionType: a.advance_type,
        direction: 'DEBIT',
        amount: Number(a.amount || 0),
        paymentMethod: null,
        referenceNumber: null,
        notes: a.remarks,
        status: a.status,
        source: 'TRIP_ADVANCE',
      });
    }

    // TripSettlements
    for (const s of tripSettlements) {
      unifiedTransactions.push({
        transactionId: s.settlement_id,
        voucherNumber: `TS-${String(s.settlement_id).padStart(6, '0')}`,
        date: s.created_at,
        side: s.settlement_type === 'OWNER_SETTLEMENT' ? 'VENDOR' : 'VENDOR',
        transactionType: s.settlement_type,
        direction: 'DEBIT',
        amount: Number(s.amount || 0),
        paymentMethod: null,
        referenceNumber: s.reference_number,
        notes: s.notes,
        status: s.status,
        source: 'TRIP_SETTLEMENT',
      });
    }

    // Sort chronologically
    unifiedTransactions.sort((a, b) => new Date(a.date) - new Date(b.date));

    return {
      summary: {
        bookingId: booking?.booking_id || null,
        tripId: trip.trip_id,
        bookingNumber: booking?.booking_number || null,
        tripNumber: trip.trip_number,
        clientName: booking?.client?.company_name || booking?.customer_first_name || '—',
        route: `${booking?.pickup_city || trip.pickup_city || '—'} → ${booking?.drop_city || trip.drop_city || '—'}`,
        vehicleNumber: vehicleHire?.vehicle?.vehicle_number || 'Pending Assignment',
        vendorName: vehicleHire?.vendor?.company_name || vehicleHire?.vendor?.owner_name || vehicleHire?.driver?.driver_name || 'Unassigned',
        clientFreight: freightAmount,
        clientReceived: totalClientReceived,
        clientBalanceDue: Math.max(0, freightAmount - totalClientReceived),
        grossVehicleHire: grossHire,
        vendorPaid: totalVendorPaid,
        vendorBalancePayable: Math.max(0, grossHire - totalVendorPaid),
        commissionAmount,
        commissionRatePct,
      },
      transactions: unifiedTransactions,
    };
  }

  /**
   * Create a new financial transaction on an operation (booking/trip).
   *
   * @param {Object} params
   * @param {number} params.tripId - Trip ID
   * @param {string} params.transactionType - 'CUSTOMER_RECEIPT' | 'VENDOR_ADVANCE' | 'VENDOR_PAYOUT' | 'DRIVER_ADVANCE' | 'HIRE_RATE_UPDATE' | 'COMMISSION_ADJUSTMENT'
   * @param {number} params.amount
   * @param {string} params.paymentMethod - 'CASH' | 'UPI' | 'BANK' | 'CHEQUE' | 'SETTLEMENT'
   * @param {Date} [params.transactionDate]
   * @param {string} [params.referenceNumber]
   * @param {string} [params.notes]
   * @param {Object} params.user - Admin user
   * @returns {Promise<Object>} Created transaction
   */
  async createOperationTransaction({
    tripId,
    transactionType,
    amount,
    paymentMethod,
    transactionDate,
    referenceNumber,
    notes,
    user,
  }) {
    const trip = await this.prisma.trip.findUnique({
      where: { trip_id: tripId },
      include: { booking: true, vehicleHire: true },
    });

    if (!trip) throw new NotFoundError('Trip not found');

    const booking = trip.booking;
    const vehicleHire = trip.vehicleHire;

    // Map transaction types to internal types
    const typeMap = {
      CUSTOMER_RECEIPT: { txType: 'CUSTOMER_PAYMENT', direction: 'CREDIT', fromParty: 'CUSTOMER', toParty: 'BIHAR_TRANSPORT', purpose: 'Freight Payment' },
      VENDOR_ADVANCE: { txType: 'OWNER_ADVANCE', direction: 'DEBIT', fromParty: 'BIHAR_TRANSPORT', toParty: 'VENDOR', purpose: 'Vendor Advance' },
      VENDOR_PAYOUT: { txType: 'OWNER_SETTLEMENT', direction: 'DEBIT', fromParty: 'BIHAR_TRANSPORT', toParty: 'VENDOR', purpose: 'Vendor Settlement' },
      DRIVER_ADVANCE: { txType: 'DRIVER_ADVANCE', direction: 'DEBIT', fromParty: 'BIHAR_TRANSPORT', toParty: 'DRIVER', purpose: 'Driver Advance' },
      COMMISSION_ADJUSTMENT: { txType: 'COMMISSION', direction: 'CREDIT', fromParty: 'CUSTOMER', toParty: 'BIHAR_TRANSPORT', purpose: 'Commission Adjustment' },
      HIRE_RATE_UPDATE: { txType: 'ADJUSTMENT', direction: 'DEBIT', fromParty: 'BIHAR_TRANSPORT', toParty: 'VENDOR', purpose: 'Hire Rate Update' },
    };

    const mapping = typeMap[transactionType];
    if (!mapping) throw new ValidationError(`Invalid transaction type: ${transactionType}`);

    const { txType, direction, fromParty, toParty, purpose } = mapping;

    // Get or create trip financial record
    let tripFinancial = await this.prisma.tripFinancial.findUnique({
      where: { booking_id: booking.booking_id },
    });
    if (!tripFinancial) {
      tripFinancial = await this.prisma.tripFinancial.create({
        data: {
          booking_id: booking.booking_id,
          trip_id: trip.trip_id,
          customer_fare: Number(booking.final_price || booking.estimated_price || 0),
          status: 'CALCULATED',
        },
      });
    }

    // Generate voucher number
    const docNumService = require('./DocumentNumberService');
    const docNum = new docNumService({ prisma: this.prisma });
    const voucherNumber = await docNum.nextNumber('MONEY_RECEIPT');

    // Create transaction inside a Prisma transaction
    const result = await this.prisma.$transaction(async (tx) => {
      const created = await tx.financialTransaction.create({
        data: {
          trip_financial_id: tripFinancial.trip_financial_id,
          booking_id: booking.booking_id,
          trip_id: trip.trip_id,
          transaction_type: txType,
          amount,
          direction,
          from_party: fromParty,
          to_party: toParty,
          purpose,
          payment_method: paymentMethod,
          reference_number: referenceNumber || null,
          transaction_date: transactionDate ? new Date(transactionDate) : new Date(),
          status: 'PAID',
          notes: notes || null,
          created_by: user?.user_id || null,
          voucher_number: voucherNumber.number,
        },
      });

      // If HIRE_RATE_UPDATE, also update vehicleHire.gross_hire
      if (transactionType === 'HIRE_RATE_UPDATE' && vehicleHire) {
        await tx.vehicleHire.update({
          where: { hire_id: vehicleHire.hire_id },
          data: { gross_hire: amount, updated_at: new Date() },
        });
      }

      // Audit log
      await tx.auditLog.create({
        data: {
          user_id: user?.user_id || null,
          user_role: user?.role || 'admin',
          action: 'OPERATION_TRANSACTION_CREATED',
          entity_type: 'FinancialTransaction',
          entity_id: created.transaction_id,
          new_value: {
            transaction_type: txType,
            amount,
            booking_number: booking.booking_number,
            trip_number: trip.trip_number,
            transaction_type_param: transactionType,
          },
          reason: `Manual ${transactionType.toLowerCase().replace('_', ' ')} recorded on ${booking.booking_number}/${trip.trip_number}`,
        },
      });

      return created;
    }, { maxWait: 15000, timeout: 15000 });

    return result;
  }

  /**
   * Edit an existing financial transaction (mutable fields only).
   * For amount changes, creates a reversal + corrected transaction.
   *
   * @param {Object} params
   * @param {number} params.transactionId
   * @param {Object} params.updates - { paymentMethod, referenceNumber, notes, transactionDate, amount }
   * @param {Object} params.user
   * @returns {Promise<Object>} Updated transaction
   */
  async editTransaction({ transactionId, updates, user }) {
    const existing = await this.prisma.financialTransaction.findUnique({
      where: { transaction_id: Number(transactionId) },
      include: { trip: { include: { booking: true, vehicleHire: true } } },
    });

    if (!existing) throw new NotFoundError('Transaction not found');

    // For amount changes: create reversal + new transaction
    if (updates.amount !== undefined && Number(updates.amount) !== Number(existing.amount)) {
      return this._reverseAndRepost({
        originalTransaction: existing,
        newAmount: Number(updates.amount),
        user,
        otherUpdates: { paymentMethod: updates.paymentMethod, referenceNumber: updates.referenceNumber, notes: updates.notes, transactionDate: updates.transactionDate },
      });
    }

    // For mutable fields only: direct update
    const updated = await this.prisma.financialTransaction.update({
      where: { transaction_id: Number(transactionId) },
      data: {
        payment_method: updates.paymentMethod || existing.payment_method,
        reference_number: updates.referenceNumber !== undefined ? updates.referenceNumber : existing.reference_number,
        notes: updates.notes !== undefined ? updates.notes : existing.notes,
        transaction_date: updates.transactionDate ? new Date(updates.transactionDate) : existing.transaction_date,
        updated_at: new Date(),
      },
    });

    // Audit log
    await this.prisma.auditLog.create({
      data: {
        user_id: user?.user_id || null,
        user_role: user?.role || 'admin',
        action: 'TRANSACTION_EDITED',
        entity_type: 'FinancialTransaction',
        entity_id: Number(transactionId),
        new_value: updates,
        old_value: { ...existing },
        reason: `Edited transaction ${existing.voucher_number} on ${existing.trip?.booking?.booking_number}/${existing.trip?.trip_number}`,
      },
    });

    return updated;
  }

  /**
   * Reverse a transaction atomically (creates REVERSAL row).
   *
   * @param {Object} params
   * @param {number} params.transactionId
   * @param {string} [params.reason]
   * @param {Object} params.user
   * @returns {Promise<Object>} Reversal transaction
   */
  async reverseTransaction({ transactionId, reason, user }) {
    const existing = await this.prisma.financialTransaction.findUnique({
      where: { transaction_id: Number(transactionId) },
      include: { trip: { include: { booking: true, vehicleHire: true } } },
    });

    if (!existing) throw new NotFoundError('Transaction not found');
    if (existing.status === 'CANCELLED' || existing.status === 'REFUNDED') {
      throw new ValidationError('Transaction already reversed');
    }
    if (existing.transaction_type === 'REVERSAL') {
      throw new ValidationError('Cannot reverse a reversal transaction');
    }

    return this._reverseAndRepost({
      originalTransaction: existing,
      newAmount: 0, // Full reversal
      user,
      otherUpdates: {},
      reversalReason: reason,
    });
  }

  /**
   * Internal: Create reversal + corrected reposting in one atomic transaction.
   */
  async _reverseAndRepost({ originalTransaction, newAmount, user, otherUpdates, reversalReason }) {
    const { prisma } = this;
    const docNumService = require('./DocumentNumberService');
    const docNum = new docNumService({ prisma });

    return prisma.$transaction(async (tx) => {
      // 1. Create REVERSAL row (opposite direction, same amount as original)
      const reversalVoucher = await docNum.nextNumber('REVERSAL_VOUCHER');
      const reversal = await tx.financialTransaction.create({
        data: {
          trip_financial_id: originalTransaction.trip_financial_id,
          booking_id: originalTransaction.booking_id,
          trip_id: originalTransaction.trip_id,
          transaction_type: 'REVERSAL',
          amount: Number(originalTransaction.amount || 0),
          direction: originalTransaction.direction === 'CREDIT' ? 'DEBIT' : 'CREDIT',
          from_party: originalTransaction.to_party,
          to_party: originalTransaction.from_party,
          purpose: `Reversal: ${reversalReason || originalTransaction.purpose || originalTransaction.transaction_type}`,
          payment_method: originalTransaction.payment_method,
          reference_number: originalTransaction.reference_number,
          transaction_date: new Date(),
          status: 'REFUNDED',
          notes: `Reversal of ${originalTransaction.voucher_number}. ${reversalReason || ''}`,
          created_by: user?.user_id || null,
          metadata: JSON.stringify({
            original_transaction_id: originalTransaction.transaction_id,
            original_voucher_number: originalTransaction.voucher_number,
          }),
          voucher_number: reversalVoucher.number,
        },
      });

      // 2. Mark original as REFUNDED
      await tx.financialTransaction.update({
        where: { transaction_id: originalTransaction.transaction_id },
        data: { status: 'REFUNDED', updated_at: new Date() },
      });

      // 3. If newAmount > 0, create corrected replacement transaction
      let replacement = null;
      if (newAmount > 0) {
        const newVoucher = await docNum.nextNumber('MONEY_RECEIPT');
        replacement = await tx.financialTransaction.create({
          data: {
            trip_financial_id: originalTransaction.trip_financial_id,
            booking_id: originalTransaction.booking_id,
            trip_id: originalTransaction.trip_id,
            transaction_type: originalTransaction.transaction_type,
            amount: newAmount,
            direction: originalTransaction.direction,
            from_party: originalTransaction.from_party,
            to_party: originalTransaction.to_party,
            purpose: originalTransaction.purpose,
            payment_method: otherUpdates.paymentMethod || originalTransaction.payment_method,
            reference_number: otherUpdates.referenceNumber !== undefined ? otherUpdates.referenceNumber : originalTransaction.reference_number,
            transaction_date: otherUpdates.transactionDate ? new Date(otherUpdates.transactionDate) : originalTransaction.transaction_date,
            status: 'PAID',
            notes: otherUpdates.notes !== undefined ? otherUpdates.notes : originalTransaction.notes,
            created_by: user?.user_id || null,
            voucher_number: newVoucher.number,
          },
        });
      }

      // 4. Audit log
      await tx.auditLog.create({
        data: {
          user_id: user?.user_id || null,
          user_role: user?.role || 'admin',
          action: 'TRANSACTION_REVERSED',
          entity_type: 'FinancialTransaction',
          entity_id: originalTransaction.transaction_id,
          new_value: {
            reversal_id: reversal.transaction_id,
            reversal_voucher: reversal.voucher_number,
            replacement_id: replacement?.transaction_id,
            replacement_voucher: replacement?.voucher_number,
            new_amount: newAmount,
            original_amount: Number(originalTransaction.amount || 0),
          },
          reason: `Reversed ${originalTransaction.voucher_number} on ${originalTransaction.trip?.booking?.booking_number}/${originalTransaction.trip?.trip_number}. ${reversalReason || ''}`,
        },
      });

      return { reversal, replacement, original: originalTransaction };
    }, { maxWait: 15000, timeout: 15000 });
  }
}

module.exports = CanonicalFinancialService;
