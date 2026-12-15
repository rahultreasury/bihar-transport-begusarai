/**
 * QuoteAcceptanceCard — customer-facing Final Quote card.
 *
 * Rendered by LiveTransportStatusView (shared by /track/:code and
 * /booking/enquiry/:code) whenever the DTO carries an itemized quote.
 *
 *  - QUOTE_SENT  → itemized structured quote + Download PDF + Accept CTA
 *                  (POST /api/v1/public/enquiries/:code/accept-quote) and a
 *                  Decline path (reject-quote, vehicle released server-side)
 *  - accepted    → compact BOOKING CONFIRMED summary under the same ID
 *  - declined    → terminal note; ops re-quotes from Vehicle Hire
 *
 * Reads the public tracking DTO (`quote.itemized` + `quote.structuredQuote`)
 * and falls back to the raw TransportRequest DTO fields, so both customer pages
 * share this one card. Status transitions happen only on the server.
 * No vehicle assignment is required — the quote is sendable before fleet
 * assignment and acceptance promotes it to a confirmed booking.
 */

import { useState } from 'react';
import { BadgeCheck, CheckCircle2, Download, FileText, Phone, Truck, XCircle } from 'lucide-react';

import { publicTrackingAPI } from '../../services/publicTrackingAPI';
import { formatINR } from '../../utils/priceMeterMath';
import { buildQuotationHtml, downloadQuotationPdf } from '../../utils/QuotationPdfGenerator';

function resolveQuote(data) {
  if (!data) return null;
  if (data.quote?.itemized) return data.quote.itemized;
  if (Number(data.finalQuoteInr) > 0 || data.quoteSentAt) {
    return {
      baseFreightInr: data.baseFreightInr ?? 0,
      waitingDays: data.waitingDays ?? 0,
      waitingRatePerDayInr: data.waitingRatePerDayInr ?? 100,
      waitingChargeInr: data.waitingChargeInr ?? 0,
      additionalChargeInr: data.additionalChargeInr ?? 0,
      additionalChargeNote: data.additionalChargeNote || null,
      finalQuoteInr: data.finalQuoteInr ?? 0,
    };
  }
  return null;
}

/**
 * Extract the structured quotation (rate basis, GST, milestones) when the
 * tracking DTO carries it (see PublicTrackingService buildV1Dto).
 */
function resolveStructuredQuote(data) {
  const structured = data?.quote?.structuredQuote;
  if (!structured) return null;
  return structured;
}

export default function QuoteAcceptanceCard({ data }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [acceptedLocally, setAcceptedLocally] = useState(false);
  const [declinedLocally, setDeclinedLocally] = useState(false);
  const [showDecline, setShowDecline] = useState(false);
  const [reason, setReason] = useState('');

  const itemized = resolveQuote(data);
  const structured = resolveStructuredQuote(data);
  if (!itemized && !structured) return null;

  const referenceCode = data.referenceCode || data.requestId || data.bookingId || '';
  const rawStatus = data.rawStatus || data.status || '';
  const quoteStatus = data.quote?.status || '';
  const vd = data.vehicleAndDriver || {
    vehicleNumber: data.assignedVehicleNumber || null,
    driverName: data.assignedDriverName || null,
    driverPhone: data.assignedDriverPhone || null,
    vehicleType: data.vehicleType || '',
  };

  const declined = declinedLocally || rawStatus === 'QUOTE_REJECTED' || quoteStatus === 'REJECTED';
  const serverAccepted =
    Boolean(data.quoteAcceptedAt) ||
    Boolean(data.isConfirmedBooking) ||
    quoteStatus === 'ACCEPTED';
  const awaitingAcceptance =
    !declined &&
    !acceptedLocally &&
    !serverAccepted &&
    (rawStatus === 'QUOTE_SENT' || (!rawStatus && quoteStatus === 'SENT'));

  const finalQuoteInr = Number(itemized?.finalQuoteInr) || Number(structured?.totalBillingAmountInr) || Number(data.quote?.amountInr) || 0;

  const handleAccept = async () => {
    if (busy || !referenceCode) return;
    setBusy(true);
    setError(null);
    try {
      await publicTrackingAPI.acceptQuote(referenceCode);
      setAcceptedLocally(true);
    } catch (err) {
      if (err?.response?.status === 409) {
        setAcceptedLocally(true);
        setError('This quote was already actioned — your booking status below is up to date.');
      } else {
        setError(
          err?.response?.data?.error?.message ||
            'We could not confirm your acceptance. Please try again or call customer care.'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDecline = async () => {
    if (busy || !referenceCode) return;
    setBusy(true);
    setError(null);
    try {
      await publicTrackingAPI.rejectQuote(referenceCode, reason.trim() || undefined);
      setDeclinedLocally(true);
    } catch (err) {
      if (err?.response?.status === 409) {
        setDeclinedLocally(true);
      } else {
        setError(
          err?.response?.data?.error?.message ||
            'We could not record your decline. Please try again or call customer care.'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  if (declined) {
    return (
      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="Quote declined">
        <p className="flex items-center gap-2 text-[15px] font-bold text-slate-800">
          <XCircle className="h-5 w-5 text-slate-400" aria-hidden="true" />
          Quote declined
        </p>
        <p className="mt-1 text-[13px] leading-relaxed text-slate-500">
          Thank you for letting us know. The reserved vehicle has been released and our dispatch team will
          call you with a revised option for booking {referenceCode}. Your Request ID stays the same.
        </p>
      </section>
    );
  }

  if (!awaitingAcceptance) {
    // Accepted/confirmed: compact proof under the unchanged ID.
    return (
      <section
        className="rounded-3xl border border-emerald-200 bg-emerald-50/70 p-5 shadow-sm"
        aria-label="Booking confirmed"
      >
        <p className="flex items-center gap-2 text-[15px] font-bold text-emerald-800">
          <BadgeCheck className="h-5 w-5" aria-hidden="true" />
          BOOKING CONFIRMED · {referenceCode}
        </p>
        <p className="mt-1 text-[13px] text-emerald-900/80">
          Final quote accepted: <strong>{formatINR(finalQuoteInr)}</strong>
          {vd.vehicleNumber ? (
            <>
              {' · Truck '}
              <strong className="font-mono">{vd.vehicleNumber}</strong>
            </>
          ) : null}
          {vd.driverName ? <> · Driver {vd.driverName}</> : null}
        </p>
        {error ? <p className="mt-2 text-[12.5px] text-emerald-900/70">{error}</p> : null}
      </section>
    );
  }

  const handleDownloadPdf = async () => {
    if (!referenceCode) return;
    try {
      const html = buildQuotationHtml({
        quote: structured || {
          rateType: itemized?.rateType || 'FIXED',
          unitRateInr: itemized?.unitRateInr || 0,
          gstType: itemized?.gstType || 'RCM',
          gstRatePercent: itemized?.gstRatePercent || 5,
          gstOnFreightInr: itemized?.gstOnFreightInr || 0,
          quotationValidityDays: itemized?.quotationValidityDays || 15,
          quoteValidUntil: null,
          paymentScheduleType: itemized?.paymentScheduleType || 'BOOKING_LOADING_BALANCE',
          paymentMilestones: itemized?.paymentMilestones || [],
          additionalChargeItems: itemized?.additionalChargeItems || [],
          additionalChargesTaxInr: itemized?.additionalChargesTaxInr || 0,
          totalBillingAmountInr: finalQuoteInr,
        },
        request: data,
        vehicleAndDriver: {
          vehicleNumber: vd.vehicleNumber || null,
          vehicleType: vd.vehicleType || null,
          driverName: vd.driverName || null,
        },
        preparedBy: data.preparedByName || 'Bihar Transport',
      });
      downloadQuotationPdf(html, `quotation-${referenceCode}`);
    } catch (err) {
      console.error('PDF download failed', err);
    }
  };

  return (
    <section
      className="overflow-hidden rounded-3xl border-2 border-emerald-300 bg-white shadow-md"
      aria-label="Final quote awaiting your acceptance"
    >
      <div className="bg-emerald-600 px-5 py-3.5 text-white">
        <p className="text-[15px] font-extrabold">Your Final Quote — ready to confirm</p>
        <p className="text-[12px] text-emerald-100">
          Booking {referenceCode} · accepting confirms this same Request ID.
        </p>
      </div>

      <div className="space-y-4 p-5">
        {/* Itemized quote from structured fields (preferred) or legacy */}
        <div className="text-[13.5px]">
          <div className="flex justify-between py-1 text-slate-700">
            <span>Base Freight</span>
            <span className="tabular-nums">{formatINR(structured?.baseFreightInr ?? itemized?.baseFreightInr ?? 0)}</span>
          </div>
          {structured ? (
            <>
              <div className="flex justify-between py-1 text-slate-700">
                <span>GST on Freight</span>
                <span className="tabular-nums">
                  {structured.gstType === 'RCM'
                    ? <span className="text-amber-600">(RCM — not added to total)</span>
                    : formatINR(structured.gstOnFreightInr || 0)}
                </span>
              </div>
            </>
          ) : (
            itemized?.gstType && itemized.gstType !== 'NONE' ? (
              <div className="flex justify-between py-1 text-slate-700">
                <span>GST on Freight</span>
                <span className="tabular-nums">{formatINR(itemized.gstOnFreightInr || 0)}</span>
              </div>
            ) : null
          )}
          {Number(structured?.waitingChargeInr ?? itemized?.waitingChargeInr ?? 0) > 0 ? (
            <div className="flex justify-between py-1 text-slate-700">
              <span>
                Waiting / Detention ({structured?.waitingDays ?? itemized?.waitingDays ?? 0} day{structured?.waitingDays === 1 ? '' : 's'} × ₹100/day)
              </span>
              <span className="tabular-nums">{formatINR(structured?.waitingChargeInr ?? itemized?.waitingChargeInr ?? 0)}</span>
            </div>
          ) : null}
          {Number(structured?.additionalChargesGrossInr ?? itemized?.additionalChargeInr ?? 0) > 0 ? (
            <div className="flex justify-between py-1 text-slate-700">
              <span>Additional Charges</span>
              <span className="tabular-nums">{formatINR(structured?.additionalChargesGrossInr ?? itemized?.additionalChargeInr ?? 0)}</span>
            </div>
          ) : null}
          <div className="mt-1.5 flex items-baseline justify-between border-t border-slate-200 pt-2">
            <span className="font-bold text-[#0B2B52]">Total Billing Amount</span>
            <span className="text-[20px] font-extrabold tabular-nums text-[#0B2B52]">{formatINR(finalQuoteInr)}</span>
          </div>
        </div>

        {/* Structured details: Rate, GST, Validity, Payment Milestones */}
        {structured && (
          <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            <div className="text-[10px] uppercase tracking-wider text-emerald-700 font-bold mb-1">Rate</div>
            <div className="text-sm">{structured.rateType === 'PER_KM'
              ? `₹${structured.unitRateInr} / km`
              : structured.rateType === 'PER_TON'
                ? `₹${structured.unitRateInr} / ton`
                : `Fixed ₹${formatINR(structured.unitRateInr)}`}</div>
            <div className="text-[10px] uppercase tracking-wider text-emerald-700 font-bold mt-2 mb-1">GST</div>
            <div className="text-sm">{structured.gstType === 'RCM'
              ? 'RCM — Reverse Charge (GST not added to total; payable by customer to govt.)'
              : structured.gstType === 'FCM'
                ? `Forward Charge @ ${structured.gstRatePercent}%`
                : 'No GST / Unregistered'}</div>
            <div className="text-[10px] uppercase tracking-wider text-emerald-700 font-bold mt-2 mb-1">Validity</div>
            <div className="text-sm">
              {structured.quoteValidUntil
                ? new Date(structured.quoteValidUntil).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
                : `${structured.quotationValidityDays || 15} days from quote date`}
            </div>
            {structured.paymentMilestones && structured.paymentMilestones.length && (
              <>
                <div className="text-[10px] uppercase tracking-wider text-emerald-700 font-bold mt-2 mb-1">Payment Milestones</div>
                <div className="text-sm space-y-1">
                  {structured.paymentMilestones.map((m, i) => (
                    <div key={i} className="flex justify-between text-[12px]">
                      <span>{m.description || `Milestone ${i + 1}`}</span>
                      <span className="font-semibold tabular-nums">{formatINR(m.amountInr || 0)}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {error ? (
          <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] font-semibold text-red-700">
            {error}
          </p>
        ) : null}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={busy}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl border border-emerald-300 bg-white px-4 py-3.5 text-[15px] font-semibold text-emerald-700 shadow-sm transition hover:bg-emerald-50 disabled:cursor-wait disabled:opacity-70"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download Quote PDF
          </button>
          <button
            type="button"
            onClick={handleAccept}
            disabled={busy}
            className="flex-1 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3.5 text-[15px] font-extrabold text-white shadow-sm transition hover:bg-emerald-500 disabled:cursor-wait disabled:opacity-70"
          >
            {busy ? 'Confirming…' : `Accept Final Quote & Confirm Booking (${formatINR(finalQuoteInr)})`}
          </button>
        </div>

        {showDecline ? (
          <div className="space-y-2">
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value.slice(0, 200))}
              placeholder="Reason (optional) — e.g. price too high"
              maxLength={200}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-[13px] outline-none focus:border-red-300"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleDecline}
                disabled={busy}
                className="flex-1 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[13px] font-bold text-red-700 disabled:opacity-60"
              >
                Confirm decline
              </button>
              <button
                type="button"
                onClick={() => setShowDecline(false)}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] font-bold text-slate-600"
              >
                Keep my quote
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowDecline(true)}
            className="w-full text-center text-[12.5px] font-semibold text-slate-500 underline-offset-2 hover:underline"
          >
            Request Revision / Decline
          </button>
        )}

        <p className="flex items-center gap-1.5 text-[11.5px] text-slate-400">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
          Accepting confirms booking {referenceCode} — the same ID you received at checkout.
        </p>
      </div>
    </section>
  );
}
