/**
 * Unit tests for src/utils/bookTransportQuery.js — the pure helpers behind
 * /book-transport URL hydration and derived distance/fare values.
 *
 * Covers the three navigation scenarios for the `distanceKm` TDZ/NaN crash:
 *   1. Direct navigation (no query params) — defaults, no throw.
 *   2. Deep link with vehicle + pickup/drop strings (and a coords variant) —
 *      vehicle preselected, distance resolves from sanitised inputs, fare
 *      label is valid, submission payload carries a finite-or-null distance.
 *   3. Malformed params (?distanceKm=abc&vehicle=unknown) — graceful default
 *      state, never NaN, never a crash.
 *
 * (Component mounting needs jsdom/Vitest, which this repo does not use; the
 * harness here is `node --test`. The TDZ ordering itself is guarded by
 * tests/bookTransportTdz.test.js.)
 */

import { test, describe } from 'node:test';
import assert from 'node:assert';

import {
  FARE_PENDING_LABEL,
  buildUrlResolvedLocation,
  getFareDisplay,
  parseBookTransportSearchParams,
  parseCoordinate,
  resolveVehicleParam,
  sanitizeDistanceKm,
  sanitizePriceRange,
} from '../src/utils/bookTransportQuery.js';
import { buildV1BookingPayload } from '../src/utils/bookingEnquiryPayload.js';

const fakeCatalogue = (id) => (id === 'truck-17ft' ? { id } : null);

describe('scenario 1: direct navigation, no query params', () => {
  test('empty params parse to safe defaults', () => {
    const parsed = parseBookTransportSearchParams('');
    assert.strictEqual(parsed.vehicle, '');
    assert.strictEqual(parsed.pickup, '');
    assert.strictEqual(parsed.drop, '');
    assert.strictEqual(parsed.distanceKm, null);
    assert.strictEqual(parsed.hasPickupCoords, false);
    assert.strictEqual(parsed.hasDropCoords, false);
  });

  test('distance stays a safe 0 while the route is pending', () => {
    assert.strictEqual(sanitizeDistanceKm(undefined), 0);
    assert.strictEqual(sanitizeDistanceKm(null), 0);
    assert.strictEqual(sanitizeDistanceKm(''), 0);
    assert.strictEqual(sanitizeDistanceKm(Number.NaN), 0);
  });

  test('fare shows the pending label, never ₹NaN', () => {
    const label = getFareDisplay({ distanceKm: 0, priceRange: null, routeResolved: false });
    assert.strictEqual(label, FARE_PENDING_LABEL);
    assert.ok(!label.includes('NaN'));
  });

  test('no URL-resolved locations without coordinates', () => {
    const parsed = parseBookTransportSearchParams(new URLSearchParams());
    assert.strictEqual(buildUrlResolvedLocation(parsed, 'pickup'), null);
    assert.strictEqual(buildUrlResolvedLocation(parsed, 'drop'), null);
  });
});

describe('scenario 2: deep-linked navigation', () => {
  const deepLink =
    '?vehicle=truck-17ft' +
    '&pickup=Patna+Junction%2C+Fraser+Road+Area%2C+Patna%2C+Bihar+800001' +
    '&drop=Baghi%2C+Bihar+851218';

  test('pre-selects the vehicle and carries pickup/drop strings', () => {
    const parsed = parseBookTransportSearchParams(deepLink);
    assert.strictEqual(parsed.vehicle, 'truck-17ft');
    assert.strictEqual(
      resolveVehicleParam(parsed.vehicle, fakeCatalogue),
      'truck-17ft'
    );
    assert.match(parsed.pickup, /^Patna Junction/);
    assert.strictEqual(parsed.drop, 'Baghi, Bihar 851218');
    // String-only deep link: no coords yet — the page geocodes these texts.
    assert.strictEqual(parsed.hasPickupCoords, false);
    assert.strictEqual(parsed.hasDropCoords, false);
    assert.strictEqual(parsed.distanceKm, null);
  });

  test('legacy vehicle types resolve to a representative fleet id', () => {
    assert.strictEqual(resolveVehicleParam('truck', () => null), 'truck-17ft');
    assert.strictEqual(resolveVehicleParam('tempo', () => null), 'tata-407-14ft');
  });

  test('coordinate-bearing deep link seeds resolved locations', () => {
    const parsed = parseBookTransportSearchParams(
      '?pickup=Patna%2C+Bihar+800001&pickupLat=25.5941&pickupLng=85.1376' +
        '&drop=Baghi%2C+Bihar+851218&dropLat=25.4193&dropLng=103.3579&distanceKm=142'
    );
    assert.strictEqual(parsed.hasPickupCoords, true);
    assert.strictEqual(parsed.hasDropCoords, true);
    assert.strictEqual(parsed.distanceKm, 142);

    const pickup = buildUrlResolvedLocation(parsed, 'pickup');
    assert.strictEqual(pickup.lat, 25.5941);
    assert.strictEqual(pickup.lng, 85.1376);
    assert.match(pickup.label, /^Patna/);
    assert.match(pickup.placeId, /^url-coords:/);

    const drop = buildUrlResolvedLocation(parsed, 'drop');
    assert.strictEqual(drop.lat, 25.4193);
    assert.strictEqual(drop.lng, 103.3579);
  });

  test('valid fare range displays once the route resolves', () => {
    const label = getFareDisplay({
      distanceKm: 142,
      priceRange: { min: 6390, max: 7810, label: '₹6,390 – ₹7,810' },
      routeResolved: true,
    });
    assert.strictEqual(label, '₹6,390 – ₹7,810');
  });

  test('submission payload distance is finite-or-null (idempotent POST body)', () => {
    const payload = buildV1BookingPayload({
      formData: {
        customer_name: 'Rahul Raj',
        customer_mobile: '8210931799',
        vehicle_type_required: 'truck-17ft',
        pickup_date: '2026-12-12',
        pickup_time: '09:30',
      },
      pickupLocation: { lat: 25.5941, lng: 85.1376 },
      dropLocation: { lat: 25.4193, lng: 103.3579 },
      distanceKm: sanitizeDistanceKm(142),
      customerName: 'Rahul Raj',
      customerMobile: '8210931799',
    });
    assert.strictEqual(payload.distanceKm, 142);
    assert.strictEqual(payload.pickupLat, 25.5941);
  });
});

describe('scenario 3: malformed query params degrade gracefully', () => {
  test('?distanceKm=abc never propagates NaN', () => {
    const parsed = parseBookTransportSearchParams('?distanceKm=abc&vehicle=unknown');
    assert.strictEqual(parsed.distanceKm, null);
    assert.strictEqual(sanitizeDistanceKm(parsed.distanceKm), 0);
    assert.strictEqual(sanitizeDistanceKm('abc'), 0);
    assert.strictEqual(sanitizeDistanceKm(-5), 0);
    assert.strictEqual(sanitizeDistanceKm('142.5'), 142.5);
  });

  test('unknown vehicle resolves to empty (caller defaults it)', () => {
    assert.strictEqual(resolveVehicleParam('unknown', () => null), '');
    assert.strictEqual(resolveVehicleParam('unknown', fakeCatalogue), '');
    assert.strictEqual(resolveVehicleParam('', fakeCatalogue), '');
    assert.strictEqual(resolveVehicleParam(undefined, fakeCatalogue), '');
  });

  test('non-numeric / out-of-range coordinates are discarded as pairs', () => {
    const parsed = parseBookTransportSearchParams(
      '?pickup=Patna&pickupLat=abc&pickupLng=999&dropLat=25.4&dropLng=85.1'
    );
    assert.strictEqual(parsed.pickupLat, null);
    assert.strictEqual(parsed.pickupLng, null);
    assert.strictEqual(parsed.hasPickupCoords, false);
    // Drop has coords but no label string -> cannot build a ResolvedLocation.
    assert.strictEqual(parsed.hasDropCoords, true);
    assert.strictEqual(buildUrlResolvedLocation(parsed, 'drop'), null);
  });

  test('parseCoordinate range-checks', () => {
    assert.strictEqual(parseCoordinate('25.5941', 'lat'), 25.5941);
    assert.strictEqual(parseCoordinate('999', 'lng'), null);
    assert.strictEqual(parseCoordinate('-999', 'lat'), null);
    assert.strictEqual(parseCoordinate('abc', 'lat'), null);
    assert.strictEqual(parseCoordinate('', 'lng'), null);
  });

  test('fare/sanitised ranges stay finite for garbage input', () => {
    assert.strictEqual(
      getFareDisplay({ distanceKm: Number.NaN, priceRange: null, routeResolved: true }),
      FARE_PENDING_LABEL
    );
    assert.strictEqual(
      getFareDisplay({ distanceKm: 'abc', priceRange: { label: '₹1 – ₹2' }, routeResolved: true }),
      FARE_PENDING_LABEL
    );
    assert.deepStrictEqual(sanitizePriceRange({ min: 'x', max: Number.NaN }), { min: 0, max: 0 });
    assert.deepStrictEqual(sanitizePriceRange({ min: 100, max: 200 }), { min: 100, max: 200 });
  });

  test('payload builder maps a NaN distance to null, not NaN/0', () => {
    const payload = buildV1BookingPayload({
      formData: {
        customer_name: 'Rahul Raj',
        customer_mobile: '8210931799',
        vehicle_type_required: 'truck-17ft',
        pickup_date: '2026-12-12',
        pickup_time: '09:30',
      },
      pickupLocation: { lat: 25.5941, lng: 85.1376 },
      dropLocation: { lat: 25.4193, lng: 103.3579 },
      distanceKm: Number.NaN,
      customerName: 'Rahul Raj',
      customerMobile: '8210931799',
    });
    assert.strictEqual(payload.distanceKm, null);
  });
});
