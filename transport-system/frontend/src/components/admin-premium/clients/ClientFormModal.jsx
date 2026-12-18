import React, { useEffect, useMemo, useState } from 'react';
import { Building2, UserPlus } from 'lucide-react';
import { clientAPI } from '../../../services/api';
import { AdminModal, Button, FormField } from '../ui/AdminUI';

const PAYMENT_TERMS = [
  { value: 'TO_PAY_POD', label: 'To-Pay on POD' },
  { value: 'ADVANCE', label: 'Advance' },
  { value: 'NET_7', label: 'Net 7 days' },
  { value: 'NET_15', label: 'Net 15 days' },
  { value: 'NET_30', label: 'Net 30 days' },
];

const SOURCES = [
  { value: 'OFFLINE_MANUAL', label: 'Offline / direct' },
  { value: 'ONLINE_PORTAL', label: 'Online portal' },
  { value: 'ENQUIRY', label: 'Enquiry' },
  { value: 'OMNICHANNEL', label: 'Omnichannel' },
];

const PAYMENT_TERM_ALIASES = {
  Advance: 'ADVANCE',
  'To-Pay on POD': 'TO_PAY_POD',
  '7 Days': 'NET_7',
  '15 Days': 'NET_15',
  '30 Days': 'NET_30',
};

const SOURCE_ALIASES = {
  MANUAL: 'OFFLINE_MANUAL',
  ONLINE: 'ONLINE_PORTAL',
  HYBRID: 'OMNICHANNEL',
};

function canonicalTerm(value) {
  if (!value) return 'TO_PAY_POD';
  return PAYMENT_TERM_ALIASES[value] || value;
}

function canonicalSource(value) {
  if (!value) return 'OFFLINE_MANUAL';
  return SOURCE_ALIASES[value] || value;
}

function initialForm(initialData = {}) {
  const data = initialData || {};
  return {
    company_name: data.company_name || data.name || '',
    contact_person: data.contact_person || data.contactPerson || '',
    phone: data.phone || data.mobile || '',
    email: data.email || '',
    city: data.city || '',
    state: data.state || 'Bihar',
    gst_number: data.gst_number || data.gstin || '',
    pan_number: data.pan_number || data.pan || '',
    billing_address: data.billing_address || data.billingAddress || '',
    credit_limit: data.credit_limit ?? data.creditLimit ?? 0,
    payment_terms: canonicalTerm(data.payment_terms || data.paymentTerms),
    source: canonicalSource(data.source),
    status: data.status || 'active',
    notes: data.notes || '',
  };
}

/**
 * Create / edit a client account.
 *
 * Props:
 *   isOpen       – boolean
 *   onClose      – () => void
 *   onSuccess    – (client) => void
 *   initialData  – directory row or profile object (create when omitted)
 *   isEditing    – force edit mode (auto-detected from `client_id` otherwise)
 */
export default function ClientFormModal({
  isOpen,
  onClose,
  onSuccess,
  initialData = {},
  isEditing,
}) {
  const clientId = initialData?.client_id ?? initialData?.id ?? initialData?.clientId ?? null;
  const editing = isEditing ?? Boolean(clientId);
  const [formData, setFormData] = useState(() => initialForm(initialData));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    if (!isOpen) return;
    setFormData(initialForm(initialData));
    setError(null);
    setFieldErrors({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, clientId]);

  const title = useMemo(() => (editing ? 'Edit Client' : 'Add Client'), [editing]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setFieldErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev));
  };

  const validate = () => {
    const errors = {};
    if (!formData.company_name.trim()) errors.company_name = 'Client name is required';
    const digits = String(formData.phone || '').replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(digits)) {
      errors.phone = 'Enter a valid 10-digit Indian mobile starting with 6-9';
    }
    const gstin = String(formData.gst_number || '').trim().toUpperCase();
    if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
      errors.gst_number = 'GSTIN must be 15 characters (e.g. 10ABCDE1234F1Z5)';
    }
    const pan = String(formData.pan_number || '').trim().toUpperCase();
    if (pan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
      errors.pan_number = 'PAN must be 10 characters (e.g. ABCDE1234F)';
    }
    if (formData.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(formData.email).trim())) {
      errors.email = 'Enter a valid email address';
    }
    const limit = Number(formData.credit_limit);
    if (formData.credit_limit !== '' && (!Number.isFinite(limit) || limit < 0)) {
      errors.credit_limit = 'Credit limit must be zero or a positive number';
    }
    return errors;
  };

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    const errors = validate();
    if (Object.keys(errors).length) {
      setFieldErrors(errors);
      setError('Please correct the highlighted fields.');
      return;
    }

    const phone = String(formData.phone || '').replace(/\D/g, '').slice(-10);
    const payload = {
      company_name: formData.company_name.trim(),
      contact_person: String(formData.contact_person || '').trim(),
      phone,
      email: String(formData.email || '').trim(),
      city: String(formData.city || '').trim(),
      state: String(formData.state || '').trim(),
      gst_number: String(formData.gst_number || '').trim().toUpperCase(),
      pan_number: String(formData.pan_number || '').trim().toUpperCase(),
      billing_address: String(formData.billing_address || '').trim(),
      credit_limit: Number(formData.credit_limit) || 0,
      payment_terms: formData.payment_terms,
      source: formData.source,
      status: formData.status,
      notes: String(formData.notes || '').trim(),
    };

    setSaving(true);
    setError(null);
    try {
      const response = editing && clientId
        ? await clientAPI.update(clientId, payload)
        : await clientAPI.create(payload);
      if (response.data?.success) {
        onSuccess?.(response.data.data);
        onClose?.();
      } else {
        throw new Error(response.data?.message || 'Failed to save client');
      }
    } catch (err) {
      const data = err?.response?.data;
      const firstValidation = Array.isArray(data?.errors) ? data.errors[0]?.msg : null;
      setError(data?.message || firstValidation || err.message || 'Failed to save client');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminModal
      open={isOpen}
      onClose={onClose}
      title={title}
      description={
        editing
          ? 'Update identity, credit terms and billing details used across every order.'
          : 'Create a commercial account for portal bookings, offline orders and enquiries.'
      }
      icon={editing ? Building2 : UserPlus}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="accent"
            type="submit"
            form="client-form"
            loading={saving}
            disabled={saving || !formData.company_name || !formData.phone}
          >
            {editing ? 'Save Changes' : 'Create Client'}
          </Button>
        </>
      }
    >
      <form id="client-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? (
          <div className="bt-badge bt-badge-danger w-full justify-start whitespace-normal" role="alert">
            {error}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="Client / company name" required htmlFor="client-company-name" error={fieldErrors.company_name}>
            <input
              id="client-company-name"
              type="text"
              name="company_name"
              value={formData.company_name}
              onChange={handleChange}
              className="bt-input"
              placeholder="e.g. Chandigarh University"
              autoFocus
            />
          </FormField>
          <FormField label="Contact person" htmlFor="client-contact-person">
            <input
              id="client-contact-person"
              type="text"
              name="contact_person"
              value={formData.contact_person}
              onChange={handleChange}
              className="bt-input"
              placeholder="e.g. Rahul raj"
            />
          </FormField>
          <FormField label="Mobile" required htmlFor="client-phone" error={fieldErrors.phone} hint="10-digit Indian mobile (6-9) — links bookings and enquiries automatically.">
            <input
              id="client-phone"
              type="tel"
              name="phone"
              value={formData.phone}
              onChange={handleChange}
              className="bt-input"
              placeholder="9709907415"
              maxLength={14}
            />
          </FormField>
          <FormField label="Email" htmlFor="client-email" error={fieldErrors.email}>
            <input
              id="client-email"
              type="email"
              name="email"
              value={formData.email}
              onChange={handleChange}
              className="bt-input"
              placeholder="accounts@company.com"
            />
          </FormField>
          <FormField label="City" htmlFor="client-city">
            <input
              id="client-city"
              type="text"
              name="city"
              value={formData.city}
              onChange={handleChange}
              className="bt-input"
              placeholder="Begusarai"
            />
          </FormField>
          <FormField label="State" htmlFor="client-state">
            <input
              id="client-state"
              type="text"
              name="state"
              value={formData.state}
              onChange={handleChange}
              className="bt-input"
              placeholder="Bihar"
            />
          </FormField>
          <FormField label="GSTIN" htmlFor="client-gstin" error={fieldErrors.gst_number}>
            <input
              id="client-gstin"
              type="text"
              name="gst_number"
              value={formData.gst_number}
              onChange={handleChange}
              className="bt-input font-mono uppercase"
              placeholder="10ABCDE1234F1Z5"
              maxLength={15}
            />
          </FormField>
          <FormField label="PAN" htmlFor="client-pan" error={fieldErrors.pan_number}>
            <input
              id="client-pan"
              type="text"
              name="pan_number"
              value={formData.pan_number}
              onChange={handleChange}
              className="bt-input font-mono uppercase"
              placeholder="ABCDE1234F"
              maxLength={10}
            />
          </FormField>
        </div>

        <div className="rounded-2xl border border-bt-border bg-bt-surface-soft p-4">
          <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-bt-ink-3">Commercial terms</p>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField label="Source" htmlFor="client-source">
              <select
                id="client-source"
                name="source"
                value={formData.source}
                onChange={handleChange}
                className="bt-select"
              >
                {SOURCES.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Payment terms" htmlFor="client-payment-terms">
              <select
                id="client-payment-terms"
                name="payment_terms"
                value={formData.payment_terms}
                onChange={handleChange}
                className="bt-select"
              >
                {PAYMENT_TERMS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Credit limit (₹)" htmlFor="client-credit-limit" error={fieldErrors.credit_limit}>
              <input
                id="client-credit-limit"
                type="number"
                name="credit_limit"
                min="0"
                step="1"
                value={formData.credit_limit}
                onChange={handleChange}
                className="bt-input tabular-nums"
              />
            </FormField>
          </div>
        </div>

        <FormField label="Billing address" htmlFor="client-billing-address">
          <textarea
            id="client-billing-address"
            name="billing_address"
            value={formData.billing_address}
            onChange={handleChange}
            rows={2}
            className="bt-textarea"
            placeholder="Registered billing address for invoices"
          />
        </FormField>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="Account status" htmlFor="client-status">
            <select
              id="client-status"
              name="status"
              value={formData.status}
              onChange={handleChange}
              className="bt-select"
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="suspended">Suspended</option>
            </select>
          </FormField>
          <FormField label="Internal notes" htmlFor="client-notes">
            <textarea
              id="client-notes"
              name="notes"
              value={formData.notes}
              onChange={handleChange}
              rows={2}
              className="bt-textarea"
              placeholder="Credit instructions, escalation contact, etc."
            />
          </FormField>
        </div>
      </form>
    </AdminModal>
  );
}
