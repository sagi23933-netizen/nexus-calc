import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BRANDS, brandOf, SHEET, sheet } from './brands.js';
import { through } from './scenery.js';
import { lerp } from './util.js';

const LOW = 4.75, TALL = 0.95, M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), V = new THREE.Vector3(), C = new THREE.Color();
export const areaOf = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[i], r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; } return a / 2; };
/** The smallest box round a footprint: middle, direction of its long side, half length and half depth. */
export function boxOf(p) {
  let best = null; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.5) continue; const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l; let s0 = 1e9, s1 = -1e9, t0 = 1e9, t1 = -1e9; for (const q of p) { const s = q[0] * ux + q[1] * uy, t = -q[0] * uy + q[1] * ux; s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t); } const A = (s1 - s0) * (t1 - t0); if (!best || A < best.A - 1e-6) best = { A, ux, uy, s0, s1, t0, t1 }; }
  if (!best) return null; let { ux, uy, s0, s1, t0, t1 } = best; const s = (s0 + s1) / 2, t = (t0 + t1) / 2, x = s * ux - t * uy, y = s * uy + t * ux; let a = (s1 - s0) / 2, b = (t1 - t0) / 2; if (b > a) { [a, b] = [b, a]; [ux, uy] = [-uy, ux]; } return { x, y, ux, uy, a, b, fill: Math.abs(areaOf(p)) / (best.A || 1) };
}
/** A footprint without the corners that do not matter, running counter-clockwise. */
export function tidy(p) { const q = p.filter((a, i) => { const b = p[(i + 1) % p.length]; return Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.35; }), out = q.filter((b, i) => { const a = q[(i + q.length - 1) % q.length], c = q[(i + 1) % q.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / l > 0.3; }); return areaOf(out) < 0 ? out.reverse() : out; }

/** Collects painted solids and picture panels, and turns them into two meshes. */
class Kit {
  constructor() { this.solid = []; this.sign = []; }
  /** A solid in one colour; glow: how strongly the station's own light falls on it at night. */
  add(g, color, glow = 0, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) { if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv'); const n = g.attributes.position.count, c = new Float32Array(n * 3), w = new Float32Array(n).fill(glow); C.set(color); for (let i = 0; i < n; i++) { c[i * 3] = C.r; c[i * 3 + 1] = C.g; c[i * 3 + 2] = C.b; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aWho', new THREE.BufferAttribute(w, 1)); g.applyMatrix4(M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), ONE)); this.solid.push(g); return this; }
  box(w, h, d, color, glow, x, y, z, ry = 0) { return this.add(new THREE.BoxGeometry(w, h, d), color, glow, x, y, z, ry); }
  /** One picture of the company's sheet on a flat panel that looks along +z before it is turned. */
  panel(k, w, h, x, y, z, ry = 0, round = false, rx = 0) { const g = (round ? new THREE.CircleGeometry(0.5, 30).scale(w, h, 1) : new THREE.PlaneGeometry(w, h)).toNonIndexed(), [sx, sy, sw, sh] = SHEET[k], U = g.attributes.uv; for (let i = 0; i < U.count; i++) U.setXY(i, (sx + U.getX(i) * sw) / 1024, 1 - (sy + (1 - U.getY(i)) * sh) / 1024); g.applyMatrix4(M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, 0, 'YXZ')), ONE)); this.sign.push(g); return this; }
  /** Take in another kit, moved and turned. */
  take(k, x, y, z, ry = 0) { const m = new THREE.Matrix4().compose(V.set(x, y, z), Q.setFromEuler(E.set(0, ry, 0, 'YXZ')), ONE); for (const g of k.solid) this.solid.push(g.clone().applyMatrix4(m)); for (const g of k.sign) this.sign.push(g.clone().applyMatrix4(m)); return this; }
  pack() { const join = (l) => (l.length > 1 ? mergeGeometries(l) : l[0]); if (this.solid.length) this.solid = [join(this.solid)]; if (this.sign.length) this.sign = [join(this.sign)]; return this; }
}
const tube = (pts, r, n = 14) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n, r, 6);

/** A dispenser 1.9 m long, seen alike from both sides: cabinet, head with its screen, tower with the nozzles. */
function pump(b) {
  const k = new Kit(), grey = '#aeb3b6', dark = '#3b4044'; k.box(1.16, 0.96, 0.56, grey, 0.28, -0.3, 0.6, 0).box(1.2, 0.05, 0.6, '#c9cdcf', 0.3, -0.3, 1.1, 0).box(0.46, 1.84, 0.5, '#c3c7c9', 0.3, 0.55, 1.02, 0).box(0.5, 0.1, 0.54, b.pump, 0.4, 0.55, 1.98, 0);
  k.box(0.7, 0.62, 0.42, '#9da3a7', 0.28, -0.24, 1.44, 0).box(0.74, 0.05, 0.46, dark, 0.2, -0.24, 1.77, 0);
  for (const s of [1, -1]) {
    const t = s > 0 ? 0 : Math.PI; k.panel('pump', 1.0, 0.84, -0.3, 0.6, s * 0.284, t); k.box(0.34, 0.2, 0.02, '#0c1418', 0, -0.34, 1.58, s * 0.215).box(0.28, 0.14, 0.01, '#cfe6ff', 1.5, -0.34, 1.58, s * 0.228).box(0.2, 0.22, 0.03, '#565d62', 0.2, -0.06, 1.42, s * 0.215); k.panel('board', 0.62, 0.3, -0.24, 1.97, s * 0.03, t);
    for (const [i, c] of ['#1f9e46', '#2b56c8'].entries()) { const x = 0.45 + i * 0.2; k.box(0.09, 0.2, 0.1, '#23272a', 0.15, x, 1.2, s * 0.28).box(0.07, 0.17, 0.08, c, 0.4, x, 1.34, s * 0.31).add(tube([[x, 1.25, s * 0.33], [x + 0.03, 0.7, s * 0.42], [x + 0.06, 0.34, s * 0.44], [x + 0.14, 0.5, s * 0.36], [x + 0.1, 1.7, s * 0.28]], 0.017, 16), '#101214', 0); k.box(0.16, 0.62, 0.012, i ? '#e9ecee' : '#2aa84f', 0.3, x, 1.68, s * 0.256); }
  }
  k.box(0.03, 0.34, 0.03, dark, 0.1, -0.24, 1.84, 0); return k.pack();
}
/** A raised island with its pumps, a column through the roof, bins and bollards. Along x, `n` pumps. */
function island(b, n, one, column) {
  const k = new Kit(), L = n * 2.5 + 1.1, red = b.key === 'delek' || b.key === 'sonol'; const s = new THREE.Shape(); const r = 0.6; s.moveTo(-L / 2 + r, -r); s.lineTo(L / 2 - r, -r); s.absarc(L / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2); s.lineTo(-L / 2 + r, r); s.absarc(-L / 2 + r, 0, r, Math.PI / 2, Math.PI * 1.5); const g = new THREE.ExtrudeGeometry(s, { depth: 0.17, bevelEnabled: false, curveSegments: 8 }).rotateX(-Math.PI / 2); k.add(g, '#a8a69f', 0.3); k.add(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.01, bevelSegments: 1, curveSegments: 8 }).rotateX(-Math.PI / 2), red ? '#b9151f' : '#d8b514', 0.3, 0, 0.05);
  for (let i = 0; i < n; i++) k.take(one, (i - (n - 1) / 2) * 2.5 + (column ? 0.28 : 0), 0.17, 0); if (column) { const x = n > 1 ? 0.28 - 0.0 : -L / 2 + 0.62; column(k, x); }
  for (const e of [-1, 1]) for (const z of [-0.34, 0.34]) { const x = e * (L / 2 + 0.28); k.add(new THREE.CylinderGeometry(0.055, 0.055, 0.92, 10), red ? '#c4141f' : '#e8b90e', 0.3, x, 0.46, z); if (red) for (const y of [0.24, 0.62]) k.add(new THREE.CylinderGeometry(0.0565, 0.0565, 0.17, 10), '#f4f4f2', 0.3, x, y, z); }
  return k.pack();
}
/** One edge of the roof, L metres long, looking along +z: the company's own fascia. sign: does it carry the words? */
function edge(k, b, L, M4, lead, sign) {
  const p = new Kit(), y = LOW + TALL / 2; p.box(L + 0.02, TALL, 0.12, b.body, b.glow, 0, y, -0.06);
  if (b.band) { const a = b.key === 'delek' ? Math.min(3.1, L * 0.3) : 0, w = L - a; if (w > 1) { const g = new THREE.CylinderGeometry(0.24, 0.24, w, 14, 1, false, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2); p.add(g, b.band, 0.55, lead * (a / 2), LOW + 0.3, 0); if (b.key === 'delek') p.add(new THREE.ConeGeometry(0.24, 1.0, 14, 1, true, -Math.PI / 2, Math.PI).rotateZ((lead * Math.PI) / 2), b.band, 0.55, lead * (a - L / 2 - 0.5) , LOW + 0.3, 0); } }
  else p.box(L + 0.06, 0.13, 0.15, b.under, 0.6, 0, LOW + 0.065, -0.045);
  p.box(L + 0.06, 0.06, 0.16, b.key === 'paz' ? '#d5d8da' : b.under, 0.3, 0, LOW + TALL + 0.03, -0.05);
  if (sign) {
    if (b.key === 'delek') p.panel('mark', 1.75, 1.75, -lead * (L / 2 - 1.15), LOW + 0.95, 0.15, 0, true).add(new THREE.CylinderGeometry(0.875, 0.875, 0.14, 30).rotateX(Math.PI / 2), '#c9ced2', 0.2, -lead * (L / 2 - 1.15), LOW + 0.95, 0.07);
    else { const w = Math.min(L * 0.8, 4.0), h = Math.min(0.9, (w * 240) / 1024), x = b.key === 'paz' ? 0 : -lead * Math.min(L / 2 - w / 2, L * 0.16); p.panel('word', w, b.key === 'sonol' ? TALL - 0.12 : h, x, b.key === 'sonol' ? LOW + 0.12 + (TALL - 0.12) / 2 : y + 0.02, 0.012); if (b.key === 'sonol') p.panel('mark', 1.3, 1.3, x + w * 0.27, LOW + 0.8, 0.07); if (b.key === 'ten') p.panel('mark', 1.35, 1.35, x - w * 0.16, LOW + 0.72, 0.1, 0, true); }
  }
  for (const g of p.solid) k.solid.push(g.applyMatrix4(M4)); for (const g of p.sign) k.sign.push(g.applyMatrix4(M4));
}
/** The tall sign by the road, both faces alike. */
function totem(b) {
  const k = new Kit(); if (b.key === 'paz') { for (const x of [-0.62, 0.62]) k.box(0.2, 7.6, 0.2, '#c9a21a', 0.3, x, 3.8, 0); k.box(1.62, 3.3, 0.34, '#1b1e21', 0.1, 0, 2.95, 0).box(1.74, 3.42, 0.24, '#c9a21a', 0.3, 0, 2.95, 0).box(1.9, 0.9, 0.3, '#c5161f', 0.5, 0, 5.35, 0); for (const s of [1, -1]) { const t = s > 0 ? 0 : Math.PI; k.panel('tag', 1.86, 0.86, 0, 5.35, s * 0.16, t).panel('slab', 1.5, 3.2, 0, 2.95, s * 0.18, t).panel('mark', 2.5, 2.5, 0, 7.45, s * 0.13, t); } return k.pack(); }
  const H = b.key === 'alon' ? 6.6 : 6.2, w = 1.66; k.box(w, H, 0.36, b.slab, 0.35, 0, H / 2, 0).box(w + 0.07, H + 0.04, 0.2, b.rim, 0.4, 0, H / 2, 0).box(w + 0.3, 0.25, 0.7, '#8d8b85', 0.1, 0, 0.1, 0); for (const s of [1, -1]) { const t = s > 0 ? 0 : Math.PI; k.panel('slab', w - 0.06, H * 0.72, 0, H * 0.52, s * 0.186, t).panel('mark', 2.0, 2.0, 0, H + 0.35, s * 0.2, t, b.key === 'delek' || b.key === 'ten'); } if (b.key === 'delek' || b.key === 'ten') k.add(new THREE.CylinderGeometry(1.0, 1.0, 0.36, 30).rotateX(Math.PI / 2), '#c9ced2', 0.2, 0, H + 0.35, 0); return k.pack();
}

/** Petrol stations at their true place. A station knows its footprint on the map, its company, and the road it opens onto. */
export class Fuel {
  constructor(u, aniso, concrete) {
    this.u = u; this.aniso = aniso; this.looks = new Map(); const night = (m, f) => { m.onBeforeCompile = (sh) => { sh.uniforms.uDark = u.uDark; sh.vertexShader = f.v ? sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aWho; varying float vWho;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWho=aWho;') : sh.vertexShader; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uDark; ${f.v ? 'varying float vWho;' : ''}`).replace('#include <emissivemap_fragment>', f.e); }; m.customProgramCacheKey = () => f.key; return through(m, u); }; this.night = night;
    this.paint = night(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.05 }), { v: true, key: 'fuel', e: '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*vWho*(uDark*.5+.03);' }); this.floor = night(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, map: concrete, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), { v: true, key: 'fuelfloor', e: '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*vWho*uDark*.45;' });
  }
  /** The light of the roof on the ground around it. */
  get pool() { return (this.light ??= new THREE.ShaderMaterial({ uniforms: { uDark: this.u.uDark }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, vertexShader: 'varying vec2 v; void main(){ v=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 v; uniform float uDark; void main(){ vec2 d=max(abs(v)-vec2(.38),0.)/.62; float a=pow(max(0.,1.-length(d)),2.4); gl_FragColor=vec4(vec3(.95,.97,1.)*a*uDark*.05,1.); }' })); }
  /** What one company's stations share: its pictures, its pump, its tall sign. */
  *#look(name) {
    const b = brandOf(name); let l = this.looks.get(b.key); if (l) return l; const t = new THREE.CanvasTexture(yield* sheet(b)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.aniso;
    yield; const one = pump(b); yield; const tall = totem(b); yield; l = { b, one, totem: tall, sign: this.night(new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, alphaTest: 0.5, roughness: 0.4 }), { key: 'fuelsign', e: '#include <emissivemap_fragment>\ntotalEmissiveRadiance*=uDark*.6+.05;' }) }; this.looks.set(b.key, l); return l;
  }
  /** s: { name, x, y, poly (metres, or null), road: { x, y, h } or null, free: may something stand at a spot of the map? }. Yields while it builds; returns a group for the map. */
  *build(s) {
    const { b, one, totem: tall, sign } = yield* this.#look(s.name), g = new THREE.Group(), k = new Kit(); yield; const o = s.poly ? boxOf(s.poly) : null, at = o ?? s, ux = o?.ux ?? 1, uy = o?.uy ?? 0, loc = ([x, y]) => [(x - at.x) * ux + (y - at.y) * uy, (x - at.x) * uy - (y - at.y) * ux]; // map metres to the station's own x and z
    g.position.set(at.x, 0, -at.y); g.rotation.y = Math.atan2(uy, ux); const road = s.road && { p: loc([s.road.x, s.road.y]), h: s.road.h }, along = road ? [Math.sin(road.h) * ux + Math.cos(road.h) * uy, Math.sin(road.h) * uy - Math.cos(road.h) * ux] : [1, 0];
    if (o) {
      const own = o.fill > 0.86 ? [[-o.a, o.b], [o.a, o.b], [o.a, -o.b], [-o.a, -o.b]] : tidy(s.poly).map(loc), shape = new THREE.Shape(own.map(([x, z]) => new THREE.Vector2(x, -z))), flat = (y, up) => { const q = new THREE.ShapeGeometry(shape); q.rotateX(-Math.PI / 2); if (!up) { const I = q.index; for (let i = 0; i < I.count; i += 3) { const a = I.getX(i); I.setX(i, I.getX(i + 1)); I.setX(i + 1, a); } q.computeVertexNormals(); } return q.translate(0, y, 0); };
      k.add(flat(LOW + 0.04, false), b.key === 'paz' ? '#e6e8e8' : '#eef0ef', 0.55).add(flat(LOW + TALL - 0.12, true), '#b6b4ae', 0); yield;
      // The edges: the words hang on those that face the road or are long enough to be read.
      const n = own.length; for (let i = 0; i < n; i++) { const p = own[i], q = own[(i + 1) % n], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz); if (L < 0.2) continue; const m = new THREE.Matrix4().makeRotationY(-Math.atan2(dz, dx)).setPosition((p[0] + q[0]) / 2, 0, (p[1] + q[1]) / 2), nx = -dz / L, nz = dx / L, to = road ? (road.p[0] - (p[0] + q[0]) / 2) * nx + (road.p[1] - (p[1] + q[1]) / 2) * nz : 1; edge(k, b, L, m, 1, L > 3.6 && (to > -2 || L > 9)); yield; }
      // Islands along the long side, under the roof, each with a column that carries it.
      const rows = o.b < 4.4 ? 1 : o.b < 8.2 ? 2 : 3, per = o.a * 2 > 9 ? 2 : 1, many = Math.max(1, Math.floor((o.a * 2 - 1) / (per * 2.5 + 4.6))), inside = (x, z) => { let r = false; for (let i = 0, j = n - 1; i < n; j = i++) if (own[i][1] > z !== own[j][1] > z && x < ((own[j][0] - own[i][0]) * (z - own[i][1])) / (own[j][1] - own[i][1]) + own[i][0]) r = !r; return r; };
      const col = (q, x) => { q.add(b.key === 'paz' || b.key === 'ten' ? new THREE.BoxGeometry(0.42, LOW, 0.42) : new THREE.CylinderGeometry(0.2, 0.2, LOW, 16), b.post, 0.32, x, LOW / 2, 0); }, isle = (this.isles ??= new Map()).get(b.key + per) ?? island(b, per, one, col); this.isles.set(b.key + per, isle);
      let stands = 0; for (let r = 0; r < rows; r++) for (let i = 0; i < many; i++) { const x = (i - (many - 1) / 2) * ((o.a * 2) / many), z = rows === 1 ? 0 : lerp(-o.b, o.b, (r + 0.5) / rows); if ((inside(x, z) || (many === 1 && rows === 1)) && s.free(o.x + x * o.ux + z * o.uy, o.y + x * o.uy - z * o.ux, per * 1.25 + 0.8)) { k.take(isle, x, 0, z); stands++; } yield; }
      if (!stands) for (const [u, v] of [[-0.72, -0.78], [0.72, -0.78], [0.72, 0.78], [-0.72, 0.78]]) { const x = u * o.a, z = v * o.b; if (inside(x, z) && s.free(o.x + x * o.ux + z * o.uy, o.y + x * o.uy - z * o.ux, 0.3)) col({ add: (G, c, w, X, Y) => k.add(G, c, w, X, Y, z) }, x); } // our own way runs under the roof: only its columns
      for (let x = -o.a + 1.8, i = 0; x < o.a - 1 && i < 12; x += 3.4, i++) for (let z = -o.b + 1.7; z < o.b - 1; z += 3.1) if (inside(x, z)) k.box(0.62, 0.05, 0.34, '#ffffff', 2.6, x, LOW + 0.02, z); yield; // the lamps in the ceiling
      // The forecourt reaches from under the roof to the kerb.
      const e = 3.2, pts = own.map(([x, z]) => { const l = Math.hypot(x, z) || 1; return [x + (x / l) * e, z + (z / l) * e]; }); if (road && Math.hypot(...road.p) < o.b + 15) { const half = Math.min(10, o.a + 1); for (const q of [-half, half]) pts.push([road.p[0] + along[0] * q, road.p[1] + along[1] * q]); } const ring = hull(pts), F = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z))), fl = new THREE.ShapeGeometry(F).rotateX(-Math.PI / 2).translate(0, -0.065, 0), nF = fl.attributes.position.count, cl = new Float32Array(nF * 3), gl = new Float32Array(nF); const world = (q) => { const P = q.attributes.position, U = q.attributes.uv; for (let i = 0; i < P.count; i++) U.setXY(i, P.getX(i) / 5, P.getZ(i) / 5); }; world(fl); C.set(b.floor).multiplyScalar(1.9); for (let i = 0; i < nF; i++) { cl.set([C.r, C.g, C.b], i * 3); gl[i] = 0.2; } fl.setAttribute('color', new THREE.BufferAttribute(cl, 3)); fl.setAttribute('aWho', new THREE.BufferAttribute(gl, 1));
      const inner = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, s.under ? -0.05 : 0.02, 0).toNonIndexed(); world(inner); { const m = inner.attributes.position.count, c2 = new Float32Array(m * 3), g2 = new Float32Array(m).fill(0.5); for (let i = 0; i < m; i++) c2.set([C.r * 1.04, C.g * 1.04, C.b * 1.04], i * 3); inner.setAttribute('color', new THREE.BufferAttribute(c2, 3)); inner.setAttribute('aWho', new THREE.BufferAttribute(g2, 1)); }
      const pool = new THREE.Mesh(new THREE.PlaneGeometry((o.a + 11) * 2, (o.b + 11) * 2).rotateX(-Math.PI / 2), this.pool); pool.position.y = 0.06; pool.renderOrder = 3; g.add(pool); const floor = new THREE.Mesh(mergeGeometries([fl.toNonIndexed(), inner]), this.floor); floor.receiveShadow = true; g.add(floor); yield;
    }
    // The tall sign stands between the forecourt and the road, square to the traffic.
    if (s.totem) { const [x, z] = loc(s.totem), d = Math.atan2(along[0], along[1]); k.take(tall, x, 0, z, d); } yield; k.pack(); yield;
    for (const [geo, mat, cast] of [[k.solid[0], this.paint, true], [k.sign[0], sign, false]]) if (geo) { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; m.layers.enable(1); if (cast) m.layers.enable(2); g.add(m); } return g;
  }
}
/** Convex outline of some points, in the order x → z that a shape on the ground needs. */
function hull(p) { const s = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = (l) => { const h = []; for (const q of l) { while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); } h.pop(); return h; }; return [...half(s), ...half(s.reverse())]; }
export { BRANDS, brandOf };
