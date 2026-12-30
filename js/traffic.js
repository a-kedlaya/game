// Everything on wheels that is not the player: signals, lane-following drivers, parked vehicles, metro trains.
import { clamp, lerp, hyp, damp, dampAng, angDiff, sstep, PI, TAU, RNG, Geo } from './util.js';
import { W, hill, METRO, FLY, unwarp } from './world.js';
import { G, makeCar, carBox, stepBody, carPairs } from './sim.js';
import { TYPES } from './vehicles.js';
import { dress } from './people.js';
import { metroAt } from './city.js';
const THREE = window.THREE, S = Math.sin, C = Math.cos;

export const CYC = 27; // 0 red, 1 amber, 2 green; axis 0 is north-south
export function sigState(n, axis) { const t = (G.t + n.sig.t) % CYC, u = axis ? (t + CYC / 2) % CYC : t; return u < 10.6 ? 2 : u < 12.6 ? 1 : 0; }

const at = { x: 0, y: 0, z: 0, dx: 0, dz: 1, dy: 0 };
export function sample(P, s, o = at) { const n = P.n, c = P.cum; let i = 0; if (s >= P.len) i = n - 2; else { let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (c[m] <= s) a = m; else b = m; } i = a; } const L = c[i + 1] - c[i] || 1, t = (s - c[i]) / L, q = i * 3, p = P.p; o.dx = (p[q + 3] - p[q]) / L; o.dy = (p[q + 4] - p[q + 1]) / L; o.dz = (p[q + 5] - p[q + 2]) / L; o.x = p[q] + o.dx * L * t; o.y = p[q + 1] + o.dy * L * t; o.z = p[q + 2] + o.dz * L * t; return o; }

const pool = Object.entries(TYPES).filter(([, T]) => T.wt).map(([k, T]) => [k, T.wt]);
const pickType = big => { let tot = 0; for (const [k, w] of pool) tot += (k === 'bus' || k === 'tanker') && !big ? 0 : w; let r = G.R() * tot; for (const [k, w] of pool) { const q = (k === 'bus' || k === 'tanker') && !big ? 0 : w; if ((r -= q) <= 0) return k; } return 'auto'; };
export function crewFor(v) { const T = v.T, R = G.R; if (T.two) { v.driver = { kind: R() < .82 ? 'helmet' : 'man' }; if (R() < .3) v.riders = [{ kind: R() < .5 ? 'saree' : 'kurta', at: T.pass[0] }]; } else if (v.type === 'auto') { v.driver = { kind: 'man' }; if (R() < .6) { v.riders = [{ kind: R.pick(['kurta', 'man', 'saree']), at: T.pass[0] }]; if (R() < .4) v.riders.push({ kind: R.pick(['kurta', 'man']), at: T.pass[1] }); } } else v.driver = { kind: 'man', hidden: 1 }; for (const p of [v.driver, ...(v.riders || [])]) { p.look4 = v.type === 'auto' && p === v.driver ? [[...dress('man', R)[0]], [168, 142, 92, 0], [150, 126, 82, 0], [60, 40, 30, 0]] : dress(p.kind, R); p.seed = R() * 50; if (R() < .15) p.phone = 1; } return v; }

export function nextOf(l) { const n = l.next; if (!n.length) return null; if (n.length === 1) return n[0]; let t = 0; const w = n.map(q => { const k = q.turn === 's' ? 5 : q.turn === 'l' ? 2.1 : 1.7; t += k; return k; }); let r = G.R() * t; for (let i = 0; i < n.length; i++) if ((r -= w[i]) <= 0) return n[i]; return n[0]; }
export function placeOn(v, lane, s) { const R = G.R; v.mode = 'ai'; v.dyn = false; v.path = lane; v.s = s; v.next = lane.conn ? lane.lane : nextOf(lane); v.keen = R.f(.82, 1.18); v.v = lane.speed * .6; v.off = v.offT = v.T.two ? R.f(-1.1, 1.1) : v.type === 'auto' ? R.f(-.5, .5) : R.f(-.18, .18); v.wait = 0; const p = sample(lane, s); v.x = p.x + p.dz * v.off; v.z = p.z - p.dx * v.off; v.y = p.y; v.yaw = Math.atan2(p.dx, p.dz); return v; }

const inView = (x, z, cam, m = .1) => { const dx = x - cam.x, dz = z - cam.z, d = hyp(dx, dz) || 1; return (dx * cam.fx + dz * cam.fz) / d > cam.cos - m; };
export const seen = (x, z, m) => inView(x, z, G.cam, m);

let near = [], nearT = 0;
export function traffic(dt, cap) {
  const F = G.focus, list = G.cars, R = G.R; nearT -= dt; if (nearT < 0) { nearT = 1.2; near = W.lanes.filter(l => { const m = (l.n >> 1) * 3; return hyp(l.p[m] - F.x, l.p[m + 2] - F.z) < 215; }); }
  let n = 0; for (const v of list) if (v.mode === 'ai' || (v.mode === 'free' && v.driver)) n++;
  const want = Math.round(cap * (G.hour > 0.5 && G.hour < 5.5 ? .4 : G.hour > 22 ? .7 : 1) * (G.dense || 1));
  for (let tries = 0; n < want && tries < 5; tries++) { const l = near[R.i(0, near.length - 1)]; if (!l) break; const s = R.f(4, l.len - 9), p = sample(l, s), d = hyp(p.x - F.x, p.z - F.z); if (d < 48 || d > 185 || (d < 120 && seen(p.x, p.z, .16)) || Math.abs(p.y - F.y) > 30) continue; const t = pickType(l.e.k !== 'S'), T = TYPES[t]; if (list.some(o => hyp(o.x - p.x, o.z - p.z) < (o.T.L + T.L) / 2 + 4)) continue; list.push(placeOn(crewFor(makeCar(t, p.x, p.z, 0, { y: p.y })), l, s)); n++; }
  // drop what is far away or stuck out of sight
  for (let i = list.length - 1; i >= 0; i--) { const v = list[i]; if (v.keep || v.mode === 'player' || v.mode === 'cop') continue; const d = hyp(v.x - F.x, v.z - F.z); if (d > 235 || (d > 110 && v.mode !== 'ai' && v.mode !== 'parked' && !seen(v.x, v.z, .1)) || (v.mode === 'ai' && v.wait > 25 && d > 60 && !seen(v.x, v.z, .12))) { if (v.mode !== 'parked') list.splice(i, 1); } }
  for (const v of list) if (v.path?.cars.length) v.path.cars.length = 0; for (const v of list) if (v.mode === 'ai') { v.next?.cars && (v.next.cars.length = 0); } for (const v of list) if (v.mode === 'ai') v.path.cars.push(v);
  for (const v of list) if (v.mode === 'ai') drive(v, dt); else if (v.mode === 'free') idle(v, dt);
}
function free(v, dt, f, l, r, o) { return f > 0 && Math.abs(l) < v.T.W / 2 + r + (v.T.two ? .1 : .22); }
const tmp = {};
function drive(v, dt) {
  const T = v.T, P = v.path, half = T.L / 2; let gap = 80, lead = 0, N = v.next; const rem = P.len - v.s;
  const look = (cars, base) => { for (const o of cars) { if (o === v) continue; const d = base + o.s - v.s; if (d <= 0 && !(d === 0 && o.id < v.id)) continue; const lat = Math.abs(o.off - v.off); if (lat > (o.T.W + T.W) / 2 * .92 + .05) continue; const g = d - half - o.T.L / 2; if (g < gap) { gap = g; lead = o.v; } } };
  look(P.cars, 0); if (N) { look(N.cars, P.len); const N2 = N.conn ? N.lane : null; if (N2 && rem < 25) look(N2.cars, P.len + N.len); }
  // junction rules
  if (!P.conn && N?.conn && rem < 40) { const n = N.node, stop = rem - 4.9 - half; if (n.sig) { const st = sigState(n, N.axis); if (st < 2 && !(N.turn === 'l' && v.keen > 1.05 && rem < 9) && (st === 0 || stop > v.v * v.v / 9) && stop > -2.2) { if (Math.max(0, stop) < gap) { gap = Math.max(0, stop) + 1.6; lead = 0; } v.atSig = 1; } else v.atSig = 0; } else if (Object.keys(n.e).length > 2 && rem < 16) { let busy = false; for (const o of G.cars) if (o !== v && o.path?.conn && o.path.node === n && o.mode === 'ai' && o.path.axis !== N.axis) { busy = true; break; } const rank = 'SAMR'.indexOf(P.e.k); if (busy && (v.wait < 3.5 + (3 - rank))) { const g = Math.max(0, rem - half - 1); if (g < gap) { gap = g + 1.5; lead = 0; } } } }
  // things that are not on rails: the player, crashed cars, people, animals
  const c = C(v.yaw), s = S(v.yaw); let blocker = null, bl = 0; for (const o of G.obst) { if (o === v) continue; const dx = o.x - v.x, dz = o.z - v.z; if (dx * dx + dz * dz > 700 || Math.abs((o.y ?? v.y) - v.y) > 2.5) continue; const f = dx * s + dz * c; if (f < 0) continue; const l = dx * c - dz * s; let hw = o.r, hl = o.r; if (o.T) { const d = Math.abs(C(o.yaw - v.yaw)), e = Math.abs(S(o.yaw - v.yaw)); hw = (o.T.W * d + o.T.L * e) / 2; hl = (o.T.L * d + o.T.W * e) / 2; } if (Math.abs(l) > T.W / 2 + hw + .22) continue; const g = f - half - hl; if (g < gap) { gap = Math.max(0, g); lead = Math.max(0, ((o.vx || 0) * s + (o.vz || 0) * c)); blocker = o; bl = l; } }
  if (v.stay > 0) { v.stay -= dt; if (gap > .5) { gap = .5; lead = 0; } } // someone is at the door
  let v0 = P.speed * v.keen * (G.wet ? 1 - .15 * G.wet : 1); if (T.top < v0) v0 = T.top * .9; if (v.type === 'bus' || v.type === 'tanker') v0 *= .8; if (N?.conn && rem < 22) v0 = Math.min(v0, lerp(N.speed * 1.1, v0, rem / 22)); if (P.e?.humps && !P.conn) for (const q of P.e.humps) { const h = (P.dir > 0 ? q - P.e.a0 : P.e.a1 - q) - v.s; if (h > -1 && h < 13) v0 = Math.min(v0, 3.8); if (Math.abs(h) < .4 && v.hump !== P) { v.hump = P; v.lv += .9; } }
  const dv = v.v - lead, ss = 1.5 + v.v * .75 + v.v * dv / 7.5, a0 = T.acc * .42; let a = a0 * (1 - Math.pow(v.v / v0, 4) - (gap < 60 ? Math.pow(Math.max(0, ss) / Math.max(.25, gap), 2) : 0)); a = clamp(a, -9, a0); const ov = v.v; v.v = Math.max(0, v.v + a * dt); if (gap < .35) v.v = Math.min(v.v, lead); if (v.v < .4 && a < .2) v.wait += dt; else if (v.v > 1.5) v.wait = 0; v.braking = a < -1 || v.v < .2 ? 1 : 0;
  // impatience: horn, then squeeze past
  if (blocker && v.wait > .8 && v.horn <= 0 && G.R() < dt * 1.1) { v.horn = G.R.f(.12, .6); G.fire('horn', v); } else if (v.v < 2 && v.wait > 2.5 && G.R() < dt * .07) { v.horn = .3; G.fire('horn', v); } v.horn = Math.max(0, v.horn - dt); const room = P.conn ? .8 : 1.35; if (blocker && gap < 6 && v.wait > 1.6 + (T.two ? 0 : 1.6) && !P.conn) v.offT = clamp(v.off - Math.sign(bl || 1) * 1.2, -room - (T.two ? .6 : 0), room + (T.two ? .6 : 0)); else if (G.R() < dt * (T.two ? .35 : .06) && !blocker) v.offT = T.two ? G.R.f(-1.15, 1.15) : v.type === 'auto' ? G.R.f(-.55, .55) : G.R.f(-.2, .2);
  const oo = v.off; v.off += clamp(v.offT - v.off, -1, 1) * Math.min(1, v.v * .28) * dt * 1.3; v.s += v.v * dt;
  if (v.s >= P.len) { v.s -= P.len; if (N) { v.path = N; v.next = N.conn ? N.lane : (v.route ? v.route(N) : nextOf(N)); } else { v.s = P.len; v.v = 0; v.wait = 99; } }
  const q = sample(v.path, v.s), ox = v.x, oz = v.z; v.x = q.x + q.dz * v.off; v.z = q.z - q.dx * v.off; v.y = q.y; const yaw = Math.atan2(q.dx, q.dz) + clamp((v.off - oo) / Math.max(.02, v.v * dt), -.35, .35) * (v.v > .5 ? 1 : 0), dy = angDiff(v.yaw, yaw); v.yaw += dy * (1 - Math.exp(-10 * dt)); v.w = dy * 6; v.vx = S(v.yaw) * v.v; v.vz = C(v.yaw) * v.v; v.sp = v.v; v.spin = (v.spin + v.v / (T.two ? .27 : .32) * dt) % (TAU * 50); v.steerV = damp(v.steerV, clamp(dy * 3, -.5, .5), 6, dt);
  const acc = (v.v - ov) / Math.max(dt, .001); v.pitch = damp(v.pitch, -Math.atan(q.dy) - clamp(acc, -7, 5) * .0065, 7, dt); v.rollV = damp(v.rollV, clamp(dy * 6 * v.v / 9, -1, 1) * T.roll, 6, dt); v.lv += (-v.lift * 150 - v.lv * 14) * dt; v.lift = clamp(v.lift + v.lv * dt, -.12, .16); v.blink = N?.conn && rem < 26 && !P.conn ? (N.turn === 'l' ? 1 : N.turn === 'r' ? 2 : 0) : P.conn ? (P.turn === 'l' ? 1 : P.turn === 'r' ? 2 : 0) : 0; v.lightOn = G.lamps;
}
// Knocked off the rails: brake, wait, then rejoin the nearest lane.
export function wake(v, rel) { if (v.mode === 'parked') { v.mode = 'free'; v.dyn = true; v.fixed = false; v.moved = 1; } else if (v.mode === 'ai') { v.mode = 'free'; v.dyn = true; v.idleT = 0; v.st = 0; v.shock = rel > 3 ? 1 : 0; } }
function idle(v, dt) {
  if (!v.dyn) return; if (v.held > 0) { v.idleT = v.still = 0; v.th = 0; v.br = 1; v.st = 0; v.braking = v.driver ? 1 : 0; v.blink = 0; return; } /* in the middle of getting in or out */ v.idleT = (v.idleT || 0) + dt; v.th = 0; v.br = v.driver && !v.dead ? .7 : .25; v.st = 0; const sp = hyp(v.vx, v.vz) + Math.abs(v.w); v.braking = v.driver ? 1 : 0; v.blink = v.driver ? 3 : 0; v.lightOn = v.driver ? G.lamps : 0;
  if (sp < .25 && Math.abs(v.lv) < .1) v.still = (v.still || 0) + dt; else v.still = 0; if (v.still > 1.4 && !v.driver) { v.dyn = false; v.fixed = false; v.vx = v.vz = v.w = 0; v.mode = 'parked'; v.moved = 1; return; }
  if (v.driver && !v.dead && v.still > 1.1 && v.idleT > 2.2) { const hit = nearestLane(v.x, v.z, v.yaw, 5.5, v.y); if (hit) { v.dyn = false; v.mode = 'ai'; v.path = hit.lane; v.s = hit.s; v.next = nextOf(hit.lane); v.off = hit.off; v.offT = 0; v.v = 0; v.wait = 0; v.keen = v.shock ? 1.3 : 1; v.blink = 0; } else if (v.still > 3) v.driver.gone = 1, v.driver = null; }
}
export function nearestLane(x, z, yaw, max = 6, y = null) { let best = null, bd = max; for (const l of near) { const p = l.p; for (let i = 0; i < l.n - 1; i++) { const q = i * 3, dx = p[q + 3] - p[q], dz = p[q + 5] - p[q + 2], L2 = dx * dx + dz * dz, t = clamp(((x - p[q]) * dx + (z - p[q + 2]) * dz) / L2), px = p[q] + dx * t, pz = p[q + 2] + dz * t, d = hyp(x - px, z - pz); if (d < bd && (y === null || Math.abs(p[q + 1] - y) < 2.2) && (yaw === null || Math.abs(angDiff(yaw, Math.atan2(dx, dz))) < 1.15)) { const L = Math.sqrt(L2); bd = d; best = { lane: l, s: l.cum[i] + t * L, off: ((x - px) * dz - (z - pz) * dx) / L, x: px, z: pz, d }; } } } return best; }

// ---- parked vehicles come and go with distance ----------------------------------------------------------
let pk = 0;
export function parked(cap) { const F = G.focus, P = W.parks, n = Math.min(P.length, 260); for (let i = 0; i < n; i++) { const q = P[pk = (pk + 1) % P.length], d = hyp(q.x - F.x, q.z - F.z); if (q.v) { const v = q.v; if (d > 150 || !G.cars.includes(v)) { if (hyp(v.x - F.x, v.z - F.z) > 150 && v.mode === 'parked') { const k = G.cars.indexOf(v); if (k >= 0) G.cars.splice(k, 1); q.v = null; } else if (!G.cars.includes(v)) q.v = null; } } else if (d < 118 && (d > 45 || G.warm > 0 || !seen(q.x, q.z)) && !G.nopark) { let m = 0; for (const v of G.cars) if (v.mode === 'parked') m++; if (m >= cap) return; const R = RNG(q.seed), t = q.type || (q.bike ? (R() < .62 ? 'scooter' : 'bike') : R.pick(['hatch', 'hatch', 'sedan', 'suv', 'auto', 'auto', 'goods'])); if (G.cars.some(o => hyp(o.x - q.x, o.z - q.z) < (q.bike ? .7 : q.type ? 6 : 4.6))) continue; const v = makeCar(t, q.x, q.z, q.r, { mode: 'parked', y: q.y, spin: R() * 6 }); v.rollV = v.stand = v.T.two ? -.09 : 0; v.dyn = false; q.v = v; G.cars.push(v); } } }

// ---- metro ----------------------------------------------------------------------------------------------------
const CO = 19.5, trains = [{ d: 1, s: -560, v: 0, stop: 3, u: -2.2, next: 0 }, { d: -1, s: 560, v: 0, stop: 6, u: 2.2, next: 0 }]; let coach;
export function metroMesh(mat) {
  const g = new Geo(1200), w = 1.42, L = CO / 2 - .25, sec = [[-1.3, .45], [-w, .7], [-w, 2.05], [-w * .98, 2.95], [-w * .8, 3.5], [-w * .35, 3.68], [w * .35, 3.68], [w * .8, 3.5], [w * .98, 2.95], [w, 2.05], [w, .7], [1.3, .45]]; const cols = [[96, 98, 102], [214, 218, 220], [214, 218, 220], [104, 52, 150], [196, 200, 202], [170, 174, 176], [196, 200, 202], [104, 52, 150], [214, 218, 220], [214, 218, 220], [96, 98, 102]]; for (let i = 0; i < sec.length - 1; i++) { const a = sec[i], b = sec[i + 1]; g.paint(cols[i], i === 0 || i === 10 ? 1 : 2); g.quad([a[0], a[1], -L], [a[0], a[1], L], [b[0], b[1], L], [b[0], b[1], -L].map(v => v)); g.quad([b[0], b[1], -L], [b[0], b[1], L], [a[0], a[1], L], [a[0], a[1], -L]); }
  for (const q of [1, -1]) { const x = q * (w + .012); for (let z = -L + 1.2; z < L - 1.6; z += 2.35) { g.paint([255, 246, 220], 4); const y0 = 1.55, y1 = 2.75, P = [[x, y0, z], [x, y0, z + 1.5], [x * .985, y1, z + 1.5], [x * .985, y1, z]]; q > 0 ? g.quad(P[1], P[0], P[3], P[2]) : g.quad(...P); } g.paint([28, 32, 38], 3); g.box(-1.2, .5, q * L - (q > 0 ? 0 : .04), 1.2, 3.3, q * L + (q > 0 ? .04 : 0)); } g.paint([50, 52, 56], 1); for (const z of [-L + 3, L - 3]) g.box(-1.1, .1, z - 1.3, 1.1, .5, z + 1.3);
  coach = new THREE.InstancedMesh(g.build(), mat, 8); coach.frustumCulled = false; coach.matrixAutoUpdate = false; coach.userData.kind = 'veh'; return coach;
}
const O3 = new THREE.Object3D();
export function metroStep(dt) {
  let k = 0; for (const t of trains) { const st = METRO.stations.map(s => s.x), lim = [METRO.x0 + 45, METRO.x1 - 45]; let target = null, bd = 1e9; if (t.stop > 0) { t.stop -= dt; t.v = 0; } else { for (const x of st) { const d = (x - t.s) * t.d; if (d > 1 && d < bd) { bd = d; target = x; } } const end = (t.d > 0 ? lim[1] - t.s : t.s - lim[0]), stopAt = Math.min(bd, end); const vm = Math.min(17, Math.sqrt(2 * 1.5 * Math.max(0, stopAt - .3))); t.v = Math.min(t.v + 1.2 * dt, vm); t.s += t.d * t.v * dt; if (stopAt < .6) { t.stop = 7; t.s += t.d * 1.2; if (end < 2) { t.d *= -1; t.u *= -1; t.stop = 12; } } }
    t.near = 0; for (let i = 0; i < 4; i++) { const m = metroAt(clamp(t.s + (i - 1.5) * CO, METRO.x0, METRO.x1)); O3.position.set(m.x + m.nx * t.u, m.y + .12, m.z + m.nz * t.u); O3.rotation.set(0, Math.atan2(m.dx, m.dz), 0); O3.updateMatrix(); coach.setMatrixAt(k++, O3.matrix); if (i === 1) { t.x = m.x; t.y = m.y; t.z = m.z; } } } coach.instanceMatrix.needsUpdate = true; G.trains = trains;
}
