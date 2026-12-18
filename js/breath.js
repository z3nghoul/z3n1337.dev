// winter: breathing on the window. A tap on the background puffs a cloud of fog onto the screen; dragging
// over the fog wipes lines into it, like a finger on a fogged-up window; dragging over clear glass leaves a trail
// of breath behind the pointer. The fog slowly evaporates.
// Drawn as pixel art on its own canvas under the page and the snow (see .snow, .breath in style.css).

import { WINTER } from './winter.js';
import { PIXEL_SIZE } from './sky-config.js';
import { DEBUG, debugLine } from './debug.js';

const CELL = PIXEL_SIZE / 2;   // css px per fog pixel, as fine as the snow
const PUFF_R = 52;
const TRAIL_R = 26;
const JOIN = 5;                // art px: a line started this close to the last one's end joins it
const RISE = 2.5;               // how fast a trail fades in, fog per second              // radius of the breath trail, art px             // radius of a puff, art px
const PUFF_TIME = 0.5;         // how long a puff takes to spread, s
const EVAPORATE = 0.05;        // fog lost per second (a full puff is gone in ~20 s)
const HOLD = 1;                // s after the pointer lifts before the fog starts to evaporate
const BRUSH = 1.6;             // radius of the wiping finger, art px
const TAP_MOVE = 8, TAP_TIME = 0.35;  // a press that moves less than this, this quickly, is a tap

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16);
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

function initBreath() {
  const canvas = document.createElement('canvas');
  canvas.className = 'breath';
  canvas.setAttribute('aria-hidden', 'true');
  (document.querySelector('.meteor-sky') ?? document.getElementById('page-overlay') ?? document.getElementById('bg')).after(canvas);
  const ctx = canvas.getContext('2d');

  // rise: what the trail is fading in towards
  // held: the cloud you are drawing on or breathing out, which does not evaporate until you stop
  let W = 0, H = 0, fog, tmp, rise, held, anyHeld = false, img, foggy = false, rising = false, last = performance.now();
  const puffs = [];
  let press = null;   // { x, y, at, drawing, lx, ly } while the pointer is down on the background

  const resize = () => {
    W = Math.ceil(innerWidth / CELL); H = Math.ceil(innerHeight / CELL);
    canvas.width = W; canvas.height = H;
    fog = new Float32Array(W * H);
    tmp = new Float32Array(W * H);
    rise = new Float32Array(W * H);
    held = new Uint8Array(W * H);
    img = ctx.createImageData(W, H);
    foggy = false;
  };

  // a puff spreading from (x, y) in fog pixels
  const spread = (p, k) => {
    const R = p.r * 2 * (1 - (1 - k) ** 3);
    const x0 = Math.max(0, Math.floor(p.x - R * 1.3)), x1 = Math.min(W - 1, Math.ceil(p.x + R * 1.3));
    const y0 = Math.max(0, Math.floor(p.y - R * 1.3)), y1 = Math.min(H - 1, Math.ceil(p.y + R * 1.3));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - p.x, dy = y - p.y;
        // a round cloud, its edge only slightly uneven, thick in the middle and thinning out softly
        const a = Math.atan2(dy, dx);
        const edge = R * (1 + 0.07 * Math.sin(a * 2 + p.seed) + 0.05 * Math.sin(a * 5 + p.seed * 3));
        const t = 1 - Math.hypot(dx, dy) / edge;
        if (t <= 0) continue;
        // smoothstep: dense in the middle, no hard rim
        const v = t * t * (3 - 2 * t) * (0.9 + 0.1 * hash(x, y));
        const i = y * W + x;
        if (v > fog[i]) fog[i] = v;
      }
    }
    foggy = true;
  };

  // breath blown along a segment: a band TRAIL_R wide, thick along its middle and thinning out to its sides.
  // Overlapping segments keep the larger value, so a whole stroke is one even band
  const streak = (ax, ay, bx, by) => {
    const r = TRAIL_R * 2, lx = bx - ax, ly = by - ay, ll = lx * lx + ly * ly || 1;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - r)); y <= Math.min(H - 1, Math.ceil(Math.max(ay, by) + r)); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - r)); x <= Math.min(W - 1, Math.ceil(Math.max(ax, bx) + r)); x++) {
        const k = Math.max(0, Math.min(1, ((x - ax) * lx + (y - ay) * ly) / ll));
        const t = 1 - Math.hypot(x - ax - lx * k, y - ay - ly * k) / r;
        if (t <= 0) continue;
        const v = t * t * (3 - 2 * t), i = y * W + x;
        held[i] = 1;
        if (v > fog[i] && v > rise[i]) rise[i] = v;
      }
    }
    foggy = rising = anyHeld = true;
  };

  // the finger wipes a line from (ax, ay) to (bx, by), fog pixels
  // marks the whole cloud of fog at (x, y) as held; looks a little around, as the finger is often on a wiped line
  const holdCloud = (x, y) => {
    x = Math.round(x); y = Math.round(y);
    let start = -1;
    for (let r = 0; r <= 12 && start < 0; r += 3)
      for (const [dx, dy] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]]) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const i = yy * W + xx;
        if (held[i]) return;
        if (fog[i] > 0.02) { start = i; break; }
      }
    if (start < 0) return;
    const stack = [start];
    held[start] = 1; anyHeld = true;
    while (stack.length) {
      const i = stack.pop(), cx = i % W;
      for (const j of [cx > 0 ? i - 1 : -1, cx < W - 1 ? i + 1 : -1, i - W, i + W]) {
        if (j < 0 || j >= fog.length || held[j] || fog[j] <= 0.02) continue;
        held[j] = 1;
        stack.push(j);
      }
    }
  };

  const wipe = (ax, ay, bx, by) => {
    holdCloud(bx, by);
    const r = BRUSH * 2, steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
    for (let s = 0; s <= steps; s++) {
      const cx = ax + (bx - ax) * s / steps, cy = ay + (by - ay) * s / steps;
      for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(H - 1, Math.ceil(cy + r)); y++) {
        for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, Math.ceil(cx + r)); x++) {
          const d = Math.hypot(x - cx, y - cy) / r;
          const i = y * W + x;
          if (d < 1) { fog[i] = Math.min(fog[i], fog[i] * d * d); rise[i] = 0; }
        }
      }
    }
  };

  // anywhere but on something clickable
  // whether (x, y) is within a cloud, though maybe on a line wiped into it: fog lies that way in most directions
  let lineEnd = null, insideSides = 0;   // where the last line drawn in the fog ended, css px
  const insideFog = (x, y) => {
    let sides = 0;
    for (let k = 0; k < 8; k++) {
      const dx = Math.cos(k * Math.PI / 4), dy = Math.sin(k * Math.PI / 4);
      for (let d = 2; d <= 60; d += 2) {
        const xx = Math.round(x + dx * d), yy = Math.round(y + dy * d);
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) break;
        if (fog[yy * W + xx] > 0.2) { sides++; break; }
      }
    }
    insideSides = sides;
    return sides >= 6;
  };

  // the thickest fog within a few art px of (x, y), fog pixels
  const fogNear = (x, y) => {
    const r = 12;
    let m = 0;
    for (let yy = Math.max(0, Math.floor(y - r)); yy <= Math.min(H - 1, Math.ceil(y + r)); yy += 2)
      for (let xx = Math.max(0, Math.floor(x - r)); xx <= Math.min(W - 1, Math.ceil(x + r)); xx += 2)
        m = Math.max(m, fog[yy * W + xx]);
    return m;
  };

  // ?debug: why each press drew, breathed or was ignored
  const info = debugLine('breath');
  const why = { press: '-', mode: '-', join: '-' };
  const report = () => {
    if (!DEBUG) return;
    const text = `press: ${why.press}\nmode: ${why.mode}\njoin: ${why.join}`;
    info(text);
    console.debug('[breath]', text.replaceAll('\n', ' | '));
  };

  const onBackground = el => !el.closest('a, button, input, [role="button"], .player, .link-item, .qa');
  document.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !onBackground(e.target)) {
      if (DEBUG) { why.press = `ignored (button ${e.button}, on ${e.target.className || e.target.tagName})`; why.mode = why.join = '-'; report(); }
      return;
    }
    if (DEBUG) { why.press = `${e.clientX | 0},${e.clientY | 0} on ${e.target.className || e.target.id || e.target.tagName}`; why.mode = 'tap (no move yet)'; why.join = '-'; report(); }
    e.preventDefault();
    press = { x: e.clientX, y: e.clientY, at: performance.now(), drawing: false, lx: e.clientX, ly: e.clientY };
  });
  document.addEventListener('pointermove', e => {
    if (!press) return;
    if (!press.drawing && Math.hypot(e.clientX - press.x, e.clientY - press.y) < TAP_MOVE) return;
    // starting on fog draws in it, starting on clear glass breathes a trail
    // (around the start, not just under it: a second stroke often starts on the line the first one wiped)
    // a stroke that starts on or in a cloud draws in it; one on clear glass breathes a trail
    if (!press.drawing) {
      const fx = press.x / CELL, fy = press.y / CELL;
      const near = fogNear(fx, fy), inside = insideFog(fx, fy);
      press.trail = near < 0.25 && !inside;
      if (DEBUG) why.mode = `${press.trail ? 'TRAIL' : 'DRAW'} (fog near ${near.toFixed(2)}, inside cloud ${inside} ${insideSides}/8)`;
      // a drawing stroke that starts next to where the last line ended carries that line on, without a gap
      if (!press.trail && lineEnd && Math.hypot(press.x - lineEnd[0], press.y - lineEnd[1]) < JOIN * PIXEL_SIZE) {
        press.lx = lineEnd[0]; press.ly = lineEnd[1];
        if (DEBUG) why.join = `joined, ${Math.hypot(press.x - lineEnd[0], press.y - lineEnd[1]).toFixed(0)} px from the last line`;
      } else if (DEBUG) why.join = lineEnd ? `no, ${Math.hypot(press.x - lineEnd[0], press.y - lineEnd[1]).toFixed(0)} px from the last line` : 'no line yet';
      report();
      if (press.trail) streak(press.x / CELL, press.y / CELL, press.x / CELL, press.y / CELL);
      else holdCloud(press.x / CELL, press.y / CELL);
    }
    press.drawing = true;
    if (press.trail) {
      // an even band along the way, a segment at a time once the pointer has gone a few px
      if (Math.hypot(e.clientX - press.lx, e.clientY - press.ly) < 2 * PIXEL_SIZE) return;
      streak(press.lx / CELL, press.ly / CELL, e.clientX / CELL, e.clientY / CELL);
    } else {
      wipe(press.lx / CELL, press.ly / CELL, e.clientX / CELL, e.clientY / CELL);
      lineEnd = [e.clientX, e.clientY];
    }
    press.lx = e.clientX; press.ly = e.clientY;
  });
  let lastUp = -1e9;
  window.addEventListener('pointerup', () => {
    if (press) lastUp = performance.now();
    if (press && !press.drawing && performance.now() - press.at < TAP_TIME * 1000)
      puffs.push({ x: press.x / CELL, y: press.y / CELL, r: PUFF_R, time: PUFF_TIME, t: 0, seed: Math.random() * 6.28 });
    press = null;
  });
  // a finger drawing in the fog must not scroll or pull-to-refresh the page (like the konami swipes in eggs.js)
  window.addEventListener('touchmove', e => { if (press && e.cancelable) e.preventDefault(); }, { passive: false });
  for (const ev of ['pointercancel', 'blur']) window.addEventListener(ev, () => { press = null; });

  // vapour, not paint: very see-through, thinning out towards its edges. 8 dithered levels
  const draw = () => {
    const d = img.data;
    let any = false;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x, f = fog[i], o = i * 4;
        if (f <= 0.01) { d[o + 3] = 0; continue; }
        any = true;
        const a = Math.floor(Math.min(1, f ** 1.3) * 8 + BAYER[(y & 3) * 4 + (x & 3)] * 0.999) / 8 * 0.42;
        d[o] = 225; d[o + 1] = 232; d[o + 2] = 250; d[o + 3] = a * 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return any;
  };

  // the vapour slowly spreads out: a light blur
  const diffuse = dt => {
    const k = Math.min(0.5, dt * 0.15);  // slow, so lines drawn in the fog stay readable
    tmp.set(fog);  // keeps the border rows
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (!held[i]) tmp[i] = fog[i] + k * ((fog[i - 1] + fog[i + 1] + fog[i - W] + fog[i + W]) * 0.25 - fog[i]);
      }
    }
    [fog, tmp] = [tmp, fog];
  };

  const frame = now => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    for (let n = puffs.length - 1; n >= 0; n--) {
      const p = puffs[n];
      p.t = Math.min(p.time, p.t + dt);
      spread(p, p.t / p.time);
      if (p.t >= p.time) puffs.splice(n, 1);
    }
    if (rising) {
      rising = false;
      for (let i = 0; i < fog.length; i++) {
        if (!rise[i]) continue;
        fog[i] = Math.min(rise[i], fog[i] + RISE * dt);
        if (fog[i] >= rise[i]) rise[i] = 0; else rising = true;
      }
    }
    if (foggy) {
      // the cloud you are drawing on or breathing out waits until you stop; the others evaporate
      if (anyHeld && !press && now - lastUp > HOLD * 1000) { held.fill(0); anyHeld = false; }
      diffuse(dt);
      for (let i = 0; i < fog.length; i++) if (fog[i] > 0 && !held[i]) fog[i] = Math.max(0, fog[i] - EVAPORATE * dt);
      foggy = draw() || puffs.length > 0 || rising;
    }
    requestAnimationFrame(frame);
  };

  resize();
  window.addEventListener('resize', resize);
  requestAnimationFrame(frame);
}

if (WINTER) initBreath();
