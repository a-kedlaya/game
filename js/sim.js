// Shared game state and physics: rigid cars on a plane with springy bodies, and circles for people.
import { clamp, lerp, hyp, damp, angDiff, sstep, PI, TAU, RNG } from './util.js';
import { W, ground, hill, FLY, unwarp, flyH, warp } from './world.js';
import { TYPES, paintFor } from './vehicles.js';
const S = Math.sin, C = Math.cos;

export const G = {
  t: 0, real: 0, mode: 'title', cars: [], peds: [], loose: [], money: 500, heat: 0, heatT: 0, police: true, /* the player can switch them off */ hp: 100, focus: { x: 0, y: 0, z: 0, vx: 0, vz: 0 },
  me: { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, vy: 0, ph: 0, sp: 0, car: null, air: 0, punch: 0, fall: 0, down: 2.2, look4: null, kind: 'hero', seed: 1, onGround: true },
  cam: { x: 0, y: 3, z: 0, fx: 0, fz: 1, cos: .5 }, obst: [], wet: 0, rain: 0, hour: 17, lamps: 0, on(k, f) { (this.h ||= {})[k] = (this.h[k] || []).concat(f); }, fire(k, ...a) { for (const f of this.h?.[k] || []) f(...a); }, R: RNG(Date.now() & 0xffffff),
};

let uid = 1;
export function makeCar(type, x, z, yaw, o = {}) {
  const T = TYPES[type], R = G.R, g = ground(x, z, o.y ?? 0);
  return Object.assign({ id: uid++, type, T, x, y: g.y, z, yaw, vx: 0, vz: 0, w: 0, vy: 0, pitch: 0, rollV: 0, pv: 0, rv: 0, lift: 0, lv: 0, spin: 0, steerV: 0, paint: paintFor(type, R), vari: R(), hp: T.hp, dmg: 0, lightOn: 0, braking: 0, blink: 0, beacon: 0, mode: 'free', th: 0, br: 0, hb: 0, st: 0, rest: 0, sp: 0, gy: g.y, horn: 0, seed: R() * 99, hitT: 0, slip: 0, kind: '' }, o);
}

// ---- overlap tests -------------------------------------------------------------------------------------
const hit = { nx: 0, nz: 0, d: 0, x: 0, z: 0 };
// Two oriented boxes, a pushes out of b. Boxes are {x,z,c,s,hx,hz}; local x is the box's side axis.
export function boxBox(a, b) {
  let best = 1e9; const dx = a.x - b.x, dz = a.z - b.z, ax = [[a.c, -a.s], [a.s, a.c], [b.c, -b.s], [b.s, b.c]];
  for (const [nx, nz] of ax) { const ra = a.hx * Math.abs(a.c * nx - a.s * nz) + a.hz * Math.abs(a.s * nx + a.c * nz), rb = b.hx * Math.abs(b.c * nx - b.s * nz) + b.hz * Math.abs(b.s * nx + b.c * nz), d = dx * nx + dz * nz, o = ra + rb - Math.abs(d); if (o <= 0) return null; if (o < best) { best = o; const s = d < 0 ? -1 : 1; hit.nx = nx * s; hit.nz = nz * s; } }
  hit.d = best; // contact: corner of either box deepest inside the other
  let cx = 0, cz = 0, n = 0; const inside = (p, q) => { for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const X = p.x + p.c * p.hx * u + p.s * p.hz * v, Z = p.z - p.s * p.hx * u + p.c * p.hz * v, rx = X - q.x, rz = Z - q.z; if (Math.abs(rx * q.c - rz * q.s) <= q.hx + .02 && Math.abs(rx * q.s + rz * q.c) <= q.hz + .02) { cx += X; cz += Z; n++; } } }; inside(a, b); inside(b, a);
  if (n) { hit.x = cx / n; hit.z = cz / n; } else { hit.x = (a.x + b.x) / 2; hit.z = (a.z + b.z) / 2; } return hit;
}
export function boxCircle(a, x, z, r) { const dx = x - a.x, dz = z - a.z, u = dx * a.c - dz * a.s, v = dx * a.s + dz * a.c, cu = clamp(u, -a.hx, a.hx), cv = clamp(v, -a.hz, a.hz); let ex = u - cu, ez = v - cv, d = hyp(ex, ez); if (d >= r) return null; if (d < 1e-4) { const px = a.hx - Math.abs(u), pz = a.hz - Math.abs(v); if (px < pz) { ex = Math.sign(u) || 1; ez = 0; d = -px; } else { ez = Math.sign(v) || 1; ex = 0; d = -pz; } } else { ex /= d; ez /= d; } hit.nx = ex * a.c + ez * a.s; hit.nz = -ex * a.s + ez * a.c; hit.d = r - d; hit.x = a.x + cu * a.c + cv * a.s; hit.z = a.z - cu * a.s + cv * a.c; return hit; }
const cb = { x: 0, z: 0, c: 1, s: 0, hx: 1, hz: 1 };
export const carBox = (v, o = cb) => { o.x = v.x; o.z = v.z; o.c = C(v.yaw); o.s = S(v.yaw); o.hx = v.T.W / 2; o.hz = v.T.L / 2; return o; };

function impulse(v, nx, nz, px, pz, e, mu) { // against something fixed; normal points towards v
  const rx = px - v.x, rz = pz - v.z, ux = v.vx + v.w * rz, uz = v.vz - v.w * rx, vn = ux * nx + uz * nz; if (vn >= 0) return 0; const im = 1 / v.T.mass, I = v.T.mass * (v.T.L ** 2 + v.T.W ** 2) / 12, rn = rz * nx - rx * nz, j = -(1 + e) * vn / (im + rn * rn / I); v.vx += j * nx * im; v.vz += j * nz * im; v.w += rn * j / I; const tx = -nz, tz = nx, vt = ux * tx + uz * tz, rt = rz * tx - rx * tz, jt = clamp(-vt / (im + rt * rt / I), -mu * j, mu * j); v.vx += jt * tx * im; v.vz += jt * tz * im; v.w += rt * jt / I; return j * im;
}
function impulse2(a, b, nx, nz, px, pz, e) { // normal points from b to a
  const ra = [px - a.x, pz - a.z], rb = [px - b.x, pz - b.z], ux = a.vx + a.w * ra[1] - b.vx - b.w * rb[1], uz = a.vz - a.w * ra[0] - b.vz + b.w * rb[0], vn = ux * nx + uz * nz; if (vn >= 0) return 0; const ma = 1 / a.T.mass, mb = 1 / b.T.mass, Ia = a.T.mass * (a.T.L ** 2 + a.T.W ** 2) / 12, Ib = b.T.mass * (b.T.L ** 2 + b.T.W ** 2) / 12, na = ra[1] * nx - ra[0] * nz, nb = rb[1] * nx - rb[0] * nz, j = -(1 + e) * vn / (ma + mb + na * na / Ia + nb * nb / Ib);
  a.vx += j * nx * ma; a.vz += j * nz * ma; a.w += na * j / Ia; b.vx -= j * nx * mb; b.vz -= j * nz * mb; b.w -= nb * j / Ib; return j;
}
export function hurtCar(v, k, px, pz) { if (k < 1.2) return; v.dmg = clamp(v.dmg + (k - 1) * .022, 0, 1); const h = Math.min(38, Math.max(0, k - 1.5) * (v.T.two ? 2.6 : 3.2)), again = G.t - (v.hurtT ?? -9) < .35; if (again && h <= v.hurtH) return; v.hp -= again ? h - v.hurtH : h; v.hurtT = G.t; v.hurtH = h; /* one blow, however many frames it lasts */ if (v.hp <= 0 && !v.dead) { v.dead = 1; G.fire('wreck', v); } }

// ---- one vehicle, one step ------------------------------------------------------------------------------
export function stepBody(v, dt) {
  const T = v.T; let c = C(v.yaw), s = S(v.yaw), vf = v.vx * s + v.vz * c, vl = v.vx * c - v.vz * s; const g = ground(v.x, v.z, v.y + .6), kind = g.kind, wet = G.wet || 0;
  const water = kind === 'water'; let mu = kind === 'road' ? 1 : kind === 'median' ? .9 : kind === 'foot' ? .92 : .72; mu *= 1 - .22 * wet; const slow = kind === 'land' ? .62 : water ? .1 : kind === 'foot' ? .8 : 1; const air = v.y > g.y + .25; let ax = 0; const eng = v.dead ? 0 : 1;
  if (!air) {
    const th = v.th * eng, top = T.top * slow; if (th > 0) ax = vf < -.5 ? T.brake : T.acc * th * Math.max(0, 1 - Math.pow(Math.max(0, vf) / top, 2.2)); else if (th < 0) ax = vf > .6 ? T.brake * th : vf > -6 * slow ? T.acc * .7 * th : 0; if (v.br > 0) ax += -Math.sign(vf) * Math.min(T.brake * v.br * mu, Math.abs(vf) / dt); if (v.hb) ax += -Math.sign(vf) * Math.min(T.brake * .55 * mu, Math.abs(vf) / dt);
    const over = Math.max(0, Math.abs(vf) - top); ax -= Math.sign(vf) * Math.min((th === 0 ? .55 : .12) + .0011 * vf * vf + over * 1.4 + (water ? 5 : 0) + (v.dead ? 1.2 : 0), Math.abs(vf) / dt); vf += ax * dt;
    const k = Math.abs(vf) / T.top, lock = T.steer * lerp(1, T.two ? .20 : .24, Math.pow(clamp(k), .7)); v.steerV = damp(v.steerV, v.st * lock, 9, dt); const grip = T.grip * mu * (v.hb && !T.two ? .62 : 1), want = vf * Math.tan(v.steerV) / T.wb, lim = grip * 1.06 / Math.max(2.4, Math.abs(vf)), wt = clamp(want, -lim, lim) * (v.hb && !T.two ? 1.45 : 1); v.w = damp(v.w, wt, v.spun > 0 ? 1.2 : 9, dt); v.spun = Math.max(0, (v.spun || 0) - dt);
    const kl = (v.hb && !T.two ? 1.7 : v.spun > 0 ? 1.6 : 6.4) * mu, nl = vl * Math.exp(-kl * dt), mx = grip * 1.5 * dt; vl = clamp(nl, vl - mx, vl + mx); v.slip = Math.abs(vl);
  }
  v.vx = vf * s + vl * c; v.vz = vf * c - vl * s; v.yaw += v.w * dt; v.x += v.vx * dt; v.z += v.vz * dt; v.sp = vf; v.spin = (v.spin + vf / (T.two ? .27 : .32) * dt) % (TAU * 50); v.kindUnder = kind;
  // height and attitude: probe front, back, left, right
  c = C(v.yaw); s = S(v.yaw); const hl = T.wb / 2, hw = T.W * .42, yr = v.y + .6, f = ground(v.x + s * hl, v.z + c * hl, yr).y, b = ground(v.x - s * hl, v.z - c * hl, yr).y, l = T.two ? f : ground(v.x + c * hw, v.z - s * hw, yr).y, r = T.two ? b : ground(v.x - c * hw, v.z + s * hw, yr).y, gy = Math.max((f + b) / 2, (l + r) / 2);
  if (v.y > gy + .04) { v.vy -= 14 * dt; v.y += v.vy * dt; if (v.y <= gy) { if (v.vy < -3) { v.lv += v.vy * .35; G.fire('land', v, -v.vy); } v.y = gy; v.vy = 0; } } else { const old = v.y; v.y = damp(v.y, gy, 22, dt); const up = (v.y - old) / dt; v.vy = up > 1.4 ? Math.min(up, 5) : 0; v.lv += clamp((gy - v.gy) * 7, -1.2, 1.2); } v.gy = gy;
  const lat = v.w * vf, tp = Math.atan2(b - f, 2 * hl) + clamp(-ax, -9, 9) * (T.two ? .008 : .0075), tr = (T.two ? 0 : Math.atan2(l - r, 2 * hw)) + clamp(lat / 9, -1.1, 1.1) * T.roll * (T.two ? 1 : 1.3) + (T.two && v.stand || 0);
  v.pv += ((tp - v.pitch) * 95 - v.pv * 13) * dt; v.pitch += v.pv * dt; if (T.two) v.rollV = damp(v.rollV, tr, 8, dt); else { v.rv += ((tr - v.rollV) * 80 - v.rv * 11) * dt; v.rollV += v.rv * dt; } v.lv += (-v.lift * 150 - v.lv * 14) * dt; v.lift = clamp(v.lift + v.lv * dt, -.16, .22);
  // potholes
  if (Math.abs(vf) > 3) W.holes.query(v.x, v.z, 1.6, h => { const d = hyp(h.x - v.x, h.z - v.z); if (d < h.r + T.W * .45 && v.lastHole !== h) { v.lastHole = h; v.lv -= clamp(Math.abs(vf) * .10, .4, 1.6); v.pv += .35 * Math.sign(vf); v.rv += (G.R() - .5) * 1.6; v.vx *= .97; v.vz *= .97; G.fire('hole', v); } });
  solids(v, g.fly); return ax;
}
function solids(v, onFly) {
  const B = carBox(v), R = hyp(B.hx, B.hz), y0 = v.y + .3, y1 = v.y + v.T.H; let hardest = 0;
  W.solids.query(v.x, v.z, R + .2, o => { if (o.y1 < y0 || o.y0 > y1) return; const h = o.box ? boxBox(B, o) : boxCircle(B, o.x, o.z, o.r); if (!h) return; let nx = h.nx, nz = h.nz; if (!o.box) { nx = -nx; nz = -nz; } v.x += nx * h.d; v.z += nz * h.d; B.x = v.x; B.z = v.z; const j = impulse(v, nx, nz, h.x, h.z, .22, .35); if (j > hardest) { hardest = j; } if (j > 3) v.spun = .35; });
  // flyover parapets, and the ramp walls for traffic below
  const [lx, lz] = unwarp(v.x, v.z), u = lx - FLY.x; if (Math.abs(u) < 7.4 && lz > FLY.z0 && lz < FLY.z1) { const f = flyH(lz), hw = v.T.W * .5 + .1; let push = 0; if (onFly && f > .25) { if (Math.abs(u) > 4.7 - hw) push = -Math.sign(u) * (Math.abs(u) - 4.7 + hw); } else if (f > .35 && f < v.T.H + 1.2 && Math.abs(u) < 5.05 + hw) push = Math.sign(u) * (5.05 + hw - Math.abs(u)); if (push) { const p = warp(lx + push, lz), dx = p[0] - v.x, dz = p[1] - v.z, d = hyp(dx, dz) || 1; v.x = p[0]; v.z = p[1]; const j = impulse(v, dx / d, dz / d, v.x - dx / d * hw, v.z - dz / d * hw, .1, .12); hardest = Math.max(hardest, j); } }
  if (hardest > .8) { hurtCar(v, hardest); G.fire('crash', v, hardest, null); }
  // things that can be knocked down
  if (Math.abs(v.sp) > 1.2) W.small.query(v.x, v.z, R + 1, o => { if (!o.live || o.gone || Math.abs(o.y - v.y) > 1.6) return; const h = boxCircle(B, o.x, o.z, o.rad); if (!h) return; knock(o, v); });
}
export function knock(o, v) { const sp = hyp(v.vx, v.vz), k = o.rad > .8 ? .8 : 1; o.live = false; o.fly = { x: o.x, y: o.y, z: o.z, r: o.r, p: 0, q: 0, vx: v.vx * .85 * k + (G.R() - .5) * 2, vz: v.vz * .85 * k + (G.R() - .5) * 2, vy: 1.4 + sp * .16, wp: (G.R() - .3) * 7, wq: (G.R() - .5) * 7, wr: (G.R() - .5) * 5, t: 0 }; G.loose.push(o); v.vx *= 1 - .07 * k; v.vz *= 1 - .07 * k; v.lv += .3; G.fire('knock', v, o, sp); }
export function stepLoose(dt) {
  for (const o of G.loose) { const f = o.fly; if (!f) continue; f.t += dt; const g = hill(f.x, f.z) + .05; f.vy -= 11 * dt; f.x += f.vx * dt; f.z += f.vz * dt; f.y += f.vy * dt; f.p += f.wp * dt; f.q += f.wq * dt; f.r += f.wr * dt; if (f.y < g) { f.y = g; f.vy = Math.abs(f.vy) > 1.5 ? -f.vy * .3 : 0; f.vx *= .72; f.vz *= .72; f.wp *= .6; f.wq *= .5; f.wr *= .6; const t = Math.round(f.q / (PI / 2)) * PI / 2 || PI / 2 * .95; f.q = damp(f.q, t, 6, dt); }
    const m = o._m, cy = C(f.r), sy = S(f.r), cx = C(f.p), sx = S(f.p), cz = C(f.q), sz = S(f.q), k = o.s || 1; m[0] = (cy * cz + sy * sx * sz) * k; m[1] = cx * sz * k; m[2] = (-sy * cz + cy * sx * sz) * k; m[4] = (-cy * sz + sy * sx * cz) * k; m[5] = cx * cz * k; m[6] = (sy * sz + cy * sx * cz) * k; m[8] = sy * cx * k; m[9] = -sx * k; m[10] = cy * cx * k; m[12] = f.x; m[13] = f.y + .02; m[14] = f.z; if (f.t > 6 && hyp(f.vx, f.vz) < .2) o.fly = null; }
  G.loose = G.loose.filter(o => o.fly);
}
// Pairs of moving vehicles.
export function carPairs(list, wake) {
  for (let i = 0; i < list.length; i++) { const a = list[i]; for (let k = i + 1; k < list.length; k++) { const b = list[k]; if (!a.dyn && !b.dyn) continue; const dx = a.x - b.x, dz = a.z - b.z, r = (a.T.L + b.T.L) * .55; if (dx * dx + dz * dz > r * r || Math.abs(a.y - b.y) > 1.8) continue; const A = carBox(a, {}), B = carBox(b, {}), h = boxBox(A, B); if (!h) continue; const nx = h.nx, nz = h.nz, px = h.x, pz = h.z, d = h.d; const rel = Math.abs((a.vx - b.vx) * nx + (a.vz - b.vz) * nz); if (!a.dyn) wake(a, rel, b); if (!b.dyn) wake(b, rel, a); const ma = a.T.mass, mb = b.T.mass, fa = a.fixed ? 0 : b.fixed ? 1 : mb / (ma + mb); a.x += nx * d * fa; a.z += nz * d * fa; b.x -= nx * d * (1 - fa); b.z -= nz * d * (1 - fa); const j = impulse2(a, b, nx, nz, px, pz, .18); if (j > 0) { const ka = j / ma, kb = j / mb; if (ka > 2.4) a.spun = .5; if (kb > 2.4) b.spun = .7; if (ka > .8) hurtCar(a, ka); if (kb > .8) hurtCar(b, kb); if (Math.max(ka, kb) > .8) G.fire('crash', a, Math.max(ka, kb), b, px, pz); } } }
}
// A person as a circle against walls, poles and vehicles.
export function pushOut(p, r, cars = true) { let n = 0; W.solids.query(p.x, p.z, r + .1, o => { if (o.y1 < p.y + .35 || o.y0 > p.y + 1.7) return; if (o.box) { const h = boxCircle(o, p.x, p.z, r); if (h) { p.x += h.nx * h.d; p.z += h.nz * h.d; n++; } } else { const dx = p.x - o.x, dz = p.z - o.z, d = hyp(dx, dz) || .01; if (d < o.r + r) { p.x = o.x + dx / d * (o.r + r); p.z = o.z + dz / d * (o.r + r); n++; } } }); if (cars) for (const v of G.cars) { if (p.thin && v.T.two) continue; /* squeezing in between parked bikes */ if (Math.abs(v.x - p.x) > 7 || Math.abs(v.z - p.z) > 7 || Math.abs(v.y - p.y) > 1.6) continue; const h = boxCircle(carBox(v), p.x, p.z, v === p.by ? Math.min(r, p.byR) : r); if (h) { p.x += h.nx * h.d; p.z += h.nz * h.d; n++; } } W.small.query(p.x, p.z, r + .1, o => { if (!o.live) return; const dx = p.x - o.x, dz = p.z - o.z, d = hyp(dx, dz) || .01, R = o.rad * .85 + r; if (d < R) { p.x = o.x + dx / d * R; p.z = o.z + dz / d * R; n++; } }); return n; }
// Is there a wall between two points? Used by the camera and by the police.
export function blocked(ax, ay, az, bx, by, bz, r = .25) { const L = hyp(bx - ax, by - ay, bz - az), n = Math.max(2, Math.ceil(L / .8)); for (let i = 1; i <= n; i++) { const t = i / n, x = lerp(ax, bx, t), y = lerp(ay, by, t), z = lerp(az, bz, t); const h = W.solids.query(x, z, r, o => { if (y < o.y0 || y > o.y1 + r) return; if (o.box) { const dx = x - o.x, dz = z - o.z; return Math.abs(dx * o.c - dz * o.s) < o.hx + r && Math.abs(dx * o.s + dz * o.c) < o.hz + r; } return o.r > .6 && hyp(x - o.x, z - o.z) < o.r + r; }); if (h) return (i - 1) / n; } return 1; }
