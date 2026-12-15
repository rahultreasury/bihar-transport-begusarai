/**
 * places/ranking.js
 * ---------------------------------------------------------------------------
 * Logistics-aware ranking.
 *
 * The contract that matters:
 *   A word-boundary / prefix match on the primary text MUST outrank a mid-word
 *   substring. "Patna" therefore ranks Patna, Patna Junction, Patna Zoo and
 *   Patliputra ahead of Visakhapatnam (which merely contains "patna" starting
 *   at character 5).
 *
 * Scores are intentionally far apart so a proximity nudge (±30) can never
 * overturn a match-quality difference.
 */

'use strict';

/** @typedef {'city'|'locality'|'transit_station'|'industrial_area'|'landmark'|'address'} PlaceType */

const TYPE_PRIORITY = Object.freeze({
  transit_station: 100,
  industrial_area: 95,
  city: 90,
  locality: 80,
  landmark: 70,
  address: 60,
});

const MATCH = Object.freeze({
  EXACT: 260,
  PREFIX: 220,
  WORD_BOUNDARY: 190,
  WORD_PREFIX: 150,
  SUBSTRING: 40,
});

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * @param {unknown} value
 * @returns {string[]}
 */
function tokenize(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s.-]/gu, ' ')
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

/**
 * Score how well one text field matches every query token.
 * All tokens must appear for a field to score; this prevents "patna road"
 * matching an entry that only contains "patna".
 *
 * @param {string} text
 * @param {string[]} tokens
 * @returns {number}
 */
function scoreText(text, tokens) {
  if (!text || tokens.length === 0) return 0;
  const haystack = String(text).toLowerCase();
  let total = 0;

  for (const token of tokens) {
    const escaped = escapeRegExp(token);
    const startsWith = haystack.startsWith(token);
    const wordBoundary = new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}`, 'u').test(
      haystack
    );
    const wordPrefix = new RegExp(
      `(^|[^\\p{L}\\p{N}])${escaped}[\\p{L}\\p{N}]`,
      'u'
    ).test(haystack);

    if (haystack === token) {
      total += MATCH.EXACT;
    } else if (startsWith) {
      total += MATCH.PREFIX;
    } else if (wordBoundary && new RegExp(`\\b${escaped}\\b`, 'iu').test(haystack)) {
      total += MATCH.WORD_BOUNDARY;
    } else if (wordPrefix || wordBoundary) {
      total += MATCH.WORD_PREFIX;
    } else if (haystack.includes(token)) {
      total += MATCH.SUBSTRING;
    } else {
      // A token that appears in no field disqualifies this candidate.
      return 0;
    }
  }

  return total;
}

/**
 * Larger score wins.
 *
 * @param {{ primaryText: string, secondaryText?: string, placeType?: PlaceType, distanceMeters?: number }} suggestion
 * @param {string[]} tokens
 * @returns {number}
 */
function scoreSuggestion(suggestion, tokens) {
  const primary = scoreText(suggestion.primaryText, tokens);
  if (primary === 0) return 0;

  const secondary = scoreText(suggestion.secondaryText, tokens);
  const type = TYPE_PRIORITY[suggestion.placeType] || 0;

  // Primary text is the strongest signal; secondary text is supporting.
  let score = primary * 2 + secondary + type;

  // Proximity is a nudge, never a reason to reorder match quality.
  const distance = suggestion.distanceMeters;
  if (Number.isFinite(distance)) {
    if (distance < 5000) score += 30;
    else if (distance < 20000) score += 15;
    else if (distance < 50000) score += 5;
  }

  return score;
}

/**
 * Rank and de-duplicate suggestions. Items that match none of the query
 * tokens are dropped; the rest are sorted by score, then type priority, then
 * provider order (stable).
 *
 * @template {{ placeId: string, primaryText: string, secondaryText?: string, placeType?: PlaceType, distanceMeters?: number }} T
 * @param {T[]} suggestions
 * @param {string} query
 * @param {{ limit?: number }} [options]
 * @returns {T[]}
 */
function rankSuggestions(suggestions, query, options = {}) {
  const tokens = tokenize(query);
  if (!Array.isArray(suggestions) || tokens.length === 0) {
    return Array.isArray(suggestions) ? suggestions.slice(0, options.limit || undefined) : [];
  }

  const seen = new Set();
  const scored = [];

  suggestions.forEach((suggestion, index) => {
    if (!suggestion || !suggestion.placeId) return;
    const key = `${suggestion.placeId}|${suggestion.primaryText}`;
    if (seen.has(key)) return;

    const score = scoreSuggestion(suggestion, tokens);
    if (score <= 0) return;

    seen.add(key);
    scored.push({ suggestion, score, index });
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const typeA = TYPE_PRIORITY[a.suggestion.placeType] || 0;
    const typeB = TYPE_PRIORITY[b.suggestion.placeType] || 0;
    if (typeB !== typeA) return typeB - typeA;
    return a.index - b.index;
  });

  const limit = options.limit || scored.length;
  return scored.slice(0, limit).map((entry) => entry.suggestion);
}

/**
 * Haversine distance in metres.
 *
 * @param {number} lat1
 * @param {number} lng1
 * @param {number} lat2
 * @param {number} lng2
 * @returns {number}
 */
function distanceMeters(lat1, lng1, lat2, lng2) {
  const radius = 6371000;
  const toRad = (value) => (value * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * radius * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

module.exports = {
  TYPE_PRIORITY,
  MATCH,
  tokenize,
  scoreText,
  scoreSuggestion,
  rankSuggestions,
  distanceMeters,
};
