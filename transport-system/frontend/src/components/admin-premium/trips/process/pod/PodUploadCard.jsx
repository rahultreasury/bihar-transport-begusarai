/**
 * PodUploadCard.jsx — proof of delivery upload + received details (amber →
 * emerald). Optional PODs stay muted and collapsible but remain attachable.
 *
 * The file is staged locally, validated here (PDF/JPG/PNG, 10 MB UI limit) and
 * sent to the existing `/trips/:id/documents/upload` endpoint as base64 (the
 * backend's own storage cap is 8 MB, so a server refusal is surfaced inline).
 * Saving "POD received" records the metadata and verifies the POD document;
 * "Save draft" (sticky bar) records the document as PRESENT without verifying.
 */
import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileText,
  FileUp,
  Loader2,
  RefreshCw,
  Trash,
  UploadCloud,
} from 'lucide-react';
import DeliveryCard from '../delivery/DeliveryCard';
import {
  cx,
  dash,
  fileBaseName,
  fmtDateTime,
  fmtFileSize,
  inputBase,
} from './podModel';

const NOTICE_TONES = Object.freeze({
  emerald: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]',
  amber: 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]',
  red: 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]',
  indigo: 'border-[#C7D2FE] bg-[#EEF2FF] text-[#4338CA]',
});

const textareaClass =
  'min-h-[74px] w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-[12.5px] leading-relaxed text-[#0B1E3B] outline-none transition placeholder:text-slate-400 focus:border-[#F59E0B] focus:ring-1 focus:ring-[#F59E0B]/25 disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:text-slate-500';

export default function PodUploadCard({
  trip,
  podDoc,
  podState,
  busy = null,
  lockedReason = null,
  podStageAllowed = true,
  staffOptions = [],
  operatorName = 'Operator',
  stagedFile = null,
  fileError = null,
  dateValue = '',
  onDateChange,
  receiverId = '',
  onReceiverChange,
  remarks = '',
  onRemarksChange,
  onPickFile,
  onClearStaged,
  onDeleteExisting,
  onPreviewExisting,
  onPreviewStaged,
  onSaveReceived,
  notice = null,
  receiverDiffers = false,
  dateOnlyChange = false,
  actionError = null,
}) {
  const [expanded, setExpanded] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const fileInputRef = useRef(null);

  const required = Boolean(podState?.required);
  const verified = Boolean(podState?.verified);
  const rejected = Boolean(podState?.rejected);
  const existingDocumentId = podDoc?.document_id ?? podState?.documentId ?? null;
  const hasExistingDoc = Boolean(existingDocumentId || podDoc);
  const existingHasFile = Boolean(podDoc?.has_file || podDoc?.file_url);
  // A POD document row without a stored file is not an attached document.
  const hasAttached = Boolean(stagedFile || (hasExistingDoc && existingHasFile));

  const locked = Boolean(lockedReason);
  const saving = busy === 'pod/save';
  const deleting = busy === 'pod/delete';
  const busyAny = Boolean(busy);
  const lockedOrBusy = locked || busyAny;
  const fieldsDisabled = locked || busyAny;

  const showBody = required || expanded || hasExistingDoc || Boolean(stagedFile);

  const accent = !required
    ? 'slate'
    : rejected
      ? 'red'
      : verified
        ? 'emerald'
        : 'amber';

  const badgeTone = !required
    ? 'border-[#E2E8F0] bg-[#F8FAFC] text-slate-500'
    : verified
      ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
      : 'border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]';
  const badgeLabel = required ? 'Required before completion' : 'Optional';

  const subtitle = !required
    ? 'Not required for this order — attach one if the consignee provides it'
    : verified
      ? 'Signed proof of delivery saved — details can still be updated'
      : 'Upload and save the received proof of delivery';

  let saveDisabledReason = null;
  if (locked) saveDisabledReason = lockedReason;
  else if (!podStageAllowed) saveDisabledReason = 'POD can be saved once the trip is In Transit or Delivered.';
  else if (!hasAttached) saveDisabledReason = 'Attach a POD document first.';
  else if (!String(dateValue || '').trim()) saveDisabledReason = 'Enter the received date.';
  else if (!String(receiverId || '').trim()) saveDisabledReason = 'Select who received the POD.';

  const saveDisabled = Boolean(saveDisabledReason) || busyAny || saving;

  const triggerPicker = () => {
    if (lockedOrBusy) return;
    fileInputRef.current?.click();
  };

  const handleInputChange = (e) => {
    const file = e.target.files?.[0] || null;
    if (file) onPickFile?.(file);
    // Allow re-selecting the same file after a removal or validation error.
    e.target.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    if (lockedOrBusy) return;
    const file = e.dataTransfer?.files?.[0] || null;
    if (file) onPickFile?.(file);
  };

  const handleConfirmRemove = async () => {
    if (lockedOrBusy || deleting) return;
    const ok = await onDeleteExisting?.();
    if (ok) setConfirmRemove(false);
  };

  const existingName = podDoc?.file_name
    || fileBaseName(podDoc?.file_url)
    || 'POD document';
  const existingMeta = podDoc
    ? [
      podDoc?.file_size ? fmtFileSize(podDoc.file_size) : null,
      fmtDateTime(podDoc?.issued_at || podDoc?.verified_at || podDoc?.created_at),
      podDoc?.document_status || null,
    ].filter(Boolean).join(' · ')
    : '';

  const existingPanelTone = rejected
    ? 'border-[#FECACA] bg-[#FEF2F2]'
    : verified
      ? 'border-[#A7F3D0] bg-[#ECFDF5]'
      : 'border-[#FDE68A] bg-[#FFFBEB]';
  const existingIconTone = rejected
    ? 'bg-[#FEE2E2] text-[#DC2626]'
    : verified
      ? 'bg-[#D1FAE5] text-[#059669]'
      : 'bg-[#FEF3C7] text-[#D97706]';

  const buttonGhost =
    'inline-flex items-center justify-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0B1E3B] transition hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <DeliveryCard
      title="Proof of delivery"
      subtitle={subtitle}
      icon={FileUp}
      accent={accent}
      testId="pod-upload-card"
      badge={
        <span
          className={cx(
            'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.06em]',
            badgeTone,
          )}
        >
          <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
          {badgeLabel}
        </span>
      }
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
        aria-label="Upload POD document"
        className="sr-only"
        disabled={lockedOrBusy}
        onChange={handleInputChange}
      />

      {!showBody ? (
        <div className="rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC] px-3 py-3">
          <p className="text-[11.5px] leading-snug text-slate-500">
            POD is not required for this order. You can still attach a proof of delivery if the
            consignee provides one.
          </p>
          <button
            type="button"
            onClick={() => setExpanded(true)}
            disabled={locked}
            className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-[11.5px] font-semibold text-[#0B1E3B] transition hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <UploadCloud size={13} aria-hidden="true" />
            Attach optional POD
          </button>
          {lockedReason ? (
            <p className="mt-2 text-[10.5px] font-medium text-[#92400E]">{lockedReason}</p>
          ) : null}
        </div>
      ) : (
        <>
          {lockedReason ? (
            <div className="mb-3 flex items-start gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[11px] font-medium leading-snug text-[#92400E]">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{lockedReason}</span>
            </div>
          ) : null}

          {stagedFile ? (
            <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#DBEAFE] text-[#2563EB]">
                    <FileText size={16} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="break-all text-[12.5px] font-bold text-[#0B1E3B]">
                      {stagedFile.name}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-600 tabular-nums">
                      {fmtFileSize(stagedFile.size)} ·{' '}
                      <span className="font-semibold text-[#1D4ED8]">
                        {existingDocumentId ? 'Replacement staged — not saved yet' : 'Staged — not saved yet'}
                      </span>
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onPreviewStaged?.()}
                    disabled={saving}
                    className={buttonGhost}
                  >
                    <Eye size={12} aria-hidden="true" />
                    View document
                  </button>
                  <button
                    type="button"
                    onClick={triggerPicker}
                    disabled={lockedOrBusy}
                    className={buttonGhost}
                  >
                    <RefreshCw size={12} aria-hidden="true" />
                    Replace
                  </button>
                  <button
                    type="button"
                    onClick={() => onClearStaged?.()}
                    disabled={lockedOrBusy}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#FECACA] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#B91C1C] transition hover:bg-[#FEF2F2] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Trash size={12} aria-hidden="true" />
                    Remove
                  </button>
                </div>
              </div>
            </div>
          ) : hasExistingDoc ? (
            <>
              <div className={cx('rounded-xl border p-3', existingPanelTone)}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span
                      className={cx(
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                        existingIconTone,
                      )}
                    >
                      <FileText size={16} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="break-all text-[12.5px] font-bold text-[#0B1E3B]">
                        {existingName}
                      </p>
                      <p className="mt-0.5 break-words text-[11px] text-slate-600 tabular-nums">
                        {existingMeta}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span
                          className={cx(
                            'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.06em]',
                            verified
                              ? 'border-[#A7F3D0] bg-white/70 text-[#047857]'
                              : rejected
                                ? 'border-[#FECACA] bg-white/70 text-[#B91C1C]'
                                : 'border-[#FDE68A] bg-white/70 text-[#92400E]',
                          )}
                        >
                          {verified ? 'Received' : rejected ? 'Rejected' : 'Not marked received'}
                        </span>
                        {!existingHasFile ? (
                          <span className="inline-flex items-center rounded-full border border-[#E2E8F0] bg-white/70 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.06em] text-slate-500">
                            No file attached
                          </span>
                        ) : null}
                        {!required ? (
                          <span className="inline-flex items-center rounded-full border border-[#E2E8F0] bg-white/70 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.06em] text-slate-500">
                            Optional POD
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onPreviewExisting?.()}
                      disabled={!existingHasFile}
                      title={
                        existingHasFile
                          ? 'Preview the stored POD document'
                          : 'No file is stored on this POD record'
                      }
                      className={buttonGhost}
                    >
                      <Eye size={12} aria-hidden="true" />
                      View document
                    </button>
                    <button
                      type="button"
                      onClick={triggerPicker}
                      disabled={lockedOrBusy}
                      className={buttonGhost}
                    >
                      <RefreshCw size={12} aria-hidden="true" />
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRemove(true)}
                      disabled={lockedOrBusy || confirmRemove}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#FECACA] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#B91C1C] transition hover:bg-[#FEF2F2] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Trash size={12} aria-hidden="true" />
                      Remove
                    </button>
                  </div>
                </div>

                {confirmRemove ? (
                  <div className="mt-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5">
                    <p className="text-[11.5px] font-bold text-[#991B1B]">
                      Remove this POD document?
                    </p>
                    <p className="mt-0.5 text-[11px] leading-snug text-[#B91C1C]">
                      The stored file and POD record are deleted. A removal event stays in the trip
                      timeline.
                    </p>
                    <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmRemove(false)}
                        disabled={deleting}
                        className={buttonGhost}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmRemove}
                        disabled={lockedOrBusy || deleting}
                        className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#EF4444] px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-[#DC2626] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {deleting ? (
                          <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <Trash size={12} aria-hidden="true" />
                        )}
                        {deleting ? 'Removing…' : 'Confirm remove'}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
              <p className="mt-1.5 text-[10.5px] leading-snug text-slate-500">
                Replace a document with a new PDF, JPG or PNG up to 10 MB (server storage limit
                8 MB).
              </p>
            </>
          ) : (
            <>
              <div
                role="button"
                tabIndex={lockedOrBusy ? -1 : 0}
                aria-disabled={lockedOrBusy}
                aria-label="Upload signed proof of delivery"
                onClick={triggerPicker}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    triggerPicker();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!lockedOrBusy) setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                className={cx(
                  'flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-5 text-center transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]/40',
                  lockedOrBusy
                    ? 'cursor-not-allowed border-[#E2E8F0] bg-[#F8FAFC] opacity-70'
                    : dragActive
                      ? 'cursor-pointer border-[#F59E0B] bg-[#FEF3C7]'
                      : 'cursor-pointer border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#F59E0B] hover:bg-[#FFFBEB]',
                )}
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#FEF3C7] text-[#D97706]">
                  <UploadCloud size={17} aria-hidden="true" />
                </span>
                <p className="text-[12.5px] font-bold text-[#0B1E3B]">
                  Signed proof of delivery
                </p>
                <p className="text-[11px] text-slate-500">
                  PDF, JPG or PNG · Upload received document
                </p>
                <span className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-[11.5px] font-semibold text-[#0B1E3B] shadow-sm">
                  <FileUp size={13} aria-hidden="true" />
                  Choose file
                </span>
                <p className="text-[10px] text-slate-400">or drag &amp; drop · maximum 10 MB</p>
              </div>
              {fileError ? (
                <p
                  role="alert"
                  className="mt-1.5 text-[11px] font-semibold leading-snug text-[#B91C1C]"
                >
                  {fileError}
                </p>
              ) : null}
            </>
          )}

          {stagedFile && fileError ? (
            <p
              role="alert"
              className="mt-1.5 text-[11px] font-semibold leading-snug text-[#B91C1C]"
            >
              {fileError}
            </p>
          ) : null}

          <div className="mt-3.5 grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="block min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                Received date <span className="text-[#EF4444]">*</span>
              </span>
              <input
                type="date"
                aria-label="Received date"
                value={dateValue}
                onChange={(e) => onDateChange?.(e.target.value)}
                disabled={fieldsDisabled}
                className={cx(
                  inputBase,
                  'mt-1 bg-white tabular-nums disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:text-slate-500',
                )}
              />
            </label>

            <label className="block min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                Received by <span className="text-[#EF4444]">*</span>
              </span>
              <select
                aria-label="Received by"
                value={receiverId}
                onChange={(e) => onReceiverChange?.(e.target.value)}
                disabled={fieldsDisabled}
                className={cx(
                  inputBase,
                  'mt-1 bg-white disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:text-slate-500',
                )}
              >
                {(staffOptions || []).map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                    {option.role ? ` · ${option.role}` : ''}
                  </option>
                ))}
              </select>
            </label>

            <label className="block min-w-0 md:col-span-2">
              <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                Remarks
              </span>
              <textarea
                aria-label="Remarks"
                value={remarks}
                onChange={(e) => onRemarksChange?.(e.target.value)}
                disabled={fieldsDisabled}
                rows={2}
                placeholder="Signed and stamped POD received from consignee."
                className={cx(textareaClass, 'mt-1')}
              />
            </label>
          </div>

          {receiverDiffers ? (
            <p className="mt-2 flex items-start gap-1.5 text-[10.5px] leading-snug text-[#92400E]">
              <AlertTriangle size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                Received by is not stored as a separate field — the server records POD
                verification against the signed-in operator ({operatorName}).
              </span>
            </p>
          ) : null}

          {dateOnlyChange ? (
            <p className="mt-2 flex items-start gap-1.5 text-[10.5px] leading-snug text-[#92400E]">
              <AlertTriangle size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                This POD has no stored file or reference, so the server ignores a date-only change.
                Replace the file or update remarks to persist a new received date.
              </span>
            </p>
          ) : null}

          {actionError ? (
            <p
              role="alert"
              className="mt-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[11px] font-semibold leading-snug text-[#B91C1C]"
            >
              {actionError}
            </p>
          ) : null}

          {notice?.text ? (
            <p
              role="status"
              className={cx(
                'mt-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] font-semibold leading-snug',
                NOTICE_TONES[notice.tone] || NOTICE_TONES.amber,
              )}
            >
              {notice.tone === 'emerald' ? (
                <CheckCircle2 size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
              )}
              <span className="min-w-0 break-words">{notice.text}</span>
            </p>
          ) : null}

          <div className="mt-3.5 flex flex-col gap-2 border-t border-[#E2E8F0] pt-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="min-w-0 text-[10.5px] leading-snug text-slate-500">
              {saveDisabledReason
                || (verified
                  ? `Saving records details against the existing POD document. Verification stays by ${operatorName}.`
                  : `Saving uploads the document, stores received details and marks POD received.`)}
            </p>
            <button
              type="button"
              onClick={() => onSaveReceived?.()}
              disabled={saveDisabled}
              title={saveDisabledReason || undefined}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 self-end rounded-lg bg-[#F59E0B] px-4 py-2 text-[12px] font-bold text-white shadow-sm transition hover:bg-[#D97706] disabled:cursor-not-allowed disabled:opacity-50 sm:self-auto"
            >
              {saving ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <FileUp size={14} aria-hidden="true" />
              )}
              {saving ? 'Saving POD received…' : 'Save POD received'}
            </button>
          </div>
        </>
      )}
    </DeliveryCard>
  );
}
