/* ---------- place resolution ----------
 *
 * Open-Meteo's gazetteer answers a country and a same-named village
 * interchangeably, which is fine for a weather widget and ruinous for a chart.
 * Measured behaviour (November 2026), all of it previously accepted silently:
 *
 *   "UK"        -> Uk, Krasnoyarsk Krai, Russia   (tz Asia/Irkutsk)
 *   "England"   -> England, Arkansas, USA
 *   "Scotland"  -> Scotland, Pennsylvania, USA
 *   "India"     -> Indianapolis
 *   "Spain"     -> Spain, Louisiana
 *   "Romania"   -> a geographic centroid at 46.00 N 25.00 E, which is hills,
 *                  not a town, and roughly 3 degrees from where anybody lives
 *
 * A page that advertises an ephemeris accurate to an arc-minute must not cast
 * from a village in Siberia because someone typed two letters. So a country is
 * never queried as though it were a city: it resolves to its capital, and the
 * page says so in the same breath as the chart.
 */

const GEO_URL = (q) => 'https://geocoding-api.open-meteo.com/v1/search?count=20&name=' + encodeURIComponent(q)

export const PLACE_HELP = 'Name a city — “Sibiu” or “Sibiu, Romania”. Born somewhere too small to be listed? Use its coordinates: “45.7977, 24.1520”.'

// English words people use for a country that the gazetteer will not hand back as
// a country row. Keyed on the normalised string, valued with ISO-3166 alpha-2.
const COUNTRY_ALIAS = {
  uk: 'GB', 'u.k.': 'GB', unitedkingdom: 'GB', 'united kingdom': 'GB', 'great britain': 'GB',
  britain: 'GB', britan: 'GB', england: 'GB', scotland: 'GB', wales: 'GB', cornwall: 'GB',
  'northern ireland': 'GB', man: 'IM',
  usa: 'US', 'u.s.': 'US', 'u.s.a.': 'US', 'united states': 'US', 'united states of america': 'US',
  america: 'US', 'the states': 'US',
}

// The gazetteer has no country row for these, and "Scotland" cast from London
// would be wrong by a degree and a half of latitude, so they name their own.
const ALIAS_CITY = { scotland: 'Edinburgh', wales: 'Cardiff', cornwall: 'Truro', 'northern ireland': 'Belfast' }

// Resolved by name through the same matcher as any other town, then filtered to
// its own country — so no hand-typed coordinates can drift into the table.
const CAPITALS = {
  GB: 'London', IM: 'Douglas', IE: 'Dublin', US: 'Washington', CA: 'Ottawa',
  RO: 'Bucharest', ES: 'Madrid', PT: 'Lisbon', FR: 'Paris', DE: 'Berlin', IT: 'Rome',
  NL: 'Amsterdam', BE: 'Brussels', AT: 'Vienna', CH: 'Bern', SE: 'Stockholm',
  NO: 'Oslo', DK: 'Copenhagen', FI: 'Helsinki', IS: 'Reykjavik', PL: 'Warsaw',
  CZ: 'Prague', SK: 'Bratislava', HU: 'Budapest', HR: 'Zagreb', SI: 'Ljubljana',
  RS: 'Belgrade', BG: 'Sofia', GR: 'Athens', AL: 'Tirana', BA: 'Sarajevo',
  MK: 'Skopje', ME: 'Podgorica', MT: 'Valletta', LU: 'Luxembourg', MD: 'Chisinau',
  GE: 'Tbilisi', AM: 'Yerevan', AZ: 'Baku', UA: 'Kyiv', TR: 'Ankara', CY: 'Nicosia',
  AE: 'Abu Dhabi', SA: 'Riyadh', QA: 'Doha', KW: 'Kuwait City', OM: 'Muscat',
  BH: 'Manama', JO: 'Amman', LB: 'Beirut', EG: 'Cairo', MA: 'Rabat', TN: 'Tunis',
  DZ: 'Algiers', LY: 'Tripoli', NG: 'Abuja', GH: 'Accra', KE: 'Nairobi',
  ET: 'Addis Ababa', ZA: 'Pretoria', ZM: 'Lusaka', ZW: 'Harare', TZ: 'Dodoma',
  UG: 'Kampala', CM: 'Yaounde', SN: 'Dakar', CI: 'Yamoussoukro', MV: 'Male',
  IN: 'New Delhi', PK: 'Islamabad', BD: 'Dhaka', LK: 'Colombo', NP: 'Kathmandu',
  CN: 'Beijing', JP: 'Tokyo', KR: 'Seoul', MN: 'Ulaanbaatar', TW: 'Taipei',
  PH: 'Manila', ID: 'Jakarta', MY: 'Kuala Lumpur', SG: 'Singapore', TH: 'Bangkok',
  VN: 'Hanoi', KH: 'Phnom Penh', MM: 'Naypyidaw', AU: 'Canberra', NZ: 'Wellington',
  FJ: 'Suva', BR: 'Brasilia', MX: 'Mexico City', AR: 'Buenos Aires', CL: 'Santiago',
  CO: 'Bogota', PE: 'Lima', VE: 'Caracas', EC: 'Quito', UY: 'Montevideo',
  PY: 'Asuncion', BO: 'La Paz', CR: 'San Jose', PA: 'Panama City', CU: 'Havana',
  DO: 'Santo Domingo', GT: 'Guatemala City', HN: 'Tegucigalpa', SV: 'San Salvador',
  NI: 'Managua', JM: 'Kingston', TT: 'Port of Spain',
}

// A row counts as a birthplace if the gazetteer files it as a populated place, or
// it carries a population. Country rows and islands do neither, which is what
// keeps "Romania" from resolving to an empty latitude.
const isCityRow = (r) => /^PPL/.test(String(r && r.feature_code || '')) || Number(r && r.population) > 0

// Diacritics are folded because "Timisoara" must find Timișoara and "Iasi" must
// find Iași - unaccented typing is the normal case, not the exception.
const norm = (s) => String(s == null ? '' : s).toLowerCase().trim().replace(/[.\s]+$/, '').replace(/\s+/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
// ISO country codes are compared and looked up in tables, so they are uppercase
// everywhere - a lowercase 'gb' silently misses every filter it is used against.
const upper = (s) => String(s == null ? '' : s).trim().toUpperCase()
const boundaryAt = (s, at) => s.length > at && !/[a-z0-9]/.test(s[at])

/** "Cluj" matches "Cluj-Napoca"; "India" must never match "Indianapolis". */
function nameMatches(query, name) {
  const n = norm(name), q = norm(query)
  if (!n || !q) return false
  if (n === q) return true
  if (n.startsWith(q) && boundaryAt(n, q.length)) return true
  return q.startsWith(n) && boundaryAt(q, n.length)
}

const population = (r) => Number(r && r.population || 0)

async function search(query) {
  let res
  try {
    res = await fetch(GEO_URL(query))
  } catch {
    throw new Error('Could not reach the place lookup — check your connection and try again, or enter your coordinates instead.')
  }
  if (!res.ok) throw new Error(`The place lookup is not answering (HTTP ${res.status}). Try again in a moment, or enter your coordinates instead.`)
  const body = await res.json().catch(() => null)
  return (body && body.results) || []
}

/** Best-populated genuine place called `query`, optionally pinned to one country. */
async function pickCity(query, iso) {
  const q = norm(query)
  if (!q) return null
  const rows = (await search(query)).filter((r) => isCityRow(r) && nameMatches(q, r.name) && (!iso || upper(r.country_code) === iso))
  if (!rows.length) return null
  return rows.sort((a, b) => population(b) - population(a))[0]
}

/** ISO code for a country written in prose, or null. */
async function countryCode(text) {
  const q = norm(text)
  if (!q) return null
  if (COUNTRY_ALIAS[q]) return COUNTRY_ALIAS[q]
  const iso2 = q.toUpperCase()
  if (/^[a-z]{2}$/.test(q) && CAPITALS[iso2]) return iso2   // "born in DE" — but never a US state
  const row = (await search(text)).find((r) => r.feature_code === 'PCLI' && nameMatches(q, r.name))
  return row ? upper(row.country_code) : null
}

function asPlace(row, note) {
  return {
    name: row.name,
    country: row.country || row.country_code || '',
    lat: Number(row.latitude),
    lon: Number(row.longitude),
    tz: row.timezone || '',
    note: note || '',
  }
}

/** "45.7977, 24.1520" -> { lat, lon }. Anything else -> null. */
export function parseCoords(text) {
  const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(String(text || ''))
  if (!m) return null
  const lat = parseFloat(m[1]), lon = parseFloat(m[2])
  if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) return null
  return { lat, lon }
}

/**
 * A pair of numbers carries no time zone, and the whole chart turns on it: the
 * Rising moves about a degree every four minutes, so reading 08:30 in the wrong
 * zone can shift a planet across a house cusp. Open-Meteo answers for any point
 * on earth, villages included. If it cannot be reached the caller must say so in
 * the same breath as the chart - never quietly borrow the reader's own zone.
 */
async function zoneFor(lat, lon) {
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&timezone=auto&count=1`)
    if (!r.ok) return ''
    const j = await r.json().catch(() => null)
    return (j && typeof j.timezone === 'string' && j.timezone) || ''
  } catch {
    return ''
  }
}

/**
 * Turn whatever was typed into a point on the earth, or throw a message that
 * tells the person exactly what to do next. Never returns a centroid, a
 * namesake abroad, or a silent guess.
 */
export async function resolvePlace(input) {
  const raw = String(input || '').trim()
  if (!raw) throw new Error('Add a birth place — the Rising and the houses need coordinates.')

  const coords = parseCoords(raw)
  if (coords) {
    const tz = await zoneFor(coords.lat, coords.lon)
    return {
      name: 'your coordinates', country: '', lat: coords.lat, lon: coords.lon, tz,
      note: tz ? '' : 'Those coordinates could not be matched to a time zone, so the birth time below was read in the zone this device is in right now. If you were born in a different zone the Rising and the houses will be out.',
    }
  }
  if (/^\s*-?\d/.test(raw)) {
    throw new Error('Coordinates need both numbers, latitude first, separated by a comma — for example “45.7977, 24.1520”.')
  }

  const parts = raw.split(',')
  const cityPart = parts[0].trim()
  const countryPart = parts.slice(1).join(',').trim()

  let iso = null
  if (countryPart) {
    iso = await countryCode(countryPart)
    if (!iso) throw new Error(`Could not place “${countryPart}” on a map. Name just the town — “${cityPart}”.`)
  }

  // No country was named, so check whether the single word IS one. If it is, the
  // honest reading is "I was born in that country" -> cast for its capital and
  // say so, rather than inventing a birthplace out of a mean latitude.
  if (!iso) {
    const alone = await countryCode(cityPart)
    if (alone) {
      const label = cityPart
      const capital = ALIAS_CITY[norm(label)] || CAPITALS[alone]
      if (!capital) {
        throw new Error(`“${label}” is a country, and a country is too wide to be born in — the Rising alone shifts by over an hour across it. Name the town: “Cluj”, “Timisoara”.`)
      }
      const hit = await pickCity(capital, alone)
      if (!hit) throw new Error(`Could not locate ${capital}, which is odd. ${PLACE_HELP}`)
      return asPlace(hit, `You named ${label}, so this is cast for ${hit.name}, its capital. The houses will shift if you were born elsewhere in the country — name the town for an exact chart.`)
    }
  }

  let hit = await pickCity(cityPart, iso)
  if (!hit && !iso) hit = await pickCity(raw, null)          // "Bath, England" style multi-word names
  if (hit) {
    if (iso && upper(hit.country_code) !== iso) {
      throw new Error(`Found ${hit.name} in ${hit.country}, not in ${countryPart}. ${PLACE_HELP}`)
    }
    return asPlace(hit, '')
  }

  throw new Error(`Could not find “${cityPart}” on the map. ${PLACE_HELP}`)
}
