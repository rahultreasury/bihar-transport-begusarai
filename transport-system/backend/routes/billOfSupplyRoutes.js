/**
 * BillOfSupplyRoutes.js
 * ============================================================================
 * Bihar Transport Bill of Supply (Exempt) / Tax Receipt API Routes
 * 
 * ROUTES:
 *   GET  /api/admin/bookings/:bookingId/bill-pdf           Download single-trip Bill of Supply PDF
 *   POST /api/admin/bookings/:bookingId/resend-bill-whatsapp  Resend bill on WhatsApp
 *   GET  /api/admin/clients/:clientId/consolidated-bill-pdf  Download consolidated multi-trip Bill
 *   GET  /api/bookings/:bookingNumber/receipt-pdf          Customer download (secured)
 */

const express = require('express');
const router = express.Router();

const { protect, adminOnly } = require('../middleware/auth');
const { NotFoundError, ValidationError } = require('../utils/AppError');
const { prisma } = require('../config/prisma');
const AutoBillingWhatsAppService = require('../services/AutoBillingWhatsAppService');
const { generateSingleOrderBillPdf, generateConsolidatedClientBillPdf } = require('../services/BillOfSupplyPdf');

const autoBilling = new AutoBillingWhatsAppService({ prisma });

function sendError(res, error, label) {
  console.error(label, error);
  if (error instanceof ValidationError) {
    return res.status(400).json({ success: false, message: error.message });
  }
  if (error instanceof NotFoundError) {
    return res.status(404).json({ success: false, message: error.message });
  }
  return res.status(500).json({ success: false, message: error.message || 'Server error' });
}

/**
 * GET /api/admin/bookings/:bookingId/bill-pdf
 * Download single-trip Bill of Supply PDF
 */
router.get('/admin/bookings/:bookingId/bill-pdf', protect, adminOnly, async (req, res) => {
  try {
    const bookingId = parseInt(req.params.bookingId, 10);
    if (Number.isNaN(bookingId) || bookingId <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid booking ID' });
    }

    // Fetch invoice for this booking
    const invoice = await prisma.invoice.findUnique({
      where: { booking_id: bookingId },
    });

    if (!invoice) {
      return res.status(404).json({ 
        success: false, 
        message: 'No Bill of Supply exists for this booking. Generate one first.' 
      });
    }

    // Fetch full booking with relations
    const booking = await prisma.booking.findUnique({
      where: { booking_id: bookingId },
      include: {
        client: true,
        trip: {
          include: {
            vehicle: { select: { vehicle_number: true, vehicle_type: true } },
            client: true,
          },
        },
        user: { select: { first_name: true, last_name: true, phone: true } },
      },
    });

    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }

    const client = booking.client || booking.trip?.client;
    const trip = booking.trip;

    // Get payment position
    const payments = await prisma.financialTransaction.findMany({
      where: {
        booking_id: bookingId,
        transaction_type: { in: ['CUSTOMER_PAYMENT', 'CLIENT_PAYMENT'] },
        status: { notIn: ['CANCELLED', 'REFUNDED'] },
      },
      orderBy: { transaction_date: 'desc' },
    });

    const received = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const position = {
      received,
      balance: Math.max(0, Number(invoice.grand_total || 0) - received),
      status: invoice.payment_status,
    };

    // Build additional charges
    const additionalCharges = Array.isArray(booking.additional_charges)
      ? booking.additional_charges.map(c => ({
          name: c.name || c.charge_name || 'Additional Charge',
          amount: Number(c.amount || c.total || 0),
        }))
      : [];

    // Generate PDF
    const pdfBuffer = await generateSingleOrderBillPdf({
      booking,
      trip,
      client,
      invoice: {
        ...invoice,
        bill_number: invoice.invoice_number,
        bill_date: invoice.invoice_date,
        due_date: invoice.due_at,
        place_of_supply: trip?.drop_state || client?.state || 'Bihar',
        gst_treatment: invoice.gst_type === 'EXEMPT' ? 'EXEMPT' : 'GST_APPLICABLE',
        gst_percentage: invoice.gst_percentage,
        advance_paid: Number(invoice.paid_amount || 0),
        po_number: booking.booking_number,
      },
      position,
      additionalCharges,
    });

    // Mark PDF as generated
    await prisma.invoice.update({
      where: { invoice_id: invoice.invoice_id },
      data: { pdf_generated_at: new Date(), updated_at: new Date() },
    });

    const fileName = `${invoice.invoice_number.replace(/\//g, '-')}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    res.send(pdfBuffer);

  } catch (error) {
    sendError(res, error, 'Bill of Supply PDF error:');
  }
});

/**
 * POST /api/admin/bookings/:bookingId/resend-bill-whatsapp
 * Resend bill PDF on WhatsApp
 */
router.post('/admin/bookings/:bookingId/resend-bill-whatsapp', protect, adminOnly, async (req, res) => {
  try {
    const bookingId = parseInt(req.params.bookingId, 10);
    if (Number.isNaN(bookingId) || bookingId <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid booking ID' });
    }

    const invoice = await prisma.invoice.findUnique({
      where: { booking_id: bookingId },
    });

    if (!invoice) {
      return res.status(404).json({ 
        success: false, 
        message: 'No Bill of Supply exists for this booking' 
      });
    }

    // Use the auto-billing service to resend
    const result = await autoBilling.resendBillWhatsApp({ 
      invoiceId: invoice.invoice_id,
      admin: { adminId: req.user.user_id, adminName: req.user.first_name },
    });

    res.json({
      success: true,
      message: `Bill ${result.status === 'SENT' ? 'sent' : 'failed to send'} on WhatsApp`,
      data: {
        invoiceId: invoice.invoice_id,
        billNumber: invoice.invoice_number,
        whatsappStatus: result.status,
        whatsappSentAt: result.sentAt,
        whatsappMessageId: result.messageId,
        error: result.error,
      },
    });

  } catch (error) {
    sendError(res, error, 'Resend Bill WhatsApp error:');
  }
});

/**
 * GET /api/admin/clients/:clientId/consolidated-bill-pdf
 * Download consolidated multi-trip Bill of Supply for client
 * Query params: from=YYYY-MM-DD, to=YYYY-MM-DD
 */
router.get('/admin/clients/:clientId/consolidated-bill-pdf', protect, adminOnly, async (req, res) => {
  try {
    const clientId = parseInt(req.params.clientId, 10);
    if (Number.isNaN(clientId) || clientId <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid client ID' });
    }

    const { from, to } = req.query;
    if (!from || !to) {
      return res.status(400).json({ success: false, message: 'from and to date parameters required' });
    }

    const periodStart = new Date(from);
    const periodEnd = new Date(to);
    periodEnd.setHours(23, 59, 59, 999);

    if (Number.isNaN(periodStart.getTime()) || Number.isNaN(periodEnd.getTime())) {
      return res.status(400).json({ success: false, message: 'Invalid date format. Use YYYY-MM-DD' });
    }

    // Fetch client
    const client = await prisma.client.findUnique({
      where: { client_id: clientId, deleted_at: null },
    });

    if (!client) {
      return res.status(404).json({ success: false, message: 'Client not found' });
    }

    // Fetch trips in period for this client
    const trips = await prisma.trip.findMany({
      where: {
        client_id: clientId,
        trip_date: { gte: periodStart, lte: periodEnd },
        status: { notIn: ['CANCELLED'] },
      },
      include: {
        booking: true,
        vehicle: { select: { vehicle_number: true, vehicle_type: true } },
        client: true,
      },
      orderBy: { trip_date: 'asc' },
    });

    if (!trips.length) {
      return res.status(404).json({ 
        success: false, 
        message: 'No trips found for this client in the selected period' 
      });
    }

    // Check for existing consolidated invoice or create new one
    // For now, generate on-the-fly without persisting
    // (Could persist if needed with a consolidated invoice record)

    // Calculate position (total received vs total billed)
    const bookingIds = trips.map(t => t.booking_id).filter(Boolean);
    const payments = await prisma.financialTransaction.findMany({
      where: {
        booking_id: { in: bookingIds },
        transaction_type: { in: ['CUSTOMER_PAYMENT', 'CLIENT_PAYMENT'] },
        status: { notIn: ['CANCELLED', 'REFUNDED'] },
      },
    });

    const received = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const totalBilled = trips.reduce((sum, t) => sum + Number(t.freight_amount || t.booking?.final_price || 0), 0);
    const position = {
      received,
      balance: Math.max(0, totalBilled - received),
      status: received >= totalBilled ? 'PAID' : received > 0 ? 'PARTIALLY_PAID' : 'UNPAID',
    };

    // Generate consolidated bill number
    const docNumService = require('../services/DocumentNumberService');
    const docNum = new docNumService({ prisma });
    const billNumber = await docNum.nextNumber('BILL_OF_SUPPLY').catch(() => {
      const year = new Date().getFullYear();
      const fy = `${String(year).slice(-2)}-${String(year + 1).slice(-2)}`;
      return `BT/BOS/${fy}/0001`;
    });

    // Create mock invoice object for PDF generation
    const invoice = {
      invoice_number: billNumber,
      invoice_date: new Date(),
      due_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      place_of_supply: client.state || 'Bihar',
      gst_treatment: 'EXEMPT',
      gst_percentage: 0,
      advance_paid: 0,
    };

    // Generate PDF
    const pdfBuffer = await generateConsolidatedClientBillPdf({
      client,
      trips,
      period: { from: periodStart, to: periodEnd },
      invoice,
      position,
    });

    const fileName = `${billNumber.replace(/\//g, '-')}_${client.company_name.replace(/\s+/g, '_')}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    res.send(pdfBuffer);

  } catch (error) {
    sendError(res, error, 'Consolidated Bill PDF error:');
  }
});

/**
 * GET /api/bookings/:bookingNumber/receipt-pdf
 * Customer-facing download (secured by booking token/phone verification)
 * 
 * Query params: token (optional, for email link) OR phone (for OTP-less access)
 */
router.get('/bookings/:bookingNumber/receipt-pdf', async (req, res) => {
  try {
    const { bookingNumber } = req.params;
    const { token, phone } = req.query;

    if (!bookingNumber) {
      return res.status(400).json({ success: false, message: 'Booking reference required' });
    }

    // Find booking by number or reference
    const booking = await prisma.booking.findFirst({
      where: {
        OR: [
          { booking_number: bookingNumber },
          { booking_reference: bookingNumber },
        ],
      },
      include: {
        client: true,
        trip: {
          include: {
            vehicle: { select: { vehicle_number: true, vehicle_type: true } },
            client: true,
          },
        },
        user: { select: { first_name: true, last_name: true, phone: true } },
      },
    });

    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }

    // Verify access: either token matches or phone matches
    const hasAccess = (token && booking.access_token === token) || 
                      (phone && booking.mobile_snapshot === phone) ||
                      (phone && booking.user?.phone === phone);

    if (!hasAccess) {
      return res.status(403).json({ success: false, message: 'Access denied. Provide valid token or registered phone.' });
    }

    // Fetch invoice
    const invoice = await prisma.invoice.findUnique({
      where: { booking_id: booking.booking_id },
    });

    if (!invoice) {
      return res.status(404).json({ 
        success: false, 
        message: 'Bill of Supply not yet generated for this booking' 
      });
    }

    const client = booking.client || booking.trip?.client;
    const trip = booking.trip;

    // Get payment position
    const payments = await prisma.financialTransaction.findMany({
      where: {
        booking_id: booking.booking_id,
        transaction_type: { in: ['CUSTOMER_PAYMENT', 'CLIENT_PAYMENT'] },
        status: { notIn: ['CANCELLED', 'REFUNDED'] },
      },
      orderBy: { transaction_date: 'desc' },
    });

    const received = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const position = {
      received,
      balance: Math.max(0, Number(invoice.grand_total || 0) - received),
      status: invoice.payment_status,
    };

    const additionalCharges = Array.isArray(booking.additional_charges)
      ? booking.additional_charges.map(c => ({
          name: c.name || c.charge_name || 'Additional Charge',
          amount: Number(c.amount || c.total || 0),
        }))
      : [];

    // Generate PDF
    const pdfBuffer = await generateSingleOrderBillPdf({
      booking,
      trip,
      client,
      invoice: {
        ...invoice,
        bill_number: invoice.invoice_number,
        bill_date: invoice.invoice_date,
        due_date: invoice.due_at,
        place_of_supply: trip?.drop_state || client?.state || 'Bihar',
        gst_treatment: invoice.gst_type === 'EXEMPT' ? 'EXEMPT' : 'GST_APPLICABLE',
        gst_percentage: invoice.gst_percentage,
        advance_paid: Number(invoice.paid_amount || 0),
        po_number: booking.booking_number,
      },
      position,
      additionalCharges,
    });

    const fileName = `${invoice.invoice_number.replace(/\//g, '-')}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    res.send(pdfBuffer);

  } catch (error) {
    sendError(res, error, 'Customer Receipt PDF error:');
  }
});

module.exports = router;