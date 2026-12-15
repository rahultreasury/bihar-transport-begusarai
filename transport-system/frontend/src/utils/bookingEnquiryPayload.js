/**
 * bookingEnquiryPayload.js
 * ---------------------------------------------------------------------------
 * Maps the BookTransport form state onto the /api/v1/bookings/enquiries payload.
 *
 * The form stores many fields in a flat structure with legacy names. This
 * module provides a single transformation so the submit handler stays clean
 * and the payload shape is always consistent with the backend contract.
 */

/**
 * Fallback vehicle display name used only when the caller does not inject the
 * catalogue resolver (BookTransport passes `getVehicleName` from
 * data/vehicleCatalogue). Mirrors the catalogue's own unknown-id fallback so
 * behaviour is identical for unknown ids, and keeps this module importable
 * from plain Node tests (the catalogue imports .webp assets).
 */
function fallbackVehicleName(id) {
  if (!id) return '17 ft Truck';
  return String(id)
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * Normalise the customer's phone input to E.164 (+91XXXXXXXXXX).
 * Accepts "+91 98765 43210", "9876543210", "919876543210".
 * Returns the E.164 string or an empty string if not a valid 10-digit number.
 */
export function toE164IndianMobile(raw) {
  if (!raw) return '';
  const digits = String(raw).replace(/\D/g, '');
  // If the user typed a leading 91 (country code), drop it.
  const ten = digits.length > 10 ? digits.slice(-10) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? `+91${ten}` : '';
}

/**
 * Strip duplicate consecutive Plus Code / locality segments from an address.
 * "C4QM+RP8, Baghi, Baghi, Bihar 851218" -> "C4QM+RP8, Baghi, Bihar 851218"
 */
export function dedupeAddress(address) {
  if (!address) return '';
  const segments = String(address)
    .split(/[,\u2013\u2014|-]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const segment of segments) {
    const key = segment.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(segment);
  }
  return out.join(', ');
}

export function buildV1BookingPayload({
  formData,
  pickupLocation,
  dropLocation,
  distanceKm,
  customerName: customerNameOverride,
  customerMobile: customerMobileOverride,
  resolveVehicleName,
}) {
  const customerPhone = toE164IndianMobile(
    customerMobileOverride ||
      formData.customer_mobile ||
      formData.contact_mobile ||
      formData.mobile ||
      ''
  );

  const weightUnit = (formData.weight_unit || '').trim();
  const approxWeight =
    weightUnit === 'FTL'
      ? 'Full truck load'
      : [formData.weight_value, weightUnit].filter(Boolean).join(' ').trim() || 'To be confirmed';

  const quantity =
    formData.quantity_unit === 'LOOSE'
      ? null
      : [formData.quantity, (formData.quantity_unit || '').trim()]
          .filter(Boolean)
          .join(' ')
          .trim() || null;

  const specialInstructions =
    (formData.special_instructions || '').trim() || null;

  return {
    // Customer
    customerName:
      (
        customerNameOverride ||
        formData.customer_name ||
        formData.contact_name ||
        ''
      ).trim(),
    customerPhone,
    // Route
    vehicleType:
      (typeof resolveVehicleName === 'function'
        ? resolveVehicleName(formData.vehicle_type_required)
        : fallbackVehicleName(formData.vehicle_type_required)) || '',
    pickupAddress: dedupeAddress(
      formData.pickup_address || formData.pickup_location || ''
    ),
    pickupLat: pickupLocation?.lat ?? null,
    pickupLng: pickupLocation?.lng ?? null,
    dropAddress: dedupeAddress(
      formData.drop_address || formData.drop_location || ''
    ),
    dropLat: dropLocation?.lat ?? null,
    dropLng: dropLocation?.lng ?? null,
    // Sanitised: a pending/NaN distance travels as null (unknown), never as
    // NaN (which serialises to JSON null anyway) or 0 (which reads as truth).
    distanceKm: (() => {
      const n = Number(distanceKm);
      return Number.isFinite(n) && n > 0 ? n : null;
    })(),
    // Schedule
    pickupDate: formData.pickup_date || '',
    pickupTime: formData.pickup_time || '',
    // Shipment (the v1 contract requires descriptive fields; the ops team
    // confirms any "To be confirmed" values on the follow-up call).
    materialGoods:
      (formData.material || formData.goods_description || '').trim() ||
      'General goods',
    quantity,
    approxWeight,
    goodsCategory: (formData.goods_type || '').trim() || 'General goods',
    handling: formData.fragile ? 'Fragile goods' : 'Standard handling',
    specialInstructions,
  };
}
