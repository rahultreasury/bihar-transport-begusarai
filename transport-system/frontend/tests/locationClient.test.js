/**
 * Unit tests for src/lib/locationClient.js — the pure helpers behind the
 * Location Autocomplete system (query normalisation, session tokens, stale
 * request coordination, highlighting, and the booking integrity gate).
 *
 * Runs with `node --test` — no React, no network, no browser APIs required.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert';

import {
  LOCATION_MIN_QUERY_LENGTH,
  LOCATION_MAX_QUERY_LENGTH,
  normalizeLocationQuery,
  isLocationQueryLongEnough,
  createSessionToken,
  isSessionToken,
  tokenizeLocationQuery,
  highlightLocationText,
  createRequestCoordinator,
  isSamePlaceId,
  validateResolvedRoute,
  formatLocationDistance,
} from '../src/lib/locationClient.js';

describe('normalizeLocationQuery', () => {
  test('trims and collapses whitespace (case preserved; callers lowercase)', () => {
    assert.equal(normalizeLocationQuery('  Patna   '), 'Patna');
    assert.equal(normalizeLocationQuery('PATNA  bihar'), 'PATNA bihar');
  });

  test('strips control characters', () => {
    assert.equal(normalizeLocationQuery('pat\x01na\x1f'), 'patna');
    assert.equal(normalizeLocationQuery('\u007fpatna\u009f'), 'patna');
  });

  test('empty or non-string input normalises to empty string', () => {
    assert.equal(normalizeLocationQuery(''), '');
    assert.equal(normalizeLocationQuery(null), '');
    assert.equal(normalizeLocationQuery(undefined), '');
  });
});

describe('isLocationQueryLongEnough', () => {
  test('rejects queries shorter than 2 chars', () => {
    assert.equal(isLocationQueryLongEnough(''), false);
    assert.equal(isLocationQueryLongEnough(' '), false);
    assert.equal(isLocationQueryLongEnough('p'), false);
  });

  test('accepts 2+ chars after normalisation', () => {
    assert.equal(isLocationQueryLongEnough('pa'), true);
    assert.equal(isLocationQueryLongEnough('  pa  '), true);
  });
});

describe('session tokens', () => {
  test('createSessionToken returns a valid UUID v4', () => {
    const token = createSessionToken();
    assert.equal(isSessionToken(token), true);
  });

  test('consecutive tokens differ', () => {
    assert.notEqual(createSessionToken(), createSessionToken());
  });

  test('isSessionToken rejects invalid values', () => {
    assert.equal(isSessionToken('not-a-uuid'), false);
    assert.equal(isSessionToken(''), false);
    assert.equal(isSessionToken(null), false);
  });
});

describe('tokenizeLocationQuery', () => {
  test('splits and lowercases query tokens', () => {
    assert.deepEqual(tokenizeLocationQuery('Patna  Junction'), ['patna', 'junction']);
    assert.deepEqual(tokenizeLocationQuery(''), []);
  });
});

describe('highlightLocationText', () => {
  test('marks matching tokens and keeps the rest plain', () => {
    const segments = highlightLocationText('Patna Junction', 'patna');
    assert.deepEqual(segments, [
      { text: 'Patna', match: true },
      { text: ' Junction', match: false },
    ]);
  });

  test('concatenation of segments reconstructs the original text', () => {
    const segments = highlightLocationText('Visakhapatnam', 'patna');
    assert.equal(segments.map((s) => s.text).join(''), 'Visakhapatnam');
    assert.ok(segments.some((s) => s.match));
  });

  test('empty query returns a single plain segment', () => {
    assert.deepEqual(highlightLocationText('Patna', ''), [
      { text: 'Patna', match: false },
    ]);
    assert.deepEqual(highlightLocationText('', 'patna'), []);
  });
});

describe('createRequestCoordinator (stale-request coordination)', () => {
  test('a new begin() aborts the previous request and marks it stale', () => {
    const coordinator = createRequestCoordinator();
    const first = coordinator.begin();
    const second = coordinator.begin();

    assert.equal(first.isCurrent(), false);
    assert.equal(second.isCurrent(), true);
    assert.equal(first.signal.aborted, true);
    assert.equal(second.signal.aborted, false);
  });

  test('finish() only clears the active request when it is still current', () => {
    const coordinator = createRequestCoordinator();
    const first = coordinator.begin();
    const second = coordinator.begin();

    first.finish();
    assert.equal(coordinator.getActiveId(), 2);

    second.finish();
    assert.equal(coordinator.getActiveId(), 2); // still current until finished
  });

  test('abort() cancels the active request and bumps the sequence', () => {
    const coordinator = createRequestCoordinator();
    const first = coordinator.begin();
    coordinator.abort();

    assert.equal(first.signal.aborted, true);
    const next = coordinator.begin();
    assert.equal(next.isCurrent(), true);
  });
});

describe('isSamePlaceId', () => {
  test('compares trimmed place ids', () => {
    assert.equal(isSamePlaceId('abc', 'abc'), true);
    assert.equal(isSamePlaceId(' abc ', 'abc'), true);
    assert.equal(isSamePlaceId('abc', 'abd'), false);
    assert.equal(isSamePlaceId('', ''), false);
    assert.equal(isSamePlaceId(null, 'abc'), false);
  });
});

describe('validateResolvedRoute (booking integrity gate)', () => {
  const base = {
    pickupText: 'Patna',
    dropText: 'Muzaffarpur',
    pickupLocation: { placeId: 'P1', label: 'Patna', lat: 25.5941, lng: 85.1376 },
    dropLocation: { placeId: 'P2', label: 'Muzaffarpur', lat: 26.1209, lng: 85.3647 },
  };

  test('accepts two different verified locations', () => {
    assert.deepEqual(validateResolvedRoute(base), { ok: true });
  });

  test('blocks empty pickup', () => {
    assert.deepEqual(validateResolvedRoute({ ...base, pickupText: '' }), {
      ok: false, code: 'PICKUP_REQUIRED', field: 'pickup',
      message: 'Please select a pickup location from the suggestions.',
    });
  });

  test('blocks typed text without a verified selection (unverified pickup)', () => {
    assert.deepEqual(validateResolvedRoute({ ...base, pickupLocation: null }), {
      ok: false, code: 'PICKUP_UNVERIFIED', field: 'pickup',
      message: 'Please choose a pickup location from the suggestions so we can verify it.',
    });
  });

  test('blocks unverified drop', () => {
    assert.deepEqual(validateResolvedRoute({ ...base, dropLocation: null }), {
      ok: false, code: 'DROP_UNVERIFIED', field: 'drop',
      message: 'Please choose a drop location from the suggestions so we can verify it.',
    });
  });

  test('blocks the same placeId for pickup and drop', () => {
    assert.deepEqual(validateResolvedRoute({
      ...base,
      dropText: 'Patna',
      dropLocation: { placeId: 'P1', label: 'Patna', lat: 25.5941, lng: 85.1376 },
    }), {
      ok: false, code: 'SAME_LOCATION', field: 'drop',
      message: 'Pickup and drop cannot be the same place.',
    });
  });
});

describe('formatLocationDistance', () => {
  test('formats metres and kilometres', () => {
    assert.equal(formatLocationDistance(500), '500 m');
    assert.equal(formatLocationDistance(1500), '1.5 km');
    assert.equal(formatLocationDistance(null), '');
    assert.equal(formatLocationDistance(-1), '');
  });
});
