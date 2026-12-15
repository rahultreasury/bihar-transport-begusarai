const express = require('express');
const router = express.Router();
const { protect, adminOnly } = require('../middleware/auth');
const CanonicalFinancialService = require('../services/CanonicalFinancialService');

const canonicalFinancialService = new CanonicalFinancialService();

/**
 * GET /api/admin/financials/summary
 * Global financial summary - alias for overview
 */
router.get('/summary', protect, adminOnly, async (req, res) => {
  try {
    const summary = await canonicalFinancialService.calculateGlobalFinancials();
    const transformed = {
      ...summary,
      receivables: {
        totalFreight: summary.totalFreight,
        totalReceived: summary.totalReceived,
        totalOutstanding: summary.totalReceivable
      },
      payables: {
        owner: {
          totalShare: summary.totalOwnerShare,
          totalPaid: summary.totalOwnerPaid,
          totalDue: summary.totalOwnerPayable
        },
        driver: {
          totalAgreedPay: summary.totalDriverAgreedPay,
          totalPaid: summary.totalDriverPaid,
          totalDue: summary.totalDriverPayable
        }
      },
      commission: {
        total: summary.totalBtCommission
      }
    };
    res.json({ success: true, data: transformed });
  } catch (error) {
    console.error('Get financial summary error:', error);
    res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Server error' });
  }
});

/**
 * GET /api/admin/financials/overview
 * Global financial overview dashboard
 */
router.get('/overview', protect, adminOnly, async (req, res) => {
  try {
    const summary = await canonicalFinancialService.calculateGlobalFinancials();
    const transformed = {
      ...summary,
      receivables: {
        totalFreight: summary.totalFreight,
        totalBilled: summary.totalBilledAmount,
        totalUnbilled: summary.totalUnbilledFreight,
        totalReceived: summary.totalReceived,
        totalOutstanding: summary.totalReceivable
      },
      payables: {
        owner: {
          totalShare: summary.totalOwnerShare,
          totalPaid: summary.totalOwnerPaid,
          totalDue: summary.totalOwnerPayable
        },
        driver: {
          totalAgreedPay: summary.totalDriverAgreedPay,
          totalPaid: summary.totalDriverPaid,
          totalDue: summary.totalDriverPayable
        }
      },
      commission: {
        total: summary.totalBtCommission
      }
    };
    res.json({ success: true, data: transformed });
  } catch (error) {
    console.error('Get financial overview error:', error);
    res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Server error' });
  }
});

/**
 * GET /api/admin/financials/client-receivables
 * Client receivables with filters
 */
router.get('/client-receivables', protect, adminOnly, async (req, res) => {
  try {
    const receivables = await canonicalFinancialService.getReceivablesByClient(req.query || {});
    res.json({ success: true, receivables });
  } catch (error) {
    console.error('Get client receivables error:', error);
    res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Server error' });
  }
});

/**
 * GET /api/admin/financials/client-due
 * Client due - clients with outstanding balances (defaults to DUE status)
 */
router.get('/client-due', protect, adminOnly, async (req, res) => {
  try {
    // Client Due page should only show parties with outstanding balances
    // even when "All" is selected - that's what "Due" means
    const query = { ...req.query, status: req.query.status || 'DUE' };
    // Force outstanding > 0 for client-due page regardless of status filter
    query.requireOutstanding = true;
    const receivables = await canonicalFinancialService.getReceivablesByClient(query);
    res.json({ success: true, receivables });
  } catch (error) {
    console.error('Get client due error:', error);
    res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Server error' });
  }
});

/**
 * GET /api/admin/financials/provider-payables
 * Provider payables (owners and drivers)
 */
router.get('/provider-payables', protect, adminOnly, async (req, res) => {
  try {
    const payables = await canonicalFinancialService.getPayables();
    res.json({ success: true, data: payables });
  } catch (error) {
    console.error('Get provider payables error:', error);
    res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Server error' });
  }
});

/**
 * GET /api/admin/financials/payments-received
 * Customer payments actually received
 */
router.get('/payments-received', protect, adminOnly, async (req, res) => {
  try {
    const transactions = await canonicalFinancialService.getTransactions({
      ...req.query,
      transaction_type: {
        in: ['CUSTOMER_PAYMENT', 'CLIENT_PAYMENT']
      }
    });

    const rows = Array.isArray(transactions) ? transactions : (transactions.rows || []);
    const totalReceived = rows.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

    res.json({
      success: true,
      data: {
        payments: rows,
        totalReceived,
        pagination: transactions.pagination
      }
    });
  } catch (error) {
    console.error('Get payments received error:', error);
    res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Server error' });
  }
});

/**
 * GET /api/admin/financials/advances
 * Advances
 */
router.get('/advances', protect, adminOnly, async (req, res) => {
  try {
    const transactions = await canonicalFinancialService.getTransactions({
      ...req.query,
      transaction_type: {
        in: ['DRIVER_ADVANCE', 'OWNER_ADVANCE', 'FUEL_ADVANCE']
      }
    });

    const rows = Array.isArray(transactions) ? transactions : (transactions.rows || []);

    // Calculate summary
    const summary = {
      totalDriverAdvance: 0,
      totalFuelAdvance: 0,
      totalOwnerAdvance: 0,
      totalAll: 0
    };

    rows.forEach(tx => {
      const amount = Number(tx.amount) || 0;
      summary.totalAll += amount;
      if (tx.transaction_type === 'DRIVER_ADVANCE') {
        summary.totalDriverAdvance += amount;
      } else if (tx.transaction_type === 'FUEL_ADVANCE') {
        summary.totalFuelAdvance += amount;
      } else if (tx.transaction_type === 'OWNER_ADVANCE') {
        summary.totalOwnerAdvance += amount;
      }
    });

    res.json({ success: true, data: { advances: rows, summary, pagination: transactions.pagination } });
  } catch (error) {
    console.error('Get advances error:', error);
    res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Server error' });
  }
});

/**
 * GET /api/admin/financials/settlements
 * Settlements
 */
router.get('/settlements', protect, adminOnly, async (req, res) => {
  try {
    const transactions = await canonicalFinancialService.getTransactions({
      ...req.query,
      transaction_type: {
        in: ['DRIVER_SETTLEMENT', 'OWNER_SETTLEMENT']
      }
    });

    const rows = Array.isArray(transactions) ? transactions : (transactions.rows || []);

    // Calculate summary
    const summary = {
      totalDriverSettlement: 0,
      totalOwnerSettlement: 0,
      totalAll: 0
    };

    rows.forEach(tx => {
      const amount = Number(tx.amount) || 0;
      summary.totalAll += amount;
      if (tx.transaction_type === 'DRIVER_SETTLEMENT') {
        summary.totalDriverSettlement += amount;
      } else if (tx.transaction_type === 'OWNER_SETTLEMENT') {
        summary.totalOwnerSettlement += amount;
      }
    });

    res.json({ success: true, data: { settlements: rows, summary, pagination: transactions.pagination } });
  } catch (error) {
    console.error('Get settlements error:', error);
    res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Server error' });
  }
});

/**
 * GET /api/admin/financials/transactions
 * All financial transactions
 */
router.get('/transactions', protect, adminOnly, async (req, res) => {
  try {
    const transactions = await canonicalFinancialService.getTransactions(req.query || {});
    const rows = Array.isArray(transactions) ? transactions : (transactions.rows || []);

    res.json({
      success: true,
      data: rows,
      rows: rows,
      pagination: transactions.pagination
    });
  } catch (error) {
    console.error('Get transactions error:', error);
    res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Server error' });
  }
});

/**
 * GET /api/admin/financials/transactions/ledger
 * Paginated canonical transaction ledger with the same filters as
 * /transactions. Backs financialAPI.getLedger (the transaction ledger view);
 * served by the same getTransactions query so the two can never disagree.
 */
router.get('/transactions/ledger', protect, adminOnly, async (req, res) => {
  try {
    const ledger = await canonicalFinancialService.getTransactions(req.query || {});
    res.json({ success: true, data: ledger });
  } catch (error) {
    console.error('Get transaction ledger error:', error);
    res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Server error' });
  }
});

/**
 * GET /api/admin/financials/commission-earned
 * Commission earned
 */
router.get('/commission-earned', protect, adminOnly, async (req, res) => {
  try {
    const commission = await canonicalFinancialService.getCommissionEarned(req.query || {});
    res.json({ success: true, data: commission });
  } catch (error) {
    console.error('Get commission earned error:', error);
    res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Server error' });
  }
});

/**
 * GET /api/financials/client-ledger/:clientId
 * Client ledger
 */
router.get('/client-ledger/:clientId', protect, adminOnly, async (req, res) => {
  try {
    const ledger = await canonicalFinancialService.getClientLedger(req.params.clientId, req.query || {});
    res.json({ success: true, data: ledger });
  } catch (error) {
    console.error('Get client ledger error:', error);
    res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Server error' });
  }
});

/**
 * GET /api/financials/vendor-ledger/:ownerId
 * Vendor ledger
 */
router.get('/vendor-ledger/:ownerId', protect, adminOnly, async (req, res) => {
  try {
    const ledger = await canonicalFinancialService.getVendorLedger(req.params.ownerId, req.query || {});
    res.json({ success: true, data: ledger });
  } catch (error) {
    console.error('Get vendor ledger error:', error);
    res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Server error' });
  }
});

/**
 * GET /api/financials/driver-ledger/:driverId
 * Driver ledger
 */
router.get('/driver-ledger/:driverId', protect, adminOnly, async (req, res) => {
  try {
    if (typeof canonicalFinancialService.getDriverLedger === 'function') {
      const ledger = await canonicalFinancialService.getDriverLedger(req.params.driverId, req.query || {});
      return res.json({ success: true, data: ledger });
    }
    return res.json({
      success: true,
      data: {
        party: { party_type: 'DRIVER', driver_id: parseInt(req.params.driverId) },
        totals: { totalAgreedPay: 0, totalPaid: 0, outstanding: 0 },
        transactions: [],
        payments: []
      }
    });
  } catch (error) {
    console.error('Get driver ledger error:', error);
    res.json({
      success: true,
      data: {
        party: { party_type: 'DRIVER', driver_id: parseInt(req.params.driverId) },
        totals: { totalAgreedPay: 0, totalPaid: 0, outstanding: 0 },
        transactions: [],
        payments: []
      }
    });
  }
});

/**
 * GET /api/financials/bookings/search
 * Live unique booking lookup for the Record Transaction page.
 * Searches non-archived bookings by booking_number, trip_number, client, mobile, route, vehicle.
 * Returns live financial balances for each booking.
 */
router.get('/bookings/search', protect, adminOnly, async (req, res) => {
  try {
    const { prisma } = require('../config/prisma');
    const money = require('../services/finance/money');
    const commissionPolicy = require('../config/commissionPolicy');

    const q = String(req.query.q || '').trim();
    const limit = Math.min(parseInt(req.query.limit, 10) || 20, 50);

    const where = {
      archived_at: null,
      status: { notIn: ['CANCELLED'] },
    };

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

    const results = bookings.map(booking => {
      const trip = booking.trips?.[0];
      const vehicleHire = trip?.vehicleHire;
      const vehicle = trip?.vehicle || vehicleHire?.vehicle || booking.vehicle;
      const vendor = trip?.transportOwner || vehicleHire?.vendor;
      const driver = trip?.driver || vehicleHire?.driver;
      const client = booking.client || trip?.client;

      const freightAmount = Number(booking.final_price || booking.estimated_price || trip?.freight_amount || 0);

      const customerPayments = (trip?.financialTransactions || []).filter(tx =>
        (tx.transaction_type === 'CUSTOMER_PAYMENT' || tx.transaction_type === 'CLIENT_PAYMENT' || tx.transaction_type === 'CUSTOMER_RECEIPT' || tx.transaction_type === 'CUSTOMER_ADVANCE') &&
        tx.direction === 'CREDIT' &&
        tx.status !== 'CANCELLED' && tx.status !== 'REFUNDED'
      );
      const clientReceivedFromTx = customerPayments.reduce((sum, tx) => money.add(sum, Number(tx.amount || 0)), 0);

      const tripClientPayments = (trip?.payments || []).filter(p => p.payment_category === 'CLIENT_PAYMENT');
      const clientReceivedFromPayments = tripClientPayments.reduce((sum, p) => money.add(sum, Number(p.amount || 0)), 0);

      const totalClientReceived = money.max(clientReceivedFromTx, clientReceivedFromPayments);
      const clientBalanceDue = money.max(0, money.sub(freightAmount, totalClientReceived));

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

      let commissionAmount = 0;
      if (vehicleHire?.commission_amount) {
        commissionAmount = Number(vehicleHire.commission_amount);
      } else if (booking.commission_amount) {
        commissionAmount = Number(booking.commission_amount);
      } else {
        commissionAmount = money.percent(freightAmount, commissionPolicy.DEFAULT_COMMISSION_PERCENTAGE);
      }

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

    res.json({ success: true, bookings: results });
  } catch (error) {
    console.error('Bookings search error:', error);
    res.status(error.statusCode || 500).json({ success: false, message: error.message || 'Server error' });
  }
});

module.exports = router;
