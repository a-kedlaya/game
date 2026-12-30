// The player on foot and at the wheel, plus the chase camera.
import { clamp, lerp, hyp, damp, dampAng, angDiff, sstep, PI, TAU } from './util.js';
import { W, ground, hill, warp, unwarp, KERB } from './world.js';
import { G, makeCar, stepBody, pushOut, blocked, carBox, boxCircle, hurtCar } from './sim.js';
import { crewFor } from './traffic.js';
import { makePed, scare, panic } from './folk.js';
import { HERO } from './people.js';
import { sky } from './sky.js';
const THREE = window.THREE, S = Math.sin, C = Math.cos;

export const I = { mx: 0, my: 0, steer: 0, gas: 0, brake: 0, hb: 0, sprint: 0, horn: 0, back: 0, lookX: 0, lookY: 0, tap: {}, analog: false };
export const press = k => { I.tap[k] = 1; };
const took = k => { const v = I.tap[k]; I.tap[k] = 0; return v; };
export const cam = { yaw: 0, pitch: .16, x: 0, y: 3, z: 0, mode: 0, off: 0, offT: 0, dist: 5, shake: 0, fov: 60, tx: 0, ty: 0, tz: 0, rot: 0, cine: null };

export function spawnMe(x, z, yaw) { const m = G.me; if (m.car) { m.car.mode = 'parked'; m.car.dyn = false; m.car = null; } Object.assign(m, { x, z, yaw, vx: 0, vz: 0, vy: 0, sp: 0, fall: 0, punch: 0, enter: null, look4: HERO, size: 1, act: null, seat: null, off: null, pitch: 0, rollV: 0 }); m.y = ground(x, z, 0).y; cam.yaw = yaw; cam.off = 0; snapCam(); }
export function snapCam() { cam.snap = 1; }

// The closest vehicle that can be entered.
export function nearCar(max = 2.6) { const m = G.me; let best = null, bd = max; for (const v of G.cars) { if (Math.abs(v.x - m.x) > 9 || Math.abs(v.z - m.z) > 9 || Math.abs(v.y - m.y) > 1.7 || v.lock || v.dead || hyp(v.vx, v.vz) > 7) continue; const B = carBox(v), dx = m.x - v.x, dz = m.z - v.z, u = Math.abs(dx * B.c - dz * B.s) - B.hx, w = Math.abs(dx * B.s + dz * B.c) - B.hz, d = hyp(Math.max(0, u), Math.max(0, w)) - (v.want ? 1.2 : 0); if (d < bd) { bd = d; best = v; } } return best; }
const door = (v, side) => { const e = v.T.exit, c = C(v.yaw), s = S(v.yaw), z = v.T.seat[2]; return [v.x + c * e * side + s * z, v.z - s * e * side + c * z]; };
export function board(v) {
  const m = G.me; if (m.enter || m.car) return; const a = door(v, -1), b = door(v, 1), side = hyp(a[0] - m.x, a[1] - m.z) <= hyp(b[0] - m.x, b[1] - m.z) + (v.T.two ? 0 : .5) ? -1 : 1; m.enter = { v, t: 0, side, x: m.x, z: m.z, y: m.y }; m.sp = 0;
  if (v.driver) { const D = v.driver; G.fire('jack', v); if (v.mode === 'ai' || v.mode === 'free') { const p = door(v, -side || 1); if (!D.hidden || true) { const q = makePed(D.kind === 'helmet' ? 'helmet' : D.kind, p[0], p[1], v.yaw + PI / 2, { look4: D.look4, auto: 1, state: 'flee' }); q.fall = .001; q.down = 1.7; q.vx = -C(v.yaw) * side * -2; q.vz = S(v.yaw) * side * -2; q.vy = 1.5; G.peds.push(q); } for (const r of v.riders || []) { const p2 = door(v, side), q = makePed(r.kind, p2[0], p2[1], v.yaw, { look4: r.look4, auto: 1 }); scare(q, v.x, v.z); G.peds.push(q); } } v.driver = null; v.riders = null; panic(v.x, v.z, 14); }
  v.vx *= .2; v.vz *= .2; v.dyn = true; if (v.mode !== 'player') v.mode = 'free'; v.br = 1; v.fixed = false; v.rollV *= .5; G.fire('door', v);
}
export function unboard(force) {
  const m = G.me, v = m.car; if (!v) return; const sp = hyp(v.vx, v.vz); let out = null; for (const side of [-1, 1]) { const p = door(v, side); if (!W.solids.query(p[0], p[1], .3, o => { if (o.y1 < v.y + .4 || o.y0 > v.y + 1.6) return; return o.box ? !!boxCircle(o, p[0], p[1], .3) : hyp(p[0] - o.x, p[1] - o.z) < o.r + .3; })) { out = p; break; } } if (!out) out = [v.x - S(v.yaw) * (v.T.L / 2 + .6), v.z - C(v.yaw) * (v.T.L / 2 + .6)];
  m.car = null; m.seat = null; m.off = null; m.x = out[0]; m.z = out[1]; m.y = ground(m.x, m.z, v.y + .6).y; m.yaw = v.yaw; m.vx = v.vx * .8; m.vz = v.vz * .8; m.vy = 0; m.sp = 0; m.pitch = m.rollV = 0; v.mode = 'free'; v.idleT = 0; v.th = 0; v.st = 0; v.br = .6; v.keep = v.mission ? 1 : 0; v.lightOn = 0; if (sp > 6 || force === 'throw') { m.fall = .001; m.down = 1.8; m.vy = 2.4; m.fdir = -1; if (sp > 9) hurt((sp - 7) * 2.2, 'fall'); } G.fire('door', v); G.fire('exit', v);
}
export function hurt(n, why) { if (G.safe) return; G.hp = clamp(G.hp - n, 0, 100); G.hurtT = Math.min(1, (G.hurtT || 0) + n / 26); G.fire('hurt', n, why); if (G.hp <= 0 && G.mode === 'play') G.fire('down', why); }

export function stepMe(dt) {
  const m = G.me; m.t = (m.t || 0) + dt; if (m.punch > 0) m.punch = Math.max(0, m.punch - dt);
  if (took('enter')) { if (m.car) { if (!m.car.lockIn) unboard(); else G.fire('locked'); } else if (!m.enter && m.fall <= 0) { const v = nearCar(); if (v) board(v); } }
  if (m.enter) { const e = m.enter, v = e.v; e.t += dt; const p = door(v, e.side), k = sstep(0, .26, e.t); m.x = lerp(e.x, p[0], k); m.z = lerp(e.z, p[1], k); m.y = damp(m.y, v.y, 10, dt); m.yaw = dampAng(m.yaw, v.yaw - e.side * PI / 2, 14, dt); m.sp = 2.4 * (1 - k); m.ph += dt * 8; if (e.t > .46) { m.enter = null; m.car = v; v.mode = 'player'; v.keep = 1; v.dyn = true; v.fixed = false; v.br = 0; v.driver = null; v.want = 0; m.vx = m.vz = 0; m.seat = v.T.pose; cam.off = angDiff(v.yaw, cam.yaw); cam.offT = .2; cam.swing = 1; G.fire('ride', v); } return; }
  if (m.car) { wheel(m.car, dt); return; }
  if (m.fall > 0) { m.fall += dt; const g = ground(m.x, m.z, m.y + .5); m.vy -= 14 * dt; m.y += m.vy * dt; if (m.y < g.y) { m.y = g.y; m.vy = 0; m.vx *= Math.exp(-3 * dt); m.vz *= Math.exp(-3 * dt); } m.x += m.vx * dt; m.z += m.vz * dt; pushOut(m, .3, false); if (m.fall > m.down && G.mode === 'play') m.fall = 0; return; }
  // walking
  let mx = I.mx, my = I.my; const l = hyp(mx, my); if (l > 1) { mx /= l; my /= l; } const mag = Math.min(1, l), g = ground(m.x, m.z, m.y + .5), grounded = m.y <= g.y + .06; const top = g.kind === 'water' ? 1.1 : I.sprint ? 6.3 : mag < .5 ? 1.7 : I.analog ? 3.9 : 3.6; let want = 0;
  if (mag > .12) { const a = cam.yaw + Math.atan2(-mx, my); m.yaw = dampAng(m.yaw, a, grounded ? 11 : 3, dt); want = top * (mag < .5 ? mag * 2 : 1); } m.sp = damp(m.sp, want, grounded ? 8 : 1.5, dt); m.vx = S(m.yaw) * m.sp; m.vz = C(m.yaw) * m.sp; const ox = m.x, oz = m.z; m.x += m.vx * dt; m.z += m.vz * dt; pushOut(m, .29);
  const g2 = ground(m.x, m.z, m.y + .5); if (g2.y < hill(m.x, m.z) - 1.25) { m.x = ox; m.z = oz; } const real = hyp(m.x - ox, m.z - oz) / Math.max(dt, .001); if (real < m.sp * .5) m.sp = Math.max(real, m.sp * .6);
  if (took('jump') && grounded) { m.vy = 4.7; m.y += .07; G.fire('jump'); } if (!grounded || m.vy > 0) { m.vy -= 13 * dt; m.y += m.vy * dt; if (m.y <= g2.y) { if (m.vy < -8.5) { hurt((-m.vy - 8) * 7, 'fall'); m.fall = .001; m.down = 1.2; } m.y = g2.y; m.vy = 0; } } else m.y = m.y > g2.y + .5 ? m.y - .01 : damp(m.y, g2.y, 18, dt); m.air = damp(m.air, grounded ? 0 : 1, 12, dt); const run = m.sp > 3.2; m.ph += m.sp * (run ? 1.95 : 3.5) * dt; const st = Math.floor(m.ph / PI); if (st !== m.step && m.sp > .5) { m.step = st; G.fire('step', g2.kind, run); }
  if (took('punch') && m.punch <= 0) { m.punch = .36; m.pside = !m.pside; G.fire('swing'); let best = null, bd = 1.75; for (const p of G.peds) { if (p.fall > 0) continue; const dx = p.x - m.x, dz = p.z - m.z, d = hyp(dx, dz); if (d < bd && (dx * S(m.yaw) + dz * C(m.yaw)) / (d || 1) > (d < 1 ? -.2 : .35)) { bd = d; best = p; } } if (best) { m.yaw = Math.atan2(best.x - m.x, best.z - m.z); setTimeout(() => { if (best.fall > 0 || G.mode !== 'play') return; best.hp -= 1; best.brave = best.foe || best.brave; const heavy = best.hp <= 0 || G.R() < .34; if (heavy || !best.foe) { best.fall = .001; best.down = best.hp <= 0 ? 4 : 1.8; best.vx = S(m.yaw) * 2.6; best.vz = C(m.yaw) * 2.6; best.vy = 1.6; best.fdir = -1; } else { best.stun = .45; best.x += S(m.yaw) * .25; best.z += C(m.yaw) * .25; } G.fire('punched', best); }, 130); } }
}
function wheel(v, dt) {
  const m = G.me, T = v.T; const sp = v.sp; I.stm = damp(I.stm || 0, I.steer, I.analog ? 16 : Math.abs(I.steer) > .1 ? 5.5 : 9, dt); v.st = I.stm; const gas = I.gas, brk = I.brake; if (brk > 0) { v.th = sp > 1 ? 0 : -brk; v.br = sp > 1 ? brk : 0; } else { v.th = gas; v.br = 0; } if (gas > 0 && sp < -1) { v.br = 1; v.th = 0; } v.hb = I.hb; v.braking = v.br > 0 || v.hb ? 1 : 0; v.lightOn = G.lamps; v.blink = 0; v.hornOn = I.horn && !v.dead;
  m.x = v.x; m.z = v.z; m.y = v.y; m.yaw = v.yaw; m.vx = v.vx; m.vz = v.vz; m.sp = 0; if (v.kindUnder === 'water') { v.sink = (v.sink || 0) + dt; if (v.sink > 1.1) { v.dead = 1; G.fire('sunk', v); v.sink = -99; } } if (v.dead && v.T.two && Math.abs(sp) < 1.5) unboard();
}
export function crashMe(v, k) { if (!v || v !== G.me.car) return; cam.shake = Math.min(1, cam.shake + k * .07); if (v.T.two && k > 6.5) { hurt((k - 4) * 2.3, 'crash'); unboard('throw'); } else if (k > 7) hurt((k - 6) * (v.T.pose === 'auto' ? 1.9 : 1.15), 'crash'); }

// ---- camera ----------------------------------------------------------------------------------------------------
const look = new THREE.Vector3(), D = new THREE.Vector3();
export function stepCam(c3, dt, aspect) {
  const m = G.me, v = m.car, port = aspect < 1; if (cam.cine) { cam.cine(c3, dt); fin(c3, aspect); return; }
  const sx = I.lookX, sy = I.lookY; I.lookX = I.lookY = 0; if (took('cam')) { cam.mode = (cam.mode + 1) % 3; G.fire('camMode', cam.mode); }
  let px, py, pz, dist, h, tyaw; cam.pitch = clamp(cam.pitch + sy, -.35, 1.15);
  if (v) {
    const T = v.T, sp = Math.abs(v.sp); if (Math.abs(sx) > .0004 || Math.abs(sy) > .0004) { cam.offT = 1.6; cam.swing = 0; } cam.off += sx; cam.offT -= dt; if (Math.abs(cam.off) < .03) cam.swing = 0; if (cam.offT < 0) { const k = 1 - Math.exp(-((cam.swing ? 3.6 : 1.1) + sp * .16) * dt); /* swing in quickly behind a vehicle just boarded */ cam.off = angDiff(0, cam.off) * (1 - k); cam.pitch = lerp(cam.pitch, .13, k * .8); }
    const trav = sp > 3 && v.sp > 0 ? Math.atan2(v.vx, v.vz) : v.yaw; cam.rot = cam.snap ? v.yaw : dampAng(cam.rot, v.yaw + clamp(angDiff(v.yaw, trav), -.5, .5) * .45, T.two ? 6 : 5, dt); tyaw = cam.rot + cam.off + (I.back ? PI : 0); cam.yaw = tyaw;
    if (cam.mode === 2) { const eye = T.pose === 'auto' ? [0, 1.355, port ? .28 : .10] : T.two ? [0, 1.52, .1] : v.type === 'bus' ? [-.7, 2.25, 5.35] : v.type === 'tanker' ? [-.5, 2.15, 2.85] : v.type === 'goods' ? [-.3, 1.62, 1.7] : [-.05, T.H * .84, .74], cy = C(v.yaw), sy2 = S(v.yaw); const x = v.x + cy * eye[0] + sy2 * eye[2], z = v.z - sy2 * eye[0] + cy * eye[2], y = v.y + eye[1] + v.lift; const a = v.yaw + cam.off + (I.back ? PI : 0), p = -v.pitch * .7 - (cam.pitch - .13) * .8; c3.position.set(x, y, z); look.set(x + S(a) * C(p), y + S(p) - .05, z + C(a) * C(p)); c3.up.set(S(v.rollV * .5) * -C(a), 1, S(v.rollV * .5) * S(a)).normalize(); c3.lookAt(look); c3.up.set(0, 1, 0); cam.x = x; cam.y = y; cam.z = z; fin(c3, aspect, 8 + sp * .25); cam.snap = 0; return; }
    dist = T.cam[0] * (cam.mode === 1 ? 1.45 : 1) * (port ? 1.16 : 1) + sp * .022; h = T.cam[1] * (cam.mode === 1 ? 1.25 : 1); px = v.x; py = v.y + T.H * .72; pz = v.z;
  } else { cam.yaw += sx; dist = (cam.mode === 1 ? 5.4 : 3.5) * (port ? 1.12 : 1); h = .55; px = m.x; py = m.y + (m.fall > 0 ? .7 : 1.45); pz = m.z; tyaw = cam.yaw; if (cam.idle === undefined) cam.idle = 0; if (Math.abs(sx) + Math.abs(sy) > .001) cam.idle = 0; else cam.idle += dt; if (cam.idle > 1.4 && m.sp > 1.5 && I.analog) cam.yaw = dampAng(cam.yaw, m.yaw, .8 * Math.max(0, C(angDiff(cam.yaw, m.yaw) * .5)), dt); const ox = -C(cam.yaw) * .34, oz = S(cam.yaw) * .34; px += ox; pz += oz; }
  const pit = cam.pitch, ex = px - S(tyaw) * C(pit) * dist, ez = pz - C(tyaw) * C(pit) * dist, ey = py + S(pit) * dist + h * .55; const k = cam.snap ? 1 : 1 - Math.exp(-(v ? 14 : 18) * dt); cam.tx = lerp(cam.tx, px, cam.snap ? 1 : 1 - Math.exp(-26 * dt)); cam.ty = lerp(cam.ty, py, k); cam.tz = lerp(cam.tz, pz, cam.snap ? 1 : 1 - Math.exp(-26 * dt));
  let q = blocked(cam.tx, cam.ty + .25, cam.tz, ex, ey, ez, .22); q = Math.max(.16, q); cam.clip = cam.snap ? q : q < (cam.clip ?? 1) ? q : damp(cam.clip ?? 1, q, 3, dt); const X = lerp(cam.tx, ex, cam.clip), Z = lerp(cam.tz, ez, cam.clip); let Y = lerp(cam.ty + .25, ey, cam.clip) + (1 - cam.clip) * (v ? 1.5 + v.T.H * .35 : .35); const gy = ground(X, Z, Y).y + .32; if (Y < gy) Y = gy; cam.x = X; cam.y = Y; cam.z = Z; cam.snap = 0;
  cam.shake = Math.max(0, cam.shake - dt * 2.4); const sh = cam.shake * cam.shake * .32, t = G.t * 37; c3.position.set(X + S(t) * sh, Y + S(t * 1.3 + 1) * sh, Z + S(t * .9 + 2) * sh); look.set(cam.tx, cam.ty + (v ? .15 : .12), cam.tz); c3.up.set(0, 1, 0); c3.lookAt(look); fin(c3, aspect, v ? Math.min(13, Math.abs(v.sp) * .36) : m.sp > 5 ? 4 : 0);
}
// Vehicles that come between the camera and the player fade out, so a bus pulling up behind never fills the screen.
export function clearView(e, dt) {
  const m = G.me, v = m.car, tx = v ? v.x : m.x, tz = v ? v.z : m.z, ty = v ? v.y + v.T.H * .75 : m.y + .55, off = cam.cine || (v && cam.mode === 2);
  for (const o of G.cars) {
    const dx = o.x - e.x, dz = o.z - e.z; let hit = false;
    if (!off && o !== v && !o.T.two && dx * dx + dz * dz < 260) { // the line of sight, clipped against the vehicle's box
      const c = C(o.yaw), s = S(o.yaw), hw = o.T.W * .5 + .35, hl = o.T.L * .5 + .35, top = o.T.H + (o.T.H > 2.2 ? .25 : 0); let a = 0, b = v ? .9 : .86;
      for (const [p, q, lo, hi] of [[dz * s - dx * c, (tx - o.x) * c - (tz - o.z) * s, -hw, hw], [-dx * s - dz * c, (tx - o.x) * s + (tz - o.z) * c, -hl, hl], [e.y - o.y, ty - o.y, -.3, top]]) { const d = q - p; if (Math.abs(d) < 1e-6) { if (p < lo || p > hi) b = -1; } else { const u = (lo - p) / d, w = (hi - p) / d; a = Math.max(a, Math.min(u, w)); b = Math.min(b, Math.max(u, w)); } }
      hit = a <= b;
    }
    o.fade = clamp((o.fade || 0) + (hit ? 5 : -4) * dt);
  }
}
function fin(c3, aspect, add = 0) { cam.fov = lerp(cam.fov, 58 + add, .08); const base = cam.fov, hf = 2 * Math.atan(Math.tan(base * PI / 360) * aspect), minH = 45 * PI / 180; c3.fov = hf < minH ? Math.min(84, 2 * Math.atan(Math.tan(minH / 2) / aspect) * 180 / PI) + add * .4 : base; c3.aspect = aspect; c3.updateProjectionMatrix(); c3.updateMatrixWorld(); c3.matrixWorldInverse.copy(c3.matrixWorld).invert(); c3.getWorldDirection(D); const l = hyp(D.x, D.z) || 1; G.cam = { x: c3.position.x, y: c3.position.y, z: c3.position.z, fx: D.x / l, fz: D.z / l, cos: Math.cos(Math.atan(Math.tan(c3.fov * PI / 360) * aspect) + .08) }; }
