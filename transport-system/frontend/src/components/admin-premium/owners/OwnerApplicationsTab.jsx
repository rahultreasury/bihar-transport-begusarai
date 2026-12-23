import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  Phone,
  RefreshCw,
  X,
} from 'lucide-react';

import { adminAPI } from '../../../services/api';
import { LoadingSkeleton } from '../ui/LoadingSkeleton';
import {
  apiErrorDetails,
  applicationTypeLabel,
  formatDate,
  formatMobile,
} from './ownerConsoleUtils';

const PAGE_SIZE = 12;
const STATUS_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'all', label: 'All Statuses' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
];
const TYPE_OPTIONS = [
  { value: 'all', label: 'All Types' },
  { value: 'vehicle_owner', label: 'Vendor Owner' },
  { value: 'transport_owner', label: 'Vendor Owner (legacy transport type)' },
  { value: 'driver_owner', label: 'Driver-Owner' },
];

function statusMeta(status) {
  const key = String(status || '').toLowerCase();
  if (key === 'pending') return { label: 'Pending', bg: '#FEF3C7', border: '#FDE68A', text: '#92400E' };
  if (key === 'approved') return { label: 'Approved', bg: '#ECFDF5', border: '#A7F3D0', text: '#047857' };
  if (key === 'rejected') return { label: 'Rejected', bg: '#FEF2F2', border: '#FECACA', text: '#B91C1C' };
  return { label: key ? key.replace(/_/g, ' ') : 'Unknown', bg: '#F1F5F9', border: '#E2E8F0', text: '#475569' };
}

function FullNameOf(app) {
  const name = `${app?.first_name || ''} ${app?.last_name || ''}`.trim();
  return name || app?.company_name || 'Unnamed applicant';
}

export default function OwnerApplicationsTab({ onToast, onDataChanged, onCount }) {
  const [applications, setApplications] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: PAGE_SIZE, total: 0, pages: 1 });
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('pending');
  const [typeFilter, setTypeFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const loadedOnceRef = useRef(false);
  const requestRef = useRef(0);

  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewAction, setReviewAction] = useState(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [reviewError, setReviewError] = useState(null);
  const [reviewing, setReviewing] = useState(false);

  const fetchApplications = useCallback(async ({ targetPage = 1, silent = false } = {}) => {
    const reqId = ++requestRef.current;
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const params = {
        page: targetPage,
        limit: PAGE_SIZE,
        status: statusFilter !== 'all' ? statusFilter : undefined,
        partnership_type: typeFilter !== 'all' ? typeFilter : undefined,
      };
      const res = await adminAPI.getPartnerApplications(params);
      const payload = res?.data || {};
      if (!payload.success) {
        throw { response: { data: payload, status: res?.status } };
      }
      if (reqId !== requestRef.current) return;
      setApplications(Array.isArray(payload.data) ? payload.data : []);
      const nextPagination = payload.pagination || { page: targetPage, limit: PAGE_SIZE, total: 0, pages: 1 };
      setPagination(nextPagination);
      if (statusFilter === 'pending' && typeFilter === 'all') {
        onCount?.(Number(nextPagination.total) || 0);
      }
    } catch (err) {
      if (reqId !== requestRef.current) return;
      setError(apiErrorDetails(err, 'Failed to load partner applications'));
    } finally {
      if (reqId === requestRef.current) {
        setLoading(false);
        setRefreshing(false);
        loadedOnceRef.current = true;
      }
    }
  }, [statusFilter, typeFilter, onCount]);

  useEffect(() => {
    fetchApplications({ targetPage: page, silent: loadedOnceRef.current });
  }, [fetchApplications, page]); // eslint-disable-line react-hooks/exhaustive-deps

  const openReview = (app, action) => {
    setReviewTarget(app);
    setReviewAction(action);
    setReviewNotes('');
    setReviewError(null);
  };

  const closeReview = () => {
    if (reviewing) return;
    setReviewTarget(null);
    setReviewAction(null);
    setReviewNotes('');
    setReviewError(null);
  };

  const submitReview = async () => {
    if (!reviewTarget || !reviewAction || reviewing) return;
    if (reviewAction === 'reject' && !reviewNotes.trim()) {
      setReviewError({ message: 'A rejection reason is required.', status: null, code: 'VALIDATION_ERROR', requestId: null });
      return;
    }
    setReviewing(true);
    setReviewError(null);
    try {
      const payload = reviewAction === 'approve'
        ? { admin_notes: reviewNotes.trim() || undefined }
        : { rejection_reason: reviewNotes.trim() };
      const res = reviewAction === 'approve'
        ? await adminAPI.approvePartnerApplication(reviewTarget.application_id, payload)
        : await adminAPI.rejectPartnerApplication(reviewTarget.application_id, payload);
      const data = res?.data || {};
      if (!data.success) {
        throw { response: { data, status: res?.status } };
      }
      onToast?.(reviewAction === 'approve' ? 'Partner application approved.' : 'Partner application rejected.', 'success');
      setReviewing(false);
      setReviewTarget(null);
      setReviewAction(null);
      setReviewNotes('');
      setReviewError(null);
      await fetchApplications({ targetPage: page, silent: true });
      onDataChanged?.();
    } catch (err) {
      const details = apiErrorDetails(err, reviewAction === 'approve' ? 'Could not approve application' : 'Could not reject application');
      const raw = err?.response?.data;
      if (Array.isArray(raw?.errors) && raw.errors.length > 0) {
        const text = raw.errors.map((e) => e?.msg || e?.message).filter(Boolean).join(' ');
        if (text) details.message = `${details.message} ${text}`;
      } else if (Array.isArray(raw?.details) && raw.details.length > 0) {
        details.message = `${details.message} ${raw.details.join(' ')}`;
      }
      setReviewError(details);
      setReviewing(false);
    }
  };

  const pages = Math.max(1, Number(pagination.pages) || 1);
  const total = Number(pagination.total) || 0;
  const showInitialSkeleton = loading && applications.length === 0;
  const hasFilters = statusFilter !== 'all' || typeFilter !== 'all';

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-[18px] font-bold leading-tight tracking-[-0.02em] text-[#0F172A]">Partner Applications</h2>
          <p className="mt-0.5 text-[12px] leading-relaxed text-[#64748B]">
            Review real partner applications from /api/admin/partner-applications. Approval runs the existing backend flow that creates the partner user account, plus a Vendor Owner record for Vendor Owner applications.
          </p>
        </div>
        <button
          type="button"
          onClick={() => fetchApplications({ targetPage: page, silent: loadedOnceRef.current })}
          disabled={loading || refreshing}
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-[10px] border border-[#CBD5E1] bg-white px-3 text-[12px] font-semibold text-[#334155] transition-colors hover:border-[#94A3B8] hover:bg-[#F8FAFC] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <section className="min-w-0 rounded-2xl border border-[#E2E8F0] bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="h-9 rounded-[10px] border border-[#CBD5E1] bg-white px-2.5 text-[12px] font-medium text-[#334155] focus:border-[#2563EB] focus:outline-none"
            aria-label="Filter applications by status"
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
          <select
            value={typeFilter}
            onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }}
            className="h-9 rounded-[10px] border border-[#CBD5E1] bg-white px-2.5 text-[12px] font-medium text-[#334155] focus:border-[#2563EB] focus:outline-none"
            aria-label="Filter applications by type"
          >
            {TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
          {hasFilters ? (
            <button
              type="button"
              onClick={() => { setStatusFilter('all'); setTypeFilter('all'); setPage(1); }}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-[12px] font-semibold text-[#475569] hover:border-[#CBD5E1]"
            >
              <X className="h-3.5 w-3.5" /> Clear
            </button>
          ) : null}
          <span className="ml-auto text-[11px] tabular-nums text-[#64748B]">
            {total.toLocaleString('en-IN')} application{total === 1 ? '' : 's'}
          </span>
        </div>
      </section>

      {error && applications.length > 0 ? (
        <div className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-3" role="alert">
          <div className="flex min-w-0 items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" />
            <div className="min-w-0">
              <p className="break-words text-[12px] font-semibold leading-snug text-[#991B1B]">
                Failed to refresh applications: {error.message}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-[#B91C1C]/85">
                {error.status ? <span>HTTP {error.status}</span> : null}
                {error.code ? <span>Code: {error.code}</span> : null}
                {error.requestId ? <span className="font-mono">Request ID: {error.requestId}</span> : null}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => fetchApplications({ targetPage: page, silent: true })}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-white px-2.5 text-[11px] font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
          >
            <RefreshCw className="h-3 w-3" /> Retry
          </button>
        </div>
      ) : null}

      {showInitialSkeleton ? (
        <div className="space-y-2.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
              <LoadingSkeleton className="h-4 w-36" />
              <LoadingSkeleton className="mt-2 h-3 w-48" />
              <LoadingSkeleton className="mt-3 h-3 w-full" />
              <LoadingSkeleton className="mt-2 h-3 w-2/3" />
            </div>
          ))}
        </div>
      ) : error && applications.length === 0 ? (
        <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-5" role="alert">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C]" />
            <div className="min-w-0">
              <p className="text-[13px] font-bold text-[#991B1B]">Failed to load applications</p>
              <p className="mt-1 break-words text-[12px] leading-relaxed text-[#B91C1C]">{error.message}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-[#B91C1C]/85">
                {error.status ? <span>HTTP {error.status}</span> : null}
                {error.code ? <span>Code: {error.code}</span> : null}
                {error.requestId ? <span className="font-mono">Request ID: {error.requestId}</span> : null}
              </div>
              <button
                type="button"
                onClick={() => fetchApplications({ targetPage: page })}
                className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#0B1E3B] px-3.5 text-[12px] font-bold text-white hover:bg-[#14325B]"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry
              </button>
            </div>
          </div>
        </div>
      ) : applications.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-white px-4 py-10 text-center">
          <FileText className="mx-auto h-6 w-6 text-[#94A3B8]" />
          <p className="mt-2 text-[13px] font-semibold text-[#334155]">No applications found</p>
          <p className="mx-auto mt-1 max-w-md text-[11.5px] leading-relaxed text-[#64748B]">
            {hasFilters
              ? 'No partner applications match the selected status/type filters.'
              : 'Partner applications submitted by vendors will appear here.'}
          </p>
        </div>
      ) : (
        <div className="min-w-0 space-y-2.5">
          {applications.map((app) => {
            const meta = statusMeta(app.status);
            const name = FullNameOf(app);
            const isPending = String(app.status || '').toLowerCase() === 'pending';
            return (
              <article key={app.application_id} className="min-w-0 rounded-2xl border border-[#E2E8F0] bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-4">
                <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="min-w-0 truncate text-[14px] font-bold text-[#0F172A]" title={name}>{name}</h3>
                      <span
                        className="inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10.5px] font-semibold leading-none"
                        style={{ backgroundColor: meta.bg, borderColor: meta.border, color: meta.text }}
                      >
                        {meta.label}
                      </span>
                      <span className="inline-flex shrink-0 items-center rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[10px] font-semibold leading-none text-[#1D4ED8]">
                        {applicationTypeLabel(app.partnership_type)}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#64748B]">
                      {app.application_code ? (
                        <span className="font-mono text-[10.5px] font-bold text-[#2563EB]">{app.application_code}</span>
                      ) : (
                        <span className="font-mono text-[10.5px] text-[#94A3B8]">#{app.application_id}</span>
                      )}
                      {app.created_at ? (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" /> {formatDate(app.created_at)}
                        </span>
                      ) : null}
                      {app.reviewed_at ? <span>Reviewed {formatDate(app.reviewed_at)}</span> : null}
                    </div>
                    <div className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-[11px] text-[#475569] sm:grid-cols-2">
                      {app.email ? (
                        <span className="min-w-0 break-all">{app.email}</span>
                      ) : (
                        <span className="text-[#94A3B8]">Email not provided</span>
                      )}
                      <span className="inline-flex min-w-0 items-center gap-1">
                        <Phone className="h-3 w-3 shrink-0 text-[#94A3B8]" />
                        <span className="truncate">{app.phone ? formatMobile(app.phone) : 'Phone not provided'}</span>
                      </span>
                      <span className="inline-flex min-w-0 items-center gap-1">
                        <MapPin className="h-3 w-3 shrink-0 text-[#94A3B8]" />
                        <span className="truncate">{[app.city, app.state].filter(Boolean).join(', ') || 'Location not provided'}</span>
                      </span>
                      {app.company_name ? (
                        <span className="min-w-0 truncate">Company: {app.company_name}</span>
                      ) : null}
                    </div>
                    {(app.vehicle_number || app.vehicle_type || app.number_of_vehicles) ? (
                      <p className="mt-1.5 break-words rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-[10.5px] text-[#475569]">
                        {app.vehicle_number ? `Vehicle ${app.vehicle_number}` : 'Vehicle number not provided'}
                        {app.vehicle_type ? ` · ${app.vehicle_type}` : ''}
                        {app.number_of_vehicles ? ` · ${app.number_of_vehicles} vehicle${Number(app.number_of_vehicles) === 1 ? '' : 's'}` : ''}
                      </p>
                    ) : null}
                    {app.rejection_reason ? (
                      <p className="mt-2 break-words rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1.5 text-[10.5px] text-[#991B1B]">
                        Rejection reason: {app.rejection_reason}
                      </p>
                    ) : null}
                    {app.admin_notes ? (
                      <p className="mt-1.5 break-words text-[10.5px] leading-snug text-[#64748B]">
                        Admin notes: {app.admin_notes}
                      </p>
                    ) : null}
                  </div>

                  {isPending ? (
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openReview(app, 'approve')}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#059669] px-2.5 text-[11.5px] font-bold text-white hover:bg-[#047857]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => openReview(app, 'reject')}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-2.5 text-[11.5px] font-bold text-[#B91C1C] hover:bg-[#FEE2E2]"
                      >
                        <X className="h-3.5 w-3.5" /> Reject
                      </button>
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {total > 0 && pages > 1 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11.5px] text-[#64748B]">
          <span className="tabular-nums">
            Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total.toLocaleString('en-IN')}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || loading}
              className="inline-flex h-8 items-center rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[11.5px] font-semibold text-[#334155] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Prev
            </button>
            <span className="px-1 tabular-nums">Page {page} of {pages}</span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(pages, p + 1))}
              disabled={page >= pages || loading}
              className="inline-flex h-8 items-center rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[11.5px] font-semibold text-[#334155] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      ) : null}

      {reviewTarget ? (
        <div className="fixed inset-0 z-[95] flex items-end justify-center p-0 sm:items-center sm:p-4" role="presentation">
          <button
            type="button"
            aria-label="Close application review dialog"
            className="absolute inset-0 h-full w-full cursor-default bg-[#0B1E3B]/55 backdrop-blur-[2px]"
            onClick={closeReview}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="application-review-title"
            className="relative flex max-h-[94vh] w-full min-w-0 flex-col overflow-hidden rounded-t-2xl border border-[#E2E8F0] bg-white shadow-[0_30px_80px_-20px_rgba(11,30,59,0.5)] sm:max-w-[500px] sm:rounded-2xl"
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#E2E8F0] px-4 py-4 sm:px-5">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#2563EB]">Partner Applications</p>
                <h3 id="application-review-title" className="mt-0.5 text-[17px] font-bold text-[#0F172A]">
                  {reviewAction === 'approve' ? 'Approve Application' : 'Reject Application'}
                </h3>
                <p className="mt-0.5 break-words text-[12px] text-[#64748B]">
                  {FullNameOf(reviewTarget)}
                  {reviewTarget.application_code ? ` · ${reviewTarget.application_code}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={closeReview}
                disabled={reviewing}
                aria-label="Close"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#64748B] hover:bg-slate-100 hover:text-[#0F172A] disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
              {reviewError ? (
                <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-3" role="alert">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" />
                    <div className="min-w-0">
                      <p className="break-words text-[12px] font-semibold leading-snug text-[#991B1B]">{reviewError.message}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-[#B91C1C]/85">
                        {reviewError.status ? <span>HTTP {reviewError.status}</span> : null}
                        {reviewError.code ? <span>Code: {reviewError.code}</span> : null}
                        {reviewError.requestId ? <span className="font-mono">Request ID: {reviewError.requestId}</span> : null}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-3 text-[11.5px] text-[#475569]">
                <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                  <span className="text-[#64748B]">Applicant</span>
                  <span className="font-semibold text-[#0F172A]">{FullNameOf(reviewTarget)}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap justify-between gap-x-3 gap-y-1">
                  <span className="text-[#64748B]">Type</span>
                  <span className="font-semibold text-[#0F172A]">{applicationTypeLabel(reviewTarget.partnership_type)}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap justify-between gap-x-3 gap-y-1">
                  <span className="text-[#64748B]">Contact</span>
                  <span className="min-w-0 break-all text-right font-medium text-[#0F172A]">
                    {reviewTarget.email || '—'}
                    {reviewTarget.phone ? ` · ${formatMobile(reviewTarget.phone)}` : ''}
                  </span>
                </div>
              </div>

              <div>
                <label htmlFor="application-review-notes" className="mb-1.5 block text-[12px] font-semibold text-[#334155]">
                  {reviewAction === 'approve' ? 'Admin notes (optional)' : 'Rejection reason *'}
                </label>
                <textarea
                  id="application-review-notes"
                  rows={3}
                  value={reviewNotes}
                  onChange={(e) => { setReviewNotes(e.target.value); if (reviewError) setReviewError(null); }}
                  placeholder={reviewAction === 'approve' ? 'Optional notes for the applicant…' : 'Explain why this application is rejected…'}
                  className="w-full rounded-[10px] border border-[#CBD5E1] bg-white px-3 py-2.5 text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none focus:ring-4 focus:ring-[#2563EB]/10"
                />
                {reviewAction === 'approve' ? (
                  <p className="mt-1.5 text-[10.5px] leading-snug text-[#64748B]">
                    Approval creates the partner user account. Vendor Owner applications also create a Vendor Owner record; other application types create a Partner record through the existing backend flow. No vehicle or document is added automatically.
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-[#E2E8F0] bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-end sm:px-5">
              <button
                type="button"
                onClick={closeReview}
                disabled={reviewing}
                className="inline-flex h-10 items-center justify-center rounded-[10px] border border-[#CBD5E1] bg-white px-4 text-[12.5px] font-semibold text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submitReview}
                disabled={reviewing || (reviewAction === 'reject' && !reviewNotes.trim())}
                className={`inline-flex h-10 items-center justify-center rounded-[10px] px-5 text-[12.5px] font-bold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  reviewAction === 'approve' ? 'bg-[#059669] hover:bg-[#047857]' : 'bg-[#DC2626] hover:bg-[#B91C1C]'
                }`}
              >
                {reviewing ? 'Processing…' : (reviewAction === 'approve' ? 'Approve Application' : 'Reject Application')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
