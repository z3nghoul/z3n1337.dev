// Pixel snow that heaps up on the letters, the album art, the footer and the bottom of the screen (winter only).
//
// The snow physics is a JavaScript port of the snow parts of Snowhush's simulation
// (core/src/simulation.rs and core/src/layer.rs): flakes with depth, sway and a breeze; deposition with a 5-column
// kernel and a capacity per layer; an angle of repose with rounded crests; snow spilling off open ends as grains
// that fall under gravity; thawing; the cursor ploughing through drifts and stirring the flakes it passes.
// Left out: gusts, leaves, rain and windows' motion.
// Required Notice: Copyright 2026 Mykhailo Bezruchko (https://github.com/mbezruchko/Snowhush)
// Used under the PolyForm Noncommercial License 1.0.0: https://polyformproject.org/licenses/noncommercial/1.0.0
//
// Units are css px, y pointing down. Every surface is a layer: columns COLUMN css px wide, each with a bed (the top
// of what the snow lies on: a letter's outline, the art's top edge) and a height of snow above it.
// Text gets its bed from the glyphs themselves, rasterized once into an offscreen canvas, so snow lies on the
// letters, not on their boxes; letters that touch make one layer, and snow slides off its ends.

import { WINTER } from './winter.js';
import { PIXEL_SIZE } from './sky-config.js';

// drawn as pixel art, one snow pixel is 3/8 of an art pixel of the sky
const PX = PIXEL_SIZE * 0.375;

const COLUMN = 1.5;
const CURSOR_R = 10, CURSOR_DX = 4, CURSOR_DY = 8;  // the plough: a circle just below-right of the pointer's tip
const LEDGE_JUMP = 7;
const BUCKET = 32;        // css px: width of the strips ledges are sorted into for landing   // css px; ink tops further apart than this are separate ledges
const DEPOSITION = 1.1;
const REPOSE = 0.8;
const ROUNDING = 0.15;
const CLING_SLOPE = 1.4;
const GRAVITY = 2500;
const GRAIN_DRAG = 0.8;
const MAX_GRAINS = 1500;
const THAW_RATE = 0.02;
const THAW_TIME = 30;
const PHASE_WRAP = 20 * Math.PI;
// Snowhush's steady fall: 380 flakes a megapoint, and the thaw that balances it
const PER_MEGAPOINT = 1740;
const FALL = 1.33;   // our snow falls a third faster than Snowhush's
const FLAKE = 0.85;  // and its flakes are a little smaller
const MELT_PACE = Math.pow(PER_MEGAPOINT * FALL / 184, 0.74);
// depths are smaller than Snowhush's window ledges (14) and ground (40): our ledges are letters 15 px tall, and a drift must not reach the line above
const GROUND_DEPTH = 16, GROUND_THAW = 6;
const TEXT_DEPTH = 4, TEXT_THAW = 1.5;
const ART_DEPTH = 10, ART_THAW = 3;

const TEXT = ['.name', '.bio', '.link-label', '.link-handle', '.player-title', '.player-artist', '.player-silence', '.footer-item > span'];
const BOXES = ['.player-art-link:not([hidden])', '.qa[open]'];
// the player's small flat parts, the progress bar and the volume bars: boxes with a thin cap that does not spill
const BARS = ['.player-progress', '.pix-slider > i'];
// svg icons drawn with a css mask: snow lies on their shape
const ICONS = ['.link-icon > .ico', '.player-btn > .ico'];
const ICON_DEPTH = 5, ICON_THAW = 2;

const rnd = (a, b) => a + (b - a) * Math.random();

class Layer {
  constructor(x, y, bed, depth, thaw, open) {
    const n = bed.length;
    this.x = x; this.y = y;            // where column 0's bed offsets are measured from
    this.bed = bed;                    // per column, y of the bed below this.y (css px, down)
    this.h = new Float32Array(n);
    this.depth = depth; this.thaw = thaw; this.open = open;
    this.spillL = 0; this.spillR = 0;
    this.parity = false;
    const p0 = Math.random() * 6.28, p1 = Math.random() * 6.28;
    this.cap = Float32Array.from({ length: n }, (_, i) => {
      const cx = i * COLUMN;
      return depth * (0.95 + 0.12 * Math.sin(cx * 0.0105 + p0) + 0.07 * Math.sin(cx * 0.037 + p1));
    });
  }
  get n() { return this.h.length; }
  index(x) { const i = Math.floor((x - this.x) / COLUMN); return i >= 0 && i < this.n ? i : -1; }
  floor(i) { return this.y + this.bed[i]; }
  surface(i) { return this.y + this.bed[i] - this.h[i]; }
  fill(i) { return Math.max(0, 1 - this.h[i] / this.cap[i]); }

  // adds snow centred on x, returns the area that fell past the ends
  deposit(area, x) {
    const c = Math.floor((x - this.x) / COLUMN), amount = area / COLUMN;
    let missed = 0;
    for (const [o, w] of [[-2, 0.0625], [-1, 0.25], [0, 0.375], [1, 0.25], [2, 0.0625]]) {
      const i = c + o;
      if (i >= 0 && i < this.n) this.h[i] += amount * w; else missed += area * w;
    }
    return missed;
  }

  // slumps slopes steeper than the angle of repose and rounds crests; open ends spill
  relax(repose, rounding) {
    const n = this.n, h = this.h, b = this.bed;
    if (n <= 1) return;
    const limit = repose * COLUMN, steepest = CLING_SLOPE * COLUMN;
    const forwardFirst = this.parity;
    this.parity = !this.parity;
    for (let pass = 0; pass < 6; pass++) {
      let shifted = false;
      const forward = (pass % 2 === 0) === forwardFirst;
      for (let k = 0; k < n - 1; k++) {
        const i = forward ? k : n - 2 - k;
        // y down: a higher surface is a larger h - bed
        const diff = (h[i] - b[i]) - (h[i + 1] - b[i + 1]);
        const fall = b[i + 1] - b[i];
        const ahead = limit + Math.min(Math.max(fall, 0), steepest);
        const behind = limit + Math.min(Math.max(-fall, 0), steepest);
        if (diff > ahead + 0.01) {
          const t = Math.min((diff - ahead) * 0.5, h[i]);
          h[i] -= t; h[i + 1] += t; if (t > 0) shifted = true;
        } else if (diff < -behind - 0.01) {
          const t = Math.min((-diff - behind) * 0.5, h[i + 1]);
          h[i + 1] -= t; h[i] += t; if (t > 0) shifted = true;
        }
      }
      if (this.open) {
        if (h[0] > limit + 0.01) { const t = (h[0] - limit) * 0.5; h[0] -= t; this.spillL += t * COLUMN; shifted = true; }
        if (h[n - 1] > limit + 0.01) { const t = (h[n - 1] - limit) * 0.5; h[n - 1] -= t; this.spillR += t * COLUMN; shifted = true; }
      }
      if (!shifted) break;
    }
    for (let i = 1; i < Math.max(1, n - 2); i++) {
      const s0 = h[i - 1] - b[i - 1], s1 = h[i] - b[i], s2 = h[i + 1] - b[i + 1], s3 = h[i + 2] - b[i + 2];
      const kink = (s1 - s2) - 0.5 * ((s0 - s1) + (s2 - s3));
      if (Math.abs(kink) <= 0.02) continue;
      const t = kink > 0 ? Math.min(kink * rounding, h[i]) : Math.max(kink * rounding, -h[i + 1]);
      h[i] -= t; h[i + 1] += t;
    }
  }

  // snow down to the floor melts slowly, anything above settles back over THAW_TIME
  melt(dt) {
    const h = this.h;
    for (let i = 0; i < h.length; i++) {
      if (h[i] <= 0) continue;
      h[i] -= Math.min(h[i], (THAW_RATE + Math.max(0, h[i] - this.thaw) / THAW_TIME) * dt);
    }
  }

  edge(left) {
    const end = left ? 0 : this.n - 1;
    return [left ? this.x - 0.75 : this.x + this.n * COLUMN + 0.75, this.surface(end)];
  }
}

// The bed of a text element, from its glyphs: per COLUMN-wide column, the top of the ink, or -1 where there is none.
const ink = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
const fontOf = el => {
  const cs = getComputedStyle(el);
  return `${cs.fontStyle} ${cs.fontWeight} ${parseFloat(cs.fontSize) * (el.currentCSSZoom || 1)}px ${cs.fontFamily}`;
};
const keyOf = el => {
  const r = el.getBoundingClientRect();
  return `${el.textContent}|${Math.ceil(r.width)}x${Math.ceil(r.height)}|${fontOf(el)}`;
};
function glyphBed(el) {
  const r = el.getBoundingClientRect();
  const w = Math.ceil(r.width), hgt = Math.ceil(r.height);
  if (w < 2 || hgt < 2) return null;
  ink.canvas.width = w; ink.canvas.height = hgt;
  ink.font = fontOf(el);
  ink.textBaseline = 'alphabetic';
  const ascent = ink.measureText('Hg').fontBoundingBoxAscent;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node; (node = walker.nextNode());) {
    const text = node.data;
    for (let k = 0; k < text.length; k++) {
      if (text[k] === ' ' || text[k] === '\n') continue;
      range.setStart(node, k); range.setEnd(node, k + 1);
      const cr = range.getBoundingClientRect();
      if (!cr.width) continue;
      ink.fillText(text[k], cr.left - r.left, cr.top - r.top + ascent);
    }
  }
  return { bed: inkBed(w, hgt), key: keyOf(el) };
}

// the top of the ink in the scratch canvas, per COLUMN-wide column, or -1 where there is none
function inkBed(w, hgt) {
  const data = ink.getImageData(0, 0, w, hgt).data;
  const cols = Math.floor(w / COLUMN);
  const bed = new Float32Array(cols).fill(-1);
  for (let c = 0; c < cols; c++) {
    let top = -1;
    for (let y = 0; y < hgt && top < 0; y++)
      for (let x = Math.floor(c * COLUMN); x < Math.ceil((c + 1) * COLUMN); x++) if (data[(y * w + x) * 4 + 3] > 110) { top = y; break; }
    bed[c] = top;
  }
  return bed;
}

// an icon's bed from its svg (the url its css mask resolved to); a flat box until the svg has loaded
const iconImages = new Map();
function iconBed(el) {
  const r = el.getBoundingClientRect();
  const w = Math.ceil(r.width), hgt = Math.ceil(r.height);
  if (w < 2 || hgt < 2) return null;
  const cs = getComputedStyle(el);
  const url = (cs.maskImage || cs.webkitMaskImage || '').match(/url\("?([^")]+)"?\)/)?.[1];
  let img = url && iconImages.get(url);
  if (url && !img) { img = new Image(); img.src = url; iconImages.set(url, img); }
  if (!img?.complete || !img.naturalWidth) return { bed: new Float32Array(Math.floor(w / COLUMN)), key: `icon|loading|${w}` };
  ink.canvas.width = w; ink.canvas.height = hgt;
  ink.drawImage(img, 0, 0, w, hgt);
  return { bed: inkBed(w, hgt), key: `icon|${url}|${w}x${hgt}` };
}

function initSnow() {
  const canvas = document.createElement('canvas');
  canvas.className = 'snow';
  canvas.setAttribute('aria-hidden', 'true');
  // right over the sky and under the page (see .snow in style.css)
  (document.querySelector('.meteor-sky') ?? document.getElementById('page-overlay') ?? document.getElementById('bg')).after(canvas);
  const ctx = canvas.getContext('2d');
  let img, pix;   // the frame, drawn pixel by pixel and put on the canvas in one go

  let W = 0, H = 0, clock = 0, last = 0, sinceCollect = 1e9;
  const flakes = [], grains = [];
  let ground = null;
  // element -> { key, layers: [{ layer, dx }] }: layer positions relative to the element's box
  const surfaces = new Map();
  // every live layer: the ledges first, the ground last
  let layers = [], buckets = [];

  const breeze = () => 10 * Math.sin(clock * 0.07) + 6 * Math.sin(clock * 0.19 + 1.7) + 3 * Math.sin(clock * 0.43 + 4.1);

  const makeFlake = (f, y) => {
    const near = Math.random() < 0.02;
    const depth = near ? 1 : Math.pow(Math.random(), 1.6);
    f.x = rnd(-30, W + 30); f.y = y;
    f.fall = (near ? rnd(75, 100) : 16 + depth * 50 + rnd(0, 10)) * FALL;
    f.vx = breeze() * (0.35 + 0.65 * depth); f.vy = f.fall;
    f.size = (near ? rnd(8, 13) : 1.4 + depth * 4.4 + rnd(0, 1)) * FLAKE;
    f.depth = depth;
    f.alpha = near ? 0.28 : 0.4 + depth * 0.5;
    f.phase = rnd(0, PHASE_WRAP);
    f.swayRate = rnd(0.5, 1.4);
    f.sway = near ? rnd(10, 20) : rnd(4, 9) + depth * 10;
    f.settles = !near;
    return f;
  };

  // snow off a layer's end, or past it, falling as a few grains
  const release = (area, x, y, vx, vy) => {
    if (area <= 0.02) return;
    const room = MAX_GRAINS - grains.length;
    if (room <= 0) return;
    const count = Math.min(room, Math.max(1, Math.min(6, area / 3 | 0)));
    const share = area / count;
    for (let k = 0; k < count; k++) {
      grains.push({
        x: x + rnd(-0.25, 0.25), y: y - rnd(0, 1),
        vx: vx + rnd(-12, 12), vy: vy + rnd(-8, 10),
        area: share, size: Math.min(5, Math.max(1.1, Math.sqrt(share) * 1.05)),
      });
    }
  };
  const dropPast = (layer, area, x, vx) => {
    if (!layer.open || area <= 0.05) return;
    const [ex, ey] = layer.edge(x < layer.x + layer.n * COLUMN / 2);
    release(area, ex, ey, vx, 10);
  };

  // the layer and column a falling thing coming down from y0 to y1 at x lands in
  const landing = (x, y0, y1) => {
    let hit = null, hi = Infinity, col = -1;
    const near = buckets[Math.floor(x / BUCKET)];
    if (near) for (const L of near) {
      const i = L.index(x);
      if (i < 0) continue;
      const s = L.surface(i);
      if (y0 <= L.floor(i) && y1 >= s && s < hi) { hit = L; hi = s; col = i; }
    }
    if (hit) return [hit, col];
    const i = Math.min(ground.n - 1, Math.max(0, Math.floor(x / COLUMN)));
    return y1 >= ground.surface(i) ? [ground, i] : null;
  };

  const resize = () => {
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.ceil(W / PX); canvas.height = Math.ceil(H / PX);
    img = ctx.createImageData(canvas.width, canvas.height);
    pix = new Uint32Array(img.data.buffer);
    const old = ground;
    ground = new Layer(0, H, new Float32Array(Math.ceil(W / COLUMN) + 1), GROUND_DEPTH, GROUND_THAW, false);
    if (old) ground.h.set(old.h.subarray(0, ground.n));
    const target = Math.round(PER_MEGAPOINT * W * H / 1e6);
    while (flakes.length < target) flakes.push(makeFlake({}, rnd(-20, H)));
    flakes.length = target;
  };

  // rebuilds an element's layers when its text, size or font changed; the snow on the old ones falls off
  const rebuild = el => {
    let geo;
    const isArt = el.matches(BOXES.join(',')), isBar = el.matches(BARS.join(',')), isIcon = el.matches(ICONS.join(','));
    const isBox = isArt || isBar;
    const prev = surfaces.get(el);
    if (prev && !isBox && !isIcon && prev.key === keyOf(el)) return prev;
    if (isIcon) {
      geo = iconBed(el);
      if (!geo) return null;
    } else if (isBox) {
      const r = el.getBoundingClientRect();
      if (r.width < 4) return null;
      geo = { bed: new Float32Array(Math.floor(r.width / COLUMN)), key: `box|${Math.round(r.width)}` };
    } else {
      geo = glyphBed(el);
      if (!geo) return null;
    }
    if (prev && prev.key === geo.key) return prev;
    if (prev) for (const { layer } of prev.layers)
      for (let i = 0; i < layer.n; i++) if (layer.h[i] > 0.05) release(layer.h[i] * COLUMN, layer.x + i * COLUMN, layer.surface(i), 0, 0);
    // runs of columns with ink make one layer each
    const out = [];
    const bed = geo.bed;
    for (let i = 0; i < bed.length;) {
      if (bed[i] < 0) { i++; continue; }
      // a run ends at a gap, or where the ink drops by more than a letter's height: a column between two letters
      // of a line can see the next line's ink, and a ledge across it would fill that gap down to the next line
      let j = i + 1;
      while (j < bed.length && bed[j] >= 0 && Math.abs(bed[j] - bed[j - 1]) < LEDGE_JUMP) j++;
      if (j - i >= 2) {
        // letters are closed ledges: snow piling past their capacity melts away instead of dripping through the gaps
        const layer = new Layer(0, 0, bed.slice(i, j), isArt ? ART_DEPTH : isBar || isIcon ? ICON_DEPTH : TEXT_DEPTH,
          isArt ? ART_THAW : isBar || isIcon ? ICON_THAW : TEXT_THAW, isArt);
        out.push({ layer, dx: i * COLUMN });
      }
      i = j;
    }
    const s = { key: geo.key, layers: out };
    surfaces.set(el, s);
    return s;
  };

  const collect = () => {
    const seen = new Set();
    for (const el of document.querySelectorAll([...TEXT, ...BOXES, ...BARS, ...ICONS].join(','))) {
      if (!el.getClientRects().length) continue;
      if (rebuild(el)) seen.add(el);
    }
    for (const el of surfaces.keys()) if (!seen.has(el)) surfaces.delete(el);
  };

  // layers follow their element as it moves (scrolling, the card's slide-in)
  const place = () => {
    layers = [];
    for (const [el, s] of surfaces) {
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      for (const { layer, dx } of s.layers) { layer.x = r.left + dx; layer.y = r.top; layers.push(layer); }
    }
    layers.push(ground);
    // which ledges each BUCKET-wide strip of the screen holds, so a flake only checks those under it
    buckets = Array.from({ length: Math.ceil(W / BUCKET) + 1 }, () => []);
    for (const L of layers) {
      if (L === ground) continue;
      const b0 = Math.max(0, Math.floor(L.x / BUCKET)), b1 = Math.min(buckets.length - 1, Math.floor((L.x + L.n * COLUMN) / BUCKET));
      for (let b = b0; b <= b1; b++) buckets[b].push(L);
    }
  };

  const advanceFlakes = dt => {
    const wind = breeze();
    const follow = Math.min(1, dt * 1.2), settle = Math.min(1, dt * 1.6);
    for (const f of flakes) {
      f.vx += (wind * (0.35 + 0.65 * f.depth) - f.vx) * follow;
      f.vy += (f.fall - f.vy) * settle;
      stir(f, dt);
      f.phase += f.swayRate * dt;
      if (f.phase > PHASE_WRAP) f.phase -= PHASE_WRAP;
      const y0 = f.y;
      f.x += (f.vx + (Math.cos(f.phase) + 0.3 * Math.cos(f.phase * 2.3)) * f.sway) * dt;
      f.y += f.vy * (1 + 0.12 * Math.sin(f.phase * 1.3)) * dt;
      if (f.x < -30) f.x += W + 60; else if (f.x > W + 30) f.x -= W + 60;
      if (f.settles) {
        const hit = landing(f.x, y0, f.y);
        if (hit) {
          const [L, i] = hit;
          dropPast(L, L.deposit(f.size * f.size * DEPOSITION * L.fill(i), f.x), f.x, f.vx * 0.5);
          makeFlake(f, -rnd(4, 40));
          continue;
        }
      }
      if (f.y > H + f.size * 2) makeFlake(f, -rnd(4, 40));
    }
  };

  const advanceGrains = dt => {
    const damping = Math.exp(-GRAIN_DRAG * dt);
    for (let k = grains.length - 1; k >= 0; k--) {
      const g = grains[k];
      const y0 = g.y;
      g.vy += GRAVITY * dt;
      g.vx *= damping; g.vy *= damping;
      g.x += g.vx * dt; g.y += g.vy * dt;
      if (g.x < -10 || g.x > W + 10 || g.y > H + 10) { grains.splice(k, 1); continue; }
      const hit = g.vy > 0 ? landing(g.x, y0, g.y) : null;
      if (hit) {
        dropPast(hit[0], hit[0].deposit(g.area, g.x), g.x, g.vx * 0.5);
        grains.splice(k, 1);
      }
    }
  };

  const settleLayers = dt => {
    for (const L of layers) {
      L.melt(dt * MELT_PACE);
      L.relax(REPOSE, ROUNDING);
      if (L.spillL > 1.5) { const [x, y] = L.edge(true); release(L.spillL, x, y, -6, 15); L.spillL = 0; }
      if (L.spillR > 1.5) { const [x, y] = L.edge(false); release(L.spillR, x, y, 6, 15); L.spillR = 0; }
    }
  };

  // colours as 32-bit pixels (ImageData is RGBA in memory, so little-endian ABGR)
  const rgba = (r, g, b, a) => ((Math.round(a * 255) << 24) | (b << 16) | (g << 8) | r) >>> 0;
  const PILE = rgba(0xcd, 0xd6, 0xf4, 1), RIM = rgba(0xef, 0xf1, 0xf5, 1);
  const FLAKE_PIX = [0.45, 0.7, 0.95].map(a => rgba(0xef, 0xf1, 0xf5, a));
  const dot = (x, y, c) => {
    if (x >= 0 && y >= 0 && x < img.width && y < img.height) pix[y * img.width + x] = c;
  };

  // a pile: one pixel column per snow column, Catppuccin Text with a Latte Base rim on top
  const drawLayer = L => {
    const n = L.n, h = L.h, w = img.width, hgt = img.height;
    for (let i = 0; i < n; i++) {
      if (h[i] < PX * 0.5) continue;
      // a column can be wider than a snow pixel (phones: PX 1.125 css px, COLUMN 1.5): fill every pixel it covers
      const x0 = Math.max(0, Math.floor((L.x + i * COLUMN) / PX)), x1 = Math.min(w, Math.max(x0 + 1, Math.floor((L.x + (i + 1) * COLUMN) / PX)));
      const bottom = Math.min(hgt, Math.round(L.floor(i) / PX)), top = Math.round((L.floor(i) - h[i]) / PX);
      if (bottom <= top) continue;
      for (let cx = x0; cx < x1; cx++) {
        for (let y = Math.max(0, top + 1); y < bottom; y++) pix[y * w + cx] = PILE;
        if (top >= 0 && top < hgt) pix[top * w + cx] = RIM;
      }
    }
  };

  // flakes in three brightness steps; small ones are one pixel, big ones 2x2, near ones a little plus
  const draw = () => {
    pix.fill(0);
    for (const L of layers) drawLayer(L);
    for (const f of flakes) {
      const x = Math.floor(f.x / PX), y = Math.floor(f.y / PX);
      if (!f.settles) {
        const c = FLAKE_PIX[0];
        dot(x - 1, y, c); dot(x, y, c); dot(x + 1, y, c); dot(x, y - 1, c); dot(x, y + 1, c);
        continue;
      }
      const c = FLAKE_PIX[f.depth < 0.25 ? 0 : f.depth < 0.6 ? 1 : 2];
      dot(x, y, c);
      if (f.size > 4) { dot(x + 1, y, c); dot(x, y + 1, c); dot(x + 1, y + 1, c); }
    }
    for (const g of grains) dot(Math.floor(g.x / PX), Math.floor(g.y / PX), RIM);
    ctx.putImageData(img, 0, 0);
  };

  // the cursor (Snowhush's plough): it cuts through the drifts it passes, shoving the snow to its sides and, when
  // fast, throwing some into the air; the air it drags along stirs the falling flakes
  let pointer = null, cursor = null, cvx = 0, cvy = 0;
  document.addEventListener('pointermove', e => { pointer = [e.clientX, e.clientY]; });
  document.documentElement.addEventListener('pointerleave', () => { pointer = null; });
  window.addEventListener('blur', () => { pointer = null; });
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const swept = (vx, vy) => {
    const k = rnd(0.5, 0.9), sp = Math.hypot(vx, vy) * k, cap = sp > 450 ? 450 / sp : 1;
    return [vx * k * cap + rnd(-20, 20), vy * k * cap - rnd(10, 35) - sp * cap * rnd(0.03, 0.1)];
  };

  const carve = (L, cx, cy, vx, vy, travel) => {
    const lo = Math.max(0, Math.floor((cx - CURSOR_R - L.x) / COLUMN));
    const hi = Math.min(L.n - 1, Math.floor((cx + CURSOR_R - L.x) / COLUMN));
    if (lo > hi) return;
    const speed = Math.hypot(vx, vy), spray = smooth(60, 420, speed);
    let left = 0, right = 0;
    for (let i = lo; i <= hi; i++) {
      const x = L.x + (i + 0.5) * COLUMN, dx = x - cx, reach = CURSOR_R * CURSOR_R - dx * dx;
      if (reach <= 0) continue;
      const half = Math.sqrt(reach), fl = L.floor(i);
      // heights up from this column's bed where the circle starts and ends
      const bottom = Math.max(0, fl - (cy + half)), top = fl - (cy - half);
      const h = L.h[i];
      if (top <= bottom || h <= bottom + 0.01) continue;
      const buried = h > top;
      // a buried cursor only moves the snow it sweeps through
      const removed = buried ? (top - bottom) * Math.min(1, travel / (2 * CURSOR_R)) : h - bottom;
      if (removed <= 0.001) continue;
      L.h[i] = h - removed;
      const area = removed * COLUMN;
      let thrown = 0;
      if (spray > 0 && area * spray > 0.6) {
        thrown = area * spray;
        const [gx, gy] = swept(vx, vy);
        release(thrown, x, fl - (buried ? h - removed : h), gx, gy);
      }
      if ((Math.abs(vx) > 40 ? vx : dx) < 0) left += area - thrown; else right += area - thrown;
    }
    for (const [area, x] of [[left, cx - CURSOR_R - COLUMN * 3], [right, cx + CURSOR_R + COLUMN * 3]])
      if (area > 0) dropPast(L, L.deposit(area, x), x, vx * 0.5);
  };

  const trackCursor = dt => {
    if (!pointer) { cursor = null; return; }
    const cx = pointer[0] + CURSOR_DX, cy = pointer[1] + CURSOR_DY;
    const prev = cursor;
    cursor = [cx, cy];
    if (!prev || dt <= 0) return;
    const ddx = cx - prev[0], ddy = cy - prev[1];
    let vx = ddx / Math.max(dt, 1 / 240), vy = ddy / Math.max(dt, 1 / 240);
    const sp = Math.hypot(vx, vy);
    if (sp > 3000) { vx *= 3000 / sp; vy *= 3000 / sp; }
    cvx += (vx - cvx) * 0.5; cvy += (vy - cvy) * 0.5;
    const dist = Math.hypot(ddx, ddy);
    if (!dist || dist > 400) return;
    const x0 = Math.min(cx, prev[0]) - CURSOR_R, x1 = Math.max(cx, prev[0]) + CURSOR_R;
    const touched = layers.filter(L => x1 >= L.x && x0 <= L.x + L.n * COLUMN);
    const steps = Math.floor(dist / (CURSOR_R * 0.5)) + 1;
    for (let s = 1; s <= steps; s++)
      for (const L of touched) carve(L, prev[0] + ddx * s / steps, prev[1] + ddy * s / steps, vx, vy, dist / steps);
  };

  // falling flakes near a moving cursor are caught up in the air it drags along
  const stir = (f, dt) => {
    if (!cursor) return;
    let sp = Math.hypot(cvx, cvy);
    if (sp <= 20) return;
    const d = Math.hypot(f.x - cursor[0], f.y - cursor[1]);
    if (d >= 80) return;
    const k = sp > 500 ? 500 / sp : 1, fall = 1 - d / 80, t = Math.min(1, fall * fall * 4 * dt);
    f.vx += (cvx * k - f.vx) * t; f.vy += (cvy * k - f.vy) * t;
  };

  const frame = now => {
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
    last = now;
    clock += dt;
    sinceCollect += dt;
    if (sinceCollect > 1) { collect(); sinceCollect = 0; }
    place();
    trackCursor(dt);
    advanceFlakes(dt);
    advanceGrains(dt);
    settleLayers(dt);
    draw();
    requestAnimationFrame(frame);
  };

  window.addEventListener('resize', () => { resize(); sinceCollect = 1e9; });
  // the glyph outlines need the real fonts
  document.fonts?.ready.then(() => { sinceCollect = 1e9; });
  resize();
  requestAnimationFrame(frame);
}

if (WINTER) initSnow();
