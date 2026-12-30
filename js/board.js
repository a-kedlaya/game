// Getting in and out. Each way in is a short film in the vehicle's own frame: where the hips, hands, feet and door are at every moment.
// Played forwards it takes someone from the kerb into the seat; played backwards it brings them out again.
import { clamp, lerp, hyp, damp, dampAng, angDiff, sstep, PI } from './util.js';
import { W, ground } from './world.js';
import { G, pushOut, boxCircle, carBox } from './sim.js';
import { makePed, scare, panic } from './folk.js';
import { dress } from './people.js';
import { go as walk } from './police.js';
import { I, cam, hurt } from './player.js';
const S = Math.sin, C = Math.cos, OPEN = 1.13, HALF = .90; // how far a car door swings, in radians, and where it is pulled shut from

// ---- small tools for the films ---------------------------------------------------------------------------
// A smooth path through timed points that does not stop or overshoot on the way: [[time, [values]], ...]
function track(u, K) {
  const n = K.length - 1; if (u <= K[0][0]) return K[0][1]; if (u >= K[n][0]) return K[n][1]; let i = 0; while (u > K[i + 1][0]) i++; const h = K[i + 1][0] - K[i][0], t = (u - K[i][0]) / h, t2 = t * t, t3 = t2 * t;
  const d = (j, c) => (K[j + 1][1][c] - K[j][1][c]) / (K[j + 1][0] - K[j][0]), m = (j, c) => { if (j === 0 || j === n) return 0; const a = d(j - 1, c), b = d(j, c); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
  return K[i][1].map((a, c) => (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * h * m(i, c) + (3 * t2 - 2 * t3) * K[i + 1][1][c] + (t3 - t2) * h * m(i + 1, c));
}
const one = (u, ...k) => { const K = []; for (let i = 0; i < k.length; i += 2) K.push([k[i], [k[i + 1]]]); return track(u, K)[0]; };
// Feet: standing still, or stepping from one spot to the next. A spot is [x, height, z, heading]; the step is [from, to, spot, lift].
function feet(u, at, ...steps) { let p = at; for (const [a, b, q, lift] of steps) { if (u <= a) break; if (u >= b) { p = q; continue; } const k = sstep(a, b, u), v = clamp((u - a) / (b - a)); return [lerp(p[0], q[0], k), lerp(p[1], q[1], sstep(0, .8, v)) + lift * S(PI * Math.pow(v, .85)), lerp(p[2], q[2], k), S(PI * v) * .45, lerp(p[3], q[3], k)]; } return [p[0], p[1], p[2], 0, p[3]]; }
const stand = (h, th, d) => [h[0] + C(th) * d, h[1] - .845, h[2] + S(th) * d, th]; // a foot under the hips, d to the outer side
const hand = (p, q, k) => p.map((a, i) => lerp(a, q[i], k));

// ---- the films ----------------------------------------------------------------------------------------------
// w: the way in, s: the seat, a: { hip, th } where the figure stands to begin with, back: played in reverse. th is the heading: 0 with the vehicle, a quarter turn faces it.
const onDoor = (w, ang, r, out) => { const c = C(ang), s = S(ang); return [w.w + out * c + r * s, w.z1 - r * c + out * s]; }; // a point on the open door, r from its hinge
const FILM = {
  car(u, w, s, a, back) {
    const o1 = [w.w + .25, a.gy + .09, w.z0 + .22, .5], pd = q => [s[0] + q * .10, w.fl + .10, s[2] + .64, 0], lift = w.sill - .1, k = clamp((u - .24) / .42), q = clamp((u - 1.44) / .32), door = u < 1.1 ? OPEN * (back ? 1 - (1 - k) ** 2 : sstep(0, 1, k)) : lerp(OPEN, HALF, sstep(1.1, 1.44, u)) * (1 - q * q);
    // the outer hand never leaves the door: handle, then its back edge, then the pull inside
    const len = w.z1 - w.z0, r = one(u, .24, w.z1 - w.h[1], .30, w.z1 - w.h[1], .45, len + .04, 1.0, len + .04, 1.28, .52, 1.42, .44), hy = one(u, .28, w.h[0], .46, w.belt + .05, 1.0, w.belt + .02, 1.30, w.belt - .20), hx = one(u, .28, .05, .45, -.10, 1.0, -.11, 1.2, -.16, 1.42, -.13), [dx, dz] = onDoor(w, door, r, hx);
    return { door, latch: .24, seat: 1.42, end: 1.76, free: .66,
      hip: track(u, [[0, a.hip], [.32, [a.hip[0] + .05, a.hip[1] - .015, a.hip[2] - .03]], [.64, [w.w + .40, .915 + a.gy, w.z0 + .06]], [.94, [w.w + .10, Math.max(.84, s[1] + .16), w.z0 + .30]], [1.20, [lerp(w.w, s[0], .66), s[1] + .13, s[2] - .02]], [1.42, s]]),
      th: one(u, 0, a.th, .34, a.th - .06, .64, .92, .94, .42, 1.42, 0), lean: [one(u, 0, 0, .2, .17, .46, .08, .7, .2, 1.04, .78, 1.26, .34, 1.44, -.20, 1.76, -.20), one(u, .8, 0, 1.08, .24, 1.3, .02, 1.46, -.18, 1.76, -.04), one(u, .2, 0, .5, -.22, .72, 0, 1.76, 0)],
      head: [one(u, 0, 0, .16, .34, .5, .16, 1.04, -.30, 1.42, .08, 1.76, .08), one(u, 0, 0, .2, -.2, .6, -.1, .9, 0, 1.3, -.25, 1.6, -.2, 1.76, 0)],
      fo: feet(u, stand(a.hip, a.th, .10), [.40, .68, o1, .10], [1.08, 1.42, pd(1), lift + .03]), fi: feet(u, stand(a.hip, a.th, -.10), [.70, 1.04, [s[0] - .04, w.fl + .10, s[2] + .40, .1], lift + .09], [1.16, 1.40, pd(-1), .02]),
      ho: [dx, hy, dz, sstep(.05, .22, u)], hi: [s[0] + .06, w.wheel[0] + .12, w.wheel[1] - .04, sstep(.80, 1.06, u)], g: 1 - sstep(0, .2, u), w: 0 };
  },
  high(u, w, s, a, back) { // cabs with a step: up on one foot, in, and down into the seat
    const o1 = [w.w + .26, a.gy + .09, w.z0 + .30, .9], up = [w.w + .02, w.step + .09, w.z0 + .36, .9], pd = q => [s[0] + q * .10, w.fl + .10, s[2] + .56, 0], k = clamp((u - .24) / .44), q = clamp((u - 1.90) / .34), door = u < 1.5 ? OPEN * (back ? 1 - (1 - k) ** 2 : sstep(0, 1, k)) : lerp(OPEN, HALF, sstep(1.5, 1.9, u)) * (1 - q * q);
    const len = w.z1 - w.z0, r = one(u, .24, w.z1 - w.h[1], .30, w.z1 - w.h[1], .46, len + .04, 1.42, len + .04, 1.72, .52, 1.88, .44), hy = one(u, .28, w.h[0], .5, 1.24, .9, 1.30, 1.42, w.belt + .22, 1.76, w.belt - .10), hx = one(u, .28, .05, .46, -.06, 1.42, -.07, 1.64, -.15, 1.88, -.12), [dx, dz] = onDoor(w, door, r, hx), y1 = w.step + .86;
    return { door, latch: .24, seat: 1.88, end: 2.24, free: .68,
      hip: track(u, [[0, a.hip], [.32, [a.hip[0] + .05, a.hip[1] - .015, a.hip[2] - .03]], [.66, [w.w + .42, .92 + a.gy, w.z0 + .14]], [1.02, [w.w + .26, 1.02, w.z0 + .32]], [1.36, [w.w + .03, y1, w.z0 + .40]], [1.64, [lerp(w.w, s[0], .7), Math.max(s[1] + .16, w.fl + .56), s[2] + .02]], [1.88, s]]),
      th: one(u, 0, a.th, .34, a.th - .06, .66, 1.15, 1.2, 1.1, 1.56, .4, 1.88, 0), lean: [one(u, 0, 0, .2, .16, .5, .06, .95, .26, 1.3, .22, 1.56, .46, 1.88, -.16, 2.24, -.16), one(u, 1.4, 0, 1.6, .12, 1.9, -.14, 2.24, -.03), one(u, .2, 0, .5, -.2, .75, 0, 2.24, 0)],
      head: [one(u, 0, 0, .16, .3, .5, .1, 1.0, -.2, 1.5, -.1, 1.9, .08, 2.24, .08), one(u, 0, 0, .2, -.2, .6, 0, 1.7, -.2, 2.24, 0)],
      fo: feet(u, stand(a.hip, a.th, .10), [.42, .70, o1, .10], [1.16, 1.52, [lerp(w.w, s[0], .5), w.fl + .10, s[2] + .22, .2], .20], [1.62, 1.86, pd(1), .04]), fi: feet(u, stand(a.hip, a.th, -.10), [.72, 1.02, up, .16], [1.46, 1.78, pd(-1), .22]),
      ho: [dx, hy, dz, sstep(.05, .22, u)], hi: [lerp(w.w - .04, s[0] + .08, sstep(1.25, 1.6, u)), lerp(1.62, w.wheel[0] + .1, sstep(1.25, 1.6, u)), lerp(w.z1 - .06, w.wheel[1] - .04, sstep(1.25, 1.6, u)), sstep(.72, .98, u)], g: 1 - sstep(0, .2, u), w: 0 };
  },
  bus(u, w, s, a) { // folding doors, two steps up and a walk across to the driver's seat, which on the kerb side is beyond the middle
    const f = w.fl + .09, z = (w.z0 + w.z1) / 2, door = u < 1.2 ? sstep(0, .42, u) : 1 - sstep(1.2, 1.6, u);
    return { door, latch: 0, seat: 1.55, end: 1.62, free: .5,
      hip: track(u, [[0, a.hip], [.34, [a.hip[0] - .06, a.hip[1] - .01, z]], [.66, [w.w + .10, 1.12, z]], [.92, [w.w - .36, f + .83, z - .03]], [1.2, [.26, f + .84, z - .1]], [1.62, [-.55, f + .8, z - .25]]]),
      th: one(u, 0, a.th, .3, PI / 2, 1.1, PI / 2, 1.62, .7), lean: [one(u, 0, 0, .4, .1, .7, .26, 1.0, .06, 1.62, .04), 0, 0], head: [one(u, 0, 0, .4, .22, .9, .05, 1.62, 0), 0],
      fi: feet(u, stand(a.hip, a.th, -.10), [.28, .58, [w.w - .18, f, z - .09, PI / 2], .13], [.88, 1.14, [.42, f, z - .16, PI / 2], .08], [1.36, 1.62, [-.6, f, z - .3, .8], .08]), fo: feet(u, stand(a.hip, a.th, .10), [.60, .90, [w.w - .60, f, z + .07, PI / 2], .13], [1.12, 1.38, [.0, f, z + .02, PI / 2], .08]),
      ho: [0, 0, 0, 0], hi: [w.w - .5, 1.5, z - .55, .0], g: 1 - sstep(0, .2, u), w: 0 };
  },
  auto(u, w, s, a) { // no door: a hand on the bar, a foot on the floor, duck under the hood and slide across
    const bar = [.31, 1.0, .58];
    return { door: 0, latch: 9, seat: .98, end: 1.06, free: .26,
      hip: track(u, [[0, a.hip], [.26, [a.hip[0] - .06, a.hip[1] - .02, a.hip[2] + .01]], [.52, [w.w + .02, .87, .24]], [.76, [.26, .74, .21]], [.98, s]]),
      th: one(u, 0, a.th, .26, .8, .56, .55, .98, 0), lean: [one(u, 0, 0, .24, .26, .50, .86, .74, .46, .98, .1), one(u, .2, 0, .5, .14, .9, 0), 0], head: [one(u, 0, 0, .2, .2, .5, -.3, .98, 0), 0],
      fo: feet(u, stand(a.hip, a.th, .10), [.54, .88, [.17, w.fl + .09, .52, 0], .20]), fi: feet(u, stand(a.hip, a.th, -.10), [.14, .46, [.26, w.fl + .09, .46, .3], .20], [.72, .94, [-.12, w.fl + .09, .52, 0], .04]),
      ho: [...hand([w.w - .01, 1.30, .60], bar, sstep(.62, .86, u)), sstep(.06, .26, u)], hi: [...hand([.33, 1.0, .58], [-.31, 1.0, .58], sstep(.60, .90, u)), sstep(.12, .34, u)], g: 1 - sstep(0, .18, u), w: sstep(.76, 1.04, u) };
  },
  pass(u, w, s, a) { // into the back of an auto: hold the post, one foot on the floor, duck, sit
    const post = [w.w - .01, 1.22, -.46];
    return { door: 0, latch: 9, seat: .96, end: 1.02, free: .30,
      hip: track(u, [[0, a.hip], [.24, [a.hip[0] - .10, a.hip[1] - .02, a.hip[2] + .01]], [.50, [w.w - .02, .88, -.27]], [.74, [s[0] + .08, .80, -.36]], [.96, s]]),
      th: one(u, 0, a.th, .30, a.th - .1, .62, .8, .96, 0), lean: [one(u, 0, 0, .24, .24, .50, .90, .74, .48, .96, -.02), one(u, .3, 0, .55, .16, .9, 0), 0], head: [one(u, 0, 0, .2, .16, .5, -.28, .96, .05), 0],
      fo: feet(u, stand(a.hip, a.th, .10), [.48, .84, [s[0] + .09, w.fl + .09, .0, 0], .20]), fi: feet(u, stand(a.hip, a.th, -.10), [.12, .44, [s[0] + .04, w.fl + .09, -.06, .5], .20], [.68, .90, [s[0] - .09, w.fl + .09, .02, 0], .04]),
      ho: [0, 0, 0, 0], hi: [...post, sstep(.06, .24, u) * (1 - sstep(.58, .80, u))], g: 1 - sstep(0, .18, u), w: sstep(.70, 1.0, u) };
  },
  scooter(u, w, s, a) { // step through in front of the seat
    return { door: 0, latch: 9, seat: .86, end: 1.04, free: .24, tip: 1 - sstep(.30, .60, u),
      hip: track(u, [[0, a.hip], [.28, [.40, a.hip[1] - .02, -.12]], [.56, [.15, .89, -.13]], [.86, s]]), th: one(u, 0, a.th, .3, .22, .62, 0),
      lean: [one(u, 0, 0, .24, .22, .55, .30, .86, .1), one(u, .2, 0, .45, -.10, .8, 0), 0], head: [one(u, 0, 0, .2, .28, .6, .1, .9, 0), 0],
      fo: feet(u, stand(a.hip, a.th, .10), [.74, 1.0, [.10, w.fl + .09, .20, 0], .05]), fi: feet(u, stand(a.hip, a.th, -.10), [.20, .56, [-.09, w.fl + .09, .17, 0], .34]),
      ho: [.31, 1.06, .33, sstep(.04, .24, u)], hi: [...hand([.12, 1.10, .36], [-.31, 1.06, .33], sstep(.40, .66, u)), sstep(.18, .40, u)], g: 1 - sstep(0, .18, u), w: sstep(.66, 1.0, u) };
  },
  bike(u, w, s, a) { // hands on the bar, then a leg over the back
    const K = [[.18, [...stand(a.hip, a.th, -.10)]], [.36, [.44, .55, -.74, .2]], [.52, [.13, 1.04, -.84, .2]], [.66, [-.18, .92, -.66, 0]], [.84, [-.27, .46, -.26, 0]], [1.0, [-.20, .24, -.04, 0]]], f = track(u, K);
    return { door: 0, latch: 9, seat: .98, end: 1.18, free: .22,
      hip: track(u, [[0, a.hip], [.26, [.42, a.hip[1] + .005, -.13]], [.54, [.25, .985, -.09]], [.76, [.07, .94, -.15]], [.98, s]]), th: one(u, 0, a.th, .3, .16, .7, 0),
      lean: [one(u, 0, 0, .24, .28, .52, .74, .76, .40, .98, .5), one(u, .2, 0, .5, -.16, .8, 0), 0], head: [one(u, 0, 0, .2, .2, .5, -.25, .98, -.2), 0], tip: 1 - sstep(.30, .62, u),
      fo: feet(u, stand(a.hip, a.th, .10), [.92, 1.16, [.20, .24, -.04, 0], .05]), fi: [f[0], f[1], f[2], one(u, .18, 0, .36, .7, .66, .5, 1.0, 0), f[3]],
      ho: [.31, 1.05, .29, sstep(.04, .24, u)], hi: [...hand([.10, 1.08, .32], [-.31, 1.05, .29], sstep(.46, .72, u)), sstep(.18, .40, u)], g: 1 - sstep(0, .18, u), w: sstep(.80, 1.14, u) };
  },
};

// ---- putting a figure into a film --------------------------------------------------------------------------------
const wayOf = (v, side) => (side > 0 && v.T.way.left) || v.T.way, seatOf = v => { const s = v.T.seat; return [Math.abs(s[0]), s[1] + .04, s[2]]; };
// Where to stand before getting in: metres out from the middle, metres forward, heading.
const spot = w => (w.k === 'pass' ? [w.w + .44, -.30, 1.25] : w.k === 'bus' ? [w.w + .55, (w.z0 + w.z1) / 2, PI / 2] : w.k === 'auto' ? [w.w + .38, .20, .95] : w.k === 'scooter' ? [.47, -.18, .25] : w.k === 'bike' ? [.50, -.22, .2] : [w.w + .42, w.z0 - .15, 1.2]);
const world = (v, x, z) => { const c = C(v.yaw), s = S(v.yaw); return [v.x + x * c + z * s, v.z - x * s + z * c]; };
const local = (v, x, z) => { const c = C(v.yaw), s = S(v.yaw), dx = x - v.x, dz = z - v.z; return [dx * c - dz * s, dx * s + dz * c]; };
// Turns a film frame into a matrix for the figure and into points in its own frame. The side of the vehicle mirrors everything.
export function fit(p, v, side, f, seat) {
  const y = v.yaw, a = v.pitch || 0, r = v.rollV || 0, cy = C(y), sy = S(y), cx = C(a), sx = S(a), cz = C(r), sz = S(r), R = [cy * cz + sy * sx * sz, cx * sz, -sy * cz + cy * sx * sz, -cy * sz + sy * sx * cz, cx * cz, sy * sz + cy * sx * cz, sy * cx, -sx, cy * cx], k = p.size || 1;
  const rel = -side * f.th, cr = C(rel), sr = S(rel), ox = side * f.hip[0], oy = f.hip[1] - .95 * k, oz = f.hip[2], M = p.M ||= new Float32Array(16); for (let i = 0; i < 3; i++) { M[i] = (R[i] * cr - R[6 + i] * sr) * k; M[4 + i] = R[3 + i] * k; M[8 + i] = (R[i] * sr + R[6 + i] * cr) * k; M[12 + i] = R[i] * ox + R[3 + i] * oy + R[6 + i] * oz; } M[12] += v.x; M[13] += v.y + (v.lift || 0); M[14] += v.z; M[15] = 1;
  p.x = M[12]; p.y = M[13]; p.z = M[14]; p.yaw = y + rel; p.at = [ox, oy, oz]; if (!f.fo) return; const L = q => { const x = (side * q[0] - ox) / k, z = (q[2] - oz) / k; return [x * cr - z * sr, (q[1] - oy) / k, x * sr + z * cr]; }, foot = q => [...L(q), q[3], -side * q[4] - rel], arm = q => [...L(q), q[3]], o = side > 0;
  p.rig = { lean: [f.lean[0], side * f.lean[1], -side * f.lean[2]], head: [f.head[0], -side * f.head[1]], fl: foot(o ? f.fo : f.fi), fr: foot(o ? f.fi : f.fo), hl: arm(o ? f.ho : f.hi), hr: arm(o ? f.hi : f.ho), g: f.g, w: f.w, seat };
}

// ---- which side ----------------------------------------------------------------------------------------------------
const room = (v, side) => { // 1 when there is space to stand by the door (.6) and to open it (.4)
  const w = wayOf(v, side), p = spot(w); let n = 1; for (const [x, z, k] of [[p[0], p[1], .6], [w.w + .42, (w.z0 + w.z1) / 2, .4]]) { const [X, Z] = world(v, side * x, z); if (W.solids.query(X, Z, .26, o => { if (o.y1 < v.y + .4 || o.y0 > v.y + 1.6) return; return o.box ? !!boxCircle(o, X, Z, .26) : hyp(X - o.x, Z - o.z) < o.r + .26; })) { n -= k; continue; } for (const o of G.cars) if (o !== v && Math.abs(o.x - X) < 7 && Math.abs(o.z - Z) < 7 && boxCircle(carBox(o, {}), X, Z, .2)) { n -= k; break; } } return n;
};
const trek = (v, side, x, z) => { const [lx, lz] = local(v, x, z), X = lx * side, p = spot(wayOf(v, side)), hl = v.T.L / 2; if (X > v.T.W / 2) return hyp(X - p[0], lz - p[1]); const e = Math.abs(lz - hl) + Math.abs(p[1] - hl) < Math.abs(lz + hl) + Math.abs(p[1] + hl) ? hl : -hl; return (Math.abs(lz) < hl ? Math.abs(lz - e) : 0) + p[0] - X + Math.abs(p[1] - e); };

// ---- getting in ----------------------------------------------------------------------------------------------------
export function board(v) {
  const m = G.me; if (m.via || m.car) return; const cost = s => trek(v, s, m.x, m.z) + (1 - room(v, s)) * 9 + (s > 0 && !v.T.two ? .7 : 0), side = cost(-1) <= cost(1) ? -1 : 1, [, lz] = local(v, m.x, m.z), p = spot(wayOf(v, side)), hl = v.T.L / 2;
  m.via = { v, side, phase: 'go', t: 0, held: hyp(I.mx, I.my) > .3, end: Math.abs(lz - hl) + Math.abs(p[1] - hl) < Math.abs(lz + hl) + Math.abs(p[1] + hl) ? 1 : -1 }; m.punch = 0;
}
// Walk round to the door. Pushing the stick again, or Enter, calls it off.
function go(m, dt) {
  const q = m.via, v = q.v, w = wayOf(v, q.side), p = spot(w), hl = v.T.L / 2, hw = v.T.W / 2, [x0, lz] = local(v, m.x, m.z), lx = x0 * q.side; q.t += dt; v.stay = .4; const mag = hyp(I.mx, I.my); if (mag < .25) q.held = false; if ((!q.held && mag > .5) || v.dead || !G.cars.includes(v) || hyp(lx, lz) > hl + 9) { m.via = null; return; }
  let tx = p[0], tz = p[1]; if (lx < hw + .08) { const out = hl + .42; if (Math.abs(lz) < out - .12) { tx = lx; tz = q.end * out; } else tx = p[0] + .1, tz = Math.sign(lz) * Math.max(Math.abs(lz), out); }
  const dx = tx - lx, dz = tz - lz, d = hyp(dx, dz) || 1e-3, near = tx === p[0] && tz === p[1], D = near ? d : 3, sp = Math.min(I.sprint || G.heat >= 1 || hyp(v.vx, v.vz) > 1 ? 5.4 : 3.5, .7 + D * 3.6 + hyp(v.vx, v.vz)); m.sp = damp(m.sp, sp, 9, dt); const c = C(v.yaw), s = S(v.yaw), ux = dx / d * q.side, uz = dz / d, wx = ux * c + uz * s, wz = uz * c - ux * s, st = Math.min(d, m.sp * dt), ox = m.x, oz = m.z; m.x += wx * st; m.z += wz * st; m.vx = wx * m.sp; m.vz = wz * m.sp; m.thin = v.T.two; pushOut(m, v.T.two ? .08 : .25); m.thin = 0;
  const face = v.yaw - q.side * p[2], k = near ? sstep(.75, .12, d) : 0; m.yaw = dampAng(m.yaw, Math.atan2(wx, wz) + angDiff(Math.atan2(wx, wz), face) * k, 11, dt); const g = ground(m.x, m.z, m.y + .5); m.y = damp(m.y, g.y, 16, dt); m.air = damp(m.air, 0, 12, dt); const run = m.sp > 3.2; m.ph += m.sp * (run ? 1.95 : 3.5) * dt; const foot = Math.floor(m.ph / PI); if (foot !== m.step && m.sp > .5) { m.step = foot; G.fire('step', g.kind, run); }
  q.stuck = near && d > .1 && hyp(m.x - ox, m.z - oz) < st * .4 ? (q.stuck || 0) + dt : 0; // something is in the way: reach over it if it is close, give up if it is not
  if (near && d < .10 ? hyp(v.vx, v.vz) < 1.2 : near && d < 1.1 && (q.stuck > .25 || q.t > 3)) begin(m); else if (q.t > 7) m.via = null;
}
function begin(m) {
  const q = m.via, v = q.v, w = wayOf(v, q.side), p = spot(w), [x, z] = local(v, m.x, m.z), gy = clamp(m.y - v.y, -.4, .4); q.phase = 'in'; q.u = 0; q.at = [x * q.side, z]; q.a = { hip: [clamp(x * q.side, p[0] - .15, p[0] + .6), .935 + gy, clamp(z, p[1] - .7, p[1] + .7)], th: p[2] + clamp(angDiff(v.yaw - q.side * p[2], m.yaw) * -q.side, -.9, .9), gy };
  if (v.mode === 'cop' && v.out) { v.driver = null; G.fire('jack', v); } const D = v.driver, open = v.T.two || w.k === 'auto'; if (D) { D.hidden = 0; D.look4 ||= dress(D.kind, G.R); q.warm = 1; } q.grab = !D ? 0 : open ? .26 : q.side < 0 ? .66 : 0; if (D && !q.grab) oust(v, q.side, true); /* he sees you coming in the other side and bolts */ q.pace = G.heat >= 1 ? 1.18 : 1;
  v.vx *= .2; v.vz *= .2; v.dyn = true; if (v.mode !== 'player') v.mode = 'free'; v.br = 1; v.th = 0; v.fixed = false; v.held = .15; v.idleT = 0; v.stay = 0;
}
function seated(m) {
  const q = m.via, v = q.v; m.car = v; v.mode = 'player'; v.keep = 1; v.dyn = true; v.fixed = false; v.br = 0; v.driver = null; v.want = 0; m.vx = m.vz = 0; m.sp = 0; m.fall = 0; m.seat = v.T.pose; v.ign = q.warm ? 0 : .42; cam.rot = v.yaw; cam.off = angDiff(v.yaw, cam.yaw); cam.offT = cam.idle > .5 ? -.01 : .5; cam.swing = 1; if (!q.warm) G.fire('starter', v); G.fire('ride', v);
}

// ---- getting out ---------------------------------------------------------------------------------------------------
const quit = v => { const m = G.me; m.car = null; m.seat = null; m.off = null; m.pitch = m.rollV = 0; m.vx = m.vz = m.sp = 0; v.mode = 'free'; v.idleT = 0; v.th = 0; v.st = 0; v.br = 1; v.hb = 0; v.ign = 0; v.hornOn = 0; v.keep = v.mission ? 1 : 0; v.lightOn = 0; cam.idle = 0; };
export function alight() {
  const m = G.me, v = m.car; if (!v || m.via) return; if (hyp(v.vx, v.vz) > 6) return unboard('throw'); const a = room(v, -1), b = room(v, 1); if (Math.max(a, b) < .55) return unboard(); m.via = { v, side: a >= Math.min(.95, b) ? -1 : 1, phase: 'stop', t: 0, back: true };
}
function leave(m) { const q = m.via, v = q.v, w = wayOf(v, q.side), p = spot(w), [x, z] = world(v, q.side * p[0], p[1]), gy = clamp(ground(x, z, v.y + .6).y - v.y, -.4, .4); q.phase = 'out'; q.a = { hip: [p[0], .935 + gy, p[1]], th: p[2], gy }; q.u = FILM[w.k](9, w, seatOf(v), q.a, true).end; q.pace = G.heat >= 1 ? 1.45 : 1.22; quit(v); v.held = .15; G.fire('latch', v, w.k); G.fire('exit', v); }
// Out at once: thrown off, jumping clear at speed, or put down beside the vehicle when there is no time for more.
export function unboard(force) {
  const m = G.me, v = m.car; if (!v) return; stop(); const sp = hyp(v.vx, v.vz), T = v.T, vx = v.vx, vz = v.vz; const a = room(v, -1), b = room(v, 1); let side = Math.max(a, b) < .55 ? 0 : a >= Math.min(.95, b) ? -1 : 1; quit(v); v.br = .6; m.yaw = v.yaw;
  if (sp > 6 || force === 'throw') { // from where they sat, so nobody jumps through the air
    side ||= -1; const w = wayOf(v, side), open = T.two || T.pose === 'auto', s = seatOf(v), x = open ? (T.two ? 0 : .45) : w.w + .10, [X, Z] = world(v, side * x, s[2]); m.x = X; m.z = Z; m.low = Math.max(0, .95 - s[1]); m.y = v.y - m.low; m.low += .02; const c = C(v.yaw) * side, z = -S(v.yaw) * side, k = T.two ? .5 : 1.7; m.vx = vx * .8 + c * k; m.vz = vz * .8 + z * k; m.fall = .001; m.down = 1.8; m.vy = 2.4; m.fdir = -1; m.from = { seat: T.pose, w: 1, y: 0 }; if (!open) { fling(v, side, .5); G.fire('latch', v, w.k); } if (sp > 9) hurt((sp - 7) * 2.2, 'fall');
  } else { const p = side && spot(wayOf(v, side)), [X, Z] = side ? world(v, side * (p[0] + .1), p[1]) : world(v, 0, -T.L / 2 - .6); m.x = X; m.z = Z; m.y = ground(X, Z, v.y + .6).y; m.vy = 0; }
  G.fire('exit', v);
}
// Drop whatever is going on, for resets and accidents.
export function stop() { const m = G.me, q = m.via; m.via = null; m.rig = null; m.M = null; if (q && q.phase !== 'go') { q.v.held = 0; if (!m.car) m.y = ground(m.x, m.z, q.v.y + .6).y; } }

// ---- one frame ------------------------------------------------------------------------------------------------------
// Returns true while the film has hold of the player on foot.
export function stepBoard(dt) {
  const m = G.me, q = m.via; if (m.ease > 0) m.ease = Math.max(0, m.ease - dt / .2); if (!q) return false; const v = q.v; if (q.phase === 'go') { if (m.fall > 0) { m.via = null; return false; } go(m, dt); return !!m.via; }
  if (q.phase === 'stop') { q.t += dt; if (m.car !== v) { m.via = null; return false; } if (hyp(v.vx, v.vz) < .7 && (q.side < 0 || v.T.two || v.type === 'auto' || (q.w = (q.w || 0) + dt) > .22)) leave(m); else if (q.t > 4) m.via = null; else return false; if (!m.via) return false; }
  if (!G.cars.includes(v) || (m.fall > 0 && !m.car)) { stop(); return !m.car && m.fall <= 0; }
  const w = wayOf(v, q.side), s = seatOf(v), F = FILM[w.k], was = q.u; if (q.back) q.u -= dt * q.pace; else if (q.grab && q.u >= q.grab) { q.j = (q.j || 0) + dt; if (q.j > .14 && !q.done) { q.done = 1; q.warm = 1; q.foe = oust(v, q.side); } if (q.j > .62) q.grab = 0; } else { q.u += dt * q.pace; if (q.grab && q.u > q.grab) q.u = q.grab; }
  { const [x, z] = world(v, q.side * q.a.hip[0], q.a.hip[2]), g = clamp(ground(x, z, v.y + .6).y - v.y - (v.lift || 0), -.4, .4); q.a.hip[1] = .935 + g; q.a.gy = g; if (q.at) { q.off ||= [q.at[0] - q.a.hip[0], q.at[1] - q.a.hip[2], q.a.hip[0], q.a.hip[2]]; const k = 1 - sstep(0, .34, q.u); q.a.hip[0] = q.off[2] + q.off[0] * k; q.a.hip[2] = q.off[3] + q.off[1] * k; } } // feet stay on the road while the springs move
  const f = F(Math.max(0, q.u), w, s, q.a, q.back), side = q.side > 0 ? 'dl' : 'dr'; v[side] = f.door; v[side + 'v'] = 0; v.held = .15; v.hk = side; if (f.tip !== undefined) v.stand = f.tip * -.09; v.br = m.car ? v.br : 1;
  if (!q.back) { if (was < f.latch && q.u >= f.latch) G.fire('latch', v, w.k); if (was < f.seat && q.u >= f.seat) seated(m); if (q.u >= f.end) { if (v[side] || w.k === 'car' || w.k === 'high' || w.k === 'bus') G.fire('shut', v, w.k); v[side] = 0; v.held = 0; m.via = m.rig = m.M = null; return false; } }
  else { if (was > f.latch && q.u <= f.latch) { v[side] = 0; G.fire('shut', v, w.k); } const push = hyp(I.mx, I.my) > .3; if (q.u <= 0 || (q.u < f.free && push)) { fit(m, v, q.side, f, v.T.pose); const g = ground(m.x, m.z, v.y + .6).y; if (Math.abs(m.y - g) > .15) m.y = g; m.ease = f.g < 1 ? 1 - f.g : 0; { const [lx] = local(v, m.x, m.z); m.by = v; m.byR = clamp(Math.abs(lx) - v.T.W / 2, .05, .29); } v.held = 0; m.via = m.rig = m.M = null; m.sp = 0; return false; } }
  if (q.j && (q.grab || q.j < .9)) haul(q, f, w); q.f = f; fit(m, v, q.side, f, v.T.pose); m.sp = 0; return !m.car;
}
// Vehicles move after people do, so the figure is put back on its mark just before drawing.
export function onMark() { const m = G.me, q = m.via; if (q?.f && m.M && q.phase !== 'go') fit(m, q.v, q.side, q.f, q.v.T.pose); }
// Doors nobody is holding swing shut; fling throws one open first.
export function doors(dt) { for (const v of G.cars) { if (v.stay > 0 && v.mode !== 'ai') v.stay = 0; if (v.held > 0) v.held -= dt; for (const k of ['dl', 'dr']) { if (!(v[k] > 0) || (v.held > 0 && v.hk === k)) continue; const bus = k === 'dl' && v.type === 'bus', w = k + 'v'; v[w] = bus ? 2.4 : (v[w] || 0) + dt * 6; v[k] -= v[w] * dt; if (v[k] > OPEN) { v[k] = OPEN; v[w] = Math.max(0, v[w]); } if (v[k] <= 0) { v[k] = v[w] = 0; G.fire('shut', v, bus ? 'bus' : 'car'); } } } }
const fling = (v, side, a = .02) => { const k = side > 0 ? 'dl' : 'dr'; v[k] = a; v[k + 'v'] = -4.4; G.fire('latch', v, 'car'); };

// ---- pulling the driver out --------------------------------------------------------------------------------------------
function oust(v, side, far) {
  const D = v.driver, w = v.T.way, s = seatOf(v), cab = w.k === 'car' || w.k === 'high'; G.fire('jack', v); panic(v.x, v.z, 14); v.driver = null; let q = null;
  if (far) { fling(v, -side); const z = (w.z0 + w.z1) / 2; q = slip(v, D, -side, [[0, s], [.30, [w.w - .04, Math.max(s[1] + .16, w.fl + .62), z - .06]], [.62, [w.w + .55, .95, z - .14]]], [0, 0, .3, -.7, .62, -1.45], { fall: false, seat: v.T.pose, delay: .16 }); }
  else if (cab) q = slip(v, D, side, [[0, s], [.24, [w.w + .02, s[1] + .20, s[2] - .10]], [.46, [w.w + .50, Math.max(.62, s[1] * .62), w.z0 + .30]], [.68, [w.w + 1.05, .16, w.z0 + .26]]], [0, 0, .52, PI / 2], { fall: true, seat: v.T.pose });
  else q = slip(v, D, side, [[0, [0, s[1], s[2]]], [.22, [-.42, s[1] + .08, s[2] - .04]], [.44, [-.86, .48, s[2] - .12]], [.62, [-1.15, .16, s[2] - .16]]], [0, 0, .46, -PI / 2], { fall: true, seat: v.T.pose });
  (v.riders || []).forEach((r, i) => { const a = r.at, x = a[0] * side, d = v.T.two ? -.3 : x > 0 ? 1 : -1, z = a[2]; slip(v, r, side, v.T.two ? [[0, [x, a[1] + .02, z]], [.2, [x + d * .4, .98, z - .3]], [.42, [x + d, .95, z - .75]]] : [[0, [x, a[1] + .02, z]], [.24, [d * .66, .86, z + .04]], [.46, [d * 1.25, .95, z - .05]]], [0, 0, .42, d > 0 ? -.9 : .9], { fall: false, seat: v.T.two ? 'pillion' : 'pass', delay: .12 + i * .16 }); }); v.riders = null; return q;
}
// Someone leaves their seat along a path, either flung to the ground or landing on their feet and running.
export function slip(v, who, side, P, th, o) { const [x, z] = world(v, side * P[0][1][0], P[0][1][2]), p = makePed(who.kind, x, z, v.yaw, { look4: who.look4 || dress(who.kind, G.R), auto: 1, state: 'flee', size: who.size || 1 }); if (o.as) Object.assign(p, o.as); p.slip = Object.assign({ v, side, P, th, t: -(o.delay || 0) }, o); slide(p, 0); G.peds.push(p); return p; }
export function slide(p, dt) {
  const q = p.slip, v = q.v; q.t += dt; const u = Math.max(0, q.t), T = q.P[q.P.length - 1][0], h = track(u, q.P), w = 1 - sstep(q.fall ? T * .25 : 0, q.fall ? T * .95 : T * .8, u); p.sp = 0; p.fdir = 1; p.down = 2.6; p.fall = q.fall ? .40 : 0; p.from = { seat: q.seat, w, y: 0 }; const gy = clamp(ground(p.x, p.z, v.y + .7).y - v.y, -.3, .3) * sstep(T * .5, T, u);
  fit(p, v, q.side, { hip: [h[0], h[1] + gy + (q.fall ? .80 * (1 - w) : 0), h[2]], th: one(u, ...q.th) }); q.at = h; if (u < T) return; p.slip = null; p.M = null; p.from = null; p.y = ground(p.x, p.z, p.y + .6).y; p.vx = p.vz = p.vy = 0; if (q.fall) { p.fall = .42; const a = p.yaw; p.vx = -S(a) * 1.4; p.vz = -C(a) * 1.4; } else { p.sp = 1.5; if (!p.brain) scare(p, v.x, v.z); }
}
// While the driver comes out: lean in, take hold, pull or push, let go.
function haul(q, f, w) {
  const cab = w.k === 'car' || w.k === 'high', j = q.j, on = sstep(0, .13, j) * (1 - sstep(cab ? .46 : .30, cab ? .62 : .46, j)), at = q.foe?.slip ? q.foe.slip.at : q.done ? null : seatOf(q.v); if (cab) { const k = sstep(.02, .22, j) * (1 - sstep(.66, .9, j)); f.hip = [f.hip[0] + .10 * k, f.hip[1] - .03 * k, f.hip[2] - .36 * k]; for (const e of [f.fo, f.fi]) { e[0] += .08 * k; e[2] -= .34 * k; } } f.lean = [f.lean[0] + (cab ? .30 : .42) * sstep(0, .13, j) * (1 - sstep(.2, .5, j)), f.lean[1], f.lean[2] - (cab ? .5 : -.3) * sstep(.12, .42, j) * (1 - sstep(.5, .8, j))];
  if (at && on > 0) { const y = at[1] + (cab ? .34 : .40); f.ho = [lerp(at[0], q.a.hip[0], .12), y, at[2] - .02, on]; f.hi = [lerp(at[0], q.a.hip[0], .10), y - .08, at[2] - .18, on]; }
}

// ---- everybody else -----------------------------------------------------------------------------------------------------
// Passengers of an auto, and officers with their patrol vehicle, use the same films. o: { drive, out, pace, side, done }
const berth = (v, side, drive) => { if (drive) return [wayOf(v, side), seatOf(v)]; const a = v.T.pass.find(q => q[0] * side > 0) || v.T.pass[0]; return [v.T.way.back, [Math.abs(a[0]), a[1], a[2]], a]; };
const HOP = (p, dt) => hop(p, dt);
export function hopIn(p, v, o = {}) { const [x] = local(v, p.x, p.z), side = o.side || (o.drive ? (room(v, -1) >= .55 ? -1 : 1) : x >= 0 ? 1 : -1); p.act = null; p.trip = { v, side, phase: 'go', t: 0, u: 0, pace: o.pace || 1, drive: o.drive, done: o.done, then: p.brain, f: HOP }; p.brain = HOP; }
export function hopOut(v, who, o = {}) { // returns the person, who is on their feet about a second later
  const side = o.side || (who.at ? (who.at[0] > 0 ? 1 : -1) : room(v, -1) >= .55 || room(v, 1) < .55 ? -1 : 1), [w, s] = berth(v, side, o.drive), p = makePed(who.kind, v.x, v.z, v.yaw, Object.assign({ look4: who.look4 || dress(who.kind, G.R), size: who.size || 1, state: 'post' }, o.as)), q = spot(w), [x, z] = world(v, side * q[0], q[1]);
  p.trip = { v, side, phase: 'out', u: FILM[w.k](9, w, s, { hip: [q[0], .935, q[1]], th: q[2], gy: 0 }, true).end, a: { hip: [q[0], .935, q[1]], th: q[2], gy: clamp(ground(x, z, v.y + .6).y - v.y, -.4, .4) }, pace: o.pace || 1.15, drive: o.drive, done: o.done, then: p.brain, f: HOP }; p.brain = HOP; G.peds.push(p); if (o.drive) G.fire('latch', v, w.k); hop(p, 0); return p;
}
// Called off half-way, by the end of a job for instance.
export function unhop(p) { p.trip = null; p.M = p.rig = null; p.y = ground(p.x, p.z, p.y + .8).y; }
function hop(p, dt) {
  const q = p.trip, v = q.v, [w, s, at] = berth(v, q.side, q.drive), k = spot(w), free = () => { p.trip = null; p.M = p.rig = null; p.brain = q.then || null; if (q.drive) v.held = 0; q.done?.(p); };
  if (!G.cars.includes(v) || (q.drive && v === G.me.car)) { p.y = ground(p.x, p.z, p.y + .6).y; return free(); } // it has gone, or somebody has driven off in it
  if (q.phase === 'go') { // walk up to the door, wherever it has got to
    q.t += dt; const [x, z] = world(v, q.side * k[0], k[1]), [lx, lz] = local(v, p.x, p.z), X = lx * q.side; let tx = x, tz = z; if (X < v.T.W / 2 + .1 && Math.abs(lz) > v.T.L / 2 - .1) [tx, tz] = world(v, q.side * (k[0] + .1), Math.sign(lz) * (v.T.L / 2 + .4)); const dx = tx - p.x, dz = tz - p.z, d = hyp(dx, dz) || .01, D = hyp(x - p.x, z - p.z);
    walk(p, dx / d, dz / d, D > 4 ? 4.4 : D > 1.2 ? 2.6 : Math.max(.8, D * 2.2), dt); if (D < .8) p.yaw = dampAng(p.yaw, v.yaw - q.side * k[2], 9, dt); if ((D < .26 || (q.t > 9 && D < 2)) && hyp(v.vx, v.vz) < 1.4) { q.phase = 'in'; q.u = 0; const [a, b] = local(v, p.x, p.z), gy = clamp(p.y - v.y, -.4, .4), z1 = p.size || 1; q.a = { hip: [clamp(a * q.side, k[0] - .1, k[0] + .7), .935 * z1 + gy, clamp(b, k[1] - .7, k[1] + .7)], th: k[2] + clamp(angDiff(v.yaw - q.side * k[2], p.yaw) * -q.side, -.9, .9), gy }; } return;
  }
  const out = q.phase === 'out', was = q.u; q.u += (out ? -dt : dt) * q.pace; const f = FILM[w.k](Math.max(0, q.u), w, s, q.a, out); v.pause = .15; // the driver waits
  if (q.drive) { const k = q.side > 0 ? 'dl' : 'dr'; v.held = .15; v.hk = k; v[k + 'v'] = 0; v[k] = f.door; if (!out && was < f.latch && q.u >= f.latch) G.fire('latch', v, w.k); if (out && was > f.latch && q.u <= f.latch) G.fire('shut', v, w.k); }
  if (!out && q.u >= f.end) { const i = G.peds.indexOf(p); if (i >= 0) G.peds.splice(i, 1); p.gone = 1; if (q.drive) { v[q.side > 0 ? 'dl' : 'dr'] = 0; G.fire('shut', v, w.k); } else v.riders = [...(v.riders || []), { kind: p.kind, at, look4: p.look4, seed: p.seed, size: p.size }]; return free(); }
  fit(p, v, q.side, f, q.drive ? v.T.pose : 'pass'); p.sp = 0; p.fall = 0; if (out && q.u <= (q.drive ? f.free : 0)) { p.y = ground(p.x, p.z, v.y + .6).y; free(); }
}
