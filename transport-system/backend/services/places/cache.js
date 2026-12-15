/**
 * places/cache.js
 * ---------------------------------------------------------------------------
 * Two-tier cache:
 *   1. Redis (`REDIS_URL`) — shared across processes, the production path.
 *   2. In-memory LRU — the guaranteed fallback. It is deliberately always
 *      available so a missing Redis, a Redis outage or a local dev machine
 *      never turns location search into an error path.
 *
 * Values are stored as already-serialisable JSON objects. A cache miss returns
 * `null`; a cached `null`/`false` is impossible because we only ever store
 * successful result objects.
 */

'use strict';

const { getConfig } = require('./config');

let redis = null;
let redisInitialised = false;
let redisDisabled = false;

/** @type {Map<string, { value: unknown, expiresAt: number }>} */
const memory = new Map();

function initRedis() {
  if (redisInitialised) return;
  redisInitialised = true;

  const { redisUrl } = getConfig();
  if (!redisUrl) {
    redisDisabled = true;
    return;
  }

  let Redis;
  try {
    // Optional dependency: the service must still boot when ioredis is not
    // installed (e.g. a minimal worker image). The LRU then carries the load.
    // eslint-disable-next-line global-require
    Redis = require('ioredis');
  } catch {
    redisDisabled = true;
    return;
  }

  try {
    redis = new Redis(redisUrl, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      lazyConnect: true,
      connectTimeout: 1000,
      retryStrategy: () => null,
    });
    redis.on('error', () => {
      // Errors are expected while Redis is down. Queries fall through to the
      // LRU; the client reconnects on its own when the server returns.
    });
    redis.connect().catch(() => {
      redisDisabled = true;
      redis = null;
    });
  } catch {
    redisDisabled = true;
    redis = null;
  }
}

function memoryGet(key) {
  const entry = memory.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    memory.delete(key);
    return null;
  }
  // Refresh insertion order: Map iteration order is our LRU order.
  memory.delete(key);
  memory.set(key, entry);
  return entry.value;
}

function memorySet(key, value, ttlMs) {
  const { memoryCacheMaxEntries } = getConfig();
  if (memory.has(key)) memory.delete(key);
  memory.set(key, { value, expiresAt: Date.now() + ttlMs });

  while (memory.size > memoryCacheMaxEntries) {
    const oldest = memory.keys().next().value;
    if (oldest === undefined) break;
    memory.delete(oldest);
  }
}

/**
 * @param {string} key
 * @returns {Promise<unknown|null>}
 */
async function get(key) {
  initRedis();

  if (redis && !redisDisabled) {
    try {
      const raw = await redis.get(key);
      if (raw) return JSON.parse(raw);
    } catch {
      // Redis is a performance layer, never a correctness dependency.
    }
  }

  return memoryGet(key);
}

/**
 * @param {string} key
 * @param {unknown} value
 * @param {number} ttlMs
 * @returns {Promise<void>}
 */
async function set(key, value, ttlMs) {
  initRedis();

  // Always populate the LRU: a Redis write failure must not lose the value for
  // this process, and a Redis miss (e.g. restart) still has a warm local copy.
  memorySet(key, value, ttlMs);

  if (redis && !redisDisabled) {
    try {
      await redis.set(key, JSON.stringify(value), 'PX', Math.max(1, ttlMs));
    } catch {
      // Keep the LRU copy.
    }
  }
}

/**
 * Test-only: clear both tiers. Never called from application code.
 */
async function reset() {
  memory.clear();
  if (redis && !redisDisabled) {
    try {
      await redis.flushdb();
    } catch {
      // ignore
    }
  }
}

function memoryStats() {
  return { entries: memory.size };
}

module.exports = {
  get,
  set,
  reset,
  memoryStats,
  _memory: memory,
};
