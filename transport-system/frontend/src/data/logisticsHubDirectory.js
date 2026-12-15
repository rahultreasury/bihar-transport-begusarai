/**
 * logisticsHubDirectory.js
 * ---------------------------------------------------------------------------
 * Instant, offline-first freight-hub directory for the New Enquiry console.
 *
 * WHY THIS EXISTS
 * Google Places is excellent but never guaranteed: the API key can be missing,
 * quota can be exhausted, a corporate network can block maps.googleapis.com, or
 * the request can simply be slow. A dispatcher taking a booking over the phone
 * cannot wait. This directory is the deterministic Source B that is merged with
 * live Google predictions in the location dropdown, so a useful, categorised
 * suggestion list is available in the same keystroke that produces "Patna".
 *
 * Coordinates are approximate transport-nagar / industrial-area centroids. They
 * are only used for the optimistic map preview and the offline road estimate;
 * a successful Google Directions response always replaces them.
 */

export const FREIGHT_HUBS = [
  /* ── Patna core + the nearby logistics belt requested by operations ───── */
  {
    id: 'patna-junction-exhibition',
    title: 'Patna Junction / Exhibition Road, Patna',
    city: 'Patna',
    state: 'Bihar',
    pin: '800001',
    category: 'City Center',
    distanceTag: 'CENTRAL',
    lat: 25.6093,
    lng: 85.1376,
    tone: 'sky',
    popular: true,
    keywords:
      'patna junction exhibition road city center railway station 800001 central market frazer road',
  },
  {
    id: 'patna-zero-mile-transport-nagar',
    title: 'Zero Mile / Pahari Transport Nagar, Patna',
    city: 'Patna',
    state: 'Bihar',
    pin: '800007',
    category: 'Major Freight Hub',
    distanceTag: 'FREIGHT HUB',
    lat: 25.6127,
    lng: 85.1585,
    tone: 'blue',
    popular: true,
    keywords:
      'patna zero mile pahari transport nagar major freight hub 800007 booking office truck parking',
  },
  {
    id: 'patna-didarganj-transport-nagar',
    title: 'Didarganj Transport Nagar, Patna',
    city: 'Patna',
    state: 'Bihar',
    pin: '800008',
    category: 'Warehouse Zone',
    distanceTag: 'EAST PATNA',
    lat: 25.5754,
    lng: 85.2413,
    tone: 'violet',
    popular: true,
    keywords:
      'patna didarganj transport nagar warehouse zone 800008 ganga river east godown cold storage',
  },
  {
    id: 'patna-fatuha-industrial',
    title: 'Fatuha Industrial Area, Patna',
    city: 'Patna',
    state: 'Bihar',
    pin: '803201',
    category: 'Industrial',
    distanceTag: '24 KM EAST',
    lat: 25.5089,
    lng: 85.306,
    tone: 'amber',
    popular: true,
    keywords:
      'patna fatuha industrial area 24 km east 803201 biada factory industrial estate',
  },
  {
    id: 'patna-bihta-dry-port',
    title: 'Bihta Industrial Park & Dry Port, Patna',
    city: 'Patna',
    state: 'Bihar',
    pin: '801103',
    category: 'Industrial',
    distanceTag: '32 KM WEST',
    lat: 25.5622,
    lng: 84.8601,
    tone: 'amber',
    popular: true,
    keywords:
      'patna bihta industrial park dry port icd 32 km west 801103 container rail terminal',
  },
  {
    id: 'patna-danapur-saguna-more',
    title: 'Danapur Cantt / Saguna More, Patna',
    city: 'Patna',
    state: 'Bihar',
    pin: '801503',
    category: 'Commercial',
    distanceTag: '14 KM WEST',
    lat: 25.6352,
    lng: 85.0445,
    tone: 'indigo',
    popular: true,
    keywords:
      'patna danapur cantt saguna more commercial 14 km west 801503 bailey road khagaul',
  },
  {
    id: 'patna-phulwari-sharif',
    title: 'Phulwari Sharif, Patna',
    city: 'Patna',
    state: 'Bihar',
    pin: '801505',
    category: 'Urban',
    distanceTag: '10 KM SOUTH-WEST',
    lat: 25.569,
    lng: 85.073,
    tone: 'emerald',
    popular: true,
    keywords:
      'patna phulwari sharif urban 10 km south west 801505 airport road bihta corridor',
  },
  {
    id: 'hajipur-industrial-vaishali',
    title: 'Hajipur Industrial Area (Vaishali)',
    city: 'Hajipur',
    state: 'Bihar',
    pin: '844101',
    category: 'Industrial',
    distanceTag: '22 KM NORTH',
    lat: 25.6903,
    lng: 85.2089,
    tone: 'emerald',
    popular: true,
    keywords:
      'hajipur industrial area vaishali 22 km north across ganga near patna 844101 biada rail wheel plant',
  },
  {
    id: 'barauni-begusarai-refinery',
    title: 'Barauni / Begusarai Refinery Hub',
    city: 'Begusarai',
    state: 'Bihar',
    pin: '851114',
    category: 'Heavy Freight',
    distanceTag: '115 KM EAST',
    lat: 25.4485,
    lng: 86.0912,
    tone: 'rose',
    popular: true,
    keywords:
      'barauni begusarai refinery hub heavy freight near patna 115 km east 851114 iocl ntpc fertiliser',
  },
  {
    id: 'muzaffarpur-bela-industrial',
    title: 'Muzaffarpur Bela Industrial Area',
    city: 'Muzaffarpur',
    state: 'Bihar',
    pin: '842001',
    category: 'North Bihar Hub',
    distanceTag: '75 KM NORTH',
    lat: 26.1197,
    lng: 85.3892,
    tone: 'blue',
    popular: true,
    keywords:
      'muzaffarpur bela industrial area north bihar hub near patna 75 km north 842001 litchi agro',
  },

  /* ── Greater Bihar freight network ────────────────────────────────────── */
  {
    id: 'begusarai-transport-nagar',
    title: 'Begusarai Transport Nagar / Kapasiya Chowk',
    city: 'Begusarai',
    state: 'Bihar',
    pin: '851101',
    category: 'District Freight Hub',
    distanceTag: 'BEGUSARAI',
    lat: 25.4268,
    lng: 86.1215,
    tone: 'emerald',
    popular: true,
    keywords:
      'begusarai transport nagar kapasiya chowk 851101 district freight hub zero mile harpur',
  },
  {
    id: 'barauni-junction-goods-shed',
    title: 'Barauni Junction / Tilrath Goods Shed',
    city: 'Begusarai',
    state: 'Bihar',
    pin: '851112',
    category: 'Rail Freight',
    distanceTag: 'RAIL GOODS',
    lat: 25.4722,
    lng: 85.9815,
    tone: 'violet',
    popular: false,
    keywords:
      'barauni junction tilrath goods shed railway freight 851112 wagon loading begusarai',
  },
  {
    id: 'gaya-delha-transport-nagar',
    title: 'Gaya Delha Transport Nagar',
    city: 'Gaya',
    state: 'Bihar',
    pin: '823001',
    category: 'South Bihar Hub',
    distanceTag: 'GAYA',
    lat: 24.797,
    lng: 84.999,
    tone: 'amber',
    popular: true,
    keywords:
      'gaya delha transport nagar south bihar hub 823001 bodh gaya pilgrim freight',
  },
  {
    id: 'bodh-gaya-industrial',
    title: 'Bodh Gaya Road Industrial Area, Gaya',
    city: 'Gaya',
    state: 'Bihar',
    pin: '824231',
    category: 'Industrial',
    distanceTag: 'BODH GAYA',
    lat: 24.7041,
    lng: 84.9906,
    tone: 'amber',
    popular: false,
    keywords:
      'bodh gaya road industrial area gaya 824231 biada factory warehousing',
  },
  {
    id: 'darbhanga-transport-nagar',
    title: 'Darbhanga Transport Nagar',
    city: 'Darbhanga',
    state: 'Bihar',
    pin: '846001',
    category: 'North Bihar Hub',
    distanceTag: 'DARBHANGA',
    lat: 26.1542,
    lng: 85.8918,
    tone: 'blue',
    popular: false,
    keywords:
      'darbhanga transport nagar north bihar hub 846001 mithilanchal freight market',
  },
  {
    id: 'samastipur-goods-shed',
    title: 'Samastipur Goods Shed / Station Road',
    city: 'Samastipur',
    state: 'Bihar',
    pin: '848101',
    category: 'Rail Freight',
    distanceTag: 'SAMASTIPUR',
    lat: 25.8618,
    lng: 85.7825,
    tone: 'violet',
    popular: false,
    keywords:
      'samastipur goods shed station road railway freight 848101 north bihar',
  },
  {
    id: 'bhagalpur-industrial-estate',
    title: 'Bhagalpur Industrial Estate',
    city: 'Bhagalpur',
    state: 'Bihar',
    pin: '812001',
    category: 'Eastern Hub',
    distanceTag: 'BHAGALPUR',
    lat: 25.2425,
    lng: 86.9842,
    tone: 'rose',
    popular: false,
    keywords:
      'bhagalpur industrial estate silk city eastern hub 812001 manufacturing warehouse',
  },
  {
    id: 'purnia-freight-terminal',
    title: 'Purnia Freight Terminal',
    city: 'Purnia',
    state: 'Bihar',
    pin: '854301',
    category: 'Seemanchal Hub',
    distanceTag: 'PURNIA',
    lat: 25.7771,
    lng: 87.4753,
    tone: 'rose',
    popular: false,
    keywords:
      'purnia freight terminal seemanchal hub 854301 north east bihar transport',
  },
  {
    id: 'nalanda-biharsharif-industrial',
    title: 'Nalanda Industrial Zone, Biharsharif',
    city: 'Biharsharif',
    state: 'Bihar',
    pin: '803101',
    category: 'Industrial',
    distanceTag: 'NALANDA',
    lat: 25.1982,
    lng: 85.5237,
    tone: 'amber',
    popular: false,
    keywords:
      'nalanda biharsharif industrial zone 803101 biada rajgir corridor',
  },
  {
    id: 'sasaram-rohtas-corridor',
    title: 'Sasaram / Rohtas Industrial Corridor',
    city: 'Sasaram',
    state: 'Bihar',
    pin: '821115',
    category: 'Industrial',
    distanceTag: 'ROHTAS',
    lat: 24.9505,
    lng: 84.0303,
    tone: 'amber',
    popular: false,
    keywords:
      'sasaram rohtas industrial corridor 821115 cement stone crushing nh-19',
  },
  {
    id: 'mokama-rail-freight',
    title: 'Mokama Rail Freight Terminal',
    city: 'Mokama',
    state: 'Bihar',
    pin: '803301',
    category: 'Rail Freight',
    distanceTag: 'MOKAMA',
    lat: 25.3922,
    lng: 85.8962,
    tone: 'violet',
    popular: false,
    keywords:
      'mokama rail freight terminal 803301 railway yard nh-31 patna',
  },

  /* ── Pan-India trunk hubs ─────────────────────────────────────────────── */
  {
    id: 'delhi-sanjay-gandhi-transport-nagar',
    title: 'Sanjay Gandhi Transport Nagar, Delhi',
    city: 'Delhi',
    state: 'Delhi',
    pin: '110042',
    category: 'National Freight Hub',
    distanceTag: 'DELHI NCR',
    lat: 28.741,
    lng: 77.139,
    tone: 'rose',
    popular: true,
    keywords:
      'delhi sanjay gandhi transport nagar ncr national freight hub 110042 azadpur alipur',
  },
  {
    id: 'mumbai-bhiwandi-logistics-park',
    title: 'Bhiwandi Logistics Park, Mumbai',
    city: 'Bhiwandi',
    state: 'Maharashtra',
    pin: '421302',
    category: 'Logistics Park',
    distanceTag: 'MUMBAI',
    lat: 19.2813,
    lng: 73.0483,
    tone: 'sky',
    popular: false,
    keywords:
      'mumbai bhiwandi logistics park 421302 warehousing port nh-48 mumbai nashik highway',
  },
  {
    id: 'nhava-sheva-jnpt',
    title: 'JNPT / Nhava Sheva Port, Navi Mumbai',
    city: 'Navi Mumbai',
    state: 'Maharashtra',
    pin: '400707',
    category: 'Port Terminal',
    distanceTag: 'JNPT',
    lat: 18.9505,
    lng: 72.9505,
    tone: 'blue',
    popular: false,
    keywords:
      'jnpt nhava sheva port navi mumbai 400707 container terminal export import',
  },
  {
    id: 'kolkata-dhulagarh-hub',
    title: 'Dhulagarh / Howrah Transport Hub, Kolkata',
    city: 'Kolkata',
    state: 'West Bengal',
    pin: '711302',
    category: 'Eastern Gateway',
    distanceTag: 'KOLKATA',
    lat: 22.5615,
    lng: 88.162,
    tone: 'emerald',
    popular: false,
    keywords:
      'kolkata howrah dhulagarh transport hub 711302 eastern gateway port dock',
  },
  {
    id: 'bengaluru-nelamangala',
    title: 'Nelamangala Transport Nagar, Bengaluru',
    city: 'Bengaluru',
    state: 'Karnataka',
    pin: '562123',
    category: 'South Hub',
    distanceTag: 'BENGALURU',
    lat: 13.0998,
    lng: 77.3936,
    tone: 'indigo',
    popular: false,
    keywords:
      'bengaluru nelamangala transport nagar 562123 south hub nh-48 peenya',
  },
  {
    id: 'chennai-madhavaram',
    title: 'Madhavaram Truck Terminal, Chennai',
    city: 'Chennai',
    state: 'Tamil Nadu',
    pin: '600060',
    category: 'South Hub',
    distanceTag: 'CHENNAI',
    lat: 13.1482,
    lng: 80.2313,
    tone: 'sky',
    popular: false,
    keywords:
      'chennai madhavaram truck terminal 600060 south hub port container',
  },
  {
    id: 'ahmedabad-naroda',
    title: 'Naroda Industrial Estate, Ahmedabad',
    city: 'Ahmedabad',
    state: 'Gujarat',
    pin: '382330',
    category: 'Industrial',
    distanceTag: 'AHMEDABAD',
    lat: 23.0692,
    lng: 72.6444,
    tone: 'amber',
    popular: false,
    keywords:
      'ahmedabad naroda industrial estate 382330 gujarat manufacturing chemical',
  },
  {
    id: 'surat-kamrej',
    title: 'Kamrej Transport Nagar, Surat',
    city: 'Surat',
    state: 'Gujarat',
    pin: '394185',
    category: 'Textile Hub',
    distanceTag: 'SURAT',
    lat: 21.2682,
    lng: 72.9587,
    tone: 'violet',
    popular: false,
    keywords:
      'surat kamrej transport nagar 394185 textile hub gujarat nh-48',
  },
  {
    id: 'jaipur-sitapura',
    title: 'Sitapura Industrial Area, Jaipur',
    city: 'Jaipur',
    state: 'Rajasthan',
    pin: '302022',
    category: 'North-West Hub',
    distanceTag: 'JAIPUR',
    lat: 26.7768,
    lng: 75.8332,
    tone: 'amber',
    popular: false,
    keywords:
      'jaipur sitapura industrial area 302022 north west hub riico logistics',
  },
  {
    id: 'lucknow-transport-nagar',
    title: 'Transport Nagar, Lucknow',
    city: 'Lucknow',
    state: 'Uttar Pradesh',
    pin: '226012',
    category: 'Awadh Hub',
    distanceTag: 'LUCKNOW',
    lat: 26.7872,
    lng: 80.8931,
    tone: 'emerald',
    popular: false,
    keywords:
      'lucknow transport nagar 226012 awadh hub up freight terminal',
  },
  {
    id: 'kanpur-juhi-transport-nagar',
    title: 'Juhi Transport Nagar, Kanpur',
    city: 'Kanpur',
    state: 'Uttar Pradesh',
    pin: '208014',
    category: 'Industrial Hub',
    distanceTag: 'KANPUR',
    lat: 26.4491,
    lng: 80.3256,
    tone: 'rose',
    popular: false,
    keywords:
      'kanpur juhi transport nagar 208014 industrial hub leather textile',
  },
  {
    id: 'varanasi-sarnath',
    title: 'Varanasi Transport Nagar / Sarnath',
    city: 'Varanasi',
    state: 'Uttar Pradesh',
    pin: '221007',
    category: 'Eastern UP Hub',
    distanceTag: 'VARANASI',
    lat: 25.3762,
    lng: 82.9739,
    tone: 'sky',
    popular: false,
    keywords:
      'varanasi sarnath transport nagar 221007 eastern up hub silk carpet',
  },
  {
    id: 'ranchi-transport-nagar',
    title: 'Ranchi Transport Nagar',
    city: 'Ranchi',
    state: 'Jharkhand',
    pin: '834001',
    category: 'Jharkhand Hub',
    distanceTag: 'RANCHI',
    lat: 23.3441,
    lng: 85.3096,
    tone: 'indigo',
    popular: false,
    keywords:
      'ranchi transport nagar 834001 jharkhand hub steel mining',
  },
  {
    id: 'jamshedpur-adityapur',
    title: 'Adityapur Industrial Area, Jamshedpur',
    city: 'Jamshedpur',
    state: 'Jharkhand',
    pin: '832109',
    category: 'Industrial',
    distanceTag: 'JAMSHEDPUR',
    lat: 22.8046,
    lng: 86.2029,
    tone: 'amber',
    popular: false,
    keywords:
      'jamshedpur adityapur industrial area 832109 jharkhand auto steel',
  },
  {
    id: 'guwahati-betkuchi',
    title: 'Betkuchi Transport Nagar, Guwahati',
    city: 'Guwahati',
    state: 'Assam',
    pin: '781040',
    category: 'North-East Gateway',
    distanceTag: 'GUWAHATI',
    lat: 26.1445,
    lng: 91.7362,
    tone: 'emerald',
    popular: false,
    keywords:
      'guwahati betkuchi transport nagar 781040 north east gateway assam',
  },
];

/** Short, operator-friendly display for a hub. */
export function hubToSuggestion(hub) {
  return {
    type: 'hub',
    id: hub.id,
    placeId: null,
    title: hub.title,
    mainText: hub.title,
    secondaryText: `${hub.category} · ${hub.state} · ${hub.pin}`,
    fullText: hub.title,
    city: hub.city,
    state: hub.state,
    pin: hub.pin,
    category: hub.category,
    distanceTag: hub.distanceTag,
    tone: hub.tone,
    lat: hub.lat,
    lng: hub.lng,
    keywords: hub.keywords,
  };
}

/**
 * Ranked directory search. Exact title/city matches outrank keyword matches so
 * typing "Patna" puts Patna's transport nagars first and the surrounding belt
 * (Hajipur, Barauni, Muzaffarpur) immediately after them.
 */
export function filterFreightHubs(query, { limit = 10 } = {}) {
  const q = String(query || '').trim().toLowerCase();

  if (!q) {
    return FREIGHT_HUBS.filter((hub) => hub.popular)
      .slice(0, Math.min(limit, 8))
      .map(hubToSuggestion);
  }

  const ranked = [];

  for (const hub of FREIGHT_HUBS) {
    const title = hub.title.toLowerCase();
    const city = hub.city.toLowerCase();
    const state = hub.state.toLowerCase();
    const category = hub.category.toLowerCase();
    const haystack = `${title} ${city} ${state} ${hub.pin} ${category} ${hub.distanceTag} ${hub.keywords}`.toLowerCase();

    if (!haystack.includes(q)) continue;

    let score = 0;
    if (title.startsWith(q)) score += 120;
    else if (title.includes(q)) score += 80;
    if (city.startsWith(q)) score += 70;
    else if (city.includes(q)) score += 45;
    if (hub.pin.startsWith(q)) score += 50;
    if (category.includes(q)) score += 30;
    if (hub.distanceTag.toLowerCase().includes(q)) score += 24;
    if (hub.keywords.includes(q)) score += 12;
    if (hub.city === 'Patna') score += 6;
    if (hub.popular) score += 3;

    ranked.push({ hub, score });
  }

  ranked.sort((a, b) => b.score - a.score || a.hub.title.localeCompare(b.hub.title));

  return ranked.slice(0, limit).map(({ hub }) => hubToSuggestion(hub));
}

export function findHubByTitle(title) {
  const needle = String(title || '').trim().toLowerCase();
  if (!needle) return null;
  const hub = FREIGHT_HUBS.find((item) => item.title.toLowerCase() === needle);
  return hub ? hubToSuggestion(hub) : null;
}

export function findHubById(id) {
  const hub = FREIGHT_HUBS.find((item) => item.id === id);
  return hub ? hubToSuggestion(hub) : null;
}

export const POPULAR_FREIGHT_ROUTES = [
  {
    id: 'patna-begusarai',
    label: 'Patna → Begusarai',
    fromId: 'patna-zero-mile-transport-nagar',
    toId: 'barauni-begusarai-refinery',
  },
  {
    id: 'patna-muzaffarpur',
    label: 'Patna → Muzaffarpur',
    fromId: 'patna-zero-mile-transport-nagar',
    toId: 'muzaffarpur-bela-industrial',
  },
  {
    id: 'patna-gaya',
    label: 'Patna → Gaya',
    fromId: 'patna-junction-exhibition',
    toId: 'gaya-delha-transport-nagar',
  },
  {
    id: 'bihta-hajipur',
    label: 'Bihta → Hajipur',
    fromId: 'patna-bihta-dry-port',
    toId: 'hajipur-industrial-vaishali',
  },
];

/** Tone (Tailwind-safe) used by the dropdown category pill. */
export const HUB_TONE_CLASSES = {
  emerald: 'bg-[#ECFDF5] text-[#047857] ring-1 ring-[#A7F3D0]',
  blue: 'bg-[#EFF6FF] text-[#1D4ED8] ring-1 ring-[#BFDBFE]',
  amber: 'bg-[#FFFBEB] text-[#B45309] ring-1 ring-[#FDE68A]',
  violet: 'bg-[#F5F3FF] text-[#6D28D9] ring-1 ring-[#DDD6FE]',
  sky: 'bg-[#F0F9FF] text-[#0369A1] ring-1 ring-[#BAE6FD]',
  indigo: 'bg-[#EEF2FF] text-[#4338CA] ring-1 ring-[#C7D2FE]',
  rose: 'bg-[#FFF1F2] text-[#BE123C] ring-1 ring-[#FECDD3]',
};
