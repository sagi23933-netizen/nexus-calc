import * as THREE from 'three';
import { clamp, curve, damp, lerp, smooth } from './util.js';
import { skyUrl } from './assets.js';

const bR = [5.8e-6, 13.5e-6, 33.1e-6], DEG = 180 / Math.PI;
/** Colour of direct sunlight after its path through air and haze. */
export function sunTint(el, haze) {
  const e = Math.max(el, -0.02), m = 1 / (Math.sin(e) + 0.15 * Math.pow(e * 57.3 + 3.885, -1.253)), fade = smooth(-0.015, 0.03, el);
  return bR.map((b) => Math.exp(-(b * 8400 + 4.5e-6 * haze * 1300) * m) * fade);
}
/** Which photographed sky fits this sun height (degrees) and cloud cover. */
export function pickSky(el, cover) {
  if (cover > 0.86) return 'overcast';
  if (el > 22) return cover < 0.25 ? 'clear' : cover < 0.62 ? 'partly' : 'lowcloud';
  if (el > 5) return cover < 0.4 ? 'late' : 'lowcloud';
  return el > -4 ? 'sunset' : 'dusk';
}
/** How bright the sky is against full daylight. */
const skyGain = curve([[-18, 0.0012], [-12, 0.004], [-8, 0.022], [-5, 0.085], [-2.5, 0.24], [0, 0.5], [5, 0.82], [14, 1.02], [30, 1.18], [60, 1.25]]);

const domeFrag = `
  precision highp float; varying vec3 vD; uniform sampler2D uA,uB,uNoise; uniform vec4 uPA,uPB; uniform vec3 uSun,uMoon,uSunCol,uFog,uGlow,uGround,uTint; uniform float uMix,uGain,uTime,uNight,uDisc,uHead,uIllum,uFlash,uHaze,uUrban,uCover;
  float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
  // p: sun column, photographed sun height, real sun height, all as fractions. The picture is stretched so both suns meet.
  vec3 photo(sampler2D t,vec4 p,float az,float e){ float v=e<p.z?e/p.z*p.y:p.y+(e-p.z)/(1.-p.z)*(1.-p.y); return textureLod(t,vec2(fract(p.x+az/6.2831853),clamp(v,.004,.997)),0.).rgb; }
  void main(){
    vec3 d=normalize(vD); float y=max(d.y,0.), sa=atan(d.x,-d.z), az=sa-atan(uSun.x,-uSun.z), e=asin(clamp(y,0.,1.))/1.5707963;
    vec3 c=mix(photo(uA,uPA,az,e),photo(uB,uPB,az,e),uMix); float l=dot(c,vec3(.3,.5,.2));
    vec3 col=c*uTint*uGain*(1.+1.6*pow(l,5.)*(1.-.7*uCover));
    float wa=sa+uHead, cy=sqrt(max(0.,1.-d.y*d.y)); vec3 wd=vec3(sin(wa)*cy,d.y,-cos(wa)*cy);
    col+=vec3(.0015,.0024,.0054)*uNight*(1.+.6*(1.-y)); col+=uGlow*exp(-y*5.)*uNight*(1.+uCover*1.5*(.4+l));
    if(uNight>.05&&uDisc>.5){ vec2 sp=wd.xz/(wd.y+.35)*70.; vec2 id=floor(sp); float r=h21(id); vec2 o=vec2(h21(id+3.1),h21(id+7.7))-.5; float ds=length(fract(sp)-.5-o*.6);
      col+=step(.90,r)*smoothstep(.11,.0,ds)*pow(r,24.)*vec3(.9,.95,1.1)*uNight*(1.-uCover)*smoothstep(.03,.35,y)*(.75+.25*sin(uTime*3.+r*90.)); }
    float ms=dot(d,uMoon); if(uDisc>.5){ float md=smoothstep(.99985,.99990,ms), mv=1.-.9*uCover; col+=md*vec3(.95,.93,.86)*(.12+uIllum)*mix(.35,1.3,uNight)*mv*(.75+.5*texture2D(uNoise,d.xy*40.).r); col+=pow(max(ms,0.),900.)*vec3(.10,.11,.13)*uIllum*uNight*mv; }
    float sd=max(dot(d,uSun),0.), sv=1.-smoothstep(.5,.95,uCover); col+=uDisc*uSunCol*smoothstep(.99988,.99996,sd)*40.*sv; col+=uSunCol*(pow(sd,1400.)*2.5*uDisc+pow(sd,120.)*.22)*sv;
    col+=vec3(.6,.65,.9)*uFlash*(.25+l);
    // Two ranges of far hills, then haze towards the horizon.
    for(int i=0;i<2;i++){ float k=float(i); float hill=mix(.030,.010,k)*(.25+1.5*texture2D(uNoise,vec2(wa*mix(.16,.27,k)+k*.4,.37)).r*texture2D(uNoise,vec2(wa*mix(.7,1.1,k),.11)).r*2.)+.004*texture2D(uNoise,vec2(wa*3.5,.71+k*.1)).g;
      float hm=smoothstep(.0012,-.0012,d.y-hill); col=mix(col,mix(uGround*(.8+.4*texture2D(uNoise,vec2(wa*3.,d.y*14.)).b),uFog,mix(.80,.60,k)),hm); }
    col=mix(col,uFog,exp(-y*mix(14.,3.,uHaze))*mix(.42,1.,uHaze));
    if(d.y<0.) col=mix(uFog,uGround,smoothstep(0.,-.12,d.y));
    gl_FragColor=vec4(min(col,vec3(60.)),1.);
  }`;

export class Sky {
  constructor(renderer, scene, noise, meta) {
    this.meta = meta; this.noise = noise; this.loader = new THREE.TextureLoader(); this.blank = new THREE.DataTexture(new Uint8Array([128, 150, 180, 255]), 1, 1); this.blank.needsUpdate = true;
    const v3 = () => ({ value: new THREE.Vector3() });
    this.u = { uA: { value: this.blank }, uB: { value: this.blank }, uPA: { value: new THREE.Vector4(0.5, 0.5, 0.5, 0) }, uPB: { value: new THREE.Vector4(0.5, 0.5, 0.5, 0) }, uMix: { value: 0 }, uGain: { value: 1 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uNoise: { value: noise }, uSun: v3(), uMoon: v3(), uSunCol: v3(), uFog: v3(), uGlow: v3(), uGround: v3(), uCover: { value: 0 }, uTime: { value: 0 }, uNight: { value: 0 }, uDisc: { value: 1 }, uHead: { value: 0 }, uIllum: { value: 0.5 }, uFlash: { value: 0 }, uHaze: { value: 0 }, uUrban: { value: 0 } };
    const mk = (u) => new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
      vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }', fragmentShader: domeFrag });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), mk(this.u)); this.dome.frustumCulled = false; this.dome.renderOrder = 10; /* last: it only fills what nothing else covers */ scene.add(this.dome);
    this.envScene = new THREE.Scene(); const eu = { ...this.u, uDisc: { value: 0 } }; const ed = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), mk(eu)); ed.frustumCulled = false; ed.renderOrder = 10; this.envScene.add(ed);
    // Strips of light that slide across black paint at night, as street lamps would.
    this.strips = new THREE.MeshBasicMaterial({ color: 0x000000 });
    for (const x of [-5, 5]) for (const z of [-7, -2, 3, 8]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.05, 1.3), this.strips); m.position.set(x, 5.2, z); this.envScene.add(m); }
    this.pmrem = new THREE.PMREMGenerator(renderer); this.scene = scene; this.envT = 0;
    this.sun = new THREE.DirectionalLight(0xffffff, 1); this.sun.castShadow = true; const c = this.sun.shadow.camera; c.left = -34; c.right = 34; c.top = 44; c.bottom = -30; c.near = 1; c.far = 190;
    this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.035; scene.add(this.sun, this.sun.target);
    scene.fog = new THREE.FogExp2(0xffffff, 0.001); this.cover = 0.2; this.vis = 20000; this.urban = 0; this.flash = 0; this.exposure = 1; this.haze = 1; this.ready = false; this.mix = 0;
  }
  dir(az, el, heading, out) { const r = az - heading; return out.set(Math.sin(r) * Math.cos(el), Math.sin(el), -Math.cos(r) * Math.cos(el)); }
  async #load(name) {
    const t = await this.loader.loadAsync(skyUrl(name)); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; return t;
  }
  /** Load the sky that fits and fade to it; only two are ever held in memory. */
  async #want(name) {
    if (this.busy || name === this.name) return; this.busy = true;
    try { const t = await this.#load(name); if (this.u.uB.value !== this.blank) { this.u.uA.value.dispose?.(); this.u.uA.value = this.u.uB.value; this.a = this.b; this.mix = 0; } else { this.u.uA.value = t; this.a = name; this.mix = 1; } this.u.uB.value = t; this.b = this.name = name; this.envT = 0; if (this.jump) this.mix = 1; } finally { this.busy = false; }
  }
  #place(name, el, v) { const m = this.meta[name ?? 'clear'], pe = clamp(m.el / 90, 0.05, 0.6), re = clamp(el / (Math.PI / 2), pe / 1.5, Math.min(pe * 1.6, 0.85)); v.set(m.sunU, pe, re, 0); return m; }
  update(dt, t, { sun, moon, heading, cover, vis, wind, thunder }) {
    const k = this.ready ? 0.5 : 1e3; this.cover = damp(this.cover, cover, k, dt); this.vis = damp(this.vis, vis, k, dt); this.haze = lerp(1, 9, smooth(14000, 2500, this.vis)); this.jump = !this.ready || this.cover !== this.cover;
    const u = this.u, el = sun.el, cov = this.cover, deg = el * DEG; this.#want(pickSky(deg, cover)); this.mix = Math.min(1, this.mix + dt / 6); u.uMix.value = smooth(0, 1, this.mix);
    const ma = this.#place(this.a, el, u.uPA.value), mb = this.#place(this.b, el, u.uPB.value), avg = (q) => [0, 1, 2].map((i) => lerp(ma[q][i], mb[q][i], u.uMix.value));
    this.dir(sun.az, el, heading, u.uSun.value); this.dir(moon.az, moon.el, heading, u.uMoon.value);
    const night = smooth(0.0, -0.16, el), tint = sunTint(el, this.haze); this.night = night; this.dark = Math.max(smooth(0.1, -0.05, el), 0.65 * smooth(0.75, 1, cov) * smooth(0.5, 0.1, el), smooth(1200, 200, this.vis) * 0.8);
    if (thunder && Math.random() < dt * 0.14) this.flash = 1; this.flash = Math.max(0, this.flash - dt * 3.2); const fl = this.flash * (Math.sin(t * 60) > -0.3 ? 1 : 0.2);
    const wet = smooth(0.8, 1, cov), gain = skyGain(deg) * lerp(1, 0.72, wet), cool = smooth(4, -6, deg); u.uGain.value = gain; u.uTint.value.set(lerp(1, 0.8, cool), lerp(1, 0.9, cool), lerp(1, 1.12, cool));
    const tn = u.uTint.value.toArray(), hz = avg('hz').map((x, i) => x * gain * tn[i]), amb = avg('zen').map((x, i) => x * gain * tn[i]), grey = (amb[0] + amb[1] + amb[2]) / 3;
    u.uSunCol.value.set(tint[0] * 1.35, tint[1] * 1.35, tint[2] * 1.35); u.uGlow.value.set(0.05, 0.030, 0.014).multiplyScalar(lerp(0.12, 0.8, this.urban));
    const haze = smooth(9000, 400, this.vis), f = u.uFog.value; f.set(...hz.map((h, i) => lerp(h * 0.9, grey * 1.35, clamp(cov * 0.3 + haze * 0.5)) + [0.0016, 0.0024, 0.0046][i] * night));
    f.addScaledVector(u.uGlow.value, night * lerp(0.25, 0.5, haze)); u.uHaze.value = haze;
    const sc = this.scene; sc.fog.color.setRGB(f.x, f.y, f.z); sc.fog.density = clamp(1.7 / this.vis, 0.00045, 0.03);
    const gl = tint[0] * Math.max(Math.sin(el), 0) * 0.3 * (1 - 0.8 * wet) + grey * 0.35; u.uGround.value.set(0.34, 0.33, 0.24).multiplyScalar(gl).addScalar(0.0006);
    u.uCover.value = cov; u.uTime.value = t; u.uNight.value = night; u.uHead.value = heading; u.uIllum.value = moon.illum; u.uFlash.value = fl; u.uUrban.value = this.urban;
    // Key light: the sun, handing over to the moon after dusk.
    const day = el > -0.03, src = day ? u.uSun.value : u.uMoon.value, block = 1 - 0.95 * smooth(0.5, 0.95, cov);
    if (day) this.sun.color.setRGB(...tint.map((x) => x / Math.max(...tint, 1e-4))); else this.sun.color.setRGB(0.6, 0.72, 1);
    this.sun.intensity = day ? 5.2 * Math.max(...tint) * block * lerp(1, 0.25, haze) : 0.10 * moon.illum * smooth(0, 0.3, moon.el) * block;
    const q = src.clone(); q.y = Math.max(q.y, 0.07); q.normalize(); this.sun.position.copy(q).multiplyScalar(95); this.sun.target.position.set(0, 0, -6); this.sun.position.z -= 6;
    this.exposure = damp(this.exposure, lerp(lerp(1.0, 1.35, smooth(0.35, 0.02, el)), 1.75, night) * lerp(1, 1.25, cov), this.ready ? 1 : 1e3, dt);
    this.strips.color.setRGB(7, 5.4, 3.4).multiplyScalar(smooth(0.03, -0.08, el) * lerp(0.25, 1, this.urban));
    this.envT -= dt; if (this.envT <= 0 && this.b) { this.envT = fl ? 0.2 : this.mix < 1 ? 1.5 : 12; const old = this.env; this.env = this.pmrem.fromScene(this.envScene, 0.012, 0.1, 50); sc.environment = this.env.texture; sc.environmentIntensity = lerp(1, 1.5, night); old?.dispose(); }
    this.ready = true;
  }
}

/** Additive light sprites and pools of light on the asphalt, rebuilt every frame. */
export class Glows {
  constructor(scene) {
    const N = 420; this.N = N; this.n = 0; this.P = new Float32Array(N * 3); this.C = new Float32Array(N * 3); this.S = new Float32Array(N);
    const g = (this.g = new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(this.P, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.C, 3)); g.setAttribute('size', new THREE.BufferAttribute(this.S, 1));
    this.u = { uH: { value: 720 }, uFogD: { value: 0 } };
    this.pts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: 'attribute vec3 color; attribute float size; varying vec3 vC; uniform float uH,uFogD; void main(){ vec4 m=modelViewMatrix*vec4(position,1.); m.xyz*=1.-.35/max(-m.z,1.); gl_Position=projectionMatrix*m; float d=-m.z; gl_PointSize=clamp(size*uH*projectionMatrix[1][1]*.5/d*(1.+d*.012),2.,uH*.22); vC=color*exp(-d*uFogD*.7)*smoothstep(.5,4.,d); }',
      fragmentShader: 'varying vec3 vC; void main(){ vec2 p=gl_PointCoord*2.-1.; float r=length(p); float a=exp(-r*r*7.)*.55+exp(-r*r*70.)*1.6; a+=.07*exp(-abs(p.y)*26.)*(1.-abs(p.x)); gl_FragColor=vec4(vC*a*smoothstep(1.,.6,r),1.); }' }));
    this.pts.frustumCulled = false; this.pts.renderOrder = 20; scene.add(this.pts);
    const M = (this.M = 220); this.m = 0; this.pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: 'varying vec2 vU; varying vec3 vC; varying float vZ; void main(){ vU=uv*2.-1.; vC=instanceColor; vec4 m=modelViewMatrix*instanceMatrix*vec4(position,1.); vZ=-m.z; gl_Position=projectionMatrix*m; }',
      fragmentShader: 'varying vec2 vU; varying vec3 vC; varying float vZ; void main(){ float r=length(vU); float a=pow(max(0.,1.-r),1.7); gl_FragColor=vec4(vC*a*exp(-vZ*.004),1.); }' }), M);
    this.pools.setColorAt(0, new THREE.Color()); this.pools.frustumCulled = false; this.pools.renderOrder = 5; scene.add(this.pools); this.o = new THREE.Object3D(); this.c = new THREE.Color();
  }
  begin() { this.n = this.m = 0; }
  add(x, y, z, r, g, b, s) { const i = this.n; if (i >= this.N) return; this.n++; this.P.set([x, y, z], i * 3); this.C.set([r, g, b], i * 3); this.S[i] = s; }
  pool(x, z, yaw, w, l, r, g, b) { const i = this.m; if (i >= this.M) return; this.m++; const o = this.o; o.position.set(x, 0.03 + i * 0.00004, z); o.rotation.set(0, yaw, 0); o.scale.set(w, 1, l); o.updateMatrix(); this.pools.setMatrixAt(i, o.matrix); this.pools.setColorAt(i, this.c.setRGB(r, g, b)); }
  end(h, fog) { this.u.uH.value = h; this.u.uFogD.value = fog; this.g.setDrawRange(0, this.n); for (const a of Object.values(this.g.attributes)) a.needsUpdate = true; this.pools.count = this.m; this.pools.instanceMatrix.needsUpdate = this.pools.instanceColor.needsUpdate = true; }
}

export class Rain {
  constructor(scene, n = 2600) {
    const P = new Float32Array(n * 6), E = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const a = [Math.random(), Math.random(), Math.random()]; P.set([...a, ...a], i * 6); E[i * 2 + 1] = 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('e', new THREE.BufferAttribute(E, 1)); this.n = n;
    this.u = { uOff: { value: new THREE.Vector3() }, uV: { value: new THREE.Vector3() }, uCol: { value: new THREE.Vector3() }, uA: { value: 0 } }; this.off = new THREE.Vector3();
    this.m = new THREE.LineSegments(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, toneMapped: false,
      vertexShader: 'attribute float e; uniform vec3 uOff,uV; varying float vA; void main(){ vec3 B=vec3(36.,15.,44.); vec3 p=mod(position*B+uOff,B)-vec3(18.,0.,34.); p+=uV*e*.028; vec4 m=modelViewMatrix*vec4(p,1.); vA=smoothstep(1.,5.,-m.z)*(1.-e*.8); gl_Position=projectionMatrix*m; }',
      fragmentShader: 'uniform vec3 uCol; uniform float uA; varying float vA; void main(){ gl_FragColor=vec4(uCol,vA*uA); }' })); this.m.frustumCulled = false; this.m.renderOrder = 30; scene.add(this.m);
  }
  update(dt, mm, speed, wind, fog, night) {
    this.m.visible = mm > 0.03; if (!this.m.visible) return; const v = this.u.uV.value.set(wind * 0.3, -9.5, speed * 0.9); this.off.addScaledVector(v, dt); this.off.set(this.off.x % 36, this.off.y % 15, this.off.z % 44); this.u.uOff.value.copy(this.off).addScalar(4400);
    const g = lerp(1, 5, night); this.u.uCol.value.set(fog.r * g + 0.05, fog.g * g + 0.05, fog.b * g + 0.055); this.u.uA.value = clamp(0.18 + mm * 0.07, 0, 0.5); this.m.geometry.setDrawRange(0, 2 * Math.floor(this.n * clamp(0.2 + mm / 6)));
  }
}
