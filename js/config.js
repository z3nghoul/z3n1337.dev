// worker that proxies Steam and Spotify (see cloudflare/steam-worker.js)
export const WORKER_URL     = 'https://steam-status.steamstatusz3n.workers.dev';
// how often the data is refreshed, in seconds
export const STEAM_REFRESH_S = 60;
export const LASTFM_POLL_S   = 15;

// Q&A worker (cloudflare/qa-worker.js). On localhost it is wrangler dev and the Turnstile test key that always passes
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
export const QA_URL            = LOCAL ? 'http://localhost:8787' : 'https://qa.steamstatusz3n.workers.dev';
export const TURNSTILE_SITEKEY = LOCAL ? '1x00000000000000000000AA' : '0x4AAAAAAG1L0y_J_yF3-ADx';

// e-mail in two parts, joined in js/mail.js
export const MAIL = ['z3nghoul', 'gmail.com'];

// the OS "reduce motion" setting is ignored on purpose, the animation is the whole page.
// the object keeps the old name so the modules that check it still work
export const prefersReducedMotion = { matches: false, addEventListener() {}, removeEventListener() {} };
