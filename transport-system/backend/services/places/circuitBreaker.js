/**
 * places/circuitBreaker.js
 * ---------------------------------------------------------------------------
 * A deliberately small circuit breaker.
 *
 *   CLOSED    upstream is called normally.
 *   OPEN      after >5 failures inside 30s, every request is answered from the
 *             local gazetteer for 60s. No upstream call, no added latency.
 *   HALF-OPEN the next request after the cooldown is allowed through. A success
 *             closes the circuit; a failure opens it again for another 60s.
 *
 * The breaker is process-local, which is exactly the granularity we need:
 * each Node process protects its own upstream budget.
 */

'use strict';

const { getConfig } = require('./config');

const failures = [];
let openUntil = 0;

function prune(now) {
  const { circuitWindowMs } = getConfig();
  while (failures.length && now - failures[0] > circuitWindowMs) {
    failures.shift();
  }
}

function recordFailure() {
  const now = Date.now();
  const { circuitFailureThreshold, circuitResetMs } = getConfig();

  prune(now);
  failures.push(now);

  if (failures.length >= circuitFailureThreshold) {
    openUntil = now + circuitResetMs;
  }
}

function recordSuccess() {
  failures.length = 0;
  openUntil = 0;
}

/**
 * @returns {boolean} true when the caller must use the local fallback
 */
function isOpen() {
  const now = Date.now();
  if (!openUntil) return false;

  if (now >= openUntil) {
    // Cooldown elapsed: half-open. Let this request try upstream. We keep the
    // failure count so a single failing probe re-opens immediately.
    openUntil = 0;
    return false;
  }

  return true;
}

function getState() {
  const now = Date.now();
  return {
    state: isOpen() ? 'OPEN' : 'CLOSED',
    failures: failures.length,
    openUntil,
    msUntilHalfOpen: openUntil > now ? openUntil - now : 0,
  };
}

function reset() {
  failures.length = 0;
  openUntil = 0;
}

module.exports = {
  recordFailure,
  recordSuccess,
  isOpen,
  getState,
  reset,
};
