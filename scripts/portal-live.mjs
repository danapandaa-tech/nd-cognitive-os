// Confirms the gated reading page shipped and the short URL still resolves.
const BASE = 'https://indigos-cosmic.vercel.app';
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };

for (const p of ['/', '/archetypes', '/compass', '/archetypes.html', '/reading.html', '/letter-join.js', '/place.js', '/manifest.json', '/llms.txt']) {
  const r = await fetch(BASE + p);
  ok(r.status === 200, `${p} -> ${r.status}`);
}

const html = await (await fetch(BASE + '/reading.html')).text();
ok(!html.includes('id="keep"'), 'the old tickbox is gone from the shipped page');
ok(html.includes('Email is needed to continue'), 'the gate copy is live');
ok(html.includes("Add an email address to continue"), 'the gate check is live');
ok(!html.includes('optional. The reading is shown'), 'the "optional" copy is gone');
ok(html.includes("The only thing sent anywhere is your email address"), 'the disclosure is live');

const comp = await (await fetch(BASE + '/archetypes.html')).text();
ok(comp.includes('indigos-cosmic.vercel.app'), 'compass still points at the deployed host');

// The reading page now depends on one imported module. If that file 404s or the
// import is dropped, the page renders but the button does nothing at all - the
// exact "I typed a country, nothing happened" report, so it is checked on live.
const placeJs = await fetch(BASE + '/place.js');
ok(placeJs.status === 200, 'place.js is fetchable');
ok(/resolvePlace/.test(html) && /from '\.\/place\.js'/.test(html), 'the reading page still imports place.js');
const placeBody = await placeJs.text();
ok(/api\.open-meteo\.com\/v1\/forecast[^"]*timezone=auto/.test(placeBody), 'coordinates still resolve their own time zone');
ok(placeBody.includes("You named") && placeBody.includes('its capital'), 'the capital substitution is still disclosed, not silent');
ok(!html.includes('55.0') && !placeBody.includes('count=1&name='), 'no single-result gazetteer lookup survives');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
