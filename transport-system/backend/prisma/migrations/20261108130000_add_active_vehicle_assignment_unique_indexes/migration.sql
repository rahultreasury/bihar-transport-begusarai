-- Enforce one active driver per vehicle and one active vehicle per driver.
--
-- `vehicle_assignments` is the assignment history table. The authoritative
-- live pointers are drivers.current_vehicle_id and transport_vehicles.driver_id;
-- both are always written in one transaction by DriverVehicleAssignmentService.
-- These partial unique indexes make duplicate active history rows impossible,
-- even under concurrent requests.
--
-- Partial (status = 'active') so historical rows are unlimited.
-- Idempotent: safe to apply more than once.

CREATE UNIQUE INDEX IF NOT EXISTS idx_vehicle_assignments_unique_active_vehicle
  ON vehicle_assignments (vehicle_id)
  WHERE status = 'active';

CREATE UNIQUE INDEX IF NOT EXISTS idx_vehicle_assignments_unique_active_driver
  ON vehicle_assignments (driver_id)
  WHERE status = 'active';

COMMENT ON INDEX idx_vehicle_assignments_unique_active_vehicle IS
  'One active driver assignment per vehicle (history rows stay unlimited)';

COMMENT ON INDEX idx_vehicle_assignments_unique_active_driver IS
  'One active vehicle assignment per driver (history rows stay unlimited)';
