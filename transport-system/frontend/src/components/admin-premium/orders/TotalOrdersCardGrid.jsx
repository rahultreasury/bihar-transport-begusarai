import React from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Eye,
  MapPin,
  Phone,
  Truck,
  UserRound,
} from 'lucide-react';
import CopyButton from './CopyButton';
import OrderStagePill from './OrderStagePill';
import { initialsOf, telHref } from './orderView';

export default function TotalOrdersCardGrid({
  orders = [],
  selectedIds,
  onToggleSelect,
  onOpenQuickView,
}) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {orders.map((order) => {
        const checked = Boolean(selectedIds?.has(order.bookingNumber));
        const phoneHref = telHref(order.customerPhone);
        return (
          <article
            key={order.bookingId ?? order.bookingNumber}
            className="relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-sm transition-shadow hover:shadow-[0_10px_28px_-16px_rgba(15,23,42,0.28)]"
          >
            <span
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-1"
              style={{ backgroundColor: order.stage?.dot || '#94A3B8' }}
            />

            <div className="flex flex-1 flex-col gap-3.5 p-4 pt-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-0.5">
                    <Link
                      to={`/admin/bookings/${encodeURIComponent(order.bookingNumber)}`}
                      className="whitespace-nowrap text-[13px] font-bold tracking-tight text-[#0F172A] tabular-nums transition-colors hover:text-[#D97706]"
                    >
                      {order.bookingNumber}
                    </Link>
                    <CopyButton text={order.bookingNumber} label="Copy booking number" />
                  </div>
                  {order.tripId ? (
                    <Link
                      to={`/admin/trips/${encodeURIComponent(order.tripId)}`}
                      title={`Linked trip ${order.tripNumber || order.tripId}`}
                      className="mt-1 inline-flex max-w-full items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5 text-[10.5px] font-medium text-[#334155] transition-colors hover:border-[#C7D2FE] hover:bg-[#EEF2FF] hover:text-[#4F46E5]"
                    >
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#4F46E5]"
                        aria-hidden="true"
                      />
                      <span className="truncate tabular-nums">
                        {order.tripNumber || `Trip #${order.tripId}`}
                      </span>
                    </Link>
                  ) : (
                    <p className="mt-1 text-[10.5px] text-[#94A3B8]">No linked trip</p>
                  )}
                </div>

                <div className="flex shrink-0 items-start gap-2">
                  {order.needsAttention ? (
                    <span
                      title={(order.attentionLabels || []).join(' · ')}
                      className="mt-0.5 inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#FFFBEB] text-[#D97706]"
                    >
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    </span>
                  ) : null}
                  <label className="mt-0.5 inline-flex cursor-pointer items-center justify-center">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleSelect?.(order)}
                      aria-label={`Select order ${order.bookingNumber}`}
                      className="h-3.5 w-3.5 cursor-pointer rounded border-[#CBD5E1] accent-[#0B1E3B] focus:ring-2 focus:ring-[#F59E0B]/30"
                    />
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-start justify-between gap-2">
                <OrderStagePill order={order} showProgress barClassName="w-32" />
                <div className="text-right">
                  <p className="whitespace-nowrap text-[12px] font-medium text-[#0F172A] tabular-nums">
                    {order.dateLabel}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center justify-end gap-1">
                    {order.ageLabel ? (
                      <span className="text-[10.5px] text-[#64748B] tabular-nums">
                        {order.ageLabel}
                      </span>
                    ) : null}
                    {order.slaHint ? (
                      <span
                        title="Awaiting vehicle / dispatch for more than 48 hours"
                        className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-semibold text-[#92400E] tabular-nums"
                      >
                        <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                        {order.slaHint}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="flex min-w-0 items-start gap-2.5">
                {order.customerName ? (
                  <>
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] text-[11px] font-bold text-[#4F46E5]"
                      aria-hidden="true"
                    >
                      {order.customerInitials || initialsOf(order.customerName) || '•'}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p
                        className="truncate text-[12.5px] font-semibold text-[#0F172A]"
                        title={order.customerName}
                      >
                        {order.customerName}
                      </p>
                      {order.customerPhone ? (
                        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[#64748B] tabular-nums">
                          <Phone className="h-3 w-3 text-[#94A3B8]" aria-hidden="true" />
                          {phoneHref ? (
                            <a
                              href={phoneHref}
                              className="hover:text-[#4F46E5] hover:underline"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {order.customerPhone}
                            </a>
                          ) : (
                            order.customerPhone
                          )}
                        </p>
                      ) : (
                        <p className="mt-0.5 text-[11px] text-[#94A3B8]">No phone on record</p>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F1F5F9] text-[#64748B]"
                      aria-hidden="true"
                    >
                      <UserRound className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-medium text-[#64748B]">Not linked</p>
                      <p className="mt-0.5 text-[11px] text-[#94A3B8]">Customer not linked</p>
                    </div>
                  </>
                )}
              </div>

              <div
                className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3"
                title={`${order.originFull} → ${order.destinationFull}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#64748B]">
                    Route
                  </p>
                  {order.distanceLabel && order.distanceLabel !== '—' ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-2 py-0.5 text-[10.5px] font-semibold text-[#334155] tabular-nums">
                      <MapPin className="h-2.5 w-2.5 text-[#2563EB]" aria-hidden="true" />
                      {order.distanceLabel}
                    </span>
                  ) : null}
                </div>
                <div className="mt-2.5 flex gap-2.5">
                  <div className="mt-1 flex shrink-0 flex-col items-center" aria-hidden="true">
                    <span className="h-2 w-2 rounded-full bg-[#2563EB]" />
                    <span className="my-0.5 h-8 w-px bg-[#CBD5E1]" />
                    <span className="h-2 w-2 rounded-full bg-[#0D9488]" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#94A3B8]">
                        Pickup
                      </p>
                      <p className="mt-0.5 break-words text-[12px] font-medium leading-4 text-[#0F172A]">
                        {order.originFull}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#94A3B8]">
                        Drop
                      </p>
                      <p className="mt-0.5 break-words text-[12px] leading-4 text-[#334155]">
                        {order.destinationFull}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex min-w-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                    order.vehicleNumber
                      ? 'border-[#E2E8F0] bg-white text-[#0F172A]'
                      : 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
                  }`}
                  title={order.vehicleType || order.vehicleNumber || 'Vehicle not assigned yet'}
                >
                  <Truck
                    className={`h-3.5 w-3.5 shrink-0 ${
                      order.vehicleNumber ? 'text-[#64748B]' : 'text-[#D97706]'
                    }`}
                    aria-hidden="true"
                  />
                  {order.vehicleNumber ? (
                    <span className="font-mono tracking-wide tabular-nums">
                      {order.vehicleNumber}
                    </span>
                  ) : (
                    <span>Vehicle pending</span>
                  )}
                </span>

                <span
                  className={`inline-flex min-w-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                    order.driverName
                      ? 'border-[#99F6E4] bg-[#F0FDFA] text-[#0D9488]'
                      : 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
                  }`}
                  title={order.driverMobile ? `${order.driverName} · ${order.driverMobile}` : order.driverName || 'Driver not assigned yet'}
                >
                  <UserRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {order.driverName ? (
                    <span className="max-w-[170px] truncate">{order.driverName}</span>
                  ) : (
                    <span>Driver pending</span>
                  )}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-3">
                <button
                  type="button"
                  onClick={() => onOpenQuickView?.(order)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[#334155] transition-colors hover:bg-[#F8FAFC] hover:text-[#0F172A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]/40"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  Quick Preview
                </button>
                <Link
                  to={`/admin/bookings/${encodeURIComponent(order.bookingNumber)}`}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11.5px] font-bold text-[#0B1E3B] transition-colors hover:bg-[#FFFBEB] hover:text-[#D97706] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]/40"
                >
                  View
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
