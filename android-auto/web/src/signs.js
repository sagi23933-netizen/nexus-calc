import * as THREE from 'three';
import { beamMaterial } from './city.js';
import { plain } from './gov.js';
import { swing } from './guide.js';
import { move } from './nav.js';
import { clamp, lerp, smooth } from './util.js';
import { work } from './work.js';

const KIND = { 1: 'תאונה', 3: 'סכנה בדרך', 5: 'קרח', 7: 'נתיב סגור', 8: 'כביש חסום', 9: 'עבודות בכביש', 10: 'רוח חזקה', 11: 'הצפה', 14: 'רכב תקוע' }, p = {}, V = new THREE.Vector3();

/** One plate that hangs in the air and turns to the camera; its picture is redrawn only when the words change. */
class Plate {
  constructor(group) { this.cv = document.createElement('canvas'); this.cv.width = 512; this.cv.height = 112; this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, transparent: true, depthWrite: false, fog: false })); this.s.center.set(0.5, 0); this.s.renderOrder = 8; this.s.visible = false; group.add(this.s); this.key = ''; }
  write(text, back, ink) {
    const key = text + back; if (key === this.key) return; this.key = key; const c = this.cv.getContext('2d'); c.clearRect(0, 0, 512, 112); c.font = '700 62px "Heebo Variable", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = 'rtl'; const k = Math.min(1, 452 / c.measureText(text).width), w = Math.min(500, c.measureText(text).width * k + 52); c.fillStyle = back; c.beginPath(); c.roundRect(256 - w / 2, 4, w, 92, 20); c.fill(); c.beginPath(); c.moveTo(242, 95); c.lineTo(256, 111); c.lineTo(270, 95); c.fill(); c.fillStyle = ink; c.save(); c.translate(256, 53); c.scale(k, k); c.fillText(text, 0, 0); c.restore(); this.tex.needsUpdate = true;
  }
  put(x, y, z, size, glow, alpha) { this.s.visible = alpha > 0.02; this.s.position.set(x, y, z); this.s.scale.set(size * (512 / 112), size, 1); this.s.material.color.setScalar(glow); this.s.material.opacity = alpha; }
}

/** Knows the names of the side streets and what happened ahead (the rail shows them), and stands a pillar of light over the destination. */
export class Signs {
  constructor(road, place) {
    Object.assign(this, { road, place }); this.group = new THREE.Group(); this.goal = new Plate(this.group); this.goal.s.material.depthTest = false;
    this.u = { uFade: { value: 1 }, uGain: { value: 1 }, uT: { value: 0 } }; this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 130, 20, 1, true).translate(0, 65, 0), beamMaterial(this.u)); this.beam.visible = false; this.beam.renderOrder = 7; this.group.add(this.beam); this.list = []; this.events = []; this.at = -1e9;
  }
  /** Names change rarely: look them up once a second. */
  *#look(line, along, incidents) {
    const own = this.place.name(this.place.x, this.place.y, 0)?.name, here = this.own || own, seen = new Map(), list = [], events = []; for (const o of line.open) {
      if (o.d < along - 5 || o.d > along + 260 || o.cls === 'service' || !o.to) continue; if (o.label === undefined) { yield; const dx = o.to[0] - o.from[0], dy = o.to[1] - o.from[1], l = Math.hypot(dx, dy) || 1, k = Math.min(22, l); o.label = this.place.name(o.from[0] + (dx / l) * k, o.from[1] + (dy / l) * k, (Math.atan2(dx, dy) * 180) / Math.PI) ?? {}; const q = line.at(o.d + 14, {}); if (o.label.name && this.place.name(q.x, q.y, (q.h * 180) / Math.PI)?.name === o.label.name) o.label = {}; } // our own street is no side street
      const label = o.label.name; if (!label || label === here) continue; const last = seen.get(label); if (last != null && Math.abs(last - o.d) < 45) continue; seen.set(label, o.d); list.push({ id: `street|${label}|${Math.round(o.from[0])}|${Math.round(o.from[1])}`, kind: 'street', d: o.d, side: o.side < 0 ? -1 : 1, x: o.from[0], y: o.from[1], h: 3, text: label, plate: { he: label, ar: o.label.ar, en: o.label.en } });
    } list.sort((a, b) => a.d - b.d); this.list = list;
    for (const q of incidents) { if (!KIND[q.kind]) continue; yield; const [x, y] = this.place.frame.at(q.lat, q.lon), l = line.locate(x, y, along, 50, 1200); if (Math.abs(l.off) < 22 && l.d > along + 15 && l.d < along + 900) events.push({ id: `event|${q.kind}|${Math.round(x)}|${Math.round(y)}`, kind: 'event', face: q.kind === 8 || q.kind === 7 ? 'closed' : 'danger', d: l.d, x, y, h: 3, text: KIND[q.kind] }); } this.events = events.sort((a, b) => a.d - b.d);
  }
  /** Everything for the rail, from the place and from here. Of a gantry it shows the panel that concerns us: on a route the one we follow, otherwise the exit. */
  get all() {
    const { place, nav } = this, v = nav?.on && nav.view && !nav.view.off ? nav.view : null, out = [...this.events, ...(place.posts ?? []).filter((q) => q.kind !== 'traffic_signals')]; let street = '';
    for (const b of place.boards ?? []) { const k = v && !b.mine && b.ahead ? 'ahead' : 'exit', at = k === 'exit' ? b.at : b.middle; out.push({ id: `board|${k}|${Math.round(b.x)}|${Math.round(b.y)}`, kind: 'board', d: b.d, x: b.x + Math.cos(b.h) * at, y: b.y - Math.sin(b.h) * at, h: 7, spec: b[k] }); }
    // No sign hangs over the next turn? Then the name plate of the street we turn into takes its place.
    if (v && v.next.street && v.dist < 450 && swing(v.next, move(v.next).side === 'left' ? -1 : 1) && !out.some((q) => q.kind === 'board' && q.d < this.along + v.dist + 60)) { street = v.next.street; if (this.into?.step !== v.next) this.into = { step: v.next, plate: place.names.find(street) }; out.push({ id: `into|${street}|${Math.round(v.next.at)}`, kind: 'board', d: this.along + v.dist, side: move(v.next).side === 'left' ? -1 : 1, plate: this.into.plate }); }
    return [...out, ...this.list.filter((o) => o.text !== this.own && plain(o.text) !== plain(street))];
  }
  update(dt, t, { line, along, name, nav, incidents, exposure, dark }) {
    const { road } = this; this.own = name; this.nav = nav; this.along = along; this.group.visible = true; const glow = lerp(0.95, 0.8, dark) / Math.max(exposure, 0.05); this.u.uGain.value = 1 / Math.max(exposure, 0.05); this.u.uT.value = t % 1000; if (line && (t - this.at > 1 || t < this.at)) { this.at = t; if (line !== this.line) { this.line = line; this.list = []; this.events = []; } if (!work.has('words')) work.add('words', this.#look(line, along, incidents), 0); }
    const g = nav.on ? nav.dest : null; let far = 1e9; if (g && this.place.frame) { V.set(0, 0, 0); const [x, y] = this.place.frame.at(g.lat, g.lon); this.place.group.updateMatrixWorld(); V.set(x, 0, -y).applyMatrix4(this.place.group.matrixWorld); far = Math.hypot(V.x, V.z); } const show = far < 1300; this.beam.visible = show; this.goal.s.visible = show; if (show) { const k = clamp(far / 220, 0.5, 2.4); this.beam.position.copy(V); this.beam.scale.set(k, 1, k); this.u.uFade.value = smooth(1300, 1000, far) * smooth(4, 18, far); const size = clamp(far * 0.034, 1.3, 30); this.goal.write('היעד', '#e2482a', '#ffffff'); this.goal.put(V.x, 9 + size * 1.4, V.z, size, glow, this.u.uFade.value); }
  }
}
