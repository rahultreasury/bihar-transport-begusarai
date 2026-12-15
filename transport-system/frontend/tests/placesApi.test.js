/**
 * Unit tests for src/services/placesApi.js — the typed client for the
 * /api/v1/places proxy.
 *
 * Runs with `node --test`. axios is stubbed so no real request is ever made
 * and no geo-provider key is needed.
 */

import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert';

import { placesHttp } from '../src/services/placesApi.js';
import {
  autocomplete,
  details,
  reverseGeocode,
  placesError,
} from '../src/services/placesApi.js';

const SESSION = '11111111-1111-4111-8111-111111111111';

let realGet;

afterEach(() => {
  if (realGet) {
    placesHttp.get = realGet;
    realGet = undefined;
  }
});

function stubGet(handler) {
  realGet = placesHttp.get;
  placesHttp.get = handler;
}

describe('placesApi autocomplete', () => {
  test('forwards q, sessionToken and optional coordinates to the backend', async () => {
    let capturedUrl, capturedParams;
    stubGet(async (url, config) => {
      capturedUrl = url;
      capturedParams = config.params;
      return { data: { suggestions: [], source: 'upstream' } };
    });

    const data = await autocomplete(
      { q: 'patna', sessionToken: SESSION, lat: 25.5941, lng: 85.1376 },
      undefined,
    );

    assert.equal(capturedUrl, '/v1/places/autocomplete');
    assert.equal(capturedParams.q, 'patna');
    assert.equal(capturedParams.sessionToken, SESSION);
    assert.equal(capturedParams.lat, 25.5941);
    assert.equal(capturedParams.lng, 85.1376);
    assert.equal(data.source, 'upstream');
  });

  test('omits lat/lng when coordinates are not provided', async () => {
    let capturedParams;
    stubGet(async (url, config) => {
      capturedParams = config.params;
      return { data: { suggestions: [], source: 'cache' } };
    });

    const data = await autocomplete({ q: 'patna', sessionToken: SESSION }, undefined);

    assert.equal(Object.prototype.hasOwnProperty.call(capturedParams, 'lat'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(capturedParams, 'lng'), false);
    assert.equal(data.source, 'cache');
  });

  test('passes an AbortSignal through so stale keystrokes can be cancelled', async () => {
    const controller = new AbortController();
    let capturedSignal;
    stubGet(async (url, config) => {
      capturedSignal = config.signal;
      return new Promise(() => {}); // never resolves on purpose
    });

    const promise = autocomplete({ q: 'patna', sessionToken: SESSION }, controller.signal);
    controller.abort();

    await assert.rejects(promise);
    assert.equal(capturedSignal, controller.signal);
  });
});

describe('placesApi details', () => {
  test('encodes placeId and forwards sessionToken', async () => {
    let capturedUrl, capturedParams;
    stubGet(async (url, config) => {
      capturedUrl = url;
      capturedParams = config.params;
      return { data: {
        location: { placeId: 'P1', label: 'Patna', city: 'Patna', state: 'Bihar', lat: 25.5941, lng: 85.1376 },
        source: 'upstream',
      } };
    });

    const data = await details('place/id with spaces', SESSION);
    assert.equal(capturedUrl, '/v1/places/details/place%2Fid%20with%20spaces');
    assert.equal(capturedParams.sessionToken, SESSION);
    assert.equal(data.location.placeId, 'P1');
    assert.equal(data.location.lat, 25.5941);
    assert.equal(data.location.state, 'Bihar');
  });
});

describe('placesApi reverseGeocode', () => {
  test('forwards coordinates for the "Use current location" flow', async () => {
    let capturedParams;
    stubGet(async (url, config) => {
      capturedParams = config.params;
      return { data: {
        location: { placeId: 'G1', label: 'Patna, Bihar', city: 'Patna', state: 'Bihar', lat: 25.5941, lng: 85.1376 },
        source: 'upstream',
      } };
    });

    const data = await reverseGeocode(25.5941, 85.1376, SESSION);
    assert.equal(capturedParams.lat, 25.5941);
    assert.equal(capturedParams.lng, 85.1376);
    assert.equal(data.location.city, 'Patna');
  });
});

describe('placesError', () => {
  test('normalises the standardised error envelope', () => {
    const error = {
      response: { status: 400, data: { error: { code: 'BAD_REQUEST', message: 'q is required', requestId: 'req-1' } } },
    };
    const err = placesError(error);
    assert.equal(err.message, 'q is required');
    assert.equal(err.cause.status, 400);
    assert.equal(err.cause.code, 'BAD_REQUEST');
    assert.equal(err.cause.requestId, 'req-1');
  });

  test('reports timeouts clearly', () => {
    const err = placesError({ _isTimeout: true, message: 'timeout' });
    assert.equal(err.message, 'Location search timed out. Please try again.');
  });

  test('reports network errors clearly', () => {
    const err = placesError({ _isNetworkError: true, code: 'ECONNREFUSED' });
    assert.equal(err.message, 'Location search is unavailable. Check your connection and try again.');
  });
});
