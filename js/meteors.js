import { prefersReducedMotion } from './config.js';
import { WINTER } from './winter.js';
import { PIXEL_SIZE, SHOOT_LIFE, SHOOT_BEND, STAR_COUNT, STAR_LIFE, STAR_SCALE } from './sky-config.js';

// Shooting stars, shared by the WebGL sky (bg.js), its 2D fallback (bg-sky2d.js) and the catchable
// star in eggs.js. They are drawn on their own Canvas 2D layer in real screen pixels (times DPR), so
// they stay sharp at any size; nothing is a scaled sprite. The tail is a ribbon built from the
// star's real path (the same curve the head follows), so it bends with the trajectory.
// The layer is snapped to the art-pixel grid of the sky; ?stars=hd draws it at full screen resolution instead.

export const PIXEL = new URLSearchParams(location.search).get('stars') !== 'hd';

// colours from the hot head back to the cold end of the tail, rgb 0..255
export const PURPLE = { hot: [255, 247, 235], mid: [214, 176, 250], cool: [120, 92, 190], glow: [160, 120, 235] };
export const ICE = { hot: [245, 250, 255], mid: [137, 220, 235], cool: [76, 115, 184], glow: [115, 160, 242] };
// the catchable star in the winter theme: warm gold, so it stands out from the icy blue sky
export const GOLD = { hot: [255, 250, 225], mid: [255, 205, 110], cool: [225, 120, 60], glow: [255, 175, 80] };
export const BLUE = { hot: [255, 255, 255], mid: [170, 205, 255], cool: [100, 120, 215], glow: [110, 150, 250] };

const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a))})`;

// pos(t) -> [x, y] in css px for any t, also before the launch. o: { size, tail, fade, pal, flash }
export function drawMeteor(ctx, pos, age, o) {
  const { size, tail, fade, pal } = o;
  const [hx, hy] = pos(age);
  const [ax, ay] = pos(age - 0.015), [bx, by] = pos(age + 0.015);
  const speed = Math.hypot(bx - ax, by - ay) / 0.03 || 1;
  const tailT = Math.min(tail / speed, Math.max(age, 0));
  // flicker: two incommensurable sines, so it never looks periodic
  const flick = 0.9 + 0.06 * Math.sin(age * 41) + 0.04 * Math.sin(age * 67 + 1.3);
  const a = fade * flick;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  if (tailT > 0.004) {
    const N = 28, P = [];
    for (let k = 0; k <= N; k++) P.push(pos(age - tailT * k / N));
    const side = (w, sign) => P.map((p, i) => {
      const q = P[Math.min(N, i + 1)], r = P[Math.max(0, i - 1)];
      const tx = q[0] - r[0], ty = q[1] - r[1], l = Math.hypot(tx, ty) || 1;
      const hw = w * (0.12 + 0.88 * (1 - i / N) ** 1.3);
      return [p[0] - ty / l * hw * sign, p[1] + tx / l * hw * sign];
    });
    const g = ctx.createLinearGradient(P[0][0], P[0][1], P[N][0], P[N][1]);
    g.addColorStop(0, rgba(pal.hot, a));
    g.addColorStop(0.12, rgba(pal.mid, a * 0.85));
    g.addColorStop(0.55, rgba(pal.cool, a * 0.45));
    g.addColorStop(1, rgba(pal.cool, 0));
    ctx.fillStyle = g;
    // wide soft halo, a medium glow, then the thin bright core
    for (const [w, k] of [[Math.min(size * 3.2, 8), 0.14], [Math.min(size * 1.9, 4.5), 0.35], [size * 1.1, 1]]) {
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
  }

  // head: a burst at the start that settles down, a soft glow, a hot core and slowly turning rays
  const burst = 1 + 0.8 * Math.max(0, 1 - age / 0.25) ** 2 + (o.flash || 0);
  const r = size * 1.7 * burst;
  const glow = ctx.createRadialGradient(hx, hy, 0, hx, hy, r * 7);
  glow.addColorStop(0, rgba(pal.hot, a * 0.75));
  glow.addColorStop(0.25, rgba(pal.glow, a * 0.38));
  glow.addColorStop(1, rgba(pal.glow, 0));
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(hx, hy, r * 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = rgba(pal.hot, a);
  ctx.beginPath(); ctx.arc(hx, hy, r * 0.8, 0, Math.PI * 2); ctx.fill();
  ctx.translate(hx, hy);
  ctx.rotate(age * 0.6);
  ctx.fillStyle = rgba(pal.hot, a * 0.75);
  const len = Math.min(r * (3.2 + 1.2 * burst), 36), wd = r * 0.3;
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.moveTo(-len, 0); ctx.quadraticCurveTo(0, -wd, len, 0); ctx.quadraticCurveTo(0, wd, -len, 0);
    ctx.fill();
    ctx.rotate(Math.PI / 2);
  }
  ctx.restore();
}

// a twinkling background star: grows from a point, shines with turning rays and fades again
const TWINKLE = WINTER ? { hot: [245, 250, 255], mid: [137, 220, 235], glow: [115, 160, 242] }
                       : { hot: [255, 250, 232], mid: [255, 214, 120], glow: [160, 120, 235] };
function drawTwinkle(ctx, t, now) {
  const age = (now - t.t0) / 1000;
  const size = Math.sin(Math.PI * age / STAR_LIFE);
  const a = Math.min(1, age * 6) * Math.min(1, (1 - age / STAR_LIFE) * 2.5);
  const sp = 0.5 + 0.5 * Math.sin(age * 16 + t.ph);
  if (PIXEL) return drawPixelTwinkle(ctx, t, size, a, sp);
  const r = 2.6 * t.s * (0.35 + 0.65 * size);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(t.x, t.y, 0, t.x, t.y, r * 6);
  g.addColorStop(0, rgba(TWINKLE.mid, 0.5 * size * a));
  g.addColorStop(0.35, rgba(TWINKLE.glow, 0.22 * size * a));
  g.addColorStop(1, rgba(TWINKLE.glow, 0));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(t.x, t.y, r * 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = rgba(TWINKLE.hot.map((v, i) => v + (TWINKLE.mid[i] - v) * (1 - sp)), a);
  ctx.beginPath(); ctx.arc(t.x, t.y, r * 0.75, 0, Math.PI * 2); ctx.fill();
  ctx.translate(t.x, t.y);
  ctx.rotate(t.rot + age * 0.5);
  const len = r * (1.5 + 5.5 * size), wd = r * 0.26;
  for (let i = 0; i < 4; i++) {
    // the diagonal rays are half as long, which makes an eight-point sparkle
    const L = i % 2 ? len * 0.5 : len;
    ctx.fillStyle = rgba(TWINKLE.hot, a * (i % 2 ? 0.5 : 0.85));
    ctx.beginPath();
    ctx.moveTo(-L, 0); ctx.quadraticCurveTo(0, -wd, L, 0); ctx.quadraticCurveTo(0, wd, -L, 0);
    ctx.fill();
    ctx.rotate(Math.PI / 4);
  }
  ctx.restore();
}

// pixel look: a cross of whole art pixels whose arms grow and shrink, plus a dim diagonal and halo
function drawPixelTwinkle(ctx, t, size, a, sp) {
  const P = PIXEL_SIZE, cx = Math.round(t.x / P), cy = Math.round(t.y / P);
  const q = v => Math.round(v * 4) / 4;
  const px = (dx, dy, c, al) => {
    al = q(al);
    if (al <= 0) return;
    ctx.fillStyle = rgba(c, al);
    ctx.fillRect((cx + dx) * P, (cy + dy) * P, P, P);
  };
  const n = Math.round((1 + 3.2 * size) * t.s);
  const core = TWINKLE.hot.map((v, i) => v + (TWINKLE.mid[i] - v) * (1 - sp));
  if (size > 0.3) for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) px(dx, dy, TWINKLE.glow, 0.4 * a * size);
  for (let d = 1; d <= n; d++) {
    const al = a * (1 - (d - 1) / (n + 0.5));
    for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d]]) px(dx, dy, d === 1 ? TWINKLE.hot : TWINKLE.mid, al);
  }
  if (size > 0.7) for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) px(dx, dy, TWINKLE.mid, 0.5 * a);
  px(0, 0, core, a);
}

let cv = null, ctx = null, raf = 0, scale = 1;
const list = [], twinkles = [];

function resize() {
  scale = PIXEL ? 1 / PIXEL_SIZE : Math.min(window.devicePixelRatio || 1, 3);
  cv.width = Math.max(2, Math.ceil(innerWidth * scale));
  cv.height = Math.max(2, Math.ceil(innerHeight * scale));
}

function frame(now) {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i];
    const age = (now - m.t0) / 1000;
    const [x, y] = m.pos(age);
    if (age >= m.life || x < -80 || x > innerWidth + 80 || y > innerHeight + 80) { list.splice(i, 1); continue; }
    const out = Math.min(1, (m.life - age) / (m.life * 0.45));
    drawMeteor(ctx, m.pos, age, { size: m.size, tail: m.tail, pal: WINTER ? ICE : PURPLE, fade: Math.min(1, age * 18) * out * out * (3 - 2 * out) });
  }
  for (let i = twinkles.length - 1; i >= 0; i--) {
    if (now - twinkles[i].t0 >= STAR_LIFE * 1000) twinkles.splice(i, 1);
    else drawTwinkle(ctx, twinkles[i], now);
  }
  raf = list.length || twinkles.length ? requestAnimationFrame(frame) : 0;
  if (!raf) ctx.clearRect(0, 0, innerWidth, innerHeight);
}

function ensure() {
  if (cv) return;
  cv = document.createElement('canvas');
  cv.className = 'meteor-sky';
  document.documentElement.classList.toggle('meteor-pixel', PIXEL);
  cv.setAttribute('aria-hidden', 'true');
  document.body.append(cv);
  ctx = cv.getContext('2d');
  resize();
  addEventListener('resize', resize);
}

// side: -1 / 1 (direction of travel on x), ang: angle below the horizon in radians, top: how high
// on the screen it may start (1 = the very top), max: how many may be alive at once
export function launch({ side, ang, speedMul = 1, top = 0.88, max = 2 }) {
  if (prefersReducedMotion.matches || list.length >= max) return;
  ensure();
  const w = innerWidth, h = innerHeight;
  const dist = (Math.min(w, h) * 0.5 + 150) * (0.7 + Math.random() * 0.6);
  const life = SHOOT_LIFE * (0.8 + Math.random() * 0.5);
  const speed = dist / 0.9 * speedMul;
  const x0 = top < 0.7 ? Math.random() * w * 1.2 - w * 0.1 * side
           : side > 0 ? Math.random() * w * 0.7 : w - Math.random() * w * 0.7;
  const y0 = h * (1 - top - Math.random() * (1.06 - top));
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
    t0: performance.now(), life, size: 2.4 * sc, tail: 230 * sc,
  });
  if (!raf) raf = requestAnimationFrame(frame);
}

// one twinkling star at a random spot; the sky calls this every few tenths of a second
export function twinkle() {
  if (prefersReducedMotion.matches || twinkles.length >= STAR_COUNT) return;
  ensure();
  twinkles.push({
    x: Math.random() * innerWidth, y: Math.random() * innerHeight, t0: performance.now(),
    s: STAR_SCALE * 1.5 ** (Math.random() * 2 - 1), ph: Math.random() * 6.3, rot: Math.random() * 0.4 - 0.2,
  });
  if (!raf) raf = requestAnimationFrame(frame);
}
