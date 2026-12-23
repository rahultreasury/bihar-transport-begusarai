import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, FileText, Loader2, RefreshCw, X } from 'lucide-react';

import { adminAPI } from '../../../services/api';
import { formatPlate } from '../fleet/fleetUtils';
import { apiErrorDetails } from './ownerConsoleUtils';

const DOC_FIELDS = [
  { key: 'RC', label: 'RC', fullLabel: 'Registration Certificate', field: 'registration_date' },
  { key: 'INS', label: 'INS', fullLabel: 'Insurance', field: 'insurance_expiry' },
  { key: 'FIT', label: 'FIT', fullLabel: 'Fitness', field: 'fitness_expiry' },
  { key: 'PMT', label: 'PMT', fullLabel: 'Permit', field: 'permit_expiry' },
  { key: 'PUC', label: 'PUC', fullLabel: 'Pollution / PUCC', field: 'pollution_expiry' },
];

function toDateInput(raw) {
  if (raw === null || raw === undefined || raw === '') return '';
  const text = String(raw).trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const indian = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(text);
  if (indian) {
    return `${indian[3]}-${String(indian[2]).padStart(2, '0')}-${String(indian[1]).padStart(2, '0')}`;
  }
  return '';
}

function docStatusMeta(status) {
  const key = String(status || '').toLowerCase();
  if (key === 'valid') return { label: 'Valid', color: '#047857', bg: '#ECFDF5', border: '#A7F3D0' };
  if (key === 'expired') return { label: 'Expired', color: '#B91C1C', bg: '#FEF2F2', border: '#FECACA' };
  if (key === 'expiring' || key === 'expiring_soon') {
    return { label: 'Expiring soon', color: '#92400E', bg: '#FEF3C7', border: '#FDE68A' };
  }
  return { label: 'Missing', color: '#475569', bg: '#F1F5F9', border: '#CBD5E1' };
}

/**
 * Real document renewal form for an owned vehicle.
 *
 * Saves the new RC / insurance / fitness / permit / PUCC dates through the
 * existing `PUT /api/admin/vehicles/:id` route so canonical readiness and the
 * document matrix immediately recompute on the server.
 */
export default function VehicleDocumentRenewModal({ isOpen, vehicle, onClose, onSuccess }) {
  const [values, setValues] = useState({});
  const [initialValues, setInitialValues] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const matrixByKey = useMemo(() => {
    const source = Array.isArray(vehicle?.document_matrix)
      ? vehicle.document_matrix
      : (Array.isArray(vehicle?.readiness?.document_matrix) ? vehicle.readiness.document_matrix : []);
    const map = new Map();
    for (const doc of source) {
      if (doc?.key) map.set(String(doc.key).toUpperCase(), doc);
    }
    return map;
  }, [vehicle]);

  useEffect(() => {
    if (!isOpen || !vehicle) return;
    const next = {};
    for (const doc of DOC_FIELDS) {
      const fromMatrix = matrixByKey.get(doc.key)?.expiry_date;
      next[doc.field] = toDateInput(fromMatrix || vehicle[doc.field]);
    }
    setValues(next);
    setInitialValues(next);
    setError(null);
    setSaving(false);
  }, [isOpen, vehicle, matrixByKey]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !saving) onClose?.();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, saving, onClose]);

  const handleChange = useCallback((field, value) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    setError(null);
  }, []);

  const handleSubmit = useCallback(async (event) => {
    event.preventDefault();
    if (!vehicle?.vehicle_id || saving) return;
    const payload = {};
    for (const doc of DOC_FIELDS) {
      const next = String(values[doc.field] || '').trim();
      const previous = String(initialValues[doc.field] || '').trim();
      if (next === previous || next === '') continue;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(next)) {
        setError({ message: `${doc.fullLabel} date must be a valid date (YYYY-MM-DD).` });
        return;
      }
      payload[doc.field] = next;
    }
    if (Object.keys(payload).length === 0) {
      setError({ message: 'Enter at least one new document date before saving.' });
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await adminAPI.updateVehicle(vehicle.vehicle_id, payload);
      const data = res?.data || {};
      if (data.success === false) {
        throw { response: { data, status: res?.status } };
      }
      onSuccess?.(data, `Documents updated for ${formatPlate(vehicle.vehicle_number)}.`);
      onClose?.();
    } catch (err) {
      setError(apiErrorDetails(err, 'Could not update vehicle documents'));
    } finally {
      setSaving(false);
    }
  }, [vehicle, saving, values, initialValues, onSuccess, onClose]);

  if (!isOpen || !vehicle) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" role="presentation">
      <button
        type="button"
        aria-label="Close document renewal dialog"
        className="absolute inset-0 h-full w-full cursor-default bg-[#0F172A]/45"
        onClick={() => { if (!saving) onClose?.(); }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="vehicle-doc-renew-title"
        className="relative flex max-h-[92vh] w-full min-w-0 max-w-lg flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#E2E8F0] px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 items-start gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#DC2626]">
              <FileText className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h3 id="vehicle-doc-renew-title" className="text-[15px] font-bold leading-tight text-[#0F172A]">
                Renew / Update Documents
              </h3>
              <p className="mt-0.5 truncate font-mono text-[11px] font-bold text-[#2563EB]">
                {formatPlate(vehicle.vehicle_number)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => { if (!saving) onClose?.(); }}
            aria-label="Close"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="min-h-0 flex-1 overflow-y-auto">
          <div className="space-y-3 px-4 py-4 sm:px-5">
            <p className="text-[12px] leading-relaxed text-[#475569]">
              Enter the updated expiry or registration dates. Saving writes to the live vehicle
              record and recomputes readiness and compliance immediately.
            </p>

            {error ? (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5" role="alert">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B91C1C]" />
                  <div className="min-w-0">
                    <p className="break-words text-[11.5px] font-semibold leading-snug text-[#991B1B]">
                      {error.message}
                    </p>
                    {error.requestId ? (
                      <p className="mt-0.5 font-mono text-[10px] text-[#B91C1C]/80">
                        Request ID: {error.requestId}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            <div className="space-y-2.5">
              {DOC_FIELDS.map((doc) => {
                const currentStatus = matrixByKey.get(doc.key)?.status;
                const statusMeta = docStatusMeta(currentStatus);
                const fieldId = `doc-renew-${doc.field}`;
                return (
                  <div
                    key={doc.key}
                    className="flex flex-col gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <label htmlFor={fieldId} className="min-w-0">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#0F172A]">
                          {doc.key}
                        </span>
                        <span className="text-[10.5px] text-[#64748B]">{doc.fullLabel}</span>
                        {currentStatus ? (
                          <span
                            className="inline-flex items-center rounded-full border px-1.5 py-0.5 text-[9px] font-bold leading-none"
                            style={{
                              backgroundColor: statusMeta.bg,
                              borderColor: statusMeta.border,
                              color: statusMeta.color,
                            }}
                          >
                            {statusMeta.label}
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 block text-[10px] text-[#94A3B8]">
                        {doc.key === 'RC' ? 'Registration date' : 'Expiry date'}
                      </span>
                    </label>
                    <input
                      id={fieldId}
                      type="date"
                      value={values[doc.field] || ''}
                      onChange={(e) => handleChange(doc.field, e.target.value)}
                      disabled={saving}
                      className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[12px] font-medium text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-4 focus:ring-[#2563EB]/10 disabled:opacity-60 sm:w-[165px]"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-[#E2E8F0] px-4 py-3 sm:flex-row sm:justify-end sm:px-5">
            <button
              type="button"
              onClick={() => { if (!saving) onClose?.(); }}
              disabled={saving}
              className="inline-flex h-9 items-center justify-center rounded-[10px] border border-[#CBD5E1] bg-white px-4 text-[12px] font-semibold text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] bg-[#0B1E3B] px-4 text-[12px] font-bold text-white hover:bg-[#14325B] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
