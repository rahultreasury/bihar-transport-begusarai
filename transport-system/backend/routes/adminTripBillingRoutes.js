/**
 * adminTripBillingRoutes.js
 * ============================================================================
 * THE CUSTOMER FINAL BILLING API.
 *
 * ROUTES (admin)
 *   GET  /api/admin/trips/:tripId/billing                    live extraction
 *   POST /api/admin/trips/:tripId/billing                    create/update bill
 *   POST /api/admin/trips/:tripId/billing/preview            A4 PDF preview (no write)
 *   GET  /api/admin/trips/:tripId/billing/:invoiceId/pdf     saved bill PDF
 *   POST /api/admin/trips/:tripId/billing/:invoiceId/send    WhatsApp / email
 *
 * ROUTES (customer, capability = booking reference)
 *   GET  /api/public/bookings/:reference/bill                vault metadata (SENT only)
 *   GET  /api/public/bookings/:reference/bill.pdf            vault PDF (SENT only)
 *
 * SECURITY
 *   Every admin route is `protect, adminOnly`. The public route can only see a
 *   document whose `sent_at` is stamped — a draft never leaks to the customer.
 */

'use strict';

const express = require('express');

const { protect, adminOnly } = require('../middleware/auth');
const { prisma } = require('../config/prisma');
const {
  ValidationError,
  NotFoundError,
  ConflictError,
  ForbiddenError,
} = require('../utils/AppError');
const CustomerBillingService = require('../services/CustomerBillingService');

const adminRouter = express.Router();
const publicRouter = express.Router();
const billing = new CustomerBillingService();

function sendError(res, error, label) {
  if (!(error instanceof ValidationError || error instanceof NotFoundError
    || error instanceof ConflictError || error instanceof ForbiddenError)) {
    console.error(label, error);
  }
  if (error instanceof ValidationError) {
    return res.status(400).json({ success: false, message: error.message, details: error.details });
  }
  if (error instanceof NotFoundError) {
    return res.status(404).json({ success: false, message: error.message });
  }
  if (error instanceof ConflictError) {
    return res.status(409).json({ success: false, message: error.message });
  }
  if (error instanceof ForbiddenError) {
    return res.status(403).json({ success: false, message: error.message });
  }
  return res.status(error.statusCode || 500).json({
    success: false,
    message: error.message || 'Server error',
    details: error.details,
  });
}

function readTripId(req, res) {
  const id = Number(req.params.tripId || req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ success: false, message: 'Invalid trip ID' });
    return null;
  }
  return id;
}

function readInvoiceId(req, res) {
  const id = Number(req.params.invoiceId);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ success: false, message: 'Invalid invoice ID' });
    return null;
  }
  return id;
}

async function assertInvoiceOnTrip(tripId, invoiceId) {
  const invoice = await prisma.invoice.findUnique({
    where: { invoice_id: invoiceId },
    select: { invoice_id: true, trip_id: true, booking_id: true },
  });
  if (!invoice) throw new NotFoundError({ message: 'Invoice not found' });

  if (invoice.trip_id && invoice.trip_id !== tripId) {
    throw new NotFoundError({ message: 'This invoice does not belong to the requested trip' });
  }
  if (!invoice.trip_id && invoice.booking_id) {
    const trip = await prisma.trip.findUnique({
      where: { trip_id: tripId },
      select: { booking_id: true },
    });
    if (!trip || trip.booking_id !== invoice.booking_id) {
      throw new NotFoundError({ message: 'This invoice does not belong to the requested trip' });
    }
  }
  return invoice;
}

/* ========================================================================== */
/* ADMIN                                                                      */
/* ========================================================================== */

adminRouter.get('/:tripId/billing', protect, adminOnly, async (req, res) => {
  const tripId = readTripId(req, res);
  if (tripId === null) return;
  try {
    const data = await billing.getWorkspace(tripId, { tripIds: req.query.tripIds });
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error, 'Get trip billing workspace error:');
  }
});

adminRouter.post('/:tripId/billing', protect, adminOnly, async (req, res) => {
  const tripId = readTripId(req, res);
  if (tripId === null) return;
  try {
    const { invoice, created } = await billing.generateInvoice(tripId, req.body || {}, req.user);
    return res.status(created ? 201 : 200).json({
      success: true,
      created,
      message: created ? 'Bill of Supply generated' : 'Bill of Supply updated',
      data: invoice,
    });
  } catch (error) {
    return sendError(res, error, 'Generate Bill of Supply error:');
  }
});

adminRouter.post('/:tripId/billing/preview', protect, adminOnly, async (req, res) => {
  const tripId = readTripId(req, res);
  if (tripId === null) return;
  try {
    const { buffer } = await billing.renderPreview(tripId, req.body || {});
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="bill-of-supply-preview.pdf"');
    res.setHeader('Content-Length', buffer.length);
    res.setHeader('Cache-Control', 'no-store');
    return res.send(buffer);
  } catch (error) {
    return sendError(res, error, 'Preview Bill of Supply error:');
  }
});

adminRouter.get('/:tripId/billing/:invoiceId/pdf', protect, adminOnly, async (req, res) => {
  const tripId = readTripId(req, res);
  if (tripId === null) return;
  const invoiceId = readInvoiceId(req, res);
  if (invoiceId === null) return;
  try {
    await assertInvoiceOnTrip(tripId, invoiceId);
    const { buffer, fileName } = await billing.renderInvoicePdf(invoiceId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
    res.setHeader('Content-Length', buffer.length);
    return res.send(buffer);
  } catch (error) {
    return sendError(res, error, 'Bill of Supply PDF error:');
  }
});

adminRouter.post('/:tripId/billing/:invoiceId/send', protect, adminOnly, async (req, res) => {
  const tripId = readTripId(req, res);
  if (tripId === null) return;
  const invoiceId = readInvoiceId(req, res);
  if (invoiceId === null) return;
  try {
    await assertInvoiceOnTrip(tripId, invoiceId);
    const result = await billing.sendInvoice(invoiceId, req.body || {}, req.user);
    return res.json({
      success: true,
      sent: result.sent === true,
      simulated: result.simulated === true,
      message: result.message || 'Bill of Supply sent',
      data: result,
    });
  } catch (error) {
    return sendError(res, error, 'Send Bill of Supply error:');
  }
});

/* ========================================================================== */
/* CUSTOMER DOCUMENT VAULT                                                    */
/* ========================================================================== */

publicRouter.get('/bookings/:reference/bill', async (req, res) => {
  try {
    const bill = await billing.getCustomerBill(req.params.reference);
    if (!bill) {
      return res.status(404).json({
        success: false,
        message: 'No issued Bill of Supply is available for this booking yet',
      });
    }
    return res.json({
      success: true,
      data: {
        ...bill,
        pdf_url: `/api/public/bookings/${encodeURIComponent(req.params.reference)}/bill.pdf`,
      },
    });
  } catch (error) {
    return sendError(res, error, 'Get customer Bill of Supply error:');
  }
});

publicRouter.get('/bookings/:reference/bill.pdf', async (req, res) => {
  try {
    const rendered = await billing.getCustomerInvoiceForPdf(req.params.reference);
    if (!rendered) {
      return res.status(404).json({
        success: false,
        message: 'No issued Bill of Supply is available for this booking yet',
      });
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${rendered.fileName}"`);
    res.setHeader('Content-Length', rendered.buffer.length);
    res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');
    return res.send(rendered.buffer);
  } catch (error) {
    return sendError(res, error, 'Customer Bill of Supply PDF error:');
  }
});

module.exports = adminRouter;
module.exports.publicRouter = publicRouter;
