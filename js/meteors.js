import { prefersReducedMotion } from './config.js';
import { WINTER } from './winter.js';
import { PIXEL_SIZE, SHOOT_LIFE, SHOOT_BEND, STAR_COUNT, STAR_LIFE, STAR_SCALE } from './sky-config.js';

// Shooting stars, shared by the WebGL sky (bg.js), its 2D fallback (bg-sky2d.js) and the catchable
// star in eggs.js. They are drawn on their own Canvas 2D layer in real screen pixels (times DPR), so
// they stay sharp at any size; nothing is a scaled sprite. The tail is a ribbon built from the
// star's real path (the same curve the head follows), so it bends with the trajectory.


// colours from the hot head back to the cold end of the tail, rgb 0..255
// the layer is drawn on a grid finer than the sky's art pixels (a bit under half of one), so the stars keep the
// pixel look but are crisper and more delicate than the background
export const CELL = Math.max(1, Math.round(PIXEL_SIZE / 2.5));

export const PURPLE = { hot: [255, 247, 235], mid: [214, 176, 250], cool: [120, 92, 190], glow: [160, 120, 235] };
export const ICE = { hot: [245, 250, 255], mid: [137, 220, 235], cool: [76, 115, 184], glow: [115, 160, 242] };
// the catchable star in the winter theme: warm gold, so it stands out from the icy blue sky
export const GOLD = { hot: [255, 250, 225], mid: [255, 205, 110], cool: [225, 120, 60], glow: [255, 175, 80] };
export const BLUE = { hot: [255, 255, 255], mid: [170, 205, 255], cool: [100, 120, 215], glow: [110, 150, 250] };

const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a))})`;

// pos(t) -> [x, y] in css px for any t, also before the launch. o: { size, tail, fade, pal, flash }
export function drawMeteor(ctx, pos, age, o) {
  const { size, tail, fade, pal } = o;
  // o.end: when the meteor burns out. The head dies down over a fraction of a second, the trail keeps drifting on
  // for a moment (o.drift, seconds of travel) and shrinks in length, width and brightness (o.shrink: 1 -> 0),
  // like the ionised train of a real one; o.dim: 0 in flight, up to 1, dims the head end first
  const dim = o.dim || 0, headFade = o.headFade ?? 1, shrink = o.shrink ?? 1;
  const front = Math.min(age, o.end ?? Infinity) + (o.drift || 0);
  const [hx, hy] = pos(front);
  const [ax, ay] = pos(front - 0.015), [bx, by] = pos(front + 0.015);
  const speed = Math.hypot(bx - ax, by - ay) / 0.03 || 1;
  const tail0 = tail / speed;
  const tailT = Math.min(tail0 * shrink, front);
  // flicker: two incommensurable sines, so it never looks periodic
  const flick = 0.9 + 0.06 * Math.sin(age * 41) + 0.04 * Math.sin(age * 67 + 1.3);
  const a = fade * flick;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const ts = size * Math.max(shrink, 0.15), cut = Math.max(dim, 1 - headFade);
  if (tailT > 0.004) {
    const N = 28, P = [];
    for (let k = 0; k <= N; k++) P.push(pos(front - tailT * k / N));
    const side = (w, sign) => P.map((p, i) => {
      const q = P[Math.min(N, i + 1)], r = P[Math.max(0, i - 1)];
      const tx = q[0] - r[0], ty = q[1] - r[1], l = Math.hypot(tx, ty) || 1;
      // once the head is gone the front end tapers to a point too, so there is no blunt stump where it was
      const hw = w * (0.12 + 0.88 * (1 - i / N) ** 1.3) * (1 - cut * (1 - Math.min(1, i / N / 0.45)) ** 1.5);
      return [p[0] - ty / l * hw * sign, p[1] + tx / l * hw * sign];
    });
    const g = ctx.createLinearGradient(P[0][0], P[0][1], P[N][0], P[N][1]);
    g.addColorStop(0, rgba(pal.hot, a * (1 - 0.9 * dim)));
    g.addColorStop(0.12, rgba(pal.mid, a * 0.85 * (1 - 0.6 * dim)));
    g.addColorStop(0.55, rgba(pal.cool, a * 0.45));
    g.addColorStop(1, rgba(pal.cool, 0));
    ctx.fillStyle = g;
    // wide soft halo, a medium glow, then the thin bright core
    for (const [w, k] of [[Math.min(ts * 3.2, 8), 0.14], [Math.min(ts * 1.9, 4.5), 0.35], [ts * 1.1, 1]]) {
      const L = side(w, 1), R = side(w, -1).reverse();
      ctx.globalAlpha = k;
      ctx.beginPath();
      ctx.moveTo(L[0][0], L[0][1]);
      for (const p of L) ctx.lineTo(p[0], p[1]);
      for (const p of R) ctx.lineTo(p[0], p[1]);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // a thin bright core line that pulses along the tail, so the body is not one flat gradient
    ctx.lineWidth = Math.max(ts * 0.45, 0.8);
    for (let i = 0; i < N * 0.75; i++) {
      const f = i / N, pulse = 0.65 + 0.35 * Math.sin(i * 1.3 - age * 28);
      ctx.strokeStyle = rgba(f < 0.3 ? pal.hot : pal.mid, a * (1 - f) ** 1.1 * pulse * (1 - 0.85 * dim * (1 - f)));
      ctx.beginPath(); ctx.moveTo(P[i][0], P[i][1]); ctx.lineTo(P[i + 1][0], P[i + 1][1]); ctx.stroke();
    }
    // sparks shed behind the head, they change every ~0.1 s
    const rnd = n => { const x = Math.sin(n * 127.1) * 43758.5; return x - Math.floor(x); };
    const step = Math.floor(age * 9), cell = Math.max(1.2, ts * 0.6);
    for (let k = 0; k < 9; k++) {
      const i = 2 + Math.floor(rnd(step * 17 + k) * N * 0.7), q = P[i];
      const tx = P[i + 1][0] - P[i - 1][0], ty = P[i + 1][1] - P[i - 1][1], l = Math.hypot(tx, ty) || 1;
      const off = (rnd(step * 31 + k * 7) - 0.5) * ts * 8;
      ctx.fillStyle = rgba(pal.mid, a * (1 - i / N) * (0.5 + 0.5 * rnd(step * 5 + k)));
      ctx.fillRect(q[0] - ty / l * off - cell / 2, q[1] + tx / l * off - cell / 2, cell, cell);
    }
  }

  // head: a burst at the start that settles down, a soft glow, a hot core and slowly turning rays
  if (headFade <= 0) { ctx.restore(); return; }
  const ah = a * headFade;
  const burst = 1 + 0.8 * Math.max(0, 1 - age / 0.25) ** 2, fl = o.flash || 0;
  const r = size * 1.7 * burst * (0.5 + 0.5 * headFade);
  const glow = ctx.createRadialGradient(hx, hy, 0, hx, hy, r * 4);
  glow.addColorStop(0, rgba(pal.hot, ah * (0.5 + 0.1 * fl)));
  glow.addColorStop(0.3, rgba(pal.glow, ah * 0.16));
  glow.addColorStop(1, rgba(pal.glow, 0));
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(hx, hy, r * 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = rgba(pal.hot, ah * 0.85);
  ctx.beginPath(); ctx.arc(hx, hy, r * 0.7, 0, Math.PI * 2); ctx.fill();
  ctx.translate(hx, hy);
  ctx.rotate(age * 0.6);
  ctx.fillStyle = rgba(pal.hot, ah * 0.75);
  const len = Math.min(r * (3.2 + 1.2 * burst) + fl * size * 7, 48), wd = r * (0.3 - 0.08 * Math.min(fl, 1));
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.moveTo(-len, 0); ctx.quadraticCurveTo(0, -wd, len, 0); ctx.quadraticCurveTo(0, wd, -len, 0);
    ctx.fill();
    ctx.rotate(Math.PI / 2);
  }
  ctx.restore();
}

// a twinkling background star: grows from a point, shines with long thin rays and fades again
const TW = WINTER ? { a: [138, 219, 235], b: [240, 247, 255], glow: [115, 158, 242] }
                  : { a: [255, 214, 51], b: [255, 247, 217], glow: [158, 115, 235] };
function drawTwinkle(ctx, t, now) {
  const age = (now - t.t0) / 1000;
  const size = Math.sin(Math.PI * age / t.life);
  const a = Math.min(1, age * 6) * Math.min(1, (1 - age / t.life) * 2.5);
  const sp = 0.5 + 0.5 * Math.sin(age * 16 + t.ph);
  const col = TW.a.map((v, i) => v + (TW.b[i] - v) * sp);
  const u = 3.3 * t.s;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(t.x, t.y, 0, t.x, t.y, u * (1.4 + 1.6 * size));
  g.addColorStop(0, rgba(TW.glow, 0.3 * size * a));
  g.addColorStop(0.4, rgba(TW.glow, 0.08 * size * a));
  g.addColorStop(1, rgba(TW.glow, 0));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(t.x, t.y, u * 3, 0, Math.PI * 2); ctx.fill();
  const cr = u * (0.25 + 0.3 * size);
  const c = ctx.createRadialGradient(t.x, t.y, 0, t.x, t.y, cr * 2);
  c.addColorStop(0, rgba(col, a));
  c.addColorStop(0.35, rgba(col, 0.6 * a));
  c.addColorStop(1, rgba(col, 0));
  ctx.fillStyle = c;
  ctx.beginPath(); ctx.arc(t.x, t.y, cr * 2, 0, Math.PI * 2); ctx.fill();
  ctx.translate(t.x, t.y);
  ctx.rotate(t.rot);
  // rays are always clearly longer than the core, so it never reads as a round dot
  // at least one grid cell thick: thinner rays fade to nothing on the fine grid and the star turns into a dot
  const len = u * (2.6 + 2.6 * size), wd = Math.max(u * 0.2, CELL * 1.2);
  ctx.fillStyle = rgba(col, 0.9 * a);
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.moveTo(-len, 0); ctx.quadraticCurveTo(0, -wd, len, 0); ctx.quadraticCurveTo(0, wd, -len, 0);
    ctx.fill();
    ctx.rotate(Math.PI / 2);
  }
  ctx.restore();
}

let cv = null, ctx = null, raf = 0, scale = 1;
const list = [], twinkles = [];
let moon = null;
// strength (0..1) of the meteor shower's glow in the sky shader; the stars pass under it, so it is painted over them
let showerGlow = 0;
export const setShowerGlow = v => { showerGlow = v; };

// the sky tells where its moon is (art pixels, y up, in a grid of resW x resH) so that every star passes
// behind it: the moon disc is cut out of this layer. r = 0 hides the cut (the moon is gone)
export function setMoon(ax, ay, resW, resH, r) {
  const k = innerWidth / resW;
  moon = r > 0 ? { x: ax * k, y: (1 - ay / resH) * innerHeight, r: (r + 0.3) * k, glow: r * 6 * k } : null;
}

function resize() {
  scale = 1 / CELL;
  cv.width = Math.max(2, Math.ceil(innerWidth * scale));
  cv.height = Math.max(2, Math.ceil(innerHeight * scale));
}

function frame(now) {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i];
    const age = (now - m.t0) / 1000;
    const [x, y] = m.pos(Math.min(age, m.end));
    if (age >= m.life || x < -80 || x > innerWidth + 80 || y > innerHeight + 80) { list.splice(i, 1); continue; }
    // lights up fast, one random flare on the way, a bright flash as it burns out; then the head dies down
    // over 0.25 s and the trail fades in place, from the head end first
    const flare = 1 + 0.7 * Math.exp(-(((age - m.flareAt) / 0.09) ** 2));
    const gone = Math.max(0, age - m.end), p = Math.min(1, gone / (m.life - m.end)), train = (1 - p) ** 1.4;
    drawMeteor(ctx, m.pos, age, {
      size: m.size, tail: m.tail * (0.8 + 0.2 * flare), end: m.end, dim: p, shrink: (1 - p) ** 0.8,
      drift: 0.22 * (1 - (1 - p) ** 2),
      headFade: Math.max(0, 1 - gone / 0.25) ** 1.5, flash: Math.max(0, 1 - Math.abs(m.end - age) / 0.12) * 1.6,
      pal: WINTER ? ICE : PURPLE, fade: Math.min(1, age * 18) * train * Math.min(1.3, flare),
    });
  }
  for (let i = twinkles.length - 1; i >= 0; i--) {
    if (now - twinkles[i].t0 >= twinkles[i].life * 1000) twinkles.splice(i, 1);
    else drawTwinkle(ctx, twinkles[i], now);
  }
  if (moon) {
    // the moon and its halo hide the stars behind them: solid over the disc, fading out with the glow
    const f = moon.r / moon.glow, g = ctx.createRadialGradient(moon.x, moon.y, 0, moon.x, moon.y, moon.glow);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(f, 'rgba(0,0,0,1)');
    g.addColorStop(f + (1 - f) * 0.12, 'rgba(0,0,0,0.6)');
    g.addColorStop(f + (1 - f) * 0.4, 'rgba(0,0,0,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(moon.x, moon.y, moon.glow, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
  if (showerGlow > 0.001) {
    // same falloff as the shader's glow: none in the lower 15% of the screen, full at the top
    const g = ctx.createLinearGradient(0, innerHeight, 0, 0);
    for (let i = 0; i <= 8; i++) {
      const t = (i / 8 - 0.15) / 0.8, s = t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
      g.addColorStop(i / 8, `rgba(0,0,0,${0.8 * s * showerGlow})`);
    }
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, innerWidth, innerHeight);
    ctx.globalCompositeOperation = 'source-over';
  }
  raf = list.length || twinkles.length ? requestAnimationFrame(frame) : 0;
  if (!raf) ctx.clearRect(0, 0, innerWidth, innerHeight);
}

function ensure() {
  if (cv) return;
  cv = document.createElement('canvas');
  cv.className = 'meteor-sky';
  cv.setAttribute('aria-hidden', 'true');
  // sky layer: right above the background, under the winter snow and breath fog (they insert themselves after it)
  (document.getElementById('page-overlay') ?? document.getElementById('bg')).after(cv);
  ctx = cv.getContext('2d');
  resize();
  addEventListener('resize', resize);
}

// side: -1 / 1 (direction of travel on x), ang: angle below the horizon in radians, top: how high
// on the screen it may start (1 = the very top), band: [from, to] start heights as a share of the screen height from its top, instead of top's range, max: how many may be alive at once
export function launch({ side, ang, speedMul = 1, top = 0.88, band, max = 2 }) {
  if (prefersReducedMotion.matches || list.length >= max) return;
  ensure();
  const w = innerWidth, h = innerHeight;
  const dist = (Math.min(w, h) * 0.5 + 150) * (0.7 + Math.random() * 0.6);
  const life = SHOOT_LIFE * (0.8 + Math.random() * 0.5);
  const speed = dist / 0.9 * speedMul;
  const x0 = top < 0.7 ? Math.random() * w * 1.2 - w * 0.1 * side
           : side > 0 ? Math.random() * w * 0.7 : w - Math.random() * w * 0.7;
  const y0 = h * (band ? band[0] + Math.random() * (band[1] - band[0]) : 1 - top - Math.random() * (1.06 - top));
  const vx = side * speed * Math.cos(ang), vy = speed * Math.sin(ang);
  // the path bends towards the ground, like a real meteor arc
  let px = -vy / speed, py = vx / speed;
  if (py < 0) { px = -px; py = -py; }
  const bend = SHOOT_BEND * (1 + Math.random() ** 2) * speed / life;
  const ax = px * bend, ay = py * bend;
  // size is independent of the screen and varies a lot: head 1.3 to 4.2 css px, tail 125 to 400 px
  const sc = 0.55 * 3.2 ** Math.random();
  list.push({
    pos: t => [x0 + vx * t + 0.5 * ax * t * t, y0 + vy * t + 0.5 * ay * t * t],
    t0: performance.now(), life, end: life * (0.55 + Math.random() * 0.15), flareAt: life * (0.15 + Math.random() * 0.3),
    size: 2.4 * sc, tail: 230 * sc,
  });
  if (!raf) raf = requestAnimationFrame(frame);
}

// one twinkling star at a random spot; the sky calls this every few tenths of a second
export function twinkle() {
  if (prefersReducedMotion.matches || twinkles.length >= STAR_COUNT) return;
  ensure();
  const s = STAR_SCALE * 1.5 ** -Math.random();  // big ones shine for a shorter time
  twinkles.push({
    x: Math.random() * innerWidth, y: Math.random() * innerHeight, t0: performance.now(),
    s, life: STAR_LIFE * Math.min(1, 1.1 / s), ph: Math.random() * 6.3, rot: 0,
  });
  if (!raf) raf = requestAnimationFrame(frame);
}
