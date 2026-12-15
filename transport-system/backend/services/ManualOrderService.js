/**
 * ManualOrderService
 * ---------------------------------------------------------------------------
 * Transactional creator for admin "Create order" submissions.
 *
 * One transaction creates everything a manual order needs to be immediately
 * usable from both operational screens:
 *
 *   1. Client        — resolved by client id or deduped by normalized mobile.
 *   2. Booking       — the order shown by GET /api/admin/bookings.
 *   3. Trip          — the operational row shown by GET /api/vehicle-hire/trips
 *                      (TripStatus.PENDING, vehicle_id/driver_id NULL).
 *   4. TripFinancial — the customer-fare agreement.
 *   5. Delivery      — the tracking skeleton.
 *   6. Advance       — optional customer receipt + balanced double-entry
 *                      journal (via JournalService). ₹0 advances are skipped.
 *   7. Timeline/audit — booking + trip events and an AuditLogService entry.
 *
 * MONEY
 *   Every freight, GST, charge, advance and balance calculation goes through
 *   services/finance/money.js (integer paise). Frontend-supplied totals are
 *   never trusted.
 *
 * STATUS CONTRACT (verified against the actual queries)
 *   Bookings      GET /api/admin/bookings          active list: archived_at = null
 *                                                  status 'confirmed' is a live filter
 *   Vehicle Hire  GET /api/vehicle-hire/trips      queue: TripStatus 'PENDING' with
 *                                                  vehicle_id NULL
 *   There is no `pending_vehicle` TripStatus in the database enum; the canonical
 *   "waiting for vehicle" representation is PENDING + vehicle_id NULL.
 */

const { prisma } = require('../config/prisma');
const { ValidationError, NotFoundError } = require('../utils/AppError');
const { logger } = require('../utils/logger');
const BookingTimelineRepository = require('../repositories/BookingTimelineRepository');
const TripTimelineRepository = require('../repositories/TripTimelineRepository');
const TripFinancialRepository = require('../repositories/TripFinancialRepository');
const { buildSerialReferenceCode } = require('./ReferenceCodeService');
const { buildTripNumber } = require('./TripNumberService');
const JournalService = require('./JournalService');
const DocumentNumberService = require('./DocumentNumberService');
const AuditLogService = require('./AuditLogService');
const AutoBillingWhatsAppService = require('./AutoBillingWhatsAppService');
const money = require('./finance/money');
const { randomUUID } = require('crypto');

const IDEMPOTENCY_WINDOW_MINUTES = 30;
const MOBILE_PATTERN = /^[6-9]\d{9}$/;
const PAYMENT_METHODS = Object.freeze(['CASH', 'BANK', 'UPI', 'CHEQUE']);
const TRIP_RATE_BASIS = Object.freeze({
  FIXED: 'FIXED',
  PER_TON: 'PER_TON',
});

function normalizeMobile(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

function normalizePaymentMethod(value) {
  const raw = String(value || 'CASH').trim().toUpperCase().replace(/\s+/g, '_');
  if (raw === 'BANK_TRANSFER' || raw === 'ONLINE') return 'BANK';
  return PAYMENT_METHODS.includes(raw) ? raw : 'CASH';
}

function parseOptionalDate(value, fieldName) {
  if (value == null || value === '') return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new ValidationError(`${fieldName} is not a valid date`);
  }
  return date;
}

function optionalText(value) {
  const text = value == null ? '' : String(value).trim();
  return text === '' ? null : text;
}

/**
 * Empty form inputs arrive as ''. For optional money fields that means ₹0,
 * not "missing money"; strict parsing would otherwise throw.
 */
function optionalMoneyPaise(value) {
  if (value == null || value === '') return 0;
  return money.toPaiseStrict(value, { allowNegative: false });
}

class ManualOrderService {
  constructor(deps = {}) {
    this.bookingTimelineRepo = deps.bookingTimelineRepo || new BookingTimelineRepository();
    this.tripTimelineRepo = deps.tripTimelineRepo || new TripTimelineRepository();
    this.tripFinancialRepo = deps.tripFinancialRepo || new TripFinancialRepository();
    this.journalService = deps.journalService || new JournalService();
    this.documentNumbers = deps.documentNumbers || new DocumentNumberService();
    this.auditLogService = deps.auditLogService || new AuditLogService();
    this.autoBilling = deps.autoBilling || new AutoBillingWhatsAppService({ prisma });
  }

  /**
   * Create one manual order transactionally.
   *
   * @param {Object} input
   * @param {Object} actor { adminId, adminName, ipAddress, userAgent }
   * @returns {Promise<Object>}
   */
  async createManualOrder(input, actor) {
    this._validateInput(input);

    const adminId = actor?.adminId ?? null;
    const adminName = actor?.adminName || 'Administrator';
    const ipAddress = actor?.ipAddress || null;
    const userAgent = actor?.userAgent || null;

    const orderDate = parseOptionalDate(input.orderInfo?.orderDate, 'Order date') || new Date();
    const commercialTerms = this._buildCommercialTerms(input);
    const paymentMethod = normalizePaymentMethod(
      input.commercial?.paymentMode || input.commercial?.payment_method || input.paymentMode
    );

    const idempotencyKey = input.idempotency_key || null;
    if (idempotencyKey) {
      if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 32 || idempotencyKey.length > 128) {
        throw new ValidationError('Invalid idempotency key format');
      }
      if (!/^[a-zA-Z0-9_-]+$/.test(idempotencyKey)) {
        throw new ValidationError('Idempotency key contains invalid characters');
      }
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        // Idempotent replay: return the existing order instead of a duplicate.
        if (idempotencyKey) {
          const existingBooking = await tx.booking.findUnique({
            where: { idempotency_key: idempotencyKey },
            select: {
              booking_id: true,
              booking_number: true,
              booking_reference: true,
              status: true,
              quote_status: true,
              confirmation_source: true,
              created_at: true,
              final_price: true,
              grand_total: true,
            },
          });

          if (existingBooking) {
            const existingTrip = await tx.trip.findFirst({
              where: { booking_id: existingBooking.booking_id },
              orderBy: { trip_id: 'asc' },
            });
            let existingClient = null;
            if (existingTrip && existingTrip.client_id) {
              existingClient = await tx.client.findUnique({
                where: { client_id: existingTrip.client_id, deleted_at: null },
              });
            }
            logger.info(
              { idempotencyKey, existingBookingId: existingBooking.booking_id },
              'manual_order.idempotent_replay'
            );
            return {
              idempotentReplay: true,
              booking: existingBooking,
              trip: existingTrip,
              client: existingClient,
              advance: null,
            };
          }
        }

        // Manual bookings may be owned by an optional reserved customer user.
        // Development/production installs without that user still get a valid
        // order: bookings.user_id is nullable in the deployed schema.
        const customerUserId = await this._resolveSystemUserId(tx);

        // 1. Resolve or create the client (dedupe by normalized mobile).
        const client = await this._resolveOrCreateClient(input.customer, tx);

        // 2. Booking — appears in the Admin Bookings active list.
        const bookingNumberPlaceholder = `TEMP-${randomUUID()}`;
        const booking = await tx.booking.create({
          data: {
            user_id: customerUserId,
            client_id: client.client_id,
            pickup_location: input.pickup.location.trim(),
            pickup_address: optionalText(input.pickup.address),
            pickup_city: input.pickup.city.trim(),
            pickup_state: optionalText(input.pickup.state) || 'Bihar',
            pickup_pincode: optionalText(input.pickup.pincode),
            pickup_date: orderDate.toISOString().split('T')[0],
            pickup_time: optionalText(input.orderInfo?.orderTime) || '09:00',
            drop_location: input.drop.location.trim(),
            drop_address: optionalText(input.drop.address),
            drop_city: input.drop.city.trim(),
            drop_state: optionalText(input.drop.state) || 'Bihar',
            drop_pincode: optionalText(input.drop.pincode),
            goods_description: input.goods.description.trim(),
            goods_type: optionalText(input.goods.category) || 'General',
            goods_weight_kg: input.goods.weight != null ? Number(input.goods.weight) : null,
            goods_volume: null,
            number_of_items: input.goods.quantity != null ? Number(input.goods.quantity) : 1,
            fragile: false,
            vehicle_type_required: input.vehicle.type.trim(),
            estimated_distance_km: input.distance_km != null ? Number(input.distance_km) : null,
            estimated_price: commercialTerms.freightAmount,
            final_price: commercialTerms.totalBillingAmount,
            status: 'confirmed',
            confirmed_at: orderDate,
            quote_status: 'ACCEPTED',
            confirmation_source: 'MANUAL',
            special_instructions: this._buildSpecialInstructions(input),
            quantity_unit: optionalText(input.goods.quantityUnit),
            weight_unit: optionalText(input.goods.weightUnit),
            idempotency_key: idempotencyKey,
            booking_number: bookingNumberPlaceholder,
          },
        });

        const bookingNumber = buildSerialReferenceCode(booking.booking_id);
        const updatedBooking = await tx.booking.update({
          where: { booking_id: booking.booking_id },
          // Single-ID: standalone manual orders adopt BTB-{booking_id}
          // (no originating enquiry exists).
          data: { booking_number: bookingNumber, booking_reference: bookingNumber, reference_code: bookingNumber },
        });

        // 3. Trip — appears immediately in the Vehicle Hiring queue.
        //    PENDING + vehicle_id NULL is the canonical "waiting for vehicle".
        const trip = await tx.trip.create({
          data: {
            trip_number: `TEMP-${randomUUID()}`,
            booking_id: booking.booking_id,
            source_type: 'MANUAL',
            user_id: customerUserId,
            client_id: client.client_id,
            transport_owner_id: null,
            vehicle_id: null,
            driver_id: null,
            pickup_location: input.pickup.location.trim(),
            pickup_city: input.pickup.city.trim(),
            drop_location: input.drop.location.trim(),
            drop_city: input.drop.city.trim(),
            distance_km: input.distance_km != null ? Number(input.distance_km) : null,
            trip_date: parseOptionalDate(input.vehicle.tripDate, 'Trip date'),
            expected_delivery_date: parseOptionalDate(
              input.vehicle.expectedDeliveryDate,
              'Expected delivery date'
            ),
            freight_amount: commercialTerms.totalBillingAmount,
            value_of_goods: input.goods.value != null ? Number(input.goods.value) : null,
            notes: this._buildTripNotes(input, commercialTerms),
            pod_required: input.operational.podRequired === true,
            documents_required: this._buildDocumentsRequired(input),
            status: 'PENDING',
            rate_basis: TRIP_RATE_BASIS[String(input.commercial.rateBasis || '').toUpperCase()] || null,
            current_latitude: this._coordinate(input.pickup.lat, 'pickup latitude', 90),
            current_longitude: this._coordinate(input.pickup.lng, 'pickup longitude', 180),
            location_source: 'MANUAL_ORDER',
            commercial_terms: this._buildTripCommercialJson(input, commercialTerms, paymentMethod),
          },
        });

        const tripNumber = buildTripNumber(trip.trip_id, trip.created_at);
        const updatedTrip = await tx.trip.update({
          where: { trip_id: trip.trip_id },
          data: { trip_number: tripNumber },
        });

        // 4. TripFinancial — customer fare agreement. `total_advance` is the
        //    driver/owner advance bucket, so customer advances MUST NOT be
        //    written here; they live in financial_transactions + the journal.
        const tripFinancial = await this.tripFinancialRepo.create({
          booking_id: updatedBooking.booking_id,
          trip_id: updatedTrip.trip_id,
          status: 'DRAFT',
          customer_fare: commercialTerms.totalBillingAmount,
          commission_rate: 0,
          commission_amount: 0,
          bt_margin: 0,
          total_advance: 0,
          notes: JSON.stringify(commercialTerms),
          calculated_at: new Date(),
          calculated_by: adminId,
        }, tx);

        // 5. Delivery tracking skeleton.
        await tx.delivery.create({
          data: {
            booking_id: booking.booking_id,
            current_status: 'booking_confirmed',
            status_description: 'Manual order created - awaiting vehicle assignment',
            estimated_delivery_time: parseOptionalDate(
              input.vehicle.expectedDeliveryDate,
              'Expected delivery date'
            ),
          },
        });

        // 6. Optional customer advance — never write a ₹0 payment row.
        let advanceRecord = null;
        if (money.toPaise(commercialTerms.advanceAmount) > 0) {
          advanceRecord = await this._recordAdvance({
            tx,
            booking: updatedBooking,
            trip: updatedTrip,
            client,
            tripFinancial,
            commercialTerms,
            paymentMethod,
            orderDate,
            adminId,
            adminName,
            idempotencyKey,
          });
        }

        // 7. Timeline + audit.
        await this._recordCreationEvents(
          input,
          updatedBooking,
          updatedTrip,
          client,
          commercialTerms,
          adminId,
          adminName,
          ipAddress,
          userAgent,
          tx
        );

        return {
          idempotentReplay: false,
          booking: updatedBooking,
          trip: updatedTrip,
          client,
          tripFinancial,
          advance: advanceRecord,
          commercialTerms,
        };
      }, { maxWait: 15000, timeout: 30000 });

      // Trigger instant Bill of Supply + WhatsApp (non-blocking, fire-and-forget)
      // Runs after transaction commits
      setImmediate(() => {
        this.autoBilling.triggerInstantBillAndWhatsApp({
          bookingId: result.booking.booking_id,
          triggerSource: 'MANUAL_ORDER',
          admin: { adminId: adminId, adminName: adminName },
        }).catch(err => {
          logger.error({ err: err.message, bookingId: result.booking.booking_id }, 'auto_billing.manual_order_failed');
        });
      });

      return this._buildSuccessResponse(result);
    } catch (err) {
      // Race on the idempotency unique index: return the winner.
      if (err?.code === 'P2002' && err?.meta?.target?.includes('idempotency_key') && idempotencyKey) {
        logger.warn({ idempotencyKey }, 'manual_order.idempotent_replay_race');
        const existingBooking = await prisma.booking.findUnique({
          where: { idempotency_key: idempotencyKey },
          select: {
            booking_id: true,
            booking_number: true,
            booking_reference: true,
            status: true,
            quote_status: true,
            confirmation_source: true,
            created_at: true,
            final_price: true,
            grand_total: true,
          },
        });
        if (existingBooking) {
          const existingTrip = await prisma.trip.findFirst({
            where: { booking_id: existingBooking.booking_id },
            orderBy: { trip_id: 'asc' },
          });
          return {
            success: true,
            message: 'Manual order already exists (duplicate submission). Returned the existing order.',
            data: {
              booking: {
                booking_id: existingBooking.booking_id,
                booking_number: existingBooking.booking_number,
                booking_reference: existingBooking.booking_reference,
                status: existingBooking.status,
                quote_status: existingBooking.quote_status,
                confirmation_source: existingBooking.confirmation_source,
                created_at: existingBooking.created_at,
                total_amount: existingBooking.grand_total ?? existingBooking.final_price,
              },
              trip: existingTrip
                ? {
                    trip_id: existingTrip.trip_id,
                    trip_number: existingTrip.trip_number,
                    status: existingTrip.status,
                    vehicle_id: existingTrip.vehicle_id,
                    driver_id: existingTrip.driver_id,
                    created_at: existingTrip.created_at,
                  }
                : null,
              client: null,
              advance: null,
              source_type: 'MANUAL',
              idempotent: true,
              links: {
                bookings: `/admin/bookings/${encodeURIComponent(existingBooking.booking_number || existingBooking.booking_id)}`,
                vehicle_hiring: '/admin/vehicle-hire',
              },
            },
          };
        }
      }
      throw err;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Validation                                                         */
  /* ------------------------------------------------------------------ */

  _validateInput(input) {
    if (!input) throw new ValidationError('Request body is required');
    const issues = [];
    const add = (field, message) => issues.push({ field, message });

    if (!input.customer) {
      add('customer', 'Customer information is required');
    } else {
      const clientId = Number(input.customer.clientId);
      const hasExistingClient = Number.isInteger(clientId) && clientId > 0;
      if (!hasExistingClient) {
        const newClient = input.customer.newClient || {};
        if (!newClient.companyName?.trim()) add('partyName', 'Party name is required');
        const mobile = normalizeMobile(newClient.phone);
        if (!mobile) {
          add('mobile', '10-digit mobile number is required');
        } else if (!MOBILE_PATTERN.test(mobile)) {
          add('mobile', 'Mobile must be a valid 10-digit Indian number starting with 6-9');
        }
      }
    }

    if (!input.pickup?.location?.trim()) add('pickupLocation', 'Pickup location is required');
    if (!input.pickup?.city?.trim()) add('pickupCity', 'Pickup city is required');
    if (!input.drop?.location?.trim()) add('dropLocation', 'Drop location is required');
    if (!input.drop?.city?.trim()) add('dropCity', 'Drop city is required');
    if (!input.goods?.description?.trim()) add('goodsDescription', 'Goods description is required');
    if (!input.vehicle?.type?.trim()) add('vehicleType', 'Vehicle type is required');
    if (!input.vehicle?.tripDate) add('tripDate', 'Trip date is required');

    const orderDate = input.orderInfo?.orderDate;
    if (orderDate) {
      try {
        parseOptionalDate(orderDate, 'Order date');
      } catch (err) {
        add('orderDate', err.message);
      }
    }
    if (input.vehicle?.tripDate) {
      try {
        parseOptionalDate(input.vehicle.tripDate, 'Trip date');
      } catch (err) {
        add('tripDate', err.message);
      }
    }
    if (input.vehicle?.expectedDeliveryDate) {
      try {
        parseOptionalDate(input.vehicle.expectedDeliveryDate, 'Expected delivery date');
      } catch (err) {
        add('expectedDeliveryDate', err.message);
      }
    }

    if (input.distance_km != null && (!Number.isFinite(Number(input.distance_km)) || Number(input.distance_km) < 0)) {
      add('distanceKm', 'Distance must be a valid non-negative number');
    }
    if (input.goods?.quantity != null && (!Number.isFinite(Number(input.goods.quantity)) || Number(input.goods.quantity) < 0)) {
      add('goodsQuantity', 'Quantity must be a valid non-negative number');
    }
    if (input.goods?.weight != null && (!Number.isFinite(Number(input.goods.weight)) || Number(input.goods.weight) < 0)) {
      add('goodsWeight', 'Weight must be a valid non-negative number');
    }

    if (!input.commercial) {
      add('freightAmount', 'Freight amount is required');
    } else {
      try {
        const freightPaise = money.toPaiseStrict(input.commercial.freightAmount, { allowNegative: false });
        if (freightPaise <= 0) add('freightAmount', 'Freight amount must be greater than 0');
      } catch {
        add('freightAmount', 'Freight amount must be a valid non-negative number');
      }
      if (input.commercial.advanceAmount != null && input.commercial.advanceAmount !== '') {
        try {
          money.toPaiseStrict(input.commercial.advanceAmount, { allowNegative: false });
        } catch {
          add('advanceAmount', 'Advance must be a valid non-negative amount');
        }
      }
      if (input.commercial.gstPercentage != null && input.commercial.gstPercentage !== '') {
        const gst = Number(input.commercial.gstPercentage);
        if (!Number.isFinite(gst) || gst < 0 || gst > 100) {
          add('gstPercentage', 'GST percentage must be between 0 and 100');
        }
      }
    }

    if (!input.operational) {
      add('operational', 'Operational requirements are required');
    } else if (input.operational.podRequired === undefined || input.operational.podRequired === null) {
      add('podRequired', 'POD requirement must be specified');
    }

    if (issues.length > 0) {
      throw new ValidationError({
        message: issues.map((issue) => issue.message).join('; '),
        details: issues,
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /* Client resolution                                                  */
  /* ------------------------------------------------------------------ */

  async _resolveOrCreateClient(customerInput, tx) {
    const clientId = Number(customerInput.clientId);
    if (Number.isInteger(clientId) && clientId > 0) {
      const existing = await tx.client.findUnique({
        where: { client_id: clientId, deleted_at: null },
      });
      if (!existing) throw new NotFoundError('Selected client not found');
      return existing;
    }

    const newClient = customerInput.newClient || {};
    const phone = normalizeMobile(newClient.phone);
    if (!MOBILE_PATTERN.test(phone)) {
      throw new ValidationError('Mobile must be a valid 10-digit Indian number starting with 6-9');
    }

    const existingByPhone = await tx.client.findFirst({
      where: { phone, deleted_at: null },
    });

    if (existingByPhone) {
      // Fill only genuinely missing details. Never overwrite an existing
      // contact, city or GSTIN with an empty form value.
      const updates = {};
      const fill = (key, value) => {
        const next = optionalText(value);
        const current = optionalText(existingByPhone[key]);
        if (!current && next) updates[key] = next;
      };
      fill('company_name', newClient.companyName);
      fill('contact_person', newClient.contactPerson);
      fill('email', newClient.email);
      fill('address', newClient.address);
      fill('city', newClient.city);
      fill('gst_number', newClient.gstNumber || newClient.gstin);
      fill('pan_number', newClient.panNumber);
      if (!optionalText(existingByPhone.state) && optionalText(newClient.state)) {
        updates.state = optionalText(newClient.state);
      }
      // A client created through the portal and then booked manually becomes
      // omnichannel rather than being duplicated.
      const { normalizeSource, mergeSources } = require('../repositories/ClientRepository');
      const mergedSource = mergeSources(existingByPhone.source, 'OFFLINE_MANUAL');
      if (mergedSource !== normalizeSource(existingByPhone.source)) updates.source = mergedSource;
      if (Object.keys(updates).length === 0) return existingByPhone;
      updates.updated_at = new Date();
      return tx.client.update({
        where: { client_id: existingByPhone.client_id },
        data: updates,
      });
    }

    return tx.client.create({
      data: {
        company_name: newClient.companyName.trim(),
        contact_person: optionalText(newClient.contactPerson),
        phone,
        email: optionalText(newClient.email),
        address: optionalText(newClient.address),
        city: optionalText(newClient.city),
        state: optionalText(newClient.state) || 'Bihar',
        gst_number: optionalText(newClient.gstNumber || newClient.gstin),
        pan_number: optionalText(newClient.panNumber),
        source: 'OFFLINE_MANUAL',
        payment_terms: 'TO_PAY_POD',
        credit_limit: 0,
        status: 'active',
        is_active: true,
      },
    });
  }

  /* ------------------------------------------------------------------ */
  /* Optional system user                                               */
  /* ------------------------------------------------------------------ */

  async _resolveSystemUserId(tx) {
    const configured = process.env.MANUAL_ORDER_SYSTEM_USER_ID;
    if (!configured || !/^\d+$/.test(String(configured).trim())) return null;
    const systemUserId = Number(configured);
    if (!Number.isInteger(systemUserId) || systemUserId <= 0) return null;
    const user = await tx.user.findUnique({
      where: { user_id: systemUserId },
      select: { user_id: true },
    });
    if (!user) {
      logger.warn(
        { systemUserId },
        'manual_order.system_user_missing_using_null_owner'
      );
      return null;
    }
    return systemUserId;
  }

  /* ------------------------------------------------------------------ */
  /* Money                                                              */
  /* ------------------------------------------------------------------ */

  _buildCommercialTerms(input) {
    const commercial = input.commercial || {};
    const freightPaise = money.toPaiseStrict(commercial.freightAmount, { allowNegative: false });
    if (freightPaise <= 0) {
      throw new ValidationError('Freight amount must be greater than 0');
    }
    const freightAmount = money.fromPaise(freightPaise);

    const gstType = String(commercial.gstType || 'EXEMPT').toUpperCase();
    const gstPercentageRaw = commercial.gstPercentage ?? commercial.gstRate ?? 0;
    const gstPercentage = Number(gstPercentageRaw);
    if (!Number.isFinite(gstPercentage) || gstPercentage < 0 || gstPercentage > 100) {
      throw new ValidationError('GST percentage must be between 0 and 100');
    }
    const gstAmount = gstType === 'EXEMPT' ? 0 : money.percent(freightAmount, gstPercentage);

    const additionalCharges = Array.isArray(commercial.additionalCharges)
      ? commercial.additionalCharges.map((charge) => {
          const item = charge || {};
          const rate = money.fromPaise(optionalMoneyPaise(item.rate));
          const quantity = Number(item.quantity ?? 0);
          if (!Number.isFinite(quantity) || quantity < 0) {
            throw new ValidationError('Additional charge quantity must be a valid non-negative number');
          }
          return {
            name: item.name || 'Additional charge',
            rate,
            quantity,
            total: money.mul(rate, quantity),
          };
        })
      : [];
    const additionalChargesTotal = additionalCharges.reduce(
      (sum, charge) => money.add(sum, charge.total),
      0
    );
    const additionalChargesTax = money.fromPaise(
      optionalMoneyPaise(commercial.additionalChargesTax)
    );

    const totalBillingAmount = money.add(
      freightAmount,
      gstAmount,
      additionalChargesTotal,
      additionalChargesTax
    );

    const advanceAmount = money.fromPaise(
      optionalMoneyPaise(commercial.advanceAmount ?? commercial.advanceReceived ?? 0)
    );
    if (money.cmp(advanceAmount, totalBillingAmount) > 0) {
      throw new ValidationError('Advance received cannot exceed the total billing amount');
    }
    const balanceDue = money.sub(totalBillingAmount, advanceAmount);

    return {
      rateType: commercial.rateType || commercial.rateBasis || 'FIXED',
      rateAsPer: commercial.rateAsPer || commercial.rateBasis || 'FIXED',
      rateBasis: commercial.rateBasis || 'FIXED',
      rate: money.fromPaise(optionalMoneyPaise(commercial.rate)),
      freightAmount,
      gstType,
      gstPercentage,
      gstAmount,
      additionalCharges,
      additionalChargesTotal,
      additionalChargesTax,
      totalBillingAmount,
      advanceAmount,
      balanceDue,
      paymentTerms: optionalText(commercial.paymentTerms),
      paymentRemarks: optionalText(commercial.paymentRemarks),
    };
  }

  _recordAdvance({
    tx,
    booking,
    trip,
    client,
    tripFinancial,
    commercialTerms,
    paymentMethod,
    orderDate,
    adminId,
    adminName,
    idempotencyKey,
  }) {
    return (async () => {
      const voucher = await this.documentNumbers.next('ADVANCE_VOUCHER', { tx, date: orderDate });
      const amount = commercialTerms.advanceAmount;
      const transaction = await tx.financialTransaction.create({
        data: {
          trip_financial_id: tripFinancial.trip_financial_id,
          booking_id: booking.booking_id,
          trip_id: trip.trip_id,
          client_id: client.client_id,
          vehicle_id: null,
          driver_id: null,
          transaction_type: 'CUSTOMER_PAYMENT',
          amount,
          direction: 'CREDIT',
          from_party: 'CUSTOMER',
          to_party: 'BIHAR_TRANSPORT',
          purpose: 'Manual order advance',
          payment_method: paymentMethod,
          reference_number: null,
          transaction_date: orderDate,
          status: 'PAID',
          notes: `Advance for manual order ${booking.booking_number}`,
          created_by: adminId,
          created_at: new Date(),
          updated_at: new Date(),
          voucher_number: voucher.number,
          idempotency_key: idempotencyKey ? `${idempotencyKey}:advance` : null,
          metadata: JSON.stringify({
            kind: 'CUSTOMER_ADVANCE',
            order_number: booking.booking_number,
            trip_number: trip.trip_number,
            payment_mode: paymentMethod,
            total_amount: commercialTerms.totalBillingAmount,
            balance_due: commercialTerms.balanceDue,
          }),
        },
      });

      await this.journalService.postJournal({
        tx,
        reference: `JRN-${voucher.number}`,
        posting_date: orderDate,
        source_type: 'CUSTOMER_ADVANCE',
        source_id: transaction.transaction_id,
        created_by: adminId,
        lines: [
          {
            account_code: paymentMethod === 'CASH' ? 'CASH' : 'BANK',
            direction: 'DEBIT',
            amount,
            description: `Advance received for ${booking.booking_number}`,
          },
          {
            account_code: 'CUSTOMER_ADVANCE_PAYABLE',
            direction: 'CREDIT',
            amount,
            description: `Customer advance - ${client.company_name}`,
          },
        ],
      });

      await this.auditLogService.log({
        user_id: adminId,
        user_role: 'admin',
        action: 'CUSTOMER_ADVANCE_POSTED',
        entity_type: 'financial_transaction',
        entity_id: transaction.transaction_id,
        new_value: {
          voucher_number: voucher.number,
          amount,
          booking_number: booking.booking_number,
          payment_method: paymentMethod,
        },
        reason: `Manual order advance recorded by ${adminName}`,
      }, tx);

      return {
        transaction_id: transaction.transaction_id,
        voucher_number: voucher.number,
        amount,
        payment_method: paymentMethod,
      };
    })();
  }

  /* ------------------------------------------------------------------ */
  /* Derived field builders                                             */
  /* ------------------------------------------------------------------ */

  _firstName(client) {
    const contact = optionalText(client.contact_person) || optionalText(client.company_name);
    return contact ? contact.split(/\s+/)[0] : null;
  }

  _lastName(client) {
    const contact = optionalText(client.contact_person) || optionalText(client.company_name);
    const parts = contact ? contact.split(/\s+/) : [];
    return parts.length > 1 ? parts.slice(1).join(' ') : null;
  }

  _coordinate(value, fieldName, limit) {
    if (value == null || value === '') return null;
    const number = Number(value);
    if (!Number.isFinite(number) || Math.abs(number) > limit) {
      throw new ValidationError(`${fieldName} is invalid`);
    }
    return number;
  }

  _buildTripCommercialJson(input, commercialTerms, paymentMethod) {
    return {
      source: 'MANUAL',
      order_source: input.orderSource || null,
      trip_type: input.tripType || 'ONE_WAY',
      expected_transit: input.expectedTransit || input.schedule?.expectedTransit || null,
      vehicle_type: input.vehicle.type,
      vehicle_size: optionalText(input.vehicle.size),
      rate_basis: commercialTerms.rateBasis,
      rate: commercialTerms.rate,
      freight_amount: commercialTerms.freightAmount,
      gst_type: commercialTerms.gstType,
      gst_rate: commercialTerms.gstPercentage,
      gst_amount: commercialTerms.gstAmount,
      additional_charges: commercialTerms.additionalCharges,
      additional_charges_tax: commercialTerms.additionalChargesTax,
      total_amount: commercialTerms.totalBillingAmount,
      advance_amount: commercialTerms.advanceAmount,
      balance_due: commercialTerms.balanceDue,
      payment_mode: paymentMethod,
      pickup: {
        lat: this._coordinate(input.pickup.lat, 'pickup latitude', 90),
        lng: this._coordinate(input.pickup.lng, 'pickup longitude', 180),
      },
      drop: {
        lat: this._coordinate(input.drop.lat, 'drop latitude', 90),
        lng: this._coordinate(input.drop.lng, 'drop longitude', 180),
      },
    };
  }

  _buildSpecialInstructions(input) {
    const parts = [
      input.goods.specialInstructions,
      input.vehicle.specialRequirements,
      input.vehicle.remarks,
      input.operational.remarks,
      input.vehicle.size ? `Vehicle size: ${input.vehicle.size}` : null,
      input.expectedTransit || input.schedule?.expectedTransit
        ? `Expected transit: ${input.expectedTransit || input.schedule.expectedTransit}`
        : null,
      input.pickup.contactPerson
        ? `Pickup contact: ${input.pickup.contactPerson}${input.pickup.contactNumber ? ` (${input.pickup.contactNumber})` : ''}`
        : null,
      input.drop.contactPerson
        ? `Drop contact: ${input.drop.contactPerson}${input.drop.contactNumber ? ` (${input.drop.contactNumber})` : ''}`
        : null,
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(' | ') : null;
  }

  _buildTripNotes(input, commercialTerms) {
    const parts = [
      'Manual order created via phone/offline channel.',
      `Trip type: ${input.tripType || 'One Way'}`,
      `Vehicle size: ${input.vehicle.size || 'not specified'}`,
      `Rate basis: ${commercialTerms.rateBasis}`,
      `Distance: ${input.distance_km != null ? input.distance_km : 'not specified'} km`,
      `Expected transit: ${input.expectedTransit || input.schedule?.expectedTransit || 'not specified'}`,
      `POD required: ${input.operational.podRequired === true ? 'Yes' : 'No'}`,
      `Party invoice: ${input.operational.partyInvoiceRequired || 'to_be_confirmed'}`,
      `E-way bill: ${input.operational.ewayBillRequired || 'to_be_confirmed'}`,
      `LR/GR: ${input.operational.lrGrRequired || 'to_be_confirmed'}`,
      `Advance: ${commercialTerms.advanceAmount}`,
      `Balance due: ${commercialTerms.balanceDue}`,
    ];
    return parts.join('\n');
  }

  _buildDocumentsRequired(input) {
    return {
      podRequired: input.operational.podRequired === true,
      partyInvoiceRequired: input.operational.partyInvoiceRequired || 'to_be_confirmed',
      ewayBillRequired: input.operational.ewayBillRequired || 'to_be_confirmed',
      lrGrRequired: input.operational.lrGrRequired || 'to_be_confirmed',
      specialDocuments: input.operational.specialDocuments || null,
    };
  }

  /* ------------------------------------------------------------------ */
  /* Events / audit                                                     */
  /* ------------------------------------------------------------------ */

  async _recordCreationEvents(
    input,
    booking,
    trip,
    client,
    commercialTerms,
    adminId,
    adminName,
    ipAddress,
    userAgent,
    tx
  ) {
    const now = new Date();

    await this.bookingTimelineRepo.addEvent(
      booking.booking_id,
      'booking_created',
      JSON.stringify({
        booking_number: booking.booking_number,
        source: 'MANUAL',
        created_by: adminName,
        client: client.company_name,
      }),
      tx
    );

    await this.bookingTimelineRepo.addEvent(
      booking.booking_id,
      'booking_confirmed_by_admin',
      JSON.stringify({
        confirmed_at: now,
        admin_id: adminId,
        admin_name: adminName,
        final_price: booking.final_price,
        total_amount: commercialTerms.totalBillingAmount,
        advance_amount: commercialTerms.advanceAmount,
        balance_due: commercialTerms.balanceDue,
        source_type: 'MANUAL',
      }),
      tx
    );

    await this.tripTimelineRepo.create(
      {
        trip_id: trip.trip_id,
        event_type: 'TRIP_CREATED',
        description: `Operational trip created for manual order ${booking.booking_number}`,
        reference_type: 'trip',
        reference_id: trip.trip_id,
        metadata: {
          trip_number: trip.trip_number,
          booking_id: booking.booking_id,
          booking_number: booking.booking_number,
          source_type: 'MANUAL',
          status: trip.status,
          created_by: adminName,
        },
        created_by: adminId,
      },
      tx
    );

    await this.tripTimelineRepo.create(
      {
        trip_id: trip.trip_id,
        event_type: 'ORDER_CONFIRMED',
        description: 'Manual order confirmed',
        reference_type: 'booking',
        reference_id: booking.booking_id,
        metadata: {
          order_number: booking.booking_number,
          client: client.company_name,
          pickup: `${booking.pickup_location}, ${booking.pickup_city}`,
          drop: `${booking.drop_location}, ${booking.drop_city}`,
          goods: booking.goods_description,
          vehicle_required: booking.vehicle_type_required,
          trip_date: input?.vehicle?.tripDate || null,
          freight: commercialTerms.freightAmount,
          gst: commercialTerms.gstAmount,
          total: commercialTerms.totalBillingAmount,
          advance: commercialTerms.advanceAmount,
          balance_due: commercialTerms.balanceDue,
          created_by: adminName,
        },
        created_by: adminId,
      },
      tx
    );

    await this.auditLogService.log({
      user_id: adminId,
      user_role: 'admin',
      action: 'MANUAL_ORDER_CREATED',
      entity_type: 'booking',
      entity_id: booking.booking_id,
      previous_value: null,
      new_value: {
        booking_number: booking.booking_number,
        trip_number: trip.trip_number,
        client_id: client.client_id,
        client_name: client.company_name,
        client_phone: client.phone,
        source: 'MANUAL',
        pickup: booking.pickup_location,
        drop: booking.drop_location,
        goods: booking.goods_description,
        vehicle_type: booking.vehicle_type_required,
        freight: commercialTerms.freightAmount,
        gst: commercialTerms.gstAmount,
        total_billing: commercialTerms.totalBillingAmount,
        advance: commercialTerms.advanceAmount,
        balance_due: commercialTerms.balanceDue,
      },
      reason: `Manual order created by ${adminName} via Create Order`,
      ip_address: ipAddress,
      user_agent: userAgent,
      created_at: now,
    }, tx);
  }

  /* ------------------------------------------------------------------ */
  /* Response                                                           */
  /* ------------------------------------------------------------------ */

  _buildSuccessResponse(result) {
    const booking = result.booking;
    const trip = result.trip;
    const terms = result.commercialTerms || null;

    return {
      success: true,
      message: result.idempotentReplay
        ? 'Manual order already exists (duplicate submission). Returned the existing order.'
        : 'Manual order created successfully',
      data: {
        booking: {
          booking_id: booking.booking_id,
          booking_number: booking.booking_number,
          booking_reference: booking.booking_reference,
          status: booking.status,
          quote_status: booking.quote_status,
          confirmation_source: booking.confirmation_source,
          created_at: booking.created_at,
          freight_amount: terms?.freightAmount ?? booking.estimated_price ?? null,
          gst_amount: terms?.gstAmount ?? null,
          total_amount: terms?.totalBillingAmount ?? booking.grand_total ?? booking.final_price ?? null,
          advance_amount: terms?.advanceAmount ?? null,
          balance_due: terms?.balanceDue ?? null,
        },
        trip: trip
          ? {
              trip_id: trip.trip_id,
              trip_number: trip.trip_number,
              booking_id: trip.booking_id,
              status: trip.status,
              vehicle_id: trip.vehicle_id,
              driver_id: trip.driver_id,
              created_at: trip.created_at,
            }
          : null,
        client: result.client
          ? {
              client_id: result.client.client_id,
              client_code: result.client.client_code,
              company_name: result.client.company_name,
              contact_person: result.client.contact_person,
              phone: result.client.phone,
            }
          : null,
        advance: result.advance || null,
        source_type: 'MANUAL',
        idempotent: result.idempotentReplay,
        links: {
          bookings: `/admin/bookings/${encodeURIComponent(booking.booking_number || booking.booking_id)}`,
          vehicle_hiring: '/admin/vehicle-hire',
        },
      },
    };
  }
}

module.exports = ManualOrderService;
