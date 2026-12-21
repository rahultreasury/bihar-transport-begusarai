/**
 * ProofOfDeliveryCard.jsx — Proof of delivery (dynamic Emerald/Amber accent).
 *
 * Real API wiring:
 *   • Upload/record POD  → POST /trips/:id/pod (file_content base64 + metadata)
 *   • Received POD toggle → POST /trips/:id/pod/:documentId/verify
 *
 * The backend stores the POD as a `trip_documents` row; verification is the
 * persisted "received" state. Verification is one-way, so once received the
 * toggle is locked on. There is no separate `pod_received_date` column — the
 * received date shown is the verification/issue timestamp from the POD row.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, FileText, Loader2, UploadCloud } from 'lucide-react';
import DeliveryCard from './DeliveryCard';
import {
  TONE_CLASSES,
  cx,
  dash,
  fileBaseName,
  fmtDate,
  fmtFileSize,
  inputBase,
} from './deliveryModel';

const ALLOWED_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png'];
const MAX_BYTES = 8 * 1024 * 1024;

function validatePodFile(file) {
  if (!file) return 'Choose a PDF, JPG or PNG file to upload.';
  const name = String(file.name || '').toLowerCase();
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')) : '';
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return 'Only PDF, JPG or PNG files are allowed.';
  }
  if (file.size > MAX_BYTES) {
    return `The selected file is ${fmtFileSize(file.size)}. The limit is 8 MB.`;
  }
  return null;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('The selected file could not be read.'));
    reader.readAsDataURL(file);
  });
}

export default function ProofOfDeliveryCard({
  tripId,
  trip,
  ops,
  podDoc,
  podState,
  busy,
  onRun,
  receivedQuantity,
  receivedWeight,
  quantityUnit,
  receiverName,
  deliveryRemarks,
}) {
  const [reference, setReference] = useState(podDoc?.reference_number || '');
  const [remarks, setRemarks] = useState(podDoc?.remarks || '');
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [localError, setLocalError] = useState(null);
  const [localNotice, setLocalNotice] = useState(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (podDoc?.reference_number && !reference) setReference(String(podDoc.reference_number));
    if (podDoc?.remarks && !remarks) setRemarks(String(podDoc.remarks));
    // Only fill empty inputs from the loaded record; never overwrite typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [podDoc?.document_id, podDoc?.reference_number, podDoc?.remarks]);

  const status = String(trip?.status || '').toUpperCase();
  const canSubmitPod = status === 'IN_TRANSIT' || status === 'DELIVERED';
  const hasExistingDoc = Boolean(podDoc?.document_id || podDoc?.document_status || podState?.documentId);
  const podReceived = Boolean(podState?.verified);
  const podRequired = Boolean(podState?.required);
  const uploadBusy = busy === 'pod/upload' || busy === 'pod/save';

  const accent = !podRequired || podReceived
    ? 'emerald'
    : podState?.rejected
      ? 'red'
      : 'amber';
  const tone = TONE_CLASSES[accent];

  const fileHref = podDoc?.document_id && typeof ops?.documentFileUrl === 'function'
    ? ops.documentFileUrl(tripId, podDoc.document_id)
    : (podDoc?.file_url || null);
  const fileName = podDoc?.file_name || fileBaseName(podDoc?.file_url) || null;
  const showFileCard = Boolean(podState?.hasFile || podDoc?.file_url || podDoc?.has_file);

  const pickFile = (candidate) => {
    if (!candidate) return;
    const error = validatePodFile(candidate);
    if (error) {
      setFileError(error);
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setFileError(null);
    setLocalError(null);
    setLocalNotice(null);
    setFile(candidate);
  };

  const handleSubmitPod = async () => {
    setLocalError(null);
    setLocalNotice(null);
    if (!canSubmitPod) {
      setLocalError('POD can be submitted once the trip is In Transit or Delivered.');
      return;
    }
    if (file) {
      const error = validatePodFile(file);
      if (error) {
        setFileError(error);
        return;
      }
    } else if (!hasExistingDoc && !String(reference || '').trim()) {
      setLocalError('Attach a POD file or enter a POD reference number first.');
      return;
    }

    const toNum = (value, label) => {
      if (value === '' || value === null || value === undefined) return undefined;
      const n = Number(value);
      if (!Number.isFinite(n) || n < 0) {
        throw new Error(`${label} must be a number of 0 or more.`);
      }
      return n;
    };

    try {
      const deliveredQuantity = toNum(receivedQuantity, 'Received quantity');
      const deliveredWeight = toNum(receivedWeight, 'Received weight');
      const payload = {
        reference_number: String(reference || '').trim() || undefined,
        remarks: String(remarks || '').trim() || undefined,
        receiver_name: String(receiverName || '').trim() || undefined,
        delivery_remarks: String(deliveryRemarks || '').trim() || undefined,
        delivered_quantity: deliveredQuantity,
        delivered_weight_kg: deliveredWeight,
        delivered_quantity_unit: quantityUnit || undefined,
      };
      let uploadFile = null;
      if (file) {
        uploadFile = file;
        payload.file_content = await readFileAsDataUrl(file);
        payload.file_name = file.name;
      }
      const actionName = uploadFile ? 'pod/upload' : 'pod/save';
      const ok = await onRun(actionName, () => ops.submitPod(tripId, payload));
      if (ok) {
        setFile(null);
        setFileError(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
        setLocalNotice(uploadFile ? 'POD uploaded.' : 'POD details saved.');
      }
    } catch (err) {
      setLocalError(err?.message || 'That action could not be completed.');
    }
  };

  const handleVerify = async () => {
    if (!podRequired || podReceived || uploadBusy) return;
    setLocalError(null);
    setLocalNotice(null);
    const documentId = podState?.documentId || podDoc?.document_id;
    if (!documentId) {
      setLocalError('Upload or record a POD first, then mark it received.');
      return;
    }
    const ok = await onRun('pod/verify', () => ops.verifyPod(tripId, documentId));
    if (ok) setLocalNotice('Received POD verified.');
  };

  let toggleHelp = 'Toggle on to verify the received POD. Required before marking delivered.';
  if (!podRequired) toggleHelp = 'POD is not required for this trip.';
  else if (podReceived) toggleHelp = 'Verified — a received POD cannot be un-verified.';
  else if (!hasExistingDoc) toggleHelp = 'Upload or record a POD first, then mark it received.';
  else if (podState?.rejected) toggleHelp = 'This POD was rejected — upload a new POD document.';
  const toggleDisabled = !podRequired || podReceived || !hasExistingDoc || uploadBusy || busy === 'pod/verify';

  const submitDisabled = uploadBusy
    || !canSubmitPod
    || (!file && !hasExistingDoc && !String(reference || '').trim());

  return (
    <DeliveryCard
      title="Proof of delivery"
      subtitle="Attach, record and verify the received POD"
      icon={FileText}
      accent={accent}
      testId="proof-of-delivery-card"
      badge={
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <span className={cx('inline-flex items-center rounded-full px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.06em]', tone.chip)}>
            {podState?.label || '—'}
          </span>
          <span className="inline-flex items-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[10px] font-semibold text-slate-500">
            {podRequired ? 'POD required' : 'Not required'}
          </span>
        </div>
      }
    >
      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
              POD reference
            </span>
            <input
              type="text"
              aria-label="POD reference"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Reference / receipt no."
              className={cx(inputBase, 'mt-1 bg-white')}
            />
          </label>
          <label className="block">
            <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
              POD remarks
            </span>
            <input
              type="text"
              aria-label="POD remarks"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Signed by, stamp, notes…"
              className={cx(inputBase, 'mt-1 bg-white')}
            />
          </label>
        </div>
      </div>

      {showFileCard ? (
        <div className="mt-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex min-w-0 items-start gap-2.5">
              <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', tone.icon)}>
                <FileText size={16} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="break-all text-[12.5px] font-bold text-[#0B1E3B]">
                  {fileName || 'POD document'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                  Ref: {dash(podDoc?.reference_number || reference || null)}
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  Issued: {fmtDate(podDoc?.issued_at || podDoc?.created_at || podState?.issuedAt)}
                  {' · '}
                  {podState?.status || 'PENDING'}
                </p>
              </div>
            </div>
            {fileHref ? (
              <a
                href={fileHref}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[#0B1E3B] transition hover:bg-[#F8FAFC]"
              >
                <Eye size={13} aria-hidden="true" />
                View file
              </a>
            ) : (
              <span className="text-[11px] text-slate-400">File not linked</span>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-3">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              pickFile(e.dataTransfer?.files?.[0]);
            }}
            className={cx(
              'flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-5 text-center transition',
              dragActive
                ? 'border-[#F59E0B] bg-[#FEF3C7]'
                : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#F59E0B] hover:bg-[#FFFBEB]',
            )}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              aria-label="Upload POD document"
              className="sr-only"
              onChange={(e) => pickFile(e.target.files?.[0])}
            />
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#FEF3C7] text-[#D97706]">
              <UploadCloud size={17} aria-hidden="true" />
            </span>
            {file ? (
              <>
                <p className="break-all text-[12.5px] font-semibold text-[#0B1E3B]">{file.name}</p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  {fmtFileSize(file.size)} · click to replace
                </p>
              </>
            ) : (
              <>
                <p className="text-[12.5px] font-semibold text-[#0B1E3B]">
                  Upload POD document — click or drag &amp; drop
                </p>
                <p className="text-[11px] text-slate-500">PDF, JPG or PNG · Maximum 8 MB</p>
              </>
            )}
          </label>
          {fileError ? (
            <p role="alert" className="mt-1.5 text-[11px] font-semibold text-[#B91C1C]">
              {fileError}
            </p>
          ) : null}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleSubmitPod}
          disabled={submitDisabled}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#F59E0B] px-3.5 py-2 text-[12px] font-bold text-white transition hover:bg-[#D97706] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {uploadBusy ? (
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          ) : (
            <UploadCloud size={14} aria-hidden="true" />
          )}
          {uploadBusy
            ? 'Saving POD…'
            : file
              ? 'Upload POD'
              : hasExistingDoc
                ? 'Save POD details'
                : 'Record POD'}
        </button>
        {!canSubmitPod ? (
          <span className="text-[11px] leading-snug text-slate-500">
            POD can be submitted once the trip is In Transit or Delivered.
          </span>
        ) : (
          <span className="text-[11px] leading-snug text-slate-500">
            Saves reference, remarks, received figures and receiver with the POD record.
          </span>
        )}
      </div>

      <div className="mt-3 grid gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,170px)] sm:items-center">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[12px] font-bold text-[#0B1E3B]">Received POD</p>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{toggleHelp}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={podReceived}
            aria-label="Received POD"
            onClick={handleVerify}
            disabled={toggleDisabled}
            className={cx(
              'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] focus-visible:ring-offset-2',
              podReceived ? 'bg-[#10B981]' : 'bg-[#CBD5E1]',
              toggleDisabled && !podReceived && 'cursor-not-allowed opacity-60',
            )}
          >
            <span
              className={cx(
                'inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform',
                podReceived ? 'translate-x-6' : 'translate-x-1',
              )}
            />
          </button>
        </div>
        <label className="block">
          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
            Received date
          </span>
          <span
            className="mt-1 flex h-9 items-center rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-[12px] font-semibold text-[#0B1E3B] tabular-nums"
            title="Derived from the POD verification / issue timestamp"
          >
            {podReceived ? fmtDate(podState?.receivedDate) : '—'}
          </span>
        </label>
      </div>

      {localError ? (
        <p role="alert" className="mt-2 flex items-start gap-1.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[11px] font-semibold text-[#B91C1C]">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          {localError}
        </p>
      ) : null}
      {localNotice ? (
        <p role="status" className="mt-2 flex items-start gap-1.5 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 text-[11px] font-semibold text-[#047857]">
          <CheckCircle2 size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          {localNotice}
        </p>
      ) : null}
    </DeliveryCard>
  );
}
