import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { through } from './scenery.js';
import { draw, plan } from './board.js';
import { list } from './names.js';

const MAX = 4, CLEAR = 5.5, PX = 26; // signs in view, free height under a sign in metres, pixels to a letter's height
/** What is written on a direction sign, from the map's destination tags. Null when nothing is known: a sign is never made up. */
export function wording(t, names) { const to = list(t['destination:he'] ?? t['destination:lang:he'] ?? t.destination).slice(0, 3), ref = list(t['destination:ref']).slice(0, 2), sym = list(t['destination:symbol']); return to.length || ref.length ? { to: to.map((he) => names?.find(he) ?? { he, ar: '', en: '' }), ref, air: sym.includes('airport'), med: sym.includes('hospital') } : null; }

/** A lattice beam of steel tube, L metres long from x = 0, one metre deep. */
function truss(L) {
  const P = [], bar = (ax, ay, az, bx, by, bz, r) => { const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz), d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), 7); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); P.push(g); };
  const n = Math.max(1, Math.round(L / 1.3)), s = L / n; for (const y of [-0.5, 0.5]) for (const z of [-0.45, 0.45]) bar(0, y, z, L, y, z, 0.065); for (let i = 0; i <= n; i++) { const x = i * s; for (const z of [-0.45, 0.45]) { bar(x, -0.5, z, x, 0.5, z, 0.035); if (i < n) bar(x, i % 2 ? 0.5 : -0.5, z, x + s, i % 2 ? -0.5 : 0.5, z, 0.035); } for (const y of [-0.5, 0.5]) { bar(x, y, -0.45, x, y, 0.45, 0.035); if (i < n) bar(x, y, i % 2 ? 0.45 : -0.45, x + s, y, i % 2 ? -0.45 : 0.45, 0.03); } } return mergeGeometries(P);
}

/** Direction signs over the road before an exit, on a gantry or on an arm, and the yellow sign where the ramp leaves. */
export class Gantry {
  constructor(u, aniso) {
    this.u = u; this.aniso = aniso; this.group = new THREE.Group(); this.steel = through(new THREE.MeshStandardMaterial({ color: 0x9aa0a4, metalness: 0.55, roughness: 0.45 }), u); const post = new THREE.CylinderGeometry(0.19, 0.24, 1, 14).translate(0, 0.5, 0), foot = new THREE.CylinderGeometry(0.42, 0.42, 0.5, 14).translate(0, 0.25, 0);
    this.sets = Array.from({ length: MAX }, () => { const g = new THREE.Group(), posts = [0, 1].map(() => { const m = new THREE.Mesh(post, this.steel), f = new THREE.Mesh(foot, this.steel); m.castShadow = true; g.add(m, f); return { m, f }; }), beam = new THREE.Mesh(new THREE.BufferGeometry(), this.steel); beam.castShadow = true; g.add(beam); g.visible = false; this.group.add(g); return { g, posts, beam, plates: [this.#plate(g), this.#plate(g)], L: 0 }; });
    this.gores = Array.from({ length: MAX }, () => { const g = new THREE.Group(), p = this.#plate(g), legs = [-0.5, 0.5].map((x) => { const m = new THREE.Mesh(post, this.steel); m.scale.set(0.28, 3.6, 0.28); m.position.set(x, 0, -0.05); m.castShadow = true; g.add(m); return m; }); g.visible = false; this.group.add(g); return { g, p, legs }; });
  }
  #plate(g) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), through(new THREE.MeshStandardMaterial({ roughness: 0.42, emissive: 0xffffff, emissiveIntensity: 0.07 }), this.u)), back = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.06).translate(0, 0, -0.045), this.steel); back.castShadow = true; m.add(back); g.add(m); m.visible = false; return { m, key: '' }; }
  /** Put a sign on a plate; h: height of its letters in metres. */
  #print(p, spec, h) {
    const key = JSON.stringify([spec.kind, spec.to, spec.ref, spec.air, spec.med, spec.side, spec.flat, spec.blue, spec.lanes, spec.pitch]); if (key !== p.key) { p.key = key; const cv = document.createElement('canvas'), q = plan(spec); draw(cv, spec, Math.min(PX, 1400 / q.w), q); p.size = q; const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.aniso; const a = p.m.material; a.map?.dispose(); if (!a.map) a.needsUpdate = true; a.map = a.emissiveMap = t; }
    p.m.visible = true; p.w = p.size.w * h; p.t = p.size.t * h; p.m.scale.set(p.w, p.t, 1);
  }
  /** signs: [{ x, y, h, size, side, right, left, lane, exit, ahead }]; right and left: the edges of the road, lane: middle of the lane that leaves. */
  show(signs, gores = []) {
    this.sets.forEach((s, i) => {
      const q = signs[i]; s.g.visible = !!q; if (!q) return; s.g.position.set(q.x, 0, -q.y); s.g.rotation.y = -q.h; const [a, b] = s.plates; b.m.visible = false; this.#print(a, q.exit, q.size); let ax = q.lane, top = a.t; if (q.ahead) { this.#print(b, q.ahead, q.size); top = Math.max(top, b.t); const edge = q.middle + (q.side * b.w) / 2; ax = q.side > 0 ? Math.max(ax, edge + 0.3 + a.w / 2) : Math.min(ax, edge - 0.3 - a.w / 2); b.m.position.set(q.middle, CLEAR + b.t / 2, 0.56); } a.m.position.set(ax, CLEAR + a.t / 2, 0.56); q.at = ax;
      const far = ax + (q.side * a.w) / 2, post = q.side > 0 ? Math.max(q.right, far + 0.5) : Math.min(q.left, far - 0.5), end = q.ahead ? (q.side > 0 ? Math.min(q.left, q.middle - b.w / 2 - 0.5) : Math.max(q.right, q.middle + b.w / 2 + 0.5)) : ax - q.side * (a.w / 2 - 0.3), y = CLEAR + Math.min(a.t, q.ahead ? b.t : a.t) / 2, x0 = Math.min(post, end), L = Math.round(Math.abs(post - end) * 2) / 2;
      if (L !== s.L) { s.L = L; s.beam.geometry.dispose(); s.beam.geometry = truss(L); } s.beam.position.set(x0, y, 0); s.posts.forEach((p, k) => { const on = !k || !!q.ahead; p.m.visible = p.f.visible = on; const x = k ? end : post; p.m.position.set(x, 0, 0); p.m.scale.y = y + 0.6; p.f.position.set(x, 0, 0); });
    });
    this.gores.forEach((s, i) => { const q = gores[i]; s.g.visible = !!q; if (!q) return; s.g.position.set(q.x, 0, -q.y); s.g.rotation.y = -q.h; this.#print(s.p, { kind: 'gore', side: q.side }, 0.22); s.p.m.position.set(0, 1.35 + s.p.t / 2, 0.03); });
  }
}
