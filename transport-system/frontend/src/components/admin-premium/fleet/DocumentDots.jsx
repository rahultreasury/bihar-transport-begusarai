import React from 'react';
import {
  daysUntil,
  docToneOf,
  formatDate,
  vehicleDocumentMatrix,
} from './fleetUtils';

function inlineStatusLabel(doc) {
  const key = String(doc?.status || '').toLowerCase();
  if (key === 'valid') return 'Valid';
  if (key === 'expired') {
    const rawDays = doc?.days_remaining;
    const days = rawDays != null ? Number(rawDays) : daysUntil(doc?.expiry_date);
    if (Number.isFinite(days) && days < 0) return `Expired ${Math.abs(Math.round(days))}d`;
    return 'Expired';
  }
  if (key === 'expiring' || key === 'expiring_soon') {
    const rawDays = doc?.days_remaining;
    const days = rawDays != null ? Number(rawDays) : daysUntil(doc?.expiry_date);
    if (Number.isFinite(days)) return `Exp ${Math.max(0, Math.round(days))}d`;
    return 'Exp soon';
  }
  return 'Missing';
}

/**
 * Five-dot compliance matrix: RC · INS · FIT · PMT · PUC
 *
 * Each chip has an emerald / amber / red / slate dot, a short code, and a
 * hover/focus tooltip with the document's expiry date and status. The data
 * comes from the backend's canonical `document_matrix` when present, otherwise
 * from the pure fallback evaluator so older payloads still render safely.
 */
export default function DocumentDots({
  documents,
  vehicle,
  readiness,
  showLabels = true,
  size = 'md',
  className = '',
  variant = 'chips',
  onRenew,
  showRenewLink = false,
}) {
  const matrix = Array.isArray(documents) && documents.length
    ? documents
    : vehicleDocumentMatrix(vehicle || {}, readiness);

  if (!matrix.length) {
    return <span className="text-[11px] text-[#94A3B8]">—</span>;
  }

  if (variant === 'inline') {
    const hasIssue = matrix.some((doc) => {
      const key = String(doc?.status || '').toLowerCase();
      return key === 'expired' || key === 'missing' || key === 'not_recorded';
    });
    return (
      <div className={`min-w-0 ${className}`} aria-label="Document compliance matrix">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {matrix.map((doc) => {
            const tone = docToneOf(doc.status);
            const statusLabel = inlineStatusLabel(doc);
            const expiry = doc.expiry_date ? formatDate(doc.expiry_date) : null;
            const detail = doc.detail || '';
            const tooltip = `${doc.full_label || doc.label}: ${statusLabel}${expiry ? ` · ${expiry}` : ''}${detail && detail !== expiry ? ` — ${detail}` : ''}`;
            return (
              <span
                key={doc.key || doc.label}
                className="inline-flex items-center gap-1 whitespace-nowrap text-[10.5px] font-semibold leading-none"
                title={tooltip}
                aria-label={tooltip}
                tabIndex={0}
              >
                <span className="text-[9.5px] font-bold uppercase tracking-[0.02em] text-[#64748B]">
                  {doc.key || doc.label}
                </span>
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: tone.color }}
                  aria-hidden="true"
                />
                <span style={{ color: tone.text }}>{statusLabel}</span>
              </span>
            );
          })}
        </div>
        {showRenewLink && hasIssue && onRenew ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onRenew();
            }}
            className="mt-1 inline-flex w-fit items-center gap-1 text-[10.5px] font-bold text-[#DC2626] transition-colors hover:text-[#B91C1C] hover:underline"
            title="Update expired or missing vehicle documents"
          >
            Renew / Update Doc
          </button>
        ) : null}
      </div>
    );
  }

  const dotSize = size === 'sm' ? 'h-1.5 w-1.5' : 'h-2 w-2';

  return (
    <div className={`flex flex-wrap items-center gap-1 ${className}`} aria-label="Document compliance matrix">
      {matrix.map((doc) => {
        const tone = docToneOf(doc.status);
        const statusLabel = tone.label;
        const expiry = doc.expiry_date ? formatDate(doc.expiry_date) : null;
        const detail = doc.detail || '';
        const tooltip = `${doc.full_label || doc.label}: ${statusLabel}${expiry ? ` · ${expiry}` : ''}${detail && detail !== expiry ? ` — ${detail}` : ''}`;
        return (
          <span
            key={doc.key || doc.label}
            className="group relative inline-flex items-center gap-1 rounded-md border px-1.5 py-[3px] text-[9.5px] font-semibold leading-none"
            style={{
              backgroundColor: tone.bg,
              borderColor: tone.border,
              color: tone.text,
            }}
            title={tooltip}
            aria-label={tooltip}
            tabIndex={0}
          >
            <span
              className={`${dotSize} shrink-0 rounded-full`}
              style={{ backgroundColor: tone.color }}
              aria-hidden="true"
            />
            {showLabels ? <span className="tracking-[0.02em]">{doc.key || doc.label}</span> : null}
            <span
              role="tooltip"
              className="pointer-events-none absolute bottom-full left-1/2 z-40 mb-2 hidden w-max max-w-[240px] -translate-x-1/2 whitespace-normal rounded-lg border border-white/10 bg-[#0B1E3B] px-2.5 py-1.5 text-left text-[10px] font-medium leading-snug text-white shadow-[0_12px_30px_-8px_rgba(11,30,59,0.55)] group-hover:block group-focus:block"
            >
              {tooltip}
            </span>
          </span>
        );
      })}
    </div>
  );
}

export { DocumentDots };
