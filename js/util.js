// Shared maths, random numbers and a small geometry builder.
const THREE = window.THREE;
export const PI = Math.PI, TAU = PI * 2;
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return d; };
export const dampAng = (a, b, k, dt) => a + angDiff(a, b) * (1 - Math.exp(-k * dt));
export const hyp = Math.hypot;
// Marks the first n numbers of a buffer that is refilled every frame, so that only those go to the graphics chip.
export const refill = (a, n) => { a.needsUpdate = true; a.clearUpdateRanges(); a.addUpdateRange(0, n); };
export const dist2 = (ax, az, bx, bz) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);

export function RNG(seed) {
  let s = seed >>> 0;
  const r = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.f = (a, b) => a + r() * (b - a);
  r.i = (a, b) => Math.floor(a + r() * (b - a + 1));
  r.pick = a => a[Math.floor(r() * a.length)];
  r.chance = p => r() < p;
  return r;
}
export const hash2 = (x, y) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// Tileable value noise on a period of p cells.
export function vnoise(x, y, p) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), m = a => ((a % p) + p) % p;
  const a = hash2(m(xi), m(yi)), b = hash2(m(xi + 1), m(yi)), c = hash2(m(xi), m(yi + 1)), d = hash2(m(xi + 1), m(yi + 1));
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

export const hex = h => [(h >> 16 & 255), (h >> 8 & 255), (h & 255)];
export const shade = (c, k) => [clamp(c[0] * k, 0, 255), clamp(c[1] * k, 0, 255), clamp(c[2] * k, 0, 255)];
export const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

class Grow {
  constructor(T, n) { this.T = T; this.a = new T(n); this.n = 0; }
  need(k) { if (this.n + k > this.a.length) { const b = new this.T(Math.max(this.a.length * 2, this.n + k)); b.set(this.a); this.a = b; } }
  trim() { return this.a.slice(0, this.n); }
}

// Geometry builder. Every vertex carries position, normal, uv, colour (rgb + code) and two spare floats.
export class Geo {
  constructor(n = 2048) {
    this.p = new Grow(Float32Array, n * 3); this.nr = new Grow(Int8Array, n * 4); this.uv = new Grow(Float32Array, n * 2);
    this.c = new Grow(Uint8Array, n * 4); this.e = new Grow(Float32Array, n * 2); this.ix = new Grow(Uint32Array, n * 2);
    this.nv = 0; this.col = [255, 255, 255]; this.code = 0; this.e0 = 0; this.e1 = 0; this.M = null;
  }
  // Local frame: origin x,y,z and yaw. Null means world coordinates.
  at(x, y, z, r = 0) { this.M = { x, y, z, c: Math.cos(r), s: Math.sin(r) }; return this; }
  paint(c, code = 0) { this.col = c; this.code = code; return this; }
  ext(a, b) { this.e0 = a; this.e1 = b; return this; }
  v(x, y, z, nx, ny, nz, u, v) {
    const M = this.M;
    if (M) { const X = x * M.c + z * M.s, Z = -x * M.s + z * M.c, NX = nx * M.c + nz * M.s, NZ = -nx * M.s + nz * M.c; x = X + M.x; y += M.y; z = Z + M.z; nx = NX; nz = NZ; }
    const p = this.p, n = this.nr, t = this.uv, c = this.c, e = this.e;
    p.need(3); n.need(4); t.need(2); c.need(4); e.need(2);
    p.a[p.n++] = x; p.a[p.n++] = y; p.a[p.n++] = z;
    n.a[n.n++] = nx * 127; n.a[n.n++] = ny * 127; n.a[n.n++] = nz * 127; n.a[n.n++] = 0;
    t.a[t.n++] = u; t.a[t.n++] = v;
    c.a[c.n++] = this.col[0]; c.a[c.n++] = this.col[1]; c.a[c.n++] = this.col[2]; c.a[c.n++] = this.code;
    e.a[e.n++] = this.e0; e.a[e.n++] = this.e1;
    return this.nv++;
  }
  tri(a, b, c) { const i = this.ix; i.need(3); i.a[i.n++] = a; i.a[i.n++] = b; i.a[i.n++] = c; }
  // Quad a-b-c-d counter-clockwise seen from outside; normal is worked out.
  quad(a, b, c, d, uv) {
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = hyp(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const q = uv || [0, 0, 1, 0, 1, 1, 0, 1];
    const i = this.v(a[0], a[1], a[2], nx, ny, nz, q[0], q[1]); this.v(b[0], b[1], b[2], nx, ny, nz, q[2], q[3]);
    this.v(c[0], c[1], c[2], nx, ny, nz, q[4], q[5]); this.v(d[0], d[1], d[2], nx, ny, nz, q[6], q[7]);
    this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3);
  }
  // Axis-aligned box in the local frame. faces: string of px nx py ny pz nz to keep.
  box(x0, y0, z0, x1, y1, z1, faces = 'xXyYzZ') {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    if (faces.includes('Z')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, w, 0, w, h, 0, h]);
    if (faces.includes('z')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, w, 0, w, h, 0, h]);
    if (faces.includes('X')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [0, 0, d, 0, d, h, 0, h]);
    if (faces.includes('x')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [0, 0, d, 0, d, h, 0, h]);
    if (faces.includes('Y')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 0, w, 0, w, d, 0, d]);
    if (faces.includes('y')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, 0, w, 0, w, d, 0, d]);
  }
  // Tube along the y axis between two radii; cap flags bottom, top.
  cyl(x, y0, z, r0, y1, r1, n = 8, capT = true, capB = false) {
    const b = this.nv, sl = (r0 - r1) / Math.max(1e-4, y1 - y0), k = 1 / hyp(1, sl);
    for (let i = 0; i <= n; i++) { const a = i / n * TAU, c = Math.sin(a), s = Math.cos(a); this.v(x + c * r0, y0, z + s * r0, c * k, sl * k, s * k, i / n, 0); this.v(x + c * r1, y1, z + s * r1, c * k, sl * k, s * k, i / n, 1); }
    for (let i = 0; i < n; i++) { const q = b + i * 2; this.tri(q, q + 2, q + 3); this.tri(q, q + 3, q + 1); }
    if (capT && r1 > 0) { const m = this.v(x, y1, z, 0, 1, 0, .5, .5); for (let i = 0; i <= n; i++) { const a = i / n * TAU; this.v(x + Math.sin(a) * r1, y1, z + Math.cos(a) * r1, 0, 1, 0, 0, 0); if (i) this.tri(m, m + i, m + i + 1); } }
    if (capB && r0 > 0) { const m = this.v(x, y0, z, 0, -1, 0, .5, .5); for (let i = 0; i <= n; i++) { const a = i / n * TAU; this.v(x + Math.sin(a) * r0, y0, z + Math.cos(a) * r0, 0, -1, 0, 0, 0); if (i) this.tri(m, m + i + 1, m + i); } }
  }
  // Tube between two arbitrary points.
  rod(a, b, r0, r1 = r0, n = 6) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = hyp(...d) || 1; d[0] /= l; d[1] /= l; d[2] /= l;
    const u = Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0]; let s = [u[1] * d[2] - u[2] * d[1], u[2] * d[0] - u[0] * d[2], u[0] * d[1] - u[1] * d[0]]; const sl = hyp(...s); s = s.map(q => q / sl);
    const t = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]], q0 = this.nv;
    for (let i = 0; i <= n; i++) { const g = i / n * TAU, c = Math.cos(g), k = Math.sin(g), nx = s[0] * c + t[0] * k, ny = s[1] * c + t[1] * k, nz = s[2] * c + t[2] * k; this.v(a[0] + nx * r0, a[1] + ny * r0, a[2] + nz * r0, nx, ny, nz, i / n, 0); this.v(b[0] + nx * r1, b[1] + ny * r1, b[2] + nz * r1, nx, ny, nz, i / n, l); }
    for (let i = 0; i < n; i++) { const q = q0 + i * 2; this.tri(q, q + 2, q + 3); this.tri(q, q + 3, q + 1); }
  }
  // Ellipsoid, optionally only the upper half.
  ball(x, y, z, rx, ry, rz, nu = 10, nv = 6, half = false) {
    const b = this.nv;
    for (let j = 0; j <= nv; j++) { const t = half ? j / nv * PI / 2 : j / nv * PI, sy = Math.cos(t), sr = Math.sin(t);
      for (let i = 0; i <= nu; i++) { const a = i / nu * TAU, cx = Math.sin(a) * sr, cz = Math.cos(a) * sr; let nx = cx / rx, ny = sy / ry, nz = cz / rz; const l = hyp(nx, ny, nz); this.v(x + cx * rx, y + sy * ry, z + cz * rz, nx / l, ny / l, nz / l, i / nu, 1 - j / nv); } }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = b + j * (nu + 1) + i, r = q + nu + 1; this.tri(q, r, r + 1); this.tri(q, r + 1, q + 1); }
  }
  get empty() { return this.ix.n === 0; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p.trim(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nr.trim(), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.trim(), 2));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.c.trim(), 4, false));
    g.setAttribute('aExt', new THREE.BufferAttribute(this.e.trim(), 2));
    g.setIndex(new THREE.BufferAttribute(this.nv > 65535 ? this.ix.trim() : Uint16Array.from(this.ix.trim()), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

// Spatial hash of things with a radius, for collision and lookups.
export class Grid {
  constructor(cell = 16) { this.c = cell; this.m = new Map(); this.stamp = 0; }
  key(i, j) { return (i + 4096) * 8192 + (j + 4096); }
  add(o, x, z, r) { const c = this.c; for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++) for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) { const k = this.key(i, j); let l = this.m.get(k); if (!l) this.m.set(k, l = []); l.push(o); } }
  query(x, z, r, fn) { const c = this.c, st = ++this.stamp; for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++) for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) { const l = this.m.get(this.key(i, j)); if (l) for (const o of l) if (o._st !== st) { o._st = st; if (fn(o) === true) return o; } } return null; }
}

export const fmtRs = n => '₹' + Math.round(n).toLocaleString('en-IN');
