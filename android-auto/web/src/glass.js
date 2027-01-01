import * as THREE from 'three';
import { clamp, smooth } from './util.js';

const RAD = Math.PI / 180, STEP = 1 / 120, still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** One step of a damped spring. s = [position, speed]. */
export function spring(s, to, dt, stiff = 150, damp = 19) { for (let left = dt; left > 1e-6; left -= STEP) { const h = Math.min(STEP, left); s[1] += (stiff * (to - s[0]) - damp * s[1]) * h; s[0] += s[1] * h; } if (Math.abs(to - s[0]) < 5e-4 && Math.abs(s[1]) < 5e-3) { s[0] = to; s[1] = 0; } return s[0]; }
const A = new THREE.Matrix4(), B = new THREE.Matrix4(), N = new THREE.Matrix4();
const shift = (m, x, y, z = 0) => m.multiply(B.makeTranslation(x, y, z));
/**
 * Where a pane's own points (pixels from its centre) land on the screen. (x, y): its centre; (w, h): the screen; eye: how far
 * the viewer sits from it, in pixels. The same matrix moves the words in the page and the glass in the 3D picture.
 */
export function place(out, x, y, w, h, eye, p, hinge = 0) {
  out.makeTranslation(w / 2, h / 2, 0).multiply(B.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -1 / eye, 1)); shift(out, x - w / 2 + p.x + hinge, y - h / 2 + p.y, p.z); out.multiply(B.makeRotationY(p.ry * RAD)).multiply(B.makeRotationX(p.rx * RAD)).multiply(B.makeRotationZ(p.rz * RAD)).multiply(B.makeScale(p.s, p.s, 1)); return shift(out, -hinge, 0);
}

/** A piece of the screen's furniture: it swings in and out in space, turns over when its words change, and leans under a finger. */
class Pane {
  constructor(glass, el, { out = {}, gone = out, when = null, ax = 0, hinge = 0, clear = false } = {}) {
    Object.assign(this, { glass, el, out, gone, when, ax, hinge, clear }); this.k = [0, 0]; this.dx = [0, 0]; this.dy = [0, 0]; this.lx = [0, 0]; this.ly = [0, 0]; this.slot = null; this.sy = [0, 0]; this.turn = null; this.was = ''; this.age = 9; this.want = false; this.press = null; this.M = new THREE.Matrix4(); el.classList.add('pane', 'gone'); el.inert = true;
    if (!clear) { this.mesh = glass.mesh(); }
    el.addEventListener('pointerdown', (e) => { const r = el.getBoundingClientRect(); this.press = [clamp((e.clientX - r.left) / r.width, 0, 1) * 2 - 1, clamp((e.clientY - r.top) / r.height, 0, 1) * 2 - 1]; }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(n, () => { this.press = null; });
  }
  /** Turn over; the words change while the edge faces the viewer. */
  flip(change, axis = 'rx') { if (!this.shown || still) { change(); return; } if (this.turn && !this.turn.done) { this.turn.change = change; return; } this.turn = { t: 0, change, axis, done: false }; }
  get turning() { return !!this.turn && !this.turn.done; }
  get shown() { return this.k[0] > 0.02; }
  remove() { this.glass.drop(this); }
}

/** Panes of frosted glass over the 3D picture. The frost is drawn by the engine itself from a small blurred copy of the picture, so it costs next to nothing. */
export class Glass {
  constructor() {
    this.panes = []; this.scene = new THREE.Scene(); this.camera = new THREE.OrthographicCamera(); this.g = 7; this.W = this.H = 1; this.geo = new THREE.PlaneGeometry(1, 1);
    this.u = { tSoft: { value: null }, tSharp: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uDark: { value: 0 }, uSun: { value: new THREE.Vector2(-0.6, 0.8) } }; this.hot = 1; this.idle = 0;
    // Asking the page where things lie makes the browser lay it out again, so it is asked only after something on it has changed.
    const hud = document.getElementById('hud'), look = (l) => { for (const r of l) { if (r.type === 'attributes') { if (r.oldValue !== r.target.getAttribute(r.attributeName)) this.hot = Math.max(this.hot, 0.5); } else if (!hud?.contains(r.target)) this.hot = Math.max(this.hot, 1e-3); } }, mo = new MutationObserver(look); mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeOldValue: true, attributeFilter: ['class', 'hidden'] }); mo.observe(document.documentElement, { attributes: true, attributeOldValue: true, attributeFilter: ['style', 'class'] }); this.look = () => look(mo.takeRecords()); document.fonts?.ready.then(() => { this.hot = 1; });
  }
  mesh() {
    const u = { ...this.u, uM: { value: new THREE.Matrix4() }, uHalf: { value: new THREE.Vector2() }, uR: { value: 10 }, uA: { value: 0 }, uSweep: { value: 9 }, uG: { value: 7 } };
    const m = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'varying vec2 q; uniform mat4 uM; uniform vec2 uHalf; void main(){ q=position.xy*2.*uHalf; gl_Position=uM*vec4(q,0.,1.); }',
      fragmentShader: `varying vec2 q; uniform sampler2D tSoft,tSharp; uniform vec2 uRes,uHalf,uSun; uniform float uR,uA,uDark,uSweep,uG;
        float box(vec2 p){ vec2 d=abs(p)-uHalf+uR; return length(max(d,0.))+min(max(d.x,d.y),0.)-uR; }
        void main(){ float d=box(q), aa=max(fwidth(d),.001), cover=clamp(.5-d/aa,0.,1.); if(cover<=0.) discard;
          vec2 n=vec2(box(q+vec2(.5,0.))-box(q-vec2(.5,0.)),box(q+vec2(0.,.5))-box(q-vec2(0.,.5))); n/=max(length(n),.001);
          float e=smoothstep(-2.6*uG,0.,d); e*=e; vec2 uv=gl_FragCoord.xy/uRes, by=vec2(n.x,-n.y)*e*.045*vec2(uRes.y/uRes.x,1.); // the rim bends the light like the edge of a lens
          vec3 c=mix(texture2D(tSoft,uv-by).rgb,texture2D(tSharp,uv-by*1.5).rgb,e*.35); gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          c=gl_FragColor.rgb; float l=dot(c,vec3(.2126,.7152,.0722)); c=max(mix(vec3(l),c,1.35),0.); c=mix(mix(c,vec3(.93),.22),min(c*.82,vec3(.62)),uDark);
          float a=dot(vec2(n.x,-n.y),uSun), rim=smoothstep(-.5*uG,-.05*uG,d); c+=rim*(.5*pow(max(a,0.),3.)+.28*pow(max(-a,0.),4.))*mix(1.,.6,uDark);
          float s=(q.x+q.y*.55)/uHalf.x-uSweep; c+=exp(-s*s*14.)*mix(.55,.28,uDark); gl_FragColor=vec4(c,cover*uA); }` }));
    m.frustumCulled = false; m.visible = false; this.scene.add(m); return m;
  }
  add(el, o) { const p = new Pane(this, el, o); this.panes.push(p); return p; }
  drop(p) { this.panes.splice(this.panes.indexOf(p), 1); if (p.mesh) { this.scene.remove(p.mesh); p.mesh.material.dispose(); } p.el.remove(); }
  get any() { return this.panes.some((p) => p.mesh?.visible); }
  /** dark: 0 by day … 1 by night; sun: direction of the light on the screen. */
  update(dt, { W, H, g, dark, sun }) {
    const moved = W !== this.W || H !== this.H; this.W = W; this.H = H; this.g = g; this.u.uDark.value = dark; if (sun !== undefined) this.u.uSun.value.set(Math.sin(sun), Math.max(0.35, Math.cos(sun))).normalize(); const eye = 0.62 * (W + H); N.set(2 / W, 0, 0, -1, 0, -2 / H, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1);
    for (const p of this.panes) { p.want = !p.el.hidden && (!p.when || p.when()); if (p.want !== !p.el.inert) p.el.inert = !p.want; if (p.want && p.el.classList.contains('gone')) { p.el.classList.remove('gone'); p.age = 0; p.fresh = true; } }
    this.look(); const ask = moved || this.hot > 0 || (this.idle += dt) > 1; if (ask) this.idle = 0; this.hot -= dt;
    if (ask) for (const p of this.panes) { // all reading first, so that the page is laid out once
      if (p.el.classList.contains('gone')) { p.w = 0; continue; } let x = 0, y = 0; for (let e = p.el; e; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; } p.w = p.el.offsetWidth; p.h = p.el.offsetHeight; const cx = x + p.w * (0.5 + p.ax), cy = y + p.h / 2; if (!p.fresh && !moved && p.cx !== undefined && p.want) { const ax = p.cx - cx, ay = p.cy - cy; if (Math.hypot(ax, ay) > 3.2 * g) { p.dx[0] += ax; p.dy[0] += ay; } } p.cx = cx; p.cy = cy; if (p.r === undefined || p.fresh || moved) { const r = getComputedStyle(p.el).borderTopLeftRadius, v = parseFloat(r) || 0; p.r = r.includes('%') ? (v / 100) * p.w : v; } p.fresh = false; if (p.from) { p.out = { ...p.out, x: (p.from[0] - cx) / g, y: (p.from[1] - cy - (p.slot ?? 0)) / g }; p.from = null; }
    }
    for (const p of this.panes) this.#move(p, dt, eye);
  }
  #move(p, dt, eye) {
    const { el, mesh } = p; if (!p.w && !p.h) { if (mesh) mesh.visible = false; return; } const g = this.g, to = p.want ? 1 : 0, k = still ? (p.k[0] = to) : spring(p.k, to, dt, p.want ? 150 : 120, p.want ? 19 : 22);
    if (!p.want && k < 0.012) { p.k = [0, 0]; p.dx = [0, 0]; p.dy = [0, 0]; if (p.turn && !p.turn.done) p.turn.change(); p.turn = null; el.classList.add('gone'); if (mesh) mesh.visible = false; p.done?.(); return; }
    p.age += dt; const e = 1 - k, o = p.want ? p.out : p.gone, L = p.press ?? [0, 0], lean = p.lean ?? 5; if (p.slot != null) { if (p.age <= dt + 1e-6) p.sy = [p.slot, 0]; spring(p.sy, p.slot, dt, 130, 20); }
    const q = { x: (o.x ?? 0) * g * e + spring(p.dx, 0, dt, 130, 20), y: (o.y ?? 0) * g * e + spring(p.dy, 0, dt, 130, 20) + (p.slot != null ? p.sy[0] : 0), z: (o.z ?? 0) * g * e - (p.press ? 1.2 * g : 0), rx: (o.rx ?? 0) * e - spring(p.ly, L[1], dt, 260, 22) * lean, ry: (o.ry ?? 0) * e + spring(p.lx, L[0], dt, 260, 22) * lean, rz: (o.rz ?? 0) * e, s: Math.max(0.01, 1 + ((o.s ?? 1) - 1) * e) };
    if (p.turn) { const f = p.turn; f.t += dt / 0.56; if (f.t >= 0.5 && !f.done) { f.done = true; f.change(); p.age = 0.1; } if (f.t >= 1) p.turn = null; else q[f.axis] += f.t < 0.5 ? 90 * smooth(0, 1, f.t * 2) ** 1.4 : -90 * (1 - (f.t * 2 - 1)) ** 2.4; }
    const A0 = clamp(k * 2.2 - 0.05), rest = Math.abs(q.x) + Math.abs(q.y - Math.round(q.y)) + Math.abs(q.z) + Math.abs(q.rx) + Math.abs(q.ry) + Math.abs(q.rz) < 0.02 && Math.abs(q.s - 1) < 1e-3, back = Math.cos(q.rx * RAD) * Math.cos(q.ry * RAD) < 0;
    place(p.M, p.cx, p.cy, this.W, this.H, eye, q, p.hinge * p.w); let css; if (rest) css = `translate(${Math.round(p.ax * p.w)}px,${Math.round(q.y)}px)`; else { const cx = p.cx - p.ax * p.w; A.makeTranslation(-cx, -p.cy, 0).multiply(p.M); css = `matrix3d(${A.elements.map((v) => +v.toFixed(6)).join()})`; }
    if (css !== p.was) { p.was = css; el.style.transform = css; } const op = back ? '0' : A0 >= 1 ? '' : A0.toFixed(3); if (op !== p.op) { p.op = op; el.style.opacity = op; }
    if (!mesh) return; const u = mesh.material.uniforms; mesh.visible = A0 > 0.01 && !back; u.uM.value.multiplyMatrices(N, p.M); u.uHalf.value.set(p.w / 2 - 0.6, p.h / 2 - 0.6); u.uR.value = Math.min(p.r, p.w / 2, p.h / 2); u.uA.value = A0; u.uG.value = g; u.uSweep.value = p.age < 1.6 ? p.age * 2.9 - 1.9 : 9;
  }
  /** Lay the glass on the finished picture. */
  draw(r, soft, sharp, w, h) { this.u.tSoft.value = soft; this.u.tSharp.value = sharp; this.u.uRes.value.set(w, h); r.render(this.scene, this.camera); }
}
