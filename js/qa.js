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

let loaded = false, widget = null, waiting = false;  // waiting: send was pressed before the token came
// when the question was sent, in the visitor's time zone, e.g. "18 dec 2026, 14:05"
const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function el(tag, cls, text) {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
}

// the visitor's own questions live only in their browser: [{ id, q, created }]. They stay on top of the wall,
// marked "waiting" until I answer. shortcut: one browser only, gone if site data is cleared; fine for an anonymous wall
const MINE_KEY = 'qa-mine';
const MINE_DAYS = 30;  // an unanswered (ignored or deleted) question stops showing after this
const mine = (() => {
  try { return JSON.parse(localStorage.getItem(MINE_KEY)) ?? []; } catch { return []; }
})();
const saveMine = () => { try { localStorage.setItem(MINE_KEY, JSON.stringify(mine.slice(-20))); } catch {} };

// rules: a first-time visitor accepts them once before the form shows up. Bump RULES_V when they change
const RULES_V = '1';
const rules = document.getElementById('qa-rules');
const rulesOk = () => { try { return localStorage.getItem('qa-rules') === RULES_V; } catch { return false; } };
const showRules = () => { rules.hidden = rulesOk(); form.hidden = !rules.hidden; };
document.getElementById('qa-rules-ok').addEventListener('click', () => {
  try { localStorage.setItem('qa-rules', RULES_V); } catch {}
  showRules();
  input.focus();
});
showRules();

let items = [], deleted = new Map(), failed = false;  // deleted: id -> my reason (or null)

function entry(it, tag) {
  const li = document.createElement('li');
  li.append(el('p', 'qa-q', it.q));
  if (it.a) li.append(el('p', 'qa-a', it.a));
  const date = el('time', 'qa-date', `#${it.id} · ${DATE.format(it.created).toLowerCase()}`);
  date.dateTime = new Date(it.created).toISOString();
  li.append(date);
  if (tag) {
    li.className = 'qa-mine';
    li.prepend(el('span', 'qa-tag', tag));
  }
  if (deleted.has(it.id)) {
    li.classList.add('qa-deleted');
    const why = deleted.get(it.id);
    li.insertBefore(el('p', 'qa-del', why ? `Deleted. Reason: ${why}` : 'Deleted.'), date);
  }
  return li;
}

function render() {
  const answered = new Map(items.map(it => [it.id, it]));
  const old = Date.now() - MINE_DAYS * 86400_000;
  const own = mine
    .filter(m => answered.has(m.id) || m.created > old)
    .sort((a, b) => b.created - a.created)
    .map(m => answered.has(m.id) ? entry(answered.get(m.id), 'your question · answered')
      : deleted.has(m.id) ? entry(m, 'your question · deleted')
      : entry(m, 'your question · waiting for an answer'));
  const ownIds = new Set(mine.map(m => m.id));
  const rest = items.filter(it => !ownIds.has(it.id)).map(it => entry(it));
  const note = failed ? [el('li', 'qa-empty', 'could not load answers')]
    : !own.length && !rest.length ? [el('li', 'qa-empty', "it's empty here...")] : [];
  list.replaceChildren(...own, ...rest, ...note);
  // phones: a dot on the "Ask me" row until the popup with the new answer has been opened
  row.classList.toggle('qa-news', !dialog.open && mine.some(m => (answered.has(m.id) || deleted.has(m.id)) && !m.seen));
}

// marks the visitor's answered or deleted questions as seen, which clears the dot
function seen() {
  const answered = new Set(items.map(it => it.id));
  for (const m of mine) if (answered.has(m.id) || deleted.has(m.id)) m.seen = true;
  saveMine();
  row.classList.remove('qa-news');
}

async function loadAnswers() {
  list.replaceChildren(el('li', 'qa-empty', 'loading...'));
  try {
    const data = await getJSON(`${QA_URL}/qa`);
    items = data.items;
    deleted = new Map((data.deleted ?? []).map(d => [d.id, d.reason]));
  } catch {
    failed = true;
  }
  render();
}

let tsLoading = false;
function loadTurnstile() {
  if (tsLoading) return;
  tsLoading = true;
  window.onTurnstile = () => {
    widget = turnstile.render('#qa-captcha', {
      sitekey: TURNSTILE_SITEKEY, theme: 'dark', appearance: 'interaction-only',
      callback: () => { if (waiting) form.requestSubmit(); },
      // the code is in Cloudflare's docs (turnstile client-side errors), and tells why the check failed
      'error-callback': code => { waiting = false; status.textContent = `human check failed (${code}), try reloading`; },
      'unsupported-callback': () => { status.textContent = 'this browser is not supported by the human check'; },
    });
  };
  const s = document.createElement('script');
  // blocked by an extension or strict tracking protection
  s.onerror = () => { status.textContent = 'human check could not load: is challenges.cloudflare.com blocked?'; };
  s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstile';
  s.async = true;
  document.head.append(s);
}

function load() {
  if (loaded) return Promise.resolve();
  loaded = true;
  return loadAnswers();
}

function open() {
  dialog.showModal();
  if (loaded) seen();
  else load().then(seen);
}

// desktop: always open in the right column, vertically centred on the links. Phones: the "Ask me" row opens it.
// The mode follows the window across 900px
const desktop = matchMedia('(min-width: 901px)');
const links = document.querySelector('.links');
const centre = () => {
  if (!desktop.matches) { dialog.style.top = ''; return; }
  if (!dialog.offsetParent) return;  // hidden for a moment while the mode switches
  // the wall's top is relative to .page, and .page has css zoom, so screen pixels are divided by the zoom
  // (the wall's own height, offsetHeight, is already unzoomed)
  const z = dialog.currentCSSZoom || 1;
  const l = links.getBoundingClientRect();
  const top = (l.top - dialog.offsetParent.getBoundingClientRect().top) / z + (l.height / z - dialog.offsetHeight) / 2;
  dialog.style.top = `${top}px`;
};
const mode = () => {
  if (desktop.matches) {
    if (dialog.open && dialog.matches(':modal')) dialog.close();
    dialog.setAttribute('open', '');  // not show(): that focuses the textarea and would load Turnstile right away
    load();
  } else {
    dialog.removeAttribute('open');
    if (mine.some(m => !m.seen)) load();  // only someone with a question here fetches early, for the dot
  }
  centre();
};
mode();
desktop.addEventListener('change', mode);
new ResizeObserver(centre).observe(links);
new ResizeObserver(centre).observe(dialog);
addEventListener('resize', centre);  // the links can move without changing size
// focus alone is not enough: it can be missed, so typing and send load it too (once)
input.addEventListener('focus', loadTurnstile);
input.addEventListener('input', loadTurnstile);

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
  if (!token) { loadTurnstile(); waiting = true; status.textContent = 'one sec, checking you are human...'; return; }
  waiting = false;

  send.disabled = true;
  status.textContent = 'sending...';
  try {
    // plain text body: a "simple" request, no CORS preflight
    const res = await fetch(`${QA_URL}/qa`, { method: 'POST', body: JSON.stringify({ q: input.value, token }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? `error ${res.status}`);
    mine.push({ id: data.id, q: input.value.trim(), created: data.created });
    saveMine();
    render();
    list.scrollTop = 0;
    input.value = '';
    count.textContent = '0/500';
    status.textContent = 'sent! it is pinned on top for you';
  } catch (err) {
    status.textContent = err.message === 'Failed to fetch' ? 'network error' : err.message;
  } finally {
    send.disabled = false;
    turnstile.reset(widget);
  }
});
