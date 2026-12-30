// Sun, sky, weather. The sky is a small table worked out from Rayleigh and haze scattering whenever the sun moves.
import { clamp, lerp, sstep, PI, hyp } from './util.js';
import { U } from './materials.js';
const THREE = window.THREE;

const NX = 40, NY = 40, LUT = new Uint16Array(NX * NY * 4), h16 = THREE.DataUtils.toHalfFloat;
const Re = 6371e3, Ra = 6431e3, HR = 8e3, HM = 1.3e3, bR = [5.8e-6, 13.5e-6, 33.1e-6], bO = [.65e-6 * 2, 1.881e-6 * 2, .085e-6 * 2];
const ray = (h, mu, R) => { const r = Re + h, b = r * mu, c = r * r - R * R, d = b * b - c; return d < 0 ? -1 : -b + Math.sqrt(d); };
const od = (h, mu) => { // optical depth to space for rayleigh and haze
  const g = Re + h, b = g * mu; if (mu < 0 && g * g - b * b < Re * Re) return null; const L = ray(h, mu, Ra), n = 6, s = L / n; let a = 0, m = 0; for (let i = 0; i < n; i++) { const t = (i + .5) * s, y = Math.sqrt(g * g + t * t + 2 * g * t * mu) - Re; a += Math.exp(-y / HR) * s; m += Math.exp(-y / HM) * s; } return [a, m]; };
const out = [0, 0, 0];
// Radiance from direction (elevation sine y, cosine to sun nu) for a sun at elevation sine sy.
function scatter(y, nu, sy, haze) {
  const bM = 5e-6 * haze, L = ray(2, Math.max(y, .012), Ra), n = 10, g = .76; let ra = 0, rm = 0; const R = [0, 0, 0], M = [0, 0, 0], g0 = Re + 2; let pt = 0;
  for (let i = 0; i < n; i++) { const t1 = L * Math.pow((i + 1) / n, 1.8), t = (pt + t1) / 2, s = t1 - pt; pt = t1; const yy = Math.max(y, .012), h = Math.sqrt(g0 * g0 + t * t + 2 * g0 * t * yy) - Re, dr = Math.exp(-h / HR) * s, dm = Math.exp(-h / HM) * s; ra += dr * .5; rm += dm * .5;
    const mu = clamp((sy * g0 + t * nu) / (Re + h), -1, 1), o = od(h, mu);
    for (let c = 0; c < 3; c++) { const T = o ? Math.exp(-(bR[c] * (ra + o[0]) + bM * 1.1 * (rm + o[1]) + bO[c] * (ra + o[0]) * .55)) : 0; R[c] += T * dr; M[c] += T * dm; } ra += dr * .5; rm += dm * .5; }
  const pR = 3 / (16 * PI) * (1 + nu * nu), pM = 3 / (8 * PI) * ((1 - g * g) * (1 + nu * nu)) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * nu, 1.5));
  const day = sstep(-.12, .25, sy);
  for (let c = 0; c < 3; c++) { const ms = (R[c] * bR[c] + M[c] * bM * .9) * .075 * (1.1 + day); out[c] = 21 * (R[c] * bR[c] * pR + M[c] * bM * Math.min(pM, 1.6) + ms); }
  return out;
}

export const sky = { t: 17.3, haze: 3.1, cloud: .35, rain: 0, rainT: 0, wet: 0, sunY: 1, night: 0, expo: 1, sun: new THREE.Vector3(0, 1, 0), light: new THREE.Vector3(0, 1, 0), day: 1, next: 90, storm: 0 };
let tex, row = 0, pend = null;
export function initSky() { tex = new THREE.DataTexture(LUT, NX, NY, THREE.RGBAFormat, THREE.HalfFloatType); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.needsUpdate = true; U.uSky.value = tex; }

const NIGHT = [.0085, .0105, .018], GLOW = [.052, .036, .026];
function px(i, j, sy, hz, grey, dim) {
  const az = i / (NX - 1) * PI, y = Math.pow(j / (NY - 1), 2), sc = Math.sqrt(1 - sy * sy), c = Math.sqrt(1 - y * y), nu = clamp(c * sc * Math.cos(az) + y * sy, -1, 1), q = scatter(y, nu, sy, hz), k = (j * NX + i) * 4, g = Math.exp(-y * 5.5), nt = sstep(.05, -.16, sy), lum = q[0] * .3 + q[1] * .5 + q[2] * .2;
  for (let a = 0; a < 3; a++) { let v = lerp(q[a], lum * [.93, 1, 1.07][a], grey) * dim; v += (NIGHT[a] * (.4 + .6 * (1 - y)) + GLOW[a] * g * (1 + grey)) * nt; LUT[k + a] = h16(Math.min(v, 60)); }
  LUT[k + 3] = h16(1);
}
// Rebuild a few rows per frame; full = all at once.
export function skyTable(full) {
  const grey = sky.rain * .86 + sky.cloud * .16, dim = lerp(1, .36, sky.rain) * lerp(1, .88, sky.cloud), hz = sky.haze * lerp(1, 1.8, sky.rain);
  if (full) { pend = null; row = 0; for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) px(i, j, sky.sunY, hz, grey, dim); tex.needsUpdate = true; return; }
  if (!pend) pend = [sky.sunY, hz, grey, dim]; for (let r = 0; r < 3 && row < NY; r++, row++) for (let i = 0; i < NX; i++) px(i, row, ...pend); if (row >= NY) { row = 0; pend = null; tex.needsUpdate = true; }
}
const avg = (y, sy, n, hz) => { const o = [0, 0, 0], sc = Math.sqrt(1 - sy * sy), c = Math.sqrt(1 - y * y); for (let i = 0; i < n; i++) { const q = scatter(y, clamp(c * sc * Math.cos((i + .5) / n * PI) + y * sy, -1, 1), sy, hz); for (let a = 0; a < 3; a++) o[a] += q[a] / n; } return o; };

export function sunLight() {
  const p = (sky.t - 6.15) / 12.2 * PI, s = sky.sun.set(Math.cos(p), Math.sin(p) * 1.05, .34).normalize(); sky.sunY = s.y;
  const night = sky.night = sstep(.09, -.07, s.y), hz = sky.haze * lerp(1, 1.8, sky.rain), o = od(2, Math.max(s.y, .004)), sunK = 11.5 * sstep(-.03, .06, s.y) * lerp(1, .03, sky.rain) * lerp(1, .8, sky.cloud), sc = [0, 1, 2].map(c => o ? sunK * Math.exp(-((bR[c] + bO[c] * .55) * o[0] + 5e-6 * hz * 1.1 * o[1])) : 0);
  // At night the same light becomes the moon.
  if (s.y > -.045) sky.light.copy(s); else sky.light.set(-.42, .74, -.36).normalize();
  if (sky.light.y < .06) { sky.light.y = .06; sky.light.normalize(); }
  const moon = sstep(-.05, -.16, s.y) * lerp(1, .15, sky.rain); U.uSunCol.value.set(sc[0] + .085 * moon, sc[1] + .115 * moon, sc[2] + .19 * moon);
  U.uSunDir.value.copy(sky.light); U.uSunAz.value.set(s.x, s.z).normalize();
  const dim = lerp(1, .42, sky.rain), grey = sky.rain * .85 + sky.cloud * .18, z = avg(.75, s.y, 3, hz), h = avg(.12, s.y, 4, hz), m = avg(.38, s.y, 3, hz), nt = night, sunG = Math.max(sky.light.y, 0) / PI;
  const mixg = (q, k) => { const l = q[0] * .3 + q[1] * .5 + q[2] * .2, g = lerp(.42, 1, grey); return q.map((v, i) => lerp(v, l * [.95, 1, 1.05][i], g) * dim * k); };
  const up = mixg([0, 1, 2].map(i => z[i] * .4 + m[i] * .45 + h[i] * .15), 1.25), hr = mixg([0, 1, 2].map(i => m[i] * .35 + h[i] * .45), .78), lum = (sc[0] + sc[1] + sc[2]) / 3 * sunG;
  const S = U.uSunCol.value, dn = [0, 1, 2].map(i => (up[i] * .75 + [S.x, S.y, S.z][i] * sunG * .8) * [.22, .195, .165][i]);
  // Light bounced off sunlit walls and road fills the shade.
  U.uAmbU.value.set(up[0] + NIGHT[0] * nt * 1.5, up[1] + NIGHT[1] * nt * 1.5, up[2] + NIGHT[2] * nt * 1.5);
  U.uAmbH.value.set(hr[0] + lum * .115 + GLOW[0] * nt * .42, hr[1] + lum * .10 + GLOW[1] * nt * .42, hr[2] + lum * .085 + GLOW[2] * nt * .5);
  U.uAmbD.value.set(dn[0] + GLOW[0] * nt * .25, dn[1] + GLOW[1] * nt * .25, dn[2] + GLOW[2] * nt * .25);
  const lampOn = Math.max(sstep(.10, .0, s.y), sky.rain * .7 * sstep(.6, .2, s.y)); U.uNight.value = Math.max(night, lampOn * .85); U.uLampI.value = lampOn * lerp(.62, .5, night);
  const T = sky.t, late = T < 5 ? 1 : T > 22 ? sstep(22, 25, T) : 0; U.uLit.value = lerp(.66, .13, late) * sstep(.25, -.02, s.y) + .04; U.uShopLit.value = T > 6.5 && T < 21.6 ? .94 : T < 23 && T > 12 ? lerp(.94, .25, sstep(21.6, 23, T)) : .16;
  // Eye adaptation
  const key = lum * .35 + (up[0] + up[1] + up[2] + hr[0] + hr[1] + hr[2]) / 6 * .52 + .022; sky.expo = clamp(.69 / Math.pow(key, .6), .47, 3); sky.day = 1 - night;
  U.uFogD.value = lerp(.00062, .0027, sky.rain) * lerp(1, 1.25, sstep(.35, .0, s.y)); U.uFogK.value = lerp(.013, .008, sky.rain);
}

// ---- dome ---------------------------------------------------------------------------------------
export function skyDome() {
  const m = new THREE.ShaderMaterial({ name: 'sky', side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: { uSky: U.uSky, uSunAz: U.uSunAz, uNoise: U.uNoise, uTime: U.uTime, uSun: { value: sky.sun }, uSunCol: U.uSunCol, uAmbU: U.uAmbU, uAmbH: U.uAmbH, uCloud: { value: .35 }, uRain: U.uRain, uNight: { value: 0 }, uFlash: { value: 0 } },
    vertexShader: 'varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
    fragmentShader: `varying vec3 vD;uniform sampler2D uSky,uNoise;uniform vec2 uSunAz;uniform vec3 uSun,uSunCol,uAmbU,uAmbH;uniform float uTime,uCloud,uRain,uNight,uFlash;
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float dens(vec2 p){float a=texture2D(uNoise,p).r,b=texture2D(uNoise,p*3.1+.17).g,c=texture2D(uNoise,p*9.7+.41).r;return a*.62+b*.27+c*.13;}
void main(){vec3 d=normalize(vD);vec2 h=normalize(d.xz+1e-5);float y=max(d.y,0.);vec3 c=textureLod(uSky,vec2(acos(clamp(dot(h,uSunAz),-1.,1.))/3.14159265,sqrt(y)),0.).rgb;
  float mu=dot(d,uSun);float cov=0.;
  if(d.y>.01){vec2 p=d.xz/(d.y+.11)*.085+uTime*vec2(.00055,.0003);float n=dens(p);float th=mix(.56,.33,uCloud);cov=smoothstep(th,th+.12,n)*smoothstep(.01,.16,d.y);
    vec2 l=uSun.xz*.022;float s=clamp((dens(p+l)-n)*3.2+.55,0.,1.);float rim=pow(max(mu,0.),12.);
    vec3 lit=uAmbU*1.05+uSunCol*(.085+.20*rim)*(1.-.55*s*smoothstep(.0,.5,n));vec3 sh=uAmbH*1.3+uAmbU*.42;vec3 cl=mix(lit,sh,s*.72*smoothstep(th,th+.4,n)+.12);cl=mix(cl,c*1.02,.35);
    c=mix(c,cl,cov*mix(.86,1.,uRain));}
  float disc=smoothstep(.99985,.99994,mu);c+=uSunCol*(disc*26.+.55*pow(max(mu,0.),900.)+.05*pow(max(mu,0.),60.))*(1.-cov)*step(-.02,d.y)*(1.-uRain)*(1.-uNight);
  if(uNight>.01&&d.y>.0){vec2 g=vec2(atan(d.z,d.x)*60.,d.y*70.);vec2 q=floor(g);float r=h2(q);float st=step(.988,r)*smoothstep(.32,.0,length(fract(g)-.5))*(.6+.4*sin(uTime*(1.+r*3.)+r*60.));c+=vec3(.5,.55,.7)*st*uNight*(1.-cov)*smoothstep(.12,.5,d.y)*.35;
    vec3 md=normalize(vec3(-.42,.74,-.36));float mm=dot(d,md);float me=smoothstep(.99955,.99968,mm);float cr=texture2D(uNoise,(d.xz-md.xz)*6.).r;c+=vec3(.85,.87,.82)*(me*(.5+.7*cr)+.05*pow(max(mm,0.),400.))*uNight*(1.-cov*.85)*1.5;}
  c+=vec3(.55,.6,.8)*uFlash*(.3+cov);
  gl_FragColor=vec4(c,1.);}` });
  const o = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), m); o.frustumCulled = false; o.renderOrder = 10; return o;
}

// Weather and clock. One game hour is 75 seconds.
export function stepSky(dt, dome) {
  sky.t = (sky.t + dt / 75) % 24; sky.next -= dt;
  if (sky.next < 0) { sky.rainT = sky.rainT > 0 ? 0 : 1; sky.next = sky.rainT ? 110 + Math.random() * 90 : 200 + Math.random() * 220; }
  sky.rain += clamp(sky.rainT - sky.rain, -dt / 14, dt / 14); sky.cloud += clamp((sky.rainT ? 1 : .34) - sky.cloud, -dt / 25, dt / 12); sky.wet = clamp(sky.wet + (sky.rain > .25 ? dt / 16 : -dt / 95), 0, 1);
  sky.storm = Math.max(0, sky.storm - dt * 5); if (sky.rain > .8 && Math.random() < dt * .045) { sky.storm = 1; sky.thunder = .6 + Math.random() * 2.2; }
  sunLight(); skyTable(false); setSky(dome);
}
export function setSky(dome) { U.uWet.value = sky.wet; U.uRain.value = sky.rain; const u = dome.material.uniforms; u.uCloud.value = sky.cloud; u.uNight.value = sky.night; u.uFlash.value = sky.storm > .55 || (sky.storm > .2 && sky.storm < .35) ? sky.storm : 0; }
