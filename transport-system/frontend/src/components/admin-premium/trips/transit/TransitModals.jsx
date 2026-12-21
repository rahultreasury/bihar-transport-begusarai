/**
 * TransitModals.jsx
 * ---------------------------------------------------------------------------
 * All modal flows for the Transit workspace:
 *   • Report Incident / Resolve Incident / Change Vehicle — existing endpoints
 *     and payloads, unchanged.
 *   • Set ETA and Manual Location Check-in — optional hooks. The UI shows an
 *     honest error and never mutates local state if the backend hook is not
 *     deployed.
 */

import React, { useEffect, useState } from 'react';

import {
  ConfirmModal,
  ConfirmRow,
  Field,
  Notice,
  YesNo,
  inputClass,
} from '../process/dispatchAtoms';
import { CHANGE_REASONS, INCIDENT_TYPES, RESOLUTIONS } from './transitConstants';
import {
  formatDateTime,
  toDateTimeLocalValue,
} from './transitUtils';

const DEFAULT_INCIDENT_FORM = {
  incident_type: 'BREAKDOWN',
  description: '',
  location: '',
  vehicle_can_continue: null,
  expected_repair_at: '',
};

const DEFAULT_CHANGE_FORM = {
  reason: 'BREAKDOWN',
  remarks: '',
  location: '',
  new_vehicle_id: '',
  new_driver_id: '',
};

const DEFAULT_RESOLVE_FORM = {
  resolution: 'CONTINUED_SAME_VEHICLE',
  remarks: '',
};

function optionalHookError(message) {
  const error = new Error(message);
  error.response = { status: 501, data: { message } };
  return error;
}

async function lookupList(ops, method) {
  if (!ops || typeof ops[method] !== 'function') return [];
  try {
    const response = await ops[method]();
    const payload = response?.data?.data ?? response?.data ?? [];
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload.vehicles)) return payload.vehicles;
    if (Array.isArray(payload.drivers)) return payload.drivers;
    return [];
  } catch {
    return [];
  }
}

export default function TransitModals({
  tripId,
  ops,
  modal,
  transit,
  busy,
  run,
  onClose,
  actionError,
  expectedDelivery,
  onChangeVehicleFromIncident,
}) {
  const type = modal?.type || null;

  const [incidentForm, setIncidentForm] = useState(DEFAULT_INCIDENT_FORM);
  const [resolveForm, setResolveForm] = useState(DEFAULT_RESOLVE_FORM);
  const [changeForm, setChangeForm] = useState(DEFAULT_CHANGE_FORM);
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [etaValue, setEtaValue] = useState('');
  const [checkInForm, setCheckInForm] = useState({ location: '', remarks: '' });

  // Reset each form when its modal opens.
  useEffect(() => {
    if (type === 'incident') setIncidentForm(DEFAULT_INCIDENT_FORM);
    if (type === 'resolve') setResolveForm(DEFAULT_RESOLVE_FORM);
    if (type === 'change') setChangeForm(DEFAULT_CHANGE_FORM);
    if (type === 'eta') setEtaValue(toDateTimeLocalValue(expectedDelivery));
    if (type === 'checkin') setCheckInForm({ location: '', remarks: '' });
  }, [type, modal?.incident?.incident_id, modal?.incidentId, expectedDelivery]);

  // Load replacement resources from the existing vehicle-hire lookup endpoints.
  useEffect(() => {
    if (type !== 'change') return undefined;
    let cancelled = false;
    Promise.all([
      lookupList(ops, 'getLookupVehicles'),
      lookupList(ops, 'getLookupDrivers'),
    ]).then(([vehicleRows, driverRows]) => {
      if (cancelled) return;
      setVehicles(vehicleRows);
      setDrivers(driverRows);
    });
    return () => { cancelled = true; };
  }, [type, ops]);

  const errorNotice = actionError ? (
    <div className="mb-3">
      <Notice tone="danger">{actionError}</Notice>
    </div>
  ) : null;

  return (
    <>
      {/* ── REPORT INCIDENT ─────────────────────────────────────────────── */}
      <ConfirmModal
        open={type === 'incident'}
        title="Report Incident"
        confirmLabel="Report Incident"
        busyLabel="Reporting…"
        busy={busy === 'incident'}
        onCancel={onClose}
        onConfirm={async () => {
          const ok = await run('incident', () => ops.reportIncident(tripId, {
            incident_type: incidentForm.incident_type,
            description: incidentForm.description,
            location: incidentForm.location || undefined,
            vehicle_can_continue: incidentForm.vehicle_can_continue ?? undefined,
            expected_repair_at: incidentForm.expected_repair_at || undefined,
          }));
          if (ok) onClose();
        }}
      >
        {errorNotice}
        <div className="space-y-3">
          <Field label="Incident Type" required>
            <select
              value={incidentForm.incident_type}
              onChange={(e) => setIncidentForm({ ...incidentForm, incident_type: e.target.value })}
              className={inputClass}
            >
              {INCIDENT_TYPES.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
          </Field>
          <Field label="What happened" required>
            <textarea
              rows={3}
              value={incidentForm.description}
              onChange={(e) => setIncidentForm({ ...incidentForm, description: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="Location">
            <input
              value={incidentForm.location}
              onChange={(e) => setIncidentForm({ ...incidentForm, location: e.target.value })}
              className={inputClass}
            />
          </Field>
          {incidentForm.incident_type === 'BREAKDOWN' ? (
            <>
              <Field label="Vehicle can continue?">
                <YesNo
                  name="vehicle_can_continue"
                  value={incidentForm.vehicle_can_continue}
                  onChange={(value) => setIncidentForm({ ...incidentForm, vehicle_can_continue: value })}
                />
              </Field>
              <Field label="Expected repair time">
                <input
                  type="datetime-local"
                  value={incidentForm.expected_repair_at}
                  onChange={(e) => setIncidentForm({ ...incidentForm, expected_repair_at: e.target.value })}
                  className={inputClass}
                />
              </Field>
            </>
          ) : null}
          <Notice tone="info">
            This creates a permanent record on the trip. It is not a note and it cannot be typed over later.
          </Notice>
        </div>
      </ConfirmModal>

      {/* ── RESOLVE INCIDENT ────────────────────────────────────────────── */}
      <ConfirmModal
        open={type === 'resolve'}
        title="Resolve Incident"
        confirmLabel="Resolve"
        busyLabel="Saving…"
        busy={busy === 'resolve'}
        onCancel={onClose}
        onConfirm={async () => {
          const ok = await run('resolve', () => ops.resolveIncident(
            tripId,
            modal?.incident?.incident_id,
            resolveForm,
          ));
          if (ok) onClose();
        }}
      >
        {errorNotice}
        <div className="space-y-3">
          <Notice tone="info" title="The three ways out of an incident">
            <ul className="mt-1 list-disc pl-4">
              <li><strong>Continue With Same Vehicle</strong> — the load carries on as it is.</li>
              <li><strong>Wait for Repair</strong> — the incident stays open until the repair is done.</li>
              <li>
                <strong>Change Vehicle</strong> — record the change FIRST with
                {' '}
                <button
                  type="button"
                  className="font-semibold underline"
                  onClick={() => onChangeVehicleFromIncident?.(modal?.incident?.incident_id)}
                >
                  Change Vehicle
                </button>
                . The server refuses to close a breakdown this way until the replacement vehicle is
                actually on record.
              </li>
            </ul>
          </Notice>
          <Field label="Resolution" required>
            <select
              value={resolveForm.resolution}
              onChange={(e) => setResolveForm({ ...resolveForm, resolution: e.target.value })}
              className={inputClass}
            >
              {RESOLUTIONS.filter((item) => item.value !== 'VEHICLE_CHANGED').map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Remarks">
            <textarea
              rows={2}
              value={resolveForm.remarks}
              onChange={(e) => setResolveForm({ ...resolveForm, remarks: e.target.value })}
              className={inputClass}
            />
          </Field>
        </div>
      </ConfirmModal>

      {/* ── CHANGE VEHICLE ──────────────────────────────────────────────── */}
      <ConfirmModal
        open={type === 'change'}
        title="Change Vehicle"
        confirmLabel="Record Vehicle Change"
        busyLabel="Recording…"
        busy={busy === 'vehicle-change'}
        onCancel={onClose}
        onConfirm={async () => {
          const ok = await run('vehicle-change', () => ops.changeVehicle(tripId, {
            reason: changeForm.reason,
            remarks: changeForm.remarks,
            location: changeForm.location || undefined,
            new_vehicle_id: Number(changeForm.new_vehicle_id),
            new_driver_id: changeForm.new_driver_id ? Number(changeForm.new_driver_id) : undefined,
            incident_id: modal?.incidentId || undefined,
          }));
          if (ok) onClose();
        }}
      >
        {errorNotice}
        <ConfirmRow label="Current Vehicle" value={transit?.current_vehicle?.vehicle_number} />
        <ConfirmRow label="Current Driver" value={transit?.driver?.driver_name} />
        <div className="mt-3 space-y-3">
          <Field label="Reason" required>
            <select
              value={changeForm.reason}
              onChange={(e) => setChangeForm({ ...changeForm, reason: e.target.value })}
              className={inputClass}
            >
              {CHANGE_REASONS.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Replacement Vehicle" required>
            <select
              value={changeForm.new_vehicle_id}
              onChange={(e) => setChangeForm({ ...changeForm, new_vehicle_id: e.target.value })}
              className={inputClass}
            >
              <option value="">Select a vehicle…</option>
              {vehicles
                .filter((vehicle) => vehicle.vehicle_id !== transit?.current_vehicle?.vehicle_id)
                .map((vehicle) => (
                  <option key={vehicle.vehicle_id} value={vehicle.vehicle_id}>
                    {vehicle.vehicle_number}{vehicle.vehicle_type ? ` — ${vehicle.vehicle_type}` : ''}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Replacement Driver" hint="Leave blank to keep the current driver.">
            <select
              value={changeForm.new_driver_id}
              onChange={(e) => setChangeForm({ ...changeForm, new_driver_id: e.target.value })}
              className={inputClass}
            >
              <option value="">Keep current driver</option>
              {drivers.map((driver) => (
                <option key={driver.driver_id} value={driver.driver_id}>{driver.driver_name}</option>
              ))}
            </select>
          </Field>
          <Field label="Where did this happen?" required>
            <input
              value={changeForm.location}
              onChange={(e) => setChangeForm({ ...changeForm, location: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="What happened?" required>
            <textarea
              rows={2}
              value={changeForm.remarks}
              onChange={(e) => setChangeForm({ ...changeForm, remarks: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Notice tone="warn" title="The original vehicle is kept">
            This appends a change record. The vehicle dispatched with this consignment stays in the trip
            history permanently, and any e-way bill is flagged as needing amendment — which is not the same
            thing as the government paper having been updated.
          </Notice>
        </div>
      </ConfirmModal>

      {/* ── SET ETA (optional backend hook) ─────────────────────────────── */}
      <ConfirmModal
        open={type === 'eta'}
        title="Set Expected Delivery (ETA)"
        confirmLabel="Save ETA"
        busyLabel="Saving…"
        busy={busy === 'eta'}
        onCancel={onClose}
        onConfirm={async () => {
          if (!etaValue) return;
          const ok = await run('eta', () => {
            if (!ops || typeof ops.updateEta !== 'function') {
              return Promise.reject(optionalHookError('Set ETA is not enabled on this server yet. No ETA was changed.'));
            }
            return ops.updateEta(tripId, {
              expected_delivery_date: new Date(etaValue).toISOString(),
            });
          });
          if (ok) onClose();
        }}
      >
        {errorNotice}
        <div className="space-y-3">
          <ConfirmRow label="Current ETA" value={formatDateTime(expectedDelivery) || 'Not set'} />
          <Field label="Expected Delivery (ETA)" required>
            <input
              type="datetime-local"
              value={etaValue}
              onChange={(e) => setEtaValue(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Notice tone="info">
            Updating the ETA records the expected delivery time only. It does not change the trip status.
          </Notice>
        </div>
      </ConfirmModal>

      {/* ── MANUAL LOCATION CHECK-IN (optional backend hook) ────────────── */}
      <ConfirmModal
        open={type === 'checkin'}
        title="Manual Location Check-in"
        confirmLabel="Record Check-in"
        busyLabel="Recording…"
        busy={busy === 'checkin'}
        onCancel={onClose}
        onConfirm={async () => {
          const location = checkInForm.location.trim();
          if (!location) return;
          const ok = await run('checkin', () => {
            if (!ops || typeof ops.manualCheckIn !== 'function') {
              return Promise.reject(optionalHookError('Manual location check-in is not enabled on this server yet. No location was recorded.'));
            }
            return ops.manualCheckIn(tripId, {
              location,
              remarks: checkInForm.remarks.trim() || undefined,
            });
          });
          if (ok) onClose();
        }}
      >
        {errorNotice}
        <div className="space-y-3">
          <Field label="Location / landmark" required hint="Where was the vehicle last seen?">
            <input
              value={checkInForm.location}
              onChange={(e) => setCheckInForm({ ...checkInForm, location: e.target.value })}
              placeholder="e.g. NH-31 near Begusarai bypass"
              className={inputClass}
            />
          </Field>
          <Field label="Remarks">
            <textarea
              rows={2}
              value={checkInForm.remarks}
              onChange={(e) => setCheckInForm({ ...checkInForm, remarks: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Notice tone="warn" title="Manual check-in is not GPS">
            This records an operator-reported location, not a live GPS ping. Nothing is saved unless the
            server accepts the check-in.
          </Notice>
        </div>
      </ConfirmModal>
    </>
  );
}
