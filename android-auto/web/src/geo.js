import { clamp } from './util.js';
const R = Math.PI / 180;
/** Local metres east/north of an origin. */
export const project = (lat, lon, o) => [(lon - o.lon) * 111320 * Math.cos(o.lat * R), (lat - o.lat) * 110574];
export const angDiff = (a, b) => { const d = (((a - b) % 360) + 540) % 360 - 180; return d; };
const bearing = (a, b) => (Math.atan2(b[0] - a[0], b[1] - a[1]) / R + 360) % 360;

const CLASS = { motorway: [3, 110, 1], trunk: [2, 90, 1], primary: [2, 80, 0], secondary: [1, 70, 0], tertiary: [1, 50, 0], unclassified: [1, 50, 0], residential: [1, 50, 0], living_street: [1, 30, 0] };

export function parseWays(json) {
  return (json.elements || []).filter((e) => e.type === 'way' && e.geometry?.length > 1).map((e) => ({ id: e.id, tags: e.tags || {}, nodes: e.nodes || [], geom: e.geometry.map((g) => [g.lat, g.lon]) }));
}
/** Nearest way whose direction agrees with travel. heading may be null when stationary. */
export function matchWay(ways, pos, heading, prevId) {
  let best = null;
  for (const w of ways) {
    const pts = w.geom.map(([a, b]) => project(a, b, pos)), one = /^(yes|1|true)$/.test(w.tags.oneway || '') || w.tags.highway?.startsWith('motorway') || w.tags.junction === 'roundabout';
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1], dx = bx - ax, dy = by - ay, t = clamp(-(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)), d = Math.hypot(ax + dx * t, ay + dy * t);
      if (d > 45) continue; let fwd = true, turn = 0;
      if (heading != null) { const q = Math.abs(angDiff(bearing(pts[i], pts[i + 1]), heading)); fwd = one || q < 90; turn = fwd ? q : 180 - q; }
      if (turn > 60) continue; const cost = d + turn * 0.45 - (w.id === prevId ? 8 : 0) + (w.tags.highway?.endsWith('_link') ? 3 : 0);
      if (!best || cost < best.cost) best = { way: w, seg: i, t, fwd, cost, one };
    }
  }
  return best;
}
/** Follow the road from the matched point, hopping to the straightest connected way at each end. */
export function routeAhead(ways, m, pos, dist = 650) {
  const P = (g) => project(g[0], g[1], pos), g = m.way.geom, a = P(g[m.seg]), b = P(g[m.seg + 1]), out = [[a[0] + (b[0] - a[0]) * m.t, a[1] + (b[1] - a[1]) * m.t]];
  let way = m.way, i = m.fwd ? m.seg + 1 : m.seg, dir = m.fwd ? 1 : -1, len = 0; const seen = new Set([way.id]);
  while (len < dist) {
    if (i < 0 || i >= way.geom.length) {
      const end = way.geom[dir > 0 ? way.geom.length - 1 : 0], key = (q) => q[0].toFixed(6) + q[1].toFixed(6), h = bearing(out[out.length - 2] || out[0], out[out.length - 1]); let nx = null;
      for (const w of ways) { if (seen.has(w.id)) continue; const one = w.tags.oneway === 'yes' || w.tags.highway?.startsWith('motorway');
        w.geom.forEach((q, k) => { if (key(q) !== key(end)) return; for (const d of one ? [1] : [1, -1]) { const q2 = w.geom[k + d]; if (!q2) continue; const c = Math.abs(angDiff(bearing(P(q), P(q2)), h)) + (w.tags.name === way.tags.name ? 0 : 12) + (w.tags.highway === way.tags.highway ? 0 : 8); if (c < 75 && (!nx || c < nx.c)) nx = { c, w, k: k + d, d }; } }); }
      if (!nx) break; way = nx.w; i = nx.k; dir = nx.d; seen.add(way.id);
    }
    const q = P(way.geom[i]), l = out[out.length - 1], s = Math.hypot(q[0] - l[0], q[1] - l[1]); if (s > 0.5) { out.push(q); len += s; } i += dir;
  }
  return out;
}
/** Turn a polyline in metres into smoothed curvature samples every `step` metres (positive = right). */
export function curvatureOf(line, step) {
  const pts = [line[0]]; let need = step;
  for (let i = 1; i < line.length; i++) { let [ax, ay] = line[i - 1]; const [bx, by] = line[i]; let d = Math.hypot(bx - ax, by - ay); while (d >= need) { ax += ((bx - ax) * need) / d; ay += ((by - ay) * need) / d; d -= need; need = step; pts.push([ax, ay]); } need -= d; }
  if (pts.length < 4) return [];
  const sm = (a, n) => { for (let k = 0; k < n; k++) a = a.map((p, i) => (i === 0 || i === a.length - 1 ? p : [(a[i - 1][0] + 2 * p[0] + a[i + 1][0]) / 4, (a[i - 1][1] + 2 * p[1] + a[i + 1][1]) / 4])); return a; };
  const q = sm(pts, 8), h = []; for (let i = 0; i < q.length - 1; i++) h.push(Math.atan2(q[i + 1][0] - q[i][0], q[i + 1][1] - q[i][1]));
  return h.map((a, i) => { if (i === h.length - 1) return 0; let d = h[i + 1] - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return clamp(d / step, -1 / 45, 1 / 45); });
}
export function describe(m) {
  const t = m.way.tags, base = (t.highway || '').replace('_link', ''), c = CLASS[base] || [1, 50, 0], link = t.highway?.endsWith('_link'), limit = parseInt(t.maxspeed, 10) || null;
  const total = parseInt(t.lanes, 10), lanes = link ? 1 : total ? Math.max(1, m.one ? total : Math.round(total / 2)) : c[0], urban = ['residential', 'living_street', 'tertiary', 'unclassified'].includes(base) || (limit || c[1]) <= 60;
  return { id: m.way.id, name: t['name:he'] || t.name || '', ref: (t.ref || '').split(';')[0], cls: base, limit, free: limit || c[1], lanes, divided: m.one, urban, tunnel: t.tunnel === 'yes' };
}
