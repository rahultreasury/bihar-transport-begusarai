/**
 * V1EnquiryWorkspace
 * ---------------------------------------------------------------------------
 * Read-only Operations Console view for a v1 TransportRequest (BTB-XXXXXX),
 * rendered by /admin/enquiries/:code after the legacy detail endpoint 404s.
 *
 * Vehicle hiring + final-quote calculation live EXCLUSIVELY in the Vehicle
 * Hire workspace (/admin/vehicle-hire, HireAndQuoteDrawer). This page never
 * assigns a vehicle/driver and never computes a quote — it summarizes what
 * the Vehicle Hire module persisted and deep-links operators there.
 */

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Clock,
  IndianRupee,
  MapPin,
  Phone,
  Route as RouteIcon,
  ShieldCheck,
  Truck,
  UserRound,
} from 'lucide-react';

import { formatINR, formatKm } from '../../../utils/priceMeterMath';

function fmtDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function InfoRow({ label, value, mono = false }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 py-1.5 last:border-0">
      <span className="text-[11px] text-slate-500">{label}</span>
      <span className={`text-right text-[12px] font-semibold text-[#061F40] ${mono ? 'font-mono' : ''}`}>
        {value || '—'}
      </span>
    </div>
  );
}

export default function V1EnquiryWorkspace({ enquiry, onBack }) {
  const navigate = useNavigate();
  const [record, setRecord] = useState(enquiry);

  useEffect(() => {
    setRecord(enquiry);
  }, [enquiry]);

  const status = String(record?.status || '');
  const assigned = Boolean(record?.assignedVehicleNumber || record?.assignedDriverName);
  const customerOffer = record?.offer?.customerOfferInr ?? record?.offer?.effectiveOfferInr ?? null;
  const closed = status === 'CANCELLED' || status === 'DELIVERED';
  const quoteSent = status === 'QUOTE_SENT';
  const finalQuoteInr = Number(record?.finalQuoteInr || 0);
  const hasItemizedQuote = finalQuoteInr > 0 || Boolean(record?.quoteSentAt);
  const hasHireTerms = Number(record?.grossVehicleHireInr || 0) > 0;

  return (
    <div className="mx-auto max-w-none space-y-4">
      <header className="flex flex-col gap-3 border-b border-slate-200 pb-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="mb-1.5 inline-flex items-center gap-1.5 text-[12px] font-semibold text-slate-500 transition hover:text-amber-600"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Enquiries
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-xl font-bold tracking-tight text-[#061F40] sm:text-2xl">
              ENQUIRY #{record?.referenceCode}
            </h1>
            <span
              className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${
                assigned || quoteSent
                  ? 'bg-emerald-100 text-emerald-800'
                  : status === 'CANCELLED'
                    ? 'bg-red-100 text-red-700'
                    : 'bg-amber-100 text-amber-800'
              }`}
            >
              {status.replace(/_/g, ' ') || 'REQUEST RECEIVED'}
            </span>
          </div>
          <p className="mt-1.5 text-[12px] text-slate-500">
            Created {fmtDateTime(record?.createdAt)}
            {record?.effectiveOfferInr ?? customerOffer
              ? ` · Customer offer ${formatINR(customerOffer)}`
              : ' · No customer offer yet'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            v1 transport request
          </span>
        </div>
      </header>

      <div className="grid gap-3.5 lg:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.92fr)] xl:items-start">
        {/* ── Left: request, route, customer offer, timeline ─────────── */}
        <div className="space-y-3.5">
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.14em] text-[#061F40]">
              <UserRound className="h-4 w-4 text-amber-500" />
              Customer &amp; request
            </h2>
            <div className="mt-2">
              <InfoRow label="Customer" value={record?.customerName} />
              <InfoRow label="Phone" value={record?.customerPhone} mono />
              <InfoRow label="Vehicle type" value={record?.vehicleType} />
              <InfoRow label="Goods" value={[record?.materialGoods, record?.approxWeight].filter(Boolean).join(' · ')} />
              <InfoRow label="Pickup date" value={`${record?.pickupDate ? String(record.pickupDate).slice(0, 10) : '—'} ${record?.pickupTime || ''}`} />
              <InfoRow label="Distance" value={record?.distanceKm != null ? formatKm(record.distanceKm) : '—'} />
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.14em] text-[#061F40]">
              <RouteIcon className="h-4 w-4 text-amber-500" />
              Route
            </h2>
            <div className="mt-2 space-y-2 text-[12px]">
              <p className="flex gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                <span>
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">Pickup</span>
                  {record?.pickupAddress || '—'}
                </span>
              </p>
              <p className="flex gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                <span>
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">Drop</span>
                  {record?.dropAddress || '—'}
                </span>
              </p>
            </div>
          </section>

          <section className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 shadow-sm">
            <h2 className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.14em] text-amber-800">
              <IndianRupee className="h-4 w-4" />
              Customer Price Meter
            </h2>
            <div className="mt-2 flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Latest offer</p>
                <p className="text-3xl font-bold text-[#061F40]">{customerOffer ? formatINR(customerOffer) : '—'}</p>
              </div>
              <div className="text-right text-[11px] text-slate-600">
                <p>Recommended {formatINR(record?.offer?.recommendedMinInr)} – {formatINR(record?.offer?.recommendedMaxInr)}</p>
                <p>Meter cap {formatINR(record?.offer?.capInr)}</p>
                <p className="font-semibold text-amber-700">{record?.offer?.band?.label || 'Fair Offer'}</p>
              </div>
            </div>
            {record?.offer?.updatedAt ? (
              <p className="mt-2 flex items-center gap-1 text-[10.5px] text-slate-500">
                <Clock className="h-3 w-3" />
                Updated {fmtDateTime(record.offer.updatedAt)}
              </p>
            ) : null}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-[12px] font-bold uppercase tracking-[0.14em] text-[#061F40]">Timeline</h2>
            <ol className="mt-2 space-y-2">
              {(record?.timelineEvents || []).slice(-6).map((event) => (
                <li key={event.id || `${event.stage}-${event.occurredAt}`} className="flex gap-2 text-[11.5px]">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                  <div>
                    <p className="font-semibold text-[#061F40]">{event.title || event.stage}</p>
                    <p className="text-slate-500">{event.description}</p>
                    <p className="text-[10px] text-slate-400">{fmtDateTime(event.occurredAt)}</p>
                  </div>
                </li>
              ))}
              {(record?.timelineEvents || []).length === 0 ? (
                <li className="text-[11.5px] text-slate-400">No timeline events yet.</li>
              ) : null}
            </ol>
          </section>
        </div>

        {/* ── Right: read-only hire/quote summary (owned by Vehicle Hire) ── */}
        <div className="space-y-3.5">
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.14em] text-[#061F40]">
              <Truck className="h-4 w-4 text-amber-500" />
              Vehicle hire &amp; final quote
            </h2>

            {assigned ? (
              <div className="mt-3 space-y-2">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                  <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                    <BadgeCheck className="h-4 w-4" />
                    {quoteSent ? 'RESERVED — AWAITING CUSTOMER ACCEPTANCE' : 'BOOKING CONFIRMED'}
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold tracking-wider text-[#061F40]">
                    {record.assignedVehicleNumber}
                  </p>
                  <p className="text-[12px] text-slate-600">
                    {record.assignedDriverName} · {record.assignedDriverPhone}
                  </p>
                  {hasItemizedQuote ? (
                    <p className="mt-1 text-[12px] font-semibold text-emerald-700">
                      Final quote {formatINR(finalQuoteInr || record.quotedAmountInr)}
                    </p>
                  ) : null}
                </div>
                {record.assignedDriverPhone ? (
                  <a
                    href={`tel:${String(record.assignedDriverPhone).replace(/[^\d+]/g, '')}`}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-500"
                  >
                    <Phone className="h-4 w-4" />
                    Call Driver
                  </a>
                ) : null}
              </div>
            ) : (
              <p className="mt-2 text-[12px] leading-relaxed text-slate-500">
                No vehicle or driver has been hired for this request yet. Hiring and the
                itemized final quote are handled in the Vehicle Hire workspace.
              </p>
            )}

            {hasItemizedQuote ? (
              <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Itemized final quote</p>
                <div className="mt-1.5 space-y-1 text-[12px] text-slate-700">
                  <InfoRow label="Base freight" value={formatINR(record.baseFreightInr)} />
                  <InfoRow
                    label={`Waiting (${record.waitingDays || 0} day(s) × ₹100)`}
                    value={formatINR(record.waitingChargeInr)}
                  />
                  <InfoRow
                    label={`Additional${record.additionalChargeNote ? ` — ${record.additionalChargeNote}` : ''}`}
                    value={formatINR(record.additionalChargeInr)}
                  />
                  <InfoRow label="Final quote" value={formatINR(finalQuoteInr || record.quotedAmountInr)} />
                </div>
                {record.quoteSentAt ? (
                  <p className="mt-1 text-[10.5px] text-slate-400">Sent {fmtDateTime(record.quoteSentAt)}</p>
                ) : null}
              </div>
            ) : null}

            {hasHireTerms ? (
              <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Vendor hire terms</p>
                <div className="mt-1.5">
                  <InfoRow label="Vendor" value={record.vendorName} />
                  <InfoRow label="Billing model" value={record.hireBillingModel === 'COMMISSION' ? 'Commission' : 'Contract'} />
                  <InfoRow label="Gross hire" value={formatINR(record.grossVehicleHireInr)} />
                  <InfoRow label="Commission" value={formatINR(record.commissionInr)} />
                  <InfoRow label="Net vendor payable" value={formatINR(record.netVendorPayableInr)} />
                </div>
              </div>
            ) : null}

            {closed ? (
              <p className="mt-3 text-[11.5px] text-slate-500">
                This request is {status.replace(/_/g, ' ').toLowerCase()} and can no longer be hired or quoted.
                {record.quoteRejectedReason ? ` Decline reason: ${record.quoteRejectedReason}` : ''}
              </p>
            ) : (
              <button
                type="button"
                onClick={() => navigate(`/admin/vehicle-hire/${record.referenceCode}`)}
                className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#061F40] px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#0f3d7d]"
              >
                Open in Vehicle Hire &amp; Give Final Quote
                <ArrowRight className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
              </button>
            )}

            <p className="mt-2 text-[10.5px] leading-relaxed text-slate-400">
              Hiring, vendor terms and the customer quote are managed only in Vehicle Hire.
              The customer page reflects what is saved there on its next poll.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
