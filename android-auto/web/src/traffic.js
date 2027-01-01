import * as THREE from 'three';
import { lighter } from './assets.js';
import { buildFleet, randomPaint } from './fleet.js';
import { clamp, damp, hash, lerp, seenSpin } from './util.js';

const MAX = 64, FAR = 520, NEAR = -75, JAM_DENSITY = 125; // vehicles per km per lane when stationary

/** Vehicles per km per lane from measured speed. Greenshields' law, plus the few cars that are always there. */
export function density(current, free) {
  const ratio = clamp(current / Math.max(free, 1), 0, 1);
  return lerp(4, 12, clamp(1.6 - ratio * 1.6)) + JAM_DENSITY * 0.72 * Math.pow(1 - ratio, 1.25);
}
const o = new THREE.Object3D(), p = {}, c = new THREE.Color();

export class Traffic {
  constructor(road, glows, models) {
    this.road = road; this.glows = glows; this.group = new THREE.Group(); this.cars = [];
    this.types = buildFleet(models); this.total = this.types.reduce((a, t) => a + t.w, 0);
    const near = this.types, far = near.map((t) => ({ ...t, parts: t.parts.filter((q) => q.body || q.lamp || q.geo.index?.count > 900 || q.geo.index?.count < 20).map((q) => ({ ...q, mat: q.farMat ?? q.mat, far: true, geo: q.lamp ? q.geo : lighter(q.geo, t.bus ? 0.1 : 0.22) })) })); near.forEach((t, i) => (t.far = far[i])); this.all = [...near, ...far]; this.reach = 48;
    for (const t of this.all) { t.roll = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2).setUsage(THREE.DynamicDrawUsage); t.veil = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1).setUsage(THREE.DynamicDrawUsage); t.tall ??= t.parts.reduce((a, q) => { const b = q.geo.attributes.position; for (let i = 1; i < b.array.length; i += b.itemSize) if (b.itemSize === 3 && !b.normalized) a = Math.max(a, b.array[i]); return a; }, t.bus ? 3.1 : 1.5); for (const q of t.parts) {
      const geo = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(q.geo.attributes)) geo.setAttribute(k, a); geo.setIndex(q.geo.index); geo.setAttribute('aVeil', t.veil); if (q.geo.attributes.aHub) geo.setAttribute('aRoll', t.roll);
      const m = (q.mesh = new THREE.InstancedMesh(geo, q.mat, MAX)); m.count = 0; m.frustumCulled = false; m.castShadow = !!q.body && !q.far; m.receiveShadow = !!q.body && !q.far; m.renderOrder = -3; if (q.tinted || q.lamp) m.setColorAt(0, c.set(1, 1, 1)); this.group.add(m);
    } }
    // Occlusion under each car: without it they float.
    this.shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: 'varying vec2 v; void main(){ v=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 v; void main(){ vec2 d=max(abs(v)-vec2(.55,.78),0.)/vec2(.45,.22); gl_FragColor=vec4(0.,0.,0.,.80*pow(max(0.,1.-length(d)),1.6)); }' }), MAX * 2);
    this.shade.frustumCulled = false; this.shade.renderOrder = 2; this.group.add(this.shade);
  }
  #pick() { let r = Math.random() * this.total; return this.types.find((t) => (r -= t.w) <= 0) ?? this.types[0]; }
  /** lanes, flow (m/s), density (veh/km/lane) for our side, and the same for the opposite side. */
  setDemand(d) { this.demand = d; }
  #target(dir) {
    const n = this.demand.density * (dir > 0 ? 1 : 0.8) * (dir > 0 ? this.road.lanes : this.road.left) * (FAR - NEAR) / 1000; if (dir < 0 && !this.road.left) return 0; if (!this.demand.density) return 0;
    return Math.round(clamp(n, 1, dir > 0 ? 42 : 22));
  }
  #spawn(dir, ds, ego) {
    const r = Math.random, t = this.#pick();
    const slow = t.heavy && t.name !== 'sprinter', N = dir > 0 ? this.road.lanes : this.road.left, lane = slow ? N - 1 : Math.floor(r() * N); if (!N) return false;
    const s = ego + ds;
    for (const k of this.cars) if (k.dir === dir && k.lane === lane && Math.abs(k.s - s) < (k.type.L + t.L) / 2 + 3.5) return false;
    if (dir > 0 && lane === this.road.taken && Math.abs(ds) < 13 + t.L / 2) return false;
    const bias = N > 1 ? lerp(1.1, 0.9, lane / (N - 1)) : 1; // left lanes run faster
    this.cars.push({ type: t, dir, lane, lat: this.road.laneAt(s, lane, dir), s, v: this.demand.flow * bias, k: bias * (0.93 + r() * 0.14) * (slow ? 0.9 : 1), color: randomPaint(t, r()), brake: 0, cool: 2 + r() * 6, off: (r() - 0.5) * 0.35, sig: 0, spin: r() * 6 });
    return true;
  }
  populate() { this.cars = []; for (const d of [1, -1]) for (let i = 0, n = this.#target(d); i < n * 3 && this.count(d) < n; i++) this.#spawn(d, lerp(NEAR, FAR, Math.random()), this.road.s); }
  count(d) { return this.cars.reduce((a, x) => a + (x.dir === d), 0); }
  /** Is there room beside us to move into this lane? */
  clear(lane) { return !this.cars.some((k) => k.dir > 0 && k.lane === lane && Math.abs(k.s - this.road.s) < k.type.L / 2 + 7); }
  /** Cars that are ahead of the camera and close enough to make out. */
  get visible() { return this.cars.filter((x) => x.s > this.road.s - 4 && x.s < this.road.s + 320).length; }

  update(dt, egoV) {
    const { road, demand } = this, ego = road.s;
    for (const dir of [1, -1]) {
      const n = this.count(dir), t = this.#target(dir);
      if (n < t) { // enter from the edge that relative motion would bring them from
        const rel = dir > 0 ? demand.flow - egoV : -1;
        const ahead = Math.abs(rel) < 1.5 ? Math.random() < 0.7 : rel < 0;
        this.#spawn(dir, ahead ? FAR - Math.random() * 90 : NEAR + Math.random() * 15, ego);
      }
      const extra = n - t; // thin out only where it can't be seen
      if (extra > (t ? 2 : 0)) { const i = this.cars.findIndex((x) => x.dir === dir && (x.s - ego > 360 || x.s - ego < -25)); if (i >= 0) this.cars.splice(i, 1); }
    }
    for (const k of this.cars) { road.at(k.s, k.lat, p); k.px = p.x; k.pz = p.z; }
    const ahead = (me, lane) => { // in a tight bend the inner lane is shorter than the road: what counts is the real distance
      let gap = 1e3, v = 40;
      for (const k of this.cars) if (k !== me && k.dir === me.dir && k.lane === lane) {
        const d = (k.s - me.s) * me.dir; if (d > 0) { const g = (d < 30 ? Math.min(d, Math.hypot(k.px - me.px, k.pz - me.pz)) : d) - (k.type.L + me.type.L) / 2; if (g < gap) { gap = g; v = k.v; } }
      }
      if (me.dir > 0 && lane === road.taken) { const d = ego - me.s; if (d > 0) { const g = d - 2.4 - me.type.L / 2; if (g < gap) { gap = g; v = egoV; } } }
      return [gap, v];
    };
    for (const k of this.cars) {
      const v0 = Math.max(1.2, demand.flow * k.k * (1 + 0.06 * Math.sin(ego * 0.003 + k.off * 40)));
      let [gap, lv] = ahead(k, k.lane);
      const star = 2.4 + Math.max(0, k.v * 1.1 + (k.v * (k.v - lv)) / (2 * Math.sqrt(1.6 * 2.4)));
      let a = 1.6 * (1 - (k.v / v0) ** 4 - (star / Math.max(gap, 0.5)) ** 2); a = clamp(a, -7, 1.8);
      // The real car ahead of us is never hit: whatever we close in on speeds up or moves over.
      const d = k.s - ego;
      if (k.dir > 0 && k.lane === road.taken && d > 0) {
        const g = d - 2.4 - k.type.L / 2, safe = 5 + egoV * 0.55;
        if (g < safe) { k.v = damp(k.v, egoV + (safe - g) * 0.35, 3, dt); a = Math.max(a, 0); if (egoV - v0 > 3) k.cool -= dt * 4; }
      }
      k.v = Math.max(0, k.v + a * dt); k.s += k.dir * k.v * dt; k.spin = (k.spin + seenSpin(k.v / k.type.wr) * dt) % 251.327412;
      k.brake = damp(k.brake, a < -0.9 || k.v < 0.4 ? 1 : 0, 9, dt); k.cool -= dt;
      const N = k.dir > 0 ? road.lanes : road.left; if (k.cool < 0 && N > 1) {
        k.cool = 4 + Math.random() * 7;
        if (gap < 25 || (k.dir > 0 && k.lane === road.taken && d > 0 && egoV > k.v + 2)) {
          const to = clamp(k.lane + (Math.random() < 0.5 ? -1 : 1), 0, N - 1);
          const clear = to !== k.lane && this.cars.every((q) => q === k || q.dir !== k.dir || q.lane !== to || Math.abs(q.s - k.s) > (q.type.L + k.type.L) / 2 + 5) && !(k.dir > 0 && to === road.taken && Math.abs(d) < 16);
          if (clear) { k.sig = Math.sign(to - k.lane) * k.dir; k.sigT = 2.6; k.lane = to; }
        }
      }
      if (k.sigT > 0) k.sigT -= dt; else k.sig = 0;
      k.lane = Math.max(0, Math.min(k.lane, N - 1));
      const want = road.laneAt(k.s, k.lane, k.dir) + k.off, was = k.lat; k.lat = damp(k.lat, want, 1.1, dt); k.yaw = dt > 0 ? clamp((k.lat - was) / dt / Math.max(k.v, 4), -0.12, 0.12) * k.dir : 0;
    }
    this.cars = this.cars.filter((k) => k.s - ego < FAR + 40 && k.s - ego > NEAR - 30);
  }
  /** One instance of a type. `lit` = lamp brightness, `brake` 0..1. */
  #put(t, x, y, z, yaw, color, lit, brake, spin = 0, steer = 0, veil = 0) {
    if (x * x + z * z > this.reach ** 2) t = t.far;
    const i = t.n; if (i >= MAX) return false; t.n++; t.roll.setXY(i, spin, steer); t.veil.setX(i, veil); o.position.set(x, y, z); o.rotation.set(0, yaw, 0); o.scale.setScalar(1); o.updateMatrix();
    for (const q of t.parts) { q.mesh.setMatrixAt(i, o.matrix); if (q.tinted) q.mesh.setColorAt(i, color); else if (q.lamp === 'tail') q.mesh.setColorAt(i, c.setRGB(0.05 + lit * 1.5 + brake * 6, 0.002 + brake * 0.16 + lit * 0.02, 0.002 + brake * 0.08 + lit * 0.012)); else if (q.lamp) q.mesh.setColorAt(i, c.setRGB(0.05 + lit * 7, 0.05 + lit * 6.7, 0.05 + lit * 6.1)); }
    if (this.ns < MAX * 2) { o.position.y = y + 0.015; o.scale.set(t.W * 1.12, 1, t.L * 1.06); o.updateMatrix(); this.shade.setMatrixAt(this.ns++, o.matrix); } return true;
  }
  /** How much of a car must vanish: all of it when the viewer is inside, most of it when it hides our own car from him. f: forward, r: right. */
  #hides(t, px, pz, fx, fz, rx, rz, eye) {
    for (const [s, wide, goal] of [[0, 1.1, 1], [0.2, 0.1, 0.86], [0.4, 0.1, 0.86], [0.6, 0.1, 0.86]]) { const x = eye.x * (1 - s) - px, z = eye.z * (1 - s) - pz, y = lerp(eye.y, 0.9, s); if (y < t.tall + wide * 0.6 && Math.abs(x * fx + z * fz) < t.L / 2 + wide * 1.3 && Math.abs(x * rx + z * rz) < t.W / 2 + wide) return goal; } return 0;
  }
  draw(night, time, eye = null) {
    const dt = clamp(time - (this.was ?? time), 0, 0.2); this.was = time;
    for (const t of this.all) t.n = 0; this.ns = 0; const blink = time % 0.8 < 0.45, on = clamp(night * 1.6), { road } = this;
    for (const k of this.cars) {
      if (k.dir < 0 && road.lanesAt(k.s, -1) < 1) continue;
      const t = k.type, bend = road.at(k.s + t.base / 2, 0, p).h - road.at(k.s - t.base / 2, 0, p).h; road.at(k.s, k.lat, p); const yaw = -p.h + (k.dir < 0 ? Math.PI : 0) - k.yaw; const sx = -Math.sin(yaw), cx = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw); const goal = eye && p.x * p.x + p.z * p.z < 900 ? this.#hides(t, p.x, p.z, sx, cx, rx, rz, eye) : 0; k.veil = k.veil === undefined ? goal : damp(k.veil, goal, goal ? 9 : 4, dt); if (k.veil > 0.97) continue; if (!this.#put(t, p.x, 0, p.z, yaw, k.color, on, k.brake, k.spin, clamp(bend * k.dir + k.yaw * 1.6, -0.6, 0.6), k.veil)) continue; if (k.veil > 0.5) continue;
      const hf = t.hz + 0.05, hb = t.tz + 0.05, h = t.L / 2; // forward and right vectors
      for (const q of [-1, 1]) {
        const fx = p.x + sx * hf + rx * t.headX * q, fz = p.z + cx * hf + rz * t.headX * q, bx = p.x - sx * hb + rx * t.lampX * q, bz = p.z - cx * hb + rz * t.lampX * q;
        if (k.dir < 0) { if (on > 0.05) this.glows.add(fx, t.lampY[1], fz, 0.8 * on, 0.78 * on, 0.7 * on, 1.5); }
        else { const e = on * 0.16 + k.brake * 0.5; if (e > 0.03) this.glows.add(bx, t.lampY[0], bz, e, e * 0.05, e * 0.03, 1.1 + k.brake * 0.6); }
        if (k.sig && blink && q === k.sig) this.glows.add(k.dir > 0 ? bx : fx, t.lampY[k.dir > 0 ? 0 : 1], k.dir > 0 ? bz : fz, 1.3, 0.55, 0.05, 1.0);
      }
      if (on > 0.05) {
        this.glows.pool(p.x + sx * (h + 9), p.z + cx * (h + 9), yaw, 5, 17, 0.07 * on, 0.067 * on, 0.06 * on);
        this.glows.pool(p.x - sx * (h + 1.6), p.z - cx * (h + 1.6), yaw, 2.6, 4, 0.08 * on + k.brake * 0.2, 0.004, 0.003);
      }
    }
    for (const t of this.all) { if (t.n) t.roll.needsUpdate = t.veil.needsUpdate = true; for (const { mesh: m } of t.parts) { m.count = t.n; m.visible = t.n > 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } }
    this.shade.count = this.ns; this.shade.instanceMatrix.needsUpdate = true;
  }
}
