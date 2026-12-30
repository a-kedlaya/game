// People and animals. Bodies are lofted meshes; bones are posed in script and handed to the shader in a texture.
import { Geo, RNG, clamp, lerp, hyp, sstep, PI, TAU } from './util.js';
import { bodyMat } from './materials.js';
const THREE = window.THREE, S = Math.sin, C = Math.cos;
const NB = 14, ROWS = 64;
const SKIN = 0, TOP = 1, LOW = 2, HAIR = 3, SHOE = 4, FIXD = 5, FACE = 6, ACC = 7, GLO = 8, W3 = [255, 255, 255];
//               pelvis        spine         chest         head         Larm          Lfore          Rarm           Rfore           Lthigh        Lshin        Lfoot        Rthigh         Rshin         Rfoot
const J = [[0, .95, 0], [0, 1.06, 0], [0, 1.24, 0], [0, 1.49, .0], [.185, 1.41, 0], [.225, 1.13, 0], [-.185, 1.41, 0], [-.225, 1.13, 0], [.092, .92, 0], [.098, .50, 0], [.10, .09, -.01], [-.092, .92, 0], [-.098, .50, 0], [-.10, .09, -.01]], PAR = [-1, 0, 1, 2, 2, 4, 2, 6, 0, 8, 9, 0, 11, 12];

class PG extends Geo {
  constructor() { super(2000); this.bn = []; this.b = [0, 0, 0]; }
  v(...a) { this.bn.push(this.b[0], this.b[1], this.b[2], 0); return super.v(...a); }
  build() { const g = super.build(); g.setAttribute('aBone', new THREE.Float32BufferAttribute(this.bn, 4)); return g; }
  // rings: [x, y, z, rx, rz, bone, bone2, weight, uvY]; k squareness; part per band
  loft(rings, n, part, o = {}) {
    const R = rings.length, P = rings.map(r => { const l = []; for (let i = 0; i <= n; i++) { const a = i / n * TAU, c = S(a), s = C(a); if (o.pt) { l.push(o.pt(a, r)); continue; } const e = o.sq || 1, X = Math.sign(c) * Math.pow(Math.abs(c), e), Z = Math.sign(s) * Math.pow(Math.abs(s), e); let y = r[1]; if (o.wave) y += o.wave(a, r); l.push([r[0] + X * r[3], y, r[2] + Z * r[4]]); } return l; });
    const N = (j, i) => { const a = P[Math.max(0, j - 1)][i], b = P[Math.min(R - 1, j + 1)][i], c = P[j][(i - 1 + n) % n], d = P[j][(i + 1) % n], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]]; const q = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]], l = hyp(...q) || 1; return q.map(k => k / l); };
    const up = o.up ?? rings[R - 1][1] > rings[0][1];
    for (let j = 0; j < R - 1; j++) for (let i = 0; i < n; i++) { const pt = typeof part === 'function' ? part((i + .5) / n * TAU, j, (P[j][i][1] + P[j + 1][i][1]) / 2) : part; if (pt === null) continue; if (Array.isArray(pt)) this.paint(pt[1], pt[0]); else this.paint(o.col || W3, pt); const e = (jj, ii) => { const r = rings[jj]; if (o.bone) this.b = o.bone(ii / n * TAU, r, jj); else this.b = [r[5], r[6] ?? r[5], r[7] || 0]; let nn = N(jj, ii); if (!up) nn = nn.map(k => -k); const uv = o.uv ? o.uv(ii / n * TAU, P[jj][ii][1], jj) : [ii / n, (r[8] ?? P[jj][ii][1]) * 2]; return this.v(...P[jj][ii], ...nn, ...uv); }; const A = e(j, i), B = e(j, i + 1), D = e(j + 1, i + 1), E = e(j + 1, i); if (up) { this.tri(A, B, D); this.tri(A, D, E); } else { this.tri(A, D, B); this.tri(A, E, D); } }
  }
  blob(x, y, z, rx, ry, rz, part, bone, nu = 8, nv = 5, col) { this.b = [bone, bone, 0]; this.paint(col || W3, part); this.ball(x, y, z, rx, ry, rz, nu, nv); }
}

function body(kind) {
  const g = new PG(), hero = kind === 'hero', fem = kind === 'saree' || kind === 'kurta', n = hero ? 16 : 10, lng = hero ? 1 : 0;
  // --- head ---
  const hy = 1.50, H = [[.030, .034, .040, .0], [.052, .056, .026, .018], [.066, .076, .014, .05], [.0735, .090, .004, .095], [.076, .098, -.002, .135], [.0745, .097, -.006, .17], [.064, .084, -.01, .20], [.042, .056, -.012, .222], [.004, .005, -.012, .233]].map(([rx, rz, zc, y]) => [0, hy + y, zc, rx * (fem ? .95 : 1), rz * .98, 3]);
  const face = (a, y) => { const d = Math.abs(((a + PI) % TAU) - PI); return d < 1.28 && y < hy + .175; }; const hn = hero ? 20 : 14;
  g.loft(H, hn, (a, j, y) => (face(a, y) ? FACE : SKIN), { uv: (a, y) => { const d = ((a + PI) % TAU) - PI; return [clamp(.5 + d / 2.9, .02, .98), clamp((y - hy + .004) / .185, .02, .98)]; } });
  g.b = [3, 3, 0]; g.paint(W3, SKIN); { const q = (x, y, z) => [x, hy + y, z], t = q(0, .118, .093), b0 = q(-.014, .072, .094), b1 = q(.014, .072, .094), tip = q(0, .076, .117); g.quad(b0, tip, t, t); g.quad(tip, b1, t, t); g.quad(b0, b1, tip, tip); }
  for (const s of [-1, 1]) g.blob(s * .076, hy + .092, -.008, .010, .028, .017, SKIN, 3, 6, 4);
  g.loft([[0, 1.43, -.008, .056, .055, 2], [0, 1.47, -.006, .050, .052, 2, 3, .4], [0, 1.52, .0, .049, .052, 3]], 10, SKIN);
  // hair or headgear
  if (kind === 'helmet') { g.loft([[0, hy + .035, .0, .108, .12, 3], [0, hy + .08, .0, .122, .138, 3], [0, hy + .15, -.004, .124, .142, 3], [0, hy + .21, -.01, .104, .12, 3], [0, hy + .252, -.012, .06, .07, 3], [0, hy + .266, -.012, .003, .003, 3]], 14, (a, j) => { const d = Math.abs(((a + PI) % TAU) - PI); return d < 1.05 && j < 2 ? (j === 1 ? [FIXD, [10, 12, 14]] : [GLO, W3]) : GLO; }); }
  else if (kind === 'cop') { g.paint([246, 246, 242], FIXD); g.loft([[0, hy + .155, -.004, .086, .108, 3], [0, hy + .20, -.006, .088, .110, 3], [0, hy + .225, .002, .118, .138, 3], [0, hy + .25, -.004, .10, .118, 3], [0, hy + .256, -.004, .003, .003, 3]], 14, (a, j) => [FIXD, j === 0 ? [24, 40, 92] : [246, 246, 242]]); g.b = [3, 3, 0]; g.paint([14, 14, 16], FIXD); g.quad([-.07, hy + .158, .098], [.07, hy + .158, .098], [.05, hy + .142, .155], [-.05, hy + .142, .155]); g.quad([-.05, hy + .143, .156], [.05, hy + .143, .156], [.07, hy + .162, .098], [-.07, hy + .162, .098]); }
  else {
    const fr = fem ? .150 : .158, bk = fem ? .02 : .075, w = a => { const d = Math.abs(((a + PI) % TAU) - PI) / PI; return lerp(fr, bk, sstep(.30, .62, d)); }, big = hero ? .014 : .009;
    const top = .248 + (hero ? .010 : 0), bulk = t => (hero ? lerp(.003, .015, sstep(.02, .6, t)) : big); g.loft((hero ? [0, .1, .22, .36, .5, .64, .78, .9, 1] : [0, .2, .4, .6, .78, .92, 1]).map(t => [0, 0, 0, 0, 0, 3, 3, 0, t]), hn, HAIR, { up: true, col: fem ? undefined : [248, 255, 255], pt: (a, r) => { const y = lerp(w(a) + (hero ? .006 * S(a * 6 + 1) : 0), top, r[8]), k = y > .12 ? Math.sqrt(Math.max(.0004, 1 - Math.pow(clamp((y - .12) / (top - .1195)), 2.5))) : lerp(.88, 1, clamp((y - .0) / .12)), m = hero ? 1 + r[8] * (.030 * S(a * 7 + y * 50) + .026 * S(a * 11 - y * 70 + 2)) : 1, B = bulk(r[8]); return [S(a) * (.0765 + B) * k * m, hy + y, -.008 + C(a) * (.0985 + B) * k * m]; }, uv: (a, y, j) => [a / TAU * 2, fem ? y * 5 : (hero ? [0, .1, .22, .36, .5, .64, .78, .9, 1] : [0, .2, .4, .6, .78, .92, 1])[j]] });
    if (!fem) { for (const s of [-1, 1]) { g.b = [3, 3, 0]; g.paint(W3, HAIR); g.box(s > 0 ? .070 : -.080, hy + .085, .012, s > 0 ? .080 : -.070, hy + .16, .038); } { const Q = RNG(hero ? 12 : 31); for (let i = 0; i < (hero ? 64 : 16); i++) { const a = Q.f(1.2, TAU - 1.2), t = Q.f(.42, .93), y = lerp(.10, top - .012, t), k = y > .12 ? Math.sqrt(Math.max(.0004, 1 - Math.pow(clamp((y - .12) / (top - .1195)), 2.5))) : 1; const e = hero ? 0 : .012; g.blob(S(a) * (hero ? .0885 : .080) * k, hy + y, -.008 + C(a) * (hero ? .1105 : .102) * k, .013 + e + Q() * .008, .017 + e + Q() * .010, .013 + e + Q() * .008, HAIR, 3, 5, 3); } for (let i = 0; i < (hero ? 30 : 0); i++) { const a = Q.f(-1.5, 1.5), r = Q.f(0, .062), f = .5 + .5 * C(a); g.blob(S(a) * r, hy + .228 + .018 * f - r * r * 4.5, C(a) * r * 1.25 + .006, .022, .016 + .008 * f, .026, HAIR, 3, 5, 3); } } }
    else { g.blob(0, hy + .10, -.098, .045, .05, .036, HAIR, 3, 8, 5); g.loft([[0, hy + .10, -.10, .032, .026, 3], [0, hy - .03, -.115, .032, .024, 3, 2, .4], [0, 1.33, -.135, .030, .022, 2], [0, 1.18, -.135, .024, .018, 2, 1, .4], [0, 1.08, -.13, .008, .008, 1]], 7, HAIR); if (kind === 'saree') for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; g.blob(S(a) * .036, hy + .10 + C(a) * .036, -.122, .015, .015, .012, FIXD, 3, 5, 3, [250, 248, 236]); } }
  }
  // --- torso ---
  const f = fem ? [[.82, .165, .125], [.92, .158, .118], [1.02, .128, .098], [1.13, .142, .108], [1.24, .160, .128], [1.34, .162, .112], [1.41, .150, .094], [1.455, .092, .074], [1.475, .056, .058]] : [[.80, .184, .142], [.90, .178, .136], [1.01, .161, .118], [1.12, .170, .118], [1.25, .190, .126], [1.35, .198, .118], [1.42, .176, .100], [1.46, .100, .078], [1.485, .060, .062]];
  const tb = y => y < .94 ? [0, 0, 0] : y < 1.08 ? [0, 1, (y - .94) / .14] : y < 1.26 ? [1, 2, (y - 1.08) / .18] : [2, 2, 0];
  const long = kind === 'kurta'; if (long) g.loft([[0, .52, 0, .215, .185, 0], [0, .68, 0, .195, .165, 0], [0, .84, 0, .170, .134, 0]], n, TOP, { bone: (a, r) => { const s = S(a), t = clamp((.9 - r[1]) / .34) * .92; return s > 0 ? [0, 8, t * clamp(s * 3)] : [0, 11, t * clamp(-s * 3)]; }, uv: (a, y) => [a / TAU * 4, y * 4] });
  g.loft(f.map(([y, rx, rz]) => [0, y, rz * .04, rx, rz, 0]), n, kind === 'saree' ? (a, j) => (j < 3 ? LOW : j === 3 ? SKIN : TOP) : hero ? (a, j) => { const d = Math.abs(((a + PI) % TAU) - PI); return d < .30 && j > 0 ? [FIXD, [232, 230, 222]] : TOP; } : TOP, { sq: .88, bone: (a, r) => tb(r[1]), uv: (a, y) => [a / TAU * 4, y * 4] });
  if (!fem) g.loft([[0, 1.455, 0, .070, .070, 2], [0, 1.50, -.006, .066, .066, 2, 3, .3]], 10, TOP); // collar
  if (!fem && !hero) { g.b = [0, 0, 0]; g.paint([28, 22, 18], FIXD); }
  // --- arms ---
  for (const s of [1, -1]) {
    const A = s > 0 ? 4 : 6, B = A + 1, sh = J[A], el = J[B], wr = [s * .245, .885, .02], lsl = kind === 'cop' ? 0 : hero ? 0 : 0, mid = t => sh.map((q, i) => lerp(q, el[i], t)), fo = t => el.map((q, i) => lerp(q, wr[i], t)); const sl = hero ? 1 : fem ? .42 : .62;
    const cuff = hero ? .16 : 0; g.loft([[s * .146, 1.444, -.002, .004, .006, 2], [s * .154, 1.439, -.002, .030, .038, 2, A, .15], [s * .165, 1.424, 0, .045, .054, 2, A, .35], [s * .175, 1.396, 0, .053, .062, 2, A, .6], [...mid(.18), .057, .063, A], [...mid(sl * .75), .054, .056, A], [...mid(sl), .056, .056, A]].concat(hero ? [[...fo(cuff), .050, .050, B], [...fo(cuff + .03), .053, .053, B]] : []), n - 2, TOP, { uv: (a, y) => [a / TAU, y * 4 + .3] });
    const t0 = hero ? cuff : sl - .06; const sk = hero ? [] : [[...mid(t0), .046, .046, A], [...mid(.86), .042, .043, A]]; g.loft(sk.concat([[...mid(1), .040, .042, A, B, .5], [...fo(.16), .042, .043, B], [...fo(.4), .040, .040, B], [...fo(.8), .029, .027, B], [...fo(1), .026, .022, B]]), n - 2, SKIN);
    g.loft([[wr[0], wr[1] + .01, wr[2], .020, .027, B], [wr[0] + s * .004, wr[1] - .045, wr[2] + .004, .019, .042, B], [wr[0] + s * .003, wr[1] - .09, wr[2] + .008, .017, .041, B], [wr[0] - s * .002, wr[1] - .135, wr[2] + .014, .015, .036, B], [wr[0] - s * .010, wr[1] - .172, wr[2] + .018, .010, .026, B], [wr[0] - s * .014, wr[1] - .182, wr[2] + .018, .002, .004, B]], 8, SKIN); g.b = [B, B, 0]; g.paint(W3, SKIN); g.rod([wr[0], wr[1] - .03, wr[2] + .03], [wr[0] - s * .006, wr[1] - .095, wr[2] + .062], .013, .010, 5);
    if (hero && s > 0) { g.b = [B, B, 0]; g.paint([18, 18, 20], FIXD); g.loft([[...fo(.86), .031, .029, B], [...fo(.95), .029, .027, B]], 8, [FIXD, [18, 18, 20]]); } if (fem) g.loft([[...fo(.90), .030, .028, B], [...fo(.97), .029, .026, B]], 8, [FIXD, [214, 168, 60]]);
  }
  // --- legs ---
  if (kind === 'saree' || kind === 'lungi') {
    const top = kind === 'lungi' ? .98 : .92, bot = kind === 'lungi' ? .20 : .05, rows = [0, .2, .42, .64, .84, .94, 1].map(t => { const y = lerp(top, bot, t); return [0, y, .005, lerp(.166, .188, t), lerp(.126, .165, t), 0, 0, 0, t]; }); g.loft(rows, 14, (a, j) => (j >= 5 ? ACC : LOW), { wave: null, bone: (a, r) => { const s = S(a) * 1.6, w = clamp(.5 - s * .5); return r[1] > .8 ? [0, s > 0 ? 8 : 11, clamp((.95 - r[1]) * 3) * Math.min(1, Math.abs(s))] : r[1] > .45 ? [8, 11, w] : [9, 12, w]; } });
    if (kind === 'saree') { g.loft([[.02, .90, .02, .172, .136, 0], [.03, 1.04, .02, .142, .114, 1], [.05, 1.18, .022, .160, .126, 1, 2, .6], [.06, 1.30, .02, .152, .136, 2], [.105, 1.40, .0, .088, .108, 2], [.125, 1.455, -.01, .045, .080, 2]], 12, (a, j) => { const d = ((a + PI) % TAU) - PI; return j < 1 ? LOW : d > -2.3 && d < 2.3 && !(j > 2 && d < -.7) ? (j === 4 ? ACC : LOW) : null; }); g.loft([[.135, 1.44, -.075, .055, .02, 2], [.10, 1.2, -.135, .085, .018, 2, 1, .5], [.09, .95, -.150, .095, .018, 1, 0, .7], [.09, .70, -.155, .10, .016, 0], [.09, .62, -.155, .10, .016, 0]], 8, (a, j) => (j >= 3 ? ACC : LOW)); }
  } else {
    const slim = kind === 'kurta' ? .82 : 1; for (const s of [1, -1]) { const T = s > 0 ? 8 : 11, K = T + 1, x0 = s * .088, x1 = s * .098; g.loft([...(kind === 'kurta' ? [] : [[x0 * .8, .95, 0, .080, .095, 0], [x0, .87, 0, .090 * slim, .102 * slim, 0, T, .65], [x0, .76, .002, .087 * slim, .096 * slim, T]]), [x1, .62, .004, .074 * slim, .080 * slim, T], [x1, .50, .004, .062 * slim, .066 * slim, T, K, .5], [x1, .38, -.008, .061 * slim, .068 * slim, K], [x1, .22, -.008, .054 * slim, .060 * slim, K], [x1, .085, -.004, .056 * slim, .064 * slim, K]], n - 1, LOW, { uv: (a, y) => [a / TAU * 2, y * 3] }); }
  }
  for (const s of [1, -1]) { const F = s > 0 ? 10 : 13, x = s * .10; const bare = kind === 'lungi' || kind === 'saree', part = bare ? SKIN : SHOE; g.loft([[x, .115, -.008, .040, .046, F - 1, F, .5], [x, .085, -.004, .043, .054, F], [x, .052, .030, .046, .100, F], [x, .022, .042, .047, .128, F], [x, .0, .042, .046, .126, F]], 9, part, { col: hero ? [240, 240, 236] : undefined }); g.b = [F, F, 0]; g.paint(bare ? [70, 46, 30] : [230, 230, 226], FIXD); g.box(x - .047, -.004, -.085, x + .047, .014, .165); }
  if (hero) { // sling bag
    g.b = [2, 1, .5]; g.paint([34, 40, 52], FIXD); g.box(-.24, .92, -.09, -.155, 1.14, .10); const st = [[-.20, 1.12, .03], [-.155, 1.2, .108], [-.06, 1.29, .142], [.03, 1.37, .134], [.09, 1.44, .092], [.115, 1.485, .0], [.07, 1.41, -.108], [-.03, 1.3, -.138], [-.14, 1.2, -.114], [-.20, 1.12, -.02]]; for (let i = 0; i < 9; i++) { g.b = st[i][1] > 1.24 ? [2, 2, 0] : [2, 1, .5]; g.rod(st[i], st[i + 1], .013, .013, 4); }
  }
  return g.build();
}
// Quadrupeds reuse the same bones: arms are the front legs.
function beast(cow) {
  const g = new PG(), k = cow ? 1 : .46, q = (x, y, z) => [x * k, y * k, z * k];
  const R = [[-.78, 1.02, .05, .06], [-.72, 1.08, .20, .24], [-.45, 1.03, .27, .34], [0, 1.0, .29, .37], [.4, 1.04, .26, .34], [.66, 1.12, .20, .27], [.86, 1.24, .12, .18]]; const rows = R.map(([z, y, w, h]) => ({ z: z * k, y: y * k, w: w * k * (cow ? 1 : .72), h: h * k * (cow ? 1 : .74) })), n = 10; g.b = [0, 0, 0]; g.paint(W3, TOP);
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) { const p = (r, a) => { const t = a / n * TAU; return [S(t) * r.w, r.y + C(t) * r.h, r.z]; }, m = a => { const t = a / n * TAU; return [S(t), C(t) * .8, 0]; }, e = (r, a, jj) => { g.b = [0, 3, jj >= 5 ? (jj - 4) * .4 : 0]; const N = m(a), l = hyp(...N); return g.v(...p(r, a), N[0] / l, N[1] / l, 0, a / n * 3, jj * .4); }; const A = e(rows[j], i, j), B = e(rows[j + 1], i, j + 1), D = e(rows[j + 1], i + 1, j + 1), E = e(rows[j], i + 1, j); g.tri(A, B, D); g.tri(A, D, E); }
  if (cow) g.blob(0, 1.42, .52, .13, .16, .2, TOP, 0, 8, 5); g.blob(...q(0, cow ? 1.36 : 1.42, cow ? 1.12 : 1.02), ...q(.12, .13, .17), TOP, 3); g.blob(...q(0, cow ? 1.24 : 1.36, cow ? 1.36 : 1.24), ...q(.075, .085, .17), TOP, 3, 8, 5, [214, 200, 190]); g.blob(...q(0, cow ? 1.2 : 1.37, cow ? 1.51 : 1.4), ...q(.06, .05, .04), FIXD, 3, 6, 4, [30, 24, 24]);
  for (const s of [-1, 1]) { g.blob(...q(s * .19, cow ? 1.4 : 1.52, cow ? 1.05 : .96), ...(cow ? q(.12, .035, .06) : q(.05, .10, .03)), TOP, 3, 6, 4, [190, 170, 160]); g.blob(...q(s * .10, cow ? 1.4 : 1.44, cow ? 1.19 : 1.12), ...q(.02, .024, .024), FIXD, 3, 5, 4, [10, 8, 8]); if (cow) { g.b = [3, 3, 0]; g.paint([196, 182, 150], FIXD); g.rod([s * .09, 1.46, 1.06], [s * .2, 1.62, 1.04], .028, .02, 6); g.rod([s * .2, 1.62, 1.04], [s * .17, 1.76, 1.08], .02, .006, 6); } }
  const leg = (x, z, a, b) => { g.paint(W3, TOP); g.loft([[x * k, .98 * k, z * k, .10 * k, .13 * k, 0, a, .5], [x * k, .72 * k, z * k, .065 * k, .08 * k, a], [x * k, .46 * k, z * k, .05 * k, .055 * k, a, b, .5], [x * k, .2 * k, z * k, .036 * k, .04 * k, b], [x * k, .07 * k, z * k, .045 * k, .05 * k, b], [x * k, 0, z * k + .01, .05 * k, .06 * k, b]], 7, (t, j) => (j >= 4 ? [FIXD, [36, 30, 28]] : TOP)); }; leg(.17, .5, 4, 5); leg(-.17, .5, 6, 7); leg(.17, -.55, 8, 9); leg(-.17, -.55, 11, 12);
  g.b = [1, 1, 0]; g.paint(W3, TOP); g.rod(q(0, 1.12, -.76), q(0, cow ? .72 : 1.38, cow ? -.88 : -1.0), .022 * k * (cow ? 1 : 1.5), .014 * k, 5); if (cow) g.blob(0, .62, -.88, .035, .10, .035, HAIR, 1, 6, 4); return g.build();
}
const JB = k => { const q = (x, y, z) => [x * k, y * k, z * k]; return [q(0, 1, 0), q(0, 1.12, -.76), q(0, 1, 0), q(0, 1.2, .7), q(.17, .95, .5), q(.17, .46, .5), q(-.17, .95, .5), q(-.17, .46, .5), q(.17, .95, -.55), q(.17, .46, -.55), q(.17, .1, -.55), q(-.17, .95, -.55), q(-.17, .46, -.55), q(-.17, .1, -.55)]; }, JCOW = JB(1), JDOG = JB(.46), PBEAST = [-1, 0, 0, 0, 0, 4, 0, 6, 0, 8, 9, 0, 11, 12];

// ---- posing -------------------------------------------------------------------------------------------
const E = new Float32Array(NB * 3), MW = new Float32Array(NB * 12); let root = [0, 0, 0, 0, 0, 0]; // offsets then euler for the pelvis
const set = (b, x, y = 0, z = 0) => { E[b * 3] = x; E[b * 3 + 1] = y; E[b * 3 + 2] = z; }, add = (b, x, y = 0, z = 0, k = 1) => { E[b * 3] += x * k; E[b * 3 + 1] += y * k; E[b * 3 + 2] += z * k; };
function solve(out, o, JJ, PP) {
  for (let b = 0; b < NB; b++) { const x = E[b * 3], y = E[b * 3 + 1], z = E[b * 3 + 2], cx = C(x), sx = S(x), cy = C(y), sy = S(y), cz = C(z), sz = S(z); // R = Rz Ry Rx
    const r0 = cz * cy, r1 = cz * sy * sx - sz * cx, r2 = cz * sy * cx + sz * sx, r3 = sz * cy, r4 = sz * sy * sx + cz * cx, r5 = sz * sy * cx - cz * sx, r6 = -sy, r7 = cy * sx, r8 = cy * cx, j = JJ[b], jx = j[0], jy = j[1], jz = j[2]; let tx = jx - (r0 * jx + r1 * jy + r2 * jz), ty = jy - (r3 * jx + r4 * jy + r5 * jz), tz = jz - (r6 * jx + r7 * jy + r8 * jz); const q = b * 12, p = PP[b];
    if (p < 0) { tx += root[0]; ty += root[1]; tz += root[2]; MW[q] = r0; MW[q + 1] = r1; MW[q + 2] = r2; MW[q + 3] = tx; MW[q + 4] = r3; MW[q + 5] = r4; MW[q + 6] = r5; MW[q + 7] = ty; MW[q + 8] = r6; MW[q + 9] = r7; MW[q + 10] = r8; MW[q + 11] = tz; }
    else { const w = p * 12; for (let r = 0; r < 3; r++) { const a = MW[w + r * 4], c = MW[w + r * 4 + 1], d = MW[w + r * 4 + 2], t = MW[w + r * 4 + 3]; MW[q + r * 4] = a * r0 + c * r3 + d * r6; MW[q + r * 4 + 1] = a * r1 + c * r4 + d * r7; MW[q + r * 4 + 2] = a * r2 + c * r5 + d * r8; MW[q + r * 4 + 3] = a * tx + c * ty + d * tz + t; } } }
  out.set(MW, o);
}
const gait = (ph, sp, run) => { // sp 0..1 stride size
  const A = lerp(.46, .86, run) * sp, K = lerp(.95, 1.75, run) * sp, L = ph, R = ph + PI; root[1] = -.012 - .022 * sp - .02 * run + (.026 + .035 * run) * Math.abs(C(ph)) * sp;
  for (const [t, T] of [[L, 8], [R, 11]]) { const h = -A * S(t) - .06 * run, k = K * Math.pow(Math.max(0, C(t)), 1.2) + .07; set(T, h, 0, 0); set(T + 1, k); set(T + 2, .22 * S(t) * sp - .12 * Math.max(0, C(t)) * sp); }
  for (const [t, a] of [[L, 4], [R, 6]]) { const s = a === 4 ? 1 : -1; set(a, lerp(.42, .85, run) * sp * S(t) + .03, 0, s * .06); set(a + 1, -lerp(.22, 1.45, run) - .18 * sp * Math.max(0, -S(t))); }
  set(0, .02 + .03 * run, .07 * sp * S(ph)); set(1, .03 + .14 * run, -.05 * sp * S(ph)); set(2, .02 + .05 * run, -.10 * sp * S(ph)); set(3, -.05 - .12 * run, .06 * sp * S(ph));
};
// Seated: how far the back leans, then where the left hand and ankle rest, in the figure's own frame with the hips at 0, .95, 0. The right side mirrors them.
const SIT = { car: [-.20, [.14, 1.28, .36], [.10, .75, .62]], auto: [.12, [.31, 1.25, .38], [.13, .68, .42]], scooter: [.18, [.31, 1.25, .53], [.09, .57, .37]], bike: [.52, [.31, 1.19, .49], [.20, .40, .17]], pass: [-.04, [.13, 1.03, .33], [.09, .72, .44]], pillion: [.12, [.13, 1.12, .30], [.17, .56, .22]] }, SAT = {};
function sat(n) { if (SAT[n]) return SAT[n]; const was = E.slice(), r = root, [l, h, f] = SIT[n]; E.fill(0); root = [0, 0, 0]; set(0, l * .2); set(1, l * .45); set(2, l * .35); set(3, -l * .8); for (const q of [1, -1]) { limb(q > 0 ? 4 : 6, [h[0] * q, h[1], h[2]]); limb(q > 0 ? 8 : 11, [f[0] * q, f[1], f[2], 0, q * (n === 'car' ? .08 : .14)]); } SAT[n] = E.slice(); E.set(was); root = r; return SAT[n]; }
function still(p, t) {
  E.fill(0); root = [0, 0, 0]; const s = p.seat && SIT[p.seat];
  if (p.beast) { const sp = clamp(p.sp / 1.4), ph = p.ph, A = .42 * sp; for (const [o, a] of [[0, 4], [PI, 6], [PI * .9, 8], [-.1 * PI, 11]]) { set(a, -A * S(ph + o)); set(a + 1, (a < 8 ? .7 : .75) * sp * Math.max(0, C(ph + o))); } set(1, .1, .35 * S(t * (p.beast === 'dog' ? 9 : 1.7) + p.seed)); set(3, (p.graze || 0) * .95 + .05 * S(ph * 2) * sp + .04 * S(t + p.seed), .25 * S(t * .5 + p.seed)); if (p.lie) { root[1] = -.5 * (p.beast === 'dog' ? .5 : 1.4); for (const a of [4, 6]) { set(a, -1.35); set(a + 1, 2.4); } for (const a of [8, 11]) { set(a, -1.3); set(a + 1, 2.3); } } return; }
  if (p.fall > 0) { // knocked over, then getting up
    const k = sstep(0, .35, p.fall) * (1 - sstep(p.down - .9, p.down, p.fall)); set(0, (p.fdir || 1) * -1.52 * k, .3 * k); root[1] = -.80 * k; const w = S(p.fall * 11) * .35 * (1 - sstep(0, 1.1, p.fall)); set(4, -1.1 * k + w, 0, .9 * k); set(6, -.7 * k - w, 0, -1.0 * k); set(5, -.7 * k); set(7, -1.0 * k); set(8, -.5 * k + w, 0, .15 * k); set(11, -.15 * k - w); set(9, .9 * k); set(12, .5 * k); set(3, .25 * k); return;
  }
  if (s) { E.set(sat(p.seat)); add(3, 0, p.look || 0); const st = p.steer || 0; if (p.seat !== 'pass' && p.seat !== 'pillion') { add(4, -st * .22); add(6, st * .22); add(1, 0, st * .06); } root[1] = S(t * 9 + p.seed) * .003; if (p.seat === 'pass' && p.phone) { set(6, -.5, 0, -.1); set(7, -1.9); set(3, .35); } return; }
  const run = sstep(2.6, 4.6, p.sp), sp = clamp(p.sp / (run > .5 ? 5.2 : 1.45), 0, 1.1); gait(p.ph, sp, run); const id = 1 - clamp(p.sp * 2);
  if (id > .01) { const b = S(t * 1.6 + p.seed); add(2, .012 * b, 0, 0, id); add(0, 0, 0, .025 * S(t * .5 + p.seed), id); add(3, 0, .22 * S(t * .37 + p.seed * 2), 0, id); add(4, .02 * b, 0, .06, id); add(6, .02 * b, 0, -.06, id); add(8, 0, 0, .05, id); add(11, 0, 0, -.05, id); }
  if (p.act === 'phone') { set(6, -.75, .25, -.18); set(7, -2.25, 0, .35); add(3, .05, -.15, -.1); } else if (p.act === 'text') { set(6, -.55, .3, -.05); set(7, -1.55); set(4, -.45, -.3, .05); set(5, -1.45); add(3, .42); } else if (p.act === 'talk') { set(6, -.5 + .25 * S(t * 3.1 + p.seed), .2, -.15); set(7, -1.25 + .35 * S(t * 4.3 + p.seed)); } else if (p.act === 'hail') { set(6, -2.55 + .14 * S(t * 7), 0, -.35); set(7, -.35 + .2 * S(t * 7)); } else if (p.act === 'cross') { set(4, -.55, .55, .1); set(5, -1.95, 0, -.4); set(6, -.55, -.55, -.1); set(7, -1.95, 0, .4); } else if (p.act === 'work') { set(6, -.75 + .2 * S(t * 5 + p.seed), .1, -.1); set(7, -.95); set(4, -.7 + .15 * S(t * 5 + p.seed + 1), -.1, .1); set(5, -1.0); add(1, .16); add(3, .2); } else if (p.act === 'signal') { const k = S(t * 1.4 + p.seed) > 0; set(k ? 6 : 4, -1.5, 0, k ? -.9 : .9); set(k ? 7 : 5, -.1); }
  if (p.carry) { set(4, -.75, 0, .08); set(5, -1.15); set(6, -.75, 0, -.08); set(7, -1.15); }
  if (p.punch > 0) { const k = S(clamp(p.punch / .36) * PI), r = p.pside ? 6 : 4, l = p.pside ? 4 : 6, q = p.pside ? -1 : 1; set(l, -.75, 0, -q * .15); set(l + 1, -1.95); set(r, -1.55 * k - .4, q * .2 * k, q * .1); set(r + 1, -1.9 + 1.75 * k); add(2, .1 * k, -q * .55 * k); add(1, .08 * k, -q * .2 * k); }
  if (p.air > 0) { const k = p.air; add(8, -.5 * k); add(9, .8 * k); add(11, .1 * k); add(12, .6 * k); add(4, -.5 * k, 0, .5 * k); add(6, -.5 * k, 0, -.5 * k); }
  if (p.aim) add(3, 0, p.aim);
}
// Two-bone reach: turns a shoulder or hip and the joint after it until the hand or ankle is on a point given in the figure's own frame.
const TMP = new Float32Array(NB * 12), EA = new Float32Array(NB * 3), bones = () => solve(TMP, 0, J, PAR), END = { 4: [.243, .80, .03], 6: [-.243, .80, .03], 8: J[10], 11: J[13] };
function limb(b, T, k = 1) {
  const A = J[b], B = J[b + 1], q = END[b], bend = b > 7 ? 1 : -1, l1 = hyp(A[0] - B[0], A[1] - B[1], A[2] - B[2]), l2 = hyp(B[0] - q[0], B[1] - q[1], B[2] - q[2]), w = PAR[b] * 12, i = b * 3, was = [E[i], E[i + 1], E[i + 2], E[i + 3]]; let tx = T[0], ty = T[1], tz = T[2];
  for (let n = 0; n < 3; n++) {
    bones(); const x = tx - MW[w + 3], y = ty - MW[w + 7], z = tz - MW[w + 11]; let dx = MW[w] * x + MW[w + 4] * y + MW[w + 8] * z - A[0], dy = MW[w + 1] * x + MW[w + 5] * y + MW[w + 9] * z - A[1], dz = MW[w + 2] * x + MW[w + 6] * y + MW[w + 10] * z - A[2]; const d = hyp(dx, dy, dz) || .01, L = clamp(d, .16, l1 + l2 - .003); dx /= d; dy /= d; dz /= d;
    const f = Math.acos(clamp((L * L - l1 * l1 - l2 * l2) / (2 * l1 * l2), -1, 1)), g = Math.atan2(dz, .3 * Math.abs(dx) - dy), a = Math.atan2(-bend * l2 * S(f), l1 + l2 * C(f)) - g, py = -C(g), pz = S(g), ca = C(a), sa = S(a); // swing forward in the body's own plane, then the shortest turn sideways
    const vx = py * dz - pz * dy, vy = pz * dx, vz = -py * dx, k = 1 / (1 + Math.max(-.98, py * dy + pz * dz)), R = [1 - k * (vy * vy + vz * vz), k * vx * vy - vz, k * vx * vz + vy, k * vx * vy + vz, 1 - k * (vx * vx + vz * vz), k * vy * vz - vx, k * vx * vz - vy, k * vy * vz + vx, 1 - k * (vx * vx + vy * vy)];
    set(b, Math.atan2(R[7] * ca + R[8] * sa, R[8] * ca - R[7] * sa), Math.asin(clamp(-R[6], -1, 1)), Math.atan2(R[3], R[0])); E[i + 3] = bend * f;
    if (d > l1 + l2 || n === 2) break; bones(); const v = (b + 1) * 12; tx += T[0] - (MW[v] * q[0] + MW[v + 1] * q[1] + MW[v + 2] * q[2] + MW[v + 3]); ty += T[1] - (MW[v + 4] * q[0] + MW[v + 5] * q[1] + MW[v + 6] * q[2] + MW[v + 7]); tz += T[2] - (MW[v + 8] * q[0] + MW[v + 9] * q[1] + MW[v + 10] * q[2] + MW[v + 11]);
  }
  if (b > 7) { // the foot keeps its own heading and pitch whatever the leg does
    bones(); const v = (b + 1) * 12, p = T[3] || 0, y = T[4] || 0, cy = C(y), sy = S(y), cp = C(p), sp = S(p), D = [cy, sy * sp, sy * cp, 0, cp, -sp, -sy, cy * sp, cy * cp], R = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) R.push(MW[v + r] * D[c] + MW[v + 4 + r] * D[3 + c] + MW[v + 8 + r] * D[6 + c]); set(b + 2, clamp(Math.atan2(R[7], R[8]), -1, 1.1), clamp(Math.asin(clamp(-R[6], -1, 1)), -.8, .8), clamp(Math.atan2(R[3], R[0]), -.5, .5));
  }
  if (k < 1) for (let n = 0; n < 4; n++) E[i + n] = lerp(was[n], E[i + n], k);
}
const blend = (w, y = 0) => { for (let i = 0; i < E.length; i++) E[i] = lerp(E[i], EA[i], w); for (let i = 0; i < 3; i++) root[i] = lerp(root[i], EA.r[i], w); root[1] += y; };
const keep = () => { EA.set(E); EA.r = root; }; // the pose just made, put by to blend with
// The pose for this moment. rig: feet and hands placed by a script, blended from walking (g) and into a seat (w). from: leaving a seat without a script.
export function pose(p, t) {
  const r = p.rig, f = p.from; if (!r) { if (f && f.w > 0) { const o = [p.seat, p.fall]; p.seat = f.seat; p.fall = 0; still(p, t); keep(); [p.seat, p.fall] = o; still(p, t); blend(f.w, f.y * f.w); } else still(p, t); if (p.ease > 0 && p.last) { EA.set(p.last); EA.r = [0, 0, 0]; blend(p.ease * p.ease * (3 - 2 * p.ease)); } return; }
  E.fill(0); root = [0, 0, 0]; const [pi, si, tw] = r.lean; set(0, pi * .34, 0, si * .5); set(1, pi * .36, tw * .4, si * .3); set(2, pi * .30, tw * .6, si * .2); set(3, r.head[0], r.head[1]); set(4, .04 - pi * .8, 0, .08); set(5, -.30); set(6, .04 - pi * .8, 0, -.08); set(7, -.30);
  for (const [b, T] of [[8, r.fl], [11, r.fr]]) limb(b, T); for (const [b, T] of [[4, r.hl], [6, r.hr]]) if (T && T[3] > 0) limb(b, T, T[3]);
  if (r.g > 0 || r.w > 0) { const mine = E.slice(), mr = root, o = p.seat; p.rig = null; if (r.g > 0) { p.seat = null; still(p, t); keep(); E.set(mine); root = [...mr]; blend(r.g); mine.set(E); } const r2 = root; if (r.w > 0) { p.seat = r.seat; still(p, t); keep(); E.set(mine); root = [...r2]; blend(r.w); } p.seat = o; p.rig = r; }
  (p.last ||= new Float32Array(NB * 3)).set(E);
}

// ---- instanced drawing -----------------------------------------------------------------------------------
const KINDS = { hero: 1, man: 30, helmet: 34, saree: 16, kurta: 18, lungi: 8, cop: 8, cow: 4, dog: 8 };
export class Crowd {
  constructor(scene, map) {
    this.data = new Float32Array(NB * 3 * 4 * ROWS * 2); this.rows = ROWS * 2; const t = this.tex = new THREE.DataTexture(this.data, NB * 3, this.rows, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; this.mat = bodyMat(map, t); this.b = {};
    for (const k in KINDS) { const g = k === 'cow' || k === 'dog' ? beast(k === 'cow') : body(k), n = KINDS[k], m = new THREE.InstancedMesh(g, this.mat, n); m.frustumCulled = false; m.count = 0; m.matrixAutoUpdate = false; m.userData.kind = 'people'; const a = { m, n: 0, max: n }; a.row = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); g.setAttribute('iRow', a.row); for (const c of ['iC0', 'iC1', 'iC2', 'iC3']) { a[c] = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); g.setAttribute(c, a[c]); a[c].setUsage(THREE.DynamicDrawUsage); } this.b[k] = a; scene.add(m); }
  }
  begin() { this.row = 0; for (const k in this.b) this.b[k].n = 0; }
  // y is the ground (or seat) height; extra pitch and roll come from the vehicle being ridden
  put(p, t) {
    const a = this.b[p.kind]; if (!a || a.n >= a.max || this.row >= this.rows) return; pose(p, t); const cow = p.kind === 'cow'; solve(this.data, this.row * NB * 12, p.beast ? (cow ? JCOW : JDOG) : J, p.beast ? PBEAST : PAR); const i = a.n++, m = a.m.instanceMatrix.array, o = i * 16, s = p.size || 1, y = p.yaw, pi = p.pitch || 0, r = p.rollV || 0, cy = C(y), sy = S(y), cx = C(pi), sx = S(pi), cz = C(r), sz = S(r);
    m[o] = (cy * cz + sy * sx * sz) * s; m[o + 1] = cx * sz * s; m[o + 2] = (-sy * cz + cy * sx * sz) * s; m[o + 4] = (-cy * sz + sy * sx * cz) * s; m[o + 5] = cx * cz * s; m[o + 6] = (sy * sz + cy * sx * cz) * s; m[o + 8] = sy * cx * s; m[o + 9] = -sx * s; m[o + 10] = cy * cx * s; let px = p.x, py = p.y, pz = p.z; if (p.off) { const q = p.off, dy = q[1] - .95 * s; px += (m[o] * q[0] + m[o + 4] * dy + m[o + 8] * q[2]) / 1; py += (m[o + 1] * q[0] + m[o + 5] * dy + m[o + 9] * q[2]) / 1; pz += (m[o + 2] * q[0] + m[o + 6] * dy + m[o + 10] * q[2]) / 1; } m[o + 12] = px; m[o + 13] = py; m[o + 14] = pz; m[o + 15] = 1; if (p.M) m.set(p.M, o); /* placed by a script */ a.row.array[i] = this.row++; const c = p.look4; for (let k = 0; k < 4; k++) { const d = a['iC' + k].array, q = c[k]; d[i * 4] = q[0] / 255; d[i * 4 + 1] = q[1] / 255; d[i * 4 + 2] = q[2] / 255; d[i * 4 + 3] = q[3]; }
  }
  end() { this.tex.needsUpdate = true; for (const k in this.b) { const a = this.b[k]; a.m.count = a.n; a.m.visible = a.n > 0; if (!a.n) continue; a.m.instanceMatrix.needsUpdate = a.row.needsUpdate = true; for (let c = 0; c < 4; c++) a['iC' + c].needsUpdate = true; } }
}

// ---- wardrobe ------------------------------------------------------------------------------------------------
const SK = [[122, 78, 52], [140, 92, 62], [158, 106, 74], [104, 66, 44], [176, 124, 90], [134, 86, 58], [92, 58, 40]], SH = [[232, 230, 222], [70, 104, 156], [178, 58, 52], [58, 122, 92], [226, 176, 62], [120, 132, 144], [44, 50, 66], [196, 122, 74], [150, 176, 200], [104, 70, 110], [232, 208, 180], [30, 84, 96]], PT = [[38, 44, 60], [30, 32, 38], [92, 84, 72], [58, 66, 86], [120, 104, 80], [70, 74, 80]], SR = [[178, 32, 58], [24, 104, 92], [214, 128, 34], [92, 40, 118], [28, 72, 146], [206, 62, 116], [64, 122, 48], [226, 186, 60]], AC = [[226, 180, 70], [236, 206, 110], [196, 40, 50], [244, 238, 220], [40, 40, 90]];
// colour rows: skin+hair, top+pattern, lower+denim/face, accent
export function dress(kind, R) {
  const skin = R.pick(SK), top = R.pick(SH), low = R.pick(PT), ac = R.pick(AC), fem = kind === 'saree' || kind === 'kurta', grey = R() < .14 ? .28 : .02;
  if (kind === 'cow') return [[0, 0, 0, .02], [...R.pick([[226, 218, 204], [150, 104, 70], [196, 176, 150], [70, 58, 50]]), 0], [0, 0, 0, 0], [0, 0, 0, 0]]; if (kind === 'dog') return [[0, 0, 0, .02], [...R.pick([[176, 124, 76], [208, 176, 132], [60, 48, 42], [226, 216, 200]]), 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  if (kind === 'cop') return [[...skin, .02], [244, 244, 240, 0], [128, 106, 72, 0], [30, 26, 24, 0]];
  if (kind === 'saree') { const s = R.pick(SR); return [[...skin, grey], [...R.pick(SR), 0], [...s, 2], [...ac, 0]]; }
  if (kind === 'kurta') return [[...skin, .02], [...R.pick(SR), R() < .5 ? 3 : 0], [...R.pick([[240, 236, 226], [30, 30, 36], ...SR]), 2], [...ac, 0]];
  if (kind === 'lungi') return [[...skin, .3], [240, 238, 230, 0], [236, 234, 226, 0], [...R.pick([[60, 110, 60], [180, 40, 40], [40, 60, 130]]), 0]];
  if (kind === 'helmet') return [[...skin, .02], [...top, R() < .3 ? 1 : 0], [...low, R() < .5 ? 1 : 0], [...R.pick([[22, 22, 26], [236, 236, 232], [178, 34, 34], [30, 72, 150], [240, 186, 40]]), 0]];
  return [[...skin, grey], [...top, R() < .34 ? 1 : R() < .2 ? 2 : 0], [...low, R() < .5 ? 1 : 0], [...R.pick([[40, 34, 30], [90, 60, 40], [230, 230, 226]]), 0]];
}
export const HERO = [[146, 96, 66, .015], [186, 52, 40, 1], [44, 58, 92, 1], [235, 235, 230, 0]];
