/**
 * places/localDataset.js
 * ---------------------------------------------------------------------------
 * The offline gazetteer used when the upstream provider is unavailable, the
 * circuit breaker is open, or no provider key is configured.
 *
 * It is intentionally curated for freight: state capitals / district towns,
 * major railway junctions, airports, industrial estates, transport nagars and
 * the Bihar logistics corridor. Coordinates are WGS-84 and good enough to
 * price a route; the UI labels these results exactly like live ones.
 *
 * This is NOT seed data for the database. It is a read-only fallback index.
 */

'use strict';

const { rankSuggestions, distanceMeters } = require('./ranking');

function slug(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * @typedef {object} LocalPlace
 * @property {string} id
 * @property {string} name
 * @property {string} state
 * @property {string} city
 * @property {string} district
 * @property {string} pincode
 * @property {number} lat
 * @property {number} lng
 * @property {import('./mapping').PlaceType} placeType
 * @property {string[]} aliases
 */

/** @type {LocalPlace[]} */
const PLACES = [];

function add(place) {
  const city = place.city || place.name;
  const id = place.id || `local:${slug(place.name)}-${slug(place.state)}`;
  PLACES.push({
    id,
    name: place.name,
    state: place.state,
    city,
    district: place.district || city,
    pincode: place.pincode || '',
    lat: place.lat,
    lng: place.lng,
    placeType: place.placeType || 'city',
    aliases: Array.isArray(place.aliases) ? place.aliases : [],
  });
}

/* -------------------------------------------------------------------------- */
/* Bihar — the home network                                                    */
/* -------------------------------------------------------------------------- */

const BIHAR_CITIES = [
  ['Patna', 25.5941, 85.1376, '800001'],
  ['Gaya', 24.7955, 84.9994, '823001'],
  ['Bhagalpur', 25.2425, 86.9842, '812001'],
  ['Muzaffarpur', 26.1209, 85.3647, '842001'],
  ['Purnia', 25.7771, 87.4753, '854301'],
  ['Darbhanga', 26.1542, 85.8918, '846004'],
  ['Bihar Sharif', 25.1982, 85.5239, '803101'],
  ['Ara', 25.5541, 84.6636, '802301'],
  ['Katihar', 25.5391, 87.5719, '854105'],
  ['Munger', 25.3708, 86.4734, '811201'],
  ['Begusarai', 25.4182, 86.1272, '851101'],
  ['Chhapra', 25.7815, 84.7274, '841301'],
  ['Siwan', 26.2166, 84.3633, '841226'],
  ['Sasaram', 24.949, 84.0314, '821115'],
  ['Hajipur', 25.6858, 85.2094, '844101'],
  ['Motihari', 26.6471, 84.9167, '845401'],
  ['Bettiah', 26.8021, 84.5028, '845438'],
  ['Saharsa', 25.8808, 86.6007, '852201'],
  ['Madhepura', 25.9218, 86.702, '852113'],
  ['Samastipur', 25.657, 85.2967, '848101'],
  ['Madhubani', 26.2489, 85.8918, '847211'],
  ['Sitamarhi', 26.5969, 85.6287, '843301'],
  ['Supaul', 26.1147, 86.5726, '852131'],
  ['Bihar Sharif (Nalanda)', 25.1982, 85.5239, '803101'],
  ['Aurangabad', 24.7514, 84.9499, '824101'],
  ['Buxar', 25.5645, 83.9773, '802101'],
  ['Jehanabad', 25.7333, 84.9833, '804408'],
  ['Nawada', 24.8386, 85.1068, '805110'],
  ['Jamui', 24.9156, 86.6364, '811307'],
  ['Banka', 24.8526, 86.9353, '813102'],
  ['Kishanganj', 26.1025, 87.9536, '855107'],
  ['Araria', 26.2121, 87.5087, '854311'],
  ['Sheohar', 26.65, 84.6833, '843329'],
  ['Sheikhpura', 25.1394, 85.8503, '811105'],
  ['Lakhisarai', 25.368, 86.206, '811311'],
  ['Gopalganj', 26.8472, 84.55, '841428'],
  ['Arwal', 25.5541, 84.6636, '804401'],
];

for (const [name, lat, lng, pincode] of BIHAR_CITIES) {
  add({
    name,
    state: 'Bihar',
    city: name.replace(/\s*\(.*\)$/, ''),
    lat,
    lng,
    pincode,
    placeType: 'city',
    aliases: name.includes('(') ? [name.replace(/\s*\(.*\)$/, '')] : [],
  });
}

/* Patna neighbourhoods / freight landmarks */
[
  ['Patna Junction Railway Station', 25.6029, 85.1394, 'transit_station', '800001', ['Patna Junction', 'PNBE']],
  ['Patliputra Junction Railway Station', 25.6175, 85.1047, 'transit_station', '800013', ['Patliputra Junction', 'PPTA']],
  ['Danapur Railway Station', 25.6333, 85.05, 'transit_station', '801503', ['Danapur']],
  ['Rajendra Nagar Terminal', 25.6093, 85.1586, 'transit_station', '800016', ['Rajendra Nagar']],
  ['Patna Zoo (Sanjay Gandhi Biological Park)', 25.6093, 85.1006, 'landmark', '800001', ['Patna Zoo', 'Sanjay Gandhi Biological Park']],
  ['Gandhi Maidan', 25.6116, 85.1438, 'landmark', '800001', ['Gandhi Maidan']],
  ['Takht Sri Patna Sahib', 25.5988, 85.2197, 'landmark', '800008', ['Patna Sahib']],
  ['Patliputra Industrial Area', 25.6125, 85.0925, 'industrial_area', '800013', ['Patliputra', 'Patna Industrial Area']],
  ['Transport Nagar, Patna', 25.5966, 85.1113, 'industrial_area', '800013', ['Transport Nagar Patna', 'Patna Transport Nagar']],
  ['Fatuha Industrial Area', 25.5083, 85.3104, 'industrial_area', '803201', ['Fatuha', 'Fatwa Industrial Area']],
  ['Kankarbagh', 25.5952, 85.1663, 'locality', '800020', ['Kankarbagh']],
  ['Boring Road', 25.619, 85.1254, 'locality', '800001', ['Boring Road']],
  ['Bailey Road', 25.6142, 85.1038, 'locality', '800001', ['Bailey Road']],
  ['Jay Prakash Narayan Airport, Patna', 25.5913, 85.088, 'transit_station', '800014', ['Patna Airport', 'JPN Airport']],
].forEach(([name, lat, lng, placeType, pincode, aliases]) =>
  add({ name, state: 'Bihar', city: 'Patna', lat, lng, placeType, pincode, aliases })
);

/* Bihar industrial / transport hubs outside Patna */
[
  ['Barauni Industrial Area', 25.4712, 85.9754, 'Begusarai', '851112', ['Barauni', 'Barauni Refinery']],
  ['Begusarai Industrial Area', 25.4182, 86.1272, 'Begusarai', '851101', ['Begusarai Industrial Estate']],
  ['Hajipur Industrial Area', 25.6858, 85.2094, 'Hajipur', '844101', ['Hajipur Industrial Estate']],
  ['Muzaffarpur Industrial Area', 26.1209, 85.3647, 'Muzaffarpur', '842001', ['Muzaffarpur Industrial Estate']],
  ['Bhagalpur Industrial Area', 25.2425, 86.9842, 'Bhagalpur', '812001', ['Bhagalpur Industrial Estate']],
  ['Gaya Industrial Area', 24.7955, 84.9994, 'Gaya', '823001', ['Gaya Industrial Estate']],
  ['Barauni Junction Railway Station', 25.4656, 85.9857, 'Begusarai', '851112', ['Barauni Junction', 'BJU']],
  ['Muzaffarpur Junction Railway Station', 26.1223, 85.3857, 'Muzaffarpur', '842001', ['Muzaffarpur Junction', 'MFP']],
  ['Darbhanga Junction Railway Station', 26.1542, 85.8918, 'Darbhanga', '846004', ['Darbhanga Junction', 'DBG']],
  ['Gaya Junction Railway Station', 24.8038, 84.9968, 'Gaya', '823001', ['Gaya Junction', 'GAYA']],
  ['Bhagalpur Junction Railway Station', 25.2425, 86.9842, 'Bhagalpur', '812001', ['Bhagalpur Junction', 'BGP']],
  ['Hajipur Junction Railway Station', 25.6858, 85.2094, 'Hajipur', '844101', ['Hajipur Junction', 'HJP']],
  ['Chhapra Junction Railway Station', 25.7815, 84.7274, 'Chhapra', '841301', ['Chhapra Junction', 'CPR']],
  ['Siwan Junction Railway Station', 26.2166, 84.3633, 'Siwan', '841226', ['Siwan Junction', 'SV']],
  ['Begusarai Railway Station', 25.4182, 86.1272, 'Begusarai', '851101', ['Begusarai Station', 'BGS']],
].forEach(([name, lat, lng, city, pincode, aliases]) =>
  add({
    name,
    state: 'Bihar',
    city,
    lat,
    lng,
    pincode,
    placeType: name.includes('Railway Station') ? 'transit_station' : 'industrial_area',
    aliases,
  })
);

/* -------------------------------------------------------------------------- */
/* Pan-India cities / district headquarters                                    */
/* -------------------------------------------------------------------------- */

const INDIA_CITIES = [
  ['New Delhi', 'Delhi', 28.6139, 77.209, '110001'],
  ['Mumbai', 'Maharashtra', 19.076, 72.8777, '400001'],
  ['Kolkata', 'West Bengal', 22.5726, 88.3639, '700001'],
  ['Chennai', 'Tamil Nadu', 13.0827, 80.2707, '600001'],
  ['Bengaluru', 'Karnataka', 12.9716, 77.5946, '560001'],
  ['Hyderabad', 'Telangana', 17.385, 78.4867, '500001'],
  ['Ahmedabad', 'Gujarat', 23.0225, 72.5714, '380001'],
  ['Pune', 'Maharashtra', 18.5204, 73.8567, '411001'],
  ['Jaipur', 'Rajasthan', 26.9124, 75.7873, '302001'],
  ['Lucknow', 'Uttar Pradesh', 26.8467, 80.9462, '226001'],
  ['Kanpur', 'Uttar Pradesh', 26.4499, 80.3319, '208001'],
  ['Nagpur', 'Maharashtra', 21.1458, 79.0882, '440001'],
  ['Surat', 'Gujarat', 21.1702, 72.8311, '395001'],
  ['Visakhapatnam', 'Andhra Pradesh', 17.6868, 83.2185, '530001'],
  ['Vijayawada', 'Andhra Pradesh', 16.5062, 80.648, '520001'],
  ['Guwahati', 'Assam', 26.1445, 91.7362, '781001'],
  ['Bhubaneswar', 'Odisha', 20.2961, 85.8245, '751001'],
  ['Cuttack', 'Odisha', 20.4625, 85.883, '753001'],
  ['Ranchi', 'Jharkhand', 23.3441, 85.3096, '834001'],
  ['Jamshedpur', 'Jharkhand', 22.8046, 86.2029, '831001'],
  ['Dhanbad', 'Jharkhand', 23.7957, 86.4304, '826001'],
  ['Bokaro', 'Jharkhand', 23.6693, 86.1511, '827001'],
  ['Siliguri', 'West Bengal', 26.7271, 88.3953, '734001'],
  ['Asansol', 'West Bengal', 23.6739, 86.9524, '713301'],
  ['Howrah', 'West Bengal', 22.5958, 88.2636, '711101'],
  ['Durgapur', 'West Bengal', 23.5204, 87.3119, '713201'],
  ['Varanasi', 'Uttar Pradesh', 25.3176, 82.9739, '221001'],
  ['Gorakhpur', 'Uttar Pradesh', 26.7606, 83.3732, '273001'],
  ['Prayagraj', 'Uttar Pradesh', 25.4358, 81.8463, '211001'],
  ['Agra', 'Uttar Pradesh', 27.1767, 78.0081, '282001'],
  ['Meerut', 'Uttar Pradesh', 28.9845, 77.7064, '250001'],
  ['Ghaziabad', 'Uttar Pradesh', 28.6692, 77.4538, '201001'],
  ['Noida', 'Uttar Pradesh', 28.5355, 77.391, '201301'],
  ['Gurugram', 'Haryana', 28.4595, 77.0266, '122001'],
  ['Faridabad', 'Haryana', 28.4089, 77.3178, '121001'],
  ['Ludhiana', 'Punjab', 30.901, 75.8573, '141001'],
  ['Amritsar', 'Punjab', 31.634, 74.8723, '143001'],
  ['Chandigarh', 'Chandigarh', 30.7333, 76.7794, '160001'],
  ['Dehradun', 'Uttarakhand', 30.3165, 78.0322, '248001'],
  ['Raipur', 'Chhattisgarh', 21.2514, 81.6296, '492001'],
  ['Indore', 'Madhya Pradesh', 22.7196, 75.8577, '452001'],
  ['Bhopal', 'Madhya Pradesh', 23.2599, 77.4126, '462001'],
  ['Jabalpur', 'Madhya Pradesh', 23.1815, 79.9864, '482001'],
  ['Nashik', 'Maharashtra', 19.9975, 73.7898, '422001'],
  ['Rajkot', 'Gujarat', 22.3039, 70.8022, '360001'],
  ['Vadodara', 'Gujarat', 22.3072, 73.1812, '390001'],
  ['Jodhpur', 'Rajasthan', 26.2389, 73.0243, '342001'],
  ['Kota', 'Rajasthan', 25.2138, 75.8648, '324001'],
  ['Kochi', 'Kerala', 9.9312, 76.2673, '682001'],
  ['Thiruvananthapuram', 'Kerala', 8.5241, 76.9366, '695001'],
  ['Coimbatore', 'Tamil Nadu', 11.0168, 76.9558, '641001'],
  ['Madurai', 'Tamil Nadu', 9.9252, 78.1198, '625001'],
  ['Hubballi', 'Karnataka', 15.3647, 75.124, '580001'],
  ['Mysuru', 'Karnataka', 12.2958, 76.6394, '570001'],
  ['Jammu', 'Jammu and Kashmir', 32.7266, 74.857, '180001'],
  ['Srinagar', 'Jammu and Kashmir', 34.0837, 74.7973, '190001'],
  ['Panaji', 'Goa', 15.4909, 73.8278, '403001'],
  ['Imphal', 'Manipur', 24.817, 93.9368, '795001'],
  ['Shillong', 'Meghalaya', 25.5788, 91.8933, '793001'],
  ['Agartala', 'Tripura', 23.8315, 91.2868, '799001'],
  ['Aizawl', 'Mizoram', 23.7307, 92.7173, '796001'],
  ['Kohima', 'Nagaland', 25.6751, 94.1086, '797001'],
  ['Itanagar', 'Arunachal Pradesh', 27.0844, 93.6053, '791111'],
  ['Gangtok', 'Sikkim', 27.3389, 88.6065, '737101'],
  ['Shimla', 'Himachal Pradesh', 31.1048, 77.1734, '171001'],
  ['Dibrugarh', 'Assam', 27.4728, 94.912, '786001'],
  ['Silchar', 'Assam', 24.8333, 92.7789, '788001'],
  ['Rourkela', 'Odisha', 22.2604, 84.8536, '769001'],
  ['Berhampur', 'Odisha', 19.315, 84.7941, '760001'],
  ['Warangal', 'Telangana', 17.9689, 79.5941, '506002'],
  ['Tiruchirappalli', 'Tamil Nadu', 10.7905, 78.7047, '620001'],
  ['Salem', 'Tamil Nadu', 11.6643, 78.146, '636001'],
  ['Mangaluru', 'Karnataka', 12.9141, 74.856, '575001'],
  ['Belagavi', 'Karnataka', 15.8497, 74.4977, '590001'],
  ['Aurangabad', 'Maharashtra', 19.8762, 75.3433, '431001'],
  ['Kolhapur', 'Maharashtra', 16.705, 74.2433, '416001'],
  ['Solapur', 'Maharashtra', 17.6599, 75.9064, '413001'],
  ['Bareilly', 'Uttar Pradesh', 28.367, 79.4304, '243001'],
  ['Aligarh', 'Uttar Pradesh', 27.8974, 78.088, '202001'],
  ['Moradabad', 'Uttar Pradesh', 28.8386, 78.7733, '244001'],
  ['Jhansi', 'Uttar Pradesh', 25.4484, 78.5685, '284001'],
  ['Rudrapur', 'Uttarakhand', 28.9845, 79.4141, '263153'],
  ['Haridwar', 'Uttarakhand', 29.9457, 78.1642, '249401'],
];

for (const [name, state, lat, lng, pincode] of INDIA_CITIES) {
  add({ name, state, city: name, lat, lng, pincode, placeType: 'city' });
}

/* -------------------------------------------------------------------------- */
/* Major railway stations                                                      */
/* -------------------------------------------------------------------------- */

const STATIONS = [
  ['New Delhi Railway Station', 'New Delhi', 'Delhi', 28.6431, 77.2197, '110055', ['NDLS']],
  ['Howrah Junction Railway Station', 'Howrah', 'West Bengal', 22.5839, 88.3426, '711101', ['HWH']],
  ['Chhatrapati Shivaji Maharaj Terminus', 'Mumbai', 'Maharashtra', 18.9398, 72.8355, '400001', ['CSMT', 'CST Mumbai']],
  ['Mumbai Central Railway Station', 'Mumbai', 'Maharashtra', 18.9695, 72.8194, '400008', ['MMCT', 'Bombay Central']],
  ['Chennai Central Railway Station', 'Chennai', 'Tamil Nadu', 13.0827, 80.2755, '600003', ['MAS', 'Chennai Central']],
  ['Secunderabad Junction Railway Station', 'Hyderabad', 'Telangana', 17.4337, 78.5016, '500003', ['SC']],
  ['Vijayawada Junction Railway Station', 'Vijayawada', 'Andhra Pradesh', 16.5175, 80.6206, '520010', ['BZA']],
  ['Visakhapatnam Junction Railway Station', 'Visakhapatnam', 'Andhra Pradesh', 17.7286, 83.3043, '530004', ['VSKP', 'Vizag Junction']],
  ['Lucknow Charbagh Railway Station', 'Lucknow', 'Uttar Pradesh', 26.8312, 80.9193, '226004', ['LKO', 'Charbagh']],
  ['Kanpur Central Railway Station', 'Kanpur', 'Uttar Pradesh', 26.4531, 80.3496, '208004', ['CNB']],
  ['Guwahati Railway Station', 'Guwahati', 'Assam', 26.1825, 91.751, '781001', ['GHY']],
  ['Kamakhya Junction Railway Station', 'Guwahati', 'Assam', 26.1656, 91.6994, '781010', ['KYQ']],
  ['Ranchi Junction Railway Station', 'Ranchi', 'Jharkhand', 23.3496, 85.336, '834001', ['RNC']],
  ['Tatanagar Junction Railway Station', 'Jamshedpur', 'Jharkhand', 22.7917, 86.1846, '831001', ['TATA', 'Jamshedpur Station']],
  ['Bhubaneswar Railway Station', 'Bhubaneswar', 'Odisha', 20.2708, 85.8436, '751009', ['BBS']],
  ['Varanasi Junction Railway Station', 'Varanasi', 'Uttar Pradesh', 25.3264, 82.9866, '221002', ['BSB']],
  ['Pt. Deen Dayal Upadhyaya Junction', 'Chandauli', 'Uttar Pradesh', 25.2817, 83.1172, '232101', ['DDU', 'Mughalsarai']],
  ['Gorakhpur Junction Railway Station', 'Gorakhpur', 'Uttar Pradesh', 26.7594, 83.3819, '273001', ['GKP']],
  ['Agra Cantt Railway Station', 'Agra', 'Uttar Pradesh', 27.1573, 77.9996, '282001', ['AGC', 'Agra Cantt']],
  ['Jaipur Junction Railway Station', 'Jaipur', 'Rajasthan', 26.9196, 75.7887, '302006', ['JP']],
  ['Ahmedabad Junction Railway Station', 'Ahmedabad', 'Gujarat', 23.0258, 72.6008, '380002', ['ADI', 'Kalupur']],
  ['Pune Junction Railway Station', 'Pune', 'Maharashtra', 18.5292, 73.874, '411001', ['PUNE']],
  ['Bengaluru City Railway Station', 'Bengaluru', 'Karnataka', 12.9779, 77.5663, '560023', ['SBC', 'KSR Bengaluru']],
  ['Mysuru Junction Railway Station', 'Mysuru', 'Karnataka', 12.3183, 76.6394, '570001', ['MYS']],
  ['Ernakulam Junction Railway Station', 'Kochi', 'Kerala', 9.9702, 76.2859, '682016', ['ERS', 'Ernakulam']],
  ['Thiruvananthapuram Central Railway Station', 'Thiruvananthapuram', 'Kerala', 8.4875, 76.9525, '695001', ['TVC']],
  ['Coimbatore Junction Railway Station', 'Coimbatore', 'Tamil Nadu', 10.9968, 76.9671, '641001', ['CBE']],
  ['Madurai Junction Railway Station', 'Madurai', 'Tamil Nadu', 9.9195, 78.1108, '625001', ['MDU']],
  ['Nagpur Junction Railway Station', 'Nagpur', 'Maharashtra', 21.1535, 79.0889, '440001', ['NGP']],
  ['Bhopal Junction Railway Station', 'Bhopal', 'Madhya Pradesh', 23.2599, 77.4126, '462001', ['BPL']],
  ['Indore Junction Railway Station', 'Indore', 'Madhya Pradesh', 22.7196, 75.8577, '452001', ['INDB']],
  ['Raipur Junction Railway Station', 'Raipur', 'Chhattisgarh', 21.2514, 81.6296, '492001', ['R']],
  ['Jammu Tawi Railway Station', 'Jammu', 'Jammu and Kashmir', 32.7072, 74.8803, '180001', ['JAT']],
  ['Amritsar Junction Railway Station', 'Amritsar', 'Punjab', 31.634, 74.8723, '143001', ['ASR']],
  ['Ludhiana Junction Railway Station', 'Ludhiana', 'Punjab', 30.901, 75.8573, '141001', ['LDH']],
  ['Chandigarh Railway Station', 'Chandigarh', 'Chandigarh', 30.7333, 76.7794, '160001', ['CDG']],
  ['Dehradun Railway Station', 'Dehradun', 'Uttarakhand', 30.3165, 78.0322, '248001', ['DDN']],
  ['New Jalpaiguri Junction Railway Station', 'Siliguri', 'West Bengal', 26.6858, 88.4145, '734011', ['NJP']],
  ['Siliguri Junction Railway Station', 'Siliguri', 'West Bengal', 26.7271, 88.3953, '734001', ['SGUJ']],
];

for (const [name, city, state, lat, lng, pincode, aliases] of STATIONS) {
  add({ name, city, state, lat, lng, pincode, placeType: 'transit_station', aliases });
}

/* -------------------------------------------------------------------------- */
/* Industrial estates, transport nagars and logistics parks                    */
/* -------------------------------------------------------------------------- */

const INDUSTRIAL = [
  ['Okhla Industrial Area', 'New Delhi', 'Delhi', 28.5355, 77.2681, '110020', ['Okhla']],
  ['Bhiwandi Logistics Hub', 'Bhiwandi', 'Maharashtra', 19.2967, 73.0631, '421302', ['Bhiwandi', 'Bhiwandi Warehouse Hub']],
  ['Wagle Industrial Estate', 'Thane', 'Maharashtra', 19.2183, 72.9781, '400604', ['Wagle Estate']],
  ['Pimpri-Chinchwad Industrial Area', 'Pune', 'Maharashtra', 18.6279, 73.8009, '411018', ['Pimpri Chinchwad', 'PCMC Industrial']],
  ['Chakan Industrial Area', 'Pune', 'Maharashtra', 18.7606, 73.8567, '410501', ['Chakan']],
  ['Sanand Industrial Estate', 'Ahmedabad', 'Gujarat', 22.9868, 72.3809, '382110', ['Sanand']],
  ['Manesar Industrial Area', 'Gurugram', 'Haryana', 28.354, 76.935, '122050', ['Manesar', 'IMT Manesar']],
  ['Dankuni Logistics Park', 'Dankuni', 'West Bengal', 22.6804, 88.1334, '712311', ['Dankuni', 'Dankuni Transport Hub']],
  ['Sriperumbudur Industrial Park', 'Sriperumbudur', 'Tamil Nadu', 12.9675, 79.9419, '602105', ['Sriperumbudur']],
  ['Peenya Industrial Area', 'Bengaluru', 'Karnataka', 13.0287, 77.5183, '560058', ['Peenya']],
  ['Hosur Industrial Area', 'Hosur', 'Tamil Nadu', 12.7409, 77.8253, '635109', ['Hosur']],
  ['Rudrapur Industrial Area', 'Rudrapur', 'Uttarakhand', 28.9845, 79.4141, '263153', ['SIDCUL Rudrapur']],
  ['Haridwar Industrial Area', 'Haridwar', 'Uttarakhand', 29.9457, 78.1642, '249401', ['SIDCUL Haridwar']],
  ['Ludhiana Industrial Area', 'Ludhiana', 'Punjab', 30.901, 75.8573, '141003', ['Focal Point Ludhiana']],
  ['Amritsar Industrial Focal Point', 'Amritsar', 'Punjab', 31.634, 74.8723, '143001', ['Focal Point Amritsar']],
  ['Kanpur Industrial Area', 'Kanpur', 'Uttar Pradesh', 26.4499, 80.3319, '208001', ['Panki Industrial Area', 'Kanpur Industrial Estate']],
  ['Varanasi Industrial Estate', 'Varanasi', 'Uttar Pradesh', 25.3176, 82.9739, '221106', ['Chandpur Industrial Area']],
  ['Butibori Industrial Area', 'Nagpur', 'Maharashtra', 20.934, 78.958, '441122', ['Butibori', 'MIHAN']],
  ['Aurangabad Industrial Area', 'Aurangabad', 'Maharashtra', 19.8762, 75.3433, '431001', ['Shendra Industrial Area']],
  ['Nashik Industrial Area', 'Nashik', 'Maharashtra', 19.9975, 73.7898, '422007', ['Satpur Industrial Area', 'Ambad Industrial Area']],
  ['Surat Industrial Area', 'Surat', 'Gujarat', 21.1702, 72.8311, '394230', ['Sachin GIDC']],
  ['Vadodara Industrial Area', 'Vadodara', 'Gujarat', 22.3072, 73.1812, '390010', ['Makarpura GIDC']],
  ['Kolkata Leather Complex', 'Kolkata', 'West Bengal', 22.5043, 88.4465, '700046', ['Bantala Leather Complex']],
  ['Howrah Industrial Area', 'Howrah', 'West Bengal', 22.5958, 88.2636, '711101', ['Howrah Industrial Estate']],
  ['Guwahati Industrial Area', 'Guwahati', 'Assam', 26.1445, 91.7362, '781031', ['Amingaon Industrial Area']],
  ['Bhubaneswar Industrial Area', 'Bhubaneswar', 'Odisha', 20.2961, 85.8245, '751024', ['Patia Industrial Area']],
  ['Visakhapatnam Industrial Area', 'Visakhapatnam', 'Andhra Pradesh', 17.6868, 83.2185, '530012', ['Autonagar Visakhapatnam']],
  ['Ranchi Industrial Area', 'Ranchi', 'Jharkhand', 23.3441, 85.3096, '834003', ['Tupudana Industrial Area']],
  ['Jamshedpur Industrial Area', 'Jamshedpur', 'Jharkhand', 22.8046, 86.2029, '831001', ['Adityapur Industrial Area']],
  ['Dhanbad Industrial Area', 'Dhanbad', 'Jharkhand', 23.7957, 86.4304, '826001', ['Jharia Industrial Area']],
  ['Transport Nagar, Delhi', 'New Delhi', 'Delhi', 28.6689, 77.1311, '110042', ['Delhi Transport Nagar']],
  ['Transport Nagar, Mumbai', 'Navi Mumbai', 'Maharashtra', 19.033, 73.0297, '400705', ['Mumbai Transport Nagar']],
  ['Transport Nagar, Kolkata', 'Kolkata', 'West Bengal', 22.5726, 88.3639, '700088', ['Kolkata Transport Nagar']],
  ['Transport Nagar, Jaipur', 'Jaipur', 'Rajasthan', 26.9124, 75.7873, '302013', ['Jaipur Transport Nagar']],
  ['Transport Nagar, Lucknow', 'Lucknow', 'Uttar Pradesh', 26.8467, 80.9462, '226012', ['Lucknow Transport Nagar']],
  ['Transport Nagar, Kanpur', 'Kanpur', 'Uttar Pradesh', 26.4499, 80.3319, '208023', ['Kanpur Transport Nagar']],
  ['Transport Nagar, Guwahati', 'Guwahati', 'Assam', 26.1445, 91.7362, '781026', ['Guwahati Transport Nagar']],
  ['Transport Nagar, Ranchi', 'Ranchi', 'Jharkhand', 23.3441, 85.3096, '834004', ['Ranchi Transport Nagar']],
  ['Transport Nagar, Bhubaneswar', 'Bhubaneswar', 'Odisha', 20.2961, 85.8245, '751012', ['Bhubaneswar Transport Nagar']],
  ['Transport Nagar, Visakhapatnam', 'Visakhapatnam', 'Andhra Pradesh', 17.6868, 83.2185, '530026', ['Vizag Transport Nagar']],
];

for (const [name, city, state, lat, lng, pincode, aliases] of INDUSTRIAL) {
  add({ name, city, state, lat, lng, pincode, placeType: 'industrial_area', aliases });
}

/* -------------------------------------------------------------------------- */
/* Airports (transport hubs) and major landmarks                               */
/* -------------------------------------------------------------------------- */

const AIRPORTS = [
  ['Jay Prakash Narayan International Airport', 'Patna', 'Bihar', 25.5913, 85.088, '800014', ['Patna Airport', 'PAT']],
  ['Gaya International Airport', 'Gaya', 'Bihar', 24.7443, 84.9512, '824231', ['Gaya Airport', 'GAY']],
  ['Indira Gandhi International Airport', 'New Delhi', 'Delhi', 28.5562, 77.1, '110037', ['IGI Airport', 'DEL']],
  ['Chhatrapati Shivaji Maharaj International Airport', 'Mumbai', 'Maharashtra', 19.0896, 72.8656, '400099', ['Mumbai Airport', 'BOM']],
  ['Netaji Subhas Chandra Bose International Airport', 'Kolkata', 'West Bengal', 22.6547, 88.4467, '700052', ['Kolkata Airport', 'CCU']],
  ['Chennai International Airport', 'Chennai', 'Tamil Nadu', 12.9941, 80.1709, '600027', ['Chennai Airport', 'MAA']],
  ['Kempegowda International Airport', 'Bengaluru', 'Karnataka', 13.1986, 77.7066, '560300', ['Bengaluru Airport', 'BLR']],
  ['Rajiv Gandhi International Airport', 'Hyderabad', 'Telangana', 17.2403, 78.4294, '501218', ['Hyderabad Airport', 'HYD']],
  ['Sardar Vallabhbhai Patel International Airport', 'Ahmedabad', 'Gujarat', 23.0734, 72.6266, '380003', ['Ahmedabad Airport', 'AMD']],
  ['Chaudhary Charan Singh International Airport', 'Lucknow', 'Uttar Pradesh', 26.7606, 80.8893, '226009', ['Lucknow Airport', 'LKO']],
  ['Lokpriya Gopinath Bordoloi International Airport', 'Guwahati', 'Assam', 26.1061, 91.5859, '781015', ['Guwahati Airport', 'GAU']],
  ['Biju Patnaik International Airport', 'Bhubaneswar', 'Odisha', 20.2444, 85.8178, '751020', ['Bhubaneswar Airport', 'BBI']],
  ['Visakhapatnam International Airport', 'Visakhapatnam', 'Andhra Pradesh', 17.7212, 83.2245, '530009', ['Vizag Airport', 'VTZ']],
  ['Lal Bahadur Shastri International Airport', 'Varanasi', 'Uttar Pradesh', 25.4524, 82.8593, '221006', ['Varanasi Airport', 'VNS']],
  ['Jaipur International Airport', 'Jaipur', 'Rajasthan', 26.8242, 75.8122, '302018', ['Jaipur Airport', 'JAI']],
  ['Pune Airport', 'Pune', 'Maharashtra', 18.5821, 73.9197, '411032', ['Pune Airport', 'PNQ']],
  ['Cochin International Airport', 'Kochi', 'Kerala', 10.152, 76.4019, '683111', ['Kochi Airport', 'COK']],
  ['Sri Guru Ram Dass Jee International Airport', 'Amritsar', 'Punjab', 31.7096, 74.7973, '143001', ['Amritsar Airport', 'ATQ']],
];

for (const [name, city, state, lat, lng, pincode, aliases] of AIRPORTS) {
  add({ name, city, state, lat, lng, pincode, placeType: 'transit_station', aliases });
}

const LANDMARKS = [
  ['Mahabodhi Temple', 'Bodh Gaya', 'Bihar', 24.6959, 84.9911, '824231', ['Bodh Gaya Temple']],
  ['Nalanda University Ruins', 'Nalanda', 'Bihar', 25.1367, 85.4431, '803111', ['Nalanda Ruins']],
  ['Vikramshila University Ruins', 'Bhagalpur', 'Bihar', 25.2425, 86.9842, '812001', ['Vikramshila']],
  ['Taj Mahal', 'Agra', 'Uttar Pradesh', 27.1751, 78.0421, '282001', ['Taj Mahal']],
  ['India Gate', 'New Delhi', 'Delhi', 28.6129, 77.2295, '110001', ['India Gate']],
  ['Gateway of India', 'Mumbai', 'Maharashtra', 18.922, 72.8347, '400001', ['Gateway of India']],
  ['Victoria Memorial', 'Kolkata', 'West Bengal', 22.5448, 88.3426, '700071', ['Victoria Memorial']],
  ['Charminar', 'Hyderabad', 'Telangana', 17.3616, 78.4747, '500002', ['Charminar']],
  ['Golden Temple', 'Amritsar', 'Punjab', 31.62, 74.8765, '143001', ['Harmandir Sahib', 'Golden Temple']],
  ['Meenakshi Temple', 'Madurai', 'Tamil Nadu', 9.9195, 78.1193, '625001', ['Meenakshi Amman Temple']],
  ['Hawa Mahal', 'Jaipur', 'Rajasthan', 26.9239, 75.8267, '302002', ['Hawa Mahal']],
  ['Mysore Palace', 'Mysuru', 'Karnataka', 12.3052, 76.6551, '570001', ['Mysore Palace']],
  ['Sun Temple, Konark', 'Konark', 'Odisha', 19.8876, 86.0945, '752111', ['Konark Sun Temple']],
  ['Jagannath Temple', 'Puri', 'Odisha', 19.8135, 85.8312, '752001', ['Puri Jagannath Temple']],
  ['Tirumala Venkateswara Temple', 'Tirupati', 'Andhra Pradesh', 13.6833, 79.3474, '517504', ['Tirupati Balaji']],
  ['Vaishno Devi Temple', 'Katra', 'Jammu and Kashmir', 32.9917, 74.9319, '182301', ['Vaishno Devi']],
  ['Kashi Vishwanath Temple', 'Varanasi', 'Uttar Pradesh', 25.3109, 83.0107, '221001', ['Kashi Vishwanath']],
  ['Prem Mandir', 'Vrindavan', 'Uttar Pradesh', 27.5856, 77.7006, '281121', ['Prem Mandir Vrindavan']],
  ['Ajanta Caves', 'Aurangabad', 'Maharashtra', 20.5534, 75.7006, '431117', ['Ajanta Caves']],
  ['Ellora Caves', 'Aurangabad', 'Maharashtra', 20.0268, 75.1796, '431102', ['Ellora Caves']],
  ['Hampi', 'Hampi', 'Karnataka', 15.335, 76.46, '583239', ['Hampi Ruins']],
  ['Munnar Tea Gardens', 'Munnar', 'Kerala', 10.0889, 77.0595, '685612', ['Munnar']],
  ['Darjeeling Mall Road', 'Darjeeling', 'West Bengal', 27.041, 88.2663, '734101', ['Darjeeling']],
  ['Shillong Police Bazar', 'Shillong', 'Meghalaya', 25.5788, 91.8933, '793001', ['Police Bazar Shillong']],
];

for (const [name, city, state, lat, lng, pincode, aliases] of LANDMARKS) {
  add({ name, city, state, lat, lng, pincode, placeType: 'landmark', aliases });
}

/* -------------------------------------------------------------------------- */
/* Query API                                                                   */
/* -------------------------------------------------------------------------- */

function toSuggestion(place, lat, lng) {
  const suggestion = {
    placeId: place.id,
    primaryText: place.name,
    secondaryText: `${place.city}, ${place.state}`,
    placeType: place.placeType,
  };

  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    suggestion.distanceMeters = distanceMeters(lat, lng, place.lat, place.lng);
  }

  return suggestion;
}

/**
 * @param {string} query
 * @param {{ lat?: number|null, lng?: number|null, limit?: number }} [options]
 */
function searchLocalPlaces(query, options = {}) {
  const { lat = null, lng = null, limit = 10 } = options;

  const originalById = new Map();
  const candidates = PLACES.map((place) => {
    const suggestion = toSuggestion(place, lat, lng);
    originalById.set(place.id, suggestion);
    // Match against aliases too, without ever showing them in the UI.
    return {
      ...suggestion,
      secondaryText: `${suggestion.secondaryText} ${place.aliases.join(' ')}`.trim(),
    };
  });

  return rankSuggestions(candidates, query, { limit }).map(
    (suggestion) => originalById.get(suggestion.placeId) || suggestion
  );
}

/**
 * @param {string} placeId
 * @returns {import('./mapping').PlaceType | null} the raw local place
 */
function getLocalPlace(placeId) {
  return PLACES.find((place) => place.id === placeId) || null;
}

/**
 * Best-effort administrative lookup for a coordinate. Used only when reverse
 * geocoding is unavailable; the returned coordinates are the REQUESTED ones,
 * not the town centre, so navigation stays honest.
 *
 * @param {number} lat
 * @param {number} lng
 */
function nearestLocalPlace(lat, lng) {
  let best = null;
  let bestDistance = Infinity;

  for (const place of PLACES) {
    const distance = distanceMeters(lat, lng, place.lat, place.lng);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = place;
    }
  }

  return best ? { place: best, distanceMeters: bestDistance } : null;
}

function localPlaceToResolved(place, coordinates) {
  const lat = Number.isFinite(coordinates?.lat) ? coordinates.lat : place.lat;
  const lng = Number.isFinite(coordinates?.lng) ? coordinates.lng : place.lng;
  const label =
    place.name.toLowerCase() === place.city.toLowerCase()
      ? `${place.city}, ${place.state}`
      : `${place.name}, ${place.city}, ${place.state}`;

  return {
    placeId: place.id,
    label,
    city: place.city,
    ...(place.district && place.district !== place.city
      ? { district: place.district }
      : {}),
    state: place.state,
    ...(place.pincode ? { pincode: place.pincode } : {}),
    lat,
    lng,
  };
}

module.exports = {
  PLACES,
  searchLocalPlaces,
  getLocalPlace,
  nearestLocalPlace,
  localPlaceToResolved,
  count: PLACES.length,
};
