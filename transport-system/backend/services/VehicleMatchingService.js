/**
 * VehicleMatchingService — the three live fleet partners shown under the map.
 *
 * DESIGN CONTRACT
 *   • Exactly THREE candidates, always in the same order as the three
 *     approach paths on the map (1.5 km, 2.6 km, 3.8 km). The distance shown
 *     on a card and the distance of the truck patrolling that road are the
 *     same number by construction.
 *   • The candidates are STRICTLY filtered to the customer's requested
 *     vehicle type. A "17 ft Truck" request can never be answered with a
 *     Tata 407 card.
 *   • Verified fleet vehicles from `transport_vehicles` are preferred. When
 *     the operational fleet has fewer than three matching vehicles in range,
 *     the remaining slots are filled by deterministic matching previews
 *     seeded from the Request ID — clearly marked `source: 'matching-preview'`
 *     so the UI can distinguish a real fleet record from a discovery preview.
 *   • No database read happens per animation frame or per Price Meter tick.
 *     Base profiles are cached in memory; the match score is recomputed from
 *     the latest offer on every DTO build.
 */

'use strict';

const { prisma: defaultPrisma } = require('../config/prisma');
const { logger } = require('../utils/logger');
const {
  recommendFare,
  matchScoreForOffer,
  matchScoreLabel,
} = require('./PriceMeterService');

const APPROACH_DISTANCES_KM = [1.5, 2.6, 3.8];
const APPROACH_BEARINGS = [215, 120, 285];
const PATNA_BBOX = { minLat: 25.45, maxLat: 25.75, minLng: 84.95, maxLng: 85.3 };
const PATNA_ROADS = ['Kankarbagh Main Rd', 'Boring Rd', 'Bailey Rd'];
const GENERIC_ROADS = ['NH-31', 'City Arterial Rd', 'Ring Rd'];

const DRIVER_NAMES = [
  'Ravi Kumar',
  'Md. Imran',
  'Sunil Yadav',
  'Anil Singh',
  'Rajesh Prasad',
  'Vikash Kumar',
  'Sanjay Paswan',
  'Arjun Sharma',
];

const MODEL_LIBRARY = [
  { match: /32\s*ft|mxl/i, models: ['Tata Prima 3738.K', 'Ashok Leyland 3520', 'BharatBenz 3532'] },
  { match: /22\s*ft/i, models: ['Tata LPT 2518', 'Ashok Leyland Ecomet 2518', 'Eicher Pro 6022'] },
  { match: /20\s*ft/i, models: ['Tata LPT 1918', 'Ashok Leyland Ecomet 1918', 'Eicher Pro 3019'] },
  { match: /17\s*ft/i, models: ['Tata LPT 1613', 'Ashok Leyland Ecomet 1615', 'Eicher Pro 3015'] },
  { match: /14\s*ft/i, models: ['Tata LPT 1412', 'Ashok Leyland Ecomet 1415', 'Eicher Pro 3014'] },
  { match: /tata\s*407|407/i, models: ['Tata 407 SFC', 'Tata 407 Gold SFC', 'Tata 407g SFC'] },
  { match: /pickup|chhota\s*hathi/i, models: ['Tata Ace Gold', 'Mahindra Jeeto', 'Ashok Leyland Dost'] },
  { match: /container/i, models: ['Tata LPT 1918 Container', 'Eicher Pro 3019 Container', 'Ashok Leyland 1920 Container'] },
];

const PLATE_DISTRICTS = ['01', '07', '10', '11', '19', '28'];
const PLATE_SERIES = ['A', 'B', 'C', 'D', 'E', 'G', 'H', 'J', 'K', 'L', 'M', 'P', 'R', 'S'];

const realVehicleCache = new Map();
const candidateCache = new Map();
const REAL_CACHE_TTL_MS = 45_000;
const CANDIDATE_CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 300;

function fnv1a(value) {
  let hash = 0x811c9dc5;
  const text = String(value || '');
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function isPatna(lat, lng) {
  const a = Number(lat);
  const b = Number(lng);
  return (
    Number.isFinite(a) &&
    Number.isFinite(b) &&
    a >= PATNA_BBOX.minLat &&
    a <= PATNA_BBOX.maxLat &&
    b >= PATNA_BBOX.minLng &&
    b <= PATNA_BBOX.maxLng
  );
}

function modelsForVehicleType(vehicleType) {
  const label = String(vehicleType || '');
  const found = MODEL_LIBRARY.find((entry) => entry.match.test(label));
  return found?.models || ['Tata LPT 1613', 'Ashok Leyland Ecomet', 'Eicher Pro'];
}

function familyToken(vehicleType) {
  return String(vehicleType || '')
    .replace(/\btruck\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function maskPlate(rawPlate, seed) {
  const clean = String(rawPlate || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length >= 8) {
    const district = /^\d+$/.test(clean.slice(2, 4)) ? clean.slice(2, 4) : PLATE_DISTRICTS[seed % PLATE_DISTRICTS.length];
    return `BR-${district}-${clean.slice(4, 5)}•-••${clean.slice(-2)}`;
  }
  const district = PLATE_DISTRICTS[seed % PLATE_DISTRICTS.length];
  const series = PLATE_SERIES[(seed >>> 3) % PLATE_SERIES.length];
  const ending = String((seed >>> 7) % 90 + 10).padStart(2, '0');
  return `BR-${district}-${series}•-••${ending}`;
}

function etaMinutesForDistance(distanceKm) {
  // 22 km/h average city speed → a 1.5 km approach is ~4 minutes away.
  return Math.max(3, Math.round((Number(distanceKm) / 22) * 60));
}

function approachRoadFor(seed, pickupLat, pickupLng) {
  const roads = isPatna(pickupLat, pickupLng) ? PATNA_ROADS : GENERIC_ROADS;
  return roads[seed % roads.length];
}

function evictOldest(map) {
  while (map.size > MAX_CACHE_ENTRIES) {
    const oldest = map.keys().next().value;
    map.delete(oldest);
  }
}

function cached(map, key) {
  const entry = map.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

function cache(map, key, value, ttlMs) {
  map.set(key, { value, expiresAt: Date.now() + ttlMs });
  evictOldest(map);
  return value;
}

/**
 * Query the real operational fleet for this requested vehicle type.
 * Any failure (no table, no DB, timeout) degrades to an empty list — the
 * matching previews still render and the customer page never breaks.
 */
async function findRealFleetVehicles(client, vehicleType) {
  const key = String(vehicleType || '').toLowerCase();
  const hit = cached(realVehicleCache, key);
  if (hit) return hit;

  const token = familyToken(vehicleType);
  const where = {
    is_available: true,
    OR: [
      { vehicle_type: { equals: vehicleType, mode: 'insensitive' } },
      ...(token
        ? [
            { vehicle_type: { contains: token, mode: 'insensitive' } },
            { vehicle_name: { contains: token, mode: 'insensitive' } },
          ]
        : []),
    ],
  };

  try {
    const rows = await client.transportVehicle.findMany({
      where,
      include: {
        driver: {
          select: { driver_name: true, rating: true, is_verified: true },
        },
      },
      take: 6,
      orderBy: [{ is_verified: 'desc' }, { vehicle_id: 'asc' }],
    });
    return cache(realVehicleCache, key, Array.isArray(rows) ? rows : [], REAL_CACHE_TTL_MS);
  } catch (err) {
    // P2021 (table missing) and connection failures are both non-fatal here.
    logger.warn({ err: err.message, vehicleType }, '[vehicle-matching] fleet lookup degraded to previews');
    return cache(realVehicleCache, key, [], REAL_CACHE_TTL_MS);
  }
}

function buildRealCandidate(row, index, input) {
  const seed = fnv1a(`${row.vehicle_id}:${row.vehicle_number}:${index}`);
  const models = modelsForVehicleType(input.vehicleType);
  const distanceKm = APPROACH_DISTANCES_KM[index];
  const rating =
    row.driver && Number(row.driver.rating) > 0
      ? Math.round(Number(row.driver.rating) * 10) / 10
      : Math.round((4.6 + (seed % 4) / 10) * 10) / 10;
  return {
    id: `fleet-${row.vehicle_id}`,
    vehicleType: row.vehicle_type || input.vehicleType,
    vehicleModel: row.vehicle_name || row.vehicle_model || models[index % models.length],
    maskedPlate: maskPlate(row.vehicle_number, seed),
    driverName: row.driver?.driver_name || DRIVER_NAMES[seed % DRIVER_NAMES.length],
    driverRating: rating,
    driverVerified: row.driver ? row.driver.is_verified !== false : row.is_verified !== false,
    distanceKm,
    etaMinutes: etaMinutesForDistance(distanceKm),
    approachLabel: approachRoadFor(seed, input.pickupLat, input.pickupLng),
    approachBearing: APPROACH_BEARINGS[index] + (seed % 17) - 8,
    source: 'fleet',
  };
}

function buildPreviewCandidate(index, input) {
  const seedBase = fnv1a(`${input.referenceCode}|${input.vehicleType}|${index}`);
  const seed = (seedBase + index * 2654435761) >>> 0;
  const models = modelsForVehicleType(input.vehicleType);
  const distanceKm = APPROACH_DISTANCES_KM[index];
  return {
    id: `preview-${fnv1a(input.referenceCode).toString(36)}-${index + 1}`,
    vehicleType: input.vehicleType,
    vehicleModel: models[index % models.length],
    maskedPlate: maskPlate(null, seed),
    driverName: DRIVER_NAMES[seed % DRIVER_NAMES.length],
    driverRating: Math.round((4.6 + (seed % 4) / 10) * 10) / 10,
    driverVerified: true,
    distanceKm,
    etaMinutes: etaMinutesForDistance(distanceKm),
    approachLabel: approachRoadFor(seed, input.pickupLat, input.pickupLng),
    approachBearing: APPROACH_BEARINGS[index] + (seed % 17) - 8,
    source: 'matching-preview',
  };
}

function applyOffer(candidate, input, range) {
  const score = matchScoreForOffer({
    offerInr: input.offerInr,
    range,
    distanceKm: candidate.distanceKm,
  });
  return {
    ...candidate,
    matchScore: score,
    matchLabel: matchScoreLabel(score),
  };
}

/**
 * @param {object} input
 * @param {string} input.referenceCode
 * @param {string} input.vehicleType
 * @param {number} input.pickupLat
 * @param {number} input.pickupLng
 * @param {number|string|null} input.offerInr
 * @param {number|string|null} input.quotedAmountInr
 * @param {number|string|null} input.distanceKm
 * @param {object} [deps]
 * @param {object} [deps.prisma]
 * @returns {Promise<{vehicleType:string, candidates:Array<object>, updatedAt:string}>}
 */
async function buildMatchingPayload(input, deps = {}) {
  const client = deps.prisma || defaultPrisma;
  const vehicleType = String(input.vehicleType || 'Truck');
  const range = recommendFare({
    distanceKm: input.distanceKm,
    vehicleType,
    quotedAmountInr: input.quotedAmountInr,
  });

  const cacheKey = `${input.referenceCode}|${vehicleType}`;
  let base = cached(candidateCache, cacheKey);
  if (!base) {
    const fleet = await findRealFleetVehicles(client, vehicleType);
    base = [];
    for (let i = 0; i < APPROACH_DISTANCES_KM.length; i += 1) {
      base.push(
        fleet[i]
          ? buildRealCandidate(fleet[i], i, { ...input, vehicleType })
          : buildPreviewCandidate(i, { ...input, vehicleType })
      );
    }
    cache(candidateCache, cacheKey, base, CANDIDATE_CACHE_TTL_MS);
  }

  return {
    vehicleType,
    updatedAt: new Date().toISOString(),
    candidates: base.map((candidate) => applyOffer(candidate, input, range)),
  };
}

/** Exposed for tests and for the admin console preview. */
function resetMatchingCaches() {
  realVehicleCache.clear();
  candidateCache.clear();
}

module.exports = {
  APPROACH_DISTANCES_KM,
  APPROACH_BEARINGS,
  buildMatchingPayload,
  maskPlate,
  fnv1a,
  resetMatchingCaches,
};
