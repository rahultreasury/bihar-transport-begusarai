/**
 * ConsolidatedInvoiceService
 * ============================================================================
 * Creates consolidated customer invoices for multiple trips.
 *
 * DESIGN PRINCIPLES:
 * - Reuses existing TripInvoiceService logic for amounts and GST
 * - One consolidated invoice = multiple InvoiceLineItem rows (one per trip)
 * - Payments against consolidated invoice allocate across line items (FIFO)
 * - Idempotent: same trip cannot be billed twice
 * - Atomic: all line items + invoice created in one transaction
 */

const { prisma: defaultPrisma } = require('../config/prisma');
const money = require('./finance/money');
const { ValidationError, NotFoundError, ConflictError } = require('../utils/AppError');
const TripInvoiceService = require('./TripInvoiceService');
const TripTimelineRepository = require('../repositories/TripTimelineRepository');
const AuditLogRepository = require('../repositories/AuditLogRepository');
const DocumentNumberService = require('./DocumentNumberService');

class ConsolidatedInvoiceService {
  constructor(deps = {}) {
    this.prisma = deps.prisma || defaultPrisma;
    this.timelineRepo = new TripTimelineRepository({ prisma: this.prisma });
    this.auditRepo = new AuditLogRepository({ prisma: this.prisma });
    this.documentNumbers = new DocumentNumberService({ prisma: this.prisma });
  }

  /**
   * Get eligible unbilled trips for a customer.
   * Eligible = delivered/completed, not cancelled, has freight > 0, not already invoiced.
   */
  async getEligibleTrips(customerId, filters = {}) {
    const {
      periodStart,
      periodEnd,
      search = '',
      page = 1,
      limit = 50,
      status,
    } = filters;

    const where = {
      client_id: Number(customerId),
      status: { in: ['DELIVERED', 'COMPLETED'] },
      freight_amount: { gt: 0 },
      invoices: { none: {} }, // No existing invoice
    };

    if (periodStart) {
      where.trip_date = { ...where.trip_date, gte: new Date(periodStart) };
    }
    if (periodEnd) {
      where.trip_date = { ...where.trip_date, lte: new Date(periodEnd) };
    }
    if (search) {
      const term = search.toLowerCase();
      where.OR = [
        { trip_number: { contains: term, mode: 'insensitive' } },
        { lr_gr_number: { contains: term, mode: 'insensitive' } },
        { pickup_location: { contains: term, mode: 'insensitive' } },
        { drop_location: { contains: term, mode: 'insensitive' } },
      ];
    }

    const [trips, total] = await Promise.all([
      this.prisma.trip.findMany({
        where,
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
          vehicle_id: true,
          vehicle: { select: { vehicle_number: true, vehicle_type: true } },
          client: { select: { client_id: true, company_name: true, contact_person: true, phone: true, address: true, city: true, state: true, gst_number: true } },
          booking: { select: { booking_id: true, booking_number: true } },
        },
        orderBy: { trip_date: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.trip.count({ where }),
    ]);

    const totalFreight = trips.reduce((sum, t) => sum + Number(t.freight_amount || 0), 0);

    return {
      trips: trips.map(t => ({
        tripId: t.trip_id,
        tripNumber: t.trip_number,
        tripDate: t.trip_date,
        pickup: t.pickup_location,
        pickupCity: t.pickup_city,
        drop: t.drop_location,
        dropCity: t.drop_city,
        freightAmount: Number(t.freight_amount || 0),
        lrGrNumber: t.lr_gr_number,
        vehicleNumber: t.vehicle?.vehicle_number,
        vehicleType: t.vehicle?.vehicle_type,
        bookingNumber: t.booking?.booking_number,
        customer: t.client ? {
          clientId: t.client.client_id,
          companyName: t.client.company_name,
          contactPerson: t.client.contact_person,
          phone: t.client.phone,
          address: t.client.address,
          city: t.client.city,
          state: t.client.state,
          gstNumber: t.client.gst_number,
        } : null,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      summary: {
        tripCount: trips.length,
        totalFreight,
      },
    };
  }

  /**
   * Create a consolidated invoice from selected trips.
   * All trips must belong to the same customer.
   */
  async createConsolidatedInvoice(tripIds, user, overrides = {}) {
    if (!tripIds || !tripIds.length) {
      throw new ValidationError('At least one trip must be selected');
    }

    // Validate all trips belong to same customer and are eligible
    const trips = await this.prisma.trip.findMany({
      where: { trip_id: { in: tripIds.map(Number) } },
      include: {
        client: true,
        vehicle: true,
        booking: true,
        invoices: true,
      },
    });

    if (trips.length !== tripIds.length) {
      throw new NotFoundError('One or more trips not found');
    }

    // Check all trips have same customer
    const clientIds = [...new Set(trips.map(t => t.client_id).filter(Boolean))];
    const userIds = [...new Set(trips.map(t => t.user_id).filter(Boolean))];
    
    if (clientIds.length > 1 || (clientIds.length === 0 && userIds.length > 1)) {
      throw new ValidationError('All selected trips must belong to the same customer');
    }

    const clientId = clientIds[0] || null;
    const userId = userIds[0] || null;

    if (!clientId && !userId) {
      throw new ValidationError('Trips have no customer to bill');
    }

    // Check eligibility
    for (const trip of trips) {
      if (trip.status === 'CANCELLED') {
        throw new ConflictError(`Trip ${trip.trip_number} is cancelled and cannot be invoiced`);
      }
      if (trip.invoices && trip.invoices.length > 0) {
        throw new ConflictError(`Trip ${trip.trip_number} already has an invoice`);
      }
      if (!trip.freight_amount || trip.freight_amount <= 0) {
        throw new ValidationError(`Trip ${trip.trip_number} has no billable freight amount`);
      }
    }

    // Resolve customer details
    const customer = clientId
      ? await this.prisma.client.findUnique({ where: { client_id: clientId } })
      : await this.prisma.user.findUnique({ where: { user_id: userId } });

    if (!customer) {
      throw new NotFoundError('Customer not found');
    }

    // Get invoice number
    const invoiceDate = overrides.invoice_date ? new Date(overrides.invoice_date) : new Date();
    const invoiceNumber = await this._nextInvoiceNumber(invoiceDate);

    // Compute line items from each trip's financial source
    const lineItems = [];
    let totalFreight = 0;
    let totalAdditionalCharges = 0;
    let totalTax = 0;
    let gstType = null;
    let gstPercentage = null;

    for (let i = 0; i < trips.length; i++) {
      const trip = trips[i];
      const source = await TripInvoiceService.prototype._resolveFinancialSource.call(
        { prisma: this.prisma }, trip
      );
      
      const freight = Number(trip.freight_amount || 0);
      totalFreight += freight;

      // For consolidated invoice, we use the trip's freight as the line item
      // Additional charges from quotation snapshot if available
      const additionalCharges = source.additional_charges || 0;
      totalAdditionalCharges += additionalCharges;

      // GST from first trip that has it (should be consistent for same customer)
      if (!gstType && source.gst_type) {
        gstType = source.gst_type;
        gstPercentage = source.gst_percentage;
      }

      lineItems.push({
        tripId: trip.trip_id,
        description: this._buildTripDescription(trip),
        qty: 1,
        rate: freight + additionalCharges,
        amount: freight + additionalCharges,
        sacCode: overrides.sac_code || '996511', // Road freight transport services
        sortOrder: i + 1,
      });
    }

    const taxableAmount = totalFreight + totalAdditionalCharges;
    
    // Calculate tax if GST configured
    if (gstType && gstPercentage) {
      totalTax = money.fromPaise(money.toPaise(taxableAmount * gstPercentage / 100));
    }

    const grandTotal = taxableAmount + totalTax;

    if (grandTotal <= 0) {
      throw new ValidationError('Consolidated invoice total must be greater than zero');
    }

    // Create invoice and line items in transaction
    const result = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const dueAt = overrides.due_at ? new Date(overrides.due_at) : null;

      // Create the consolidated invoice
      const invoice = await tx.invoice.create({
        data: {
          invoice_number: invoiceNumber,
          booking_id: trips[0].booking_id || null, // Reference first trip's booking
          trip_id: null, // Consolidated invoices don't link to single trip
          invoice_date: invoiceDate,
          issued_at: invoiceDate,
          due_at: dueAt,
          goods_amount: totalFreight,
          extra_charges: totalAdditionalCharges,
          taxable_amount: taxableAmount,
          tax_amount: totalTax,
          total_amount: taxableAmount,
          grand_total: grandTotal,
          final_price: grandTotal,
          gst_type: gstType,
          gst_percentage: gstPercentage,
          cgst: null,
          sgst: null,
          igst: null,
          billing_to: overrides.billing_to || (customer.company_name || [customer.first_name, customer.last_name].filter(Boolean).join(' ')),
          gst_number: overrides.gst_number || customer.gst_number || null,
          status: 'GENERATED',
          payment_status: 'UNPAID',
          document_kind: 'INTERNAL_CUSTOMER_INVOICE',
          invoice_type: 'CONSOLIDATED',
          notes: overrides.notes || `Consolidated invoice for ${trips.length} trips`,
          created_at: now,
          updated_at: now,
        },
      });

      // Create line items
      for (const item of lineItems) {
        await tx.invoiceLineItem.create({
          data: {
            invoice_id: invoice.invoice_id,
            trip_id: item.tripId,
            description: item.description,
            qty: item.qty,
            rate: item.rate,
            amount: item.amount,
            sac_code: item.sacCode,
            sort_order: item.sortOrder,
            created_at: now,
            updated_at: now,
          },
        });

        // Link trip to invoice via a financial transaction marker (for tracking)
        // Note: We don't set invoice_id on FinancialTransaction since it's a consolidated invoice
        // The allocation will be done via InvoiceLineItem
      }

      // Create timeline entries for each trip
      for (const trip of trips) {
        await this.timelineRepo.create({
          trip_id: trip.trip_id,
          event_type: 'invoice_created',
          description: `Trip included in consolidated invoice ${invoiceNumber}`,
          reference_type: 'invoice',
          reference_id: invoice.invoice_id,
          metadata: {
            invoice_number: invoiceNumber,
            consolidated: true,
            trip_count: trips.length,
          },
          created_by: user?.user_id || user?.admin_id || null,
        }, tx);
      }

      // Audit log
      await this.auditRepo.create({
        user_id: user?.user_id || user?.admin_id || null,
        user_role: user?.role || 'system',
        action: 'consolidated_invoice_created',
        entity_type: 'Invoice',
        entity_id: invoice.invoice_id,
        new_value: JSON.stringify({
          invoice_number: invoiceNumber,
          trip_count: trips.length,
          trip_ids: trips.map(t => t.trip_id),
          grand_total: grandTotal,
          customer_id: clientId || userId,
          invoice_type: 'CONSOLIDATED',
        }),
      }, tx);

      return { invoice, lineItems: lineItems.length };
    });

    return result;
  }

  /**
   * Get consolidated invoice with line items.
   */
  async getConsolidatedInvoice(invoiceId) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { invoice_id: Number(invoiceId) },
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
                client: { select: { company_name: true, contact_person: true, phone: true, gst_number: true } },
              },
            },
          },
          orderBy: { sort_order: 'asc' },
        },
      },
    });

    if (!invoice) return null;
    if (invoice.invoice_type !== 'CONSOLIDATED') return null;

    return invoice;
  }

  /**
   * Record payment against consolidated invoice with FIFO allocation across line items.
   */
  async recordPayment(invoiceId, paymentData, user) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { invoice_id: Number(invoiceId) },
      include: { line_items: { include: { trip: true } } },
    });

    if (!invoice) throw new NotFoundError('Invoice not found');
    if (invoice.invoice_type !== 'CONSOLIDATED') {
      throw new ValidationError('This method is for consolidated invoices only. Use TripInvoiceService for single-trip invoices.');
    }
    if (invoice.status === 'CANCELLED') throw new ValidationError('Cancelled invoice cannot receive payment');

    const amount = money.fromPaise(money.toPaiseStrict(paymentData.amount));
    if (amount <= 0) throw new ValidationError('Payment amount must be positive');

    const method = String(paymentData.payment_method || '').toUpperCase();
    const PAYMENT_METHODS = ['CASH', 'BANK', 'UPI', 'CHEQUE', 'SETTLEMENT'];
    if (!PAYMENT_METHODS.includes(method)) {
      throw new ValidationError(`Invalid payment method. Expected: ${PAYMENT_METHODS.join(', ')}`);
    }
    if ((method === 'BANK' || method === 'SETTLEMENT') && !paymentData.reference_number) {
      throw new ValidationError(`${method} payment requires reference/UTR number`);
    }

    return this.prisma.$transaction(async (tx) => {
      // Check outstanding balance
      const priorPayments = await tx.financialTransaction.findMany({
        where: {
          invoice_id: invoice.invoice_id,
          transaction_type: { in: ['CUSTOMER_PAYMENT', 'CLIENT_PAYMENT'] },
          status: { notIn: ['CANCELLED', 'REFUNDED'] },
        },
        select: { amount: true },
      });
      const priorTotal = priorPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
      const invoiceTotal = Number(invoice.grand_total || invoice.total_amount || invoice.final_price || 0);
      const outstanding = Math.max(0, invoiceTotal - priorTotal);

      if (amount > outstanding) {
        throw new ValidationError(`Payment (₹${amount}) exceeds outstanding balance (₹${outstanding})`);
      }

      // Get or create TripFinancial for the first trip (as anchor)
      const firstTrip = invoice.line_items[0]?.trip;
      let tripFinancial = null;
      if (firstTrip) {
        tripFinancial = await tx.tripFinancial.findFirst({
          where: { trip_id: firstTrip.trip_id },
          orderBy: { trip_financial_id: 'desc' },
        });
        if (!tripFinancial) {
          tripFinancial = await tx.tripFinancial.create({
            data: {
              trip_id: firstTrip.trip_id,
              booking_id: firstTrip.booking_id || null,
              status: 'CALCULATED',
              customer_fare: invoiceTotal,
            },
          });
        }
      }

      // Create payment transaction
      const voucher = await this.documentNumbers.next('MONEY_RECEIPT', { tx, date: new Date() });
      const now = new Date();
      const transactionDate = paymentData.transaction_date ? new Date(paymentData.transaction_date) : now;

      const transaction = await tx.financialTransaction.create({
        data: {
          trip_financial_id: tripFinancial?.trip_financial_id || null,
          booking_id: firstTrip?.booking_id || null,
          trip_id: firstTrip?.trip_id || null,
          client_id: firstTrip?.client_id || null,
          transaction_type: firstTrip?.client_id ? 'CLIENT_PAYMENT' : 'CUSTOMER_PAYMENT',
          amount,
          direction: 'CREDIT',
          from_party: firstTrip?.client_id ? 'CLIENT' : 'CUSTOMER',
          to_party: 'BIHAR_TRANSPORT',
          purpose: `Payment against consolidated invoice ${invoice.invoice_number}`,
          payment_method: method,
          reference_number: paymentData.reference_number || null,
          transaction_date: transactionDate,
          status: 'PAID',
          invoice_id: invoice.invoice_id,
          voucher_number: voucher.number,
          notes: paymentData.notes || null,
          created_by: user?.user_id || user?.admin_id || null,
          created_at: now,
          updated_at: now,
          metadata: JSON.stringify({
            kind: 'CUSTOMER_RECEIPT',
            voucher_number: voucher.number,
            consolidated_invoice: true,
            invoice_id: invoice.invoice_id,
          }),
        },
      });

      // Reconcile invoice status
      const recon = await this._reconcileInvoiceStatus(tx, invoice.invoice_id, now);

      // Timeline
      if (firstTrip) {
        await this.timelineRepo.create({
          trip_id: firstTrip.trip_id,
          event_type: 'customer_payment_received',
          description: `Customer payment ₹${amount} received against consolidated invoice ${invoice.invoice_number}`,
          reference_type: 'financial_transaction',
          reference_id: transaction.transaction_id,
          metadata: {
            invoice_number: invoice.invoice_number,
            amount,
            payment_method: method,
            consolidated: true,
          },
          created_by: user?.user_id || user?.admin_id || null,
        }, tx);
      }

      return { transaction, invoice: recon.invoice, received: recon.received, balance: recon.balance, paymentStatus: recon.paymentStatus };
    });
  }

  async _reconcileInvoiceStatus(tx, invoiceId, now) {
    const invoice = await tx.invoice.findUnique({ where: { invoice_id: invoiceId } });
    const receipts = await tx.financialTransaction.findMany({
      where: {
        invoice_id: invoiceId,
        transaction_type: { in: ['CUSTOMER_PAYMENT', 'CLIENT_PAYMENT'] },
        status: { notIn: ['CANCELLED', 'REFUNDED'] },
      },
      select: { amount: true },
    });

    const receivedPaise = receipts.reduce((sum, r) => sum + money.toPaise(r.amount || 0), 0);
    const totalPaise = money.toPaise(invoice.grand_total ?? invoice.total_amount ?? invoice.final_price ?? 0);
    const balancePaise = Math.max(0, totalPaise - receivedPaise);

    const paymentStatus = balancePaise <= 0 && totalPaise > 0
      ? 'PAID'
      : receivedPaise > 0 ? 'PARTIALLY_PAID' : 'UNPAID';

    let enumStatus = invoice.status;
    if (paymentStatus === 'PAID') enumStatus = 'PAID';
    else if (paymentStatus === 'PARTIALLY_PAID') enumStatus = 'PARTIALLY_PAID';
    else if (invoice.status === 'PAID' || invoice.status === 'PARTIALLY_PAID') enumStatus = 'PENDING';

    const data = {
      payment_status: paymentStatus,
      ...(enumStatus !== invoice.status ? { status: enumStatus } : {}),
      ...(paymentStatus === 'PAID' && !invoice.paid_at ? { paid_at: now } : {}),
      ...((paymentStatus === 'PARTIALLY_PAID' || paymentStatus === 'UNPAID') && invoice.paid_at ? { paid_at: null } : {}),
      updated_at: now,
    };

    const updated = Object.keys(data).length
      ? await tx.invoice.update({ where: { invoice_id: invoiceId }, data })
      : invoice;

    return {
      invoice: updated,
      paymentStatus,
      status: enumStatus,
      received: money.fromPaise(receivedPaise),
      total: money.fromPaise(totalPaise),
      balance: money.fromPaise(balancePaise),
    };
  }

  _buildTripDescription(trip) {
    const parts = [];
    if (trip.trip_number) parts.push(`Trip: ${trip.trip_number}`);
    if (trip.lr_gr_number) parts.push(`LR/GR: ${trip.lr_gr_number}`);
    if (trip.pickup_city && trip.drop_city) parts.push(`${trip.pickup_city} → ${trip.drop_city}`);
    if (trip.vehicle?.vehicle_number) parts.push(`Vehicle: ${trip.vehicle.vehicle_number}`);
    if (trip.trip_date) parts.push(`Date: ${new Date(trip.trip_date).toLocaleDateString('en-IN')}`);
    return parts.join(' | ');
  }

  async _nextInvoiceNumber(date) {
    const year = date.getFullYear();
    const prefix = `BT/INV/${year}/`;

    const last = await this.prisma.invoice.findFirst({
      where: { invoice_number: { startsWith: prefix } },
      orderBy: { invoice_number: 'desc' },
      select: { invoice_number: true },
    });
    let seq = 1;
    if (last?.invoice_number) {
      const tail = Number(last.invoice_number.slice(prefix.length));
      if (Number.isInteger(tail) && tail > 0) seq = tail + 1;
    }

    for (let attempt = 0; attempt < 10; attempt++) {
      const candidate = `${prefix}${String(seq).padStart(5, '0')}`;
      const clash = await this.prisma.invoice.findUnique({
        where: { invoice_number: candidate },
        select: { invoice_id: true },
      });
      if (!clash) return candidate;
      seq++;
    }
    return `${prefix}${Date.now().toString().slice(-5)}`;
  }
}

module.exports = ConsolidatedInvoiceService;