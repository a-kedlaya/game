// Every texture in the game is painted here at load time. No image files.
import { RNG, vnoise, clamp, lerp, TAU, PI, hash2 } from './util.js';
const THREE = window.THREE;
const mk = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export const KN = '"Anek Kannada","Noto Sans Kannada","Kannada Sangam MN",sans-serif';
export const LA = '"Overpass","Anek Kannada","Noto Sans Kannada","Kannada Sangam MN",sans-serif';

// ---- tileable noise ------------------------------------------------------------------------
const NS = 256;
export const N1 = new Float32Array(NS * NS), N2 = new Float32Array(NS * NS);
{
  for (let y = 0; y < NS; y++) for (let x = 0; x < NS; x++) {
    let a = 0, b = 0, am = .5, p = 4;
    for (let o = 0; o < 6; o++) { a += am * vnoise(x * p / NS, y * p / NS, p); b += am * vnoise(x * p / NS + 37 * p, y * p / NS + 91 * p, p); am *= .5; p *= 2; }
    N1[y * NS + x] = a; N2[y * NS + x] = b;
  }
}
const n1 = (x, y) => N1[((y & 255) << 8) | (x & 255)], n2 = (x, y) => N2[((y & 255) << 8) | (x & 255)];

export function noiseTexture() {
  const d = new Uint8Array(NS * NS * 4);
  for (let y = 0; y < NS; y++) for (let x = 0; x < NS; x++) { const i = (y * NS + x) * 4; d[i] = n1(x, y) * 255; d[i + 1] = n2(x, y) * 255; d[i + 2] = hash2(x, y) * 255; d[i + 3] = vnoise(x / 32, y / 32, 8) * 255; }
  const t = new THREE.DataTexture(d, NS, NS); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// ---- painter: colour, height and mask canvases drawn together --------------------------------
class Painter {
  constructor(S) { this.S = S; this.cv = [mk(S), mk(S), mk(S)]; [this.a, this.h, this.m] = this.cv.map(c => c.getContext('2d', { willReadFrequently: true })); }
  // o: c colour, h height 0-255, r roughness, g glass, t tinted by building colour
  r(x, y, w, h, o) {
    if (o.c) { this.a.fillStyle = o.c; this.a.fillRect(x, y, w, h); }
    if (o.h !== undefined) { this.h.fillStyle = `rgb(${o.h},${o.h},${o.h})`; this.h.fillRect(x, y, w, h); }
    if (o.r !== undefined) { this.m.fillStyle = `rgb(${o.r * 255 | 0},${(o.g || 0) * 255 | 0},${(o.t || 0) * 255 | 0})`; this.m.fillRect(x, y, w, h); }
  }
  p(fn, o) {
    const go = (g, s) => { g.fillStyle = s; g.beginPath(); fn(g); g.fill(); };
    if (o.c) go(this.a, o.c); if (o.h !== undefined) go(this.h, `rgb(${o.h},${o.h},${o.h})`);
    if (o.r !== undefined) go(this.m, `rgb(${o.r * 255 | 0},${(o.g || 0) * 255 | 0},${(o.t || 0) * 255 | 0})`);
  }
  wash(x, y, w, h, c0, c1, vertical = true) { const g = this.a.createLinearGradient(x, y, vertical ? x : x + w, vertical ? y + h : y); g.addColorStop(0, c0); g.addColorStop(1, c1); this.a.fillStyle = g; this.a.fillRect(x, y, w, h); }
  // Pack into the texture arrays: albedo+tint and normal+rough+glass.
  pack(A, D, layer, out, grime = 1, bump = 2.2) {
    const S = this.S, a = this.a.getImageData(0, 0, S, S).data, h = this.h.getImageData(0, 0, S, S).data, m = this.m.getImageData(0, 0, S, S).data;
    const O = out, k = S / O, base = layer * O * O * 4, q = S * 4;
    for (let y = 0; y < O; y++) for (let x = 0; x < O; x++) {
      const sx = x * k, sy = y * k, i = (sy * S + sx) * 4, j = base + ((O - 1 - y) * O + x) * 4;
      const nz = .88 + .24 * n1(x * 2, y * 2) * grime + .06 * (hash2(x, y) - .5), st = 1 - grime * .16 * clamp(n2(x * 3, y >> 2) * 2.4 - 1.05);
      const f = nz * st;
      A[j] = clamp(a[i] * f, 0, 255); A[j + 1] = clamp(a[i + 1] * f, 0, 255); A[j + 2] = clamp(a[i + 2] * f * .995, 0, 255); A[j + 3] = m[i + 2];
      const xl = sy * q + ((sx - k + S) % S) * 4, xr = sy * q + ((sx + k) % S) * 4, yu = ((sy - k + S) % S) * q + sx * 4, yd = ((sy + k) % S) * q + sx * 4;
      const g = m[i + 1] > 127 ? 0 : 1;
      let nx = (h[xl] - h[xr]) / 255 * bump, ny = (h[yd] - h[yu]) / 255 * bump;
      if (g) { nx += (n1(x * 5, y * 5) - n1(x * 5 + 3, y * 5)) * .5; ny += (n1(x * 5, y * 5) - n1(x * 5, y * 5 + 3)) * .5; }
      const l = 1 / Math.hypot(nx, ny, 1);
      D[j] = (nx * l * .5 + .5) * 255; D[j + 1] = (ny * l * .5 + .5) * 255; D[j + 2] = clamp(m[i] * (g ? .9 + .2 * n2(x, y) : 1), 0, 255); D[j + 3] = m[i + 1];
    }
  }
}

const W0 = '#ece9e2', CON = '#a9a49a';
const wall = (p, x, y, s, c = W0, h = 128) => p.r(x, y, s, s, { c, h, r: .92, t: 1 });
function win(p, x, y, w, h, o = {}) {
  const f = o.f ?? 6, fr = o.frame || '#d9d4c8';
  p.r(x - f - 4, y - f - 4, w + 2 * f + 8, h + 2 * f + 8, { h: 96 });
  p.r(x - f, y - f, w + 2 * f, h + 2 * f, { c: fr, h: 150, r: .5, t: 0 });
  p.r(x, y, w, h, { c: '#20262b', h: 60, r: .07, g: 1 });
  const m = o.mull ?? 1; for (let i = 1; i <= m; i++) p.r(x + w * i / (m + 1) - 3, y, 6, h, { c: fr, h: 140, r: .5 });
  if (o.trans) p.r(x, y + h * o.trans - 3, w, 6, { c: fr, h: 140, r: .5 });
  if (o.grill) { const c = o.grill; for (let i = x + 7; i < x + w - 2; i += 14) p.r(i, y, 2, h, { c, h: 175, r: .5 }); for (let j = 1; j < 4; j++) p.r(x, y + h * j / 4, w, 2, { c, h: 175, r: .5 }); }
  if (o.sill !== 0) { p.r(x - f - 6, y + h + f, w + 2 * f + 12, 8, { c: '#bdb6a8', h: 215, r: .9 }); p.wash(x - f - 4, y + h + f + 8, w + 2 * f + 8, 60, 'rgba(70,60,48,.34)', 'rgba(70,60,48,0)'); }
}
function acUnit(p, x, y) {
  p.r(x, y, 62, 44, { c: '#d8d8d2', h: 235, r: .55 }); p.p(g => g.arc(x + 24, y + 22, 17, 0, TAU), { c: '#4a4d4e', h: 190, r: .6 });
  for (let i = 0; i < 5; i++) p.r(x + 6, y + 8 + i * 7, 36, 1.5, { c: '#9a9c9a', h: 220 }); p.r(x + 46, y + 6, 12, 32, { c: '#c4c4be', h: 228 });
  p.wash(x + 8, y + 44, 30, 70, 'rgba(60,54,44,.4)', 'rgba(60,54,44,0)'); p.r(x + 52, y + 44, 4, 60, { c: '#e8e6de', h: 190, r: .5 });
}
const pipe = (p, x, y, h, c = '#cfcbc0') => { p.r(x + 9, y, 5, h, { h: 104 }); p.wash(x + 9, y, 7, h, 'rgba(0,0,0,.25)', 'rgba(0,0,0,.25)'); p.r(x, y, 9, h, { c, h: 225, r: .5 }); for (let j = y + 30; j < y + h; j += 110) p.r(x - 3, j, 15, 7, { c: '#8d887c', h: 235 }); };

// Facade layers; each cell is one bay by one floor, four variations per layer.
const FACADE = [
  // 0 plastered house, grilled windows
  (p, x, y, i) => { wall(p, x, y, 256); if (i !== 2) win(p, x + 66, y + 84, 124, 104, { grill: i & 1 ? '#23282b' : '#e6e2d8', mull: 1, frame: i & 1 ? '#7b5136' : '#e4dfd2' }); else { win(p, x + 36, y + 84, 92, 104, { grill: '#2b2f33', frame: '#7b5136' }); win(p, x + 176, y + 78, 40, 44, { mull: 0, grill: '#2b2f33' }); } if (i === 1) acUnit(p, x + 188, y + 196); if (i === 3) pipe(p, x + 232, y, 256); },
  // 1 balcony door and window
  (p, x, y, i) => { wall(p, x, y, 256); const c = ['#6d4630', '#3f5d4a', '#e8e4da', '#54402f'][i]; p.r(x + 36, y + 56, 74, 200, { c: '#c9c2b2', h: 150, r: .8 }); p.r(x + 42, y + 62, 62, 194, { c, h: 90, r: .6 }); p.r(x + 50, y + 72, 46, 60, { c: '#20262b', h: 70, r: .08, g: 1 }); p.r(x + 50, y + 146, 46, 90, { c, h: 110, r: .6 }); p.r(x + 96, y + 150, 5, 14, { c: '#c9b26a', h: 200, r: .3 }); win(p, x + 144, y + 84, 82, 104, { grill: '#30353a', frame: c }); if (i === 2) acUnit(p, x + 150, y + 26); },
  // 2 old town shutters and mouldings
  (p, x, y, i) => { wall(p, x, y, 256, '#e6dfd0'); p.r(x, y + 6, 256, 12, { c: '#f2ede1', h: 215, r: .9, t: .6 }); p.r(x, y + 20, 256, 4, { h: 90, c: '#b9b09c', r: .9, t: .7 }); const s = ['#2f6b4f', '#38648c', '#7a4a2c', '#3c7a72'][i]; const ax = x + 70, aw = 116;
    p.p(g => { g.moveTo(ax - 12, y + 214); g.lineTo(ax - 12, y + 96); g.quadraticCurveTo(ax + aw / 2, y + 34, ax + aw + 12, y + 96); g.lineTo(ax + aw + 12, y + 214); }, { c: '#f1ecdf', h: 190, r: .85, t: .5 });
    p.p(g => { g.moveTo(ax, y + 206); g.lineTo(ax, y + 100); g.quadraticCurveTo(ax + aw / 2, y + 52, ax + aw, y + 100); g.lineTo(ax + aw, y + 206); }, { c: '#23282a', h: 70, r: .1, g: 1 });
    const op = i & 1; for (const k of [0, 1]) { const sx = op ? (k ? ax + aw - 26 : ax) : ax + k * aw / 2, sw = op ? 26 : aw / 2 - 2; p.r(sx, y + 104, sw, 102, { c: s, h: 150, r: .7 }); for (let j = 0; j < 9; j++) p.r(sx + 5, y + 111 + j * 11, sw - 10, 4, { c: 'rgba(0,0,0,.35)', h: 105 }); }
    p.r(ax - 18, y + 210, aw + 36, 9, { c: '#cfc7b4', h: 220, r: .9 }); p.wash(x + 20, y + 219, 216, 37, 'rgba(60,52,40,.35)', 'rgba(60,52,40,.05)'); if (i === 2) pipe(p, x + 14, y, 256, '#6b6f68'); },
  // 3 apartment sliding windows with colour band
  (p, x, y, i) => { wall(p, x, y, 256, '#efede8'); p.r(x, y + 206, 256, 50, { c: '#c9b9a4', h: 140, r: .9, t: .55 }); p.r(x + 116 - (i & 1) * 90, y + 72, 160 > 256 ? 160 : 118, 116, {}); win(p, x + 34, y + 74, 150, 110, { frame: '#f3f3f0', f: 5, mull: 2 }); win(p, x + 208, y + 74, 30, 38, { frame: '#f3f3f0', f: 4, mull: 0, sill: 0 }); if (i === 0) acUnit(p, x + 196, y + 140); if (i === 3) pipe(p, x + 242, y, 256); },
  // 4 recessed apartment balcony
  (p, x, y, i) => { wall(p, x, y, 256, '#ece8e0'); p.r(x + 22, y + 26, 212, 230, { c: '#4b4a47', h: 40, r: .9 }); p.wash(x + 22, y + 26, 212, 120, 'rgba(0,0,0,.65)', 'rgba(0,0,0,.05)'); p.r(x + 40, y + 66, 86, 170, { c: '#20262b', h: 30, r: .08, g: 1 }); p.r(x + 82, y + 66, 5, 170, { c: '#e3e1da', h: 44, r: .5 }); p.r(x + 146, y + 90, 66, 80, { c: '#20262b', h: 30, r: .08, g: 1 });
    if (i & 1) { const cl = ['#c9462f', '#2e6fa8', '#e7c14a', '#efeae0', '#3e8d5a', '#8a3a74']; for (let k = 0; k < 6; k++) p.r(x + 34 + k * 32, y + 92, 24, 44 + (k * 13) % 24, { c: cl[(k + i) % 6], h: 70, r: .95 }); p.r(x + 26, y + 90, 204, 2, { c: '#ddd', h: 80 }); }
    p.r(x + 16, y + 176, 224, 80, { c: '#d5cbbb', h: 205, r: .85, t: .75 }); for (let k = 0; k < 10; k++) p.r(x + 28 + k * 21, y + 188, 9, 52, { c: '#5a564e', h: 120, r: .8 }); p.r(x + 12, y + 170, 232, 8, { c: '#efebe2', h: 235, r: .7 }); },
  // 5 ribbon office
  (p, x, y, i) => { wall(p, x, y, 256, '#dcdad4'); p.r(x, y + 70, 256, 118, { c: '#1d2730', h: 70, r: .06, g: 1 }); for (let k = 0; k < 4; k++) p.r(x + k * 64, y + 70, 5, 118, { c: '#b9bcbc', h: 160, r: .35 }); p.r(x, y + 64, 256, 7, { c: '#c4c6c5', h: 190, r: .4 }); p.r(x, y + 187, 256, 8, { c: '#c4c6c5', h: 210, r: .4 }); for (let k = 0; k < 2; k++) p.r(x + k * 128, y, 2, 64, { c: '#a8a69e', h: 80 }); p.r(x, y + 226, 256, 2, { c: '#a8a69e', h: 90 }); if (i === 2) acUnit(p, x + 20, y + 202); },
  // 6 curtain wall
  (p, x, y, i) => { p.r(x, y, 256, 256, { c: '#16242c', h: 120, r: .04, g: 1 }); p.r(x, y + 206, 256, 50, { c: '#34505c', h: 118, r: .12, t: .5 }); for (let k = 0; k < 2; k++) p.r(x + k * 128, y, 5, 256, { c: '#8f9a9d', h: 190, r: .35 }); p.r(x, y, 256, 5, { c: '#8f9a9d', h: 185, r: .35 }); p.r(x, y + 203, 256, 4, { c: '#8f9a9d', h: 175, r: .35 }); if (i === 1) p.r(x + 5, y + 5, 123, 198, { c: '#1a2b34', r: .05, g: 1, h: 126 }); },
  // 7 curtain wall with fins
  (p, x, y, i) => { p.r(x, y, 256, 256, { c: '#1a2226', h: 90, r: .05, g: 1 }); p.r(x, y + 216, 256, 40, { c: '#e2e2de', h: 180, r: .5, t: .8 }); for (let k = 0; k < 4; k++) { p.r(x + k * 64 + 10, y, 10, 256, { c: '#eceae4', h: 245, r: .5, t: .6 }); p.wash(x + k * 64 + 20, y, 12, 216, 'rgba(0,0,0,.4)', 'rgba(0,0,0,.4)'); } },
  // 8 tiled commercial front
  (p, x, y, i) => { p.r(x, y, 256, 256, { c: '#d8cbb8', h: 130, r: .4, t: .8 }); for (let k = 0; k < 8; k++) { p.r(x + k * 32, y, 2, 256, { c: '#a59a88', h: 90, r: .8, t: .8 }); p.r(x, y + k * 32, 256, 2, { c: '#a59a88', h: 90, r: .8, t: .8 }); } win(p, x + 38, y + 72, 180, 110, { frame: '#3b3f42', mull: 2, trans: .3, sill: 0 }); if (i === 1) acUnit(p, x + 40, y + 198); if (i === 2) acUnit(p, x + 160, y + 198); },
  // 9 blank side wall with pipes and stains
  (p, x, y, i) => { wall(p, x, y, 256, '#dfdacf'); if (i === 0) { pipe(p, x + 60, y, 256); pipe(p, x + 84, y, 256, '#a9a698'); } if (i === 1) win(p, x + 110, y + 70, 44, 40, { mull: 0, grill: '#333' }); if (i === 2) { p.a.strokeStyle = 'rgba(70,62,50,.55)'; p.a.lineWidth = 1.5; p.a.beginPath(); p.a.moveTo(x + 40, y); for (let k = 0; k < 9; k++) p.a.lineTo(x + 40 + k * 14 + (k * 37 % 17), y + k * 30); p.a.stroke(); } p.wash(x, y, 256, 90, 'rgba(66,60,50,.30)', 'rgba(66,60,50,0)'); p.wash(x + 130 + i * 20, y, 40, 230, 'rgba(50,48,42,.32)', 'rgba(50,48,42,0)'); },
  // 10 half-built frame with exposed brick
  (p, x, y, i) => { p.r(x, y, 256, 256, { c: '#a8593c', h: 120, r: .95 }); for (let r = 0; r < 20; r++) { p.r(x, y + r * 13, 256, 2, { c: '#b7a894', h: 90, r: .95 }); for (let k = -1; k < 9; k++) { const bx = x + k * 32 + (r & 1) * 16, v = hash2(k + i * 9, r); if (bx >= x && bx < x + 255) p.r(bx, y + r * 13, 2, 13, { c: '#b7a894', h: 90 }); p.a.fillStyle = `rgba(${v > .5 ? '40,10,0' : '255,200,160'},${.18 * Math.abs(v - .5) * 2})`; p.a.fillRect(Math.max(x, bx + 2), y + r * 13 + 2, 30, 11); } }
    p.r(x, y, 26, 256, { c: CON, h: 190, r: .9 }); p.r(x, y, 256, 34, { c: CON, h: 195, r: .9 }); if (i !== 1) { p.r(x + 80, y + 84, 120, 130, { c: '#171513', h: 20, r: 1 }); p.r(x + 72, y + 74, 136, 12, { c: CON, h: 180, r: .9 }); } },
  // 11 dressed granite with tall windows
  (p, x, y, i) => { p.r(x, y, 256, 256, { c: '#cfc7ba', h: 140, r: .8 }); for (let r = 0; r < 8; r++) { p.r(x, y + r * 32, 256, 2, { c: '#8f887c', h: 80, r: .9 }); for (let k = 0; k < 4; k++) p.r(x + ((k * 64 + (r & 1) * 32) % 256), y + r * 32, 2, 32, { c: '#8f887c', h: 80, r: .9 }); } p.r(x + 74, y + 30, 108, 206, { c: '#e2dbcd', h: 205, r: .8 }); p.p(g => { g.moveTo(x + 88, y + 228); g.lineTo(x + 88, y + 84); g.arc(x + 128, y + 84, 40, PI, 0); g.lineTo(x + 168, y + 228); }, { c: '#1d2225', h: 50, r: .08, g: 1 }); p.r(x + 125, y + 44, 6, 184, { c: '#6a4c33', h: 120, r: .6 }); p.r(x + 88, y + 130, 80, 6, { c: '#6a4c33', h: 120, r: .6 }); p.r(x + 60, y + 236, 136, 12, { c: '#e2dbcd', h: 235, r: .8 }); },
  // 12 red heritage building
  (p, x, y, i) => { p.r(x, y, 256, 256, { c: '#a3392c', h: 128, r: .9 }); p.r(x, y, 256, 20, { c: '#eee5d2', h: 210, r: .85 }); p.r(x, y + 24, 256, 6, { c: '#eee5d2', h: 180, r: .85 }); p.r(x, y, 22, 256, { c: '#eee5d2', h: 200, r: .85 }); p.p(g => { g.moveTo(x + 72, y + 232); g.lineTo(x + 72, y + 100); g.arc(x + 138, y + 100, 66, PI, 0); g.lineTo(x + 204, y + 232); }, { c: '#eee5d2', h: 195, r: .85 }); p.p(g => { g.moveTo(x + 86, y + 232); g.lineTo(x + 86, y + 102); g.arc(x + 138, y + 102, 52, PI, 0); g.lineTo(x + 190, y + 232); }, { c: '#1f2325', h: 50, r: .08, g: 1 }); for (const k of [103, 138, 172]) p.r(x + k - 2, y + 54, 5, 178, { c: '#eee5d2', h: 120, r: .7 }); p.r(x + 86, y + 100, 104, 5, { c: '#eee5d2', h: 120, r: .7 }); p.r(x + 60, y + 232, 156, 10, { c: '#eee5d2', h: 230, r: .85 }); },
  // 13 tech campus panels
  (p, x, y, i) => { p.r(x, y, 256, 256, { c: '#e4e6e6', h: 150, r: .35, t: .7 }); p.r(x, y + 46, 256, 152, { c: '#15252b', h: 90, r: .05, g: 1 }); for (let k = 0; k < 2; k++) { p.r(x + k * 128, y, 2, 256, { c: '#9ea3a4', h: 80, r: .5 }); p.r(x + k * 128 + 62, y + 46, 4, 152, { c: '#6f787b', h: 150, r: .35 }); } p.r(x, y + 196, 256, 6, { c: '#f4f5f4', h: 235, r: .35 }); p.r(x, y + 42, 256, 5, { c: '#aeb3b4', h: 200, r: .35 }); if (i === 1) p.r(x, y + 46, 128, 152, { c: '#c9d0d0', h: 140, r: .4, t: .8 }); },
  // 14 louvred podium
  (p, x, y) => { p.r(x, y, 256, 256, { c: '#1c1d1e', h: 30, r: .9 }); for (let k = 0; k < 11; k++) { p.r(x, y + 12 + k * 22, 256, 13, { c: '#c6c4bc', h: 210, r: .6, t: .7 }); p.r(x, y + 23 + k * 22, 256, 3, { c: '#7d7a72', h: 120, r: .7, t: .7 }); } p.r(x, y, 16, 256, { c: '#b9b6ae', h: 225, r: .7, t: .6 }); p.r(x, y, 256, 10, { c: '#b9b6ae', h: 225, r: .7, t: .6 }); },
  // 15 compound wall, painted dado, old posters
  (p, x, y, i, R) => { wall(p, x, y, 256, '#e9e3d6'); p.r(x, y, 256, 12, { c: '#cfc8b9', h: 220, r: .9 }); p.r(x, y + 150, 256, 106, { c: '#9c5a40', h: 132, r: .9 }); p.wash(x, y + 180, 256, 76, 'rgba(40,30,22,0)', 'rgba(40,30,22,.55)'); p.wash(x, y + 12, 256, 70, 'rgba(44,44,38,.4)', 'rgba(44,44,38,0)'); if (i === 1 || i === 2) for (let k = 0; k < 4; k++) { p.a.save(); p.a.translate(x + 30 + k * 54, y + 60 + R() * 14); p.a.rotate((R() - .5) * .08); p.a.fillStyle = ['#e6d9b0', '#d98f6a', '#c9d4c0', '#e3c04e'][(k + i) % 4]; p.a.fillRect(0, 0, 44, 62); p.a.fillStyle = 'rgba(40,30,30,.65)'; p.a.fillRect(5, 6, 34, 20); for (let q = 0; q < 4; q++) p.a.fillRect(5, 32 + q * 7, 34 - q * 5, 3); p.a.restore(); } },
];
export const F = { HOUSE: 0, BALC: 1, OLD: 2, APT: 3, APTB: 4, OFFICE: 5, CURTAIN: 6, FINS: 7, TILE: 8, SIDE: 9, BRICK: 10, GRANITE: 11, RED: 12, TECH: 13, LOUVRE: 14, WALL: 15, SHOP: 16 };

// Shopfronts: the glass mask marks the opening, which the shader fills with a room behind it.
const shopBase = p => { p.r(0, 0, 512, 512, { c: '#c9c3b6', h: 140, r: .85, t: .5 }); p.r(0, 0, 30, 512, { c: '#d9d3c6', h: 200, r: .85, t: .8 }); p.r(482, 0, 30, 512, { c: '#d9d3c6', h: 200, r: .85, t: .8 }); p.r(0, 492, 512, 20, { c: '#8f8a80', h: 230, r: .9 }); p.wash(0, 380, 30, 112, 'rgba(50,40,30,0)', 'rgba(50,40,30,.5)'); p.wash(482, 380, 30, 112, 'rgba(50,40,30,0)', 'rgba(50,40,30,.5)'); };
const shopOpen = (p, y0 = 128) => p.r(30, y0, 452, 492 - y0, { c: '#15120f', h: 20, r: .5, g: 1 });
const goods = (p, x, y, w, h, R, pal, size = 16) => { for (let i = x; i < x + w - 4;) { const q = size * (.6 + R() * .8), z = h * (.6 + R() * .4); p.r(i, y + h - z, q - 2, z, { c: R.pick(pal), h: 90 + R() * 80, r: .6 }); i += q; } };
const PAL = ['#d23b2e', '#e8b93a', '#2f7fb8', '#3b9a57', '#f1ede2', '#d9742a', '#8b3a86', '#5cb8c4', '#e35f7f'];
const shutter = (p, y0, y1, c) => { p.r(30, y0, 452, y1 - y0, { c, h: 120, r: .45 }); for (let y = y0; y < y1; y += 11) { p.r(30, y, 452, 4, { c: 'rgba(0,0,0,.28)', h: 70 }); p.r(30, y + 5, 452, 3, { c: 'rgba(255,255,255,.14)', h: 180 }); } p.r(30, y1 - 12, 452, 12, { c: '#5b5f60', h: 200, r: .4 }); };
const SHOPS = [
  (p, R) => { shopBase(p); shopOpen(p); p.r(30, 128, 452, 14, { c: '#7a746a', h: 170, r: .7 }); p.r(40, 372, 270, 120, { c: '#e6e2d8', h: 170, r: .4 }); p.r(48, 382, 254, 70, { c: '#2d3a3c', h: 120, r: .1 }); goods(p, 50, 392, 250, 54, R, PAL, 18); p.r(40, 366, 270, 8, { c: '#b9c4c4', h: 210, r: .15 }); },
  (p, R) => { shopBase(p); shutter(p, 128, 492, R.pick(['#5e7f8c', '#4c7a5a', '#8b8f8e', '#a3653c'])); p.a.fillStyle = 'rgba(255,255,255,.75)'; p.a.font = `700 44px ${KN}`; p.a.textAlign = 'center'; p.a.fillText('ಇಲ್ಲಿ ಗಾಡಿ', 256, 290); p.a.fillText('ನಿಲ್ಲಿಸಬೇಡಿ', 256, 340); p.a.font = `700 26px ${LA}`; p.a.fillText('NO PARKING', 256, 384); },
  (p, R) => { shopBase(p); shopOpen(p); shutter(p, 128, 214, '#5c86a0'); for (let k = 0; k < 9; k++) { const x = 44 + k * 49; p.r(x, 214, 4, 120, { c: '#ddd', h: 200, r: .6 }); for (let q = 0; q < 6; q++) p.r(x - 9, 218 + q * 19, 22, 17, { c: R.pick(PAL), h: 190, r: .35 }); } for (let k = 0; k < 4; k++) p.r(38 + k * 74, 424, 66, 68, { c: R.pick(['#c8b48a', '#b89c6c', '#d8cdb0']), h: 200, r: .95 }); },
  (p, R) => { shopBase(p); p.r(30, 100, 452, 392, { c: '#141a1d', h: 80, r: .06, g: 1 }); for (const x of [30, 176, 322, 470]) p.r(x, 100, 12, 392, { c: '#c9cccc', h: 200, r: .3 }); p.r(30, 100, 452, 12, { c: '#c9cccc', h: 200, r: .3 }); p.r(30, 474, 452, 18, { c: '#8a8d8d', h: 200, r: .4 }); p.r(304, 300, 8, 70, { c: '#e8e8e8', h: 230, r: .2 }); p.r(54, 250, 108, 44, { c: '#d8452f', h: 100, r: .5 }); p.a.fillStyle = '#fff'; p.a.font = `800 30px ${LA}`; p.a.textAlign = 'center'; p.a.fillText('SALE', 108, 283); },
  (p, R) => { shopBase(p); shopOpen(p, 110); p.r(30, 110, 452, 40, { c: '#d9d5ca', h: 180, r: .6 }); p.r(30, 398, 452, 94, { c: '#c7ccce', h: 190, r: .25 }); p.r(30, 392, 452, 9, { c: '#eceeee', h: 230, r: .15 }); for (let k = 0; k < 5; k++) p.r(60 + k * 82, 352, 44, 42, { c: '#b9bfc2', h: 210, r: .2 }); },
  (p, R) => { shopBase(p); shopOpen(p, 120); for (const x of [30, 252, 470]) p.r(x, 120, 12, 372, { c: '#f1f1ee', h: 190, r: .4 }); p.r(30, 392, 222, 100, { c: '#f3f3f0', h: 190, r: .35 }); p.r(120, 406, 40, 70, { c: '#1f9a57', h: 200, r: .4 }); p.r(105, 426, 70, 28, { c: '#1f9a57', h: 200, r: .4 }); p.r(30, 386, 222, 8, { c: '#cfe3e0', h: 225, r: .1 }); },
];
// Back walls seen inside the shops.
const BACK = [
  (g, R) => { g.fillStyle = '#8b7a5e'; g.fillRect(0, 0, 512, 512); for (let r = 0; r < 7; r++) { const y = 20 + r * 70; for (let x = 6; x < 506;) { const w = 14 + R() * 26, h = 34 + R() * 24; g.fillStyle = R.pick(PAL); g.fillRect(x, y + 60 - h, w - 2, h); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x + 3, y + 66 - h, w - 8, 8); x += w; } g.fillStyle = '#4a3a28'; g.fillRect(0, y + 60, 512, 8); } },
  (g, R) => { g.fillStyle = '#efe6d2'; g.fillRect(0, 0, 512, 512); for (let c = 0; c < 6; c++) for (let r = 0; r < 14; r++) { g.fillStyle = `hsl(${R.i(0, 360)},${R.i(45, 80)}%,${R.i(32, 62)}%)`; g.fillRect(8 + c * 84, 16 + r * 35, 74, 29); g.fillStyle = 'rgba(255,215,90,.75)'; g.fillRect(8 + c * 84, 34 + r * 35, 74, 4); } },
  (g, R) => { g.fillStyle = '#dfe9ef'; g.fillRect(0, 0, 512, 512); for (let c = 0; c < 4; c++) { g.fillStyle = `hsl(${R.i(180, 330)},70%,48%)`; g.fillRect(10 + c * 126, 20, 116, 190); g.fillStyle = '#111'; g.fillRect(44 + c * 126, 56, 48, 96); g.fillStyle = '#fff'; g.fillRect(48 + c * 126, 62, 40, 80); } for (let c = 0; c < 14; c++) for (let r = 0; r < 4; r++) { g.fillStyle = R.pick(['#1c1c1f', '#3a3f52', '#c7ccd2', '#7b2f3a']); g.fillRect(12 + c * 36, 240 + r * 62, 24, 46); } },
  (g, R) => { g.fillStyle = '#e9d7b2'; g.fillRect(0, 0, 512, 512); for (let r = 0; r < 5; r++) { g.fillStyle = '#7a5a38'; g.fillRect(0, 92 + r * 96, 512, 10); for (let c = 0; c < 11; c++) { g.fillStyle = R.pick(['#c98a3e', '#a9632a', '#e0b45e', '#8a4b24', '#e9c99a', '#c94a4a']); g.beginPath(); g.ellipse(28 + c * 46, 76 + r * 96, 20, 15, 0, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,240,200,.35)'; g.beginPath(); g.ellipse(24 + c * 46, 70 + r * 96, 9, 5, 0, 0, TAU); g.fill(); } } },
  (g, R) => { g.fillStyle = '#f4f7f6'; g.fillRect(0, 0, 512, 512); for (let r = 0; r < 10; r++) { for (let x = 4; x < 508;) { const w = 9 + R() * 16; g.fillStyle = R.pick(['#ffffff', '#cfe4f2', '#f4d6d6', '#d6efd9', '#f2e6b8', '#9cc3e6']); g.fillRect(x, 14 + r * 50, w - 2, 32); g.fillStyle = R.pick(['#c33', '#26a', '#2a6']); g.fillRect(x, 24 + r * 50, w - 2, 5); x += w; } g.fillStyle = '#b8c4c2'; g.fillRect(0, 46 + r * 50, 512, 5); } },
  (g, R) => { g.fillStyle = '#d9d2c2'; g.fillRect(0, 0, 512, 512); for (let y = 0; y < 512; y += 32) { g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(0, y, 512, 2); g.fillRect(y, 0, 2, 512); } g.fillStyle = '#5b1f1a'; g.fillRect(40, 30, 432, 130); g.fillStyle = '#ffe9a8'; g.font = `700 24px ${KN}`; ['ಇಡ್ಲಿ ವಡೆ', 'ಮಸಾಲೆ ದೋಸೆ', 'ಕಾಫಿ', 'ಚೌ ಚೌ ಭಾತ್', 'ಪೂರಿ', 'ಕೇಸರಿ ಭಾತ್'].forEach((t, i) => g.fillText(t, 60 + (i % 2) * 210, 68 + (i >> 1) * 36)); g.fillStyle = '#aeb6b8'; g.fillRect(0, 300, 512, 212); for (let c = 0; c < 6; c++) { g.fillStyle = '#8b9497'; g.beginPath(); g.ellipse(50 + c * 84, 290, 34, 26, 0, 0, TAU); g.fill(); g.fillStyle = '#dfe6e8'; g.beginPath(); g.ellipse(44 + c * 84, 280, 20, 9, 0, 0, TAU); g.fill(); } },
  (g, R) => { g.fillStyle = '#7f8586'; g.fillRect(0, 0, 512, 512); for (let c = 0; c < 9; c++) for (let r = 0; r < 4; r++) { g.fillStyle = `hsl(${R.i(0, 360)},60%,50%)`; g.fillRect(10 + c * 56, 24 + r * 74, 44, 52); g.fillStyle = '#ddd'; g.fillRect(10 + c * 56, 24 + r * 74, 44, 8); } for (let k = 0; k < 22; k++) { g.fillStyle = R.pick(['#c9c9c4', '#8f9a9c', '#d8a93a', '#333']); g.fillRect(8 + k * 23, 330 + R() * 40, 10, 182); } },
  (g, R) => { g.fillStyle = '#cfd9d2'; g.fillRect(0, 0, 512, 512); g.fillStyle = '#fff'; g.fillRect(30, 40, 200, 140); g.fillStyle = '#2f6f9a'; g.fillRect(40, 50, 180, 24); for (let k = 0; k < 5; k++) { g.fillStyle = '#9aa7ad'; g.fillRect(44, 90 + k * 16, 170 - k * 18, 6); } for (let r = 0; r < 5; r++) for (let x = 262; x < 500;) { const w = 7 + R() * 9; g.fillStyle = `hsl(${R.i(0, 360)},50%,45%)`; g.fillRect(x, 34 + r * 90, w - 1, 70); x += w; } for (let r = 0; r < 5; r++) { g.fillStyle = '#6d5236'; g.fillRect(256, 104 + r * 90, 250, 8); } g.fillStyle = '#7a5a3c'; g.fillRect(20, 330, 220, 182); },
];

const arrayTex = (d, S, n, srgb) => { const t = new THREE.DataArrayTexture(d, S, S, n); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };

export async function facadeTextures(out, tick) {
  const S = 512, n = FACADE.length + SHOPS.length, A = new Uint8Array(out * out * 4 * n), D = new Uint8Array(out * out * 4 * n), p = new Painter(S), R = RNG(11);
  for (let l = 0; l < n; l++) {
    if (l < FACADE.length) for (let i = 0; i < 4; i++) FACADE[l](p, (i & 1) * 256, (i >> 1) * 256, i, R); else SHOPS[l - FACADE.length](p, R);
    p.pack(A, D, l, out, l === 6 || l === 7 || l === 13 ? .25 : 1, l === 6 ? 1.2 : 2.4);
    if (l % 3 === 2) await tick();
  }
  const B = new Uint8Array(256 * 256 * 4 * BACK.length), c = mk(512), g = c.getContext('2d'), c2 = mk(256), g2 = c2.getContext('2d', { willReadFrequently: true });
  for (let l = 0; l < BACK.length; l++) { BACK[l](g, R); g2.drawImage(c, 0, 0, 256, 256); const d = g2.getImageData(0, 0, 256, 256).data; for (let y = 0; y < 256; y++) B.set(d.subarray((255 - y) * 1024, (256 - y) * 1024), (l * 65536 + y * 256) * 4); }
  return { albedo: arrayTex(A, out, n, true), data: arrayTex(D, out, n), back: arrayTex(B, 256, BACK.length, true) };
}

// ---- ground ---------------------------------------------------------------------------------
export const GR = { ASPHALT: 0, PAVER: 1, DIRT: 2, GRASS: 3, CONC: 4, SLAB: 5, KERB: 6, PLAZA: 7 };
export async function groundTextures(S, tick) {
  const n = 8, A = new Uint8Array(S * S * 4 * n), D = new Uint8Array(S * S * 4 * n), H = new Float32Array(S * S), k = 512 / S, R = RNG(5);
  const put = (l, fn, bump) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const c = fn(x * k, y * k, x, y), j = (l * S * S + y * S + x) * 4; A[j] = clamp(c[0], 0, 255); A[j + 1] = clamp(c[1], 0, 255); A[j + 2] = clamp(c[2], 0, 255); A[j + 3] = clamp(c[3], 0, 1) * 255; H[y * S + x] = c[3]; D[j + 2] = clamp(c[4], 0, 1) * 255; D[j + 3] = 255; }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const j = (l * S * S + y * S + x) * 4, xl = y * S + ((x + S - 1) % S), xr = y * S + ((x + 1) % S), yu = ((y + S - 1) % S) * S + x, yd = ((y + 1) % S) * S + x; const nx = (H[xl] - H[xr]) * bump, ny = (H[yu] - H[yd]) * bump, q = 1 / Math.hypot(nx, ny, 1); D[j] = (nx * q * .5 + .5) * 255; D[j + 1] = (ny * q * .5 + .5) * 255; }
  };
  const f = (x, y) => n1(x / 2, y / 2), fine = (x, y) => hash2(x, y);
  put(0, (x, y, i, j) => { const s = fine(i, j), a = f(x, y), st = s > .9 ? 26 : s < .12 ? -14 : 0, b = 104 + (a - .5) * 30 + (s - .5) * 24 + st; return [b, b * .975, b * .93, .5 + (s - .5) * .7 + (a - .5) * .4, .86 + (a - .5) * .2]; }, 1.5); await tick();
  put(1, (x, y, i, j) => { const row = Math.floor(y / 32), ox = (row & 1) * 32, cx = Math.floor((x + ox) / 64), u = ((x + ox) % 64), v = y % 32, g = Math.min(u, 64 - u, v, 32 - v), e = g < 1.6 ? 0 : 1, t = hash2(cx & 7, row & 15), c = t > .55 ? [150, 96, 78] : t > .2 ? [140, 132, 120] : [128, 88, 74], m = .82 + f(x, y) * .3 + (fine(i, j) - .5) * .12, h = e * (.55 + (t - .5) * .25); return e ? [c[0] * m, c[1] * m, c[2] * m, h, .88] : [70, 62, 54, .1, .95]; }, 2.2); await tick();
  put(2, (x, y, i, j) => { const a = f(x, y), b = n2(x, y), s = fine(i, j), peb = s > .965 ? 40 : 0, m = .75 + a * .5; return [146 * m + peb, 98 * m + peb, 66 * m + peb, .3 + a * .5 + (peb ? .3 : 0) + (b - .5) * .3, .97]; }, 2.4);
  const lawn = (() => { // grass drawn blade by blade, dark underneath and lighter on top
    const c = mk(S), g = c.getContext('2d', { willReadFrequently: true }), q = RNG(9), z = S / 512, n = 15000; g.fillStyle = '#1d2b0e'; g.fillRect(0, 0, S, S); g.lineCap = 'round';
    for (let i = 0; i < n; i++) { const v = .34 + .66 * i / n, x = q() * S, y = q() * S, a = q() * TAU, L = q.f(8, 21) * z, b = q.f(-.45, .45) * L, dx = Math.sin(a) * L, dy = Math.cos(a) * L, c = q() < .09 ? [156, 142, 78] : [q.f(58, 98), q.f(100, 140), q.f(26, 48)]; g.strokeStyle = `rgb(${c.map(k => k * v | 0).join()})`; g.lineWidth = q.f(.9, 2.1) * z; for (const ox of x < 24 ? [0, S] : x > S - 24 ? [0, -S] : [0]) for (const oy of y < 24 ? [0, S] : y > S - 24 ? [0, -S] : [0]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + dx * .5 - dy / L * b * .4, y + oy + dy * .5 + dx / L * b * .4, x + ox + dx, y + oy + dy); g.stroke(); } }
    return g.getImageData(0, 0, S, S).data;
  })();
  put(3, (x, y, i, j) => { const o = (j * S + i) * 4, r = lawn[o], e = lawn[o + 1], l = lawn[o + 2], u = (r + e + l) / 3, dry = clamp((n2(x, y) - .55) * 4) * .7; return [lerp(r, u * 1.5, dry), lerp(e, u * 1.28, dry), lerp(l, u * .7, dry), u / 95, .95]; }, 1.7); await tick();
  put(4, (x, y, i, j) => { const a = f(x, y), s = fine(i, j), g = (x % 256 < 2.5 || y % 256 < 2.5) ? 0 : 1, m = (.84 + a * .3 + (s - .5) * .06) * (g ? 1 : .5); return [158 * m, 153 * m, 143 * m, g * .6 + a * .12, .88]; }, 1.6);
  put(5, (x, y, i, j) => { const row = Math.floor(y / 128), ox = (row & 1) * 96, cx = Math.floor((x + ox) / 171), u = (x + ox) % 171, v = y % 128, g = Math.min(u, 171 - u, v, 128 - v), e = g < 2.6 ? 0 : 1, t = hash2(cx, row), m = (.72 + t * .3) * (.8 + f(x, y) * .4) + (fine(i, j) - .5) * .1; return e ? [150 * m, 146 * m, 140 * m, .5 + (t - .5) * .4 + f(x, y) * .1, .8] : [44, 38, 32, 0, .95]; }, 2.6); await tick();
  put(6, (x, y, i, j) => { const a = f(x, y), s = fine(i, j), m = .82 + a * .34 + (s - .5) * .08; return [214 * m, 210 * m, 200 * m, .5 + a * .2 + (s - .5) * .1, .86]; }, 1.2);
  put(7, (x, y, i, j) => { const u = x % 128, v = y % 128, g = Math.min(u, 128 - u, v, 128 - v), e = g < 1.6 ? 0 : 1, t = hash2(Math.floor(x / 128), Math.floor(y / 128)), m = .84 + t * .14 + f(x, y) * .16 + (fine(i, j) - .5) * .1; return e ? [184 * m, 172 * m, 154 * m, .6, .55] : [96, 88, 78, .3, .9]; }, 1.4); await tick();
  return { albedo: arrayTex(A, S, n, true), data: arrayTex(D, S, n) };
}

// ---- signs ----------------------------------------------------------------------------------
// kannada, english, shop interior, background, text colour
export const SIGNS = [
  ['ಮಲ್ಲಿಗೆ ದರ್ಶಿನಿ', 'Mallige Darshini · Pure Veg', 5, '#b3261e', '#fff3c4'], ['ತುಂಗಾ ಮೆಡಿಕಲ್ಸ್', 'Tunga Medicals', 4, '#0f7a4a', '#ffffff'], ['ಕಾಮನಬಿಲ್ಲು ಬಣ್ಣಗಳು', 'Kamanabillu Paints & Hardware', 6, '#f3c613', '#7a1420'], ['ಹೊನ್ನಾರು ಜ್ಯುವೆಲರ್ಸ್', 'Honnaru Jewellers', 1, '#4a0f22', '#ffd772'],
  ['ಪುಸ್ತಕ ಮನೆ', 'Pustaka Mane · Books', 7, '#f4ecd8', '#1f3f74'], ['ಬೆಣ್ಣೆ ಬೇಕರಿ', 'Benne Bakery & Condiments', 3, '#ffcf3f', '#8a1f16'], ['ಸಿಹಿ ಕಹಿ ಸ್ವೀಟ್ಸ್', 'Sihi Kahi Sweets', 3, '#d9348a', '#fff6d8'], ['ನವಿಲು ಸಿಲ್ಕ್ಸ್', 'Navilu Silks & Sarees', 1, '#0d5a6c', '#ffe08a'],
  ['ಜಿಂಕೆ ಮೊಬೈಲ್ಸ್', 'Jinke Mobiles · Sales & Service', 2, '#f26a1b', '#ffffff'], ['ಬಿರಿಯಾನಿ ಅಡ್ಡ', 'Biryani Adda', 5, '#1c1c1c', '#ffb52e'], ['ಹಸಿರು ತರಕಾರಿ', 'Hasiru Fruits & Vegetables', 0, '#2c8a3c', '#fdf7c9'], ['ಕೆಂಪು ಚಹಾ', 'Kempu Chaha · Tea & Coffee', 5, '#7c1d12', '#ffe9c9'],
  ['ಗಾಳಿಪಟ ಟ್ರಾವೆಲ್ಸ್', 'Gaalipata Tours & Travels', 7, '#1556a8', '#ffe94d'], ['ಅಕ್ಕನ ಅಡುಗೆ', "Akka's Kitchen · Since 1996", 5, '#f7f1e1', '#b3261e'], ['ಮಿಂಚು ಎಲೆಕ್ಟ್ರಿಕಲ್ಸ್', 'Minchu Electricals', 6, '#17307a', '#fff04a'], ['ಚುಕ್ಕಿ ಸ್ಟುಡಿಯೋ', 'Chukki Photo Studio', 7, '#3a1a5c', '#ffd9f0'],
  ['ಗಿಣಿ ಫ್ಯಾಶನ್ಸ್', 'Gini Fashions', 1, '#e8f0ea', '#0c8a4e'], ['ಕಡಲೆ ಪ್ರಾವಿಷನ್ ಸ್ಟೋರ್', 'Kadale Provision Store', 0, '#c43c1c', '#fff8d9'], ['ಹಕ್ಕಿ ಟೈರ್ಸ್', 'Hakki Tyres & Alignment', 6, '#ffd200', '#141414'], ['ನಗು ಡೆಂಟಲ್ ಕ್ಲಿನಿಕ್', 'Nagu Dental Clinic', 4, '#e6f6fb', '#0a6f9e'],
  ['ಸ್ಟಾರ್ಟ್‌ಅಪ್ ಪಿಜಿ', 'Startup PG · 3 Sharing · No Visitors', 7, '#fff3d0', '#c02a2a'], ['ದೋಸೆ ಲೋಕ', 'Dose Loka', 5, '#0f6e5a', '#ffe7a0'], ['ಕತ್ತರಿ ಸಲೂನ್', 'Kattari Salon', 7, '#222a35', '#f26d6d'], ['ಹಾಲು ಮೊಸರು', 'Haalu Mosaru · Milk & Curd', 0, '#dff0ff', '#14539a'],
  ['ಬೀಗದ ಅಂಗಡಿ', 'Beegada Angadi · Locks & Keys', 6, '#a8791b', '#ffffff'], ['ಚಪ್ಪಲಿ ಮನೆ', 'Chappali Mane Footwear', 1, '#8a1538', '#ffffff'], ['ಕೋಡ್ ಕ್ಲಾಸಸ್', 'Code Classes · Java in 7 Days', 7, '#0d1f3c', '#53e0a8'], ['ಸೈಬರ್ ಸೆಂಟರ್', 'Cyber Centre · Xerox · Rental Agreement', 7, '#f6f6f0', '#c21d1d'],
  ['ಎಳನೀರು', 'Elaneeru · Tender Coconut', 0, '#4f9a35', '#ffffff'], ['ವಾಚ್ ರಿಪೇರಿ', 'Watch Repair', 2, '#343434', '#f5d77a'], ['ಪಂಚರ್ ಶಾಪ್', 'Puncture Shop · 24 Hours', 6, '#f0b400', '#111111'], ['ಫಿಟ್ ಮಾಡಿ ಜಿಮ್', 'Fit Maadi Gym', 7, '#111418', '#ff5a36'],
  ['ಗೋಬಿ ಮಂಚೂರಿ', 'Gobi Corner', 5, '#d62816', '#fff16b'], ['ಚುಕ್ಕಾಣಿ ಡ್ರೈವಿಂಗ್ ಸ್ಕೂಲ್', 'Chukkani Driving School', 7, '#ffe14d', '#b0121b'], ['ಹೂವಿನ ಅಂಗಡಿ', 'Hoovina Angadi · Flowers', 0, '#f6dbe6', '#a01657'], ['ಮೀನು ಊಟ', 'Meenu Oota · Fish Meals', 5, '#064a68', '#ffe9b8'],
  ['ಕನ್ನಡಕ ಆಪ್ಟಿಕಲ್ಸ್', 'Kannadaka Opticals', 2, '#ffffff', '#1b3b8b'], ['ಮಳೆ ಛತ್ರಿ ಸ್ಟೋರ್ಸ್', 'Male Chhatri Stores', 1, '#2b4a8c', '#ffffff'], ['ರೂಟ್ ಆಕ್ಸೆಸ್ ಕೆಫೆ', 'Root Access Café', 5, '#17211b', '#8be38b'], ['ಬ್ರೂ ಕಾಲೋನಿ', 'Brew Colony Taproom', 5, '#2a1609', '#ffb347'],
  ['ಆಟೋ ಗ್ಯಾರೇಜ್', 'Auto Garage · Denting & Painting', 6, '#e4e0d4', '#1b6b3a'], ['ಇಸ್ತ್ರಿ ಅಂಗಡಿ', 'Istri Angadi · Ironing', 1, '#6a3d8f', '#ffffff'], ['ಸರ್ವರ್ ಡೌನ್ ಬಾರ್', 'Server Down Bar & Kitchen', 5, '#0c0c16', '#ff4f8b'], ['ನಮ್ಮ ಸೂಪರ್ ಬಜಾರ್', 'Namma Super Bazaar', 0, '#0f8f5b', '#ffef5e'],
  ['ಡಿಪಾಸಿಟ್ ರಿಯಲ್ಟರ್ಸ್', 'Deposit Realtors · 10 Months Only', 7, '#c6112b', '#ffffff'], ['ಐಸ್ ಕ್ಯಾಂಡಿ', 'Ice Candy & Juice', 3, '#22b5c9', '#ffffff'], ['ನಾಯಿ ಮರಿ ಪೆಟ್ಸ್', 'Naayi Mari Pets', 0, '#fff0b8', '#5a3310'], ['ಸಂಗೀತ ಶಾಲೆ', 'Sangeetha Shaale · Music School', 7, '#7a2a12', '#ffe3ac'],
];
const BOARDS = [
  (g, w, h) => { bg(g, w, h, '#c6112b', '#7d0a1c'); tx(g, '10 ತಿಂಗಳ ಅಡ್ವಾನ್ಸ್?', w / 2, 74, 46, '#fff', KN); tx(g, 'Swalpa adjust maadi.', w / 2, 142, 44, '#ffe26b'); tx(g, 'DEPOSIT REALTORS', w / 2, 214, 24, '#fff'); },
  (g, w, h) => { bg(g, w, h, '#0e3b52', '#1c7f93'); for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(190,235,240,${.25 + i * .08})`; g.fillRect(300 + i * 32, 200 - i * 24, 26, 60 + i * 24); } tx(g, 'BYTE BHAVAN', 28, 74, 44, '#fff', LA, 'left'); tx(g, '40,000 desks.', 28, 130, 34, '#aef0e2', LA, 'left'); tx(g, '12 parking spots.', 28, 172, 34, '#aef0e2', LA, 'left'); },
  (g, w, h) => { bg(g, w, h, '#3a1a0c', '#7a3d16'); g.fillStyle = '#c9ced1'; g.fillRect(382, 96, 74, 96); g.fillStyle = '#e8edf0'; g.fillRect(376, 90, 86, 12); g.fillStyle = '#8b5226'; g.beginPath(); g.ellipse(419, 92, 36, 9, 0, 0, TAU); g.fill(); tx(g, 'ಕೆಂಪು ಕಾಪಿ', 28, 92, 56, '#ffe3ac', KN, 'left'); tx(g, 'Debug after drinking.', 28, 160, 32, '#fff', LA, 'left'); tx(g, 'Filter coffee since forever', 28, 212, 20, '#e9c79b', LA, 'left'); },
  (g, w, h) => { bg(g, w, h, '#0a63b0', '#053a70'); tx(g, 'ನೀರು ಬೇಕಾ?', w / 2, 90, 64, '#fff', KN); tx(g, 'TANKER RAJA WATER SUPPLY', w / 2, 148, 28, '#ffe94d'); tx(g, 'Call before you shower', w / 2, 206, 28, '#cfe8ff'); },
  (g, w, h) => { bg(g, w, h, '#f7c600', '#f0a800'); tx(g, 'ಸಿಗ್ನಲ್‌ನಲ್ಲಿ ಇದ್ದೀರಾ?', w / 2, 86, 46, '#a50f1a', KN); tx(g, 'Enough time to learn Kannada.', w / 2, 146, 30, '#1c1c1c'); tx(g, 'KANNADA KALI CLASSES', w / 2, 210, 24, '#a50f1a'); },
  (g, w, h) => { bg(g, w, h, '#4f86a8', '#e9c49a'); g.fillStyle = '#f4f1ea'; for (const [x, t] of [[330, 60], [380, 30], [430, 74]]) { g.fillRect(x, t, 40, 200 - t); } g.fillStyle = '#fff'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(300 + i * 24, 206 + (i % 3) * 5, 18, 0, TAU); g.fill(); } tx(g, 'LAKE VIEW', 26, 82, 48, '#fff', LA, 'left'); tx(g, 'TOWERS', 26, 130, 48, '#fff', LA, 'left'); tx(g, 'Lake subject to availability', 26, 210, 20, '#1d2f3a', LA, 'left'); },
  (g, w, h) => { bg(g, w, h, '#5b2a86', '#2e1250'); tx(g, 'METRO PHASE 9', w / 2, 84, 48, '#fff'); tx(g, 'ಶೀಘ್ರದಲ್ಲೇ', w / 2, 146, 44, '#ffd84a', KN); tx(g, 'Opening soon · Estimate revised to 2061', w / 2, 208, 22, '#e2d2f5'); },
  (g, w, h) => { bg(g, w, h, '#f4f1ea', '#d8d2c4'); g.fillStyle = '#d02a1e'; g.beginPath(); g.arc(420, 124, 58, PI, 0); g.lineTo(478, 150); g.lineTo(362, 150); g.fill(); g.fillStyle = '#20262a'; g.fillRect(380, 118, 84, 30); tx(g, 'ಹೆಲ್ಮೆಟ್ ಹಾಕಿ', 26, 96, 48, '#15171a', KN, 'left'); tx(g, 'You only get one head.', 26, 152, 28, '#15171a', LA, 'left'); tx(g, 'City Traffic Awareness', 26, 212, 20, '#7a746a', LA, 'left'); },
];
function bg(g, w, h, a, b) { const q = g.createLinearGradient(0, 0, w, h); q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; g.fillRect(0, 0, w, h); }
function tx(g, s, x, y, size, c, font = LA, al = 'center', wt = 800, max = 0) { g.fillStyle = c; g.textAlign = al; g.textBaseline = 'alphabetic'; let z = size; g.font = `${wt} ${z}px ${font}`; const m = max || (al === 'center' ? g.canvas ? 480 : 480 : 460); const w = g.measureText(s).width; if (w > m) { z = z * m / w; g.font = `${wt} ${z}px ${font}`; } g.fillText(s, x, y); }

const canvasTex = (c, aniso = 4, srgb = true) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; };
const LOGOS = [['BYTE BHAVAN', '#0b2430', '#8ff0dc'], ['ShipIt Systems', '#14161a', '#ff7a45'], ['Legacy Code Pvt Ltd', '#1c2b4a', '#ffffff'], ['Infinite Standup', '#f2f2ee', '#c21d4a'], ['Kernel Panic Labs', '#081808', '#74f06a'], ['ಚಹಾ.ai', '#5a2408', '#ffd98a'], ['Tanker Raja & Co', '#0a4c8c', '#ffe94d'], ['NOTICE PERIOD', '#22123a', '#d9c2ff']];
// Atlas 2048x2304: 48 shop signs at 512x128, 8 billboards at 512x256, 8 rooftop names at 512x128.
const AH = 2304;
export function signTexture() {
  const c = mk(2048, AH), g = c.getContext('2d');
  LOGOS.forEach((l, i) => { g.save(); g.translate((i % 4) * 512, 2048 + (i >> 2) * 128); g.beginPath(); g.rect(0, 0, 512, 128); g.clip(); g.fillStyle = l[1]; g.fillRect(0, 0, 512, 128); tx(g, l[0], 256, 84, 60, l[2], LA, 'center', 900, 470); g.restore(); });
  SIGNS.forEach((s, i) => {
    g.save(); g.translate((i % 4) * 512, (i >> 2) * 128); g.beginPath(); g.rect(0, 0, 512, 128); g.clip();
    bg(g, 512, 128, s[3], s[3]); const q = g.createLinearGradient(0, 0, 0, 128); q.addColorStop(0, 'rgba(255,255,255,.14)'); q.addColorStop(1, 'rgba(0,0,0,.16)'); g.fillStyle = q; g.fillRect(0, 0, 512, 128);
    if (i % 3 === 0) { g.strokeStyle = s[4]; g.lineWidth = 5; g.strokeRect(7, 7, 498, 114); } if (i % 5 === 1) { g.fillStyle = s[4]; g.fillRect(0, 94, 512, 34); }
    tx(g, s[0], 256, 74, 62, s[4], KN, 'center', 800, 470); tx(g, s[1], 256, 113, 24, i % 5 === 1 ? s[3] : s[4], LA, 'center', 700, 480); g.restore();
  });
  BOARDS.forEach((f, i) => { g.save(); g.translate((i % 4) * 512, 1536 + (i >> 2) * 256); g.beginPath(); g.rect(0, 0, 512, 256); g.clip(); f(g, 512, 256); g.restore(); });
  return canvasTex(c, 8);
}
export const signUV = i => { const x = (i % 4) / 4, y = 1 - ((i >> 2) + 1) * 128 / AH; return [x, y, x + .25, y + 128 / AH]; };
export const logoUV = i => { const x = (i % 4) / 4, y = 1 - (2048 + ((i >> 2) + 1) * 128) / AH; return [x, y, x + .25, y + 128 / AH]; };
export const boardUV = i => { const x = (i % 4) / 4, y = 1 - (1536 + ((i >> 2) + 1) * 256) / AH; return [x, y, x + .25, y + 256 / AH]; };

// Road signs: 8 gantry boards 512x256 and 16 name plates 512x64.
export const PLACES = { majestic: ['ಮೆಜೆಸ್ಟಿಕ್', 'Majestic'], mg: ['ಎಂ.ಜಿ. ರಸ್ತೆ', 'M.G. Road'], indira: ['ಇಂದಿರಾನಗರ', 'Indiranagar'], kora: ['ಕೋರಮಂಗಲ', 'Koramangala'], silk: ['ಸಿಲ್ಕ್ ಬೋರ್ಡ್', 'Silk Board'], jaya: ['ಜಯನಗರ', 'Jayanagar'], basav: ['ಬಸವನಗುಡಿ', 'Basavanagudi'], malles: ['ಮಲ್ಲೇಶ್ವರಂ', 'Malleshwaram'], white: ['ವೈಟ್‌ಫೀಲ್ಡ್', 'Whitefield'], cubbon: ['ಕಬ್ಬನ್ ಪಾರ್ಕ್', 'Cubbon Park'], lal: ['ಲಾಲ್‌ಬಾಗ್', 'Lalbagh'], bell: ['ಬೆಳ್ಳಂದೂರು', 'Bellandur'], hsr: ['ಎಚ್.ಎಸ್.ಆರ್', 'HSR Layout'], vidhana: ['ವಿಧಾನ ಸೌಧ', 'Vidhana Soudha'], ring: ['ರಿಂಗ್ ರೋಡ್', 'Ring Road'], stadium: ['ಕ್ರೀಡಾಂಗಣ', 'Stadium'] };
const GANTRY = [[['majestic', '←'], ['mg', '↑']], [['silk', '↑'], ['kora', '→']], [['white', '→'], ['indira', '↑']], [['jaya', '←'], ['lal', '↑']], [['ring', '↑'], ['ring', '→']], [['cubbon', '↑'], ['vidhana', '←']], [['bell', '→'], ['hsr', '↑']], [['malles', '←'], ['majestic', '↑']]];
export function roadSignTexture() {
  const c = mk(1024, 2048), g = c.getContext('2d');
  GANTRY.forEach((rows, i) => { g.save(); g.translate((i % 2) * 512, (i >> 1) * 256); g.fillStyle = '#0b6b3f'; g.fillRect(0, 0, 512, 256); g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(10, 10, 492, 236); rows.forEach(([k, a], r) => { const y = 28 + r * 108; tx(g, PLACES[k][0], 40, y + 46, 46, '#fff', KN, 'left', 700, 330); tx(g, PLACES[k][1], 40, y + 88, 34, '#fff', LA, 'left', 800, 330); tx(g, a, 440, y + 78, 84, '#fff', LA, 'center', 900); }); g.fillStyle = '#fff'; g.fillRect(24, 126, 464, 4); g.restore(); });
  Object.values(PLACES).forEach((p, i) => { g.save(); g.translate((i % 2) * 512, 1024 + (i >> 1) * 64); g.fillStyle = '#5b2a86'; g.fillRect(0, 0, 512, 64); tx(g, p[0], 20, 46, 36, '#fff', KN, 'left', 700, 230); tx(g, p[1], 492, 44, 32, '#fff', LA, 'right', 800, 230); g.restore(); });
  // small plates: works board, stop, bus stop, police barricade
  const plate = (x, y, w, h, f) => { g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); f(); g.restore(); };
  plate(0, 1536, 512, 256, () => { for (let i = -2; i < 12; i++) { g.fillStyle = i & 1 ? '#f2c200' : '#1f4f9a'; g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64 + 64, 0); g.lineTo(i * 64, 256); g.lineTo(i * 64 - 64, 256); g.fill(); } g.fillStyle = '#f7f5ee'; g.fillRect(40, 44, 432, 168); tx(g, 'ಕಾಮಗಾರಿ ಪ್ರಗತಿಯಲ್ಲಿದೆ', 256, 110, 40, '#1f4f9a', KN, 'center', 800, 400); tx(g, 'WORK IN PROGRESS', 256, 158, 34, '#b01919'); tx(g, 'Inconvenience regretted (since 2017)', 256, 194, 20, '#333'); });
  plate(512, 1536, 512, 256, () => { g.fillStyle = '#f5c400'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#1a3f8a'; g.fillRect(0, 0, 512, 60); g.fillRect(0, 196, 512, 60); tx(g, 'ಸಂಚಾರ ಪೊಲೀಸ್', 256, 116, 48, '#1a3f8a', KN); tx(g, 'TRAFFIC POLICE', 256, 168, 42, '#1a3f8a'); tx(g, 'SLOW · ನಿಧಾನ', 256, 42, 32, '#fff'); });
  plate(0, 1792, 512, 256, () => { g.fillStyle = '#123c8c'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#fff'; g.fillRect(20, 20, 140, 140); g.fillStyle = '#123c8c'; g.fillRect(44, 44, 92, 72); g.fillStyle = '#fff'; g.fillRect(52, 52, 34, 30); g.fillRect(94, 52, 34, 30); g.fillStyle = '#123c8c'; g.beginPath(); g.arc(62, 126, 12, 0, TAU); g.arc(118, 126, 12, 0, TAU); g.fill(); tx(g, 'ಬಸ್ ನಿಲ್ದಾಣ', 184, 82, 48, '#fff', KN, 'left', 800, 310); tx(g, 'City Bus Stop', 184, 134, 36, '#ffe16b', LA, 'left', 800, 310); tx(g, '201 · 335E · 500D · 600', 256, 214, 34, '#fff'); });
  plate(512, 1792, 512, 256, () => { g.fillStyle = '#5b2a86'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#fff'; g.beginPath(); g.arc(120, 128, 76, 0, TAU); g.fill(); g.fillStyle = '#5b2a86'; tx(g, 'M', 120, 172, 120, '#5b2a86', LA, 'center', 900); tx(g, 'ಮೆಟ್ರೋ', 220, 118, 66, '#fff', KN, 'left', 800, 270); tx(g, 'Metro Station', 220, 176, 38, '#fff', LA, 'left', 800, 270); });
  return canvasTex(c, 8);
}
export const gantryUV = i => { const x = (i % 2) / 2, y = 1 - ((i >> 1) + 1) / 8; return [x, y, x + .5, y + 1 / 8]; };
export const placeUV = k => { const i = Object.keys(PLACES).indexOf(k), x = (i % 2) / 2, y = 1 - .5 - ((i >> 1) + 1) / 32; return [x, y, x + .5, y + 1 / 32]; };
export const plateUV = i => { const x = (i % 2) / 2, y = 1 - .75 - ((i >> 1) + 1) / 8; return [x, y, x + .5, y + 1 / 8]; };

// ---- leaves: four clusters: broad green, gulmohar, tabebuia, palm ------------------------------
export function leafTexture(S = 1024) {
  const c = mk(S), g = c.getContext('2d', { willReadFrequently: true }), R = RNG(77), q = S / 2;
  const cluster = (ox, oy, n, sz, col, twig) => {
    g.save(); g.translate(ox + q / 2, oy + q / 2); g.scale(q / 512, q / 512);
    g.strokeStyle = twig; g.lineCap = 'round';
    for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + R(); g.lineWidth = 5; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(Math.cos(a) * 90 + R.f(-30, 30), Math.sin(a) * 90 + R.f(-30, 30), Math.cos(a) * 190, Math.sin(a) * 190); g.stroke(); }
    for (let i = 0; i < n; i++) { const d = Math.sqrt(i / n), r = (1 - d) * 218 + 6, a = R() * TAU, s = sz * R.f(.7, 1.25), k = .5 + .5 * (1 - r / 240) + R.f(-.18, .22); const [h, sa, l] = col(R, r, a); g.save(); g.translate(Math.cos(a) * r * R.f(.86, 1.04), Math.sin(a) * r * R.f(.86, 1.04)); g.rotate(a + R.f(-1.1, 1.1)); g.fillStyle = `hsl(${h},${sa}%,${clamp(l * (.62 + k * .6), 4, 92)}%)`; g.beginPath(); g.ellipse(0, 0, s, s * .42, 0, 0, TAU); g.fill(); g.strokeStyle = 'rgba(255,255,210,.16)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-s * .9, 0); g.lineTo(s * .9, 0); g.stroke(); g.restore(); }
    g.restore();
  };
  cluster(0, 0, 1250, 12, R => [R.f(78, 108), R.f(32, 50), R.f(17, 33)], '#4a3a26');
  cluster(q, 0, 1700, 7.5, (R, r, a) => vnoise(Math.cos(a) * r / 46 + 20, Math.sin(a) * r / 46 + 20, 64) + R.f(-.16, .16) > .47 ? [R.f(6, 16), R.f(74, 90), R.f(40, 54)] : [R.f(86, 106), R.f(36, 50), R.f(18, 31)], '#4a3a26');
  cluster(0, q, 900, 13, R => R() < .88 ? [R.f(318, 338), R.f(52, 74), R.f(66, 82)] : [R.f(80, 100), 40, 34], '#6a5a4c');
  // palm frond
  g.save(); g.translate(q, q); g.strokeStyle = '#6b7a35'; g.lineWidth = 7 * S / 1024; const s = q / 512; g.beginPath(); g.moveTo(8 * s, 256 * s); g.lineTo(504 * s, 256 * s); g.stroke(); for (let i = 0; i < 52; i++) for (const k of [-1, 1]) { const x = 16 + i * 9.3, L = 190 * Math.sin(Math.min(1, (i + 6) / 40) * PI * .82) + 24; g.strokeStyle = `hsl(${R.f(76, 100)},${R.f(36, 50)}%,${R.f(20, 38)}%)`; g.lineWidth = 6 * s; g.beginPath(); g.moveTo(x * s, 256 * s); g.quadraticCurveTo((x + 34) * s, (256 + k * L * .55) * s, (x + 66) * s, (256 + k * L) * s); g.stroke(); } g.restore();
  const d = g.getImageData(0, 0, S, S), a = d.data, av = [[52, 66, 26], [92, 60, 26], [196, 122, 160], [70, 84, 34]], out = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, j = ((S - 1 - y) * S + x) * 4, m = av[(y >= q ? 2 : 0) + (x >= q ? 1 : 0)], k = a[i + 3] / 255; out[j] = lerp(m[0], a[i], k); out[j + 1] = lerp(m[1], a[i + 1], k); out[j + 2] = lerp(m[2], a[i + 2], k); out[j + 3] = a[i + 3]; }
  const t = new THREE.DataTexture(out, S, S); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.needsUpdate = true; return t;
}

// ---- road decals: 4x4 atlas of potholes, patches, covers and stains -----------------------------
export function decalTexture() {
  const S = 1024, c = mk(S), g = c.getContext('2d'), R = RNG(31), q = 256;
  const cell = (i, f) => { g.save(); g.translate((i % 4) * q, (i >> 2) * q); g.beginPath(); g.rect(2, 2, q - 4, q - 4); g.clip(); f(); g.restore(); };
  const blob = (r, rough, n = 26) => { g.beginPath(); for (let i = 0; i <= n; i++) { const a = i / n * TAU, k = r * (1 + (R() - .5) * rough); i ? g.lineTo(128 + Math.cos(a) * k, 128 + Math.sin(a) * k * .82) : g.moveTo(128 + Math.cos(a) * k, 128 + Math.sin(a) * k * .82); } g.closePath(); };
  for (let i = 0; i < 4; i++) cell(i, () => { blob(108, .28); g.fillStyle = 'rgba(48,44,40,.7)'; g.fill(); blob(92, .3); g.fillStyle = '#3a332c'; g.fill(); blob(70, .3); g.fillStyle = '#2a241f'; g.fill(); for (let k = 0; k < 190; k++) { const a = R() * TAU, r = Math.sqrt(R()) * 98, s = R.f(1.5, 6); g.fillStyle = R.pick(['#8b8378', '#6d655a', '#a39a8c', '#524a40']); g.beginPath(); g.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r * .82, s, 0, TAU); g.fill(); } blob(52, .3); g.fillStyle = i & 1 ? 'rgba(34,30,26,.92)' : 'rgba(92,72,52,.85)'; g.fill(); });
  for (let i = 4; i < 7; i++) cell(i, () => { g.fillStyle = `rgba(${i === 5 ? '92,90,86' : '26,26,27'},.82)`; g.save(); g.translate(128, 128); g.rotate(R.f(-.08, .08)); g.fillRect(-100, -74, 200, 148); g.strokeStyle = 'rgba(14,14,14,.9)'; g.lineWidth = 6; g.strokeRect(-100, -74, 200, 148); g.restore(); });
  cell(7, () => { g.fillStyle = '#3b3b3a'; g.beginPath(); g.arc(128, 128, 104, 0, TAU); g.fill(); g.strokeStyle = '#6a6966'; g.lineWidth = 9; g.stroke(); g.fillStyle = '#565552'; for (let x = 0; x < 9; x++) for (let y = 0; y < 9; y++) if (Math.hypot(x - 4, y - 4) < 4.2) g.fillRect(128 + (x - 4) * 21 - 6, 128 + (y - 4) * 21 - 6, 12, 12); });
  for (let i = 8; i < 11; i++) cell(i, () => { g.strokeStyle = 'rgba(16,15,14,.85)'; g.lineCap = 'round'; for (let k = 0; k < 5; k++) { let x = R.f(20, 236), y = R.f(20, 236), a = R() * TAU; g.lineWidth = R.f(1.5, 4.5); g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 26; s++) { a += R.f(-.7, .7); x += Math.cos(a) * 11; y += Math.sin(a) * 11; g.lineTo(x, y); } g.stroke(); } });
  cell(11, () => { const q = g.createRadialGradient(128, 128, 8, 128, 128, 118); q.addColorStop(0, 'rgba(8,8,9,.8)'); q.addColorStop(.5, 'rgba(10,10,12,.5)'); q.addColorStop(1, 'rgba(10,10,12,0)'); g.fillStyle = q; g.fillRect(0, 0, 256, 256); });
  cell(12, () => { for (let k = 0; k < 150; k++) { const a = R() * TAU, r = Math.sqrt(R()) * 116; g.save(); g.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); g.rotate(R() * TAU); g.fillStyle = `hsl(${R.f(26, 62)},${R.f(30, 55)}%,${R.f(20, 40)}%)`; g.beginPath(); g.ellipse(0, 0, R.f(2.4, 4.6), R.f(1, 2), 0, 0, TAU); g.fill(); g.restore(); } });
  cell(13, () => { for (let k = 0; k < 620; k++) { const a = R() * TAU, r = Math.sqrt(R()) * 118; g.fillStyle = `hsla(${R.f(318, 338)},${R.f(42, 62)}%,${R.f(64, 84)}%,.95)`; g.beginPath(); g.ellipse(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, R.f(1.6, 3), R.f(1, 1.9), a, 0, TAU); g.fill(); } });
  cell(14, () => { const q = g.createRadialGradient(128, 128, 20, 128, 128, 126); q.addColorStop(0, 'rgba(0,0,0,.78)'); q.addColorStop(.55, 'rgba(0,0,0,.45)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 256, 256); });
  cell(15, () => { g.fillStyle = '#f0ead8'; g.beginPath(); g.moveTo(128, 20); g.lineTo(196, 104); g.lineTo(150, 104); g.lineTo(150, 236); g.lineTo(106, 236); g.lineTo(106, 104); g.lineTo(60, 104); g.fill(); });
  return canvasTex(c, 4);
}
export const decalUV = i => { const x = (i % 4) / 4, y = 1 - ((i >> 2) + 1) / 4, e = 2 / 1024; return [x + e, y + e, x + .25 - e, y + .25 - e]; };

// 1024x512: top row cloth patterns (checks, stripes, print, blank), bottom row denim, two faces, spare
export function bodyTexture() {
  const c = mk(1024, 512), g = c.getContext('2d'), R = RNG(21), q = 256; g.fillStyle = '#fff'; g.fillRect(0, 0, 1024, 512);
  const at = (i, j, f) => { g.save(); g.translate(i * q, j * q); g.beginPath(); g.rect(0, 0, q, q); g.clip(); f(); g.restore(); };
  // rows are flipped on upload: canvas row 0 is the upper half of the texture (v .5-1)
  at(0, 0, () => { g.fillStyle = '#8d8d8d'; g.fillRect(0, 0, q, q); for (let i = 0; i < 9000; i++) { const v = 110 + R() * 110; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.fillRect(R() * q, R() * q, 1.4, 5); } });
  for (const f of [0, 1]) at(1 + f, 0, () => { // face, chin at the bottom
    g.fillStyle = '#f3efe9'; g.fillRect(0, 0, q, q); const w = g.createRadialGradient(128, 140, 30, 128, 130, 150); w.addColorStop(0, 'rgba(255,255,255,.5)'); w.addColorStop(1, 'rgba(120,80,60,.35)'); g.fillStyle = w; g.fillRect(0, 0, q, q);
    for (const s of [-1, 1]) { const x = 128 + s * 40; g.fillStyle = 'rgba(70,35,25,.38)'; g.beginPath(); g.ellipse(x, 104, 28, 17, 0, 0, TAU); g.fill(); g.fillStyle = '#fbfaf6'; g.beginPath(); g.ellipse(x, 108, 17, 8.5, 0, 0, TAU); g.fill(); g.fillStyle = '#20120c'; g.beginPath(); g.arc(x, 108, 7.8, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.fillRect(x + 1, 103, 3, 3); g.strokeStyle = '#1b0f0a'; g.lineWidth = f ? 5 : 3.4; g.beginPath(); g.ellipse(x, 107, 18, 9.5, 0, PI * 1.05, PI * 1.95); g.stroke(); g.lineWidth = f ? 5 : 8.5; g.beginPath(); g.moveTo(x - s * 17, 84); g.quadraticCurveTo(x + s * 4, 73, x + s * 24, 86); g.stroke(); }
    g.fillStyle = 'rgba(90,45,30,.30)'; g.beginPath(); g.moveTo(121, 96); g.lineTo(112, 150); g.lineTo(144, 150); g.lineTo(135, 96); g.fill(); g.fillStyle = 'rgba(50,22,15,.55)'; g.beginPath(); g.ellipse(119, 152, 5, 3, 0, 0, TAU); g.ellipse(137, 152, 5, 3, 0, 0, TAU); g.fill();
    g.fillStyle = f ? '#a8434a' : '#b27566'; g.beginPath(); g.moveTo(101, 184); g.quadraticCurveTo(116, 175, 128, 179); g.quadraticCurveTo(140, 175, 155, 184); g.quadraticCurveTo(128, 201, 101, 184); g.fill(); g.strokeStyle = 'rgba(50,15,12,.75)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(101, 184); g.quadraticCurveTo(128, 188, 155, 184); g.stroke();
    if (f) { g.fillStyle = '#9c1322'; g.beginPath(); g.arc(128, 74, 5.5, 0, TAU); g.fill(); } else { g.fillStyle = 'rgba(26,18,14,.86)'; g.beginPath(); g.moveTo(94, 176); g.quadraticCurveTo(128, 154, 162, 176); g.quadraticCurveTo(146, 170, 128, 171); g.quadraticCurveTo(110, 170, 94, 176); g.fill(); g.fillStyle = 'rgba(40,30,26,.20)'; g.beginPath(); g.ellipse(128, 206, 66, 40, 0, 0, TAU); g.fill(); }
  });
  at(0, 1, () => { g.fillStyle = '#e9e9e9'; g.fillRect(0, 0, q, q); for (let i = 0; i < q; i += 32) { g.fillStyle = 'rgba(20,20,24,.62)'; g.fillRect(i, 0, 12, q); g.fillRect(0, i, q, 12); g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(i + 20, 0, 3, q); g.fillRect(0, i + 20, q, 3); } });
  at(1, 1, () => { g.fillStyle = '#000'; g.fillRect(0, 0, q, q); g.fillStyle = '#fff'; for (let i = 0; i < q; i += 32) g.fillRect(0, i, q, 14); });
  at(2, 1, () => { g.fillStyle = '#d2d2d2'; g.fillRect(0, 0, q, q); for (let i = 0; i < 40; i++) { g.save(); g.translate(R() * q, R() * q); g.rotate(R() * TAU); g.fillStyle = i & 1 ? '#fff' : '#707070'; for (let k = 0; k < 5; k++) { g.rotate(TAU / 5); g.beginPath(); g.ellipse(8, 0, 8, 4, 0, 0, TAU); g.fill(); } g.restore(); } });
  return canvasTex(c, 4);
}
export function glowTexture() {
  const c = mk(128), g = c.getContext('2d'), q = g.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(.12, 'rgba(255,255,255,.62)'); q.addColorStop(.35, 'rgba(255,255,255,.17)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); return canvasTex(c, 1);
}
export { mk as canvas, tx as drawText, canvasTex };
