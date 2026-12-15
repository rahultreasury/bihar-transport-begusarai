/**
 * AdminQuotationConfirm.jsx
 * ---------------------------------------------------------------------------
 * Confirmation screen before converting a quotation to an order.
 * Route: /admin/enquiries/:id/quotation/confirm
 *
 * Displays all enquiry and quotation details for final review before
 * the admin clicks the final "CONFIRM ORDER" button.
 */

import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useContext } from 'react';
import { AuthContext } from '../contexts/AuthContext';
import { adminEnquiryAPI } from '../services/enquiryAPI';
import AdminShell from '../components/admin-premium/layout/AdminShell';
import { DEFAULT_NAV_ITEMS } from '../components/admin-premium/layout/AdminSidebar';
import {
  AlertCircle,
  ArrowLeft,
  Calculator,
  CheckCircle2,
  Loader2,
  MapPin,
  Package,
  Save,
  Shield,
  Truck,
  User,
  X,
} from 'lucide-react';
import {
  Panel,
  Notice,
  PrimaryButton,
  GhostButton,
  NavyButton,
  FactGrid,
  inputClass,
  EditModeProvider,
} from '../components/admin-premium/enquiries/EnquiryUI';

function formatINR(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '₹0.00';
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatINRCompact(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '₹0';
  return `₹${n.toLocaleString('en-IN')}`;
}

function SectionHeader({ title, icon: Icon }) {
  return (
    <h2 className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-[0.08em] text-slate-900">
      <Icon className="h-4 w-4 shrink-0 text-amber-500" strokeWidth={2} aria-hidden="true" />
      {title}
    </h2>
  );
}

function DetailRow({ label, value, icon: Icon }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 py-2 last:border-b-0">
      <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-500">
        {Icon ? <Icon className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" /> : null}
        {label}
      </span>
      <span className="min-w-0 break-words text-right text-[13px] font-medium text-slate-800">
        {value === null || value === undefined || value === '' ? '—' : value}
      </span>
    </div>
  );
}

function MoneyRow({ label, value, bold = false, accent = false }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2 border-b border-slate-100">
      <span className={`text-[13px] ${bold ? 'font-semibold' : 'font-medium'} text-slate-700`}>{label}</span>
      <span className={`font-mono text-[14px] font-bold tabular-nums ${bold ? 'text-[16px]' : ''} ${accent ? 'text-amber-600' : 'text-slate-900'}`}>
        {formatINR(value)}
      </span>
    </div>
  );
}

function LoadingButton({ children, loading, ...rest }) {
  return (
    <button
      {...rest}
      disabled={loading}
      className={`inline-flex items-center justify-center gap-1.5 ${rest.className || ''} disabled:opacity-50 disabled:cursor-not-allowed`}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} /> : children}
    </button>
  );
}

export default function AdminQuotationConfirm() {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const { id } = useParams();

  const [enquiry, setEnquiry] = useState(null);
  const [quotation, setQuotation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [enqRes, quoRes] = await Promise.all([
        adminEnquiryAPI.get(id),
        adminEnquiryAPI.getQuotation(id).catch(() => ({ data: { data: { quotation: null } } })),
      ]);

      const enq = enqRes.data?.data;
      const quo = quoRes.data?.data?.quotation;

      if (!enq) throw new Error('Enquiry not found');
      if (!quo) throw new Error('Quotation not found');

      setEnquiry(enq);
      setQuotation(quo);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load confirmation data');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!user) {
      navigate('/login', { replace: true });
      return;
    }
    loadData();
  }, [user, navigate, loadData]);

  const handleConfirm = useCallback(async () => {
    if (
      enquiry?.workflow_type === 'ADMIN_DIRECT_ORDER' &&
      String(enquiry?.source || '').toUpperCase() !== 'ONLINE'
    ) {
      setError('Direct orders must be confirmed from the quotation screen, not this approval screen.');
      return;
    }
    if (!window.confirm('Are you sure you want to confirm this order? This will create the Booking and Trip. This action cannot be undone.')) return;

    setConfirming(true);
    setError(null);
    try {
      const res = await adminEnquiryAPI.confirmOrder(id);
      const data = res.data.data;

      if (data.already_confirmed) {
        alert('This enquiry was already converted into an order.');
      } else {
        alert('Order confirmed successfully!');
      }

      if (data.order) {
        navigate(`/admin/bookings/${data.order.booking_number}`);
      } else {
        navigate(`/admin/enquiries/${id}`);
      }
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to confirm order');
    } finally {
      setConfirming(false);
    }
  }, [id, navigate, enquiry?.workflow_type, enquiry?.source]);

  const handleBack = useCallback(() => {
    navigate(`/admin/enquiries/${id}/quotation`);
  }, [id, navigate]);

  if (loading) {
    return (
      <AdminShell navItems={DEFAULT_NAV_ITEMS} activeKey="enquiries" onNav={() => {}}>
        <div className="bg-surface min-h-screen flex items-center justify-center">
          <div className="flex items-center gap-3 text-slate-500">
            <Loader2 className="h-6 w-6 animate-spin" strokeWidth={2} />
            <span>Loading confirmation...</span>
          </div>
        </div>
      </AdminShell>
    );
  }

  if (error) {
    return (
      <AdminShell navItems={DEFAULT_NAV_ITEMS} activeKey="enquiries" onNav={() => {}}>
        <div className="bg-surface min-h-screen flex items-center justify-center p-4">
          <div className="w-full max-w-md text-center">
            <AlertCircle className="mx-auto h-12 w-12 text-red-500" strokeWidth={1.5} />
            <h1 className="mt-4 text-xl font-bold text-slate-900">Unable to Load Confirmation</h1>
            <p className="mt-2 text-slate-600">{error}</p>
            <button onClick={handleBack} className="mt-6 inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-bold text-white hover:bg-amber-600">
              <ArrowLeft className="h-4 w-4" /> Back to Quotation
            </button>
          </div>
        </div>
      </AdminShell>
    );
  }

  const isConverted = quotation?.status === 'CONVERTED';
  // A direct order is confirmed on the quotation screen. This screen exists
  // only for the website quote-approval workflow and must never invoke the
  // standard confirm-order API for a direct order.
  const isDirectOrder =
    enquiry?.workflow_type === 'ADMIN_DIRECT_ORDER' &&
    String(enquiry?.source || '').toUpperCase() !== 'ONLINE';

  if (isDirectOrder) {
    return (
      <AdminShell navItems={DEFAULT_NAV_ITEMS} activeKey="enquiries" onNav={() => {}}>
        <div className="bg-surface min-h-screen flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border-2 border-amber-300 bg-amber-50 p-8 text-center">
            <Shield className="mx-auto h-12 w-12 text-amber-600" strokeWidth={1.5} />
            <h1 className="mt-4 text-xl font-bold text-slate-900">
              DIRECT ORDER — CUSTOMER PRICE ALREADY AGREED
            </h1>
            <p className="mt-2 text-slate-700">
              This enquiry was created as an admin direct order. It does not use the customer
              quotation-approval screen. Save the final quote and confirm the order from the
              quotation page.
            </p>
            <button
              onClick={handleBack}
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-lg bg-[#1e3a5f] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#16294a]"
            >
              <ArrowLeft className="h-4 w-4" /> Go to Direct Order Quotation
            </button>
          </div>
        </div>
      </AdminShell>
    );
  }

  // Pre-calculate GST details for display
  const gstAmount = quotation?.gst_type && quotation?.gst_type !== 'EXEMPT' && quotation?.gst_percentage
    ? Math.round((quotation.freight * quotation.gst_percentage) / 100 * 100) / 100
    : 0;

  const gstTypeLabels = {
    RCM: 'RCM (Reverse Charge Mechanism)',
    FORWARD_CHARGE: 'Forward Charge',
    EXEMPT: 'Exempt',
  };

  const scheduleLabels = {
    FULL_PAYMENT_IN_ADVANCE: 'Full Payment in Advance',
    BOOKING_ADVANCE_BALANCE: 'Booking Amount + Advance After Loading + Balance at Unloading',
    CUSTOM: 'Custom Schedule',
  };

  return (
    <AdminShell navItems={DEFAULT_NAV_ITEMS} activeKey="enquiries" onNav={() => {}}>
      <EditModeProvider>
        <div className="bg-surface min-h-screen">
          {/* ── Page Header ──────────────────────────────────────────────── */}
          <header className="border-b border-slate-200/80 bg-white sticky top-0 z-10">
            <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div className="flex items-center gap-3">
                  <button onClick={handleBack} className="inline-flex items-center justify-center rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700">
                    <ArrowLeft className="h-5 w-5" strokeWidth={2.5} />
                  </button>
                  <div>
                    <h1 className="text-[22px] font-bold tracking-tight text-slate-900">Confirm Order</h1>
                    <p className="mt-0.5 text-sm text-slate-500">
                      Review all details before converting this quotation to an order
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap shrink-0 items-center gap-2">
                  {quotation && (
                    <span className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold ${
                      isConverted ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                    }`}>
                      {quotation.status === 'SENT' && 'SENT TO CUSTOMER'}
                      {quotation.status === 'RATE_QUOTED' && 'RATE QUOTED (NOT SENT)'}
                      {quotation.status === 'CONVERTED' && 'ALREADY CONVERTED'}
                    </span>
                  )}
                  <GhostButton onClick={handleBack}>
                    <ArrowLeft className="h-4 w-4 mr-1.5" /> Back
                  </GhostButton>
                  <LoadingButton
                    onClick={handleConfirm}
                    loading={confirming}
                    disabled={confirming || isConverted}
                    className="bg-[#1e3a5f] hover:bg-[#16294a] text-white"
                  >
                    <Shield className="h-4 w-4 mr-1.5" />
                    Confirm Order
                  </LoadingButton>
                </div>
              </div>
            </div>
          </header>

          {/* ── Error Banner ─────────────────────────────────────────────── */}
          {error && (
            <div className="mx-auto max-w-7xl px-4 py-2 sm:px-6">
              <Notice tone="error">{error}</Notice>
            </div>
          )}

          {/* ── Confirmation Content ─────────────────────────────────────── */}
          <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
              {/* Left Column: Enquiry Details */}
              <div className="space-y-6">
                {/* Customer & Enquiry Info */}
                <Panel title="Enquiry & Customer" icon={User}>
                  <div className="space-y-3">
                    <FactGrid items={[
                      { label: 'Enquiry Number', value: enquiry.enquiry_number },
                      { label: 'Enquiry Source', value: enquiry.intake_channel || 'ONLINE' },
                      { label: 'Created', value: new Date(enquiry.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) },
                    ]} columns={3} />
                    <div className="border-t border-slate-200 pt-3 space-y-2">
                      <DetailRow label="Customer / Party Name" value={enquiry.customer_name} icon={User} />
                      <DetailRow label="Contact Person" value={enquiry.contact_person || '—'} icon={User} />
                      <DetailRow label="Mobile Number" value={enquiry.customer_mobile} icon={User} />
                      <DetailRow label="Email" value={enquiry.customer_email || '—'} icon={User} />
                    </div>
                  </div>
                </Panel>

                {/* Route Information */}
                <Panel title="Route" icon={MapPin}>
                  <div className="space-y-3">
                    <FactGrid items={[
                      { label: 'Trip Type', value: enquiry.trip_type === 'TWO_WAY' ? 'Two Way' : 'One Way' },
                      { label: 'Distance', value: enquiry.distance_km ? `${enquiry.distance_km} km` : '—' },
                    ]} columns={2} />
                    <div className="border-t border-slate-200 pt-3 space-y-2">
                      <DetailRow label="Pickup City" value={enquiry.pickup_city || enquiry.pickup_location} icon={MapPin} />
                      <DetailRow label="Pickup Address" value={enquiry.pickup_address || enquiry.pickup_location} icon={MapPin} />
                      <DetailRow label="Drop City" value={enquiry.drop_city || enquiry.drop_location} icon={MapPin} />
                      <DetailRow label="Drop Address" value={enquiry.drop_address || enquiry.drop_location} icon={MapPin} />
                    </div>
                    {enquiry.pickup_date && (
                      <DetailRow label="Trip Date" value={new Date(enquiry.pickup_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} icon={MapPin} />
                    )}
                    {enquiry.pickup_time && (
                      <DetailRow label="Pickup Time" value={enquiry.pickup_time} icon={MapPin} />
                    )}
                  </div>
                </Panel>

                {/* Goods Information */}
                <Panel title="Goods" icon={Package}>
                  <div className="space-y-2">
                    <DetailRow label="Description" value={enquiry.material || '—'} icon={Package} />
                    <DetailRow label="Quantity" value={enquiry.quantity !== null ? `${enquiry.quantity}${enquiry.quantity_unit ? ` ${enquiry.quantity_unit}` : ''}` : '—'} icon={Package} />
                    <DetailRow label="Weight" value={enquiry.weight !== null ? `${enquiry.weight}${enquiry.weight_unit ? ` ${enquiry.weight_unit}` : ''}` : '—'} icon={Package} />
                    <DetailRow label="Goods Category" value={enquiry.goods_category || '—'} icon={Package} />
                    <DetailRow label="Fragile" value={enquiry.fragile ? 'Yes' : 'No'} icon={Package} />
                    {enquiry.special_instructions && (
                      <DetailRow label="Special Instructions" value={enquiry.special_instructions} icon={Package} />
                    )}
                  </div>
                </Panel>

                {/* Vehicle Requirement */}
                <Panel title="Vehicle Requirement" icon={Truck}>
                  <div className="space-y-2">
                    <DetailRow label="Requested Vehicle" value={enquiry.requested_vehicle_name || '—'} icon={Truck} />
                    <DetailRow label="Assigned Vehicle Type" value={enquiry.assigned_vehicle_type || '—'} icon={Truck} />
                    <DetailRow label="Assigned Vehicle Number" value={enquiry.assigned_vehicle_number || '—'} icon={Truck} />
                    <DetailRow label="Assigned Driver" value={enquiry.assigned_driver_name || '—'} icon={Truck} />
                    <DetailRow label="Assigned Partner" value={enquiry.assigned_partner_name || '—'} icon={Truck} />
                    <DetailRow label="Assigned Owner" value={enquiry.assigned_owner_name || '—'} icon={Truck} />
                    <Notice tone="info" className="mt-3">
                      <p className="font-semibold">Vehicle Status: VEHICLE PENDING</p>
                      <p className="text-sm mt-1">Vehicle hiring will happen through the existing Vehicle Hire workflow after order confirmation.</p>
                    </Notice>
                  </div>
                </Panel>
              </div>

              {/* Right Column: Quotation & Pricing */}
              <div className="space-y-6">
                {/* Quotation Info */}
                <Panel title="Quotation Details" icon={Calculator}>
                  <div className="space-y-3">
                    <FactGrid items={[
                      { label: 'Quotation Number', value: quotation.quotation_number },
                      { label: 'Quotation Status', value: quotation.status },
                      { label: 'Quoted At', value: quotation.quoted_at ? new Date(quotation.quoted_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—' },
                      { label: 'Sent At', value: quotation.sent_at ? new Date(quotation.sent_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—' },
                      { label: 'Validity', value: quotation.validity_days ? `${quotation.validity_days} Days` : 'Not specified' },
                      { label: 'Valid Until', value: quotation.valid_until ? new Date(quotation.valid_until).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—' },
                    ]} columns={2} />
                    {quotation.remarks && (
                      <DetailRow label="Remarks" value={quotation.remarks} icon={Calculator} />
                    )}
                  </div>
                </Panel>

                {/* Rate & GST */}
                <Panel title="Rate & GST" icon={Calculator}>
                  <div className="space-y-3">
                    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                      <MoneyRow label="Rate Type" value={quotation.rate_type || 'FIXED'} />
                      {quotation.rate !== null && quotation.rate !== undefined && (
                        <MoneyRow label="Rate (per unit)" value={quotation.rate} />
                      )}
                      <MoneyRow label="Freight" value={quotation.freight} />
                      <MoneyRow label="Total Freight" value={quotation.total_freight} bold />
                      {quotation.gst_type && (
                        <>
                          <MoneyRow label="GST Type" value={gstTypeLabels[quotation.gst_type] || quotation.gst_type} />
                          {quotation.gst_percentage !== null && quotation.gst_percentage !== undefined && (
                            <MoneyRow label={`GST (${quotation.gst_percentage}%)`} value={gstAmount} />
                          )}
                          <Notice tone="info" className="mt-2">
                            <p className="text-sm">GST amount is informational only and is NOT included in the billing total per client specification.</p>
                          </Notice>
                        </>
                      )}
                    </div>
                  </div>
                </Panel>

                {/* Additional Charges */}
                {quotation.quotation_charges && quotation.quotation_charges.length > 0 && (
                  <Panel title="Additional Charges" icon={Calculator}>
                    <div className="space-y-3">
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                              <th className="px-4 py-2">Charge Name</th>
                              <th className="px-4 py-2 text-right">Rate</th>
                              <th className="px-4 py-2 text-right">Qty</th>
                              <th className="px-4 py-2 text-right">Unit</th>
                              <th className="px-4 py-2 text-right">Total</th>
                            </tr>
                          </thead>
                          <tbody>
                            {quotation.quotation_charges.map((c) => (
                              <tr key={c.charge_id} className="border-b border-slate-100">
                                <td className="px-4 py-2 text-slate-800">{c.charges_name}</td>
                                <td className="px-4 py-2 text-right font-mono">{formatINR(c.rate)}</td>
                                <td className="px-4 py-2 text-right font-mono">{c.quantity}{c.quantity_unit ? ` ${c.quantity_unit}` : ''}</td>
                                <td className="px-4 py-2 text-right text-slate-500">{c.quantity_unit || '—'}</td>
                                <td className="px-4 py-2 text-right font-mono font-semibold">{formatINR(c.total)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <MoneyRow label="Total Additional Charges" value={quotation.total_additional_charges} bold />
                      <MoneyRow label="Additional Charges Tax" value={quotation.additional_charges_tax} />
                    </div>
                  </Panel>
                )}

                {/* Payment Schedule */}
                <Panel title="Payment Schedule" icon={Calculator}>
                  <div className="space-y-3">
                    <p className="font-semibold text-slate-700">{scheduleLabels[quotation.payment_schedule_type] || quotation.payment_schedule_type}</p>
                    {quotation.payment_schedule_type === 'BOOKING_ADVANCE_BALANCE' && (
                      <FactGrid items={[
                        { label: 'Booking Amount', value: formatINR(quotation.booking_amount) },
                        { label: 'Advance %', value: `${quotation.advance_after_loading_percentage}%` },
                      ]} columns={2} />
                    )}
                    {quotation.quotation_milestones && quotation.quotation_milestones.length > 0 && (
                      <div className="space-y-1">
                        {quotation.quotation_milestones.map((m, i) => (
                          <div key={i} className="flex items-center justify-between text-sm py-1 border-b border-slate-100">
                            <span className="text-slate-600">{m.due_point} ({m.amount_type === 'PERCENTAGE' ? `${m.amount_value}%` : formatINR(m.amount_value)})</span>
                            <span className="font-mono font-semibold text-slate-900">{formatINR(m.computed_amount)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    <MoneyRow label="Total Scheduled" value={quotation.schedule_total} bold />
                    <MoneyRow label="Remaining Balance" value={quotation.schedule_remaining} bold accent />
                  </div>
                </Panel>

                {/* Grand Total */}
                <Panel title="Total Billing Amount" icon={Calculator}>
                  <div className="rounded-xl border-2 border-amber-200 bg-amber-50 p-4 space-y-2">
                    <MoneyRow label="Freight" value={quotation.total_freight} />
                    <MoneyRow label="Additional Charges" value={quotation.total_additional_charges} />
                    <MoneyRow label="Additional Charges Tax" value={quotation.additional_charges_tax} />
                    {gstAmount > 0 && (
                      <MoneyRow label="GST on Freight (info only)" value={gstAmount} />
                    )}
                    <div className="border-t-2 border-amber-300 pt-2">
                      <MoneyRow label="Total Billing Amount" value={quotation.total_billing_amount} bold accent />
                    </div>
                  </div>
                </Panel>

                {/* Confirmation Notice */}
                <Notice tone="warning">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                    <div>
                      <p className="font-semibold">Confirming this order will:</p>
                      <ul className="mt-2 list-disc list-inside space-y-1 text-sm">
                        <li>Create a confirmed Booking with order number (e.g., BT-2026-00125)</li>
                        <li>Create an operational Trip linked to the Booking</li>
                        <li>Set Enquiry status to <strong>CONFIRMED</strong></li>
                        <li>Set Vehicle status to <strong>VEHICLE PENDING</strong></li>
                        <li>Mark Quotation as <strong>CONVERTED</strong></li>
                        <li>Link Quotation snapshot to the Booking</li>
                        <li>Create audit trail entries</li>
                      </ul>
                      <p className="mt-2 text-sm"><strong>Vehicle hiring will NOT happen automatically.</strong> Use the Vehicle Hire workflow after confirmation.</p>
                      <p className="mt-2 text-sm"><strong>This action cannot be undone.</strong> Duplicate confirmation is prevented by the system.</p>
                    </div>
                  </div>
                </Notice>

                {/* Actions */}
                <div className="sticky bottom-0 z-10 border-t border-slate-200 bg-white/95 backdrop-blur-sm px-4 py-4 sm:px-6">
                  <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-end gap-3">
                    <GhostButton onClick={handleBack} disabled={confirming}>
                      <ArrowLeft className="h-4 w-4 mr-1.5" /> Back to Quotation
                    </GhostButton>
                    <LoadingButton
                      onClick={handleConfirm}
                      loading={confirming}
                      disabled={confirming || isConverted}
                      className="bg-[#1e3a5f] hover:bg-[#16294a] text-white"
                    >
                      <Shield className="h-4 w-4 mr-1.5" />
                      {confirming ? 'Confirming…' : isConverted ? 'Already Converted' : 'Confirm Order'}
                    </LoadingButton>
                </div>
              </div>
              </div>
            </div>
            </main>
          </div>
        </EditModeProvider>
      </AdminShell>
    );
  }
