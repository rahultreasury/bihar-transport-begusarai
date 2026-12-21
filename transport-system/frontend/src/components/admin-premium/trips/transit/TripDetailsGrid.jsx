/**
 * TripDetailsGrid.jsx
 * ---------------------------------------------------------------------------
 * The two-column body of the Transit workspace.
 *
 * Left (lg:col-span-7): Route, Vehicle/Driver/Vendor and Trip Schedule/Customer
 * cards — each with a thin semantic top bar, tinted icon chip and a light
 * inner surface. Right column is supplied by RouteCorridorPanel.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Copy,
  Check,
  MapPin,
  Phone,
  Route,
  Truck,
  User,
  CalendarClock,
} from 'lucide-react';

import {
  DOT_TONE,
  ICON_CHIP_TONE,
  PILL_TONE,
  SOFT_TONE,
  cx,
  dedupeLocation,
  formatDateTime,
} from './transitUtils';

export default function TripDetailsGrid({
  trip,
  transit,
  statusMeta,
  expectedDelivery,
  onSetEta,
  rightColumn,
}) {
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <div className="min-w-0 space-y-5 lg:col-span-7">
        <RouteCard trip={trip} transit={transit} expectedDelivery={expectedDelivery} />
        <VehicleDriverVendorCard trip={trip} transit={transit} />
        <ScheduleCustomerCard
          trip={trip}
          transit={transit}
          statusMeta={statusMeta}
          expectedDelivery={expectedDelivery}
          onSetEta={onSetEta}
        />
      </div>
      <div className="min-w-0 space-y-5 lg:col-span-5">{rightColumn}</div>
    </div>
  );
}

/* ── Shared card shell ───────────────────────────────────────────────────── */

const TOP_BAR = {
  blue: 'bg-[#2563EB]',
  teal: 'bg-[#0D9488]',
  indigo: 'bg-[#6366F1]',
  amber: 'bg-[#F59E0B]',
  emerald: 'bg-[#10B981]',
  red: 'bg-[#EF4444]',
  slate: 'bg-[#94A3B8]',
};

export function DetailCard({ tone = 'blue', icon: Icon, title, subtitle, right, children, className = '' }) {
  return (
    <section
      className={cx(
        'relative overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_2px_10px_-3px_rgba(15,23,42,0.07)]',
        className,
      )}
    >
      <div className={cx('absolute inset-x-0 top-0 h-[3px]', TOP_BAR[tone] || TOP_BAR.blue)} aria-hidden="true" />
      <div className="flex flex-wrap items-start justify-between gap-2 px-4 pb-3 pt-4 sm:px-5 sm:pt-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', ICON_CHIP_TONE[tone] || ICON_CHIP_TONE.blue)}>
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[14px] font-bold leading-tight text-[#0F172A]">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-[11.5px] leading-snug text-[#64748B]">{subtitle}</p> : null}
          </div>
        </div>
        {right ? <div className="shrink-0">{right}</div> : null}
      </div>
      <div className="px-4 pb-4 sm:px-5 sm:pb-5">{children}</div>
    </section>
  );
}

/* ── Route card ──────────────────────────────────────────────────────────── */

function RouteCard({ trip, transit, expectedDelivery }) {
  const pickupRaw = transit?.trip?.pickup
    || [trip?.pickup_location, trip?.pickup_city].filter(Boolean).join(', ');
  const dropRaw = transit?.trip?.drop
    || [trip?.drop_location, trip?.drop_city].filter(Boolean).join(', ');
  const pickup = dedupeLocation(pickupRaw);
  const drop = dedupeLocation(dropRaw);
  const distanceKm = transit?.trip?.distance_km ?? trip?.distance_km ?? null;
  const hasDistance = distanceKm != null && Number.isFinite(Number(distanceKm));
  const status = String(transit?.status || trip?.status || '').toUpperCase();
  const overdue = Boolean(expectedDelivery)
    && new Date(expectedDelivery).getTime() < Date.now()
    && !['DELIVERED', 'COMPLETED', 'CANCELLED'].includes(status);

  return (
    <DetailCard
      tone="blue"
      icon={Route}
      title="Route"
      subtitle="Pickup and drop-off corridor"
      right={(
        <span
          className={cx(
            'inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-bold tabular-nums',
            hasDistance ? PILL_TONE.blue : PILL_TONE.slate,
          )}
        >
          {hasDistance ? `${Number(distanceKm).toLocaleString('en-IN')} km` : 'Not calculated'}
        </span>
      )}
    >
      <div className="rounded-xl border border-[#E2E8F0]/80 bg-[#F8FAFC] p-4">
        <div className="flex gap-3">
          {/* Vertical route track */}
          <div className="flex flex-col items-center pt-1.5" aria-hidden="true">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-[#A7F3D0] bg-[#ECFDF5]">
              <span className="h-2 w-2 rounded-full bg-[#10B981]" />
            </span>
            <span className="my-1.5 min-h-[42px] flex-1 border-l-2 border-dashed border-[#CBD5E1]" />
            <span
              className={cx(
                'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2',
                overdue
                  ? 'border-[#FECACA] bg-[#FEF2F2] text-[#EF4444]'
                  : 'border-[#FDE68A] bg-[#FFFBEB] text-[#F59E0B]',
              )}
            >
              <MapPin className="h-3 w-3" />
            </span>
          </div>

          <div className="min-w-0 flex-1 space-y-4">
            <div>
              <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Pickup</p>
              <p className="mt-1 break-words text-[13.5px] font-semibold leading-snug text-[#0F172A]">
                {pickup || 'Pickup address not recorded'}
              </p>
            </div>
            <div>
              <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Drop-off</p>
              <p className="mt-1 break-words text-[13.5px] font-semibold leading-snug text-[#0F172A]">
                {drop || 'Drop-off address not recorded'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </DetailCard>
  );
}

/* ── Vehicle, driver & vendor card ───────────────────────────────────────── */

async function copyToClipboard(text) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy path.
  }
  try {
    if (typeof document === 'undefined') return false;
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function VehicleDriverVendorCard({ trip, transit }) {
  const [copyState, setCopyState] = useState('idle');
  const timerRef = useRef(null);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const vehicleNumber = transit?.current_vehicle?.vehicle_number
    || trip?.vehicle_no
    || trip?.vehicle?.vehicle_number
    || null;
  const vehicleType = transit?.current_vehicle?.vehicle_type || trip?.vehicle?.vehicle_type || null;
  const driverName = transit?.driver?.driver_name
    || trip?.driver?.driver_name
    || trip?.driver?.name
    || null;
  const driverMobile = transit?.driver?.mobile
    || trip?.driver?.mobile
    || trip?.driver?.phone
    || null;
  const vendorName = transit?.vendor?.owner_name
    || trip?.transportOwner?.owner_name
    || trip?.transport_owner?.owner_name
    || null;

  const mobileText = driverMobile ? String(driverMobile) : '';
  const telHref = mobileText ? `tel:${mobileText.replace(/[^+\d]/g, '')}` : null;

  const handleCopy = async () => {
    if (!mobileText) return;
    const ok = await copyToClipboard(mobileText);
    setCopyState(ok ? 'copied' : 'failed');
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopyState('idle'), 2000);
  };

  return (
    <DetailCard
      tone="teal"
      icon={Truck}
      title="Vehicle, Driver & Vendor"
      subtitle="Assigned fleet and contact for this load"
    >
      <div className="space-y-4 rounded-xl border border-[#E2E8F0]/80 bg-[#F8FAFC] p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          {vehicleNumber ? (
            <span className="inline-flex max-w-full items-center rounded-lg border-2 border-[#0F172A] bg-white px-2.5 py-1 font-mono text-[15px] font-extrabold tracking-[0.06em] text-[#0F172A] tabular-nums">
              <span className="break-all">{vehicleNumber}</span>
            </span>
          ) : (
            <span className={cx('inline-flex items-center rounded-lg border border-dashed px-2.5 py-1 text-[12px] font-semibold', SOFT_TONE.slate)}>
              No vehicle assigned
            </span>
          )}
          {vehicleType ? (
            <span className={cx('inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-semibold', PILL_TONE.teal)}>
              {vehicleType}
            </span>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Driver</p>
            <p className="mt-1 break-words text-[13.5px] font-semibold text-[#0F172A]">
              {driverName || 'Not assigned'}
            </p>
            {mobileText ? (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <a
                  href={telHref}
                  className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#0F766E] tabular-nums underline-offset-2 hover:underline"
                  title={`Call ${driverName || 'driver'}`}
                >
                  <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {mobileText}
                </a>
                <button
                  type="button"
                  onClick={handleCopy}
                  className={cx(
                    'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10.5px] font-semibold transition-colors',
                    copyState === 'copied'
                      ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
                      : copyState === 'failed'
                        ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                        : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F1F5F9]',
                  )}
                  aria-label="Copy driver mobile number"
                >
                  {copyState === 'copied' ? (
                    <Check className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  )}
                  {copyState === 'copied' ? 'Copied' : copyState === 'failed' ? 'Copy failed' : 'Copy'}
                </button>
              </div>
            ) : (
              <p className="mt-1 text-[12px] text-[#64748B]">Mobile not recorded</p>
            )}
          </div>

          <div className="min-w-0">
            <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#64748B]">Vendor / Owner</p>
            <p className="mt-1 flex items-start gap-1.5 break-words text-[13.5px] font-semibold text-[#0F172A]">
              <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#64748B]" aria-hidden="true" />
              <span className="min-w-0 break-words">{vendorName || 'Not recorded'}</span>
            </p>
          </div>
        </div>
      </div>
    </DetailCard>
  );
}

/* ── Trip schedule & customer card ───────────────────────────────────────── */

function ScheduleCustomerCard({ trip, transit, statusMeta, expectedDelivery, onSetEta }) {
  const customer = transit?.customer || null;
  const user = trip?.user || null;
  const customerName = customer?.name
    || trip?.client?.company_name
    || [user?.first_name, user?.last_name].filter(Boolean).join(' ')
    || trip?.customer_name
    || null;
  const customerMeta = [
    customer?.kind ? String(customer.kind).toLowerCase() : null,
    customer?.phone || trip?.client?.phone || user?.phone || null,
  ].filter(Boolean).join(' · ');

  const dispatchedAt = transit?.dispatch?.dispatched_at || trip?.dispatched_at || null;
  const dispatchLabel = formatDateTime(dispatchedAt);
  const etaLabel = formatDateTime(expectedDelivery);

  const fields = [
    {
      key: 'customer',
      label: 'Customer',
      icon: User,
      content: (
        <>
          <p className={cx('break-words text-[13.5px] font-semibold', customerName ? 'text-[#0F172A]' : 'text-[#64748B]')}>
            {customerName || 'Not linked'}
          </p>
          {customerName && customerMeta ? (
            <p className="mt-0.5 break-words text-[11.5px] text-[#64748B] tabular-nums">{customerMeta}</p>
          ) : null}
        </>
      ),
    },
    {
      key: 'dispatch',
      label: 'Dispatch Date & Time',
      icon: CalendarClock,
      content: (
        <p className={cx('break-words text-[13.5px] font-semibold tabular-nums', dispatchLabel ? 'text-[#0F172A]' : 'text-[#64748B]')}>
          {dispatchLabel || 'Not dispatched yet'}
        </p>
      ),
    },
    {
      key: 'eta',
      label: 'ETA / Expected Delivery',
      content: etaLabel ? (
        <p className="break-words text-[13.5px] font-semibold text-[#0F172A] tabular-nums">{etaLabel}</p>
      ) : (
        <button
          type="button"
          onClick={onSetEta}
          className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#B45309] underline decoration-dotted underline-offset-2 transition-colors hover:text-[#92400E]"
        >
          + Set ETA
        </button>
      ),
    },
    {
      key: 'status',
      label: 'Current Status',
      content: (
        <span
          className={cx(
            'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.06em]',
            PILL_TONE[statusMeta.tone] || PILL_TONE.slate,
          )}
        >
          <span className={cx('h-1.5 w-1.5 shrink-0 rounded-full', DOT_TONE[statusMeta.tone] || DOT_TONE.slate)} aria-hidden="true" />
          {statusMeta.label}
        </span>
      ),
    },
  ];

  return (
    <DetailCard
      tone="indigo"
      icon={CalendarClock}
      title="Trip Schedule & Customer"
      subtitle="Who booked it and when it is expected"
    >
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {fields.map((field) => (
          <div key={field.key} className="min-w-0 rounded-xl border border-[#E2E8F0]/80 bg-[#F8FAFC] px-3.5 py-3">
            <dt className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
              {field.icon ? <field.icon className="h-3 w-3" aria-hidden="true" /> : null}
              {field.label}
            </dt>
            <dd className="mt-1.5">{field.content}</dd>
          </div>
        ))}
      </dl>
    </DetailCard>
  );
}
