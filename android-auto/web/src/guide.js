import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { arrow } from './icons.js';
import { spring } from './glass.js';
import { move } from './nav.js';
import { clamp, damp, smooth } from './util.js';

const N = 70, p = {};
/** The manoeuvre arrow as a solid, round bar: the same drawing as on the screen, in three dimensions. */
function solid(d) {
  const parts = [], path = document.createElementNS('http://www.w3.org/2000/svg', 'path'), R = 1.5; for (const sub of d.match(/M[^M]+/g)) {
    path.setAttribute('d', sub); const len = path.getTotalLength(); if (!(len > 0.5)) continue; const n = Math.max(6, Math.round(len * 1.6)), P = Array.from({ length: n + 1 }, (_, i) => { const q = path.getPointAtLength((len * i) / n); return new THREE.Vector3(q.x - 12, 12 - q.y, 0); }), c = new THREE.CatmullRomCurve3(P, false, 'catmullrom', 0.2);
    parts.push(new THREE.TubeGeometry(c, n * 2, R, 12)); for (let i = 0; i <= n; i++) { const a = P[i - 1], b = P[i], e = P[i + 1]; if (!a || !e || b.clone().sub(a).normalize().dot(e.clone().sub(b).normalize()) < 0.9) parts.push(new THREE.SphereGeometry(R, 14, 10).translate(b.x, b.y, 0)); }
  } return mergeGeometries(parts);
}

/** The way ahead, drawn into the world: a blue path in our lane and a solid arrow that floats over the next turn. */
export class Guide {
  constructor(road) {
    this.road = road; this.group = new THREE.Group(); const g = new THREE.BufferGeometry(), idx = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(N * 4), 2).setUsage(THREE.DynamicDrawUsage)); for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } g.setIndex(idx);
    this.u = { uT: { value: 0 }, uOn: { value: 0 }, uGain: { value: 1 }, uJam: { value: new THREE.Vector2(1e4, 1e4) } }; this.path = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: this.u, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec2 v; uniform float uT,uOn,uGain; uniform vec2 uJam; void main(){ float e=1.-abs(v.x), a=smoothstep(0.,.16,e); float w=.5+.5*cos((v.y*.16-uT*1.1+abs(v.x)*.35)*6.2832); float f=smoothstep(0.,7.,v.y)*(1.-smoothstep(90.,210.,v.y)); vec3 c=mix(vec3(.05,.30,1.),vec3(1.,.42,.05),smoothstep(uJam.x-4.,uJam.x+4.,v.y)*(1.-smoothstep(uJam.y-4.,uJam.y+4.,v.y))); gl_FragColor=vec4((c*(1.+.55*w)+.16*smoothstep(.25,0.,e))*uGain,a*f*uOn*(.62+.18*w)); }' })); this.path.frustumCulled = false; this.path.renderOrder = 3;
    // Last of all and on a clean depth buffer: nothing in the street may hide the turn.
    this.skin = new THREE.MeshStandardMaterial({ color: 0x0b62ff, emissive: 0x0a4fe0, roughness: 0.16, metalness: 0.15, envMapIntensity: 1.6, transparent: true, fog: false }); this.sign = new THREE.Mesh(new THREE.BufferGeometry(), this.skin); this.sign.renderOrder = 40; this.sign.visible = false; this.sign.frustumCulled = false; this.sign.onBeforeRender = (r) => { r.state.buffers.depth.setMask(true); r.clearDepth(); }; this.shapes = new Map(); this.pop = [0, 0]; this.group.add(this.path, this.sign);
  }
  /** v: what the navigator says now (null = not navigating). lane: lateral position of the car. */
  update(dt, t, v, { speed, exposure = 1, eye }) {
    const { road } = this, on = !!v && !v.off && !!road.line; this.u.uOn.value = damp(this.u.uOn.value, on ? 1 : 0, 4, dt); this.u.uT.value = t % 100; this.u.uGain.value = 0.9 / Math.max(exposure, 0.05); if (v?.jam) this.u.uJam.value.set(v.jam.dist, v.jam.dist + v.jam.long); else this.u.uJam.value.set(1e4, 1e4); this.path.visible = this.u.uOn.value > 0.01 && !!road.line;
    if (this.path.visible) { const P = this.path.geometry.attributes.position, U = this.path.geometry.attributes.uv; for (let i = 0; i < N; i++) { const d = 2.6 + 3 * i, s = road.s + d, lat = road.laneAt(s, road.egoLane), k = smooth(4, 42, d), at = road.egoLat + (lat - road.egoLat) * k; for (const q of [0, 1]) { road.at(s, at + (q ? 0.95 : -0.95), p); P.setXYZ(i * 2 + q, p.x, 0.035, p.z); U.setXY(i * 2 + q, q ? 1 : -1, d); } } P.needsUpdate = U.needsUpdate = true; }
    const far = clamp(speed * 4.5, 80, 140), show = on && v.dist < far && v.dist > 5, k = spring(this.pop, show ? 1 : 0, dt, 90, 9); this.sign.visible = !!road.line && k > 0.02; if (!this.sign.visible) return;
    if (show) { this.dist = v.dist; const m = arrow(move(v.next)), key = m.d; if (!this.shapes.has(key)) this.shapes.set(key, solid(key)); this.sign.geometry = this.shapes.get(key); this.flip = m.flip ? -1 : 1; } else this.dist = Math.max(2, (this.dist ?? 20) - speed * dt);
    road.at(road.s + this.dist, road.egoLat, p); const size = (clamp(this.dist * 0.075, 3.4, 10) / 24) * k, s = this.sign; s.position.set(p.x, 0.9 + size * 12.5 + Math.sin(t * 1.9) * 0.16, p.z); s.scale.set(size * this.flip, size, size); s.rotation.set(0, (eye ? Math.atan2(eye.x - p.x, eye.z - p.z) : 0) + Math.sin(t * 1.5) * 0.42 + (1 - Math.min(1, k)) * 5, 0); this.skin.emissiveIntensity = 0.5 / Math.max(exposure, 0.05); this.skin.opacity = clamp(k * 1.6);
  }
}
