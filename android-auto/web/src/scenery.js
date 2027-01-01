import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lighter } from './assets.js';
import { DS } from './road.js';
import { clamp, hash, lerp, smooth } from './util.js';

const H = Math.PI / 2, o = new THREE.Object3D(), p = {}, col = new THREE.Color();
const flat = (g) => (g.index ? g.toNonIndexed() : g);
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** Plants: [model, how many at most, height scale range, wind]. */
const PLANTS = { palms: [40, 0.85, 1.25, 0.5], datepalm: [50, 0.95, 1.5, 0.5], cypress: [46, 0.7, 1.25, 0.35], pine: [56, 0.7, 1.15, 0.6], tree1: [60, 0.65, 1, 0.8], tree2: [60, 0.6, 0.95, 0.8], bush: [90, 0.7, 1.3, 1], bush2: [110, 0.6, 1.1, 0.7] };

/** Crowns shade like a volume: bend every leaf normal away from the middle of the plant. */
function roundNormals(g, amount) {
  g.computeBoundingBox(); const b = g.boundingBox, c = b.getCenter(new THREE.Vector3()), q = b.getSize(new THREE.Vector3()), P = g.attributes.position, N = g.attributes.normal, v = new THREE.Vector3(), n = new THREE.Vector3(), ao = new Float32Array(P.count * 3); c.y -= q.y * 0.15;
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).sub(c).divide(q).multiplyScalar(2); const depth = clamp(v.length()); const a = lerp(0.42, 1.1, depth) * lerp(0.75, 1.1, clamp(v.y * 0.5 + 0.5)); ao.set([a, a, a], i * 3); v.y += 0.2; v.normalize(); n.fromBufferAttribute(N, i).lerp(v, amount).normalize(); N.setXYZ(i, n.x, n.y, n.z); }
  g.setAttribute('color', new THREE.BufferAttribute(ao, 3)); return g;
}
/** Nothing that grows or stands between the eye and the car may hide it: it dissolves. */
const SEE = (s, k = 1) => s.replace('#include <common>', '#include <common>\nuniform float uNear;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n{ float nd=length(vViewPosition); if(nd<uNear*@K&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>smoothstep(.72,1.,nd/(uNear*@K))) discard; }'.replaceAll('@K', k.toFixed(2)));
export function through(m, u, k = 1) { const first = m.onBeforeCompile, key = Object.hasOwn(m, 'customProgramCacheKey') ? m.customProgramCacheKey() : Object.hasOwn(m, 'onBeforeCompile') ? first.toString() : ''; m.onBeforeCompile = (sh, r) => { first.call(m, sh, r); sh.uniforms.uNear = u.uNear; sh.fragmentShader = SEE(sh.fragmentShader, k); }; m.customProgramCacheKey = () => `${key}through${k}`; return m; }
/** Fades single cars out by their own `aVeil` (0 … 1), dot by dot, so that nothing ever stands between the viewer and our car. */
export function veiled(m) {
  const first = m.onBeforeCompile, key = m.customProgramCacheKey(); m.onBeforeCompile = (sh, r) => { first.call(m, sh, r); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aVeil; varying float vVeil;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvVeil=aVeil;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vVeil;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif(vVeil>.01&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))<vVeil*1.02) discard;'); }; m.customProgramCacheKey = () => `${key}veil`; return m;
}
function foliage(map, u, sway, extra = {}, near = true) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8, envMapIntensity: 0.85, vertexColors: true, ...extra });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: u.uTime, uWind: u.uWind, uSunV: u.uSunV, uSunC: u.uSunC });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime,uWind;').replace('#include <begin_vertex>', `#include <begin_vertex>
      float ph=instanceMatrix[3].x*.21+instanceMatrix[3].z*.17, hgt=max(position.y,0.), g1=sin(uTime*1.1+ph)*.6+sin(uTime*2.7+ph*2.3)*.25, fl=sin(uTime*6.+position.x*5.+position.z*4.+ph)*.35;
      transformed.x+=(g1*hgt*.010+fl*.022*min(hgt,1.))*${sway.toFixed(2)}*uWind; transformed.z+=(g1*.6*hgt*.008+fl*.018*min(hgt,1.))*${sway.toFixed(2)}*uWind;`);
    // Two-sided leaves keep one normal, and let sun shine through from behind.
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uSunV,uSunC;').replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat back=pow(max(dot(normalize(vViewPosition),-normalize((viewMatrix*vec4(uSunV,0.)).xyz)),0.),3.); totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.1,1.15,.45)*uSunC*(.05+.55*back);');
    if (near) { sh.uniforms.uNear = u.uNear; sh.fragmentShader = SEE(sh.fragmentShader); }
  }; m.customProgramCacheKey = () => `leaf${sway}${near}`; return m;
}
/** Night windows: each one is on or off for itself. */
export function litWindows(m, u, cells, own = false) {
  m.onBeforeCompile = (sh) => { sh.uniforms.uDark = u.uDark; sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nflat varying float vWho; ${own ? 'attribute float aWho;' : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvWho=${own ? 'aWho' : 'fract(sin(dot(instanceColor.rgb,vec3(91.7,37.3,57.9)))*439.1)'};`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nflat varying float vWho; uniform float uDark;').replace('#include <emissivemap_fragment>', `vec2 wid=floor(vMapUv*${cells.toFixed(1)}+vec2(.5,.5)); float wr=fract(sin(dot(wid,vec2(41.3,289.1))+vWho*71.)*45758.5);
      totalEmissiveRadiance*=texture2D(emissiveMap,vEmissiveMapUv).rgb*step(.56,wr)*(.35+.65*fract(wr*17.))*uDark;`);
    // Window panes are glass: they mirror the sky, each hung a hair askew.
    if (own) sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      vec2 wc=abs(fract(vMapUv*${cells.toFixed(1)}+.5)-.5), wi=floor(vMapUv*${cells.toFixed(1)}+.5); float wl=dot(sampledDiffuseColor.rgb,vec3(.2126,.7152,.0722)), pane=step(wc.x,.345)*step(wc.y,.35)*smoothstep(.34,.07,wl), px=max(fwidth(vMapUv.x),fwidth(vMapUv.y))*${cells.toFixed(1)}; pane*=1.-smoothstep(.25,.9,px)*.5;
      diffuseColor.rgb=mix(diffuseColor.rgb,sampledDiffuseColor.rgb*.5+vec3(.10,.13,.16),pane*.8);`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.07,pane);').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,.72,pane);').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+(vec3(fract(sin(dot(wi,vec2(12.98,78.23))+vWho*31.)*43758.5),fract(sin(dot(wi,vec2(39.34,11.13))+vWho*17.)*24634.6),.5)-.5)*.055*pane);'); };
  m.customProgramCacheKey = () => `win${cells}${own}`; return m;
}
/** Everything that grows or stands along the road. `clear(x, z, r)` tells whether a spot next to a real road is empty. */
export class Scenery {
  clear = () => true;
  constructor(road, noise, glows, maxAniso, { models, tex }) {
    this.road = road; this.glows = glows; this.noise = noise; this.tex = tex; this.group = new THREE.Group(); this.u = { uDark: { value: 0 }, uTime: { value: 0 }, uWind: { value: 1 }, uNear: { value: 0 }, uSunV: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Vector3() } };
    const inst = (g, m, n, sh = true) => { const x = new THREE.InstancedMesh(g, m, n); x.frustumCulled = false; x.castShadow = sh; x.receiveShadow = true; x.count = 0; x.renderOrder = m.alphaTest > 0 ? 2 : 0; this.group.add(x); return x; };
    this.sets = {}; const set = (name, parts, n) => { for (const m of parts) m.setColorAt(0, col.set(1, 1, 1)); this.sets[name] = { parts, max: n, n: 0 }; };
    this.reach = 62; this.far = 1; for (const [k, [n, , , sway]] of Object.entries(PLANTS)) { const full = models[k].map((q) => {
      if (q.role === 'leaf') return inst(roundNormals(q.geo, k.includes('palm') ? 0.35 : 0.75), foliage(q.map, this.u, sway, { color: k === 'datepalm' ? 0xa9b48c : k === 'bush2' ? 0xb5b8a2 : k.startsWith('tree') ? 0xc2c8a6 : 0xffffff }), n);
      return inst(q.geo, through(new THREE.MeshStandardMaterial({ map: q.map, color: q.map ? 0xffffff : 0x54463a, roughness: 0.95 }), this.u), n);
    }); set(k, full, n); set(`${k}~`, full.map((m, i) => inst(lighter(m.geometry, k === 'cypress' ? 0.12 : 0.22, models[k][i].role === 'leaf'), m.material, n, false)), n); }
    // Grass clumps made from scanned blades.
    const quad = (a) => { const g = new THREE.PlaneGeometry(1.3, 0.72, 1, 2).translate(0, 0.33, 0).rotateY(a); return flat(g); };
    for (const [i, k] of ['tuftG', 'tuftD'].entries()) { const g = mergeGeometries([quad(0), quad(1.05), quad(2.1)]), U = g.attributes.uv, N = g.attributes.normal, P = g.attributes.position, C = new Float32Array(P.count * 3); for (let j = 0; j < U.count; j++) { U.setX(j, i * 0.5 + 0.01 + U.getX(j) * 0.48); N.setXYZ(j, 0, 1, 0); const a = lerp(0.35, 1.15, clamp(P.getY(j) / 0.6)); C.set([a, a, a], j * 3); } g.setAttribute('color', new THREE.BufferAttribute(C, 3)); set(k, [inst(g, foliage(tex.tuft, this.u, 1.6, { alphaTest: 0.3 }, false), 620, false)], 620); }
    // Guard-rail posts with reflectors, and concrete noise walls.
    const grey = new THREE.MeshStandardMaterial({ color: 0x8b9094, metalness: 0.7, roughness: 0.5 }), refl = new THREE.MeshStandardMaterial({ color: 0xffb020, roughness: 0.25, emissive: 0xff8a10, emissiveIntensity: 0.1 });
    set('post', [inst(box(0.1, 0.8, 0.14, 0, 0.4, 0), grey, 130), inst(box(0.02, 0.1, 0.06, -0.11, 0.66, 0), refl, 130, false)], 130);
    const wallTex = tex.concrete.clone(); wallTex.repeat.set(1, 1); const wg = mergeGeometries([box(0.18, 4.2, 5.86, 0, 2.1, 0), box(0.34, 4.5, 0.3, 0, 2.25, 2.95), box(0.26, 0.16, 5.9, 0, 4.25, 0)].map(flat)); { const P = wg.attributes.position, U = wg.attributes.uv, N = wg.attributes.normal; for (let i = 0; i < P.count; i++) { U.setXY(i, P.getZ(i) / 3, P.getY(i) / 3); if (Math.abs(N.getX(i)) > 0.5) N.setXYZ(i, N.getX(i) * 0.8, 0.6, 0); } } // leaning back: the shaded side still sees the sky
     set('wall', [inst(wg, new THREE.MeshStandardMaterial({ map: wallTex, color: 0xd6d3cc, roughness: 0.95 }), 120)], 120);
    const steel = new THREE.MeshStandardMaterial({ color: 0x85898c, metalness: 0.7, roughness: 0.45 }), arm = (s) => new THREE.CylinderGeometry(0.045, 0.06, 2.6, 7).rotateZ(H + s * 0.1).translate(s * 1.3, 9.9, 0);
    this.poles = inst(mergeGeometries([new THREE.CylinderGeometry(0.2, 0.24, 0.35, 10).translate(0, 0.17, 0), new THREE.CylinderGeometry(0.075, 0.13, 9.8, 9).translate(0, 4.9, 0), arm(1), arm(-1), new THREE.BoxGeometry(0.75, 0.09, 0.28).translate(2.7, 10.02, 0), new THREE.BoxGeometry(0.75, 0.09, 0.28).translate(-2.7, 10.02, 0)].map(flat)), through(steel, this.u), 40);
    this.lampMat = new THREE.MeshBasicMaterial(); this.lamps = inst(mergeGeometries([new THREE.BoxGeometry(0.62, 0.03, 0.2).translate(2.7, 9.96, 0), new THREE.BoxGeometry(0.62, 0.03, 0.2).translate(-2.7, 9.96, 0)]), this.lampMat, 40, false);
    this.lights = [0].map(() => { const l = new THREE.SpotLight(0xffd9a0, 0, 32, 1.15, 0.8, 1.6); this.group.add(l, l.target); return l; });
    this.terrain = [-1, 1].map((side) => this.#terrain(side));
  }
  #terrain(side) {
    const rows = 92, cols = 20, g = new THREE.BufferGeometry(), idx = []; for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(rows * cols * n), n).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) { const a = i * cols + j, b = a + cols; side > 0 ? idx.push(a, a + 1, b, b, a + 1, b + 1) : idx.push(a, b, a + 1, b, b + 1, a + 1); } g.setIndex(idx);
    const m = new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.9 }); m.defines = { USE_UV: '' }; const t = this.tex; this.tu ??= { uNoise: { value: this.noise }, uGreen: { value: 0.5 }, uUrb: { value: 0 }, uReal: { value: 0 }, uWetT: { value: 0 }, tG: { value: t.green }, tD: { value: t.dry }, tS: { value: t.soil }, tP: { value: t.pavers }, tN: { value: t.ground_n }, tC: { value: t.concrete }, uMask: { value: null }, uMaskAt: { value: new THREE.Vector3(0, 0, 1e9) } };
    m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, this.tu); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vT; varying vec3 vWT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT=uv; vWT=position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vT; varying vec3 vWT; uniform sampler2D uNoise,tG,tD,tS,tP,tN,tC,uMask; uniform float uGreen,uUrb,uWetT,uReal; uniform vec3 uMaskAt;
        vec3 two(sampler2D t,vec2 p,float f){ return mix(texture2D(t,p*.31).rgb,texture2D(t,mat2(.8,-.6,.6,.8)*p*.061).rgb,mix(.35,.85,f)); }`).replace('#include <color_fragment>', `
        float far=smoothstep(15.,110.,length(vWT)); vec4 a=texture2D(uNoise,vT*.0045), b=texture2D(uNoise,vT*.031), c=texture2D(uNoise,vT*.27);
        vec3 grn=two(tG,vT,far)*mix(vec3(.50,.78,.55),vec3(.72,1.05,.70),b.r), dry=two(tD,vT,far)*vec3(.60,.60,.55), soil=two(tS,vT,far)*vec3(.92,.80,.66);
        float w=clamp((uGreen+(a.r-.5)*1.1+(b.g-.5)*.9+(c.r-.5)*.5-.5)*2.4+.5,0.,1.); vec3 g=mix(dry,grn,w); g=mix(g,soil,smoothstep(.56,.70,b.b*.7+c.g*.3)*.85);
        g*=.72+.5*c.b*mix(1.,b.a*1.4,.5); g*=mix(1.,.80,smoothstep(.5,.75,texture2D(uNoise,vT*.012).b)); // scrub seen from afar
        vec3 pv=texture2D(tP,vT*.7).rgb*1.9*(.8+.3*b.r); if(uReal<.5) g=mix(g,pv,uUrb);
        else { // real ground: parks and fields where the map has them, paving along the houses, and between them plots with clean edges
          vec2 mu=(vT-uMaskAt.xy)/uMaskAt.z+.5; vec2 mk=(mu.x>.0&&mu.y>.0&&mu.x<1.&&mu.y<1.)?texture2D(uMask,mu).rg:vec2(0.); float park=smoothstep(.35,.65,mk.r), apron=smoothstep(.45,.55,mk.g+(c.r-.5)*.1)*uUrb;
          vec3 lawn=mix(grn,dry,clamp(.30-.25*uGreen+(b.r-.5)*.5,0.,.6))*(.80+.4*c.b); g=mix(g,lawn,park);
          vec2 q=mat2(.956,.292,-.292,.956)*vT/vec2(15.,22.), id=floor(q), fr=(.5-abs(fract(q)-.5))*vec2(15.,22.); float kind=fract(sin(dot(id,vec2(127.1,311.7)))*43758.5453), ed=min(fr.x,fr.y), aw=max(fwidth(vT.x)+fwidth(vT.y),.02);
          vec3 yard=kind<.34?pv:kind<.58?texture2D(tC,vT*.23).rgb*(.62+.25*b.g):mix(lawn,g,.35); float hard=1.-step(.58,kind); yard=mix(yard,vec3(.50,.49,.46)*(.8+.3*c.g),smoothstep(.16+aw,.16,ed)*(1.-far)*step(.34,kind+.34*hard)*.8); yard*=mix(1.,.86,smoothstep(1.1,.2,ed)*(1.-hard));
          g=mix(g,yard,uUrb*(1.-park)); g=mix(g,pv*.96,apron*(1.-park*.5)); }
 diffuseColor.rgb=g*(1.-.38*uWetT);`)
        .replace('#include <normal_fragment_maps>', `vec2 gn=texture2D(tN,vT*.31).rg-.5; gn+=(texture2D(uNoise,vT*.09).rg-.5)*.9; normal=normalize(normal+(viewMatrix*vec4(gn.x,0.,gn.y,0.)).xyz*mix(1.1,.45,far)*(1.-.7*uUrb));`); };
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true; this.group.add(mesh); return { mesh, rows, cols, side };
  }
  height(s, d) {
    if (this.road.line) return 0; // the real surroundings bring their own ground
    const open = 1 - 0.9 * this.road.urban, r = smooth(3, 60, d) * open, R = smooth(60, 260, d) * open;
    return r * (Math.sin(s * 0.0071 + d * 0.012) * 2.4 + Math.sin(s * 0.019 - d * 0.03) * 1.2 + Math.sin(s * 0.061 + d * 0.09) * 0.35 + 1.9) + R * (Math.sin(s * 0.0033 + d * 0.006) * 9 + Math.sin(s * 0.0091 - d * 0.013) * 4 + 9) - smooth(0, 4, d) * (1 - smooth(5, 12, d)) * 0.45 * open;
  }
  /** Heights and slopes of one cross-section. They never change, so each is worked out once. */
  #profile(t, i) {
    const U = Math.round(this.road.urban * 50) / 50; if (t.urban !== U) { t.urban = U; t.rowsAt = new Map(); } let r = t.rowsAt.get(i); if (r) return r;
    const s = i * DS * 1.75; r = new Float32Array(t.cols * 4);
    for (let j = 0; j < t.cols; j++) { const d = 420 * (j / (t.cols - 1)) ** 2.3, y = this.height(s, d), e = this.height(s, d + 2) - y, f = this.height(s + 2, d) - y, l = Math.hypot(e, 2, f); r.set([y, (-e / l) * t.side, 2 / l, -f / l], j * 4); }
    if (t.rowsAt.size > 400) t.rowsAt.clear(); t.rowsAt.set(i, r); return r;
  }
  #fillTerrain(t) {
    const { road } = this, g = t.mesh.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, T = g.attributes.uv.array, step = DS * 1.75, i0 = Math.floor(road.s / step) - 8;
    for (let i = 0, k = 0; i < t.rows; i++) {
      const s = (i0 + i) * step, r = this.#profile(t, i0 + i); road.at(s, 0, p); const c = Math.cos(p.h), sn = Math.sin(p.h), x = p.x, z = p.z;
      for (let j = 0; j < t.cols; j++, k++) { const lat = t.side * (road.half - 0.05 + 420 * (j / (t.cols - 1)) ** 2.3), n = r[j * 4 + 1], q = r[j * 4 + 3]; P[k * 3] = x + c * lat; P[k * 3 + 1] = r[j * 4] - 0.02; P[k * 3 + 2] = z + sn * lat; N[k * 3] = c * n + sn * q; N[k * 3 + 1] = r[j * 4 + 2]; N[k * 3 + 2] = sn * n - c * q; T[k * 2] = lat; T[k * 2 + 1] = s % 10000; }
    }
    for (const a of Object.values(g.attributes)) a.needsUpdate = true;
  }
  /** Place one instance at road distance s, lateral offset lat. */
  #put(name, s, lat, y, yaw, sx, sy, shade, tint) {
    const q = this.sets[name]; if (q.n >= q.max) return; this.road.at(s, lat, p); o.position.set(p.x, y, p.z); o.rotation.set(0, yaw - p.h, 0); o.scale.set(sx, sy, sx); o.updateMatrix(); col.setRGB(shade * (tint?.[0] ?? 1), shade * (tint?.[1] ?? 1), shade * (tint?.[2] ?? 1)); for (const m of q.parts) { m.setMatrixAt(q.n, o.matrix); m.setColorAt(q.n, col); } q.n++;
  }
  #plant(kind, s, lat, k, y) { const [, a, b] = PLANTS[kind], sc = lerp(a, b, hash(k + 0.7)), sh = 0.78 + hash(k + 5) * 0.4; this.#put(Math.abs(s - this.road.s) > this.reach ? `${kind}~` : kind, s, lat, y - 0.06, hash(k) * 6.28, sc * (0.92 + hash(k + 3) * 0.16), sc, sh, [1, 0.95 + hash(k + 6) * 0.1, 0.92]); }
  /** Sections of noise wall on open dual carriageways. */
  #walled(s, sd) { return !this.road.line && this.road.urban < 0.3 && this.road.median > 0.5 && hash(Math.floor(s / 190) * 1.7 + sd * 13) < 0.22; }
  update(dt, t, { dark, night = 1, month, wet, wind = 2, sun, sunColor }) {
    const { road, glows } = this, ego = road.s, on = smooth(0.25, 0.6, dark); this.u.uDark.value = on; this.u.uTime.value = t; this.u.uWind.value = clamp(0.5 + wind * 0.14, 0.5, 2.6); if (sun) { this.u.uSunV.value.copy(sun); this.u.uSunC.value.copy(sunColor).multiplyScalar(sun.y > 0 ? 1 : 0); }
    const green = (this.tu.uGreen.value = [0.8, 0.95, 1, 0.72, 0.36, 0.12, 0.05, 0.02, 0.02, 0.08, 0.28, 0.58][(month ?? 1) - 1]); this.tu.uUrb.value = road.urban; this.tu.uReal.value = road.line ? 1 : 0; this.tu.uWetT.value = wet; this.terrain.forEach((q) => { q.mesh.visible = !road.line; if (!road.line) this.#fillTerrain(q); });
    for (const q of Object.values(this.sets)) q.n = 0; const real = !!road.line, E = (s, sd) => road.edge(s, sd), K = (s, sd) => road.kerb(s, sd), town = (s) => road.urbanAt(s) > 0.5, U = road.urban; let some = false, open = false; for (let d = -40; d < 600; d += 40) town(ego + d) ? (some = true) : (open = true);
    // On a real road nothing may grow on a side street or through a house.
    const free = (s, lat, r = 1.5) => { if (!real) return true; road.at(s, lat, p); return this.clear(p.x, p.z, r); };
    if (some) { // street trees in front of the houses
      for (let k = Math.floor((ego - 40) / 11), e = (ego + 420 * Math.max(this.far, 0.5)) / 11; k < e; k++) for (const sd of [-1, 1]) { const g = hash(Math.floor(k / 11) + sd * 5), s = k * 11 + 3; if (hash(k * 2.2 + sd) < (real ? 0.45 : 0.16) || !town(s) || !free(s, sd * (K(s, sd) + 3.1))) continue; this.#plant(g < 0.34 ? 'datepalm' : g < 0.7 ? 'tree1' : 'tree2', s, sd * (K(s, sd) + 3.1), k * 2 + sd, real ? 0 : 0.15); if (k * 11 - ego < 150 && hash(k * 7.1 + sd) > 0.45 && free(s + 4.5, sd * (E(s, sd) + 2.2))) this.#plant('bush2', s + 4.5, sd * (E(s, sd) + 2.2), k * 3 + sd, real ? 0 : -0.5); }
      if (road.median > 0.6) for (let k = Math.floor((ego - 20) / 4), e = (ego + 170) / 4; k < e; k++) if (town(k * 4) && !road.gap(k * 4, -1)) this.#put('tuftG', k * 4, (hash(k) - 0.5) * 0.9, 0.2, hash(k) * 6, 0.9, 0.8, 1);
    }
    if (open) {
      for (let k = Math.floor((ego - 50) / 9), e = (ego + 600 * this.far) / 9; k < e; k++) for (const sd of [-1, 1]) { // groves, rows and lone trees further out
        const r = hash(k * 2.17 + sd * 31), s = k * 9 + r * 5, grove = hash(Math.floor(k / 14) + sd * 5); if (r < 0.28 || town(s)) continue; const wall = this.#walled(s, sd) ? 7 : 0;
        if (grove < 0.2) { if (free(k * 9, sd * (E(k * 9, sd) + 7 + wall))) this.#plant('cypress', k * 9, sd * (E(k * 9, sd) + 7 + wall), k * 3 + sd, this.height(k * 9, 7 + wall)); } else { const d = 6 + wall + 74 * hash(k * 5.3 + sd) ** 1.7, kind = grove < 0.48 ? 'pine' : grove < 0.66 ? 'tree1' : grove < 0.84 ? 'tree2' : grove < 0.93 ? 'datepalm' : 'palms'; if (free(s, sd * (E(s, sd) + d), 3)) this.#plant(kind, s, sd * (E(s, sd) + d), k * 3 + sd, this.height(s, d)); }
      }
      for (let k = Math.floor((ego - 25) / 5), e = (ego + 230 * this.far) / 5; k < e; k++) for (const sd of [-1, 1]) { const r = hash(k * 3.3 + sd * 17); if (r < 0.52) continue; const d = 1.6 + 26 * hash(k * 1.9 + sd) ** 2, s = k * 5 + r * 4; if (town(s) || (this.#walled(s, sd) && d < 5) || !free(s, sd * (E(s, sd) + d))) continue; this.#plant(r > 0.8 ? 'bush2' : 'bush', s, sd * (E(s, sd) + d), k * 7 + sd, this.height(s, d)); }
      for (let k = Math.floor((ego - 12) / 0.62), e = (ego + 105 * this.far) / 0.62; k < e; k++) for (const sd of [-1, 1]) { const r = hash(k * 1.13 + sd * 23), d = -1.3 + 13 * hash(k * 4.7 + sd) ** 1.8, s = k * 0.62 + r; if (r < 0.15 + Math.max(0, d) * 0.03 || town(s) || road.gap(s, sd) || !free(s, sd * (E(s, sd) + d), 0.5)) continue; const g = hash(k * 0.77 + sd) < green * 0.9 + 0.08, z = 0.55 + hash(k * 8.1) * 0.8; this.#put(g ? 'tuftG' : 'tuftD', s, sd * (E(s, sd) + d), d > 0 ? this.height(s, d) - 0.03 : -0.04, r * 20, z, z * (0.7 + 0.6 * r), 0.75 + 0.5 * r, g ? [0.9, 1.05, 0.7] : [1.15, 1, 0.72]); }
      for (let k = Math.floor((ego - 20) / 4), e = (ego + 220 * this.far) / 4; k < e; k++) for (const sd of [-1, 1]) if ((sd > 0 || road.median > 0.5) && road.urbanAt(k * 4) < 0.25 && !road.gap(k * 4, sd)) this.#put('post', k * 4, sd * (K(k * 4, sd) + 0.72), 0, sd > 0 ? 0 : Math.PI, 1, 1, 1);
      if (!real) for (let k = Math.floor((ego - 30) / 6), e = (ego + 560) / 6; k < e; k++) for (const sd of [-1, 1]) if (this.#walled(k * 6, sd)) this.#put('wall', k * 6, sd * (road.half + 2.4), -0.35, 0, 1, 1, 0.9 + hash(k) * 0.15);
    }
    for (const q of Object.values(this.sets)) for (const m of q.parts) { m.count = q.n; m.visible = q.n > 0; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; } let n = 0;
    // Street lighting; the three lamps closest to the car become real lights that sweep over its paint.
    this.lampMat.color.setRGB(0.5 + 7 * on, 0.5 + 5.4 * on, 0.5 + 3.4 * on); const gap = 38, sgn0 = road.median > 0.5; n = 0; const near = [], pool = lerp(0.35, 1, night);
    for (let k = Math.floor((ego - 45) / gap), e = (ego + 560) / gap; k < e && n < 40; k++) {
      const s = k * gap, mid = !real ? sgn0 : road.medianAt(s) > 0.5 && !road.gap(s, -1), sgn = mid ? 1 : -1, lat = mid ? 0 : K(s, 1) + 1.6; if (!mid && road.gap(s, 1)) continue; road.at(s, lat, p); o.position.set(p.x, 0, p.z); o.rotation.set(0, -p.h, 0); o.scale.setScalar(1); o.updateMatrix(); this.poles.setMatrixAt(n, o.matrix); this.lamps.setMatrixAt(n++, o.matrix); if (on < 0.03) continue; const c = Math.cos(p.h), sn = Math.sin(p.h);
      for (const q of [-1, 1]) { const lx = p.x + c * 2.7 * q, lz = p.z + sn * 2.7 * q; glows.add(lx, 9.9, lz, 1.15 * on, 0.84 * on, 0.5 * on, 2.6); if (s - ego < 260) glows.pool(lx + c * 1.5 * q, lz + sn * 1.5 * q, -p.h, 21, 30, 0.115 * on * pool, 0.083 * on * pool, 0.047 * on * pool); if (q === sgn || mid === false) near.push([Math.abs(s - ego + 1), lx, lz, c * sgn, sn * sgn]); }
    }
    for (const m of [this.poles, this.lamps]) { m.count = n; m.instanceMatrix.needsUpdate = true; }
    near.sort((a, b) => a[0] - b[0]); this.lights.forEach((l, i) => { const q = near[i]; if (!q || on < 0.03) { l.intensity = 0; return; } l.position.set(q[1], 9.8, q[2]); l.target.position.set(q[1] + q[3] * 3, 0, q[2] + q[4] * 3); l.intensity = 260 * on * smooth(19, 9, q[0]); });
  }
}
