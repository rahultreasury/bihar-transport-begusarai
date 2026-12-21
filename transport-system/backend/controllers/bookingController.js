/**
 * BookingController
 * HTTP boundary for all booking-related requests.
 *
 * Responsibilities:
 * - Authenticate/authorize (admin role gates).
 * - Validate request params/body.
 * - Delegate to BookingService.
 * - Return structured JSON responses.
 * - Forward every error to the centralized error handler via next(error).
 */

const asyncHandler = require('../middleware/asyncHandler');
const BookingService = require('../services/BookingService');
const BookingAssignmentService = require('../services/BookingAssignmentService');
const BookingQueryService = require('../services/BookingQueryService');
const CanonicalFinancialService = require('../services/CanonicalFinancialService');
const { parseBookingQuery } = require('../validators/bookingQuery');
const { validateRequest } = require('../middleware/validateRequest');
const { logger } = require('../utils/logger');
const {
  newRequestId,
  requestPath,
  attachRequestId,
  logEndpointError,
  toJsonSafe,
} = require('../utils/requestDiagnostics');

const ADMIN_ROLES = ['admin', 'super_admin'];

/**
 * Factory that wires services into the controller.
 * @param {Object=} deps
 * @param {BookingService=} deps.bookingService
 * @param {BookingAssignmentService=} deps.assignmentService
 * @param {BookingQueryService=} deps.queryService
 */
function createBookingController(deps = {}) {
  const bookingService = deps.bookingService || new BookingService();
  const assignmentService = deps.assignmentService || new BookingAssignmentService();
  const queryService = deps.queryService || new BookingQueryService();

  /**
   * POST /api/bookings/create
   * Create a new transport booking.
   */
  const createBooking = asyncHandler(async (req, res, next) => {
    const {
      pickup_location, pickup_address, pickup_city, pickup_state, pickup_pincode,
      pickup_date, pickup_time,
      drop_location, drop_address, drop_city, drop_state, drop_pincode,
      goods_description, goods_type, goods_weight_kg, goods_volume, number_of_items, fragile,
      quantity_unit, weight_unit,
      vehicle_type_required, estimated_distance_km, estimated_price,
    } = req.body;

    // NOTE: booking_number / booking_reference are NOT generated here.
    // BookingService.createBooking derives the canonical BTB-YYYY-NNNNN
    // from the DB primary key. Never pass UUID/random identifiers.
    const result = await bookingService.createBooking({
      user_id: req.user.user_id,
      pickup_location,
      pickup_address,
      pickup_city,
      pickup_state: pickup_state || 'Bihar',
      pickup_pincode,
      pickup_date,
      pickup_time,
      drop_location,
      drop_address,
      drop_city,
      drop_state: drop_state || 'Bihar',
      drop_pincode,
      goods_description,
      goods_type,
      goods_weight_kg,
      goods_volume,
      number_of_items: number_of_items || 1,
      fragile: fragile || false,
      quantity_unit: quantity_unit || null,
      weight_unit: weight_unit || null,
      vehicle_type_required,
      estimated_distance_km,
      estimated_price,
      final_price: estimated_price,
      status: 'pending',
    });

    logger.info({ userId: req.user.user_id, bookingId: result.booking_id }, 'booking.created');

    const unifiedId = result.reference_code || result.booking_number;
    return res.status(201).json({
      success: true,
      message: 'Enquiry submitted successfully',
      data: {
        booking_id: result.booking_id,
        bookingId: unifiedId,
        booking_number: result.booking_number,
        booking_reference: result.booking_reference || result.booking_number,
        reference_code: unifiedId,
        requestId: unifiedId,
        request_id: unifiedId,
        enquiryNumber: unifiedId,
        enquiry_number: unifiedId,
        status: 'pending',
      },
    });
  });

  /**
   * GET /api/bookings/user/:id
   * Get all bookings for a user.
   */
  const getUserBookings = asyncHandler(async (req, res) => {
    const userId = parseInt(req.params.id, 10);

    if (req.user.user_id !== userId && !ADMIN_ROLES.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Not authorized to view these bookings' });
    }

    const bookings = await bookingService.searchBookings({ userId });

    return res.json({
      success: true,
      data: bookings,
      count: bookings.length,
    });
  });

  /**
   * GET /api/bookings/my-bookings
   * Get current user's bookings.
   */
  const getMyBookings = asyncHandler(async (req, res) => {
    const bookings = await bookingService.searchBookings({ userId: req.user.user_id });

    return res.json({
      success: true,
      data: bookings,
      count: bookings.length,
    });
  });

  /**
   * GET /api/bookings/:id
   * Get booking details.
   */
  const getBooking = asyncHandler(async (req, res, next) => {
    const bookingId = parseInt(req.params.id, 10);
    const booking = await bookingService.searchBookings({ bookingId });

    if (!booking || booking.length === 0) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }

    const b = booking[0];

    if (b.user_id !== req.user.user_id && !ADMIN_ROLES.includes(req.user.role) && req.user.role !== 'driver') {
      return res.status(403).json({ success: false, message: 'Not authorized to view this booking' });
    }

    return res.json({
      success: true,
      data: b,
    });
  });

  /**
   * PUT /api/bookings/:id/cancel
   * Cancel a booking.
   */
  const cancelBooking = asyncHandler(async (req, res) => {
    const bookingId = parseInt(req.params.id, 10);
    const result = await bookingService.cancelBooking(bookingId);

    logger.info({ userId: req.user.user_id, bookingId }, 'booking.cancelled');

    return res.json({
      success: true,
      message: 'Booking cancelled successfully',
      data: result,
    });
  });

  /**
   * POST /api/bookings/:id/quote/accept
   * Customer accepts the admin's final quote.
   */
  const acceptQuote = asyncHandler(async (req, res) => {
    const bookingId = parseInt(req.params.id, 10);
    const result = await bookingService.respondToQuote(bookingId, 'ACCEPT');

    logger.info({ userId: req.user.user_id, bookingId }, 'quote.accepted');

    return res.json({
      success: true,
      message: 'Quote accepted successfully',
      data: result,
    });
  });

  /**
   * POST /api/bookings/:id/quote/reject
   * Customer rejects the admin's final quote.
   */
  const rejectQuote = asyncHandler(async (req, res) => {
    const bookingId = parseInt(req.params.id, 10);
    const result = await bookingService.respondToQuote(bookingId, 'REJECT');

    logger.info({ userId: req.user.user_id, bookingId }, 'quote.rejected');

    return res.json({
      success: true,
      message: 'Quote rejected',
      data: result,
    });
  });

  /**
   * GET /api/bookings/track/:reference
   * Track booking by reference number.
   */
  const trackBooking = asyncHandler(async (req, res) => {
    const reference = req.params.reference;
    const data = await bookingService.getBookingForTracking(reference);

    return res.json({
      success: true,
      data,
    });
  });

/**
   * GET /api/admin/bookings
   * Get all bookings (admin only).
   *
   * Validates query params via zod, then delegates paginated, filtered reads to
   * the injected BookingQueryService (defaults to the real one). Errors are
   * forwarded to the centralized error handler via next(error).
   */
  const listBookings = asyncHandler(async (req, res, next) => {
    // Admin authorization gate.
    if (!ADMIN_ROLES.includes(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    // Validate / coerce query params BEFORE touching the repository.
    const { data, error } = parseBookingQuery(req.query || {});
    if (error) {
      return res.status(400).json({
        success: false,
        message: error.message,
        data: null,
        details: error.details,
      });
    }

    try {
      // Delegate to the query service (real or injected fake).
      const result = await queryService.listBookings(data);

      return res.json({
        success: true,
        data: toJsonSafe(result.data),
        pagination: result.pagination,
      });
    } catch (err) {
      // Short server-owned request id; structured server-side logging with
      // sanitized query params (search redacted), never leaking stack/SQL/PII.
      const requestId = newRequestId();
      const requestLogger =
        req && req.log && typeof req.log.error === 'function' ? req.log : logger;
      logEndpointError(requestLogger, {
        requestId,
        route: 'GET /api/admin/bookings',
        path: requestPath(req),
        method: 'GET',
        query: req.query || {},
        allowKeys: [
          'page', 'limit', 'status', 'quote_status', 'sort_by', 'sort_order',
          'stage', 'cardFilter', 'assignment', 'archived', 'date_from', 'date_to',
          'price_min', 'price_max', 'driver_id', 'vehicle_id', 'goods_type',
          'pickup_city', 'drop_city',
        ],
        err,
        tag: 'admin.bookings.list.error',
      });
      // Attach the request id so the centralized error handler logs and
      // returns the same id, and delegate to next(err) so all booking
      // endpoint failures keep the repo-wide error-handling contract
      // (503 for DB outages, generic 500 with no stack/SQL/credential leak).
      if (typeof res.setHeader === 'function') {
        res.setHeader('X-Request-Id', requestId);
      }
      return next(attachRequestId(err, requestId));
    }
  });

  /**
   * GET /api/admin/bookings/lifecycle-counts
   * Get lifecycle counts per stage.
   */
  const getLifecycleCounts = asyncHandler(async (req, res, next) => {
    if (!ADMIN_ROLES.includes(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    const { data, error } = parseBookingQuery(req.query || {});
    if (error) {
      return res.status(400).json({
        success: false,
        message: error.message,
        data: null,
        details: error.details,
      });
    }

    const result = await queryService.getLifecycleCounts(data);
    return res.json({
      success: true,
      counts: result.counts,
    });
  });

  const getLifecycleSummary = asyncHandler(async (req, res, next) => {
    if (!ADMIN_ROLES.includes(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }
    const [lifecycleResult, financials] = await Promise.all([
      queryService.getLifecycleSummary({}),
      new CanonicalFinancialService().calculateGlobalFinancials(),
    ]);
    return res.json({
      success: true,
      counts: {
        ...lifecycleResult.counts,
        outstandingAmount: financials.totalCustomerDue || 0,
      },
    });
  });

  return {
    createBooking,
    getUserBookings,
    getMyBookings,
    getBooking,
    cancelBooking,
    acceptQuote,
    rejectQuote,
    trackBooking,
    listBookings,
    getLifecycleCounts,
    getLifecycleSummary,
  };
}

module.exports = { createBookingController };
