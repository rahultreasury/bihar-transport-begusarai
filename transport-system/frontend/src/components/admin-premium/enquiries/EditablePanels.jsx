/**
 * EditablePanels.jsx
 * ---------------------------------------------------------------------------
 * Inline editing components for the admin ENQUIRY workspace.
 * Each panel supports read-only display and inline edit mode.
 */

import React, { useState, useCallback, useEffect } from 'react';
import {
  Boxes,
  CalendarClock,
  Clock,
  IdCard,
  Mail,
  Phone,
  Scale,
  Truck,
  UserRound,
  MapPin,
  Navigation,
  User,
  Shield,
  Car,
  UserCheck,
  IndianRupee,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import {
  Panel,
  InfoRow,
  FactGrid,
  Field,
  inputClass,
  PrimaryButton,
  GhostButton,
  Notice,
} from './EnquiryUI';
import { customerName, fmtDate, weightLabel, inr } from './enquiryStatus';
import { adminAPI } from '../../../services/api';
import { useEditMode } from './EnquiryUI';

// ─────────────────────────────────────────────────────────────────────────────
// Helper: Format date for input[type="date"]
function formatDateForInput(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  return d.toISOString().split('T')[0];
}

// ─────────────────────────────────────────────────────────────────────────────
// EDITABLE CUSTOMER PANEL
export function EditableCustomerPanel({ booking, onUpdate, sectionId = 'customer' }) {
  const { isEditing, isSaving, startEdit, cancelEdit, setSaving, clearSaving } = useEditMode();
  const [formData, setFormData] = useState({
    customer_first_name: booking.customer_first_name || '',
    customer_last_name: booking.customer_last_name || '',
    customer_phone: booking.customer_phone || '',
    customer_email: booking.customer_email || '',
    customer_address: booking.customer_address || '',
    customer_city: booking.customer_city || '',
    customer_state: booking.customer_state || 'Bihar',
    customer_pincode: booking.customer_pincode || '',
    customer_gstin: booking.customer_gstin || '',
    customer_type: booking.user_id ? 'registered' : 'guest',
    company_name: booking.company_name || '',
    contact_person: booking.contact_person || '',
  });
  const [errors, setErrors] = useState({});
  const [originalData, setOriginalData] = useState(null);

  const isSectionEditing = isEditing(sectionId);
  const isSectionSaving = isSaving(sectionId);

  // Initialize form data when entering edit mode
  useEffect(() => {
    if (isSectionEditing && !originalData) {
      setOriginalData({ ...formData });
    }
    if (!isSectionEditing) {
      setOriginalData(null);
      setErrors({});
    }
  }, [isSectionEditing, formData, originalData]);

  const handleChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: null }));
    }
  };

  const validate = () => {
    const newErrors = {};
    if (!formData.customer_first_name?.trim()) newErrors.customer_first_name = 'First name is required';
    if (!formData.customer_phone?.trim()) newErrors.customer_phone = 'Mobile number is required';
    else if (!/^[6-9]\d{9}$/.test(formData.customer_phone.replace(/\D/g, ''))) {
      newErrors.customer_phone = 'Enter a valid 10-digit Indian mobile number';
    }
    if (formData.customer_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.customer_email)) {
      newErrors.customer_email = 'Enter a valid email address';
    }
    if (formData.customer_pincode && !/^\d{6}$/.test(formData.customer_pincode)) {
      newErrors.customer_pincode = 'Enter a valid 6-digit PIN code';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(sectionId);
    try {
      await onUpdate(booking.booking_id, formData);
      cancelEdit();
    } catch (err) {
      console.error('Failed to update customer:', err);
      setErrors({ submit: err.message || 'Failed to save changes' });
    } finally {
      clearSaving();
    }
  };

  const handleCancel = () => {
    if (originalData) setFormData(originalData);
    setErrors({});
    cancelEdit();
  };

  const displayName = customerName(booking) || '—';

  return (
    <Panel
      title="Customer"
      icon={UserRound}
      sectionId={sectionId}
      editAction={isSectionEditing ? { onSave: handleSave, isSaving: isSectionSaving } : { onSave: handleSave, isSaving: false }}
    >
      {isSectionEditing ? (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="First Name" required htmlFor="customer_first_name">
              <input
                id="customer_first_name"
                type="text"
                value={formData.customer_first_name}
                onChange={e => handleChange('customer_first_name', e.target.value)}
                className={`${inputClass} ${errors.customer_first_name ? 'border-rose-500' : ''}`}
                placeholder="First name"
                disabled={isSectionSaving}
              />
              {errors.customer_first_name && <p className="mt-1 text-[11px] text-rose-600">{errors.customer_first_name}</p>}
            </Field>
            <Field label="Last Name" htmlFor="customer_last_name">
              <input
                id="customer_last_name"
                type="text"
                value={formData.customer_last_name}
                onChange={e => handleChange('customer_last_name', e.target.value)}
                className={inputClass}
                placeholder="Last name"
                disabled={isSectionSaving}
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Mobile" required htmlFor="customer_phone">
              <input
                id="customer_phone"
                type="tel"
                value={formData.customer_phone}
                onChange={e => handleChange('customer_phone', e.target.value)}
                className={`${inputClass} ${errors.customer_phone ? 'border-rose-500' : ''}`}
                placeholder="10-digit mobile number"
                disabled={isSectionSaving}
              />
              {errors.customer_phone && <p className="mt-1 text-[11px] text-rose-600">{errors.customer_phone}</p>}
            </Field>
            <Field label="Email" htmlFor="customer_email">
              <input
                id="customer_email"
                type="email"
                value={formData.customer_email}
                onChange={e => handleChange('customer_email', e.target.value)}
                className={`${inputClass} ${errors.customer_email ? 'border-rose-500' : ''}`}
                placeholder="email@example.com"
                disabled={isSectionSaving}
              />
              {errors.customer_email && <p className="mt-1 text-[11px] text-rose-600">{errors.customer_email}</p>}
            </Field>
          </div>

          <Field label="Customer Type" htmlFor="customer_type">
            <select
              id="customer_type"
              value={formData.customer_type}
              onChange={e => handleChange('customer_type', e.target.value)}
              className={inputClass}
              disabled={isSectionSaving}
            >
              <option value="guest">Guest Enquiry</option>
              <option value="registered">Registered Customer</option>
            </select>
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Company Name" htmlFor="company_name">
              <input
                id="company_name"
                type="text"
                value={formData.company_name}
                onChange={e => handleChange('company_name', e.target.value)}
                className={inputClass}
                placeholder="Company name (if applicable)"
                disabled={isSectionSaving}
              />
            </Field>
            <Field label="Contact Person" htmlFor="contact_person">
              <input
                id="contact_person"
                type="text"
                value={formData.contact_person}
                onChange={e => handleChange('contact_person', e.target.value)}
                className={inputClass}
                placeholder="Contact person name"
                disabled={isSectionSaving}
              />
            </Field>
          </div>

          <Field label="GSTIN" htmlFor="customer_gstin">
            <input
              id="customer_gstin"
              type="text"
              value={formData.customer_gstin}
              onChange={e => handleChange('customer_gstin', e.target.value)}
              className={inputClass}
              placeholder="GST Identification Number"
              disabled={isSectionSaving}
            />
          </Field>

          <Field label="Billing Address" htmlFor="customer_address">
            <textarea
              id="customer_address"
              value={formData.customer_address}
              onChange={e => handleChange('customer_address', e.target.value)}
              className={`${inputClass} min-h-[80px] resize-y`}
              placeholder="Full billing address"
              disabled={isSectionSaving}
            />
          </Field>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="City" htmlFor="customer_city">
              <input
                id="customer_city"
                type="text"
                value={formData.customer_city}
                onChange={e => handleChange('customer_city', e.target.value)}
                className={inputClass}
                disabled={isSectionSaving}
              />
            </Field>
            <Field label="State" htmlFor="customer_state">
              <input
                id="customer_state"
                type="text"
                value={formData.customer_state}
                onChange={e => handleChange('customer_state', e.target.value)}
                className={inputClass}
                disabled={isSectionSaving}
              />
            </Field>
            <Field label="PIN Code" htmlFor="customer_pincode">
              <input
                id="customer_pincode"
                type="text"
                value={formData.customer_pincode}
                onChange={e => handleChange('customer_pincode', e.target.value)}
                className={`${inputClass} ${errors.customer_pincode ? 'border-rose-500' : ''}`}
                maxLength={6}
                disabled={isSectionSaving}
              />
              {errors.customer_pincode && <p className="mt-1 text-[11px] text-rose-600">{errors.customer_pincode}</p>}
            </Field>
          </div>

          {errors.submit && (
            <Notice tone="error">{errors.submit}</Notice>
          )}
        </div>
      ) : (
        <div className="space-y-0">
          <div className="mb-3 flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#1e3a5f] text-[13px] font-bold text-white">
              {displayName.split(' ').filter(Boolean).map(n => n[0]).join('').toUpperCase().slice(0, 2) || '—'}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[14px] font-bold text-text">{displayName}</p>
              <p className="truncate text-[11.5px] text-muted">{booking.customer_phone || 'No mobile on record'}</p>
            </div>
          </div>
          <InfoRow label="Name" value={displayName} icon={UserRound} />
          <InfoRow
            label="Mobile"
            value={booking.customer_phone ? (
              <a href={`tel:${booking.customer_phone}`} className="text-amber-700 hover:underline">{booking.customer_phone}</a>
            ) : null}
            icon={Phone}
            mono
          />
          <InfoRow
            label="Email"
            value={booking.customer_email ? (
              <a href={`mailto:${booking.customer_email}`} className="text-amber-700 hover:underline">{booking.customer_email}</a>
            ) : null}
            icon={Mail}
          />
          <InfoRow label="Customer type" value={booking.user_id ? 'Registered customer account' : 'Guest enquiry'} icon={IdCard} />
          {booking.company_name && <InfoRow label="Company" value={booking.company_name} icon={Shield} />}
          {booking.contact_person && <InfoRow label="Contact Person" value={booking.contact_person} icon={User} />}
          {booking.customer_gstin && <InfoRow label="GSTIN" value={booking.customer_gstin} mono />}
          {booking.customer_address && <InfoRow label="Address" value={booking.customer_address} />}
          {booking.customer_city && <InfoRow label="City" value={booking.customer_city} icon={MapPin} />}
          {booking.customer_state && <InfoRow label="State" value={booking.customer_state} />}
          {booking.customer_pincode && <InfoRow label="PIN Code" value={booking.customer_pincode} mono />}
        </div>
      )}
    </Panel>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// EDITABLE TRANSPORT REQUEST PANEL
export function EditableTransportRequestPanel({ booking, onUpdate, sectionId = 'transport-request' }) {
  const { isEditing, isSaving, startEdit, cancelEdit, setSaving, clearSaving } = useEditMode();
  const [formData, setFormData] = useState({
    goods_description: booking.goods_description || '',
    goods_type: booking.goods_type || '',
    goods_weight_kg: booking.goods_weight_kg || '',
    goods_volume: booking.goods_volume || '',
    number_of_items: booking.number_of_items || 1,
    quantity_unit: booking.quantity_unit || '',
    weight_unit: booking.weight_unit || 'kg',
    fragile: booking.fragile || false,
    vehicle_type_required: booking.vehicle_type_required || '',
    estimated_distance_km: booking.estimated_distance_km || '',
    estimated_price: booking.estimated_price || '',
    pickup_date: formatDateForInput(booking.pickup_date),
    pickup_time: booking.pickup_time || '',
    special_instructions: booking.special_instructions || '',
  });
  const [errors, setErrors] = useState({});
  const [originalData, setOriginalData] = useState(null);

  const isSectionEditing = isEditing(sectionId);
  const isSectionSaving = isSaving(sectionId);

  useEffect(() => {
    if (isSectionEditing && !originalData) {
      setOriginalData({ ...formData });
    }
    if (!isSectionEditing) {
      setOriginalData(null);
      setErrors({});
    }
  }, [isSectionEditing, formData, originalData]);

  const handleChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors(prev => ({ ...prev, [field]: null }));
  };

  const validate = () => {
    const newErrors = {};
    if (!formData.goods_description?.trim()) newErrors.goods_description = 'Goods description is required';
    if (!formData.goods_type?.trim()) newErrors.goods_type = 'Goods type is required';
    if (!formData.vehicle_type_required?.trim()) newErrors.vehicle_type_required = 'Vehicle type is required';
    if (formData.goods_weight_kg && isNaN(Number(formData.goods_weight_kg))) newErrors.goods_weight_kg = 'Weight must be a number';
    if (formData.estimated_distance_km && isNaN(Number(formData.estimated_distance_km))) newErrors.estimated_distance_km = 'Distance must be a number';
    if (formData.estimated_price && isNaN(Number(formData.estimated_price))) newErrors.estimated_price = 'Price must be a number';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(sectionId);
    try {
      await onUpdate(booking.booking_id, formData);
      cancelEdit();
    } catch (err) {
      console.error('Failed to update transport request:', err);
      setErrors({ submit: err.message || 'Failed to save changes' });
    } finally {
      clearSaving();
    }
  };

  const handleCancel = () => {
    if (originalData) setFormData(originalData);
    setErrors({});
    cancelEdit();
  };

  return (
    <Panel
      title="Transport Request"
      icon={Boxes}
      subtitle="What the customer asked to move"
      sectionId={sectionId}
      editAction={isSectionEditing ? { onSave: handleSave, isSaving: isSectionSaving } : { onSave: handleSave, isSaving: false }}
    >
      {isSectionEditing ? (
        <div className="space-y-3">
          <Field label="Goods Description" required htmlFor="goods_description">
            <textarea
              id="goods_description"
              value={formData.goods_description}
              onChange={e => handleChange('goods_description', e.target.value)}
              className={`${inputClass} ${errors.goods_description ? 'border-rose-500' : ''} min-h-[70px] resize-y`}
              placeholder="Detailed description of goods"
              disabled={isSectionSaving}
            />
            {errors.goods_description && <p className="mt-1 text-[11px] text-rose-600">{errors.goods_description}</p>}
          </Field>

          <Field label="Goods Type / Category" required htmlFor="goods_type">
            <input
              id="goods_type"
              type="text"
              value={formData.goods_type}
              onChange={e => handleChange('goods_type', e.target.value)}
              className={`${inputClass} ${errors.goods_type ? 'border-rose-500' : ''}`}
              placeholder="e.g., Steel, Cement, Machinery, Agricultural"
              disabled={isSectionSaving}
            />
            {errors.goods_type && <p className="mt-1 text-[11px] text-rose-600">{errors.goods_type}</p>}
          </Field>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Quantity" htmlFor="number_of_items">
              <input
                id="number_of_items"
                type="number"
                min="1"
                value={formData.number_of_items}
                onChange={e => handleChange('number_of_items', e.target.value)}
                className={inputClass}
                disabled={isSectionSaving}
              />
            </Field>
            <Field label="Quantity Unit" htmlFor="quantity_unit">
              <input
                id="quantity_unit"
                type="text"
                value={formData.quantity_unit}
                onChange={e => handleChange('quantity_unit', e.target.value)}
                className={inputClass}
                placeholder="pcs, boxes, tons, etc."
                disabled={isSectionSaving}
              />
            </Field>
            <Field label="Weight Unit" htmlFor="weight_unit">
              <select id="weight_unit" value={formData.weight_unit} onChange={e => handleChange('weight_unit', e.target.value)} className={inputClass} disabled={isSectionSaving}>
                <option value="kg">kg</option>
                <option value="tons">tons</option>
                <option value="quintal">quintal</option>
              </select>
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Weight (kg)" htmlFor="goods_weight_kg">
              <input
                id="goods_weight_kg"
                type="number"
                step="0.01"
                min="0"
                value={formData.goods_weight_kg}
                onChange={e => handleChange('goods_weight_kg', e.target.value)}
                className={`${inputClass} ${errors.goods_weight_kg ? 'border-rose-500' : ''}`}
                placeholder="Weight in kg"
                disabled={isSectionSaving}
              />
              {errors.goods_weight_kg && <p className="mt-1 text-[11px] text-rose-600">{errors.goods_weight_kg}</p>}
            </Field>
            <Field label="Volume (cubic m)" htmlFor="goods_volume">
              <input
                id="goods_volume"
                type="number"
                step="0.01"
                min="0"
                value={formData.goods_volume}
                onChange={e => handleChange('goods_volume', e.target.value)}
                className={inputClass}
                placeholder="Volume in cubic meters"
                disabled={isSectionSaving}
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Vehicle Required" required htmlFor="vehicle_type_required">
              <input
                id="vehicle_type_required"
                type="text"
                value={formData.vehicle_type_required}
                onChange={e => handleChange('vehicle_type_required', e.target.value)}
                className={`${inputClass} ${errors.vehicle_type_required ? 'border-rose-500' : ''}`}
                placeholder="e.g., 16 Ton Truck, Container, Trailer"
                disabled={isSectionSaving}
              />
              {errors.vehicle_type_required && <p className="mt-1 text-[11px] text-rose-600">{errors.vehicle_type_required}</p>}
            </Field>
            <Field label="Est. Distance (km)" htmlFor="estimated_distance_km">
              <input
                id="estimated_distance_km"
                type="number"
                step="0.1"
                min="0"
                value={formData.estimated_distance_km}
                onChange={e => handleChange('estimated_distance_km', e.target.value)}
                className={`${inputClass} ${errors.estimated_distance_km ? 'border-rose-500' : ''}`}
                disabled={isSectionSaving}
              />
              {errors.estimated_distance_km && <p className="mt-1 text-[11px] text-rose-600">{errors.estimated_distance_km}</p>}
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Est. Price (₹)" htmlFor="estimated_price">
              <input
                id="estimated_price"
                type="number"
                step="1"
                min="0"
                value={formData.estimated_price}
                onChange={e => handleChange('estimated_price', e.target.value)}
                className={`${inputClass} ${errors.estimated_price ? 'border-rose-500' : ''}`}
                disabled={isSectionSaving}
              />
              {errors.estimated_price && <p className="mt-1 text-[11px] text-rose-600">{errors.estimated_price}</p>}
            </Field>
            <Field label="Pickup Date" htmlFor="pickup_date">
              <input
                id="pickup_date"
                type="date"
                value={formData.pickup_date}
                onChange={e => handleChange('pickup_date', e.target.value)}
                className={inputClass}
                disabled={isSectionSaving}
              />
            </Field>
          </div>

          <Field label="Pickup Time" htmlFor="pickup_time">
            <input
              id="pickup_time"
              type="time"
              value={formData.pickup_time}
              onChange={e => handleChange('pickup_time', e.target.value)}
              className={inputClass}
              disabled={isSectionSaving}
            />
          </Field>

          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.fragile}
                onChange={e => handleChange('fragile', e.target.checked)}
                className="h-4 w-4 rounded border-border text-amber-500 focus:ring-amber-500"
                disabled={isSectionSaving}
              />
              <span className="text-[13px] font-medium text-text">Fragile goods — handle with care</span>
            </label>
          </div>

          <Field label="Special Instructions" htmlFor="special_instructions">
            <textarea
              id="special_instructions"
              value={formData.special_instructions}
              onChange={e => handleChange('special_instructions', e.target.value)}
              className={`${inputClass} min-h-[70px] resize-y`}
              placeholder="Any special handling requirements"
              disabled={isSectionSaving}
            />
          </Field>

          {errors.submit && <Notice tone="error">{errors.submit}</Notice>}
        </div>
      ) : (
        <div className="space-y-3">
          <FactGrid items={[
            { label: 'Distance', value: booking.estimated_distance_km ? `${Number(booking.estimated_distance_km).toLocaleString('en-IN')} km` : '—' },
            { label: 'Pickup date', value: fmtDate(booking.pickup_date), icon: CalendarClock },
            { label: 'Pickup time', value: booking.pickup_time || '—', icon: Clock },
            { label: 'Goods type', value: booking.goods_type || booking.goods_description || '—', icon: Boxes },
            { label: 'Weight', value: weightLabel(booking), icon: Scale },
            { label: 'Vehicle requested', value: booking.vehicle_type_required || '—', icon: Truck },
          ]} columns={2} />
          {booking.number_of_items && (
            <p className="mt-3 text-[12px] text-muted">Quantity: <span className="font-semibold text-text">{booking.number_of_items}</span>{booking.quantity_unit ? ` ${booking.quantity_unit}` : ''}{booking.goods_volume ? ` · Volume ${booking.goods_volume}` : ''}</p>
          )}
          {booking.fragile && (
            <p className="mt-2 inline-flex rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">Fragile goods — handle with care</p>
          )}
          {booking.special_instructions && (
            <div className="mt-3 rounded-lg border border-border bg-slate-50 px-3 py-2.5">
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-muted">Special instructions</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-text">{booking.special_instructions}</p>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// EDITABLE ROUTE PANEL
export function EditableRoutePanel({ booking, onUpdate, sectionId = 'route' }) {
  const { isEditing, isSaving, startEdit, cancelEdit, setSaving, clearSaving } = useEditMode();
  const [formData, setFormData] = useState({
    pickup_location: booking.pickup_location || '',
    pickup_address: booking.pickup_address || '',
    pickup_city: booking.pickup_city || '',
    pickup_state: booking.pickup_state || 'Bihar',
    pickup_pincode: booking.pickup_pincode || '',
    drop_location: booking.drop_location || '',
    drop_address: booking.drop_address || '',
    drop_city: booking.drop_city || '',
    drop_state: booking.drop_state || 'Bihar',
    drop_pincode: booking.drop_pincode || '',
  });
  const [errors, setErrors] = useState({});
  const [originalData, setOriginalData] = useState(null);

  const isSectionEditing = isEditing(sectionId);
  const isSectionSaving = isSaving(sectionId);

  useEffect(() => {
    if (isSectionEditing && !originalData) {
      setOriginalData({ ...formData });
    }
    if (!isSectionEditing) {
      setOriginalData(null);
      setErrors({});
    }
  }, [isSectionEditing, formData, originalData]);

  const handleChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors(prev => ({ ...prev, [field]: null }));
  };

  const validate = () => {
    const newErrors = {};
    if (!formData.pickup_location?.trim()) newErrors.pickup_location = 'Pickup location is required';
    if (!formData.pickup_city?.trim()) newErrors.pickup_city = 'Pickup city is required';
    if (formData.pickup_pincode && !/^\d{6}$/.test(formData.pickup_pincode)) newErrors.pickup_pincode = 'Enter a valid 6-digit PIN code';
    if (!formData.drop_location?.trim()) newErrors.drop_location = 'Drop location is required';
    if (!formData.drop_city?.trim()) newErrors.drop_city = 'Drop city is required';
    if (formData.drop_pincode && !/^\d{6}$/.test(formData.drop_pincode)) newErrors.drop_pincode = 'Enter a valid 6-digit PIN code';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(sectionId);
    try {
      await onUpdate(booking.booking_id, formData);
      cancelEdit();
    } catch (err) {
      console.error('Failed to update route:', err);
      setErrors({ submit: err.message || 'Failed to save changes' });
    } finally {
      clearSaving();
    }
  };

  const handleCancel = () => {
    if (originalData) setFormData(originalData);
    setErrors({});
    cancelEdit();
  };

  function Stop({ kind, city, location, address, state, pincode }) {
    const isPickup = kind === 'pickup';
    return (
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${isPickup ? 'bg-amber-500/10 text-amber-600' : 'bg-[#1e3a5f]/10 text-[#1e3a5f]'}`}>
            {isPickup ? <Navigation className="h-3.5 w-3.5" strokeWidth={2.5} /> : <MapPin className="h-3.5 w-3.5" strokeWidth={2.5} />}
          </span>
          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted">{isPickup ? 'Pickup' : 'Drop'}</span>
        </div>
        <p className="mt-1.5 truncate text-[14px] font-bold text-text" title={city || location}>{city || location || '—'}</p>
        {location && location !== city && <p className="truncate text-[12px] text-muted" title={location}>{location}</p>}
        {address && <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-muted" title={address}>{address}</p>}
        {state || pincode ? <p className="mt-0.5 text-[11px] text-slate-400">{[state, pincode].filter(Boolean).join(' – ')}</p> : null}
      </div>
    );
  }

  return (
    <Panel
      title="Route"
      icon={MapPin}
      subtitle="Pickup to drop"
      sectionId={sectionId}
      editAction={isSectionEditing ? { onSave: handleSave, isSaving: isSectionSaving } : { onSave: handleSave, isSaving: false }}
    >
      {isSectionEditing ? (
        <div className="space-y-3">
          <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-amber-800">PICKUP</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Pickup Location" required htmlFor="pickup_location">
              <input id="pickup_location" type="text" value={formData.pickup_location} onChange={e => handleChange('pickup_location', e.target.value)} className={`${inputClass} ${errors.pickup_location ? 'border-rose-500' : ''}`} placeholder="Area / landmark" disabled={isSectionSaving} />
              {errors.pickup_location && <p className="mt-1 text-[11px] text-rose-600">{errors.pickup_location}</p>}
            </Field>
            <Field label="Pickup City" required htmlFor="pickup_city">
              <input id="pickup_city" type="text" value={formData.pickup_city} onChange={e => handleChange('pickup_city', e.target.value)} className={`${inputClass} ${errors.pickup_city ? 'border-rose-500' : ''}`} disabled={isSectionSaving} />
              {errors.pickup_city && <p className="mt-1 text-[11px] text-rose-600">{errors.pickup_city}</p>}
            </Field>
          </div>
          <Field label="Pickup Address" htmlFor="pickup_address">
            <textarea id="pickup_address" value={formData.pickup_address} onChange={e => handleChange('pickup_address', e.target.value)} className={`${inputClass} min-h-[70px] resize-y`} placeholder="Complete pickup address" disabled={isSectionSaving} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Pickup State" htmlFor="pickup_state">
              <input id="pickup_state" type="text" value={formData.pickup_state} onChange={e => handleChange('pickup_state', e.target.value)} className={inputClass} disabled={isSectionSaving} />
            </Field>
            <Field label="Pickup PIN Code" htmlFor="pickup_pincode">
              <input id="pickup_pincode" type="text" value={formData.pickup_pincode} onChange={e => handleChange('pickup_pincode', e.target.value)} className={`${inputClass} ${errors.pickup_pincode ? 'border-rose-500' : ''}`} maxLength={6} disabled={isSectionSaving} />
              {errors.pickup_pincode && <p className="mt-1 text-[11px] text-rose-600">{errors.pickup_pincode}</p>}
            </Field>
          </div>

          <div className="rounded-lg border border-[#1e3a5f]/20 bg-[#1e3a5f]/5 p-3 mt-4">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#1e3a5f]">DROP</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Drop Location" required htmlFor="drop_location">
              <input id="drop_location" type="text" value={formData.drop_location} onChange={e => handleChange('drop_location', e.target.value)} className={`${inputClass} ${errors.drop_location ? 'border-rose-500' : ''}`} placeholder="Area / landmark" disabled={isSectionSaving} />
              {errors.drop_location && <p className="mt-1 text-[11px] text-rose-600">{errors.drop_location}</p>}
            </Field>
            <Field label="Drop City" required htmlFor="drop_city">
              <input id="drop_city" type="text" value={formData.drop_city} onChange={e => handleChange('drop_city', e.target.value)} className={`${inputClass} ${errors.drop_city ? 'border-rose-500' : ''}`} disabled={isSectionSaving} />
              {errors.drop_city && <p className="mt-1 text-[11px] text-rose-600">{errors.drop_city}</p>}
            </Field>
          </div>
          <Field label="Drop Address" htmlFor="drop_address">
            <textarea id="drop_address" value={formData.drop_address} onChange={e => handleChange('drop_address', e.target.value)} className={`${inputClass} min-h-[70px] resize-y`} placeholder="Complete drop address" disabled={isSectionSaving} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Drop State" htmlFor="drop_state">
              <input id="drop_state" type="text" value={formData.drop_state} onChange={e => handleChange('drop_state', e.target.value)} className={inputClass} disabled={isSectionSaving} />
            </Field>
            <Field label="Drop PIN Code" htmlFor="drop_pincode">
              <input id="drop_pincode" type="text" value={formData.drop_pincode} onChange={e => handleChange('drop_pincode', e.target.value)} className={`${inputClass} ${errors.drop_pincode ? 'border-rose-500' : ''}`} maxLength={6} disabled={isSectionSaving} />
              {errors.drop_pincode && <p className="mt-1 text-[11px] text-rose-600">{errors.drop_pincode}</p>}
            </Field>
          </div>

          {errors.submit && <Notice tone="error">{errors.submit}</Notice>}
        </div>
      ) : (
        <div className="rounded-lg border border-border bg-slate-50/70 p-3.5">
          <div className="flex items-center gap-3">
            <Stop kind="pickup" city={booking.pickup_city} location={booking.pickup_location} address={booking.pickup_address} state={booking.pickup_state} pincode={booking.pickup_pincode} />
            <div className="flex w-16 shrink-0 flex-col items-center gap-1 sm:w-24">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted">Distance</span>
              <div className="flex w-full items-center gap-1" aria-hidden="true">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                <span className="h-px flex-1 bg-gradient-to-r from-amber-400 to-[#1e3a5f]" />
                <svg className="h-3.5 w-3.5 shrink-0 text-[#1e3a5f]" strokeWidth={2.5} viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" /></svg>
                <span className="h-px flex-1 bg-[#1e3a5f]/40" />
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#1e3a5f]" />
              </div>
              <span className="whitespace-nowrap text-[12.5px] font-bold text-text">
                {booking.estimated_distance_km ? `${Number(booking.estimated_distance_km).toLocaleString('en-IN')} km` : '—'}
              </span>
            </div>
            <Stop kind="drop" city={booking.drop_city} location={booking.drop_location} address={booking.drop_address} state={booking.drop_state} pincode={booking.drop_pincode} />
          </div>
        </div>
      )}
    </Panel>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// EDITABLE VEHICLE & DRIVER PANEL
export function EditableVehicleDriverPanel({ booking, onUpdate, sectionId = 'vehicle-driver' }) {
  const { isEditing, isSaving, startEdit, cancelEdit, setSaving, clearSaving } = useEditMode();
  const [formData, setFormData] = useState({
    vehicle_id: booking.vehicle_id || '',
    driver_id: booking.driver_id || '',
    vehicle_owner_id: booking.vehicle_owner_id || '',
    truck_number_snapshot: booking.truck_number_snapshot || '',
    driver_name_snapshot: booking.driver_name_snapshot || '',
    mobile_snapshot: booking.mobile_snapshot || '',
    owner_name_snapshot: booking.owner_name_snapshot || '',
    partner_id: booking.partner_id || '',
  });
  const [errors, setErrors] = useState({});
  const [originalData, setOriginalData] = useState(null);
  const [drivers, setDrivers] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [owners, setOwners] = useState([]);
  const [partners, setPartners] = useState([]);

  const isSectionEditing = isEditing(sectionId);
  const isSectionSaving = isSaving(sectionId);

  // Fetch dropdown data when entering edit mode
  useEffect(() => {
    if (isSectionEditing) {
      const fetchData = async () => {
        try {
          const [driversRes, vehiclesRes, ownersRes, partnersRes] = await Promise.all([
            adminAPI.getDrivers({ params: { status: 'available', limit: 100 } }),
            adminAPI.getVehicles({ params: { status: 'available', limit: 100 } }),
            adminAPI.getPartners({ params: { limit: 100 } }), // VehicleOwnerService.getPartners or similar
            adminAPI.getPartners({ params: { limit: 100 } }),
          ]);
          setDrivers(driversRes.data?.data || []);
          setVehicles(vehiclesRes.data?.data || []);
          setOwners(ownersRes.data?.data || []);
          setPartners(partnersRes.data?.data || []);
        } catch (err) {
          console.error('Failed to fetch assignment data:', err);
        }
      };
      fetchData();
      setOriginalData({ ...formData });
    }
    if (!isSectionEditing) {
      setOriginalData(null);
      setErrors({});
    }
  }, [isSectionEditing]);

  const handleChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors(prev => ({ ...prev, [field]: null }));
  };

  const handleSave = async () => {
    setSaving(sectionId);
    try {
      await onUpdate(booking.booking_id, formData);
      cancelEdit();
    } catch (err) {
      console.error('Failed to update vehicle/driver:', err);
      setErrors({ submit: err.message || 'Failed to save changes' });
    } finally {
      clearSaving();
    }
  };

  const handleCancel = () => {
    if (originalData) setFormData(originalData);
    setErrors({});
    cancelEdit();
  };

  const vehicleDisplay = booking.truck_number_snapshot || booking.vehicle_number || '—';
  const driverDisplay = booking.driver_name_snapshot || '—';
  const ownerDisplay = booking.owner_name_snapshot || '—';

  return (
    <Panel
      title="Vehicle & Driver"
      icon={Car}
      subtitle="Assigned transport resources"
      sectionId={sectionId}
      editAction={isSectionEditing ? { onSave: handleSave, isSaving: isSectionSaving } : { onSave: handleSave, isSaving: false }}
    >
      {isSectionEditing ? (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Driver" htmlFor="driver_id">
              <select id="driver_id" value={formData.driver_id} onChange={e => handleChange('driver_id', e.target.value)} className={inputClass} disabled={isSectionSaving}>
                <option value="">Select driver</option>
                {drivers.map(d => (
                  <option key={d.driver_id} value={d.driver_id}>
                    {d.driver_name} ({d.driver_code || d.mobile}) - {d.vehicle_number || 'No vehicle'}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Vehicle" htmlFor="vehicle_id">
              <select id="vehicle_id" value={formData.vehicle_id} onChange={e => handleChange('vehicle_id', e.target.value)} className={inputClass} disabled={isSectionSaving}>
                <option value="">Select vehicle</option>
                {vehicles.map(v => (
                  <option key={v.vehicle_id} value={v.vehicle_id}>
                    {v.vehicle_number} ({v.vehicle_type}) - {v.owner_name || 'No owner'}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Transport Owner" htmlFor="vehicle_owner_id">
              <select id="vehicle_owner_id" value={formData.vehicle_owner_id} onChange={e => handleChange('vehicle_owner_id', e.target.value)} className={inputClass} disabled={isSectionSaving}>
                <option value="">Select owner</option>
                {owners.map(o => <option key={o.owner_id} value={o.owner_id}>{o.owner_name} ({o.owner_code})</option>)}
              </select>
            </Field>
            <Field label="Partner" htmlFor="partner_id">
              <select id="partner_id" value={formData.partner_id} onChange={e => handleChange('partner_id', e.target.value)} className={inputClass} disabled={isSectionSaving}>
                <option value="">Select partner</option>
                {partners.map(p => <option key={p.partner_id} value={p.partner_id}>{p.partner_name} ({p.partner_code})</option>)}
              </select>
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Vehicle Number" htmlFor="truck_number_snapshot">
              <input id="truck_number_snapshot" type="text" value={formData.truck_number_snapshot} onChange={e => handleChange('truck_number_snapshot', e.target.value)} className={inputClass} placeholder="e.g., BR01AB1234" disabled={isSectionSaving} />
            </Field>
            <Field label="Driver Name" htmlFor="driver_name_snapshot">
              <input id="driver_name_snapshot" type="text" value={formData.driver_name_snapshot} onChange={e => handleChange('driver_name_snapshot', e.target.value)} className={inputClass} disabled={isSectionSaving} />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Driver Mobile" htmlFor="mobile_snapshot">
              <input id="mobile_snapshot" type="tel" value={formData.mobile_snapshot} onChange={e => handleChange('mobile_snapshot', e.target.value)} className={inputClass} placeholder="10-digit mobile" disabled={isSectionSaving} />
            </Field>
            <Field label="Owner Name" htmlFor="owner_name_snapshot">
              <input id="owner_name_snapshot" type="text" value={formData.owner_name_snapshot} onChange={e => handleChange('owner_name_snapshot', e.target.value)} className={inputClass} disabled={isSectionSaving} />
            </Field>

            {errors.submit && <Notice tone="error">{errors.submit}</Notice>}
          </div>
        </div>
        ) : (
          <div className="space-y-2">
            <InfoRow label="Vehicle" value={vehicleDisplay} icon={Car} mono />
            <InfoRow label="Driver" value={driverDisplay} icon={UserCheck} />
            <InfoRow label="Driver Phone" value={booking.mobile_snapshot} mono />
            <InfoRow label="Owner / Partner" value={ownerDisplay} icon={Shield} />
            {booking.partner_name_snapshot && <InfoRow label="Partner" value={booking.partner_name_snapshot} icon={UserCheck} />}
          </div>
        )}
      </Panel>
    );
  }

// ─────────────────────────────────────────────────────────────────────────────
// EDITABLE PRICING PANEL
export function EditablePricingPanel({ booking, onUpdate, sectionId = 'pricing' }) {
  const { isEditing, isSaving, startEdit, cancelEdit, setSaving, clearSaving } = useEditMode();
  const [formData, setFormData] = useState({
    estimated_price: booking.estimated_price || '',
    final_price: booking.final_price || '',
    freight_charge: booking.freight_charge || booking.freight_amount || '',
    loading_charges: booking.loading_charges || '',
    unloading_charges: booking.unloading_charges || '',
    packing_charges: booking.packing_charges || '',
    labour_charges: booking.labour_charges || '',
    detention_charges: booking.detention_charges || '',
    toll_charges: booking.toll_charges || '',
    parking_charges: booking.parking_charges || '',
    other_charges: booking.other_charges || '',
    discount: booking.discount || '',
    gst_applicable: booking.gst_applicable || false,
    gst_percentage: booking.gst_percentage || 5,
    grand_total: booking.grand_total || booking.final_price || '',
  });
  const [errors, setErrors] = useState({});
  const [originalData, setOriginalData] = useState(null);
  const [useItemizedCalc, setUseItemizedCalc] = useState(false);

  const isSectionEditing = isEditing(sectionId);
  const isSectionSaving = isSaving(sectionId);

  // Calculate grand total from itemized charges
  const calculateGrandTotal = (data) => {
    const freight = Number(data.freight_charge) || 0;
    const loading = Number(data.loading_charges) || 0;
    const unloading = Number(data.unloading_charges) || 0;
    const packing = Number(data.packing_charges) || 0;
    const labour = Number(data.labour_charges) || 0;
    const detention = Number(data.detention_charges) || 0;
    const toll = Number(data.toll_charges) || 0;
    const parking = Number(data.parking_charges) || 0;
    const other = Number(data.other_charges) || 0;
    const discount = Number(data.discount) || 0;
    const subtotal = freight + loading + unloading + packing + labour + detention + toll + parking + other - discount;
    const gst = data.gst_applicable ? (subtotal * (Number(data.gst_percentage) || 5) / 100) : 0;
    return subtotal + gst;
  };

  useEffect(() => {
    if (isSectionEditing && !originalData) {
      setOriginalData({ ...formData });
      // Initialize itemized fields from final_price if empty
      if (!formData.freight_charge && formData.final_price) {
        setFormData(prev => ({ ...prev, freight_charge: prev.final_price }));
      }
    }
    if (!isSectionEditing) {
      setOriginalData(null);
      setErrors({});
    }
  }, [isSectionEditing, formData, originalData]);

  const handleChange = (field, value) => {
    setFormData(prev => {
      const next = { ...prev, [field]: value };
      // Auto-calculate grand total when itemized mode
      if (useItemizedCalc && ['freight_charge', 'loading_charges', 'unloading_charges', 'packing_charges', 'labour_charges', 'detention_charges', 'toll_charges', 'parking_charges', 'other_charges', 'discount', 'gst_applicable', 'gst_percentage'].includes(field)) {
        next.grand_total = calculateGrandTotal(next);
      }
      return next;
    });
    if (errors[field]) setErrors(prev => ({ ...prev, [field]: null }));
  };

  const validate = () => {
    const newErrors = {};
    if (useItemizedCalc) {
      if (!formData.freight_charge || isNaN(Number(formData.freight_charge))) newErrors.freight_charge = 'Freight charge is required';
    } else {
      if (!formData.final_price || isNaN(Number(formData.final_price))) newErrors.final_price = 'Final agreed price is required';
    }
    if (formData.gst_percentage && (isNaN(Number(formData.gst_percentage)) || Number(formData.gst_percentage) < 0 || Number(formData.gst_percentage) > 28)) {
      newErrors.gst_percentage = 'GST % must be between 0 and 28';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(sectionId);
    try {
      const payload = useItemizedCalc ? { ...formData, grand_total: calculateGrandTotal(formData) } : formData;
      await onUpdate(booking.booking_id, payload);
      cancelEdit();
    } catch (err) {
      console.error('Failed to update pricing:', err);
      setErrors({ submit: err.message || 'Failed to save changes' });
    } finally {
      clearSaving();
    }
  };

  const handleCancel = () => {
    if (originalData) setFormData(originalData);
    setErrors({});
    cancelEdit();
  };

  const calculatedTotal = useItemizedCalc ? calculateGrandTotal(formData) : (Number(formData.final_price) || 0);

  return (
    <Panel
      title="Pricing"
      icon={IndianRupee}
      subtitle="Customer quotation and charges"
      sectionId={sectionId}
      editAction={isSectionEditing ? { onSave: handleSave, isSaving: isSectionSaving } : { onSave: handleSave, isSaving: false }}
    >
      {isSectionEditing ? (
        <div className="space-y-3">
          <div className="flex items-center gap-3 p-3 rounded-lg border border-border bg-slate-50">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="pricing_mode"
                checked={!useItemizedCalc}
                onChange={() => setUseItemizedCalc(false)}
                className="h-4 w-4 text-amber-500 border-border focus:ring-amber-500"
              />
              <span className="text-[13px] font-semibold text-text">Direct Final Price Entry</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer ml-6">
              <input
                type="radio"
                name="pricing_mode"
                checked={useItemizedCalc}
                onChange={() => setUseItemizedCalc(true)}
                className="h-4 w-4 text-amber-500 border-border focus:ring-amber-500"
              />
              <span className="text-[13px] font-semibold text-text">Itemized Charges (Auto-calculate)</span>
            </label>
          </div>

          {!useItemizedCalc ? (
            <div className="space-y-3">
              <Field label="Final Agreed Price (₹)" required htmlFor="final_price">
                <input
                  id="final_price"
                  type="number"
                  step="1"
                  min="0"
                  value={formData.final_price}
                  onChange={e => handleChange('final_price', e.target.value)}
                  className={`${inputClass} ${errors.final_price ? 'border-rose-500' : ''} text-[18px] font-bold`}
                  placeholder="Enter final customer price directly"
                  disabled={isSectionSaving}
                />
                {errors.final_price && <p className="mt-1 text-[11px] text-rose-600">{errors.final_price}</p>}
                <p className="mt-1 text-[11px] text-muted">Enter the final price agreed with the customer. No quotation workflow required.</p>
              </Field>

              <Field label="Estimated Price (₹)" htmlFor="estimated_price">
                <input id="estimated_price" type="number" step="1" min="0" value={formData.estimated_price} onChange={e => handleChange('estimated_price', e.target.value)} className={inputClass} disabled={isSectionSaving} />
              </Field>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Freight / Transportation (₹)" required htmlFor="freight_charge">
                  <input id="freight_charge" type="number" step="1" min="0" value={formData.freight_charge} onChange={e => handleChange('freight_charge', e.target.value)} className={`${inputClass} ${errors.freight_charge ? 'border-rose-500' : ''}`} disabled={isSectionSaving} />
                  {errors.freight_charge && <p className="mt-1 text-[11px] text-rose-600">{errors.freight_charge}</p>}
                </Field>
                <Field label="Loading Charges (₹)" htmlFor="loading_charges">
                  <input id="loading_charges" type="number" step="1" min="0" value={formData.loading_charges} onChange={e => handleChange('loading_charges', e.target.value)} className={inputClass} disabled={isSectionSaving} />
                </Field>
                <Field label="Unloading Charges (₹)" htmlFor="unloading_charges">
                  <input id="unloading_charges" type="number" step="1" min="0" value={formData.unloading_charges} onChange={e => handleChange('unloading_charges', e.target.value)} className={inputClass} disabled={isSectionSaving} />
                </Field>
                <Field label="Packing Charges (₹)" htmlFor="packing_charges">
                  <input id="packing_charges" type="number" step="1" min="0" value={formData.packing_charges} onChange={e => handleChange('packing_charges', e.target.value)} className={inputClass} disabled={isSectionSaving} />
                </Field>
                <Field label="Labour Charges (₹)" htmlFor="labour_charges">
                  <input id="labour_charges" type="number" step="1" min="0" value={formData.labour_charges} onChange={e => handleChange('labour_charges', e.target.value)} className={inputClass} disabled={isSectionSaving} />
                </Field>
                <Field label="Detention Charges (₹)" htmlFor="detention_charges">
                  <input id="detention_charges" type="number" step="1" min="0" value={formData.detention_charges} onChange={e => handleChange('detention_charges', e.target.value)} className={inputClass} disabled={isSectionSaving} />
                </Field>
                <Field label="Toll Charges (₹)" htmlFor="toll_charges">
                  <input id="toll_charges" type="number" step="1" min="0" value={formData.toll_charges} onChange={e => handleChange('toll_charges', e.target.value)} className={inputClass} disabled={isSectionSaving} />
                </Field>
                <Field label="Parking Charges (₹)" htmlFor="parking_charges">
                  <input id="parking_charges" type="number" step="1" min="0" value={formData.parking_charges} onChange={e => handleChange('parking_charges', e.target.value)} className={inputClass} disabled={isSectionSaving} />
                </Field>
                <Field label="Other Charges (₹)" htmlFor="other_charges">
                  <input id="other_charges" type="number" step="1" min="0" value={formData.other_charges} onChange={e => handleChange('other_charges', e.target.value)} className={inputClass} disabled={isSectionSaving} />
                </Field>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Discount (₹)" htmlFor="discount">
                  <input id="discount" type="number" step="1" min="0" value={formData.discount} onChange={e => handleChange('discount', e.target.value)} className={inputClass} disabled={isSectionSaving} />
                </Field>
                <Field label="GST Applicable" htmlFor="gst_applicable">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input id="gst_applicable" type="checkbox" checked={formData.gst_applicable} onChange={e => handleChange('gst_applicable', e.target.checked)} className="h-4 w-4 text-amber-500 border-border focus:ring-amber-500" disabled={isSectionSaving} />
                    <span className="text-[13px] font-medium text-text">Yes</span>
                  </label>
                </Field>
                <Field label="GST %" htmlFor="gst_percentage">
                  <select id="gst_percentage" value={formData.gst_percentage} onChange={e => handleChange('gst_percentage', e.target.value)} className={`${inputClass} ${errors.gst_percentage ? 'border-rose-500' : ''}`} disabled={isSectionSaving || !formData.gst_applicable}>
                    <option value={0}>0% (Exempt)</option>
                    <option value={5}>5%</option>
                    <option value={12}>12%</option>
                    <option value={18}>18%</option>
                    <option value={28}>28%</option>
                  </select>
                  {errors.gst_percentage && <p className="mt-1 text-[11px] text-rose-600">{errors.gst_percentage}</p>}
                </Field>
              </div>

              <div className="rounded-xl border-2 border-amber-500 bg-amber-50/30 p-4">
                <div className="flex items-baseline justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">Grand Total (Customer Payable)</span>
                  <span className="text-[28px] font-bold text-amber-700 font-mono">{inr(calculatedTotal)}</span>
                </div>
                <p className="mt-1 text-[11px] text-amber-700">This is the final amount the customer will be invoiced.</p>
              </div>
            </div>
          )}

          <div className="border-t border-border pt-3">
            <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">Vendor Hire Cost & Commission (Internal — not shown to customer)</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-3">
              <Field label="Vendor Hire Cost (₹)" htmlFor="vendor_hire_cost">
                <input id="vendor_hire_cost" type="number" step="1" min="0" value={booking.vendor_hire_cost || ''} onChange={e => handleChange('vendor_hire_cost', e.target.value)} className={inputClass} disabled={isSectionSaving} />
              </Field>
              <Field label="Commission %" htmlFor="commission_percentage">
                <input id="commission_percentage" type="number" step="0.01" min="0" max="100" value={booking.commission_percentage || ''} onChange={e => handleChange('commission_percentage', e.target.value)} className={inputClass} disabled={isSectionSaving} />
              </Field>
              <Field label="Commission Type" htmlFor="commission_type">
                <select id="commission_type" value={booking.commission_type || 'percentage'} onChange={e => handleChange('commission_type', e.target.value)} className={inputClass} disabled={isSectionSaving}>
                  <option value="percentage">Percentage</option>
                  <option value="fixed">Fixed Amount</option>
                </select>
              </Field>
            </div>
            <p className="mt-2 text-[11px] text-muted">These fields are for internal commission calculation only. They do not affect the customer payable amount.</p>
          </div>

          {errors.submit && <Notice tone="error">{errors.submit}</Notice>}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-800">Final Customer Price</p>
            <p className="mt-1 text-[28px] font-bold tracking-tight text-emerald-900 font-mono">{inr(booking.final_price)}</p>
            {booking.estimated_price && <p className="mt-1 text-[11.5px] text-emerald-800/70">Estimated: {inr(booking.estimated_price)}</p>}
          </div>

          {booking.freight_charge || booking.loading_charges || booking.unloading_charges ? (
            <div className="rounded-lg border border-border bg-slate-50/70 p-3 space-y-2">
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-muted">Itemized Breakdown</p>
              <dl className="space-y-1 text-[12.5px]">
                {booking.freight_charge && (
                  <div className="flex justify-between"><dt className="text-muted">Freight</dt><dd className="font-semibold text-text">{inr(booking.freight_charge)}</dd></div>
                )}
                {booking.loading_charges && (
                  <div className="flex justify-between"><dt className="text-muted">Loading</dt><dd className="font-semibold text-text">{inr(booking.loading_charges)}</dd></div>
                )}
                {booking.unloading_charges && (
                  <div className="flex justify-between"><dt className="text-muted">Unloading</dt><dd className="font-semibold text-text">{inr(booking.unloading_charges)}</dd></div>
                )}
                {booking.packing_charges && (
                  <div className="flex justify-between"><dt className="text-muted">Packing</dt><dd className="font-semibold text-text">{inr(booking.packing_charges)}</dd></div>
                )}
                {booking.labour_charges && (
                  <div className="flex justify-between"><dt className="text-muted">Labour</dt><dd className="font-semibold text-text">{inr(booking.labour_charges)}</dd></div>
                )}
                {booking.detention_charges && (
                  <div className="flex justify-between"><dt className="text-muted">Detention</dt><dd className="font-semibold text-text">{inr(booking.detention_charges)}</dd></div>
                )}
                {booking.toll_charges && (
                  <div className="flex justify-between"><dt className="text-muted">Toll</dt><dd className="font-semibold text-text">{inr(booking.toll_charges)}</dd></div>
                )}
                {booking.parking_charges && (
                  <div className="flex justify-between"><dt className="text-muted">Parking</dt><dd className="font-semibold text-text">{inr(booking.parking_charges)}</dd></div>
                )}
                {booking.other_charges && (
                  <div className="flex justify-between"><dt className="text-muted">Other</dt><dd className="font-semibold text-text">{inr(booking.other_charges)}</dd></div>
                )}
                {booking.discount && (
                  <div className="flex justify-between text-rose-600"><dt className="text-muted">Discount</dt><dd className="font-semibold">−{inr(booking.discount)}</dd></div>
                )}
                {booking.gst_applicable && (
                  <div className="flex justify-between border-t border-border pt-1"><dt className="text-muted">GST ({booking.gst_percentage || 5}%)</dt><dd className="font-semibold text-text">{inr(booking.gst_amount || 0)}</dd></div>
                )}
                <div className="flex justify-between border-t border-border pt-2 text-[14px] font-bold">
                  <dt>Grand Total</dt>
                  <dd>{inr(booking.grand_total || booking.final_price)}</dd>
                </div>
              </dl>
            </div>
          ) : null}

          <div className="rounded-lg border border-border bg-slate-50/70 p-3">
            <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">Internal Commercial (Vendor / Commission)</p>
            <dl className="mt-2 space-y-1 text-[12.5px]">
              {booking.vendor_hire_cost && <div className="flex justify-between"><dt className="text-muted">Vendor Hire Cost</dt><dd className="font-semibold text-text">{inr(booking.vendor_hire_cost)}</dd></div>}
              {booking.commission_percentage && <div className="flex justify-between"><dt className="text-muted">Commission</dt><dd className="font-semibold text-text">{booking.commission_percentage}% ({booking.commission_type || 'percentage'})</dd></div>}
              {booking.commission_amount && <div className="flex justify-between"><dt className="text-muted">Commission Amount</dt><dd className="font-semibold text-text">{inr(booking.commission_amount)}</dd></div>}
              {booking.bt_margin && <div className="flex justify-between"><dt className="text-muted">BT Margin</dt><dd className="font-semibold text-text">{inr(booking.bt_margin)}</dd></div>}
            </dl>
          </div>
        </div>
      )}
    </Panel>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// EDITABLE STATUS PANEL
export function EditableStatusPanel({ booking, onUpdate, sectionId = 'status' }) {
  const { isEditing, isSaving, startEdit, cancelEdit, setSaving, clearSaving } = useEditMode();
  const [formData, setFormData] = useState({
    status: booking.status || 'pending',
    quote_status: booking.quote_status || 'PENDING',
  });
  const [errors, setErrors] = useState({});
  const [originalData, setOriginalData] = useState(null);

  const isSectionEditing = isEditing(sectionId);
  const isSectionSaving = isSaving(sectionId);

  const allowedStatuses = ['pending', 'confirmed', 'driver_assigned', 'pickup_completed', 'in_transit', 'delivered', 'completed', 'cancelled'];
  const allowedQuoteStatuses = ['PENDING', 'PREPARING', 'DRIVER_RESERVED', 'VEHICLE_RESERVED', 'SENT', 'QUOTE_SENT', 'WAITING_CUSTOMER_APPROVAL', 'ACCEPTED', 'REJECTED', 'EXPIRED'];

  // Workflow validation
  const canTransition = (from, to) => {
    const validTransitions = {
      'pending': ['confirmed', 'driver_assigned', 'cancelled'],
      'confirmed': ['driver_assigned', 'pickup_completed', 'cancelled'],
      'driver_assigned': ['pickup_completed', 'cancelled'],
      'pickup_completed': ['in_transit', 'cancelled'],
      'in_transit': ['delivered', 'cancelled'],
      'delivered': ['completed'],
      'completed': [],
      'cancelled': [],
    };
    return validTransitions[from]?.includes(to) ?? false;
  };

  const canQuoteTransition = (from, to) => {
    const validTransitions = {
      'PENDING': ['PREPARING', 'EXPIRED'],
      'PREPARING': ['DRIVER_RESERVED', 'VEHICLE_RESERVED', 'PENDING'],
      'DRIVER_RESERVED': ['SENT', 'QUOTE_SENT', 'WAITING_CUSTOMER_APPROVAL', 'PREPARING'],
      'VEHICLE_RESERVED': ['SENT', 'QUOTE_SENT', 'WAITING_CUSTOMER_APPROVAL', 'PREPARING'],
      'SENT': ['ACCEPTED', 'REJECTED', 'EXPIRED'],
      'QUOTE_SENT': ['ACCEPTED', 'REJECTED', 'EXPIRED'],
      'WAITING_CUSTOMER_APPROVAL': ['ACCEPTED', 'REJECTED', 'EXPIRED'],
      'ACCEPTED': ['REJECTED'],
      'REJECTED': ['PREPARING', 'DRIVER_RESERVED', 'VEHICLE_RESERVED'],
      'EXPIRED': ['PREPARING', 'DRIVER_RESERVED', 'VEHICLE_RESERVED'],
    };
    return validTransitions[from]?.includes(to) ?? false;
  };

  useEffect(() => {
    if (isSectionEditing && !originalData) {
      setOriginalData({ ...formData });
    }
    if (!isSectionEditing) {
      setOriginalData(null);
      setErrors({});
    }
  }, [isSectionEditing, formData, originalData]);

  const handleChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors(prev => ({ ...prev, [field]: null }));
  };

  const validate = () => {
    const newErrors = {};
    if (!canTransition(booking.status, formData.status)) {
      newErrors.status = `Cannot transition from ${booking.status} to ${formData.status}`;
    }
    if (!canQuoteTransition(booking.quote_status, formData.quote_status)) {
      newErrors.quote_status = `Cannot transition quote from ${booking.quote_status} to ${formData.quote_status}`;
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(sectionId);
    try {
      await onUpdate(booking.booking_id, formData);
      cancelEdit();
    } catch (err) {
      console.error('Failed to update status:', err);
      setErrors({ submit: err.message || 'Failed to save changes' });
    } finally {
      clearSaving();
    }
  };

  const handleCancel = () => {
    if (originalData) setFormData(originalData);
    setErrors({});
    cancelEdit();
  };

  const statusMeta = {
    pending: { label: 'Pending', tone: 'amber' },
    confirmed: { label: 'Confirmed', tone: 'emerald' },
    driver_assigned: { label: 'Driver Assigned', tone: 'violet' },
    pickup_completed: { label: 'Pickup Completed', tone: 'sky' },
    in_transit: { label: 'In Transit', tone: 'blue' },
    delivered: { label: 'Delivered', tone: 'emerald' },
    completed: { label: 'Completed', tone: 'emerald' },
    cancelled: { label: 'Cancelled', tone: 'rose' },
  };

  const quoteStatusMeta = {
    PENDING: { label: 'Pending', tone: 'amber' },
    PREPARING: { label: 'Preparing', tone: 'amber' },
    DRIVER_RESERVED: { label: 'Driver Reserved', tone: 'violet' },
    VEHICLE_RESERVED: { label: 'Vehicle Reserved', tone: 'violet' },
    SENT: { label: 'Sent', tone: 'sky' },
    QUOTE_SENT: { label: 'Quote Sent', tone: 'sky' },
    WAITING_CUSTOMER_APPROVAL: { label: 'Waiting Customer', tone: 'sky' },
    ACCEPTED: { label: 'Accepted', tone: 'emerald' },
    REJECTED: { label: 'Rejected', tone: 'rose' },
    EXPIRED: { label: 'Expired', tone: 'slate' },
  };

  return (
    <Panel
      title="Status"
      icon={Shield}
      subtitle="Booking and quotation status"
      sectionId={sectionId}
      editAction={isSectionEditing ? { onSave: handleSave, isSaving: isSectionSaving } : { onSave: handleSave, isSaving: false }}
    >
      {isSectionEditing ? (
        <div className="space-y-3">
          <Field label="Booking Status" required htmlFor="status">
            <select
              id="status"
              value={formData.status}
              onChange={e => handleChange('status', e.target.value)}
              className={`${inputClass} ${errors.status ? 'border-rose-500' : ''}`}
              disabled={isSectionSaving}
            >
              {allowedStatuses.map(s => (
                <option key={s} value={s} disabled={!canTransition(booking.status, s) && s !== booking.status}>
                  {statusMeta[s]?.label || s} {!canTransition(booking.status, s) && s !== booking.status && '(not allowed)'}
                </option>
              ))}
            </select>
            {errors.status && <p className="mt-1 text-[11px] text-rose-600">{errors.status}</p>}
          </Field>

          <Field label="Quotation Status" required htmlFor="quote_status">
            <select
              id="quote_status"
              value={formData.quote_status}
              onChange={e => handleChange('quote_status', e.target.value)}
              className={`${inputClass} ${errors.quote_status ? 'border-rose-500' : ''}`}
              disabled={isSectionSaving}
            >
              {allowedQuoteStatuses.map(s => (
                <option key={s} value={s} disabled={!canQuoteTransition(booking.quote_status, s) && s !== booking.quote_status}>
                  {quoteStatusMeta[s]?.label || s} {!canQuoteTransition(booking.quote_status, s) && s !== booking.quote_status && '(not allowed)'}
                </option>
              ))}
            </select>
            {errors.quote_status && <p className="mt-1 text-[11px] text-rose-600">{errors.quote_status}</p>}
          </Field>

          <Notice tone="warning">
            <p className="font-semibold">Status changes follow business workflow rules.</p>
            <p className="mt-1 text-[12px]">Only valid transitions from the current state are enabled. Invalid transitions are disabled in the dropdown.</p>
          </Notice>

          {errors.submit && <Notice tone="error">{errors.submit}</Notice>}
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold ${
              statusMeta[booking.status]?.tone === 'amber' ? 'border-amber-200 bg-amber-50 text-amber-700' :
              statusMeta[booking.status]?.tone === 'emerald' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' :
              statusMeta[booking.status]?.tone === 'violet' ? 'border-violet-200 bg-violet-50 text-violet-700' :
              statusMeta[booking.status]?.tone === 'sky' ? 'border-sky-200 bg-sky-50 text-sky-700' :
              statusMeta[booking.status]?.tone === 'blue' ? 'border-blue-200 bg-blue-50 text-blue-700' :
              statusMeta[booking.status]?.tone === 'rose' ? 'border-rose-200 bg-rose-50 text-rose-700' :
              'border-slate-200 bg-slate-50 text-slate-700'
            }`}>
              {statusMeta[booking.status]?.label || booking.status}
            </span>
            <span className="text-[11px] text-muted">Booking Status</span>
          </div>
          <div className="flex items-center gap-3">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold ${
              quoteStatusMeta[booking.quote_status]?.tone === 'amber' ? 'border-amber-200 bg-amber-50 text-amber-700' :
              quoteStatusMeta[booking.quote_status]?.tone === 'violet' ? 'border-violet-200 bg-violet-50 text-violet-700' :
              quoteStatusMeta[booking.quote_status]?.tone === 'sky' ? 'border-sky-200 bg-sky-50 text-sky-700' :
              quoteStatusMeta[booking.quote_status]?.tone === 'emerald' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' :
              quoteStatusMeta[booking.quote_status]?.tone === 'rose' ? 'border-rose-200 bg-rose-50 text-rose-700' :
              quoteStatusMeta[booking.quote_status]?.tone === 'slate' ? 'border-slate-200 bg-slate-50 text-slate-700' :
              'border-slate-200 bg-slate-50 text-slate-700'
            }`}>
              {quoteStatusMeta[booking.quote_status]?.label || booking.quote_status}
            </span>
            <span className="text-[11px] text-muted">Quotation Status</span>
          </div>
          {booking.confirmed_at && <InfoRow label="Confirmed At" value={booking.confirmed_at} mono />}
          {booking.quote_sent_at && <InfoRow label="Quote Sent At" value={booking.quote_sent_at} mono />}
          {booking.quote_accepted_at && <InfoRow label="Customer Accepted At" value={booking.quote_accepted_at} mono />}
          {booking.quote_valid_until && <InfoRow label="Quote Valid Until" value={booking.quote_valid_until} mono />}
        </div>
      )}
    </Panel>
  );
}

export default {
  EditableCustomerPanel,
  EditableTransportRequestPanel,
  EditableRoutePanel,
  EditableVehicleDriverPanel,
  EditablePricingPanel,
  EditableStatusPanel,
};