import * as THREE from 'three';
import { draw, namePlate, plan, plateSize } from './board.js';
import { FACES } from './faces.js';
import { metres } from './util.js';

/* How far ahead a sign is announced (metres), how much it matters (0 first), what it says. */
const KIND = { event: [900, 0], board: [600, 1], speed_camera: [500, 1, 'מצלמת מהירות'], stop: [180, 2, 'עצור'], give_way: [180, 2, 'תן זכות קדימה'], limit: [220, 2, 'מהירות מרבית'], street: [130, 4], crossing: [110, 5, 'מעבר חציה'], crossing_sign: [110, 5, 'מעבר חציה'] };
const family = (k) => (k.startsWith('limit') ? 'limit' : k === 'crossing_sign' ? 'crossing' : k), info = (k) => KIND[family(k)], ONCE = new Set(['board', 'limit', 'street', 'crossing', 'stop', 'give_way']);
/* A direction sign keeps its real shape and fills the place of the big sign: as wide as the turn panel opposite and as high, a street name half as high. */
const BELOW = 1.2 + 2.56 + 2.4, SMALL = 10.8 + 2.4, WIDE = 45.6, HIGH = 30, shape = (s) => (s.spec ? (s.spec.plan ??= plan(s.spec)) : (s.plate.size ??= plateSize(s.plate))), scale = (s, q) => (s.kind !== 'board' ? Math.min(2.7, 10.8 / q.t, WIDE / q.w) : Math.min(WIDE / q.w, (s.spec ? HIGH : HIGH / 2) / q.t));
export const tall = (s) => (s.kind !== 'board' ? SMALL : s.spec || s.plate ? shape(s).t * scale(s, shape(s)) + BELOW : 24.2);
/** The signs that fit in `room` (hundredths of the screen), nearest first. One that is already up stays until it is passed. */
export function choose(signs, along, up, room) {
  const seen = new Set(), near = signs.filter((s) => { const q = info(s.kind), d = s.d - along; return q && d > 1 && d < q[0] * (up.has(s.id) ? 1.15 : 1); }).sort((a, b) => a.d - b.d).filter((s) => { const f = family(s.kind); if (ONCE.has(f) && seen.has(f)) return false; seen.add(f); return true; });
  const out = []; let left = room; for (const s of near.slice().sort((a, b) => info(a.kind)[1] - (up.has(a.id) ? 1.5 : 0) - info(b.kind)[1] + (up.has(b.id) ? 1.5 : 0) || a.d - b.d)) { const h = tall(s); if (h <= left) { left -= h; out.push(s); } } return out.sort((a, b) => (b.kind === 'board') - (a.kind === 'board') || a.d - b.d); // the sign over the road always stands above the others
}
export { metres };

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }, V = new THREE.Vector3();
/** Where a small sign really begins and ends in its picture, so that all signs share one edge on the screen. */
const EDGES = new Map(), edges = (f, a) => {
  if (!EDGES.has(f)) { const d = a.getContext('2d').getImageData(0, 0, 256, 256).data; let l = 256, t = 256, r = 0, b = 0; for (let i = 0; i < 65536; i++) if (d[i * 4 + 3] > 128) { const x = i & 255, y = i >> 8; if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; } EDGES.set(f, r > l ? [l, t, r - l + 1, b - t + 1] : [0, 0, 256, 256]); } return EDGES.get(f);
};
/** The sign itself, just as it stands on the road; g: pixels to a hundredth of the screen. */
function picture(s, g) {
  const c = document.createElement('canvas'), d = g * Math.min(2, devicePixelRatio || 1), size = (w, h) => { c.style.width = `calc(var(--g)*${w.toFixed(2)})`; c.style.height = `calc(var(--g)*${h.toFixed(2)})`; };
  if (s.spec || s.plate) { const q = shape(s), k = scale(s, q); if (s.spec) { draw(c, s.spec, k * d, q); c.className = 'plate'; } else namePlate(c, s.plate, s.side, k * d); size(q.w * k, q.t * k); } else { const f = s.face ?? s.kind, a = document.createElement('canvas'); a.width = a.height = 256; (FACES[f] ?? FACES.danger)(a.getContext('2d', { willReadFrequently: true })); const [x, y, w, h] = edges(f, a); c.width = w; c.height = h; c.getContext('2d').drawImage(a, -x, -y); const k = 10.8 / Math.max(w, h); size(w * k, h * k); } return c;
}

/** The signs of the road on the right of the screen: each in its own shape, with nothing behind it. It flies out of its real place, and past the viewer once it is behind the car. */
export class Rail {
  constructor(glass, box, when) { Object.assign(this, { glass, box, when }); this.cards = new Map(); this.high = box.offsetHeight; new ResizeObserver(() => { this.high = box.offsetHeight; }).observe(box); }
  #add(s, from, g) {
    const e = el('div', `card ${s.kind === 'board' ? 'wide' : ''}`), t = el('div', 't'), far = el('span', 'far'); e.setAttribute('aria-label', s.text ?? info(s.kind)[2] ?? 'שלט הכוונה'); if (s.kind === 'event') t.append(el('b', '', s.text)); t.append(far); e.append(picture(s, g), t); this.box.append(e);
    const pane = this.glass.add(e, { out: from ? { s: 0.06, ry: -75, rz: -8 } : { x: 44, ry: -80 }, when: () => this.when() && !pane.off, clear: true }); pane.from = from; return { s, pane, far };
  }
  /** signs: [{ id, kind, d, x, y, h … }] on our own road; x, y, h: where the sign stands. */
  update({ signs, along, camera, matrix, W, H, g }) {
    const { cards } = this, on = this.when(), room = this.high / g, list = on && signs ? choose(signs, along, cards, room) : on ? [] : [...cards.values()].filter((c) => !c.pane.off).map((c) => c.s), keep = new Set(list.map((s) => s.id));
    for (const c of cards.values()) { const d = c.s.d - along; if (keep.has(c.s.id) || c.pane.off) continue; c.pane.gone = signs && d < 9 && d > -60 ? { x: 42, y: 9, z: 58, ry: -70, rz: 5 } : { x: 6, y: -3, rx: 82, s: 0.8 }; c.pane.off = true; c.pane.done = () => { c.pane.remove(); if (cards.get(c.s.id) === c) cards.delete(c.s.id); }; if (!c.pane.shown) c.pane.done(); }
    let y = 0; for (const s of list) {
      let c = cards.get(s.id); if (!c || c.pane.off) { if (c) { if (c.pane.shown) continue; c.pane.remove(); } let from = null; if (s.x !== undefined) { V.set(s.x, s.h ?? 2.6, -s.y).applyMatrix4(matrix).project(camera); if (V.z < 1 && Math.abs(V.x) < 1.3 && Math.abs(V.y) < 1.3) from = [(V.x + 1) * 0.5 * W, (1 - V.y) * 0.5 * H]; } cards.set(s.id, (c = this.#add(s, from, g))); }
      c.s = s; c.pane.slot = y * g; y += tall(s); const m = metres(s.d - along); if (c.m !== m) { c.m = m; c.far.textContent = m; }
    }
  }
}
