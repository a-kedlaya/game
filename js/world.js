// City layout. Streets are laid out on an uneven grid, then bent by a smooth warp so nothing runs dead straight.
// "Logical" coordinates are before the warp, "world" coordinates are after it. x is east, z is south, 1 unit = 1 m.
import { RNG, Grid, clamp, lerp, sstep, hyp, PI, TAU, hash2 } from './util.js';

const S = Math.sin, C = Math.cos;
export const warp = (x, z) => [x + 22 * S(z * .0063 + .7) + 8 * S(z * .0151 + 2.1 + x * .0017), z + 20 * S(x * .0059 + 1.9) + 7 * S(x * .0149 + .4 + z * .0013)];
export function unwarp(X, Z) { let x = X, z = Z; for (let i = 0; i < 7; i++) { const w = warp(x, z); x += X - w[0]; z += Z - w[1]; } return [x, z]; }

// Gentle hills, flat around the lake. The same formula is in the shaders (see materials.js).
const LAKE_W = warp(632, 215);
const roll = (X, Z) => 3 * S(X * .0052 + 1.3) * C(Z * .0047 - .4) + 1.6 * S(X * .008 + Z * .0067 + 2);
const LAKE_H = roll(LAKE_W[0], LAKE_W[1]);
export const lakeInfo = [LAKE_W[0], LAKE_W[1], LAKE_H];
export function hill(X, Z) { const d = Math.max(Math.abs(X - LAKE_W[0]) / 150, Math.abs(Z - LAKE_W[1]) / 200), m = 1 - sstep(.9, 1.6, d); return lerp(roll(X, Z), LAKE_H, m); }

export const CLS = {
  R: { hw: 12, med: 1, fw: 3.2, lanes: [2.9, 6.3, 9.8], speed: 14.5 },
  A: { hw: 8.6, med: .7, fw: 3, lanes: [2.6, 6.1], speed: 12 },
  M: { hw: 9.8, med: 1.5, fw: 3.4, lanes: [3.5, 7.2], speed: 11 },
  S: { hw: 5, med: 0, fw: 2.2, lanes: [2.1], speed: 8.5 },
};
const line = s => s.split(' ').map(q => ({ c: +q.slice(0, -1), k: q.slice(-1) }));
export const VL = line('-760R -645S -530S -410A -300S -190S -70A 45S 160S 280A 395S 505R 630S 760A');
export const HL = line('-760R -650S -540S -430S -310M -195S -80S 40A 150S 260S 390A 520S 640S 760R');
const NV = VL.length, NH = HL.length, NC = NV - 1, NR = NH - 1;
export const CR = 5;           // kerb corner radius
export const KERB = .16;

const DMAP = ['mmmmGGGGGwwTT', 'mmmmGGGGGwwTT', 'mmmmGGGGGIIww', 'JJJJGGGGGIIww', 'JJJJGGGGGIIww', 'JJJJGGGGIIITT', 'JJJbbjjKIIITT', 'bbbbjjjKKKhBB', 'bbbbjjjKKKhBB', 'bbbbjjjKKKhBB', 'bjjjjjjKKhhBB', 'jjjjjjjhhhhBB', 'jjjjjjjhhhhBB'];
export const DIST = {
  m: { place: 'malles', lots: [9, 14], dep: [14, 18], fl: [2, 4], st: ['house', 'house', 'old', 'apt'], shop: .35, tree: .85, pole: 1 },
  J: { place: 'majestic', lots: [5.5, 9.5], dep: [12, 16], fl: [3, 6], st: ['old', 'old', 'tile', 'house'], shop: .97, tree: .12, pole: 1 },
  G: { place: 'mg', lots: [15, 27], dep: [19, 25], fl: [5, 12], st: ['office', 'curtain', 'tile', 'fins', 'office'], shop: .8, tree: .45, pole: 0 },
  b: { place: 'basav', lots: [8, 13], dep: [14, 18], fl: [1, 3], st: ['house', 'old', 'house'], shop: .42, tree: .95, pole: 1 },
  j: { place: 'jaya', lots: [10, 15], dep: [14, 18], fl: [2, 4], st: ['house', 'house', 'apt'], shop: .45, tree: .9, pole: 1 },
  I: { place: 'indira', lots: [12, 20], dep: [16, 20], fl: [3, 6], st: ['tile', 'office', 'house', 'fins', 'curtain'], shop: .75, tree: .6, pole: 1 },
  K: { place: 'kora', lots: [12, 21], dep: [16, 20], fl: [3, 6], st: ['apt', 'tile', 'office', 'house', 'curtain'], shop: .65, tree: .7, pole: 1 },
  T: { place: 'white', lots: [30, 40], dep: [24, 30], fl: [7, 12], st: ['tech', 'curtain'], shop: .1, tree: .6, pole: 0 },
  w: { place: 'white', lots: [24, 32], dep: [18, 22], fl: [8, 15], st: ['tower'], shop: .3, tree: .6, pole: 0 },
  h: { place: 'hsr', lots: [12, 22], dep: [15, 19], fl: [3, 6], st: ['apt', 'house', 'tile'], shop: .5, tree: .7, pole: 1 },
  B: { place: 'silk', lots: [15, 25], dep: [18, 22], fl: [2, 7], st: ['office', 'tile', 'apt'], shop: .6, tree: .3, pole: 1 },
};
// Superblocks remove the roads inside them.
export const SUPER = [
  { t: 'vidhana', i0: 4, i1: 7, j0: 0, j1: 1, place: 'vidhana' }, { t: 'cubbon', i0: 4, i1: 7, j0: 1, j1: 4, place: 'cubbon' },
  { t: 'lalbagh', i0: 4, i1: 6, j0: 7, j1: 10, place: 'lal' }, { t: 'lake', i0: 11, i1: 13, j0: 7, j1: 10, place: 'bell' },
  { t: 'tech', i0: 11, i1: 13, j0: 0, j1: 2, place: 'white' }, { t: 'tech', i0: 11, i1: 13, j0: 5, j1: 7, place: 'white' },
  { t: 'bus', i0: 1, i1: 3, j0: 4, j1: 5, place: 'majestic' }, { t: 'stadium', i0: 7, i1: 8, j0: 2, j1: 3, place: 'stadium' },
  { t: 'market', i0: 3, i1: 4, j0: 5, j1: 6, place: 'majestic' }, { t: 'temple', i0: 1, i1: 2, j0: 8, j1: 9, place: 'basav' },
];

// Flyover over the Silk Board junction, on the ring road line x = 505.
export const FLY = { x: 505, z0: 274, z1: 506, hw: 5, h: 6.7, ramp: 86 };
export const flyH = z => FLY.h * Math.min(sstep(FLY.z0, FLY.z0 + FLY.ramp, z), 1 - sstep(FLY.z1 - FLY.ramp, FLY.z1, z));
// Metro viaduct along M.G. Road.
export const METRO = { z: -310, x0: -640, x1: 745, h: 9.6, stations: [{ x: -470, k: 'majestic' }, { x: 102, k: 'mg' }, { x: 450, k: 'indira' }], half: 46 };

const LAKES = [{ x: 632, z: 215, a: 96, b: 146, s: 1 }, { x: -187, z: 206, a: 58, b: 34, s: 4 }];
const lakeE = (l, x, z) => { const a = Math.atan2(z - l.z, x - l.x); return hyp((x - l.x) / l.a, (z - l.z) / l.b) + .05 * S(a * 5 + l.s) + .035 * S(a * 9 + 2 * l.s); };
export function lakeDepth(x, z) { let d = 0; for (const l of LAKES) if (Math.abs(x - l.x) < l.a * 1.3 && Math.abs(z - l.z) < l.b * 1.3) d = Math.max(d, 3 * sstep(1, .84, lakeE(l, x, z))); return d; }
export { LAKES, lakeE };

export const W = { nodes: [], edges: [], lanes: [], blocks: [], buildings: [], props: {}, solids: new Grid(16), small: new Grid(10), holes: new Grid(10), humps: [], lamps: [], parks: [], paths: [], signs: [], cables: [] };
const cellBlock = [];
const superAt = (i, j) => SUPER.find(s => i >= s.i0 && i < s.i1 && j >= s.j0 && j < s.j1);
const P = W.props = { tree: [], lamp: [], lamp2: [], pole: [], cart: [], bin: [], bench: [], stop: [], barr: [], cone: [], tank: [], hoard: [], signal: [], trans: [], plant: [], works: [], bollard: [], shrub: [] };

export const solidBox = (x, z, r, hx, hz, y0, y1, o = {}) => { const s = Object.assign({ x, z, c: C(r), s: S(r), hx, hz, y0, y1, box: true }, o); W.solids.add(s, x, z, hyp(hx, hz)); return s; };
export const solidPole = (x, z, r, y0, y1, o = {}) => { const s = Object.assign({ x, z, r, y0, y1 }, o); W.solids.add(s, x, z, r); return s; };

// Yaw that lines local +x up with a logical direction at a point.
export function yawAt(x, z, dx, dz) { const a = warp(x - dx, z - dz), b = warp(x + dx, z + dz); return Math.atan2(-(b[1] - a[1]), b[0] - a[0]); }

const colOf = x => { for (let i = 0; i < NC; i++) if (x < VL[i + 1].c) return i; return NC - 1; };
const rowOf = z => { for (let j = 0; j < NR; j++) if (z < HL[j + 1].c) return j; return NR - 1; };
export function blockAt(lx, lz) { if (lx < VL[0].c || lx > VL[NC].c || lz < HL[0].c || lz > HL[NR].c) return null; return cellBlock[colOf(lx)][rowOf(lz)]; }
const inRound = (b, x, z) => { if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) return false; const ex = Math.max(b.x0 + CR - x, x - b.x1 + CR, 0), ez = Math.max(b.z0 + CR - z, z - b.z1 + CR, 0); return !(ex > 0 && ez > 0) || ex * ex + ez * ez < CR * CR; };

// What is underfoot at a world point. yRef picks between the flyover deck and the road below it.
const G = { y: 0, kind: 'road', fly: false, block: null, lx: 0, lz: 0, edge: null };
export function ground(X, Z, yRef = 0) {
  const [x, z] = unwarp(X, Z), h = hill(X, Z); G.lx = x; G.lz = z; G.fly = false; G.edge = null; G.block = null;
  if (Math.abs(x - FLY.x) < FLY.hw + .35 && z > FLY.z0 && z < FLY.z1) { const f = flyH(z); if (yRef > h + f - 1.5) { G.y = h + f; G.kind = 'road'; G.fly = true; return G; } }
  const b = blockAt(x, z);
  if (!b) { G.y = h + KERB; G.kind = 'out'; return G; }
  if (inRound(b, x, z)) { G.block = b; const ld = lakeDepth(x, z), e = Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z); G.y = h + KERB - ld; G.kind = ld > .9 ? 'water' : e < b.fw ? 'foot' : 'land'; return G; }
  let y = h; G.kind = 'road';
  const e = edgeAt(x, z);
  if (e) { G.edge = e; const u = e.v ? x - e.c : z - e.c, s = e.v ? z : x; if (e.med && Math.abs(u) < e.med && s > e.a0 + 7 && s < e.a1 - 7) { y += .2; G.kind = 'median'; } if (e.humps) for (const q of e.humps) { const d = Math.abs(s - q); if (d < 1.5) y += .1 * (.5 + .5 * C(d / 1.5 * PI)); } }
  G.y = y; return G;
}
export function edgeAt(x, z) {
  for (let i = 0; i < NV; i++) if (Math.abs(x - VL[i].c) <= CLS[VL[i].k].hw + .1) { const j = rowOf(z), e = vEdge[i]?.[j]; if (e && z >= e.a0 && z <= e.a1) return e; }
  for (let j = 0; j < NH; j++) if (Math.abs(z - HL[j].c) <= CLS[HL[j].k].hw + .1) { const i = colOf(x), e = hEdge[j]?.[i]; if (e && x >= e.a0 && x <= e.a1) return e; }
  return null;
}
export const vEdge = [], hEdge = [], nodeAt = [];
export function placeName(X, Z) { const [x, z] = unwarp(X, Z), b = blockAt(x, z); if (Math.abs(x - 505) < 60 && z > 300 && z < 480) return 'silk'; if (x < -738 || x > 742 || z < -738 || z > 738) return 'ring'; return b ? b.place : 'ring'; }

// ------------------------------------------------------------------------------------------------
export function layout() {
  const R = RNG(1537);
  // junctions
  for (let i = 0; i < NV; i++) { nodeAt[i] = []; for (let j = 0; j < NH; j++) { const inner = SUPER.some(s => i > s.i0 && i < s.i1 && j > s.j0 && j < s.j1); if (inner) { nodeAt[i][j] = null; continue; } const w = warp(VL[i].c, HL[j].c), big = 'RAM'.includes(VL[i].k) && 'RAM'.includes(HL[j].k); const n = { id: W.nodes.length, i, j, x: VL[i].c, z: HL[j].c, X: w[0], Z: w[1], Y: hill(w[0], w[1]), hx: CLS[VL[i].k].hw, hz: CLS[HL[j].k].hw, e: {}, big, sig: null, in: [], out: [], phase: R() * 30 }; W.nodes.push(n); nodeAt[i][j] = n; } }
  // road segments
  const mkEdge = (v, line, k, c, n0, n1, a0, a1) => { const q = CLS[k], e = { id: W.edges.length, v, line, k, c, n0, n1, a0, a1, hw: q.hw, med: q.med, fw: q.fw, off: q.lanes, speed: q.speed, lanes: [] }; W.edges.push(e); return e; };
  for (let i = 0; i < NV; i++) { vEdge[i] = []; for (let j = 0; j < NR; j++) { if (SUPER.some(s => i > s.i0 && i < s.i1 && j >= s.j0 && j < s.j1)) continue; const a = nodeAt[i][j], b = nodeAt[i][j + 1]; const e = vEdge[i][j] = mkEdge(true, i, VL[i].k, VL[i].c, a, b, a.z + a.hz + CR, b.z - b.hz - CR); a.e.s = e; b.e.n = e; } }
  for (let j = 0; j < NH; j++) { hEdge[j] = []; for (let i = 0; i < NC; i++) { if (SUPER.some(s => j > s.j0 && j < s.j1 && i >= s.i0 && i < s.i1)) continue; const a = nodeAt[i][j], b = nodeAt[i + 1][j]; const e = hEdge[j][i] = mkEdge(false, j, HL[j].k, HL[j].c, a, b, a.x + a.hx + CR, b.x - b.hx - CR); a.e.e = e; b.e.w = e; } }
  for (const n of W.nodes) if (n.big && Object.keys(n.e).length >= 3) n.sig = { t: R() * 40 };
  // blocks
  for (let i = 0; i < NC; i++) cellBlock[i] = [];
  const mkBlock = (i0, i1, j0, j1, sup) => { const kW = CLS[VL[i0].k], kE = CLS[VL[i1].k], kN = CLS[HL[j0].k], kS = CLS[HL[j1].k], d = DMAP[j0][i0], b = { id: W.blocks.length, i0, i1, j0, j1, x0: VL[i0].c + kW.hw, x1: VL[i1].c - kE.hw, z0: HL[j0].c + kN.hw, z1: HL[j1].c - kS.hw, fwW: kW.fw, fwE: kE.fw, fwN: kN.fw, fwS: kS.fw, d, sup: sup?.t, place: sup ? sup.place : DIST[d].place, cls: { w: VL[i0].k, e: VL[i1].k, n: HL[j0].k, s: HL[j1].k } }; b.fw = Math.max(b.fwW, b.fwE, b.fwN, b.fwS); W.blocks.push(b); for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) cellBlock[i][j] = b; return b; };
  for (const s of SUPER) mkBlock(s.i0, s.i1, s.j0, s.j1, s);
  for (let i = 0; i < NC; i++) for (let j = 0; j < NR; j++) if (!cellBlock[i][j]) mkBlock(i, i + 1, j, j + 1);
  lanes(); humpsAndHoles(R); for (const b of W.blocks) fill(b, RNG(9000 + b.id * 77)); streets(R); outskirts(R);
  return W;
}

// ---- lanes and turns ----------------------------------------------------------------------------
function lanes() {
  const mk = (e, dir, k, from, to, a0, a1, off, fly) => {
    const n = Math.max(3, Math.ceil(Math.abs(a1 - a0) / 6)), p = new Float32Array((n + 1) * 3), cum = new Float32Array(n + 1);
    for (let q = 0; q <= n; q++) { const s = lerp(dir > 0 ? a0 : a1, dir > 0 ? a1 : a0, q / n), o = typeof off === 'function' ? off(s) : off; const [X, Z] = e.v ? warp(e.c + dir * o, s) : warp(s, e.c - dir * o); p[q * 3] = X; p[q * 3 + 1] = hill(X, Z) + (fly ? flyH(s) : 0); p[q * 3 + 2] = Z; if (q) cum[q] = cum[q - 1] + hyp(X - p[q * 3 - 3], Z - p[q * 3 - 1]); }
    const l = { id: W.lanes.length, e, dir, k, p, cum, n: n + 1, len: cum[n], from, to, next: [], speed: e.speed * (fly ? 1.15 : 1), fly: !!fly, cars: [] }; W.lanes.push(l); e.lanes.push(l); from.out.push(l); to.in.push(l); return l;
  };
  for (const e of W.edges) { const fl = e.v && e.c === FLY.x && (e.n0.j === 9 || e.n0.j === 10); for (const dir of [1, -1]) e.off.forEach((o, k) => { const A = dir > 0 ? e.n0 : e.n1, B = dir > 0 ? e.n1 : e.n0; if (fl) { if (k === 0) return; mk(e, dir, k, A, B, e.a0, e.a1, s => o + (k === 1 ? .95 : .5) * Math.min(1, flyH(s) / 1.2 + sstep(FLY.z0 - 4, FLY.z0 + 14, s) * (1 - sstep(FLY.z1 - 14, FLY.z1 + 4, s)))); } else mk(e, dir, k, A, B, e.a0, e.a1, o); }); }
  const f0 = vEdge[11][9], f1 = vEdge[11][10]; mk(f0, 1, 0, f0.n0, f1.n1, f0.a0, f1.a1, 2.7, true); mk(f0, -1, 0, f1.n1, f0.n0, f0.a0, f1.a1, 2.7, true);
  // Join lanes at junctions. Left turns hug the kerb, right turns start from the inner lane.
  for (const n of W.nodes) for (const a of n.in) {
    const an = a.n - 1, adx = a.p[an * 3] - a.p[an * 3 - 3], adz = a.p[an * 3 + 2] - a.p[an * 3 - 1], aa = Math.atan2(adx, adz), many = a.e.off.length, outer = many - 1;
    for (const loose of [false, true]) if (!loose || !a.next.length) for (const b of n.out) {
      if (b.e === a.e) continue;
      const bdx = b.p[3] - b.p[0], bdz = b.p[5] - b.p[2], ba = Math.atan2(bdx, bdz); let d = ba - aa; while (d > PI) d -= TAU; while (d < -PI) d += TAU; if (Math.abs(d) > 2.6) continue;
      const turn = Math.abs(d) < .7 ? 's' : d > 0 ? 'l' : 'r', bo = b.e.off.length - 1;
      if (loose) { if (b.k !== Math.min(a.k, bo)) continue; }
      else if (turn === 's' && b.k !== Math.min(a.k, bo) && !(many < b.e.off.length && b.k === bo) && !(b.fly && a.k === 0) && !(a.fly && b.k === 0)) continue;
      const bend = Object.keys(n.e).length === 2; if (loose) ; else if (bend && turn !== 's') { if (b.k !== Math.min(a.k, bo)) continue; }
      else if (turn === 'l' && !(a.k === outer && b.k === bo)) continue;
      else if (turn === 'r' && !((a.k === 0 || (a.e.v && a.e.c === FLY.x && a.k === 1 && (n.j === 10))) && (b.k === 0 || (b.e.c === FLY.x && b.e.v && n.j === 10 && b.k === 1)))) continue;
      const x0 = a.p[an * 3], y0 = a.p[an * 3 + 1], z0 = a.p[an * 3 + 2], x1 = b.p[0], y1 = b.p[1], z1 = b.p[2], D = hyp(x1 - x0, z1 - z0), q = D * (turn === 's' ? .33 : .42), m = turn === 's' ? 8 : 10, p = new Float32Array((m + 1) * 3), cum = new Float32Array(m + 1);
      for (let i = 0; i <= m; i++) { const t = i / m, u = 1 - t, c0 = u * u * u, c1 = 3 * u * u * t, c2 = 3 * u * t * t, c3 = t * t * t; p[i * 3] = c0 * x0 + c1 * (x0 + S(aa) * q) + c2 * (x1 - S(ba) * q) + c3 * x1; p[i * 3 + 2] = c0 * z0 + c1 * (z0 + C(aa) * q) + c2 * (z1 - C(ba) * q) + c3 * z1; p[i * 3 + 1] = lerp(y0, y1, t); if (i) cum[i] = cum[i - 1] + hyp(p[i * 3] - p[i * 3 - 3], p[i * 3 + 2] - p[i * 3 - 1]); }
      a.next.push({ turn, lane: b, node: n, p, cum, n: m + 1, len: cum[m], speed: turn === 's' ? Math.min(a.speed, b.speed) : turn === 'l' ? 5 : 6, conn: true, axis: a.e.v ? 0 : 1, cars: [] });
    }
  }
}

function humpsAndHoles(R) {
  for (const e of W.edges) {
    const L = e.a1 - e.a0; if (e.k === 'S' && L > 60 && R.chance(.55)) e.humps = [R.f(e.a0 + 22, e.a1 - 22)];
    const n = e.k === 'S' ? R.i(1, 4) : R.i(0, 3);
    for (let q = 0; q < n; q++) { const s = R.f(e.a0 + 4, e.a1 - 4), u = R.f(e.med + 1, e.hw - .8) * (R.chance(.5) ? 1 : -1); if (e.v && e.c === FLY.x && s > FLY.z0 - 5 && s < FLY.z1 + 5) continue; const [X, Z] = e.v ? warp(e.c + u, s) : warp(s, e.c + u), r = R.f(.45, 1.15), o = { x: X, z: Z, r, i: R.i(0, 3), a: R() * TAU }; W.holes.add(o, X, Z, r); (W.holeList ||= []).push(o); }
  }
}

// ---- filling blocks -----------------------------------------------------------------------------
const TINT = {
  house: ['f2e6cf', 'e9c9a0', 'd9e3d0', 'f0d9d2', 'c9dbe3', 'f4eccb', 'e3b99a', 'dfe0dc', 'f3d27a', 'b9d3b4', 'e8a88c', 'cfd3e6', 'f6f1e6', 'a8c9cf'],
  old: ['e8d6b0', 'd9b48a', 'c9d6c2', 'efc77e', 'd99f86', 'b8cdd6', 'eadfca', 'cf9a5e', 'a9c2a4', 'e6bcae'],
  apt: ['f1ece1', 'e6d4bd', 'dfe3e0', 'efdcc9', 'd8cfc0', 'e9e2c8', 'cfd8d6'], tile: ['e2d4c0', 'c9b7a0', 'dcdcd6', 'd8bfa6', 'b9b4a8', 'e8e0cf'],
  office: ['e4e1d9', 'd3d3cd', 'c9cfd0', 'e9dcc8', 'dcd2c2'], curtain: ['b9d2d6', 'a9c4b9', 'c9c9cf', '9fb9cc'], fins: ['efece4', 'e0d9cc', 'd5dade'], tech: ['eef0ef', 'd9dfe0', 'e6dccb'], tower: ['f0e8da', 'e6d6c4', 'dde2e0', 'ecdcc6', 'e4e4e0'],
};
const rgb = h => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];

export function addBuilding(b) {
  const c = C(b.r), s = S(b.r), hs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, q]) => hill(b.x + a * b.w / 2 * c + q * b.d / 2 * s, b.z - a * b.w / 2 * s + q * b.d / 2 * c));
  b.lo = Math.min(...hs) - .4; b.y = Math.max(...hs) + KERB + .02; b.id = W.buildings.length; W.buildings.push(b);
  b.fh ??= 3.2; b.gf ??= 3.4; b.h = b.gf + (b.floors - 1) * b.fh;
  if (!b.ghost) solidBox(b.x, b.z, b.r, b.w / 2, b.d / 2, b.lo, b.y + b.h, { b });
  return b;
}
function fill(b, R) {
  if (b.sup) { SUPERS[b.sup](b, R); return; }
  const d = DIST[b.d], ix0 = b.x0 + b.fwW, ix1 = b.x1 - b.fwE, iz0 = b.z0 + b.fwN, iz1 = b.z1 - b.fwS, D = R.f(...d.dep);
  const major = { n: b.cls.n !== 'S', s: b.cls.s !== 'S', w: b.cls.w !== 'S', e: b.cls.e !== 'S' };
  const lot = (side, a, w, dep, corner) => {
    const m = a + w / 2, alongX = side === 'n' || side === 's', setb = (d.shop > .6 || major[side] ? 0 : R.f(1.2, 3.2));
    const dir = { s: [1, 0], n: [-1, 0], e: [0, -1], w: [0, 1] }[side], cx = alongX ? m : side === 'e' ? ix1 - dep / 2 - setb / 2 : ix0 + dep / 2 + setb / 2, cz = alongX ? (side === 's' ? iz1 - dep / 2 - setb / 2 : iz0 + dep / 2 + setb / 2) : m;
    const [X, Z] = warp(cx, cz), r = yawAt(cx, cz, dir[0], dir[1]);
    const roll = R(); if (roll < .035 && !corner) { P.tree.push(tree(R, X, Z, .9)); return; }
    let st = R.pick(d.st), fl = R.i(...d.fl); if (major[side]) fl += R.i(0, 2);
    const building = { x: X, z: Z, r, w: w - R.f(.05, .7), d: dep - setb, floors: fl, st, side, corner, seed: R.i(1, 9999), tint: rgb(R.pick(TINT[st])), d0: b.d, setb };
    building.shop = R() < d.shop + (major[side] ? .3 : 0) && st !== 'tech';
    if (R() < .055 && st !== 'curtain') { building.st = 'brick'; building.shop = false; }
    if (st === 'curtain' || st === 'office' || st === 'fins' || st === 'tech') { building.fh = 3.7; building.gf = 4.2; } if (building.shop) building.gf = 3.9;
    if (st === 'tower') building.floors = R.i(8, 15);
    addBuilding(building);
    if (setb > 1.1 && !building.shop) { // compound wall with a gate
      building.wall = 1; building.gate = R.f(-w * .22, w * .22); const zz = building.d / 2 + setb - .12, cc = C(r), ss = S(r); for (const [p, q] of [[-w / 2, building.gate - 1.5], [building.gate + 1.5, w / 2]]) if (q - p > .4) solidBox(X + (p + q) / 2 * cc + zz * ss, Z - (p + q) / 2 * ss + zz * cc, r, (q - p) / 2, .1, building.lo, building.y + 1.6, { low: 1 }); }
  };
  const row = (side, a0, a1, dep) => { let a = a0, first = true; while (a1 - a > d.lots[0] * .75) { let w = R.f(...d.lots); if (a1 - a - w < d.lots[0] * .8) w = a1 - a; lot(side, a, w, dep, first || a + w >= a1 - .1); first = false; a += w; if (R() < .1) a += R.f(1.5, 3.2); } };
  row('n', ix0, ix1, D); row('s', ix0, ix1, D); row('w', iz0 + D + 1, iz1 - D - 1, D); row('e', iz0 + D + 1, iz1 - D - 1, D);
  // inside of the block
  const jx0 = ix0 + D + 3, jx1 = ix1 - D - 3, jz0 = iz0 + D + 3, jz1 = iz1 - D - 3, big = b.d === 'w' || b.d === 'T' || b.d === 'G';
  for (let x = jx0 + 9; x < jx1 - 6; x += big ? 30 : 21) for (let z = jz0 + 9; z < jz1 - 6; z += big ? 26 : 19) { const [X, Z] = warp(x, z), q = R(); if (q < .3) { P.tree.push(tree(R, X, Z, 1.05)); continue; } const st = big ? 'tower' : R.pick(['house', 'apt']); addBuilding({ x: X, z: Z, r: yawAt(x, z, 1, 0) + (R.chance(.5) ? PI / 2 : 0), w: big ? 22 : R.f(11, 15), d: big ? 17 : R.f(10, 14), floors: big ? R.i(8, 14) : R.i(...d.fl) + 1, st, seed: R.i(1, 9999), tint: rgb(R.pick(TINT[st])), d0: b.d, inner: true }); }
}
const TREE = { broad: 0, gul: 1, pink: 2, palm: 3 };
function tree(R, x, z, s = 1, kind) { const k = kind ?? (R() < .74 ? 0 : R() < .5 ? 1 : R() < .7 ? 2 : 3), t = { x, z, y: hill(x, z) + KERB - .05, s: s * R.f(.82, 1.25), r: R() * TAU, k, v: R() }; solidPole(x, z, .28 * t.s, t.y, t.y + 6); return t; }

const SUPERS = {
  vidhana(b, R) {
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2 - 8, [X, Z] = warp(cx, cz), r = yawAt(cx, cz, 1, 0);
    W.vidhana = { x: X, z: Z, r, y: hill(X, Z) + KERB }; solidBox(X, Z, r, 62, 17, -20, 60, { b: { map: 1 } });
    for (let x = b.x0 + 14; x < b.x1 - 8; x += 13) for (const z of [b.z1 - 9, b.z1 - 20]) if (Math.abs(x - cx) > 24) { const [a, q] = warp(x + R.f(-2, 2), z); P.tree.push(tree(R, a, q, .8, R.chance(.3) ? 3 : 0)); }
    for (let x = b.x0 + 12; x < b.x1 - 8; x += 12) { const [a, q] = warp(x + R.f(-2, 2), b.z0 + 9); P.tree.push(tree(R, a, q, 1.1, 0)); }
    b.green = true;
  },
  cubbon(b, R) {
    b.green = true; const cx = (b.x0 + b.x1) / 2;
    const bx = b.x0 + 70, bz = b.z0 + 80, [X, Z] = warp(bx, bz); addBuilding({ x: X, z: Z, r: yawAt(bx, bz, 1, 0), w: 46, d: 18, floors: 2, st: 'red', fh: 5, gf: 5, seed: 5, tint: [255, 255, 255], d0: 'G', map: 1 });
    const [sx, sz] = warp(cx + 20, b.z0 + 190); W.bandstand = { x: sx, z: sz, y: hill(sx, sz) + KERB, r: 0 }; solidPole(sx, sz, 6, -10, 12);
    W.paths.push({ b, pts: [[b.x0 + 6, b.z0 + 40], [b.x0 + 80, b.z0 + 120], [cx + 20, b.z0 + 190], [b.x1 - 60, b.z1 - 70], [b.x1 - 6, b.z1 - 30]] }, { b, pts: [[b.x1 - 6, b.z0 + 60], [b.x1 - 90, b.z0 + 110], [cx + 20, b.z0 + 190], [b.x0 + 90, b.z1 - 80], [b.x0 + 6, b.z1 - 50]] }, { b, pts: [[cx - 10, b.z0 + 6], [cx + 6, b.z0 + 90], [cx + 20, b.z0 + 190], [cx - 20, b.z1 - 6]] });
    scatter(b, R, 400, 7.5, q => q < .62 ? 0 : q < .76 ? 1 : q < .9 ? 2 : 3);
  },
  lalbagh(b, R) {
    b.green = true; const gx = b.x0 + 118, gz = b.z0 + 62, [X, Z] = warp(gx, gz); W.glass = { x: X, z: Z, r: yawAt(gx, gz, 1, 0), y: hill(X, Z) + KERB }; solidBox(X, Z, W.glass.r, 30, 9, -10, 14, { b: { map: 1 } }); solidBox(X, Z, W.glass.r, 9, 24, -10, 14, { b: { map: 1 } });
    const rx = b.x0 + 62, rz = b.z1 - 52, [A, B] = warp(rx, rz); W.rock = { x: A, z: B, y: hill(A, B) }; solidPole(A, B, 21, -10, 9);
    W.paths.push({ b, pts: [[b.x0 + 6, b.z0 + 60], [gx - 40, gz], [gx, gz + 34], [gx + 30, b.z0 + 130], [b.x1 - 6, b.z0 + 140]] }, { b, pts: [[gx, gz + 34], [b.x0 + 34, b.z0 + 190], [rx + 34, rz], [b.x1 - 70, b.z1 - 6]] }, { b, pts: [[b.x1 - 6, b.z1 - 70], [rx + 60, rz - 26], [rx + 34, rz]] });
    scatter(b, R, 300, 8, q => q < .5 ? 0 : q < .68 ? 1 : q < .84 ? 2 : 3);
  },
  lake(b, R) { b.green = true; scatter(b, R, 70, 11, q => q < .7 ? 0 : 3); W.paths.push({ b, pts: ringPts(b, 9) }); },
  tech(b, R) {
    b.green = true; b.campus = true; const w = b.x1 - b.x0, h = b.z1 - b.z0;
    const spots = [[.24, .27, 58, 26, 0], [.74, .25, 50, 26, 0], [.26, .74, 54, 28, 0], [.75, .72, 26, 62, 1]];
    spots.forEach(([fx, fz, bw, bd], q) => { const x = b.x0 + w * fx, z = b.z0 + h * fz, [X, Z] = warp(x, z); addBuilding({ x: X, z: Z, r: yawAt(x, z, 1, 0), w: bw, d: bd, floors: R.i(8, 14), st: q % 2 ? 'curtain' : 'tech', fh: 3.9, gf: 5, seed: R.i(1, 999), tint: rgb(R.pick(TINT.tech)), d0: 'T', campus: true, logo: R.i(0, 5) }); });
    W.paths.push({ b, pts: [[b.x0 + 4, b.z0 + h * .5], [b.x0 + w * .5, b.z0 + h * .5], [b.x1 - 4, b.z0 + h * .5]] }, { b, pts: [[b.x0 + w * .5, b.z0 + 4], [b.x0 + w * .5, b.z0 + h * .5], [b.x0 + w * .5, b.z1 - 4]] });
    for (let x = b.x0 + 10; x < b.x1 - 8; x += 11) for (const z of [b.z0 + 8, b.z1 - 8, b.z0 + h * .5 - 7, b.z0 + h * .5 + 7]) if (Math.abs(x - b.x0 - w * .5) > 8 && R() < .8) { const [a, q] = warp(x, z); P.tree.push(tree(R, a, q, .75, R.chance(.35) ? 3 : R.chance(.4) ? 2 : 0)); }
  },
  bus(b, R) {
    b.paved = true; const w = b.x1 - b.x0, h = b.z1 - b.z0; W.busBays = [];
    for (let q = 0; q < 4; q++) { const x = b.x0 + w * (.17 + q * .22), z = b.z0 + h * .5, [X, Z] = warp(x, z), r = yawAt(x, z, 0, 1); (W.canopies ||= []).push({ x: X, z: Z, r, y: hill(X, Z) + KERB, l: h * .62, w: 9 }); for (const o of [-9, 9]) for (const t of [-14, 6]) { const [a, c] = warp(x + o, z + t); if (R() < .8) W.parks.push({ x: a, z: c, y: hill(a, c) + KERB, r: r + PI / 2 + (R() < .5 ? 0 : PI), type: 'bus', seed: R.i(0, 1e6) }); } }
    const [X, Z] = warp(b.x1 - 20, b.z0 + 16); addBuilding({ x: X, z: Z, r: yawAt(b.x1 - 20, b.z0 + 16, 1, 0), w: 30, d: 16, floors: 4, st: 'office', shop: true, side: 's', gf: 4, seed: 71, tint: [228, 222, 208], d0: 'J' });
  },
  stadium(b, R) { const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, [X, Z] = warp(cx, cz); W.stadium = { x: X, z: Z, r: yawAt(cx, cz, 1, 0), a: (b.x1 - b.x0) / 2 - 7, b: (b.z1 - b.z0) / 2 - 7, y: hill(X, Z) + KERB }; for (let q = 0; q < 20; q++) { const t = q / 20 * TAU, ex = C(t) * W.stadium.a, ez = S(t) * W.stadium.b, c = C(W.stadium.r), s = S(W.stadium.r); solidPole(X + ex * c * .86 + ez * s * .86, Z - ex * s * .86 + ez * c * .86, 9, -10, 20); } b.paved = true; },
  market(b, R) {
    b.paved = true; const cx = (b.x0 + b.x1) / 2, [X, Z] = warp(cx, b.z0 + 26); addBuilding({ x: X, z: Z, r: yawAt(cx, b.z0 + 26, 1, 0), w: 62, d: 30, floors: 3, st: 'granite', fh: 4.6, gf: 5, seed: 8, tint: [255, 246, 230], d0: 'J', clock: true, map: 1 });
    for (let r = 0; r < 7; r++) for (let q = 0; q < 20; q++) { const x = b.x0 + 9 + q * 4.2 + R.f(-.6, .6), z = b.z0 + 52 + r * 6.4 + R.f(-.5, .5) + (r & 1 ? -1.4 : 0); if (z < b.z1 - 5 && R() < .9) { const [a, c] = warp(x, z); P.cart.push(small({ x: a, z: c, r: R.f(-.2, .2) + (r & 1 ? PI : 0), k: R.i(0, 5), s: 1 }, .9)); } }
  },
  temple(b, R) {
    b.paved = true; const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, [X, Z] = warp(cx, cz + 16), r = yawAt(cx, cz, 1, 0); W.temple = { x: X, z: Z, r, y: hill(X, Z) + KERB }; solidBox(X, Z, r, 8.5, 5.5, -10, 30, { b: { map: 1 } }); for (let i = 0; i < 6; i++) { const [e, f] = warp(cx + (i < 3 ? -1 : 1) * (6 + (i % 3) * 4.2), cz + 27 + (i % 2)); P.cart.push(small({ x: e, z: f, r: r + PI, k: i % 2 ? 4 : R.i(0, 5), s: 1 }, .9)); } const [a, q] = warp(cx, cz - 14); solidBox(a, q, r, 13, 15, -10, 12, { b: { map: 1 } }); W.shrine = { x: a, z: q, r, y: hill(a, q) + KERB };
    for (let x = b.x0 + 9; x < b.x1 - 6; x += 12) for (const z of [b.z0 + 8, b.z1 - 8]) if (Math.abs(x - cx) > 14 || z < cz) { const [c, e] = warp(x, z); P.tree.push(tree(R, c, e, 1, R.chance(.4) ? 1 : 0)); }
  },
};
const ringPts = (b, o) => [[b.x0 + o, b.z0 + o], [b.x1 - o, b.z0 + o], [b.x1 - o, b.z1 - o], [b.x0 + o, b.z1 - o], [b.x0 + o, b.z0 + o]];
const segDist = (px, pz, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz)); return hyp(px - a[0] - dx * t, pz - a[1] - dz * t); };
export const pathDist = (b, x, z) => { let d = 1e9; for (const p of W.paths) if (p.b === b) for (let i = 1; i < p.pts.length; i++) d = Math.min(d, segDist(x, z, p.pts[i - 1], p.pts[i])); return d; };
function scatter(b, R, n, gap, kind) { const done = []; for (let t = 0; t < n * 5 && done.length < n; t++) { const x = R.f(b.x0 + 7, b.x1 - 7), z = R.f(b.z0 + 7, b.z1 - 7); if (pathDist(b, x, z) < 4 || lakeDepth(x, z) > 0 || done.some(q => hyp(q[0] - x, q[1] - z) < gap)) continue; const [X, Z] = warp(x, z); let hit = false; W.solids.query(X, Z, 6, () => (hit = true)); if (hit) continue; done.push([x, z]); P.tree.push(tree(R, X, Z, 1.1, kind(R()))); if (R() < .35) { const sx = X + R.f(-4, 4), sz = Z + R.f(-4, 4); P.shrub.push({ x: sx, z: sz, y: hill(sx, sz) + KERB - .05, s: R.f(.7, 1.4), r: R() * TAU, k: 0 }); } } }

// Things light enough to be knocked over.
function small(o, r, h = 1.2) { o.y = hill(o.x, o.z) + KERB; o.rad = r; o.hgt = h; o.live = true; W.small.add(o, o.x, o.z, r); return o; }

// ---- street furniture ---------------------------------------------------------------------------
function streets(R) {
  for (const b of W.blocks) {
    const d = DIST[b.d], sides = [['n', b.x0, b.x1, b.z0, b.fwN, b.cls.n, 1], ['s', b.x0, b.x1, b.z1, b.fwS, b.cls.s, -1], ['w', b.z0, b.z1, b.x0, b.fwW, b.cls.w, 1], ['e', b.z0, b.z1, b.x1, b.fwE, b.cls.e, -1]];
    for (const [side, a0, a1, c, fw, k, inn] of sides) {
      const hz = side === 'n' || side === 's', at = (s, o) => hz ? warp(s, c + inn * o) : warp(c + inn * o, s), yawIn = s => { const p = at(s, 0), q = at(s, 1); return Math.atan2(q[0] - p[0], q[1] - p[1]); };
      const major = k !== 'S', style = hash2(hz ? (side === 'n' ? b.j0 : b.j1) + 50 : (side === 'w' ? b.i0 : b.i1), hz ? 7 : 19), avenue = style < .2 ? 2 : style < .36 ? 1 : 0, treeP = b.sup ? .55 : d.tree, L = a1 - a0;
      const metro = hz && k === 'M', taken = [];
      const free = (s, r) => taken.every(q => Math.abs(q[0] - s) > q[1] + r) && s > a0 + CR + 1.5 + r && s < a1 - CR - 1.5 - r, take = (s, r) => taken.push([s, r]);
      // lamps: along the kerb, except where the median carries them
      const gap = major ? 26 : 30; for (let s = a0 + 13; s < a1 - 8; s += gap) if (!(major && !metro && k !== 'R') || k === 'A') { const [X, Z] = at(s, .55); if (k === 'A' && false) continue; P.lamp.push({ x: X, z: Z, y: hill(X, Z) + KERB, r: yawIn(s) + PI, s: 1 }); solidPole(X, Z, .13, -9, 12); const [lx, lz] = at(s, -1.9); W.lamps.push({ x: lx, z: lz, r: major ? 17 : 14, c: major ? 0 : 1, i: 1 }); take(s, .8); }
      // power poles and cables on older streets
      if (d.pole && !b.sup && (side === 'n' || side === 'w') && !metro) { let prev = null; for (let s = a0 + 7; s < a1 - 5; s += 27) { const [X, Z] = at(s, .5); const p = { x: X, z: Z, y: hill(X, Z) + KERB, r: yawIn(s), s: 1 }; P.pole.push(p); solidPole(X, Z, .15, -9, 12); take(s, .8); if (prev) W.cables.push([prev, p]); prev = p; } if (R() < .4) { const s = a0 + 7 + 27 * R.i(1, 2) + 3; if (free(s, 1.2)) { const [X, Z] = at(s, .9); P.trans.push({ x: X, z: Z, y: hill(X, Z) + KERB, r: yawIn(s), s: 1 }); solidBox(X, Z, yawIn(s), 1.1, .6, -9, 5); take(s, 1.6); } } }
      // bus stops
      if (major && L > 70 && R() < .42) { const s = R.f(a0 + 26, a1 - 30); const [X, Z] = at(s, fw - .8); P.stop.push({ x: X, z: Z, y: hill(X, Z) + KERB, r: yawIn(s) + PI, s: 1 }); solidBox(...at(s, fw - .3), yawIn(s), 2.6, .12, -9, 3); take(s, 4); W.stops = W.stops || []; W.stops.push({ s, side, b, x: X, z: Z }); }
      // trees
      for (let s = a0 + 8 + R.f(0, 5); s < a1 - 7; s += R.f(8.5, 13)) if (R() < treeP * (metro ? .35 : 1) && free(s, .9)) { const [X, Z] = at(s, .8); P.tree.push(tree(R, X, Z, k === 'S' ? .9 : 1, avenue && R() < .86 ? avenue : undefined)); take(s, .9); }
      // carts, bins, benches, planters
      const busy = b.d === 'J' ? 5 : d.shop > .6 ? 3 : 2; for (let q = 0; q < busy; q++) { const s = R.f(a0 + 9, a1 - 9); if (!free(s, 1.4) || (b.sup && b.sup !== 'cubbon' && b.sup !== 'temple')) continue; const roll = R(), [X, Z] = at(s, roll < .5 ? 1.1 : .7), r = yawIn(s); if (roll < .5) P.cart.push(small({ x: X, z: Z, r: r + PI, k: R.i(0, 5), s: 1 }, .95, 2)); else if (roll < .72) P.bin.push(small({ x: X, z: Z, r, s: 1, k: R.i(0, 1) }, .4)); else if (roll < .86) P.cone.push(small({ x: X, z: Z, r, s: 1 }, .25, .7)); else P.plant.push(small({ x: X, z: Z, r, s: R.f(.8, 1.2) }, .35, .9)); take(s, 1.3); }
      if ((b.sup === 'cubbon' || b.sup === 'lalbagh') && L > 60) for (let s = a0 + 20; s < a1 - 20; s += 38) if (free(s, 1.2)) { const [X, Z] = at(s, fw - .6); P.bench.push({ x: X, z: Z, y: hill(X, Z) + KERB, r: yawIn(s) + PI, s: 1 }); take(s, 1.2); }
      // hoardings over main roads
      if (major && !b.sup && !b.green && R() < .3) { const s = R.f(a0 + 24, a1 - 24), [X, Z] = at(s, fw + 1); W.signs.push({ t: 'board', x: X, z: Z, y: hill(X, Z), r: yawIn(s) + PI + R.f(-.5, .5), i: R.i(0, 7), h: R.f(8.5, 11) }); }
    }
  }
  // medians, gantries, signals, stop furniture
  for (const e of W.edges) {
    const at = (s, u) => e.v ? warp(e.c + u, s) : warp(s, e.c + u), mid = (e.a0 + e.a1) / 2, dirYaw = s => { const a = at(s - 1, 0), b = at(s + 1, 0); return Math.atan2(b[0] - a[0], b[1] - a[1]); };
    const fl = e.v && e.c === FLY.x, onFly = s => fl && s > FLY.z0 - 6 && s < FLY.z1 + 6;
    if (e.k === 'R') for (let s = e.a0 + 14; s < e.a1 - 8; s += 27) { const f = onFly(s) ? flyH(s) : 0; if (f > .1) { for (const q of [-1, 1]) { const [X, Z] = at(s, q * 4.9), i = at(s, 0); P.lamp.push({ x: X, z: Z, y: hill(X, Z) + f + .5, r: Math.atan2(i[0] - X, i[1] - Z), s: 1 }); W.lamps.push({ x: X, z: Z, r: 14, c: 0, i: .8, y: f }); } continue; } const [X, Z] = at(s, 0); P.lamp2.push({ x: X, z: Z, y: hill(X, Z) + .2 + f, r: dirYaw(s) + PI / 2, s: 1 }); if (!f) solidPole(X, Z, .16, -9, 12); W.lamps.push({ x: X, z: Z, r: 21, c: 0, i: 1.15, y: f }); }
    if (e.k !== 'S' && e.med > .5 && e.k !== 'M') for (let s = e.a0 + 10; s < e.a1 - 9; s += 3.4) if (!onFly(s) && R() < .7) { const [X, Z] = at(s, 0); P.shrub.push({ x: X, z: Z, y: hill(X, Z) + .18, s: R.f(.45, .75), r: R() * TAU, k: R.chance(.25) ? 1 : 0, med: 1 }); }
    if (e.k === 'M') for (let s = Math.ceil((e.a0 + 4) / 27) * 27; s < e.a1 - 3; s += 27) { const [X, Z] = at(s, 0); (W.piers ||= []).push({ x: X, z: Z, r: dirYaw(s), n: Math.round((s + 700) / 27) }); solidPole(X, Z, 1.05, -9, 14); }
    if (e.k !== 'S' && e.a1 - e.a0 > 80 && R() < .42 && !fl) { const dir = R.chance(.5) ? 1 : -1, s = dir > 0 ? e.a1 - 24 : e.a0 + 24, u = (e.v ? 1 : -1) * dir * (e.hw + 1.1), [X, Z] = at(s, u); W.signs.push({ t: 'gantry', x: X, z: Z, y: hill(X, Z) + KERB, r: dirYaw(s) + (dir > 0 ? PI : 0), i: R.i(0, 7), reach: e.hw - e.med - 1 }); solidPole(X, Z, .22, -9, 12); }
    // metro works barricades
    if (e.k === 'A' && R() < .14) { const n = R.i(4, 8), s0 = R.f(e.a0 + 14, e.a1 - 14 - n * 2.5), sd = R.chance(.5) ? 1 : -1; for (let q = 0; q < n; q++) { const [X, Z] = at(s0 + q * 2.5, sd * (e.hw - .7)); P.works.push(small({ x: X, z: Z, r: dirYaw(s0) + PI / 2, s: 1 }, 1.1, 1.9)); } }
  }
  for (const n of W.nodes) if (n.sig) for (const k of ['n', 's', 'e', 'w']) { const e = n.e[k]; if (!e) continue; // signal stands on the driver's left, just before the stop line
    const o = CR + 1.2, p = k === 'n' ? [n.x + n.hx + .9, n.z - n.hz - o] : k === 's' ? [n.x - n.hx - .9, n.z + n.hz + o] : k === 'e' ? [n.x + n.hx + o, n.z + n.hz + .9] : [n.x - n.hx - o, n.z - n.hz - .9]; const [X, Z] = warp(...p), c = warp(n.x, n.z); const face = k === 'n' ? [0, -1] : k === 's' ? [0, 1] : k === 'e' ? [1, 0] : [-1, 0], q = warp(p[0] + face[0], p[1] + face[1]); P.signal.push({ x: X, z: Z, y: hill(X, Z) + KERB, r: Math.atan2(q[0] - X, q[1] - Z), s: 1, n, axis: e.v ? 0 : 1 }); solidPole(X, Z, .14, -9, 9); }
  // police barricades near Silk Board and M.G. Road
  for (const [i, j] of [[11, 10], [6, 4], [9, 4], [3, 7]]) { const n = nodeAt[i][j]; for (const q of [-1, 1]) for (let t = 0; t < 2; t++) { const [X, Z] = warp(n.x + q * (n.hx + 1.6), n.z - n.hz - 11 - t * 2.4); P.barr.push(small({ x: X, z: Z, r: PI / 2 + R.f(-.2, .2), s: 1 }, .8, 1.1)); } }
  // parked vehicles on side streets
  for (const e of W.edges) if (e.k === 'S') { const b = DMAP[Math.min(NR - 1, rowOf(e.v ? (e.a0 + e.a1) / 2 : e.c + 1))][Math.min(NC - 1, colOf(e.v ? e.c + 1 : (e.a0 + e.a1) / 2))], den = { J: .4, G: .36, I: .38, K: .38, b: .24, j: .25, m: .24, h: .28, w: .22, T: .15, B: .25 }[b]; for (const sd of [1, -1]) for (let s = e.a0 + 5; s < e.a1 - 6;) { const roll = R(); if (roll < den) { const bike = R() < .5; const n = bike ? R.i(1, 4) : 1; for (let q = 0; q < n; q++) { const [X, Z] = e.v ? warp(e.c + sd * (bike ? 4.15 : 4), s) : warp(s, e.c - sd * (bike ? 4.15 : 4)); const a = e.v ? warp(e.c, s - 1) : warp(s - 1, e.c), c = e.v ? warp(e.c, s + 1) : warp(s + 1, e.c); let yaw = Math.atan2(c[0] - a[0], c[1] - a[1]); if (sd < 0) yaw += PI; if (bike) yaw += 1.12 + R.f(-.06, .06); W.parks.push({ x: X, z: Z, y: hill(X, Z), r: yaw, bike, seed: R.i(0, 1e6) }); s += bike ? .85 : 0; } s += bike ? 2.2 : 6.2; } else s += R.f(4, 9); } }
}

// ---- beyond the ring road: a skyline that cannot be reached --------------------------------------
function outskirts(R) {
  const add = (x, z, dx, dz, big) => { const [X, Z] = warp(x, z), st = big ? R.pick(['tower', 'tech', 'curtain', 'apt']) : R.pick(['house', 'apt', 'tile', 'old']); addBuilding({ x: X, z: Z, r: yawAt(x, z, dx, dz), w: big ? R.f(20, 30) : R.f(11, 19), d: 15, floors: big ? R.i(8, 17) : R.i(2, 6), st, seed: R.i(1, 9999), tint: rgb(R.pick(TINT[st] || TINT.apt)), d0: 'h', far: true, ghost: true, shop: !big && R() < .6, side: 's' }); };
  for (const [o, big] of [[26, false], [58, true], [108, true]]) for (let t = -800; t < 800; t += R.f(16, 24) * (big ? 1.7 : 1)) { const q = o + R.f(-2, 6) * (big ? 2 : .3); if (R() < .9) add(t, 760 + q, -1, 0, big && R() < .7); if (R() < .9) add(t, -760 - q, 1, 0, big && R() < .7); if (R() < .9) add(760 + q, t, 0, 1, big && R() < .8); if (R() < .9) add(-760 - q, t, 0, -1, big && R() < .6); }
  for (let t = -770; t < 770; t += R.f(9, 15)) for (const [x, z] of [[t, 774], [t, -774], [772, t], [-774, t]]) if (R() < .7) { const [X, Z] = warp(x, z); P.tree.push(tree(R, X, Z, 1)); }
  for (let t = -780; t < 780; t += 24) for (const [x, z, dx, dz] of [[t, 779, 1, 0], [t, -779, 1, 0], [776, t, 0, 1], [-779, t, 0, 1]]) { const [X, Z] = warp(x, z); solidBox(X, Z, yawAt(x, z, dx, dz), 13, .5, -30, 60, { edge: true }); }
}
