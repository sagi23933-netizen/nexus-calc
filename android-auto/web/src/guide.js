import * as THREE from 'three';
import { spring } from './glass.js';
import { move } from './nav.js';
import { clamp, damp, lerp, smooth } from './util.js';

const N = 70, p = {}, q = {}, CHEVRONS = 4, PITCH = 1.5, DEPTH = 0.58, LONG = (CHEVRONS - 1) * PITCH + DEPTH + 0.72, TALL = 5.6;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** How a turn is shown: which way, and how far the row of chevrons swings from the road we come on. Null where nobody turns. */
export function swing(step, turned) {
  const m = move(step); if (m.icon === 'pin' || m.icon === 'straight') return null; if (m.icon === 'round') { const a = step.angle != null ? (step.angle * Math.PI) / 180 : turned; if (Math.abs(a) < 0.6) return null; return { side: a < 0 ? -1 : 1, angle: clamp(Math.abs(a) * 0.72, 0.8, 1.2) }; }
  const side = m.icon === 'uturn' || Math.abs(turned) < 0.25 ? (m.side === 'left' ? -1 : 1) : Math.sign(turned); return { side, angle: clamp(Math.abs(turned) * 0.72, 0.8, 1.2) };
}

/** The way ahead, drawn into the world: a blue path in our lane, and at every turn a row of tall bright chevrons that stands across the junction and runs the way we go. */
export class Guide {
  constructor(road) {
    this.road = road; this.group = new THREE.Group(); const g = new THREE.BufferGeometry(), idx = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(N * 4), 2).setUsage(THREE.DynamicDrawUsage)); for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } g.setIndex(idx);
    this.u = { uT: { value: 0 }, uOn: { value: 0 }, uGain: { value: 1 }, uJam: { value: new THREE.Vector2(1e4, 1e4) } }; this.path = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: this.u, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec2 v; uniform float uT,uOn,uGain; uniform vec2 uJam; void main(){ float e=1.-abs(v.x), a=smoothstep(0.,.16,e); float w=.5+.5*cos((v.y*.16-uT*1.1+abs(v.x)*.35)*6.2832); float f=smoothstep(0.,7.,v.y)*(1.-smoothstep(90.,210.,v.y)); vec3 c=mix(vec3(.05,.30,1.),vec3(1.,.42,.05),smoothstep(uJam.x-4.,uJam.x+4.,v.y)*(1.-smoothstep(uJam.y-4.,uJam.y+4.,v.y))); gl_FragColor=vec4((c*(1.+.55*w)+.16*smoothstep(.25,0.,e))*uGain,a*f*uOn*(.62+.18*w)); }' })); this.path.frustumCulled = false; this.path.renderOrder = 3;
    // Two layers: the row itself, which cars and lamp posts may cover, and a faint one that shines through them, so a turn is never hidden.
    const wall = new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0); this.k = { uT: this.u.uT, uGain: { value: 1 }, uK: { value: 0 } }; this.row = new THREE.Group(); this.row.visible = false; for (const [see, a] of [[false, 1], [true, 0.42]]) {
      const m = new THREE.Mesh(wall, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: !see, side: THREE.DoubleSide, uniforms: { ...this.k, uA: { value: a } }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `varying vec2 v; uniform float uT,uGain,uK,uA;
        // A chevron as an outline: a band that bends at half height, hollow inside, closed at the top and at the foot.
        float ring(float s, float y, float w){ float a=max(fwidth(s),.004), o=smoothstep(-a,a,s)*(1.-smoothstep(w-a,w+a,s)), t=.145, b=max(fwidth(y),.004); float i=smoothstep(t-a,t+a,s)*(1.-smoothstep(w-t-a,w-t+a,s))*(1.-smoothstep(.43-b,.43+b,y)); return o*(1.-i); }
        void main(){ float y=abs(v.y-.5), x=v.x*${LONG.toFixed(3)}-.1, s=x-(1.-y*2.)*${DEPTH.toFixed(3)}, n=floor(s/${PITCH.toFixed(3)}), f=s-n*${PITCH.toFixed(3)};
          float live=step(0.,n)*step(n,${CHEVRONS - 1}.5), up=clamp(uK*1.9-n*.3,0.,1.), wave=.5+.5*cos((n/${CHEVRONS}.-uT*.85)*6.2832);
          float a=ring(f,y,.52)*live*up*(.9+.1*wave);
          // Between them faint copies slide on towards the next one.
          float g=0.; for(int i=0;i<2;i++){ float m=fract(uT*.7+float(i)*.5), s2=s-m*${PITCH.toFixed(3)}, n2=floor(s2/${PITCH.toFixed(3)}); g=max(g,ring(s2-n2*${PITCH.toFixed(3)},y,.52)*step(0.,n2)*step(n2,${CHEVRONS - 2}.5)*sin(m*3.1416)*.34*uK); }
          vec3 c=mix(vec3(.98,.86,.5),vec3(1.,.985,.92),smoothstep(.1,.9,v.y))*(.88+.24*wave); a=max(a,g); if(a<.004) discard; gl_FragColor=vec4(c*uGain,a*uA); }` })); m.renderOrder = see ? 39 : 40; m.frustumCulled = false; this.row.add(m);
    } this.pop = [0, 0]; this.group.add(this.path, this.row);
  }
  /** v: what the navigator says now (null = not navigating). lane: lateral position of the car. */
  update(dt, t, v, { speed, exposure = 1 }) {
    const { road } = this, on = !!v && !v.off && !!road.line; this.u.uOn.value = damp(this.u.uOn.value, on ? 1 : 0, 4, dt); this.u.uT.value = t % 100; this.u.uGain.value = 0.9 / Math.max(exposure, 0.05); if (v?.jam) this.u.uJam.value.set(v.jam.dist, v.jam.dist + v.jam.long); else this.u.uJam.value.set(1e4, 1e4); this.path.visible = this.u.uOn.value > 0.01 && !!road.line;
    if (this.path.visible) { const P = this.path.geometry.attributes.position, U = this.path.geometry.attributes.uv; for (let i = 0; i < N; i++) { const d = 2.6 + 3 * i, s = road.s + d, lat = road.laneAt(s, road.egoLane), k = smooth(4, 42, d), at = road.egoLat + (lat - road.egoLat) * k; for (const q of [0, 1]) { road.at(s, at + (q ? 0.95 : -0.95), p); P.setXYZ(i * 2 + q, p.x, 0.035, p.z); U.setXY(i * 2 + q, q ? 1 : -1, d); } } P.needsUpdate = U.needsUpdate = true; }
    this.#turn(dt, v, on, speed, exposure);
  }
  #turn(dt, v, on, speed, exposure) {
    const { road, row } = this, far = clamp(speed * 8.5, 120, 260), near = on && v.dist < far; if (near) { this.dist = v.dist; this.step = v.next; } else this.dist = (this.dist ?? 0) - speed * dt;
    let way = null; if (near && road.line) { road.at(road.s + this.dist - 14, 0, p); road.at(road.s + this.dist + 20, 0, q); way = swing(this.step, wrap(q.h - p.h)); if (way) { this.way = way; this.inn = p.h; } }
    const k = spring(this.pop, way ? 1 : 0, dt, 60, 13); row.visible = !!road.line && !!this.way && k > 0.02; if (!row.visible) return;
    // Across the junction, on its far side; each step towards it the row keeps its place in the street.
    const { side, angle } = this.way, line = road.line, D = road.d + this.dist, g = line?.open?.filter((o) => Math.abs(o.d - D) < 14).reduce((a, o) => Math.max(a, o.w), 0) || 6; road.at(road.s + this.dist, road.egoLat, p); if (way) road.at(road.s + this.dist - 14, 0, q); else q.h = this.inn;
    const big = clamp(this.dist / 45, 1, 2.4), H = TALL * big, L = LONG * H, a = q.h + side * angle, F = Math.min(g, 12) * 0.6 + (H - TALL) * 0.8, B = L * 0.56; this.inn = q.h;
    row.position.set(p.x + Math.sin(q.h) * F - Math.sin(a) * B, 0.15, p.z - Math.cos(q.h) * F + Math.cos(a) * B); row.rotation.set(0, Math.PI / 2 - a, 0); row.scale.set(L, H * (0.6 + 0.4 * k), 1); this.k.uK.value = clamp(k); this.k.uGain.value = 1 / Math.max(exposure, 0.05);
  }
}
