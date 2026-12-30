// People on foot, vendors, dogs and cows. They follow footpaths, cross roads badly, and run when things go wrong.
import { clamp, lerp, hyp, damp, dampAng, angDiff, PI, TAU, RNG } from './util.js';
import { W, warp, unwarp, hill, ground, blockAt, KERB, CLS, placeName } from './world.js';
import { G, pushOut, carBox, boxCircle } from './sim.js';
import { seen } from './traffic.js';
import { dress } from './people.js';
import { slide, unhop } from './board.js';
const S = Math.sin, C = Math.cos;
const DENS = { J: 1.5, G: 1.15, I: 1.1, K: 1.1, b: .8, j: .8, m: .75, h: .8, w: .55, T: .8, B: 1 };

// A block's walking loop: 0 north side eastward, 1 east side southward, 2 south side westward, 3 west side northward.
const loop = (b, d) => [[b.x0 + d, b.z0 + d], [b.x1 - d, b.z0 + d], [b.x1 - d, b.z1 - d], [b.x0 + d, b.z1 - d]];
export function makePed(kind, x, z, yaw, o = {}) { const R = G.R; return Object.assign({ kind, x, y: hill(x, z) + KERB, z, yaw, vx: 0, vz: 0, sp: 0, ph: R() * TAU, seed: R() * 60, fall: 0, down: 2 + R(), punch: 0, air: 0, hp: 3, look4: dress(kind, R), size: kind === 'saree' || kind === 'kurta' ? R.f(.88, .97) : R.f(.95, 1.06), state: 'idle', wait: 5, act: null, r: .28, pace: R.f(1.05, 1.65) }, o); }
const KIND = () => { const r = G.R(); return r < .52 ? 'man' : r < .70 ? 'kurta' : r < .88 ? 'saree' : r < .95 ? 'lungi' : 'man'; };

function walkerOn(b) { const R = G.R, d = b.fw - R.f(.35, .95), L = loop(b, Math.max(.8, d)), k = R.i(0, 3), t = R(), a = L[k], e = L[(k + 1) % 4], [X, Z] = warp(lerp(a[0], e[0], t), lerp(a[1], e[1], t)); return { X, Z, k, t, d: Math.max(.8, d), b }; }
let carts = [], cartT = 0;
export function folk(dt, cap) {
  const F = G.focus, R = G.R, P = G.peds; const late = G.hour < 5 ? .18 : G.hour < 6.5 ? .5 : G.hour > 22.5 ? .4 : 1, rain = 1 - .45 * (G.wet || 0);
  let n = 0; for (const p of P) if (p.auto) n++; const b0 = blockAt(...unwarp(F.x, F.z)), want = cap * late * rain * (b0 ? DENS[b0.d] || .8 : .4);
  for (let q = 0; n < want && q < 4; q++) { const a = R() * TAU, r = R.f(18, 82), bx = blockAt(...unwarp(F.x + S(a) * r, F.z + C(a) * r)); if (!bx) continue; const w = walkerOn(bx), d = hyp(w.X - F.x, w.Z - F.z); if (d > 88 || d < 14 || (d < 60 && seen(w.X, w.Z, .12) && !(G.warm > 0)) || Math.abs(hill(w.X, w.Z) - F.y) > 9) continue; const dog = R() < .055, p = makePed(dog ? 'dog' : KIND(), w.X, w.Z, 0, { auto: 1, b: w.b, k: w.k, t: w.t, d: w.d, dir: R.chance(.5) ? 1 : -1, state: R() < .22 ? 'idle' : 'walk', wait: R.f(4, 16) }); if (dog) { p.beast = 'dog'; p.r = .2; p.lie = p.state === 'idle' ? 1 : 0; p.pace = 1.2; } else if (p.state === 'idle') p.act = R.pick(['phone', 'text', 'talk', null, 'cross']); else if (R() < .12) p.act = R() < .5 ? 'phone' : 'text'; p.yaw = R() * TAU; P.push(p); n++; }
  // vendors stand at the nearest carts
  cartT -= dt; if (cartT < 0) { cartT = .9; carts = W.props.cart.filter(c => c.live && hyp(c.x - F.x, c.z - F.z) < 58).sort((a, b) => hyp(a.x - F.x, a.z - F.z) - hyp(b.x - F.x, b.z - F.z)).slice(0, Math.round(cap * .3)); for (const c of carts) if (!c.man || !P.includes(c.man)) { const s = -1, x = c.x + S(c.r) * .95 * s, z = c.z + C(c.r) * .95 * s; if (hyp(x - F.x, z - F.z) < 12 && !(G.warm > 0)) continue; c.man = makePed(R() < .3 ? 'saree' : R() < .3 ? 'lungi' : 'man', x, z, c.r, { state: 'post', act: 'work', cart: c }); P.push(c.man); } }
  // shoppers gather round the carts
  if (carts.length && n < want + 6 && R() < dt * 5 + (G.warm > 0 ? 1 : 0)) { const c = R.pick(carts), a = c.r + PI + R.f(-.9, .9), r = R.f(1.25, 2), x = c.x - S(a) * r, z = c.z - C(a) * r; if ((c.shop || 0) < 2 && (G.warm > 0 || (hyp(x - F.x, z - F.z) > 16 && !seen(x, z, .05))) && !P.some(q => hyp(q.x - x, q.z - z) < .7)) { c.shop = (c.shop || 0) + 1; P.push(makePed(KIND(), x, z, Math.atan2(c.x - x, c.z - z), { auto: 1, state: 'idle', wait: R.f(15, 50), act: R.pick(['talk', null, 'text', 'talk']), d: 1.2, dir: 1 })); } }
  // cows now and then on quiet streets
  if (G.cows === undefined) G.cows = 0; if (G.cows < 3 && R() < dt * .5) { const a = R() * TAU, bx = blockAt(...unwarp(F.x + S(a) * 70, F.z + C(a) * 70)); if (bx && !bx.sup && 'bjmJh'.includes(bx.d)) { const k = R.i(0, 3), cls = [bx.cls.n, bx.cls.e, bx.cls.s, bx.cls.w][k]; if (cls === 'S') { const L = loop(bx, -1.15), i = L[k], e = L[(k + 1) % 4], t = R.f(.2, .8), [X, Z] = warp(lerp(i[0], e[0], t), lerp(i[1], e[1], t)); if (hyp(X - F.x, Z - F.z) > 40 && !seen(X, Z, .1) && !G.cars.some(v => hyp(v.x - X, v.z - Z) < 4)) { const c = makePed('cow', X, Z, k * PI / 2 + PI / 2 + R.f(-.4, .4), { beast: 'cow', state: 'graze', r: .75, y: hill(X, Z), lie: R() < .35 ? 1 : 0, wait: R.f(10, 40), size: R.f(.9, 1.05) }); P.push(c); G.cows++; } } } }
  for (let i = P.length - 1; i >= 0; i--) { const p = P[i], d = hyp(p.x - F.x, p.z - F.z); if (p.keep) { step(p, dt, d); continue; } if (d > 100 || (d > 62 && p.state === 'flee' && !seen(p.x, p.z)) || (p.state === 'post' && p.cart && !p.cart.live && p.fall <= 0 && p.state === 'post')) { if (p.kind === 'cow') G.cows--; if (p.state === 'post' && d <= 100) { scare(p, p.x + 1, p.z, 5); continue; } P.splice(i, 1); continue; } step(p, dt, d); }
}
const FACE = (p, x, z, k, dt) => { p.yaw = dampAng(p.yaw, Math.atan2(x - p.x, z - p.z), k, dt); };
export function scare(p, x, z, t = 6) { if (p.beast === 'cow' || p.fall > 0 || p.brave) return; p.state = 'flee'; p.wait = t + G.R() * 3; p.lie = 0; p.act = null; const a = Math.atan2(p.x - x, p.z - z) + G.R.f(-.7, .7); p.fx = S(a); p.fz = C(a); }
export function panic(x, z, r) { for (const p of G.peds) if (hyp(p.x - x, p.z - z) < r && p.state !== 'flee') scare(p, x, z); }

function step(p, dt, d) {
  const R = G.R; if (p.slip) { slide(p, dt); return; } if (p.trip && p.brain !== p.trip.f) unhop(p); if (p.punch > 0) p.punch = Math.max(0, p.punch - dt);
  if (p.fall > 0) { p.fall += dt; const g = ground(p.x, p.z, p.y + .5); p.vy = (p.vy || 0) - 14 * dt; p.y += p.vy * dt; if (p.y < g.y) { p.y = g.y; p.vy = 0; p.vx *= Math.exp(-3.2 * dt); p.vz *= Math.exp(-3.2 * dt); } p.x += p.vx * dt; p.z += p.vz * dt; pushOut(p, .3, false); if (p.fall > p.down) { p.fall = 0; if (p.hp <= 0 && p.foe) { p.fall = .5; p.down = 1e9; p.out = 1; } else if (p.foe) p.state = 'fight'; else scare(p, p.x - S(p.yaw), p.z - C(p.yaw), 7); } return; }
  if (p.brain) { p.brain(p, dt); return; }
  // jump clear of a fast car
  if (d < 40 && !p.beast && p.state !== 'post') for (const v of G.cars) { const sp = hyp(v.vx, v.vz); if (sp < 5 || !v.dyn) continue; const dx = p.x - v.x, dz = p.z - v.z, f = (dx * v.vx + dz * v.vz) / sp, l = (dx * v.vz - dz * v.vx) / sp; if (f > 0 && f < sp * 1.15 && Math.abs(l) < v.T.W / 2 + .7) { p.state = 'flee'; p.wait = 2.6; p.act = null; const q = Math.sign(l) || 1; p.fx = q * v.vz / sp + v.vx / sp * .35; p.fz = -q * v.vx / sp + v.vz / sp * .35; p.quick = 1; break; } }
  let tx = 0, tz = 0, sp = 0;
  if (p.state === 'flee') { p.wait -= dt; sp = p.beast ? 5 : p.quick ? 5.4 : 4.3 + p.pace * .4; tx = p.fx; tz = p.fz; if (p.wait <= 0) { p.quick = 0; rejoin(p); } }
  else if (p.state === 'walk') {
    const L = loop(p.b, p.d), i = p.dir > 0 ? (p.k + 1) % 4 : p.k, g = p.to || L[i], [X, Z] = warp(g[0], g[1]), dx = X - p.x, dz = Z - p.z, q = hyp(dx, dz); sp = p.pace; // aim along the straight in map space so curved streets are followed
    const u = unwarp(p.x, p.z), ex = g[0] - u[0], ez = g[1] - u[1], el = hyp(ex, ez) || 1, k = Math.min(1, 7 / el), [NX, NZ] = warp(u[0] + ex * k, u[1] + ez * k); tx = NX - p.x; tz = NZ - p.z; if (q < .9) { if (p.to) { p.to = null; const b = blockAt(g[0], g[1]); if (b) { p.b = b; const c = loop(b, p.d); let m = 0, bd = 1e9; c.forEach((v, j) => { const e = hyp(v[0] - g[0], v[1] - g[1]); if (e < bd) { bd = e; m = j; } }); p.dir = R.chance(.5) ? 1 : -1; p.k = p.dir > 0 ? m : (m + 3) % 4; } } else { const c = i; if (R() < .34 && !p.beast) { const o = [[[0, -1], [-1, 0]], [[0, -1], [1, 0]], [[0, 1], [1, 0]], [[0, 1], [-1, 0]]][c][R.i(0, 1)], b = p.b, cls = CLS[o[1] ? (o[1] < 0 ? b.cls.n : b.cls.s) : o[0] < 0 ? b.cls.w : b.cls.e], w = 2 * cls.hw + 2 * p.d, t = [g[0] + o[0] * w, g[1] + o[1] * w], nb = blockAt(t[0], t[1]); if (nb && nb !== b) p.to = t; } if (!p.to) p.k = p.dir > 0 ? c : (c + 3) % 4; } }
    if (!p.to && R() < dt * .012) { p.state = 'idle'; p.wait = R.f(3, 11); p.act = p.beast ? null : R.pick(['text', 'phone', null, 'cross']); p.lie = p.beast ? 1 : 0; }
    if (p.stuck > 1.2) { p.stuck = 0; p.dir *= -1; p.k = p.dir > 0 ? (p.k) : p.k; p.to = null; }
  } else if (p.state === 'idle') { p.wait -= dt; if (p.wait <= 0 && p.auto) { if (!p.b) { rejoin(p); return; } p.state = 'walk'; p.lie = 0; p.act = R() < .1 ? 'phone' : null; } }
  else if (p.state === 'graze') { p.wait -= dt; p.graze = damp(p.graze || 0, p.lie ? 0 : (S(G.t * .3 + p.seed) > .1 ? 1 : 0), 2, dt); }
  else if (p.state === 'chase') { const v = p.prey; p.wait -= dt; if (!v || p.wait < 0) { rejoin(p); } else { tx = v.x - p.x; tz = v.z - p.z; sp = 7; } }
  // dogs go after two-wheelers
  if (p.beast === 'dog' && p.state !== 'chase' && p.state !== 'flee' && d < 40) { const v = G.me.car; if (v?.T.two && Math.abs(v.sp) > 5 && hyp(v.x - p.x, v.z - p.z) < 9 && R() < dt * 1.5) { p.state = 'chase'; p.prey = v; p.wait = 4; p.lie = 0; G.fire('bark', p); } }
  if (sp > 0) { const l = hyp(tx, tz) || 1; tx /= l; tz /= l; p.yaw = dampAng(p.yaw, Math.atan2(tx, tz), sp > 3 ? 9 : 5, dt); const k = damp(p.sp, sp, 5, dt); p.sp = k; const ox = p.x, oz = p.z; p.x += S(p.yaw) * k * dt; p.z += C(p.yaw) * k * dt; if (d < 55) pushOut(p, p.r, d < 45); const mv = hyp(p.x - ox, p.z - oz); p.stuck = mv < k * dt * .35 ? (p.stuck || 0) + dt : 0; if (p.state === 'flee' && p.stuck > .3) { const a = Math.atan2(p.fx, p.fz) + 1.3; p.fx = S(a); p.fz = C(a); p.stuck = 0; } if (d < 60) { const g = ground(p.x, p.z, p.y + .4); if (g.kind === 'water') { p.fx = -p.fx; p.fz = -p.fz; p.x = ox; p.z = oz; p.dir *= -1; } else p.y = damp(p.y, g.y, 14, dt); } else p.y = hill(p.x, p.z) + KERB; p.vx = S(p.yaw) * k; p.vz = C(p.yaw) * k; }
  else { p.sp = damp(p.sp, 0, 8, dt); p.vx = p.vz = 0; if (p.state === 'idle' && !p.beast && d < 3.2 && !p.act) FACE(p, G.me.x, G.me.z, 3, dt); }
  p.ph += p.sp * (p.beast ? (p.beast === 'dog' ? 7 : 3.2) : p.sp > 3 ? 2.35 : 3.55) * dt / (p.size || 1);
}
function rejoin(p) { const u = unwarp(p.x, p.z), b = blockAt(...u); if (!b || !p.auto) { p.state = 'idle'; p.wait = 6; return; } p.b = b; p.d ||= 1.2; p.dir ||= G.R() < .5 ? 1 : -1; p.state = 'walk'; p.to = null; const L = loop(b, p.d); let m = 0, bd = 1e9; for (let i = 0; i < 4; i++) { const a = L[i], e = L[(i + 1) % 4], dx = e[0] - a[0], dz = e[1] - a[1], t = clamp(((u[0] - a[0]) * dx + (u[1] - a[1]) * dz) / (dx * dx + dz * dz)), q = hyp(u[0] - a[0] - dx * t, u[1] - a[1] - dz * t); if (q < bd) { bd = q; m = i; } } p.k = m; }

// Vehicles meeting people.
export function strikes() {
  const all = G.me.car ? G.peds : G.peds.concat(G.me); for (const v of G.cars) { const sp = hyp(v.vx, v.vz); if (sp < 2.6 || v.mode === 'parked') continue; const B = carBox(v); for (const p of all) { if (p.fall > 0 && p.fall < .6) continue; if (p.off || p.slip || (p.M && (v === (p.via || p.trip)?.v || (p.via || p.trip)?.u > .9)) || Math.abs(p.x - v.x) > 7 || Math.abs(p.z - v.z) > 7 || Math.abs(p.y - v.y) > 1.5 || p === v.rider) continue; const h = boxCircle(B, p.x, p.z, p.beast === 'cow' ? .7 : .26); if (!h) continue; if (p.beast === 'cow') { v.vx *= .25; v.vz *= .25; v.x -= h.nx * h.d; v.z -= h.nz * h.d; G.fire('moo', p, v, sp); continue; } if (v.mode === 'ai' && sp < 5 && p !== G.me) { p.x += h.nx * h.d; p.z += h.nz * h.d; continue; }
    const k = clamp(sp / 14, .25, 1); p.vx = v.vx * .7 + h.nx * 2.2 * k; p.vz = v.vz * .7 + h.nz * 2.2 * k; p.vy = 2.2 + 3.2 * k; p.fall = .001; p.out = 0; p.down = 1.9 + k * 1.4; p.fdir = Math.cos(p.yaw - Math.atan2(v.vx, v.vz)) > 0 ? -1 : 1; v.vx *= v.T.two ? .72 : .94; v.vz *= v.T.two ? .72 : .94; G.fire('struck', p, v, sp); } }
}
