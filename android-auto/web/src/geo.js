import { clamp } from './util.js';
import { mx, my } from './streets.js';

const R = Math.PI / 180, EARTH = 40075016.7;
/** Local metres east/north of an origin. */
export const project = (lat, lon, o) => [(lon - o.lon) * 111320 * Math.cos(o.lat * R), (lat - o.lat) * 110574];
export const angDiff = (a, b) => (((a - b) % 360) + 540) % 360 - 180;

/** One flat map in metres (x east, y north) for everything that is drawn in 3D: positions, routes and vector tiles. */
export class Frame {
  constructor({ lat, lon }) { this.lat = lat; this.lon = lon; this.x0 = mx(lon); this.y0 = my(lat); this.k = EARTH * Math.cos(lat * R); }
  at(lat, lon) { return [(mx(lon) - this.x0) * this.k, (this.y0 - my(lat)) * this.k]; }
  /** A converter for the coordinates inside one vector tile. */
  tile(t) { const ax = t.x / 2 ** t.z - this.x0, ay = this.y0 - t.y / 2 ** t.z, k = t.k * this.k; return (q) => [ax * this.k + q.x * k, ay * this.k - q.y * k]; }
}

const CLASS = { motorway: [3, 110, 1], trunk: [2, 90, 1], primary: [2, 80, 0], secondary: [1, 70, 0], tertiary: [1, 50, 0], unclassified: [1, 50, 0], minor: [1, 50, 0], residential: [1, 50, 0], living_street: [1, 30, 0], service: [1, 30, 0] };
export const oneWay = (t) => (t.oneway === '-1' ? -1 : /^(yes|1|true)$/.test(t.oneway || '') || t.highway?.startsWith('motorway') || t.junction === 'roundabout' ? 1 : 0);

/** OpenStreetMap ways and the points that stand beside them. */
export function parseWays(json) { return (json.elements || []).filter((e) => e.type === 'way' && e.geometry?.length > 1).map((e) => ({ id: e.id, tags: e.tags || {}, geom: e.geometry.map((g) => [g.lat, g.lon]) })); }
/** Mapped points beside the road. Road signs are known by their name or by their Israeli number. */
export function parsePoints(json) { return (json.elements || []).filter((e) => e.type === 'node' && e.tags).map((e) => ({ kind: kindOf(e.tags), sign: !e.tags.highway, tags: e.tags, lat: e.lat, lon: e.lon })).filter((e) => e.kind); }
function kindOf(t) { if (t.highway) return t.highway; const s = String(t.traffic_sign ?? '').toLowerCase(), v = parseInt(t.maxspeed ?? s.match(/426[^\d]+(\d{2,3})/)?.[1], 10); if (/stop|il:302/.test(s)) return 'stop'; if (/give_way|yield|il:301/.test(s)) return 'give_way'; if (/crossing|il:306/.test(s)) return 'crossing_sign'; if (/maxspeed|il:426/.test(s) && v >= 20 && v <= 120 && v % 10 === 0) return `limit${v}`; return null; }

/** What a road looks like, from its map tags. */
export function describe(t, one = !!oneWay(t), id) {
  const base = (t.highway || '').replace('_link', ''), c = CLASS[base] || [1, 50, 0], link = t.highway?.endsWith('_link'), limit = parseInt(t.maxspeed, 10) || null, total = parseInt(t.lanes, 10);
  const lanes = clamp(total ? Math.max(1, one ? total : Math.round(total / 2)) : link ? 1 : c[0], 1, 5), urban = ['residential', 'living_street', 'tertiary', 'unclassified', 'minor', 'service'].includes(base) || (base !== 'motorway' && !link && (limit || c[1]) <= 60);
  return { id, name: t['name:he'] || t.name || '', ref: (t.ref || '').split(';')[0], cls: base, limit, free: limit || c[1], lanes, one, link, urban, tunnel: !!t.tunnel && t.tunnel !== 'no', bridge: !!t.bridge && t.bridge !== 'no' };
}
