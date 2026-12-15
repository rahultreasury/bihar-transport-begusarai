/**
 * places/errors.js
 * ---------------------------------------------------------------------------
 * Error types shared by the location stack.
 *
 * `PlacesError` is safe to surface to a client: the controller copies its
 * `code`, `message` and `status` straight into the standard error envelope.
 * `ProviderError` is internal: it records whether an upstream failure is
 * retryable (5xx / timeout) so the circuit breaker never counts a caller's
 * bad input against Google.
 */

'use strict';

class PlacesError extends Error {
  /**
   * @param {string} code stable machine-readable code
   * @param {string} message safe client-facing message
   * @param {number} [status=400] HTTP status
   * @param {Record<string, unknown>} [meta]
   */
  constructor(code, message, status = 400, meta = undefined) {
    super(message);
    this.name = 'PlacesError';
    this.code = code;
    this.status = status;
    this.meta = meta;
    this.expose = true;
  }
}

class ProviderError extends Error {
  /**
   * @param {string} message internal message (never sent verbatim to clients)
   * @param {object} [options]
   * @param {boolean} [options.retryable=true]
   * @param {number} [options.status=502]
   * @param {string} [options.code='UPSTREAM_ERROR']
   * @param {unknown} [options.cause]
   */
  constructor(message, options = {}) {
    super(message);
    this.name = 'ProviderError';
    this.retryable = options.retryable !== false;
    this.status = options.status || 502;
    this.code = options.code || 'UPSTREAM_ERROR';
    this.cause = options.cause;
  }
}

function isRetryableError(error) {
  if (error instanceof ProviderError) return error.retryable;

  const status = error?.response?.status;
  if (typeof status === 'number') {
    // Retry only server faults. A 4xx is deterministic (bad key, bad place id)
    // and retrying it just spends quota twice.
    return status >= 500;
  }

  // No HTTP response: DNS failure, socket reset, connect timeout or the axios
  // request timeout. All are transient and safe to retry exactly once.
  return true;
}

function toProviderError(error, fallbackMessage = 'Places provider request failed') {
  if (error instanceof ProviderError) return error;

  const status = error?.response?.status;
  const code = error?.code;
  const isTimeout =
    code === 'ECONNABORTED' ||
    code === 'ETIMEDOUT' ||
    code === 'ECONNRESET' ||
    /timeout/i.test(String(error?.message || ''));

  return new ProviderError(fallbackMessage, {
    retryable: isRetryableError(error),
    status: typeof status === 'number' ? status : 502,
    code: isTimeout ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_ERROR',
    cause: error,
  });
}

module.exports = {
  PlacesError,
  ProviderError,
  isRetryableError,
  toProviderError,
};
