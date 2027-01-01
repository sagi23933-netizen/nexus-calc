import * as THREE from 'three';
import { FACES, street } from './faces.js';
import { paint } from './gantry.js';

/* How far ahead a sign is announced (metres), how much it matters (0 first), what it says. */
const KIND = { event: [900, 0], board: [600, 1], speed_camera: [500, 1, 'מצלמת מהירות'], stop: [180, 2, 'עצור'], give_way: [180, 2, 'תן זכות קדימה'], limit: [220, 2, 'מהירות מרבית'], traffic_signals: [170, 3, 'רמזור'], street: [130, 4], crossing: [110, 5, 'מעבר חציה'], crossing_sign: [110, 5, 'מעבר חציה'] };
const family = (k) => (k.startsWith('limit') ? 'limit' : k === 'crossing_sign' ? 'crossing' : k), info = (k) => KIND[family(k)], ONCE = new Set(['limit', 'street', 'crossing', 'traffic_signals', 'stop', 'give_way']);
export const tall = (s) => (s.kind === 'board' ? 24.2 : 12.4);
/** The signs that fit in `room` (hundredths of the screen), nearest first. One that is already up stays until it is passed. */
export function choose(signs, along, up, room) {
  const seen = new Set(), near = signs.filter((s) => { const q = info(s.kind), d = s.d - along; return q && d > 1 && d < q[0] * (up.has(s.id) ? 1.15 : 1); }).sort((a, b) => a.d - b.d).filter((s) => { const f = family(s.kind); if (ONCE.has(f) && seen.has(f)) return false; seen.add(f); return true; });
  const out = []; let left = room; for (const s of near.slice().sort((a, b) => info(a.kind)[1] - (up.has(a.id) ? 1.5 : 0) - info(b.kind)[1] + (up.has(b.id) ? 1.5 : 0) || a.d - b.d)) { const h = tall(s); if (h <= left) { left -= h; out.push(s); } } return out.sort((a, b) => a.d - b.d);
}
export const metres = (d) => (d < 15 ? 'כאן' : d < 950 ? `${Math.round(d / 10) * 10} מ׳` : `${(d / 1000).toFixed(1)} ק״מ`);

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }, V = new THREE.Vector3();
function picture(s) {
  const c = document.createElement('canvas'); if (s.kind === 'board') { c.width = 640; c.height = 333; paint(c, s.words, s.turn, s.blue, s.motorways); c.className = 'plate'; } else { c.width = c.height = 256; const x = c.getContext('2d'); if (s.kind === 'street') street(x, s.side); else (FACES[s.face ?? s.kind] ?? FACES.danger)(x); } return c;
}

/** The signs of the road on the right of the screen: each flies out of its real place, and past the viewer once it is behind the car. */
export class Rail {
  constructor(glass, box, when) { Object.assign(this, { glass, box, when }); this.cards = new Map(); }
  #add(s, from) {
    const e = el('div', `glass card ${s.kind === 'board' ? 'wide' : ''}`), t = el('div', 't'), far = el('span', 'far'); if (s.kind !== 'board') t.append(el('b', '', s.text ?? info(s.kind)[2])); t.append(far); e.append(picture(s), t); this.box.append(e);
    const pane = this.glass.add(e, { out: from ? { s: 0.06, ry: -75, rz: -8 } : { x: 44, ry: -80 }, when: () => this.when() && !pane.off }); pane.from = from; return { s, pane, far };
  }
  /** signs: [{ id, kind, d, x, y, h … }] on our own road; x, y, h: where the sign stands. */
  update({ signs, along, camera, matrix, W, H, g }) {
    const { cards } = this, on = this.when(), room = this.box.offsetHeight / g, list = on && signs ? choose(signs, along, cards, room) : on ? [] : [...cards.values()].filter((c) => !c.pane.off).map((c) => c.s), keep = new Set(list.map((s) => s.id));
    for (const c of cards.values()) { const d = c.s.d - along; if (keep.has(c.s.id) || c.pane.off) continue; c.pane.gone = signs && d < 9 && d > -60 ? { x: 42, y: 9, z: 58, ry: -70, rz: 5 } : { x: 6, y: -3, rx: 82, s: 0.8 }; c.pane.off = true; c.pane.done = () => { c.pane.remove(); if (cards.get(c.s.id) === c) cards.delete(c.s.id); }; if (!c.pane.shown) c.pane.done(); }
    let y = 0; for (const s of list) {
      let c = cards.get(s.id); if (!c || c.pane.off) { if (c) { if (c.pane.shown) continue; c.pane.remove(); } let from = null; if (s.x !== undefined) { V.set(s.x, s.h ?? 2.6, -s.y).applyMatrix4(matrix).project(camera); if (V.z < 1 && Math.abs(V.x) < 1.3 && Math.abs(V.y) < 1.3) from = [(V.x + 1) * 0.5 * W, (1 - V.y) * 0.5 * H]; } cards.set(s.id, (c = this.#add(s, from))); }
      c.s = s; c.pane.slot = y * g; y += tall(s); const m = metres(s.d - along); if (c.m !== m) { c.m = m; c.far.textContent = m; }
    }
  }
}
