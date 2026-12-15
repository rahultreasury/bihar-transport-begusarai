/**
 * Unit tests for src/utils/confirmedBooking.js — the pure view-model behind
 * /booking/confirmed/:id.
 *
 * These tests pin the two things the page must never get wrong:
 *   1. ONE lifecycle id across enquiry → quote → booking (no second ID).
 *   2. Money and statuses only from real server payloads — a missing quote
 *      stays missing, and a payment is never assumed to be Paid.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert';

import {
  CONFIRMED_LIFECYCLE_STAGES,
  buildConfirmedBookingView,
  isConfirmedLifecycleStatus,
  resolveLifecycleStage,
  stageState,
} from '../src/utils/confirmedBooking.js';

const confirmedEnquiry = {
  enquiry_id: 507,
  reference_code: 'BTB-2507',
  enquiry_number: 'BTB-2507',
  status: 'CONFIRMED',
  progress_stage: 'CONFIRMED',
  booking: {
    booking_id: 91,
    booking_number: 'BK-91',
    reference_code: 'BTB-2507',
    status: 'confirmed',
  },
  route: {
    pickup_location: 'Begusarai',
    pickup_address: 'Main Road, Begusarai, Bihar',
    pickup_latitude: 25.4167,
    pickup_longitude: 86.1333,
    drop_location: 'Patna',
    drop_address: 'Fraser Road, Patna, Bihar',
    drop_latitude: 25.5941,
    drop_longitude: 85.1376,
    distance_km: 142,
  },
  shipment: {
    material: 'Steel rods',
    quantity: 12,
    quantity_unit: 'Tonnes',
    weight: null,
    weight_unit: null,
    goods_category: 'Industrial',
    fragile: false,
    special_instructions: 'Call the consignee before arrival',
  },
  customer: { name: 'Rahul Raj', mobile: '9876543210', email: 'rahul@example.com' },
  schedule: { pickup_date: '2026-12-12T00:00:00.000Z', pickup_time: '10:00:00' },
  assignment: {
    vehicle_assigned: true,
    driver_assigned: true,
    vehicle_number: 'BR09AB1234',
    vehicle_type: 'Tata 407 (14 ft)',
    vehicle_capacity_kg: 7500,
    vehicle_body_type: 'Open body',
    driver_name: 'Suresh Kumar',
    driver_verified: true,
    driver_rating: 4.8,
    driver_total_deliveries: 620,
    assigned_at: '2026-12-10T09:00:00.000Z',
  },
  timeline: {
    created_at: '2026-12-09T08:00:00.000Z',
    accepted_at: '2026-12-09T10:00:00.000Z',
    confirmed_at: '2026-12-09T10:00:01.000Z',
  },
  events: [
    {
      id: 1,
      type: 'CUSTOMER_ACCEPTED',
      message: 'Quote accepted by customer',
      created_at: '2026-12-09T10:00:00.000Z',
    },
  ],
};

const persistedQuotation = {
  quotation_number: 'BTB-2507',
  status: 'CONVERTED',
  rate_type: 'FIXED',
  rate: 17000,
  freight: 17000,
  total_freight: 17000,
  gst_type: 'RCM',
  gst_percentage: 5,
  gst_amount: 850,
  total_additional_charges: 500,
  additional_charges_tax: 0,
  total_billing_amount: 18500,
  payment_schedule_type: 'BOOKING_ADVANCE_BALANCE',
  payment_schedule_label: 'Booking Advance + Balance',
  milestones: [
    {
      due_point: 'Booking Advance',
      amount_type: 'FIXED',
      amount_value: 5000,
      computed_amount: 5000,
    },
    {
      due_point: 'Balance at Unloading',
      amount_type: 'FIXED',
      amount_value: 13500,
      computed_amount: 13500,
    },
  ],
  additional_charges: [
    {
      charges_name: 'Loading assistance',
      rate: 500,
      quantity: 1,
      quantity_unit: 'trip',
      tax_rate: null,
      total: 500,
    },
  ],
  confirmed_at: '2026-12-09T10:00:00.000Z',
};

const liveTracking = {
  requestId: 'BTB-2507',
  referenceCode: 'BTB-2507',
  currentStage: 'VEHICLE_ASSIGNED',
  rawStatus: 'VEHICLE_ASSIGNED',
  isConfirmedBooking: true,
  route: {
    pickupLabel: 'Main Road, Begusarai, Bihar',
    dropLabel: 'Fraser Road, Patna, Bihar',
    distanceKm: 142,
    pickupDate: '2026-12-12T00:00:00.000Z',
    pickupTime: '10:00:00',
    pickupLat: 25.4167,
    pickupLng: 86.1333,
    dropLat: 25.5941,
    dropLng: 85.1376,
  },
  quote: { status: 'ACCEPTED', amountInr: 18500 },
  vehicleAndDriver: {
    assigned: true,
    vehicleType: 'Tata 407 (14 ft)',
    vehicleNumber: 'BR09AB1234',
    driverName: 'Suresh Kumar',
    driverPhone: '+919876543210',
  },
  timeline: [
    {
      stage: 'REQUEST_RECEIVED',
      label: 'Request Received',
      state: 'COMPLETED',
      timestamp: '2026-12-09T08:00:00.000Z',
    },
    {
      stage: 'CONFIRMED',
      label: 'Booking Confirmed',
      state: 'COMPLETED',
      timestamp: '2026-12-09T10:00:00.000Z',
    },
    {
      stage: 'VEHICLE_ASSIGNED',
      label: 'Vehicle Assigned',
      state: 'CURRENT',
      timestamp: '2026-12-10T09:00:00.000Z',
    },
  ],
  updatedAt: '2026-12-10T09:00:00.000Z',
};

describe('confirmedBooking — unified lifecycle identity', () => {
  test('the enquiry reference_code wins over every other identifier', () => {
    const view = buildConfirmedBookingView({
      fallbackId: '999',
      enquiry: confirmedEnquiry,
      quotation: persistedQuotation,
      tracking: { ...liveTracking, requestId: 'BTB-DIFFERENT' },
    });

    assert.strictEqual(view.bookingId, 'BTB-2507');
  });

  test('without an enquiry the public tracking requestId is the same single ID', () => {
    const view = buildConfirmedBookingView({
      fallbackId: 'BTB-9901',
      tracking: {
        ...liveTracking,
        requestId: 'BTB-9901',
        referenceCode: 'BTB-9901',
        route: { ...liveTracking.route },
      },
    });

    assert.strictEqual(view.bookingId, 'BTB-9901');
  });
});

describe('confirmedBooking — stage resolution', () => {
  test('CONFIRMED + accepted quote opens on the Vehicle stage', () => {
    const view = buildConfirmedBookingView({
      fallbackId: 'BTB-2507',
      enquiry: confirmedEnquiry,
      quotation: persistedQuotation,
      tracking: liveTracking,
    });

    assert.strictEqual(view.lifecycleIndex, 3);
    assert.strictEqual(CONFIRMED_LIFECYCLE_STAGES[view.lifecycleIndex].key, 'vehicle');
    assert.strictEqual(view.isConfirmed, true);
  });

  test('a tracking stage further than the enquiry wins (max progress)', () => {
    const stage = resolveLifecycleStage({
      enquiry: { status: 'CONFIRMED' },
      tracking: { currentStage: 'IN_TRANSIT' },
    });

    assert.strictEqual(stage.index, 6);
  });

  test('a pre-confirmation quote is not reported as confirmed', () => {
    const view = buildConfirmedBookingView({
      fallbackId: 'BTB-2507',
      tracking: {
        ...liveTracking,
        currentStage: 'QUOTE_SENT',
        rawStatus: 'QUOTE_SENT',
        isConfirmedBooking: false,
        quote: { status: 'SENT', amountInr: 18500 },
      },
    });

    assert.strictEqual(view.lifecycleIndex, 1);
    assert.strictEqual(view.isConfirmed, false);
  });

  test('the confirmed-status set covers every post-booking lifecycle status', () => {
    for (const status of [
      'CONFIRMED',
      'VEHICLE_HIRED',
      'LOADING',
      'DISPATCHED',
      'IN_TRANSIT',
      'DELIVERED',
      'POD_UPLOADED',
      'COMPLETED',
      'CUSTOMER_ACCEPTED',
    ]) {
      assert.strictEqual(isConfirmedLifecycleStatus(status), true, status);
    }
    assert.strictEqual(isConfirmedLifecycleStatus('QUOTE_SENT'), false);
    assert.strictEqual(isConfirmedLifecycleStatus('CANCELLED'), false);
  });

  test('stageState handles CURRENT / COMPLETED / UPCOMING and a finished trip', () => {
    assert.strictEqual(stageState(1, 3), 'COMPLETED');
    assert.strictEqual(stageState(3, 3), 'CURRENT');
    assert.strictEqual(stageState(5, 3), 'UPCOMING');
    assert.strictEqual(stageState(5, 3, true), 'COMPLETED');
  });
});

describe('confirmedBooking — real commercial values only', () => {
  test('persisted quotation drives price, GST mode and payment schedule', () => {
    const view = buildConfirmedBookingView({
      fallbackId: 'BTB-2507',
      enquiry: confirmedEnquiry,
      quotation: persistedQuotation,
      tracking: liveTracking,
    });

    assert.strictEqual(view.commercial.finalPrice, 18500);
    assert.strictEqual(view.commercial.finalPriceLabel, '₹18,500');
    assert.strictEqual(view.commercial.gstMode, 'RCM');
    assert.strictEqual(view.commercial.gstPercentage, 5);
    assert.strictEqual(view.commercial.gstAmount, 850);
    assert.strictEqual(view.commercial.quoteRef, 'BTB-2507');
    assert.strictEqual(view.commercial.schedule.length, 2);
    assert.deepStrictEqual(
      view.commercial.schedule.map((row) => row.label),
      ['Booking Advance', 'Balance at Unloading']
    );
    // No payment has been recorded, so nothing may claim it is Paid.
    assert.strictEqual(view.commercial.paymentStatus, 'Pending');
    assert.strictEqual(view.commercial.paymentTone, 'amber');
    assert.ok(view.commercial.schedule.every((row) => row.status === 'Pending'));
  });

  test('a missing quotation never invents a price or a paid status', () => {
    const view = buildConfirmedBookingView({
      fallbackId: 'BTB-2507',
      enquiry: {
        ...confirmedEnquiry,
        pricing: { final_quoted_price: null, price_status: 'QUOTE_SENT' },
      },
    });

    assert.strictEqual(view.commercial.finalPrice, null);
    assert.strictEqual(view.commercial.finalPriceLabel, '—');
    assert.strictEqual(view.commercial.paymentStatus, 'Pending');
    assert.deepStrictEqual(view.commercial.schedule, []);
  });

  test('public-only fallback still shows the real tracked amount and one honest milestone', () => {
    const view = buildConfirmedBookingView({
      fallbackId: 'BTB-9901',
      tracking: {
        ...liveTracking,
        requestId: 'BTB-9901',
        referenceCode: 'BTB-9901',
        quote: { status: 'ACCEPTED', amountInr: 21500 },
      },
    });

    assert.strictEqual(view.commercial.finalPrice, 21500);
    assert.strictEqual(view.commercial.schedule.length, 1);
    assert.strictEqual(view.commercial.schedule[0].status, 'Pending');
    // The quotation number is the lifecycle code for this enquiry, so the
    // banner always has a real Quotation Ref even without the persisted row.
    assert.strictEqual(view.commercial.quoteRef, 'BTB-9901');
  });
});

describe('confirmedBooking — assignment, cargo and documents', () => {
  test('flat customer assignment fields populate vehicle / captain without a driver phone', () => {
    const view = buildConfirmedBookingView({
      fallbackId: 'BTB-2507',
      enquiry: confirmedEnquiry,
      quotation: persistedQuotation,
      tracking: liveTracking,
    });

    assert.strictEqual(view.vehicle.assigned, true);
    assert.strictEqual(view.vehicle.vehicleNumber, 'BR09AB1234');
    assert.strictEqual(view.vehicle.vehicleType, 'Tata 407 (14 ft)');
    assert.strictEqual(view.vehicle.capacityKg, 7500);
    assert.strictEqual(view.vehicle.driverName, 'Suresh Kumar');
    assert.strictEqual(view.vehicle.driverVerified, true);
    // The public tracking DTO released a number, so the page may use it.
    assert.strictEqual(view.vehicle.driverPhone, '+919876543210');
  });

  test('cargo reflects the customer payload and keeps masked names honest', () => {
    const view = buildConfirmedBookingView({
      fallbackId: 'BTB-9901',
      tracking: {
        ...liveTracking,
        requestId: 'BTB-9901',
        referenceCode: 'BTB-9901',
        customerName: 'Rahul R.',
        customerPhoneMasked: '+91 ******3210',
        shipment: { materialGoods: 'Steel rods', approxWeight: '12 Tonnes' },
      },
    });

    assert.strictEqual(view.cargo.material, 'Steel rods');
    assert.strictEqual(view.cargo.weightLabel, '12 Tonnes');
    assert.strictEqual(view.customer.name, 'Rahul R.');
    assert.strictEqual(view.customer.phone, '+91 ******3210');
    assert.strictEqual(view.customer.fullNameVisible, false);
  });

  test('document gates follow the lifecycle stage', () => {
    const atVehicle = buildConfirmedBookingView({
      fallbackId: 'BTB-2507',
      enquiry: confirmedEnquiry,
      quotation: persistedQuotation,
      tracking: liveTracking,
    });
    assert.strictEqual(atVehicle.documents.lr.unlocked, false);
    assert.strictEqual(atVehicle.documents.pod.unlocked, false);
    assert.strictEqual(atVehicle.documents.quotation.available, true);

    const inTransit = buildConfirmedBookingView({
      fallbackId: 'BTB-2507',
      enquiry: confirmedEnquiry,
      quotation: persistedQuotation,
      tracking: {
        ...liveTracking,
        currentStage: 'IN_TRANSIT',
        timeline: liveTracking.timeline,
      },
    });
    assert.strictEqual(inTransit.documents.lr.unlocked, true);
    assert.strictEqual(inTransit.documents.pod.unlocked, false);

    const delivered = buildConfirmedBookingView({
      fallbackId: 'BTB-2507',
      enquiry: confirmedEnquiry,
      quotation: persistedQuotation,
      tracking: { ...liveTracking, currentStage: 'DELIVERED' },
    });
    assert.strictEqual(delivered.documents.pod.unlocked, true);
  });

  test('stage timestamps and the activity feed use real event times', () => {
    const view = buildConfirmedBookingView({
      fallbackId: 'BTB-2507',
      enquiry: confirmedEnquiry,
      quotation: persistedQuotation,
      tracking: liveTracking,
    });

    assert.strictEqual(view.stageTimestamps.confirmed, '2026-12-09T10:00:00.000Z');
    assert.strictEqual(view.stageTimestamps.vehicle, '2026-12-10T09:00:00.000Z');
    assert.ok(view.activity.some((item) => item.label === 'Quote accepted by customer'));
    assert.ok(view.activity.some((item) => item.label === 'Vehicle Assigned'));
    // The enquiry timeline and the public timeline describe the same request;
    // it must appear once, not once per source.
    assert.strictEqual(
      view.activity.filter((item) => item.label === 'Request Received').length,
      1
    );
    // Newest first.
    assert.ok(
      new Date(view.activity[0].timestamp) >=
        new Date(view.activity[view.activity.length - 1].timestamp)
    );
  });
});
