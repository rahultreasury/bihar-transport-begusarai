import React, { useState, useEffect, useRef } from 'react';
import { adminAPI } from '../../../services/api';
import { getErrorMessage } from '../fleet/fleetUtils';

const INITIAL_FORM = {
  owner_name: '',
  mobile: '',
  city: '',
  owner_type: 'TRANSPORT_COMPANY',
  company_name: '',
  email: '',
  state: 'Bihar',
  alternate_mobile: '',
  address: '',
  notes: '',
  gst_number: '',
  pan_number: '',
  bank_name: '',
  bank_account: '',
  bank_ifsc: '',
  upi_id: '',
  driver_id: '',
  driver_name: '',
  license_number: '',
  license_expiry: '',
  license_class: '',
};

const OWNER_TYPE_OPTIONS = [
  { value: 'TRANSPORT_COMPANY', label: 'Fleet Owner — Transport Company' },
  { value: 'INDIVIDUAL_OWNER', label: 'Fleet Owner — Individual' },
  { value: 'DRIVER_OWNER', label: 'Driver-Owner (self-driver)' },
];

const BIHAR_CITIES = [
  'Patna', 'Gaya', 'Bhagalpur', 'Muzaffarpur', 'Purnia', 'Darbhanga',
  'Begusarai', 'Arrah', 'Chapra', 'Katihar', 'Munger', 'Sasaram',
  'Hajipur', 'Bettiah', 'Motihari', 'Samastipur', 'Siwan', 'Saharsa',
  'Madhubani', 'Nalanda', 'Buxar', 'Kishanganj', 'Aurangabad', 'Jamalpur',
];

function toSearchable(text) {
  return (text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function formatPhone(value) {
  const digits = value.replace(/\D/g, '').slice(0, 10);
  if (digits.length <= 4) return digits;
  if (digits.length <= 7) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 7)}-${digits.slice(7)}`;
}

function CityAutocomplete({ value, onChange, onEnter, inputClass }) {
  const [suggestions, setSuggestions] = useState([]);
  const [focused, setFocused] = useState(false);
  const wrapperRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (value && focused) {
      const search = toSearchable(value);
      setSuggestions(BIHAR_CITIES.filter(c => toSearchable(c).includes(search)).slice(0, 5));
    } else {
      setSuggestions([]);
    }
  }, [value, focused]);

  const selectCity = (city) => {
    onChange({ target: { name: 'city', value: city } });
    setSuggestions([]);
    setFocused(false);
    onEnter?.();
  };

  return (
    <div ref={wrapperRef} className="relative">
      <input
        type="text"
        name="city"
        value={value}
        onChange={(e) => { onChange(e); setFocused(true); }}
        onFocus={() => setFocused(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (suggestions.length === 1) selectCity(suggestions[0]);
            else if (value.trim()) { setSuggestions([]); onEnter?.(); }
          }
        }}
        placeholder="Enter city"
        className={inputClass}
        autoComplete="off"
      />
      {suggestions.length > 0 && focused && (
        <div className="absolute z-20 w-full mt-1.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl max-h-48 overflow-y-auto">
          {suggestions.map(city => (
            <button
              key={city}
              type="button"
              onClick={() => selectCity(city)}
              className="w-full text-left px-4 py-3 text-sm hover:bg-amber-50 dark:hover:bg-amber-500/10 transition flex items-center gap-3"
            >
              <svg className="w-4 h-4 text-amber-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              {city}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function VehicleOwnerRegisterModal({ isOpen, onClose, onSuccess, owner, fullPage = false }) {
  const [form, setForm] = useState(INITIAL_FORM);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState(null);
  const [serverRequestId, setServerRequestId] = useState(null);
  const [showExtra, setShowExtra] = useState(false);
  const [toast, setToast] = useState(null);

  // Driver-Owner registration helpers (create mode only)
  const [driverMode, setDriverMode] = useState('new'); // 'new' | 'existing'
  const [driverSearch, setDriverSearch] = useState('');
  const [driverOptions, setDriverOptions] = useState([]);
  const [driversLoading, setDriversLoading] = useState(false);
  const [driversError, setDriversError] = useState('');

  const ownerNameRef = useRef(null);
  const phoneRef = useRef(null);
  const cityRef = useRef(null);

  const isEdit = !!owner;
  const isDriverOwnerForm = String(form.owner_type || '').toUpperCase() === 'DRIVER_OWNER';

  useEffect(() => {
    if (isOpen) {
      if (isEdit && owner) {
        setForm({
          ...INITIAL_FORM,
          owner_name: owner.owner_name || '',
          mobile: owner.mobile || '',
          city: owner.city || '',
          owner_type: owner.owner_type || 'TRANSPORT_COMPANY',
          company_name: owner.company_name || '',
          email: owner.email || '',
          state: owner.state || 'Bihar',
          alternate_mobile: owner.alternate_mobile || '',
          address: owner.address || '',
          notes: owner.notes || '',
          gst_number: owner.gst_number || '',
          pan_number: owner.pan_number || '',
          bank_name: owner.bank_name || '',
          bank_account: owner.bank_account || '',
          bank_ifsc: owner.bank_ifsc || '',
          upi_id: owner.upi_id || '',
        });
      } else {
        setForm(INITIAL_FORM);
      }
      setErrors({});
      setServerError(null);
      setServerRequestId(null);
      setShowExtra(false);
      setSubmitting(false);
      setDriverMode('new');
      setDriverSearch('');
      setDriverOptions([]);
      setDriversError('');
      setDriversLoading(false);
      setTimeout(() => ownerNameRef.current?.focus(), 80);
    }
  }, [isOpen, owner, isEdit]);

  // Load real drivers for the “Use existing driver” selector. Never fabricate
  // options; when the API fails we show the error and the user can type a new
  // driver profile instead.
  useEffect(() => {
    let active = true;
    let timer = null;
    if (!isOpen || isEdit || !isDriverOwnerForm || driverMode !== 'existing') {
      return () => {};
    }
    timer = setTimeout(async () => {
      setDriversLoading(true);
      setDriversError('');
      try {
        const res = await adminAPI.getDrivers({
          page: 1,
          limit: 50,
          search: driverSearch.trim() || undefined,
        });
        if (!active) return;
        const payload = res?.data || {};
        if (!payload.success) throw new Error(payload.message || 'Could not load drivers');
        setDriverOptions(Array.isArray(payload.data) ? payload.data : []);
      } catch (err) {
        if (!active) return;
        setDriverOptions([]);
        setDriversError(getErrorMessage(err, 'Could not load drivers for linking'));
      } finally {
        if (active) setDriversLoading(false);
      }
    }, 250);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [isOpen, isEdit, isDriverOwnerForm, driverMode, driverSearch]);

  useEffect(() => {
    if (!isOpen || fullPage) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape' && !submitting) onClose?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, fullPage, submitting, onClose]);

  if (!isOpen) return null;

  const validate = () => {
    const errs = {};
    if (!form.owner_name?.trim()) errs.owner_name = 'Please enter the owner name.';
    const raw = form.mobile.replace(/\D/g, '');
    if (!raw) errs.mobile = 'Phone number is required.';
    else if (!/^[6-9]\d{9}$/.test(raw)) errs.mobile = 'Please enter a valid 10-digit phone number.';
    if (!form.city?.trim()) errs.city = 'Please select or enter a city.';
    if (form.alternate_mobile && form.alternate_mobile.replace(/\D/g, '') === raw) {
      errs.alternate_mobile = 'Alternate phone must differ from the primary phone number.';
    }
    if (!isEdit && isDriverOwnerForm) {
      if (driverMode === 'existing') {
        if (!form.driver_id) errs.driver_id = 'Select an existing driver to link.';
      } else {
        if (!form.driver_name?.trim()) errs.driver_name = 'Driver name is required.';
        if (!form.license_number?.trim()) errs.license_number = 'Driving licence number is required.';
        if (form.license_expiry && !/^\d{4}-\d{2}-\d{2}$/.test(form.license_expiry)) {
          errs.license_expiry = 'Use a valid date (YYYY-MM-DD).';
        }
      }
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm(prev => ({
      ...prev,
      [name]: name === 'mobile' || name === 'alternate_mobile' ? formatPhone(value) : value,
    }));
    if (errors[name]) setErrors(prev => ({ ...prev, [name]: null }));
  };

  const handleKeyDown = (e) => {
    if (e.key !== 'Enter') return;
    if (e.target.tagName === 'TEXTAREA') return;
    e.preventDefault();
    const map = { owner_name: phoneRef, mobile: cityRef };
    const next = map[e.target.name];
    if (next?.current) next.current.focus();
  };

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) {
      const firstErr = ['owner_name', 'mobile', 'city', 'driver_id', 'driver_name', 'license_number', 'license_expiry'].find(f => errors[f]);
      if (firstErr === 'owner_name') ownerNameRef.current?.focus();
      else if (firstErr === 'mobile') phoneRef.current?.focus();
      else if (firstErr === 'city') cityRef.current?.focus();
      return;
    }
    setSubmitting(true);
    setServerError(null);
    setServerRequestId(null);
    try {
      const payload = {
        owner_name: form.owner_name.trim(),
        mobile: form.mobile.replace(/\D/g, ''),
        city: form.city.trim(),
        company_name: form.company_name?.trim() || null,
        email: form.email?.trim() || null,
        state: form.state || 'Bihar',
        alternate_mobile: form.alternate_mobile?.trim() || null,
        address: form.address?.trim() || null,
        notes: form.notes?.trim() || null,
        gst_number: form.gst_number?.trim() || null,
        pan_number: form.pan_number?.trim() || null,
        bank_name: form.bank_name?.trim() || null,
        bank_account: form.bank_account?.trim() || null,
        bank_ifsc: form.bank_ifsc?.trim() || null,
        upi_id: form.upi_id?.trim() || null,
      };

      if (!isEdit) {
        payload.owner_type = form.owner_type;
        if (isDriverOwnerForm) {
          if (driverMode === 'existing') {
            payload.driver_id = Number(form.driver_id);
          } else {
            payload.driver_name = form.driver_name.trim();
            payload.license_number = form.license_number.trim();
            if (form.license_expiry) payload.license_expiry = form.license_expiry;
            if (form.license_class?.trim()) payload.license_class = form.license_class.trim();
          }
        }
      }

      const res = isEdit
        ? await adminAPI.updateVehicleOwner(owner.owner_id, payload)
        : await adminAPI.createVehicleOwner(payload);

      if (res.data?.success) {
        showToast(isEdit ? '✓ Vendor Owner updated successfully.' : '✓ Vendor Owner registered successfully.');
        setForm(INITIAL_FORM);
        onSuccess?.(res.data.data);
        setTimeout(() => onClose(), 400);
      } else {
        setServerError(res.data?.message || 'Something went wrong. Please try again.');
        setServerRequestId(res.data?.requestId || null);
      }
    } catch (err) {
      const data = err?.response?.data;
      const rawDetails = data?.blockers || data?.details || data?.error?.details;
      const extra = Array.isArray(rawDetails) && rawDetails.length
        ? ` ${rawDetails.map((d) => (typeof d === 'string' ? d : (d?.message || d?.label || d?.code))).filter(Boolean).join(' ')}`
        : '';
      setServerError(`${data?.message || data?.error?.message || err.message || 'Something went wrong. Please try again.'}${extra}`);
      setServerRequestId(data?.requestId || err?.response?.headers?.['x-request-id'] || null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    setForm(INITIAL_FORM);
    setErrors({});
    setServerError(null);
    setServerRequestId(null);
    setShowExtra(false);
    setSubmitting(false);
    onClose();
  };

  const inputCls = (f) =>
    `w-full px-4 py-3.5 rounded-xl border text-[15px] leading-relaxed transition duration-150 ${
      errors[f]
        ? 'border-red-400 bg-red-50 dark:bg-red-900/10 dark:border-red-500/50'
        : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-gray-300 dark:hover:border-gray-600'
    } focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 dark:text-white placeholder-gray-400 dark:placeholder-gray-500`;

  const labelCls = 'block text-sm font-semibold text-gray-800 dark:text-gray-200 mb-1.5';

  return (
    <>
      {/* Toast notification */}
      {toast && (
        <div className="fixed top-6 right-6 z-[100] animate-slide-down max-w-[92vw]">
          <div className={`px-5 py-3.5 rounded-2xl shadow-2xl border text-sm font-semibold flex items-center gap-3 ${
            toast.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-900/50 border-emerald-200 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-900/50 border-red-200 dark:border-red-700 text-red-700 dark:text-red-300'
          }`}>
            <span className="flex items-center gap-2">
              <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                {toast.type === 'success' ? (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0114 0z" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0114 0z" />
                )}
              </svg>
              {toast.message}
            </span>
            <button onClick={() => setToast(null)} className="ml-3 opacity-50 hover:opacity-100 transition">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
      )}

      <div className={fullPage
        ? 'min-h-screen bg-surface px-4 sm:px-6 py-6'
        : 'fixed inset-0 z-50 flex items-center justify-center p-4'
      }>
        {!fullPage && (
          <div className="fixed inset-0 bg-black/50" onClick={handleClose} />
        )}

        {fullPage && (
          <div className="max-w-3xl mx-auto mb-4">
            <button
              type="button"
              onClick={handleClose}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border bg-card text-sm font-medium text-muted hover:text-text transition"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
              Back to Owner
            </button>
          </div>
        )}

        {/* Modal */}
        <div
          role={fullPage ? undefined : 'dialog'}
          aria-modal={fullPage ? undefined : 'true'}
          aria-labelledby={fullPage ? undefined : 'vehicle-owner-modal-title'}
          className={fullPage
            ? 'relative bg-white dark:bg-gray-900 rounded-[16px] border border-gray-200 dark:border-gray-700 shadow-xl w-full max-w-3xl mx-auto overflow-y-auto'
            : 'relative bg-white dark:bg-gray-900 rounded-[16px] border border-gray-200 dark:border-gray-700 shadow-2xl w-full max-w-[580px] max-h-[92vh] overflow-y-auto animate-scale-in'
          }
        >
          {/* Sticky Header */}
          <div className="sticky top-0 z-10 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700 px-5 sm:px-7 py-5 flex items-center justify-between rounded-t-[16px]">
            <div className="min-w-0">
              <h2 id="vehicle-owner-modal-title" className="text-xl font-bold tracking-tight text-gray-900 dark:text-white">
                {isEdit ? 'Edit Vendor Owner' : 'Register Vendor Owner'}
              </h2>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                {isEdit ? 'Update vendor owner details below.' : 'Only 3 required fields. Fill optional details later.'}
              </p>
            </div>
            <button
              onClick={handleClose}
              type="button"
              aria-label="Close dialog"
              className="h-10 w-10 rounded-xl border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center justify-center transition shrink-0"
            >
              <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="px-5 sm:px-7 py-6 space-y-6">

            {/* Server Error */}
            {serverError && (
              <div className="rounded-2xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 px-5 py-4" role="alert">
                <div className="flex items-start gap-3 text-red-600 dark:text-red-400 text-sm font-medium">
                  <svg className="w-5 h-5 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0114 0z" />
                  </svg>
                  <span>{serverError}</span>
                </div>
                {serverRequestId && (
                  <p className="mt-1.5 pl-8 text-[11px] font-mono text-red-500/90">Request ID: {serverRequestId}</p>
                )}
              </div>
            )}

            {/* === REQUIRED FIELDS === */}
            <div>
              <div className="flex items-center gap-2 mb-4">
                <div className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-widest">Required Information</span>
              </div>

              <div className="space-y-4">
                <div>
                  <label className={labelCls}>Owner Name <span className="text-red-400">*</span></label>
                  <input
                    ref={ownerNameRef}
                    type="text"
                    name="owner_name"
                    value={form.owner_name}
                    onChange={handleChange}
                    onKeyDown={handleKeyDown}
                    placeholder="e.g. ABC Transport"
                    className={inputCls('owner_name')}
                    autoComplete="off"
                  />
                  {errors.owner_name && <p className="mt-1.5 text-sm text-red-500 flex items-center gap-1.5">{errors.owner_name}</p>}
                </div>

                <div>
                  <label className={labelCls}>Phone Number <span className="text-red-400">*</span></label>
                  <input
                    ref={phoneRef}
                    type="tel"
                    name="mobile"
                    value={form.mobile}
                    onChange={handleChange}
                    onKeyDown={handleKeyDown}
                    placeholder="XXXX-XXX-XXX"
                    maxLength={12}
                    className={`${inputCls('mobile')} font-mono tracking-widest`}
                  />
                  {errors.mobile && <p className="mt-1.5 text-sm text-red-500 flex items-center gap-1.5">{errors.mobile}</p>}
                  {!isEdit && isDriverOwnerForm && driverMode === 'new' && (
                    <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
                      This number is also used as the new driver profile&apos;s mobile.
                    </p>
                  )}
                </div>

                <div>
                  <label className={labelCls}>City <span className="text-red-400">*</span></label>
                  <CityAutocomplete value={form.city} onChange={handleChange} onEnter={() => {}} inputClass={inputCls('city')} />
                  {errors.city && <p className="mt-1.5 text-sm text-red-500 flex items-center gap-1.5">{errors.city}</p>}
                </div>

                <div>
                  <label className={labelCls}>Vendor Owner Type</label>
                  <select
                    name="owner_type"
                    value={form.owner_type}
                    onChange={handleChange}
                    disabled={isEdit}
                    className={`${inputCls('owner_type')} disabled:opacity-70 disabled:cursor-not-allowed`}
                  >
                    {OWNER_TYPE_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                  {isEdit && (
                    <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
                      Owner type is fixed at registration. Driver-Owner links are managed on the driver record.
                    </p>
                  )}
                </div>

                {/* Driver-Owner link (create only) */}
                {!isEdit && isDriverOwnerForm && (
                  <div className="rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-500/5 p-4 space-y-4">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <div className="h-2 w-2 rounded-full bg-amber-500" />
                        <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-widest">Driver-Owner Link</span>
                      </div>
                      <p className="text-xs text-gray-600 dark:text-gray-400">
                        A Driver-Owner is a self-driver vendor. Link an existing driver (FK) or create the driver profile together with the owner.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => { setDriverMode('new'); setErrors(prev => ({ ...prev, driver_id: null, license_number: null })); }}
                        className={`px-3 py-2.5 rounded-xl border text-xs font-semibold transition ${
                          driverMode === 'new'
                            ? 'border-amber-500 bg-white dark:bg-gray-800 text-amber-700 dark:text-amber-400 shadow-sm'
                            : 'border-gray-200 dark:border-gray-700 bg-white/60 dark:bg-gray-800/40 text-gray-600 dark:text-gray-400 hover:bg-white'
                        }`}
                      >
                        Create new driver
                      </button>
                      <button
                        type="button"
                        onClick={() => { setDriverMode('existing'); setErrors(prev => ({ ...prev, driver_name: null, license_number: null })); }}
                        className={`px-3 py-2.5 rounded-xl border text-xs font-semibold transition ${
                          driverMode === 'existing'
                            ? 'border-amber-500 bg-white dark:bg-gray-800 text-amber-700 dark:text-amber-400 shadow-sm'
                            : 'border-gray-200 dark:border-gray-700 bg-white/60 dark:bg-gray-800/40 text-gray-600 dark:text-gray-400 hover:bg-white'
                        }`}
                      >
                        Use existing driver
                      </button>
                    </div>

                    {driverMode === 'new' ? (
                      <div className="space-y-4">
                        <div>
                          <label className={labelCls}>Driver Name <span className="text-red-400">*</span></label>
                          <input
                            type="text"
                            name="driver_name"
                            value={form.driver_name}
                            onChange={handleChange}
                            placeholder="Full name as on driving licence"
                            className={inputCls('driver_name')}
                            autoComplete="off"
                          />
                          {errors.driver_name && <p className="mt-1.5 text-sm text-red-500">{errors.driver_name}</p>}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className={labelCls}>Driving Licence No. <span className="text-red-400">*</span></label>
                            <input
                              type="text"
                              name="license_number"
                              value={form.license_number}
                              onChange={handleChange}
                              placeholder="e.g. BR0120180001234"
                              className={`${inputCls('license_number')} uppercase`}
                              autoComplete="off"
                            />
                            {errors.license_number && <p className="mt-1.5 text-sm text-red-500">{errors.license_number}</p>}
                          </div>
                          <div>
                            <label className={labelCls}>Licence Class</label>
                            <input
                              type="text"
                              name="license_class"
                              value={form.license_class}
                              onChange={handleChange}
                              placeholder="e.g. HGV"
                              className={inputCls('license_class')}
                              autoComplete="off"
                            />
                          </div>
                        </div>
                        <div>
                          <label className={labelCls}>Licence Expiry</label>
                          <input
                            type="date"
                            name="license_expiry"
                            value={form.license_expiry}
                            onChange={handleChange}
                            className={inputCls('license_expiry')}
                          />
                          {errors.license_expiry && <p className="mt-1.5 text-sm text-red-500">{errors.license_expiry}</p>}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div>
                          <label className={labelCls}>Find Driver</label>
                          <input
                            type="text"
                            value={driverSearch}
                            onChange={(e) => setDriverSearch(e.target.value)}
                            placeholder="Search by name, code or mobile"
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                            autoComplete="off"
                          />
                        </div>
                        <div>
                          <label className={labelCls}>Existing Driver <span className="text-red-400">*</span></label>
                          <select
                            name="driver_id"
                            value={form.driver_id}
                            onChange={handleChange}
                            disabled={driversLoading}
                            className={inputCls('driver_id')}
                          >
                            <option value="">
                              {driversLoading ? 'Loading drivers…' : 'Select a driver to link'}
                            </option>
                            {driverOptions.map((d) => {
                              const linked = d.transport_owner_id != null;
                              return (
                                <option key={d.driver_id} value={d.driver_id} disabled={linked}>
                                  {d.driver_name || 'Unnamed driver'} · {d.driver_code || `#${d.driver_id}`} · {d.mobile || 'No mobile'}{linked ? ' (already linked)' : ''}
                                </option>
                              );
                            })}
                          </select>
                          {errors.driver_id && <p className="mt-1.5 text-sm text-red-500">{errors.driver_id}</p>}
                          {driversError && (
                            <p className="mt-1.5 text-xs text-red-500">
                              {driversError} — you can switch to “Create new driver” instead.
                            </p>
                          )}
                          {!driversLoading && !driversError && driverOptions.length === 0 && (
                            <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
                              No drivers found. Switch to “Create new driver” to register one with this owner.
                            </p>
                          )}
                          {!driversLoading && !driversError && driverOptions.length > 0 && (
                            <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
                              Drivers already linked to another owner cannot be selected here.
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* === Divider === */}
            <div className="border-t border-gray-100 dark:border-gray-800" />

            {/* === ADDITIONAL DETAILS TOGGLE === */}
            <button
              type="button"
              onClick={() => setShowExtra(!showExtra)}
              className="w-full flex items-center justify-between px-5 py-3.5 rounded-2xl border border-dashed border-gray-300 dark:border-gray-600 bg-gray-50/50 dark:bg-gray-800/30 text-sm font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800/50 transition group"
            >
              <span className="flex items-center gap-3">
                <svg className={`w-5 h-5 text-gray-400 transition-transform duration-200 ${showExtra ? 'rotate-45' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                </svg>
                <span>Additional Details</span>
                <span className="text-xs text-gray-400 font-normal">(optional)</span>
              </span>
              <svg className={`w-4 h-4 transition-transform duration-200 ${showExtra ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            {/* === ADDITIONAL DETAILS CONTENT === */}
            {showExtra && (
              <div className="space-y-5 p-5 rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/20">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-600 dark:text-gray-400 mb-1">Company Name</label>
                    <input type="text" name="company_name" value={form.company_name} onChange={handleChange} placeholder="Firm or company" className={inputCls('company_name')} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-600 dark:text-gray-400 mb-1">Email</label>
                    <input type="email" name="email" value={form.email} onChange={handleChange} placeholder="email@example.com" className={inputCls('email')} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-600 dark:text-gray-400 mb-1">Alternate Phone</label>
                    <input type="tel" name="alternate_mobile" value={form.alternate_mobile} onChange={handleChange} placeholder="Alternate number" maxLength={12} className={inputCls('alternate_mobile')} />
                    {errors.alternate_mobile && <p className="mt-1.5 text-xs text-red-500">{errors.alternate_mobile}</p>}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-600 dark:text-gray-400 mb-1">State</label>
                    <input type="text" name="state" value={form.state} onChange={handleChange} className={inputCls('state')} />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-600 dark:text-gray-400 mb-1">Address</label>
                  <textarea name="address" value={form.address} onChange={handleChange} placeholder="Full address" rows={2} className={inputCls('address')} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-600 dark:text-gray-400 mb-1">Notes</label>
                  <textarea name="notes" value={form.notes} onChange={handleChange} placeholder="Internal notes about this vendor owner" rows={2} className={inputCls('notes')} />
                </div>

                <div className="border-t border-gray-200 dark:border-gray-700 pt-4">
                  <div className="flex items-center gap-2 mb-4">
                    <div className="h-2 w-2 rounded-full bg-purple-400" />
                    <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-widest">Tax & Bank Details</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-600 dark:text-gray-400 mb-1">GST Number</label>
                      <input type="text" name="gst_number" value={form.gst_number} onChange={handleChange} placeholder="GSTIN" className={inputCls('gst_number')} />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-600 dark:text-gray-400 mb-1">PAN Number</label>
                      <input type="text" name="pan_number" value={form.pan_number} onChange={handleChange} placeholder="PAN" className={inputCls('pan_number')} />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-600 dark:text-gray-400 mb-1">Bank Name</label>
                      <input type="text" name="bank_name" value={form.bank_name} onChange={handleChange} placeholder="Bank name" className={inputCls('bank_name')} />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-600 dark:text-gray-400 mb-1">Account Number</label>
                      <input type="text" name="bank_account" value={form.bank_account} onChange={handleChange} placeholder="A/c number" className={inputCls('bank_account')} />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-600 dark:text-gray-400 mb-1">IFSC Code</label>
                      <input type="text" name="bank_ifsc" value={form.bank_ifsc} onChange={handleChange} placeholder="IFSC" className={inputCls('bank_ifsc')} />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-600 dark:text-gray-400 mb-1">UPI ID</label>
                      <input type="text" name="upi_id" value={form.upi_id} onChange={handleChange} placeholder="UPI ID" className={inputCls('upi_id')} />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* === ACTION BUTTONS === */}
            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-3 pt-4 border-t border-gray-100 dark:border-gray-800">
              <button
                type="button"
                onClick={handleClose}
                className="px-6 py-3.5 rounded-xl border border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-8 py-3.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-white text-[15px] font-bold hover:from-amber-600 hover:to-amber-700 transition disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2.5 shadow-lg shadow-amber-500/20 min-w-[160px] justify-center"
              >
                {submitting ? (
                  <>
                    <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    {isEdit ? 'Updating...' : 'Saving...'}
                  </>
                ) : (
                  <>
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0114 0z" />
                    </svg>
                    {isEdit ? 'Update Vendor Owner' : 'Register Vendor Owner'}
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
