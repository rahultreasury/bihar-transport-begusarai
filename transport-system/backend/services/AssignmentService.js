/**
 * AssignmentService
 * ---------------------------------------------------------------------------
 * Backward-compatible facade over DriverVehicleAssignmentService.
 *
 * Historically this class contained a second, divergent copy of the
 * assignment transaction. It now delegates every write to the canonical
 * service so the old driver-centric / vehicle-centric routes cannot drift
 * from the unified workspace.
 */

'use strict';

const DriverVehicleAssignmentService = require('./DriverVehicleAssignmentService');

class AssignmentService {
  constructor(service = null) {
    this.service = service || new DriverVehicleAssignmentService();
  }

  /**
   * Assign a driver to a vehicle (vehicle-centric compatibility wrapper).
   */
  async assignDriverToVehicle(vehicleId, driverId, assignedBy = null) {
    return await this.service.createAssignment({
      driverId: Number(driverId),
      vehicleId: Number(vehicleId),
      assignedBy,
    });
  }

  /**
   * Assign a vehicle to a driver (driver-centric compatibility wrapper).
   */
  async assignVehicleToDriver(driverId, vehicleId, assignedBy = null) {
    return await this.service.createAssignment({
      driverId: Number(driverId),
      vehicleId: Number(vehicleId),
      assignedBy,
    });
  }

  /**
   * Compatibility helpers used by older callers.
   */
  async getAvailableDrivers(vehicleId, filters = {}) {
    return this.service.getAvailableDrivers({ vehicleId, ...filters });
  }

  async getAvailableVehicles(driverId, filters = {}) {
    return this.service.getAvailableVehicles({ driverId, ...filters });
  }

  async unassign(assignmentId, assignedBy = null) {
    return this.service.unassign(assignmentId, assignedBy);
  }

  async unassignByVehicle(vehicleId) {
    return this.service.unassignByVehicle(vehicleId);
  }
}

module.exports = AssignmentService;
