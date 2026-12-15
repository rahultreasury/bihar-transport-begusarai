/**
 * UnifiedTrackingService
 * ---------------------------------------------------------------------------
 * Single source of truth for cross-lifecycle shipment tracking.
 *
 * Resolves any reference (ENQ-..., BTB-..., BT-..., BTLR-...) across:
 *   - Enquiry (pre-booking)
 *   - Booking (confirmed order)
 *   - Trip (operational dispatch)
 *   - TripDispatch (LR/GR number)
 *
 * Traverses foreign keys bidirectionally and merges:
 *   - EnquiryEvent (Enquiry timeline)
 *   - BookingTimeline (Booking timeline)
 *   - TripTimeline (Trip timeline)
 *
 * Returns lifecycle-complete payload with role-aware data masking.
 */

const { prisma } = require('../config/prisma');
const { logger } = require('../utils/logger');
const { NotFoundError, ValidationError } = require('../utils/AppError');
const { OPERATIONAL_SEQUENCE, stepIndex } = require('../utils/TripStateMachine');
const { BOOKING_STATUSES, toDeliveryStatus } = require('../utils/BookingStateMachine');
const { ENQUIRY_STATUSES, toProgressStage } = require('../utils/EnquiryStateMachine');

/** Normalize reference: trim, uppercase, remove leading # */
function normalizeReference(ref) {
  if (!ref) return '';
  return ref.trim().replace(/^#/, '').toUpperCase();
}

/** Detect reference type from pattern */
function detectReferenceType(ref) {
  const normalized = normalizeReference(ref);
  if (/^ENQ-\d{3,}$/i.test(normalized) || /^T-RES-E-\d+$/i.test(normalized)) return 'ENQUIRY';
  if (/^T-RES-B-\d+$/i.test(normalized)) return 'RESERVATION';
  if (/^BTB-\d{4}-\d{5,}$/i.test(normalized) || /^BTB-\d{8}-\d{3,}$/i.test(normalized)) return 'BOOKING';
  // Current serial id (BTB-2507). It can belong to an enquiry before
  // confirmation or to the booking created from it afterwards; the resolver
  // checks both namespaces under the exact same string.
  if (/^BTB-\d+$/i.test(normalized)) return 'BOOKING';
  // Previous short id (BTB-7K2QF), still readable for historical rows.
  if (/^BTB-[A-Z0-9]{5}$/i.test(normalized)) return 'BOOKING';
  if (/^BT-\d{4}-\d{5,}$/i.test(normalized) || /^BT-TRIP-\d{5,}$/i.test(normalized) || /^BTBT-\d{4}-\d{5,}$/i.test(normalized)) return 'TRIP';
  if (/^BTLR-\d+$/i.test(normalized)) return 'LR_GR';
  return 'UNKNOWN';
}

/** Mask phone number for public view: 98XXXXXX44 */
function maskPhone(phone) {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) return '****';
  return digits.slice(0, 2) + 'X'.repeat(digits.length - 4) + digits.slice(-2);
}

/** Mask email for public view */
function maskEmail(email) {
  if (!email) return null;
  const [local, domain] = email.split('@');
  if (!domain) return '****';
  const maskedLocal = local.length <= 2 ? '**' : local[0] + '*'.repeat(local.length - 2) + local[local.length - 1];
  return `${maskedLocal}@${domain}`;
}

/** Build unified timeline entry from different sources */
function buildTimelineEntry(source, event) {
  const base = {
    timestamp: event.created_at || event.createdAt,
    source,
    event: event.event_type || event.eventType || event.type,
    message: event.message || event.description || '',
    location: event.location || null,
    recordedBy: event.actor_name || event.actorName || event.created_by || event.createdBy || 'SYSTEM',
    attachmentUrl: event.attachment_url || event.attachmentUrl || event.file_url || event.fileUrl || null,
    metadata: event.metadata || null,
    customerVisible: event.customer_visible !== false,
  };
  return base;
}

/** Merge and sort timelines chronologically (oldest first) */
function mergeTimelines(enquiryEvents, bookingTimeline, tripTimeline) {
  const all = [
    ...(enquiryEvents || []).map(e => buildTimelineEntry('ENQUIRY', e)),
    ...(bookingTimeline || []).map(e => buildTimelineEntry('BOOKING', e)),
    ...(tripTimeline || []).map(e => buildTimelineEntry('TRIP', e)),
  ];

  // Sort by timestamp ascending (oldest first)
  return all.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
}

/** Determine lifecycle phase from current status */
function getLifecyclePhase(enquiry, booking, trip, dispatch, reservation) {
  if (trip && trip.status) {
    const tripStatus = trip.status;
    if (['DELIVERED', 'COMPLETED'].includes(tripStatus)) return 'POST_DELIVERY';
    if (['PENDING', 'ASSIGNED', 'TO_LOADING_POINT', 'AT_LOADING_POINT', 'LOADED', 'DISPATCHED', 'IN_TRANSIT'].includes(tripStatus)) return 'ACTIVE_TRANSIT';
    return 'ACTIVE_TRANSIT';
  }
  if (booking && booking.status) {
    const bookingStatus = booking.status;
    if (['confirmed', 'driver_assigned', 'pickup_started', 'pickup_completed', 'in_transit', 'out_for_delivery', 'delivered', 'completed'].includes(bookingStatus)) return 'ACTIVE_TRANSIT';
    if (['quote_sent'].includes(bookingStatus)) return 'PRE_TRIP';
    return 'PRE_TRIP';
  }
  if (reservation && reservation.status) {
    const reservationStatus = reservation.status;
    if (['ACTIVE'].includes(reservationStatus)) return 'PRE_TRIP'; // Vehicle/driver reserved but not yet dispatched
    if (['CONVERTED'].includes(reservationStatus)) return 'PRE_TRIP'; // Converted to booking/trip
    return 'PRE_TRIP';
  }
  if (enquiry && enquiry.status) {
    const enquiryStatus = enquiry.status;
    if (['QUOTE_READY', 'AWAITING_CUSTOMER_ACCEPTANCE', 'CUSTOMER_ACCEPTED', 'CONFIRMED', 'IN_PROGRESS'].includes(enquiryStatus)) return 'PRE_TRIP';
    return 'PRE_TRIP';
  }
  return 'UNKNOWN';
}

/** Build vehicle history including original and replacement vehicles */
function buildVehicleHistory(trip, vehicleChanges) {
  const history = [];

  if (!trip) return history;

  // Current/assigned vehicle
  if (trip.vehicle) {
    history.push({
      vehicleId: trip.vehicle.vehicle_id,
      vehicleNumber: trip.vehicle.vehicle_number,
      vehicleType: trip.vehicle.vehicle_type,
      vehicleSize: trip.vehicle.capacity_kg ? `${trip.vehicle.capacity_kg}kg` : null,
      driverName: trip.driver?.user ? `${trip.driver.user.first_name} ${trip.driver.user.last_name}` : null,
      driverPhone: trip.driver?.user?.phone ? trip.driver.user.phone : null,
      assignedAt: trip.driver_assigned_at || trip.assigned_at || trip.updated_at,
      status: 'ACTIVE',
      changeReason: null,
      isReplacement: false,
    });
  }

  // Historical vehicle changes from TripDispatch or vehicle_changes
  if (vehicleChanges && vehicleChanges.length > 0) {
    vehicleChanges.forEach(change => {
      history.push({
        vehicleId: change.vehicle_id,
        vehicleNumber: change.vehicle?.vehicle_number,
        vehicleType: change.vehicle?.vehicle_type,
        vehicleSize: change.vehicle?.capacity_kg ? `${change.vehicle.capacity_kg}kg` : null,
        driverName: change.driver?.user ? `${change.driver.user.first_name} ${change.driver.user.last_name}` : null,
        driverPhone: change.driver?.user?.phone ? change.driver.user.phone : null,
        assignedAt: change.changed_at || change.created_at,
        status: 'REPLACED',
        changeReason: change.reason || change.change_reason,
        isReplacement: true,
        previousVehicleId: change.previous_vehicle_id,
      });
    });
  }

  // Sort by assignedAt descending (newest first)
  return history.sort((a, b) => new Date(b.assignedAt) - new Date(a.assignedAt));
}

/** Build active incidents from trip incidents */
function buildActiveIncidents(tripIncidents) {
  if (!tripIncidents || tripIncidents.length === 0) return [];

  return tripIncidents
    .filter(inc => inc.status === 'OPEN' || inc.status === 'ACTIVE' || inc.status === 'IN_PROGRESS')
    .map(inc => ({
      incidentId: inc.incident_id,
      type: inc.type,
      severity: inc.severity,
      title: inc.title,
      description: inc.description,
      reportedAt: inc.reported_at,
      reportedBy: inc.reported_by_name,
      status: inc.status,
      location: inc.location,
      metadata: inc.metadata,
    }));
}

/** Role-aware data transformation */
function applyRoleMasking(data, isAuthenticated, userRole) {
  const isPublic = !isAuthenticated;
  const isOwner = userRole === 'owner' || userRole === 'partner';
  const isAdmin = userRole === 'admin' || userRole === 'super_admin' || userRole === 'operator';

  if (!isPublic) return data; // Authenticated users get full data

  // Deep clone to avoid mutating original
  const masked = JSON.parse(JSON.stringify(data));

  // Mask phone numbers
  const maskPhones = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    for (const key of Object.keys(obj)) {
      const value = obj[key];
      if (typeof value === 'string' && (key.toLowerCase().includes('phone') || key.toLowerCase().includes('mobile') || key.toLowerCase().includes('contact'))) {
        obj[key] = maskPhone(value);
      } else if (typeof value === 'object' && value !== null) {
        maskPhones(value);
      }
    }
  };

  // Mask emails
  const maskEmails = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    for (const key of Object.keys(obj)) {
      const value = obj[key];
      if (typeof value === 'string' && key.toLowerCase().includes('email')) {
        obj[key] = maskEmail(value);
      } else if (typeof value === 'object' && value !== null) {
        maskEmails(value);
      }
    }
  };

  // Strip sensitive financial fields
  const stripFinancials = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    const sensitiveKeys = new Set([
      'hire_rate', 'commission_rate', 'commission_amount', 'net_vendor_payable',
      'gross_hire', 'vendor_payable', 'margin', 'fuel_entries', 'fuel_cost',
      'rate_value', 'rate_basis', 'business_model', 'billing_to'
    ]);
    for (const key of Object.keys(obj)) {
      if (sensitiveKeys.has(key.toLowerCase())) {
        delete obj[key];
      } else if (typeof obj[key] === 'object' && obj[key] !== null) {
        stripFinancials(obj[key]);
      }
    }
  };

  // Mask internal staff notes
  const stripInternalNotes = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    for (const key of Object.keys(obj)) {
      if (key.toLowerCase().includes('internal') || key.toLowerCase().includes('staff_note') || key.toLowerCase().includes('admin_note')) {
        delete obj[key];
      } else if (typeof obj[key] === 'object' && obj[key] !== null) {
        stripInternalNotes(obj[key]);
      }
    }
  };

  maskPhones(masked);
  maskEmails(masked);
  stripFinancials(masked);
  stripInternalNotes(masked);

  return masked;
}

class UnifiedTrackingService {
  constructor(deps = {}) {
    this.prisma = deps.prisma || prisma;
  }

  /**
   * Resolve a reference and return unified tracking data
   * @param {string} reference - ENQ-..., BTB-..., BT-..., BTLR-..., T-RES-B-...
   * @param {Object} context - { userId, userRole, isAuthenticated }
   * @returns {Promise<Object>} Unified tracking payload
   */
  async track(reference, context = {}) {
    const { userId, userRole, isAuthenticated = false } = context;
    const normalizedRef = normalizeReference(reference);
    const refType = detectReferenceType(normalizedRef);

    if (refType === 'UNKNOWN') {
      throw new ValidationError(`Invalid reference format: ${reference}`);
    }

    // Step 1: Resolve the reference to find the primary record
    let primaryRecord = null;
    let primaryType = null;
    let linkedTrip = null;
    let linkedBooking = null;
    let linkedEnquiry = null;
    let linkedReservation = null;

    // Priority 0: Reservation (by reservation reference T-RES-B-<reservation_id>)
    if (refType === 'RESERVATION') {
      // Extract reservation_id from T-RES-B-<reservation_id>
      const reservationIdMatch = normalizedRef.match(/^T-RES-B-(\d+)$/i);
      if (reservationIdMatch) {
        const reservationId = parseInt(reservationIdMatch[1], 10);
        linkedReservation = await this.prisma.reservation.findUnique({
          where: { reservation_id: reservationId },
          include: {
            booking: { include: this.getBookingInclude() },
            enquiry: { include: this.getEnquiryInclude() },
            driver: { include: { user: true, currentVehicle: true } },
            vehicle: true,
          },
        });
        if (linkedReservation) {
          primaryRecord = linkedReservation;
          primaryType = 'RESERVATION';
          
          // Follow foreign keys from reservation to linked entities
          if (linkedReservation.booking) {
            linkedBooking = linkedReservation.booking;
            if (!primaryType) primaryType = 'RESERVATION';
          }
          if (linkedReservation.enquiry) {
            linkedEnquiry = linkedReservation.enquiry;
            if (!primaryType) primaryType = 'RESERVATION';
          }
          
          // If booking exists, try to get its trip
          if (linkedBooking && !linkedTrip) {
            linkedTrip = await this.prisma.trip.findFirst({
              where: { booking_id: linkedBooking.booking_id },
              include: this.getTripInclude(),
            });
          }
        }
      }
    }

    // Priority 1: Trip (by tripNumber or lr_gr_number)
    if (refType === 'TRIP' || refType === 'LR_GR') {
      if (refType === 'TRIP') {
        primaryRecord = await this.prisma.trip.findUnique({
          where: { trip_number: normalizedRef },
          include: this.getTripInclude(),
        });
        if (primaryRecord) {
          primaryType = 'TRIP';
          linkedTrip = primaryRecord;
        }
      }

      if (!primaryRecord && refType === 'LR_GR') {
        // Look up by LR/GR number in TripDispatch
        const dispatch = await this.prisma.tripDispatch.findUnique({
          where: { lr_gr_number: normalizedRef },
          include: {
            trip: { include: this.getTripInclude() },
          },
        });
        if (dispatch?.trip) {
          primaryRecord = dispatch.trip;
          primaryType = 'TRIP';
          linkedTrip = dispatch.trip;
        }
      }
    }

    // Priority 2: Booking (by bookingNumber)
    if (!primaryRecord && (refType === 'BOOKING' || refType === 'TRIP' || refType === 'LR_GR')) {
      if (refType === 'BOOKING') {
        primaryRecord = await this.prisma.booking.findFirst({
          where: {
            OR: [
              { booking_number: normalizedRef },
              { booking_reference: normalizedRef },
              { reference_code: normalizedRef },
            ],
          },
          include: this.getBookingInclude(),
        });
        if (primaryRecord) {
          primaryType = 'BOOKING';
          linkedBooking = primaryRecord;
        }
      } else if (linkedTrip?.booking_id) {
        // Trip found, get its booking
        linkedBooking = await this.prisma.booking.findUnique({
          where: { booking_id: linkedTrip.booking_id },
          include: this.getBookingInclude(),
        });
        if (linkedBooking) primaryType = 'TRIP';
      }
    }

    // Priority 3: Enquiry (by enquiryNumber or the shared reference_code)
    if (!primaryRecord && (refType === 'ENQUIRY' || refType === 'BOOKING')) {
      primaryRecord = await this.prisma.enquiry.findFirst({
        where: {
          OR: [
            { enquiry_number: normalizedRef },
            { reference_code: normalizedRef },
          ],
        },
        include: this.getEnquiryInclude(),
      });
      if (primaryRecord) {
        primaryType = 'ENQUIRY';
        linkedEnquiry = primaryRecord;
      }
    } else if (!primaryRecord && (linkedBooking?.enquiry_id || linkedTrip?.booking?.enquiry_id)) {
      // Booking/Trip found, get its enquiry
      const enquiryId = linkedBooking?.enquiry_id || linkedTrip?.booking?.enquiry_id;
      if (enquiryId) {
        linkedEnquiry = await this.prisma.enquiry.findUnique({
          where: { enquiry_id: enquiryId },
          include: this.getEnquiryInclude(),
        });
      }
    }

    // If we have a Trip but no Booking, try to get it
    if (linkedTrip && !linkedBooking && linkedTrip.booking_id) {
      linkedBooking = await this.prisma.booking.findUnique({
        where: { booking_id: linkedTrip.booking_id },
        include: this.getBookingInclude(),
      });
    }

    // If we have a Booking but no Trip, try to get it
    if (linkedBooking && !linkedTrip) {
      linkedTrip = await this.prisma.trip.findFirst({
        where: { booking_id: linkedBooking.booking_id },
        include: this.getTripInclude(),
      });
    }

    if (!primaryRecord && !linkedTrip && !linkedBooking && !linkedEnquiry && !linkedReservation) {
      throw new NotFoundError(`No shipment found for reference: ${reference}`);
    }

    // Step 2: Fetch all timeline events
    const [enquiryEvents, bookingEvents, tripTimeline, vehicleChanges, tripIncidents, tripDocuments, dispatch] = await Promise.all([
      linkedEnquiry ? this.prisma.enquiryEvent.findMany({
        where: { enquiry_id: linkedEnquiry.enquiry_id, customer_visible: true },
        orderBy: { created_at: 'asc' },
      }) : [],
      linkedBooking ? this.prisma.bookingEvent.findMany({
        where: { booking_id: linkedBooking.booking_id },
        orderBy: { created_at: 'asc' },
      }) : [],
      linkedTrip ? this.prisma.tripTimeline.findMany({
        where: { trip_id: linkedTrip.trip_id },
        orderBy: { created_at: 'asc' },
      }) : [],
      linkedTrip ? this.prisma.trip_vehicle_changes.findMany({
        where: { trip_id: linkedTrip.trip_id },
        orderBy: { occurred_at: 'desc' },
      }) : [],
      linkedTrip ? this.prisma.trip_incidents.findMany({
        where: { trip_id: linkedTrip.trip_id },
        orderBy: { reported_at: 'desc' },
      }) : [],
      linkedTrip ? this.prisma.tripDocument.findMany({
        where: { trip_id: linkedTrip.trip_id },
        orderBy: { created_at: 'desc' },
      }) : [],
      linkedTrip ? this.prisma.tripDispatch.findUnique({
        where: { trip_id: linkedTrip.trip_id },
      }) : null,
    ]);

    // Step 3: Merge timelines
    const mergedTimeline = mergeTimelines(enquiryEvents, bookingEvents, tripTimeline);

    // Step 4: Build vehicle history
    const vehicleHistory = buildVehicleHistory(linkedTrip, vehicleChanges);

    // Step 5: Build active incidents
    const activeIncidents = buildActiveIncidents(tripIncidents);

    // Step 6: Determine lifecycle phase
    const lifecyclePhase = getLifecyclePhase(linkedEnquiry, linkedBooking, linkedTrip, dispatch, linkedReservation);

    // Step 7: Build response payload
    const payload = this.buildPayload({
      reference: normalizedRef,
      refType,
      primaryType,
      linkedEnquiry,
      linkedBooking,
      linkedTrip,
      linkedReservation,
      dispatch,
      mergedTimeline,
      vehicleHistory,
      activeIncidents,
      tripDocuments,
      lifecyclePhase,
      isAuthenticated,
      userRole,
    });

    // Step 8: Apply role-aware masking
    return applyRoleMasking(payload, isAuthenticated, userRole);
  }

  getTripInclude() {
    return {
      vehicle: true,
      driver: { include: { user: true } },
      booking: { include: { user: true, enquiry: true } },
      dispatch: true,
      documents: true,
      trip_incidents: true,
      trip_vehicle_changes: true,
    };
  }

  getBookingInclude() {
    return {
      user: true,
      driver: { include: { user: true } },
      vehicle: true,
      delivery: true,
      enquiry: true,
      reservations: { where: { status: 'ACTIVE' }, include: { driver: true, vehicle: true } },
    };
  }

  getEnquiryInclude() {
    return {
      customer: true,
      assignedVehicle: true,
      assignedDriver: { include: { user: true } },
      assignedPartner: true,
      assignedOwner: true,
      booking: true,
      quotedByAdmin: true,
      requestedVehicle: true,
      events: { where: { customer_visible: true }, orderBy: { created_at: 'asc' } },
    };
  }

  buildPayload(params) {
    const {
      reference,
      refType,
      primaryType,
      linkedEnquiry,
      linkedBooking,
      linkedTrip,
      linkedReservation,
      dispatch,
      mergedTimeline,
      vehicleHistory,
      activeIncidents,
      tripDocuments,
      lifecyclePhase,
      isAuthenticated,
      userRole,
    } = params;

    // Determine current status and stepper progress
    const currentStatus = linkedTrip?.status || linkedBooking?.status || linkedReservation?.status || linkedEnquiry?.status || 'UNKNOWN';
    const tripStepIndex = linkedTrip ? stepIndex(linkedTrip.status) : -1;
    const bookingStepIndex = linkedBooking ? BOOKING_STATUSES.indexOf(linkedBooking.status) : -1;
    const enquiryStepIndex = linkedEnquiry ? ENQUIRY_STATUSES.indexOf(linkedEnquiry.status) : -1;

    // Build reference badges
    const badges = [];
    if (linkedEnquiry) badges.push({ type: 'ENQ', value: linkedEnquiry.enquiry_number, label: 'Enquiry' });
    if (linkedBooking) badges.push({ type: 'BTB', value: linkedBooking.booking_number, label: 'Booking' });
    if (linkedTrip) badges.push({ type: 'BT', value: linkedTrip.trip_number, label: 'Trip' });
    if (linkedReservation) badges.push({ type: 'RES', value: `T-RES-B-${linkedReservation.reservation_id}`, label: 'Reservation' });
    if (dispatch?.lr_gr_number) badges.push({ type: 'LR', value: dispatch.lr_gr_number, label: 'LR/GR' });

    // Build route info
    const route = {
      pickup: {
        location: linkedTrip?.pickup_location || linkedBooking?.pickup_location || linkedEnquiry?.pickup_location,
        address: linkedTrip?.pickup_address || linkedBooking?.pickup_address || linkedEnquiry?.pickup_address,
        city: linkedTrip?.pickup_city || linkedBooking?.pickup_city || linkedEnquiry?.pickup_city,
        state: linkedTrip?.pickup_state || linkedBooking?.pickup_state || linkedEnquiry?.pickup_state,
        pincode: linkedTrip?.pickup_pincode || linkedBooking?.pickup_pincode || linkedEnquiry?.pickup_pincode,
        contactPerson: linkedTrip?.pickup_contact_person || linkedBooking?.pickup_contact_person,
        contactPhone: linkedTrip?.pickup_contact_phone || linkedBooking?.pickup_contact_phone,
        expectedDate: linkedTrip?.pickup_date || linkedBooking?.pickup_date || linkedEnquiry?.pickup_date,
        expectedTime: linkedTrip?.pickup_time || linkedBooking?.pickup_time,
      },
      drop: {
        location: linkedTrip?.drop_location || linkedBooking?.drop_location || linkedEnquiry?.drop_location,
        address: linkedTrip?.drop_address || linkedBooking?.drop_address || linkedEnquiry?.drop_address,
        city: linkedTrip?.drop_city || linkedBooking?.drop_city || linkedEnquiry?.drop_city,
        state: linkedTrip?.drop_state || linkedBooking?.drop_state || linkedEnquiry?.drop_state,
        pincode: linkedTrip?.drop_pincode || linkedBooking?.drop_pincode || linkedEnquiry?.drop_pincode,
        contactPerson: linkedTrip?.drop_contact_person || linkedBooking?.drop_contact_person,
        contactPhone: linkedTrip?.drop_contact_phone || linkedBooking?.drop_contact_phone,
        expectedDate: linkedTrip?.expected_delivery_date || linkedBooking?.expected_delivery_date || linkedEnquiry?.expected_delivery_date,
      },
      distanceKm: linkedTrip?.distance_km || linkedBooking?.estimated_distance_km || linkedEnquiry?.estimated_distance_km,
    };

    // Build goods info
    const goods = {
      description: linkedTrip?.goods_description || linkedBooking?.goods_description || linkedEnquiry?.goods_description,
      type: linkedTrip?.goods_type || linkedBooking?.goods_type || linkedEnquiry?.goods_type,
      quantity: linkedTrip?.goods_quantity || linkedBooking?.number_of_items || linkedEnquiry?.quantity,
      quantityUnit: linkedTrip?.goods_quantity_unit || 'PCS',
      weight: linkedTrip?.goods_weight_kg || linkedBooking?.goods_weight_kg || linkedEnquiry?.weight_kg,
      weightUnit: 'KG',
      value: linkedTrip?.goods_value || linkedBooking?.goods_value,
    };

    // Build vehicle requirements
    const vehicleRequirement = {
      category: linkedTrip?.vehicle_category || linkedBooking?.vehicle_type_required || linkedEnquiry?.vehicle_type_required,
      type: linkedTrip?.vehicle_type || linkedBooking?.vehicle_type_required || linkedEnquiry?.vehicle_type_required,
      size: linkedTrip?.vehicle_size || null,
    };

    // Build current vehicle info (for ACTIVE_TRANSIT or RESERVATION)
    let currentVehicle = null;
    if (linkedTrip?.vehicle) {
      currentVehicle = {
        vehicleId: linkedTrip.vehicle.vehicle_id,
        vehicleNumber: linkedTrip.vehicle.vehicle_number,
        vehicleName: linkedTrip.vehicle.vehicle_name,
        vehicleType: linkedTrip.vehicle.vehicle_type,
        vehicleSize: linkedTrip.vehicle.capacity_kg ? `${linkedTrip.vehicle.capacity_kg}kg` : null,
        capacityKg: linkedTrip.vehicle.capacity_kg,
        currentStatus: linkedTrip.vehicle.current_status,
        gpsConnected: linkedTrip.vehicle.gps_connected || false,
        lastGpsUpdate: linkedTrip.vehicle.last_gps_update,
        currentLocation: linkedTrip.current_location || linkedTrip.vehicle.current_location,
      };
    } else if (linkedReservation?.vehicle) {
      // Show reserved vehicle for reservations
      currentVehicle = {
        vehicleId: linkedReservation.vehicle.vehicle_id,
        vehicleNumber: linkedReservation.vehicle.vehicle_number,
        vehicleName: linkedReservation.vehicle.vehicle_name,
        vehicleType: linkedReservation.vehicle.vehicle_type,
        vehicleSize: linkedReservation.vehicle.capacity_kg ? `${linkedReservation.vehicle.capacity_kg}kg` : null,
        capacityKg: linkedReservation.vehicle.capacity_kg,
        currentStatus: 'RESERVED',
        gpsConnected: false,
        lastGpsUpdate: null,
        currentLocation: null,
      };
    }

    // Build driver info (for ACTIVE_TRANSIT or RESERVATION)
    let currentDriver = null;
    if (linkedTrip?.driver?.user) {
      currentDriver = {
        driverId: linkedTrip.driver.driver_id,
        name: `${linkedTrip.driver.user.first_name} ${linkedTrip.driver.user.last_name}`,
        phone: linkedTrip.driver.user.phone,
        rating: linkedTrip.driver.rating,
        totalDeliveries: linkedTrip.driver.total_deliveries,
        profileImage: linkedTrip.driver.profile_image,
        licenseNumber: linkedTrip.driver.license_number,
        licenseExpiry: linkedTrip.driver.license_expiry,
      };
    } else if (linkedReservation?.driver?.user) {
      // Show reserved driver for reservations
      currentDriver = {
        driverId: linkedReservation.driver.driver_id,
        name: `${linkedReservation.driver.user.first_name} ${linkedReservation.driver.user.last_name}`,
        phone: linkedReservation.driver.user.phone,
        rating: linkedReservation.driver.rating,
        totalDeliveries: linkedReservation.driver.total_deliveries,
        profileImage: linkedReservation.driver.profile_image,
        licenseNumber: linkedReservation.driver.license_number,
        licenseExpiry: linkedReservation.driver.license_expiry,
      };
    }

    // Live GPS / Transit data
    let liveTracking = null;
    if (linkedTrip && ['DISPATCHED', 'IN_TRANSIT', 'AT_DELIVERY_POINT'].includes(linkedTrip.status)) {
      liveTracking = {
        currentLocation: linkedTrip.current_location || linkedTrip.vehicle?.current_location,
        gpsConnected: linkedTrip.vehicle?.gps_connected || false,
        lastGpsUpdate: linkedTrip.vehicle?.last_gps_update,
        distanceTravelledKm: linkedTrip.distance_travelled_km || 0,
        distanceRemainingKm: linkedTrip.distance_remaining_km || (linkedTrip.distance_km || 0) - (linkedTrip.distance_travelled_km || 0),
        expectedArrival: linkedTrip.expected_arrival || linkedTrip.expected_delivery_date,
        speedKmh: linkedTrip.current_speed_kmh,
        heading: linkedTrip.current_heading,
      };
    }

    // POD / Document links
    const documents = (tripDocuments || []).map(doc => ({
      documentId: doc.document_id,
      type: doc.document_type,
      referenceNumber: doc.reference_number,
      status: doc.document_status,
      issuedAt: doc.issued_at,
      expiresAt: doc.expires_at,
      fileUrl: doc.file_url,
      isUploaded: doc.is_uploaded,
      isVerified: doc.is_verified,
      verifiedAt: doc.verified_at,
      fileName: doc.file_name,
    }));

    // Pod status
    let podStatus = null;
    if (dispatch?.pod_required) {
      const podDoc = tripDocuments?.find(d => d.document_type === 'POD');
      podStatus = {
        required: true,
        status: podDoc?.document_status || 'PENDING',
        uploadedAt: podDoc?.issued_at,
        fileUrl: podDoc?.file_url,
        verifiedAt: podDoc?.verified_at,
      };
    } else {
      podStatus = { required: false, status: 'NOT_REQUIRED' };
    }

    // Payment status
    let paymentStatus = null;
    if (linkedBooking) {
      paymentStatus = {
        status: linkedBooking.settlement_status || 'pending',
        advancePaid: linkedBooking.advance_paid || 0,
        totalAmount: linkedBooking.final_price || 0,
        remainingBalance: (linkedBooking.final_price || 0) - (linkedBooking.advance_paid || 0),
      };
    }

    // Build stepper progress
    const stepper = this.buildStepper({
      lifecyclePhase,
      enquiry: linkedEnquiry,
      booking: linkedBooking,
      trip: linkedTrip,
      dispatch,
      currentStatus,
    });

    return {
      reference: reference,
      referenceType: primaryType,
      badges,
      currentStatus,
      lifecyclePhase,
      stepper,
      route,
      goods,
      vehicleRequirement,
      currentVehicle,
      currentDriver,
      liveTracking,
      vehicleHistory,
      activeIncidents,
      documents,
      podStatus,
      paymentStatus,
      timeline: mergedTimeline,
      meta: {
        fetchedAt: new Date().toISOString(),
        source: primaryType,
      },
      legacy: {
        booking_number: linkedBooking?.booking_number || linkedTrip?.trip_number || linkedEnquiry?.enquiry_number || reference,
        booking_reference: linkedBooking?.booking_number || linkedTrip?.trip_number || linkedEnquiry?.enquiry_number || reference,
        status: linkedTrip?.status || linkedBooking?.status || linkedEnquiry?.status,
        quote_status: linkedBooking?.quote_status,
        customer_first_name: linkedBooking?.customer_first_name || linkedEnquiry?.customer_name?.split(' ')[0],
        customer_last_name: linkedBooking?.customer_last_name || linkedEnquiry?.customer_name?.split(' ').slice(1).join(' ') || '',
        customer_name: linkedEnquiry?.customer_name || (linkedBooking?.user ? `${linkedBooking.user.first_name} ${linkedBooking.user.last_name || ''}` : linkedBooking?.customer_first_name ? `${linkedBooking.customer_first_name} ${linkedBooking.customer_last_name || ''}` : ''),
        customer_phone: linkedBooking?.customer_phone || linkedTrip?.pickup_contact_phone || linkedEnquiry?.customer_mobile,
        customer_email: linkedBooking?.customer_email || linkedEnquiry?.customer_email,
        pickup_location: linkedTrip?.pickup_location || linkedBooking?.pickup_location || linkedEnquiry?.pickup_location,
        pickup_address: linkedTrip?.pickup_address || linkedBooking?.pickup_address,
        pickup_city: linkedTrip?.pickup_city || linkedBooking?.pickup_city || linkedEnquiry?.pickup_city,
        pickup_state: linkedTrip?.pickup_state || linkedBooking?.pickup_state,
        pickup_pincode: linkedTrip?.pickup_pincode || linkedBooking?.pickup_pincode,
        pickup_contact_person: linkedTrip?.pickup_contact_person || linkedBooking?.pickup_contact_person,
        pickup_contact_phone: linkedTrip?.pickup_contact_phone || linkedBooking?.pickup_contact_phone,
        pickup_date: linkedTrip?.pickup_date || linkedBooking?.pickup_date || linkedEnquiry?.pickup_date,
        pickup_time: linkedTrip?.pickup_time || linkedBooking?.pickup_time,
        drop_location: linkedTrip?.drop_location || linkedBooking?.drop_location || linkedEnquiry?.drop_location,
        drop_address: linkedTrip?.drop_address || linkedBooking?.drop_address,
        drop_city: linkedTrip?.drop_city || linkedBooking?.drop_city || linkedEnquiry?.drop_city,
        drop_state: linkedTrip?.drop_state || linkedBooking?.drop_state,
        drop_pincode: linkedTrip?.drop_pincode || linkedBooking?.drop_pincode,
        drop_contact_person: linkedTrip?.drop_contact_person || linkedBooking?.drop_contact_person,
        drop_contact_phone: linkedTrip?.drop_contact_phone || linkedBooking?.drop_contact_phone,
        drop_expected_date: linkedTrip?.expected_delivery_date || linkedBooking?.expected_delivery_date || linkedEnquiry?.expected_delivery_date,
        goods_description: linkedTrip?.goods_description || linkedBooking?.goods_description || linkedEnquiry?.goods_description,
        goods_type: linkedTrip?.goods_type || linkedBooking?.goods_type || linkedEnquiry?.goods_type,
        number_of_items: linkedTrip?.goods_quantity || linkedBooking?.number_of_items || linkedEnquiry?.quantity,
        goods_weight_kg: linkedTrip?.goods_weight_kg || linkedBooking?.goods_weight_kg || linkedEnquiry?.weight,
        goods_volume: linkedTrip?.goods_volume || linkedBooking?.goods_volume,
        vehicle_type_required: linkedTrip?.vehicle_type || linkedBooking?.vehicle_type_required || linkedEnquiry?.vehicle_type_required,
        estimated_distance_km: linkedTrip?.distance_km || linkedBooking?.estimated_distance_km || linkedEnquiry?.estimated_distance_km,
        estimated_price: linkedBooking?.estimated_price,
        final_price: linkedBooking?.final_price || linkedTrip?.freight_amount,
        status: linkedTrip?.status || linkedBooking?.status || linkedEnquiry?.status,
        quote_status: linkedBooking?.quote_status,
        created_at: linkedEnquiry?.created_at || linkedBooking?.created_at || linkedTrip?.created_at,
        updated_at: linkedTrip?.updated_at || linkedBooking?.updated_at || linkedEnquiry?.updated_at,
        confirmed_at: linkedBooking?.confirmed_at,
        driver_assigned_at: linkedBooking?.driver_assigned_at,
        pickup_completed_at: linkedBooking?.pickup_completed_at,
        delivered_at: linkedBooking?.delivered_at,
        commission_amount: linkedBooking?.commission_amount,
        commission_percentage: linkedBooking?.commission_percentage,
        commission_type: linkedBooking?.commission_type,
        driver_name_snapshot: linkedBooking?.driver_name_snapshot,
        mobile_snapshot: linkedBooking?.mobile_snapshot,
        partner_id: linkedBooking?.partner_id,
        partner_name_snapshot: linkedBooking?.partner_name_snapshot,
        settlement_id: linkedBooking?.settlement_id,
        settlement_status: linkedBooking?.settlement_status,
        truck_number_snapshot: linkedBooking?.truck_number_snapshot,
        archived_at: linkedBooking?.archived_at,
        confirmation_source: linkedBooking?.confirmation_source,
        quote_accepted_at: linkedBooking?.quote_accepted_at,
        quote_rejected_at: linkedBooking?.quote_rejected_at,
        quote_remarks: linkedBooking?.quote_remarks,
        quote_sent_at: linkedBooking?.quote_sent_at,
        quote_status: linkedBooking?.quote_status,
        quote_valid_until: linkedBooking?.quote_valid_until,
        vehicle_owner_id: linkedBooking?.vehicle_owner_id,
        driver_payout: linkedBooking?.driver_payout,
        owner_settlement_amount: linkedBooking?.owner_settlement_amount,
        quantity_unit: linkedBooking?.quantity_unit,
        weight_unit: linkedBooking?.weight_unit,
        special_instructions: linkedBooking?.special_instructions,
        idempotency_key: linkedBooking?.idempotency_key,
        customer_first_name: linkedBooking?.customer_first_name,
        customer_last_name: linkedBooking?.customer_last_name,
        customer_email: linkedBooking?.customer_email,
        customer_address: linkedBooking?.customer_address,
        customer_city: linkedBooking?.customer_city,
        customer_state: linkedBooking?.customer_state,
        customer_pincode: linkedBooking?.customer_pincode,
        customer_gstin: linkedBooking?.customer_gstin,
        customer_type: linkedBooking?.customer_type,
        company_name: linkedBooking?.company_name,
        contact_person: linkedBooking?.contact_person,
        freight_charge: linkedBooking?.freight_charge,
        loading_charges: linkedBooking?.loading_charges,
        unloading_charges: linkedBooking?.unloading_charges,
        packing_charges: linkedBooking?.packing_charges,
        labour_charges: linkedBooking?.labour_charges,
        detention_charges: linkedBooking?.detention_charges,
        toll_charges: linkedBooking?.toll_charges,
        parking_charges: linkedBooking?.parking_charges,
        other_charges: linkedBooking?.other_charges,
        discount: linkedBooking?.discount,
        gst_applicable: linkedBooking?.gst_applicable,
        gst_percentage: linkedBooking?.gst_percentage,
        grand_total: linkedBooking?.grand_total,
        vendor_hire_cost: linkedBooking?.vendor_hire_cost,
      },
    };
  }

  buildStepper(params) {
    const { lifecyclePhase, enquiry, booking, trip, dispatch, currentStatus } = params;

    // Define the full lifecycle steps
    const allSteps = [
      { key: 'ENQUIRY', label: 'Enquiry Submitted', phase: 'PRE_TRIP' },
      { key: 'QUOTE_READY', label: 'Quote Ready', phase: 'PRE_TRIP' },
      { key: 'ORDER_CONFIRMED', label: 'Order Confirmed', phase: 'PRE_TRIP' },
      { key: 'VEHICLE_PENDING', label: 'Vehicle Pending', phase: 'PRE_TRIP' },
      { key: 'VEHICLE_HIRED', label: 'Vehicle Hired', phase: 'ACTIVE_TRANSIT' },
      { key: 'TO_LOADING_POINT', label: 'En Route to Loading', phase: 'ACTIVE_TRANSIT' },
      { key: 'AT_LOADING_POINT', label: 'At Loading Point', phase: 'ACTIVE_TRANSIT' },
      { key: 'LOADED', label: 'Loaded', phase: 'ACTIVE_TRANSIT' },
      { key: 'DISPATCHED', label: 'Dispatched', phase: 'ACTIVE_TRANSIT' },
      { key: 'IN_TRANSIT', label: 'In Transit', phase: 'ACTIVE_TRANSIT' },
      { key: 'AT_DELIVERY_POINT', label: 'At Delivery Point', phase: 'ACTIVE_TRANSIT' },
      { key: 'DELIVERED', label: 'Delivered', phase: 'POST_DELIVERY' },
      { key: 'POD_PENDING', label: 'POD Pending', phase: 'POST_DELIVERY' },
      { key: 'POD_RECEIVED', label: 'POD Received', phase: 'POST_DELIVERY' },
      { key: 'COMPLETED', label: 'Completed', phase: 'POST_DELIVERY' },
    ];

    // Map current status to stepper key
    const statusToStep = {
      // Enquiry statuses
      'ENQUIRY_SUBMITTED': 'ENQUIRY',
      'ADMIN_REVIEW': 'ENQUIRY',
      'ASSIGNMENT_PENDING': 'VEHICLE_PENDING',
      'VEHICLE_ASSIGNED': 'VEHICLE_HIRED',
      'DRIVER_ASSIGNED': 'VEHICLE_HIRED',
      'QUOTE_READY': 'QUOTE_READY',
      'AWAITING_CUSTOMER_ACCEPTANCE': 'ORDER_CONFIRMED',
      'CUSTOMER_ACCEPTED': 'ORDER_CONFIRMED',
      'CONFIRMED': 'ORDER_CONFIRMED',
      'IN_PROGRESS': 'VEHICLE_HIRED',

      // Booking statuses
      'pending': 'ENQUIRY',
      'quote_sent': 'QUOTE_READY',
      'confirmed': 'ORDER_CONFIRMED',
      'driver_assigned': 'VEHICLE_HIRED',
      'pickup_started': 'AT_LOADING_POINT',
      'pickup_completed': 'LOADED',
      'in_transit': 'IN_TRANSIT',
      'out_for_delivery': 'AT_DELIVERY_POINT',
      'delivered': 'DELIVERED',
      'completed': 'COMPLETED',
      'rejected': 'QUOTE_READY',
      'cancelled': 'ENQUIRY',

      // Trip statuses
      'PENDING': 'VEHICLE_PENDING',
      'ASSIGNED': 'VEHICLE_HIRED',
      'TO_LOADING_POINT': 'TO_LOADING_POINT',
      'AT_LOADING_POINT': 'AT_LOADING_POINT',
      'LOADED': 'LOADED',
      'DISPATCHED': 'DISPATCHED',
      'IN_TRANSIT': 'IN_TRANSIT',
      'DELIVERED': 'DELIVERED',
      'COMPLETED': 'COMPLETED',
      'CANCELLED': 'ENQUIRY',
    };

    const currentStepKey = statusToStep[currentStatus] || 'ENQUIRY';
    const currentStepIndex = allSteps.findIndex(s => s.key === currentStepKey);

    return allSteps.map((step, index) => ({
      key: step.key,
      label: step.label,
      phase: step.phase,
      status: index < currentStepIndex ? 'completed' :
              index === currentStepIndex ? 'current' : 'pending',
      completed: index < currentStepIndex,
      current: index === currentStepIndex,
    }));
  }
}

module.exports = new UnifiedTrackingService();
module.exports.UnifiedTrackingService = UnifiedTrackingService;
module.exports.normalizeReference = normalizeReference;
module.exports.detectReferenceType = detectReferenceType;
module.exports.maskPhone = maskPhone;
module.exports.maskEmail = maskEmail;
module.exports.mergeTimelines = mergeTimelines;
module.exports.applyRoleMasking = applyRoleMasking;