import { flowTile } from './tomtom.js';
import { clamp } from './util.js';

const P = { land: '#040a14', green: '#06201d', water: '#0a2c50', build: '#0a1c30', road: ['#9fe9ff', '#7fd6fb', '#55b4e6', '#3a8fc4', '#2a6d9c', '#1d5079', '#153b5b'], rail: '#1c3550' };
const WIDTH = [13, 11, 9, 7.5, 6, 4.5, 2.6];

/** The streets around a point as glowing lines on a square picture, north up, with live traffic colours: the floor of the city view. */
export class Chart {
  constructor(streets, world) { Object.assign(this, { streets, w: world }); this.cv = document.createElement('canvas'); this.c = this.cv.getContext('2d'); this.flow = new Map(); this.flowV = 0; this.key = ''; this.at = null; this.labels = []; this.drew = -1e9; }
  /** x, y, zoom: centre as a fraction of the world, and how close. need: edge length in screen points. True when the picture changed. */
  update(x, y, zoom, need, n) {
    const B = this.at, s = 512 * 2 ** zoom, v = `${this.streets.version}|${this.flowV}|${n}`, now = performance.now(); if (B && this.key === v && Math.abs(B.zoom - zoom) < 0.3 && Math.hypot(B.x - x, B.y - y) * s < need * 0.08) return false; if (B && now - this.drew < 260) return false; this.drew = now; this.key = v;
    if (this.cv.width !== n) this.cv.width = this.cv.height = n; const { c } = this, k = n / need, S = s * k; this.at = { x, y, zoom, size: need / s }; c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = P.land; c.fillRect(0, 0, n, n); c.lineCap = c.lineJoin = 'round';
    const z = clamp(Math.floor(zoom), 5, 14), T = 2 ** z, half = n / 2 / S, tiles = []; for (let j = Math.floor((y - half) * T); j <= Math.floor((y + half) * T); j++) for (let i = Math.floor((x - half) * T); i <= Math.floor((x + half) * T); i++) { const t = this.streets.get(z, i, j); if (t) tiles.push([t, i, j]); }
    const g = clamp(2 ** (zoom - 16), 0.1, 3.2), put = (t, i, j) => { const q = S / T / t.extent; c.setTransform(q, 0, 0, q, n / 2 + (i / T - x) * S, n / 2 + (j / T - y) * S); return 1 / q; };
    for (const [t, i, j] of tiles) { t.path ??= paths(t); put(t, i, j); c.save(); c.beginPath(); c.rect(0, 0, t.extent, t.extent); c.clip(); c.fillStyle = P.green; c.fill(t.path.green); c.fillStyle = P.water; c.fill(t.path.water); c.restore(); }
    for (const [t, i, j] of tiles) { const q = put(t, i, j); c.strokeStyle = P.water; c.lineWidth = 2.5 * g * k * q; c.stroke(t.path.river); if (zoom > 14.4) { c.fillStyle = P.build; c.fill(t.path.build); } if (zoom > 12) { c.strokeStyle = P.rail; c.lineWidth = 1.5 * k * q; c.stroke(t.path.rail); } }
    const top = zoom < 9 ? 1 : zoom < 11 ? 2 : zoom < 12.5 ? 3 : zoom < 13.5 ? 4 : zoom < 14.6 ? 5 : 6; for (let r = top; r >= 0; r--) for (const [t, i, j] of tiles) { const q = put(t, i, j); c.strokeStyle = P.road[r]; c.lineWidth = Math.max(r < 2 ? 1.5 : 0.6, WIDTH[r] * g * 0.62) * k * q; c.stroke(t.path.road[r]); }
    if (this.w.key && zoom > 9) { const fz = clamp(Math.round(zoom), 9, 17), F = 2 ** fz; c.setTransform(1, 0, 0, 1, 0, 0); for (let j = Math.floor((y - half) * F); j <= (y + half) * F; j++) for (let i = Math.floor((x - half) * F); i <= (x + half) * F; i++) { const im = this.#flowImg(fz, i, j); if (im) c.drawImage(im, n / 2 + (i / F - x) * S, n / 2 + (j / F - y) * S, S / F, S / F); } }
    this.labels = names(tiles, T, x, y, zoom); return true;
  }
  /** Live traffic colours. Each picture is good for three minutes. */
  #flowImg(z, x, y) {
    const k = `${z}/${x}/${y}`, f = this.flow.get(k), now = Date.now(); if (f && now - f.t < 180000) return f.ok ? f.im : f.old ?? null; const im = new Image(), q = { im, t: now, ok: false, old: f?.ok ? f.im : null }; im.crossOrigin = 'anonymous'; this.flow.set(k, q); im.onload = () => { q.ok = true; q.old = null; this.flowV++; }; im.src = flowTile(z, x, y, this.w.key);
    if (this.flow.size > 160) for (const [o] of [...this.flow].sort((a, b) => a[1].t - b[1].t).slice(0, 60)) this.flow.delete(o); return q.old;
  }
}
function names(tiles, T, cx, cy, zoom) {
  const out = [], seen = new Map(), deep = zoom > 16 ? 5 : zoom > 15 ? 3 : zoom > 13 ? 2 : zoom > 11 ? 1 : 0, s = 512 * 2 ** zoom;
  for (const [t, x, y] of tiles) {
    const at = (q) => [(x + q.x / t.extent) / T, (y + q.y / t.extent) / T]; for (const q of t.places) if (q.rank <= (zoom < 11 ? 1 : zoom < 13 ? 2 : 4) && zoom < 16) out.push({ t: q.t, p: at(q.p), big: true, rank: q.rank - 3 });
    for (const q of t.names) { if (q.rank > deep) continue; let p = null, far = 1e9; for (let i = 1; i < q.g.length; i++) { const a = q.g[i - 1], b = q.g[i], m = at({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), d = Math.hypot(m[0] - cx, m[1] - cy); if (d < far) { far = d; p = m; } } const text = q.t || q.ref, last = seen.get(text); if (last?.some((o) => Math.hypot(o[0] - p[0], o[1] - p[1]) * s < 300)) continue; seen.set(text, [...(last ?? []), p]); out.push({ t: text, ref: q.rank < 2 && q.ref ? q.ref : '', p, rank: q.rank }); }
  }
  return out.sort((a, b) => a.rank - b.rank).slice(0, 70);
}
/** All shapes of a tile, gathered by kind so that each kind is a single fill or stroke. */
function paths(t) {
  const draw = (l, close) => { const p = new Path2D(); for (const g of l) { g.forEach((q, i) => (i ? p.lineTo(q.x, q.y) : p.moveTo(q.x, q.y))); if (close) p.closePath(); } return p; };
  return { green: draw(t.green, true), water: draw(t.water, true), build: draw(t.buildings.map((b) => b.g), true), rail: draw(t.rails), river: draw(t.rivers), road: [0, 1, 2, 3, 4, 5, 6].map((i) => draw(t.roads.filter((r) => r.rank === i && !r.tunnel).map((r) => r.g))) };
}
