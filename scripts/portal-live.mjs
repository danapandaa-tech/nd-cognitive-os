// Confirms the gated reading page shipped and the short URL still resolves.
const BASE = 'https://indigos-cosmic.vercel.app';
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };

for (const p of ['/', '/archetypes', '/compass', '/archetypes.html', '/reading.html', '/letter-join.js', '/manifest.json', '/llms.txt']) {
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
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
