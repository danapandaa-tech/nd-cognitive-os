/* Place-resolution contract test. Hits the live gazetteer, because every one of
 * these cases was accepted silently by the old code and produced a wrong chart.
 *   node scripts/test-place.mjs
 */
import { resolvePlace, parseCoords } from '../indigos-cosmic/place.js'

let pass = 0, fail = 0
const near = (a, b, tol) => Math.abs(a - b) <= tol

// [what gets typed, expectations] — city/country it must land on, and whether the
// page has to disclose that it guessed a capital.
const CASES = [
  ['London',            { city: 'London',    country: 'United Kingdom', tz: 'Europe/London' }],
  ['Cluj',              { city: 'Cluj-Napoca', country: 'Romania' }],
  ['Sibiu, Romania',    { city: 'Sibiu',     country: 'Romania' }],
  ['Timisoara',         { city: 'Timișoara', country: 'Romania' }],   // typed without accents
  ['Iasi',              { city: 'Iași',      country: 'Romania' }],
  ['Oradea',            { city: 'Oradea',    country: 'Romania' }],
  ['Paris, France',     { city: 'Paris',     country: 'France' }],    // must not be Paris, Texas
  ['Berlin',            { city: 'Berlin',    country: 'Germany' }],
  ['Madrid',            { city: 'Madrid',    country: 'Spain' }],
  ['New York',          { city: 'New York',  country: 'United States' }],
  ['Lagos',             { city: 'Lagos',     country: 'Nigeria' }],
  ['Manila',            { city: 'Manila',    country: 'Philippines' }],

  // Every one of these used to resolve somewhere absurd. Each must now be
  // disclosed as a capital substitution.
  ['Romania',           { city: 'Bucharest', country: 'Romania',        capital: true }],
  ['UK',                { city: 'London',    country: 'United Kingdom', capital: true }],
  ['United Kingdom',    { city: 'London',    country: 'United Kingdom', capital: true }],
  ['England',           { city: 'London',    country: 'United Kingdom', capital: true }],
  ['Scotland',          { city: 'Edinburgh', country: 'United Kingdom', capital: true }],
  ['Spain',             { city: 'Madrid',    country: 'Spain',          capital: true }],
  ['India',             { city: 'New Delhi', country: 'India',          capital: true }],
  ['America',           { city: 'Washington D.C.', country: 'United States', capital: true }],
  ['Nigeria',           { city: 'Abuja',     country: 'Nigeria',        capital: true }],
  ['Ireland',           { city: 'Dublin',    country: 'Ireland',        capital: true }],
  ['Philippines',       { city: 'Manila',    country: 'Philippines',    capital: true }],
  ['DE',                { city: 'Berlin',    country: 'Germany',        capital: true }],
]

// Inputs that must be refused rather than answered.
const REJECTS = [
  ['',                    /birth place/i],
  ['Qvixthulundu',        /could not find/i],
  ['Nowhereville, Mars',  /could not place/i],
  ['99.9, 200',           /off the map|coordinates/i],
  ['45.7977',             /coordinates/i],
  ['Zarzishte',           /could not find/i],   // genuine village: absent from the gazetteer
]

console.log('— places that must resolve —')
for (const [input, want] of CASES) {
  let got, err = null
  try { got = await resolvePlace(input) } catch (e) { err = e }
  const problems = []
  if (err) problems.push(`threw: ${err.message}`)
  else {
    if (want.city && got.name !== want.city) problems.push(`city "${got.name}" ≠ "${want.city}"`)
    if (want.country && !String(got.country).includes(want.country)) problems.push(`country "${got.country}" ≠ "${want.country}"`)
    if (want.tz && got.tz !== want.tz) problems.push(`tz "${got.tz}" ≠ "${want.tz}"`)
    if (want.capital && !got.note) problems.push('capital substitution not disclosed')
    if (!want.capital && got.note) problems.push(`unexpected note: "${got.note}"`)
    if (!Number.isFinite(got.lat) || !Number.isFinite(got.lon)) problems.push('no usable coordinates')
    // The UK-siberia class of bug: a wrong country is a wrong chart.
    if (input === 'UK' && near(got.lat, 55.08, 0.1) && near(got.lon, 98.86, 0.1)) problems.push('RESOLVED TO SIBERIA')
  }
  if (problems.length) { fail++; console.log(`  FAIL ${JSON.stringify(input).padEnd(20)} ${problems.join('; ')}`) }
  else { pass++; console.log(`  ok   ${JSON.stringify(input).padEnd(20)} → ${got.name}, ${got.country}  [${got.lat.toFixed(3)}, ${got.lon.toFixed(3)}] ${got.tz}${got.note ? ' *capital*' : ''}`) }
}

console.log('\n— inputs that must be refused —')
for (const [input, pattern] of REJECTS) {
  let got = null, err = null
  try { got = await resolvePlace(input) } catch (e) { err = e }
  if (got) { fail++; console.log(`  FAIL ${JSON.stringify(input).padEnd(20)} silently accepted → ${got.name}, ${got.country}`) }
  else if (!pattern.test(err.message)) { fail++; console.log(`  FAIL ${JSON.stringify(input).padEnd(20)} wrong message: ${err.message}`) }
  else { pass++; console.log(`  ok   ${JSON.stringify(input).padEnd(20)} refused: ${err.message.slice(0, 74)}`) }
}

console.log('\n— coordinate parsing —')
const coordCases = [['45.7977, 24.1520', [45.7977, 24.1520]], ['-33.86, 151.21', [-33.86, 151.21]], ['51.5, -0.12', [51.5, -0.12]], ['0,0', [0, 0]],
  ['91, 0', null], ['0, 181', null], ['-90.5,0', null], ['51.5', null], ['51.5 0.12', null]]
for (const [text, want] of coordCases) {
  const got = parseCoords(text)
  const ok = want === null ? got === null : got && near(got.lat, want[0], 1e-9) && near(got.lon, want[1], 1e-9)
  ok ? pass++ : fail++
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${JSON.stringify(text).padEnd(18)} → ${got ? `${got.lat}, ${got.lon}` : 'null'}`)
}

console.log('\n— a bare coordinate pair must carry its own time zone —')
// Whatever zone this machine sits in, the answer below has to come from the point
// on the map. Kathmandu and Buenos Aires cannot be this device's zone, so a match
// there proves the lookup ran rather than quietly falling back to the local one.
const here = Intl.DateTimeFormat().resolvedOptions().timeZone
console.log(`  (this machine is in ${here})`)
for (const [text, wantZone] of [['45.7977, 24.1520', 'Europe/Bucharest'], ['51.5074, -0.1278', 'Europe/London'],
  ['27.7172, 85.3240', 'Asia/Kathmandu'], ['-34.6037, -58.3816', 'America/Argentina/Buenos_Aires']]) {
  let got = null, err = null
  try { got = await resolvePlace(text) } catch (e) { err = e }
  if (!got) { fail++; console.log(`  FAIL ${text} threw: ${err.message}`) }
  else if (got.tz !== wantZone) { fail++; console.log(`  FAIL ${text} -> tz "${got.tz}" \u2260 "${wantZone}" (falling back here silently changes the Rising)`) }
  else if (got.note) { fail++; console.log(`  FAIL ${text} resolved a zone but still warned: ${got.note}`) }
  else { pass++; console.log(`  ok   ${text.padEnd(20)} \u2192 ${got.tz}`) }
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
