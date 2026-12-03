/*!
 * Moreno Walker: a small, harmless visitor for The Unnatural Arts.
 * Directed by Ian Moreno. Drawn in code by Claude, an AI.
 *
 * Use: <script src="moreno-walker.js" defer></script>  (just before </body>)
 * Options on the script tag (all optional):
 *   data-scale="1"           size multiplier
 *   data-delay="4"           seconds before it walks in
 *   data-platforms="h1,h2"   extra CSS selectors it may stand on
 *   data-theme="dark|light"  colours; guessed from the page if left out
 *   data-hat="auto|on|off"   winter hat (auto = December only)
 *   data-newest=".card"      selector for the page's newest item; he greets it (see below)
 *   data-filters=".chip"     selector for the page's filter buttons; he walks over to the results
 * Sign: if the page has an element with a non-empty data-moreno-sign attribute, he sometimes holds that
 * text up on a little sign. Footer: the first time the footer scrolls into view he hops on and waves.
 * Greeting: the first time the newest item (first visible match of data-newest, default .card) is on
 * screen, if this visitor has not seen it yet (remembered in localStorage), he walks to its heading and
 * traces its links with drones. MorenoWalker.act('greet') does it on demand.
 * Any element with data-moreno-ignore (and everything inside it) is left alone.
 * Visitors send it home with a click on it, or the Escape key; it stays away for the
 * rest of that browser session. window.MorenoWalker.summon() brings it back, and
 * MorenoWalker.act('scan' | 'grab' | 'peek' | 'nap' | 'hop') asks for one trick now.
 * It changes nothing permanently: a borrowed word is put back, a tilted element is
 * restored, and a reload clears everything.
 */
(() => {
'use strict';
if (window.MorenoWalker || typeof document === 'undefined') return;
const SCRIPT = document.currentScript;
const opt = (k, d) => (SCRIPT && SCRIPT.dataset[k] != null ? SCRIPT.dataset[k] : d);
const KEY = 'moreno-walker-gone';
const TAU = Math.PI * 2, rnd = Math.random;
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = t => t * t * (3 - 2 * t), pick = a => a[(rnd() * a.length) | 0];
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PLATFORMS = 'h1,h2,h3,h4,p,img,figure,picture,button,blockquote,li,footer,nav,[role=img]' + (opt('platforms') ? ',' + opt('platforms') : '');
const TEXTY = /^(H1|H2|H3|H4|P|LI|BLOCKQUOTE)$/;
const Z = 2147483000;
/* Seasonal hat: on in December by default. data-hat="on" or "off" overrides. */
const HAT = opt('hat', 'auto') === 'on' || (opt('hat', 'auto') === 'auto' && new Date().getMonth() === 11);

let ON = false, cv, ctx, hit, pill, mk, M, W = 0, H = 0, DPR = 1, S = 1, u = 1, CW = 4, CH = 6, PAD = 3;
let BODY, ACC, GLOW, ACC0;

/* ---------------- colours: sage body, antique gold accent ---------------- */
function pickColours() {
  let theme = opt('theme');
  if (!theme) {
    const bgOf = el => { const c = getComputedStyle(el).backgroundColor.match(/[\d.]+/g); return c && (c[3] === undefined || +c[3] > 0.1) ? c.map(Number) : null; };
    const c = bgOf(document.body) || bgOf(document.documentElement) || [255, 255, 255];
    theme = (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) > 128 ? 'light' : 'dark';
  }
  if (theme === 'light') { BODY = [78, 92, 76]; ACC = [150, 110, 30]; GLOW = 0; }
  else { BODY = [182, 192, 166]; ACC = [222, 196, 128]; GLOW = 1; }
  ACC0 = ACC.slice();
}
/* His gold accent takes on the colour of the card he stands on (any element with data-act and a --act colour). */
let colourCtx = null;
function parseColour(str) {
  if (!str || !(str = str.trim())) return null;
  colourCtx = colourCtx || document.createElement('canvas').getContext('2d');
  colourCtx.fillStyle = '#000'; colourCtx.fillStyle = str;
  const v = colourCtx.fillStyle, m = v.match(/^#([0-9a-f]{6})$/i);
  if (m) return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16));
  const n = v.match(/[\d.]+/g); return n && n.length >= 3 ? n.slice(0, 3).map(Number) : null;
}
function accentFor(el) {
  const card = el && el.closest ? el.closest('[data-act]') : null;
  C.act = card ? card.dataset.act || '' : '';
  let c = card ? parseColour(getComputedStyle(card).getPropertyValue('--act')) : null;
  if (!c) c = ACC0;
  if (ACC && c[0] === ACC[0] && c[1] === ACC[1] && c[2] === ACC[2]) return;
  ACC = c; if (atlas) buildAtlas();
  if (pill) pill.style.borderColor = `rgb(${ACC})`;
}

/* ---------------- glyph atlas: every glyph measured as a 2x3 grid of ink ---------------- */
const CHARS = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
const MATCH = " .'`,-:;_~\"^!|/\\()<>+=*icoxvsrtlzunea7jJLTYV%IOX#08&@MWBN";
const CI = {}; [...CHARS].forEach((c, i) => CI[c] = i);
const MI = [...MATCH].map(c => CI[c]);
let atlas = null, DESC = [], cache = new Int16Array(15625);
const FONT = 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';

function buildAtlas() {
  const s = 4, w = CW * s, h = CH * s, t = document.createElement('canvas'); t.width = w; t.height = h;
  const g = t.getContext('2d', { willReadFrequently: true });
  g.font = `600 ${CH * s * 1.05}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  DESC = []; let max = 0;
  for (const ch of CHARS) {
    g.clearRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillText(ch, w / 2, h / 2 + s);
    const d = g.getImageData(0, 0, w, h).data, v = [0, 0, 0, 0, 0, 0];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) v[Math.min(2, (y * 3 / h) | 0) * 2 + ((x * 2 / w) | 0)] += d[(y * w + x) * 4 + 3];
    for (let k = 0; k < 6; k++) { v[k] /= 255 * (w / 2) * (h / 3); max = Math.max(max, v[k]); }
    DESC.push(v);
  }
  for (const v of DESC) for (let k = 0; k < 6; k++) v[k] /= max;
  cache.fill(-1);
  const cw = Math.round((CW + PAD * 2) * DPR), chh = Math.round((CH + PAD * 2) * DPR);
  atlas = document.createElement('canvas'); atlas.width = CHARS.length * cw; atlas.height = chh * 2;
  const a = atlas.getContext('2d');
  a.font = `600 ${CH * DPR * 1.05}px ${FONT}`; a.textAlign = 'center'; a.textBaseline = 'middle';
  [BODY, ACC].forEach((c, row) => {
    a.fillStyle = `rgb(${c})`;
    if (GLOW) { a.shadowColor = `rgba(${c},0.9)`; a.shadowBlur = 3 * DPR; }
    [...CHARS].forEach((ch, i) => a.fillText(ch, i * cw + cw / 2, row * chh + chh / 2 + DPR));
  });
}
function matchGlyph(v) {
  let key = 0;
  for (let k = 5; k >= 0; k--) key = key * 5 + Math.round(v[k] * 4);
  if (cache[key] >= 0) return cache[key];
  let best = 0, bd = 1e9;
  for (const i of MI) {
    const d = DESC[i]; let e = 0;
    for (let k = 0; k < 6; k++) { const q = Math.round(v[k] * 4) / 4 - d[k]; e += q * q; }
    if (e < bd) { bd = e; best = i; }
  }
  return cache[key] = best;
}
function put(ch, x, y, alpha, acc) {      // one glyph at a viewport position (its cell's top-left)
  const g = CI[ch]; if (g === undefined) return;
  const cw = Math.round((CW + PAD * 2) * DPR), chh = Math.round((CH + PAD * 2) * DPR);
  ctx.globalAlpha = alpha;
  ctx.drawImage(atlas, g * cw, acc ? chh : 0, cw, chh, Math.round((x - PAD) * DPR), Math.round((y - PAD) * DPR), cw, chh);
}

/* ---------------- the head (red channel = body, green = accent) ---------------- */
function drawHead(M, cx, cy, s, rot, blink, look, glow, eyeGlow = 0, seamGlow = 0) {
  M.save(); M.translate(cx, cy); M.rotate(rot); M.scale(s, s);
  const sil = v => `rgb(${v | 0},0,0)`;
  M.beginPath();
  M.moveTo(0, -52);
  M.bezierCurveTo(31, -52, 39, -26, 36, -6);
  M.bezierCurveTo(33, 14, 20, 32, 8, 41);
  M.quadraticCurveTo(0, 45, -8, 41);
  M.bezierCurveTo(-20, 32, -33, 14, -36, -6);
  M.bezierCurveTo(-39, -26, -31, -52, 0, -52);
  const g = M.createRadialGradient(-11, -30, 4, -4, -8, 70);
  g.addColorStop(0, sil(250)); g.addColorStop(0.22, sil(170)); g.addColorStop(0.6, sil(105)); g.addColorStop(1, sil(45));
  M.fillStyle = g; M.fill();
  // seams: the plate line over the crown and down the cheek
  M.lineCap = 'round'; M.strokeStyle = sil(40); M.lineWidth = 1.6;
  M.beginPath(); M.moveTo(-6, -50); M.bezierCurveTo(-30, -44, -38, -22, -30, -2); M.bezierCurveTo(-26, 10, -22, 20, -14, 32); M.stroke();
  M.beginPath(); M.moveTo(24, -36); M.bezierCurveTo(32, -22, 30, -6, 26, 6); M.stroke();
  M.strokeStyle = seamGlow > 0.05 ? `rgb(0,${(255 * seamGlow) | 0},0)` : sil(230); M.lineWidth = 0.8 + seamGlow;
  M.beginPath(); M.moveTo(-4, -48.5); M.bezierCurveTo(-27, -43, -35, -22, -28, -3); M.bezierCurveTo(-25, 10, -21, 20, -13, 31); M.stroke();
  if (seamGlow > 0.05) { M.beginPath(); M.moveTo(25, -35); M.bezierCurveTo(31, -22, 29, -6, 25, 5); M.stroke(); }
  // temple port
  M.fillStyle = sil(28); M.beginPath(); M.arc(-31, -9, 6.5, 0, TAU); M.fill();
  M.strokeStyle = sil(235); M.lineWidth = 1.6; M.beginPath(); M.arc(-31, -9, 6.5, 0, TAU); M.stroke();
  M.fillStyle = `rgb(0,${(90 + 165 * glow) | 0},0)`; M.beginPath(); M.arc(-31, -9, 2.6, 0, TAU); M.fill();
  // eyes: dark sockets, black almonds tilted up at the outer corners, one point of light
  for (const sd of [-1, 1]) {
    M.fillStyle = sil(78); M.beginPath(); M.ellipse(sd * 15.5, 1, 17, 10.5, -sd * 0.42, 0, TAU); M.fill();
    M.fillStyle = '#000'; M.beginPath(); M.ellipse(sd * 15.5, 1.5, 15, Math.max(0.6, 8.6 * blink), -sd * 0.42, 0, TAU); M.fill();
    if (eyeGlow > 0.02) { M.fillStyle = `rgb(0,${(240 * eyeGlow) | 0},0)`; M.beginPath(); M.ellipse(sd * 15.5, 1.5, 9 * eyeGlow + 2, Math.max(0.4, 4 * blink * eyeGlow), -sd * 0.42, 0, TAU); M.fill(); }
    if (blink > 0.5) { M.fillStyle = sil(255); M.beginPath(); M.arc(sd * 15 + look * 4 - 3, -1, 1.5, 0, TAU); M.fill(); }
  }
  // nose ridge, nostrils, mouth
  M.strokeStyle = sil(150); M.lineWidth = 1; M.beginPath(); M.moveTo(0, 6); M.lineTo(0, 20); M.stroke();
  M.fillStyle = sil(60); M.beginPath(); M.arc(-2.4, 22, 1, 0, TAU); M.arc(2.4, 22, 1, 0, TAU); M.fill();
  M.strokeStyle = sil(70); M.lineWidth = 1.2; M.beginPath(); M.moveTo(-6, 31); M.quadraticCurveTo(0, 32.5, 6, 31); M.stroke();
  if (HAT) {      // a floppy winter hat: body in the sage channel, brim and pom in the accent channel
    M.fillStyle = sil(215); M.beginPath(); M.moveTo(-29, -42); M.bezierCurveTo(-30, -68, -6, -88, 28, -86);
    M.bezierCurveTo(22, -74, 26, -56, 30, -42); M.closePath(); M.fill();
    M.strokeStyle = sil(60); M.lineWidth = 1; M.beginPath(); M.moveTo(-18, -56); M.quadraticCurveTo(0, -62, 20, -58); M.stroke();
    M.fillStyle = 'rgb(0,235,0)'; M.beginPath(); M.ellipse(0, -42, 34, 6.5, -0.04, 0, TAU); M.fill();
    M.beginPath(); M.arc(28, -87, 7.5, 0, TAU); M.fill();
  }
  M.restore();
}

/* ---------------- the creature ---------------- */
const C = { act: '', groove: 0, x: 0, y: 0, dir: 1, speed: 0, target: 0, crouch: 0, blink: 1, blinkT: 2, look: 0, eye: 0, seam: 0, port: 0.4, sink: 0,
  mode: 'walk', modeT: 0, plat: null, hop: null, legs: [], carry: null, drones: [], zs: [], marks: [], next: 4, clip: null, leaving: false };
const FLOOR = { el: null, top: 0, left: 0, right: 0 };

function setupLegs() {
  C.legs = [-1.25, -0.75, -0.25, 0.25, 0.75, 1.25].map((o, i) => ({ o, far: [0, 1, 1, 0, 0, 1][i], grp: i % 2, fx: C.x + o * 52 * u, fy: C.plat.top, sx: 0, sy: 0, tx: 0, ty: 0, st: -1, pts: [0, 0, 0, 0, 0, 0] }));
}

/* Platforms are real elements: the walker stands on their top edge and moves with them. */
let platCache = [], platAt = -1;
function platforms(now) {
  if (now - platAt < 800) return platCache;
  platAt = now; platCache = [];
  for (const el of document.querySelectorAll(PLATFORMS)) {
    if (el.closest('[data-moreno-ignore]') || el === hit || el === pill) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 70 || r.height < 12 || r.top < 70 * u || r.top > H - 24 || r.right < 20 || r.left > W - 20) continue;
    platCache.push(el);
    if (platCache.length > 80) break;
  }
  return platCache;
}
function refreshPlat() {
  const p = C.plat;
  if (!p.el) { p.top = H - 2; p.left = -400 * u; p.right = W + 400 * u; return true; }
  if (!p.el.isConnected) return false;
  const r = p.el.getBoundingClientRect(), dx = r.left - p.left, dy = r.top - p.top;
  p.left = r.left; p.right = r.right; p.top = r.top;
  if (dx || dy) shift(dx, dy);
  return r.top > 40 * u && r.top < H - 10 && r.width > 0;
}
function shift(dx, dy) {
  C.x += dx; C.y += dy; C.target += dx;
  for (const l of C.legs) { l.fx += dx; l.fy += dy; l.sx += dx; l.sy += dy; l.tx += dx; l.ty += dy; }
}
const onPlat = x => clamp(x, C.plat.left + 2, C.plat.right - 2);
function platOf(el) { const r = el.getBoundingClientRect(); return { el, top: r.top, left: r.left, right: r.right }; }

/* ---------------- moving ---------------- */
/* A leg steps when its foot falls too far behind its home spot, and only while the other tripod is planted. */
function stepLegs(dt) {
  const gy = C.plat.top;
  for (const l of C.legs) {
    if (C.mode === 'wave' && l === C.legs[3]) continue;     // that leg is busy waving
    const home = onPlat(C.x + l.o * (52 + 8 * C.crouch) * u + C.dir * Math.min(1, C.speed / (18 * u)) * 14 * u);
    if (l.st < 0) {
      if ((Math.abs(l.fx - home) > 15 * u || Math.abs(l.fy - gy) > 2) && !C.legs.some(o => o.st >= 0 && o.grp !== l.grp)) {
        l.sx = l.fx; l.sy = l.fy; l.tx = onPlat(home + Math.sign(home - l.fx) * 7 * u); l.ty = gy; l.st = 0;
      }
    } else {
      l.st += dt / 0.24;
      const t = Math.min(1, l.st), e = smooth(t);
      l.fx = lerp(l.sx, l.tx, e); l.fy = lerp(l.sy, l.ty, e) - Math.sin(Math.PI * t) * 13 * u;
      if (t >= 1) { l.st = -1; l.fy = l.ty; }
    }
  }
}
function solveKnee(hx, hy, fx, fy, a, b) {
  const dx = fx - hx, dy = fy - hy, d = Math.max(1, Math.min(Math.hypot(dx, dy), a + b - 0.01));
  const ang = Math.atan2(dy, dx), k = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  const t = Math.sin(ang - k) < Math.sin(ang + k) ? ang - k : ang + k;
  return [hx + Math.cos(t) * a, hy + Math.sin(t) * a];
}
function hopTo(plat, x) {
  C.hop = { x0: C.x, y0: C.y, x1: x, plat, t: 0, dur: clamp(Math.hypot(x - C.x, plat.top - C.plat.top) / (700 * u), 0.45, 1.1) };
  C.mode = 'hop'; C.clip = null; C.sink = Math.min(C.sink, 0.3); C.legs.forEach(l => l.st = -1);
}
function landHop() {
  const h = C.hop; C.plat = h.plat; C.hop = null; C.mode = 'walk'; C.target = C.x;
  for (const l of C.legs) { l.fx = onPlat(C.x + l.o * 46 * u); l.fy = C.plat.top; l.st = -1; }
  accentFor(C.plat.el);
  if (C.plat.el && !C.carry && rnd() < 0.35) tilt(C.plat.el, C.x < (C.plat.left + C.plat.right) / 2 ? -1 : 1);
}

/* ---------------- the things it does ---------------- */
function think(now, force) {
  const plats = platforms(now);
  if (C.carry && C.carry.t > 7) return returnWord();
  const imgs = plats.filter(el => /^(IMG|FIGURE|PICTURE)$/.test(el.tagName) || el.getAttribute('role') === 'img');
  const text = C.plat.el && TEXTY.test(C.plat.el.tagName);
  const choices = [['walk', 3], ['hop', plats.length ? 3.5 : 0], ['scan', 1.6], ['grab', !C.carry && text && !REDUCE ? 2.5 : 0],
    ['peek', !C.carry && imgs.length ? 1.4 : 0], ['nap', !C.carry ? (idleFor() > 60000 ? 8 : 0.5) : 0], ['sign', !C.carry && signText() ? 1 : 0]];
  let r = rnd() * choices.reduce((a, c) => a + c[1], 0), choice = 'walk';
  for (const [k, w] of choices) { if ((r -= w) < 0) { choice = k; break; } }
  if (force && choices.some(c => c[0] === force && c[1] > 0)) choice = force;
  if (choice === 'walk') { C.target = onPlat(C.x + (rnd() - 0.5) * 360 * u); C.mode = 'walk'; C.next = 3 + rnd() * 3; }
  else if (choice === 'hop') { const el = pick(plats), p = platOf(el); hopTo(p, clamp(p.left + rnd() * (p.right - p.left), p.left + 20 * u, p.right - 20 * u)); C.next = 2 + rnd() * 3; }
  else if (choice === 'scan') { scanLinks(); C.next = 5; }
  else if (choice === 'sign') { C.mode = 'sign'; C.modeT = 0; C.next = 6.5; }
  else if (choice === 'grab') { if (!grabWord()) C.next = 1; }
  else if (choice === 'peek') { const el = pick(imgs), p = platOf(el); hopTo(p, (p.left + p.right) / 2); C.after = 'peek'; C.next = 7; }
  else if (choice === 'nap') { const f = document.querySelector('footer'); const p = f && !f.closest('[data-moreno-ignore]') && f.getBoundingClientRect().top < H - 30 ? platOf(f) : FLOOR; hopTo(p, clamp(W * (0.2 + rnd() * 0.6), p.left + 30 * u, p.right - 30 * u)); C.after = 'nap'; C.next = 11; }
}

function signText() { const b = document.querySelector('[data-moreno-sign]'); return b && !b.hidden ? (b.dataset.morenoSign || '') : ''; }

/* Footer: wave once when the visitor reaches the bottom. */
let waved = false;
function wave(force) {
  if ((waved && !force) || C.leaving || C.mode === 'hop' || C.mode === 'scan' || C.carry) return false;
  const f = document.querySelector('footer'); if (!f || f.closest('[data-moreno-ignore]')) return false;
  const r = f.getBoundingClientRect();
  if (r.top < 70 * u || r.top > H - (force ? 30 : 90) * u || r.width < 70) return false;
  waved = true;
  if (C.mode === 'nap' || C.mode === 'peek') { C.mode = 'walk'; C.clip = null; }
  const p = platOf(f); hopTo(p, clamp(p.left + (p.right - p.left) * 0.28, p.left + 20 * u, p.right - 20 * u)); C.after = 'wave';
  return true;
}

/* Greeting: say hello to the newest item once per visitor. */
const SEEN_KEY = 'moreno-walker-seen';
function newestItem() {
  const sel = opt('newest', '.card');
  return [...document.querySelectorAll(sel)].find(el => !el.closest('[data-moreno-ignore]') && el.getClientRects().length) || null;
}
function itemId(el) { const h = el.querySelector('h1,h2,h3,h4'); return ((h ? h.textContent : el.textContent) || '').trim().slice(0, 80); }
function greetSpot(el) {          // the item's heading if it is on screen, else null
  const t = el.querySelector('h1,h2,h3,h4') || el, r = t.getBoundingClientRect();
  return r.top > 70 * u && r.top < H - 24 && r.width >= 70 && r.right > 20 && r.left < W - 20 ? t : null;
}
let greeted = false;
let lastActive = 0, idleTimerSet = false;
const idleFor = () => performance.now() - lastActive;
function active() { lastActive = performance.now(); }
function onDocClick(e) {         // a visitor filtered the catalogue: go and look at what is left
  if (!ON || C.leaving || REDUCE || !e.target.closest || !e.target.closest(opt('filters', '.chip'))) return;
  clearTimeout(onDocClick.t);
  onDocClick.t = setTimeout(() => { if (ON && !C.leaving) { if (!greet(true)) C.next = Math.min(C.next, 0.5); } }, 800);
}
function greet(force) {
  if (C.leaving || C.mode === 'hop' || C.mode === 'scan' || C.carry) return false;
  const card = newestItem(); if (!card) return false;
  const spot = greetSpot(card); if (!spot) return false;
  C.greetEl = card; C.after = 'greet';
  if (C.mode === 'nap' || C.mode === 'peek') { C.mode = 'walk'; C.clip = null; }
  hopTo(platOf(spot), clamp(spot.getBoundingClientRect().left + 40 * u, spot.getBoundingClientRect().left + 10 * u, spot.getBoundingClientRect().right - 10 * u));
  return true;
}
function checkGreet() {
  if (greeted || REDUCE) return;
  const card = newestItem(); if (!card) return;
  let seen = null; try { seen = localStorage.getItem(SEEN_KEY); } catch (e) {}
  const id = itemId(card);
  if (seen === id) { greeted = true; return; }       // this visitor has seen it already
  if (greet()) { greeted = true; try { localStorage.setItem(SEEN_KEY, id); } catch (e) {} }
}

/* Lean on the element it lands on: a small tilt that springs back. */
const tilted = new Map();
function tilt(el, side) {
  if (REDUCE || tilted.has(el)) return;
  const r = el.getBoundingClientRect();
  if (r.width > 760 || r.height > 420 || getComputedStyle(el).transform !== 'none') return;
  tilted.set(el, { t: el.style.transform, tr: el.style.transition, o: el.style.transformOrigin });
  el.style.transition = 'transform .35s cubic-bezier(.3,1.6,.5,1)';
  el.style.transformOrigin = side < 0 ? '100% 100%' : '0% 100%';
  el.style.transform = `rotate(${side * -1.4}deg)`;
  setTimeout(() => { if (tilted.has(el)) el.style.transform = tilted.get(el).t; }, 1300);
  setTimeout(() => untilt(el), 1800);
}
function untilt(el) { const s = tilted.get(el); if (!s) return; el.style.transform = s.t; el.style.transition = s.tr; el.style.transformOrigin = s.o; tilted.delete(el); }

/* On-theme words he may leave in a borrowed word's place for a moment. Only one that fits the gap is used. */
const SWAPS = ['collapse', 'hallucinate', 'token', 'synthetic', 'slop', 'model', 'prompt', 'delve', 'vector', 'entropy', 'loss', 'gradient', 'noise', 'sample', 'train', 'weights', 'output', 'tapestry'];
function pickSwap(word, font, width) {
  ctx.font = font;
  const fits = SWAPS.filter(w => w.toLowerCase() !== word.toLowerCase() && (() => { const m = ctx.measureText(w).width; return m >= width * 0.72 && m <= width * 1.12; })());
  if (!fits.length || rnd() > 0.7) return null;
  const w = pick(fits);
  return word[0] === word[0].toUpperCase() && word[0] !== word[0].toLowerCase() ? w[0].toUpperCase() + w.slice(1) : w;
}

/* Borrow a word: hide it in place (the line keeps its shape), carry it about, then put it back. */
function grabWord() {
  const el = C.plat.el, found = [];
  const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let n, seen = 0;
  while ((n = tw.nextNode()) && seen < 300) {
    if (n.parentElement.closest('a,button,input,textarea,select,[contenteditable],[data-moreno-ignore]')) continue;
    for (const m of n.data.matchAll(/[A-Za-z]{4,12}/g)) {
      seen++;
      const rg = document.createRange(); rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length);
      const r = rg.getBoundingClientRect();
      if (r.width && r.top > 0 && r.bottom < H && Math.abs(r.left + r.width / 2 - C.x) < 200 * u) found.push({ n, i: m.index, w: m[0], r });
    }
  }
  if (!found.length) return false;
  const f = pick(found);
  const span = document.createElement('span');
  const rg = document.createRange(); rg.setStart(f.n, f.i); rg.setEnd(f.n, f.i + f.w.length);
  try { rg.surroundContents(span); } catch (e) { return false; }
  span.style.visibility = 'hidden'; span.dataset.morenoBorrowed = '';
  const cs = getComputedStyle(span.parentElement);
  const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  C.carry = { span, word: f.w, font, t: 0, lift: 0, drop: 0, home: C.plat.el, subWord: pickSwap(f.w, font, f.r.width), subOn: false, subT: 0 };
  C.target = onPlat(f.r.left + f.r.width / 2); C.mode = 'walk'; C.crouch = 1; C.next = 2.5;
  return true;
}
function returnWord() {
  const c = C.carry, s = c.span;
  if (c.drop > 0) return;
  if (!s.isConnected) { C.carry = null; return; }
  const r = s.getBoundingClientRect();
  if (r.bottom < 0 || r.top > H || !c.home.isConnected) { restoreWord(); return; }
  if (C.plat.el !== c.home) { const p = platOf(c.home); hopTo(p, clamp(r.left + r.width / 2, p.left + 10 * u, p.right - 10 * u)); C.next = 1.2; return; }
  C.target = onPlat(r.left + r.width / 2); C.mode = 'walk'; c.drop = 0.0001; C.next = 2.2;
}
function restoreWord() {
  const c = C.carry; if (!c) return;
  if (c.span.isConnected) { const p = c.span.parentNode; c.span.replaceWith(document.createTextNode(c.span.textContent)); p.normalize(); }
  C.carry = null;
}

/* Drones: the port opens, each drone visits a link, traces a box round it, and comes home. */
function scanLinks(root) {
  const links = [...(root || document).querySelectorAll('a[href],button')].filter(a => {
    if (a.closest('[data-moreno-ignore]') || a === pill) return false;
    const r = a.getBoundingClientRect(); return r.width > 8 && r.top > 0 && r.bottom < H && r.left > 0 && r.right < W;
  }).slice(0, 14);
  const n = REDUCE ? 0 : W < 700 ? 14 : 26;
  const [px, py] = portAt();
  for (let i = 0; i < n; i++) C.drones.push({ st: 'out', x: px, y: py, el: links.length ? links[i % links.length] : null, p: rnd(), t: 0, ox: (rnd() - 0.5) * 300 * u, oy: -rnd() * 160 * u, ph: rnd() * TAU, delay: i * 0.05 });
  C.mode = 'scan'; C.modeT = 0;
}
function headPose() {
  const g = C.groove, bang = C.act === 'zl' ? Math.sin(now_ * 5.4) : 0, sway = C.act === 'wr' ? Math.sin(now_ * 1.8) : 0;
  return { x: C.x + Math.sin(now_ * 1.3) * 2 * u + C.look * 5 * u, y: C.y - 62 * u + Math.abs(bang) * 7 * u * g,
    s: 0.85 * u, rot: Math.sin(now_ * 0.9) * 0.04 + C.look * 0.07 + bang * 0.17 * g + sway * 0.1 * g };
}
function portAt() {
  const h = headPose(), c = Math.cos(h.rot), s = Math.sin(h.rot);
  return [h.x + (-31 * c + 9 * s) * h.s, h.y + (-31 * s - 9 * c) * h.s];
}
function rectPoint(r, p) {
  const w = r.width + 8, h = r.height + 8, L = 2 * (w + h); let d = (p % 1) * L;
  if (d < w) return [r.left - 4 + d, r.top - 4]; d -= w;
  if (d < h) return [r.right + 4, r.top - 4 + d]; d -= h;
  if (d < w) return [r.right + 4 - d, r.bottom + 4]; d -= w;
  return [r.left - 4, r.bottom + 4 - d];
}
function droneTick(dt) {
  const [px, py] = portAt(), k = 1 - Math.exp(-dt * 5);
  for (const d of C.drones) {
    if ((d.delay -= dt) > 0) { d.x = px; d.y = py; continue; }
    d.t += dt;
    if (d.st === 'out') {
      const [tx, ty] = d.el ? rectPoint(d.el.getBoundingClientRect(), d.p) : [C.x + d.ox, C.plat.top + d.oy];
      d.x = lerp(d.x, tx, k) + Math.sin(d.t * 9 + d.ph) * 0.8; d.y = lerp(d.y, ty, k) + Math.cos(d.t * 7 + d.ph) * 0.8;
      if (d.t > 0.8) { d.st = 'orbit'; d.t = 0; }
    } else if (d.st === 'orbit') {
      d.p += dt * 0.55;
      const [tx, ty] = d.el ? rectPoint(d.el.getBoundingClientRect(), d.p) : [C.x + d.ox + Math.cos(d.t * 3 + d.ph) * 30 * u, C.plat.top + d.oy + Math.sin(d.t * 3) * 14 * u];
      d.x = lerp(d.x, tx, k * 2); d.y = lerp(d.y, ty, k * 2);
      if (d.t > 1.8) { d.st = 'back'; d.t = 0; }
    } else {
      d.x = lerp(d.x, px, k * 1.2); d.y = lerp(d.y, py, k * 1.2);
      if (Math.hypot(d.x - px, d.y - py) < 4) d.st = 'in';
    }
  }
  C.drones = C.drones.filter(d => d.st !== 'in');
}

/* ---------------- each frame ---------------- */
let now_ = 0, last = 0, raf = 0, skip = false;
function frame(t) {
  raf = requestAnimationFrame(frame);
  if (W < 700 && (skip = !skip)) return;          // phones: 30 frames a second is plenty
  const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t; now_ = t / 1000;
  try { update(dt, t); draw(); } catch (e) { console.warn('Moreno Walker stopped:', e); destroy(); }
}

function update(dt, t) {
  if (C.mode !== 'hop' && !refreshPlat()) {           // the ground scrolled away: jump to something visible
    const plats = platforms(t);
    if (plats.length) { const p = platOf(pick(plats)); hopTo(p, clamp(C.x, p.left + 20 * u, p.right - 20 * u)); }
    else hopTo(FLOOR, clamp(C.x, 40 * u, W - 40 * u));
  }
  C.modeT += dt;
  if ((!greeted || !waved) && t - (checkGreet.at || 0) > 500) { checkGreet.at = t; if (!greeted) checkGreet(); if (!waved && !REDUCE) wave(false); }
  if (!C.leaving) { C.next -= dt; if (C.next <= 0 && C.mode !== 'hop' && C.mode !== 'scan') think(t); }
  if (C.mode === 'sign' && C.modeT > 5.5) { C.mode = 'walk'; C.next = 1.2; }
  if (C.mode === 'wave' && C.modeT > 3.2) { C.mode = 'walk'; C.next = 1.5; }
  if (C.mode === 'scan' && !C.drones.length && C.modeT > 1) { C.mode = 'walk'; C.next = Math.min(C.next, 1.5); }

  // goals by mode
  let eye = 0, seam = 0.15, port = 0.35, crouch = 0, sink = 0;
  if (C.mode === 'scan') { eye = 0.8; seam = 1; port = 1; }
  if (C.mode === 'peek') { sink = C.modeT < 4.5 ? 1 : 0; if (C.modeT > 5.3) { C.mode = 'walk'; C.clip = null; C.next = 0.5; } }
  if (C.mode === 'nap') { crouch = 1; port = 0.1; if (C.modeT > 9) { C.mode = 'walk'; C.next = 0.5; } if (rnd() < dt * 0.8) { const h = headPose(); C.zs.push({ x: h.x + 12 * u, y: h.y - 30 * u, t: 0 }); } }
  if (C.carry) { crouch = C.carry.lift < 1 ? 1 : 0; seam = 0.6; }
  const k = 1 - Math.exp(-dt * 3);
  const mood = C.act === 'zl' || C.act === 'ch' || C.act === 'wr';
  C.groove = lerp(C.groove, (mood && C.mode === 'walk' && C.speed < 4 && !C.carry && !C.leaving) ? 1 : 0, 1 - Math.exp(-dt * 3));
  if (C.act === 'wr' && C.groove > 0.6 && rnd() < dt * 1.6) { const h = headPose(); C.zs.push({ x: h.x + (rnd() - 0.5) * 44 * u, y: h.y - (HAT ? 98 : 52) * h.s - 2, t: 0, g: pick(['#', 'b', '#', 'b', 'J']) }); }
  C.eye = lerp(C.eye, eye, k); C.seam = lerp(C.seam, seam, k); C.port = lerp(C.port, port, k); C.crouch = lerp(C.crouch, crouch, k); C.sink = lerp(C.sink, sink, k * 1.4);
  C.blinkT -= dt; if (C.blinkT < -0.2) C.blinkT = 2 + rnd() * 4;
  C.blink = C.mode === 'nap' ? 0.06 : C.blinkT < 0 ? Math.abs(1 + C.blinkT * 10) : 1;
  const lookTarget = C.mode === 'peek' ? Math.sin(C.modeT * 1.7) : C.drones.length ? clamp((C.drones[0].x - C.x) / 300, -1, 1) : C.speed > 3 ? C.dir : 0;
  C.look = lerp(C.look, lookTarget, dt * 3);

  if (C.mode === 'hop') {
    const h = C.hop; h.t += dt / h.dur;
    const e = Math.min(1, h.t), gy = lerp(h.y0 + 40 * u, h.plat.top, e);
    if (h.plat.el) { const r = h.plat.el.getBoundingClientRect(); h.plat.top = r.top; h.plat.left = r.left; h.plat.right = r.right; }
    C.x = lerp(h.x0, h.x1, smooth(e)); C.y = gy - 40 * u - Math.sin(Math.PI * e) * (70 * u + Math.abs(h.x1 - h.x0) * 0.15);
    for (const l of C.legs) { l.fx = lerp(l.fx, C.x + l.o * 24 * u, 0.3); l.fy = lerp(l.fy, C.y + 34 * u, 0.3); }
    if (h.t >= 1) { landHop(); if (C.after) {
      const a = C.after; C.after = null;
      if (a === 'greet') { scanLinks(C.greetEl); C.greetEl = null; C.next = 6; }
      else { C.mode = a; C.modeT = 0; if (a === 'peek') C.clip = C.plat; if (a === 'wave') C.next = 4.5; }
    } }
  } else {
    const d = C.target - C.x;
    if (Math.abs(d) > 3 * u) C.dir = Math.sign(d);
    const goal = Math.abs(d) < 3 * u || C.mode === 'nap' || C.mode === 'peek' || C.mode === 'wave' ? 0 : Math.min((C.leaving ? 70 : 40) * u, Math.abs(d) * 0.8 + 6 * u);
    C.speed = lerp(C.speed, goal, 1 - Math.exp(-dt * 3));
    C.x += C.dir * C.speed * dt;
    if (C.mode === 'peek') {
      const inner = [2, 3];
      C.legs.forEach((l, i) => { const g = inner.includes(i); l.st = -1; l.fx = lerp(l.fx, C.x + l.o * (g ? 80 : 40) * u, 0.2); l.fy = lerp(l.fy, g ? C.plat.top : C.y + 40 * u, 0.2); });
      if (C.modeT > 4.5) C.legs.forEach(l => { l.fy = Math.min(l.fy, C.plat.top); });
    } else stepLegs(dt);
    if (C.mode === 'wave') {
      const l = C.legs[3]; l.st = -1;
      l.fx = lerp(l.fx, C.x + C.dir * 58 * u + Math.sin(C.modeT * 9) * 16 * u, 0.25);
      l.fy = lerp(l.fy, C.y - 72 * u + Math.sin(C.modeT * 9 + 1) * 6 * u, 0.25);
    }
    const lift = C.legs.reduce((a, l) => a + (l.st >= 0 ? 1 : 0), 0);
    const base = C.plat.top - (40 - 12 * C.crouch) * u, sunk = C.plat.top + 55 * u;
    C.y = lerp(C.y, lerp(base, sunk, C.sink) - lift * 0.8 * u + Math.sin(now_ * 1.7) * 0.8 * u - (C.act === 'ch' ? Math.abs(Math.sin(now_ * 6.2)) * 9 * u * C.groove : 0), 1 - Math.exp(-dt * 8));
    if (C.leaving && (C.x < -150 * u || C.x > W + 150 * u)) { destroy(); return; }
  }
  for (const l of C.legs) {
    const hx = C.x + l.o * 14 * u, hy = C.y + 2 * u;
    const [kx, ky] = solveKnee(hx, hy, l.fx, l.fy, 60 * u, 70 * u);
    l.pts = [hx, hy, kx, ky, l.fx, l.fy];
  }
  if (C.carry) {
    const c = C.carry; c.t += dt; c.lift = Math.min(1, c.lift + dt / 0.8);
    if (c.t > 20) restoreWord();   // never keep a word longer than this
    else if (c.drop > 0) {
      if (c.subOn) { c.subT += dt; if (c.subT > 2.2) { restoreWord(); C.next = 1; } }      // the stand-in word has had its moment
      else { c.drop += dt / 0.8; if (c.drop >= 1) { if (c.subWord) { c.subOn = true; c.subT = 0; } else { restoreWord(); C.next = 1; } } }
    }
  }
  if (C.drones.length) droneTick(dt);
  for (const z of C.zs) { z.t += dt; z.y -= dt * 16 * u; z.x += Math.sin(z.t * 3) * 0.3; }
  C.zs = C.zs.filter(z => z.t < 2.4);
}

function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.clearRect(0, 0, cv.width, cv.height);
  // the body: paint grey shapes into a small mask around the creature, then fill each cell with a matched glyph
  const h = headPose();
  let x0 = C.x - 100 * u, x1 = C.x + 100 * u, y0 = h.y - (HAT ? 98 : 52) * h.s - 8, y1 = C.y + 10;
  for (const l of C.legs) { x0 = Math.min(x0, l.pts[2] - 6, l.fx - 6); x1 = Math.max(x1, l.pts[2] + 6, l.fx + 6); y0 = Math.min(y0, l.pts[3] - 6); y1 = Math.max(y1, l.fy + 6); }
  if (x1 < 0 || x0 > W || y1 < 0 || y0 > H) { drawExtras(); return; }
  const ox = Math.floor(x0 / CW) * CW, oy = Math.floor(y0 / CH) * CH;
  const cols = Math.min(Math.ceil((x1 - ox) / CW), mk.width / 2), rows = Math.min(Math.ceil((y1 - oy) / CH), mk.height / 3);
  M.setTransform(1, 0, 0, 1, 0, 0); M.globalCompositeOperation = 'source-over'; M.fillStyle = '#000'; M.fillRect(0, 0, cols * 2, rows * 3);
  M.setTransform(2 / CW, 0, 0, 3 / CH, -ox * 2 / CW, -oy * 3 / CH);
  paintCreature(M, h);
  const img = M.getImageData(0, 0, cols * 2, rows * 3).data, MW = cols * 2, v = [0, 0, 0, 0, 0, 0];
  const cw = Math.round((CW + PAD * 2) * DPR), chh = Math.round((CH + PAD * 2) * DPR);
  ctx.save();
  if (C.clip) { ctx.beginPath(); ctx.rect(0, 0, cv.width, Math.max(0, C.clip.top + 1) * DPR); ctx.clip(); }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let s = 0, a = 0, hi = 0;
    for (let k = 0; k < 6; k++) {
      const p = ((r * 3 + (k >> 1)) * MW + c * 2 + (k & 1)) * 4, sr = img[p], ag = img[p + 1], m = sr > ag ? sr : ag;
      v[k] = m / 300; s += sr; a += ag; if (m > hi) hi = m;
    }
    if (hi < 30) continue;
    const g = matchGlyph(v); if (!g) continue;
    ctx.globalAlpha = Math.min(1, 0.5 + (s > a ? s : a) / 1530 * 1.1);
    ctx.drawImage(atlas, g * cw, a > s * 0.8 ? chh : 0, cw, chh, Math.round((ox + c * CW - PAD) * DPR), Math.round((oy + r * CH - PAD) * DPR), cw, chh);
  }
  ctx.restore();
  drawExtras();
  // the click target covers the head and body only; legs and everything else let clicks through
  const hb = { l: h.x - 40 * u, t: h.y - 50 * u, w: 80 * u, h: C.y + 12 * u - (h.y - 50 * u) };
  if (C.clip) hb.h = Math.max(0, Math.min(hb.h, C.clip.top - hb.t));
  hit.style.transform = `translate(${hb.l}px,${hb.t}px)`; hit.style.width = hb.w + 'px'; hit.style.height = hb.h + 'px';
}

function paintCreature(M, h) {
  const sil = v => `rgb(${v | 0},0,0)`;
  M.lineCap = 'round'; M.lineJoin = 'round';
  for (const l of C.legs) if (l.far) paintLeg(M, l, 0.55);
  for (let k = -2; k <= 2; k++) {
    const x0 = C.x + k * 3.5 * u, y0 = C.y - 6 * u, x1 = h.x + k * 1.5 * u, y1 = h.y + 36 * h.s;
    M.strokeStyle = sil(k % 2 ? 120 : 215); M.lineWidth = (k ? 1.6 : 2.4) * u;
    M.beginPath(); M.moveTo(x0, y0); M.bezierCurveTo(x0 + k * 2 * u, y0 - 8 * u, x1 + k * 2.5 * u, y1 + 6 * u, x1, y1); M.stroke();
  }
  const bg = M.createRadialGradient(C.x - 8 * u, C.y - 7 * u, 1, C.x, C.y, 28 * u);
  bg.addColorStop(0, sil(250)); bg.addColorStop(0.6, sil(150)); bg.addColorStop(1, sil(60));
  M.fillStyle = bg; M.beginPath(); M.ellipse(C.x, C.y, 24 * u, 12 * u, 0, 0, TAU); M.fill();
  M.strokeStyle = sil(40); M.lineWidth = 1 * u;
  for (const k of [-14, -6, 6, 14]) { M.beginPath(); M.ellipse(C.x + k * u, C.y, 2 * u, 11 * u, 0, -1.2, 1.2); M.stroke(); }
  M.fillStyle = `rgb(0,${(150 + 100 * Math.sin(now_ * 3)) | 0},0)`; M.beginPath(); M.arc(C.x, C.y + 1 * u, 2.6 * u, 0, TAU); M.fill();
  drawHead(M, h.x, h.y, h.s, h.rot, C.blink, C.look, C.port, C.eye, C.seam);
  for (const l of C.legs) if (!l.far) paintLeg(M, l, 1);
}
function paintLeg(M, l, k) {
  const p = l.pts, sil = v => `rgb(${(v * k) | 0},0,0)`;
  M.strokeStyle = sil(215); M.lineWidth = 4.2 * u; M.beginPath(); M.moveTo(p[0], p[1]); M.lineTo(p[2], p[3]); M.stroke();
  M.lineWidth = 2.8 * u; M.beginPath(); M.moveTo(p[2], p[3]); M.lineTo(p[4], p[5]); M.stroke();
  M.strokeStyle = sil(45); M.lineWidth = 0.9 * u; M.beginPath(); M.moveTo(p[0], p[1]); M.lineTo(p[2], p[3]); M.lineTo(p[4], p[5]); M.stroke();
  M.fillStyle = sil(120); M.beginPath(); M.arc(p[2], p[3], 3.4 * u, 0, TAU); M.fill();
  M.fillStyle = `rgb(0,${((120 + 120 * C.seam) * k) | 0},0)`; M.beginPath(); M.arc(p[2], p[3], 1.3 * u, 0, TAU); M.fill();
  M.fillStyle = sil(235); M.beginPath(); M.moveTo(p[4] - 1.6 * u, p[5] - 3 * u); M.lineTo(p[4] + 1.6 * u, p[5] - 3 * u); M.lineTo(p[4], p[5] + 1 * u); M.fill();
}

/* Drones, the borrowed word, scan brackets, sleep. */
function drawExtras() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const acc = `rgb(${ACC})`;
  const scanned = new Set();
  for (const d of C.drones) {
    if (d.delay > 0) continue;
    if (d.st === 'orbit' && d.el) scanned.add(d.el);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    put(d.st === 'back' ? 'o' : '*', d.x - CW / 2, d.y - CH / 2, 1, true);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  ctx.globalAlpha = 0.85; ctx.strokeStyle = acc; ctx.lineWidth = 1;
  for (const el of scanned) {
    const r = el.getBoundingClientRect(), a = 6, L = r.left - 5, T = r.top - 5, R = r.right + 5, B = r.bottom + 5;
    ctx.beginPath();
    ctx.moveTo(L, T + a); ctx.lineTo(L, T); ctx.lineTo(L + a, T); ctx.moveTo(R - a, T); ctx.lineTo(R, T); ctx.lineTo(R, T + a);
    ctx.moveTo(R, B - a); ctx.lineTo(R, B); ctx.lineTo(R - a, B); ctx.moveTo(L + a, B); ctx.lineTo(L, B); ctx.lineTo(L, B - a);
    ctx.stroke();
  }
  if (C.mode === 'sign' && signText()) {
    const txt = signText(), h = headPose(), top = h.y - (HAT ? 98 : 52) * h.s;
    ctx.font = `600 ${11 * u}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const w = ctx.measureText(txt).width + 18 * u, hh = 20 * u, x = clamp(h.x, w / 2 + 6, W - w / 2 - 6), y = top - 30 * u + Math.sin(now_ * 2) * 2;
    ctx.globalAlpha = clamp(Math.min(C.modeT / 0.4, (5.5 - C.modeT) / 0.4), 0, 1) * 0.95;
    ctx.strokeStyle = acc; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(h.x, y + hh / 2); ctx.lineTo(h.x, top + 2); ctx.stroke();
    ctx.fillStyle = 'rgba(8,9,12,.9)'; ctx.fillRect(x - w / 2, y - hh / 2, w, hh);
    ctx.strokeRect(x - w / 2 + 0.5, y - hh / 2 + 0.5, w - 1, hh - 1);
    ctx.fillStyle = acc; ctx.fillText(txt, x, y + 1);
    ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = 1;
  }
  if (C.carry) {
    const c = C.carry, h = headPose(), s = c.span;
    ctx.font = c.font; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = acc;
    if (GLOW) { ctx.shadowColor = acc; ctx.shadowBlur = 8; }
    const r = s.isConnected ? s.getBoundingClientRect() : null;
    if (c.subOn && r) {     // the stand-in word, in the accent colour, glitching slightly, sitting in the gap
      ctx.globalAlpha = 0.8 + 0.2 * Math.sin(now_ * 25);
      ctx.fillText(c.subWord, r.left, r.bottom - r.height * 0.22);
      ctx.globalAlpha = 1; ctx.shadowBlur = 0; ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (const z of C.zs) put(z.g || (z.t > 1.2 ? 'Z' : 'z'), z.x, z.y, Math.max(0, 1 - z.t / 2.4), true);
      return;
    }
    const total = ctx.measureText(c.word).width;
    let cx = 0;
    for (let i = 0; i < c.word.length; i++) {
      const ch = c.word[i], w = ctx.measureText(ch).width;
      const hx = h.x - total / 2 + cx, hy = h.y - (HAT ? 98 : 52) * h.s - 8 + Math.sin(now_ * 3 + i * 0.6) * 2;
      const sx = r ? r.left + cx : hx, sy = r ? r.bottom - r.height * 0.22 : hy;
      const e = c.drop > 0 ? 1 - smooth(clamp(c.drop * 1.4 - i * 0.04, 0, 1)) : smooth(clamp(c.lift * 1.4 - i * 0.05, 0, 1));
      ctx.globalAlpha = 1; ctx.fillText(ch, lerp(sx, hx, e), lerp(sy, hy, e) - Math.sin(Math.PI * e) * 14);
      cx += w;
    }
    ctx.shadowBlur = 0;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (const z of C.zs) put(z.g || (z.t > 1.2 ? 'Z' : 'z'), z.x, z.y, Math.max(0, 1 - z.t / 2.4), true);
  ctx.globalAlpha = 1;
}

/* ---------------- arriving, leaving, the click ---------------- */
function resize() {
  W = innerWidth; H = innerHeight; DPR = Math.min(devicePixelRatio || 1, 2);
  S = (W < 700 ? 0.7 : 1.15) * +opt('scale', 1); u = S;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  mk.width = Math.ceil(420 * u / CW) * 2; mk.height = Math.ceil(300 * u / CH) * 3;
  buildAtlas();
  platAt = -1;
}
function showPill() {
  const h = headPose();
  pill.style.left = clamp(h.x - 90, 8, W - 190) + 'px'; pill.style.top = clamp(h.y - (HAT ? 98 : 52) * h.s - 44, 8, H - 50) + 'px';
  pill.style.display = 'block';
  clearTimeout(showPill.t); showPill.t = setTimeout(() => pill.style.display = 'none', 5000);
}
function poke() {
  if (C.leaving) return;
  showPill();
  if (REDUCE) return;
  if (C.mode === 'nap' || C.mode === 'peek') { C.mode = 'walk'; C.clip = null; }
  if (C.mode !== 'hop') { const plats = platforms(performance.now()); if (plats.length && rnd() < 0.6) { const p = platOf(pick(plats)); hopTo(p, clamp(p.left + rnd() * (p.right - p.left), p.left + 20 * u, p.right - 20 * u)); } else scanLinks(); }
}
function sendHome() {
  try { sessionStorage.setItem(KEY, '1'); } catch (e) {}
  pill.style.display = 'none';
  if (REDUCE) { destroy(); return; }
  restoreWord(); C.clip = null; C.leaving = true; C.drones.length = 0;
  hopTo(FLOOR, clamp(C.x, 40 * u, W - 40 * u)); C.after = null;
  setTimeout(() => { C.target = C.x < W / 2 ? -300 * u : W + 300 * u; }, 900);
  setTimeout(destroy, 9000);
}

function start() {
  if (ON) return;
  ON = true; pickColours();
  cv = document.createElement('canvas');
  cv.setAttribute('aria-hidden', 'true'); cv.dataset.morenoIgnore = '';
  cv.style.cssText = `position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:${Z};`;
  ctx = cv.getContext('2d');
  mk = document.createElement('canvas'); M = mk.getContext('2d', { willReadFrequently: true });
  hit = document.createElement('div'); hit.dataset.morenoIgnore = '';
  hit.setAttribute('role', 'button'); hit.tabIndex = 0;
  hit.setAttribute('aria-label', 'Ian Moreno, a small visitor drawn in code by Claude, an AI. Activate for the option to send him home.');
  hit.title = 'Ian Moreno';
  hit.style.cssText = `position:fixed;left:0;top:0;width:0;height:0;pointer-events:auto;cursor:pointer;z-index:${Z + 1};border-radius:40%;`;
  hit.addEventListener('click', poke);
  hit.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); poke(); } });
  pill = document.createElement('div'); pill.dataset.morenoIgnore = '';
  pill.style.cssText = `position:fixed;display:none;z-index:${Z + 2};width:180px;padding:8px 10px;background:rgba(8,9,12,.92);border:1px solid rgb(${ACC});border-radius:4px;font:11px/1.35 ${FONT};color:rgb(${BODY});text-align:center;box-shadow:0 4px 18px rgba(0,0,0,.5);`;
  pill.innerHTML = 'Ian Moreno. Drawn in code by Claude, an AI.<br>';
  const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Send him home';
  b.style.cssText = `margin-top:6px;font:inherit;letter-spacing:.08em;text-transform:uppercase;background:rgb(${ACC});color:#111;border:0;border-radius:3px;padding:5px 10px;cursor:pointer;`;
  b.addEventListener('click', sendHome); pill.appendChild(b);
  document.body.append(cv, hit, pill);
  lastActive = performance.now();
  for (const ev of ['pointermove', 'pointerdown', 'scroll', 'keydown', 'touchstart']) addEventListener(ev, active, { passive: true });
  document.addEventListener('click', onDocClick, true);
  addEventListener('resize', resize); addEventListener('keydown', onKey); addEventListener('pagehide', cleanup);
  document.addEventListener('visibilitychange', onVis);
  resize();
  C.plat = FLOOR; refreshPlat();
  if (REDUCE) {      // reduced motion: one still frame, napping in the corner
    C.x = W - 110 * u; C.y = FLOOR.top - 28 * u; C.mode = 'nap'; C.blink = 0.06; C.crouch = 1; setupLegs();
    for (const l of C.legs) { const [kx, ky] = solveKnee(C.x + l.o * 14 * u, C.y + 2 * u, l.fx, l.fy, 60 * u, 70 * u); l.pts = [C.x + l.o * 14 * u, C.y + 2 * u, kx, ky, l.fx, l.fy]; }
    draw(); return;
  }
  const left = rnd() < 0.5;
  C.x = left ? -140 * u : W + 140 * u; C.y = FLOOR.top - 40 * u; C.target = W * (left ? 0.3 : 0.7); C.dir = left ? 1 : -1; C.next = 4;
  setupLegs();
  last = performance.now(); raf = requestAnimationFrame(frame);
}
function onKey(e) { if (e.key === 'Escape' && ON) sendHome(); }
function onVis() { if (!ON || REDUCE) return; cancelAnimationFrame(raf); if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } }
function cleanup() { restoreWord(); for (const el of [...tilted.keys()]) untilt(el); }
function destroy() {
  if (!ON) return;
  ON = false; cancelAnimationFrame(raf); cleanup();
  for (const ev of ['pointermove', 'pointerdown', 'scroll', 'keydown', 'touchstart']) removeEventListener(ev, active);
  document.removeEventListener('click', onDocClick, true); clearTimeout(onDocClick.t);
  removeEventListener('resize', resize); removeEventListener('keydown', onKey); removeEventListener('pagehide', cleanup);
  document.removeEventListener('visibilitychange', onVis);
  cv.remove(); hit.remove(); pill.remove();
  C.drones = []; C.zs = []; C.carry = null; C.leaving = false; C.mode = 'walk'; C.hop = null; C.clip = null; C.after = null;
}

window.MorenoWalker = {
  summon() { try { sessionStorage.removeItem(KEY); } catch (e) {} start(); },
  dismiss() { if (ON) sendHome(); },
  stop: destroy,
  accent() { return ACC && ACC.slice(); },
  state() { return { act: C.act, groove: C.groove, mode: C.mode, idle: idleFor() }; },   // for testing   // the colour he is using right now
  act(name) { if (!ON || REDUCE || C.mode === 'hop' || C.leaving) return; if (name === 'greet') greet(true); else if (name === 'wave') wave(true); else think(performance.now(), name); },   // 'walk' 'hop' 'scan' 'grab' 'peek' 'nap'
};
let gone = false; try { gone = sessionStorage.getItem(KEY) === '1'; } catch (e) {}
const boot = () => { if (!gone) setTimeout(start, (REDUCE ? 0 : +opt('delay', 4)) * 1000); };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
