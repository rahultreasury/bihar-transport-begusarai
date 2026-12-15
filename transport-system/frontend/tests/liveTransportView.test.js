/**
 * Unit tests for src/services/liveTransportView.js — the pure adapter that
 * normalizes either the public TrackingDetailDTO or the TransportRequest
 * DTO into the view model consumed by <LiveTransportStatusView />.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert';

import {
  toLiveViewModel,
  mergeDisplaySteps,
  maskCustomerName,
  maskCustomerPhone,
} from '../src/services/liveTransportView.js';

describe('toLiveViewModel — public TrackingDetailDTO', () => {
  test('pre-confirmation: amber pill, REQUEST RECEIVED, 7 merged steps', () => {
    const vm = toLiveViewModel({
      referenceCode: 'BTB-482915',
      currentStage: 'REQUEST_RECEIVED',
      isConfirmedBooking: false,
      route: {
        pickupLabel: 'Begusarai',
        dropLabel: 'Patna',
        distanceKm: 142,
        pickupLat: 25.41,
        pickupLng: 103.35,
      },
      shipment: { vehicleType: 'Tata 407 (14 ft)', materialGoods: 'Steel rods', approxWeight: '12 Tonnes' },
      quote: { status: 'PENDING', amountInr: null },
      vehicleAndDriver: { assigned: false },
      timeline: [
        { stage: 'REQUEST_RECEIVED', label: 'Request Received', state: 'CURRENT', timestamp: '2026-12-09T09:00:00Z' },
        { stage: 'UNDER_REVIEW', label: 'Under Review', state: 'UPCOMING' },
      ],
    });

    assert.strictEqual(vm.referenceCode, 'BTB-482915');
    assert.strictEqual(vm.pillLabel, 'REQUEST RECEIVED');
    assert.strictEqual(vm.pillTone, 'amber');
    assert.strictEqual(vm.isConfirmedBooking, false);
    assert.strictEqual(vm.pickupLabel, 'Begusarai');
    assert.strictEqual(vm.steps.length, 7);
    assert.strictEqual(vm.steps[0].state, 'CURRENT');
    assert.strictEqual(vm.steps[0].timestamp, '2026-12-09T09:00:00Z');
  });

  test('confirmed with vehicle: emerald pill and assigned headline', () => {
    const vm = toLiveViewModel({
      requestCode: 'BTB-482915',
      currentStage: 'VEHICLE_ASSIGNED',
      isConfirmedBooking: true,
      route: { pickupLabel: 'Begusarai', dropLabel: 'Patna' },
      quote: { status: 'CONFIRMED', amountInr: 18500 },
      vehicleAndDriver: {
        assigned: true,
        vehicleNumber: 'BR09AB1234',
        driverName: 'Suresh Kumar',
        driverPhone: '+919876543210',
      },
      timeline: [
        { stage: 'REQUEST_RECEIVED', state: 'COMPLETED' },
        { stage: 'QUOTE_PREPARED', state: 'COMPLETED' },
        { stage: 'QUOTE_SENT', state: 'COMPLETED' },
        { stage: 'CUSTOMER_ACCEPTED', state: 'COMPLETED' },
        { stage: 'CONFIRMED', state: 'COMPLETED', timestamp: '2026-12-09T10:00:00Z' },
        { stage: 'VEHICLE_ASSIGNED', state: 'CURRENT' },
      ],
    });

    assert.strictEqual(vm.referenceCode, 'BTB-482915');
    assert.strictEqual(vm.pillTone, 'emerald');
    assert.strictEqual(vm.pillLabel, 'VEHICLE ASSIGNED');
    assert.match(vm.headline, /vehicle assigned/);
    assert.strictEqual(vm.vehicleAndDriver.vehicleNumber, 'BR09AB1234');
    assert.strictEqual(vm.quote.amountInr, 18500);
    // Quote group collapses to COMPLETED once all three members complete.
    const quoteStep = vm.steps.find((s) => s.key === 'quote');
    assert.strictEqual(quoteStep.state, 'COMPLETED');
    assert.strictEqual(quoteStep.label, 'Quote & Confirmation');
  });

  test('cancelled: red pill', () => {
    const vm = toLiveViewModel({
      referenceCode: 'BTB-111111',
      currentStage: 'CANCELLED',
      isConfirmedBooking: false,
      route: {},
      timeline: [],
    });
    assert.strictEqual(vm.pillTone, 'red');
    assert.strictEqual(vm.cancelled, true);
  });
});

describe('toLiveViewModel — TransportRequest DTO', () => {
  test('maps v1 fields, masks PII, aliases referenceCode', () => {
    const vm = toLiveViewModel({
      referenceCode: 'BTB-777777',
      status: 'BOOKING_CONFIRMED',
      customerName: 'Rahul Raj Kumar',
      customerPhone: '+918210931799',
      pickupAddress: 'Begusarai, Bihar',
      dropAddress: 'Patna, Bihar',
      distanceKm: 142,
      pickupLat: 25.41,
      pickupLng: 103.35,
      dropLat: 25.59,
      dropLng: 85.13,
      vehicleType: 'Tata 407 (14 ft)',
      materialGoods: 'Steel rods',
      quotedAmountInr: 18500,
      assignedVehicleNumber: 'BR09AB1234',
      assignedDriverName: 'Suresh Kumar',
      timeline: [
        { stage: 'REQUEST_RECEIVED', title: 'Request Received', completed: true, occurredAt: '2026-12-09T09:00:00Z' },
        { stage: 'BOOKING_CONFIRMED', title: 'Booking Confirmed', active: true },
      ],
    });

    assert.strictEqual(vm.referenceCode, 'BTB-777777');
    assert.strictEqual(vm.stage, 'CONFIRMED');
    assert.strictEqual(vm.isConfirmedBooking, true);
    assert.strictEqual(vm.pillTone, 'emerald');
    assert.strictEqual(vm.pickupLabel, 'Begusarai, Bihar');
    assert.strictEqual(vm.customerName, 'Rahul K.');
    assert.strictEqual(vm.customerPhoneMasked, '+91 ******1799');
    assert.strictEqual(vm.quote.amountInr, 18500);
    assert.strictEqual(vm.vehicleAndDriver.vehicleNumber, 'BR09AB1234');
    const confirmedStep = vm.steps.find((s) => s.key === 'confirmed');
    assert.strictEqual(confirmedStep.state, 'CURRENT');
  });

  test('returns null for empty input', () => {
    assert.strictEqual(toLiveViewModel(null), null);
    assert.strictEqual(toLiveViewModel(undefined), null);
    assert.strictEqual(toLiveViewModel('BTB-482915'), null);
  });
});

describe('mergeDisplaySteps', () => {
  test('CURRENT wins over COMPLETED within a group', () => {
    const steps = mergeDisplaySteps([
      { stage: 'QUOTE_PREPARED', state: 'COMPLETED', timestamp: '2026-12-09T09:30:00Z' },
      { stage: 'QUOTE_SENT', state: 'CURRENT' },
    ]);
    const quote = steps.find((s) => s.key === 'quote');
    assert.strictEqual(quote.state, 'CURRENT');
    assert.strictEqual(quote.timestamp, '2026-12-09T09:30:00Z');
  });

  test('empty timeline yields all UPCOMING steps', () => {
    const steps = mergeDisplaySteps([]);
    assert.strictEqual(steps.length, 7);
    assert.ok(steps.every((s) => s.state === 'UPCOMING'));
  });
});

describe('masking helpers', () => {
  test('maskCustomerName keeps first name + last initial', () => {
    assert.strictEqual(maskCustomerName('Rahul Raj'), 'Rahul R.');
    assert.strictEqual(maskCustomerName('  Madan  '), 'Madan.');
    assert.strictEqual(maskCustomerName(''), '');
  });

  test('maskCustomerPhone keeps only last 4 digits', () => {
    assert.strictEqual(maskCustomerPhone('+91 82109 31799'), '+91 ******1799');
    assert.strictEqual(maskCustomerPhone('123'), '');
    assert.strictEqual(maskCustomerPhone(null), '');
  });
});
