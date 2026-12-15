/**
 * financeRoutes
 * ---------------------------------------------------------------------------
 * HTTP surface for the Finance module. Mounted at `/api/admin/finance`.
 *
 * READ   every authenticated admin/operator may look at money.
 * WRITE  `FinancePostingService` independently requires admin/super_admin,
 *        so an operator who calls a POST gets a 403 even though `adminOnly`
 *        (which also admits operators) let the request reach the handler.
 *
 * RESPONSE SHAPE
 *   { success: true, data: … }
 *   Errors keep the project convention: { success: false, message } with the
 *   service's status code.
 */

const express = require('express');
const router = express.Router();
const { protect, adminOnly } = require('../middleware/auth');
const FinanceReportingService = require('../services/FinanceReportingService');
const FinancePostingService = require('../services/FinancePostingService');
const FinanceReconciliationService = require('../services/FinanceReconciliationService');
const CanonicalFinancialService = require('../services/CanonicalFinancialService');

const reporting = new FinanceReportingService();
const posting = new FinancePostingService();
const reconciliation = new FinanceReconciliationService();
const canonicalFinancials = new CanonicalFinancialService();

function fail(res, error, label) {
  console.error(`${label}:`, error);
  const status = error.statusCode || 500;
  return res.status(status).json({
    success: false,
    message: error.message || 'Server error',
    errorCode: error.errorCode || undefined,
    details: Array.isArray(error.details) && error.details.length ? error.details : undefined,
  });
}

const read = (handler, label) => async (req, res) => {
  try {
    return res.json({ success: true, data: await handler(req) });
  } catch (error) {
    return fail(res, error, label);
  }
};

const write = (handler, label) => async (req, res) => {
  try {
    return res.status(201).json({ success: true, data: await handler(req) });
  } catch (error) {
    return fail(res, error, label);
  }
};

// Every route requires an authenticated admin-area user.
router.use(protect, adminOnly);

// ===========================================================================
// LOOKUPS
// ===========================================================================

router.get('/lookups', read(async (req) => {
  const [vendors, clients, pumps, openInvoices, trips] = await Promise.all([
    reporting.prisma.vehicleOwner.findMany({
      where: { is_active: true },
      select: { owner_id: true, owner_name: true, company_name: true, mobile: true, city: true },
      orderBy: [{ company_name: 'asc' }, { owner_name: 'asc' }],
      take: 500,
    }),
    reporting.prisma.client.findMany({
      where: { is_active: true },
      select: { client_id: true, company_name: true, contact_person: true, phone: true },
      orderBy: { company_name: 'asc' },
      take: 500,
    }),
    reporting.prisma.petrolPump.findMany({
      where: { is_active: true },
      select: { pump_id: true, pump_name: true, pump_code: true, city: true, current_balance: true, credit_limit: true },
      orderBy: { pump_name: 'asc' },
      take: 500,
    }),
    reporting.prisma.invoice.findMany({
      where: { status: { notIn: ['CANCELLED', 'PAID'] } },
      select: {
        invoice_id: true,
        invoice_number: true,
        grand_total: true,
        total_amount: true,
        final_price: true,
        due_at: true,
        booking_id: true,
        trip_id: true,
        booking: { select: { booking_number: true, user: { select: { first_name: true, last_name: true } } } },
        trips: { select: { trip_number: true, client: { select: { company_name: true } } } },
      },
      orderBy: { created_at: 'desc' },
      take: 500,
    }),
    reporting.prisma.trip.findMany({
      where: { status: { notIn: ['CANCELLED', 'COMPLETED'] } },
      select: {
        trip_id: true,
        trip_number: true,
        pickup_city: true,
        freight_amount: true,
        transport_owner_id: true,
        booking_id: true,
        transportOwner: { select: { owner_id: true, owner_name: true, company_name: true } },
        client: { select: { company_name: true } },
      },
      orderBy: { trip_id: 'desc' },
      take: 300,
    }),
  ]);

  return {
    vendors: vendors.map((v) => ({
      vendor_id: v.owner_id,
      name: v.company_name || v.owner_name,
      mobile: v.mobile,
      city: v.city,
    })),
    clients,
    pumps,
    invoices: openInvoices.map((i) => {
      const user = i.booking?.user;
      return {
        invoice_id: i.invoice_id,
        invoice_number: i.invoice_number,
        invoice_total: Number(i.grand_total ?? i.total_amount ?? i.final_price ?? 0),
        due_at: i.due_at,
        booking_id: i.booking_id,
        booking_number: i.booking?.booking_number || null,
        trip_id: i.trip_id,
        trip_number: i.trips?.trip_number || null,
        customer_name:
          i.trips?.client?.company_name ||
          (user ? [user.first_name, user.last_name].filter(Boolean).join(' ') : 'Customer'),
      };
    }),
    trips: trips.map((t) => ({
      trip_id: t.trip_id,
      trip_number: t.trip_number,
      branch: t.pickup_city,
      freight_amount: Number(t.freight_amount || 0),
      vendor_id: t.transport_owner_id,
      vendor_name: t.transportOwner?.company_name || t.transportOwner?.owner_name || null,
      booking_id: t.booking_id,
      customer_name: t.client?.company_name || null,
    })),
  };
}, 'Finance lookups'));

// ===========================================================================
// READ ENDPOINTS
// ===========================================================================

router.get('/overview', read((req) => reporting.getOverview(req.query), 'Finance overview'));
router.get('/branches', read(() => reporting.getBranches(), 'Finance branches'));
router.get('/shipment-summary', read((req) => reporting.getShipmentSummary(req.query), 'Finance shipment summary'));
router.get('/reconciliation', read((req) => reconciliation.run(req.query), 'Finance reconciliation'));

router.get('/receivables', read((req) => reporting.getReceivables(req.query), 'Finance receivables'));
router.get('/client-due', read((req) => reporting.getClientDue(req.query), 'Finance client due'));

router.get('/payables', read((req) => reporting.getProviderPayables(req.query), 'Finance payables'));
router.get('/vendor-ledger/:vendorId', read(
  (req) => reporting.getVendorLedger(req.params.vendorId, req.query),
  'Finance vendor ledger',
));

router.get('/payments-received', read((req) => reporting.getPaymentsReceived(req.query), 'Finance receipts'));
router.get('/advances', read((req) => reporting.getAdvances(req.query), 'Finance advances'));
router.get('/commission', read((req) => reporting.getCommission(req.query), 'Finance commission'));
router.get('/settlements', read((req) => reporting.getSettlements(req.query), 'Finance settlements'));

router.get('/petrol-pumps', read((req) => reporting.getPetrolPump(req.query), 'Finance petrol pumps'));
router.get('/petrol-pumps/:pumpId/ledger', read(
  (req) => reporting.getPumpLedger(req.params.pumpId, req.query),
  'Finance pump ledger',
));

router.get('/transactions', read((req) => reporting.getTransactions(req.query), 'Finance transactions'));
router.get('/transactions/:id', read(
  async (req) => {
    const detail = await reporting.getTransactionDetail(req.params.id, String(req.query.kind || 'TRANSACTION').toUpperCase());
    if (!detail) {
      const error = new Error('Transaction not found');
      error.statusCode = 404;
      throw error;
    }
    return detail;
  },
  'Finance transaction detail',
));

router.get('/opening-balances', read((req) => posting.getOpeningBalances(req.query), 'Finance opening balances'));

router.get('/export/:section', read(
  (req) => reporting.exportSection(req.params.section, req.query),
  'Finance export',
));

// ===========================================================================
// WRITE ENDPOINTS
// ===========================================================================

router.post('/receipts', write((req) => posting.recordCustomerReceipt(req.body || {}, req.user), 'Post customer receipt'));
router.post('/vendor-payments', write((req) => posting.recordVendorPayment(req.body || {}, req.user), 'Post vendor payment'));
router.post('/commission-receipts', write((req) => posting.recordCommissionReceipt(req.body || {}, req.user), 'Post commission receipt'));

router.post('/advances', write((req) => posting.createAdvance(req.body || {}, req.user), 'Post advance'));
router.post('/advances/:advanceId/adjust', write(
  (req) => posting.adjustAdvance(req.params.advanceId, req.body || {}, req.user),
  'Adjust advance',
));

router.post('/settlements', write((req) => posting.createSettlement(req.body || {}, req.user), 'Post settlement'));

router.post('/petrol-pumps', write((req) => posting.createPump(req.body || {}, req.user), 'Create petrol pump'));
router.post('/petrol-pumps/fuel', write((req) => posting.recordFuel(req.body || {}, req.user), 'Post fuel transaction'));
router.post('/petrol-pumps/bills', write((req) => posting.createPumpBill(req.body || {}, req.user), 'Create pump bill'));
router.post('/petrol-pumps/payments', write((req) => posting.payPump(req.body || {}, req.user), 'Pay petrol pump'));

router.post('/opening-balances', write((req) => posting.setOpeningBalance(req.body || {}, req.user), 'Set opening balance'));

router.post('/transactions/:id/reverse', write(
  (req) => posting.reverseTransaction(req.params.id, req.body || {}, req.user),
  'Reverse transaction',
));

// ===========================================================================
// BOOKINGS & VEHICLE HIRING FINANCIAL OPERATIONS
// ===========================================================================

/**
 * GET /api/admin/finance/overview/operations
 * Live Bookings + Vehicle Hiring Financial Feed
 * Supports: search, scope (pending_collection, pending_hire, vendor_payable), from, to, page, limit
 */
router.get('/overview/operations', read(
  (req) => canonicalFinancials.getOperationsFeed(req.query),
  'Financial operations feed'
));

/**
 * GET /api/admin/finance/operations/:id/ledger
 * Complete transaction ledger for a specific booking/trip
 * Accepts: bookingId, tripId, bookingNumber, tripNumber as query params
 * Or the :id can be any of these identifiers
 */
router.get('/operations/:id/ledger', read(
  async (req) => {
    const identifier = req.params.id;
    const query = req.query || {};

    // Try to parse as numeric ID first
    const numericId = parseInt(identifier, 10);
    if (!Number.isNaN(numericId)) {
      // Could be bookingId or tripId - try both
      if (query.type === 'booking') {
        return canonicalFinancials.getOperationLedger({ bookingId: numericId });
      } else if (query.type === 'trip') {
        return canonicalFinancials.getOperationLedger({ tripId: numericId });
      } else {
        // Default to tripId
        return canonicalFinancials.getOperationLedger({ tripId: numericId });
      }
    }

    // Handle string identifiers (booking_number, trip_number)
    if (identifier.startsWith('BTB-') || identifier.startsWith('BTBT-')) {
      if (identifier.startsWith('BTB-')) {
        return canonicalFinancials.getOperationLedger({ bookingNumber: identifier });
      } else {
        return canonicalFinancials.getOperationLedger({ tripNumber: identifier });
      }
    }

    // Fallback to query params
    return canonicalFinancials.getOperationLedger({
      bookingId: query.bookingId ? parseInt(query.bookingId) : undefined,
      tripId: query.tripId ? parseInt(query.tripId) : undefined,
      bookingNumber: query.bookingNumber,
      tripNumber: query.tripNumber,
    });
  },
  'Operation ledger'
));

/**
 * POST /api/admin/finance/operations/:id/transactions
 * Create a new financial transaction on a booking/trip
 */
router.post('/operations/:id/transactions', write(
  async (req) => {
    const identifier = req.params.id;
    const body = req.body || {};
    const user = req.user;

    let tripId;

    // Resolve tripId from identifier
    if (/^\d+$/.test(identifier)) {
      tripId = parseInt(identifier, 10);
    } else if (identifier.startsWith('BTB-')) {
      const booking = await canonicalFinancials.prisma.booking.findUnique({
        where: {
          OR: [
            { booking_number: identifier },
            { booking_reference: identifier },
            { reference_code: identifier },
          ],
        },
        select: { trip: { select: { trip_id: true } } },
      });
      if (!booking?.trip?.trip_id) throw new NotFoundError('Trip not found for booking');
      tripId = booking.trip.trip_id;
    } else if (identifier.startsWith('BTBT-')) {
      const trip = await canonicalFinancials.prisma.trip.findUnique({
        where: { trip_number: identifier },
        select: { trip_id: true },
      });
      if (!trip?.trip_id) throw new NotFoundError('Trip not found');
      tripId = trip.trip_id;
    } else {
      throw new ValidationError('Invalid booking/trip identifier');
    }

    return canonicalFinancials.createOperationTransaction({
      tripId,
      transactionType: body.transactionType,
      amount: Number(body.amount),
      paymentMethod: body.paymentMethod,
      transactionDate: body.transactionDate,
      referenceNumber: body.referenceNumber,
      notes: body.notes,
      user,
    });
  },
  'Create operation transaction'
));

/**
 * PATCH /api/admin/finance/transactions/:transactionId
 * Edit an existing transaction (mutable fields or amount with reversal+repost)
 */
router.patch('/transactions/:transactionId', write(
  async (req) => {
    const transactionId = parseInt(req.params.transactionId, 10);
    if (Number.isNaN(transactionId)) throw new ValidationError('Invalid transaction ID');

    return canonicalFinancials.editTransaction({
      transactionId,
      updates: req.body || {},
      user: req.user,
    });
  },
  'Edit transaction'
));

/**
 * POST /api/admin/finance/transactions/:transactionId/reverse
 * Reverse a transaction atomically
 */
router.post('/transactions/:transactionId/reverse', write(
  async (req) => {
    const transactionId = parseInt(req.params.transactionId, 10);
    if (Number.isNaN(transactionId)) throw new ValidationError('Invalid transaction ID');

    return canonicalFinancials.reverseTransaction({
      transactionId,
      reason: req.body?.reason,
      user: req.user,
    });
  },
  'Reverse transaction (new endpoint)'
));

// ===========================================================================
// UNIFIED TRANSACTION RECORDING — Full-screen page support
// ===========================================================================

/**
 * GET /api/financials/transaction-context
 * Live context data for the Record Transaction page:
 * - Unpaid/partially paid invoices (Bill of Supply)
 * - Active bookings/trips with financial summaries
 * - Active clients, vendors, accounts
 */
router.get('/transaction-context', read(
  async (req) => {
    const { prisma } = require('../config/prisma');
    const money = require('../services/finance/money');
    const commissionPolicy = require('../config/commissionPolicy');
    const CommissionCalculator = require('../services/CommissionCalculator');

    // Unpaid / partially paid invoices (Bill of Supply)
    const invoices = await prisma.invoice.findMany({
      where: {
        status: { notIn: ['CANCELLED', 'PAID'] },
      },
      include: {
        booking: { select: { booking_number: true, trip: { select: { trip_number: true } } } },
        trips: { select: { trip_number: true, client: { select: { company_name: true } } } },
        client: { select: { company_name: true } },
      },
      orderBy: { created_at: 'desc' },
      take: 500,
    });

    // Active bookings/trips with financial summaries
    const bookingsAndTrips = await prisma.booking.findMany({
      where: {
        status: { notIn: ['CANCELLED'] },
      },
      include: {
        trip: {
          include: {
            vehicleHire: {
              include: {
                vehicle: { select: { vehicle_number: true } },
                vendor: { select: { owner_name: true, company_name: true } },
                driver: { select: { driver_name: true } },
              },
            },
            client: { select: { company_name: true, contact_person: true, phone: true } },
            vehicle: { select: { vehicle_number: true } },
            transportOwner: { select: { owner_name: true, company_name: true } },
            driver: { select: { driver_name: true } },
            financialTransactions: {
              orderBy: { transaction_date: 'desc' },
              take: 10,
            },
            payments: { orderBy: { payment_date: 'desc' }, take: 10 },
            tripAdvances: { orderBy: { created_at: 'desc' }, take: 5 },
            tripSettlements: { orderBy: { created_at: 'desc' }, take: 5 },
          },
        },
        client: { select: { company_name: true, contact_person: true, phone: true } },
      },
      orderBy: { created_at: 'desc' },
      take: 500,
    });

    const processedBookings = bookingsAndTrips
      .filter(b => b.trip)
      .map(booking => {
        const trip = booking.trip;
        const vehicleHire = trip.vehicleHire;
        const vehicle = trip.vehicle || vehicleHire?.vehicle;
        const vendor = trip.transportOwner || vehicleHire?.vendor;
        const driver = trip.driver || vehicleHire?.driver;
        const client = booking.client || trip.client;

        const freightAmount = Number(booking.final_price || booking.estimated_price || trip.freight_amount || 0);
        const customerPayments = trip.financialTransactions?.filter(tx =>
          (tx.transaction_type === 'CUSTOMER_PAYMENT' || tx.transaction_type === 'CLIENT_PAYMENT') &&
          tx.direction === 'CREDIT' &&
          tx.status !== 'CANCELLED' && tx.status !== 'REFUNDED'
        ) || [];
        const clientReceived = customerPayments.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
        const tripClientPayments = trip.payments?.filter(p => p.payment_category === 'CLIENT_PAYMENT') || [];
        const tripClientReceived = tripClientPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
        const totalClientReceived = Math.max(clientReceived, tripClientReceived);
        const clientBalanceDue = Math.max(0, freightAmount - totalClientReceived);

        let grossVehicleHire = 0, vendorPaid = 0, vendorBalancePayable = 0;
        if (vehicleHire) {
          grossVehicleHire = Number(vehicleHire.gross_hire || 0);
          const vendorAdvances = trip.financialTransactions?.filter(tx =>
            tx.transaction_type === 'OWNER_ADVANCE' && tx.direction === 'DEBIT' &&
            tx.status !== 'CANCELLED' && tx.status !== 'REFUNDED'
          ) || [];
          const ownerAdvancesSum = vendorAdvances.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
          const vendorSettlements = trip.financialTransactions?.filter(tx =>
            tx.transaction_type === 'OWNER_SETTLEMENT' && tx.direction === 'DEBIT' &&
            tx.status !== 'CANCELLED' && tx.status !== 'REFUNDED'
          ) || [];
          const ownerSettlementsSum = vendorSettlements.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
          const driverAdvances = trip.financialTransactions?.filter(tx =>
            tx.transaction_type === 'DRIVER_ADVANCE' && tx.direction === 'DEBIT' &&
            tx.status !== 'CANCELLED' && tx.status !== 'REFUNDED'
          ) || [];
          const driverAdvancesSum = driverAdvances.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
          const driverSettlements = trip.financialTransactions?.filter(tx =>
            tx.transaction_type === 'DRIVER_SETTLEMENT' && tx.direction === 'DEBIT' &&
            tx.status !== 'CANCELLED' && tx.status !== 'REFUNDED'
          ) || [];
          const driverSettlementsSum = driverSettlements.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
          const tripOwnerAdvances = trip.advances?.filter(a => a.advance_type === 'OWNER_ADVANCE') || [];
          const tripOwnerAdvancesSum = tripOwnerAdvances.reduce((sum, a) => sum + Number(a.amount || 0), 0);
          const tripDriverAdvances = trip.advances?.filter(a => a.advance_type === 'DRIVER_ADVANCE') || [];
          const tripDriverAdvancesSum = tripDriverAdvances.reduce((sum, a) => sum + Number(a.amount || 0), 0);
          const tripOwnerSettlements = trip.settlements?.filter(s => s.settlement_type === 'OWNER_SETTLEMENT') || [];
          const tripOwnerSettlementsSum = tripOwnerSettlements.reduce((sum, s) => sum + Number(s.amount || 0), 0);
          const tripDriverSettlements = trip.settlements?.filter(s => s.settlement_type === 'DRIVER_SETTLEMENT') || [];
          const tripDriverSettlementsSum = tripDriverSettlements.reduce((sum, s) => sum + Number(s.amount || 0), 0);
          const totalOwnerAdvances = Math.max(ownerAdvancesSum, tripOwnerAdvancesSum);
          const totalDriverAdvances = Math.max(driverAdvancesSum, tripDriverAdvancesSum);
          const totalOwnerSettlements = Math.max(ownerSettlementsSum, tripOwnerSettlementsSum);
          const totalDriverSettlements = Math.max(driverSettlementsSum, tripDriverSettlementsSum);
          vendorPaid = totalOwnerAdvances + totalDriverAdvances + totalOwnerSettlements + totalDriverSettlements;
          vendorBalancePayable = Math.max(0, grossVehicleHire - vendorPaid);
        }

        const commissionAmount = Number(vehicleHire?.commission_amount || (freightAmount * 0.05));

        return {
          bookingId: booking.booking_id,
          tripId: trip.trip_id,
          orderNumber: booking.booking_number,
          tripNumber: trip.trip_number,
          clientId: client?.client_id || null,
          clientName: client?.company_name || client?.contact_person || '—',
          clientMobile: client?.phone || booking.mobile_snapshot || '—',
          route: `${booking.pickup_city || trip.pickup_city || '—'} → ${booking.drop_city || trip.drop_city || '—'}`,
          vehicleNumber: vehicle?.vehicle_number || vehicleHire?.vehicle?.vehicle_number || 'Pending Assignment',
          vendorName: vendor?.company_name || vendor?.owner_name || driver?.driver_name || 'Unassigned',
          clientFreight: freightAmount,
          clientReceived: totalClientReceived,
          clientBalanceDue,
          grossVehicleHire,
          vendorPaid,
          vendorBalancePayable,
          commissionAmount,
        };
      });

    // Active clients with outstanding
    const clients = await prisma.client.findMany({
      where: { is_active: true, deleted_at: null },
      select: {
        client_id: true,
        company_name: true,
        contact_person: true,
        phone: true,
        outstanding: true,
        credit_limit: true,
      },
      orderBy: { company_name: 'asc' },
      take: 500,
    });

    // Vendors (vehicle owners) with payable balance
    const owners = await prisma.vehicleOwner.findMany({
      where: { is_active: true },
      include: {
        vehicles: { select: { vehicle_number: true } },
      },
      orderBy: { company_name: 'asc' },
      take: 500,
    });

    const vendors = owners.map(o => ({
      id: o.owner_id,
      type: 'OWNER',
      name: o.company_name || o.owner_name,
      mobile: o.mobile,
      payableBalance: Number(o.current_balance || 0),
      vehicles: o.vehicles.map(v => v.vehicle_number),
    }));

    // Drivers with payable balance
    const drivers = await prisma.driver.findMany({
      where: { is_active: true },
      orderBy: { driver_name: 'asc' },
      take: 500,
    });

    const driverVendors = drivers.map(d => ({
      id: d.driver_id,
      type: 'DRIVER',
      name: d.driver_name,
      mobile: d.mobile,
      payableBalance: Number(d.current_balance || 0),
    }));

    // Accounts
    const accounts = [
      { id: 'HDFC_BANK', name: 'HDFC Bank — A/c 59208757320018', type: 'BANK' },
      { id: 'CASH_BEGUSARAI', name: 'Cash in Hand — Begusarai Office', type: 'CASH' },
      { id: 'UPI_COLLECTION', name: 'UPI / QR Collection', type: 'UPI' },
    ];

    return {
      invoices: invoices.map(i => ({
        invoiceId: i.invoice_id,
        invoiceNumber: i.invoice_number,
        bookingId: i.booking_id,
        tripId: i.trip_id,
        clientId: i.client_id,
        clientName: i.client?.company_name || i.trips?.client?.company_name || i.booking?.user?.first_name || '—',
        grandTotal: Number(i.grand_total || i.total_amount || i.final_price || 0),
        paidAmount: Number(i.paid_amount || 0),
        balanceDue: Math.max(0, Number(i.grand_total || i.total_amount || i.final_price || 0) - Number(i.paid_amount || 0)),
        status: i.payment_status,
      })),
      bookingsAndTrips: processedBookings,
      clients: clients.map(c => ({
        id: c.client_id,
        clientCode: `CLI-${String(c.client_id).padStart(5, '0')}`,
        name: c.company_name || c.contact_person || '—',
        mobile: c.phone,
        outstanding: Number(c.outstanding || 0),
      })),
      vendors: [...vendors, ...driverVendors],
      accounts,
    };
  },
  'Transaction context'
));

/**
 * POST /api/financials/transactions
 * Unified atomic voucher posting with 3-layer duplicate-proof protection:
 * 1. Idempotency Key Deduplication (Layer 1)
 * 2. Duplicate UTR/Cheque Reference Guard (Layer 2)
 * 3. Row-Locked Overpayment & Balance Guard with FOR UPDATE (Layer 3)
 */
router.post('/transactions', write(
  async (req) => {
    const { prisma } = require('../config/prisma');
    const money = require('../services/finance/money');
    const DocumentNumberService = require('../services/DocumentNumberService');
    const JournalService = require('../services/JournalService');
    const AuditLogRepository = require('../repositories/AuditLogRepository');
    const TripInvoiceService = require('../services/TripInvoiceService');
    const FinancePostingService = require('../services/FinancePostingService');
    const { ValidationError, NotFoundError } = require('../utils/AppError');
    const { randomUUID } = require('crypto');

    const body = req.body || {};
    const user = req.user;
    const { 
      voucherType, amount, paymentMethod, referenceNumber, accountName, transactionDate, notes,
      clientId, vendorId, bookingId, tripId, invoiceId, advanceDirection,
      idempotencyKey 
    } = body;

    // Validate amount
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      throw new ValidationError('Amount must be a positive number');
    }

    // Validate payment method requires reference for non-cash
    const nonCashMethods = ['UPI', 'BANK', 'BANK_TRANSFER', 'CHEQUE', 'NEFT'];
    if (nonCashMethods.includes(paymentMethod) && !referenceNumber) {
      throw new ValidationError(`Reference/UTR number is required for ${paymentMethod}`);
    }

    // Generate or use provided idempotency key
    const idemKey = idempotencyKey || randomUUID();

    // Generate voucher number
    const docNumService = new DocumentNumberService({ prisma });
    const voucherResult = await docNumService.nextNumber('MONEY_RECEIPT');
    const voucherNumber = voucherResult.number;

    const txDate = transactionDate ? new Date(transactionDate) : new Date();

    // Execute inside a single transaction with 3-layer duplicate protection
    const result = await prisma.$transaction(async (tx) => {
      let financialTransaction;
      let tripFinancial = null;
      let updatedInvoice = null;
      let updatedBooking = null;
      let updatedTrip = null;
      let isDeduplicated = false;

      // ============================================================
      // LAYER 1: Idempotency Key Deduplication
      // ============================================================
      const existingByIdem = await tx.financialTransaction.findUnique({
        where: { idempotency_key: idemKey },
      });

      if (existingByIdem) {
        // Return existing transaction without creating duplicate
        isDeduplicated = true;
        
        // Still need to recompute updated balances for response
        let updatedBalances = null;
        if (existingByIdem.booking_id) {
          const booking = await tx.booking.findUnique({
            where: { booking_id: existingByIdem.booking_id },
            include: { 
              trip: {
                include: {
                  vehicleHire: true,
                  financialTransactions: true,
                  payments: true,
                }
              }
            }
          });
          
          const trip = booking?.trip;
          if (trip) {
            const freightAmount = Number(booking.final_price || booking.estimated_price || trip.freight_amount || 0);
            const clientReceived = trip.financialTransactions
              ?.filter(tx => (tx.transaction_type === 'CUSTOMER_PAYMENT' || tx.transaction_type === 'CLIENT_PAYMENT' || tx.transaction_type === 'CUSTOMER_RECEIPT') && tx.direction === 'CREDIT' && tx.status !== 'CANCELLED' && tx.status !== 'REFUNDED')
              .reduce((sum, tx) => sum + Number(tx.amount || 0), 0) || 0;
            const clientBalanceDue = Math.max(0, Number(booking.final_price || booking.estimated_price || 0) - clientReceived);
            
            updatedBalances = { clientBalanceDue };
          }
        }
        
        return { 
          deduplicated: true, 
          voucherNumber: existingByIdem.voucher_number, 
          transaction: existingByIdem, 
          updatedBalances,
          idempotencyKey: idemKey 
        };
      }

      // ============================================================
      // LAYER 2: Duplicate UTR/Cheque Reference Guard
      // ============================================================
      if (referenceNumber && bookingId) {
        const duplicateRef = await tx.financialTransaction.findFirst({
          where: {
            booking_id: Number(bookingId),
            reference_number: referenceNumber,
            transaction_type: { in: ['CUSTOMER_PAYMENT', 'CLIENT_PAYMENT', 'CUSTOMER_RECEIPT', 'CUSTOMER_ADVANCE'] },
            status: { notIn: ['CANCELLED', 'REFUNDED', 'REVERSED'] },
            idempotency_key: { not: idemKey }, // Exclude current idempotency key
          },
        });

        if (duplicateRef) {
          throw new ValidationError(
            `Duplicate reference/UTR: this reference number has already been recorded for booking under voucher ${duplicateRef.voucher_number}.`
          );
        }
      }

      // Get or create tripFinancial if tripId or bookingId provided
      if (tripId || bookingId) {
        if (tripId) {
          tripFinancial = await tx.tripFinancial.findUnique({ where: { trip_id: Number(tripId) } });
        } else if (bookingId) {
          tripFinancial = await tx.tripFinancial.findUnique({ where: { booking_id: Number(bookingId) } });
        }

        if (!tripFinancial && bookingId) {
          const booking = await tx.booking.findUnique({
            where: { booking_id: Number(bookingId) },
            select: { final_price: true, estimated_price: true },
          });
          tripFinancial = await tx.tripFinancial.create({
            data: {
              booking_id: Number(bookingId),
              trip_id: Number(tripId) || null,
              customer_fare: Number(booking?.final_price || booking?.estimated_price || 0),
              status: 'CALCULATED',
            },
          });
        } else if (!tripFinancial && tripId) {
          const trip = await tx.trip.findUnique({
            where: { trip_id: Number(tripId) },
            select: { freight_amount: true, booking_id: true },
          });
          tripFinancial = await tx.tripFinancial.create({
            data: {
              booking_id: trip?.booking_id || null,
              trip_id: Number(tripId),
              customer_fare: Number(trip?.freight_amount || 0),
              status: 'CALCULATED',
            },
          });
        }
      }

      // Map voucherType to internal transaction type
      const typeMap = {
        CUSTOMER_RECEIPT: { txType: 'CUSTOMER_PAYMENT', direction: 'CREDIT', fromParty: 'CUSTOMER', toParty: 'BIHAR_TRANSPORT', purpose: 'Freight Payment' },
        VENDOR_PAYOUT: { txType: 'OWNER_SETTLEMENT', direction: 'DEBIT', fromParty: 'BIHAR_TRANSPORT', toParty: 'VENDOR', purpose: 'Vendor Settlement' },
        RECORD_ADVANCE: {
          txType: advanceDirection === 'VENDOR_OUT' ? 'OWNER_ADVANCE' :
                  advanceDirection === 'DRIVER_OUT' ? 'DRIVER_ADVANCE' :
                  advanceDirection === 'CLIENT_IN' ? 'CLIENT_PAYMENT' : 'OWNER_ADVANCE',
          direction: advanceDirection === 'CLIENT_IN' ? 'CREDIT' : 'DEBIT',
          fromParty: advanceDirection === 'CLIENT_IN' ? 'CUSTOMER' : 'BIHAR_TRANSPORT',
          toParty: advanceDirection === 'CLIENT_IN' ? 'BIHAR_TRANSPORT' : (advanceDirection === 'DRIVER_OUT' ? 'DRIVER' : 'VENDOR'),
          purpose: 'Advance'
        },
        RECEIVE_COMMISSION: { txType: 'COMMISSION', direction: 'CREDIT', fromParty: 'CUSTOMER', toParty: 'BIHAR_TRANSPORT', purpose: 'Commission Receipt (5%)' },
        POST_SETTLEMENT: { txType: 'OWNER_SETTLEMENT', direction: 'DEBIT', fromParty: 'BIHAR_TRANSPORT', toParty: 'VENDOR', purpose: 'Final Settlement' },
      };

      const mapping = typeMap[voucherType];
      if (!mapping) throw new ValidationError(`Invalid voucher type: ${voucherType}`);

      const { txType, direction, fromParty, toParty, purpose } = mapping;

      // ============================================================
      // LAYER 3: Row-Locked Overpayment & Balance Guard (FOR UPDATE)
      // ============================================================
      let currentBalanceDue = 0;
      let currentVendorPayable = 0;

      if (bookingId) {
        // Lock the booking row and recompute live balances
        const lockedBooking = await tx.$queryRaw`
          SELECT b.*, t.freight_amount, t.trip_id
          FROM bookings b
          LEFT JOIN trips t ON b.booking_id = t.booking_id
          WHERE b.booking_id = ${Number(bookingId)}
          FOR UPDATE
        `;

        if (lockedBooking.length > 0) {
          const booking = lockedBooking[0];
          const tripIdFromLock = booking.trip_id;
          
          if (tripIdFromLock) {
            // Get all payments for this trip
            const payments = await tx.financialTransaction.findMany({
              where: {
                trip_id: tripIdFromLock,
                transaction_type: { in: ['CUSTOMER_PAYMENT', 'CLIENT_PAYMENT', 'CUSTOMER_RECEIPT', 'CUSTOMER_ADVANCE'] },
                direction: 'CREDIT',
                status: { notIn: ['CANCELLED', 'REFUNDED'] },
              },
            });

            const clientReceived = payments.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
            const freightAmount = Number(booking.final_price || booking.estimated_price || 0);
            currentBalanceDue = Math.max(0, freightAmount - clientReceived);

            // Also get vendor payable
            const vendorPayments = await tx.financialTransaction.findMany({
              where: {
                trip_id: tripIdFromLock,
                transaction_type: { in: ['OWNER_ADVANCE', 'OWNER_SETTLEMENT', 'DRIVER_ADVANCE', 'DRIVER_SETTLEMENT'] },
                direction: 'DEBIT',
                status: { notIn: ['CANCELLED', 'REFUNDED'] },
              },
            });

            // Get vehicle hire gross amount
            const tripWithHire = await tx.trip.findUnique({
              where: { trip_id: tripIdFromLock },
              include: { vehicleHire: true },
            });

            if (tripWithHire?.vehicleHire) {
              const grossHire = Number(tripWithHire.vehicleHire.gross_hire || 0);
              const vendorPaid = vendorPayments.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
              currentVendorPayable = Math.max(0, grossHire - vendorPaid);
            } else {
              currentVendorPayable = 0;
            }
          }
        }
      }

      // Balance validation for customer receipts
      if (voucherType === 'CUSTOMER_RECEIPT' && amt > currentBalanceDue && currentBalanceDue > 0) {
        throw new ValidationError(
          `Overpayment: amount (${amt}) exceeds remaining balance due (${currentBalanceDue}) for this booking.`
        );
      }

      // Create FinancialTransaction with idempotency key
      financialTransaction = await tx.financialTransaction.create({
        data: {
          trip_financial_id: tripFinancial?.trip_financial_id || null,
          booking_id: bookingId ? Number(bookingId) : null,
          trip_id: tripId ? Number(tripId) : null,
          transaction_type: txType,
          amount: amt,
          direction,
          from_party: fromParty,
          to_party: toParty,
          purpose,
          payment_method: paymentMethod,
          reference_number: referenceNumber || null,
          transaction_date: txDate,
          status: 'PAID',
          notes: notes || null,
          created_by: user?.user_id || null,
          voucher_number: voucherNumber,
          idempotency_key: idemKey,
        },
      });

      // Handle invoice update for CUSTOMER_RECEIPT
      if (voucherType === 'CUSTOMER_RECEIPT' && invoiceId) {
        updatedInvoice = await tx.invoice.findUnique({ where: { invoice_id: Number(invoiceId) } });
        if (updatedInvoice) {
          const newPaid = money.add(Number(updatedInvoice.paid_amount || 0), amt);
          const newBalance = money.max(0, money.sub(Number(updatedInvoice.grand_total || 0), newPaid));
          let paymentStatus = 'UNPAID';
          if (newPaid >= Number(updatedInvoice.grand_total || 0) && Number(updatedInvoice.grand_total || 0) > 0) {
            paymentStatus = 'PAID';
          } else if (newPaid > 0) {
            paymentStatus = 'PARTIALLY_PAID';
          }

          updatedInvoice = await tx.invoice.update({
            where: { invoice_id: Number(invoiceId) },
            data: {
              paid_amount: newPaid,
              balance_due: newBalance,
              payment_status: paymentStatus,
              status: paymentStatus === 'PAID' ? 'PAID' : updatedInvoice.status,
              updated_at: new Date(),
            },
          }
          );

          // Also reconcile via TripInvoiceService if trip linked
          if (updatedInvoice.trip_id) {
            await TripInvoiceService.reconcileInvoiceStatus({ prisma: tx, invoiceId: updatedInvoice.invoice_id });
          }
        }
      }

      // Handle vendor payout - update vehicleHire if exists
      if (voucherType === 'VENDOR_PAYOUT' && tripId) {
        const trip = await tx.trip.findUnique({
          where: { trip_id: Number(tripId) },
          include: { vehicleHire: true },
        });
        if (trip?.vehicleHire) {
          // Could update net_vendor_payable or track via financial transactions
        }
      }

      // Handle advance - create TripAdvance record
      if (voucherType === 'RECORD_ADVANCE' && tripId) {
        const advanceTypeMap = {
          CLIENT_IN: 'CLIENT_PAYMENT',
          VENDOR_OUT: 'OWNER_ADVANCE',
          DRIVER_OUT: 'DRIVER_ADVANCE',
        };
        await tx.tripAdvance.create({
          data: {
            trip_id: Number(tripId),
            advance_type: advanceTypeMap[advanceDirection] || 'OWNER_ADVANCE',
            amount: amt,
            advance_date: txDate,
            payment_method: paymentMethod,
            reference_number: referenceNumber,
            remarks: notes,
            status: 'PAID',
            created_by: user?.user_id || null,
          },
        });
      }

      // Handle settlement - create TripSettlement record
      if (voucherType === 'POST_SETTLEMENT' && tripId) {
        const settlementTypeMap = {
          VENDOR_OUT: 'OWNER_SETTLEMENT',
          DRIVER_OUT: 'DRIVER_SETTLEMENT',
        };
        await tx.tripSettlement.create({
          data: {
            trip_id: Number(tripId),
            settlement_type: settlementTypeMap[advanceDirection] || 'OWNER_SETTLEMENT',
            amount: amt,
            settlement_date: txDate,
            payment_method: paymentMethod,
            reference_number: referenceNumber,
            notes: notes,
            status: 'POSTED',
            created_by: user?.user_id || null,
          },
        });
      }

      // Post double-entry journal lines
      const journalService = new JournalService({ prisma: tx });
      const accounts = {
        CASH: 'Cash in Hand — Begusarai Office',
        HDFC_BANK: 'HDFC Bank — A/c 59208757320018',
        UPI: 'UPI / QR Collection',
        BANK: 'HDFC Bank — A/c 59208757320018',
        CHEQUE: 'HDFC Bank — A/c 59208757320018',
        NEFT: 'HDFC Bank — A/c 59208757320018',
      };
      const bankAccount = accounts[paymentMethod] || accounts.CASH;

      // Debit: Bank/Cash account (money in for receipts, out for payouts)
      // Credit: Receivable/Payable account
      const isReceipt = ['CUSTOMER_RECEIPT', 'RECEIVE_COMMISSION', 'RECORD_ADVANCE'].includes(voucherType) && advanceDirection !== 'VENDOR_OUT' && advanceDirection !== 'DRIVER_OUT';
      
      await journalService.post({
        voucher_number: voucherNumber,
        voucher_date: txDate,
        narration: notes || purpose,
        lines: [
          {
            account_name: bankAccount,
            debit: isReceipt ? amt : 0,
            credit: isReceipt ? 0 : amt,
          },
          {
            account_name: isReceipt ? 'Customer Receivable' : 'Vendor Payable',
            debit: isReceipt ? 0 : amt,
            credit: isReceipt ? amt : 0,
          },
        ],
        created_by: user?.user_id || null,
      });

      // Audit log
      const auditRepo = new AuditLogRepository({ prisma: tx });
      await auditRepo.create({
        user_id: user?.user_id || null,
        user_role: user?.role || 'admin',
        action: 'TRANSACTION_POSTED',
        entity_type: 'FinancialTransaction',
        entity_id: financialTransaction.transaction_id,
        new_value: {
          voucher_number: voucherNumber,
          voucher_type: voucherType,
          amount: amt,
          payment_method: paymentMethod,
          reference_number: referenceNumber,
          booking_id: bookingId,
          trip_id: tripId,
          invoice_id: invoiceId,
          idempotency_key: idemKey,
        },
        reason: `Posted ${voucherType.toLowerCase().replace('_', ' ')} via full-screen page`,
      });

      // Recompute updated balances for response
      let updatedBalances = null;
      if (bookingId) {
        const booking = await tx.booking.findUnique({
          where: { booking_id: Number(bookingId) },
          include: { 
            trip: {
              include: {
                vehicleHire: true,
                financialTransactions: true,
                payments: true,
              }
            }
          }
        });
        
        const trip = booking?.trip;
        if (trip) {
          const freightAmount = Number(booking.final_price || booking.estimated_price || trip.freight_amount || 0);
          const clientReceived = trip.financialTransactions
            ?.filter(tx => (tx.transaction_type === 'CUSTOMER_PAYMENT' || tx.transaction_type === 'CLIENT_PAYMENT' || tx.transaction_type === 'CUSTOMER_RECEIPT') && tx.direction === 'CREDIT' && tx.status !== 'CANCELLED' && tx.status !== 'REFUNDED')
            .reduce((sum, tx) => sum + Number(tx.amount || 0), 0) || 0;
          const clientBalanceDue = Math.max(0, Number(booking.final_price || booking.estimated_price || 0) - clientReceived);
          
          let grossVehicleHire = 0, vendorPaid = 0, vendorBalancePayable = 0;
          if (trip.vehicleHire) {
            grossVehicleHire = Number(trip.vehicleHire.gross_hire || 0);
            const vendorPayments = trip.financialTransactions?.filter(tx => 
              (tx.transaction_type === 'OWNER_ADVANCE' || tx.transaction_type === 'OWNER_SETTLEMENT' || tx.transaction_type === 'DRIVER_ADVANCE' || tx.transaction_type === 'DRIVER_SETTLEMENT') && 
              tx.direction === 'DEBIT' && tx.status !== 'CANCELLED' && tx.status !== 'REFUNDED'
            ) || [];
            vendorPaid = vendorPayments.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
            vendorBalancePayable = Math.max(0, Number(trip.vehicleHire.gross_hire || 0) - vendorPaid);
          }
          
          updatedBalances = { clientBalanceDue, grossVehicleHire, vendorPaid, vendorBalancePayable };
        }
      }

      return { 
        deduplicated: false, 
        voucherNumber, 
        transaction: financialTransaction, 
        updatedBalances,
        idempotencyKey: idemKey 
      };
    }, { maxWait: 15000, timeout: 15000 });

    return result;
  },
  'Post unified transaction with duplicate protection'
));

/**
 * GET /api/financials/bookings/search
 * Live unique booking lookup for the Record Transaction page.
 * Searches non-archived bookings by booking_number, trip_number, client, mobile, route, vehicle.
 * Returns live financial balances for each booking.
 */
router.get('/bookings/search', read(
  async (req) => {
    const { prisma } = require('../config/prisma');
    const money = require('../services/finance/money');
    const commissionPolicy = require('../config/commissionPolicy');

    const q = String(req.query.q || '').trim();
    const limit = Math.min(parseInt(req.query.limit, 10) || 20, 50);

    // Build where clause for non-archived bookings
    const where = {
      archived_at: null,
      status: { notIn: ['cancelled'] },
    };

    // If q matches a booking_number pattern exactly, prioritize exact match
    const isExactBookingNumber = /^BTB-\d+(?:-\d+)*$/.test(q);
    const isExactTripNumber = /^BTBT-\d{4}-\d{5}$/.test(q);

    if (q && !isExactBookingNumber && !isExactTripNumber) {
      where.OR = [
        { booking_number: { contains: q, mode: 'insensitive' } },
        { booking_reference: { contains: q, mode: 'insensitive' } },
        { trips: { some: { trip_number: { contains: q, mode: 'insensitive' } } } },
        { client: { company_name: { contains: q, mode: 'insensitive' } } },
        { client: { contact_person: { contains: q, mode: 'insensitive' } } },
        { client: { phone: { contains: q, mode: 'insensitive' } } },
        { mobile_snapshot: { contains: q, mode: 'insensitive' } },
        { pickup_city: { contains: q, mode: 'insensitive' } },
        { pickup_location: { contains: q, mode: 'insensitive' } },
        { drop_city: { contains: q, mode: 'insensitive' } },
        { drop_location: { contains: q, mode: 'insensitive' } },
        { truck_number_snapshot: { contains: q, mode: 'insensitive' } },
      ];
    } else if (isExactBookingNumber) {
      where.OR = [
        { booking_number: q },
        { booking_reference: q },
        { reference_code: q },
      ];
    } else if (isExactTripNumber) {
      where.trips = { some: { trip_number: q } };
    }

    const bookings = await prisma.booking.findMany({
      where,
      include: {
        trips: {
          include: {
            vehicleHire: {
              include: {
                vehicle: { select: { vehicle_number: true } },
                vendor: { select: { owner_name: true, company_name: true } },
                driver: { select: { driver_name: true } },
              },
            },
            client: { select: { company_name: true, contact_person: true, phone: true } },
            vehicle: { select: { vehicle_number: true } },
            transportOwner: { select: { owner_name: true, company_name: true } },
            driver: { select: { driver_name: true } },
            financialTransactions: {
              orderBy: { transaction_date: 'desc' },
              take: 20,
            },
            payments: { orderBy: { payment_date: 'desc' }, take: 10 },
            tripAdvances: { orderBy: { created_at: 'desc' }, take: 5 },
            tripSettlements: { orderBy: { created_at: 'desc' }, take: 5 },
          },
        },
        client: { select: { company_name: true, contact_person: true, phone: true } },
        user: { select: { first_name: true, last_name: true } },
        invoices: {
          where: { status: { notIn: ['CANCELLED'] } }
        },
      },
      orderBy: { created_at: 'desc' },
      take: limit,
    });

    // Process each booking to compute live financial figures
    const results = bookings.map(booking => {
      const trip = booking.trips?.[0];
      const vehicleHire = trip?.vehicleHire;
      const vehicle = trip?.vehicle || vehicleHire?.vehicle || booking.vehicle;
      const vendor = trip?.transportOwner || vehicleHire?.vendor;
      const driver = trip?.driver || vehicleHire?.driver;
      const client = booking.client || trip?.client;

      // --- Customer financials (use money.js for zero floating-point bugs) ---
      const freightAmount = Number(booking.final_price || booking.estimated_price || trip?.freight_amount || 0);

      // Customer receipts from FinancialTransaction
      const customerPayments = (trip?.financialTransactions || []).filter(tx =>
        (tx.transaction_type === 'CUSTOMER_PAYMENT' || tx.transaction_type === 'CLIENT_PAYMENT' || tx.transaction_type === 'CUSTOMER_RECEIPT' || tx.transaction_type === 'CUSTOMER_ADVANCE') &&
        tx.direction === 'CREDIT' &&
        tx.status !== 'CANCELLED' && tx.status !== 'REFUNDED'
      );
      const clientReceivedFromTx = customerPayments.reduce((sum, tx) => money.add(sum, Number(tx.amount || 0)), 0);

      // Also check TripPayment for CLIENT_PAYMENT
      const tripClientPayments = (trip?.payments || []).filter(p => p.payment_category === 'CLIENT_PAYMENT');
      const clientReceivedFromPayments = tripClientPayments.reduce((sum, p) => money.add(sum, Number(p.amount || 0)), 0);

      const totalClientReceived = money.max(clientReceivedFromTx, clientReceivedFromPayments);
      const clientBalanceDue = money.max(0, money.sub(freightAmount, totalClientReceived));

      // --- Vehicle Hire / Vendor financials ---
      let grossVehicleHire = 0, vendorPaid = 0, vendorBalancePayable = 0;
      if (vehicleHire) {
        grossVehicleHire = Number(vehicleHire.gross_hire || 0);

        const vendorAdvances = (trip?.financialTransactions || []).filter(tx =>
          tx.transaction_type === 'OWNER_ADVANCE' && tx.direction === 'DEBIT' &&
          tx.status !== 'CANCELLED' && tx.status !== 'REFUNDED'
        );
        const ownerAdvancesSum = vendorAdvances.reduce((sum, tx) => money.add(sum, Number(tx.amount || 0)), 0);

        const vendorSettlements = (trip?.financialTransactions || []).filter(tx =>
          tx.transaction_type === 'OWNER_SETTLEMENT' && tx.direction === 'DEBIT' &&
          tx.status !== 'CANCELLED' && tx.status !== 'REFUNDED'
        );
        const ownerSettlementsSum = vendorSettlements.reduce((sum, tx) => money.add(sum, Number(tx.amount || 0)), 0);

        const driverAdvances = (trip?.financialTransactions || []).filter(tx =>
          tx.transaction_type === 'DRIVER_ADVANCE' && tx.direction === 'DEBIT' &&
          tx.status !== 'CANCELLED' && tx.status !== 'REFUNDED'
        );
        const driverAdvancesSum = driverAdvances.reduce((sum, tx) => money.add(sum, Number(tx.amount || 0)), 0);

        const driverSettlements = (trip?.financialTransactions || []).filter(tx =>
          tx.transaction_type === 'DRIVER_SETTLEMENT' && tx.direction === 'DEBIT' &&
          tx.status !== 'CANCELLED' && tx.status !== 'REFUNDED'
        );
        const driverSettlementsSum = driverSettlements.reduce((sum, tx) => money.add(sum, Number(tx.amount || 0)), 0);

        const tripOwnerAdvances = (trip?.advances || []).filter(a => a.advance_type === 'OWNER_ADVANCE');
        const tripOwnerAdvancesSum = tripOwnerAdvances.reduce((sum, a) => money.add(sum, Number(a.amount || 0)), 0);
        const tripDriverAdvances = (trip?.advances || []).filter(a => a.advance_type === 'DRIVER_ADVANCE');
        const tripDriverAdvancesSum = tripDriverAdvances.reduce((sum, a) => money.add(sum, Number(a.amount || 0)), 0);

        const tripOwnerSettlements = (trip?.settlements || []).filter(s => s.settlement_type === 'OWNER_SETTLEMENT');
        const tripOwnerSettlementsSum = tripOwnerSettlements.reduce((sum, s) => money.add(sum, Number(s.amount || 0)), 0);
        const tripDriverSettlements = (trip?.settlements || []).filter(s => s.settlement_type === 'DRIVER_SETTLEMENT');
        const tripDriverSettlementsSum = tripDriverSettlements.reduce((sum, s) => money.add(sum, Number(s.amount || 0)), 0);

        const totalOwnerAdvances = money.max(ownerAdvancesSum, tripOwnerAdvancesSum);
        const totalDriverAdvances = money.max(driverAdvancesSum, tripDriverAdvancesSum);
        const totalOwnerSettlements = money.max(ownerSettlementsSum, tripOwnerSettlementsSum);
        const totalDriverSettlements = money.max(driverSettlementsSum, tripDriverSettlementsSum);

        vendorPaid = money.add(
          money.add(totalOwnerAdvances, totalDriverAdvances),
          money.add(totalOwnerSettlements, totalDriverSettlements)
        );
        vendorBalancePayable = money.max(0, money.sub(grossVehicleHire, vendorPaid));
      }

      // --- Commission: use commissionPolicy (5% fixed) via money.js ---
      let commissionAmount = 0;
      if (vehicleHire?.commission_amount) {
        commissionAmount = Number(vehicleHire.commission_amount);
      } else if (booking.commission_amount) {
        commissionAmount = Number(booking.commission_amount);
      } else {
        commissionAmount = money.percent(freightAmount, commissionPolicy.DEFAULT_COMMISSION_PERCENTAGE);
      }

      // --- Existing transactions (for duplicate prevention) ---
      const existingTransactions = [
        ...(trip?.financialTransactions || []).map(tx => ({
          voucherNumber: tx.voucher_number,
          type: tx.transaction_type,
          amount: Number(tx.amount || 0),
          method: tx.payment_method,
          referenceNumber: tx.reference_number,
          date: tx.transaction_date,
          status: tx.status,
        })),
        ...(trip?.payments || []).filter(p => p.amount).map(p => ({
          voucherNumber: `TP-${String(p.payment_id).padStart(6, '0')}`,
          type: p.payment_category,
          amount: Number(p.amount || 0),
          method: p.payment_method,
          referenceNumber: p.reference,
          date: p.payment_date,
          status: 'PAID',
        })),
      ].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

      return {
        bookingId: booking.booking_id,
        tripId: trip?.trip_id || null,
        tripNumber: trip?.trip_number || null,
        invoiceId: booking.invoices?.[0]?.invoice_id || null,
        invoiceNumber: booking.invoices?.[0]?.invoice_number || null,
        bookingNumber: booking.booking_number,
        status: booking.status,
        tripDate: trip?.trip_date || null,
        clientId: client?.client_id || null,
        clientName: client?.company_name || client?.contact_person || [booking.user?.first_name, booking.user?.last_name].filter(Boolean).join(' ') || 'Walk-in / Direct Client',
        clientMobile: client?.phone || booking.mobile_snapshot || '',
        route: `${booking.pickup_city || booking.pickup_location || trip?.pickup_city || '—'} → ${booking.drop_city || booking.drop_location || trip?.drop_city || '—'}`,
        goodsDescription: booking.goods_description || trip?.goods_description || '—',
        vehicleNumber: trip?.vehicle?.vehicle_number || vehicleHire?.vehicle?.vehicle_number || booking.truck_number_snapshot || 'Pending Assignment',
        vendorName: trip?.transportOwner?.company_name || trip?.transportOwner?.owner_name || trip?.driver?.driver_name || vehicleHire?.vendor?.company_name || vehicleHire?.vendor?.owner_name || vehicleHire?.driver?.driver_name || 'Unassigned',
        clientFreight: freightAmount,
        clientReceived: totalClientReceived,
        clientBalanceDue,
        clientPaymentStatus: totalClientReceived >= freightAmount && freightAmount > 0 ? 'PAID'
          : totalClientReceived > 0 ? 'PARTIAL' : 'PENDING',
        grossVehicleHire,
        vendorPaid,
        vendorBalancePayable,
        commissionAmount,
        transactions: existingTransactions,
      };
    });

    return { bookings: results };
  },
  'Booking search'
));

module.exports = router;
module.exports.reporting = reporting;
module.exports.posting = posting;
