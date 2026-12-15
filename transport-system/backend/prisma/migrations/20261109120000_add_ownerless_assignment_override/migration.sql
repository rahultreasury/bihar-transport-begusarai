-- Ownerless assignment override audit fields.
--
-- These columns record an explicit, authorised exception when a vehicle or
-- driver has no transport owner. They NEVER change transport_vehicles.owner_id
-- or drivers.transport_owner_id; ownership remains NULL until a separate,
-- authorised ownership correction is made.
--
-- Backward compatible: existing assignment history rows default to false /
-- NULL and keep their original meaning.

ALTER TABLE vehicle_assignments
  ADD COLUMN IF NOT EXISTS owner_override boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS owner_override_reason text,
  ADD COLUMN IF NOT EXISTS owner_override_by integer,
  ADD COLUMN IF NOT EXISTS owner_override_at timestamp(3) without time zone;

-- Partial index: overrides are exceptional, so only index the rows that
-- actually carry an override.
CREATE INDEX IF NOT EXISTS idx_veh_assign_owner_override
  ON vehicle_assignments (owner_override)
  WHERE owner_override = true;

COMMENT ON COLUMN vehicle_assignments.owner_override IS
  'True when a System Administrator explicitly approved an ownerless assignment. Ownership fields are not modified.';
COMMENT ON COLUMN vehicle_assignments.owner_override_reason IS
  'Mandatory written reason supplied by the authorising System Administrator.';
COMMENT ON COLUMN vehicle_assignments.owner_override_by IS
  'Admin id that authorised the ownerless override.';
COMMENT ON COLUMN vehicle_assignments.owner_override_at IS
  'Timestamp of the ownerless override authorisation.';
