/**
 * AdminRecordTransaction — Full-screen enterprise-grade Record Transaction page
 * Route: /admin/financials/transactions/new
 * Supports 5 modes: receipt, vendor_payout, advance, commission, settlement
 */

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { broadcastDataChange } from '../hooks/useCrossPageSync';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Truck,
  HandCoins,
  Percent,
  Handshake,
  FileText,
  Search,
  Loader2,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Minus,
  Hash,
  Calendar,
  Banknote,
  Database,
  Zap,
  X,
  ArrowRight,
  Sparkles,
  Shield,
  RefreshCw,
} from 'lucide-react';

import AdminShell from '../components/admin-premium/layout/AdminShell';
import { financeAPI } from '../services/api';
import { inr, day, compactInr } from '../components/admin-premium/financials/format';
import { Button } from '../components/admin-premium/ui/AdminUI';
import { SectionCard } from '../components/admin-premium/orders/orderUi';

/** Simple select component */
function Select({ value, onChange, options = [], placeholder, className = '', ...rest }) {
  return (
    <select
      value={value}
      onChange={onChange}
      className={`w-full px-3 py-2.5 rounded-lg border border-bt-border bg-white text-sm text-bt-navy placeholder-bt-ink-3 focus:outline-none focus:ring-2 focus:ring-bt-orange focus:border-transparent ${className}`}
      {...rest}
    >
      <option value="" disabled>{placeholder || 'Select...'}</option>
      {options.map((opt, i) => (
        <option key={i} value={opt.value}>{opt.label}</option>
      ))}
    </select>
  );
}

/** Simple badge component */
function Badge({ children, variant = 'default', size = 'md', className = '' }) {
  const baseStyles = 'inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium';
  const sizeStyles = size === 'sm' ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]';
  const variantStyles = {
    default: 'bg-slate-100 text-slate-700 border border-slate-200',
    success: 'bg-emerald-100 text-emerald-700 border border-emerald-200',
    warning: 'bg-amber-100 text-amber-700 border border-amber-200',
    danger: 'bg-red-100 text-red-700 border border-red-200',
    info: 'bg-blue-100 text-blue-700 border border-blue-200',
    primary: 'bg-bt-navy text-white border-bt-navy',
  };
  return (
    <span className={`${baseStyles} ${sizeStyles} ${variantStyles[variant] || variantStyles.default} border ${className}`}>
      {children}
    </span>
  );
}

const QUICK_NOTES = [
  'Freight payment received',
  'Advance paid for trip',
  'Final settlement against POD',
  'Partial payment received',
  'Commission collected',
  'Vendor advance paid',
  'Driver salary advance',
];

const QUICK_AMOUNTS = [5000, 10000, 25000, 50000, 100000];

const MODE_CONFIG = {
  receipt: {
    label: 'Customer Receipt',
    icon: CreditCard,
    direction: 'IN',
    color: 'bg-emerald-100 text-emerald-700 border-emerald-200',
    bgColor: 'bg-emerald-50',
    description: 'Collect payment against invoice / booking',
    requiresInvoice: true,
  },
  vendor_payout: {
    label: 'Pay Vendor',
    icon: Truck,
    direction: 'OUT',
    color: 'bg-amber-100 text-amber-700 border-amber-200',
    bgColor: 'bg-amber-50',
    description: 'Pay vehicle owner / fleet vendor against trip / hire',
    requiresVendor: true,
  },
  advance: {
    label: 'Record Advance',
    icon: HandCoins,
    direction: 'IN / OUT',
    color: 'bg-sky-100 text-sky-700 border-sky-200',
    bgColor: 'bg-sky-50',
    description: 'Record advance to client / vendor / driver',
    requiresParty: true,
  },
  commission: {
    label: 'Receive Commission',
    icon: Percent,
    direction: 'IN',
    color: 'bg-violet-100 text-violet-700 border-violet-200',
    bgColor: 'bg-violet-50',
    description: 'Record 5% brokerage commission collected',
    requiresBooking: true,
  },
  settlement: {
    label: 'Post Settlement',
    icon: Handshake,
    direction: 'RECONCILE',
    color: 'bg-indigo-100 text-indigo-700 border-indigo-200',
    bgColor: 'bg-indigo-50',
    description: 'Final trip / vendor settlement & reconciliation',
    requiresTrip: true,
  },
};

const ADVANCE_DIRECTIONS = {
  CLIENT_IN: { label: 'Client Advance In', direction: 'IN', icon: ArrowRight },
  VENDOR_OUT: { label: 'Vendor Advance Out', direction: 'OUT', icon: Truck },
  DRIVER_OUT: { label: 'Driver Advance Out', direction: 'OUT', icon: HandCoins },
};

export default function AdminRecordTransaction() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  }, []);

  // Parse URL params to determine mode and pre-selection
  const urlMode = searchParams.get('type') || 'receipt';
  const urlBookingNumber = searchParams.get('bookingNumber');
  const urlBookingId = searchParams.get('bookingId');
  const urlTripId = searchParams.get('tripId');
  const urlInvoiceId = searchParams.get('invoiceId');
  const urlClientId = searchParams.get('clientId');

  // Form state
  const [mode, setMode] = useState(urlMode);
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [accountName, setAccountName] = useState('CASH_BEGUSARAI');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [transactionDate, setTransactionDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState('');
  const [advanceDirection, setAdvanceDirection] = useState('CLIENT_IN');

  // Dropdown data
  const [context, setContext] = useState(null);
  const [contextLoading, setContextLoading] = useState(true);
  const [contextError, setContextError] = useState(null);

  // Selected entities
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [selectedBookingTrip, setSelectedBookingTrip] = useState(null);
  const [selectedClient, setSelectedClient] = useState(null);
  const [selectedVendor, setSelectedVendor] = useState(null);

  // Loading/submitting
  const [submitting, setSubmitting] = useState(false);
  const [voucherNumber, setVoucherNumber] = useState(null);

  // Search states for dropdowns
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [bookingSearch, setBookingSearch] = useState('');
  const [clientSearch, setClientSearch] = useState('');
  const [vendorSearch, setVendorSearch] = useState('');

  // Dropdown open states
  const [openDropdowns, setOpenDropdowns] = useState({
    invoice: false,
    booking: false,
    client: false,
    vendor: false,
  });

  // Idempotency key for duplicate protection
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  // Booking search state
  const [bookingSearchQuery, setBookingSearchQuery] = useState('');
  const [bookingSearchResults, setBookingSearchResults] = useState([]);
  const [bookingSearchLoading, setBookingSearchLoading] = useState(false);
  const [bookingSearchError, setBookingSearchError] = useState(null);
  const bookingSearchDebounceRef = useRef(null);

  // Load context data on mount
  useEffect(() => {
    loadContext();
  }, []);

  // Fetch initial recent bookings on mount so the search box shows selectable real bookings immediately
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await financeAPI.searchBookings({ q: '', limit: 20 });
        if (!cancelled && res.data?.success) {
          setBookingSearchResults(res.data.data?.bookings || []);
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Initial booking search error:', err);
          setBookingSearchError('Unable to load recent bookings');
        }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Pre-select entities from URL params
  useEffect(() => {
    if (context && !contextLoading) {
      if (urlInvoiceId) {
        const inv = context.invoices?.find(i => String(i.invoiceId) === String(urlInvoiceId));
        if (inv) setSelectedInvoice(inv);
      }
      if (urlBookingNumber) {
        const bt = context.bookingsAndTrips?.find(b => b.bookingNumber === urlBookingNumber);
        if (bt) setSelectedBookingTrip(bt);
      }
      if (urlBookingId) {
        const bt = context.bookingsAndTrips?.find(b => String(b.bookingId) === String(urlBookingId));
        if (bt) setSelectedBookingTrip(bt);
      }
      if (urlTripId) {
        const bt = context.bookingsAndTrips?.find(b => String(b.tripId) === String(urlTripId));
        if (bt) setSelectedBookingTrip(bt);
      }
      if (urlClientId) {
        const cl = context.clients?.find(c => String(c.id) === String(urlClientId));
        if (cl) setSelectedClient(cl);
      }
    }
  }, [context, contextLoading, urlInvoiceId, urlBookingNumber, urlBookingId, urlTripId, urlClientId]);

  const loadContext = useCallback(async () => {
    setContextLoading(true);
    setContextError(null);
    try {
      const res = await financeAPI.getTransactionContext();
      if (res.data?.success) {
        setContext(res.data.data);
      }
    } catch (err) {
      console.error('Load context error:', err);
      setContextError(err?.response?.data?.message || 'Failed to load transaction context');
    } finally {
      setContextLoading(false);
    }
  }, []);

  // Debounced booking search
  const handleBookingSearch = useCallback((query) => {
    setBookingSearchQuery(query);
    setBookingSearchError(null);
    if (bookingSearchDebounceRef.current) clearTimeout(bookingSearchDebounceRef.current);
    
    bookingSearchDebounceRef.current = setTimeout(async () => {
      if (!query.trim()) {
        setBookingSearchResults([]);
        return;
      }
      setBookingSearchLoading(true);
      try {
        const res = await financeAPI.searchBookings({ q: query, limit: 20 });
        if (res.data?.success) {
          setBookingSearchResults(res.data.data?.bookings || []);
        }
      } catch (err) {
        console.error('Booking search error:', err);
        setBookingSearchError('Search failed — please try again');
      } finally {
        setBookingSearchLoading(false);
      }
    }, 200);
  }, []);

  // Handle booking selection from search
  const handleBookingSelect = useCallback((booking) => {
    setSelectedBookingTrip(booking);
    setBookingSearchQuery(booking.bookingNumber);
    setBookingSearchResults([]);
    setBookingSearchError(null);
    
    // Auto-populate related fields
    if (booking.clientId) {
      const client = context?.clients?.find(c => c.id === booking.clientId);
      if (client) setSelectedClient(client);
    }
    if (booking.invoiceId) {
      const inv = context?.invoices?.find(i => i.invoiceId === booking.invoiceId);
      if (inv) setSelectedInvoice(inv);
    }
    if (booking.vendorName && booking.vendorName !== 'Unassigned') {
      const vendor = context?.vendors?.find(v => v.name === booking.vendorName);
      if (vendor) setSelectedVendor(vendor);
    }

    // Auto-fill amount with remaining balance due for Customer Receipt / Pay Vendor
    if (mode === 'receipt' || mode === 'commission') {
      if (Number(booking.clientBalanceDue) > 0) {
        setAmount(String(booking.clientBalanceDue));
      }
    } else if (mode === 'vendor_payout' || mode === 'settlement') {
      if (Number(booking.vendorBalancePayable) > 0) {
        setAmount(String(booking.vendorBalancePayable));
      }
    }
  }, [context, mode]);

  const config = MODE_CONFIG[mode] || MODE_CONFIG.receipt;

  // Compute filtered lists
  const filteredInvoices = useMemo(() => {
    if (!context?.invoices) return [];
    return context.invoices
      .filter(i =>
        i.invoiceNumber.toLowerCase().includes(invoiceSearch.toLowerCase()) ||
        i.clientName.toLowerCase().includes(invoiceSearch.toLowerCase()) ||
        i.balanceDue.toString().includes(invoiceSearch)
      )
      .slice(0, 50);
  }, [context?.invoices, invoiceSearch]);

  const filteredBookings = useMemo(() => {
    if (!context?.bookingsAndTrips) return [];
    return context.bookingsAndTrips
      .filter(b =>
        b.orderNumber.toLowerCase().includes(bookingSearch.toLowerCase()) ||
        b.tripNumber?.toLowerCase().includes(bookingSearch.toLowerCase()) ||
        b.clientName.toLowerCase().includes(bookingSearch.toLowerCase()) ||
        b.route.toLowerCase().includes(bookingSearch.toLowerCase()) ||
        b.vehicleNumber.toLowerCase().includes(bookingSearch.toLowerCase())
      )
      .slice(0, 50);
  }, [context?.bookingsAndTrips, bookingSearch]);

  const filteredClients = useMemo(() => {
    if (!context?.clients) return [];
    return context.clients
      .filter(c =>
        c.name.toLowerCase().includes(clientSearch.toLowerCase()) ||
        c.mobile.includes(clientSearch) ||
        c.clientCode.toLowerCase().includes(clientSearch.toLowerCase())
      )
      .slice(0, 50);
  }, [context?.clients, clientSearch]);

  const filteredVendors = useMemo(() => {
    if (!context?.vendors) return [];
    return context.vendors
      .filter(v =>
        v.name.toLowerCase().includes(vendorSearch.toLowerCase()) ||
        v.mobile.includes(vendorSearch) ||
        v.vehicles?.some(vn => vn.toLowerCase().includes(vendorSearch.toLowerCase()))
      )
      .slice(0, 50);
  }, [context?.vendors, vendorSearch]);

  // Compute balance due for selected entity
  const getBalanceDue = useCallback(() => {
    if (selectedInvoice) return Number(selectedInvoice.balanceDue);
    if (selectedBookingTrip) {
      if (mode === 'receipt' || mode === 'commission') return Number(selectedBookingTrip.clientBalanceDue);
      if (mode === 'vendor_payout' || mode === 'settlement') return Number(selectedBookingTrip.vendorBalancePayable);
    }
    return 0;
  }, [selectedInvoice, selectedBookingTrip, mode]);

  const balanceDue = getBalanceDue();

  const handleAmountFill = (type) => {
    if (type === 'full' && balanceDue > 0) {
      setAmount(String(balanceDue));
    } else if (type === 'half' && balanceDue > 0) {
      setAmount(String(Math.round(balanceDue / 2)));
    } else if (QUICK_AMOUNTS.includes(type)) {
      setAmount(String(type));
    }
  };

  const handleSubmit = async (saveAndNew = false) => {
    // Validation
    const amt = Number(amount);
    if (!amt || amt <= 0) {
      showToast('Please enter a valid amount', 'error');
      return;
    }

    const nonCashMethods = ['UPI', 'BANK', 'BANK_TRANSFER', 'CHEQUE', 'NEFT'];
    if (nonCashMethods.includes(paymentMethod) && !referenceNumber.trim()) {
      showToast(`Reference/UTR number is required for ${paymentMethod}`, 'error');
      return;
    }

    // Prevent duplicate Customer Receipt when the booking is already fully settled
    if (mode === 'receipt' && selectedBookingTrip && Number(selectedBookingTrip.clientBalanceDue) === 0) {
      showToast('This booking is already fully settled — no remaining balance due.', 'error');
      return;
    }

    // Validate required selections based on mode
    if (mode === 'receipt' && !selectedInvoice && !selectedBookingTrip) {
      showToast('Please select an Invoice or Booking/Trip', 'error');
      return;
    }
    if (mode === 'vendor_payout' && !selectedBookingTrip && !selectedVendor) {
      showToast('Please select a Trip or Vendor', 'error');
      return;
    }
    if (mode === 'advance' && !selectedClient && !selectedVendor) {
      showToast('Please select a Client or Vendor/Driver', 'error');
      return;
    }
    if (mode === 'commission' && !selectedBookingTrip) {
      showToast('Please select a Booking/Trip for commission', 'error');
      return;
    }
    if (mode === 'settlement' && !selectedBookingTrip) {
      showToast('Please select a Trip for settlement', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        voucherType: mode.toUpperCase().replace('_', '_'),
        amount: amt,
        paymentMethod,
        referenceNumber: referenceNumber.trim() || null,
        accountName,
        transactionDate,
        notes: notes.trim() || null,
        clientId: selectedClient?.id || selectedInvoice?.clientId || selectedBookingTrip?.clientId || null,
        vendorId: selectedVendor?.id || selectedBookingTrip?.vendorName || null,
        bookingId: selectedBookingTrip?.bookingId || null,
        tripId: selectedBookingTrip?.tripId || selectedInvoice?.tripId || null,
        invoiceId: selectedInvoice?.invoiceId || null,
        advanceDirection: mode === 'advance' ? advanceDirection : null,
        idempotencyKey: idempotencyKey,
      };

      const res = await financeAPI.postUnifiedTransaction(payload, {
        headers: { 'X-Idempotency-Key': idempotencyKey },
      });
      if (res.data?.success) {
        const data = res.data.data;
        setVoucherNumber(data.voucherNumber);
        showToast(`Voucher ${data.voucherNumber} posted successfully`);

        // Broadcast to other open AdminBookings tabs so KPIs refresh immediately
        broadcastDataChange('bookings');

        if (saveAndNew) {
          // Reset form for another entry and generate new idempotency key
          setAmount('');
          setReferenceNumber('');
          setNotes('');
          setSelectedInvoice(null);
          setSelectedBookingTrip(null);
          setSelectedClient(null);
          setSelectedVendor(null);
          setVoucherNumber(null);
          setIdempotencyKey(crypto.randomUUID());
        } else {
          // Navigate back to financials after short delay
          setTimeout(() => navigate('/admin/financials'), 1500);
        }
      }
    } catch (err) {
      console.error('Post transaction error:', err);
      showToast(err?.response?.data?.message || 'Failed to post transaction', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = () => {
    navigate('/admin/financials');
  };

  const toggleDropdown = (key) => {
    setOpenDropdowns(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const closeAllDropdowns = () => {
    setOpenDropdowns({ invoice: false, booking: false, client: false, vendor: false });
  };

  // Click outside to close dropdowns
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (!e.target.closest('.dropdown-container')) {
        closeAllDropdowns();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Computed values for JSX (replacing IIFEs to avoid parsing issues)
  const remainingBalance = balanceDue - (Number(amount) || 0);
  const isSettled = remainingBalance <= 0 && balanceDue > 0;

  const getDebitAccount = () => {
    if (mode === 'receipt' || mode === 'commission') return 'HDFC Bank / Cash';
    if (mode === 'vendor_payout') return 'Vendor Payable';
    if (mode === 'advance') {
      if (advanceDirection === 'CLIENT_IN') return 'HDFC Bank / Cash';
      if (advanceDirection === 'VENDOR_OUT') return 'Vendor Payable';
      if (advanceDirection === 'DRIVER_OUT') return 'Driver Advance';
    }
    if (mode === 'settlement') return 'Trip Settlement Payable';
    return 'HDFC Bank / Cash';
  };

  const getCreditAccount = () => {
    if (mode === 'receipt') return 'Customer Receivable';
    if (mode === 'vendor_payout') return 'HDFC Bank / Cash';
    if (mode === 'advance') {
      if (advanceDirection === 'CLIENT_IN') return 'Customer Receivable';
      if (advanceDirection === 'VENDOR_OUT') return 'HDFC Bank / Cash';
      if (advanceDirection === 'DRIVER_OUT') return 'HDFC Bank / Cash';
    }
    if (mode === 'commission') return 'Commission Income (5%)';
    if (mode === 'settlement') return 'HDFC Bank / Cash';
    return 'HDFC Bank / Cash';
  };

  const debitAccount = getDebitAccount();
  const creditAccount = getCreditAccount();

  // Header pills for voucher info
  const headerPills = [
    { icon: Hash, label: voucherNumber || 'Auto (VCH-...)', variant: 'primary' },
    { icon: Calendar, label: day(transactionDate), variant: 'secondary' },
    { icon: Database, label: 'Double-Entry Active', variant: 'success' },
  ];

  return (
    <AdminShell
      navItems={[]}
      activeKey="financials"
      onNav={() => {}}
      customHeader={
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={handleCancel} className="rounded-xl">
              <ArrowLeft className="w-4 h-4 mr-1" /> Back to Financials
            </Button>
            <nav className="flex items-center gap-2 text-sm text-bt-ink-3" aria-label="Breadcrumb">
              <Link to="/admin" className="hover:text-bt-orange">Operations</Link>
              <span>/</span>
              <Link to="/admin/financials" className="hover:text-bt-orange">Financials</Link>
              <span>/</span>
              <span className="text-bt-navy font-medium">Record Transaction</span>
            </nav>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {headerPills.map((pill, i) => (
              <span
                key={i}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold ${
                  pill.variant === 'primary' ? 'bg-bt-navy text-white' :
                  pill.variant === 'success' ? 'bg-emerald-100 text-emerald-700' :
                  'bg-slate-100 text-slate-700'
                }`}
              >
                <pill.icon className="w-3.5 h-3.5" />
                {pill.label}
              </span>
            ))}
          </div>
        </div>
      }
    >
      {/* ── EXECUTIVE PAGE HEADER ─────────────────────────────────────────── */}
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-[15px] font-bold uppercase tracking-[0.08em] text-bt-navy">Record Financial Transaction</h1>
            <p className="mt-0.5 text-xs text-bt-ink-3">
              Post duplicate-proof customer receipts, vendor payouts, advances, and settlements linked directly to Bookings.
            </p>
          </div>
        </div>
      </div>

      {/* ── TRANSACTION TYPE SELECTOR CARD ────────────────────────────────── */}
      <div className={`rounded-xl border border-bt-border bg-white ${config.bgColor} p-4`}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-3 flex-1">
            <config.icon className="w-5 h-5" strokeWidth={2} />
            <div>
              <p className="text-sm font-semibold text-bt-navy">Transaction Type</p>
              <p className="text-[11px] text-bt-ink-2">{config.description}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {Object.entries(MODE_CONFIG).map(([key, cfg]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setMode(key);
                  setSelectedInvoice(null);
                  setSelectedBookingTrip(null);
                  setSelectedClient(null);
                  setSelectedVendor(null);
                  setAmount('');
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[11px] font-semibold transition-colors ${
                  mode === key
                    ? 'bg-white shadow-sm ring-2 ring-bt-navy'
                    : 'text-bt-navy hover:bg-white/80'
                }`}
              >
                <cfg.icon className="w-4 h-4" strokeWidth={2.2} />
                {cfg.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── 2-COLUMN WORKSPACE ────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (8/12) — Card 1 + Card 2 stacked vertically */}
        <div className="lg:col-span-8 space-y-6">

          {/* Card 1 — ALLOCATION & ORDER CONTEXT */}
          <div className="rounded-xl border border-bt-border bg-white p-4">
            <div className="flex items-start justify-between gap-3 border-b border-bt-border px-5 py-4 mb-4">
              <div className="flex min-w-0 items-start gap-2.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-bt-orange-light text-bt-orange-dark">
                  <FileText className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="truncate text-[13px] font-bold uppercase tracking-[0.08em] text-bt-navy">Allocation & Order Context</h2>
                  <p className="mt-0.5 text-xs text-bt-ink-3">Select the invoice, booking/trip, and party for this transaction</p>
                </div>
              </div>
            </div>
            <div className="px-5 py-4">
              {/* ROW 1: BOOKING / ORDER NUMBER SEARCH (FULL WIDTH) */}
              <div className="mb-4">
                <label className="block text-[11px] font-medium text-bt-ink-3 mb-1.5">
                  Booking / Order Number <span className="text-bt-orange">*</span>
                </label>
                <div className="dropdown-container relative">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-bt-ink-3" />
                    <input
                      type="text"
                      placeholder={selectedBookingTrip ? `Selected: ${selectedBookingTrip.bookingNumber}` : 'Search by BTB-2507, Trip #, Client, Mobile, or Route...'}
                      value={bookingSearchQuery}
                      onChange={(e) => handleBookingSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const exact = bookingSearchResults.find(b => b.bookingNumber === bookingSearchQuery.trim() || b.tripNumber === bookingSearchQuery.trim());
                          if (exact) {
                            handleBookingSelect(exact);
                          } else if (bookingSearchQuery.trim()) {
                            handleBookingSearch(bookingSearchQuery.trim());
                          }
                        }
                      }}
                      onFocus={() => { closeAllDropdowns(); setBookingSearchResults([]); if (bookingSearchQuery.trim()) handleBookingSearch(bookingSearchQuery.trim()); }}
                      onClick={() => {}}
                      className="w-full pl-10 pr-10 py-2.5 rounded-lg border border-bt-border bg-white text-sm text-bt-navy placeholder-bt-ink-3 focus:outline-none focus:ring-2 focus:ring-bt-orange focus:border-transparent"
                      readOnly={!!selectedBookingTrip}
                    />
                    {selectedBookingTrip && (
                      <button
                        type="button"
                        onClick={() => { setSelectedBookingTrip(null); setBookingSearchQuery(''); setBookingSearchResults([]); setAmount(''); }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded text-bt-ink-3 hover:text-red-600"
                        aria-label="Clear booking"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-bt-ink-3 pointer-events-none" />
                  </div>
                  {bookingSearchError && (
                    <div className="absolute -top-8 left-0 z-10 text-xs text-red-600 bg-red-50 px-2 py-1 rounded border border-red-100">
                      {bookingSearchError}
                    </div>
                  )}
                  {bookingSearchResults.length > 0 && (
                    <div className="absolute z-50 mt-1 w-full max-h-64 overflow-y-auto rounded-lg border border-bt-border bg-white shadow-xl">
                      {bookingSearchResults.map(bt => (
                        <button
                          key={bt.bookingId}
                          type="button"
                          onClick={() => handleBookingSelect(bt)}
                          className="w-full px-3 py-2 text-left hover:bg-slate-50 transition-colors border-b border-bt-border/50 last:border-0"
                        >
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] font-semibold text-bt-navy">{bt.bookingNumber}</span>
                              {bt.tripNumber && <span className="text-[10px] text-bt-ink-3">{bt.tripNumber}</span>}
                              <Badge variant={bt.operationalStatus?.toLowerCase().includes('deliver') ? 'success' : bt.operationalStatus?.toLowerCase().includes('transit') ? 'info' : bt.operationalStatus?.toLowerCase().includes('hired') ? 'warning' : 'default'} size="sm">
                                {bt.operationalStatus}
                              </Badge>
                            </div>
                            <p className="text-[10px] text-bt-ink-2">{bt.clientName} · {bt.route} · {bt.vehicleNumber}</p>
                            <div className="flex items-center gap-3 text-[10px]">
                              <span className="text-emerald-600">Client Due: {inr(bt.clientBalanceDue)}</span>
                              <span className="text-amber-600">Vendor Payable: {inr(bt.vendorBalancePayable)}</span>
                              <span className="text-violet-600">Commission: {inr(bt.commissionAmount)}</span>
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {selectedBookingTrip && (
                  <div className="mt-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-emerald-700 font-medium">Selected: {selectedBookingTrip.bookingNumber}</span>
                      <span className="font-bold text-emerald-600">Client Due: {inr(selectedBookingTrip.clientBalanceDue)}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* ROW 2: 3-COLUMN SUMMARY (READ-ONLY AUTO-FILLED) */}
              <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-medium text-bt-ink-3 mb-1.5">Linked Trip #</label>
                  <div className="px-3 py-2.5 rounded-lg border border-bt-border bg-slate-50 text-sm text-bt-navy">
                    {selectedBookingTrip?.tripNumber || '—'}
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-bt-ink-3 mb-1.5">Invoice / Bill of Supply</label>
                  <div className="px-3 py-2.5 rounded-lg border border-bt-border bg-slate-50 text-sm text-bt-navy">
                    {selectedInvoice?.invoiceNumber || 'Direct Booking Ledger'}
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-bt-ink-3 mb-1.5">Client / Vendor Party</label>
                  <div className="px-3 py-2.5 rounded-lg border border-bt-border bg-slate-50 text-sm text-bt-navy">
                    {selectedBookingTrip?.clientName || '—'}
                    {selectedBookingTrip?.clientMobile && <span className="text-[10px] text-bt-ink-3 ml-1">· {selectedBookingTrip.clientMobile}</span>}
                  </div>
                </div>
              </div>

              {/* SELECTED ORDER SNAPSHOT BANNER */}
              {selectedBookingTrip && (
                <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/30 p-4">
                  <div className="space-y-3">
                    <div className="grid grid-cols-4 gap-2 text-sm mb-3 p-3 rounded-lg bg-white border border-emerald-200">
                      <div><span className="text-bt-ink-3">Booking #</span> <span className="font-mono font-semibold text-bt-navy">{selectedBookingTrip.bookingNumber}</span></div>
                      <div><span className="text-bt-ink-3">Trip #</span> <span className="font-mono font-semibold text-bt-navy">{selectedBookingTrip.tripNumber || '—'}</span></div>
                      <div><span className="text-bt-ink-3">Client</span> <span className="font-semibold text-bt-navy">{selectedBookingTrip.clientName}</span></div>
                      <div><span className="text-bt-ink-3">Route</span> <span className="font-semibold text-bt-navy">{selectedBookingTrip.route}</span></div>
                      <div><span className="text-bt-ink-3">Agreed Freight</span> <span className="font-bold text-emerald-600">{inr(selectedBookingTrip.clientFreight)}</span></div>
                      <div><span className="text-bt-ink-3">Already Received</span> <span className="font-semibold text-emerald-600">{inr(selectedBookingTrip.clientReceived)}</span></div>
                      <div><span className="text-bt-ink-3">Remaining Balance Due</span> <span className="font-bold text-amber-600">{inr(selectedBookingTrip.clientBalanceDue)}</span></div>
                      <div><span className="text-bt-ink-3">Vehicle</span> <span className="font-semibold text-bt-navy">{selectedBookingTrip.vehicleNumber}</span></div>
                      <div><span className="text-bt-ink-3">Vendor</span> <span className="font-semibold text-bt-navy">{selectedBookingTrip.vendorName}</span></div>
                      <div><span className="text-bt-ink-3">Commission (5%)</span> <span className="font-bold text-violet-600">{inr(selectedBookingTrip.commissionAmount)}</span></div>
                      <div><span className="text-bt-ink-3">Gross Vehicle Hire</span> <span className="font-semibold text-amber-600">{inr(selectedBookingTrip.grossVehicleHire)}</span></div>
                      <div><span className="text-bt-ink-3">Vendor Paid</span> <span className="font-semibold text-emerald-600">{inr(selectedBookingTrip.vendorPaid)}</span></div>
                      <div><span className="text-bt-ink-3">Vendor Payable</span> <span className="font-bold text-amber-600">{inr(selectedBookingTrip.vendorBalancePayable)}</span></div>
                    </div>

                    {selectedBookingTrip.transactions && selectedBookingTrip.transactions.length > 0 ? (
                      <div className="space-y-2">
                        <p className="text-[11px] font-semibold text-bt-ink-3">Already Recorded Vouchers</p>
                        <div className="space-y-2">
                          {selectedBookingTrip.transactions.slice(0, 10).map((tx, idx) => (
                            <div key={idx} className="flex items-center justify-between p-2.5 rounded-lg bg-white border border-bt-border">
                              <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-slate-100">
                                  <FileText className="w-3.5 h-3.5 text-slate-500" />
                                </div>
                                <div>
                                  <p className="font-mono text-[11px] font-semibold text-bt-navy">{tx.voucherNumber}</p>
                                  <p className="text-[10px] text-bt-ink-2">{tx.type} · {inr(tx.amount)} · {tx.method || '—'}</p>
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] text-bt-ink-2">{day(tx.date)}</span>
                                <Badge variant={tx.status === 'PAID' ? 'success' : tx.status === 'REFUNDED' ? 'danger' : 'default'} size="sm">{tx.status}</Badge>
                              </div>
                            </div>
                          ))}
                        </div>
                        {selectedBookingTrip.transactions.length > 10 && (
                          <p className="text-[11px] text-bt-ink-3 text-center py-2">... and {selectedBookingTrip.transactions.length - 10} more vouchers</p>
                        )}
                      </div>
                    ) : (
                      <div className="text-center py-6 text-bt-ink-3">
                        <FileText className="mx-auto w-8 h-8 text-bt-ink-2 mb-2" />
                        <p className="font-medium">No vouchers recorded yet</p>
                        <p className="text-sm text-bt-ink-2">This booking has no existing transactions</p>
                      </div>
                    )}

                    {mode === 'receipt' && selectedBookingTrip.clientBalanceDue === 0 && (
                      <div className="mt-3 p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center gap-2">
                        <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                        <span className="font-semibold text-emerald-700">Fully Settled (₹0 Due)</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Card 2 — PAYMENT & VOUCHER DETAILS (Full width inside lg:col-span-8) */}
          <div className="rounded-xl border border-bt-border bg-white p-4">
            <div className="flex items-start justify-between gap-3 border-b border-bt-border px-5 py-4 mb-4">
              <div className="flex min-w-0 items-start gap-2.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-bt-orange-light text-bt-orange-dark">
                  <Banknote className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="truncate text-[13px] font-bold uppercase tracking-[0.08em] text-bt-navy">Payment & Voucher Details</h2>
                  <p className="mt-0.5 text-xs text-bt-ink-3">Enter payment method, amount, and reference details</p>
                </div>
              </div>
            </div>
            <div className="px-5 py-4">
              {/* 2-COLUMN FORM GRID */}
              <div className="grid gap-5 sm:grid-cols-2 gap-5">
                {/* Amount */}
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block text-[11px] font-medium text-bt-ink-3 mb-1.5">
                    Amount (₹) <span className="text-bt-orange">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="w-full pl-10 py-3 rounded-lg border border-bt-border bg-white text-lg font-semibold tabular-nums text-bt-navy placeholder-bt-ink-3 focus:outline-none focus:ring-2 focus:ring-bt-orange focus:border-transparent"
                      placeholder="0.00"
                    />
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-bt-ink-3 font-medium">₹</span>
                  </div>
                  <div className="flex flex-wrap gap-2 mt-2">
                    <button type="button" onClick={() => handleAmountFill('full')} className="px-3 py-1.5 rounded-lg border border-bt-border bg-white text-sm font-medium text-bt-navy hover:bg-slate-50">Full Balance</button>
                    <button type="button" onClick={() => handleAmountFill('half')} className="px-3 py-1.5 rounded-lg border border-bt-border bg-white text-sm font-medium text-bt-navy hover:bg-slate-50">50%</button>
                    {QUICK_AMOUNTS.map(amt => (
                      <button key={amt} type="button" onClick={() => handleAmountFill(amt)} className="px-3 py-1.5 rounded-lg border border-bt-border bg-white text-sm font-medium text-bt-navy hover:bg-slate-50">{compactInr(amt)}</button>
                    ))}
                  </div>
                </div>

                {/* Payment Method */}
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block text-[11px] font-medium text-bt-ink-3 mb-1.5">
                    Payment Method <span className="text-bt-orange">*</span>
                  </label>
                  <Select
                    value={paymentMethod}
                    onChange={setPaymentMethod}
                    options={[
                      { value: 'CASH', label: 'Cash' },
                      { value: 'UPI', label: 'UPI' },
                      { value: 'BANK_TRANSFER', label: 'Bank Transfer / NEFT' },
                      { value: 'CHEQUE', label: 'Cheque' },
                      { value: 'SETTLEMENT', label: 'Non-Cash Settlement' },
                    ]}
                    placeholder="Select method"
                    className="w-full"
                  />
                </div>

                {/* Deposit / Payout Account */}
                <div className="sm:col-span-2 lg:col-span-2">
                  <label className="block text-[11px] font-medium text-bt-ink-3 mb-1.5">Deposit / Payout Account</label>
                  <Select
                    value={accountName}
                    onChange={setAccountName}
                    options={context?.accounts || [
                      { value: 'HDFC_BANK', label: 'HDFC Bank — A/c 59208757320018' },
                      { value: 'CASH_BEGUSARAI', label: 'Cash in Hand — Begusarai Office' },
                      { value: 'UPI_COLLECTION', label: 'UPI / QR Collection' },
                    ]}
                    placeholder="Select account"
                    className="w-full"
                  />
                </div>

                {/* Reference Number */}
                <div className="sm:col-span-2 lg:col-span-2">
                  <label className="block text-[11px] font-medium text-bt-ink-3 mb-1.5">
                    Reference / UTR / Cheque No. {['UPI', 'BANK', 'BANK_TRANSFER', 'CHEQUE', 'NEFT'].includes(paymentMethod) ? <span className="text-bt-orange">*</span> : <span className="text-bt-ink-3">(optional)</span>}
                  </label>
                  <input
                    type="text"
                    value={referenceNumber}
                    onChange={(e) => setReferenceNumber(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-bt-border bg-white text-sm text-bt-navy placeholder-bt-ink-3 focus:outline-none focus:ring-2 focus:ring-bt-orange focus:border-transparent"
                    placeholder={['UPI', 'BANK', 'BANK_TRANSFER', 'CHEQUE', 'NEFT'].includes(paymentMethod) ? 'Required for non-cash' : 'Optional'}
                  />
                </div>

                {/* Transaction Date */}
                <div className="sm:col-span-2 lg:col-span-2">
                  <label className="block text-[11px] font-medium text-bt-ink-3 mb-1.5">
                    Transaction Date <span className="text-bt-orange">*</span>
                  </label>
                  <input
                    type="date"
                    value={transactionDate}
                    onChange={(e) => setTransactionDate(e.target.value)}
                    max={new Date().toISOString().split('T')[0]}
                    className="w-full px-3 py-2.5 rounded-lg border border-bt-border bg-white text-sm text-bt-navy focus:outline-none focus:ring-2 focus:ring-bt-orange focus:border-transparent"
                  />
                </div>

                {/* Narration / Voucher Notes (Full width) */}
                <div className="lg:col-span-6">
                  <label className="block text-[11px] font-medium text-bt-ink-3 mb-1.5">Narration / Voucher Notes</label>
                  <div className="space-y-2">
                    <textarea
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      rows={3}
                      className="w-full px-3 py-2.5 rounded-lg border border-bt-border bg-white text-sm text-bt-navy placeholder-bt-ink-3 focus:outline-none focus:ring-2 focus:ring-bt-orange focus:border-transparent resize-none"
                      placeholder="Optional"
                    />
                    <div className="flex flex-wrap gap-2">
                      {QUICK_NOTES.map((note, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => setNotes(notes ? `${notes}\n${note}` : note)}
                          className="px-3 py-1.5 rounded-lg border border-bt-border bg-white text-[11px] font-medium text-bt-ink-2 hover:bg-slate-50 hover:border-bt-orange transition-colors"
                        >
                          {note}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (4/12) — Card 3 + Action Buttons */}
        <div className="lg:col-span-4 space-y-6 lg:sticky lg:top-6">
          {/* Card 3 — LIVE BALANCE & LEDGER PREVIEW */}
          <div className="rounded-xl border border-bt-border bg-white p-4">
            <div className="flex items-start justify-between gap-3 border-b border-bt-border px-5 py-4 mb-4">
              <div className="flex min-w-0 items-start gap-2.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-bt-orange-light text-bt-orange-dark">
                  <Zap className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="truncate text-[13px] font-bold uppercase tracking-[0.08em] text-bt-navy">Live Balance & Ledger Preview</h2>
                  <p className="mt-0.5 text-xs text-bt-ink-3">Real-time impact of this voucher</p>
                </div>
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="space-y-4">
                {/* Current Balance */}
                <div className="rounded-xl bg-slate-50 p-4 border border-slate-200">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-bt-ink-3">Current Outstanding / Payable</p>
                  <p className="mt-1 text-[28px] font-bold tabular-nums text-bt-navy">{inr(balanceDue)}</p>
                </div>

                {/* This Voucher Amount */}
                <div className="rounded-xl bg-amber-50 p-4 border border-amber-200">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-700">This Voucher Amount</p>
                  <p className="mt-1 text-[28px] font-bold tabular-nums text-amber-600">− {inr(Number(amount) || 0)}</p>
                </div>

                {/* Remaining Balance */}
                <div className={`rounded-xl p-4 border-2 ${isSettled ? 'bg-emerald-50 border-emerald-200' : remainingBalance > 0 ? 'bg-slate-50 border-slate-200' : 'bg-amber-50 border-amber-200'}`}>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-bt-ink-3">Remaining Balance After Posting</p>
                  <p className={`mt-1 text-[28px] font-bold tabular-nums ${isSettled ? 'text-emerald-600' : remainingBalance > 0 ? 'text-amber-600' : 'text-red-600'}`}>
                    {isSettled ? '₹0 (Fully Settled ✓)' : inr(Math.max(0, remainingBalance))}
                  </p>
                  {remainingBalance < 0 && <p className="mt-1 text-[11px] text-red-600">⚠ Overpayment of {inr(Math.abs(remainingBalance))}</p>}
                </div>

                {/* Double-Entry Journal Preview */}
                <div className="rounded-xl bg-white border border-bt-border p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-bt-ink-3 mb-3">Double-Entry Journal Preview</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-lg bg-emerald-50 p-3 border border-emerald-200">
                      <p className="text-[10px] font-medium text-emerald-700">Debit (Dr)</p>
                      <p className="mt-1 font-semibold text-bt-navy">{debitAccount}</p>
                      <p className="mt-1 text-[18px] font-bold tabular-nums text-emerald-600">{inr(Number(amount) || 0)}</p>
                    </div>
                    <div className="rounded-lg bg-amber-50 p-3 border border-amber-200">
                      <p className="text-[10px] font-medium text-amber-700">Credit (Cr)</p>
                      <p className="mt-1 font-semibold text-bt-navy">{creditAccount}</p>
                      <p className="mt-1 text-[18px] font-bold tabular-nums text-amber-600">{inr(Number(amount) || 0)}</p>
                    </div>
                  </div>
                  <p className="mt-3 text-[10px] text-bt-ink-2">Balanced: <span className="font-semibold text-emerald-600">Dr = Cr = {inr(Number(amount) || 0)}</span></p>
                </div>

                {/* Commission Note */}
                {selectedBookingTrip && (
                  <div className="rounded-xl bg-violet-50 p-3 border border-violet-200">
                    <div className="flex items-center gap-2">
                      <Percent className="w-4 h-4 text-violet-600" />
                      <span className="font-semibold text-violet-700">Commission Note:</span>
                    </div>
                    <p className="mt-1 text-sm text-violet-600">
                      This trip has a 5% fixed brokerage commission of <span className="font-bold text-violet-700">{inr(selectedBookingTrip.commissionAmount)}</span> on freight {inr(selectedBookingTrip.clientFreight)}.
                    </p>
                  </div>
                )}

                {/* Order Snapshot Banner */}
                {(selectedInvoice || selectedBookingTrip) && (
                  <div className="rounded-xl bg-slate-50 p-3 border border-slate-200">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-bt-ink-3 mb-2">Order Snapshot</p>
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      {selectedInvoice && (
                        <>
                          <div><span className="text-bt-ink-3">Invoice</span> <span className="font-semibold">{selectedInvoice.invoiceNumber}</span></div>
                          <div><span className="text-bt-ink-3">Client</span> <span className="font-semibold">{selectedInvoice.clientName}</span></div>
                          <div><span className="text-bt-ink-3">Total</span> <span className="font-semibold">{inr(selectedInvoice.grandTotal)}</span></div>
                          <div><span className="text-bt-ink-3">Due</span> <span className="font-semibold text-amber-600">{inr(selectedInvoice.balanceDue)}</span></div>
                        </>
                      )}
                      {selectedBookingTrip && (
                        <>
                          <div><span className="text-bt-ink-3">Order</span> <span className="font-mono font-semibold">{selectedBookingTrip.orderNumber}</span></div>
                          <div><span className="text-bt-ink-3">Trip</span> <span className="font-mono font-semibold">{selectedBookingTrip.tripNumber}</span></div>
                          <div><span className="text-bt-ink-3">Route</span> <span className="font-semibold">{selectedBookingTrip.route}</span></div>
                          <div><span className="text-bt-ink-3">Vehicle</span> <span className="font-semibold">{selectedBookingTrip.vehicleNumber}</span></div>
                          <div><span className="text-bt-ink-3">Vendor</span> <span className="font-semibold">{selectedBookingTrip.vendorName}</span></div>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* ACTION BUTTONS (Full width inside lg:col-span-4) */}
          <div className="space-y-3">
            <Button
              variant="primary"
              size="lg"
              fullWidth
              onClick={() => handleSubmit(false)}
              disabled={
                submitting ||
                !amount ||
                Number(amount) <= 0 ||
                (mode === 'receipt' && selectedBookingTrip?.clientBalanceDue === 0)
              }
              className="h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Posting...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-5 h-5" />
                  Post Voucher & Save
                </>
              )}
            </Button>

            <div className="flex gap-3">
              <Button
                variant="secondary"
                size="md"
                fullWidth
                onClick={() => handleSubmit(true)}
                disabled={
                  submitting ||
                  !amount ||
                  Number(amount) <= 0 ||
                  (mode === 'receipt' && selectedBookingTrip?.clientBalanceDue === 0)
                }
              >
                <Plus className="w-4 h-4 mr-1.5" />
                Save & Record Another
              </Button>
              <Button
                variant="ghost"
                size="md"
                fullWidth
                onClick={handleCancel}
                disabled={submitting}
              >
                <X className="w-4 h-4 mr-1.5" />
                Cancel
              </Button>
            </div>
          </div>
        </div>
      </div>

      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 rounded-xl border px-5 py-3.5 shadow-lg animate-slide-up flex items-center gap-3 ${
            toast.type === 'error'
              ? 'border-red-500/30 bg-red-500/5 text-red-600'
              : 'border-emerald-500/30 bg-emerald-500/5 text-emerald-600'
          }`}
          role="alert"
        >
          <div className="text-sm font-medium">{toast.message}</div>
          <button
            onClick={() => setToast(null)}
            className="ml-2 text-current opacity-70 hover:opacity-100"
            aria-label="Dismiss"
          >
            ✕
          </button>
        </div>
      )}
    </AdminShell>
  );
}