import { angDiff, oneWay } from './geo.js';
import { clamp } from './util.js';

const CELL = 64, NODE = 2, key = (i, j) => i * 1048576 + j, dir = (a, b) => (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI;

/** The street network in metres: which road is the car on, and where does it go from here. */
export class Graph {
  constructor() { this.clear(); this.version = 0; }
  clear() { this.ways = []; this.cells = new Map(); this.ends = new Map(); this.points = []; }
  /** p: [[x, y]...] in travel order; ways against their drawn direction are turned round. */
  add(id, tags, p) {
    const o = oneWay(tags); if (o < 0) p = [...p].reverse(); const w = { id, tags, p, one: o !== 0 }; this.ways.push(w);
    for (let i = 0; i < p.length; i++) {
      const k = key(Math.round(p[i][0] / NODE), Math.round(p[i][1] / NODE)); (this.ends.get(k) ?? this.ends.set(k, []).get(k)).push([w, i]); if (!i) continue;
      const a = p[i - 1], b = p[i], x0 = Math.floor(Math.min(a[0], b[0]) / CELL), x1 = Math.floor(Math.max(a[0], b[0]) / CELL), y0 = Math.floor(Math.min(a[1], b[1]) / CELL), y1 = Math.floor(Math.max(a[1], b[1]) / CELL);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const c = key(x, y); (this.cells.get(c) ?? this.cells.set(c, []).get(c)).push([w, i - 1]); }
    }
    return w;
  }
  /** Way segments within r metres, each once per cell. */
  *near(x, y, r) { const a = Math.floor((x - r) / CELL), b = Math.floor((x + r) / CELL), c = Math.floor((y - r) / CELL), d = Math.floor((y + r) / CELL); for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) yield* this.cells.get(key(i, j)) ?? []; }
  /** Vertices that share this spot: where roads meet. */
  *meet(x, y, tol = 1.6) { const i = Math.round(x / NODE), j = Math.round(y / NODE); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of this.ends.get(key(i + a, j + b)) ?? []) { const p = q[0].p[q[1]]; if (Math.hypot(p[0] - x, p[1] - y) <= tol) yield q; } }
  /** Nearest way whose direction agrees with travel. heading may be null when stationary. */
  match(x, y, heading, prevId, reach = 45) {
    let best = null; for (const [w, i] of this.near(x, y, reach)) {
      const [ax, ay] = w.p[i], [bx, by] = w.p[i + 1], dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)), d = Math.hypot(ax + dx * t - x, ay + dy * t - y); if (d > reach) continue; let fwd = true, turn = 0;
      if (heading != null) { const q = Math.abs(angDiff(dir(w.p[i], w.p[i + 1]), heading)); fwd = w.one || q < 90; turn = fwd ? q : 180 - q; } if (turn > 60) continue;
      const h = w.tags.highway, cost = d + turn * 0.45 - (w.id === prevId ? 8 : 0) + (h?.endsWith('_link') ? 3 : 0) + (h === 'service' ? 7 : 0); if (!best || cost < best.cost) best = { way: w, seg: i, t, fwd, cost, d };
    } return best;
  }
  /** The other carriageway of a divided road: how far to the left it runs, and how it is tagged. */
  opposite(x, y, heading, way) {
    const r = (heading * Math.PI) / 180, lx = -Math.cos(r), ly = Math.sin(r); let best = null;
    for (const [w, i] of this.near(x, y, 46)) { if (w === way || !w.one) continue; const [ax, ay] = w.p[i], [bx, by] = w.p[i + 1]; if (Math.abs(angDiff(dir(w.p[i], w.p[i + 1]), heading + 180)) > 25) continue; const dx = bx - ax, dy = by - ay, det = lx * dy - ly * dx; if (Math.abs(det) < 1e-6) continue; const s = ((ax - x) * dy - (ay - y) * dx) / det, t = ((ax - x) * ly - (ay - y) * lx) / det; if (t < -0.02 || t > 1.02 || s < 5 || s > 45) continue; if (!best || s < best.d) best = { d: s, way: w }; }
    return best;
  }
  /** The road through the car's position: what lies behind, and straight on for `dist` metres, hopping to the straightest connected way at each end. */
  path(m, dist = 1500, behind = 200) {
    const p = m.way.p, step = m.fwd ? 1 : -1, back = []; let len = 0, i = m.fwd ? m.seg : m.seg + 1; for (let k = i, last = null; k >= 0 && k < p.length && len < behind; k -= step) { if (last) len += Math.hypot(p[k][0] - last[0], p[k][1] - last[1]); back.push((last = p[k])); }
    const out = back.reverse(); let way = m.way, d = step; i += d; len = 0; const seen = new Set([way]);
    while (len < dist) {
      if (i < 0 || i >= way.p.length) {
        const end = out.at(-1), h = dir(out.at(-2) ?? end, end); let nx = null;
        for (const [w, k] of this.meet(...end)) { if (seen.has(w)) continue; for (const e of w.one ? [1] : [1, -1]) { const q = w.p[k + e]; if (!q) continue; const c = Math.abs(angDiff(dir(w.p[k], q), h)) + ((w.tags.name ?? '') === (way.tags.name ?? '') ? 0 : 12) + (w.tags.highway === way.tags.highway ? 0 : 8) + (w.tags.highway === 'service' ? 25 : 0); if (c < 85 && (!nx || c < nx.c)) nx = { c, w, k: k + e, d: e }; } }
        if (!nx) break; way = nx.w; i = nx.k; d = nx.d; seen.add(way); continue;
      }
      const q = way.p[i], l = out.at(-1), s = Math.hypot(q[0] - l[0], q[1] - l[1]); if (s > 0.3) { out.push(q); len += s; } i += d;
    }
    return out;
  }
}
