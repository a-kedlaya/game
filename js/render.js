// Frame pipeline: shadows, wet-road mirror, main HDR pass, bloom, film-style grade.
import { clamp, lerp, hyp, PI, TAU } from './util.js';
import { U, MAP, f1, glowMat, poolMat } from './materials.js';
import { W } from './world.js';
import { sky } from './sky.js';
const THREE = window.THREE;

export const PRESETS = {
  low: { px: .8, max: 1.2, msaa: 0, shN: 1024, shF: 1024, far: 480, near: 70, prop: .62, refl: 0, cube: 0, bloom: 4, cars: 20, people: 16, range: 40 },
  medium: { px: 1, max: 1.5, msaa: 2, shN: 1536, shF: 2048, far: 700, near: 110, prop: .85, refl: 0, cube: 0, bloom: 5, cars: 30, people: 24, range: 46 },
  high: { px: 1.25, max: 1.9, msaa: 4, shN: 2048, shF: 2048, far: 950, near: 150, prop: 1, refl: .42, cube: 64, bloom: 6, cars: 38, people: 34, range: 52 },
  ultra: { px: 1.6, max: 2.5, msaa: 4, shN: 3072, shF: 4096, far: 1300, near: 230, prop: 1.35, refl: .6, cube: 128, bloom: 6, cars: 46, people: 44, range: 62 },
};
const fsq = frag => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 vUv;' + frag, uniforms: {} });

export class Pipeline {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!window.__shot });
    r.autoClear = false; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.info.autoReset = false; r.shadowMap.enabled = false; r.setPixelRatio(1);
    const gl = r.getContext(); this.ok = r.capabilities.isWebGL2 && (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')); this.maxS = r.capabilities.maxSamples;
    this.quadScene = new THREE.Scene(); this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null); this.quad.frustumCulled = false; this.quadScene.add(this.quad);
    this.scale = 1; this.w = this.h = 0; this.sunN = new THREE.OrthographicCamera(-50, 50, 50, -50, 1, 420); this.sunF = new THREE.OrthographicCamera(-900, 900, 900, -900, 10, 3000); this.sunN.layers.set(1); this.farScene = new THREE.Scene(); this.farDir = new THREE.Vector3(); this.mirror = new THREE.PerspectiveCamera(); this.bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
    this.mats(); this.fx = { speed: 0, hurt: 0, fade: 0, sat: 1 }; if (this.ok) this.probe();
  }
  // Some phones cannot smooth edges on high-range targets, or cannot draw to them at all. Draw a known colour, read it back and step down until it is right.
  probe() {
    const r = this.r, px = new Uint8Array(4), out = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }), fill = fsq('void main(){gl_FragColor=vec4(2.,1.,.5,1.);}'), read = fsq('uniform sampler2D t;void main(){gl_FragColor=vec4(texture2D(t,vUv).rgb*.25,1.);}'); read.uniforms = { t: f1(null) };
    const good = n => { const a = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: n, depthBuffer: true, generateMipmaps: false, minFilter: THREE.LinearFilter }); this.pass(fill, a, true); read.uniforms.t.value = a.texture; this.pass(read, out, true); r.readRenderTargetPixels(out, 1, 1, 1, 1, px); a.dispose(); return Math.abs(px[0] - 128) < 8 && Math.abs(px[1] - 64) < 8 && Math.abs(px[2] - 32) < 8; };
    let n = Math.min(4, this.maxS); while (n > 1 && !good(n)) n >>= 1; this.maxS = n > 1 ? n : 0; if (!this.maxS && !good(0)) this.ok = false; r.setRenderTarget(null); [out, fill, read].forEach(q => q.dispose());
  }
  pass(mat, target, clear) { this.quad.material = mat; this.r.setRenderTarget(target); if (clear) this.r.clear(); this.r.render(this.quadScene, this.quadCam); }
  mats() {
    this.mDown = fsq(`uniform sampler2D t;uniform vec2 px;uniform float pre,expo;void main(){vec3 c=texture2D(t,vUv+px*vec2(-1,-1)).rgb+texture2D(t,vUv+px*vec2(1,-1)).rgb+texture2D(t,vUv+px*vec2(-1,1)).rgb+texture2D(t,vUv+px*vec2(1,1)).rgb;c*=.25;if(pre>.5){c=min(c*expo,vec3(24.));float l=max(c.r,max(c.g,c.b));c*=smoothstep(.75,2.4,l)*(l-.55)/max(l,1e-4);c=max(c,0.);}gl_FragColor=vec4(c,1.);}`); this.mDown.uniforms = { t: f1(null), px: { value: new THREE.Vector2() }, pre: f1(0), expo: f1(1) };
    this.mUp = fsq(`uniform sampler2D t,b;uniform vec2 px;uniform float k;void main(){vec3 c=vec3(0.);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){float w=(2.-abs(float(x)))*(2.-abs(float(y)))/16.;c+=texture2D(t,vUv+vec2(x,y)*px*1.1).rgb*w;}gl_FragColor=vec4(texture2D(b,vUv).rgb+c*k,1.);}`); this.mUp.uniforms = { t: f1(null), b: f1(null), px: { value: new THREE.Vector2() }, k: f1(.9) };
    this.mOut = fsq(`uniform sampler2D t,b;uniform float expo,time,speed,hurt,fade,rain,night,sat,warm,aa;uniform vec2 res;
vec3 aces(vec3 v){v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v;vec3 a=v*(v+.0245786)-.000090537,c=v*(.983729*v+.4329510)+.238081;v=a/c;return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v,0.,1.);}
float hh(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 tp(vec2 p){vec3 c=texture2D(t,p).rgb;return c/(1.+max(c.r,max(c.g,c.b)));}
// The lowest level draws without multisampling: find each stair-step and blur along it instead.
vec3 smooth4(vec2 p){vec2 e=1./res;vec3 W=vec3(.299,.587,.114),m=tp(p);float a=dot(tp(p-e),W),b=dot(tp(p+vec2(e.x,-e.y)),W),c=dot(tp(p+vec2(-e.x,e.y)),W),d=dot(tp(p+e),W),k=dot(m,W),lo=min(k,min(min(a,b),min(c,d))),hi=max(k,max(max(a,b),max(c,d)));
  vec2 g=vec2(c+d-a-b,a+c-b-d);g/=min(abs(g.x),abs(g.y))+max((a+b+c+d)*.03125,.0078);g=clamp(g,-8.,8.)*e;vec3 u=.5*(tp(p-g/6.)+tp(p+g/6.)),w=u*.5+.25*(tp(p-g*.5)+tp(p+g*.5));float l=dot(w,W);m=l<lo||l>hi?u:w;return m/max(.002,1.-max(m.r,max(m.g,m.b)));}
void main(){vec2 uv=vUv,d=uv-.5;
  if(rain>.02){vec2 g=uv*vec2(res.x/res.y,1.)*9.;g.y+=floor(g.x)*.37;vec2 c=floor(g),f=fract(g)-.5;float r=hh(c),k=fract(time*.09+r*7.);vec2 o=(vec2(hh(c+3.),hh(c+7.))-.5)*.6;float s=.09*r+.03;float m=smoothstep(s,s*.35,length((f-o)*vec2(1.,.8)))*step(.72,r)*smoothstep(1.,.6,k)*rain;uv+=(f-o)*m*.12;}
  vec3 c;if(speed>.01){c=vec3(0.);float m=dot(d,d)*speed;for(int i=0;i<6;i++)c+=texture2D(t,uv-d*m*(float(i)+hh(vUv*res+time))*.028).rgb;c/=6.;}else if(aa>.5)c=smooth4(uv);else{c=texture2D(t,uv).rgb;vec2 e=1./res;vec3 n0=texture2D(t,uv+vec2(e.x,0.)).rgb,n1=texture2D(t,uv-vec2(e.x,0.)).rgb,n2=texture2D(t,uv+vec2(0.,e.y)).rgb,n3=texture2D(t,uv-vec2(0.,e.y)).rgb;c=clamp(c+(c-(n0+n1+n2+n3)*.25)*.7,min(c,min(min(n0,n1),min(n2,n3))),max(c,max(max(n0,n1),max(n2,n3))));} // sharpen edges without halos
  c=c*expo+texture2D(b,uv).rgb*mix(.10,.20,night);
  c=aces(c*1.12);float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,1.10*sat);
  c=mix(c,c*vec3(1.035,1.,.94)+vec3(.006,.002,-.004),warm);c=mix(c,c*vec3(.93,1.,1.07),night*.35);
  c=pow(c,vec3(1.04));float v=1.-dot(d,d)*.62;c*=v;c=mix(c,vec3(.42,.02,.01)*(.4+l),hurt*smoothstep(.1,.5,length(d)));
  c=mix(c,vec3(0.),fade);c=mix(c*12.92,1.055*pow(max(c,vec3(.0031308)),vec3(1./2.4))-.055,step(.0031308,c));
  c+=(hh(vUv*res+fract(time)*61.)-.5)*.018;gl_FragColor=vec4(c,1.);}`);
    this.mOut.uniforms = { t: f1(null), b: f1(null), expo: f1(1), time: U.uTime, speed: f1(0), hurt: f1(0), fade: f1(0), rain: f1(0), night: U.uNight, sat: f1(1), warm: f1(0), aa: f1(0), res: { value: new THREE.Vector2() } };
  }
  depthRT(s, linear) { const d = new THREE.DepthTexture(s, s, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; const t = new THREE.WebGLRenderTarget(s, s, { depthTexture: d, depthBuffer: true, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); return t; }
  setQuality(name) {
    const q = this.q = Object.assign({ name }, PRESETS[name]); for (const k of ['rtN', 'rtF', 'cubeRT']) this[k]?.dispose();
    this.rtN = this.depthRT(q.shN); this.rtF = this.depthRT(q.shF); U.uShN.value = this.rtN.depthTexture; U.uShF.value = this.rtF.depthTexture; U.uShK.value.set(1, 1, 1 / q.shN); this.farDir.set(0, 0, 0);
    if (q.cube) { this.cubeRT = new THREE.WebGLCubeRenderTarget(q.cube, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.cubeCam = new THREE.CubeCamera(.4, 420, this.cubeRT); this.cubeCam.coordinateSystem = this.r.coordinateSystem; this.cubeCam.updateCoordinateSystem(); this.face = 0; this.warm = 0; } else this.cubeRT = null; U.uCube.value = this.cubeRT?.texture || null; U.uCubeOn.value = 0; U.uReflOn.value = 0; this.w = 0;
  }
  resize(cw, ch, dpr) {
    const q = this.q, p = Math.min(dpr, q.max) * Math.min(1, q.px) * this.scale, w = Math.max(320, Math.round(cw * p)), h = Math.max(320, Math.round(ch * p)); if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.r.setSize(w, h, false);
    for (const k of ['main', 'refl']) this[k]?.dispose(); this.blm?.forEach(t => t.dispose());
    const O = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }; this.main = new THREE.WebGLRenderTarget(w, h, Object.assign({ samples: Math.min(q.msaa, this.maxS), depthBuffer: true }, O));
    this.blm = []; let a = w, b = h; for (let i = 0; i < q.bloom; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.blm.push(new THREE.WebGLRenderTarget(a, b, Object.assign({ depthBuffer: false }, O))); if (i) this.blm[i].up = new THREE.WebGLRenderTarget(this.blm[i - 1].width, this.blm[i - 1].height, Object.assign({ depthBuffer: false }, O)); }
    if (q.refl) { this.refl = new THREE.WebGLRenderTarget(Math.round(w * q.refl), Math.round(h * q.refl), { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true }); } else this.refl = null; U.uRefl.value = this.refl?.texture || null; this.mOut.uniforms.res.value.set(w, h);
  }
  // Collect shadow casters once; dynamic instance sets are part of the same scene.
  prepare(scene) { this.scene = scene; this.cast = []; scene.traverse(o => { if (o.isMesh && !o.userData.noCast && o.material?.userData?.depth) { o.layers.enable(1); this.cast.push(o); } }); }
  addFar(geo) { this.farMesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ side: THREE.DoubleSide, colorWrite: false, vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'void main(){gl_FragColor=vec4(1.);}' })); this.farMesh.frustumCulled = false; this.farScene.add(this.farMesh); }
  shadows(fx, fy, fz) {
    const r = this.r, d = sky.light, cam = this.sunN, R = this.q.range, up = Math.abs(d.y) > .99 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
    cam.left = cam.bottom = -R; cam.right = cam.top = R; cam.up.copy(up); cam.position.set(d.x, d.y, d.z).multiplyScalar(180); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); // snap to texels so edges do not crawl
    const inv = cam.matrixWorld.clone().invert(), f = new THREE.Vector3(fx, fy, fz).applyMatrix4(inv), t = 2 * R / this.q.shN; f.x = Math.round(f.x / t) * t; f.y = Math.round(f.y / t) * t; f.applyMatrix4(cam.matrixWorld); cam.position.addScaledVector(d, 0).add(f).sub(new THREE.Vector3(0, 0, 0)); cam.near = 1; cam.far = 420; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    U.uShNM.value.copy(this.bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    const lite = this.q.name === 'low' || this.q.name === 'medium'; for (const m of this.cast) { m._m = m.material; m.material = m._m.userData.depth; m._v = m.visible; if (lite && (m.userData.kind === 'detail' || m.userData.kind === 'sign' || m.userData.kind === 'road')) m.visible = false; } r.setRenderTarget(this.rtN); r.clear(); const gl = r.getContext(); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.6, 3); r.render(this.scene, cam); gl.disable(gl.POLYGON_OFFSET_FILL); for (const m of this.cast) { m.material = m._m; m.visible = m._v; }
    if (this.farDir.angleTo(d) > .009 || this.farDir.lengthSq() === 0) { this.farDir.copy(d); const c = this.sunF; c.up.copy(up); c.position.copy(d).multiplyScalar(1400); c.lookAt(0, 0, 0); c.updateProjectionMatrix(); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert(); U.uShFM.value.copy(this.bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); r.setRenderTarget(this.rtF); r.clear(); r.render(this.farScene, c); }
  }
  reflect(cam, y) {
    if (!this.refl || U.uWet.value < .06 || cam.position.y - y > 40) { U.uReflOn.value = 0; return; } const m = this.mirror, r = this.r; U.uReflOn.value = 0; U.uReflY.value = y;
    const dir = new THREE.Vector3(); cam.getWorldDirection(dir); const upv = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion); m.position.set(cam.position.x, 2 * y - cam.position.y, cam.position.z); m.up.set(upv.x, -upv.y, upv.z); m.lookAt(m.position.x + dir.x, m.position.y - dir.y, m.position.z + dir.z); m.near = cam.near; m.far = cam.far; m.updateMatrixWorld(); m.matrixWorldInverse.copy(m.matrixWorld).invert(); m.projectionMatrix.copy(cam.projectionMatrix); m.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    U.uReflM.value.copy(this.bias).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse); const off = []; this.scene.traverse(o => { if (o.visible && o.isMesh && ['ground', 'decal', 'detail', 'small'].includes(o.userData.kind)) { o.visible = false; off.push(o); } }); r.setRenderTarget(this.refl); r.clear(); r.render(this.scene, m); for (const o of off) o.visible = true; U.uReflOn.value = 1;
  }
  cube(x, y, z, hide) { if (!this.cubeRT) return; const r = this.r, c = this.cubeCam; c.position.set(x, y, z); c.updateMatrixWorld(true); const v = hide.map(o => { const q = o.visible; o.visible = false; return q; }); U.uCubeOn.value = 0; U.uCube.value = null; const n = this.warm < 6 ? 6 : 1; for (let i = 0; i < n; i++) { this.cubeRT.texture.generateMipmaps = this.face === 5; r.setRenderTarget(this.cubeRT, this.face); r.clear(); r.render(this.scene, c.children[this.face]); this.face = (this.face + 1) % 6; this.warm++; } hide.forEach((o, i) => { o.visible = v[i]; }); U.uCubeOn.value = 1; U.uCube.value = this.cubeRT.texture; }
  frame(cam) {
    const r = this.r, B = this.blm, M = this.mOut.uniforms; r.setRenderTarget(this.main); r.clear(); r.render(this.scene, cam);
    let src = this.main; B.forEach((t, i) => { const u = this.mDown.uniforms; u.t.value = src.texture; u.px.value.set(.5 / src.width, .5 / src.height); u.pre.value = i ? 0 : 1; u.expo.value = sky.expo; this.pass(this.mDown, t); src = t; });
    let up = B[B.length - 1].texture, uw = B[B.length - 1]; for (let i = B.length - 1; i > 0; i--) { const u = this.mUp.uniforms; u.t.value = up; u.b.value = B[i - 1].texture; u.px.value.set(1 / uw.width, 1 / uw.height); this.pass(this.mUp, B[i].up); up = B[i].up.texture; uw = B[i].up; }
    M.t.value = this.main.texture; M.aa.value = this.main.samples ? 0 : 1; M.b.value = up; M.expo.value = sky.expo; M.speed.value = this.fx.speed; M.hurt.value = this.fx.hurt; M.fade.value = this.fx.fade; M.sat.value = this.fx.sat; M.rain.value = this.fx.lens ? sky.rain : 0; M.warm.value = clamp(1 - Math.abs(sky.sunY - .12) * 4) * (1 - sky.rain); this.pass(this.mOut, null);
  }

  // Top-down map of street light and occlusion, sampled by every surface.
  bakeLights() {
    const S = this.q.shF >= 2048 ? 2048 : 1024, r = this.r, k = S / MAP.size, mk = s => { const c = document.createElement('canvas'); c.width = c.height = s; return c; }, a = mk(S), g = a.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.globalCompositeOperation = 'lighter';
    const spr = {}, sprite = (c, id) => spr[id] ||= (() => { const s = mk(64), q = s.getContext('2d'), d = q.createRadialGradient(32, 32, 0, 32, 32, 32), f = v => `rgb(${c.map(z => z * v | 0).join()})`; for (const [t, v] of [[0, 1], [.12, .93], [.28, .66], [.46, .36], [.66, .14], [.84, .04], [1, 0]]) d.addColorStop(t, f(v)); q.fillStyle = d; q.beginPath(); q.arc(32, 32, 32, 0, TAU); q.fill(); return s; })();
    for (const l of W.lamps) { const c = l.rgb || (l.c ? [255, 150, 58] : [255, 220, 172]), id = l.rgb ? l.rgb.map(v => v >> 5).join() : l.c, R = l.r * k * 1.1; g.globalAlpha = l.i * .62; g.drawImage(sprite(c, id), (l.x + MAP.off) * k - R, (l.z + MAP.off) * k - R, 2 * R, 2 * R); }
    const T = S / 2, kb = T / MAP.size, b = mk(T), h = b.getContext('2d'); h.fillStyle = '#000'; h.fillRect(0, 0, T, T); h.fillStyle = '#fff'; for (const q of W.buildings) { h.setTransform(Math.cos(q.r), -Math.sin(q.r), Math.sin(q.r), Math.cos(q.r), (q.x + MAP.off) * kb, (q.z + MAP.off) * kb); h.fillRect(-q.w / 2 * kb, -q.d / 2 * kb, q.w * kb, q.d * kb); } h.setTransform(1, 0, 0, 1, 0, 0); h.fillStyle = 'rgba(255,255,255,.34)'; for (const t of W.props.tree) { h.beginPath(); h.arc((t.x + MAP.off) * kb, (t.z + MAP.off) * kb, 3.4 * t.s * kb, 0, TAU); h.fill(); }
    h.fillStyle = 'rgba(255,255,255,.5)'; for (const p of W.piers) { h.beginPath(); h.arc((p.x + MAP.off) * kb, (p.z + MAP.off) * kb, 14 * kb, 0, TAU); h.globalAlpha = .35; h.fill(); }
    const tx = c => { const t = new THREE.CanvasTexture(c); t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t; }, tA = tx(a), tB = tx(b), blur = fsq('uniform sampler2D t;uniform vec2 d;void main(){float s=0.,w=0.;for(int i=-6;i<=6;i++){float k=exp(-float(i*i)/14.);s+=texture2D(t,vUv+d*float(i)).r*k;w+=k;}gl_FragColor=vec4(vec3(s/w),1.);}'); blur.uniforms = { t: f1(tB), d: { value: new THREE.Vector2(1.1 / T, 0) } };
    const o = { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }, r1 = new THREE.WebGLRenderTarget(T, T, o), r2 = new THREE.WebGLRenderTarget(T, T, o); this.pass(blur, r1); blur.uniforms.t.value = r1.texture; blur.uniforms.d.value.set(0, 1.1 / T); this.pass(blur, r2);
    const mix = fsq('uniform sampler2D a,b;void main(){float o=texture2D(b,vUv).r;gl_FragColor=vec4(texture2D(a,vUv).rgb,clamp(1.-.74*pow(o,.9),.26,1.));}'); mix.uniforms = { a: f1(tA), b: f1(r2.texture) }; this.lampRT?.dispose(); const out = this.lampRT = new THREE.WebGLRenderTarget(S, S, { depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true }); out.texture.anisotropy = 4; this.pass(mix, out); U.uLamp.value = out.texture; r.setRenderTarget(null); [tA, tB, r1, r2, blur, mix].forEach(q => q.dispose());
  }
}

// ---- glows: lamps, headlights, signals. Refilled every frame. ------------------------------------------------
export class Glows {
  constructor(tex, max) { const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); this.p = new Float32Array(max * 4); this.c = new Float32Array(max * 4); this.ap = new THREE.InstancedBufferAttribute(this.p, 4); this.ac = new THREE.InstancedBufferAttribute(this.c, 4); this.ap.setUsage(THREE.DynamicDrawUsage); this.ac.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iP', this.ap); g.setAttribute('iC', this.ac); g.instanceCount = 0; this.max = max; this.n = 0; const m = this.mesh = new THREE.Mesh(g, glowMat(tex)); m.frustumCulled = false; m.renderOrder = 20; m.userData.noCast = true; }
  begin() { this.n = 0; }
  add(x, y, z, s, r, g, b) { if (this.n >= this.max) return; const i = this.n++ * 4, p = this.p, c = this.c; p[i] = x; p[i + 1] = y; p[i + 2] = z; p[i + 3] = s; c[i] = r; c[i + 1] = g; c[i + 2] = b; }
  end() { this.g.instanceCount = this.n; this.ap.needsUpdate = this.ac.needsUpdate = true; this.ap.updateRange.count = this.ac.updateRange.count = this.n * 4; }
}
// ---- light pools thrown on the road by traffic ------------------------------------------------------------------
export class Pools {
  constructor(tex, max) { const g = new THREE.PlaneGeometry(2, 2); g.rotateX(-PI / 2); this.c = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); g.setAttribute('iC', this.c); const m = this.mesh = new THREE.InstancedMesh(g, poolMat(tex), max); m.frustumCulled = false; m.renderOrder = 3; m.userData.noCast = true; m.count = 0; this.max = max; this.n = 0; this.o = new THREE.Object3D(); }
  begin() { this.n = 0; }
  add(x, y, z, yaw, w, l, r, g, b) { if (this.n >= this.max) return; const o = this.o; o.position.set(x, y, z); o.rotation.y = yaw; o.scale.set(w, 1, l); o.updateMatrix(); this.mesh.setMatrixAt(this.n, o.matrix); this.c.setXYZW(this.n++, r, g, b, 1); }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = this.c.needsUpdate = true; }
}
// ---- rain --------------------------------------------------------------------------------------------------------
export function rainMesh(n) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const s = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) s[i] = Math.random(); g.setAttribute('iS', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = n;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'rain', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, uRain: U.uRain, uC: { value: new THREE.Vector3() }, uL: U.uAmbU, uV: { value: new THREE.Vector3() }, uLampI: U.uLampI }, vertexShader: `attribute vec4 iS;uniform float uTime,uRain;uniform vec3 uC,uV;varying float vA;void main(){vec3 B=vec3(34.,18.,34.);float sp=15.+iS.w*7.;vec3 v=vec3(1.6,-sp,.7);vec3 p=mod(iS.xyz*B+v*uTime-uC,B)-B*.5+uC;vec3 dir=normalize(v-uV*.7);vec3 t=normalize(cross(dir,p-cameraPosition));float L=.55+.5*iS.w;vec3 q=p+t*position.x*.006+dir*position.y*L;vA=step(iS.x*1.02,uRain)*smoothstep(17.,9.,length(p-uC))*smoothstep(.6,2.2,length(p-cameraPosition));gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);}`, fragmentShader: `varying float vA;uniform vec3 uL;uniform float uLampI;void main(){gl_FragColor=vec4((uL*.34+vec3(.03,.027,.024)*uLampI)*vA,1.);}` })); m.frustumCulled = false; m.renderOrder = 30; m.userData.noCast = true; m.visible = false; return m;
}
