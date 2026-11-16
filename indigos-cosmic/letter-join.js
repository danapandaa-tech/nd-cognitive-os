/* The letters form on the portal. Posts to /api/join — the one collector every free
   companion surface uses, so there is a single list rather than one per page.
   The CSS for .letters .confirm[data-tone="error"] and the disabled button already
   existed in index.css; this is the behaviour it was written for. */
(function () {
  const form = document.getElementById('letter-form');
  if (!form) return;

  const out = document.getElementById('confirm');
  const input = document.getElementById('email');
  const consent = document.getElementById('consent');
  const trap = document.getElementById('website');
  const button = form.querySelector('button[type="submit"]');
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function say(message, tone) {
    if (!out) return;
    out.hidden = false;
    out.textContent = message;
    if (tone === 'error') out.setAttribute('data-tone', 'error');
    else out.removeAttribute('data-tone');
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = (input ? input.value : '').trim().toLowerCase();

    if (!EMAIL.test(email) || email.length > 320) { say('That address does not look complete.', 'error'); input && input.focus(); return; }
    if (consent && !consent.checked) { say('Tick the box so I know you meant it.', 'error'); return; }

    if (button) button.disabled = true;
    say('Sending…');
    try {
      const res = await fetch('/api/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, source: 'letters', website: trap ? trap.value : '' }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.ok) {
        say('You are on the list — the welcome is on its way to ' + email + '.', 'ok');
        form.reset();
      } else {
        say(json.error || 'Something went wrong on my side. Nothing was saved.', 'error');
      }
    } catch {
      say('Could not reach the server. Nothing was saved — try again in a moment.', 'error');
    } finally {
      if (button) button.disabled = false;
    }
  });
})();
