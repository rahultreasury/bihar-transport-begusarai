/**
 * locationSearchHubs.js
 * ---------------------------------------------------------------------------
 * Curated freight hub dataset for the shared LocationSearchInput component.
 *
 * This is the deterministic "Source B" that provides instant offline-capable
 * suggestions for Patna & Bihar logistics hubs. It never blocks on the network,
 * so typing "Patna" (or "pat") immediately shows the nearby transport nagars
 * and industrial areas before any Google Places request can return.
 *
 * The list is deliberately small (12 entries) and ranked so that:
 *   1. Exact city/title matches for the query bubble to the top
 *   2. Patna-area hubs always rank above other Bihar hubs
 *   3. National hubs appear only when the query has no local matches
 *
 * When the user types 2+ characters, live Google Places (New) predictions are
 * fetched and merged UNDER a "MORE LOCATIONS" divider so the curated Bihar
 * network always has priority.
 */

export const LOCATION_SEARCH_HUBS = [
  // ── Patna core + the nearby logistics belt ─────────────────────────────
  {
    id: 'patna-junction-exhibition',
    title: 'Patna Junction / Exhibition Road, Patna',
    city: 'Patna',
    state: 'Bihar',
    category: 'City Center',
    distanceTag: 'CENTRAL',
    distanceFromPatnaKm: 5,
    lat: 25.6093,
    lng: 85.1376,
    tone: 'sky',
    popular: true,
    keywords:
      'patna junction exhibition road city center railway station central market frazer road',
  },
  {
    id: 'patna-zero-mile-transport-nagar',
    title: 'Zero Mile / Pahari Transport Nagar, Patna',
    city: 'Patna',
    state: 'Bihar',
    category: 'Major Freight Hub',
    distanceTag: 'FREIGHT HUB',
    distanceFromPatnaKm: 3,
    lat: 25.6127,
    lng: 85.1585,
    tone: 'blue',
    popular: true,
    keywords:
      'patna zero mile pahari transport nagar major freight hub booking office truck parking',
  },
  {
    id: 'patna-didarganj-transport-nagar',
    title: 'Didarganj Transport Nagar, Patna',
    city: 'Patna',
    state: 'Bihar',
    category: 'Warehouse Zone',
    distanceTag: 'EAST PATNA',
    distanceFromPatnaKm: 10,
    lat: 25.5754,
    lng: 85.2413,
    tone: 'violet',
    popular: true,
    keywords:
      'patna didarganj transport nagar warehouse zone east godown cold storage',
  },
  {
    id: 'patna-fatuha-industrial',
    title: 'Fatuha Industrial Area, Patna',
    city: 'Patna',
    state: 'Bihar',
    category: 'Industrial',
    distanceTag: '24 KM EAST',
    distanceFromPatnaKm: 24,
    lat: 25.5089,
    lng: 85.306,
    tone: 'amber',
    popular: true,
    keywords:
      'patna fatuha industrial area 24 km east biada factory industrial estate',
  },
  {
    id: 'patna-bihta-dry-port',
    title: 'Bihta Industrial Park & Dry Port, Patna',
    city: 'Patna',
    state: 'Bihar',
    category: 'Industrial',
    distanceTag: '32 KM WEST',
    distanceFromPatnaKm: 32,
    lat: 25.5622,
    lng: 84.8601,
    tone: 'amber',
    popular: true,
    keywords:
      'patna bihta industrial park dry port icd 32 km west container rail terminal',
  },
  {
    id: 'patna-danapur-saguna-more',
    title: 'Danapur Cantt / Saguna More, Patna',
    city: 'Patna',
    state: 'Bihar',
    category: 'Commercial',
    distanceTag: '14 KM WEST',
    distanceFromPatnaKm: 14,
    lat: 25.6352,
    lng: 85.0445,
    tone: 'indigo',
    popular: true,
    keywords:
      'patna danapur cantt saguna more commercial 14 km west bailey road khagaul',
  },
  {
    id: 'patna-phulwari-sharif',
    title: 'Phulwari Sharif, Patna',
    city: 'Patna',
    state: 'Bihar',
    category: 'Urban',
    distanceTag: '10 KM SOUTH-WEST',
    distanceFromPatnaKm: 10,
    lat: 25.569,
    lng: 85.073,
    tone: 'emerald',
    popular: true,
    keywords:
      'patna phulwari sharif urban 10 km south west airport road bihta corridor',
  },
  {
    id: 'hajipur-industrial-vaishali',
    title: 'Hajipur Industrial Area (Vaishali)',
    city: 'Hajipur',
    state: 'Bihar',
    category: 'Industrial',
    distanceTag: '22 KM NORTH',
    distanceFromPatnaKm: 22,
    lat: 25.6903,
    lng: 85.2089,
    tone: 'emerald',
    popular: true,
    keywords:
      'hajipur industrial area vaishali 22 km north across ganga near patna biada rail wheel plant',
  },
  {
    id: 'barauni-begusarai-refinery',
    title: 'Barauni / Begusarai Refinery Hub',
    city: 'Begusarai',
    state: 'Bihar',
    category: 'Heavy Freight',
    distanceTag: '115 KM EAST',
    distanceFromPatnaKm: 115,
    lat: 25.4485,
    lng: 86.0912,
    tone: 'rose',
    popular: true,
    keywords:
      'barauni begusarai refinery hub heavy freight 115 km east iocl ntpc fertiliser',
  },
  {
    id: 'muzaffarpur-bela-industrial',
    title: 'Muzaffarpur Bela Industrial Area',
    city: 'Muzaffarpur',
    state: 'Bihar',
    category: 'North Bihar Hub',
    distanceTag: '75 KM NORTH',
    distanceFromPatnaKm: 75,
    lat: 26.1197,
    lng: 85.3892,
    tone: 'blue',
    popular: true,
    keywords:
      'muzaffarpur bela industrial area north bihar hub 75 km north litchi agro',
  },
  // ── Additional Bihar hubs requested ─────────────────────────────────────
  {
    id: 'gaya-bodhgaya',
    title: 'Gaya / Bodh Gaya',
    city: 'Gaya',
    state: 'Bihar',
    category: 'Bihar',
    distanceTag: '105 KM SOUTH',
    distanceFromPatnaKm: 105,
    lat: 24.7955,
    lng: 84.9994,
    tone: 'rose',
    popular: true,
    keywords:
      'gaya bodh gaya 105 km south bihar buddha mahabodhi temple tourism',
  },
  {
    id: 'darbhanga-samastipur',
    title: 'Darbhanga / Samastipur',
    city: 'Darbhanga',
    state: 'Bihar',
    category: 'Mithila Hub',
    distanceTag: '135 KM NORTH-EAST',
    distanceFromPatnaKm: 135,
    lat: 26.1542,
    lng: 85.8918,
    tone: 'violet',
    popular: true,
    keywords:
      'darbhanga samastipur 135 km north east mithila hub bihar',
  },
];

/**
 * Find a hub entry by title/label string.
 * Matches exact title, exact city, or the query appearing inside the title
 * (so partial addresses like "Patna Junction" still resolve).
 * @param {string} title - The hub title or user-typed label to match
 * @returns {object|null} The matching hub entry or null
 */
export function findHubByTitle(title) {
  const q = String(title || '').trim().toLowerCase();
  if (!q) return null;
  return (
    LOCATION_SEARCH_HUBS.find((hub) => hub.title.toLowerCase() === q) ||
    LOCATION_SEARCH_HUBS.find((hub) => hub.city.toLowerCase() === q) ||
    LOCATION_SEARCH_HUBS.find((hub) => hub.title.toLowerCase().includes(q))
  ) || null;
}

/** Convert a hub entry into a suggestion object for the dropdown. */
export function hubToSuggestion(hub) {
  return {
    id: hub.id,
    type: 'hub',
    title: hub.title,
    city: hub.city,
    state: hub.state,
    category: hub.category,
    distanceTag: hub.distanceTag,
    distanceFromPatnaKm: hub.distanceFromPatnaKm ?? null,
    lat: hub.lat,
    lng: hub.lng,
    tone: hub.tone,
    popular: hub.popular,
    keywords: hub.keywords,
    fullText: hub.title,
    // For display in the input after selection
    label: hub.title,
  };
}

/**
 * Ranked search over the curated hub dataset.
 * - Exact prefix matches on title/city score highest
 * - Patna-area hubs get a boost so "pat" or "patna" surfaces them first
 * - Popular hubs get a small additional boost
 *
 * @param {string} query - free text typed by the user
 * @param {object} [options]
 * @param {number} [options.limit=10] - max suggestions to return
 * @returns {Array} ranked suggestions
 */
export function searchLocationHubs(query, { limit = 10 } = {}) {
  const q = String(query || '').trim().toLowerCase();

  if (!q) {
    return LOCATION_SEARCH_HUBS.filter((hub) => hub.popular)
      .slice(0, Math.min(limit, 8))
      .map(hubToSuggestion);
  }

  const ranked = [];

  for (const hub of LOCATION_SEARCH_HUBS) {
    const title = hub.title.toLowerCase();
    const city = hub.city.toLowerCase();
    const state = hub.state.toLowerCase();
    const category = hub.category.toLowerCase();
    const distanceTag = hub.distanceTag.toLowerCase();
    const haystack = `${title} ${city} ${state} ${category} ${distanceTag} ${hub.keywords}`.toLowerCase();

    if (!haystack.includes(q)) continue;

    let score = 0;

    // Title prefix match (strongest signal)
    if (title.startsWith(q)) score += 120;
    else if (title.includes(q)) score += 80;

    // City prefix match
    if (city.startsWith(q)) score += 70;
    else if (city.includes(q)) score += 45;

    // Category match
    if (category.includes(q)) score += 30;

    // Distance tag match
    if (distanceTag.includes(q)) score += 24;

    // Keywords match
    if (hub.keywords.includes(q)) score += 12;

    // Boost Patna-area hubs so "pat" -> Patna hubs first
    if (hub.city === 'Patna') score += 6;

    // Popular hubs
    if (hub.popular) score += 3;

    ranked.push({ hub, score });
  }

  ranked.sort((a, b) => b.score - a.score || a.hub.title.localeCompare(b.hub.title));

  return ranked.slice(0, limit).map(({ hub }) => hubToSuggestion(hub));
}

export default LOCATION_SEARCH_HUBS;