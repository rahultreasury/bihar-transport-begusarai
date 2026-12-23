/**
 * tests/enquiryNoTripHireRoute.test.js
 * ---------------------------------------------------------------------------
 * BEFORE THE CUSTOMER ACCEPTS THERE IS NO TRIP — SO THERE MUST BE NO TRIP URL.
 *
 * THE BUG THIS PINS
 *   `describeHireAssignment` builds its navigation target with
 *   `hireRouteFor(assignment.trip_id)`. An enquiry that has only been sent a
 *   quote has `trip_id === null`, so `hireRouteFor` produced
 *   `/admin/trips//vehicle`. React Router collapses the empty segment and reads
 *   `tripId = "vehicle"`, so the workspace asked `GET /api/trips/vehicle` and the
 *   API answered HTTP 400 "Invalid trip ID".
 *
 *   Two rules follow, and both are asserted here against the REAL module the
 *   browser runs:
 *     1. `hireRouteFor` returns null for anything that is not a real trip id.
 *     2. `handoffStage` never reports a post-reservation stage while nothing is
 *        reserved — `AWAITING_CUSTOMER_ACCEPTANCE` alone must not imply the
 *        vehicle and driver are held.
 *
 * LOCAL ONLY.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  HIRE_STATE,
  HANDOFF_STAGE,
  buildTripPath,
  buildVehicleHirePath,
  canFinalizeQuote,
  describeHireAssignment,
  handoffStage,
  hireRouteFor,
  normalizeTripId,
} from '../src/components/admin-premium/enquiries/hireHandoff.js';

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const read = (rel) => readFileSync(path.join(SRC, rel), 'utf8');

test('hireRouteFor returns null when there is no trip id', () => {
  assert.equal(hireRouteFor(null), null);
  assert.equal(hireRouteFor(undefined), null);
  assert.equal(hireRouteFor(''), null);
});

test('hireRouteFor refuses a non-numeric trip id instead of building a dead URL', () => {
  // "vehicle" is exactly what React Router extracted from `/admin/trips//vehicle`.
  assert.equal(hireRouteFor('vehicle'), null);
  assert.equal(hireRouteFor('abc'), null);
  assert.equal(hireRouteFor('1638abc'), null);
});

test('hireRouteFor still builds the Trip workspace for a real trip', () => {
  assert.equal(hireRouteFor(1638), '/admin/trips/1638/vehicle-hire');
  assert.equal(hireRouteFor('1638'), '/admin/trips/1638/vehicle-hire');
  assert.equal(hireRouteFor(1638, { edit: true }), '/admin/trips/1638/vehicle-hire?edit=1');
});

test('buildVehicleHirePath is strict about real positive-integer trip ids', () => {
  for (const [valid, expected] of [
    [1, '1'],
    [1638, '1638'],
    ['1638', '1638'],
    [' 1638 ', '1638'],
  ]) {
    assert.equal(normalizeTripId(valid), expected);
    assert.equal(buildVehicleHirePath(valid), `/admin/trips/${expected}/vehicle-hire`);
  }
  assert.equal(buildVehicleHirePath(1638, { edit: true }), '/admin/trips/1638/vehicle-hire?edit=1');
  for (const bad of [
    null,
    undefined,
    '',
    '   ',
    0,
    '0',
    -4,
    '-4',
    1.5,
    '1.5',
    ':tripId',
    '/admin/trips/:tripId/vehicle-hire',
    'undefined',
    'null',
    '1638abc',
    '1638/vehicle',
    ['1638'],
    { trip_id: 1638 },
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    assert.equal(normalizeTripId(bad), null, `normalizeTripId(${String(bad)})`);
    assert.equal(buildVehicleHirePath(bad), null, `buildVehicleHirePath(${String(bad)})`);
  }
  assert.equal(buildTripPath(':tripId'), null);
  assert.equal(buildTripPath(0), null);
  assert.equal(buildTripPath(42), '/admin/trips/42');
});

test('the legacy /vehicle redirect no longer interpolates a literal :tripId', () => {
  const app = read('App.jsx');
  assert.doesNotMatch(app, /<Navigate to="\/admin\/trips\/:tripId\/vehicle-hire"/);
  assert.match(app, /function LegacyVehicleHireRedirect\(\)/);
  assert.match(app, /buildVehicleHirePath\(tripId\)/);
  assert.match(app, /LegacyVehicleHireRedirect/);
});

test('the enquiry drawer opens a validated real trip, never bookingId on the overview', () => {
  const page = read('pages/AdminEnquiries.jsx');
  assert.doesNotMatch(page, /\/admin\/vehicle-hire\?bookingId=/);
  assert.match(page, /buildVehicleHirePath\(row\.trip_id\)/);
  assert.match(page, /vehicleHireAPI\.getAssignmentByBooking/);
  assert.match(page, /vehicleHireAPI\.provision/);
});

test('the hire page validates tripId before the workspace can call getContext', () => {
  const page = read('pages/AdminVehicleHire.jsx');
  const workspace = read('components/admin-premium/trips/process/VehicleHireWorkspace.jsx');
  assert.match(page, /normalizeTripId\(tripId\)/);
  assert.match(workspace, /normalizeTripId\(tripId\)/);
  assert.match(workspace, /buildVehicleHirePath\(canonicalTripId/);
  assert.match(workspace, /Back to Vehicle Hire/);
  assert.match(workspace, /navigate\('\/admin\/vehicle-hire'\)/);
});

test('describeHireAssignment yields NO route when the assignment has no trip', () => {
  const view = describeHireAssignment(null);
  assert.equal(view.tripId, null);
  assert.equal(view.route, null, 'no trip means no trip URL — never /admin/trips//vehicle');

  const waiting = describeHireAssignment({ hire_status: 'WAITING_FOR_VEHICLE' });
  assert.equal(waiting.route, null);
});

test('a quote that was sent does NOT imply the resources are held', () => {
  // EXACTLY enquiry 5549: quote sent, nothing reserved, no trip.
  const stage = handoffStage({
    assignment: null,
    enquiryStatus: 'AWAITING_CUSTOMER_ACCEPTANCE',
  });
  assert.equal(
    stage,
    HANDOFF_STAGE.NEED_RESOURCES,
    'with nothing reserved the operator must still be offered the reservation action',
  );
});

test('a reservation that IS held does advance to QUOTE_SENT', () => {
  const stage = handoffStage({
    assignment: { hire_status: HIRE_STATE.VEHICLE_ASSIGNED },
    enquiryStatus: 'AWAITING_CUSTOMER_ACCEPTANCE',
  });
  assert.equal(stage, HANDOFF_STAGE.QUOTE_SENT);
});

test('customer commitment still wins regardless of assignment', () => {
  const stage = handoffStage({
    assignment: { hire_status: HIRE_STATE.VEHICLE_HIRED },
    enquiryStatus: 'CUSTOMER_ACCEPTED',
  });
  assert.equal(stage, HANDOFF_STAGE.CONFIRMED);
});

test('canFinalizeQuote refuses a quote with no vehicle or driver', () => {
  const none = canFinalizeQuote({ assignment: null, finalPrice: 6000 });
  assert.equal(none.allowed, false, 'a price alone must not be sendable without resources');

  const noDriver = canFinalizeQuote({
    assignment: { vehicle: { vehicle_number: 'BR04EF9012' } },
    finalPrice: 6000,
  });
  assert.equal(noDriver.allowed, false);

  const both = canFinalizeQuote({
    assignment: {
      vehicle: { vehicle_number: 'BR04EF9012' },
      driver: { driver_name: 'Raj Kumar' },
    },
    finalPrice: 6000,
  });
  assert.equal(both.allowed, true);
});
