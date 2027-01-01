import * as THREE from 'three';

/* Where the lamps and plates sit on each body, in metres: [inner x, outer x, bottom y, top y]. Measured on the models. */
const SPEC = {
  tucson: { w: 0.16, tail: [0.38, 0.79, 1.0, 1.16], head: [0.56, 0.84, 0.8, 0.97], plate: [0.73, 0.43] },
  sedan10: { w: 0.15, tail: [0.47, 0.78, 0.74, 0.9], head: [0.48, 0.79, 0.7, 0.86], plate: [0.63, 0.43], bar: [0.9, 0.97] },
  hatch: { w: 0.17, tail: [0.5, 0.69, 0.68, 0.97], head: [0.37, 0.75, 0.64, 0.79], plate: [0.77, 0.36], tint: [0.55, 1] },
  duster: { w: 0.09, tail: [0.56, 0.69, 0.84, 1.1], head: [0.5, 0.82, 0.7, 0.86], plate: [0.78, 0.47] },
  suv: { w: 0.11, tail: [0.5, 0.82, 0.93, 1.09], head: [0.43, 0.83, 0.75, 0.89], plate: [0.97, 0.47], tint: 'red' },
  mazda3: { w: 0.2, tail: [0.36, 0.78, 0.86, 0.97], head: [0.46, 0.82, 0.72, 0.84], plate: [0.57, 0.33] },
  sprinter: { w: 0.07, tail: [0.69, 0.83, 0.66, 1.13], head: [0.54, 0.82, 0.74, 0.9], plate: [0.62, 0.39], tint: [0.63, 1], heavy: true },
  boxtruck: { w: 0.04, tail: [0.74, 0.92, 0.5, 0.62], head: [0.4, 0.78, 0.76, 0.87], plate: [0.52, 0.33], heavy: true },
  bus: { w: 0.02, tail: [0.8, 0.98, 1.1, 1.4], head: [0.64, 0.98, 0.72, 0.86], plate: [0.85, 0.45], heavy: true, bus: true },
};
const PLATE = [0.52, 0.11];

/** Depth of the body seen from behind (dir = 1) or from the front (-1), sampled on a grid; lamps and plates are laid on it. */
function surface(parts, dir, rect, nx, ny) {
  const [x0, x1, y0, y1] = rect, D = new Float32Array((nx + 1) * (ny + 1)).fill(-1e9), sx = (x1 - x0) / nx, sy = (y1 - y0) / ny;
  for (const { geo } of parts) {
    const P = geo.attributes.position.array, I = geo.index.array;
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ax = P[a], ay = P[a + 1], bx = P[b], by = P[b + 1], cx = P[c], cy = P[c + 1];
      const lx = Math.min(ax, bx, cx), hx = Math.max(ax, bx, cx), ly = Math.min(ay, by, cy), hy = Math.max(ay, by, cy); if (hx < x0 || lx > x1 || hy < y0 || ly > y1) continue;
      const az = P[a + 2] * dir, bz = P[b + 2] * dir, cz = P[c + 2] * dir; if (az + bz + cz < 0) continue; const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(det) < 1e-9) continue;
      for (let v = Math.max(0, Math.ceil((ly - y0) / sy)); v <= ny && y0 + v * sy <= hy; v++) for (let u = Math.max(0, Math.ceil((lx - x0) / sx)); u <= nx && x0 + u * sx <= hx; u++) {
        const x = x0 + u * sx, y = y0 + v * sy, p = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / det, q = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / det, r = 1 - p - q; if (p < -1e-4 || q < -1e-4 || r < -1e-4) continue;
        const z = p * az + q * bz + r * cz, k = v * (nx + 1) + u; if (z > D[k]) D[k] = z;
      }
    }
  }
  const hit = [...D].filter((z) => z > -1e8).sort((a, b) => a - b), mid = hit[hit.length >> 1] ?? 2; return { D: D.map((z) => (z < mid - 0.45 ? mid - 0.02 : z)), mid };
}
/** A lens that follows the bodywork, on both sides of the car. */
function lens(parts, dir, rect, lift = 0.012) {
  const nx = 12, ny = 6, pos = [], uv = [], idx = []; const [x0, x1, y0, y1] = rect; let mid = 0;
  for (const s of [-1, 1]) {
    const r = s > 0 ? rect : [-x1, -x0, y0, y1], f = surface(parts, dir, r, nx, ny), base = pos.length / 3; mid = f.mid;
    for (let v = 0; v <= ny; v++) for (let u = 0; u <= nx; u++) {
      const a = Math.abs((u / nx) * 2 - 1), b = (v / ny) * 2 - 1, k = Math.pow(Math.pow(a, 5) + Math.pow(Math.abs(b), 5), 0.2), sh = k > 1 ? 1 / k : 1; // round the corners off
      const cx = (r[0] + r[1]) / 2, cy = (y0 + y1) / 2, px = cx + (((u / nx) * 2 - 1) * sh * (r[1] - r[0])) / 2, py = cy + (b * sh * (y1 - y0)) / 2;
      pos.push(px, py, (f.D[v * (nx + 1) + u] + lift) * dir); uv.push(s > 0 ? u / nx : 1 - u / nx, v / ny);
    }
    for (let v = 0; v < ny; v++) for (let u = 0; u < nx; u++) { const a = base + v * (nx + 1) + u, b = a + 1, c = a + nx + 1, d = c + 1; dir > 0 ? idx.push(a, b, c, c, b, d) : idx.push(a, c, b, c, d, b); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return { geo: g, z: mid };
}
function plateTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d'), n = ['384·52·901', '712·86·330', '59·204·77', '208·41·653', '635·17·802', '46·918·35', '517·90·264', '833·25·416'];
  n.forEach((t, i) => { const x = (i % 2) * 256, y = (i >> 1) * 128; g.fillStyle = '#f5b800'; g.fillRect(x, y, 256, 128); g.strokeStyle = '#151515'; g.lineWidth = 5; g.strokeRect(x + 5, y + 16, 246, 96); g.fillStyle = '#1246a8'; g.fillRect(x + 8, y + 19, 28, 90); g.fillStyle = '#121212'; g.font = '800 46px "Heebo Variable", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + 143, y + 67, 205); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** Body paint that takes the instance colour but keeps the trim, lamps and seams of the photographed texture. */
function paintMaterial(part, tint, far = false) {
  const m = new THREE.MeshPhysicalMaterial({ map: part.map ?? null, metalness: 0.25, roughness: 0.34, clearcoat: far ? 0 : 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide, vertexColors: tint === 'vertex' });
  if (!tint) return m;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint; varying vec3 vBody; varying vec3 vOwn;').replace('#include <color_vertex>', `vTint=instanceColor; vBody=position;
      #ifdef USE_COLOR
      vOwn=color;
      #else
      vOwn=vec3(1.);
      #endif`);
    const rule = tint === 'vertex' ? 'float k=step(abs(vOwn.r-.021),.012)*step(.30,vBody.y)*(1.-step(vBody.z,-1.85)*step(abs(vBody.x),.56)*step(vBody.y,.98)); diffuseColor.rgb=mix(vOwn,vTint,k); trim=1.-k;'
      : tint === 'red' ? 'vec3 t=diffuseColor.rgb; float k=smoothstep(.02,.10,t.r-t.g)*step(.5,1.); diffuseColor.rgb=mix(t,vTint*clamp(t.r/.39,0.,1.15),k); trim=1.-k;'
        : `vec3 t=diffuseColor.rgb; float l=dot(t,vec3(.33)); float k=clamp(pow(l/${tint[0].toFixed(3)},${tint[1].toFixed(2)}),0.,1.1); float sat=smoothstep(.05,.2,max(t.r-t.g,t.r-t.b)); diffuseColor.rgb=mix(vTint*k,t,sat); trim=clamp(1.-k,0.,1.);`;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint; varying vec3 vBody; varying vec3 vOwn; float trim;').replace('#include <color_fragment>', rule).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.6,trim);').replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>');
  };
  m.customProgramCacheKey = () => JSON.stringify(tint); return m;
}
/** Glossy lens whose inner light comes from the instance colour. */
function lampMaterial(head) {
  const m = new THREE.MeshStandardMaterial({ color: head ? 0x8d949b : 0x3a0305, roughness: 0.34, metalness: head ? 0.2 : 0, envMapIntensity: 1.2 }); m.defines = { USE_UV: '' };
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLit; varying vec2 vL;').replace('#include <color_vertex>', 'vLit=instanceColor; vL=uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLit; varying vec2 vL;').replace('#include <color_fragment>', head
      ? 'float r1=length((vL-vec2(.36,.5))*vec2(2.4,1.)), r2=length((vL-vec2(.70,.5))*vec2(2.4,1.)); float pr=max(smoothstep(.34,.28,r1),smoothstep(.34,.28,r2)); float glow=pr*1.3+smoothstep(.14,.05,abs(vL.y-.12))*.7+.10; diffuseColor.rgb*=mix(.25,1.,pr);'
      : 'float e=min(min(vL.x,1.-vL.x)*2.2,min(vL.y,1.-vL.y)); float glow=smoothstep(.02,.09,e)*(.35+1.1*smoothstep(.10,.02,abs(e-.17))+.25*step(.5,fract(vL.x*9.))); diffuseColor.rgb*=.5+.8*glow;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vLit*glow;');
  }; m.customProgramCacheKey = () => `lamp${head}`; return m;
}

/** The models come with their wheels welded on. Every loose piece that lies inside a wheel's drum is marked with its hub, and the shader turns it there. */
export function hubs(parts) {
  const pieces = []; for (const part of parts) {
    const P = part.geo.attributes.position.array, I = part.geo.index.array, n = P.length / 3, at = new Map(), weld = new Int32Array(n), q = (v) => Math.round(v * 2000) + 16384;
    for (let i = 0; i < n; i++) { const k = (q(P[i * 3]) * 32768 + q(P[i * 3 + 1])) * 32768 + q(P[i * 3 + 2]); const f = at.get(k); if (f === undefined) at.set(k, (weld[i] = i)); else weld[i] = f; }
    const root = Int32Array.from({ length: n }, (_, i) => i), find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
    for (let i = 0; i < I.length; i += 3) { const a = find(weld[I[i]]); root[find(weld[I[i + 1]])] = a; root[find(weld[I[i + 2]])] = a; }
    const own = new Map(); for (let i = 0; i < n; i++) { const r = find(weld[i]); let c = own.get(r); if (!c) own.set(r, (c = { part, v: [], lo: [9, 9, 9], hi: [-9, -9, -9] })); c.v.push(i); for (let d = 0; d < 3; d++) { const x = P[i * 3 + d]; if (x < c.lo[d]) c.lo[d] = x; if (x > c.hi[d]) c.hi[d] = x; } } pieces.push(...own.values());
  }
  const found = []; for (const c of pieces) { const h = c.hi[1] - c.lo[1], l = c.hi[2] - c.lo[2]; if (h < 0.5 || h > 1.15 || Math.abs(h - l) > h * 0.08 || c.lo[1] > 0.05 || c.hi[0] - c.lo[0] > 0.9 || c.lo[0] * c.hi[0] < 0) continue; const x = (c.lo[0] + c.hi[0]) / 2, y = (c.lo[1] + c.hi[1]) / 2, z = (c.lo[2] + c.hi[2]) / 2; if (!found.some((f) => f.x * x > 0 && Math.abs(f.z - z) < 0.3)) found.push({ x, y, z, r: h / 2 }); }
  for (const c of pieces) { const f = found.find((w) => w.x * c.lo[0] > 0 && w.x * c.hi[0] > 0 && Math.max(w.y - c.lo[1], c.hi[1] - w.y, w.z - c.lo[2], c.hi[2] - w.z) < w.r + 0.012); if (!f) continue; c.part.hub ??= new Float32Array((c.part.geo.attributes.position.count) * 4); for (const i of c.v) c.part.hub.set([f.x, f.y, f.z, f.z < 0 ? 2 : 1], i * 4); }
  for (const p of parts) if (p.hub) p.geo.setAttribute('aHub', new THREE.BufferAttribute(p.hub, 4)); return found;
}
/** aHub: hub and kind (1 = turns, 2 = also steers); aRoll: how far this car's wheels have turned, and their steering angle. */
function rolling(m) {
  const was = m.onBeforeCompile, key = m.customProgramCacheKey(); m.onBeforeCompile = (sh, r) => {
    was.call(m, sh, r); sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aHub; attribute vec2 aRoll; varying float vWheel;
      vec3 rolled(vec3 p){ float c=cos(aRoll.x), s=sin(aRoll.x); p=vec3(p.x,p.y*c+p.z*s,p.z*c-p.y*s); if(aHub.w>1.5){ float a=cos(aRoll.y), b=sin(aRoll.y); p=vec3(p.x*a-p.z*b,p.y,p.z*a+p.x*b); } return p; }`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nif(aHub.w>.5) objectNormal=rolled(objectNormal);').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWheel=aHub.w; if(aHub.w>.5) transformed=rolled(transformed-aHub.xyz)+aHub.xyz;');
    // A wheel keeps its own colours whatever the body is painted: rubber stays rubber, the rim is bare alloy.
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWheel; float gRim;').replace('#include <alphamap_fragment>', `gRim=0.; if(vWheel>.5){
      #ifdef USE_MAP
      vec3 wt=sampledDiffuseColor.rgb;
      #else
      vec3 wt=diffuseColor.rgb;
      #endif
      float wl=max(wt.r,max(wt.g,wt.b)); gRim=smoothstep(.16,.45,wl); diffuseColor.rgb=vec3(wl)*mix(1.,.66,gRim); }
      #include <alphamap_fragment>`).replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.3,gRim); metalnessFactor=mix(metalnessFactor,.78,gRim);');
  }; m.customProgramCacheKey = () => `roll${key}`; return m;
}

/** Light grey trim on a car is brushed metal, not paper. */
function alloy(m) {
  const key = m.customProgramCacheKey(); m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nfloat gAl;').replace('#include <color_fragment>', '#include <color_fragment>\n{ vec3 t=diffuseColor.rgb; float hi=max(t.r,max(t.g,t.b)), lo=min(t.r,min(t.g,t.b)); gAl=smoothstep(.45,.7,lo)*(1.-smoothstep(.06,.16,hi-lo)); diffuseColor.rgb*=mix(1.,.58,gAl); }').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.32,gAl); metalnessFactor=mix(metalnessFactor,.72,gAl);'); };
  m.customProgramCacheKey = () => `al${key}`; return m;
}
/** Public buses here are white with a light green band, whoever runs them. */
function livery(geo) { const C = geo.attributes.color.array; for (let i = 0; i < C.length; i += 3) { const [r, g, b] = [C[i], C[i + 1], C[i + 2]]; if (g > 0.9 && b > 0.5) C.set([0.86, 0.88, 0.86], i); else if (g > 0.5 && b < 0.1) C.set([0.3, 0.62, 0.05], i); } }

/** Vehicle types ready for instancing. */
export function buildFleet(models) {
  const tail = lampMaterial(false), head = lampMaterial(true), glass = new THREE.MeshPhysicalMaterial({ color: 0x05070a, metalness: 0.1, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0, envMapIntensity: 1.25, side: THREE.DoubleSide });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xa9adb1, metalness: 0.9, roughness: 0.22, side: THREE.DoubleSide }), trimOf = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }), trim = trimOf();
  const plates = new THREE.MeshStandardMaterial({ map: plateTexture(), roughness: 0.45, side: THREE.DoubleSide });
  return Object.entries(SPEC).map(([name, spec], n) => {
    const src = models[name], box = new THREE.Box3(), parts = []; for (const p of src) { p.geo.computeBoundingBox(); box.union(p.geo.boundingBox); } const size = box.getSize(new THREE.Vector3());
    const axles = hubs(src), own = (p, m) => (p.hub ? rolling(m === chrome || m === trim || m === glass ? m.clone() : m) : m); const biggest = src.filter((p) => p.role === 'tex' || p.role === 'paint' || p.role === 'col').sort((a, b) => b.geo.index.count - a.geo.index.count)[0];
    for (const p of src) {
      if (p.role === 'tail' || p.role === 'head') { parts.push({ geo: p.geo, mat: new THREE.MeshStandardMaterial({ map: p.map, vertexColors: !!p.geo.attributes.color, roughness: 0.2, side: THREE.DoubleSide }) }); continue; }
      if (spec.bus) { if (p.role === 'tex' && p.geo.index.count < 30) continue; if (p.role === 'col') livery(p.geo); } // the maker's lettering goes, the country's colours come
      const painted = p.role === 'paint';
      if (painted) parts.push({ geo: p.geo, mat: own(p, paintMaterial(p, p.role === 'paint' && !p.map ? null : spec.tint)), farMat: own(p, paintMaterial(p, p.role === 'paint' && !p.map ? null : spec.tint, true)), tinted: true, body: true });
      else if (p.role === 'glass') parts.push({ geo: p.geo, mat: glass }); else if (p.role === 'chrome') parts.push({ geo: p.geo, mat: own(p, chrome) });
      else parts.push({ geo: p.geo, mat: own(p, p.role === 'col' ? (spec.bus ? trim : alloy(trimOf())) : spec.bus ? new THREE.MeshStandardMaterial({ map: p.map, color: p.color, roughness: 0.6, side: THREE.DoubleSide }) : alloy(new THREE.MeshStandardMaterial({ map: p.map, color: p.color, roughness: 0.6, side: THREE.DoubleSide }))), body: p === biggest || p.geo.index.count > 4500 });
    }
    const solid = src.filter((p) => p.role !== 'glass'), T = lens(solid, 1, spec.tail), H = lens(solid, -1, spec.head);
    parts.push({ geo: T.geo, mat: tail, lamp: 'tail' }, { geo: H.geo, mat: head, lamp: 'head' });
    if (spec.bar) { const b = lens(solid, 1, [0.05, 0.72, ...spec.bar], 0.02); parts.push({ geo: b.geo, mat: tail, lamp: 'tail' }); }
    const pl = [1, -1].map((dir, i) => { const y = spec.plate[i], f = surface(solid, dir, [-PLATE[0] / 2, PLATE[0] / 2, y - PLATE[1] / 2, y + PLATE[1] / 2], 6, 2), z = Math.max(...f.D) + 0.012, g = new THREE.PlaneGeometry(...PLATE), U = g.attributes.uv; for (let k = 0; k < 4; k++) U.setXY(k, (n % 2) * 0.5 + U.getX(k) * 0.5, 1 - ((n >> 1) % 4) * 0.25 - 0.25 + 0.03 + U.getY(k) * 0.19); if (dir < 0) g.rotateY(Math.PI); return g.translate(0, y, z * dir); });
    for (const g of pl) parts.push({ geo: g, mat: plates });
    return { name, wr: axles[0]?.r ?? 0.33, base: axles.length ? Math.max(...axles.map((a) => a.z)) - Math.min(...axles.map((a) => a.z)) : 2.7, w: spec.w, heavy: !!spec.heavy, bus: !!spec.bus, L: size.z, W: size.x, parts, lampX: (spec.tail[0] + spec.tail[1]) / 2, headX: (spec.head[0] + spec.head[1]) / 2, lampY: [(spec.tail[2] + spec.tail[3]) / 2, (spec.head[2] + spec.head[3]) / 2], tz: T.z, hz: H.z };
  });
}
/* What Israeli roads look like: mostly white, silver and grey. */
const PAINTS = [[0.3, 0xe9ebec], [0.17, 0xa3a8ad], [0.15, 0x5a5f66], [0.14, 0x14161a], [0.07, 0x1f3f78], [0.06, 0x8f1219], [0.04, 0x6e7d8c], [0.03, 0x8d7d63], [0.02, 0x1f5a4a], [0.02, 0xc06a12]];
export function randomPaint(type, r) { const c = new THREE.Color(); if (type.heavy) return c.set(r < 0.85 ? 0xe9ebec : 0xa3a8ad); let t = r; for (const [w, h] of PAINTS) { if ((t -= w) <= 0) return c.set(h); } return c.set(0xe9ebec); }
