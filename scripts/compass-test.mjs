// Validates the real companion page end-to-end: extracts its <script>, evaluates it
// against a DOM stub, then checks the Sun-sign boundaries, the archetype bijection,
// record completeness and the deep-link boot path.
//
// Run with: npm run test:compass   (from anywhere; paths are anchored to the repo root)
// This is not a formality - it is what caught a rotated boundary table shipping every
// reader into the wrong archetype.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(ROOT, 'indigos-cosmic', 'archetypes.html');
const html = fs.readFileSync(FILE, 'utf8');
const m = html.match(/<script>([\s\S]*?)<\/script>\s*<\/body>/);
if (!m) { console.log('FAIL: no trailing script block found'); process.exit(1); }
const src = m[1];

// ---- minimal DOM ------------------------------------------------------------
const fails = [];
function mkEl(tag) {
  const kids = [];
  const el = {
    tagName: (tag || 'div').toUpperCase(), children: kids, style: {}, dataset: {}, _attrs: {},
    textContent: '', innerHTML: '', hidden: false, value: '', type: '', className: '',
    appendChild(c) { kids.push(c); return c; },
    setAttribute(k, v) { this._attrs[k] = String(v); if (k === 'id') this.id = v; },
    getAttribute(k) { return this._attrs[k]; },
    addEventListener(t, fn) { (this._h ||= {})[t] = fn; },
    click() { this._clicked = (this._clicked || 0) + 1; },
    fire(type, ev) { return this._h && this._h[type] && this._h[type](ev); },
  };
  return el;
}
const byId = {};
for (const id of ['ax-wheel', 'ax-spokes', 'ax-hub-glyph', 'ax-hub-name', 'ax-hub-arch',
  'ax-form', 'ax-day', 'ax-month', 'ax-year', 'ax-err', 'ax-out', 'ax-meta', 'ax-cast',
  'ax-desire', 'ax-fear', 'ax-gift', 'ax-shadow', 'ax-q', 'ax-gen', 'ax-gen-dl', 'ax-gen-note',
  'ax-share', 'ax-copy', 'join-form', 'join-email', 'join-consent', 'join-trap', 'join-status']) {
  byId[id] = mkEl('div'); byId[id].id = id;
}
byId['ax-out'].hidden = true;
const nodes = [];
const stubDoc = {
  getElementById: (id) => byId[id] || null,
  querySelectorAll: () => nodes,
  createElement: (t) => { const e = mkEl(t); if (t === 'button') nodes.push(e); return e; },
  createElementNS: (ns, t) => mkEl(t),
  fonts: { ready: Promise.resolve() },
};
const stubHist = { replaceState: (a, b, url) => { stubLoc.hash = url; } };
const stubLoc = { hash: '' };
const stubNav = { clipboard: { writeText: async () => {} } };

// eval the page script in a stubbed global scope
let api;
try {
  api = new Function('document', 'location', 'navigator', 'history', 'fetch', 'setTimeout',
    src + '\n;return { FIGURES, SIGNS, WINDOWS, ZODIAC, figureFor, figureBySign, signFromLon };')
    (stubDoc, stubLoc, stubNav, stubHist, async () => ({ ok: true, json: async () => ({ ok: true }) }),
     () => {});
} catch (e) {
  console.log('SYNTAX/RUNTIME ERROR in page script: ' + e.message);
  process.exit(1);
}
const { FIGURES, ZODIAC, figureFor, figureBySign } = api;
const k0 = (s) => [...String(s).trim()].length;

// ---- 1. record completeness -------------------------------------------------
const REQ = ['sign', 'glyph', 'arch', 'element', 'cast', 'desire', 'fear', 'gift', 'shadow', 'q'];
FIGURES.forEach((f, i) => {
  for (const k of REQ) {
    if (!f[k] || typeof f[k] !== 'string' || f[k].trim().length < 1) fails.push(`figure ${i} (${f.sign}) missing field "${k}"`);
  }
  if (k0(f.glyph) < 1 || k0(f.glyph) > 2) fails.push(`${f.sign}: glyph should be one zodiac character, got "${f.glyph}"`);
  if (f.q && !f.q.trim().endsWith('?')) fails.push(`${f.sign}: guiding question does not end in "?"`);
});
if (FIGURES.length !== 12) fails.push(`expected 12 figures, found ${FIGURES.length}`);
if (new Set(FIGURES.map((f) => f.sign)).size !== 12) fails.push('duplicate sign names');
if (new Set(FIGURES.map((f) => f.arch)).size !== 12) fails.push('duplicate archetype names');
if (new Set(FIGURES.map((f) => f.glyph)).size !== 12) fails.push('duplicate glyphs');

// ---- 2. bijection must be 1:1 with the zodiac, in order --------------------
if (FIGURES.map((f) => f.sign).join() !== ZODIAC.join()) fails.push('FIGURES order != ZODIAC order');

// ---- 3. classical Jungian mapping (the correction the author asked for) ----
const EXPECT_ARCH = {
  Aries: 'The Warrior', Taurus: 'The Innocent', Gemini: 'The Sage', Cancer: 'The Caregiver',
  Leo: 'The Creator', Virgo: 'The Everyman', Libra: 'The Lover', Scorpio: 'The Destroyer',
  Sagittarius: 'The Seeker', Capricorn: 'The Ruler', Aquarius: 'The Jester', Pisces: 'The Magician',
};
for (const [sign, arch] of Object.entries(EXPECT_ARCH)) {
  const got = figureBySign(sign).arch;
  if (got !== arch) fails.push(`${sign}: arch is "${got}", expected "${arch}"`);
}
// the two mappings Hermes proposed that do not survive scrutiny
if (figureBySign('Gemini').arch !== 'The Sage') fails.push('Sage must sit on Gemini, not Capricorn');
if (figureBySign('Capricorn').arch !== 'The Ruler') fails.push('Ruler must sit on Capricorn, not Taurus');

// ---- 4. cusp boundaries -----------------------------------------------------
const EXPECT = [
  [1, 19, 'Capricorn'], [1, 20, 'Aquarius'], [2, 18, 'Aquarius'], [2, 19, 'Pisces'],
  [3, 20, 'Pisces'], [3, 21, 'Aries'], [4, 19, 'Aries'], [4, 20, 'Taurus'],
  [5, 20, 'Taurus'], [5, 21, 'Gemini'], [6, 20, 'Gemini'], [6, 21, 'Cancer'],
  [7, 22, 'Cancer'], [7, 23, 'Leo'], [8, 22, 'Leo'], [8, 23, 'Virgo'],
  [9, 22, 'Virgo'], [9, 23, 'Libra'], [10, 22, 'Libra'], [10, 23, 'Scorpio'],
  [11, 21, 'Scorpio'], [11, 22, 'Sagittarius'], [12, 21, 'Sagittarius'], [12, 22, 'Capricorn'],
  [12, 31, 'Capricorn'],
];
let bbad = 0;
for (const [mo, d, want] of EXPECT) {
  const got = figureFor(d, mo);
  if (!got || got.sign !== want) { bbad++; fails.push(`boundary ${mo}/${d}: got ${got && got.sign}, want ${want}`); }
}

// ---- 5. every day of the year resolves --------------------------------------
const LEN = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
let n = 0; const seen = new Set();
for (let mo = 1; mo <= 12; mo++) for (let d = 1; d <= LEN[mo - 1]; d++) {
  const f = figureFor(d, mo); n++;
  if (!f) { fails.push(`no figure for ${mo}/${d}`); continue; }
  seen.add(f.sign);
}
if (seen.size !== 12) fails.push(`only ${seen.size} signs used across the year`);

// ---- 5b. the windows must be astrologically sane (catches a rotated table) ----
{
  const first = {}, order = [];
  const LEN2 = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  for (let mo = 1; mo <= 12; mo++) for (let d = 1; d <= LEN2[mo - 1]; d++) {
    const s = figureFor(d, mo).sign;
    if (order[order.length - 1] !== s) { order.push(s); first[s] = first[s] || `${mo}/${d}`; }
  }
  if (order.length !== 13) fails.push(`expected 13 transitions in the year, saw ${order.length}`);
  // the calendar must walk the zodiac in order, opening on Capricorn in January
  const want = ['Capricorn', 'Aquarius', 'Pisces', ...ZODIAC.slice(0, 9), 'Capricorn'];
  if (order.join() !== want.join()) fails.push('calendar order wrong: ' + order.join(' > '));
}

// ---- 6. wheel actually gets built, and each node carries a real sign --------
if (nodes.length !== 12) fails.push(`wheel built ${nodes.length} nodes, expected 12`);
nodes.forEach((b, i) => {
  if (b.dataset.sign !== FIGURES[i].sign) fails.push(`node ${i} dataset.sign=${b.dataset.sign}`);
  if (!b._attrs['aria-label'] || !b._attrs['aria-label'].includes(FIGURES[i].arch)) {
    fails.push(`node ${i} aria-label missing archetype name`);
  }
  const ang = (270 - i * 30) * Math.PI / 180;
  const x = 50 + 44 * Math.cos(ang), y = 50 + 44 * Math.sin(ang);
  if (Math.abs(parseFloat(b.style.left) - x) > 0.01 || Math.abs(parseFloat(b.style.top) - y) > 0.01) {
    fails.push(`node ${i} placed off the compass ring`);
  }
});
if (byId['ax-spokes'].children.length !== 12) fails.push('spokes drawn: ' + byId['ax-spokes'].children.length);

// ---- 7. tapping a node fills every text slot -------------------------------
nodes[7].fire('click', {});           // Scorpio
const filled = ['ax-hub-glyph', 'ax-hub-name', 'ax-hub-arch', 'ax-meta', 'ax-cast',
  'ax-desire', 'ax-fear', 'ax-gift', 'ax-shadow', 'ax-q'];
for (const id of filled) if (!byId[id].textContent) fails.push(`tap left #${id} empty`);
if (byId['ax-hub-name'].textContent !== 'Scorpio') fails.push('tap resolved to ' + byId['ax-hub-name'].textContent);
if (byId['ax-out'].hidden) fails.push('result panel stayed hidden after tap');
if (!String(stubLoc.hash).includes('scorpio')) fails.push('deep-link hash not written: ' + stubLoc.hash);
if (nodes.filter((b) => b._attrs['aria-pressed'] === 'true').length !== 1) fails.push('exactly one node must read as pressed');

// ---- 8. form validation paths ----------------------------------------------
byId['ax-day'].value = ''; byId['ax-month'].value = '';
byId['ax-form'].fire('submit', { preventDefault() {} });
if (!byId['ax-err'].textContent) fails.push('empty day/month should raise an error');
byId['ax-day'].value = '29'; byId['ax-month'].value = '2'; byId['ax-year'].value = '19xx';
byId['ax-form'].fire('submit', { preventDefault() {} });
if (!/four digits/.test(byId['ax-err'].textContent)) fails.push('bad year not caught: ' + byId['ax-err'].textContent);
byId['ax-year'].value = '1988';
byId['ax-form'].fire('submit', { preventDefault() {} });
if (byId['ax-hub-name'].textContent !== 'Pisces') fails.push('2/29 -> ' + byId['ax-hub-name'].textContent);

// ---- 9. no fabricated claims in the copy ------------------------------------
const banned = /\b(AI[- ]generated|artificial intelligence|trained model|machine learning|guarantee|cure|predicts your future)\b/i;
for (const f of FIGURES) {
  for (const k of REQ) if (k !== 'sign' && banned.test(f[k])) fails.push(`${f.sign}.${k} contains a banned claim`);
}
const pageText = html.replace(/<[^>]+>/g, ' ');
if (banned.test(pageText)) fails.push('page prose contains a banned claim: ' + pageText.match(banned)[0]);

// ---- report -----------------------------------------------------------------
console.log(`figures           : ${FIGURES.length}, signs used over the year: ${seen.size}`);
console.log(`boundary checks   : ${EXPECT.length - bbad}/${EXPECT.length} ok`);
console.log(`days resolved     : ${n}/365`);
console.log(`wheel nodes       : ${nodes.length}, spokes: ${byId['ax-spokes'].children.length}`);
console.log(`archetypes        : ${FIGURES.map((f) => f.sign.slice(0, 3) + '=' + f.arch.replace('The ', '')).join(' ')}`);
if (fails.length) { console.log('\nFAIL:'); fails.forEach((f) => console.log('  - ' + f)); process.exit(1); }
console.log('\nPASS — ' + path.relative(ROOT, FILE));
