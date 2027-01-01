import * as THREE from 'three';
import { paint } from './icons.js';
import { move } from './nav.js';
import { clamp, damp, smooth } from './util.js';

const N = 70, p = {};
/** The way ahead, drawn into the world: a blue path in our lane and a sign hovering over the next turn. */
export class Guide {
  constructor(road) {
    this.road = road; this.group = new THREE.Group(); const g = new THREE.BufferGeometry(), idx = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(N * 4), 2).setUsage(THREE.DynamicDrawUsage)); for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } g.setIndex(idx);
    this.u = { uT: { value: 0 }, uOn: { value: 0 }, uGain: { value: 1 }, uJam: { value: new THREE.Vector2(1e4, 1e4) } }; this.path = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: this.u, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec2 v; uniform float uT,uOn,uGain; uniform vec2 uJam; void main(){ float e=1.-abs(v.x), a=smoothstep(0.,.16,e); float w=.5+.5*cos((v.y*.16-uT*1.1+abs(v.x)*.35)*6.2832); float f=smoothstep(0.,7.,v.y)*(1.-smoothstep(90.,210.,v.y)); vec3 c=mix(vec3(.05,.30,1.),vec3(1.,.42,.05),smoothstep(uJam.x-4.,uJam.x+4.,v.y)*(1.-smoothstep(uJam.y-4.,uJam.y+4.,v.y))); gl_FragColor=vec4((c*(1.+.55*w)+.16*smoothstep(.25,0.,e))*uGain,a*f*uOn*(.62+.18*w)); }' })); this.path.frustumCulled = false; this.path.renderOrder = 3;
    this.cv = document.createElement('canvas'); this.cv.width = 384; this.cv.height = 384; this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, transparent: true, depthTest: false, fog: false })); this.sign.renderOrder = 9; this.sign.visible = false; this.group.add(this.path, this.sign);
  }
  /** v: what the navigator says now (null = not navigating). lane: lateral position of the car. */
  update(dt, t, v, { speed, exposure = 1 }) {
    const { road } = this, on = !!v && !v.off && !!road.line; this.u.uOn.value = damp(this.u.uOn.value, on ? 1 : 0, 4, dt); this.u.uT.value = t % 100; this.u.uGain.value = 0.9 / Math.max(exposure, 0.05); if (v?.jam) this.u.uJam.value.set(v.jam.dist, v.jam.dist + v.jam.long); else this.u.uJam.value.set(1e4, 1e4); this.path.visible = this.u.uOn.value > 0.01 && !!road.line;
    if (this.path.visible) { const P = this.path.geometry.attributes.position, U = this.path.geometry.attributes.uv; for (let i = 0; i < N; i++) { const d = 2.6 + 3 * i, s = road.s + d, lat = road.laneAt(s, road.egoLane), k = smooth(4, 42, d), at = road.egoLat + (lat - road.egoLat) * k; for (const q of [0, 1]) { road.at(s, at + (q ? 0.95 : -0.95), p); P.setXYZ(i * 2 + q, p.x, 0.035, p.z); U.setXY(i * 2 + q, q ? 1 : -1, d); } } P.needsUpdate = U.needsUpdate = true; }
    const show = on && v.dist < clamp(speed * 4.5, 80, 140) && v.dist > 4; this.sign.visible = show; if (!show) return; road.at(road.s + v.dist, road.egoLat, p); const size = clamp(v.dist * 0.085, 2.6, 15); this.sign.position.set(p.x, 3.2 + size * 0.75, p.z); this.sign.scale.setScalar(size); this.sign.material.color.setScalar(1 / Math.max(exposure, 0.05)); this.sign.material.opacity = smooth(4, 14, v.dist) * smooth(1, 0.72, v.dist / clamp(speed * 4.5, 80, 140)); // far off it would only crowd the speed
    const label = Math.round(v.dist / 10) * 10, key = `${v.next.code}|${v.next.rb}|${label}`; if (key === this.key) return; this.key = key; const c = this.cv.getContext('2d'); c.clearRect(0, 0, 384, 384); c.fillStyle = '#1463ff'; c.beginPath(); c.roundRect(62, 6, 260, 260, 64); c.fill(); c.strokeStyle = '#fff'; paint(c, move(v.next), 192, 136, 200); c.font = '800 84px "Heebo Variable", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = 'rtl'; c.lineWidth = 16; c.lineJoin = 'round'; c.strokeStyle = 'rgba(8,14,26,.85)'; c.strokeText(`${label} מ׳`, 192, 326); c.fillStyle = '#fff'; c.fillText(`${label} מ׳`, 192, 326); this.tex.needsUpdate = true;
  }
}
