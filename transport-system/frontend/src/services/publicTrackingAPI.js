/**
 * publicTrackingAPI.js — client for GET /api/v1/public/track/:identifier.
 *
 * Public endpoint: the Request ID is the lookup token, so no login or
 * ownership proof is sent or expected. Full codes (BTB-7K2QF, BTB-20261209-002024,
 * BTB-482915) and bare numeric suffixes (2024, 482915) all resolve here.
 */

import api from './api';

export const publicTrackingAPI = {
  /**
   * @param {string} identifier full Request ID or numeric suffix
   * @returns {Promise<AxiosResponse>} response with { success, data: TrackingResponseDTO }
   */
  get: async (identifier) => {
    const code = String(identifier || '').trim().replace(/^#/, '').toUpperCase();
    return api.get(`/v1/public/track/${encodeURIComponent(code)}`);
  },

  /**
   * Persist the Price Meter offer. The backend clamps to the server-computed
   * range and returns the fresh offer + all three matched partners in one
   * response, so the caller never needs a follow-up read.
   */
  updateOffer: async (identifier, amountInr) => {
    const code = String(identifier || '').trim().replace(/^#/, '').toUpperCase();
    return api.patch(`/v1/public/enquiries/${encodeURIComponent(code)}/offer`, {
      amountInr: Math.round(Number(amountInr)),
    });
  },

  /** Current offer + recommended range (used when the DTO is not enriched). */
  getOffer: async (identifier) => {
    const code = String(identifier || '').trim().replace(/^#/, '').toUpperCase();
    return api.get(`/v1/public/enquiries/${encodeURIComponent(code)}/offer`);
  },

  /** The three matched partners, without changing the offer. */
  getMatches: async (identifier) => {
    const code = String(identifier || '').trim().replace(/^#/, '').toUpperCase();
    return api.get(`/v1/public/enquiries/${encodeURIComponent(code)}/matches`);
  },

  /**
   * Accept the itemized final quote (QUOTE_SENT → BOOKING_CONFIRMED, same ID).
   * The server responds 409 once the quote has been actioned.
   */
  acceptQuote: async (identifier) => {
    const code = String(identifier || '').trim().replace(/^#/, '').toUpperCase();
    return api.post(`/v1/public/enquiries/${encodeURIComponent(code)}/accept-quote`, {});
  },

  /** Decline the final quote; the reserved vehicle is released server-side. */
  rejectQuote: async (identifier, reason) => {
    const code = String(identifier || '').trim().replace(/^#/, '').toUpperCase();
    return api.post(`/v1/public/enquiries/${encodeURIComponent(code)}/reject-quote`, {
      ...(reason ? { reason: String(reason).slice(0, 200) } : {}),
    });
  },
};

/**
 * Map a tracking request failure to a UI state:
 *   NOT_FOUND    → 404, clean "Request ID not found" (never a 403)
 *   RATE_LIMITED → 429, "Too many tracking attempts…"
 *   UNREACHABLE  → 5xx / network, "Unable to reach tracking server"
 */
export function classifyTrackError(err) {
  const status = err?.response?.status;
  if (status === 404) return 'NOT_FOUND';
  if (status === 429) return 'RATE_LIMITED';
  return 'UNREACHABLE';
}
