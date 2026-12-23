import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Link2,
  RefreshCw,
  ShieldAlert,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import { adminAPI } from '../../../services/api';
import {
  driverDisplayName,
  driverReadiness,
  formatMobile,
  formatPlate,
  getErrorMessage,
  normalizeMobile,
  ownerDisplayName,
  ownerRefOfDriver,
  ownerRefOfVehicle,
  readinessMeta,
  readinessRank,
  sameOwner,
  vehicleReadiness,
  vehicleSizeLabel,
  vehicleTypeLabel,
} from './fleetUtils';

/**
 * Owner-aware pairing workbench.
 *
 * mode = 'vehicles' → pair free drivers to vehicles that need a driver
 * mode = 'drivers'  → pair free vehicles to drivers that need a vehicle
 *
 * Same-owner matches are ranked first (owner_id, then normalised mobile, then
 * normalised owner name). Cross-owner candidates are shown tagged but cannot be
 * submitted because the server rejects cross-owner assignments. "Pair All Exact
 * Matches" submits sequentially and reports the outcome for EVERY item.
 */
export default function QuickPairModal({
  isOpen,
  onClose,
  mode = 'vehicles',
  focusIds = [],
  seedVehicles = [],
  seedDrivers = [],
  onCompleted,
}) {
  const isVehicleMode = mode === 'vehicles';
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [overrides, setOverrides] = useState({});
  const [usedCandidates, setUsedCandidates] = useState({});
  const [pairedTargets, setPairedTargets] = useState({});
  const [results, setResults] = useState([]);
  const [busyKey, setBusyKey] = useState(null);
  const [pairingAll, setPairingAll] = useState(false);
  const [actionError, setActionError] = useState('');
  const requestRef = useRef(0);
  const seedVehiclesRef = useRef(seedVehicles);
  const seedDriversRef = useRef(seedDrivers);

  // Keep the latest parent rows available to manual refreshes without making
  // `loadAll` change identity on every parent render. A new seed array is a
  // routine result of `onCompleted` refreshing the page; it must never re-run
  // the open-effect and wipe the pairing report/selection progress.
  useEffect(() => {
    seedVehiclesRef.current = seedVehicles;
    seedDriversRef.current = seedDrivers;
  }, [seedVehicles, seedDrivers]);

  const focusKey = Array.isArray(focusIds) ? focusIds.map(String).sort().join(',') : '';
  const focusSet = useMemo(
    () => new Set((Array.isArray(focusIds) ? focusIds : []).map(String)),
    [focusKey] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const mergeById = (primary, extra, idKey) => {
    const map = new Map();
    for (const row of [...(Array.isArray(primary) ? primary : []), ...(Array.isArray(extra) ? extra : [])]) {
      if (!row || row[idKey] == null) continue;
      const key = String(row[idKey]);
      if (!map.has(key)) map.set(key, row);
    }
    return Array.from(map.values());
  };

  const loadAll = useCallback(async () => {
    const reqId = ++requestRef.current;
    setLoading(true);
    setLoadError('');
    try {
      const settled = await Promise.allSettled([
        adminAPI.getVehicles({ limit: 100, page: 1, status: 'NEEDS_DRIVER' }),
        adminAPI.getVehicles({ limit: 100, page: 1, status: 'DOC_ALERT' }),
        adminAPI.getDrivers({ limit: 100, page: 1, status: 'no_vehicle' }),
        adminAPI.getDrivers({ limit: 100, page: 1, status: 'doc_alert' }),
      ]);
      if (reqId !== requestRef.current) return;
      const ok = settled.filter((s) => s.status === 'fulfilled');
      if (ok.length === 0) {
        throw settled[0]?.reason || new Error('Could not load fleet resources');
      }
      const read = (idx) => {
        const res = settled[idx];
        if (res.status !== 'fulfilled') return [];
        const payload = res.value?.data;
        return payload?.success && Array.isArray(payload.data) ? payload.data : [];
      };
      const seededVehicles = Array.isArray(seedVehiclesRef.current) ? seedVehiclesRef.current : [];
      const seededDrivers = Array.isArray(seedDriversRef.current) ? seedDriversRef.current : [];
      setVehicles(mergeById(mergeById(read(0), read(1), 'vehicle_id'), seededVehicles, 'vehicle_id'));
      setDrivers(mergeById(mergeById(read(2), read(3), 'driver_id'), seededDrivers, 'driver_id'));
    } catch (err) {
      if (reqId !== requestRef.current) return;
      setLoadError(getErrorMessage(err, 'Could not load pairing candidates'));
    } finally {
      if (reqId === requestRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setOverrides({});
    setUsedCandidates({});
    setPairedTargets({});
    setResults([]);
    setActionError('');
    setBusyKey(null);
    setPairingAll(false);
    setVehicles(Array.isArray(seedVehiclesRef.current) ? seedVehiclesRef.current : []);
    setDrivers(Array.isArray(seedDriversRef.current) ? seedDriversRef.current : []);
    loadAll();
    // Only an explicit open / mode / focus-target change starts a new session.
    // Seed refreshes from the parent must preserve in-flight report state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, mode, focusKey, loadAll]);

  // Escape closes when not mid-request.
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape' && !pairingAll && !busyKey) onClose?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, pairingAll, busyKey, onClose]);

  /* ── Build targets and ranked candidate matches ───────────────────────── */

  const targets = useMemo(() => {
    if (isVehicleMode) {
      const list = [];
      for (const vehicle of vehicles) {
        if (!vehicle || vehicle.vehicle_id == null) continue;
        const id = String(vehicle.vehicle_id);
        const readiness = vehicleReadiness(vehicle);
        const inactive = readiness.state === 'INACTIVE' || readiness.is_active === false;
        const onTrip = readiness.on_trip || readiness.state === 'ON_TRIP';
        const hasDriver = readiness.has_driver;
        const inFocus = focusSet.size > 0 && focusSet.has(id);
        if (focusSet.size > 0 && !inFocus) continue;
        if (!inFocus && (inactive || hasDriver)) continue;
        const blockedReason = inactive
          ? 'Inactive — reactivate before pairing'
          : onTrip
            ? 'On an active trip — complete or cancel it before pairing'
            : hasDriver
              ? 'Driver already paired — unassign the current driver before re-pairing'
              : null;
        list.push({
          key: `v-${id}`,
          id,
          type: 'vehicle',
          row: vehicle,
          label: `${formatPlate(vehicle.vehicle_number)}${vehicle.vehicle_type ? ` · ${vehicleTypeLabel(vehicle.vehicle_type)}` : ''}`,
          sub: [ownerDisplayName(vehicle), formatMobile(vehicle.owner_mobile || vehicle.owner_phone || vehicle.owner?.mobile)].filter(Boolean).join(' · '),
          ownerRef: ownerRefOfVehicle(vehicle),
          readiness,
          blockedReason,
        });
      }
      return list.sort((a, b) => readinessRank(a.readiness.state, 'vehicle') - readinessRank(b.readiness.state, 'vehicle'));
    }

    const list = [];
    for (const driver of drivers) {
      if (!driver || driver.driver_id == null) continue;
      const id = String(driver.driver_id);
      const readiness = driverReadiness(driver);
      const inactive = readiness.state === 'INACTIVE' || readiness.is_active === false;
      const onTrip = readiness.on_trip || readiness.state === 'ON_TRIP';
      const hasVehicle = readiness.has_vehicle;
      const inFocus = focusSet.size > 0 && focusSet.has(id);
      if (focusSet.size > 0 && !inFocus) continue;
      if (!inFocus && (inactive || hasVehicle)) continue;
      const blockedReason = inactive
        ? 'Inactive — reactivate before pairing'
        : onTrip
          ? 'On an active trip — complete or cancel it before pairing'
          : hasVehicle
            ? 'Vehicle already paired — unassign the current vehicle before re-pairing'
            : null;
      list.push({
        key: `d-${id}`,
        id,
        type: 'driver',
        row: driver,
        label: `${driverDisplayName(driver) || '—'}${driver.driver_code ? ` · ${driver.driver_code}` : ''}`,
        sub: [ownerDisplayName(driver), formatMobile(driver.mobile)].filter(Boolean).join(' · '),
        ownerRef: ownerRefOfDriver(driver),
        readiness,
        blockedReason,
      });
    }
    return list.sort((a, b) => readinessRank(a.readiness.state, 'driver') - readinessRank(b.readiness.state, 'driver'));
  }, [isVehicleMode, vehicles, drivers, focusSet]);

  const candidates = useMemo(() => {
    if (isVehicleMode) {
      const out = [];
      for (const driver of drivers) {
        if (!driver || driver.driver_id == null) continue;
        if (driver.current_vehicle_id != null || driver.currentVehicle?.vehicle_id != null) continue;
        const readiness = driverReadiness(driver);
        if (readiness.state === 'INACTIVE' || readiness.is_active === false) continue;
        if (readiness.on_trip || readiness.state === 'ON_TRIP') continue;
        if (readiness.has_vehicle) continue;
        if (readiness.state === 'READY_TO_HIRE') continue;
        const warnings = collectWarnings(readiness, 'driver');
        out.push({
          id: String(driver.driver_id),
          type: 'driver',
          row: driver,
          label: `${driverDisplayName(driver) || '—'}${driver.mobile ? ` · ${formatMobile(driver.mobile)}` : ''}`,
          ownerRef: ownerRefOfDriver(driver),
          readiness,
          warnings,
          warningCount: warnings.length,
        });
      }
      return out;
    }

    const out = [];
    for (const vehicle of vehicles) {
      if (!vehicle || vehicle.vehicle_id == null) continue;
      if (vehicle.driver_id != null || vehicle.driver?.driver_id != null) continue;
      const readiness = vehicleReadiness(vehicle);
      if (readiness.state === 'INACTIVE' || readiness.is_active === false) continue;
      if (readiness.on_trip || readiness.state === 'ON_TRIP') continue;
      if (readiness.has_driver) continue;
      const status = String(vehicle.current_status || '').toLowerCase();
      if (['on_trip', 'assigned', 'maintenance', 'off_road', 'inactive'].includes(status)) continue;
      const warnings = collectWarnings(readiness, 'vehicle');
      out.push({
        id: String(vehicle.vehicle_id),
        type: 'vehicle',
        row: vehicle,
        label: `${formatPlate(vehicle.vehicle_number)}${vehicle.vehicle_type ? ` · ${vehicleTypeLabel(vehicle.vehicle_type)}` : ''}${vehicleSizeLabel(vehicle) ? ` · ${vehicleSizeLabel(vehicle)}` : ''}`,
        ownerRef: ownerRefOfVehicle(vehicle),
        readiness,
        warnings,
        warningCount: warnings.length,
      });
    }
    return out;
  }, [isVehicleMode, vehicles, drivers]);

  const matchesByTarget = useMemo(() => {
    const map = {};
    for (const target of targets) {
      const scored = candidates
        .filter((candidate) => !usedCandidates[candidate.id])
        .map((candidate) => {
          const isSame = sameOwner(target.ownerRef, candidate.ownerRef);
          const candidateWarnings = candidate.warnings || [];
          const targetWarnings = collectWarnings(target.readiness, target.type);
          return {
            candidate,
            sameOwner: isSame,
            tag: isSame ? 'Same owner' : 'Cross-owner',
            warnings: candidateWarnings,
            targetWarnings,
            warningCount: candidateWarnings.length,
          };
        })
        .sort((a, b) => {
          if (a.sameOwner !== b.sameOwner) return a.sameOwner ? -1 : 1;
          if (a.warningCount !== b.warningCount) return a.warningCount - b.warningCount;
          return a.candidate.label.localeCompare(b.candidate.label, 'en', { numeric: true });
        });
      map[target.key] = scored;
    }
    return map;
  }, [targets, candidates, usedCandidates]);

  const effectiveCandidateFor = useCallback((target) => {
    const scored = matchesByTarget[target.key] || [];
    const overrideId = overrides[target.key];
    if (overrideId) {
      const found = scored.find((s) => s.candidate.id === overrideId);
      if (found) return found;
    }
    return scored.find((s) => s.sameOwner) || null;
  }, [matchesByTarget, overrides]);

  const pendingTargets = targets.filter((t) => !pairedTargets[t.key]);

  const exactMatches = useMemo(() => {
    const list = [];
    // A free candidate can only fill one target per batch — without this guard
    // two pending rows could pick the same top match and Pair All would
    // silently re-assign the candidate away from the first row.
    const claimed = new Set();
    for (const target of pendingTargets) {
      if (target.blockedReason) continue;
      const scored = matchesByTarget[target.key] || [];
      const overrideId = overrides[target.key] ? String(overrides[target.key]) : null;
      let match = null;
      if (overrideId) {
        const override = scored.find((s) => s.candidate.id === overrideId && !claimed.has(s.candidate.id));
        if (override && override.sameOwner) match = override;
      }
      if (!match) {
        match = scored.find((s) => s.sameOwner && !claimed.has(s.candidate.id)) || null;
      }
      if (match) {
        claimed.add(match.candidate.id);
        list.push({ target, match });
      }
    }
    return list;
  }, [pendingTargets, matchesByTarget, overrides]);

  /* ── Pairing execution ────────────────────────────────────────────────── */

  const callPairApi = async (target, candidate) => {
    if (isVehicleMode) {
      return adminAPI.assignDriverToVehicle(Number(target.id), Number(candidate.id));
    }
    return adminAPI.assignVehicleToDriver(Number(target.id), Number(candidate.id));
  };

  const runSinglePair = async (target, match) => {
    if (!match || !match.candidate) return;
    if (!match.sameOwner) {
      setActionError('Cross-owner pairing is not allowed. Pick a same-owner candidate.');
      return;
    }
    setActionError('');
    setBusyKey(target.key);
    try {
      const response = await callPairApi(target, match.candidate);
      if (response?.data?.success === false) {
        throw new Error(response.data.message || 'Pairing failed');
      }
      const entry = {
        key: `${target.key}-${Date.now()}`,
        targetLabel: target.label,
        candidateLabel: match.candidate.label,
        ok: true,
        message: response?.data?.message || 'Paired successfully',
      };
      setResults((prev) => [entry, ...prev]);
      setUsedCandidates((prev) => ({ ...prev, [match.candidate.id]: true }));
      setPairedTargets((prev) => ({ ...prev, [target.key]: true }));
      setOverrides((prev) => {
        const next = { ...prev };
        for (const key of Object.keys(next)) {
          if (String(next[key]) === String(match.candidate.id)) delete next[key];
        }
        return next;
      });
      onCompleted?.();
    } catch (err) {
      const entry = {
        key: `${target.key}-${Date.now()}`,
        targetLabel: target.label,
        candidateLabel: match.candidate.label,
        ok: false,
        message: getErrorMessage(err, 'Pairing failed'),
      };
      setResults((prev) => [entry, ...prev]);
    } finally {
      setBusyKey(null);
    }
  };

  const runPairAll = async () => {
    const batch = exactMatches.map((item) => ({ target: item.target, match: item.match }));
    if (batch.length === 0) {
      setActionError('No same-owner exact matches are available to pair.');
      return;
    }
    setActionError('');
    setPairingAll(true);
    const batchResults = [];
    let successCount = 0;
    for (const { target, match } of batch) {
      setBusyKey(target.key);
      try {
        const response = await callPairApi(target, match.candidate);
        if (response?.data?.success === false) {
          throw new Error(response.data.message || 'Pairing failed');
        }
        successCount += 1;
        batchResults.push({
          key: `${target.key}-${Date.now()}`,
          targetLabel: target.label,
          candidateLabel: match.candidate.label,
          ok: true,
          message: response?.data?.message || 'Paired successfully',
        });
        setUsedCandidates((prev) => ({ ...prev, [match.candidate.id]: true }));
        setPairedTargets((prev) => ({ ...prev, [target.key]: true }));
      } catch (err) {
        batchResults.push({
          key: `${target.key}-${Date.now()}`,
          targetLabel: target.label,
          candidateLabel: match.candidate.label,
          ok: false,
          message: getErrorMessage(err, 'Pairing failed'),
        });
        // A failed candidate remains available for a manual retry.
      }
    }
    setResults((prev) => [...batchResults.reverse(), ...prev]);
    setBusyKey(null);
    setPairingAll(false);
    if (successCount > 0) onCompleted?.();
  };

  if (!isOpen) return null;

  const totalLabel = isVehicleMode ? 'vehicles need a driver' : 'drivers need a vehicle';
  const candidateLabel = isVehicleMode ? 'free driver' : 'free vehicle';
  const busy = Boolean(busyKey) || pairingAll;

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center p-0 sm:items-center sm:p-4" role="presentation">
      <button
        type="button"
        className="absolute inset-0 h-full w-full cursor-default bg-[#0B1E3B]/55 backdrop-blur-[2px]"
        onClick={() => { if (!busy) onClose?.(); }}
        aria-label="Close quick pair"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-pair-title"
        className="relative flex max-h-[94vh] w-full flex-col overflow-hidden rounded-t-2xl border border-[#E2E8F0] bg-white shadow-[0_30px_80px_-20px_rgba(11,30,59,0.5)] sm:max-h-[88vh] sm:max-w-3xl sm:rounded-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] bg-gradient-to-r from-[#0B1E3B] to-[#14325B] px-4 py-4 text-white sm:px-5">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[#FCD34D] ring-1 ring-inset ring-white/15">
              <Link2 className="h-4 w-4" strokeWidth={2.2} />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#93C5FD]">Owner-aware pairing</p>
              <h2 id="quick-pair-title" className="mt-0.5 text-[17px] font-bold tracking-[-0.01em]">
                Quick Pair — {isVehicleMode ? 'Vehicles with Drivers' : 'Drivers with Vehicles'}
              </h2>
              <p className="mt-1 text-[12px] text-slate-300">
                Same-owner free matches rank first. Cross-owner suggestions are tagged and cannot be assigned.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Summary strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F1F5F9] bg-[#F8FAFC] px-4 py-2.5 sm:px-5">
          <p className="text-[12px] font-medium text-[#334155]">
            {loading ? (
              <span className="inline-flex items-center gap-1.5 text-[#64748B]">
                <RefreshCw className="h-3 w-3 animate-spin" /> Loading pairing candidates…
              </span>
            ) : (
              <>
                <span className="font-bold tabular-nums text-[#0F172A]">{pendingTargets.length}</span> {totalLabel}
                <span className="mx-1.5 text-[#CBD5E1]">·</span>
                <span className="font-bold tabular-nums text-[#0F172A]">{candidates.filter((c) => !usedCandidates[c.id]).length}</span> {candidateLabel}{candidates.length === 1 ? '' : 's'} available
              </>
            )}
          </p>
          <button
            type="button"
            onClick={loadAll}
            disabled={loading || busy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[#475569] transition-colors hover:border-[#CBD5E1] hover:text-[#0F172A] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5">
          {actionError ? (
            <div className="mb-3 flex items-start gap-2 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] px-3 py-2.5 text-[12px] font-medium text-[#92400E]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{actionError}</span>
            </div>
          ) : null}

          {results.length > 0 ? (
            <div className="mb-4 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11.5px] font-bold uppercase tracking-[0.08em] text-[#475569]">Pairing report</p>
                <div className="flex items-center gap-2 text-[11px] font-semibold tabular-nums">
                  <span className="text-[#047857]">{results.filter((r) => r.ok).length} paired</span>
                  <span className="text-[#CBD5E1]">·</span>
                  <span className="text-[#B91C1C]">{results.filter((r) => !r.ok).length} failed</span>
                </div>
              </div>
              <ul className="mt-2 max-h-40 space-y-1.5 overflow-y-auto">
                {results.map((result) => (
                  <li
                    key={result.key}
                    className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-[11.5px] ${
                      result.ok
                        ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
                        : 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
                    }`}
                  >
                    {result.ok
                      ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      : <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold">{result.targetLabel}</span>
                      <span className="mx-1">→</span>
                      <span className="font-semibold">{result.candidateLabel}</span>
                      <span className="block text-[10.5px] opacity-80">{result.message}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {loadError ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-6 text-center">
              <AlertTriangle className="h-5 w-5 text-[#B91C1C]" />
              <p className="text-[12.5px] font-medium text-[#B91C1C]">{loadError}</p>
              <button
                type="button"
                onClick={loadAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#B91C1C]"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry
              </button>
            </div>
          ) : loading && targets.length === 0 ? (
            <div className="space-y-2.5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="rounded-xl border border-[#E2E8F0] p-4">
                  <div className="h-4 w-44 animate-pulse rounded bg-slate-100" />
                  <div className="mt-2 h-3 w-56 animate-pulse rounded bg-slate-100" />
                  <div className="mt-3 h-9 w-full animate-pulse rounded-lg bg-slate-100" />
                </div>
              ))}
            </div>
          ) : pendingTargets.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#10B981]">
                <Check className="h-6 w-6" strokeWidth={2.4} />
              </span>
              <p className="mt-3 text-[14px] font-semibold text-[#0F172A]">
                {targets.length > 0 ? 'All items processed' : 'Nothing needs pairing right now'}
              </p>
              <p className="mt-1 max-w-sm text-[12px] text-[#64748B]">
                {targets.length > 0
                  ? 'Every item in this batch has been handled. Review the pairing report above.'
                  : isVehicleMode
                    ? 'There are no active vehicles waiting for a driver in this selection.'
                    : 'There are no active drivers waiting for a vehicle in this selection.'}
              </p>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {pendingTargets.map((target) => {
                const scored = matchesByTarget[target.key] || [];
                const match = effectiveCandidateFor(target);
                const sameOwnerMatches = scored.filter((s) => s.sameOwner);
                const crossOwnerMatches = scored.filter((s) => !s.sameOwner);
                const meta = readinessMeta(target.readiness.state, target.type);
                const targetWarnings = collectWarnings(target.readiness, target.type);
                const busyThis = busyKey === target.key;
                const canPair = !target.blockedReason && match && match.sameOwner && !busy;
                return (
                  <li
                    key={target.key}
                    className={`rounded-2xl border p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-4 ${
                      target.blockedReason
                        ? 'border-[#FECACA] bg-[#FFFBFB]'
                        : 'border-[#E2E8F0] bg-white'
                    }`}
                  >
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      {/* Target */}
                      <div className="min-w-0 lg:w-[42%]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-[13px] font-bold text-[#0F172A] ${target.type === 'vehicle' ? 'font-mono tracking-[0.02em]' : ''}`}
                          >
                            {target.label}
                          </span>
                          <span
                            className="inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-bold leading-none"
                            style={{ backgroundColor: meta.bg, borderColor: meta.border, color: meta.text }}
                          >
                            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: meta.dot }} />
                            {target.readiness?.state_label || meta.label}
                          </span>
                        </div>
                        {target.sub ? <p className="mt-1 truncate text-[11.5px] text-[#64748B]">{target.sub}</p> : null}
                        {targetWarnings.length ? (
                          <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-1">
                            {targetWarnings.map((warning, idx) => (
                              <span
                                key={`${warning.label}-${idx}`}
                                className={`inline-flex items-center gap-1 text-[10px] font-semibold ${
                                  warning.tone === 'red' ? 'text-[#B91C1C]' : 'text-[#92400E]'
                                }`}
                              >
                                <AlertTriangle className="h-2.5 w-2.5" />
                                {warning.label}
                              </span>
                            ))}
                          </div>
                        ) : null}
                        {target.blockedReason ? (
                          <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2 py-1 text-[11px] font-semibold text-[#B91C1C]">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            {target.blockedReason}
                          </p>
                        ) : null}
                      </div>

                      {/* Match selector + action */}
                      <div className="min-w-0 flex-1">
                        {target.blockedReason ? (
                          <p className="text-[11.5px] text-[#94A3B8]">Pairing is disabled for this resource.</p>
                        ) : scored.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2.5 text-[12px] text-[#64748B]">
                            {loading
                              ? `Loading available ${candidateLabel}s…`
                              : `No ${candidateLabel} is available right now.`}
                          </div>
                        ) : (
                          <>
                            <label className="block text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#64748B]" htmlFor={`pair-${target.key}`}>
                              Ranked {candidateLabel} matches
                            </label>
                            <div className="mt-1 flex flex-col gap-2 sm:flex-row sm:items-center">
                              <select
                                id={`pair-${target.key}`}
                                value={match ? match.candidate.id : ''}
                                disabled={busy}
                                onChange={(event) => {
                                  const nextId = event.target.value;
                                  setOverrides((prev) => ({ ...prev, [target.key]: nextId }));
                                }}
                                className="h-9 min-w-0 flex-1 rounded-[10px] border border-[#CBD5E1] bg-white px-2.5 text-[12px] font-medium text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-4 focus:ring-[#2563EB]/10 disabled:opacity-60"
                              >
                                {!match ? <option value="">Choose a {candidateLabel}…</option> : null}
                                {sameOwnerMatches.length > 0 ? (
                                  <optgroup label="Same owner — assignable">
                                    {sameOwnerMatches.map((s) => (
                                      <option key={s.candidate.id} value={s.candidate.id}>
                                        {s.candidate.label}{s.warnings.length ? ` · ⚠ ${s.warnings[0].label}` : ''}
                                      </option>
                                    ))}
                                  </optgroup>
                                ) : null}
                                {crossOwnerMatches.length > 0 ? (
                                  <optgroup label="Cross-owner — not assignable">
                                    {crossOwnerMatches.map((s) => (
                                      <option key={s.candidate.id} value={s.candidate.id} disabled>
                                        {s.candidate.label} · Cross-owner
                                      </option>
                                    ))}
                                  </optgroup>
                                ) : null}
                              </select>
                              <button
                                type="button"
                                disabled={!canPair}
                                onClick={() => runSinglePair(target, match)}
                                className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-[10px] bg-[#0B1E3B] px-3.5 text-[12px] font-bold text-white transition-colors hover:bg-[#14325B] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                              >
                                {busyThis ? (
                                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                                ) : (
                                  <UserPlus className="h-3.5 w-3.5" />
                                )}
                                Pair
                              </button>
                            </div>

                            {match ? (
                              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9.5px] font-bold ${
                                    match.sameOwner
                                      ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
                                      : 'border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]'
                                  }`}
                                >
                                  {match.tag}
                                </span>
                                {match.candidate.ownerRef?.name ? (
                                  <span className="truncate text-[10.5px] text-[#64748B]">
                                    Owner: {match.candidate.ownerRef.name}
                                  </span>
                                ) : null}
                                {!match.sameOwner ? (
                                  <span className="text-[10.5px] font-semibold text-[#B91C1C]">
                                    Different owner — server will reject this assignment.
                                  </span>
                                ) : null}
                              </div>
                            ) : (
                              <p className="mt-1.5 text-[11px] font-medium text-[#92400E]">
                                No same-owner {candidateLabel} found. Cross-owner options are shown but cannot be assigned.
                              </p>
                            )}

                            {match && [...(match.warnings || [])].length > 0 ? (
                              <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-1">
                                {match.warnings.map((warning, idx) => (
                                  <span
                                    key={`${warning.label}-${idx}`}
                                    className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                                      warning.tone === 'red'
                                        ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                                        : 'border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]'
                                    }`}
                                  >
                                    <AlertTriangle className="h-2.5 w-2.5" />
                                    {warning.label}
                                  </span>
                                ))}
                              </div>
                            ) : null}
                          </>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-col gap-2 border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <p className="text-[11.5px] tabular-nums text-[#64748B]">
            {loading ? (
              <span className="inline-flex items-center gap-1.5">
                <RefreshCw className="h-3 w-3 animate-spin" /> Checking same-owner matches…
              </span>
            ) : (
              <>
                <span className="font-bold text-[#0F172A]">{exactMatches.length}</span> same-owner exact match{exactMatches.length === 1 ? '' : 'es'} ready to pair
              </>
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="inline-flex h-9 items-center justify-center rounded-[10px] border border-[#CBD5E1] bg-white px-3.5 text-[12px] font-semibold text-[#334155] transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              Close
            </button>
            <button
              type="button"
              disabled={busy || exactMatches.length === 0}
              onClick={runPairAll}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] bg-[#F59E0B] px-3.5 text-[12px] font-bold text-[#0B1E3B] shadow-[0_4px_12px_-4px_rgba(245,158,11,0.65)] transition-colors hover:bg-[#D97706] hover:text-white disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
            >
              {pairingAll ? (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#0B1E3B]/30 border-t-[#0B1E3B]" />
              ) : (
                <Link2 className="h-3.5 w-3.5" />
              )}
              Pair All Exact Matches
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function collectWarnings(readiness, type) {
  const out = [];
  if (!readiness) return out;
  if (type === 'driver') {
    const dl = readiness.dl || {};
    const st = String(dl.status || '').toUpperCase();
    if (st === 'EXPIRED' || readiness.dl_alert) {
      if (st === 'EXPIRED') out.push({ tone: 'red', label: 'DL expired' });
      else if (st === 'NOT_RECORDED') out.push({ tone: 'amber', label: 'DL details not recorded' });
    } else if (st === 'EXPIRING_SOON') {
      out.push({ tone: 'amber', label: dl.days_remaining != null ? `DL expires in ${dl.days_remaining} day${dl.days_remaining === 1 ? '' : 's'}` : 'DL expiring soon' });
    }
    return out;
  }
  const expired = Array.isArray(readiness.expired_critical) ? readiness.expired_critical : [];
  const expiring = Array.isArray(readiness.expiring_soon) ? readiness.expiring_soon : [];
  for (const doc of expired.slice(0, 2)) {
    out.push({ tone: 'red', label: `${doc.label?.replace(' Expiry', '') || doc.key} expired` });
  }
  for (const doc of expiring.slice(0, 2)) {
    out.push({
      tone: 'amber',
      label: doc.days_remaining != null
        ? `${doc.label?.replace(' Expiry', '') || doc.key} expires in ${doc.days_remaining} day${doc.days_remaining === 1 ? '' : 's'}`
        : `${doc.label?.replace(' Expiry', '') || doc.key} expiring soon`,
    });
  }
  if (expired.length === 0 && expiring.length === 0) {
    const reasons = Array.isArray(readiness.readiness_reasons) ? readiness.readiness_reasons : [];
    for (const reason of reasons) {
      if ((reason?.tone === 'red' || reason?.tone === 'amber') && out.length < 2) {
        out.push({ tone: reason.tone, label: reason.label });
      }
    }
  }
  return out;
}

export { QuickPairModal };
