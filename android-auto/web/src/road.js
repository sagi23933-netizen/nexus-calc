import * as THREE from 'three';
import { CELL } from './line.js';
import { clamp, damp, lerp } from './util.js';

export const DS = 5, BEHIND = 16, AHEAD = 140, COUNT = BEHIND + AHEAD + 1;
const LANE = 3.6, WRAP = 1200, row = () => new Float32Array(COUNT), L0 = {}, OUT = new Float32Array(128);
const pt = (j, lat, y, nl, ny) => { j *= 4; OUT[j] = lat; OUT[j + 1] = y; OUT[j + 2] = nl; OUT[j + 3] = ny; };

/** Road centre line. The player's car is always at the origin facing -Z; the road moves and bends around it. */
export class Road {
  constructor(noise, tex) {
    this.tex = tex;
    this.s = 0; this.curv = new Map(); this.liveCurv = 0;
    this.lanes = 3; this.median = 1.6; this.shoulder = 2.8; this.urban = 0.3; this.egoLane = 1; this.egoLat = 7;
    this.px = row(); this.pz = row(); this.ph = row(); this.left = 3;
    /* The road's shape at every row: lanes on our side and on the other, median, shoulder, town or country, an open side street on the right or left. */
    this.rL = row(); this.rO = row(); this.rM = row(); this.rS = row(); this.rU = row(); this.gR = row(); this.gL = row(); this.kR = row(); this.kL = row(); this.hR = row(); this.hL = row();
    this.line = null; this.d = 0; this.cc = 0; this.heading = 0;
    this.uniforms = {
      uWet: { value: 0 }, uFine: { value: 1 },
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

  /** Lateral middle of a lane at distance s; a lane that has ended merges into the last one. */
  laneAt(s, lane, dir = 1) { const f = this.#f(s), i = Math.round(f), n = (dir > 0 ? this.rL : this.rO)[i]; return dir * (lerp(this.rM[Math.floor(f)], this.rM[Math.floor(f) + 1], f % 1) + 0.5 + (clamp(lane, 0, Math.max(0, n - 1)) + 0.5) * LANE); }
  /** Distance from the centre line to the kerb, and to the outer edge of the pavement, on one side. */
  kerb(s, side) { const f = this.#f(s), i = Math.floor(f), a = side > 0 ? this.kR : this.kL; return lerp(a[i], a[i + 1], f - i); }
  edge(s, side) { const f = this.#f(s), i = Math.floor(f), a = side > 0 ? this.hR : this.hL; return lerp(a[i], a[i + 1], f - i); }
  gap(s, side) { const i = Math.round(this.#f(s)); return (side > 0 ? this.gR : this.gL)[i] > 0.3; }
  medianAt(s) { return this.rM[Math.round(this.#f(s))]; }
  urbanAt(s) { return this.rU[Math.round(this.#f(s))]; }
  lanesAt(s, dir = 1) { return Math.round((dir > 0 ? this.rL : this.rO)[Math.round(this.#f(s))]); }
  #f(s) { return clamp(s / DS - this.base, 0, COUNT - 1.001); }

  configure({ lanes, left, divided, median, urban, shoulder }) {
    if (lanes) this.lanes = clamp(Math.round(lanes), 1, 5); this.left = left ?? this.lanes;
    this.targetMedian = median ?? (divided ? (urban ? 1.1 : 1.6) : 0.12);
    this.targetUrban = urban ? 1 : 0; this.targetShoulder = shoulder ?? (urban ? 0.6 : 2.8);
  }
  /** Follow a real road from distance d on; null = an open road that bends with the steering. */
  follow(line, d = 0) { this.line = line; this.d = d; }
  update(ds, dt) {
    this.s += ds;
    this.median = damp(this.median, this.targetMedian ?? this.median, this.line ? 3 : 0.6, dt);
    this.urban = damp(this.urban, this.targetUrban ?? this.urban, 0.4, dt);
    this.shoulder = damp(this.shoulder, this.targetShoulder ?? this.shoulder, this.line ? 3 : 0.6, dt);
    this.egoLane = clamp(this.egoLane, 0, this.lanes - 1);
    this.egoLat = damp(this.egoLat, this.pulled ? this.rightEdge + 1.35 : this.laneCenter(this.egoLane), 0.9, dt);
    const base = Math.floor(this.s / DS), frac = this.s / DS - base;
    this.base = base - BEHIND;
    if (this.line) this.#real(); else {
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
      this.rL.fill(this.lanes); this.rO.fill(this.left); this.rM.fill(this.median); this.rS.fill(this.shoulder); this.rU.fill(this.urban); this.gR.fill(0); this.gL.fill(0);
    }
    for (let i = 0; i < COUNT; i++) { const m = this.rM[i] + 0.5, v = lerp(2.2, 4.2, this.rU[i]); this.kR[i] = m + this.rL[i] * LANE + this.rS[i]; this.kL[i] = this.rO[i] < 0.05 ? m + 0.3 : m + this.rO[i] * LANE + this.rS[i]; this.hR[i] = this.kR[i] + v; this.hL[i] = this.kL[i] + v; }
    this.half = this.rightEdge + this.shoulder + lerp(2.2, 4.2, this.urban); this.#updateStrips();
  }
  /** Rows taken from the map, seen from the driver's seat. */
  #real() {
    const { line, d } = this, me = line.at(d, L0), c = Math.cos(me.h), s = Math.sin(me.h), here = this.#mix(d); this.heading = me.h; this.cc = here?.cc ?? 0; const off = this.egoLat - this.cc, ox = me.x + c * off, oy = me.y - s * off, h0 = me.h, back = (this.base * DS - this.s);
    for (let i = 0; i < COUNT; i++) {
      const at = d + back + i * DS, q = line.at(at, L0), m = this.#mix(at) ?? { lanes: this.lanes, left: this.left, median: this.median, shoulder: this.shoulder, urb: this.urban, cc: this.cc }, h = q.h - h0, x = q.x - m.cc * Math.cos(q.h) - ox, y = q.y + m.cc * Math.sin(q.h) - oy;
      this.px[i] = x * c - y * s; this.pz[i] = -(x * s + y * c); this.ph[i] = h; this.rL[i] = m.lanes; this.rO[i] = m.left; this.rM[i] = m.median; this.rS[i] = this.pulled ? Math.max(m.shoulder, 2.8) : m.shoulder; this.rU[i] = m.urb; let r = 0, l = 0;
      for (const g of line.open) { const k = clamp((g.w + 3 - Math.abs(at - g.d)) / 3); if (k > 0) { if (g.side >= 0) r = Math.max(r, k); if (g.side <= 0) l = Math.max(l, k); } } this.gR[i] = r; this.gL[i] = l;
    }
    this.place = { x: ox, y: oy, h: h0 };
  }
  /** The road's shape at distance d, blended between the surveyed cells. */
  #mix(d) {
    const f = d / CELL - 0.5, i = Math.floor(f), a = this.line.cell(i), b = this.line.cell(i + 1); if (!a || !b) return null; const t = clamp((f - i - 0.2) / 0.6), v = (k) => lerp(a[k], b[k], t);
    return { lanes: v('lanes'), left: v('left'), median: v('median'), shoulder: v('shoulder'), cc: v('cc'), urb: lerp(a.urban ? 1 : 0, b.urban ? 1 : 0, t) };
  }
  /** World position for absolute distance s and lateral offset (positive right). */
  at(s, lat, out) {
    const f = clamp(s / DS - this.base, 0, COUNT - 1.001), i = Math.floor(f), t = f - i;
    const h = lerp(this.ph[i], this.ph[i + 1], t);
    out.x = lerp(this.px[i], this.px[i + 1], t) + Math.cos(h) * lat;
    out.z = lerp(this.pz[i], this.pz[i + 1], t) + Math.sin(h) * lat;
    out.h = h; return out;
  }
  #strip(cols, material, extra) {
    const g = new THREE.BufferGeometry(), n = COUNT * cols, idx = [];
    for (const [k, sz] of [['position', 3], ['normal', 3], ['uv', 2], ...(extra ?? [])]) {
      g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * sz), sz).setUsage(THREE.DynamicDrawUsage));
    }
    for (let i = 0; i < COUNT - 1; i++) for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j, b = a + cols; idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    g.setIndex(idx);
    const m = new THREE.Mesh(g, material); m.frustumCulled = false; m.receiveShadow = true;
    this.group.add(m); return m;
  }
  #fill(mesh, profile) { // profile(row) fills in lat, y and the normal of every column
    const g = mesh.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv.array;
    const cols = P.length / 3 / COUNT, q = OUT;
    const s0 = ((this.base * DS) % WRAP + WRAP) % WRAP;
    for (let i = 0, k = 0; i < COUNT; i++) {
      const c = Math.cos(this.ph[i]), sn = Math.sin(this.ph[i]);
      profile(i);
      for (let j = 0; j < cols; j++, k++) {
        const lat = q[j * 4], y = q[j * 4 + 1], nl = q[j * 4 + 2], ny = q[j * 4 + 3];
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
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aRow; attribute vec3 aOpen; varying vec4 vRow; varying vec3 vOpen; varying vec2 vRoad; varying vec3 vWP;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvRoad = uv; vRow = aRow; vOpen = aOpen; vWP = (modelMatrix * vec4(transformed,1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vRoad; varying vec3 vWP; varying vec4 vRow; varying vec3 vOpen;
        uniform float uFine,uWet,uReflOn,uTime,uRain; uniform sampler2D uRefl,uNoise,uAsph,uAsphN,uPav,uPavN,uGrav,uDry; uniform mat4 uReflMat;
        float gWet, gPud;
        float line(float x,float c,float w){ float a=fwidth(x); return 1.-smoothstep(w*.5-a*.5,w*.5+a,abs(x-c)); }
        float dash(float v,float on,float per){ float m=mod(v,per), a=fwidth(v); if(a>per*.5) return on/per; return smoothstep(0.,a,m)*(1.-smoothstep(on-a*.5,on+a,m)); }`)
        .replace('#include <color_fragment>', `
        float uLanes=vRoad.x<0.?vRow.y:vRow.x, uMedian=vRow.z, uUrban=vOpen.x, mouth=vRoad.x<0.?vOpen.z:vOpen.y, none=step(uLanes,.3), marks=1.-.96*max(none,mouth);
        float ax=abs(vRoad.x), inner=uMedian+.5, lx=ax-inner, W=uLanes*3.6, outer=W+mix(vRow.w,.3,none);
        float n1=texture2D(uNoise,vRoad*.1).r, n2=texture2D(uNoise,vRoad*1.7).g, n3=texture2D(uNoise,vec2(vRoad.x*.9,vRoad.y*.02)).b;
        // Photographed asphalt at two scales, rotated against each other so that it never visibly repeats.
        vec2 ua=vRoad*.27, ub=mat2(.829,-.559,.559,.829)*vRoad*.083; vec3 pa=texture2D(uAsph,ua,-.6).rgb/.098, pb=texture2D(uAsph,ub).rgb/.098; float dist=length(vWP), fa=smoothstep(18.,70.,dist);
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
        float lanes=(k>.5&&k<uLanes-.5)?line(lx,k*3.6,.15)*dash(vRoad.y,mix(3.,2.,uUrban),mix(12.,6.,uUrban))*(1.-max(vOpen.y,vOpen.z)):0.;
        float edgeL=line(lx,-.12,.16)*step(.3,uMedian)*(1.-none);
        float center=(uMedian<.3&&vRow.y>.5)?line(vRoad.x,0.,.15)*(1.-max(vOpen.y,vOpen.z)):0.;
        float edgeR=line(lx,W+.12,.17);
        vec3 col=mix(asphalt,vec3(.66),max(max(lanes,edgeL),center)*wear);
        col=mix(col,mix(vec3(.62,.38,.035),vec3(.6),uUrban),edgeR*wear*marks); // Israeli yellow shoulder line
        float pave=smoothstep(outer,outer+.03,lx)*uUrban;             // sidewalk tiles
        if(uUrban>.01) col=mix(col,mix(texture2D(uPav,vRoad*.7,-.6).rgb*2.1,vec3(.24,.22,.19),fa*.5)*(.85+.3*n1),pave);
        float gravel=smoothstep(outer,outer+.5,lx)*(1.-uUrban); if(gravel>.0){ vec3 gv=mix(texture2D(uGrav,vRoad*.55).rgb*vec3(2.6,3.1,3.6),texture2D(uDry,vRoad*.3).rgb*vec3(.45,.5,.5),smoothstep(.35,.65,n1)); col=mix(col,gv,gravel); }
        float med=(1.-smoothstep(uMedian-.05,uMedian,ax))*step(.3,uMedian)*(1.-step(.3,vOpen.z)); col=mix(col,vec3(.2,.19,.175)*(.8+.4*n1),med);
        gPud=uWet<.01?0.:smoothstep(.50,.66,texture2D(uNoise,vRoad*.05+.31).r+.10*track)*smoothstep(.25,.9,uWet);
        gWet=uWet*(1.-.5*gravel); 
        col*=1.-.52*gWet;
        diffuseColor.rgb=col;`)
        .replace('#include <roughnessmap_fragment>', `vec3 an=texture2D(uAsphN,ua,-.5).rgb; float roughnessFactor=mix(mix(.72+.25*an.b-.12*track,.95,max(pave,gravel)),.34,gWet); roughnessFactor=mix(roughnessFactor,.05,gPud);`)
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
    this.cols = 23; this.mesh = this.#strip(this.cols, mat, [['aRow', 4], ['aOpen', 3]]);
  }
  #buildRails() {
    const steel = new THREE.MeshStandardMaterial({ color: 0xa5a6a4, metalness: 0.3, roughness: 0.6, envMapIntensity: 0.6, side: THREE.DoubleSide });
    const concrete = new THREE.MeshStandardMaterial({ color: 0xc9c6bf, roughness: 0.92, side: THREE.DoubleSide, map: this.tex.concrete });
    concrete.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, { uNoise: this.uniforms.uNoise, uSoil: { value: this.tex.soil }, uGrass: { value: this.tex.green } }); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aMid; varying float vMid; varying vec3 vR;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMid=aMid; vR=vec3(uv,position.y); vMapUv=vec2(uv.y*.33,(position.y+uv.x*.6)*.5);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vMid; varying vec3 vR; uniform sampler2D uNoise,uSoil,uGrass;').replace('#include <map_fragment>', `#include <map_fragment>
        float jt=abs(fract(vR.y/6.)-.5)*6.; diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.33))),diffuseColor.rgb,.5)*(1.-.7*smoothstep(.025,.01,jt)); // joints, drips and tyre scuffs
        float drip=texture2D(uNoise,vec2(vR.y*.6,vR.z*.05)).r; diffuseColor.rgb*=.62+.5*drip; diffuseColor.rgb*=mix(.55,1.,smoothstep(0.,.35,vR.z+texture2D(uNoise,vR.yy*vec2(.2,.0)).g*.2));
        float bed=vMid*smoothstep(.26,.30,vMid-abs(vR.x))*step(.12,vR.z); if(vMid>.4){ vec4 nb=texture2D(uNoise,vR.xy*.13); vec3 gr=mix(texture2D(uSoil,vR.xy*.31).rgb*vec3(.9,.8,.66),texture2D(uGrass,vR.xy*.31).rgb*vec3(.6,.9,.62),smoothstep(.35,.6,nb.r*.6+nb.g*.4)); diffuseColor.rgb=mix(vec3(.42,.41,.39)*(.7+.5*drip),gr,clamp(bed,0.,1.)); }`); };
    this.rail = this.#strip(7, steel); this.railL = this.#strip(7, steel); this.jersey = this.#strip(6, concrete, [['aMid', 1]]);
    this.rail.castShadow = false; this.jersey.castShadow = true;
    this.curbR = this.#strip(3, concrete); this.curbL = this.#strip(3, concrete);
  }
  #updateStrips() {
    const n = this.cols, R = this.mesh.geometry.attributes.aRow, O = this.mesh.geometry.attributes.aOpen, { rL, rO, rM, rS, rU, gR, gL, kR, kL, hR, hL } = this;
    // The carriageway lies above the side streets that run into it, and its verge dips below them where they join.
    this.#fill(this.mesh, (i) => { pt(0, -hL[i], gL[i] > 0.3 ? -0.06 : 0, 0, 1); pt(1, -kL[i] - 0.02, gL[i] > 0.3 ? -0.06 : 0, 0, 1); for (let j = 2; j < n - 2; j++) pt(j, lerp(-kL[i], kR[i], (j - 2) / (n - 5)), 0, 0, 1); pt(n - 2, kR[i] + 0.02, gR[i] > 0.3 ? -0.06 : 0, 0, 1); pt(n - 1, hR[i], gR[i] > 0.3 ? -0.06 : 0, 0, 1); });
    const r = R.array, o = O.array; for (let i = 0, k = 0; i < COUNT; i++) for (let j = 0; j < n; j++, k++) { r[k * 4] = rL[i]; r[k * 4 + 1] = rO[i]; r[k * 4 + 2] = rM[i]; r[k * 4 + 3] = rS[i]; o[k * 3] = rU[i]; o[k * 3 + 1] = gR[i]; o[k * 3 + 2] = gL[i]; } R.needsUpdate = O.needsUpdate = true;
    // Steel W-beam beside the shoulder on open roads; sinks away in town and at every side road.
    const W = [[0.02, 0.42], [-0.06, 0.48], [-0.06, 0.54], [0.02, 0.6], [-0.06, 0.66], [-0.06, 0.72], [0.02, 0.78]]; let right = false, leftRail = false, tall = false, town = false;
    for (let i = 0; i < COUNT; i++) { right ||= rU[i] < 0.25; leftRail ||= rU[i] < 0.25 && rM[i] > 0.5; tall ||= rM[i] > 0.5; town ||= rU[i] > 0.1; }
    this.rail.visible = right; this.railL.visible = leftRail; this.jersey.visible = tall; this.curbR.visible = this.curbL.visible = town;
    if (right) this.#fill(this.rail, (i) => { const y = rU[i] > 0.25 || gR[i] > 0.05 ? -1.2 : 0; for (let j = 0; j < 7; j++) pt(j, kR[i] + 0.55 + W[j][0], W[j][1] + y, -0.95, 0.3); });
    if (leftRail) this.#fill(this.railL, (i) => { const y = rU[i] > 0.25 || gL[i] > 0.05 || rM[i] < 0.5 ? -1.2 : 0; for (let j = 0; j < 7; j++) pt(j, -kL[i] - 0.55 - W[j][0], W[j][1] + y, 0.95, 0.3); });
    if (tall) { const A = this.jersey.geometry.attributes.aMid; for (let i = 0; i < COUNT; i++) for (let j = 0; j < 6; j++) A.setX(i * 6 + j, rU[i] > 0.5 ? rM[i] : 0); A.needsUpdate = true; }
    if (tall) this.#fill(this.jersey, (i) => { const m = rM[i], u = rU[i], up = m > 0.5 && Math.max(gL[i], this.line ? gR[i] * gL[i] : 0) < 0.3 ? 1 : 0, h = lerp(0.95, 0.2, u) * up - (up ? 0 : 0.1), b = lerp(0.3, m, u), t = lerp(0.09, m - 0.05, u); pt(0, -b, up ? 0 : -0.1, -1, 0.2); pt(1, -t - 0.02, h * 0.4, -1, 0.3); pt(2, -t, h, -0.5, 0.9); pt(3, t, h, 0.5, 0.9); pt(4, t + 0.02, h * 0.4, 1, 0.3); pt(5, b, up ? 0 : -0.1, 1, 0.2); });
    if (town) for (const [mesh, k, g, q] of [[this.curbR, kR, gR, 1], [this.curbL, kL, gL, -1]]) this.#fill(mesh, (i) => { const open = g[i] > 0.05, c = open ? -0.1 : 0.16 * rU[i], e = k[i]; pt(q > 0 ? 0 : 2, q * e, open ? -0.1 : 0, -q, 0.1); pt(1, q * (e + 0.02), c, -0.6 * q, 0.8); pt(q > 0 ? 2 : 0, q * (e + 0.22), c, 0, 1); });
  }
}
