import { describe } from './geo.js';
import { clamp, lerp } from './util.js';

export const STEP = 5, CELL = 25;
/** A road centre line in metres, evenly sampled and gently rounded, with the shape of the road at every 25 metres. */
export class Line {
  constructor(pts, source = '') {
    this.source = source; const a = [[...pts[0]]]; let need = STEP;
    for (let i = 1; i < pts.length; i++) { let [x, y] = pts[i - 1]; const [bx, by] = pts[i]; let d = Math.hypot(bx - x, by - y); while (d >= need) { x += ((bx - x) * need) / d; y += ((by - y) * need) / d; d -= need; need = STEP; a.push([x, y]); } need -= d; }
    if (a.length < 2) a.push([a[0][0] + 0.01, a[0][1] + STEP]); const n = (this.n = a.length); let X = Float64Array.from(a, (q) => q[0]), Y = Float64Array.from(a, (q) => q[1]);
    for (let k = 0; k < 4; k++) { const U = X.slice(), V = Y.slice(); for (let i = 1; i < n - 1; i++) { X[i] = (U[i - 1] + 2 * U[i] + U[i + 1]) / 4; Y[i] = (V[i - 1] + 2 * V[i] + V[i + 1]) / 4; } }
    const H = new Float64Array(n); for (let i = 0; i < n; i++) { const p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1); let h = Math.atan2(X[q] - X[p], Y[q] - Y[p]); if (i) { const d = h - H[i - 1]; h = H[i - 1] + Math.atan2(Math.sin(d), Math.cos(d)); } H[i] = h; }
    Object.assign(this, { X, Y, H, len: (n - 1) * STEP, cells: new Map(), seen: -1, open: [] });
  }
  /** Position and heading (radians, clockwise from north) at distance d; runs straight on past both ends. */
  at(d, o = {}) {
    const f = d / STEP, i = clamp(Math.floor(f), 0, this.n - 2), t = clamp(f - i), over = d < 0 ? d : Math.max(0, d - this.len); o.h = lerp(this.H[i], this.H[i + 1], t); o.x = lerp(this.X[i], this.X[i + 1], t); o.y = lerp(this.Y[i], this.Y[i + 1], t);
    if (over) { o.x += Math.sin(o.h) * over; o.y += Math.cos(o.h) * over; } return o;
  }
  /** Distance along the line of the closest point, and how far off it is (positive = to the right). */
  locate(x, y, hint = null, back = 80, fwd = 200) {
    let a = 0, b = this.n - 1; if (hint != null) { a = clamp(Math.floor((hint - back) / STEP), 0, this.n - 2); b = clamp(Math.ceil((hint + fwd) / STEP), a + 1, this.n - 1); } let m = 1e18, k = a; for (let i = a; i <= b; i++) { const q = (this.X[i] - x) ** 2 + (this.Y[i] - y) ** 2; if (q < m) { m = q; k = i; } }
    let best = { off: 1e9, d: 0 }; for (const i of [k - 1, k]) { if (i < 0 || i > this.n - 2) continue; const ax = this.X[i], ay = this.Y[i], dx = this.X[i + 1] - ax, dy = this.Y[i + 1] - ay, q = dx * dx + dy * dy || 1, t = clamp(((x - ax) * dx + (y - ay) * dy) / q), ex = x - ax - dx * t, ey = y - ay - dy * t, e = Math.hypot(ex, ey); if (e < Math.abs(best.off)) best = { off: e * (Math.sign(ex * dy - ey * dx) || 1), d: (i + t) * STEP }; } return best;
  }
  /** Look up the map for the stretch ahead: lanes, one-way, the other carriageway. `built` tells whether houses line a spot. */
  survey(graph, d, { ahead = 720, built = () => false } = {}) {
    if (this.seen !== graph.version) { this.seen = graph.version; this.fresh = new Set(); } const q = {}; for (let c = Math.floor((d - 100) / CELL), e = (d + ahead) / CELL, n = 0; c < e; c++) {
      if (this.fresh.has(c)) continue; if (n++ > 40) break; this.fresh.add(c); this.at((c + 0.5) * CELL, q); const h = (q.h * 180) / Math.PI, m = graph.match(q.x, q.y, h, this.cells.get(c - 1)?.id, 16); if (!m) continue;
      const r = describe(m.way.tags, m.way.one, m.way.id), o = r.one ? graph.opposite(q.x, q.y, h, m.way) : null, big = r.cls === 'motorway' || (r.cls === 'trunk' && !r.link); if (!r.urban && r.cls !== 'motorway' && !r.link && built(q.x, q.y, q.h)) r.urban = true; r.left = !r.one ? r.lanes : o ? describe(o.way.tags, true).lanes : 0; r.median = !r.one ? 0.12 : o ? (o.d - 1 - (r.lanes + r.left) * 1.8) / 2 : 0.1; if (o && r.median > 9) { r.left = 0; r.median = 0.1; } else if (o) r.median = Math.max(r.median, 0.7); r.shoulder = r.urban ? 0.6 : big ? 2.8 : 1.4; r.cc = r.one ? r.median + 0.5 + r.lanes * 1.8 : 0; this.cells.set(c, r);
    }
  }
  /** Road shape in the middle of cell c; holes take over from their neighbours. */
  cell(c) { for (let k = 0; k < 40; k++) { const r = this.cells.get(c - k) ?? this.cells.get(c + k); if (r) return r; } return null; }
}
