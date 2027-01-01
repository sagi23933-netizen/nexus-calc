import * as THREE from 'three';
import { Graph } from './graph.js';
import { FACES, LIMITS } from './faces.js';
import { Gantry, wording } from './gantry.js';
import { describe } from './geo.js';
import { litWindows, through } from './scenery.js';
import { mx, my } from './streets.js';
import { angDiff, Frame } from './geo.js';
import { clamp, hash, lerp, smooth } from './util.js';
import { Line } from './line.js';
import { Relief } from './relief.js';
import { work } from './work.js';

const Z = 14, CHUNK = 200, SEE = 520, BAY = 3.33, FLOOR = 3.2, DECK = 6.2, cellKey = (x, y) => Math.floor(x) * 1048576 + Math.floor(y), T = {}, UP = [0, 1, 0];
const WIDTH = { motorway: 11.5, trunk: 8, primary: 7.6, secondary: 7.2, tertiary: 7, minor: 6, residential: 6, unclassified: 6, living_street: 5, service: 4 };
const TAGS = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service'];
const TONES = [[1, 0.97, 0.91], [1, 0.93, 0.82], [0.93, 0.95, 1], [1, 0.9, 0.8], [1.08, 1.06, 1.02], [0.9, 0.86, 0.8]];
/** Kerb to kerb: counted lanes where the map has them, the usual width of such a road where it does not. */
const wide = (r) => (r.lanes ? r.lanes * 3.5 + 1 : (WIDTH[r.cls] ?? 6) * (r.ramp ? 0.55 : 1));
/** Part of a polyline inside a square of a tile, so that neighbouring tiles join instead of overlapping. */
function clip(g, e) {
  const out = []; let run = null; for (let i = 1; i < g.length; i++) { const a = g[i - 1], b = g[i], dx = b.x - a.x, dy = b.y - a.y; let t0 = 0, t1 = 1; for (const [p, q] of [[-dx, a.x], [dx, e - a.x], [-dy, a.y], [dy, e - a.y]]) { if (!p) { if (q < 0) t1 = -1; } else if (p < 0) t0 = Math.max(t0, q / p); else t1 = Math.min(t1, q / p); } if (t0 >= t1) { run = null; continue; } const A = t0 ? { x: a.x + dx * t0, y: a.y + dy * t0 } : a, B = t1 < 1 ? { x: a.x + dx * t1, y: a.y + dy * t1 } : b; if (!run || t0) out.push((run = [A])); run.push(B); if (t1 < 1) run = null; } return out;
}
const box = (p) => p.reduce((b, q) => [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])], [1e9, 1e9, -1e9, -1e9]);
/** Stands in for our own road when the car is not on one: somewhere nobody ever gets. */
const NOWHERE = new Line([[1e7, 1e7], [1e7, 1e7 + 10]], 'nowhere');
/** Growing arrays for one mesh. */
class Mesh3 {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.w = []; this.i = []; }
  vert(x, y, z, n, u, v, c, w = 0) { this.p.push(x, y, z); this.n.push(n[0], n[1], n[2]); this.u.push(u, v); this.c.push(c[0], c[1], c[2]); this.w.push(w); return this.w.length - 1; }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  /** The same, one array at a time. */
  *make(extra) { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.u, 2], ['color', this.c, 3], [extra ?? 'aWho', this.w, 1]]) { const F = new Float32Array(a.length); for (let i = 0; i < a.length; i += 8000) { for (let j = i, e = Math.min(a.length, i + 8000); j < e; j++) F[j] = a[j]; yield; } g.setAttribute(k, new THREE.BufferAttribute(F, n)); } g.setIndex(this.w.length > 65535 ? new THREE.BufferAttribute(Uint32Array.from(this.i), 1) : new THREE.BufferAttribute(Uint16Array.from(this.i), 1)); yield; g.computeBoundingSphere(); return g; }
  build(extra) { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.u, 2], ['color', this.c, 3], [extra ?? 'aWho', this.w, 1]]) g.setAttribute(k, new THREE.BufferAttribute(Float32Array.from(a), n)); g.setIndex(this.i.length > 65535 * 3 || this.w.length > 65535 ? new THREE.BufferAttribute(Uint32Array.from(this.i), 1) : new THREE.BufferAttribute(Uint16Array.from(this.i), 1)); g.computeBoundingSphere(); return g; }
}

/** The surroundings of the real position: houses, side streets, water, bridges, lights and crossings, straight from the map. */
export class Place {
  constructor(streets, tex, u, ground, aniso) {
    this.streets = streets; this.su = u; this.relief = new Relief(); this.tex = tex; this.group = new THREE.Group(); this.group.visible = false; this.graph = new Graph(); this.frame = null; this.tiles = new Map(); this.chunks = new Map(); this.taken = new Set(); this.line = null; this.queue = []; this.uWet = { value: 0 };
    this.walls = ['f1', 'f2'].map((f) => { const m = litWindows(new THREE.MeshStandardMaterial({ map: tex[f], emissiveMap: tex[`${f}_e`], emissive: 0x8a7f70, roughness: 0.8, vertexColors: true }), u, 6, true); return m; });
    this.plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, map: tex.concrete }); this.wet = new THREE.MeshStandardMaterial({ color: 0x16303a, roughness: 0.12, metalness: 0.1 }); this.asphalt = this.#asphalt(); this.ground = this.#ground(ground); this.group.add(this.ground); this.#furniture(aniso); this.gantry = new Gantry(u, aniso); this.group.add(this.gantry.group);
  }
  #asphalt() {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.88 }); m.defines = { USE_UV: '' }; const u = { uAsph: { value: this.tex.asphalt }, uPav: { value: this.tex.pavers }, uWetP: this.uWet };
    m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, u); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 color; attribute float aEnd; varying vec2 vS; varying vec3 vK; varying float vEnd; varying vec3 vPl;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS=uv; vK=color; vEnd=aEnd; vPl=position;');
      // vK: half width, centre line (1) or lane lines (2), pavement (1).
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vS; varying vec3 vK; varying float vEnd; varying vec3 vPl; uniform sampler2D uAsph,uPav; uniform float uWetP; float ln(float x,float c,float w){ float a=fwidth(x); return 1.-smoothstep(w*.5-a*.5,w*.5+a,abs(x-c)); }').replace('#include <color_fragment>', `
        vec3 as=texture2D(uAsph,vPl.xz*.27).rgb/.098, a2=texture2D(uAsph,vPl.zx*.061).rgb/.098; vec3 col=vec3(.094,.095,.098)*mix(as,vec3(1.),.35)*mix(vec3(1.),a2,.5); float d=mod(vS.y,6.), aa=fwidth(vS.y), ds=aa>3.?.4:smoothstep(0.,aa,d)*(1.-smoothstep(2.6,2.6+aa,d)), far=smoothstep(7.,11.,vEnd);
        if(vK.z>.5){ col=texture2D(uPav,vPl.xz*.7).rgb*1.9; col=mix(col,vec3(.62),smoothstep(vK.x-.16,vK.x-.14,abs(vS.x))*.0); }
        else { float mk=0.; if(vK.y>.5&&vK.y<1.5) mk=ln(vS.x,0.,.14)*ds; if(vK.y>1.5){ float q=vS.x+vK.x; float k=floor(q/3.6+.5); mk=(k>.5&&k*3.6<vK.x*2.-1.5)?ln(q,k*3.6,.14)*ds:0.; } mk=max(mk,step(.5,vK.y)*ln(abs(vS.x),vK.x-.25,.13)); col=mix(col,vec3(.6),mk*far*.85); }
        diffuseColor.rgb=col*(1.-.5*uWetP);`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.9,.3,uWetP);'); }; return m;
  }
  /** A grid that is dense around the car and wide at the horizon. */
  #ground(material) { const n = 56, g = new THREE.BufferGeometry(), idx = []; for (const [k, s] of [['position', 3], ['normal', 3], ['uv', 2]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * n * s), s)); for (let i = 0; i < n - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + n; idx.push(a, b, a + 1, a + 1, b, b + 1); } g.setIndex(idx); const m = new THREE.Mesh(g, material); m.frustumCulled = false; m.receiveShadow = true; this.gn = n; return m; }
  *#shape(x, y, L, d0, age) {
    const n = this.gn, P = this.ground.geometry.attributes.position.array, N = this.ground.geometry.attributes.normal.array, U = this.ground.geometry.attributes.uv.array, half = (n - 1) / 2, pos = (i) => { const q = (i - half) / half; return Math.sign(q) * (Math.abs(q) * 130 + 1270 * Math.abs(q) ** 3); }, k0 = clamp(Math.floor((d0 - 400) / 40), 0, 1e6);
    const near = []; if (L !== NOWHERE) for (let d = k0 * 40; d < Math.min(L.len, d0 + 1400); d += 40) { const q = L.at(d, T); near.push(q.x, q.y); }
    /* Beside our own road the ground is flat; farther out it rises and falls as it really does. */
    const f = this.frame, E = (px, py) => this.relief.at(f.x0 + px / f.k, f.y0 - py / f.k), e0 = E(x, y), high = (px, py) => { let m = (px - x) ** 2 + (py - y) ** 2; for (let q = 0; q < near.length; q += 2) { const a = near[q] - px, b = near[q + 1] - py, e = a * a + b * b; if (e < m) m = e; } const w = smooth(330, 620, Math.sqrt(m)); if (!w || e0 == null) return 0; const e = E(px, py); return e == null ? 0 : (Math.max(e, e0 > -20 ? 0 : -500) - e0) * w; };
    for (let i = 0, k = 0; i < n; i++) { yield; if (age !== this.age) return; for (let j = 0; j < n; j++, k++) { const px = x + pos(i), py = y + pos(j); P[k * 3] = px; P[k * 3 + 1] = high(px, py) - 0.16; P[k * 3 + 2] = -py; U[k * 2] = px % 8000; U[k * 2 + 1] = py % 8000; } }
    for (const q of this.chunks.values()) q.h = high((q.x + 0.5) * CHUNK, (q.y + 0.5) * CHUNK); this.high = high; yield;
    for (let i = 0, k = 0; i < n; i++) for (let j = 0; j < n; j++, k++) { const a = i ? k - n : k, b = i < n - 1 ? k + n : k, c = j ? k - 1 : k, d = j < n - 1 ? k + 1 : k, sx = (P[b * 3 + 1] - P[a * 3 + 1]) / (P[b * 3] - P[a * 3]), sz = (P[d * 3 + 1] - P[c * 3 + 1]) / (P[d * 3 + 2] - P[c * 3 + 2] || -1), l = Math.hypot(sx, 1, sz); N[k * 3] = -sx / l; N[k * 3 + 1] = 1 / l; N[k * 3 + 2] = -sz / l; }
    for (const a of Object.values(this.ground.geometry.attributes)) a.needsUpdate = true; this.shaped = [x, y, L, this.rv];
  }

  /* ---- Data ---- */
  /** Bring in the tiles and roads around a position. Returns the car's place in metres. */
  locate(pos, feeds) {
    if (!this.frame || Math.hypot(...this.frame.at(pos.lat, pos.lon)) > 30000) this.#reset(pos); const f = this.frame, [x, y] = f.at(pos.lat, pos.lon), T2 = 2 ** Z, a = mx(pos.lon) * T2, b = my(pos.lat) * T2, r = (700 / f.k) * T2; let fresh = false;
    for (let i = Math.floor(a - r); i <= Math.floor(a + r); i++) for (let j = Math.floor(b - r); j <= Math.floor(b + r); j++) { const k = `${i}/${j}`; if (this.tiles.has(k)) continue; const t = this.streets.get(Z, i, j); if (t && !work.has(`take ${k}`)) { const age = this.age; work.add(`take ${k}`, this.#take(t, k, age), 0); } }
    this.pos = pos; if (this.fresh || feeds.version !== this.fv || this.gov?.version !== this.gv || (this.netAt && Math.hypot(x - this.netAt[0], y - this.netAt[1]) > 1500)) { this.fresh = false; this.fv = feeds.version; this.gv = this.gov?.version; this.netAt = [x, y]; work.add('network', this.#network(feeds, this.age), 0); } this.x = x; this.y = y; return [x, y];
  }
  age = 0;
  #reset(pos) { this.age++; this.frame = new Frame(pos); this.tiles.clear(); this.pools.clear(); for (const c of this.chunks.values()) this.#drop(c); this.chunks.clear(); this.taken.clear(); this.graph.clear(); this.extra = []; this.wetFor = null; this.fv = null; this.line = null; this.shaped = null; this.roadsAt = null; }
  *#take(t, key, age) {
    const at = this.frame.tile(t), e = t.extent, roads = [], names = [], water = []; for (const r of t.roads) { if (r.tunnel) continue; for (const g of clip(r.g, e)) { const p = g.map(at); if (r.one < 0) p.reverse(); roads.push({ p, cls: TAGS[r.rank], ramp: r.ramp, one: !!r.one || r.rank === 0, bridge: r.bridge }); } yield; if (age !== this.age) return; }
    for (const n of t.names) { const p = n.g.map(at); names.push({ t: n.t, ref: n.ref, p, box: box(p) }); yield; } for (const w of t.water) { if (w.length > 3) { const p = w.map(at); p.box = box(p); water.push(p); } yield; }
    for (const b of t.buildings) { yield; if (age !== this.age) return; let cx = 0, cy = 0; for (const q of b.g) { cx += q.x; cy += q.y; } cx /= b.g.length; cy /= b.g.length; if (cx < 0 || cy < 0 || cx >= e || cy >= e) continue; const p = b.g.map(at), c = at({ x: cx, y: cy }), k = cellKey(c[0] / CHUNK, c[1] / CHUNK), q = this.chunks.get(k) ?? { x: Math.floor(c[0] / CHUNK), y: Math.floor(c[1] / CHUNK), b: [], mesh: null }; q.b.push({ p, c, h: b.h, h0: b.h0 }); this.chunks.set(k, q); this.#occupy(p); if (q.mesh) this.#drop(q); }
    this.tiles.set(key, { roads, names, water }); this.pools.clear(); this.fresh = true;
  }
  /** Remember covered ground in cells of 4 metres. */
  #occupy(p) { const C = 4; let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const q of p) { a = Math.min(a, q[0]); b = Math.min(b, q[1]); c = Math.max(c, q[0]); d = Math.max(d, q[1]); } for (let x = Math.floor(a / C); x <= c / C; x++) for (let y = Math.floor(b / C); y <= d / C; y++) { const px = (x + 0.5) * C, py = (y + 0.5) * C; if (inside(p, px, py)) this.taken.add(x * 1048576 + y); } for (let i = 1; i < p.length; i++) { const [ax, ay] = p[i - 1], [bx, by] = p[i], n = Math.ceil(Math.hypot(bx - ax, by - ay) / 3); for (let k = 0; k <= n; k++) this.taken.add(Math.floor(lerp(ax, bx, k / n) / C) * 1048576 + Math.floor(lerp(ay, by, k / n) / C)); } }
  /** The street network: OpenStreetMap's own ways where they have arrived, the vector tiles everywhere else. */
  *#network(feeds, age) {
    const g = new Graph(), f = this.frame, extra = []; const near = new Graph(); for (const w of feeds.ways) { const p = w.geom.map(([a, b]) => f.at(a, b)); g.add(w.id, w.tags, p); near.add(w.id, w.tags, p); yield; } let id = -1;
    for (const t of this.tiles.values()) for (const r of t.roads) { yield; const q = r.p[Math.floor((r.p.length - 1) / 2)], n = r.p[Math.floor((r.p.length - 1) / 2) + 1], x = (q[0] + n[0]) / 2, y = (q[1] + n[1]) / 2, m = near.match(x, y, (Math.atan2(n[0] - q[0], n[1] - q[1]) * 180) / Math.PI, null, 5); r.lanes = m && /(^|\D)\d/.test(m.way.tags.lanes ?? '') ? clamp(parseInt(m.way.tags.lanes, 10), 1, 8) : null; extra.push(r); if (!m) g.add(id--, { highway: r.cls + (r.ramp ? '_link' : ''), oneway: r.one ? 'yes' : '', bridge: r.bridge ? 'yes' : '' }, r.p); }
    g.points = feeds.points.map((q) => { const [x, y] = f.at(q.lat, q.lon); return { ...q, x, y }; }); const lit = g.points.filter((q) => q.kind === 'traffic_signals'); for (const q of this.gov?.near(this.pos, 3000) ?? []) { const [x, y] = f.at(q.lat, q.lon); if (!lit.some((o) => Math.hypot(o.x - x, o.y - y) < 48)) g.points.push({ kind: 'traffic_signals', junction: true, tags: {}, x, y }); } yield; if (age !== this.age) return; g.version = this.graph.version + 1; this.graph = g; this.extra = extra; this.dirty = true;
  }
  /** Name and number of the street at a point, for roads that came without them. */
  name(x, y, h) { let best = null; for (const t of this.tiles.values()) for (const n of t.names) { if (n.box[0] > x + 15 || n.box[2] < x - 15 || n.box[1] > y + 15 || n.box[3] < y - 15) continue; for (let i = 1; i < n.p.length; i++) { const [ax, ay] = n.p[i - 1], [bx, by] = n.p[i]; if (Math.min(ax, bx) > x + 15 || Math.max(ax, bx) < x - 15 || Math.min(ay, by) > y + 15 || Math.max(ay, by) < y - 15) continue; const dx = bx - ax, dy = by - ay, k = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)), d = Math.hypot(ax + dx * k - x, ay + dy * k - y), a = Math.abs(angDiff((Math.atan2(dx, dy) * 180) / Math.PI, h)), c = d + Math.min(a, 180 - a) * 0.3; if (d < 15 && (!best || c < best.c)) best = { c, name: n.t, ref: n.ref }; } } return best; }
  /** Is the ground free at a point given in the car's own coordinates? */
  free = (x, z, r) => { const g = this.group.rotation.y, c = Math.cos(g), s = Math.sin(g), X = this.o.x + x * c - z * s, Y = this.o.y - (x * s + z * c), C = 4; if (this.taken.has(Math.floor(X / C) * 1048576 + Math.floor(Y / C)) || this.#wetAt(Math.floor(X / C), Math.floor(Y / C))) return false; return !this.paved.has(Math.floor(X / 3) * 1048576 + Math.floor(Y / 3)); };
  /** Water, looked up once per cell of 4 metres. */
  #wetAt(i, j) { const k = i * 1048576 + j; let w = this.pools.get(k); if (w === undefined) { const x = (i + 0.5) * 4, y = (j + 0.5) * 4; w = false; for (const t of this.tiles.values()) { for (const p of t.water) if (x > p.box[0] - 3 && x < p.box[2] + 3 && y > p.box[1] - 3 && y < p.box[3] + 3 && inside(p, x, y)) { w = true; break; } if (w) break; } if (this.pools.size > 60000) this.pools.clear(); this.pools.set(k, w); } return w; }
  pools = new Map();
  /** Would an eye at this point be inside a house? */
  solid = (x, z) => { if (!this.o) return false; const g = this.group.rotation.y, c = Math.cos(g), s = Math.sin(g), X = this.o.x + x * c - z * s, Y = this.o.y - (x * s + z * c); return this.taken.has(Math.floor(X / 4) * 1048576 + Math.floor(Y / 4)); };
  paved = new Set();
  /** Do houses line the road here? */
  built = (x, y, h) => { let n = 0; for (const along of [-30, -15, 0, 15, 30]) for (const side of [-46, -36, -27, 27, 36, 46]) { const X = x + Math.sin(h) * along + Math.cos(h) * side, Y = y + Math.cos(h) * along - Math.sin(h) * side; if (this.taken.has(Math.floor(X / 4) * 1048576 + Math.floor(Y / 4))) n++; } return n > 5; };

  /* ---- Drawing ---- */
  /** Put the world around the car: o = the car's place and heading on the map. */
  update(o, line, d, lod = 1, pulled = false) {
    if (pulled !== this.pulled) { this.pulled = pulled; this.dirty = true; } // the lay-by we stand in moves the kerb
    line ??= NOWHERE; this.group.visible = this.tiles.size > 0; if (!this.frame) return; this.o = o; this.d = d; const c = Math.cos(o.h), s = Math.sin(o.h); this.group.rotation.y = o.h; this.group.position.set(-(o.x * c - o.y * s), 0, o.x * s + o.y * c);
    if (line !== this.line) { this.line = line; this.dirty = true; } if (this.dirty || !this.roadsAt || Math.hypot(o.x - this.roadsAt[0], o.y - this.roadsAt[1]) > 130) { this.dirty = false; this.roadsAt = [o.x, o.y]; work.add('streets', this.#streets(line, o.x, o.y, d, this.age), 0); }
    if (!work.has('ground') && (!this.shaped || this.shaped[2] !== line || this.shaped[3] !== this.relief.version || Math.hypot(o.x - this.shaped[0], o.y - this.shaped[1]) > 60)) { const f = this.frame; this.relief.want(f.x0 + o.x / f.k, f.y0 - o.y / f.k, 1500 / f.k); this.rv = this.relief.version; work.add('ground', this.#shape(o.x, o.y, line, d, this.age), 1); }
    const see = SEE * lerp(0.62, 1, lod); let best = null; for (const q of this.chunks.values()) { const x = (q.x + 0.5) * CHUNK - o.x, y = (q.y + 0.5) * CHUNK - o.y, r = Math.hypot(x, y), fwd = x * s + y * c; if (q.mesh) { if (r > see + 260) this.#drop(q); else { q.mesh.visible = r < see + 140; const h = q.h ?? 0; q.mesh.position.y += clamp(h - q.mesh.position.y, -0.4, 0.4); } continue; } if (r > see + 100 || fwd < -CHUNK * 1.1) continue; if (!best || r < best.r) best = { r, q }; } if (best && !work.has('house')) work.add('house', this.#raise(best.q, this.age));
  }
  #drop(q) { if (!q.mesh) return; this.group.remove(q.mesh); q.mesh.traverse((m) => m.geometry?.dispose()); q.mesh = null; }
  get settled() { return !work.busy && !this.fresh && this.tiles.size > 0 && ![...this.chunks.values()].some((q) => !q.mesh && Math.hypot((q.x + 0.5) * CHUNK - this.o.x, (q.y + 0.5) * CHUNK - this.o.y) < 500); }
  #add(g, m, shadow) { const x = new THREE.Mesh(g, m); x.receiveShadow = true; x.castShadow = !!shadow; x.layers.enable(1); x.layers.enable(2); return x; }
  /** A footprint that reaches into our carriageway: the map and the lane count disagree, and the road wins. */
  #intrudes(p) { for (const [i, q] of p.entries()) for (const t of [0, 0.5]) { const n = p[i + 1] ?? q, x = lerp(q[0], n[0], t), y = lerp(q[1], n[1], t), l = this.line.locate(x, y, this.d, 260, 900), c = this.line.cell(Math.floor(l.d / 25)); if (!c) { if (Math.abs(l.off) < 5) return true; continue; } const right = c.cc ? c.lanes * 1.8 : c.lanes * 3.6, left = c.cc ? (c.left ? -(c.lanes * 1.8 + 1 + c.median * 2 + c.left * 3.6) : -c.lanes * 1.8) : -c.left * 3.6; if (l.off < right + 0.8 && l.off > left - 0.8) return true; } return false; }
  /** Houses of one square, walls with the windows of their true height. */
  *#raise(q, age) {
    const W = [new Mesh3(), new Mesh3()], P = new Mesh3(), all = q.b.length; for (const b of [...q.b]) { this.#house(b, W, P); yield; if (age !== this.age) return; } const g = new THREE.Group(); for (const [i, w] of W.entries()) if (w.i.length) { g.add(this.#add(yield* w.make(), this.walls[i])); yield; } if (P.i.length) g.add(this.#add(yield* P.make(), this.plain)); if (age !== this.age || q.b.length !== all || q.mesh) { g.traverse((m) => m.geometry?.dispose()); return; } q.h = this.high?.((q.x + 0.5) * CHUNK, (q.y + 0.5) * CHUNK) ?? 0; g.position.y = q.h; q.mesh = g; this.group.add(g);
  }
  #house({ p, c, h, h0 }, W, P) {
    const seed = hash(c[0] * 0.37 + c[1] * 0.71), n = p.length - 1; let area = 0; for (let i = 0; i < n; i++) area += p[i][0] * p[i + 1][1] - p[i + 1][0] * p[i][1]; area /= 2; const size = Math.abs(area); if (size < 12) return; const L = this.line?.locate(c[0], c[1], this.d, 260, 900); if (L && Math.abs(L.off) < 60 && this.#intrudes(p)) return;
    // Houses whose height nobody has mapped get one that fits their footprint.
    if (h <= 5.01 && size > 90) h = FLOOR * (size > 1500 ? 2 : size > 170 ? 3 + Math.floor(seed * 3) : 2); const floors = Math.max(1, Math.round((h - h0) / FLOOR)), top = h0 + floors * FLOOR, tone = TONES[Math.floor(seed * 5.99)], w = W[seed * 7 % 1 > 0.45 ? 0 : 1], sh = 0.84 + 0.22 * hash(seed * 91), col = tone.map((v) => v * sh), grey = (tone[0] + tone[1] + tone[2]) / 3, body = tone.map((v) => lerp(v, grey, 0.35) * sh * 1.15), low = col.map((v) => v * 0.62), dark = body.map((v) => v * 0.42), foot = body.map((v) => v * 0.72), flip = area > 0, pilotis = h0 < 1 && floors > 2 && seed * 23 % 1 > 0.5, near = L && Math.abs(L.off) < 70;
    for (let i = 0; i < n; i++) {
      let a = p[i], b = p[i + 1]; if (!flip) [a, b] = [b, a]; const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy); if (len < 0.3) continue; const nx = dy / len, nz = dx / len, N = [nx, 0, nz], bays = Math.max(1, Math.round(len / BAY)), wall = (m, y0, y1, v0, v1, u1, c0, c1) => m.quad(m.vert(a[0], y0, -a[1], N, 0.083, v0, c0, seed), m.vert(b[0], y0, -b[1], N, 0.083 + u1, v0, c0, seed), m.vert(b[0], y1, -b[1], N, 0.083 + u1, v1, c1, seed), m.vert(a[0], y1, -a[1], N, 0.083, v1, c1, seed));
      const y0 = h0 + (pilotis ? FLOOR : 0), rows = Math.round((top - y0) / FLOOR); if (pilotis && near && len > 3) { // open ground floor on columns, as in most of the country's housing blocks
        const ix = -nx * 1.9, iz = -nz * 1.9, in0 = (x, y, z, N2, u, v, cl) => P.vert(x, y, z, N2, u, v, cl), e0 = [a[0] + ix, -a[1] + iz], e1 = [b[0] + ix, -b[1] + iz]; P.quad(in0(e0[0], h0 - 0.3, e0[1], N, 0, 0, dark), in0(e1[0], h0 - 0.3, e1[1], N, len / 4, 0, dark), in0(e1[0], y0, e1[1], N, len / 4, 0.8, dark), in0(e0[0], y0, e0[1], N, 0, 0.8, dark)); const D = [0, -1, 0]; P.quad(in0(a[0], y0, -a[1], D, 0, 0, dark), in0(e0[0], y0, e0[1], D, 0, 0.5, dark), in0(e1[0], y0, e1[1], D, len / 4, 0.5, dark), in0(b[0], y0, -b[1], D, len / 4, 0, dark));
        const m = Math.max(1, Math.round(len / 4.6)), ux = dx / len, uy = dy / len; for (let j = 0; j <= m; j++) { const t = Math.min(len - 0.25, Math.max(0.25, (j / m) * len)), x = a[0] + ux * t, z = -(a[1] + uy * t), w = 0.24, C = [[-w, 0, ux, -uy, N], [w, 0, ux, -uy, [ux, 0, -uy]], [w, 0.48, ux, -uy, N], [-w, 0.48, ux, -uy, [-ux, 0, uy]]].map(([s, r]) => [x + ux * s - nx * r, z - uy * s - nz * r]); for (const [i0, i1, n2] of [[0, 1, N], [1, 2, [ux, 0, -uy]], [3, 0, [-ux, 0, uy]]]) { const p0 = C[i0], p1 = C[i1]; P.quad(P.vert(p0[0], h0 - 0.3, p0[1], n2, 0, 0, foot), P.vert(p1[0], h0 - 0.3, p1[1], n2, 0.12, 0, foot), P.vert(p1[0], y0, p1[1], n2, 0.12, 0.8, body), P.vert(p0[0], y0, p0[1], n2, 0, 0.8, body)); } }
      } else if (pilotis) wall(P, h0 - 0.3, y0, 0, 1, len / 4, dark, foot); if (len < 2.2) wall(P, y0, top, 0, 2, len / 4, foot, body); else wall(w, y0 - (pilotis ? 0 : 0.3), top, 0.083, 0.083 + rows / 6, bays / 6, pilotis ? col : low, col); wall(P, top, top + 0.9, 0, 0.3, len / 4, body, body);
      if (near && len > 8 && floors > 2 && floors < 14 && hash(seed * 31 + i) > 0.35) { // balconies, as on every Israeli street
        const k = Math.max(1, Math.round(len / 13)); for (let j = 0; j < k; j++) { const m = (j + 0.5) / k, half = Math.min(2.6, len / k / 2 - 0.8), x = a[0] + dx * m, y = a[1] + dy * m, ux = dx / len, uy = dy / len, ox = nx * 1.5, oz = nz * 1.5; if (half < 1) continue;
          for (let f = pilotis ? 1 : 2; f < floors; f++) { const yy = h0 + f * FLOOR, A = [x - ux * half, -(y - uy * half)], B = [x + ux * half, -(y + uy * half)], lo = yy - 0.18, hi = yy + 0.95, t = 1.06, cl = body.map((v) => v * t), face = (p0, p1, N2) => P.quad(P.vert(p0[0], lo, p0[1], N2, 0, 0, cl), P.vert(p1[0], lo, p1[1], N2, 1, 0, cl), P.vert(p1[0], hi, p1[1], N2, 1, 0.4, cl), P.vert(p0[0], hi, p0[1], N2, 0, 0.4, cl)), A2 = [A[0] + ox, A[1] + oz], B2 = [B[0] + ox, B[1] + oz]; face(A2, B2, N); face(A, A2, [-ux, 0, uy]); face(B2, B, [ux, 0, -uy]); const D = [0, -1, 0], e = dark; P.quad(P.vert(A[0], lo, A[1], D, 0, 0, e), P.vert(B[0], lo, B[1], D, 1, 0, e), P.vert(B2[0], lo, B2[1], D, 1, 1, e), P.vert(A2[0], lo, A2[1], D, 0, 1, e)); P.quad(P.vert(A2[0], yy, A2[1], UP, 0, 0, low), P.vert(B2[0], yy, B2[1], UP, 1, 0, low), P.vert(B[0], yy, B[1], UP, 1, 1, low), P.vert(A[0], yy, A[1], UP, 0, 1, low)); } }
      }
    }
    const ring = p.slice(0, n).map((q) => new THREE.Vector2(q[0], q[1])), base = P.w.length, up = [0, 1, 0], roof = body.map((v) => v * 0.9); for (const q of ring) P.vert(q.x, top + 0.02, -q.y, up, q.x / 4, q.y / 4, roof); for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(ring, [])) { const A = ring[a], B = ring[b], C = ring[c]; (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) > 0 ? P.i.push(base + a, base + b, base + c) : P.i.push(base + a, base + c, base + b); }
    if (size > 130 && floors > 2 && inside(p, c[0], c[1])) { // stairwell and solar boilers
      const box = (x, y, z, sx, sy, sz, cl) => { for (const [nx, ny, nz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]]) { const q = [], tx = ny ? [1, 0, 0] : [nz, 0, -nx], ty = ny ? [0, 0, -1] : [0, 1, 0]; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) q.push(P.vert(x + (nx + tx[0] * a + ty[0] * b) * sx, y + (ny + tx[1] * a + ty[1] * b) * sy, z + (nz + tx[2] * a + ty[2] * b) * sz, [nx, ny, nz], a, b, cl)); P.quad(...q); } };
      box(c[0], top + 1.3, -c[1], 2, 1.3, 2.3, body); if (near) for (let k = 0; k < 6; k++) { const x = c[0] + (hash(seed * 7 + k) - 0.5) * 14, y = c[1] + (hash(seed * 11 + k) - 0.5) * 14; if (inside(p, x, y)) box(x, top + 0.9, -y, 0.35, 0.75, 0.35, [1.25, 1.25, 1.22]); }
    }
  }

  /** Side streets, the places where they open onto our road, and bridges across it. */
  *#streets(line, x, y, d, age) {
    const A = new Mesh3(), B = new Mesh3(), paved = new Set(), open = [], q0 = {}, list = [], ends = []; let n = 0;
    for (const r of this.extra ?? []) { if (++n % 24 === 0) yield; let hit = false; for (const q of r.p) if (Math.hypot(q[0] - x, q[1] - y) < 620) { hit = true; break; } if (!hit) for (let i = 1; i < r.p.length; i++) if (Math.hypot((r.p[i][0] + r.p[i - 1][0]) / 2 - x, (r.p[i][1] + r.p[i - 1][1]) / 2 - y) < 400) { hit = true; break; } if (hit) list.push(r); }
    // Which of them meet us, and which pass over?
    const near = (p) => { const l = line.locate(p[0], p[1], d, 260, 900), h = line.at(l.d, q0).h; return { ...l, h }; };
    for (const r of list) { r.lift = 0; r.hide = null; for (let i = 1; i < r.p.length; i++) { yield; const a = r.p[i - 1], b = r.p[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!len) continue; const la = near(a), lb = near(b); if (Math.abs(la.off) > len + 30 && Math.abs(lb.off) > len + 30) continue; const ang = Math.abs(Math.sin(Math.atan2(b[0] - a[0], b[1] - a[1]) - la.h)); if (ang < 0.34 && Math.abs(la.off) < 14 && Math.abs(lb.off) < 14) continue;
        const w = wide(r) / 2 / Math.max(ang, 0.5), meets = (l) => Math.abs(l.off) < 3.2 && l.d > 1 && l.d < line.len - 1; if (meets(la)) open.push({ d: la.d, w, side: Math.sign(lb.off - la.off), cls: r.cls, to: b, from: a }); if (meets(lb)) open.push({ d: lb.d, w, side: Math.sign(la.off - lb.off), cls: r.cls, to: a, from: b }); if (!meets(la) && !meets(lb) && la.off * lb.off < 0 && ang > 0.3) { if (r.bridge) { r.lift = DECK; ends.push(r.p[0], r.p.at(-1)); } else r.hide = lerp(la.d, lb.d, Math.abs(la.off) / (Math.abs(la.off) + Math.abs(lb.off))); } } }
    // Exits with known destinations, and where our own road leads.
    const exits = [], along = []; for (const w of this.graph.ways) { if (!w.one || !(w.tags.destination || w.tags['destination:ref'])) continue; yield; const a = near(w.p[0]); if (Math.abs(a.off) > 9 || a.d < 2) continue; let run = 0, k = 0; while (k < w.p.length - 1 && run < 70) { run += Math.hypot(w.p[k + 1][0] - w.p[k][0], w.p[k + 1][1] - w.p[k][1]); k++; } const b = near(w.p[k]); if (b.d < a.d + run * 0.3 && Math.abs(b.off) < 12) continue; if (Math.abs(b.off) > 5) exits.push({ d: a.d, side: Math.sign(b.off - a.off), tags: w.tags, x: w.p[0][0], y: w.p[0][1] }); else along.push({ d: a.d, e: b.d, tags: w.tags }); }
    // Where our way turns from one road into another, the whole corner is open ground.
    for (let c = Math.max(0, Math.floor((d - 120) / 5) * 5); c < Math.min(line.len, d + 900); c += 5) { const t = Math.abs(line.at(c + 14, q0).h - line.at(c - 14, {}).h); if (t < 0.6) continue; let e = c, top = t; while (e < line.len) { const q = Math.abs(line.at(e + 19, q0).h - line.at(e - 9, {}).h); if (q < 0.6) break; top = Math.max(top, q); e += 5; } const g = line.cell(Math.floor(c / 25)), reach = g ? (g.cc ? g.cc + g.median + g.left * 3.6 : Math.max(g.left, g.lanes) * 3.6) : 8; open.push({ d: (c + e) / 2, w: (e - c) / 2 + 3 + Math.min(1.1, Math.tan(Math.min(top, 1.7) / 2)) * (reach + 2), side: 0, cls: 'corner' }); c = e + 15; yield; }
    // A route that comes back to the same junction crosses its own earlier arm there.
    for (const k of open.filter((o) => o.cls === 'corner')) { const a = { ...line.at(k.d, q0) }; for (let s = Math.max(0, d - 120), last = -99; s < Math.min(line.len, d + 900); s += 5) { if (Math.abs(s - k.d) < k.w + 25 || s - last < 30) continue; const b = line.at(s, q0); if (Math.hypot(b.x - a.x, b.y - a.y) < 13) { last = s; open.push({ d: s, w: 13, side: 0, cls: 'corner' }); } } yield; }
    const climb = (p) => { let h = 0; for (const e of ends) h = Math.max(h, DECK * smooth(0, 1, 1 - Math.hypot(p[0] - e[0], p[1] - e[1]) / 105)); return h; };
    for (const r of list) {
      yield; if (age !== this.age) return; const half = wide(r) / 2, raised = r.lift || (ends.length && r.p.some((p) => climb(p) > 0.3)), path = []; for (let i = 0; i < r.p.length; i++) { const b = r.p[i]; if (i && (raised || r.p.length < 3)) { const a = r.p[i - 1], n = Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / 12); for (let k = 1; k <= n; k++) path.push([lerp(a[0], b[0], k / (n + 1)), lerp(a[1], b[1], k / (n + 1))]); } path.push(b); }
      const own = []; for (const p of path) { const l = near(p); own.push({ ...l, in: Math.abs(l.off) < 16 }); if (own.length % 4 === 0) yield; } const total = path.reduce((s, p, i) => s + (i ? Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]) : 0), 0); let s = 0, prev = null;
      for (let i = 0; i < path.length; i++) {
        if (i % 4 === 3) yield; const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], c = path[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l; if (i) s += Math.hypot(c[0] - path[i - 1][0], c[1] - path[i - 1][1]); const h = r.lift ? r.lift : raised ? climb(c) : 0, o = own[i], par = Math.abs(Math.cos(Math.atan2(b[0] - a[0], b[1] - a[1]) - o.h)) > 0.9, along = line.cell(Math.floor(o.d / 25)), cover = along ? (along.one && along.left ? [-(along.median * 2 + 1 + along.left * 3.6 + along.lanes * 1.8 + 3), along.lanes * 1.8 + 3] : [-(along.lanes * 3.6 + 2), along.lanes * 3.6 + 2]) : [-4, 4];
        const skip = h < 3 && ((o.in && par && o.off > cover[0] && o.off < cover[1]) || (r.hide != null && Math.abs(o.d - r.hide) < 40 && Math.abs(o.off) < 24)); const row = skip ? null : { c, nx, ny, s, h, e: Math.min(s, total - s) }; if (row && prev) this.#ribbon(A, B, prev, row, half, r, paved); prev = row;
      }
    }
    const made = { roads: A.i.length ? yield* A.make('aEnd') : null, decks: B.i.length ? yield* B.make() : null }; if (age !== this.age) return; line.open = open; line.exits = exits; line.along = along; this.paved = paved;
    for (const [k, mat] of [['roads', this.asphalt], ['decks', this.plain]]) { if (this[k]) { this.group.remove(this[k]); this[k].geometry.dispose(); this[k] = null; } if (made[k]) { this[k] = this.#add(made[k], mat, k === 'decks'); this[k].frustumCulled = false; this.group.add(this[k]); } }
    if (line === this.line) this.#stand(); yield; if (this.wetFor === this.tiles.size) return; this.wetFor = this.tiles.size; if (this.lake) { this.group.remove(this.lake); this.lake.geometry.dispose(); this.lake = null; } const S = new Mesh3(); for (const t of this.tiles.values()) for (const p of t.water) { yield; const b = S.w.length, ring = p.slice(0, -1).map((q) => new THREE.Vector2(q[0], q[1])); for (const q of ring) S.vert(q.x, -0.08, -q.y, [0, 1, 0], 0, 0, [1, 1, 1]); for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(ring, [])) { const A = ring[i], B2 = ring[j], C = ring[k]; (B2.x - A.x) * (C.y - A.y) - (B2.y - A.y) * (C.x - A.x) > 0 ? S.i.push(b + i, b + j, b + k) : S.i.push(b + i, b + k, b + j); } } if (S.i.length && age === this.age) { this.lake = this.#add(yield* S.make(), this.wet); this.group.add(this.lake); }
  }
  #ribbon(A, B, a, b, half, r, paved) {
    const mark = r.cls === 'service' || r.ramp ? 0 : r.one ? 2 : r.cls === 'minor' ? 0 : 1, up = [0, 1, 0], strip = (m, w, y, k) => { const v = (q, sd) => m.vert(q.c[0] + q.nx * w * sd, q.h + y, -(q.c[1] + q.ny * w * sd), up, sd * w, q.s, k, q.e); m.quad(v(a, -1), v(a, 1), v(b, 1), v(b, -1)); };
    strip(A, half, -0.03, [half, mark, 0]); if (!r.ramp && r.cls !== 'motorway' && r.cls !== 'trunk' && r.cls !== 'service' && a.h < 1) strip(A, half + 2, -0.09, [half + 2, 0, 1]);
    const n = Math.ceil(Math.hypot(b.c[0] - a.c[0], b.c[1] - a.c[1]) / 2.5), W = Math.ceil(half / 2.5); if (a.h < 1) for (let i = 0; i <= n; i++) for (let j = -W; j <= W; j++) { const t = i / n, px = lerp(a.c[0], b.c[0], t) + a.nx * ((j * half) / W), py = lerp(a.c[1], b.c[1], t) + a.ny * ((j * half) / W); paved.add(Math.floor(px / 3) * 1048576 + Math.floor(py / 3)); }
    if (a.h > 0.4 || b.h > 0.4) for (const sd of [-1, 1]) { const w = half + 0.5, c = [0.62, 0.6, 0.56], N = [a.nx * sd, 0, -a.ny * sd], at = (q, y) => B.vert(q.c[0] + q.nx * w * sd, y, -(q.c[1] + q.ny * w * sd), N, q.s / 4, y / 4, c), lo = (q) => (r.lift ? q.h - 1.1 : -0.3), q = [at(a, lo(a)), at(b, lo(b)), at(b, b.h + 0.9), at(a, a.h + 0.9)]; sd > 0 ? B.quad(...q) : B.quad(q[1], q[0], q[3], q[2]); const M = [-N[0], 0, -N[2]], g = (k, o, y) => B.vert(k.c[0] + k.nx * (w - o) * sd, y, -(k.c[1] + k.ny * (w - o) * sd), M, k.s / 4, y / 4, c), i = [g(a, 0.3, a.h - 0.1), g(b, 0.3, b.h - 0.1), g(b, 0.3, b.h + 0.9), g(a, 0.3, a.h + 0.9)]; sd > 0 ? B.quad(i[1], i[0], i[3], i[2]) : B.quad(...i); }
    if (r.lift) { const D = [0, -1, 0], c = [0.4, 0.39, 0.37], v = (q, sd) => B.vert(q.c[0] + q.nx * (half + 0.5) * sd, q.h - 1.1, -(q.c[1] + q.ny * (half + 0.5) * sd), D, sd, q.s / 4, c); B.quad(v(a, 1), v(a, -1), v(b, -1), v(b, 1)); }
  }

  /* ---- Signals, signs and crossings ---- */
  #furniture(aniso) {
    const steel = new THREE.MeshStandardMaterial({ color: 0x8b9094, metalness: 0.6, roughness: 0.5 }), black = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6 }), cyl = (r, h, x, y, z) => new THREE.CylinderGeometry(r, r, h, 10).translate(x, y, z), lens = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, emissive: c, emissiveIntensity: 0.12 });
    const disc = (c, y) => [new THREE.CircleGeometry(0.11, 18).translate(0, y, 0.161), lens(c)], sign = (draw) => { const cv = document.createElement('canvas'); cv.width = cv.height = 256; draw(cv.getContext('2d')); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.3, roughness: 0.5, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.06 }); };
    const plate = (m, s = 0.72) => [[cyl(0.035, 2.7, 0, 1.35, 0), steel], [new THREE.PlaneGeometry(s, s).translate(0, 2.65, 0.05), m]];
    const KINDS = {
      traffic_signals: [[cyl(0.07, 3.1, 0, 1.55, 0), steel], [new THREE.BoxGeometry(0.34, 0.98, 0.3).translate(0, 3.5, 0), black], disc(0x4a0f0b, 3.82), disc(0x4d360c, 3.5), disc(0x0b3a24, 3.18)],
      ...Object.fromEntries(['stop', 'give_way', ...LIMITS.map((v) => `limit${v}`)].map((k) => [k, plate(sign(FACES[k]))])), crossing: plate(sign(FACES.crossing), 0.66),
      speed_camera: [[cyl(0.09, 3.2, 0, 1.6, 0), steel], [new THREE.BoxGeometry(0.55, 0.75, 0.5).translate(0, 3.4, 0), new THREE.MeshStandardMaterial({ color: 0xd9a514, roughness: 0.5 })], [new THREE.CircleGeometry(0.13, 20).translate(0, 3.45, 0.255), black]],
    }; KINDS.crossing_sign = KINDS.crossing;
    const seen = new Set(), u = this.su; this.things = Object.fromEntries(Object.entries(KINDS).map(([k, l]) => [k, l.map(([g, m]) => { const x = new THREE.InstancedMesh(g, seen.has(m) ? m : (seen.add(m), through(m, u)), 40); x.count = 0; x.frustumCulled = false; x.castShadow = true; x.layers.enable(1); this.group.add(x); return x; })]));
    const zm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); zm.defines = { USE_UV: '' }; zm.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvZ=position.x*length(instanceMatrix[0].xyz);'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vZ;').replace('#include <color_fragment>', 'float zq=abs(fract(vZ)-.5), za=fwidth(vZ); diffuseColor=vec4(vec3(.68),za>.6?.45:.9*(1.-smoothstep(.25-za*.5,.25+za*.5,zq)));'); };
    this.zebra = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 3.6).rotateX(-Math.PI / 2), zm, 24); this.zebra.count = 0; this.zebra.frustumCulled = false; this.zebra.receiveShadow = true; this.zebra.renderOrder = 1; this.group.add(this.zebra);
  }
  /** Direction signs a little before every exit that the map has words for. */
  #directions() {
    const L = this.line, out = [], ways = this.graph.ways, big = new Set(ways.filter((w) => w.tags.highway === 'motorway' && w.tags.ref).flatMap((w) => w.tags.ref.split(';'))); for (const e of [...(L.exits ?? [])].sort((a, b) => a.d - b.d)) {
      const d = Math.max(4, e.d - 32); if (d < this.d - 30 || d > this.d + 800 || out.length >= 4 || out.some((o) => d - o.d < 30)) continue; const r = L.cell(Math.floor(d / 25)); if (!r) continue; const near = this.graph.points.find((q) => q.kind === 'motorway_junction' && Math.hypot(q.x - e.x, q.y - e.y) < 14), exit = wording(e.tags, near?.tags['name:he'] ?? near?.tags.name ?? ''); if (!exit) continue;
      const on = (L.along ?? []).find((a) => a.d > e.d - 40 && a.d < e.d + 120), ahead = on ? wording(on.tags) : null, c = L.at(d, {}), right = r.cc ? r.lanes * 1.8 + r.shoulder : r.lanes * 3.6 + 0.6 + r.shoulder, left = r.cc ? -r.lanes * 1.8 : 0; out.push({ d, x: c.x, y: c.y, h: c.h, side: e.side, post: e.side > 0 ? right + 1.3 : left - 0.5, at: e.side > 0 ? right - 1.6 : left + 2, through: e.side > 0 ? right - 6.7 : left + 7.1, exit, ahead, blue: r.cls === 'motorway' || big.has(r.ref), motorways: big });
    } this.gantry.show(out); this.boards = out;
  }
  /** Stand every mapped signal, sign and crossing of our own road where it belongs. */
  #stand() {
    const o = new THREE.Object3D(), q = {}, n = {}, painted = []; this.alerts = []; this.posts = []; this.zebra.count = 0; for (const l of Object.values(this.things)) for (const m of l) m.count = 0;
    const lamps = [], order = this.graph.points.filter((t) => Math.hypot(t.x - this.x, t.y - this.y) < 800).map((t) => [t, this.line.locate(t.x, t.y, this.d, 260, 900)]).sort((a, b) => a[1].d - b[1].d);
    for (const [t, l] of order) {
      const r = this.line.cell(Math.floor(l.d / 25)); if (!r || Math.abs(l.off) > (t.kind === 'speed_camera' ? 16 : t.junction ? 24 : t.sign ? 11 : 3.5) || (t.sign && (l.off < -2.5 || t.tags.direction === 'backward'))) continue; if (t.junction) { let e = l.d - 7; for (const g of this.line.open) if (Math.abs(g.d - l.d) < 26) e = Math.min(e, g.d - g.w - 3); l.d = Math.max(0, e); } // the official point is the middle of the junction; the lamp stands at the stop line
      if (t.kind === 'traffic_signals') { if (lamps.some((e) => l.d - e < 32)) continue; lamps.push(l.d); } // one pair per junction, where we stop
      const c = this.line.at(l.d, q), bay = this.pulled ? Math.max(r.shoulder, 2.8) : r.shoulder, right = r.cc ? r.lanes * 1.8 + bay : r.lanes * 3.6 + 0.6 + bay, rx = Math.cos(c.h), ry = -Math.sin(c.h), set = this.things[t.kind]; if (t.kind === 'speed_camera' || t.kind === 'traffic_signals') this.alerts.push({ kind: t.kind, d: l.d });
      if (t.kind !== 'motorway_junction') this.posts.push({ kind: t.kind, d: l.d, id: `${t.kind}|${Math.round(t.x)}|${Math.round(t.y)}`, x: c.x + rx * (right + 0.9), y: c.y + ry * (right + 0.9), lit: /signals/.test(t.tags?.crossing ?? '') });
      const lat = right + 0.9, put = (m, lt, y, turn, sx = 1) => { if (m.count >= m.instanceMatrix.count) return; o.position.set(c.x + rx * lt, y, -(c.y + ry * lt)); o.rotation.set(0, -c.h + turn, 0); o.scale.set(sx, 1, 1); o.updateMatrix(); m.setMatrixAt(m.count++, o.matrix); m.instanceMatrix.needsUpdate = true; };
      if (set && !(t.kind === 'crossing' && /signals/.test(t.tags.crossing ?? ''))) { if ((n[t.kind] = (n[t.kind] ?? 0) + 1) < 20) for (const m of set) { put(m, lat, 0, 0); if (t.kind === 'traffic_signals' && r.lanes > 1) put(m, r.cc ? -r.lanes * 1.8 - 0.9 : 0, 0, 0); } }
      if (t.kind === 'crossing' && t.tags['crossing:markings'] !== 'no' && t.tags.crossing !== 'unmarked' && !painted.some((z) => Math.hypot(z[0] - t.x, z[1] - t.y) < 9)) { painted.push([t.x, t.y]);
        // In a bend or at the mouth of another street the crossing lies square to the street it belongs to.
        const w = this.graph.match(t.x, t.y, null, null, 5), [a, b] = w ? [w.way.p[w.seg], w.way.p[w.seg + 1]] : [], own = w ? Math.atan2(b[0] - a[0], b[1] - a[1]) : c.h; if (Math.abs(Math.sin(own - c.h)) > 0.26) { const k = describe(w.way.tags, w.way.one); if (this.zebra.count < this.zebra.instanceMatrix.count) { o.position.set(t.x, 0.012, -t.y); o.rotation.set(0, -own, 0); o.scale.set(k.lanes * 3.5 * (k.one ? 1 : 2) + 0.6, 1, 1); o.updateMatrix(); this.zebra.setMatrixAt(this.zebra.count++, o.matrix); this.zebra.instanceMatrix.needsUpdate = true; } continue; }
        const left = r.cc ? (r.left ? -(r.lanes * 1.8 + 1 + r.median * 2 + r.left * 3.6) : -r.lanes * 1.8 - 0.4) : -(r.left * 3.6 + 0.6); put(this.zebra, (right - 0.4 + left) / 2, 0.012, 0, right - 0.4 - left); }
    }
    this.#directions(); for (const l of Object.values(this.things)) for (const m of l) m.visible = m.count > 0; this.zebra.visible = this.zebra.count > 0; this.alerts.sort((a, b) => a.d - b.d);
  }
}
function inside(p, x, y) { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; }
