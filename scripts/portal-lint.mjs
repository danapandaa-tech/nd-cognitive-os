// Lints the portal's static pages: every inline script must parse, every element id a
// script reaches for must exist in that page's markup, and the JSON surface must load.
//
// Run with: npm run lint:portal   (from anywhere; paths are anchored to the repo root)
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'indigos-cosmic');
const problems = [];
const modules = [];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ndlint-'));

function scripts(html) {
  const out = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/g;
  let m;
  while ((m = re.exec(html))) {
    const attrs = m[1] || '';
    if (/\bsrc\s*=/.test(attrs)) continue;                       // external, checked separately
    if (/type\s*=\s*["'](application\/json|importmap|ld\+json)["']/i.test(attrs)) continue;
    out.push(m[2]);
  }
  return out;
}

for (const file of fs.readdirSync(DIR).filter((f) => f.endsWith('.html'))) {
  const full = path.join(DIR, file);
  const html = fs.readFileSync(full, 'utf8');
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));

  scripts(html).forEach((body, i) => {
    const f = path.join(tmp, `${file}.${i}.js`);
    fs.writeFileSync(f, body);
    const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
    if (r.status !== 0) {
      problems.push(`${file} script #${i}: ${(r.stderr || '').split('\n').slice(0, 4).join(' | ')}`);
    }
  });

  // A relative import that 404s takes the whole page down, and the syntax check
  // above cannot see it: the specifier has to resolve to a real file.
  for (const body of scripts(html)) {
    for (const m of body.matchAll(/\bimport\s[^'";]*from\s+['"](\.\/[^'"]+)['"]/g)) {
      if (!fs.existsSync(path.join(DIR, m[1]))) {
        problems.push(`${file}: imports ${m[1]}, which does not exist in ${path.basename(DIR)}/`);
      }
    }
  }

  // every id a script reaches for must be in the markup
  const wanted = new Set();
  for (const body of scripts(html)) {
    for (const re of [/getElementById\(\s*['"]([^'"]+)['"]\s*\)/g, /\bel\(\s*['"]([^'"]+)['"]\s*\)/g,
      /\b\$\(\s*['"]([^'"]+)['"]\s*\)/g, /querySelector\(\s*['"]#([\w-]+)['"]\s*\)/g]) {
      let m; while ((m = re.exec(body))) wanted.add(m[1]);
    }
  }
  for (const id of wanted) if (!ids.has(id)) problems.push(`${file}: script asks for #${id}, no such element in the page`);

  // external scripts must exist on disk
  for (const m of html.matchAll(/<script[^>]*\bsrc="\/?([\w./-]+\.js)"/g)) {
    const p = path.join(DIR, m[1]);
    if (!fs.existsSync(p)) problems.push(`${file}: <script src="/${m[1]}"> not found at ${p}`);
  }

  // ids referenced by in-page anchors must exist
  for (const m of html.matchAll(/href="#([\w-]+)"/g)) {
    if (!ids.has(m[1])) problems.push(`${file}: link to #${m[1]}, no such section`);
  }
}

// the machine-readable surface
for (const f of ['manifest.json']) {
  try { JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); }
  catch (e) { problems.push(`${f}: invalid JSON - ${e.message}`); }
}
const man = JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf8'));
for (const o of man.offers || []) {
  if (o.companion && !(man.offers || []).some((x) => x.id === o.companion)) {
    problems.push(`manifest: offer "${o.id}" points at companion "${o.companion}", which does not exist`);
  }
  for (const k of ['entry', 'deepLink', 'dateLink', 'qrTarget', 'checkout', 'collection']) {
    const v = o[k];
    if (!v) continue;
    if (/archetype-explorer|explorer/.test(v)) problems.push(`manifest: "${o.id}".${k} still says "explorer": ${v}`);
  }
}

// No stale product name left anywhere in the shipped surface. The second guard is
// the one that matters: nothing on this host takes a payment, so a checkout link or
// a reading price surviving in any file means a human is being pointed at a product
// that cannot be delivered. That is exactly the defect this scan now refuses.
const STALE = /archetype explorer/i;
const UNSELLABLE = [
  [/buy\.stripe\.com/, 'a Stripe checkout link - nothing here takes payment'],
  [/£\s?5\.99/, 'the old reading price - the full reading is free'],
];
for (const f of fs.readdirSync(DIR)) {
  if (!/\.(html|js|json|txt|css)$/.test(f)) continue;
  const body = fs.readFileSync(path.join(DIR, f), 'utf8');
  if (STALE.test(body)) problems.push(`${f}: stale name "archetype explorer"`);
  for (const [re, why] of UNSELLABLE) {
    if (re.test(body)) problems.push(`${f}: ${why}`);
  }
}

console.log(`pages checked : ${fs.readdirSync(DIR).filter((f) => f.endsWith('.html')).join(', ')}`);
// Modules shipped beside the pages get the same syntax gate as inline scripts.
for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.js'))) {
  const r = spawnSync(process.execPath, ['--check', path.join(DIR, f)], { encoding: 'utf8' });
  if (r.status !== 0) problems.push(`${f}: ${(r.stderr || '').split('\n').slice(0, 4).join(' | ')}`);
  else modules.push(f);
}
console.log(`manifest offers: ${man.offers.map((o) => o.id).join(', ')}`);
if (problems.length) { console.log('\nFAIL:'); problems.forEach((p) => console.log('  - ' + p)); process.exit(1); }
console.log('\nPASS — scripts parse, no dangling references');
