// One lighting model shared by every surface: sun with two shadow maps, sky light, street-lamp map, wet roads, haze.
import { lakeInfo } from './world.js';
const THREE = window.THREE;
const v3 = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) }), f1 = v => ({ value: v }), m4 = () => ({ value: new THREE.Matrix4() });

export const MAP = { size: 1840, off: 920 };   // area covered by the top-down light and occlusion map
export const U = {
  uTime: f1(0), uSunDir: v3(0, 1, 0), uSunAz: { value: new THREE.Vector2(1, 0) }, uSunCol: v3(8, 8, 8), uAmbU: v3(), uAmbH: v3(), uAmbD: v3(), uNight: f1(0), uWet: f1(0), uRain: f1(0),
  uFogD: f1(.0012), uFogK: f1(.012), uLampI: f1(0), uLit: f1(.5), uShopLit: f1(1), uSky: f1(null), uLamp: f1(null), uNoise: f1(null),
  uShN: f1(null), uShF: f1(null), uShNM: m4(), uShFM: m4(), uShK: v3(1, 1, 1 / 2048),
  uHP: v3(), uHD: v3(0, 0, 1), uHC: v3(), uPP: v3(), uPC: v3(), uQP: v3(), uQC: v3(),
  uRefl: f1(null), uReflM: m4(), uReflOn: f1(0), uReflY: f1(0), uCube: f1(null), uCubeOn: f1(0), uPlayer: v3(),
};
export const quality = { refl: true, soft: true, cube: true };

const n3 = q => q.toFixed(4);
export const VLIB = `
float cityRoll(vec2 p){return 3.*sin(p.x*.0052+1.3)*cos(p.y*.0047-.4)+1.6*sin(p.x*.008+p.y*.0067+2.);}
float cityH(vec2 p){float d=max(abs(p.x-(${n3(lakeInfo[0])}))/150.,abs(p.y-(${n3(lakeInfo[1])}))/200.);return mix(cityRoll(p),${n3(lakeInfo[2])},1.-smoothstep(.9,1.6,d));}
`;
const VERT = (decl, main, tail = '') => `
attribute vec4 aCol;attribute vec2 aExt;
varying vec4 vCol;varying vec2 vExt;varying vec2 vUv;varying vec3 vWP;varying vec3 vWN;varying float vGH;
uniform float uTime;
${VLIB}${decl}
void main(){
  vec3 P=position,N=normal;vCol=vec4(aCol.rgb/255.,aCol.a);vExt=aExt;vUv=uv;
  ${main}
  #ifdef USE_INSTANCING
    P=(instanceMatrix*vec4(P,1.)).xyz;N=mat3(instanceMatrix)*N;
  #endif
  vec4 w=modelMatrix*vec4(P,1.);vWP=w.xyz;vWN=normalize(mat3(modelMatrix)*N+vec3(0.,1e-6,0.));vGH=w.y-cityH(w.xz);
  ${tail}
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
const DVERT = (decl, main) => `
attribute vec4 aCol;attribute vec2 aExt;varying vec2 vUv;uniform float uTime;
${decl.replace(/varying [^;]+;/g, m => m)}
void main(){
  vec3 P=position,N=normal;vUv=uv;vec4 vCol;vec2 vExt;vCol=vec4(aCol.rgb/255.,aCol.a);vExt=aExt;
  ${main}
  #ifdef USE_INSTANCING
    P=(instanceMatrix*vec4(P,1.)).xyz;
  #endif
  gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(P,1.);
}`;

export const FLIB = `
precision highp sampler2DShadow;precision mediump sampler2DArray;
#define PI 3.14159265
varying vec4 vCol;varying vec2 vExt;varying vec2 vUv;varying vec3 vWP;varying vec3 vWN;varying float vGH;
uniform float uTime,uNight,uWet,uRain,uFogD,uFogK,uLampI,uLit,uShopLit,uReflOn,uReflY,uCubeOn;
uniform vec2 uSunAz;uniform vec3 uSunDir,uSunCol,uAmbU,uAmbH,uAmbD,uShK,uHP,uHD,uHC,uPP,uPC,uQP,uQC;
uniform sampler2D uSky,uLamp,uNoise,uRefl;uniform sampler2DShadow uShN,uShF;uniform mat4 uShNM,uShFM,uReflM;
#ifdef CUBE
uniform samplerCube uCube;
#endif
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 lin(vec3 c){return c*c*(c*.305306+.682171)+c*.012522878;}
vec3 skyL(vec3 d){vec2 h=normalize(d.xz+vec2(1e-5,0.));return textureLod(uSky,vec2(acos(clamp(dot(h,uSunAz),-1.,1.))/PI,sqrt(clamp(d.y,0.,1.))),0.).rgb;}
float shadowAt(vec3 wp,vec3 n){
  vec3 q=(uShNM*vec4(wp+n*.045,1.)).xyz;vec2 e=abs(q.xy-.5);float m=max(e.x,e.y),k=smoothstep(.40,.49,m),s=1.;
  if(k<1.&&uShK.x>.5){float r=uShK.z;
  #ifdef SOFT
    float a=h21(gl_FragCoord.xy)*6.283;vec2 u=vec2(cos(a),sin(a))*r*1.5,v=vec2(-u.y,u.x);
    s=.25*(texture(uShN,vec3(q.xy+u,q.z))+texture(uShN,vec3(q.xy-u,q.z))+texture(uShN,vec3(q.xy+v*.6,q.z))+texture(uShN,vec3(q.xy-v*.6,q.z)));
  #else
    s=.5*(texture(uShN,vec3(q.xy+r*.5,q.z))+texture(uShN,vec3(q.xy-r*.5,q.z)));
  #endif
  }else k=1.;
  if(k>0.&&uShK.y>.5){vec3 f=(uShFM*vec4(wp+n*.9,1.)).xyz;float t=1.;if(all(lessThan(abs(f-.5),vec3(.498)))){vec2 o=vec2(.00024,.00034);t=.5*(texture(uShF,vec3(f.xy+o,f.z))+texture(uShF,vec3(f.xy-o,f.z)));}s=mix(s,t,k);}
  return s;}
vec3 env(vec3 R,float ro){
  #ifdef CUBE
  if(uCubeOn>.5)return textureLod(uCube,R,ro*5.5).rgb;
  #endif
  vec3 s=skyL(vec3(R.x,max(R.y,.04),R.z));float az=atan(R.z,R.x);vec2 c=vec2(floor(az*9.)/9.,.37);
  float k=.10+.34*textureLod(uNoise,c*vec2(.71,1.),0.).b,b=smoothstep(k-.03-ro*.5,k+.03+ro*.5,R.y);
  vec3 g=mix(uAmbD,uAmbH*.62+uLampI*vec3(.05,.036,.022),smoothstep(-.10-ro*.4,.06+ro*.4,R.y));return mix(g,s,b);}
vec3 spot(vec3 P,vec3 D,vec3 C,vec3 wp,vec3 N){vec3 l=P-wp;float d=length(l);l/=d;float c=dot(-l,D),a=smoothstep(.80,.985,c);return C*a*(.25+.75*max(dot(N,l),0.))/(1.+.012*d*d+.03*d);}
vec3 bulb(vec3 P,vec3 C,vec3 wp,vec3 N){vec3 l=P-wp;float d2=dot(l,l);return C*(.35+.65*max(dot(N,l)*inversesqrt(d2),0.))/(1.+.09*d2);}
vec3 gSpec;
// albedo, roughness, metalness, normal, occlusion, light passing through (leaves, cloth)
vec3 surf(vec3 alb,float ro,float me,vec3 N,float ao,float thru){
  vec3 V=normalize(cameraPosition-vWP);float nv=clamp(dot(N,V),.001,1.),nl=dot(N,uSunDir);
  vec4 lm=texture2D(uLamp,vWP.xz/${MAP.size.toFixed(1)}+.5);float occ=mix(lm.a,1.,smoothstep(0.,11.,vGH))*ao;
  vec3 F0=mix(vec3(.04),alb,me),dif=alb*(1.-me),c=vec3(0.);
  float w=max(nl,0.)+thru*max(-nl,0.);
  if(w>0.){float sh=shadowAt(vWP,vWN);
    vec3 H=normalize(uSunDir+V);float nh=max(dot(N,H),0.),vh=max(dot(V,H),0.),a=max(ro*ro,.006),a2=a*a,q=nh*nh*(a2-1.)+1.,k=(ro+1.)*(ro+1.)*.125,l=max(nl,0.);
    float G=1./((l*(1.-k)+k)*(nv*(1.-k)+k)*4.);vec3 F=F0+(1.-F0)*pow(clamp(1.-vh,0.,1.),5.);
    c+=(dif*.31831*w+min(a2/(PI*q*q)*G*l,24.)*F)*uSunCol*sh;}
  vec3 irr=N.y>0.?mix(uAmbH,uAmbU,N.y):mix(uAmbH,uAmbD,-N.y);c+=dif*irr*occ;
  if(uLampI>0.){float lf=exp(-max(vGH-1.,0.)*.17)*(.62+.38*max(N.y,0.));c+=dif*lm.rgb*uLampI*lf;}
  if(uHC.x>0.)c+=dif*spot(uHP,uHD,uHC,vWP,N);
  if(uPC.x+uPC.z>0.)c+=dif*bulb(uPP,uPC,vWP,N);
  if(uQC.x>0.)c+=dif*bulb(uQP,uQC,vWP,N);
  vec3 R=reflect(-V,N),Fe=F0+(max(vec3(1.-ro),F0)-F0)*pow(1.-nv,5.);gSpec=Fe;
  c+=env(R,ro)*Fe*mix(occ,1.,.35)*(1.-ro*ro*.45);
  return c;}
vec3 air(vec3 c){vec3 v=vWP-cameraPosition;float d=length(v);vec3 r=v/d;float k=uFogK,t=v.y*k,den=uFogD*exp(-max(cameraPosition.y-0.,0.)*k)*(abs(t)>.001?(1.-exp(-t))/t:1.);
  float f=1.-exp(-max(d-12.,0.)*den);return mix(c,skyL(vec3(r.x,max(r.y,.015),r.z)),clamp(f,0.,1.));}
`;

const all = [];
function make(name, o) {
  const defs = Object.assign({}, o.defines); if (quality.soft) defs.SOFT = 1; if (quality.cube && o.cube) defs.CUBE = 1; if (quality.refl && o.refl) defs.REFL = 1;
  const m = new THREE.ShaderMaterial({ name, defines: defs, uniforms: Object.assign({}, U, o.uniforms), vertexShader: VERT(o.decl || '', o.vmain || '', o.tail || ''), fragmentShader: FLIB + (o.fdecl || '') + `\nvoid main(){\n${o.frag}\n}`, side: o.side ?? THREE.FrontSide, transparent: !!o.transparent, depthWrite: o.depthWrite ?? !o.transparent, polygonOffset: !!o.po, polygonOffsetFactor: o.po || 0, polygonOffsetUnits: (o.po || 0) * 2, alphaToCoverage: !!o.a2c, blending: o.blending ?? THREE.NormalBlending });
  if (o.depth !== false) m.userData.depth = new THREE.ShaderMaterial({ name: name + 'D', uniforms: Object.assign({ uTime: U.uTime }, o.uniforms), vertexShader: DVERT(o.decl || '', o.vmain || ''), fragmentShader: (o.dfrag ? `varying vec2 vUv;${o.dfdecl || ''}void main(){${o.dfrag}gl_FragColor=vec4(1.);}` : 'void main(){gl_FragColor=vec4(1.);}'), side: o.dside ?? THREE.DoubleSide, colorWrite: false });
  all.push(m); return m;
}

// ---- ground -------------------------------------------------------------------------------------
const RIPPLE = `
vec2 ripple(vec2 p,float t){vec2 c=floor(p),o=vec2(0.);for(int j=0;j<2;j++){vec2 g=c+vec2(j,1-j)*step(.5,fract(p.x*p.y));float h=h21(g+float(j)*17.),k=fract(t*(.9+h*.4)+h);vec2 q=p-g-.2-.6*vec2(h,fract(h*7.13));float d=length(q),w=d-k*.55;o+=q/(d+.01)*sin(w*42.)*smoothstep(.09,0.,abs(w))*(1.-k);}return o;}`;
export function groundMat(tex) {
  return make('ground', {
    refl: true, cube: false, uniforms: { uGA: f1(tex.albedo), uGD: f1(tex.data) },
    fdecl: `uniform sampler2DArray uGA,uGD;${RIPPLE}
float ln(float x,float w){float f=max(fwidth(x),1e-4);return clamp((w-abs(x))/f+.5,0.,1.)*min(1.,2.4*w/f);}
const float SC[8]=float[8](4.,2.4,4.3,3.3,5.,2.7,2.,3.2);`,
    frag: `
  float code=floor(vCol.a+.5),L=mod(code,16.),kind=floor(code/16.);int li=int(L);vec2 xz=vWP.xz;
  vec2 tuv=kind==3.?vUv*.5:xz/SC[li];
  vec4 a=texture(uGA,vec3(tuv,L)),d=texture(uGD,vec3(tuv,L));
  vec4 n0=texture2D(uNoise,xz*.0067),n1=texture2D(uNoise,xz*.041+.31),n2=texture2D(uNoise,xz*.23);
  if(L==3.||L==2.){vec4 a2=texture(uGA,vec3(mat2(.8,.6,-.6,.8)*xz*(L==3.?.23:.113)+.4,L));a=mix(a,a2,smoothstep(.36,.6,n1.a*.5+n0.g*.5));a.rgb*=mix(vec3(.80,.86,.74),vec3(1.14,1.08,.98),n1.r);}
  vec3 alb=a.rgb*lin(vCol.rgb)*mix(.74,1.24,n0.r)*mix(.88,1.12,n1.g);float ro=d.b,flat_=1.;
  vec3 N=vWN;if(vWN.y>.5){vec2 q=(d.xy*2.-1.);N=normalize(vWN+vec3(q.x,0.,q.y)*(L==0.?.7:.95));}
  if(L==0.){
    alb*=mix(1.,.76,smoothstep(.52,.66,n1.r))*mix(1.12,.9,smoothstep(.4,.62,n0.g));
    float cr=texture2D(uNoise,xz*.11+n1.rg*.18).r;alb*=1.-.55*smoothstep(.012,.0,abs(cr-.5))*smoothstep(.5,.62,n0.b+.1);
    if(kind==1.){
      float u=vUv.x,s=vUv.y,LL=vExt.x,cls=floor((vExt.y+.5)/8.),fl=floor(mod(vExt.y+.5,8.)),e0=mod(fl,2.),e1=floor(fl/2.);float au=abs(u);
      float hw=cls<.5?12.:cls<1.5?8.6:cls<2.5?9.8:5.;
      float dash=step(fract(s/7.5),.4),ew=smoothstep(0.,5.,s)*smoothstep(0.,5.,LL-s),m=0.,y=0.;
      if(cls<.5){m=max(ln(au-4.6,.07),ln(au-8.05,.07))*dash;m=max(m,ln(au-11.5,.07));y=ln(au-1.35,.08);}
      else if(cls<1.5){m=max(ln(au-4.35,.07)*dash,ln(au-8.15,.07));y=ln(au-1.02,.08);}
      else if(cls<2.5){m=max(ln(au-5.35,.07)*dash,ln(au-9.35,.07));y=ln(au-1.85,.08);}
      else m=ln(u,.055)*step(fract(s/6.),.45)*.8;
      m*=ew;y*=ew;
      float z0=s,z1=LL-s,zz=e0>.5&&z0<6.?z0:e1>.5&&z1<6.?z1:99.;
      if(zz<6.&&au<hw-.35){float st=clamp((.26-abs(fract(u/1.05)-.5))/fwidth(u)*1.05+.5,0.,1.);m=max(m*step(4.9,zz),st*step(.9,zz)*step(zz,3.7));float side=z0<z1?-1.:1.;m=max(m,step(abs(zz-4.9),.17)*step(0.,u*side));}
      float worn=smoothstep(.30,.62,n2.r*.55+n1.g*.6);m*=mix(.25,.95,worn);y*=mix(.3,.95,worn);
      alb=mix(alb,vec3(.62,.61,.57),m);alb=mix(alb,vec3(.68,.44,.07),y);ro=mix(ro,.62,max(m,y));
      float lane=cls<2.5?abs(fract((au-(cls<.5?1.2:cls<1.5?.9:1.8))/3.45)-.5):.5-abs(au/5.-.42);alb*=1.-.13*smoothstep(.12,.0,lane);
      alb=mix(alb,vec3(.16,.115,.078),.6*smoothstep(hw-1.3,hw,au+n2.g*.9-.3));
    }else if(kind==2.&&vExt.y>.5){vec2 q=vUv;float g=max(ln(fract((q.x+q.y)/2.1)-.5,.035),ln(fract((q.x-q.y)/2.1)-.5,.035));vec2 b=abs(q)-(vExt-1.);float i=step(max(b.x,b.y),0.);float edge=step(abs(max(b.x,b.y)),.09);alb=mix(alb,vec3(.66,.43,.07),max(g*i,edge)*mix(.12,.7,smoothstep(.3,.62,n2.r*.6+n1.g*.5)));}
  }
  if(kind==3.){float yb=vExt.x,st=step(.5,fract(vUv.x/(yb>.5?1.25:1.2)));float w=smoothstep(.18,.5,n2.r*.6+n2.g*.5);vec3 pa=mix(yb>.5?vec3(.72,.46,.05):vec3(.62,.6,.55),vec3(.028),st);alb=mix(vec3(.24,.22,.19),pa,w*.92)*mix(.55,1.,smoothstep(0.,.13,vUv.y));flat_=0.;}
  if(L==1.||L==5.||L==7.)alb=mix(alb,alb*vec3(.55,.47,.38),smoothstep(.5,.75,n1.r)*.7);
  if(L==3.)alb=mix(alb,vec3(.20,.125,.072)*mix(.75,1.2,n2.r),smoothstep(.56,.86,n1.g*.62+n2.g*.34)*.8);
  float pud=0.;
  if(uWet>.01){float hard=L==3.||L==2.?.45:1.;alb*=mix(1.,L==0.?.52:.62,uWet*hard);ro=mix(ro,ro*.42,uWet*hard);
    float lo=texture2D(uNoise,xz*.021+.13).r*.62+n1.a*.24+n2.g*.14;pud=smoothstep(.60-.16*uWet,.655-.15*uWet,lo)*uWet*flat_*step(.9,vWN.y)*(L==3.?.4:1.);
    ro=mix(ro,.035,pud);N=normalize(mix(N,vWN,pud*.96));if(L==2.)alb=mix(alb,vec3(.12,.075,.045),pud*.6);else alb=mix(alb,alb*.55+vec3(.012,.009,.006),pud);
    if(uRain>.01&&length(vWP-cameraPosition)<34.){vec2 r=ripple(xz*2.3,uTime*1.7)+ripple(xz*3.7+9.1,uTime*2.1+.4);N.xz+=r*uRain*(.05+.16*pud);N=normalize(N);}}
  vec3 c=surf(alb,ro,0.,N,1.,0.);
  if(uReflOn<.5&&uWet>.05&&uLampI>.02&&vWN.y>.9){ // cheap wet-road glow: look up the street lights where the reflected ray would meet them
    vec3 V=normalize(cameraPosition-vWP),R=reflect(-V,N);float t=4.2/max(R.y,.045),k=smoothstep(95.,30.,t);vec2 p=(vWP.xz+R.xz*t)/1840.+.5,q=R.xz*1.6/1840.;vec3 g=textureLod(uLamp,p,1.+ro*3.).rgb*.5+textureLod(uLamp,p+q,2.).rgb*.3+textureLod(uLamp,p-q,2.).rgb*.2;c+=g*g*uLampI*k*uWet*mix(.24,1.1,pud)*(gSpec*6.+.04);}
  #ifdef REFL
  if(uReflOn>.5&&uWet>.05&&vWN.y>.9){vec4 r=uReflM*vec4(vWP,1.);vec2 q=r.xy/r.w+N.xz*vec2(.05,.09);float lod=clamp(ro*7.,0.,5.5);vec3 f=vec3(0.);
    if(pud>.6)f=textureLod(uRefl,q,lod).rgb;else{f=textureLod(uRefl,q,lod).rgb*.4+textureLod(uRefl,q+vec2(0.,.028),lod).rgb*.25+textureLod(uRefl,q-vec2(0.,.028),lod).rgb*.2+textureLod(uRefl,q+vec2(0.,.06),lod+.6).rgb*.15;}
    vec3 V=normalize(cameraPosition-vWP),R=reflect(-V,N);float near=(1.-smoothstep(70.,130.,length(cameraPosition-vWP)))*(1.-smoothstep(1.4,3.2,abs(vWP.y-uReflY)));
    c+=(f-env(R,ro)*.8)*gSpec*mix(.62,1.,pud)*uWet*near*1.15;c=max(c,0.);}
  #endif
  gl_FragColor=vec4(air(c),1.);`,
  });
}

// ---- building walls -------------------------------------------------------------------------------
export function facadeMat(tex) {
  return make('facade', {
    cube: false, uniforms: { uFA: f1(tex.albedo), uFD: f1(tex.data), uFB: f1(tex.back) }, fdecl: 'uniform sampler2DArray uFA,uFD,uFB;',
    frag: `
  float L=floor(vExt.x+.5),seed=floor(vExt.y*100.+.5)*.01;bool shop=L>15.5;vec2 cell=floor(vUv),f=fract(vUv);
  vec3 tc=vec3(shop?vUv:vUv*.5,L);vec4 A=texture(uFA,tc),D=texture(uFD,tc);vec3 tint=lin(vCol.rgb);
  vec4 n0=texture2D(uNoise,vec2(vWP.x+vWP.z,vWP.y)*.031+seed),n1=texture2D(uNoise,vec2((vWP.x-vWP.z)*.16,vWP.y*.012)+seed);
  vec3 alb=A.rgb*mix(vec3(1.),tint,A.a);float gl=D.a,ro=D.b;
  if(L<4.5||L==9.||L==15.||shop){alb*=mix(.82,1.1,n0.r);alb=mix(alb,alb*vec3(.50,.47,.41),smoothstep(.52,.78,n1.g)*.75*vCol.a/255.);}
  alb*=mix(vec3(.55,.46,.38),vec3(1.),smoothstep(-.1,1.1,vGH+n0.g*.9-.45));
  vec3 T=vec3(vWN.z,0.,-vWN.x);vec2 q=D.xy*2.-1.;float wob=(h21(cell+seed*3.1)-.5);
  vec3 N=normalize(vWN+T*(q.x+gl*wob*.035)+vec3(0.,1.,0.)*(q.y+gl*(fract(wob*9.)-.5)*.03));
  vec3 emi=vec3(0.),V=normalize(vWP-cameraPosition);float me=0.;
  if(gl>.02){
    vec3 r=vec3(dot(V,T),V.y,max(-dot(V,vWN),.02)),R3=shop?vec3(4.2,3.9,4.2):vec3(3.2,3.3,4.6);if(abs(r.x)<.0004)r.x=.0004;if(abs(r.y)<.0004)r.y=.0004;vec3 p=vec3(f*R3.xy,0.),iv=1./r;
    vec3 t3=(step(vec3(0.),r)*R3-p)*iv;float t=max(min(min(t3.x,t3.y),t3.z),0.);vec3 h=p+r*t;
    float r1=h21(cell+seed*1.7),r2=h21(cell*1.3+seed*2.9+4.),r3=h21(cell+seed+11.);
    bool mirror=L==6.||L==7.||L==13.||L==5.;vec3 wallc=mix(vec3(.62,.55,.44),vec3(.42,.56,.58),r2);if(r3>.8)wallc=vec3(.66,.42,.34);vec3 ic;
    if(shop){float bk=floor(seed*100.+.5);bk=mod(bk,8.);vec2 b=t==t3.z?h.xy/R3.xy:t==t3.x?vec2(h.z/R3.z*.8+.1,h.y/R3.y):vec2(.5);ic=t==t3.y?(r.y>0.?vec3(.72):vec3(.36,.33,.29)):texture(uFB,vec3(b.x*1.25+r1,b.y*1.25,bk)).rgb;ic*=t==t3.x?.72:1.;}
    else if(mirror){ic=t==t3.y?(r.y>0.?vec3(.7,.72,.72)*(.6+.8*step(.62,fract(h.x*.8))*step(.3,fract(h.z*.6))):vec3(.16,.17,.19)):mix(vec3(.58,.6,.6),wallc,.3);if(t==t3.z)ic*=.55+.45*step(1.1,h.y);}
    else{ic=t==t3.y?(r.y>0.?vec3(.8):vec3(.35,.24,.16)):wallc;if(t==t3.z){vec2 w=h.xy-vec2(1.6*r2,0.);ic*=1.-.72*step(abs(w.x-.8),.5)*step(w.y,2.05);if(r3>.4)ic=mix(ic,vec3(.7,.5,.3),step(abs(h.x-2.4),.3)*step(abs(h.y-1.9),.22));}}
    vec3 lp=vec3(R3.x*.5,R3.y*.93,R3.z*.42);float ld=length(h-lp);float fall=1.35/(1.+.30*ld*ld);
    float prob=shop?uShopLit:uLit*(mirror?.75:1.);float on=step(r1,prob);
    vec3 lc=mix(vec3(1.,.63,.30),vec3(.86,.94,1.),step(shop?.35:.55,fract(r1*7.3+r3)));if(!shop&&!mirror&&r2>.93)lc=vec3(.35,.5,1.);
    vec3 day=(uAmbH*.8+uSunCol*.012)*exp(-h.z*.55);vec3 room=ic*(day*.9+lc*on*fall*(shop?1.5:.85)*mix(.22,1.,max(uNight,.15)));
    float cv=(!shop&&!mirror)?step(.42,r2)*(1.-step(r3*.5,abs(f.x-.5))*step(r2,.86)):0.;vec3 cc=mix(vec3(.55,.42,.3),vec3(.42,.5,.55),r1);if(r3>.7)cc=vec3(.6,.25,.2);
    room=mix(room,cc*(uAmbH*.5+uSunCol*.01+lc*on*.34*uNight),cv);
    float fr=.04+.96*pow(1.-clamp(-dot(V,vWN),0.,1.),5.);if(shop&&L!=19.)fr=0.;
    emi=room*gl*(1.-fr)*(mirror?mix(.32,.85,uNight*on):.95);
    if(mirror){me=gl*.62;alb=mix(alb,mix(vec3(.30,.42,.46),tint,.45)*.62,gl);ro=mix(ro,.05,gl);}else{alb*=1.-gl;ro=mix(ro,(shop&&L!=19.)?.95:.06,gl);}
  }
  if(uWet>.01){alb*=mix(1.,.82,uWet*(1.-gl));ro=mix(ro,ro*.72,uWet*(1.-gl));}
  vec3 c=surf(alb,ro,me,N,1.,0.)+emi;gl_FragColor=vec4(air(c),1.);`,
  });
}

// ---- painted concrete, metal, plastic: colour comes from the vertices --------------------------------
// code: 0 plaster, 1 painted metal, 2 bare metal, 3 gloss, 4 lamp glass at night, 5 always lit, 6 rubber, 7 plastic, 8 stone, 9 foliage, 10 cloth, 11 rust
const TRIM = `
  float k=floor(vCol.a+.5);vec3 alb=lin(vCol.rgb);float ro=.9,me=0.,th=0.;vec3 emi=vec3(0.),N=normalize(vWN);
  vec4 n0=texture2D(uNoise,vWP.xz*.09+vWP.y*.07),n1=texture2D(uNoise,vec2((vWP.x+vWP.z)*.31,vWP.y*.035));
  if(k<.5){alb*=mix(.74,1.14,n0.r);alb=mix(alb,alb*vec3(.44,.42,.38),smoothstep(.5,.8,n1.g)*.8*(1.-abs(N.y)));if(N.y>.7)alb*=mix(vec3(.55,.54,.52),vec3(1.),smoothstep(.36,.62,n0.g));}
  else if(k<1.5){ro=.48;alb*=mix(.8,1.08,n0.r);}
  else if(k<2.5){ro=.34;me=.85;alb*=mix(.8,1.05,n0.g);}
  else if(k<3.5)ro=.18;
  else if(k<4.5){ro=.3;emi=alb*uNight*7.;}
  else if(k<5.5)emi=alb*mix(1.3,3.2,uNight);
  else if(k<6.5)ro=.82;
  else if(k<7.5){ro=.5;alb*=mix(.85,1.05,n0.r);}
  else if(k<8.5){ro=.82;alb*=mix(.72,1.16,n0.r)*mix(.85,1.1,texture2D(uNoise,vWP.xz*.4+vWP.y*.4).g);}
  else if(k<9.5){ro=.85;th=.35;alb*=mix(.6,1.35,texture2D(uNoise,(vWP.xz+vWP.y)*.9).r);N=normalize(N+(texture2D(uNoise,(vWP.xz+vWP.y)*1.7).rgb-.5)*1.5);}
  else if(k<10.5){ro=.95;th=.25;alb*=mix(.86,1.08,n0.r);}
  else{ro=.8;alb=mix(alb,vec3(.20,.075,.03),smoothstep(.45,.6,n0.g));}
  if(uWet>.01){float up=.4+.6*max(N.y,0.);alb*=mix(1.,.72,uWet*up*(1.-me));ro=mix(ro,ro*.45,uWet*up);}`;
export const trimMat = (o = {}) => make('trim', Object.assign({ cube: false, frag: TRIM + 'vec3 c=surf(alb,ro,me,N,1.,th)+emi;gl_FragColor=vec4(air(c),1.);' }, o));

// ---- printed boards: code 0 plain, 1 lit from inside at night ------------------------------------------
export function signMat(map) {
  return make('sign', { side: THREE.DoubleSide, uniforms: { uMap: f1(map) }, fdecl: 'uniform sampler2D uMap;', frag: `
  vec4 t=texture2D(uMap,vUv);float k=floor(vCol.a+.5);vec3 alb=t.rgb*lin(vCol.rgb);vec3 N=normalize(gl_FrontFacing?vWN:-vWN);float g=texture2D(uNoise,vWP.xz*.2+vWP.y*.13).r;alb*=mix(.8,1.06,g);
  float flick=vExt.x>.94?step(.35,fract(sin(floor(uTime*9.)+vExt.x*40.)*43758.5)):1.;
  vec3 c=surf(alb,mix(.55,.3,uWet),0.,N,1.,0.)+alb*k*uNight*(1.1+1.5*vExt.x)*flick;gl_FragColor=vec4(air(c),1.);` });
}

// ---- leaves ---------------------------------------------------------------------------------------
export function leafMat(map) {
  return make('leaf', {
    side: THREE.DoubleSide, a2c: true, uniforms: { uMap: f1(map) }, fdecl: 'uniform sampler2D uMap;varying vec3 vC;',
    decl: 'attribute float iVar;varying vec3 vC;', vmain: `
    vec3 o=(instanceMatrix*vec4(0.,0.,0.,1.)).xyz;float sw=aExt.x;P.x+=sin(uTime*1.3+o.x*.3+P.y*.5)*.05*sw;P.z+=cos(uTime*1.1+o.z*.3+P.x*.6)*.05*sw;P+=N*sin(uTime*3.1+P.x*3.+P.z*2.)*.012*sw;vC=vec3(iVar,aExt.y,0.);`,
    frag: `vec4 t=texture2D(uMap,vUv);float a=t.a;a=(a-.40)/max(fwidth(a),.0001)+.5;if(a<.35||length(vWP-cameraPosition)<1.2+1.6*h21(floor(gl_FragCoord.xy)))discard;
    vec3 alb=t.rgb*mix(vec3(.72,.86,.60),vec3(1.12,1.06,.86),vC.x)*mix(.42,1.05,vC.y);vec3 N=normalize(vWN);
    vec3 c=surf(alb,1.,0.,N,mix(.35,1.,vC.y),.55);gl_FragColor=vec4(air(c),clamp(a,0.,1.));`,
    dfdecl: 'uniform sampler2D uMap;', dfrag: 'if(texture2D(uMap,vUv).a<.42)discard;',
  });
}

// ---- flat decals on the road -------------------------------------------------------------------------
export function decalMat(map) {
  return make('decal', { transparent: true, depthWrite: false, po: -2, depth: false, uniforms: { uMap: f1(map) }, fdecl: 'uniform sampler2D uMap;', frag: `
  vec4 t=texture2D(uMap,vUv);if(t.a<.02)discard;vec3 alb=t.rgb*lin(vCol.rgb);float ro=mix(.95,.5,uWet);float wet=vExt.x*uWet;alb*=mix(1.,.55,uWet);ro=mix(ro,.04,wet);vec3 c=surf(alb,ro,0.,vWN,1.,0.);gl_FragColor=vec4(air(c),t.a*mix(.92,1.,wet));` });
}

// ---- water --------------------------------------------------------------------------------------------
export function waterMat() {
  return make('water', { depth: false, refl: true, frag: `
  vec2 p=vWP.xz;float t=uTime*.03;vec3 a=texture2D(uNoise,p*.021+t).rgb,b=texture2D(uNoise,p*.057-t*1.3).rgb;vec3 N=normalize(vec3((a.r+b.g-1.)*.16,1.,(a.g+b.r-1.)*.16));
  if(uRain>.01)N=normalize(N+vec3(sin(p.x*9.+uTime*7.),0.,cos(p.y*8.+uTime*6.))*.05*uRain);
  float fo=smoothstep(.57,.70,texture2D(uNoise,p*.0125+t*.2).r*.72+a.b*.10+b.g*.26+vCol.r*.33-.12)*vCol.g;float hy=smoothstep(.60,.72,texture2D(uNoise,p*.017-.4).g*.8+b.r*.25)*(1.-fo);
  vec3 alb=mix(vec3(.020,.030,.022),vec3(.05,.105,.022)*(.6+b.r),hy*.85);float ro=mix(.045,.7,hy);float bub=texture2D(uNoise,p*.8+a.rg).r;
  alb=mix(alb,vec3(.80,.80,.76)*mix(.62,1.05,bub),fo);ro=mix(ro,.8,fo);N=normalize(mix(N,normalize(vec3(bub-.5,.8,texture2D(uNoise,p*.8+.4).g-.5)),fo*.8));
  vec3 c=surf(alb,ro,0.,N,1.,0.);gl_FragColor=vec4(air(c),1.);` });
}

// ---- vehicles: one instanced material per body, paint and lights set per instance ------------------------
// aCol.a code: 0 fixed paint, 1 instance paint, 2 glass, 3 rubber, 4 chrome, 5 headlamp, 6 tail lamp, 7 left blinker, 8 right blinker, 9 beacon red, 10 beacon blue, 11 matt plastic, 12 cloth/rexine, 13 decal texture, 14 lit board
// aExt.x wheel kind: 0 body, 1 rear, 2 front (steers); wheel centre is packed into aWh.
export function carMat(map) {
  const decl = `attribute vec3 aWh;attribute vec4 iPaint;attribute vec4 iAnim;attribute vec4 iLite;attribute vec2 iDoor;varying vec4 vPaint;varying vec4 vLite;varying float vDmg;varying float vFade;`;
  return make('car', {
    cube: true, decl, uniforms: { uMap: f1(map) },
    vmain: `
    float wk=aExt.x;if(wk>.5&&wk<3.5){vec3 q=P-aWh;float s=sin(iAnim.x),c=cos(iAnim.x);q.yz=vec2(q.y*c-q.z*s,q.y*s+q.z*c);N.yz=vec2(N.y*c-N.z*s,N.y*s+N.z*c);if(wk>1.5&&wk<2.5){float a=iAnim.y;s=sin(a);c=cos(a);q.xz=vec2(q.x*c+q.z*s,-q.x*s+q.z*c);N.xz=vec2(N.x*c+N.z*s,-N.x*s+N.z*c);}P=q+aWh;}
    else{ // 0 body, 4 and 5 left and right door, 6 and 7 their linings, 8 cabin; aWh is the hinge, with the turn in y
      if(iAnim.w>.02){if(wk>5.5){P.x*=1.-.2*iAnim.w;P.y=mix(P.y,.75,.2*iAnim.w);}else{vec3 g=floor(P*2.3);float a=fract(sin(dot(g,vec3(12.9,78.2,37.7)))*43758.5);P-=N*iAnim.w*(.03+.13*a)*step(.35,a);}}
      float d=wk<3.5||wk>7.5?0.:mod(wk,2.)<.5?iDoor.x:iDoor.y;if(d>.001){float a=d*aWh.y,s=sin(a),c=cos(a);vec2 q=P.xz-aWh.xz;P.xz=aWh.xz+vec2(q.x*c+q.y*s,-q.x*s+q.y*c);N.xz=vec2(N.x*c+N.z*s,-N.x*s+N.z*c);}
    }
    vPaint=iPaint;vLite=iLite;vDmg=iAnim.w;vFade=iAnim.z;`,
    fdecl: `uniform sampler2D uMap;varying vec4 vPaint;varying vec4 vLite;varying float vDmg;varying float vFade;`,
    frag: `
  if(vFade>.01&&fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))))<vFade)discard; // fading out of the camera's way
  float k=floor(vCol.a+.5);vec3 alb=lin(vCol.rgb),N=normalize(vWN),emi=vec3(0.);float ro=.35,me=0.,th=0.;float gr=texture2D(uNoise,vUv*.9+vPaint.a*7.).r;vec2 dq=vUv;if(vExt.y>.5){float j=floor(fract(vPaint.a*13.7)*4.);if(vExt.y<1.5)dq.x+=j*.25;else dq.y-=j*.0625;}
  if(k<1.5){if(k>.5)alb=lin(vPaint.rgb);ro=.26;me=k>.5?.35:.12;float dust=smoothstep(.75,.0,vGH)*.55*(.4+gr);alb=mix(alb,vec3(.23,.17,.12),dust*(1.-uWet));ro=mix(ro,.7,dust*(1.-uWet));if(vDmg>.05){float s=texture2D(uNoise,vUv*3.1+.3).g;float q=smoothstep(.62-vDmg*.35,.66-vDmg*.33,s)*vDmg;alb=mix(alb,vec3(.05),q);ro=mix(ro,.75,q);}}
  else if(k<2.5){alb=vec3(.012,.015,.016);ro=.05;}
  else if(k<3.5){alb=vec3(.022);ro=.85;}
  else if(k<4.5){alb=vec3(.72);ro=.18;me=.95;}
  else if(k<5.5){alb=vec3(.42,.44,.46)*mix(.55,1.35,step(.5,fract(vUv.y*17.)));ro=.09;me=.55;emi=vec3(1.,.93,.78)*vLite.x*9.;}
  else if(k<6.5){alb=vec3(.42,.012,.01);ro=.12;emi=vec3(1.,.03,.015)*(vLite.y*7.+vLite.x*.9);}
  else if(k<8.5){alb=vec3(.75,.30,.02);ro=.15;float on=k<7.5?step(.5,vLite.z)*step(vLite.z,1.5)+step(2.5,vLite.z):step(1.5,vLite.z);emi=vec3(1.,.42,.03)*on*step(.5,fract(uTime*1.5))*6.;}
  else if(k<10.5){alb=k<9.5?vec3(.6,.03,.03):vec3(.03,.06,.6);ro=.1;float b=vLite.w*step(.5,fract(uTime*2.2+(k<9.5?0.:.5)))*step(.4,fract(uTime*8.8));emi=(k<9.5?vec3(1.,.04,.03):vec3(.05,.16,1.))*b*16.;}
  else if(k<11.5){ro=.62;}
  else if(k<12.5){ro=.8;th=.12;}
  else if(k<13.5){vec4 t=texture2D(uMap,dq);alb=t.rgb;ro=.5;}
  else{vec3 q=vExt.y>.5?texture2D(uMap,dq).rgb:lin(vCol.rgb);alb=q*.2;ro=.4;emi=q*mix(1.2,2.8,uNight);}
  if(uWet>.01&&k<1.5){ro=mix(ro,.12,uWet);}
  vec3 c=surf(alb,ro,me,N,1.,th)+emi;
  if(k<1.5){vec3 V=normalize(cameraPosition-vWP);c+=env(reflect(-V,N),.05)*(.045+.955*pow(clamp(1.-dot(N,V),0.,1.),5.))*(1.-ro*.6);}gl_FragColor=vec4(air(c),1.);`,
  });
}

// ---- people and animals: bones come from a float texture, one row per figure --------------------------------
export function bodyMat(map, bones, rows, nb) {
  const decl = `attribute vec4 aBone;attribute float iRow;attribute vec4 iC0;attribute vec4 iC1;attribute vec4 iC2;attribute vec4 iC3;uniform highp sampler2D uBones;varying vec4 vC0;varying vec4 vC1;varying vec4 vC2;varying vec4 vC3;
  mat4 bone(float b){int x=int(b+.5)*3,y=int(iRow+.5);vec4 a=texelFetch(uBones,ivec2(x,y),0),c=texelFetch(uBones,ivec2(x+1,y),0),d=texelFetch(uBones,ivec2(x+2,y),0);return mat4(a.x,c.x,d.x,0.,a.y,c.y,d.y,0.,a.z,c.z,d.z,0.,a.w,c.w,d.w,1.);}`;
  return make('body', {
    cube: false, decl, uniforms: { uMap: f1(map), uBones: f1(bones) },
    vmain: `mat4 B=bone(aBone.x)*(1.-aBone.z)+bone(aBone.y)*aBone.z;P=(B*vec4(P,1.)).xyz;N=mat3(B)*N;vC0=iC0;vC1=iC1;vC2=iC2;vC3=iC3;`,
    fdecl: 'uniform sampler2D uMap;varying vec4 vC0;varying vec4 vC1;varying vec4 vC2;varying vec4 vC3;',
    // part codes: 0 skin, 1 top, 2 lower, 3 hair, 4 shoes, 5 fixed colour, 6 face, 7 border/accent, 8 helmet gloss
    frag: `
  float k=floor(vCol.a+.5);vec3 base=lin(vCol.rgb),alb=base,N=normalize(gl_FrontFacing?vWN:-vWN);float ro=.85,th=0.,me=0.;
  vec3 skin=lin(vC0.rgb);
  if(k<.5){alb=skin*base;ro=.52;th=.08;}
  else if(k<1.5){float p=vC1.a;alb=lin(vC1.rgb);if(p>.5){vec4 t=texture2D(uMap,vec2(fract(vUv.x)*.25+(p-1.)*.25,fract(vUv.y)*.5));alb=mix(alb,p>1.5&&p<2.5?lin(vC3.rgb):alb*t.rgb*1.35,p>1.5&&p<2.5?t.r:1.);}alb*=base;th=.1;}
  else if(k<2.5){alb=lin(vC2.rgb)*base;if(vC2.a>.5&&vC2.a<1.5){vec4 t=texture2D(uMap,vec2(fract(vUv.x*2.)*.25,fract(vUv.y*2.)*.5+.5));alb*=mix(.72,1.25,t.r);}ro=.9;}
  else if(k<3.5){vec2 q=vec2(vUv.x*2.6,vUv.y*.34);float s1=texture2D(uNoise,q).r,s2=texture2D(uNoise,q*vec2(3.1,2.3)+.31).g,s=smoothstep(.22,.78,s1*.45+s2*.55);
    if(base.r<.96&&vUv.y<.02+.26*s2)discard; // ragged hairline
    alb=vec3(vC0.a*.5+.004)*vec3(1.,.84,.70)*mix(.35,1.9,s);ro=.62;N=normalize(N+vec3(s1-.5,(s2-.5)*.4,s2-.5)*1.1);}
  else if(k<4.5){alb=base*lin(vC3.rgb*.6+.1);ro=.6;}
  else if(k<5.5)ro=.7;
  else if(k<6.5){vec4 t=texture2D(uMap,vec2(vUv.x*.25+.25+(vC2.a>1.5?.25:0.),vUv.y*.5+.5));alb=skin*t.rgb*1.28;ro=.5;th=.08;}
  else if(k<7.5){alb=lin(vC3.rgb)*base;ro=.6;}
  else{alb=lin(vC3.rgb);ro=.16;}
  vec4 cl=texture2D(uNoise,vUv*5.);if(k>.5&&k<2.5)N=normalize(N+(cl.rgb-.5)*.22);
  if(uWet>.01){alb*=mix(1.,.7,uWet*uRain);}
  vec3 c=surf(alb,ro,me,N,1.,th);gl_FragColor=vec4(air(c),1.);`,
  });
}

// ---- glows and light cones ---------------------------------------------------------------------------------
export function glowMat(map) {
  const m = new THREE.ShaderMaterial({ name: 'glow', uniforms: { uMap: f1(map), uFogD: U.uFogD, uRain: U.uRain }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 iP;attribute vec4 iC;varying vec2 vUv;varying vec4 vC;uniform float uFogD;void main(){vUv=uv;vec4 v=viewMatrix*vec4(iP.xyz,1.);float d=-v.z;float s=iP.w*(1.+d*.006);v.z+=min(.35,d*.05);v.xy+=(position.xy)*s;vC=iC;vC.rgb*=exp(-d*uFogD*.7);gl_Position=projectionMatrix*v;}`,
    fragmentShader: `uniform sampler2D uMap;varying vec2 vUv;varying vec4 vC;void main(){float a=texture2D(uMap,vUv).a;gl_FragColor=vec4(vC.rgb*a*a*1.6+vC.rgb*a*.12,1.);}` });
  return m;
}
export function poolMat(map) {
  return new THREE.ShaderMaterial({ name: 'pool', uniforms: { uMap: f1(map), uWet: U.uWet, uFogD: U.uFogD }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
    vertexShader: `attribute vec4 iC;varying vec2 vUv;varying vec4 vC;varying float vD;void main(){vUv=uv;vC=iC;vec4 v=viewMatrix*instanceMatrix*vec4(position,1.);vD=-v.z;gl_Position=projectionMatrix*v;}`,
    fragmentShader: `uniform sampler2D uMap;uniform float uWet,uFogD;varying vec2 vUv;varying vec4 vC;varying float vD;void main(){float a=texture2D(uMap,vUv).a;a=a*a*.6+a*.4;gl_FragColor=vec4(vC.rgb*a*mix(.16,.09,uWet)*exp(-vD*uFogD),1.);}` });
}
export function shadeMat(map) {
  return new THREE.ShaderMaterial({ name: 'shade', uniforms: { uMap: f1(map) }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    vertexShader: `attribute vec4 iC;varying vec2 vUv;varying float vA;void main(){vUv=uv;vA=iC.x;gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform sampler2D uMap;varying vec2 vUv;varying float vA;void main(){vec2 q=abs(vUv*2.-1.);float d=1.-smoothstep(.35,1.,length(max(q-vec2(.42),0.))/.58);gl_FragColor=vec4(0.,0.,0.,d*vA);}` });
}
export const wireMat = () => new THREE.ShaderMaterial({ name: 'wire', transparent: true, depthWrite: false, uniforms: { uSky: U.uSky }, vertexShader: 'varying float vD;void main(){vec4 v=viewMatrix*vec4(position,1.);vD=-v.z;gl_Position=projectionMatrix*v;}', fragmentShader: 'varying float vD;void main(){gl_FragColor=vec4(vec3(.008),clamp(11./max(vD,1.),0.,.92)*smoothstep(170.,110.,vD));}' });
export { make, f1, v3, m4, all };
