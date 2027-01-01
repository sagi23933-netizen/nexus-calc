import { PbfReader } from 'pbf';
import { classifyRings, VectorTile } from '@mapbox/vector-tile';
import { getJson } from './net.js';
import { finish, work } from './work.js';

const SRC = 'https://tiles.openfreemap.org/planet', R = Math.PI / 180;
/** Web Mercator, as a fraction of the world. */
export const mx = (lon) => lon / 360 + 0.5, my = (lat) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * R) / 2)) / (2 * Math.PI);
export const unmy = (y) => (Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) * 2 - Math.PI / 2) / R, unmx = (x) => (x - 0.5) * 360;
const RANK = { motorway: 0, trunk: 1, primary: 2, secondary: 3, tertiary: 4, minor: 5, service: 6 };

/** Kinds of places that the 3D world shows. */
const KEEP = new Set(['fuel', 'bus', 'shop', 'grocery', 'fast_food', 'clothing_store', 'bar', 'restaurant', 'cafe', 'bank', 'pharmacy', 'bakery', 'ice_cream', 'hairdresser', 'butcher', 'beer', 'alcohol_shop', 'laundry', 'post', 'lodging', 'convenience', 'supermarket', 'optician', 'music', 'car']);
/** OpenStreetMap as vector tiles: streets, buildings, water, parks and names. Shared by the map and the 3D world. */
export class Streets {
  constructor() { this.tiles = new Map(); this.url = null; this.active = 0; this.queue = []; this.err = undefined; this.version = 0; }
  #key(z, x, y) { return `${z}/${x}/${y}`; }
  /** The tile if it is here; otherwise it is put in line and null comes back. */
  get(z, x, y) {
    const n = 2 ** z; if (y < 0 || y >= n) return null; x = ((x % n) + n) % n; const k = this.#key(z, x, y), t = this.tiles.get(k); if (t) { t.used = Date.now(); return t.data ?? null; }
    this.tiles.set(k, { used: Date.now(), data: null }); this.queue.push([z, x, y, k]); this.#pump(); return null;
  }
  async #pump() {
    while (this.active < 4 && this.queue.length) {
      const [z, x, y, k] = this.queue.pop(); this.active++; this.#load(z, x, y, k).then(() => { this.err = undefined; this.version++; }, (e) => { this.err = e.status ?? 0; setTimeout(() => this.tiles.delete(k), 15000); }).finally(() => { this.active--; this.#pump(); });
    }
    if (this.tiles.size > 90) for (const [k] of [...this.tiles].filter(([, t]) => t.data).sort((a, b) => a[1].used - b[1].used).slice(0, 25)) this.tiles.delete(k);
  }
  async #load(z, x, y, k) {
    this.url ??= getJson(SRC).then((j) => j.tiles[0]).catch((e) => { this.url = null; throw e; }); const u = (await this.url).replace('{z}', z).replace('{x}', x).replace('{y}', y);
    const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
    const t = this.tiles.get(k), buf = new Uint8Array(await r.arrayBuffer()); if (t) await new Promise((ok, no) => work.add(`read ${k}`, (function* () { try { t.data = yield* read(buf, z, x, y); ok(); } catch (e) { no(e); } })(), z === 14 ? 0 : 1));
  }
}
/** Geometry stays in tile units (0..extent); k turns them into a fraction of the world. */
export const decode = (...a) => finish(read(...a));
function* read(buf, z, x, y) {
  const v = new VectorTile(new PbfReader(buf)), out = { z, x, y, roads: [], rails: [], buildings: [], water: [], rivers: [], green: [], names: [], places: [], pois: [], doors: [], k: 1 / 4096 / 2 ** z, extent: 4096 };
  const each = function* (layer, f) { const l = v.layers[layer]; if (!l) return; out.k = 1 / l.extent / 2 ** z; out.extent = l.extent; for (let i = 0; i < l.length; i++) { const q = l.feature(i); f(q.properties, q); if (i % 12 === 11) yield; } };
  const name = (p) => p['name:he'] ?? p['name:latin_he'] ?? p.name ?? p['name:latin'] ?? '';
  yield* each('transportation', (p, q) => { if (p.class === 'rail' || p.class === 'transit') { out.rails.push(...q.loadGeometry()); return; } const rank = RANK[p.class]; if (rank === undefined) return; for (const g of q.loadGeometry()) if (g.length > 1) out.roads.push({ rank, ramp: !!p.ramp, one: p.oneway ?? 0, tunnel: p.brunnel === 'tunnel', bridge: p.brunnel === 'bridge', g }); });
  yield* each('building', (p, q) => { if (p.hide_3d) return; const h = p.render_height ?? 6; for (const [g] of classifyRings(q.loadGeometry())) if (g.length > 3) out.buildings.push({ h, h0: p.render_min_height ?? 0, g }); });
  yield* each('water', (p, q) => { if (p.brunnel !== 'tunnel') out.water.push(...q.loadGeometry()); }); yield* each('waterway', (p, q) => { if (p.brunnel !== 'tunnel') out.rivers.push(...q.loadGeometry()); });
  yield* each('landcover', (p, q) => { if (/wood|grass|farmland/.test(p.class)) out.green.push(...q.loadGeometry()); }); yield* each('park', (p, q) => { if (q.type === 3) out.green.push(...q.loadGeometry()); });
  yield* each('transportation_name', (p, q) => { const t = name(p); if (!t && !p.ref) return; const rank = RANK[p.class] ?? 6; for (const g of q.loadGeometry()) if (g.length > 1) out.names.push({ t, ar: p['name:ar'] ?? '', en: p['name:en'] ?? '', ref: p.ref ?? '', rank, g }); });
  // What stands at a spot: petrol stations, shops, stops. Their own words, from the map.
  if (z === 14) { yield* each('poi', (p, q) => { const sub = p.subclass ?? ''; if (!KEEP.has(p.class) && !KEEP.has(sub)) return; const g = q.loadGeometry()[0]?.[0]; if (g && g.x >= 0 && g.y >= 0 && g.x < out.extent && g.y < out.extent) out.pois.push({ cls: p.class, sub, t: name(p), rank: p.rank ?? 99, p: g }); }); yield* each('housenumber', (p, q) => { const g = q.loadGeometry()[0]?.[0]; if (g && p.housenumber && g.x >= 0 && g.y >= 0 && g.x < out.extent && g.y < out.extent) out.doors.push({ n: String(p.housenumber), p: g }); }); }
  yield* each('place', (p, q) => { const t = name(p); if (t) out.places.push({ t, rank: { city: 0, town: 1, village: 2, suburb: 3, neighbourhood: 4 }[p.class] ?? 5, p: q.loadGeometry()[0][0] }); });
  return out;
}
