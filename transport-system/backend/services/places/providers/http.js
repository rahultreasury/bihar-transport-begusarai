/**
 * places/providers/http.js
 * ---------------------------------------------------------------------------
 * One retry, 3s timeout, jittered 200ms backoff.
 *
 * Only transient failures are retried (5xx, connection reset, timeout). A 4xx
 * is deterministic and retrying it would double-charge quota for the same bad
 * request. The normalized `ProviderError` records `retryable` for the circuit
 * breaker as well.
 */

'use strict';

const { getConfig } = require('../config');
const { toProviderError, isRetryableError } = require('../errors');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * @template T
 * @param {() => Promise<T>} operation
 * @param {{ attempts?: number, retryDelayMs?: number, jitterMs?: number }} [options]
 * @returns {Promise<T>}
 */
async function withRetry(operation, options = {}) {
  const config = getConfig();
  const attempts = options.attempts || 2;
  const retryDelayMs = options.retryDelayMs ?? config.retryDelayMs;
  const jitterMs = options.jitterMs ?? DEFAULTS_JITTER();

  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      const normalized = toProviderError(error);

      if (!isRetryableError(error) || attempt === attempts - 1) {
        throw normalized;
      }

      lastError = normalized;
      const backoff = retryDelayMs + Math.floor(Math.random() * jitterMs);
      await sleep(backoff);
    }
  }

  throw lastError || new Error('Places upstream request failed');
}

function DEFAULTS_JITTER() {
  return getConfig().retryJitterMs;
}

/**
 * Axios request config shared by every provider. The timeout is the contract's
 * 3000ms; callers must never be left waiting on a slow upstream.
 *
 * @param {Record<string, string>} headers
 */
function requestConfig(headers = {}) {
  return {
    timeout: getConfig().upstreamTimeoutMs,
    headers: {
      Accept: 'application/json',
      ...headers,
    },
  };
}

module.exports = {
  withRetry,
  requestConfig,
  sleep,
};
