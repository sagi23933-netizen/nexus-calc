import * as THREE from 'three';
import { clamp, damp, lerp } from './util.js';

export const DS = 5, BEHIND = 16, AHEAD = 140, COUNT = BEHIND + AHEAD + 1;
const LANE = 3.6, WRAP = 1200;

/** Road centre line. The player's car is always at the origin facing -Z; the road moves and bends around it. */
export class Road {
  constructor(noise, tex) {
    this.tex = tex;
    this.s = 0; this.curv = new Map(); this.liveCurv = 0;
    this.lanes = 3; this.median = 1.6; this.shoulder = 2.8; this.urban = 0.3; this.egoLane = 1; this.egoLat = 7;
    this.px = new Float32Array(COUNT); this.pz = new Float32Array(COUNT); this.ph = new Float32Array(COUNT);
    this.uniforms = {
      uLanes: { value: 3 }, uMedian: { value: 1.6 }, uShoulder: { value: 2.8 }, uWet: { value: 0 }, uFine: { value: 1 }, uUrban: { value: 0.3 },
      uRefl: { value: null }, uReflMat: { value: new THREE.Matrix4() }, uReflOn: { value: 0 }, uNoise: { value: noise }, uTime: { value: 0 }, uRain: { value: 0 },
      uAsph: { value: tex.asphalt }, uAsphN: { value: tex.asphalt_n }, uPav: { value: tex.pavers }, uPavN: { value: tex.pavers_n }, uGrav: { value: tex.gravel }, uDry: { value: tex.dry },
    };
    this.group = new THREE.Group();
    this.#buildRoad(); this.#buildRails();
  }
  /** Curvature (1/m, positive = right bend) at absolute distance s. Falls back to live steering when no map is known. */
  curvature(i) {
    const c = this.curv.get(i);
    if (c !== undefined) return c;
    const d = i * DS - this.s;
    return d < 90 ? this.liveCurv : this.liveCurv * Math.exp(-(d - 90) / 60);
  }
  /** Feed real map curvature: samples every DS metres, starting at the car. */
  setGeometry(samples) {
    const i0 = Math.round(this.s / DS);
    samples.forEach((c, k) => {
      const old = this.curv.get(i0 + k);
      this.curv.set(i0 + k, old === undefined || k > 30 ? c : lerp(old, c, 0.35));
    });
  }
  clearGeometry() { this.curv.clear(); }
  laneCenter(lane, dir = 1) { return dir * (this.median + 0.5 + (lane + 0.5) * LANE); }
  /** The lane our car takes up; none while it is parked on the shoulder. */
  get taken() { return this.pulled ? -1 : this.egoLane; }
  get rightEdge() { return this.median + 0.5 + this.lanes * LANE; }

  configure({ lanes, divided, urban, shoulder }) {
    if (lanes) this.lanes = clamp(Math.round(lanes), 1, 5);
    this.targetMedian = divided ? (urban ? 1.1 : 1.6) : 0.12;
    this.targetUrban = urban ? 1 : 0; this.targetShoulder = shoulder ?? (urban ? 0.6 : 2.8);
  }
  update(ds, dt) {
    this.s += ds;
    this.median = damp(this.median, this.targetMedian ?? this.median, 0.6, dt);
    this.urban = damp(this.urban, this.targetUrban ?? this.urban, 0.4, dt);
    this.shoulder = damp(this.shoulder, this.targetShoulder ?? this.shoulder, 0.6, dt);
    this.egoLane = clamp(this.egoLane, 0, this.lanes - 1);
    this.egoLat = damp(this.egoLat, this.pulled ? this.rightEdge + 1.35 : this.laneCenter(this.egoLane), 0.9, dt);
    const base = Math.floor(this.s / DS), frac = this.s / DS - base;
    this.base = base - BEHIND;
    for (const k of this.curv.keys()) if (k < this.base - 4) this.curv.delete(k);
    // Integrate heading forwards and backwards from the car.
    let h = 0, x = -this.egoLat, z = 0;
    const put = (i) => { this.px[i] = x; this.pz[i] = z; this.ph[i] = h; };
    for (let i = BEHIND + 1; i < COUNT; i++) {
      const L = i === BEHIND + 1 ? (1 - frac) * DS : DS, dh = this.curvature(this.base + i) * L;
      h += dh / 2; x += Math.sin(h) * L; z -= Math.cos(h) * L; h += dh / 2; put(i);
    }
    h = 0; x = -this.egoLat; z = 0;
    for (let i = BEHIND; i >= 0; i--) {
      const L = i === BEHIND ? frac * DS : DS, dh = this.curvature(this.base + i) * L;
      h -= dh / 2; x -= Math.sin(h) * L; z += Math.cos(h) * L; h -= dh / 2; put(i);
    }
    const u = this.uniforms;
    u.uLanes.value = this.lanes; u.uMedian.value = this.median; u.uShoulder.value = this.shoulder; u.uUrban.value = this.urban;
    this.#updateStrips();
  }
  /** World position for absolute distance s and lateral offset (positive right). */
  at(s, lat, out) {
    const f = clamp(s / DS - this.base, 0, COUNT - 1.001), i = Math.floor(f), t = f - i;
    const h = lerp(this.ph[i], this.ph[i + 1], t);
    out.x = lerp(this.px[i], this.px[i + 1], t) + Math.cos(h) * lat;
    out.z = lerp(this.pz[i], this.pz[i + 1], t) + Math.sin(h) * lat;
    out.h = h; return out;
  }
  #strip(cols, material) {
    const g = new THREE.BufferGeometry(), n = COUNT * cols, idx = [];
    for (const [k, sz] of [['position', 3], ['normal', 3], ['uv', 2]]) {
      g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * sz), sz).setUsage(THREE.DynamicDrawUsage));
    }
    for (let i = 0; i < COUNT - 1; i++) for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j, b = a + cols; idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    g.setIndex(idx);
    const m = new THREE.Mesh(g, material); m.frustumCulled = false; m.receiveShadow = true;
    this.group.add(m); return m;
  }
  #fill(mesh, profile) { // profile(j) -> [lat, y, nLat, nY]
    const g = mesh.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv.array;
    const cols = P.length / 3 / COUNT, rows = [];
    for (let j = 0; j < cols; j++) rows.push(profile(j));
    const s0 = ((this.base * DS) % WRAP + WRAP) % WRAP;
    for (let i = 0, k = 0; i < COUNT; i++) {
      const c = Math.cos(this.ph[i]), sn = Math.sin(this.ph[i]);
      for (let j = 0; j < cols; j++, k++) {
        const [lat, y, nl, ny] = rows[j];
        P[k * 3] = this.px[i] + c * lat; P[k * 3 + 1] = y; P[k * 3 + 2] = this.pz[i] + sn * lat;
        N[k * 3] = c * nl; N[k * 3 + 1] = ny; N[k * 3 + 2] = sn * nl;
        U[k * 2] = lat; U[k * 2 + 1] = s0 + i * DS;
      }
    }
    for (const k of ['position', 'normal', 'uv']) g.attributes[k].needsUpdate = true;
  }
  #buildRoad() {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
    mat.defines = { USE_UV: '' };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uniforms);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRoad; varying vec3 vWP;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvRoad = uv; vWP = (modelMatrix * vec4(transformed,1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vRoad; varying vec3 vWP;
        uniform float uFine,uLanes,uMedian,uShoulder,uWet,uUrban,uReflOn,uTime,uRain; uniform sampler2D uRefl,uNoise,uAsph,uAsphN,uPav,uPavN,uGrav,uDry; uniform mat4 uReflMat;
        float gWet, gPud;
        float line(float x,float c,float w){ float a=fwidth(x); return 1.-smoothstep(w*.5-a*.5,w*.5+a,abs(x-c)); }
        float dash(float v,float on,float per){ float m=mod(v,per), a=fwidth(v); if(a>per*.5) return on/per; return smoothstep(0.,a,m)*(1.-smoothstep(on-a*.5,on+a,m)); }`)
        .replace('#include <color_fragment>', `
        float ax=abs(vRoad.x), inner=uMedian+.5, lx=ax-inner, W=uLanes*3.6, outer=W+uShoulder;
        float n1=texture2D(uNoise,vRoad*.1).r, n2=texture2D(uNoise,vRoad*1.7).g, n3=texture2D(uNoise,vec2(vRoad.x*.9,vRoad.y*.02)).b;
        // Photographed asphalt at two scales, rotated against each other so that it never visibly repeats.
        vec2 ua=vRoad*.27, ub=mat2(.829,-.559,.559,.829)*vRoad*.083; vec3 pa=texture2D(uAsph,ua).rgb/.098, pb=texture2D(uAsph,ub).rgb/.098; float dist=length(vWP), fa=smoothstep(18.,70.,dist);
        float patchy=texture2D(uNoise,vRoad*vec2(.03,.011)).r; vec3 asphalt=vec3(.094,.095,.098)*mix(pa,vec3(1.),fa*.6)*mix(vec3(1.),pb,.45)*(.80+.42*patchy);
        float inLane=fract(lx/3.6)-.5; // polished wheel tracks and the oil stripe between them
        float track=exp(-pow((abs(inLane)-.24)*9.,2.)); asphalt*=1.+.14*track*(.4+n3); asphalt*=1.-.20*exp(-pow(inLane*8.,2.))*(.5+n3);
        // Repairs: rectangular patches with tarred edges, sealed cracks and the joint between paving passes.
        vec2 pc=vec2(floor(lx/3.6),floor(vRoad.y/23.)); float ph1=fract(sin(dot(pc,vec2(17.3,61.7)))*43758.5), ph2=fract(ph1*57.3); vec2 pq=vec2(fract(lx/3.6),fract(vRoad.y/23.)); vec2 lo=vec2(.08+.3*ph2,.1+.3*ph1), hi=vec2(.62+.3*ph1,.35+.5*ph2);
        vec2 dq=max(lo-pq,pq-hi)*vec2(3.6,23.); float pd=max(dq.x,dq.y); float pon=step(.80,ph1); asphalt*=mix(1.,.70,pon*smoothstep(.02,-.02,pd)); asphalt*=1.-.55*pon*smoothstep(.07,.02,abs(pd))*(1.-fa);
        float crack=0., skid=0.; if(uFine>.5){ crack=smoothstep(.007,.0,abs(texture2D(uNoise,vRoad*.045).a-.5))*smoothstep(.60,.68,n1); asphalt*=1.-.38*crack*(1.-smoothstep(25.,60.,dist));
        skid=smoothstep(.62,.72,texture2D(uNoise,vec2(floor(lx/1.8)*.37,vRoad.y*.008)).g)*exp(-pow((abs(inLane)-.24)*18.,2.)); asphalt*=1.-.35*skid; }
        float wear=clamp(.62+.45*smoothstep(.2,.6,n2)-.5*smoothstep(1.35,1.9,pa.g)*(1.-fa)-.25*track*n1,0.,1.);
        float inRoad=step(0.,lx)*step(lx,W);
        float lid=lx/3.6, k=floor(lid+.5);
        float lanes=(k>.5&&k<uLanes-.5)?line(lx,k*3.6,.15)*dash(vRoad.y,mix(3.,2.,uUrban),mix(12.,6.,uUrban)):0.;
        float edgeL=line(lx,-.12,.16)*step(.3,uMedian);
        float center=(uMedian<.3)?line(vRoad.x,0.,.15):0.;
        float edgeR=line(lx,W+.12,.17);
        vec3 col=mix(asphalt,vec3(.66),max(max(lanes,edgeL),center)*wear);
        col=mix(col,mix(vec3(.62,.38,.035),vec3(.6),uUrban),edgeR*wear); // Israeli yellow shoulder line
        float pave=smoothstep(outer,outer+.03,lx)*uUrban;             // sidewalk tiles
        if(uUrban>.01) col=mix(col,mix(texture2D(uPav,vRoad*.7).rgb*2.1,vec3(.24,.22,.19),fa*.5)*(.85+.3*n1),pave);
        float gravel=smoothstep(outer,outer+.5,lx)*(1.-uUrban); if(gravel>.0){ vec3 gv=mix(texture2D(uGrav,vRoad*.55).rgb*vec3(2.6,3.1,3.6),texture2D(uDry,vRoad*.3).rgb*vec3(.45,.5,.5),smoothstep(.35,.65,n1)); col=mix(col,gv,gravel); }
        float med=(1.-smoothstep(uMedian-.05,uMedian,ax))*step(.3,uMedian); col=mix(col,vec3(.2,.19,.175)*(.8+.4*n1),med);
        gPud=uWet<.01?0.:smoothstep(.50,.66,texture2D(uNoise,vRoad*.05+.31).r+.10*track)*smoothstep(.25,.9,uWet);
        gWet=uWet*(1.-.5*gravel); 
        col*=1.-.52*gWet;
        diffuseColor.rgb=col;`)
        .replace('#include <roughnessmap_fragment>', `vec3 an=texture2D(uAsphN,ua).rgb; float roughnessFactor=mix(mix(.72+.25*an.b-.12*track,.95,max(pave,gravel)),.34,gWet); roughnessFactor=mix(roughnessFactor,.05,gPud);`)
        .replace('#include <normal_fragment_maps>', `
        float near=1.-smoothstep(10.,55.,length(vWP));
        vec2 pn=texture2D(uPavN,vRoad*.7).rg; vec2 gr=mix((an.rg-.5)*1.25,(pn-.5)*1.3,pave)*mix(near,1.,.15)*(1.-.55*gWet)*(1.-gPud);
        if(uRain>.01){ vec2 rp=vRoad*3.; vec2 cell=floor(rp); float hh=fract(sin(dot(cell,vec2(12.9,78.2)))*43758.5);
        float ph=fract(uTime*1.6+hh); vec2 dd=fract(rp)-.5; float rr=length(dd);
        gr+=dd/max(rr,.02)*sin((rr-ph*.5)*50.)*exp(-abs(rr-ph*.5)*16.)*(1.-ph)*uRain*.35*near*(.25+gPud); }
        vec3 wn=normalize(vec3(gr.x,1.,gr.y)); normal=normalize((viewMatrix*vec4(wn,0.)).xyz);`)
        .replace('#include <opaque_fragment>', `
        if(uReflOn>.5){
          vec4 rc=uReflMat*vec4(vWP,1.); vec2 ruv=rc.xy/rc.w; float shine=mix(.05,1.,gWet);
          float f=mix(.03,1.,pow(1.-clamp(dot(normalize(cameraPosition-vWP),vec3(0.,1.,0.)),0.,1.),4.2));
          vec2 ds=gr*mix(.16,.05,gPud); float spread=mix(.055,.006,gPud); vec3 acc=vec3(0.); float w=0.;
          for(int i=0;i<7;i++){ float t=float(i)/6.-.5; float q=exp(-t*t*5.);
            acc+=min(textureLod(uRefl,ruv+ds+vec2((n2-.5)*spread*.5,t*spread*2.),mix(3.2,.4,gPud)).rgb,vec3(9.))*q; w+=q; }
          outgoingLight=mix(outgoingLight,acc/w,clamp(f*shine*mix(.72,1.,gPud),0.,.92));
        }
        #include <opaque_fragment>`);
    };
    this.cols = 25; this.mesh = this.#strip(this.cols, mat);
  }
  #buildRails() {
    const steel = new THREE.MeshStandardMaterial({ color: 0xa5a6a4, metalness: 0.3, roughness: 0.6, envMapIntensity: 0.6, side: THREE.DoubleSide });
    const concrete = new THREE.MeshStandardMaterial({ color: 0xc9c6bf, roughness: 0.92, side: THREE.DoubleSide, map: this.tex.concrete });
    concrete.onBeforeCompile = (sh) => { sh.uniforms.uNoise = this.uniforms.uNoise; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vR;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvR=vec3(uv,position.y); vMapUv=vec2(uv.y*.33,(position.y+uv.x*.6)*.5);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vR; uniform sampler2D uNoise;').replace('#include <map_fragment>', `#include <map_fragment>
        float jt=abs(fract(vR.y/6.)-.5)*6.; diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.33))),diffuseColor.rgb,.5)*(1.-.7*smoothstep(.025,.01,jt)); // joints, drips and tyre scuffs
        float drip=texture2D(uNoise,vec2(vR.y*.6,vR.z*.05)).r; diffuseColor.rgb*=.62+.5*drip; diffuseColor.rgb*=mix(.55,1.,smoothstep(0.,.35,vR.z+texture2D(uNoise,vR.yy*vec2(.2,.0)).g*.2));`); };
    this.rail = this.#strip(7, steel); this.railL = this.#strip(7, steel); this.jersey = this.#strip(6, concrete);
    this.rail.castShadow = false; this.jersey.castShadow = true;
    this.curbR = this.#strip(3, concrete);
  }
  #updateStrips() {
    const half = this.rightEdge + this.shoulder + lerp(2.2, 4.2, this.urban);
    this.half = half;
    this.#fill(this.mesh, (j) => [lerp(-half, half, j / (this.cols - 1)), 0, 0, 1]);
    const edge = this.rightEdge + this.shoulder;
    // Steel W-beam beside the shoulder on open roads; sinks away in town.
    const sink = this.urban > 0.25 ? -1.2 : 0, X = edge + 0.55;
    const W = [[0.02, 0.42], [-0.06, 0.48], [-0.06, 0.54], [0.02, 0.6], [-0.06, 0.66], [-0.06, 0.72], [0.02, 0.78]];
    this.#fill(this.rail, (j) => [X + W[j][0], W[j][1] + sink, -0.95, 0.3]); this.rail.visible = this.railL.visible = !sink; this.railL.visible &&= this.median > 0.5;
    if (this.railL.visible) this.#fill(this.railL, (j) => [-X - W[j][0], W[j][1], 0.95, 0.3]);
    const m = this.median, tall = m > 0.5 ? 1 : 0, hgt = lerp(0.95, 0.2, this.urban) * tall, b = lerp(0.3, m, this.urban), t = lerp(0.09, m - 0.05, this.urban);
    const J = [[-b, 0, -1, 0.2], [-t - 0.02, hgt * 0.4, -1, 0.3], [-t, hgt, -0.5, 0.9], [t, hgt, 0.5, 0.9], [t + 0.02, hgt * 0.4, 1, 0.3], [b, 0, 1, 0.2]];
    this.#fill(this.jersey, (j) => J[j]); this.jersey.visible = tall > 0;
    const c = 0.16 * this.urban;
    this.#fill(this.curbR, (j) => [[edge, c * 0, -1, 0.1], [edge + 0.02, c, -0.6, 0.8], [edge + 0.22, c, 0, 1]][j]);
    this.curbR.visible = this.urban > 0.1;
  }
}
