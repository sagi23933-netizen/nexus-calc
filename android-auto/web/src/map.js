import { flowTile } from './tomtom.js';
import { mx, my, unmx, unmy } from './streets.js';
import { clamp, damp, lerp } from './util.js';

const DARK = { land: '#15191f', green: '#17231d', water: '#12283a', build: '#1e242c', road: ['#737f90', '#667182', '#566070', '#485160', '#3f4754', '#343b46', '#292f38'], edge: '#0f1317', rail: '#333a44', text: '#c3ccd6', halo: '#101419', place: '#eef2f6' };
const LIGHT = { land: '#e9ebee', green: '#d3e2d0', water: '#a9cbe6', build: '#dcdfe3', road: ['#f2c36b', '#f6d48f', '#ffffff', '#ffffff', '#ffffff', '#ffffff', '#f6f7f8'], edge: '#bcc3cb', rail: '#b6bcc4', text: '#3d4651', halo: '#ffffff', place: '#14181d' };
const WIDTH = [13, 11, 9, 7.5, 6, 4.5, 2.6], ROUTE = '#3f8cff', JAM = ['#3f8cff', '#f2b02f', '#ef7a2c', '#e0382f', '#a81f1f'], M = 40075016.7;
const WARN = { 1: '!', 6: '', 7: '–', 8: '×', 9: '▲', 14: '!' };

/** The navigation map: turned to the direction of travel, or the whole route from above. */
export class NavMap {
  constructor(canvas, streets, nav, world) {
    Object.assign(this, { cv: canvas, streets, nav, w: world }); this.c = canvas.getContext('2d'); this.base = document.createElement('canvas'); this.b = this.base.getContext('2d'); this.flow = new Map(); this.zoom = 16; this.rot = 0; this.mode = 'follow'; this.key = ''; this.dark = true; this.incidents = []; this.marks = []; this.pts = new Map(); this.#gestures();
  }
  resize(w, h, r) { this.W = w; this.H = h; this.r = r; this.cv.width = Math.round(w * r); this.cv.height = Math.round(h * r); this.key = ''; }
  follow() { this.mode = 'follow'; this.userZoom = null; }
  /** Show everything between the car and the destination. */
  overview(list) { this.mode = 'overview'; this.fit = list; }
  zoomBy(d) { if (this.mode === 'overview') { this.mode = 'free'; } const z = clamp(this.zoom + d, 6, 18.5); if (this.mode === 'follow') this.userZoom = z; else this.toZoom = z; }
  #gestures() {
    const e = this.cv, P = this.pts; let hold = null, gap = 0; const at = (ev) => { const r = e.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
    e.addEventListener('pointerdown', (ev) => { e.setPointerCapture(ev.pointerId); P.set(ev.pointerId, at(ev)); gap = 0; clearTimeout(hold); if (P.size === 1) { const a = at(ev); this.moved = 0; hold = setTimeout(() => { if (this.moved < 8 && P.size === 1) this.onPin?.(this.place(...a)); }, 650); } });
    e.addEventListener('pointermove', (ev) => { const was = P.get(ev.pointerId); if (!was) return; const now = at(ev); P.set(ev.pointerId, now); this.moved += Math.hypot(now[0] - was[0], now[1] - was[1]);
      if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) { const z = Math.log2(d / gap); this.zoom = clamp(this.zoom + z, 6, 18.5); this.toZoom = this.zoom; if (this.mode === 'follow') this.userZoom = this.zoom; else this.mode = 'free'; } gap = d; return; }
      if (this.moved < 8 || !this.x) return; this.mode = 'free'; const s = 512 * 2 ** this.zoom, c = Math.cos(this.rot), n = Math.sin(this.rot), dx = now[0] - was[0], dy = now[1] - was[1]; this.x -= (c * dx - n * dy) / s; this.y -= (n * dx + c * dy) / s; this.toZoom = this.zoom; });
    const up = (ev) => { P.delete(ev.pointerId); gap = 0; clearTimeout(hold); }; e.addEventListener('pointerup', up); e.addEventListener('pointercancel', up); e.addEventListener('wheel', (ev) => { ev.preventDefault(); this.zoomBy(-ev.deltaY / 300); }, { passive: false });
  }
  /** Screen point to position. */
  place(px, py) { const s = 512 * 2 ** this.zoom, c = Math.cos(this.rot), n = Math.sin(this.rot), dx = px - this.W / 2, dy = py - this.H * this.fy; return { lat: unmy(this.y + (n * dx + c * dy) / s), lon: unmx(this.x + (c * dx - n * dy) / s) }; }

  update(dt, dark) {
    const { w, nav } = this, p = w.here ?? w.pos; if (!this.W || !this.H) return; const list = this.mode === 'overview' ? (this.fit ?? (nav.route ? [nav.route] : nav.list)) : null; let tx, ty, tz, tr = 0, fy = 0.5;
    if (list?.length) { let a = 1, b = 1, c = 0, d = 0; for (const r of list) { r.box ??= r.ll.reduce((q, [la, lo]) => { const x = mx(lo), y = my(la); return [Math.min(q[0], x), Math.min(q[1], y), Math.max(q[2], x), Math.max(q[3], y)]; }, [1, 1, 0, 0]); a = Math.min(a, r.box[0]); b = Math.min(b, r.box[1]); c = Math.max(c, r.box[2]); d = Math.max(d, r.box[3]); } const pad = this.pad ?? [70, 40, 90, 40], W = this.W - pad[1] - pad[3], H = this.H - pad[0] - pad[2]; tz = Math.min(17, Math.log2(Math.min(W / Math.max(c - a, 1e-9), H / Math.max(d - b, 1e-9)) / 512)); const s = 512 * 2 ** tz; tx = (a + c) / 2 + (pad[1] - pad[3]) / 2 / s; ty = (b + d) / 2 + (pad[2] - pad[0]) / 2 / s; }
    else if (this.mode === 'free') { tx = this.x; ty = this.y; tz = this.toZoom ?? this.zoom; tr = this.rot; }
    else { if (!p) return; const d = nav.view?.dist ?? 1e9; tx = mx(p.lon); ty = my(p.lat); fy = nav.on ? 0.6 : 0.68; tz = this.userZoom ?? clamp(17.3 - w.show * 0.055 + (d < 180 ? 0.5 : 0), 14.6, 17.6); tr = (-(nav.view && !nav.view.off ? nav.view.h : p.heading ?? 0) * Math.PI) / 180; }
    this.fy = damp(this.fy ?? fy, fy, 4, dt); if (this.x == null || this.snap) { this.x = tx; this.y = ty; this.zoom = tz; this.rot = tr; this.snap = false; } else { const k = this.mode === 'follow' ? 6 : 5; this.x = damp(this.x, tx, k, dt); this.y = damp(this.y, ty, k, dt); this.zoom = damp(this.zoom, tz, 3, dt); let q = (tr - this.rot) % (2 * Math.PI); if (q > Math.PI) q -= 2 * Math.PI; if (q < -Math.PI) q += 2 * Math.PI; this.rot += q * (1 - Math.exp(-3.5 * dt)); }
    this.dark = dark; this.#draw(dt);
  }
  /** Streets and traffic, north up and larger than the screen, redrawn only when the view has moved enough. */
  #under() {
    const r = this.r, need = Math.hypot(this.W, this.H * 1.36) * 1.18, n = Math.min(2400, Math.ceil(need * r)), s = 512 * 2 ** this.zoom, B = this.at, v = `${this.streets.version}|${this.flowV ?? 0}|${this.dark}|${n}`, now = performance.now();
    if (B && this.key === v && Math.abs(B.zoom - this.zoom) < 0.28 && Math.hypot(B.x - this.x, B.y - this.y) * s < need * 0.075) return; if (B && now - this.drew < 220 && this.key) return; this.drew = now; this.key = v;
    if (this.base.width !== n) this.base.width = this.base.height = n; const c = this.b, P = this.dark ? DARK : LIGHT, k = n / need, S = s * k; this.at = { x: this.x, y: this.y, zoom: this.zoom, n, k }; c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = P.land; c.fillRect(0, 0, n, n); c.lineCap = c.lineJoin = 'round';
    const z = clamp(Math.floor(this.zoom), 5, 14), T = 2 ** z, half = n / 2 / S, x0 = Math.floor((this.x - half) * T), x1 = Math.floor((this.x + half) * T), y0 = Math.floor((this.y - half) * T), y1 = Math.floor((this.y + half) * T), tiles = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const t = this.streets.get(z, x, y); if (t) tiles.push([t, x, y]); } const g = clamp(2 ** (this.zoom - 16), 0.1, 3.2), put = (t, x, y) => { const q = (S / T) / t.extent; c.setTransform(q, 0, 0, q, n / 2 + (x / T - this.x) * S, n / 2 + (y / T - this.y) * S); return 1 / q; };
    for (const [t, x, y] of tiles) { t.path ??= paths(t); put(t, x, y); c.save(); c.beginPath(); c.rect(0, 0, t.extent, t.extent); c.clip(); c.fillStyle = P.green; c.fill(t.path.green); c.fillStyle = P.water; c.fill(t.path.water); c.restore(); }
    for (const [t, x, y] of tiles) { const q = put(t, x, y); c.strokeStyle = P.water; c.lineWidth = 2.5 * g * k * q; c.stroke(t.path.river); if (this.zoom > 14.8) { c.fillStyle = P.build; c.fill(t.path.build); } if (this.zoom > 12) { c.strokeStyle = P.rail; c.lineWidth = 1.5 * k * q; c.stroke(t.path.rail); } }
    const wide = (i) => Math.max(i < 2 ? 1.6 : 0.6, WIDTH[i] * g) * k, top = this.zoom < 9 ? 1 : this.zoom < 11 ? 2 : this.zoom < 12.5 ? 3 : this.zoom < 13.5 ? 4 : this.zoom < 14.6 ? 5 : 6; if (!this.dark) for (let i = top; i >= 0; i--) for (const [t, x, y] of tiles) { const q = put(t, x, y); c.strokeStyle = P.edge; c.lineWidth = (wide(i) + 1.6 * k) * q; c.stroke(t.path.road[i]); }
    for (let i = top; i >= 0; i--) for (const [t, x, y] of tiles) { const q = put(t, x, y); c.strokeStyle = P.road[i]; c.lineWidth = wide(i) * q; c.stroke(t.path.road[i]); }
    if (this.w.key && this.zoom > 9) { const fz = clamp(Math.round(this.zoom), 9, 17), F = 2 ** fz; c.globalAlpha = 0.8; for (let y = Math.floor((this.y - half) * F); y <= (this.y + half) * F; y++) for (let x = Math.floor((this.x - half) * F); x <= (this.x + half) * F; x++) { const im = this.#flowImg(fz, x, y); if (im) { c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(im, n / 2 + (x / F - this.x) * S, n / 2 + (y / F - this.y) * S, S / F, S / F); } } c.globalAlpha = 1; }
    this.labels = this.#names(tiles, T);
  }
  /** Live traffic colours. Each picture is good for three minutes. */
  #flowImg(z, x, y) {
    const k = `${z}/${x}/${y}`, f = this.flow.get(k), now = Date.now(); if (f && now - f.t < 180000) return f.ok ? f.im : f.old ?? null; const im = new Image(), q = { im, t: now, ok: false, old: f?.ok ? f.im : null }; this.flow.set(k, q); im.onload = () => { q.ok = true; q.old = null; this.flowV = (this.flowV ?? 0) + 1; }; im.src = flowTile(z, x, y, this.w.key);
    if (this.flow.size > 160) for (const [o] of [...this.flow].sort((a, b) => a[1].t - b[1].t).slice(0, 60)) this.flow.delete(o); return q.old;
  }
  #names(tiles, T) {
    const out = [], seen = new Map(), up = (this.mode === 'follow' ? 0.18 * this.H : 0) / (512 * 2 ** this.zoom), cx = this.x + Math.sin(-this.rot) * up, cy = this.y - Math.cos(-this.rot) * up, deep = this.zoom > 16 ? 6 : this.zoom > 15 ? 4 : this.zoom > 13 ? 3 : this.zoom > 11 ? 1 : 0;
    for (const [t, x, y] of tiles) { const P = (q) => [(x + q.x / t.extent) / T, (y + q.y / t.extent) / T]; for (const q of t.places) if (q.rank <= (this.zoom < 11 ? 1 : this.zoom < 13 ? 2 : 4) && this.zoom < 15.5) out.push({ t: q.t, p: P(q.p), big: true, rank: q.rank - 3 });
      for (const q of t.names) { if (q.rank > deep) continue; let p = null, far = 1e9; for (let i = 1; i < q.g.length; i++) { const a = q.g[i - 1], b = q.g[i], m = P({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), d = Math.hypot(m[0] - cx, m[1] - cy); if (d < far) { far = d; p = m; } } const text = q.t || q.ref, last = seen.get(text), s = 512 * 2 ** this.zoom; if (last?.some((o) => Math.hypot(o[0] - p[0], o[1] - p[1]) * s < 260)) continue; seen.set(text, [...(last ?? []), p]); out.push({ t: text, ref: q.rank < 2 && q.ref ? q.ref : '', p, rank: q.rank }); } }
    return out.sort((a, b) => a.rank - b.rank).slice(0, 90);
  }
  #draw() {
    this.#under(); const { c, W, H, r, nav, w } = this, s = 512 * 2 ** this.zoom, B = this.at, P = this.dark ? DARK : LIGHT, cos = Math.cos(this.rot), sin = Math.sin(this.rot), cx = W / 2, cy = H * this.fy, X = (x, y) => { const dx = (x - this.x) * s, dy = (y - this.y) * s; return [cx + cos * dx - sin * dy, cy + sin * dx + cos * dy]; };
    c.setTransform(r, 0, 0, r, 0, 0); c.fillStyle = P.land; c.fillRect(0, 0, W, H); const k = 2 ** (this.zoom - B.zoom) / B.k, [bx, by] = X(B.x, B.y); c.save(); c.translate(bx, by); c.rotate(this.rot); c.scale(k, k); c.drawImage(this.base, -B.n / 2, -B.n / 2); c.restore();
    // Routes: the alternatives in grey, the chosen one in blue, slow parts in their own colours.
    c.lineCap = c.lineJoin = 'round'; const line = (rt, a, b) => { const q = rt.merc ??= rt.ll.map(([la, lo]) => [mx(lo), my(la)]), i0 = rt.index(a), i1 = rt.index(b), path = new Path2D(), P0 = rt.point(a), P1 = rt.point(b); path.moveTo(...X(mx(P0.lon), my(P0.lat))); const skip = Math.max(1, Math.floor((i1 - i0) / 1800)); for (let i = i0 + 1; i <= i1; i += skip) path.lineTo(...X(...q[i])); path.lineTo(...X(mx(P1.lon), my(P1.lat))); return path; }, wide = clamp(4 + (this.zoom - 11) * 1.5, 5, 13);
    const show = (rt, a, main) => { const all = line(rt, a, rt.len); c.strokeStyle = main ? (this.dark ? '#dfeaff' : '#1b4ea8') : P.halo; c.lineWidth = wide + 3; c.stroke(all); c.strokeStyle = main ? ROUTE : this.dark ? '#8794a5' : '#8d98a5'; c.lineWidth = wide; c.stroke(all); if (main) for (const j of rt.jams) if (j.b > a && j.level) { c.strokeStyle = j.kind === 'ROAD_CLOSURE' ? '#a81f1f' : JAM[j.level] ?? JAM[1]; c.stroke(line(rt, Math.max(a, j.a), j.b)); } };
    if (nav.route) show(nav.route, nav.s, true); else if (nav.list.length) { nav.list.forEach((q, i) => i !== nav.pick && show(q, 0, false)); show(nav.list[nav.pick], 0, true); }
    this.#text(c, X, P); for (const q of this.incidents) this.#warn(c, X(mx(q.lon), my(q.lat)), q);
    for (const q of this.marks) this.#pin(c, X(mx(q.lon), my(q.lat)), '#2fa866', q.tag); (nav.stops ?? []).forEach((q, i) => this.#pin(c, X(mx(q.lon), my(q.lat)), i === nav.stops.length - 1 ? '#e5484d' : ROUTE, ''));
    const p = w.here ?? w.pos; if (p) { let here = [p.lon, p.lat]; if (nav.route && !nav.view?.off) { const q = nav.route.point(nav.s); here = [q.lon, q.lat]; } this.#car(c, X(mx(here[0]), my(here[1])), this.rot + (((nav.view && !nav.view.off ? nav.view.h : p.heading ?? 0) * Math.PI) / 180)); }
  }
  #text(c, X, P) {
    const used = []; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; for (const q of this.labels ?? []) { const [x, y] = X(...q.p); if (x < 30 || y < 20 || x > this.W - 30 || y > this.H - 20) continue; const size = q.big ? lerp(19, 14, clamp((q.rank + 3) / 4)) : q.rank < 3 ? 14 : 12.5; c.font = `${q.big ? 700 : 500} ${size}px "Heebo Variable", sans-serif`; const t = q.ref || q.t, w = c.measureText(t).width / 2 + 5, h = size * 0.75; if (used.some((u) => Math.abs(u[0] - x) < u[2] + w && Math.abs(u[1] - y) < u[3] + h)) continue; used.push([x, y, w, h]);
      if (q.ref) { c.fillStyle = '#1f5fbf'; c.beginPath(); c.roundRect(x - w, y - h, w * 2, h * 2, 4); c.fill(); c.fillStyle = '#fff'; c.fillText(t, x, y + 1); } else { c.strokeStyle = P.halo; c.lineWidth = 3.5; c.strokeText(t, x, y); c.fillStyle = q.big ? P.place : P.text; c.fillText(t, x, y); } }
  }
  #warn(c, [x, y], q) { if (x < 0 || y < 0 || x > this.W || y > this.H || q.kind === 6) return; c.fillStyle = q.kind === 8 ? '#c62a2a' : '#f0a020'; c.beginPath(); c.arc(x, y, 10, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke(); c.fillStyle = q.kind === 8 ? '#fff' : '#1a1300'; c.font = '800 14px "Heebo Variable", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(WARN[q.kind] ?? '!', x, y + 1); }
  #pin(c, [x, y], color, tag) { c.fillStyle = color; c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x - 5, y - 10, x - 11, y - 14, x - 11, y - 21); c.arc(x, y - 21, 11, Math.PI, 0); c.bezierCurveTo(x + 11, y - 14, x + 5, y - 10, x, y); c.fill(); c.stroke(); c.fillStyle = '#fff'; if (tag) { c.font = '700 12px "Heebo Variable", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(tag, x, y - 20); } else { c.beginPath(); c.arc(x, y - 21, 4, 0, 7); c.fill(); } }
  #car(c, [x, y], a) { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = 'rgba(63,140,255,.22)'; c.beginPath(); c.arc(0, 0, 24, 0, 7); c.fill(); c.beginPath(); c.moveTo(0, -15); c.lineTo(11.5, 12); c.lineTo(0, 6.5); c.lineTo(-11.5, 12); c.closePath(); c.fillStyle = '#fff'; c.strokeStyle = '#1763d6'; c.lineWidth = 3; c.stroke(); c.fill(); c.restore(); }
}
/** All shapes of a tile, gathered by kind so that each kind is a single fill or stroke. */
function paths(t) {
  const area = (l) => { const p = new Path2D(); for (const g of l) { g.forEach((q, i) => (i ? p.lineTo(q.x, q.y) : p.moveTo(q.x, q.y))); p.closePath(); } return p; }, lines = (l) => { const p = new Path2D(); for (const g of l) g.forEach((q, i) => (i ? p.lineTo(q.x, q.y) : p.moveTo(q.x, q.y))); return p; };
  return { green: area(t.green), water: area(t.water), build: area(t.buildings.map((b) => b.g)), rail: lines(t.rails), river: lines(t.rivers), road: [0, 1, 2, 3, 4, 5, 6].map((i) => lines(t.roads.filter((r) => r.rank === i && !r.tunnel).map((r) => r.g))) };
}
export const metresPerPixel = (lat, zoom) => (M * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom);
