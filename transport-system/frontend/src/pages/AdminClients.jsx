import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Copy,
  CreditCard,
  Download,
  FileText,
  IndianRupee,
  Mail,
  MapPin,
  MessageCircle,
  Package,
  Pencil,
  Phone,
  RefreshCw,
  RotateCcw,
  Send,
  Truck,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { clientAPI } from '../services/api';
import AdminShell from '../components/admin-premium/layout/AdminShell';
import PremiumTable from '../components/admin-premium/ui/PremiumTable';
import KpiCard from '../components/admin-premium/ui/KpiCard';
import ClientFormModal from '../components/admin-premium/clients/ClientFormModal';
import {
  PageHeader,
  Button,
  SearchBar,
  AdminModal,
  StatusBadge,
} from '../components/admin-premium/ui/AdminUI';
import { inr, inrCompact } from '../utils/orderFormat';

const NAV_ITEMS = [
  { key: 'dashboard', label: 'Dashboard', icon: '▦', path: '/admin' },
  { key: 'financials', label: 'Financials', icon: '◷', path: '/admin/financials' },
  { key: 'bookings', label: 'Bookings', icon: '⟐', path: '/admin/bookings' },
  { key: 'clients', label: 'Clients', icon: '☍', path: '/admin/clients' },
  { key: 'owners', label: 'Transport Owners', icon: '⧉', path: '/admin/owners' },
  { key: 'vehicles', label: 'Vehicles', icon: '🚛', path: '/admin/vehicles' },
  { key: 'drivers', label: 'Drivers', icon: '⌁', path: '/admin/drivers' },
  { key: 'analytics', label: 'Analytics', icon: '◷', path: '/admin/analytics' },
  { key: 'reports', label: 'Reports', icon: '☰', path: '/admin/reports' },
];

const SOURCE_FILTERS = [
  { value: 'all', label: 'All sources' },
  { value: 'ONLINE_PORTAL', label: 'Online portal' },
  { value: 'OFFLINE_MANUAL', label: 'Offline / direct' },
  { value: 'OMNICHANNEL', label: 'Omnichannel' },
  { value: 'ENQUIRY', label: 'Enquiries' },
];

const PAYMENT_FILTERS = [
  { value: 'all', label: 'All balances' },
  { value: 'due', label: 'Balance due' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'settled', label: 'Settled' },
];

const SOURCE_META = {
  ONLINE_PORTAL: { label: 'Online portal', tone: 'info' },
  OFFLINE_MANUAL: { label: 'Offline / direct', tone: 'neutral' },
  ENQUIRY: { label: 'Enquiry', tone: 'accent' },
  OMNICHANNEL: { label: 'Omnichannel', tone: 'success' },
  MANUAL: { label: 'Offline / direct', tone: 'neutral' },
  HYBRID: { label: 'Omnichannel', tone: 'success' },
};

const PAYMENT_TERM_LABELS = {
  ADVANCE: 'Advance',
  TO_PAY_POD: 'To-Pay on POD',
  NET_7: 'Net 7 days',
  NET_15: 'Net 15 days',
  NET_30: 'Net 30 days',
  'Advance': 'Advance',
  'To-Pay on POD': 'To-Pay on POD',
  '7 Days': 'Net 7 days',
  '15 Days': 'Net 15 days',
  '30 Days': 'Net 30 days',
};

const EMPTY_KPIS = {
  totalClients: 0,
  onlineClientsCount: 0,
  offlineClientsCount: 0,
  omnichannelClientsCount: 0,
  enquiryClientsCount: 0,
  activeClients: 0,
  totalBilled: 0,
  totalReceived: 0,
  totalOutstanding: 0,
  awaitingPodAmount: 0,
  overdueOrDueAmount: 0,
  overdueAmount: 0,
  totalCommissionEarned: 0,
  avgCommissionMarginPct: 0,
};

const EMPTY_PAGINATION = { page: 1, limit: 20, total: 0, pages: 0, hasMore: false };

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function clientIdOf(client) {
  return client?.id ?? client?.client_id ?? null;
}

function clientCodeOf(client) {
  if (!client) return '—';
  if (client.client_code || client.clientCode) return client.client_code || client.clientCode;
  const id = clientIdOf(client);
  return id ? `CLI-${String(id).padStart(5, '0')}` : '—';
}

function initialsOf(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return 'CL';
  return `${parts[0][0] || ''}${parts.length > 1 ? parts[parts.length - 1][0] : ''}`.toUpperCase();
}

function sourceMeta(source) {
  return SOURCE_META[String(source || '').toUpperCase()] || SOURCE_META.OFFLINE_MANUAL;
}

function sourceBadge(source) {
  const meta = sourceMeta(source);
  return <StatusBadge tone={meta.tone} label={meta.label} plain />;
}

function paymentTone(status) {
  const value = String(status || '').toLowerCase();
  if (value.includes('overdue')) return 'danger';
  if (value.includes('pending') || value.includes('partial')) return 'warning';
  if (value.includes('settled') || value.includes('paid')) return 'success';
  if (value.includes('no billing')) return 'neutral';
  return 'neutral';
}

function podTone(status) {
  const value = String(status || '').toLowerCase();
  if (value.includes('collected') || value.includes('delivered') || value.includes('completed')) return 'success';
  if (value.includes('transit') || value.includes('dispatched') || value.includes('loading')) return 'info';
  if (value.includes('await') || value.includes('pending')) return 'warning';
  return 'neutral';
}

function dateLabel(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function paymentTermsLabel(value) {
  return PAYMENT_TERM_LABELS[value] || value || 'To-Pay on POD';
}

function sanitizePhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

function csvCell(value) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

function downloadCsv(filename, headers, rows) {
  const csv = [
    headers.map(csvCell).join(','),
    ...rows.map((row) => row.map(csvCell).join(',')),
  ].join('\r\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function topRouteCities(row) {
  const lane = String(row?.topRoute || row?.topLane || '');
  const pieces = lane.split(/\s*(?:→|->)\s*/).map((part) => part.trim()).filter(Boolean);
  return {
    pickup: pieces[0] && pieces[0] !== '—' ? pieces[0] : '',
    drop: pieces[1] && pieces[1] !== '—' ? pieces[1] : '',
  };
}

function buildWhatsAppMessage(client) {
  if (!client) return '';
  const name = client.contactPerson || client.contact_person || client.name || client.company_name || 'Ji';
  const outstanding = num(client.outstanding ?? client.outstandingAmount);
  const awaitingPod = num(client.awaitingPodAmount);
  const overdue = num(client.overdueAmount);
  const lines = [`Namaste ${name}, Bihar Transport se khata reminder.`];

  if (outstanding > 0) {
    lines.push(`Aapka total outstanding ${inr(outstanding)} hai.`);
    if (awaitingPod > 0) lines.push(`POD ke baad payable: ${inr(awaitingPod)}.`);
    if (overdue > 0) lines.push(`Overdue amount: ${inr(overdue)}.`);
    lines.push('Kripya payment ki sthiti confirm karein. Dhanyawad.');
  } else {
    lines.push('Aapka account clear hai. Naye consignment ke liye humein batayein. Dhanyawad.');
  }
  return lines.join('\n');
}

function buildStatementCsv(history, client) {
  const profile = history?.profile || {};
  const summary = history?.summary || {};
  const ledger = Array.isArray(history?.ledger?.ledger) ? history.ledger.ledger : [];
  const headers = ['Date', 'Particulars', 'Reference', 'Debit', 'Credit', 'Balance'];
  const rows = ledger.map((entry) => [
    dateLabel(entry.date),
    entry.particulars || '',
    entry.reference || entry.bookingNumber || entry.tripNumber || '',
    num(entry.debit) || '',
    num(entry.credit) || '',
    num(entry.balance),
  ]);
  const meta = [
    ['Client', profile.company_name || client?.name || ''],
    ['Client code', profile.client_code || clientCodeOf(client)],
    ['Mobile', profile.phone || client?.mobile || ''],
    ['Statement date', dateLabel(new Date())],
    ['Total billed', num(summary.totalBilled)],
    ['Total received', num(summary.totalReceived)],
    ['Outstanding', num(summary.outstandingAmount)],
    [],
  ];
  return { headers, rows: [...meta, headers, ...rows] };
}

export function AdminClients() {
  const navigate = useNavigate();
  const [clients, setClients] = useState([]);
  const [kpis, setKpis] = useState(EMPTY_KPIS);
  const [pagination, setPagination] = useState(EMPTY_PAGINATION);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [toast, setToast] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingClient, setEditingClient] = useState(null);
  const [historyClient, setHistoryClient] = useState(null);
  const [whatsappClient, setWhatsappClient] = useState(null);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadClients = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = { page, limit: 20 };
      if (search) params.search = search;
      if (sourceFilter !== 'all') params.source = sourceFilter;
      if (paymentFilter !== 'all') params.dueFilter = paymentFilter;

      const response = await clientAPI.getAll(params);
      const payload = response?.data || {};
      setClients(Array.isArray(payload.data) ? payload.data : []);
      setPagination(payload.pagination || EMPTY_PAGINATION);
      setKpis({ ...EMPTY_KPIS, ...(payload.kpis || {}) });
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'The client directory could not be loaded. Please retry.'
      );
    } finally {
      setLoading(false);
    }
  }, [page, search, sourceFilter, paymentFilter]);

  useEffect(() => {
    loadClients();
  }, [loadClients]);

  const handleCreated = useCallback(() => {
    showToast('Client created successfully');
    setShowAddModal(false);
    setEditingClient(null);
    loadClients();
  }, [loadClients, showToast]);

  const handleUpdated = useCallback(() => {
    showToast('Client updated successfully');
    setShowAddModal(false);
    setEditingClient(null);
    loadClients();
  }, [loadClients, showToast]);

  const handleBookAgain = useCallback(
    (client) => {
      const cities = topRouteCities(client);
      const params = new URLSearchParams({
        clientId: String(clientIdOf(client) || ''),
        partyName: client?.name || client?.company_name || '',
        contactPerson: client?.contactPerson || client?.contact_person || '',
        mobile: client?.mobile || client?.phone || '',
        email: client?.email || '',
        city: client?.city || '',
        state: client?.state || 'Bihar',
        gstin: client?.gstin || client?.gst_number || '',
        pickupCity: cities.pickup,
        dropCity: cities.drop,
        pickup: cities.pickup,
        drop: cities.drop,
      });
      navigate(`/admin/orders/create?${params.toString()}`);
    },
    [navigate]
  );

  const handleExportCSV = useCallback(async () => {
    try {
      const params = { page: 1, limit: 1000 };
      if (search) params.search = search;
      if (sourceFilter !== 'all') params.source = sourceFilter;
      if (paymentFilter !== 'all') params.dueFilter = paymentFilter;
      const response = await clientAPI.getAll(params);
      const rows = Array.isArray(response?.data?.data) ? response.data.data : [];
      if (!rows.length) {
        showToast('There are no clients to export for these filters', 'error');
        return;
      }

      const headers = [
        'Client code', 'Client', 'Contact person', 'Mobile', 'Email', 'City', 'State',
        'GSTIN', 'PAN', 'Source', 'Credit limit', 'Payment terms', 'Total trips',
        'Online trips', 'Offline trips', 'Enquiries', 'Top route', 'Last goods',
        'Billed', 'Received', 'Outstanding', 'Awaiting POD', 'Overdue', 'Due',
        'Truck hire cost', 'Commission earned', 'Margin %', 'Payment status',
      ];
      const body = rows.map((row) => [
        clientCodeOf(row),
        row.name || row.company_name || '',
        row.contactPerson || row.contact_person || '',
        row.mobile || row.phone || '',
        row.email || '',
        row.city || '',
        row.state || '',
        row.gstin || row.gst_number || '',
        row.pan || row.pan_number || '',
        sourceMeta(row.source).label,
        num(row.creditLimit),
        paymentTermsLabel(row.paymentTerms),
        num(row.totalTrips),
        num(row.onlineTripsCount),
        num(row.offlineTripsCount),
        num(row.enquiriesCount),
        row.topRoute || row.topLane || '',
        row.lastGoods || '',
        num(row.billing),
        num(row.received),
        num(row.outstanding),
        num(row.awaitingPodAmount),
        num(row.overdueAmount),
        num(row.dueAmount),
        num(row.vendorCost),
        num(row.commissionEarned),
        num(row.commissionMarginPct),
        row.paymentStatus || '',
      ]);
      downloadCsv(`clients-${new Date().toISOString().slice(0, 10)}.csv`, headers, body);
      showToast('Client directory exported');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Could not export the client directory', 'error');
    }
  }, [paymentFilter, search, showToast, sourceFilter]);

  const columns = useMemo(
    () => [
      {
        key: 'client',
        header: 'Client',
        render: (row) => {
          const overLimit = num(row.creditLimit) > 0 && num(row.outstanding) > num(row.creditLimit);
          return (
            <div className="flex min-w-[190px] items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-bt-navy/[0.06] text-[12px] font-bold tracking-wide text-bt-navy">
                {initialsOf(row.name || row.company_name)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-[14px] font-semibold text-bt-navy">{row.name || row.company_name || 'Unnamed client'}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-bt-ink-3">
                  <span className="font-mono">{clientCodeOf(row)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{row.city || '—'}{row.state ? `, ${row.state}` : ''}</span>
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {sourceBadge(row.source)}
                  <span className="bt-badge bt-badge-neutral bt-badge-plain text-[10px]">
                    {paymentTermsLabel(row.paymentTerms)}
                  </span>
                  {num(row.creditLimit) > 0 ? (
                    <span className="text-[10.5px] font-medium text-bt-ink-3">
                      Limit {inrCompact(num(row.creditLimit))}
                    </span>
                  ) : null}
                  {overLimit ? (
                    <span className="bt-badge bt-badge-danger bt-badge-plain text-[10px]">
                      Over credit limit
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          );
        },
      },
      {
        key: 'contact',
        header: 'Contact',
        render: (row) => (
          <div className="min-w-[140px]">
            <p className="text-[13.5px] font-medium text-bt-navy">{row.contactPerson || row.contact_person || '—'}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[12px] text-bt-ink-2">
              <Phone className="h-3 w-3 shrink-0 text-bt-ink-3" />
              {row.mobile || row.phone || '—'}
            </p>
            {row.email ? (
              <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11.5px] text-bt-ink-3">
                <Mail className="h-3 w-3 shrink-0" />
                <span className="truncate">{row.email}</span>
              </p>
            ) : null}
          </div>
        ),
      },
      {
        key: 'volume',
        header: 'Volume & lane',
        render: (row) => (
          <div className="min-w-[168px]">
            <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
              <span className="font-semibold text-bt-navy">{num(row.totalTrips)} trips</span>
              <span className="text-bt-ink-3">·</span>
              <span className="text-bt-ink-2">{num(row.enquiriesCount)} enquiries</span>
              {num(row.activeTrips) > 0 ? (
                <span className="bt-badge bt-badge-warning bt-badge-plain text-[10px]">
                  {num(row.activeTrips)} active
                </span>
              ) : null}
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-[12px] text-bt-ink-2">
              <MapPin className="h-3 w-3 shrink-0 text-bt-ink-3" />
              <span className="truncate">{row.topRoute || row.topLane || 'No lane yet'}</span>
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11.5px] text-bt-ink-3">
              <Package className="h-3 w-3 shrink-0" />
              <span className="truncate">{row.lastGoods && row.lastGoods !== '—' ? row.lastGoods : 'No goods recorded'}</span>
            </p>
          </div>
        ),
      },
      {
        key: 'billed',
        header: 'Billed',
        className: 'text-right',
        render: (row) => (
          <div className="min-w-[82px] text-right">
            <p className="font-semibold tabular-nums text-bt-navy">{inr(num(row.billing))}</p>
            <p className="mt-0.5 text-[11.5px] text-bt-ink-3">
              {num(row.totalBookings || row.totalTrips)} order{num(row.totalBookings || row.totalTrips) === 1 ? '' : 's'}
            </p>
          </div>
        ),
      },
      {
        key: 'received',
        header: 'Received',
        className: 'text-right',
        render: (row) => (
          <div className="min-w-[82px] text-right">
            <p className="font-semibold tabular-nums text-emerald-600">{inr(num(row.received))}</p>
            <p className="mt-0.5 text-[11.5px] text-bt-ink-3">
              {num(row.billing) > 0 ? `${Math.round((num(row.received) / num(row.billing)) * 100)}% collected` : 'No billing'}
            </p>
          </div>
        ),
      },
      {
        key: 'outstanding',
        header: 'Outstanding',
        className: 'text-right',
        render: (row) => {
          const outstanding = num(row.outstanding);
          const awaitingPod = num(row.awaitingPodAmount);
          const overdue = num(row.overdueAmount);
          return (
            <div className="min-w-[122px] text-right">
              <p className={`font-bold tabular-nums ${outstanding > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                {inr(outstanding)}
              </p>
              <p className="mt-0.5 text-[11.5px] text-bt-ink-3">
                {awaitingPod > 0
                  ? `POD ${inr(awaitingPod)}`
                  : num(row.dueAmount) > 0
                    ? `Due ${inr(num(row.dueAmount))}`
                    : outstanding > 0
                      ? 'Due now'
                      : num(row.billing) > 0
                        ? 'Settled'
                        : 'No billing'}
              </p>
              <div className="mt-1 flex justify-end gap-1">
                {overdue > 0 ? <StatusBadge tone="danger" label={`Overdue ${inr(overdue)}`} plain className="text-[10px]" /> : null}
                <StatusBadge
                  tone={paymentTone(row.paymentStatus)}
                  label={row.paymentStatus || 'No billing'}
                  plain
                  className="text-[10px]"
                />
              </div>
            </div>
          );
        },
      },
      {
        key: 'commission',
        header: 'Commission',
        className: 'text-right',
        render: (row) => (
          <div className="min-w-[108px] text-right">
            <p className="font-semibold tabular-nums text-bt-orange-dark">{inr(num(row.commissionEarned))}</p>
            <p className="mt-0.5 flex items-center justify-end gap-1 text-[11.5px] text-bt-ink-3">
              <TrendingUp className="h-3 w-3" />
              {num(row.commissionMarginPct)}% margin
            </p>
            <p className="mt-0.5 text-[10.5px] text-bt-ink-3">Hire {inr(num(row.vendorCost))}</p>
          </div>
        ),
      },
      {
        key: 'actions',
        header: 'Actions',
        className: 'text-right',
        render: (row) => (
          <div
            className="flex min-w-[140px] items-center justify-end gap-1"
            onClick={(event) => event.stopPropagation()}
          >
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleBookAgain(row)}
              title="Book another consignment for this client"
            >
              + Book Again
            </Button>
            <button
              type="button"
              onClick={() => setWhatsappClient(row)}
              className="flex h-8 w-8 items-center justify-center rounded-xl text-emerald-600 transition-colors hover:bg-emerald-50"
              title="Open WhatsApp khata reminder"
              aria-label={`WhatsApp ${row.name || 'client'}`}
            >
              <MessageCircle className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setHistoryClient(row)}
              className="flex h-8 w-8 items-center justify-center rounded-xl text-bt-ink-3 transition-colors hover:bg-bt-orange-light hover:text-bt-navy"
              title="Open client 360"
              aria-label={`Open 360 for ${row.name || 'client'}`}
            >
              <ArrowUpRight className="h-4 w-4" />
            </button>
          </div>
        ),
      },
    ],
    [handleBookAgain]
  );

  const activeFilterCount =
    (sourceFilter !== 'all' ? 1 : 0) + (paymentFilter !== 'all' ? 1 : 0) + (search ? 1 : 0);

  return (
    <AdminShell
      navItems={NAV_ITEMS}
      activeKey="clients"
      onNav={(key) => {
        if (key === 'financials') navigate('/admin/financials');
        else if (key === 'dashboard') navigate('/admin');
      }}
    >
      <div className="space-y-5 lg:space-y-6">
        <PageHeader
          eyebrow="NETWORK / Clients"
          title="Clients"
          description="One commercial identity for every portal booking, offline order and enquiry — with live credit, receivables and commission in one scan."
          actions={
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" icon={Download} onClick={handleExportCSV}>
                Export CSV
              </Button>
              <Button variant="accent" onClick={() => setShowAddModal(true)}>
                + Add Client
              </Button>
            </div>
          }
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard
            title="TOTAL CLIENTS"
            value={num(kpis.totalClients)}
            subtitle={`${num(kpis.onlineClientsCount)} online · ${num(kpis.offlineClientsCount)} offline · ${num(kpis.omnichannelClientsCount)} omni${num(kpis.enquiryClientsCount) > 0 ? ` · ${num(kpis.enquiryClientsCount)} enquiry` : ''}`}
            accent="navy"
            icon={Users}
            loading={loading && !clients.length}
          />
          <KpiCard
            title="ACTIVE ACCOUNTS"
            value={num(kpis.activeClients)}
            subtitle={`${inrCompact(num(kpis.totalBilled))} billed · ${inrCompact(num(kpis.totalReceived))} received`}
            accent="success"
            icon={CheckCircle2}
            loading={loading && !clients.length}
          />
          <KpiCard
            title="OUTSTANDING"
            value={inrCompact(num(kpis.totalOutstanding))}
            subtitle={`Awaiting POD ${inrCompact(num(kpis.awaitingPodAmount))} · due/overdue ${inrCompact(num(kpis.overdueOrDueAmount))}`}
            accent={num(kpis.overdueAmount) > 0 ? 'danger' : 'warning'}
            icon={Wallet}
            loading={loading && !clients.length}
          />
          <KpiCard
            title="COMMISSION EARNED"
            value={inrCompact(num(kpis.totalCommissionEarned))}
            subtitle={`Average margin ${num(kpis.avgCommissionMarginPct)}%`}
            accent="orange"
            icon={IndianRupee}
            loading={loading && !clients.length}
          />
        </div>

        <section className="bt-card p-3.5 sm:p-4" aria-label="Client filters">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <SearchBar
              value={searchInput}
              onChange={setSearchInput}
              placeholder="Search name, contact, mobile, GSTIN, city…"
              className="w-full xl:max-w-md"
            />
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center xl:justify-end">
              <FilterPillGroup
                label="Source"
                value={sourceFilter}
                options={SOURCE_FILTERS}
                onChange={(value) => {
                  setSourceFilter(value);
                  setPage(1);
                }}
              />
              <span className="hidden h-5 w-px bg-bt-border sm:block" aria-hidden="true" />
              <FilterPillGroup
                label="Payment"
                value={paymentFilter}
                options={PAYMENT_FILTERS}
                onChange={(value) => {
                  setPaymentFilter(value);
                  setPage(1);
                }}
              />
              <span className="whitespace-nowrap text-[12px] font-medium text-bt-ink-3">
                {Array.isArray(clients) ? clients.length : 0} of {num(pagination.total)} clients
                {activeFilterCount ? ` · ${activeFilterCount} filter${activeFilterCount > 1 ? 's' : ''}` : ''}
              </span>
            </div>
          </div>
        </section>

        {error ? (
          <div className="bt-error" role="alert">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-bt-danger" strokeWidth={2} />
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold text-bt-navy">Could not load clients</p>
              <p className="mt-1 text-[13px] leading-relaxed text-bt-ink-2">{error}</p>
              <Button variant="secondary" size="sm" icon={RefreshCw} className="mt-3" onClick={loadClients}>
                Retry
              </Button>
            </div>
          </div>
        ) : (
          <PremiumTable
            dense
            columns={columns}
            rows={Array.isArray(clients) ? clients : []}
            loading={loading}
            onRowClick={(row) => setHistoryClient(row)}
            getRowId={(row) => clientIdOf(row) || row.client_code || row.mobile}
          />
        )}

        {num(pagination.pages) > 1 ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[12.5px] text-bt-ink-2">
              Showing {(num(pagination.page) - 1) * num(pagination.limit) + 1}–
              {Math.min(num(pagination.page) * num(pagination.limit), num(pagination.total))} of{' '}
              {num(pagination.total)} clients
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                icon={ChevronLeft}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                disabled={num(pagination.page) <= 1 || loading}
              >
                Previous
              </Button>
              <span className="px-1 text-[12px] font-semibold text-bt-ink-2">
                {num(pagination.page)} / {num(pagination.pages)}
              </span>
              <Button
                variant="secondary"
                size="sm"
                icon={ChevronRight}
                iconRight
                onClick={() => setPage((current) => Math.min(num(pagination.pages), current + 1))}
                disabled={num(pagination.page) >= num(pagination.pages) || loading}
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}

        <ClientFormModal
          isOpen={showAddModal || !!editingClient}
          onClose={() => {
            setShowAddModal(false);
            setEditingClient(null);
          }}
          onSuccess={editingClient ? handleUpdated : handleCreated}
          initialData={editingClient || {}}
          isEditing={!!editingClient}
        />

        {historyClient ? (
          <Client360Drawer
            client={historyClient}
            onClose={() => setHistoryClient(null)}
            onBookAgain={(client) => {
              setHistoryClient(null);
              handleBookAgain(client);
            }}
            onEdit={(client) => {
              setHistoryClient(null);
              setEditingClient(client);
            }}
          />
        ) : null}

        <WhatsAppKhataModal
          client={whatsappClient}
          onClose={() => setWhatsappClient(null)}
          onToast={showToast}
        />

        {toast ? (
          <div
            className={`bt-badge fixed bottom-5 right-5 z-[100] shadow-[var(--bt-shadow-popover)] ${
              toast.type === 'success' ? 'bt-badge-success' : 'bt-badge-danger'
            }`}
            role="status"
          >
            {toast.message}
          </div>
        ) : null}
      </div>
    </AdminShell>
  );
}

function FilterPillGroup({ label, value, options, onChange }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5" role="group" aria-label={`${label} filter`}>
      <span className="mr-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-bt-ink-3">{label}</span>
      {options.map((option) => {
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={`rounded-full border px-3 py-1.5 text-[11.5px] font-semibold transition-colors ${
              active
                ? 'border-bt-navy bg-bt-navy text-white shadow-sm'
                : 'border-bt-border-strong bg-white text-bt-ink-2 hover:border-bt-navy/40 hover:text-bt-navy'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function Client360Drawer({ client, onClose, onBookAgain, onEdit }) {
  const [activeTab, setActiveTab] = useState('bookings');
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const clientId = clientIdOf(client);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!clientId) {
        setError('This client has no identifier.');
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const response = await clientAPI.getHistory(clientId);
        if (cancelled) return;
        if (response?.data?.success && response.data.data) {
          setHistory(response.data.data);
        } else {
          throw new Error(response?.data?.message || 'Client history is unavailable.');
        }
      } catch (err) {
        if (!cancelled) {
          setError(err?.response?.data?.message || err?.message || 'Could not load the client 360.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [clientId]);

  const profile = history?.profile || {};
  const summary = history?.summary || {};
  const displayName = profile.company_name || profile.name || client?.name || 'Client';
  const code = profile.client_code || clientCodeOf(client);
  const mobile = profile.phone || profile.mobile || client?.mobile || client?.phone || '—';
  const source = profile.source || client?.source || 'OFFLINE_MANUAL';
  const creditLimit = num(summary.creditLimit ?? profile.credit_limit ?? client?.creditLimit);
  const outstanding = num(summary.outstandingAmount ?? client?.outstanding);
  const utilization = creditLimit > 0
    ? Math.min(100, Math.round((outstanding / creditLimit) * 1000) / 10)
    : 0;

  const tabs = [
    { id: 'bookings', label: 'Bookings & Trips', icon: Truck },
    { id: 'enquiries', label: 'Enquiries & Quotes', icon: FileText },
    { id: 'ledger', label: 'Khata Ledger', icon: CreditCard },
    { id: 'profile', label: 'Profile & Credit Terms', icon: Building2 },
  ];

  const handleStatementCsv = useCallback(() => {
    if (!history) return;
    const { headers, rows } = buildStatementCsv(history, client);
    downloadCsv(
      `khata-${(profile.client_code || code || 'client').toString().replace(/[^a-z0-9-]+/gi, '-')}-${new Date()
        .toISOString()
        .slice(0, 10)}.csv`,
      headers,
      rows
    );
  }, [client, code, history, profile.client_code]);

  return createPortal(
    <div className="fixed inset-0 z-[80]" role="dialog" aria-modal="true" aria-label={`Client 360 — ${displayName}`}>
      <button
        type="button"
        className="absolute inset-0 h-full w-full cursor-default bg-[rgba(16,43,76,0.45)] backdrop-blur-[2px]"
        onClick={onClose}
        aria-label="Close client 360"
      />
      <aside
        className="absolute inset-y-0 right-0 flex w-full max-w-3xl flex-col overflow-hidden border-l border-white/20 bg-white shadow-[-24px_0_70px_-20px_rgba(15,23,42,0.45)]"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="shrink-0 border-b border-bt-border bg-white px-5 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-bt-navy text-[13px] font-bold tracking-wide text-white">
                {initialsOf(displayName)}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-[18px] font-bold text-bt-navy">{displayName}</h2>
                  {sourceBadge(source)}
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-bt-ink-3">
                  <span className="font-mono">{code}</span>
                  <span aria-hidden="true">·</span>
                  <span>{mobile}</span>
                  {profile.city ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{profile.city}{profile.state ? `, ${profile.state}` : ''}</span>
                    </>
                  ) : null}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button variant="secondary" size="sm" icon={Pencil} onClick={() => onEdit(client)}>
                Edit
              </Button>
              <button
                type="button"
                onClick={() => onBookAgain(client)}
                className="bt-btn bt-btn-accent bt-btn-sm hidden sm:inline-flex"
              >
                <span>+ Book Again</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-bt-ink-3 transition-colors hover:bg-bt-orange-light hover:text-bt-navy"
                aria-label="Close client 360"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <MiniStat label="Billed" value={inr(num(summary.totalBilled))} />
            <MiniStat label="Received" value={inr(num(summary.totalReceived))} tone="success" />
            <MiniStat label="Outstanding" value={inr(outstanding)} tone={outstanding > 0 ? 'danger' : 'success'} />
            <MiniStat label="Commission" value={inr(num(summary.commissionEarned))} tone="accent" />
          </div>

          {creditLimit > 0 ? (
            <div className="mt-3 rounded-xl border border-bt-border bg-bt-surface-soft px-3 py-2.5">
              <div className="flex items-center justify-between gap-3 text-[11.5px]">
                <span className="font-semibold text-bt-ink-2">
                  Credit utilisation <span className="font-bold text-bt-navy">{utilization}%</span>
                </span>
                <span className="text-bt-ink-3">{inr(outstanding)} of {inr(creditLimit)}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white">
                <div
                  className={`h-full rounded-full ${utilization >= 100 ? 'bg-red-500' : utilization >= 75 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                  style={{ width: `${Math.max(2, Math.min(100, utilization))}%` }}
                />
              </div>
            </div>
          ) : null}
        </header>

        <nav className="shrink-0 overflow-x-auto border-b border-bt-border bg-white px-3 sm:px-4" role="tablist">
          <div className="flex min-w-max">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 border-b-2 px-3.5 py-3 text-[12.5px] font-semibold transition-colors ${
                    active
                      ? 'border-bt-orange text-bt-navy'
                      : 'border-transparent text-bt-ink-3 hover:text-bt-navy'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </nav>

        <div
          className="min-h-0 flex-1 overflow-y-auto bg-[#FBFCFE] p-4 sm:p-5"
          role="tabpanel"
        >
          {loading ? (
            <div className="space-y-3" role="status" aria-label="Loading client 360">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="h-20 bt-skeleton rounded-2xl" />
              ))}
            </div>
          ) : error ? (
            <div className="bt-empty py-12">
              <AlertCircle className="mx-auto h-9 w-9 text-bt-danger" />
              <p className="mt-3 text-[14px] font-semibold text-bt-navy">Client 360 unavailable</p>
              <p className="mt-1 max-w-sm text-[12.5px] text-bt-ink-2">{error}</p>
              <Button variant="secondary" size="sm" onClick={onClose} className="mt-4">
                Close
              </Button>
            </div>
          ) : (
            <>
              {activeTab === 'bookings' ? <BookingsTab history={history} /> : null}
              {activeTab === 'enquiries' ? <EnquiriesTab history={history} onBookAgain={() => onBookAgain(client)} /> : null}
              {activeTab === 'ledger' ? (
                <LedgerTab history={history} onDownload={handleStatementCsv} />
              ) : null}
              {activeTab === 'profile' ? (
                <ProfileTab history={history} client={client} onEdit={() => onEdit(client)} />
              ) : null}
            </>
          )}
        </div>
      </aside>
    </div>,
    document.body
  );
}

function MiniStat({ label, value, tone = 'navy' }) {
  const toneClass = {
    navy: 'text-bt-navy',
    success: 'text-emerald-600',
    danger: 'text-red-600',
    accent: 'text-bt-orange-dark',
  }[tone] || 'text-bt-navy';
  return (
    <div className="rounded-xl border border-bt-border bg-white px-3 py-2">
      <p className="text-[9.5px] font-bold uppercase tracking-[0.1em] text-bt-ink-3">{label}</p>
      <p className={`mt-0.5 truncate text-[13.5px] font-bold tabular-nums ${toneClass}`}>{value}</p>
    </div>
  );
}

function BookingsTab({ history }) {
  const [filter, setFilter] = useState('all');
  const rows = Array.isArray(history?.bookingsAndTrips) ? history.bookingsAndTrips : [];
  const filtered = useMemo(() => {
    if (filter === 'all') return rows;
    if (filter === 'pending') return rows.filter((row) => num(row.outstanding) > 0);
    return rows.filter((row) => String(row.source || '').toLowerCase() === filter);
  }, [filter, rows]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { value: 'all', label: 'All' },
            { value: 'online', label: 'Online' },
            { value: 'offline', label: 'Offline' },
            { value: 'pending', label: 'Open balance' },
          ].map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setFilter(option.value)}
              className={`rounded-full border px-3 py-1.5 text-[11.5px] font-semibold transition-colors ${
                filter === option.value
                  ? 'border-bt-navy bg-bt-navy text-white'
                  : 'border-bt-border-strong bg-white text-bt-ink-2 hover:text-bt-navy'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <span className="text-[11.5px] font-medium text-bt-ink-3">
          {filtered.length} record{filtered.length === 1 ? '' : 's'} · newest first
        </span>
      </div>

      {filtered.length === 0 ? (
        <div className="bt-empty py-10">
          <Truck className="mx-auto h-8 w-8 text-bt-ink-3" />
          <p className="mt-3 text-[13.5px] font-semibold text-bt-navy">No bookings or trips yet</p>
          <p className="mt-1 text-[12.5px] text-bt-ink-2">Portal bookings and manual orders will appear here automatically.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-bt-border bg-white">
          <table className="w-full min-w-[820px] text-left text-[12px]">
            <thead>
              <tr className="border-b border-bt-border bg-bt-surface-soft text-[10px] font-bold uppercase tracking-[0.09em] text-bt-ink-3">
                <th className="px-3 py-2.5">Date</th>
                <th className="px-3 py-2.5">Booking / Trip</th>
                <th className="px-3 py-2.5">Route & goods</th>
                <th className="px-3 py-2.5">Vehicle</th>
                <th className="px-3 py-2.5">POD</th>
                <th className="px-3 py-2.5 text-right">Freight</th>
                <th className="px-3 py-2.5 text-right">Hire</th>
                <th className="px-3 py-2.5 text-right">Commission</th>
                <th className="px-3 py-2.5 text-right">Payment</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row, index) => (
                <tr key={`${row.booking_id || 'b'}-${row.trip_id || index}`} className="border-b border-bt-border/70 last:border-0">
                  <td className="whitespace-nowrap px-3 py-3 text-bt-ink-2">{dateLabel(row.date || row.created_at)}</td>
                  <td className="px-3 py-3">
                    <p className="font-mono text-[11.5px] font-semibold text-bt-navy">{row.booking_number || '—'}</p>
                    {row.trip_number ? <p className="mt-0.5 font-mono text-[10.5px] text-bt-ink-3">{row.trip_number}</p> : null}
                    <span className="mt-1 inline-flex text-[10px] text-bt-ink-3">{row.source || 'Manual'}</span>
                  </td>
                  <td className="px-3 py-3">
                    <p className="max-w-[170px] truncate font-medium text-bt-navy">{row.route || '—'}</p>
                    <p className="mt-0.5 max-w-[170px] truncate text-[11px] text-bt-ink-3">{row.goods || row.goods_description || 'No goods recorded'}</p>
                  </td>
                  <td className="px-3 py-3">
                    <p className="font-medium text-bt-navy">{row.vehicle_number || 'Unassigned'}</p>
                    <p className="mt-0.5 text-[10.5px] text-bt-ink-3">{row.vehicle_type || row.driver_name || '—'}</p>
                  </td>
                  <td className="px-3 py-3">
                    <StatusBadge status={row.pod_status || row.status} tone={podTone(row.pod_status || row.status)} plain />
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums text-bt-navy">{inr(num(row.freight))}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-bt-ink-2">{inr(num(row.truck_hire_cost))}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums text-bt-orange-dark">{inr(num(row.commission))}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right">
                    <StatusBadge status={row.paymentStatus || 'Pending'} tone={paymentTone(row.paymentStatus)} plain />
                    {num(row.outstanding) > 0 ? (
                      <p className="mt-1 text-[10px] font-medium text-bt-ink-3">{inr(num(row.outstanding))} open</p>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function EnquiriesTab({ history, onBookAgain }) {
  const enquiries = Array.isArray(history?.enquiries) ? history.enquiries : [];

  if (!enquiries.length) {
    return (
      <div className="bt-empty py-12">
        <FileText className="mx-auto h-8 w-8 text-bt-ink-3" />
        <p className="mt-3 text-[13.5px] font-semibold text-bt-navy">No enquiries or quotes yet</p>
        <p className="mx-auto mt-1 max-w-sm text-[12.5px] leading-relaxed text-bt-ink-2">
          Enquiries from the portal and phone quotes appear here. Converted enquiries link straight into the booking and trip timeline.
        </p>
        <Button variant="secondary" size="sm" icon={RotateCcw} className="mt-4" onClick={onBookAgain}>
          Book a consignment
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {enquiries.map((enquiry) => (
        <article key={enquiry.enquiry_id} className="rounded-2xl border border-bt-border bg-white p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[12px] font-semibold text-bt-navy">{enquiry.enquiry_number || 'Enquiry'}</span>
                <StatusBadge status={enquiry.status} plain />
                {enquiry.price_status ? <StatusBadge status={enquiry.price_status} plain /> : null}
              </div>
              <p className="mt-1.5 flex items-center gap-1.5 text-[12.5px] font-medium text-bt-navy">
                <MapPin className="h-3.5 w-3.5 text-bt-ink-3" />
                {enquiry.pickup_location || '—'} → {enquiry.drop_location || '—'}
              </p>
              <p className="mt-0.5 text-[11.5px] text-bt-ink-3">
                {[enquiry.material, enquiry.requested_vehicle_name, dateLabel(enquiry.created_at)]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-[13.5px] font-bold tabular-nums text-bt-navy">
                {inr(num(enquiry.final_quoted_price) || num(enquiry.estimated_price_max))}
              </p>
              <p className="mt-0.5 text-[10.5px] uppercase tracking-wide text-bt-ink-3">
                {num(enquiry.final_quoted_price) > 0 ? 'Quoted' : 'Estimate'}
              </p>
            </div>
          </div>
          {enquiry.booking_number ? (
            <p className="mt-2 flex items-center gap-1.5 border-t border-bt-border/70 pt-2 text-[11.5px] font-medium text-emerald-600">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Converted to {enquiry.booking_number}
            </p>
          ) : (
            <p className="mt-2 flex items-center gap-1.5 border-t border-bt-border/70 pt-2 text-[11.5px] text-bt-ink-3">
              <Clock className="h-3.5 w-3.5" />
              Awaiting conversion
            </p>
          )}
        </article>
      ))}
    </div>
  );
}

function LedgerTab({ history, onDownload }) {
  const ledger = history?.ledger || {};
  const entries = Array.isArray(ledger.ledger) ? ledger.ledger : [];
  const totals = ledger.totals || {};

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[14px] font-bold text-bt-navy">Khata — {ledger.party?.name || history?.profile?.company_name || 'Client'}</h3>
          <p className="mt-0.5 text-[11.5px] text-bt-ink-3">Debit = freight billed · Credit = money received</p>
        </div>
        <Button variant="secondary" size="sm" icon={Download} onClick={onDownload} disabled={!entries.length}>
          Statement CSV
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <MiniStat label="Billed" value={inr(num(totals.billed))} />
        <MiniStat label="Received" value={inr(num(totals.received))} tone="success" />
        <MiniStat label="Outstanding" value={inr(num(totals.outstanding))} tone={num(totals.outstanding) > 0 ? 'danger' : 'success'} />
        <MiniStat label="Entries" value={`${num(totals.debitCount)} debit · ${num(totals.creditCount)} credit`} />
      </div>

      {entries.length === 0 ? (
        <div className="bt-empty py-10">
          <ClipboardList className="mx-auto h-8 w-8 text-bt-ink-3" />
          <p className="mt-3 text-[13.5px] font-semibold text-bt-navy">The khata is empty</p>
          <p className="mt-1 text-[12.5px] text-bt-ink-2">Freight and receipts will post here as soon as the first order is billed.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-bt-border bg-white">
          <table className="w-full min-w-[620px] text-left text-[12px]">
            <thead>
              <tr className="border-b border-bt-border bg-bt-surface-soft text-[10px] font-bold uppercase tracking-[0.09em] text-bt-ink-3">
                <th className="px-3 py-2.5">Date</th>
                <th className="px-3 py-2.5">Particulars</th>
                <th className="px-3 py-2.5">Reference</th>
                <th className="px-3 py-2.5 text-right">Debit</th>
                <th className="px-3 py-2.5 text-right">Credit</th>
                <th className="px-3 py-2.5 text-right">Balance</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id} className="border-b border-bt-border/70 last:border-0">
                  <td className="whitespace-nowrap px-3 py-2.5 text-bt-ink-2">{dateLabel(entry.date)}</td>
                  <td className="px-3 py-2.5 font-medium text-bt-navy">{entry.particulars || '—'}</td>
                  <td className="px-3 py-2.5 font-mono text-[10.5px] text-bt-ink-3">{entry.reference || '—'}</td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-red-600">
                    {num(entry.debit) > 0 ? inr(num(entry.debit)) : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-emerald-600">
                    {num(entry.credit) > 0 ? inr(num(entry.credit)) : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-right font-bold tabular-nums text-bt-navy">{inr(num(entry.balance))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ProfileTab({ history, client, onEdit }) {
  const profile = history?.profile || {};
  const summary = history?.summary || {};
  const creditLimit = num(summary.creditLimit ?? profile.credit_limit);
  const outstanding = num(summary.outstandingAmount);
  const utilization = num(summary.creditUtilizationPct) || (creditLimit > 0 ? Math.round((outstanding / creditLimit) * 1000) / 10 : 0);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-[14px] font-bold text-bt-navy">Profile & credit terms</h3>
          <p className="mt-0.5 text-[11.5px] text-bt-ink-3">Identity, tax and commercial terms used on every order.</p>
        </div>
        <Button variant="secondary" size="sm" icon={Pencil} onClick={onEdit}>
          Edit profile
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <ProfileField icon={Building2} label="Client" value={profile.company_name || client?.name} />
        <ProfileField icon={UserPlus} label="Contact person" value={profile.contact_person || client?.contactPerson} />
        <ProfileField icon={Phone} label="Mobile" value={profile.phone || client?.mobile} />
        <ProfileField icon={Mail} label="Email" value={profile.email || client?.email} />
        <ProfileField icon={MapPin} label="City / state" value={[profile.city || client?.city, profile.state || client?.state].filter(Boolean).join(', ')} />
        <ProfileField icon={FileText} label="Client code" value={profile.client_code || clientCodeOf(client)} mono />
        <ProfileField icon={FileText} label="GSTIN" value={profile.gst_number || client?.gstin || client?.gst_number} mono />
        <ProfileField icon={FileText} label="PAN" value={profile.pan_number || client?.pan || client?.pan_number} mono />
        <ProfileField icon={CreditCard} label="Payment terms" value={paymentTermsLabel(profile.payment_terms || client?.paymentTerms)} />
        <ProfileField icon={Users} label="Source" value={sourceMeta(profile.source || client?.source).label} />
        <ProfileField
          icon={Wallet}
          label="Credit limit"
          value={creditLimit > 0 ? `${inr(creditLimit)} · ${utilization}% used` : 'Not set'}
        />
        <ProfileField icon={Clock} label="Client since" value={dateLabel(profile.created_at || client?.createdAt)} />
      </div>

      <div className="rounded-2xl border border-bt-border bg-white p-3.5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-bt-ink-3">Credit utilisation</p>
          <p className="text-[12px] font-semibold text-bt-navy">
            {creditLimit > 0 ? `${inr(outstanding)} of ${inr(creditLimit)}` : 'No limit configured'}
          </p>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-bt-surface-soft">
          <div
            className={`h-full rounded-full ${utilization >= 100 ? 'bg-red-500' : utilization >= 75 ? 'bg-amber-500' : 'bg-emerald-500'}`}
            style={{ width: `${creditLimit > 0 ? Math.max(2, Math.min(100, utilization)) : 100}%` }}
          />
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[11px] text-bt-ink-3">
          <span>{creditLimit > 0 ? `${utilization}% used` : 'Set a limit from Edit profile'}</span>
          <span>{creditLimit > 0 ? `${inr(Math.max(0, creditLimit - outstanding))} available` : '—'}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="rounded-2xl border border-bt-border bg-white p-3.5">
          <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-bt-ink-3">Billing address</p>
          <p className="mt-1.5 whitespace-pre-line text-[12.5px] leading-relaxed text-bt-navy">
            {profile.billing_address || profile.address || 'No billing address on file.'}
          </p>
        </div>
        <div className="rounded-2xl border border-bt-border bg-white p-3.5">
          <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-bt-ink-3">Internal notes</p>
          <p className="mt-1.5 whitespace-pre-line text-[12.5px] leading-relaxed text-bt-navy">
            {profile.notes || 'No internal notes yet.'}
          </p>
        </div>
      </div>
    </div>
  );
}

function ProfileField({ icon: Icon, label, value, mono = false }) {
  return (
    <div className="rounded-2xl border border-bt-border bg-white px-3.5 py-2.5">
      <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-bt-ink-3">
        <Icon className="h-3 w-3" />
        {label}
      </p>
      <p className={`mt-1 truncate text-[12.5px] font-medium text-bt-navy ${mono ? 'font-mono' : ''}`}>
        {value || '—'}
      </p>
    </div>
  );
}

function WhatsAppKhataModal({ client, onClose, onToast }) {
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setMessage(buildWhatsAppMessage(client));
    setCopied(false);
  }, [client]);

  if (!client) return null;

  const phone = sanitizePhone(client.mobile || client.phone);
  const outstanding = num(client.outstanding ?? client.outstandingAmount);
  const awaitingPod = num(client.awaitingPodAmount);
  const overdue = num(client.overdueAmount);
  const name = client.name || client.company_name || 'Client';

  const openWhatsApp = () => {
    if (!phone) return;
    window.open(`https://wa.me/91${phone}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  };

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      onToast?.('Khata message copied');
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      onToast?.('Clipboard is unavailable in this browser', 'error');
    }
  };

  return (
    <AdminModal
      open={!!client}
      onClose={onClose}
      title="WhatsApp Khata"
      description={`Share a clear balance reminder with ${name}.`}
      icon={MessageCircle}
      size="md"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={copyMessage}
            className="bt-btn bt-btn-secondary bt-btn-sm"
          >
            <Copy className="h-4 w-4" />
            {copied ? 'Copied' : 'Copy message'}
          </button>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
            <Button variant="accent" icon={Send} onClick={openWhatsApp} disabled={!phone}>
              Open WhatsApp
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <MiniStat label="Outstanding" value={inr(outstanding)} tone={outstanding > 0 ? 'danger' : 'success'} />
          <MiniStat label="Awaiting POD" value={inr(awaitingPod)} tone="navy" />
          <MiniStat label="Overdue" value={inr(overdue)} tone={overdue > 0 ? 'danger' : 'success'} />
          <MiniStat label="Credit limit" value={inr(num(client.creditLimit))} tone="accent" />
        </div>

        {!phone ? (
          <div className="bt-badge bt-badge-warning w-full justify-start">
            No valid 10-digit mobile on this client. Add one from Edit before sending.
          </div>
        ) : (
          <p className="flex items-center gap-2 text-[12px] text-bt-ink-2">
            <Phone className="h-3.5 w-3.5 text-emerald-600" />
            Sending to <span className="font-semibold text-bt-navy">+91 {phone}</span>
          </p>
        )}

        <label className="block">
          <span className="bt-label">Message</span>
          <textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            rows={7}
            className="bt-textarea"
          />
        </label>

        <p className="text-[11.5px] leading-relaxed text-bt-ink-3">
          This opens WhatsApp with the message ready to send. No message is sent automatically.
        </p>
      </div>
    </AdminModal>
  );
}

export default AdminClients;
