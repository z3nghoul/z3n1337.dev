import { prefersReducedMotion } from './config.js';
import { debugToggle, debugLine } from './debug.js';
import { setSplash, splashEl, spendSplash } from './splashes.js';
import { WINTER } from './winter.js';
import { drawMeteor, BLUE, GOLD, CELL } from './meteors.js';

// easter eggs. Clicking the splash gives a riddle, solving it turns on an effect in the sky (see bg.js)
const EGGS = {
  shower:   { label: 'meteor shower',     text: 'if only i could CATCH a star~' },
  darkmoon: { label: 'dark moon',         text: 'the moon is magnificent... i want to TOUCH it...' },
  aurora:   { label: 'northern lights',   text: 'he-he KONAMI... what a silly word~' },
  milky:    { label: 'milky way',         text: 'if you stand STILL long enough... the cosmos reveals itself~' },
};
const KEYS = Object.keys(EGGS);

// STAR_COOLDOWN: delay between shooting stars. IDLE_MS: how long you must stay still for the milky way
const STAR_COOLDOWN = 1000;
const IDLE_MS = 10000;
const REVERT_MS = 900;

// the classic: up up down down left right left right B A
const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'KeyB', 'KeyA'];

const FADE_OUT = 550, FADE_IN = 800;

const hint = document.getElementById('egg-hint');
let offered = null;
let activeKey = null;
let revertTimer = 0;
let used = false;
let busy = false;
let noEggs = false;

const setEgg = (key, on) => window.dispatchEvent(new CustomEvent('egg:set', { detail: { key, on } }));

// The arrow tip goes to a point picked in the splash's own rotated frame: HINT_ALONG of the way along
// the text and HINT_GAP px above its top edge. So the gap is the same for short and long splashes
// (the bounding box of rotated text grows taller with its length and can't be used for this).
const HINT_ALONG = 0.45;
const HINT_GAP = 7;
// arrow tip inside .egg-hint, it is also its transform-origin in style.css
const HINT_TIP_X = 7, HINT_TIP_Y = 45;

// screen position of local point (x, y) of the splash, with all its transforms and zoom applied
function splashPoint(s, x, y) {
  const p = document.createElement('i');
  p.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:0;height:0`;
  s.append(p);
  const r = p.getBoundingClientRect();
  p.remove();
  return [r.left, r.top];
}

function placeHint() {
  const s = splashEl();
  if (!hint || !s || hint.hidden) return;
  const box = hint.offsetParent.getBoundingClientRect();
  const z = hint.offsetParent.currentCSSZoom || 1;
  // the pulse animation scales the splash around its bottom-left corner: undo it, so the hint does not
  // depend on the moment it was placed
  const k = parseFloat(getComputedStyle(s).scale) || 1;
  const [ox, oy] = splashPoint(s, 0, s.offsetHeight);
  const [px, py] = splashPoint(s, s.offsetWidth * HINT_ALONG, -HINT_GAP);
  const x = ox + (px - ox) / k, y = oy + (py - oy) / k;
  hint.style.left = `${(x - box.left) / z - HINT_TIP_X}px`;
  hint.style.top = `${(y - box.top) / z - HINT_TIP_Y}px`;
}

const noise = hint?.querySelector('feTurbulence');
let boilTimer = 0;
let hintGone = false;

function showHint() {
  if (!hint || hintGone) return;
  clearInterval(boilTimer);
  hint.hidden = false;
  placeHint();
  if (prefersReducedMotion.matches || !noise) return;
  let n = 0;
  boilTimer = setInterval(() => noise.setAttribute('seed', String(1 + (n++ * 5) % 13)), 125);
}

function dismissHint() {
  if (!hint || hintGone) return;
  hintGone = true;
  hint.style.opacity = '0';
  setTimeout(() => { clearInterval(boilTimer); hint.hidden = true; }, 320);
}

document.fonts?.load("30px 'Pangolin'");

// overlay for the shooting stars and the moon hitbox
const layer = document.createElement('div');
layer.className = 'egg-layer';
layer.setAttribute('aria-hidden', 'true');
document.body.append(layer);

const ART = window.matchMedia('(max-width: 600px)').matches ? 3 : 5;
const COARSE = window.matchMedia('(pointer: coarse)');
// catch radius around the star head, in screen px (same for mouse and fingers)
const STAR_R = 32;
// the star is 25% slower with a mouse. Accelerations scale by its square, so the path stays the same
const PC_SLOW = 0.75;
let sky = null, skyCtx = null, skyScale = 1, skyW = 0, skyH = 0, skyRaf = 0;
const stars = [];
let starTimer = 0, starFirst = 0;
let goneAt = -1e9;

function sizeSky() {
  if (!sky) return;
  skyW = Math.ceil(window.innerWidth / ART);

  const foot = document.querySelector('.footer')?.getBoundingClientRect().top ?? window.innerHeight;
  skyH = Math.max(4, Math.floor(Math.min(foot, window.innerHeight) / ART));
  skyScale = 1 / CELL;
  sky.style.imageRendering = 'pixelated';
  sky.width = Math.ceil(skyW * ART * skyScale); sky.height = Math.ceil(skyH * ART * skyScale);
  sky.style.width = `${skyW * ART}px`; sky.style.height = `${skyH * ART}px`;
}

const starPos = (st, t) => [
  st.x0 + st.vx * t + 0.5 * st.ax * t * t + 0.5,
  st.y0 + st.vy * t + 0.5 * st.ay * t * t + 0.5,
];

function drawStar(st, now) {
  const age = (now - st.t0) / 1000;
  const cage = st.caught ? (now - st.caught) / 1000 : 0;
  const fade = st.caught ? Math.max(0, 1 - cage / 0.32) : Math.min(1, age * 2.5);
  if (fade <= 0) return false;
  // same renderer as the background shooting stars (meteors.js), in css px
  drawMeteor(skyCtx, t => { const p = starPos(st, t); return [p[0] * ART, p[1] * ART]; }, age, {
    size: 2.6 * st.scale / 0.7, fade, pal: WINTER ? GOLD : BLUE, flash: cage * 6,
    tail: 300 * (st.caught ? Math.max(0, 1 - cage / 0.2) : 1),
  });
  return true;
}

function skyFrame(now) {
  skyRaf = requestAnimationFrame(skyFrame);
  skyCtx.setTransform(skyScale, 0, 0, skyScale, 0, 0);
  skyCtx.clearRect(0, 0, skyW * ART, skyH * ART);
  for (let i = stars.length - 1; i >= 0; i--) {
    const st = stars[i];
    const age = (now - st.t0) / 1000;
    const [hx, hy] = starPos(st, age);
    const gone = hx < -30 || hx > skyW + 30 || hy > skyH + 45 || (st.caught && now - st.caught > 340);
    if (gone || !drawStar(st, now)) { stars.splice(i, 1); goneAt = now; }
  }
  if (!stars.length && !starTimer && !starFirst) stopSky();
}

function startSky() {
  if (sky) return;
  sky = document.createElement('canvas');
  sky.className = 'egg-sky';
  layer.append(sky);
  skyCtx = sky.getContext('2d');
  sizeSky();
  skyRaf = requestAnimationFrame(skyFrame);
}
function stopSky() {
  cancelAnimationFrame(skyRaf);
  sky?.remove();
  sky = skyCtx = null;
}
window.addEventListener('resize', () => { sizeSky(); placeMoon(); });

function spawnStar(now = performance.now()) {
  if (stars.some(st => !st.caught)) return;
  startSky();
  const still = prefersReducedMotion.matches;
  const dir = Math.random() < 0.5 ? -1 : 1;
  const k = COARSE.matches ? 1 : PC_SLOW;
  stars.push({
    x0: dir < 0 ? skyW * (0.5 + Math.random() * 0.45) : skyW * (0.05 + Math.random() * 0.45),
    y0: still ? skyH * (0.15 + Math.random() * 0.4) : -8,

    vx: still ? 0 : dir * Math.min(60, skyW * 0.2) * k, vy: still ? 0 : skyH / (COARSE.matches ? 4.5 : 2.5) * k,
    ax: still ? 0 : -dir * Math.min(18, skyW * 0.08) * k * k, ay: still ? 0 : 3 * k * k,
    t0: now, scale: 0.7, caught: 0,
  });
}

function startStars() {
  stopStars();

  starFirst = setTimeout(() => {
    starFirst = 0;
    goneAt = -1e9;
    const tick = () => {
      const now = performance.now();
      if (now - goneAt < STAR_COOLDOWN || stars.some(st => !st.caught)) return;
      spawnStar(now);
    };
    tick();
    starTimer = setInterval(tick, 250);
  }, 1200);
  window.addEventListener('pointerdown', catchStar, true);
  window.addEventListener('pointermove', hoverStar, true);
}
function stopStars() {
  clearTimeout(starFirst); starFirst = 0;
  clearInterval(starTimer); starTimer = 0;
  window.removeEventListener('pointerdown', catchStar, true);
  window.removeEventListener('pointermove', hoverStar, true);
  document.documentElement.classList.remove('egg-hover');
  const now = performance.now();
  for (const st of stars) if (!st.caught) st.caught = now - 200;
}

// the star under the pointer, if any
function starAt(x, y) {
  const now = performance.now();
  for (const st of stars) {
    if (st.caught) continue;
    const [hx, hy] = starPos(st, (now - st.t0) / 1000);
    if (hy * ART < skyH * ART && Math.hypot(x - hx * ART, y - hy * ART) < STAR_R) return st;
  }
  return null;
}
function hoverStar(e) { document.documentElement.classList.toggle('egg-hover', !!starAt(e.clientX, e.clientY)); }
function catchStar(e) {
  const st = starAt(e.clientX, e.clientY);
  if (!st) return;
  e.stopPropagation();
  e.preventDefault();
  st.caught = performance.now();
  wake('shower');
}

let moonHit = null;
function placeMoon() {
  if (!moonHit) return;
  // the moon in the shader has a radius of 9 art pixels, plus a bit of margin
  const R = 9 * ART + 11;
  moonHit.style.left = `${window.innerWidth * 0.84 - R}px`;
  moonHit.style.top = `${window.innerHeight * 0.2 - R}px`;
  moonHit.style.width = moonHit.style.height = `${R * 2}px`;
}
function startMoon() {
  stopMoon();
  moonHit = document.createElement('div');
  moonHit.className = 'egg-moon';
  moonHit.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); wake('darkmoon'); });
  layer.append(moonHit);
  placeMoon();
}
function stopMoon() { moonHit?.remove(); moonHit = null; }

// the same code for touch screens: swipes and two taps (left half, right half)
const TOUCH_CODE = ['up', 'up', 'down', 'down', 'left', 'right', 'left', 'right', 'tapL', 'tapR'];
const SWIPE_MIN = 40;
let touchAt = 0;

let konamiAt = 0;
const konamiInfo = debugLine('konami');
const showKonami = (note = '') => konamiInfo(
  `${offered === 'aurora' ? 'armed' : `NOT armed (riddle: ${offered ?? 'none'})`}
` +
  `progress ${konamiAt}/${KONAMI.length}, next: ${konamiAt < KONAMI.length ? KONAMI[konamiAt] : '-'}
touch ${touchAt}/${TOUCH_CODE.length}, next: ${TOUCH_CODE[touchAt]}${note ? `
${note}` : ''}`);
showKonami();
window.addEventListener('keydown', e => {
  if (e.repeat) return;
  const k = e.code;
  if (offered !== 'aurora') { konamiAt = 0; showKonami(`key: ${k} (ignored)`); return; }
  if (k === KONAMI[konamiAt]) {
    if (++konamiAt === KONAMI.length) { konamiAt = 0; showKonami(`key: ${k}
DONE`); wake('aurora'); return; }
    showKonami(`key: ${k} ok`);
  } else {
    showKonami(`key: ${k} WRONG (wanted ${KONAMI[konamiAt]})`);
    konamiAt = k === KONAMI[0] ? 1 : 0;
  }
});
function touchStep(step) {
  if (step === TOUCH_CODE[touchAt]) {
    if (++touchAt === TOUCH_CODE.length) { touchAt = 0; showKonami(`touch: ${step}
DONE`); wake('aurora'); return; }
    showKonami(`touch: ${step} ok`);
  } else {
    showKonami(`touch: ${step} WRONG (wanted ${TOUCH_CODE[touchAt]})`);
    touchAt = step === TOUCH_CODE[0] ? 1 : 0;
  }
}

let finger = null;
function fingerDown(x, y) {
  finger = { x, y };
  if (offered === 'aurora') showKonami('touch: down');
}
function fingerUp(x, y) {
  if (!finger) return;
  const dx = x - finger.x, dy = y - finger.y;
  finger = null;
  if (offered !== 'aurora') return;
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (Math.max(ax, ay) >= SWIPE_MIN) touchStep(ax > ay ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
  else if (Math.max(ax, ay) < 12) touchStep(x < window.innerWidth / 2 ? 'tapL' : 'tapR');
  else showKonami('touch: too short');
}
if ('ontouchstart' in window) {
  window.addEventListener('touchstart', e => { const t = e.changedTouches[0]; fingerDown(t.clientX, t.clientY); }, { passive: true });
  window.addEventListener('touchmove', e => { if (offered === 'aurora' && e.cancelable) e.preventDefault(); }, { passive: false });
  window.addEventListener('touchend', e => { const t = e.changedTouches[0]; fingerUp(t.clientX, t.clientY); }, { passive: true });
  window.addEventListener('touchcancel', () => { finger = null; if (offered === 'aurora') showKonami('touch: cancelled'); }, { passive: true });
} else {
  window.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') fingerDown(e.clientX, e.clientY); }, { passive: true });
  window.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') fingerUp(e.clientX, e.clientY); }, { passive: true });
  window.addEventListener('pointercancel', () => { finger = null; }, { passive: true });
}

window.addEventListener('egg:riddle', () => showKonami());

let idleTimer = 0;
// milky way: any activity restarts the idle timer
const resetIdle = () => {
  if (offered !== 'milky') return;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => wake('milky'), IDLE_MS);
};
for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll']) {
  window.addEventListener(ev, resetIdle, { passive: true });
}

function stopActions() {
  stopStars();
  stopMoon();
  touchAt = 0;
  document.documentElement.style.touchAction = '';
  clearTimeout(idleTimer);
  konamiAt = 0;
}

// fade the splash text out, change it, fade it in
async function swapSplash(text, egg) {
  const el = splashEl();
  if (!el) return;
  busy = true;
  if (prefersReducedMotion.matches) {
    setSplash(text, egg, false);
  } else {
    const out = el.animate({ opacity: [1, 0] }, { duration: FADE_OUT, easing: 'ease-in-out', fill: 'forwards' });
    await Promise.race([out.finished.catch(() => {}), new Promise(r => setTimeout(r, FADE_OUT + 80))]);
    setSplash(text, egg, false);
    out.cancel();
    el.animate({ opacity: [0, 1] }, { duration: FADE_IN, easing: 'ease-in-out' });
  }
  busy = false;
}

// show the riddle and start listening for its solution
export async function offerEgg(key) {
  if (noEggs || !EGGS[key]) return;
  clearTimeout(revertTimer);
  stopActions();
  offered = key;
  // the backgrounds read this class and stop launching ordinary shooting stars and twinkles while the star riddle is open
  document.documentElement.classList.toggle('riddle-shower', key === 'shower');
  window.dispatchEvent(new Event('egg:riddle'));
  if (key === 'shower') startStars();
  else if (key === 'darkmoon') startMoon();
  else if (key === 'milky') resetIdle();
  else if (key === 'aurora' && COARSE.matches) document.documentElement.style.touchAction = 'none';
  await swapSplash(EGGS[key].text, true);
}

// riddle solved: turn the effect on, switch the splash back after a short pause
function wake(key) {
  if (offered !== key) return;
  document.documentElement.classList.remove('riddle-shower');
  stopActions();
  activeKey = key;
  setEgg(key, true);
  clearTimeout(revertTimer);
  revertTimer = setTimeout(async () => {
    offered = null;
    window.dispatchEvent(new Event('egg:riddle'));
    while (busy) await new Promise(r => setTimeout(r, 100));
    swapSplash(null, false);
  }, REVERT_MS);
}

export function withdrawEgg() {
  if (!offered) return;
  clearTimeout(revertTimer);
  document.documentElement.classList.remove('riddle-shower');
  stopActions();
  setEgg(offered, false);
  if (activeKey === offered) activeKey = null;
  offered = null;
  window.dispatchEvent(new Event('egg:riddle'));
  swapSplash(null, false);
}

// one riddle per visit, picked at random
function click() {
  if (noEggs || used || busy || offered) return;
  used = true;
  dismissHint();
  spendSplash();
  offerEgg(KEYS[Math.floor(Math.random() * KEYS.length)]);
}

const s = document.getElementById('splash');
s?.addEventListener('click', click);
s?.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); click(); }
});
let shown = false;
window.addEventListener('splash:fit', () => {
  if (!shown) { shown = true; showHint(); }
  placeHint();
});

window.addEventListener('egg:set', e => {
  const { key, on } = e.detail;
  if (on) activeKey = key; else if (activeKey === key) activeKey = null;
});

for (const [key, { label }] of Object.entries(EGGS)) {
  debugToggle(`offer-${key}`, `riddle: ${label}`, false, on => (on ? offerEgg(key) : withdrawEgg()), 'offer');
}

// without WebGL the 2D sky (bg-sky2d.js) can't show the effects: no eggs at all,
// the splash is plain text and the hint turns red and says why
function disableEggs() {
  if (noEggs) return;
  withdrawEgg();
  stopActions();
  noEggs = true;
  spendSplash();
  hint?.classList.add('no-webgl');
  const label = hint?.querySelector('textPath');
  if (label) label.textContent = 'no webgl :(';
}
if (document.documentElement.classList.contains('no-webgl')) disableEggs();
window.addEventListener('bg:no-webgl', disableEggs);
