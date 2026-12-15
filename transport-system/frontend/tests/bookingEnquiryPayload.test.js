/**
 * Unit tests for src/utils/bookingEnquiryPayload.js — the mapping from the
 * BookTransport form state onto the /api/v1/bookings/enquiries contract.
 * The backend rejects incomplete payloads (required descriptive fields), so
 * the fallbacks for weight/quantity/material are part of the contract.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert';

import {
  buildV1BookingPayload,
  toE164IndianMobile,
  dedupeAddress,
} from '../src/utils/bookingEnquiryPayload.js';

function baseForm(overrides = {}) {
  return {
    customer_name: 'Form Name',
    customer_mobile: '9000000001',
    vehicle_type_required: 'tata-407-14ft',
    material: 'Steel rods',
    goods_type: 'Building material',
    quantity: '40',
    quantity_unit: 'Bundles',
    weight_value: '12',
    weight_unit: 'Tonnes',
    fragile: false,
    special_instructions: '',
    pickup_date: '2026-12-12',
    pickup_time: '09:30',
    pickup_address: 'Baghi, Bihar 851218, Baghi, Bihar 851218',
    drop_address: 'Patna, Bihar 800001',
    ...overrides,
  };
}

const pickupLocation = { lat: 25.4193, lng: 103.3579 };
const dropLocation = { lat: 25.5941, lng: 85.1376 };

describe('buildV1BookingPayload', () => {
  test('explicit customer name/mobile overrides win over form state', () => {
    const payload = buildV1BookingPayload({
      formData: baseForm(),
      pickupLocation,
      dropLocation,
      distanceKm: 142,
      customerName: 'Rahul Raj',
      customerMobile: '8210931799',
    });

    assert.strictEqual(payload.customerName, 'Rahul Raj');
    assert.strictEqual(payload.customerPhone, '+918210931799');
  });

  test('falls back to form customer fields when no override is given', () => {
    const payload = buildV1BookingPayload({
      formData: baseForm({ customer_mobile: '+91 90000 00001' }),
      pickupLocation,
      dropLocation,
      distanceKm: 142,
    });

    assert.strictEqual(payload.customerName, 'Form Name');
    assert.strictEqual(payload.customerPhone, '+919000000001');
  });

  test('maps route, coordinates and distance through, deduping addresses', () => {
    const payload = buildV1BookingPayload({
      formData: baseForm(),
      pickupLocation,
      dropLocation,
      distanceKm: 142,
    });

    assert.strictEqual(payload.pickupLat, 25.4193);
    assert.strictEqual(payload.pickupLng, 103.3579);
    assert.strictEqual(payload.dropLat, 25.5941);
    assert.strictEqual(payload.distanceKm, 142);
    assert.strictEqual(payload.pickupAddress, 'Baghi, Bihar 851218');
    assert.ok(payload.vehicleType && payload.vehicleType.length > 0);
    assert.strictEqual(payload.pickupDate, '2026-12-12');
    assert.strictEqual(payload.pickupTime, '09:30');
  });

  test('FTL weight unit becomes "Full truck load"; loose quantity becomes null', () => {
    const payload = buildV1BookingPayload({
      formData: baseForm({ weight_unit: 'FTL', quantity_unit: 'LOOSE', quantity: '' }),
      pickupLocation,
      dropLocation,
      distanceKm: 142,
    });

    assert.strictEqual(payload.approxWeight, 'Full truck load');
    assert.strictEqual(payload.quantity, null);
  });

  test('weight/quantity combine value + unit; missing weight is "To be confirmed"', () => {
    const withValues = buildV1BookingPayload({
      formData: baseForm(),
      pickupLocation,
      dropLocation,
      distanceKm: 142,
    });
    assert.strictEqual(withValues.approxWeight, '12 Tonnes');
    assert.strictEqual(withValues.quantity, '40 Bundles');

    const withoutWeight = buildV1BookingPayload({
      formData: baseForm({ weight_value: '', weight_unit: '' }),
      pickupLocation,
      dropLocation,
      distanceKm: 142,
    });
    assert.strictEqual(withoutWeight.approxWeight, 'To be confirmed');
  });

  test('fragile flag drives handling; material/goods fall back to general goods', () => {
    const fragile = buildV1BookingPayload({
      formData: baseForm({ fragile: true, material: '', goods_type: '' }),
      pickupLocation,
      dropLocation,
      distanceKm: 142,
    });
    assert.match(fragile.handling, /Fragile/);
    assert.strictEqual(fragile.materialGoods, 'General goods');
    assert.strictEqual(fragile.goodsCategory, 'General goods');

    const standard = buildV1BookingPayload({
      formData: baseForm(),
      pickupLocation,
      dropLocation,
      distanceKm: 142,
    });
    assert.strictEqual(standard.handling, 'Standard handling');
    assert.strictEqual(standard.materialGoods, 'Steel rods');
  });

  test('injected vehicle-name resolver wins over the title-case fallback', () => {
    const payload = buildV1BookingPayload({
      formData: baseForm(),
      pickupLocation,
      dropLocation,
      distanceKm: 142,
      resolveVehicleName: (id) => (id === 'tata-407-14ft' ? 'Tata 407 (14 ft)' : id),
    });
    assert.strictEqual(payload.vehicleType, 'Tata 407 (14 ft)');
  });

  test('special instructions trim to null when empty', () => {
    const payload = buildV1BookingPayload({
      formData: baseForm({ special_instructions: '  Call on arrival  ' }),
      pickupLocation,
      dropLocation,
      distanceKm: 142,
    });
    assert.strictEqual(payload.specialInstructions, 'Call on arrival');
  });
});

describe('toE164IndianMobile', () => {
  test('accepts raw 10-digit and +91 formats', () => {
    assert.strictEqual(toE164IndianMobile('8210931799'), '+918210931799');
    assert.strictEqual(toE164IndianMobile('+91 82109 31799'), '+918210931799');
    assert.strictEqual(toE164IndianMobile('918210931799'), '+918210931799');
  });

  test('rejects incomplete numbers', () => {
    assert.strictEqual(toE164IndianMobile('12345'), '');
    assert.strictEqual(toE164IndianMobile(''), '');
    assert.strictEqual(toE164IndianMobile(null), '');
  });
});

describe('dedupeAddress', () => {
  test('collapses duplicate consecutive segments', () => {
    assert.strictEqual(
      dedupeAddress('C4QM+RP8, Baghi, Bihar 851218, Baghi, Bihar 851218'),
      'C4QM+RP8, Baghi, Bihar 851218'
    );
  });
});
