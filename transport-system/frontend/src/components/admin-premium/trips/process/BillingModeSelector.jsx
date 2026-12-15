/**
 * BillingModeSelector.jsx
 * ============================================================================
 * Modal to choose between Single Trip Bill and Multiple Trip Consolidated Bill.
 * Integrates with existing TripFinanceWorkspace.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { FileText, FileText as FileTextIcon, Plus, X, ChevronRight, Download, Share2 } from 'lucide-react';
import { consolidatedBillingAPI } from '../../../../services/api';
import { inr, fmtDate } from './dispatchAtoms';
import { SectionCard } from '../../ui';

function BillingModeSelector({
  open,
  trip,
  financials,
  onClose,
  onSingleTripBill,
  onConsolidatedBill,
}) {
  const [mode, setMode] = useState('single'); // 'single' | 'consolidated'
  const [loading, setLoading] = useState(false);
  const [consolidatedData, setConsolidatedData] = useState(null);

  // Reset mode when modal opens
  useEffect(() => {
    if (open) {
      setMode('single');
      setConsolidatedData(null);
    }
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white rounded-xl shadow-2xl w-full max-w-3xl mx-4 p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-text">Create Customer Bill</h2>
          <button className="rounded-lg hover:bg-slate-100 p-2 text-slate-400 transition" onClick={onClose}>
            <span className="sr-only">Close</span>
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        {/* Trip Context */}
        <div className="rounded-lg border border-border bg-slate-50 p-3 mb-4">
          <div className="grid grid-cols-2 gap-2 text-[12px]">
            <div><span className="block text-muted mb-1">Trip</span><span className="font-semibold">{trip?.trip_number || '—'}</span></div>
            <div><span className="block text-muted mb-1">Customer</span><span className="font-semibold">{financials?.clientName || '—'}</span></div>
            <div><span className="block text-muted mb-1">Customer Freight</span><span className="font-semibold text-amber-600">{inr(financials?.freight || 0)}</span></div>
            <div><span className="block text-muted mb-1">Outstanding Due</span><span className="font-semibold text-red-600">{inr(financials?.customerDue || 0)}</span></div>
          </div>
        </div>

        {/* Mode Selection */}
        <div className="mb-6">
          <p className="text-[13px] font-semibold text-text mb-3">Select Billing Format</p>
          
          <div className="grid grid-cols-2 gap-4">
            {/* Single Trip Bill */}
            <button
              type="button"
              onClick={() => setMode('single')}
              className={`rounded-xl border-2 p-4 transition ${mode === 'single' ? 'border-bt-orange bg-amber-50' : 'border-border hover:border-bt-orange'}`}
            >
              <div className="flex items-center gap-3">
                <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${mode === 'single' ? 'bg-bt-orange' : 'bg-slate-100'}`}>
                  <FileTextIcon className={`h-5 w-5 ${mode === 'single' ? 'text-white' : 'text-bt-navy'}`} strokeWidth={2.2} />
                </div>
                <div>
                  <p className="font-semibold text-bt-navy">Single Trip Bill</p>
                  <p className="text-[11px] text-muted">Bill of Supply for this trip only</p>
                </div>
              </div>
              <div className="mt-3 text-[11px] text-muted space-y-1">
                <p>• Invoice/Bill Number (auto-generated)</p>
                <p>• Trip details: LR/GR, Vehicle, Pickup/Drop</p>
                <p>• Freight, Loading, Unloading, Detention charges</p>
                <p>• GST treatment, Total, Amount in words</p>
              </div>
            </button>

            {/* Consolidated Bill */}
            <button
              type="button"
              onClick={() => setMode('consolidated')}
              className={`rounded-xl border-2 p-4 transition ${mode === 'consolidated' ? 'border-bt-orange bg-amber-50' : 'border-border hover:border-bt-orange'}`}
            >
              <div className="flex items-center gap-3">
                <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${mode === 'consolidated' ? 'bg-bt-orange' : 'bg-slate-100'}`}>
                  <FileText className={`h-5 w-5 ${mode === 'consolidated' ? 'text-white' : 'text-bt-navy'}`} strokeWidth={2.2} />
                  <Plus className={`h-4 w-4 ${mode === 'consolidated' ? 'text-white' : 'text-bt-navy'}`} />
                </div>
                <div>
                  <p className="font-semibold text-bt-navy">Multiple Trip Consolidated Bill</p>
                  <p className="text-[11px] text-muted">One invoice for multiple trips</p>
                </div>
              </div>
              <div className="mt-3 text-[11px] text-muted space-y-1">
                <p>• Select customer & billing period</p>
                <p>• Choose multiple eligible trips</p>
                <p>• Each trip as individual line item</p>
                <p>• Grand total with previous outstanding</p>
              </div>
            </button>
          </div>
        </div>

        {/* Consolidated Bill Options */}
        {mode === 'consolidated' && (
          <ConsolidatedBillBuilder
            trip={trip}
            financials={financials}
            onBack={() => setMode('single')}
            onGenerate={onConsolidatedBill}
            loading={loading}
          />
        )}

        {/* Single Trip Bill Action */}
        {mode === 'single' && (
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-border text-[13px] font-semibold text-text transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onSingleTripBill}
              className="px-4 py-2 rounded-lg bg-amber-600 text-[13px] font-bold text-white transition hover:bg-amber-700"
            >
              <FileTextIcon className="h-4 w-4 inline mr-1" strokeWidth={2.2} />
              Create Single Trip Bill
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * ConsolidatedBillBuilder - Step 2: Select trips for consolidated invoice
 */
function ConsolidatedBillBuilder({ trip, financials, onBack, onGenerate, loading }) {
  const [periodStart, setPeriodStart] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [periodEnd, setPeriodEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [search, setSearch] = useState('');
  const [selectedTrips, setSelectedTrips] = useState([]);
  const [eligibleTrips, setEligibleTrips] = useState([]);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState(null);

  const clientId = financials?.clientId || trip?.client_id;

  const fetchEligibleTrips = useCallback(async () => {
    if (!clientId) return;
    setFetching(true);
    setError(null);
    try {
      const res = await consolidatedBillingAPI.getEligibleTrips(clientId, {
        period_start: periodStart,
        period_end: periodEnd,
        search,
        limit: 100,
      });
      if (res.data?.success) {
        setEligibleTrips(res.data.data.trips || []);
      }
    } catch (err) {
      setError(err.message || 'Failed to load eligible trips');
    } finally {
      setFetching(false);
    }
  }, [clientId, periodStart, periodEnd, search]);

  useEffect(() => {
    const timer = setTimeout(fetchEligibleTrips, 300);
    return () => clearTimeout(timer);
  }, [fetchEligibleTrips]);

  const toggleTrip = (tripId) => {
    setSelectedTrips(prev => 
      prev.includes(tripId) 
        ? prev.filter(id => id !== tripId)
        : [...prev, tripId]
    );
  };

  const selectedTripsData = eligibleTrips.filter(t => selectedTrips.includes(t.tripId));
  const selectedCount = selectedTripsData.length;
  const selectedTotal = selectedTripsData.reduce((sum, t) => sum + t.freightAmount, 0);

  const handleGenerate = async () => {
    if (!selectedCount) return;
    const result = await onGenerate(selectedTrips, {
      periodStart,
      periodEnd,
    });
    return result;
  };

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="rounded-lg border border-border bg-slate-50 p-3">
        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-[0.1em] text-muted mb-1">Period Start</label>
            <input
              type="date"
              value={periodStart}
              onChange={(e) => setPeriodStart(e.target.value)}
              className="w-full rounded-lg border border-border px-2.5 py-1.5 text-[12px] focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-[0.1em] text-muted mb-1">Period End</label>
            <input
              type="date"
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
              className="w-full rounded-lg border border-border px-2.5 py-1.5 text-[12px] focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-[0.1em] text-muted mb-1">Search</label>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Trip, LR/GR, Route..."
              className="w-full rounded-lg border border-border px-2.5 py-1.5 text-[12px] focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={fetchEligibleTrips}
              disabled={fetching}
              className="w-full px-3 py-1.5 rounded-lg border border-border bg-white text-[12px] font-semibold text-text transition hover:bg-slate-50 disabled:opacity-50"
            >
              {fetching ? 'Loading…' : 'Refresh'}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800 text-[12px]">
          {error}
        </div>
      )}

      {/* Selection Summary */}
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-semibold text-amber-800">{selectedCount} trip(s) selected</p>
            <p className="text-[12px] text-amber-700">Total: {inr(selectedTotal)}</p>
          </div>
          {selectedCount > 0 && (
            <button
              type="button"
              onClick={handleGenerate}
              disabled={loading}
              className="px-4 py-2 rounded-lg bg-amber-600 text-[12.5px] font-bold text-white transition hover:bg-amber-700 disabled:opacity-50"
            >
              {loading ? 'Generating…' : 'Generate Consolidated Bill'}
            </button>
          )}
        </div>
      </div>

      {/* Trip Selection Table */}
      <div className="rounded-lg border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[11px]">
            <thead>
              <tr className="border-b border-border bg-slate-50">
                <th className="px-3 py-2 text-[10px] font-bold text-muted w-10">Select</th>
                <th className="px-3 py-2 text-[10px] font-bold text-muted">Trip</th>
                <th className="px-3 py-2 text-[10px] font-bold text-muted">Date</th>
                <th className="px-3 py-2 text-[10px] font-bold text-muted">LR/GR</th>
                <th className="px-3 py-2 text-[10px] font-bold text-muted">Route</th>
                <th className="px-3 py-2 text-[10px] font-bold text-muted">Vehicle</th>
                <th className="px-3 py-2 text-[10px] font-bold text-muted w-24">Freight</th>
              </tr>
            </thead>
            <tbody>
              {eligibleTrips.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-muted">
                    {fetching ? 'Loading eligible trips…' : 'No unbilled trips found for this period'}
                  </td>
                </tr>
              ) : (
                eligibleTrips.map((t) => (
                  <tr key={t.tripId} className={`border-b border-border hover:bg-slate-50/50 ${selectedTrips.includes(t.tripId) ? 'bg-amber-50' : ''}`}>
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={selectedTrips.includes(t.tripId)}
                        onChange={() => toggleTrip(t.tripId)}
                        className="h-4 w-4 rounded border-border text-amber-600 focus:ring-amber-500 cursor-pointer"
                      />
                    </td>
                    <td className="px-3 py-2 font-semibold text-bt-navy">{t.tripNumber}</td>
                    <td className="px-3 py-2 text-slate-600">{fmtDate(t.tripDate)}</td>
                    <td className="px-3 py-2 text-slate-600 font-mono text-[10px]">{t.lrGrNumber || '—'}</td>
                    <td className="px-3 py-2 text-slate-600">{t.pickupCity} → {t.dropCity}</td>
                    <td className="px-3 py-2 text-slate-600">{t.vehicleNumber || '—'}</td>
                    <td className="px-3 py-2 font-semibold text-amber-600">{inr(t.freightAmount)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Back Button */}
      <div className="pt-2 flex justify-start">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-white text-[12px] font-semibold text-text transition hover:bg-slate-50"
        >
          <X className="h-4 w-4" strokeWidth={2.2} />
          Back to Billing Options
        </button>
      </div>
    </div>
  );
}

export default BillingModeSelector;