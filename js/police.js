// Khara: the heat meter, counted in chillies. Patrols search, chase, and hand out a challan if they stop you.
import { clamp, lerp, hyp, damp, angDiff, PI, TAU } from './util.js';
import { W, ground, warp } from './world.js';
import { G, makeCar, stepBody, blocked } from './sim.js';
import { sample, nearestLane, nextOf, sigState, seen } from './traffic.js';
import { hopIn, hopOut } from './board.js';
const S = Math.sin, C = Math.cos;
export const law = { bust: 0, seen: 0, lost: 0, spots: false, crimes: {}, cool: 0 };

export function crime(k, amt, name, fine) { if (G.safe || G.nolaw || !G.police) return; const was = Math.floor(G.heat); G.heat = clamp(G.heat + amt, 0, 5.4); if (name) { const c = law.crimes[name] ||= { n: 0, fine }; c.n++; } law.lost = -7; if (Math.floor(G.heat) > was) G.fire('heat', Math.floor(G.heat)); }
export function calm() { G.heat = 0; law.bust = 0; law.lost = 0; law.crimes = {}; for (const v of G.cars) if (v.mode === 'cop') { v.mode = 'free'; v.driver = null; v.keep = 0; v.beacon = 0; v.dyn = false; v.mode = 'parked'; v.moved = 1; } G.peds = G.peds.filter(p => !p.officer); }
// The chase is off: jeeps go back into the traffic, officers on foot leave theirs where it stands and walk away.
export function standDown() {
  G.heat = 0; law.bust = law.lost = 0; law.crimes = {}; for (const v of G.cars) if (v.mode === 'cop') { v.mode = 'free'; v.beacon = 0; v.keep = 0; v.idleT = 0; }
  for (const p of G.peds) if (p.officer) { const q = p.trip; if (!q || q.phase === 'out') p.officer.driver = null; /* unless he is on his way back in */ Object.assign(p, { officer: null, keep: 0, auto: 1, state: 'idle', wait: 2 }); if (q) q.then = null; else p.brain = null; }
}

// Road distance from every junction to the player, worked out from both ends of the street they are on. Refreshed about once a second.
let field = new Map(), goal = null, fAt = -9;
function flow() {
  fAt = G.t; const F = G.focus, n = nearestLane(F.x, F.z, null, 140), d = field = new Map(); goal = null;
  if (n) { const e = n.lane.e, to = n.lane.to; goal = { e, to, s: n.s, len: n.lane.len }; d.set(to === e.n1 ? e.n0 : e.n1, n.s); d.set(to, n.lane.len - n.s); }
  else { let best = null, bd = 1e9; for (const q of W.nodes) { const k = hyp(q.X - F.x, q.Z - F.z); if (k < bd) { bd = k; best = q; } } d.set(best, 0); }
  const open = [...d.keys()], done = new Set(); while (open.length) { let b = 0; for (let k = 1; k < open.length; k++) if (d.get(open[k]) < d.get(open[b])) b = k; const q = open.splice(b, 1)[0]; if (done.has(q)) continue; done.add(q); for (const k in q.e) { const e = q.e[k], m = e.n0 === q ? e.n1 : e.n0, w = d.get(q) + e.a1 - e.a0; if (w < (d.get(m) ?? 1e9)) { d.set(m, w); open.push(m); } } }
}
const left = (l, s) => { if (goal && l.e === goal.e) { const q = (l.to === goal.to ? goal.s : goal.len - goal.s) - s; if (q > -4) return q; } return l.len - s + (field.get(l.to) ?? 1e6); }; // metres of road still to drive
const toward = l => { if (G.t - fAt > .9 || G.t < fAt) flow(); let b = null, bd = 1e9; for (const c of l.next) { const d = left(c.lane, 0) + (c.turn === 'r' ? 4 : 0); if (d < bd) { bd = d; b = c; } } return b || nextOf(l); };

export function chaser(type, x, z, yaw, lane, s) { const v = makeCar(type, x, z, yaw, { mode: 'cop', dyn: true, keep: 1, y: undefined }); v.path = lane; v.s = s; v.next = toward(lane); v.driver = { kind: 'cop', hidden: 1 }; v.beacon = type === 'police' ? 1 : 0; v.stuck = 0; v.lightOn = G.lamps; const sp = lane.speed * .8; v.vx = S(yaw) * sp; v.vz = C(yaw) * sp; return v; }
export function spawnChaser(type, min = 75, max = 170) { // the closest by road of all the spots out of view
  const F = G.focus; flow(); let best = null, bd = 1e9; for (const l of W.lanes) { if (l.len < 14 || (l.k !== 0 && l.e.off.length > 1 && G.R() < .5)) continue; const s = G.R.f(4, l.len - 6), p = sample(l, s), d = hyp(p.x - F.x, p.z - F.z); if (d < min || d > max) continue; const k = left(l, s) * G.R.f(.9, 1.3); if (k >= bd || seen(p.x, p.z, .1) || G.cars.some(o => hyp(o.x - p.x, o.z - p.z) < 7)) continue; bd = k; best = [p.x, p.z, Math.atan2(p.dx, p.dz), l, s, p.y]; }
  if (!best) return null; const v = chaser(type, ...best.slice(0, 5)); v.y = best[5]; G.cars.push(v); return v;
}

// Physical driving towards a target: follow the road until close, then straight at it.
export function hunt(v, tgt, dt, o = {}) {
  const T = v.T; if (v.dead) { v.th = 0; v.br = .5; stepBody(v, dt); return; } const dx = tgt.x - v.x, dz = tgt.z - v.z, d = hyp(dx, dz); if (v.out) { v.th = v.st = 0; v.br = 1; v.braking = 1; v.gap = d; stepBody(v, dt); return; } v.los = (v.los || 0) - dt; if (v.los <= 0) { v.los = .35 + G.R() * .2; v.clear = d < 95 && Math.abs(tgt.y - v.y) < 3 && blocked(v.x, v.y + 1.3, v.z, tgt.x, tgt.y + 1.2, tgt.z, .1) >= 1; }
  let ax, az, want; const lead = clamp(d / 26, 0, 1.3); if (v.clear && d < 60) { ax = tgt.x + (tgt.vx || 0) * lead * .7; az = tgt.z + (tgt.vz || 0) * lead * .7; const tv = hyp(tgt.vx || 0, tgt.vz || 0); want = o.stopAt && d < o.stopAt ? 0 : tv < 2 && d < 5.4 ? 0 : clamp(tv + Math.max(0, d - 5) * .62 + (tv > 4 ? o.ram || 0 : 0), 2.5, T.top); if (d > 22 || !v.path) { v.reT = (v.reT || 0) - dt; if (v.reT <= 0) { v.reT = 1; const n = nearestLane(v.x, v.z, v.yaw, 9, v.y); if (n) { v.path = n.lane; v.s = n.s; v.next = toward(n.lane); } } } }
  else { // rail target a little way ahead
    if (!v.path) { const n = nearestLane(v.x, v.z, null, 30, v.y); if (n) { v.path = n.lane; v.s = n.s; v.next = toward(n.lane); } } if (v.path) { let P = v.path; const p = sample(P, v.s), al = (v.x - p.x) * p.dx + (v.z - p.z) * p.dz; v.s = clamp(v.s + al, 0, P.len + 1); if (v.s >= P.len - .5) { v.s = Math.max(0, v.s - P.len); v.path = v.next || nextOf(P.conn ? P.lane : P); v.next = v.path?.conn ? v.path.lane : v.path ? toward(v.path) : null; P = v.path; } if (hyp(v.x - p.x, v.z - p.z) > 16) v.path = null; else { const sp = Math.abs(v.sp), L = 6 + sp * .55; let s = v.s + L, Q = P; if (s > P.len && v.next) { s -= P.len; Q = v.next; if (s > Q.len) { const q2 = Q.conn ? Q.lane : toward(Q); if (q2) { s -= Q.len; Q = q2; } } } const q = sample(Q, Math.min(s, Q.len)); ax = q.x + q.dz * (v.dodge || 0); az = q.z - q.dx * (v.dodge || 0); const bend = v.next?.conn && P.len - v.s < 26 && v.next.turn !== 's'; want = bend || (P.conn && P.turn !== 's') ? 8.5 : T.top * (o.pace || .82);
      v.arr = 0; if (goal && !P.conn && P.e === goal.e) { const rem = (P.to === goal.to ? goal.s : goal.len - goal.s) - v.s; if (rem > -9 && rem < 70) { if (tgt === G.me) { want = Math.min(want, rem < 4 ? 0 : 2.5 + rem * .42); v.arr = rem < 9 ? 1 : 0; } else if (Math.abs(rem) < 9) { ax = tgt.x; az = tgt.z; want = 10; } } } } } if (ax === undefined) { ax = tgt.x; az = tgt.z; want = 8; } }
  // swerve around traffic
  let side = 0; const c = C(v.yaw), s = S(v.yaw); for (const u of G.cars) { if (u === v || u === tgt.car || u === tgt) continue; const ux = u.x - v.x, uz = u.z - v.z, f = ux * s + uz * c, l = ux * c - uz * s; if (f > 0 && f < 9 + Math.abs(v.sp) * .7 && Math.abs(l) < 2.1) { side += (l > 0 ? -1 : 1) * (1 - f / 30); if (f < 7 && Math.abs(v.sp) > 9) want = Math.min(want, 8); } } if (o.cap) want = Math.min(want, o.cap);
  if (o.fair) { v.pin = d < 7 && hyp(tgt.vx || 0, tgt.vz || 0) < 2.4 ? (v.pin || 0) + dt : Math.max(0, (v.pin || 0) - dt); if (v.pin > 2) { v.pin = 0; v.rev = 2.3; v.hold = 4.8; } v.hold = (v.hold || 0) - dt; if (v.hold > 0) want = 0; } // never hold the player against a wall for long
  // no ground covered in the last second: back off and try the other side
  v.prT = (v.prT || 0) + dt; if (v.prT > .9) { const mv = hyp(v.x - (v.prX ?? 1e6), v.z - (v.prZ ?? 1e6)); v.prT = 0; v.prX = v.x; v.prZ = v.z; if (mv < .9 && want > 2) { v.jam = (v.jam || 0) + .9; if (!(v.rev > 0)) { v.rev = 1; v.side = -(v.side || 1); v.sideT = 2.6; v.fails = (v.fails || 0) + .5; } } else v.jam = 0; } v.sideT = (v.sideT || 0) - dt;
  v.dodge = damp(v.dodge || 0, clamp(side * 3 + (v.sideT > 0 ? v.side * 2.8 : 0), -3.4, 3.4), 4, dt);
  const a = angDiff(v.yaw, Math.atan2(ax - v.x, az - v.z)); if (v.rev > 0) { v.rev -= dt; v.th = -1; v.br = 0; v.st = clamp(-a * 1.6, -1, 1); } else { v.st = clamp(a * 1.9 + clamp(side, -1, 1) * .22, -1, 1); const sp = v.sp; if (Math.abs(a) > 1.1 && sp > 8) want = 6; v.th = sp < want ? 1 : 0; v.br = sp > want + 3 ? clamp((sp - want) / 8, .2, 1) : 0; if (want === 0) { v.br = 1; v.th = 0; } if (Math.abs(sp) < .9 && want > 2) { v.stuck += dt; if (v.stuck > 1.1) { v.rev = 1.2; v.stuck = 0; v.fails = (v.fails || 0) + 1; } } else v.stuck = Math.max(0, v.stuck - dt * 2); }
  v.braking = v.br > 0 ? 1 : 0; v.lightOn = G.lamps; stepBody(v, dt); v.gap = d;
}

const MAXC = [0, 1, 2, 3, 4, 5];
export function police(dt) {
  const m = G.me, lvl = Math.min(5, Math.floor(G.heat)), cops = G.cars.filter(v => v.mode === 'cop' && v.type === 'police'); law.cool -= dt;
  const tgt = m.car || m; if (lvl > 0 && cops.length < MAXC[lvl] && law.cool < 0) { law.cool = 1.6; spawnChaser('police', cops.length ? 80 : 60, 170); }
  let spot = false, close = 99; for (const v of cops) { const d = hyp(v.x - m.x, v.z - m.z); if (lvl === 0) { v.mode = 'free'; v.beacon = 0; v.keep = 0; continue; } hunt(v, tgt, dt, { stopAt: m.car ? 0 : 9, ram: lvl >= 3 ? 7 : 2, pace: .78 + lvl * .04 }); if (v.clear) spot = true; close = Math.min(close, d); if (d > 240 || v.fails > 5 || (v.dead && d > 60)) { G.cars.splice(G.cars.indexOf(v), 1); continue; }
    // an officer gets down when you are on foot
    if (!m.car && ((d < 15 && Math.abs(v.sp) < 3) || (d < (v.arr ? 130 : 75) && Math.abs(v.sp) < 2 && (v.arr || v.jam > 1.7))) && !v.out && lvl > 0) { v.out = 1; hopOut(v, { kind: 'cop' }, { drive: true, pace: 1.7, as: { officer: v, keep: 1, brain: arrest, hp: 2, foe: 0 } }); } }
  if (lvl > 0) { if (G.peds.some(p => p.officer && p.fall <= 0 && p.see)) spot = true; law.lost = spot || close < 11 ? Math.min(0, law.lost) : law.lost + dt; law.spots = spot; const need = 7 + lvl * 3.2; law.need = need; if (law.lost > need) { standDown(); G.fire('clear'); }
    law.pt = (law.pt || 0) - dt; if (law.pt <= 0) { const q = m.car || m; law.pt = .5; law.rv = hyp(q.x - (law.px ?? 1e6), q.z - (law.pz ?? 1e6)) / .5; law.px = q.x; law.pz = q.z; } // ground really covered: spinning wheels in a scrum do not count
    const speed = Math.min(m.car ? Math.abs(m.car.sp) : m.sp, law.rv), by = m.car ? close < 6.2 : G.peds.some(p => p.officer && p.fall <= 0 && hyp(p.x - m.x, p.z - m.z) < 1.7); law.bust = by && (speed < 2.2 || !m.car) && G.mode === 'play' && m.fall <= 0 ? law.bust + dt / (m.car ? 2.1 : .9) : Math.max(0, law.bust - dt * .8); if (law.bust >= 1) { law.bust = 0; G.fire('challan', law.crimes, lvl); } } else law.bust = 0;
}
function arrest(p, dt) { const m = G.me; if (G.heat < 1 || !G.cars.includes(p.officer)) { p.gone = 1; const i = G.peds.indexOf(p); if (i >= 0) G.peds.splice(i, 1); if (p.officer) p.officer.out = 0; return; } const dx = m.x - p.x, dz = m.z - p.z, d = hyp(dx, dz), v = p.officer; p.eye = (p.eye || 0) - dt; if (p.eye <= 0) { p.eye = .4; p.see = d < 45 && blocked(p.x, p.y + 1.5, p.z, m.x, m.y + 1.4, m.z, .1) >= 1; } if (m.car && m.car === v) { if (d > 70) { p.gone = 1; G.peds.splice(G.peds.indexOf(p), 1); return; } go(p, dx / d, dz / d, 5.1, dt); return; } /* that was his jeep */ if (m.car || d > 140) { const a = v.x - p.x, b = v.z - p.z, e = hyp(a, b); if (e < 3.4) { hopIn(p, v, { drive: true, side: -1, pace: 1.7, done: () => { v.out = 0; } }); return; } go(p, a / e, b / e, 4.8, dt); return; } go(p, dx / d, dz / d, d > 1.2 ? 5.1 : 0, dt); }
export function go(p, x, z, sp, dt) { // run in a direction, feeling along walls when something is in the way
  if (p.av > 0) { p.av -= dt; const c = C(p.sd * 1.25), s = S(p.sd * 1.25); [x, z] = [x * c + z * s, z * c - x * s]; } if (sp > 0) { const a = Math.atan2(x, z); p.yaw += angDiff(p.yaw, a) * (1 - Math.exp(-9 * dt)); } p.sp = damp(p.sp, sp, 6, dt); const ox = p.x, oz = p.z; p.x += S(p.yaw) * p.sp * dt; p.z += C(p.yaw) * p.sp * dt; G.push(p, .28);
  const mv = hyp(p.x - ox, p.z - oz); if (sp > 1 && mv < p.sp * dt * .45) { p.side = (p.side || 0) + dt; if (p.side > .16) { p.sd ||= G.R() < .5 ? 1 : -1; if (((p.tries = (p.tries || 0) + 1) & 3) === 0) p.sd = -p.sd; p.av = G.R.f(.7, 1.3); p.side = 0; } } else p.side = 0; p.y = damp(p.y, ground(p.x, p.z, p.y + .5).y, 14, dt); p.vx = S(p.yaw) * p.sp; p.vz = C(p.yaw) * p.sp; p.ph += p.sp * (p.sp > 3 ? 2.2 : 3.5) * dt;
}

// Goons for the story: close in and swing.
export function brawler(p, dt) { const m = G.me; if (p.stun > 0) { p.stun -= dt; p.sp = 0; return; } const t = m.car && Math.abs(m.car.sp) > 3 ? null : m, dx = m.x - p.x, dz = m.z - p.z, d = hyp(dx, dz); p.act = null; if (!t || d > 42 || (p.wake && d > p.wake && p.hp > 2 && !p.angry)) { go(p, 0, 1, 0, dt); p.act = 'cross'; return; } p.angry = 1; if (d > 1.25) go(p, dx / d, dz / d, 4.2, dt); else { p.sp = damp(p.sp, 0, 10, dt); p.yaw += angDiff(p.yaw, Math.atan2(dx, dz)) * (1 - Math.exp(-10 * dt)); p.hitT = (p.hitT ?? .5) - dt; if (p.hitT < 0 && m.fall <= 0) { p.hitT = G.R.f(.9, 1.6); p.punch = .36; p.pside = !p.pside; G.fire('goonhit', p); } } }

// Red lights: a camera or a constable may be watching.
export function signals(dt) { const v = G.me.car; if (!v || !G.police || G.heat >= 1) return; for (const n of W.nodes) { if (!n.sig || hyp(n.X - v.x, n.Z - v.z) > 16) continue; if (law.node === n) return; const ax = Math.abs(C(v.yaw)) > Math.abs(S(v.yaw)) ? 0 : 1; if (sigState(n, ax) === 0 && Math.abs(v.sp) > 5 && Math.abs(v.y - n.Y) < 2) { law.node = n; G.fire('jump', n); } else if (hyp(n.X - v.x, n.Z - v.z) < 9) law.node = n; return; } law.node = null; }
