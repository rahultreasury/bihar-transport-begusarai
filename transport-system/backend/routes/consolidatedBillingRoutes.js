/**
 * Consolidated Billing Routes
 * ============================================================================
 * POST   /api/billing/eligible-trips          Get eligible unbilled trips for customer
 * POST   /api/billing/consolidated             Create consolidated invoice
 * GET    /api/billing/consolidated/:id         Get consolidated invoice with line items
 * GET    /api/billing/consolidated/:id/pdf     Download consolidated invoice PDF
 * POST   /api/billing/consolidated/:id/payments Record payment against consolidated invoice
 */

const express = require('express');
const router = express.Router();

const { protect, adminOnly } = require('../middleware/auth');
const { ValidationError, NotFoundError, ConflictError } = require('../utils/AppError');

const ConsolidatedInvoiceService = require('../services/ConsolidatedInvoiceService');
const { renderConsolidatedInvoicePdf } = require('../services/ConsolidatedInvoicePdf');

const consolidatedService = new ConsolidatedInvoiceService();

function sendError(res, error, label) {
  console.error(label, error);
  if (error instanceof ValidationError) {
    return res.status(400).json({ success: false, message: error.message });
  }
  if (error instanceof NotFoundError) {
    return res.status(404).json({ success: false, message: error.message });
  }
  if (error instanceof ConflictError) {
    return res.status(409).json({ success: false, message: error.message });
  }
  return res.status(500).json({ success: false, message: error.message || 'Server error' });
}

/**
 * POST /api/billing/eligible-trips
 * Get unbilled trips for a customer with filters.
 * Body: { client_id, period_start, period_end, search, page, limit }
 */
router.post('/eligible-trips', protect, adminOnly, async (req, res) => {
  try {
    const { client_id, period_start, period_end, search, page, limit } = req.body || {};
    
    if (!client_id) {
      return res.status(400).json({ success: false, message: 'client_id is required' });
    }

    const result = await consolidatedService.getEligibleTrips(client_id, {
      periodStart: period_start,
      periodEnd: period_end,
      search,
      page: page || 1,
      limit: limit || 50,
    });

    res.json({ success: true, data: result });
  } catch (error) {
    sendError(res, error, 'Get eligible trips error:');
  }
});

/**
 * POST /api/billing/consolidated
 * Create consolidated invoice from selected trips.
 * Body: { trip_ids: [], invoice_date, due_at, billing_to, gst_number, sac_code, notes }
 */
router.post('/consolidated', protect, adminOnly, async (req, res) => {
  try {
    const { trip_ids, ...overrides } = req.body || {};
    
    if (!trip_ids || !Array.isArray(trip_ids) || !trip_ids.length) {
      return res.status(400).json({ success: false, message: 'trip_ids array is required' });
    }

    const result = await consolidatedService.createConsolidatedInvoice(trip_ids, req.user, overrides);

    res.status(201).json({
      success: true,
      message: `Consolidated invoice created for ${result.lineItems} trips`,
      data: {
        invoice: result.invoice,
        lineItemCount: result.lineItems,
      },
    });
  } catch (error) {
    sendError(res, error, 'Create consolidated invoice error:');
  }
});

/**
 * GET /api/billing/consolidated/:id
 * Get consolidated invoice with all line items.
 */
router.get('/consolidated/:id', protect, adminOnly, async (req, res) => {
  try {
    const invoiceId = parseInt(req.params.id, 10);
    if (Number.isNaN(invoiceId)) {
      return res.status(400).json({ success: false, message: 'Invalid invoice ID' });
    }

    const invoice = await consolidatedService.getConsolidatedInvoice(invoiceId);
    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Consolidated invoice not found' });
    }

    // Get payment position
    const payments = await req.app.get('prisma').financialTransaction.findMany({
      where: {
        invoice_id: invoiceId,
        transaction_type: { in: ['CUSTOMER_PAYMENT', 'CLIENT_PAYMENT'] },
        status: { notIn: ['CANCELLED', 'REFUNDED'] },
      },
      orderBy: { transaction_date: 'desc' },
    });

    const received = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const total = Number(invoice.grand_total || invoice.total_amount || invoice.final_price || 0);
    const balance = Math.max(0, total - received);

    res.json({
      success: true,
      data: {
        ...invoice,
        position: {
          total,
          received,
          balance,
          status: balance <= 0 ? 'PAID' : received > 0 ? 'PARTIALLY_PAID' : 'UNPAID',
          payments: payments.map(p => ({
            transaction_id: p.transaction_id,
            amount: p.amount,
            payment_method: p.payment_method,
            reference_number: p.reference_number,
            transaction_date: p.transaction_date,
            status: p.status,
          })),
        },
      },
    });
  } catch (error) {
    sendError(res, error, 'Get consolidated invoice error:');
  }
});

/**
 * GET /api/billing/consolidated/:id/pdf
 * Download consolidated invoice PDF.
 */
router.get('/consolidated/:id/pdf', protect, adminOnly, async (req, res) => {
  try {
    const invoiceId = parseInt(req.params.id, 10);
    if (Number.isNaN(invoiceId)) {
      return res.status(400).json({ success: false, message: 'Invalid invoice ID' });
    }

    const { prisma } = require('../config/prisma');
    const invoice = await prisma.invoice.findUnique({
      where: { invoice_id: invoiceId },
      include: {
        line_items: {
          include: {
            trip: {
              select: {
                trip_id: true,
                trip_number: true,
                trip_date: true,
                pickup_location: true,
                pickup_city: true,
                drop_location: true,
                drop_city: true,
                freight_amount: true,
                lr_gr_number: true,
                vehicle: { select: { vehicle_number: true, vehicle_type: true } },
                client: { select: { company_name: true, contact_person: true, phone: true, gst_number: true, address: true, city: true, state: true } },
              },
            },
          },
          orderBy: { sort_order: 'asc' },
        },
      },
    });

    if (!invoice || invoice.invoice_type !== 'CONSOLIDATED') {
      return res.status(404).json({ success: false, message: 'Consolidated invoice not found' });
    }

    // Build customer object from first trip's client
    const firstTrip = invoice.line_items[0]?.trip;
    const customer = firstTrip?.client ? {
      name: firstTrip.client.company_name,
      contact_person: firstTrip.client.contact_person,
      phone: firstTrip.client.phone,
      address: firstTrip.client.address,
      city: firstTrip.client.city,
      state: firstTrip.client.state,
      gst_number: firstTrip.client.gst_number,
    } : {
      name: invoice.billing_to,
      gst_number: invoice.gst_number,
    };

    const payments = await prisma.financialTransaction.findMany({
      where: {
        invoice_id: invoiceId,
        transaction_type: { in: ['CUSTOMER_PAYMENT', 'CLIENT_PAYMENT'] },
        status: { notIn: ['CANCELLED', 'REFUNDED'] },
      },
      orderBy: { transaction_date: 'desc' },
    });

    const received = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const total = Number(invoice.grand_total || invoice.total_amount || invoice.final_price || 0);
    const position = { total, received, balance: Math.max(0, total - received) };

    const buffer = await renderConsolidatedInvoicePdf({ invoice, customer, position });

    // Mark PDF as generated
    await prisma.invoice.update({
      where: { invoice_id: invoiceId },
      data: { pdf_generated_at: new Date(), updated_at: new Date() },
    });

    const fileName = `${invoice.invoice_number.replace(/\//g, '-')}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
    res.setHeader('Content-Length', buffer.length);
    res.send(buffer);
  } catch (error) {
    sendError(res, error, 'Consolidated invoice PDF error:');
  }
});

/**
 * POST /api/billing/consolidated/:id/payments
 * Record payment against consolidated invoice.
 */
router.post('/consolidated/:id/payments', protect, adminOnly, async (req, res) => {
  try {
    const invoiceId = parseInt(req.params.id, 10);
    if (Number.isNaN(invoiceId)) {
      return res.status(400).json({ success: false, message: 'Invalid invoice ID' });
    }

    const result = await consolidatedService.recordPayment(invoiceId, req.body, req.user);

    res.status(201).json({
      success: true,
      message: 'Payment recorded',
      data: {
        transaction_id: result.transaction.transaction_id,
        invoice_id: result.invoice.invoice_id,
        invoice_number: result.invoice.invoice_number,
        payment_status: result.paymentStatus,
        invoice_status: result.invoice.status,
        received: result.received,
        total: result.total,
        balance: result.balance,
      },
    });
  } catch (error) {
    sendError(res, error, 'Record consolidated invoice payment error:');
  }
});

module.exports = router;