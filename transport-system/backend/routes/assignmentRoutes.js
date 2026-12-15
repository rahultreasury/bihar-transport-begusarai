/**
 * assignmentRoutes.js
 * ---------------------------------------------------------------------------
 * Unified Driver <-> Vehicle assignment API.
 *
 * Mounted at /api/admin/assignments (BEFORE the catch-all /api/admin router).
 *
 * Endpoints
 *   GET  /available-drivers?vehicleId=...
 *   GET  /available-vehicles?driverId=...
 *   GET  /filter-options
 *   GET  /?driverId=&vehicleId=&status=
 *   POST /
 *   GET  /:id
 *   POST /:id/unassign
 */

'use strict';

const express = require('express');
const router = express.Router();

const { protect, isDatabaseConnectionError } = require('../middleware/auth');
const DriverVehicleAssignmentService = require('../services/DriverVehicleAssignmentService');

const assignmentService = new DriverVehicleAssignmentService();

const NOT_FOUND_CODES = new Set([
  'NOT_FOUND',
  'VEHICLE_NOT_FOUND',
  'DRIVER_NOT_FOUND',
  'ASSIGNMENT_NOT_FOUND',
]);

const CONFLICT_CODES = new Set([
  'VEHICLE_ALREADY_ASSIGNED',
  'VEHICLE_NOT_ASSIGNABLE',
  'VEHICLE_DRIVER_CONFLICT',
  'VEHICLE_HAS_ACTIVE_TRIP',
  'VEHICLE_HAS_ACTIVE_BOOKING',
  'VEHICLE_HAS_ACTIVE_HIRE',
  'DRIVER_ALREADY_ASSIGNED',
  'DRIVER_INACTIVE',
  'DRIVER_NOT_AVAILABLE',
  'DRIVER_HAS_ACTIVE_TRIP',
  'DRIVER_HAS_ACTIVE_BOOKING',
  'DRIVER_HAS_ACTIVE_HIRE',
  'DRIVER_OWNER_MISSING',
  'VEHICLE_OWNER_MISSING',
  'OWNER_REVIEW_REQUIRED',
  'OWNER_OVERRIDE_FORBIDDEN',
  'DRIVER_OWNER_MISMATCH',
  'DRIVER_PARTNER_MISMATCH',
  'ASSIGNMENT_NOT_ACTIVE',
  'ACTIVE_TRIP_PROTECTED',
  'ACTIVE_BOOKING_PROTECTED',
  'ACTIVE_HIRE_PROTECTED',
  'ASSIGNMENT_CONFLICT',
]);

function adminCheck(req, res, next) {
  if (req.user?.role === 'admin' || req.user?.role === 'super_admin') {
    return next();
  }
  return res.status(403).json({ success: false, message: 'Access denied. Admin only.' });
}

function sendError(res, error, context) {
  const code = error?.code || error?.errorCode;
  const statusCode = Number(error?.statusCode);

  // Operational/domain errors are safe to surface with their message.
  if (statusCode >= 400 && statusCode < 500) {
    return res.status(statusCode).json({
      success: false,
      message: error.message,
      errorCode: code || 'REQUEST_FAILED',
      ...(error.data ? { data: error.data } : {}),
    });
  }

  if (NOT_FOUND_CODES.has(code) || error?.name === 'NotFoundError') {
    return res.status(404).json({
      success: false,
      message: error.message || 'Not found',
      errorCode: code || 'NOT_FOUND',
      ...(error.data ? { data: error.data } : {}),
    });
  }

  if (CONFLICT_CODES.has(code) || error?.name === 'ConflictError') {
    return res.status(409).json({
      success: false,
      message: error.message || 'Conflict',
      errorCode: code || 'CONFLICT',
      ...(error.data ? { data: error.data } : {}),
    });
  }

  if (code === 'VALIDATION_ERROR' || error?.name === 'ValidationError') {
    return res.status(400).json({
      success: false,
      message: error.message || 'Validation failed',
      errorCode: 'VALIDATION_ERROR',
    });
  }

  if (code === 'P2025') {
    return res.status(404).json({
      success: false,
      message: 'Record not found',
      errorCode: 'NOT_FOUND',
    });
  }

  if (code === 'P2002') {
    return res.status(409).json({
      success: false,
      message: 'Another active assignment already exists for this driver or vehicle.',
      errorCode: 'ASSIGNMENT_CONFLICT',
    });
  }

  if (isDatabaseConnectionError(error)) {
    return res.status(503).json({
      success: false,
      message: 'Database temporarily unavailable. Please try again shortly.',
      errorCode: 'SERVICE_UNAVAILABLE',
    });
  }

  // Log the technical cause server-side; never leak a stack trace to the UI.
  console.error(
    `[assignments] ${context} failed:`,
    code || error?.name || 'Error',
    error?.message,
    error?.stack
  );
  return res.status(500).json({
    success: false,
    message: 'Unable to complete the assignment request. Please try again.',
    errorCode: 'INTERNAL_ERROR',
  });
}

router.use(protect, adminCheck);

// @route   GET /api/admin/assignments/filter-options
// @desc    Real DB values for the owner/type filter controls
router.get('/filter-options', async (req, res) => {
  try {
    const data = await assignmentService.getFilterOptions();
    res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error, 'filter-options');
  }
});

// @route   GET /api/admin/assignments/available-drivers?vehicleId=...
// @desc    Drivers eligible for a selected vehicle (server-side search/pagination)
router.get('/available-drivers', async (req, res) => {
  try {
    const result = await assignmentService.getAvailableDrivers({
      vehicleId: req.query.vehicleId ?? req.query.vehicle_id,
      page: req.query.page,
      limit: req.query.limit,
      search: req.query.search,
      owner_id: req.query.owner_id ?? req.query.ownerId,
      status: req.query.status,
      type: req.query.type,
      section: req.query.section,
      include_incompatible: req.query.include_incompatible ?? req.query.includeIncompatible,
      viewer: {
        userId: req.user?.user_id ?? null,
        role: req.user?.role ?? null,
      },
    });
    res.json({ success: true, ...result });
  } catch (error) {
    return sendError(res, error, 'available-drivers');
  }
});

// @route   GET /api/admin/assignments/available-vehicles?driverId=...
// @desc    Vehicles eligible for a selected driver (server-side search/pagination)
router.get('/available-vehicles', async (req, res) => {
  try {
    const result = await assignmentService.getAvailableVehicles({
      driverId: req.query.driverId ?? req.query.driver_id,
      page: req.query.page,
      limit: req.query.limit,
      search: req.query.search,
      owner_id: req.query.owner_id ?? req.query.ownerId,
      type: req.query.type,
      status: req.query.status,
      section: req.query.section,
      include_incompatible: req.query.include_incompatible ?? req.query.includeIncompatible,
      viewer: {
        userId: req.user?.user_id ?? null,
        role: req.user?.role ?? null,
      },
    });
    res.json({ success: true, ...result });
  } catch (error) {
    return sendError(res, error, 'available-vehicles');
  }
});

// @route   GET /api/admin/assignments
// @desc    Assignment history / active assignment lookup
router.get('/', async (req, res) => {
  try {
    const result = await assignmentService.listAssignments({
      driverId: req.query.driverId ?? req.query.driver_id,
      vehicleId: req.query.vehicleId ?? req.query.vehicle_id,
      status: req.query.status,
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json({ success: true, ...result });
  } catch (error) {
    return sendError(res, error, 'list');
  }
});

// @route   POST /api/admin/assignments
// @desc    Atomically assign a driver to a vehicle
router.post('/', async (req, res) => {
  try {
    const driverId = req.body?.driverId ?? req.body?.driver_id;
    const vehicleId = req.body?.vehicleId ?? req.body?.vehicle_id;
    const ownerOverride =
      req.body?.owner_override ?? req.body?.ownerOverride ?? false;
    const ownerOverrideReason =
      req.body?.owner_override_reason ?? req.body?.ownerOverrideReason ?? null;

    const result = await assignmentService.createAssignment({
      driverId,
      vehicleId,
      assignedBy: req.user?.user_id ?? null,
      notes: req.body?.notes ?? null,
      ownerOverride,
      ownerOverrideReason,
      viewer: {
        userId: req.user?.user_id ?? null,
        role: req.user?.role ?? null,
      },
      auditContext: {
        ipAddress: req.ip || req.socket?.remoteAddress || null,
        userAgent: req.get?.('user-agent') || req.headers?.['user-agent'] || null,
      },
    });

    res.json({
      success: true,
      message: result.alreadyAssigned
        ? 'Driver is already assigned to this vehicle.'
        : result.ownerOverride
          ? 'Driver assigned to vehicle with a recorded ownerless override.'
          : 'Driver assigned to vehicle successfully.',
      data: result,
      alreadyAssigned: Boolean(result.alreadyAssigned),
      ownerWarning: result.ownerWarning || null,
      ownerOverride: Boolean(result.ownerOverride),
    });
  } catch (error) {
    return sendError(res, error, 'create');
  }
});

// @route   GET /api/admin/assignments/:id
router.get('/:id', async (req, res) => {
  try {
    const data = await assignmentService.getAssignment(req.params.id);
    res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error, 'detail');
  }
});

// @route   POST /api/admin/assignments/:id/unassign
router.post('/:id/unassign', async (req, res) => {
  try {
    const result = await assignmentService.unassign(
      req.params.id,
      req.user?.user_id ?? null
    );
    res.json({
      success: true,
      message: 'Driver unassigned from vehicle successfully.',
      data: result,
    });
  } catch (error) {
    return sendError(res, error, 'unassign');
  }
});

module.exports = router;
