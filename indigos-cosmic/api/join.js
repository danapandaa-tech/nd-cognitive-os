// One collector for every free companion surface (hub letters form, the Archetype
// Compass, the reading page). Same shape as creator-os-site/api/subscribe.js, but
// this project lives on the `indigos` team, which has no Neon database attached -
// so the list is the mailbox: every signup sends one welcome to the subscriber and
// one ping to Dana. Structured so a Postgres/Neon insert can be added later without
// touching any client page.
//
// Written as CommonJS on purpose: this folder has no package.json, so no "type":
// "module" signal exists and Vercel's Node runtime would have to guess. CJS is
// unambiguous here.
//
// Env (all optional; the function degrades instead of throwing):
//   AGENTMAIL_API_KEY   bearer key for api.agentmail.to
//   AGENTMAIL_INBOX     sending address, e.g. trisindigo@agentmail.to
//   AGENTMAIL_API_BASE  default https://api.agentmail.to/v0
//   NOTIFY_EMAIL        Dana's own address, pinged on every signup
//   EXPOSE_HEALTH       "true" returns the delivery flags in the response

const BASE = (process.env.AGENTMAIL_API_BASE || 'https://api.agentmail.to/v0').trim().replace(/\/+$/, '');
const INBOX = (process.env.AGENTMAIL_INBOX || '').trim();

const SOURCES = new Set([
  'letters', 'archetype-compass', 'cosmic-clarity', 'reading-page', 'quantum-tarot', 'hub',
]);

// Best-effort send. Never throws to the caller.
async function sendAgentMail({ to, subject, text }) {
  const key = (process.env.AGENTMAIL_API_KEY || '').trim();
  if (!key || !to || !INBOX) return { skipped: true, reason: !key ? 'agentmail_unconfigured' : 'no_inbox' };
  try {
    const r = await fetch(`${BASE}/inboxes/${encodeURIComponent(INBOX)}/messages/send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ to, subject, text }),
    });
    return { skipped: false, ok: r.ok, status: r.status };
  } catch {
    return { skipped: false, ok: false, status: 0, reason: 'threw' };
  }
}

function welcomeText(source) {
  const app = 'https://indigos-cosmic.vercel.app/archetypes.html';
  const head = source === 'archetype-compass'
    ? 'Thanks for using the Archetype Compass - the interactive companion to Astro-Psychology.'
    : 'Thanks for joining the list.';
  return [
    'Hi — Dana here.',
    '',
    head,
    '',
    'You are on the list for occasional letters: a question, a margin note, something that',
    'arrived after the final page. No schedule, no funnel, nothing sold to you.',
    '',
    'The companion app stays free and needs no account: ' + app,
    '',
    'If you would rather not hear from me, reply to this message with the single word',
    '"stop" and I will remove the address by hand.',
    '',
    '— Dana Pan',
  ].join('\n');
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  let email = '', source = 'hub', trap = '';
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    email = String(body.email || '').trim().toLowerCase();
    source = SOURCES.has(String(body.source)) ? String(body.source) : 'hub';
    trap = String(body.website || '');
  } catch {
    return res.status(400).json({ ok: false, error: 'Invalid request body' });
  }

  // Bots fill the hidden field; answer them with a success they will never use.
  if (trap) return res.status(200).json({ ok: true });

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 320) {
    return res.status(400).json({ ok: false, error: 'A valid email address is required.' });
  }

  const stamp = new Date().toISOString();
  const notify = await sendAgentMail({
    to: (process.env.NOTIFY_EMAIL || '').trim(),
    subject: `Companion signup (${source}): ${email}`,
    text: `New address on the letter list.\n\nEmail: ${email}\nSource: ${source}\nWhen: ${stamp}`,
  });
  const welcome = await sendAgentMail({
    to: email,
    subject: 'You are on the list — and the companion app is yours',
    text: welcomeText(source),
  });

  if ((process.env.EXPOSE_HEALTH || '').trim() === 'true') {
    return res.status(200).json({ ok: true, source, notify, welcome });
  }
  res.status(200).json({ ok: true });
}
