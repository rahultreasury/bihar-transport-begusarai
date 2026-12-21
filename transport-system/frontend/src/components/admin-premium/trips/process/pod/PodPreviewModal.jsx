/**
 * PodPreviewModal.jsx — in-page preview of a POD document.
 *
 * Remote files are admin-gated (`GET /api/trips/:id/documents/:documentId/file`),
 * so the browser cannot open them with a plain anchor without a Bearer token.
 * The modal fetches the file as a Blob through the shared axios client,
 * previews PDFs/images from an object URL, and revokes the URL on close.
 * A staged local file can also be previewed before it is saved.
 */
import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileText,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { cx, fmtFileSize } from './podModel';

function mimeFromName(name) {
  const lower = String(name || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'application/octet-stream';
}

function fileNameFromDisposition(header) {
  const value = String(header || '');
  if (!value) return null;
  const utf8 = value.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8 && utf8[1]) {
    try {
      return decodeURIComponent(utf8[1]);
    } catch {
      // fall through to the plain filename parameter
    }
  }
  const plain = value.match(/filename="?([^";]+)"?/i);
  return plain && plain[1] ? plain[1] : null;
}

async function errorMessage(err, fallback) {
  const data = err?.response?.data;
  if (typeof data === 'string' && data.trim()) return data;
  if (data && typeof Blob !== 'undefined' && data instanceof Blob) {
    try {
      const text = await data.text();
      const parsed = JSON.parse(text);
      if (parsed?.message) return parsed.message;
      if (text.trim()) return text;
    } catch {
      return fallback;
    }
  }
  return err?.response?.data?.message || err?.message || fallback;
}

export default function PodPreviewModal({
  open,
  onClose,
  tripId,
  documentId = null,
  localFile = null,
  fileName = null,
  fetchDocumentFile = null,
}) {
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!open) {
      setPreview(null);
      setError(null);
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    let objectUrl = null;

    const load = async () => {
      setError(null);
      setPreview(null);

      if (localFile) {
        const mime = localFile.type || mimeFromName(localFile.name);
        objectUrl = URL.createObjectURL(localFile);
        setPreview({
          url: objectUrl,
          mime,
          name: localFile.name || fileName || 'POD document',
          size: Number(localFile.size || 0),
        });
        setLoading(false);
        return;
      }

      if (!documentId || typeof fetchDocumentFile !== 'function') {
        setLoading(false);
        setError('No stored file is linked to this POD document.');
        return;
      }

      setLoading(true);
      try {
        const res = await fetchDocumentFile(tripId, documentId);
        if (cancelled) return;
        const headers = res?.headers || {};
        const headerType = headers['content-type'] || headers['Content-Type'] || '';
        const disposition = headers['content-disposition'] || headers['Content-Disposition'] || '';
        const raw = res?.data;
        let blob = raw;
        if (!(blob instanceof Blob)) {
          blob = new Blob([raw ?? ''], { type: headerType || 'application/octet-stream' });
        } else if (headerType && !blob.type) {
          blob = new Blob([blob], { type: headerType });
        }
        const mime = blob.type || headerType || mimeFromName(fileName);
        objectUrl = URL.createObjectURL(blob);
        setPreview({
          url: objectUrl,
          mime,
          name: fileName || fileNameFromDisposition(disposition) || 'POD document',
          size: Number(blob.size || 0),
        });
      } catch (err) {
        if (cancelled) return;
        setError(
          await errorMessage(err, 'The POD document could not be loaded.'),
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, documentId, localFile, fileName, tripId, fetchDocumentFile, reloadKey]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const mime = String(preview?.mime || '').toLowerCase();
  const isPdf = mime.includes('pdf') || /\.pdf$/i.test(preview?.name || '');
  const isImage = mime.startsWith('image/') || /\.(png|jpe?g)$/i.test(preview?.name || '');

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-[#0B1E3B]/60 p-3 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pod-preview-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] px-4 py-3">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#047857]">
              Proof of delivery
            </p>
            <h3
              id="pod-preview-title"
              className="mt-0.5 truncate text-[14px] font-bold text-[#0B1E3B]"
              title={preview?.name || fileName || 'POD document preview'}
            >
              {preview?.name || fileName || 'POD document preview'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto bg-[#F8FAFC] p-3 sm:p-4">
          {loading ? (
            <div className="flex min-h-[240px] flex-col items-center justify-center gap-2 text-slate-500">
              <Loader2 size={22} className="animate-spin text-[#0D9488]" aria-hidden="true" />
              <p className="text-[12px] font-medium">Loading POD document…</p>
            </div>
          ) : error ? (
            <div className="flex min-h-[240px] flex-col items-center justify-center gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-6 text-center">
              <AlertTriangle size={20} className="text-[#DC2626]" aria-hidden="true" />
              <p className="max-w-md break-words text-[12px] font-semibold text-[#B91C1C]">
                {error}
              </p>
              {documentId ? (
                <button
                  type="button"
                  onClick={() => setReloadKey((k) => k + 1)}
                  className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-[#FECACA] bg-white px-3 py-1.5 text-[11.5px] font-semibold text-[#B91C1C] transition hover:bg-[#FEF2F2]"
                >
                  <RefreshCw size={13} aria-hidden="true" />
                  Try again
                </button>
              ) : null}
            </div>
          ) : preview?.url && isPdf ? (
            <iframe
              title={preview.name || 'POD document preview'}
              src={preview.url}
              className="h-[58vh] min-h-[260px] w-full rounded-xl border border-[#E2E8F0] bg-white"
            />
          ) : preview?.url && isImage ? (
            <div className="flex min-h-[220px] items-center justify-center rounded-xl border border-[#E2E8F0] bg-white p-2">
              <img
                src={preview.url}
                alt={preview.name || 'POD document'}
                className="mx-auto max-h-[58vh] w-auto max-w-full rounded-lg object-contain"
              />
            </div>
          ) : preview?.url ? (
            <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-4 py-6 text-center">
              <FileText size={22} className="text-slate-400" aria-hidden="true" />
              <p className="text-[12px] font-semibold text-[#0B1E3B]">
                This file type cannot be previewed inline.
              </p>
              <p className="text-[11px] text-slate-500">Use Download to open it locally.</p>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-[11.5px] font-semibold text-[#0B1E3B]">
              {preview?.name || fileName || 'POD document'}
            </p>
            <p className="text-[10.5px] text-slate-500 tabular-nums">
              {preview?.size ? fmtFileSize(preview.size) : 'Size not recorded'}
              {preview?.mime ? ` · ${preview.mime}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {preview?.url ? (
              <a
                href={preview.url}
                download={preview.name || 'pod-document'}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-[11.5px] font-semibold text-[#0B1E3B] transition hover:bg-[#F8FAFC]"
              >
                <Download size={13} aria-hidden="true" />
                Download
              </a>
            ) : (
              <span
                className={cx(
                  'inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-[11.5px] font-semibold text-slate-400',
                )}
                aria-disabled="true"
              >
                <Download size={13} aria-hidden="true" />
                Download
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-[11.5px] font-bold text-white transition hover:bg-[#14325B]"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
