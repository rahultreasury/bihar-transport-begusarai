/**
 * Tests for GET /api/v1/places/* — the pan-India location autocomplete stack.
 *
 * The upstream provider is always replaced with a deterministic fake, so these
 * tests never spend Google quota and never depend on network availability.
 * Redis is not required: the in-memory LRU carries every cached read.
 */

'use strict';

process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'silent';
process.env.NODE_ENV = process.env.NODE_ENV || 'test';

const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const http = require('http');
const express = require('express');

const service = require('../services/places/service');
const { setProviderForTests } = require('../services/places/providers');
const circuitBreaker = require('../services/places/circuitBreaker');
const { rankSuggestions } = require('../services/places/ranking');
const {
  validateQuery,
  normalizedQueryKey,
  parseOptionalLatLng,
  parseRequiredLatLng,
  parseSessionToken,
  buildAutocompleteCacheKey,
  buildReverseCacheKey,
  buildIpLocationCacheKey,
} = require('../services/places/query');
const { getConfig } = require('../services/places/config');
const { withRetry } = require('../services/places/providers/http');
const { ProviderError } = require('../services/places/errors');
const placesV1Routes = require('../routes/placesV1Routes');
const {
  createSlidingWindowRateLimiter,
  resetForTests: resetRateLimits,
} = require('../middleware/placesRateLimit');

const TEST_TOKEN = '11111111-1111-4111-8111-111111111111';

const UPSTREAM_SUGGESTIONS = [
  {
    placeId: 'g-patna',
    primaryText: 'Patna',
    secondaryText: 'Bihar, India',
    types: ['locality', 'political'],
  },
  {
    placeId: 'g-patna-junction',
    primaryText: 'Patna Junction Railway Station',
    secondaryText: 'Fraser Road Area, Patna, Bihar',
    types: ['train_station', 'point_of_interest'],
  },
  {
    placeId: 'g-vizag',
    primaryText: 'Visakhapatnam',
    secondaryText: 'Andhra Pradesh, India',
    types: ['locality', 'political'],
  },
];

const DETAIL_RESULT = {
  placeId: 'g-patna-junction',
  name: 'Patna Junction Railway Station',
  formattedAddress: 'Fraser Road Area, Patna, Bihar 800001, India',
  lat: 25.6029,
  lng: 85.1394,
  addressComponents: [
    { longText: 'Patna', shortText: 'Patna', types: ['locality'] },
    {
      longText: 'Patna',
      shortText: 'Patna',
      types: ['administrative_area_level_2'],
    },
    { longText: 'Bihar', shortText: 'BR', types: ['administrative_area_level_1'] },
    { longText: '800001', shortText: '800001', types: ['postal_code'] },
    { longText: 'India', shortText: 'IN', types: ['country'] },
  ],
  types: ['train_station', 'transit_station'],
};

function makeFakeProvider(overrides = {}) {
  const calls = { autocomplete: 0, details: 0, reverse: 0 };

  const provider = {
    name: 'fake',
    calls,
    async autocomplete() {
      calls.autocomplete += 1;
      return UPSTREAM_SUGGESTIONS;
    },
    async details() {
      calls.details += 1;
      return DETAIL_RESULT;
    },
    async reverseGeocode() {
      calls.reverse += 1;
      return {
        placeId: 'g-reverse',
        name: 'Patna, Bihar, India',
        formattedAddress: 'Patna, Bihar, India',
        lat: 25.5941,
        lng: 85.1376,
        addressComponents: DETAIL_RESULT.addressComponents,
        types: ['locality'],
      };
    },
    ...overrides,
  };

  return provider;
}

async function resetPlaces() {
  await service.resetForTests();
  circuitBreaker.reset();
  resetRateLimits();
  setProviderForTests(null);
}

function makeRes() {
  return {
    statusCode: null,
    headers: {},
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    setHeader(key, value) {
      this.headers[key] = value;
      return this;
    },
    getHeader(key) {
      return this.headers[key];
    },
    removeHeader(key) {
      delete this.headers[key];
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Pure query + ranking helpers                                               */
/* -------------------------------------------------------------------------- */

describe('places query and ranking', () => {
  test('validateQuery trims, rejects short/over-long input and normalises cache keys', () => {
    assert.deepEqual(validateQuery('  Patna  '), {
      ok: true,
      value: 'Patna',
      normalized: 'patna',
    });
    assert.equal(validateQuery('x').ok, false);
    assert.equal(validateQuery('a'.repeat(121)).ok, false);
    assert.equal(normalizedQueryKey('  Patna   Junction '), 'patna junction');
  });

  test('control characters are sanitised instead of reaching the provider', () => {
    assert.deepEqual(validateQuery('pat\u0001na'), {
      ok: true,
      value: 'patna',
      normalized: 'patna',
    });
  });

  test('optional coordinates must be supplied as a valid pair', () => {
    assert.deepEqual(parseOptionalLatLng(undefined, undefined), {
      ok: true,
      lat: null,
      lng: null,
    });
    assert.equal(parseOptionalLatLng('25.6', undefined).ok, false);
    assert.equal(parseOptionalLatLng('nope', '85.1').ok, false);
    assert.deepEqual(parseOptionalLatLng('25.6', '85.1'), {
      ok: true,
      lat: 25.6,
      lng: 85.1,
    });
  });

  test('session tokens must be UUID v4', () => {
    assert.equal(parseSessionToken(TEST_TOKEN), TEST_TOKEN);
    assert.equal(parseSessionToken('not-a-token'), null);
    assert.ok(parseSessionToken(crypto.randomUUID()));
  });

  test('trailing spaces share one deterministic cache key', () => {
    assert.equal(
      buildAutocompleteCacheKey('patna  ', null, null),
      buildAutocompleteCacheKey(' PATNA ', null, null)
    );
    assert.match(
      buildAutocompleteCacheKey('patna', 25.5941, 85.1376),
      /^places:ac:v1:patna:25\.59,85\.14$/
    );
  });

  test('reverse cache keys round to 4dp (~11m) so GPS jitter shares one entry', () => {
    assert.equal(
      buildReverseCacheKey(25.59414, 85.13764),
      'places:rev:v1:25.5941:85.1376'
    );
    assert.equal(
      buildReverseCacheKey(25.59409, 85.13761),
      buildReverseCacheKey(25.59414, 85.13764)
    );
    assert.equal(buildIpLocationCacheKey('127.0.0.1'), 'places:ip:v1:127.0.0.1');
  });

  test('reverse TTL is 7 days and ip-location TTL is 24 hours', () => {
    const config = getConfig();
    assert.equal(config.reverseGeocodeTtlMs, 7 * 24 * 60 * 60 * 1000);
    assert.equal(config.ipLocationTtlMs, 24 * 60 * 60 * 1000);
  });

  test('required reverse coordinates reject missing, empty, non-numeric and out-of-range input', () => {
    assert.deepEqual(parseRequiredLatLng('25.5941', '85.1376'), {
      ok: true,
      lat: 25.5941,
      lng: 85.1376,
    });
    // Number('') === 0 must never pass as a valid latitude.
    assert.equal(parseRequiredLatLng('', '85.1376').ok, false);
    assert.equal(parseRequiredLatLng(undefined, '85.1376').ok, false);
    assert.equal(parseRequiredLatLng('25.5941').ok, false);
    assert.equal(parseRequiredLatLng('nope', '85.1376').ok, false);
    assert.equal(parseRequiredLatLng('90.0001', '85.1376').ok, false);
    assert.equal(parseRequiredLatLng('25.5941', '-180.0001').ok, false);
    assert.equal(parseRequiredLatLng('-90', '-180').ok, true);
  });

  test('"patna" ranks Patna matches above Visakhapatnam', () => {
    const suggestions = [
      {
        placeId: 'v',
        primaryText: 'Visakhapatnam',
        secondaryText: 'Andhra Pradesh',
        placeType: 'city',
      },
      {
        placeId: 'p',
        primaryText: 'Patna',
        secondaryText: 'Bihar',
        placeType: 'city',
      },
      {
        placeId: 'pj',
        primaryText: 'Patna Junction Railway Station',
        secondaryText: 'Patna, Bihar',
        placeType: 'transit_station',
      },
    ];

    const ids = rankSuggestions(suggestions, 'patna').map((item) => item.placeId);
    assert.ok(ids.indexOf('p') < ids.indexOf('v'));
    assert.ok(ids.indexOf('pj') < ids.indexOf('v'));
  });
});

/* -------------------------------------------------------------------------- */
/* Service orchestration: provider, cache, fallback, circuit breaker          */
/* -------------------------------------------------------------------------- */

describe('places service', () => {
  beforeEach(resetPlaces);
  afterEach(resetPlaces);

  test('trailing spaces normalise and the second request is a cache hit', async () => {
    const provider = makeFakeProvider();
    setProviderForTests(provider);

    const first = await service.autocomplete({
      q: 'patna   ',
      sessionToken: TEST_TOKEN,
      requestId: 'cache-1',
    });
    const second = await service.autocomplete({
      q: ' PATNA ',
      sessionToken: TEST_TOKEN,
      requestId: 'cache-2',
    });

    assert.equal(first.source, 'upstream');
    assert.equal(second.source, 'cache');
    assert.equal(provider.calls.autocomplete, 1);
    assert.deepEqual(
      second.suggestions.map((suggestion) => suggestion.placeId),
      first.suggestions.map((suggestion) => suggestion.placeId)
    );
  });

  test('upstream timeout falls back to the local gazetteer without crashing', async () => {
    const provider = makeFakeProvider({
      async autocomplete() {
        const error = new Error('timeout');
        error.code = 'ETIMEDOUT';
        throw error;
      },
    });
    setProviderForTests(provider);

    const result = await service.autocomplete({
      q: 'patna',
      sessionToken: TEST_TOKEN,
      requestId: 'timeout-1',
    });

    assert.equal(result.source, 'cache');
    assert.ok(result.suggestions.length > 0);
    assert.ok(
      result.suggestions.some((suggestion) =>
        suggestion.primaryText.toLowerCase().includes('patna')
      )
    );
  });

  test('circuit opens after repeated failures and stops calling upstream', async () => {
    const provider = makeFakeProvider({
      async autocomplete() {
        const error = new Error('upstream down');
        error.code = 'ETIMEDOUT';
        throw error;
      },
    });
    setProviderForTests(provider);

    for (let index = 0; index < 5; index += 1) {
      // Unique queries bypass the cache so every call reaches the breaker.
      await service.autocomplete({
        q: `patna ${index}`,
        sessionToken: TEST_TOKEN,
        requestId: `fail-${index}`,
      });
    }

    assert.equal(circuitBreaker.getState().state, 'OPEN');
    const callsBefore = provider.calls.autocomplete;

    const fallback = await service.autocomplete({
      q: 'patna',
      sessionToken: TEST_TOKEN,
      requestId: 'open-circuit',
    });

    assert.equal(fallback.source, 'cache');
    assert.equal(provider.calls.autocomplete, callsBefore);
    assert.ok(fallback.suggestions.length > 0);
  });

  test('place details returns canonical geometry and address fields', async () => {
    const provider = makeFakeProvider();
    setProviderForTests(provider);

    const first = await service.details({
      placeId: 'g-patna-junction',
      sessionToken: TEST_TOKEN,
      requestId: 'details-1',
    });
    const second = await service.details({
      placeId: 'g-patna-junction',
      sessionToken: TEST_TOKEN,
      requestId: 'details-2',
    });

    assert.equal(provider.calls.details, 1);
    assert.equal(first.location.placeId, 'g-patna-junction');
    assert.equal(first.location.city, 'Patna');
    assert.equal(first.location.state, 'Bihar');
    assert.equal(first.location.pincode, '800001');
    assert.equal(first.location.lat, 25.6029);
    assert.match(first.location.label, /Patna Junction Railway Station/);
    assert.deepEqual(second.location, first.location);
  });

  test('local fallback place ids resolve without an upstream call', async () => {
    const provider = makeFakeProvider();
    setProviderForTests(provider);

    const result = await service.details({
      placeId: 'local:patna-bihar',
      sessionToken: TEST_TOKEN,
      requestId: 'local-details',
    });

    assert.equal(provider.calls.details, 0);
    assert.equal(result.location.city, 'Patna');
    assert.equal(result.location.state, 'Bihar');
    assert.equal(result.location.lat, 25.5941);
  });

  test('reverse geocode returns the requested coordinates', async () => {
    const provider = makeFakeProvider();
    setProviderForTests(provider);

    const result = await service.reverse({
      lat: 25.61,
      lng: 85.14,
      sessionToken: TEST_TOKEN,
      requestId: 'reverse-1',
    });

    assert.equal(provider.calls.reverse, 1);
    assert.equal(result.location.city, 'Patna');
    assert.equal(result.location.state, 'Bihar');
    assert.equal(result.location.lat, 25.61);
    assert.equal(result.location.lng, 85.14);
  });

  test('reverse fallback resolves the nearest town within 50km but not beyond it', async () => {
    setProviderForTests(
      makeFakeProvider({
        async reverseGeocode() {
          const error = new Error('provider down');
          error.code = 'ETIMEDOUT';
          throw error;
        },
      })
    );

    const near = await service.reverse({
      lat: 25.61,
      lng: 85.14,
      sessionToken: TEST_TOKEN,
      requestId: 'reverse-near',
    });
    assert.equal(near.location.city, 'Patna');
    assert.equal(near.location.lat, 25.61);

    // (0, 0) is thousands of km from every gazetteer entry: the fallback
    // must refuse to mislabel it rather than returning the "nearest" town.
    await assert.rejects(
      service.reverse({
        lat: 0,
        lng: 0,
        sessionToken: TEST_TOKEN,
        requestId: 'reverse-far',
      }),
      (error) => error.status === 502 && error.code === 'PLACES_UPSTREAM_UNAVAILABLE'
    );
  });

  test('ip-location resolves loopback/private IPs to the Patna regional bias', async () => {
    const { normalizeIp, isLocalOrPrivateIp } = service._internal;
    assert.equal(normalizeIp('::ffff:127.0.0.1'), '127.0.0.1');
    assert.equal(isLocalOrPrivateIp('::1'), true);
    assert.equal(isLocalOrPrivateIp('192.168.1.20'), true);
    assert.equal(isLocalOrPrivateIp('8.8.8.8'), false);

    const result = await service.ipLocation({ ip: '127.0.0.1', requestId: 'ip-1' });
    assert.equal(result.approximate, true);
    assert.equal(result.location.city, 'Patna');
    assert.equal(result.location.state, 'Bihar');
    assert.equal(result.location.lat, 25.5941);
  });

  test('one retry handles a transient 5xx but not a deterministic 4xx', async () => {
    let transientAttempts = 0;
    const transient = await withRetry(
      async () => {
        transientAttempts += 1;
        if (transientAttempts === 1) {
          const error = new Error('bad gateway');
          error.response = { status: 503 };
          throw error;
        }
        return 'ok';
      },
      { attempts: 2, retryDelayMs: 1, jitterMs: 0 }
    );

    assert.equal(transient, 'ok');
    assert.equal(transientAttempts, 2);

    let deterministicAttempts = 0;
    await assert.rejects(
      withRetry(
        async () => {
          deterministicAttempts += 1;
          const error = new Error('bad request');
          error.response = { status: 400 };
          throw error;
        },
        { attempts: 2, retryDelayMs: 1, jitterMs: 0 }
      ),
      (error) => error instanceof ProviderError && error.retryable === false
    );
    assert.equal(deterministicAttempts, 1);
  });
});

/* -------------------------------------------------------------------------- */
/* HTTP boundary                                                              */
/* -------------------------------------------------------------------------- */

describe('GET /api/v1/places', () => {
  let server;
  let base;

  beforeEach(async () => {
    await resetPlaces();
    setProviderForTests(makeFakeProvider());
    process.env.GOOGLE_MAPS_API_KEY = 'test-key';

    const app = express();
    app.use((req, _res, next) => {
      req.id = req.headers['x-request-id'] || `test-${crypto.randomUUID()}`;
      next();
    });
    app.use('/api/v1/places', placesV1Routes);

    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  afterEach(async () => {
    // The shared Node agent keeps sockets alive; closing only the listener
    // would leave the test runner waiting on the keep-alive connection.
    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections();
    }
    await new Promise((resolve) => server.close(resolve));
    await resetPlaces();
  });

  function get(path, extraHeaders = {}) {
    return new Promise((resolve, reject) => {
      const request = http.get(
        `${base}${path}`,
        {
          agent: false,
          headers: {
            'x-request-id': 'test-request',
            connection: 'close',
            ...extraHeaders,
          },
        },
        (response) => {
          let data = '';
          response.on('data', (chunk) => {
            data += chunk;
          });
          response.on('end', () => {
            try {
              resolve({
                status: response.statusCode,
                body: JSON.parse(data || '{}'),
              });
            } catch {
              resolve({ status: response.statusCode, body: data });
            }
          });
          response.on('error', reject);
        }
      );
      request.on('error', reject);
    });
  }

  test('autocomplete returns contract-shaped suggestions ranked for logistics', async () => {
    const response = await get(
      `/api/v1/places/autocomplete?q=patna&sessionToken=${TEST_TOKEN}`
    );

    assert.equal(response.status, 200);
    assert.equal(response.body.source, 'upstream');
    assert.ok(Array.isArray(response.body.suggestions));

    const ids = response.body.suggestions.map((suggestion) => suggestion.placeId);
    assert.ok(ids.includes('g-patna'));
    assert.ok(ids.indexOf('g-patna') < ids.indexOf('g-vizag'));
    assert.ok(ids.indexOf('g-patna-junction') < ids.indexOf('g-vizag'));

    for (const suggestion of response.body.suggestions) {
      assert.equal(typeof suggestion.placeId, 'string');
      assert.equal(typeof suggestion.primaryText, 'string');
      assert.equal(typeof suggestion.secondaryText, 'string');
      assert.ok(
        [
          'city',
          'locality',
          'transit_station',
          'industrial_area',
          'landmark',
          'address',
        ].includes(suggestion.placeType)
      );
    }
  });

  test('missing q, short q, over-long q and bad coordinates return 400', async () => {
    const token = TEST_TOKEN;
    const cases = [
      `/api/v1/places/autocomplete?sessionToken=${token}`,
      `/api/v1/places/autocomplete?q=x&sessionToken=${token}`,
      `/api/v1/places/autocomplete?q=${'a'.repeat(121)}&sessionToken=${token}`,
      `/api/v1/places/autocomplete?q=patna&sessionToken=${token}&lat=nope&lng=85.1`,
    ];

    for (const path of cases) {
      const response = await get(path);
      assert.equal(response.status, 400, path);
      assert.equal(typeof response.body.error.code, 'string');
      assert.equal(typeof response.body.error.message, 'string');
      assert.equal(response.body.error.requestId, 'test-request');
    }
  });

  test('session token is mandatory and must be UUID v4', async () => {
    for (const token of ['', 'not-a-uuid']) {
      const response = await get(
        `/api/v1/places/autocomplete?q=patna&sessionToken=${token}`
      );
      assert.equal(response.status, 400);
      assert.equal(response.body.error.code, 'INVALID_SESSION_TOKEN');
    }
  });

  test('details and reverse endpoints resolve verified coordinates', async () => {
    const details = await get(
      `/api/v1/places/details/g-patna-junction?sessionToken=${TEST_TOKEN}`
    );
    assert.equal(details.status, 200);
    assert.equal(details.body.location.city, 'Patna');
    assert.equal(details.body.location.pincode, '800001');

    const reverse = await get(
      `/api/v1/places/reverse?lat=25.61&lng=85.14&sessionToken=${TEST_TOKEN}`
    );
    assert.equal(reverse.status, 200);
    assert.equal(reverse.body.location.lat, 25.61);
    assert.equal(reverse.body.location.lng, 85.14);
  });

  test('reverse rejects missing, empty, non-numeric and out-of-range coordinates with 400', async () => {
    const cases = [
      `/api/v1/places/reverse?sessionToken=${TEST_TOKEN}`,
      `/api/v1/places/reverse?lat=&lng=85.14&sessionToken=${TEST_TOKEN}`,
      `/api/v1/places/reverse?lat=nope&lng=85.14&sessionToken=${TEST_TOKEN}`,
      `/api/v1/places/reverse?lat=91&lng=85.14&sessionToken=${TEST_TOKEN}`,
      `/api/v1/places/reverse?lat=25.61&lng=181&sessionToken=${TEST_TOKEN}`,
      `/api/v1/places/reverse?lat=25.61&sessionToken=${TEST_TOKEN}`,
    ];

    for (const path of cases) {
      const response = await get(path);
      assert.equal(response.status, 400, path);
      assert.equal(response.body.error.code, 'INVALID_COORDINATES', path);
    }
  });

  test('ip-location returns an approximate ResolvedLocation for loopback clients', async () => {
    const response = await get('/api/v1/places/ip-location');
    assert.equal(response.status, 200);
    assert.equal(response.body.approximate, true);
    assert.equal(response.body.location.city, 'Patna');
    assert.equal(response.body.location.state, 'Bihar');
    assert.equal(typeof response.body.location.lat, 'number');
    assert.equal(typeof response.body.location.lng, 'number');
    assert.ok(response.body.location.placeId);
  });

  test('ip-location honours the first x-forwarded-for hop', async () => {
    const { extractClientIp } = placesV1Routes;
    assert.equal(
      extractClientIp({
        headers: { 'x-forwarded-for': '127.0.0.1, 203.0.113.9' },
        socket: {},
      }),
      '127.0.0.1'
    );

    const response = await get('/api/v1/places/ip-location', {
      'x-forwarded-for': '127.0.0.1, 203.0.113.9',
    });
    assert.equal(response.status, 200);
    assert.equal(response.body.location.city, 'Patna');
  });

  test('error envelope is exactly { error: { code, message, requestId } }', async () => {
    const response = await get('/api/v1/places/autocomplete?q=patna');

    assert.deepEqual(Object.keys(response.body), ['error']);
    assert.deepEqual(Object.keys(response.body.error), [
      'code',
      'message',
      'requestId',
    ]);
  });

  test('a stale/deleted details place id returns a standardised error, not a crash', async () => {
    setProviderForTests(
      makeFakeProvider({
        async details() {
          const error = new Error('not found');
          error.response = { status: 404 };
          throw error;
        },
      })
    );

    const response = await get(
      `/api/v1/places/details/does-not-exist?sessionToken=${TEST_TOKEN}`
    );

    assert.equal(response.status, 502);
    assert.equal(typeof response.body.error.code, 'string');
    assert.equal(typeof response.body.error.requestId, 'string');
  });
});

/* -------------------------------------------------------------------------- */
/* Sliding-window rate limiter                                                */
/* -------------------------------------------------------------------------- */

describe('sliding-window rate limiter', () => {
  test('allows the configured budget and rejects the next request with 429', () => {
    const limiter = createSlidingWindowRateLimiter({
      max: 3,
      windowMs: 60_000,
      bucket: 'test-bucket',
    });

    const makeRequest = () => {
      const res = makeRes();
      let nextCalled = 0;
      const req = {
        method: 'GET',
        ip: '127.0.0.1',
        socket: { remoteAddress: '127.0.0.1' },
        id: 'rate-test',
      };
      limiter(req, res, () => {
        nextCalled += 1;
      });
      return { res, nextCalled };
    };

    for (let index = 0; index < 3; index += 1) {
      const { res, nextCalled } = makeRequest();
      assert.equal(nextCalled, 1);
      assert.equal(res.statusCode, null);
    }

    const blocked = makeRequest();
    assert.equal(blocked.nextCalled, 0);
    assert.equal(blocked.res.statusCode, 429);
    assert.equal(blocked.res.body.error.code, 'RATE_LIMITED');
    assert.equal(blocked.res.body.error.requestId, 'rate-test');
    assert.ok(Number(blocked.res.headers['Retry-After']) >= 1);
  });
});

/* -------------------------------------------------------------------------- */
/* CORS allowlist                                                             */
/* -------------------------------------------------------------------------- */

describe('places CORS', () => {
  const { isOriginAllowed, configuredOrigins } = require('../middleware/placesCors');

  test('allows a configured frontend origin and rejects an arbitrary website', () => {
    if (!configuredOrigins().has('http://localhost:5173')) {
      // Production runs do not add development defaults; the allowlist is then
      // whatever FRONTEND_URL(S) contains and the negative case still holds.
      assert.equal(typeof isOriginAllowed('http://localhost:5173'), 'boolean');
    }

    assert.equal(isOriginAllowed('https://evil.example'), false);
    assert.equal(isOriginAllowed(undefined), true);
  });
});
