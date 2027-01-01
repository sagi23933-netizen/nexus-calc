import * as THREE from 'three';
import { through } from './scenery.js';

const W = 4.8, H = 2.5, PX = 640, PY = 333, MAX = 4, list = (s) => String(s ?? '').split(';').map((q) => q.trim()).filter(Boolean);
/** What is written on a direction sign, from the map's destination tags. Null when nothing is known: a sign is never made up. */
export function wording(t, name = '') { const to = list(t['destination:he'] ?? t['destination:lang:he'] ?? t.destination).slice(0, 3), ref = list(t['destination:ref']).slice(0, 3), sym = list(t['destination:symbol']), en = list(t['destination:en'] ?? t['destination:lang:en']).slice(0, 2); return to.length || ref.length ? { to, ref, en, air: sym.includes('airport'), med: sym.includes('hospital'), name } : null; }

/** Direction signs over the road before an exit: towns and road numbers exactly as the map has them. */
export class Gantry {
  constructor(u, aniso) {
    this.group = new THREE.Group(); const steel = through(new THREE.MeshStandardMaterial({ color: 0x8b9094, metalness: 0.6, roughness: 0.5 }), u); this.sets = Array.from({ length: MAX }, () => {
      const g = new THREE.Group(), mast = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 8.2, 12).translate(0, 4.1, 0), steel), arm = new THREE.Mesh(new THREE.BoxGeometry(1, 0.22, 0.22).translate(0.5, 0, 0), steel), plates = [0, 1].map(() => { const cv = document.createElement('canvas'); cv.width = PX; cv.height = PY; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = aniso; const m = new THREE.Mesh(new THREE.PlaneGeometry(W, H), through(new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.45, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.07 }), u)), back = new THREE.Mesh(new THREE.BoxGeometry(W * 0.98, H * 0.96, 0.06).translate(0, 0, -0.05), steel); m.add(back); m.castShadow = back.castShadow = true; g.add(m); return { m, cv, tex, key: '' }; });
      mast.castShadow = arm.castShadow = true; g.add(mast, arm); g.visible = false; this.group.add(g); return { g, mast, arm, plates }; });
  }
  /** signs: [{ x, y, h, side, at, post, exit, ahead, blue, motorways }] with side +1 for an exit to the right. */
  show(signs) {
    this.sets.forEach((s, i) => { const q = signs[i]; s.g.visible = !!q; if (!q) return; s.g.position.set(q.x, 0, -q.y); s.g.rotation.y = -q.h; s.mast.position.x = q.post; const far = q.ahead ? q.through : q.at, tip = far - Math.sign(q.post - far) * (W / 2 - 0.4); s.arm.position.set(Math.min(tip, q.post), 7.9, 0); s.arm.scale.x = Math.abs(q.post - tip);
      for (const [k, text, x, turn] of [[0, q.exit, q.at, q.side], [1, q.ahead, q.through, 0]]) { const p = s.plates[k]; p.m.visible = !!text; if (!text) continue; p.m.position.set(x, 7.2, 0.18); const key = JSON.stringify([text, turn, q.blue]); if (key === p.key) continue; p.key = key; paint(p.cv, text, turn, q.blue, q.motorways); p.tex.needsUpdate = true; } });
  }
}
/** The plate itself, on a canvas of 640 × 333. */
export function paint(cv, t, turn, blue, motorways) {
  const c = cv.getContext('2d'), F = (w, px) => { c.font = `${w} ${px}px "Heebo Variable", sans-serif`; }; c.clearRect(0, 0, PX, PY); c.fillStyle = '#fff'; c.beginPath(); c.roundRect(2, 2, PX - 4, PY - 4, 26); c.fill(); c.fillStyle = blue ? '#0d4fa3' : '#0b6b3f'; c.beginPath(); c.roundRect(10, 10, PX - 20, PY - 20, 20); c.fill();
  // The arrow stands on the side the road leaves; words fill the rest.
  const L = turn < 0 ? 128 : 26, R = turn > 0 ? PX - 128 : PX - 26, arrowX = turn > 0 ? PX - 70 : turn < 0 ? 70 : 0; c.strokeStyle = '#fff'; c.lineWidth = 17; c.lineCap = c.lineJoin = 'round'; if (turn) { c.beginPath(); const d = turn * 30; c.moveTo(arrowX - d, 214); c.lineTo(arrowX + d, 116); c.moveTo(arrowX - d * 0.35, 112); c.lineTo(arrowX + d, 116); c.lineTo(arrowX + d * 1.05, 172); c.stroke(); }
  c.textBaseline = 'middle'; c.direction = 'rtl'; let y = 26; if (t.name) { c.textAlign = 'right'; F(500, 30); c.fillStyle = '#fff'; c.fillText(t.name, R, y + 18, R - L); y += 40; }
  const rows = t.to.length, refs = t.ref.length ? 1 : 0, en = t.en.length && rows < 3 ? 1 : 0, room = PY - 24 - y - en * 34, px = Math.min(74, (room / Math.max(1, rows + (refs && !rows ? 1 : 0))) * 0.78); let x0 = L;
  if (refs) { c.textAlign = 'center'; for (const r of t.ref) { F(800, 46); const w = Math.max(74, c.measureText(r).width + 30); c.fillStyle = '#fff'; c.beginPath(); c.roundRect(x0, y + 10, w, 66, 12); c.fill(); c.fillStyle = motorways?.has(r) ? '#0d4fa3' : r.length < 3 ? '#b3161c' : r.length === 3 ? '#0b6b3f' : '#15181c'; c.beginPath(); c.roundRect(x0 + 5, y + 15, w - 10, 56, 9); c.fill(); c.fillStyle = '#fff'; c.fillText(r, x0 + w / 2, y + 45); x0 += w + 10; } if (t.air || t.med) { F(700, 54); c.fillStyle = '#fff'; c.textAlign = 'left'; c.fillText(t.air ? '✈\uFE0E' : 'H', x0 + 4, y + 45); x0 += 64; } }
  c.textAlign = 'right'; c.fillStyle = '#fff'; t.to.forEach((s, i) => { F(700, px); const left = i === 0 && refs ? x0 + 8 : L, k = Math.min(1, (R - left) / c.measureText(s).width); c.save(); c.translate(R, y + (room / rows) * (i + 0.5)); c.scale(Math.max(k, 0.5), Math.max(k, 0.5) < 0.75 ? 0.85 : 1); c.fillText(s, 0, 0); c.restore(); });
  if (en) { c.direction = 'ltr'; c.textAlign = 'right'; F(500, 30); c.fillText(t.en.join(', '), R, PY - 34, R - L); }
}
