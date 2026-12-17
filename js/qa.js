// Q&A wall. Desktop: always open above the player. Phones: the "Ask me" row opens it as a popup.
// Turnstile loads only once someone starts typing, so the page itself stays light. Worker: cloudflare/qa-worker.js
import { QA_URL, TURNSTILE_SITEKEY } from './config.js';
import { getJSON } from './poll.js';

const row    = document.getElementById('qa-row');
const dialog = document.getElementById('qa');
const form   = document.getElementById('qa-form');
const input  = document.getElementById('qa-q');
const count  = document.getElementById('qa-count');
const status = document.getElementById('qa-status');
const send   = document.getElementById('qa-send');
const list   = document.getElementById('qa-list');

let loaded = false, widget = null;
// when the question was sent, in the visitor's time zone, e.g. "18 dec 2026, 14:05"
const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function el(tag, cls, text) {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
}

async function loadAnswers() {
  list.replaceChildren(el('li', 'qa-empty', 'loading...'));
  try {
    const { items } = await getJSON(`${QA_URL}/qa`);
    list.replaceChildren(...(items.length ? items.map(it => {
      const li = document.createElement('li');
      const date = el('time', 'qa-date', DATE.format(it.created).toLowerCase());
      date.dateTime = new Date(it.created).toISOString();
      li.append(el('p', 'qa-q', it.q), el('p', 'qa-a', it.a), date);
      return li;
    }) : [el('li', 'qa-empty', 'no answers yet, be the first')]));
  } catch {
    list.replaceChildren(el('li', 'qa-empty', 'could not load answers'));
  }
}

function loadTurnstile() {
  window.onTurnstile = () => {
    widget = turnstile.render('#qa-captcha', { sitekey: TURNSTILE_SITEKEY, theme: 'dark', appearance: 'interaction-only' });
  };
  const s = document.createElement('script');
  s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstile';
  s.async = true;
  document.head.append(s);
}

function load() {
  if (loaded) return;
  loaded = true;
  loadAnswers();
}

function open() {
  dialog.showModal();
  load();
}

// desktop: always open in the right column, above the player
// shortcut: the mode is picked once on load, resizing across 900px needs a reload
if (matchMedia('(min-width: 901px)').matches) {
  dialog.setAttribute('open', '');  // not show(): that focuses the textarea and would load Turnstile right away
  load();
}
input.addEventListener('focus', loadTurnstile, { once: true });

row.addEventListener('click', open);
row.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
});
document.getElementById('qa-close').addEventListener('click', () => dialog.close());
// a click on the backdrop closes it too
dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });

input.addEventListener('input', () => { count.textContent = `${input.value.length}/500`; });

form.addEventListener('submit', async e => {
  e.preventDefault();
  const token = widget !== null && turnstile.getResponse(widget);
  if (!token) { status.textContent = 'one sec, checking you are human...'; return; }

  send.disabled = true;
  status.textContent = 'sending...';
  try {
    // plain text body: a "simple" request, no CORS preflight
    const res = await fetch(`${QA_URL}/qa`, { method: 'POST', body: JSON.stringify({ q: input.value, token }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? `error ${res.status}`);
    input.value = '';
    count.textContent = '0/500';
    status.textContent = 'sent! it shows up here once I answer';
  } catch (err) {
    status.textContent = err.message === 'Failed to fetch' ? 'network error' : err.message;
  } finally {
    send.disabled = false;
    turnstile.reset(widget);
  }
});
