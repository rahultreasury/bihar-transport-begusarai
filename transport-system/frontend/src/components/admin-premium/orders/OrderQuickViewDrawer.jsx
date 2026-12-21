import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CalendarDays,
  Clock,
  Eye,
  Mail,
  MapPin,
  Phone,
  Truck,
  UserRound,
  Wallet,
  X,
} from 'lucide-react';
import { adminAPI } from '../../../services/api';
import { ORDER_STAGES, STAGE_INDEX } from '../../../utils/orderStatus';
import { formatDate, inr } from '../../../utils/orderFormat';
import CopyButton from './CopyButton';
import OrderStagePill from './OrderStagePill';
import {
  contextualTripLink,
  normalizeOrder,
  telHref,
  ATTENTION_REASON_LABELS,
} from './orderView';

const TRIP_LINK_PATTERN =
  /^\/admin\/trips\/[^/]+(?:\/(?:vehicle-hire|loading|dispatch|transit|delivery|pod|completed))?$/;

function PendingPill({ label = 'Pending', title }) {
  return (
    <span
      title={title}
      className="inline-flex items-center rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[10.5px] font-semibold leading-4 text-[#D97706]"
    >
      {label}
    </span>
  );
}

function SectionCard({ accent, icon: Icon, iconBg, iconColor, title, action, children }) {
  return (
    <section
      className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-sm"
      style={{ borderTopWidth: '3px', borderTopColor: accent }}
    >
      <div className="flex items-center justify-between gap-2 px-3.5 pb-1 pt-3">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
            style={{ backgroundColor: iconBg, color: iconColor }}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <h3 className="truncate text-[11px] font-bold uppercase tracking-[0.1em] text-[#334155]">
            {title}
          </h3>
        </div>
        {action}
      </div>
      <div className="px-3.5 pb-3.5 pt-2">{children}</div>
    </section>
  );
}

function PhoneRow({ label = 'Phone', phone, tone = '#4F46E5' }) {
  if (!phone) return null;
  const href = telHref(phone);
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-[#F1F5F9] bg-[#F8FAFC] px-2.5 py-1.5">
      <div className="flex min-w-0 items-center gap-2">
        <Phone className="h-3.5 w-3.5 shrink-0 text-[#64748B]" aria-hidden="true" />
        <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#94A3B8]">
          {label}
        </span>
      </div>
      <div className="flex min-w-0 items-center gap-0.5">
        {href ? (
          <a
            href={href}
            className="truncate text-[12px] font-semibold tabular-nums hover:underline"
            style={{ color: tone }}
          >
            {phone}
          </a>
        ) : (
          <span className="truncate text-[12px] font-semibold text-[#334155] tabular-nums">
            {phone}
          </span>
        )}
        <CopyButton text={phone} label={`Copy ${label.toLowerCase()}`} />
      </div>
    </div>
  );
}

function LifecycleRail({ order }) {
  const currentIndex = Math.max(
    0,
    Math.min(
      ORDER_STAGES.length - 1,
      order.stageIndex ?? STAGE_INDEX[order.stageKey] ?? 0
    )
  );
  const currentDot = order.stage?.dot || '#F59E0B';
  return (
    <div>
      <div className="flex items-center gap-1" role="list" aria-label="Lifecycle stages">
        {ORDER_STAGES.map((stage, index) => {
          const done = index < currentIndex;
          const current = index === currentIndex;
          const state = done ? 'done' : current ? (order.blocked ? 'blocked' : 'current') : 'upcoming';
          const color = current ? currentDot : done ? '#059669' : '#E2E8F0';
          return (
            <span
              key={stage.key}
              role="listitem"
              title={`${stage.label} — ${state}`}
              aria-label={`${stage.label}: ${state}`}
              className="h-2 flex-1 rounded-full transition-colors"
              style={{ backgroundColor: color }}
            />
          );
        })}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-[#94A3B8]">
        <span>{ORDER_STAGES[0].label}</span>
        <span className="font-bold text-[#334155] tabular-nums">
          Stage {currentIndex + 1} of {ORDER_STAGES.length}
        </span>
        <span>{ORDER_STAGES[ORDER_STAGES.length - 1].label}</span>
      </div>
    </div>
  );
}

export default function OrderQuickViewDrawer({ open, order, onClose }) {
  const orderKey = order?.bookingNumber || '';
  const [detail, setDetail] = useState(order || null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(false);
  const [financials, setFinancials] = useState(null);
  const closeBtnRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = setTimeout(() => closeBtnRef.current?.focus(), 0);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      clearTimeout(focusTimer);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !order) return undefined;
    let cancelled = false;
    setDetail(order);
    setDetailError(false);
    setFinancials(null);
    setDetailLoading(true);
    adminAPI
      .getBookingByNumber(order.bookingNumber)
      .then((res) => {
        if (cancelled) return;
        const raw = res?.data?.data;
        if (raw) setDetail(normalizeOrder(raw));
      })
      .catch(() => {
        if (cancelled) return;
        // The list row already carries hydrated data; keep it visible and
        // only flag that the live refresh did not complete.
        setDetailError(true);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, orderKey]);

  const o = detail || order;

  useEffect(() => {
    if (!open || !o?.tripId) {
      setFinancials(null);
      return undefined;
    }
    let cancelled = false;
    adminAPI
      .getTripFinancialSummary(o.tripId)
      .then((res) => {
        if (cancelled) return;
        const data = res?.data?.data;
        setFinancials(data && typeof data === 'object' ? data : null);
      })
      .catch(() => {
        if (!cancelled) setFinancials(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, o?.tripId]);

  const financialRows = useMemo(() => {
    if (!financials) return [];
    const pick = (value) => {
      const n = Number(value);
      return Number.isFinite(n) ? n : null;
    };
    const rows = [
      { key: 'freight', label: 'Freight', value: pick(financials.freight) },
      { key: 'collected', label: 'Collected', value: pick(financials.customerCollected) },
      { key: 'due', label: 'Balance Due', value: pick(financials.customerDue), tone: '#DC2626' },
      { key: 'commission', label: 'BT Commission', value: pick(financials.btCommission) },
      { key: 'owner', label: 'Owner Share', value: pick(financials.ownerShare) },
    ];
    if (!rows.some((row) => row.value !== null && row.value > 0)) return [];
    return rows.filter((row) => row.value !== null);
  }, [financials]);

  if (!open || !order || !o) return null;

  const tripLinkRaw = o.tripId ? contextualTripLink(o) : null;
  const tripLink =
    tripLinkRaw && TRIP_LINK_PATTERN.test(tripLinkRaw.to) ? tripLinkRaw : null;
  const ownerPhoneHref = telHref(o.ownerMobile);
  const workspacePath = `/admin/bookings/${encodeURIComponent(o.bookingNumber)}`;
  const hasCustomer = Boolean(
    o.customerName || o.customerPhone || o.customerEmail || o.customerAddress
  );
  const attentionLabels = (o.attentionReasons || [])
    .map((reason) => ATTENTION_REASON_LABELS[reason] || reason)
    .filter(Boolean);
  const displayAddress = (value) =>
    !value || value === '—' ? 'Address not recorded' : value;

  return (
    <div className="fixed inset-0 z-[80]" role="presentation">
      <button
        type="button"
        aria-label="Close quick preview"
        onClick={onClose}
        className="absolute inset-0 h-full w-full cursor-default bg-[#0B1E3B]/55 backdrop-blur-[1px]"
        tabIndex={-1}
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-quick-view-title"
        className="absolute inset-y-0 right-0 flex w-full max-w-full flex-col bg-[#F8FAFC] shadow-[-16px_0_48px_-20px_rgba(11,30,59,0.45)] sm:max-w-[480px]"
      >
        <header className="relative shrink-0 overflow-hidden bg-gradient-to-br from-[#0B1E3B] via-[#0F2748] to-[#14325B] px-4 pb-4 pt-4 text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-14 -top-16 h-40 w-40 rounded-full bg-[#F59E0B]/10 blur-2xl"
          />
          <div className="relative flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Quick View
            </span>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close quick view"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] text-white/75 transition-colors hover:bg-white/[0.14] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="relative mt-2 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-0.5">
                <h2
                  id="order-quick-view-title"
                  className="truncate whitespace-nowrap text-xl font-bold tracking-tight text-white tabular-nums"
                >
                  {o.bookingNumber}
                </h2>
                <CopyButton
                  text={o.bookingNumber}
                  label="Copy booking ID"
                  title="Copy booking ID"
                  variant="dark"
                />
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10.5px]">
                {o.tripId ? (
                  <span className="inline-flex max-w-full items-center gap-1 rounded-md border border-white/10 bg-white/[0.06] px-1.5 py-0.5 font-medium text-white/75 tabular-nums">
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#F59E0B]"
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      Trip {o.tripNumber || `#${o.tripId}`}
                    </span>
                  </span>
                ) : (
                  <span className="text-white/45">No linked trip</span>
                )}
                {o.needsAttention ? (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A]/25 bg-[#F59E0B]/10 px-1.5 py-0.5 font-semibold text-[#FDE68A]">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    Data attention
                  </span>
                ) : null}
              </div>
            </div>
            <div className="shrink-0">
              <OrderStagePill order={o} barClassName="w-24" trackClassName="bg-white/20" />
            </div>
          </div>

          {attentionLabels.length ? (
            <p className="relative mt-2.5 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1.5 text-[10.5px] leading-4 text-white/65">
              {attentionLabels.join(' · ')}
            </p>
          ) : null}

          {detailError ? (
            <p className="relative mt-2 text-[10.5px] font-medium text-[#FDE68A]/85">
              Live refresh unavailable — showing the latest list data.
            </p>
          ) : null}
        </header>

        <div className="relative h-0.5 w-full shrink-0 overflow-hidden bg-transparent">
          {detailLoading ? (
            <div className="h-full w-1/3 animate-pulse rounded-full bg-[#F59E0B]" />
          ) : null}
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-3.5 py-3.5">
          <SectionCard
            accent="#2563EB"
            icon={MapPin}
            iconBg="#EFF6FF"
            iconColor="#2563EB"
            title="Route"
            action={
              o.distanceLabel && o.distanceLabel !== '—' ? (
                <span className="inline-flex shrink-0 items-center rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[10.5px] font-semibold text-[#2563EB] tabular-nums">
                  {o.distanceLabel}
                </span>
              ) : null
            }
          >
            <div className="flex gap-2.5">
              <div className="mt-1 flex shrink-0 flex-col items-center" aria-hidden="true">
                <span className="h-2 w-2 rounded-full bg-[#2563EB]" />
                <span className="my-0.5 min-h-[52px] w-px flex-1 bg-[#CBD5E1]" />
                <span className="h-2 w-2 rounded-full bg-[#0D9488]" />
              </div>
              <div className="min-w-0 flex-1 space-y-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#94A3B8]">
                    Pickup
                  </p>
                  <p className="mt-1 break-words text-[12px] font-medium leading-5 text-[#0F172A]">
                    {displayAddress(o.originFull)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#94A3B8]">
                    Drop
                  </p>
                  <p className="mt-1 break-words text-[12px] leading-5 text-[#334155]">
                    {displayAddress(o.destinationFull)}
                  </p>
                </div>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[#F1F5F9] pt-2.5 text-[10.5px] text-[#64748B]">
              <span className="inline-flex items-center gap-1 tabular-nums">
                <CalendarDays className="h-3 w-3 text-[#94A3B8]" aria-hidden="true" />
                Pickup {o.pickupDate ? formatDate(o.pickupDate) : o.dateLabel}
              </span>
              {o.ageLabel ? (
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Clock className="h-3 w-3 text-[#94A3B8]" aria-hidden="true" />
                  {o.ageLabel}
                </span>
              ) : null}
              {o.slaHint ? (
                <span className="inline-flex items-center rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-semibold text-[#92400E] tabular-nums">
                  {o.slaHint}
                </span>
              ) : null}
            </div>
          </SectionCard>

          <SectionCard
            accent="#4F46E5"
            icon={UserRound}
            iconBg="#EEF2FF"
            iconColor="#4F46E5"
            title="Customer & Contact"
          >
            {hasCustomer ? (
              <div className="space-y-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] text-[12px] font-bold text-[#4F46E5]"
                    aria-hidden="true"
                  >
                    {o.customerInitials || '•'}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-bold text-[#0F172A]">
                      {o.customerName || 'Not linked'}
                    </p>
                    <p className="mt-0.5 text-[10.5px] text-[#94A3B8]">
                      {o.customerName ? 'Customer / client on record' : 'Customer not linked'}
                    </p>
                  </div>
                </div>
                <PhoneRow label="Phone" phone={o.customerPhone} tone="#4F46E5" />
                {o.customerEmail ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[#F1F5F9] bg-[#F8FAFC] px-2.5 py-1.5">
                    <span className="flex min-w-0 items-center gap-2">
                      <Mail className="h-3.5 w-3.5 shrink-0 text-[#64748B]" aria-hidden="true" />
                      <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#94A3B8]">
                        Email
                      </span>
                    </span>
                    <a
                      href={`mailto:${o.customerEmail}`}
                      className="min-w-0 truncate text-[11.5px] font-medium text-[#4F46E5] hover:underline"
                      title={o.customerEmail}
                    >
                      {o.customerEmail}
                    </a>
                  </div>
                ) : null}
                {o.customerAddress ? (
                  <div className="rounded-lg border border-[#F1F5F9] bg-[#F8FAFC] px-2.5 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#94A3B8]">
                      Address
                    </p>
                    <p className="mt-1 break-words text-[11.5px] leading-4 text-[#334155]">
                      {o.customerAddress}
                    </p>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="flex items-start gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D97706]" aria-hidden="true" />
                <div>
                  <p className="text-[11.5px] font-semibold text-[#92400E]">Customer not linked</p>
                  <p className="mt-0.5 text-[10.5px] leading-4 text-[#92400E]/75">
                    No user or client record is attached to this booking yet.
                  </p>
                </div>
              </div>
            )}
          </SectionCard>

          <SectionCard
            accent="#0D9488"
            icon={Truck}
            iconBg="#F0FDFA"
            iconColor="#0D9488"
            title="Assigned Fleet"
          >
            {!o.vehicleNumber && !o.driverName ? (
              <div className="flex items-start gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D97706]" aria-hidden="true" />
                <div>
                  <p className="text-[11.5px] font-semibold text-[#92400E]">
                    Vehicle &amp; driver pending
                  </p>
                  <p className="mt-0.5 text-[10.5px] leading-4 text-[#92400E]/75">
                    No fleet has been assigned to this order yet. Open the workspace or
                    vehicle hire step to assign one.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 rounded-lg border border-[#F1F5F9] bg-[#F8FAFC] px-2.5 py-2">
                  <span className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#94A3B8]">
                    <Truck className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
                    Vehicle
                  </span>
                  {o.vehicleNumber ? (
                    <div className="min-w-0 text-right">
                      <p
                        className="truncate font-mono text-[12px] font-bold tracking-wide text-[#0F172A] tabular-nums"
                        title={o.vehicleNumber}
                      >
                        {o.vehicleNumber}
                      </p>
                      {o.vehicleName || o.vehicleType ? (
                        <p className="truncate text-[10px] text-[#64748B]">
                          {[o.vehicleName, o.vehicleType].filter(Boolean).join(' · ')}
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <PendingPill title="Vehicle not assigned yet" />
                  )}
                </div>

                <div className="rounded-lg border border-[#F1F5F9] bg-[#F8FAFC] px-2.5 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#94A3B8]">
                      <UserRound className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
                      Driver
                    </span>
                    {o.driverName ? (
                      <p
                        className="min-w-0 truncate text-[12px] font-bold text-[#0D9488]"
                        title={o.driverName}
                      >
                        {o.driverName}
                      </p>
                    ) : (
                      <PendingPill title="Driver not assigned yet" />
                    )}
                  </div>
                  {o.driverName && o.driverMobile ? (
                    <div className="mt-1.5 flex items-center justify-end gap-0.5">
                      {telHref(o.driverMobile) ? (
                        <a
                          href={telHref(o.driverMobile)}
                          className="text-[11.5px] font-semibold text-[#0D9488] tabular-nums hover:underline"
                        >
                          {o.driverMobile}
                        </a>
                      ) : (
                        <span className="text-[11.5px] font-semibold text-[#334155] tabular-nums">
                          {o.driverMobile}
                        </span>
                      )}
                      <CopyButton text={o.driverMobile} label="Copy driver mobile" />
                    </div>
                  ) : null}
                </div>

                {o.ownerName ? (
                  <div className="rounded-lg border border-[#F1F5F9] bg-[#F8FAFC] px-2.5 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#94A3B8]">
                        <Building2 className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
                        Vendor / Owner
                      </span>
                      <p
                        className="min-w-0 truncate text-[12px] font-semibold text-[#0F172A]"
                        title={o.ownerName}
                      >
                        {o.ownerName}
                      </p>
                    </div>
                    {o.ownerMobile ? (
                      <div className="mt-1.5 flex items-center justify-end gap-0.5">
                        {ownerPhoneHref ? (
                          <a
                            href={ownerPhoneHref}
                            className="text-[11.5px] font-semibold text-[#334155] tabular-nums hover:underline"
                          >
                            {o.ownerMobile}
                          </a>
                        ) : (
                          <span className="text-[11.5px] font-semibold text-[#334155] tabular-nums">
                            {o.ownerMobile}
                          </span>
                        )}
                        <CopyButton text={o.ownerMobile} label="Copy vendor mobile" />
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            )}
          </SectionCard>

          <SectionCard
            accent="#0B1E3B"
            icon={Activity}
            iconBg="#F1F5F9"
            iconColor="#334155"
            title="Lifecycle Progress"
            action={<span className="text-[10px] font-semibold text-[#64748B] tabular-nums">{o.progressPct ?? 0}%</span>}
          >
            <div className="space-y-2.5">
              <OrderStagePill order={o} showProgress barClassName="w-full" />
              <LifecycleRail order={o} />
              {o.nextAction ? (
                <p className="rounded-lg border border-[#F1F5F9] bg-[#F8FAFC] px-2.5 py-2 text-[11px] leading-4 text-[#475569]">
                  <span className="font-semibold text-[#334155]">Next step:</span>{' '}
                  {o.nextAction}
                </p>
              ) : null}
            </div>
          </SectionCard>

          {financialRows.length > 0 ? (
            <SectionCard
              accent="#D97706"
              icon={Wallet}
              iconBg="#FFFBEB"
              iconColor="#D97706"
              title="Financial Snapshot"
            >
              <div className="grid grid-cols-2 gap-2">
                {financialRows.map((row) => (
                  <div
                    key={row.key}
                    className="rounded-lg border border-[#F1F5F9] bg-[#F8FAFC] px-2.5 py-2"
                  >
                    <p className="text-[9.5px] font-semibold uppercase tracking-[0.09em] text-[#94A3B8]">
                      {row.label}
                    </p>
                    <p
                      className="mt-1 text-[12.5px] font-bold tabular-nums"
                      style={{ color: row.tone || '#0F172A' }}
                    >
                      {inr(row.value)}
                    </p>
                  </div>
                ))}
              </div>
            </SectionCard>
          ) : null}
        </div>

        <footer className="shrink-0 border-t border-[#E2E8F0] bg-white px-3.5 py-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link
              to={workspacePath}
              onClick={onClose}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3 py-2.5 text-[12px] font-bold text-white transition-colors hover:bg-[#14325B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]/50"
            >
              Open Full Workspace
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            {tripLink ? (
              <Link
                to={tripLink.to}
                onClick={onClose}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2.5 text-[12px] font-semibold text-[#0B1E3B] transition-colors hover:border-[#FDE68A] hover:bg-[#FFFBEB] hover:text-[#92400E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]/40"
              >
                {tripLink.label}
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : null}
          </div>
        </footer>
      </aside>
    </div>
  );
}
