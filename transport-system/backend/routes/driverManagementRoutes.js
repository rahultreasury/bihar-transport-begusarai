/**
 * Driver Management Routes - Admin
 * Complete CRUD + Transactions + Vehicle Assignment + Timeline
 * Designed for market driver model (brokerage - no employee tracking)
 */

const express = require('express');
const { buildErrorPayload } = require('../utils/httpErrorPayload');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const { protect } = require('../middleware/auth');
const DriverManagementService = require('../services/DriverManagementService');

const driverService = new DriverManagementService();

// Middleware: Check admin access
const adminCheck = (req, res, next) => {
  if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
    return res.status(403).json({ success: false, message: 'Access denied. Admin only.' });
  }
  next();
};

// Validation error handler
const handleValidation = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ success: false, errors: errors.array() });
  }
  next();
};

/**
 * Central error → HTTP mapping for the driver-management endpoints.
 * Every branch maps a structured domain code; nothing returns 200 after a
 * failed write and no database detail is leaked to the caller.
 */
const handleDriverError = (res, error, fallbackMessage = 'Server error') => {
  console.error('Driver route error:', error.code || error.name, error.message);
  const code = error?.code || error?.errorCode;
  const explicitStatus = Number(error?.statusCode);

  // Structured 4xx errors from the canonical gate / mid-flight protection
  // carry their own status, code and blockers array.
  if (explicitStatus >= 400 && explicitStatus < 500) {
    return res.status(explicitStatus).json(buildErrorPayload(error, { fallbackCode: code || 'REQUEST_FAILED' }));
  }

  if (code === 'VALIDATION_ERROR') {
    return res.status(400).json(buildErrorPayload(error, { fallbackCode: 'VALIDATION_ERROR', fallbackMessage: 'Validation failed' }));
  }

  if (['DRIVER_NOT_FOUND', 'VEHICLE_NOT_FOUND'].includes(code)) {
    return res.status(404).json(buildErrorPayload(error, { fallbackMessage: 'Not found' }));
  }

  if (['OWNER_REQUIRED', 'OWNER_INVALID', 'OWNER_NOT_FOUND', 'OWNER_INACTIVE'].includes(code)) {
    return res.status(400).json(buildErrorPayload(error, { fallbackCode: code }));
  }

  if ([
    'DRIVER_ALREADY_EXISTS',
    'DRIVER_LICENSE_EXISTS',
    'VEHICLE_ALREADY_EXISTS',
    'DRIVER_HAS_ACTIVE_TRIP',
    'DRIVER_ON_TRIP',
    'DRIVER_INACTIVE',
    'DRIVER_DL_EXPIRED',
    'VEHICLE_ON_TRIP',
    'VEHICLE_INACTIVE',
    'VEHICLE_OWNER_MISMATCH',
    'VEHICLE_ALREADY_ASSIGNED',
    'VEHICLE_NOT_ASSIGNABLE',
    'DRIVER_PARTNER_MISMATCH',
    'ACTIVE_TRIP_PROTECTED',
    'HIRE_CONFLICT',
    'CONFLICT',
  ].includes(code)) {
    return res.status(409).json(buildErrorPayload(error, { fallbackCode: code || 'CONFLICT', fallbackMessage: 'Conflict' }));
  }

  if (error.code === 'P2002') {
    // Prisma P2002 is a unique-constraint violation. Only a `mobile` /
    // `license_number` target is a genuine duplicate-driver signal; an
    // owner_code/driver_code collision is an internal generation issue.
    const target = Array.isArray(error.meta?.target) ? error.meta.target : [];
    if (target.includes('mobile')) {
      return res.status(409).json({
        success: false,
        message: 'A driver with this mobile number already exists',
        errorCode: 'DRIVER_ALREADY_EXISTS',
      });
    }
    if (target.includes('license_number')) {
      return res.status(409).json({
        success: false,
        message: 'A driver with this licence number already exists',
        errorCode: 'DRIVER_LICENSE_EXISTS',
      });
    }
    return res.status(500).json({
      success: false,
      message: 'Could not complete the operation due to a conflicting unique value. Please try again.',
    });
  }

  return res.status(500).json(buildErrorPayload(error, { fallbackMessage }));
};

// ============================
// DASHBOARD STATS
// ============================

router.get('/stats', protect, adminCheck, async (req, res) => {
  try {
    const stats = await driverService.getDashboardStats();
    res.json({ success: true, data: stats });
  } catch (error) {
    console.error('Get driver stats error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// ============================
// VEHICLE ASSIGNMENT
// Must be defined BEFORE `/:id` param routes to avoid Express
// matching `vehicles` as a driver ID.
// ============================

// Get available vehicles for a specific driver
// Must be defined BEFORE `/:id` param routes to avoid Express
// matching `vehicles` as a driver ID.
router.get('/:driverId/vehicles/available', protect, adminCheck, async (req, res) => {
  try {
    const driverId = parseInt(req.params.driverId);
    if (isNaN(driverId)) {
      return res.status(400).json({ success: false, message: 'Invalid driver ID' });
    }
    const vehicles = await driverService.getAvailableVehicles(driverId);
    res.json({ success: true, data: vehicles });
  } catch (error) {
    return handleDriverError(res, error);
  }
});

// ============================
// DRIVER CRUD
// ============================

// List all drivers
router.get('/', protect, adminCheck, async (req, res) => {
  try {
    const result = await driverService.listDrivers(req.query);
    res.json({ success: true, data: result.drivers, pagination: result.pagination });
  } catch (error) {
    console.error('List drivers error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// List drivers with their vehicles (single endpoint for the Booking Details
// Assign Driver UX). MUST be declared before '/:id' so Express doesn't
// interpret 'vehicles' as a driver id.
// @query  page, limit, search, onlyAvailable=true
router.get('/drivers-with-vehicles', protect, adminCheck, async (req, res) => {
  try {
    const { page = 1, limit = 20, search = '', onlyAvailable = 'true' } = req.query;
    const result = await driverService.listDriversWithVehicles({
      page: parseInt(page),
      limit: parseInt(limit),
      search,
      onlyAvailable: onlyAvailable === 'true' || onlyAvailable === true,
    });
    res.json({ success: true, data: result.drivers, pagination: result.pagination });
  } catch (error) {
    console.error('List drivers with vehicles error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// Get driver profile
router.get('/:id', protect, adminCheck, async (req, res) => {
  try {
    const driverId = parseInt(req.params.id);
    if (isNaN(driverId)) return res.status(400).json({ success: false, message: 'Invalid driver ID' });

    const driver = await driverService.getDriverProfile(driverId);
    if (!driver) return res.status(404).json({ success: false, message: 'Driver not found' });

    res.json({ success: true, data: driver });
  } catch (error) {
    console.error('Get driver error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// Register new driver
router.post('/', protect, adminCheck, [
  body('driver_name').trim().notEmpty().withMessage('Driver name is required'),
  body('mobile').trim().notEmpty().withMessage('Mobile number is required')
    .matches(/^[6-9]\d{9}$/).withMessage('Enter a valid 10-digit mobile number'),
  // vehicle_type / vehicle_number are NOT columns on the Driver table.
  // They live on TransportVehicle and are reached via Driver.current_vehicle_id.
  // Accept them optionally for backward compatibility but never require them.
  body('vehicle_type').optional({ values: 'falsy' }).trim(),
  body('vehicle_number').optional({ values: 'falsy' }).trim()
    .matches(/^[A-Z]{2}\d{2}[A-Z]{1,2}\d{4}$/i).withMessage('Enter a valid vehicle number (e.g. BR09AB1234)'),
  body('license_number').trim().notEmpty().withMessage('Driving licence number is required'),
  // Phase 2: transport_owner_id is REQUIRED unless is_self_owner is true.
  // Phase 2.1: the Self-Owner path resolves/creates a DRIVER_OWNER from
  // the driver's mobile, so transport_owner_id can be omitted in that case.
  body('transport_owner_id').custom((value, { req }) => {
    const isSelf = req.body.is_self_owner === true ||
      req.body.is_self_owner === 'true' ||
      req.body.is_self_owner === 1 ||
      req.body.is_self_owner === '1';
    if (isSelf) {
      // Self-Owner: transport_owner_id must NOT be supplied (the backend
      // will resolve it). An explicit id is ignored but rejected so we
      // don't accidentally link to a wrong owner.
      if (value !== undefined && value !== null && value !== '') {
        throw new Error('transport_owner_id must not be supplied when is_self_owner is true.');
      }
      return true;
    }
    if (value === undefined || value === null || value === '') {
      throw new Error('Transport Owner is required. Every driver must belong to exactly one Transport Owner.');
    }
    const n = Number(value);
    if (!Number.isInteger(n) || n <= 0) {
      throw new Error('Transport Owner id must be a positive integer.');
    }
    return true;
  }),
  body('is_self_owner').optional({ values: 'falsy' }).custom((value) => {
    if (value === undefined || value === null || value === '') return true;
    return value === true || value === 'true' || value === 1 || value === '1' || value === false || value === 'false' || value === 0 || value === '0';
  }).withMessage('is_self_owner must be a boolean.'),
], handleValidation, async (req, res) => {
  try {
    const driver = await driverService.registerDriver(req.body);
    res.status(201).json({
      success: true,
      message: 'Driver registered successfully',
      data: { driver_id: driver.driver_id, driver_code: driver.driver_code, driver_name: driver.driver_name },
    });
  } catch (error) {
    return handleDriverError(res, error);
  }
});

// Update driver
router.put('/:id', protect, adminCheck, [
  body('vehicle_number').optional({ values: 'falsy' }).trim()
    .matches(/^[A-Z]{2}\d{2}[A-Z]{1,2}\d{4}$/i).withMessage('Enter a valid vehicle number (e.g. BR09AB1234)'),
  body('license_number').optional({ values: 'falsy' }).trim()
    .notEmpty().withMessage('Driving licence number cannot be empty'),
  // transport_owner_id: optional in updates BUT if supplied must be a
  // positive int. Setting it to null / '' is rejected at the validator
  // level so the rule "drivers always have an owner" holds.
  body('transport_owner_id')
    .optional({ values: 'falsy' })
    .custom((value) => {
      if (value === null || value === '' || value === undefined) {
        throw new Error('Cannot remove the Transport Owner from an existing Driver. Every driver must always have exactly one Transport Owner.');
      }
      if (!Number.isInteger(Number(value)) || Number(value) <= 0) {
        throw new Error('Transport Owner id must be a positive integer.');
      }
      return true;
    }),
], handleValidation, async (req, res) => {
  try {
    const driverId = parseInt(req.params.id);
    if (isNaN(driverId)) return res.status(400).json({ success: false, message: 'Invalid driver ID' });

    const driver = await driverService.updateDriver(driverId, req.body);
    res.json({ success: true, message: 'Driver updated successfully', data: driver });
  } catch (error) {
    return handleDriverError(res, error);
  }
});

// Bulk soft-delete drivers in a single request + transaction.
// MUST be declared BEFORE '/:id' so Express matches the 'bulk-delete' path.
router.post('/bulk-delete', protect, adminCheck, async (req, res) => {
  try {
    const { ids } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, message: 'ids must be a non-empty array' });
    }
    const result = await driverService.bulkDeleteDrivers(ids);
    res.json({ success: true, message: `${result.count} driver(s) marked as inactive`, deleted: result.count });
  } catch (error) {
    console.error('Bulk delete drivers error:', error);
    res.status(500).json({ success: false, message: error.message || 'Server error' });
  }
});

// Permanently delete driver (dependency-aware). Only returns success AFTER
// the database confirms the row is gone. Rejects with a structured error when
// the driver has active/protected operational dependencies.
router.delete('/:id', protect, adminCheck, async (req, res) => {
  try {
    const driverId = parseInt(req.params.id);
    if (isNaN(driverId)) return res.status(400).json({ success: false, message: 'Invalid driver ID' });

    const result = await driverService.permanentlyDeleteDriver(driverId, req.user?.user_id || null);

    // Archived (financial history retained) — not a hard delete.
    if (result && result.archived) {
      return res.json({
        success: true,
        message: 'Driver archived (financial records retained). Driver deactivated.',
        archived: true,
        data: { driver_id: driverId, status: 'inactive' },
      });
    }

    // Hard delete confirmed.
    res.json({ success: true, message: 'Driver deleted successfully.', data: { driver_id: driverId } });
  } catch (error) {
    console.error('Delete driver error:', error);
    // Structured rejection codes → 409 Conflict with a clear error object.
    const structuredCodes = [
      'DRIVER_HAS_ACTIVE_BOOKINGS',
      'DRIVER_HAS_ACTIVE_RESERVATION',
      'DRIVER_IS_ASSIGNED',
      'DRIVER_HAS_ACTIVE_DELIVERY',
      'DRIVER_NOT_FOUND',
      'DRIVER_DELETE_FAILED',
    ];
    if (structuredCodes.includes(error.code)) {
      const status = error.code === 'DRIVER_NOT_FOUND' ? 404 : 409;
      return res.status(status).json({
        success: false,
        error: { code: error.code, message: error.message, data: error.data || null },
      });
    }
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Server error' } });
  }
});

// Toggle driver status
router.patch('/:id/status', protect, adminCheck, async (req, res) => {
  try {
    const driverId = parseInt(req.params.id);
    if (isNaN(driverId)) return res.status(400).json({ success: false, message: 'Invalid driver ID' });

    const { status } = req.body;
    let driver;
    if (status && ['available', 'on_trip', 'inactive'].includes(status)) {
      driver = await driverService.updateDriver(driverId, { status });
    } else {
      driver = await driverService.toggleStatus(driverId);
    }

    res.json({ success: true, message: 'Driver status updated', data: { driver_id: driverId, status: driver.status } });
  } catch (error) {
    return handleDriverError(res, error);
  }
});

// ============================
// TRIPS
// ============================

router.get('/:id/trips', protect, adminCheck, async (req, res) => {
  try {
    const driverId = parseInt(req.params.id);
    if (isNaN(driverId)) return res.status(400).json({ success: false, message: 'Invalid driver ID' });

    const result = await driverService.getDriverTrips(driverId, req.query);
    res.json({ success: true, data: result.trips, revenue: result.revenue, totalDistance: result.totalDistance, pagination: result.pagination });
  } catch (error) {
    console.error('Get trips error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// ============================
// TRANSACTIONS / LEDGER
// ============================

// Record a transaction
router.post('/:id/transactions', protect, adminCheck, [
  body('transaction_type').isIn(['advance', 'trip_payment', 'fuel_expense', 'toll_expense', 'recovery', 'other_expense']).withMessage('Valid transaction type required'),
  body('amount').isFloat({ min: 0.01 }).withMessage('Amount must be greater than 0'),
], handleValidation, async (req, res) => {
  try {
    const driverId = parseInt(req.params.id);
    if (isNaN(driverId)) return res.status(400).json({ success: false, message: 'Invalid driver ID' });

    const transaction = await driverService.recordTransaction(driverId, {
      ...req.body,
      amount: parseFloat(req.body.amount),
      recorded_by: req.user.user_id,
      description: req.body.description || `${req.body.transaction_type.replace(/_/g, ' ')}`,
    });

    res.status(201).json({ success: true, message: 'Transaction recorded successfully', data: transaction });
  } catch (error) {
    console.error('Record transaction error:', error);
    res.status(500).json({ success: false, message: error.message || 'Server error' });
  }
});

// Get transaction history
router.get('/:id/transactions', protect, adminCheck, async (req, res) => {
  try {
    const driverId = parseInt(req.params.id);
    if (isNaN(driverId)) return res.status(400).json({ success: false, message: 'Invalid driver ID' });

    const result = await driverService.getDriverTransactions(driverId, req.query);
    res.json({ success: true, data: result.transactions, summary: result.summary, pagination: result.pagination });
  } catch (error) {
    console.error('Get transactions error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// ============================
// VEHICLE ASSIGNMENT
// ============================

// Assign vehicle to driver
router.post('/:id/assign-vehicle', protect, adminCheck, [
  body('vehicle_id').isInt({ min: 1 }).withMessage('Valid vehicle_id is required'),
], handleValidation, async (req, res) => {
  try {
    const driverId = parseInt(req.params.id);
    if (isNaN(driverId)) return res.status(400).json({ success: false, message: 'Invalid driver ID' });

    const result = await driverService.assignVehicle(driverId, req.body.vehicle_id, req.user?.user_id || null);
    res.json({ success: true, message: 'Vehicle assigned successfully', data: result });
  } catch (error) {
    return handleDriverError(res, error);
  }
});

// ============================
// TIMELINE
// ============================

router.get('/:id/timeline', protect, adminCheck, async (req, res) => {
  try {
    const driverId = parseInt(req.params.id);
    if (isNaN(driverId)) return res.status(400).json({ success: false, message: 'Invalid driver ID' });

    const timeline = await driverService.getDriverTimeline(driverId);
    res.json({ success: true, data: timeline });
  } catch (error) {
    console.error('Get timeline error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

module.exports = router;
