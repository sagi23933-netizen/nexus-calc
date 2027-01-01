import { getJson } from './net.js';

const B = 'https://api.tomtom.com', HE = { language: 'he-IL' };
const url = (path, o) => `${B}${path}?${new URLSearchParams(Object.entries(o).flatMap(([k, v]) => (v == null || v === '' ? [] : Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v]])))}`;
/** `extra` parameters are nice to have: when the service rejects one, ask again without them. */
async function ask(path, must, extra = {}) {
  try { return await getJson(url(path, { ...must, ...extra })); } catch (e) { if (e.status !== 400) throw e; return getJson(url(path, must)); }
}
const at = (p) => ({ lat: p.lat.toFixed(5), lon: p.lon.toFixed(5) });

export function toPlace(r) {
  const a = r.address ?? {}, e = r.entryPoints?.find((q) => q.type === 'main')?.position, city = a.municipality ?? '', street = [a.streetName, a.streetNumber].filter(Boolean).join(' ');
  return { id: r.id, name: r.poi?.name ?? (street || a.freeformAddress || city), addr: r.poi ? a.freeformAddress ?? '' : street ? city : a.countrySubdivision ?? '', lat: r.position.lat, lon: r.position.lon, drive: e ? { lat: e.lat, lon: e.lon } : null, dist: r.dist ?? null, ev: r.dataSources?.chargingAvailability?.id ?? null, kw: Math.max(0, ...(r.chargingPark?.connectors ?? []).map((c) => c.ratedPowerKW ?? 0)) || null };
}
export const KINDS = { charge: ['7309', 15000], park: ['7369,7313', 1500], fuel: ['7311', 10000], food: ['7315,9376', 3000] };

export async function search(text, pos, key) { const j = await ask(`/search/2/search/${encodeURIComponent(text)}.json`, { key, typeahead: 'true', limit: 8, ...(pos ? at(pos) : {}) }, { ...HE, countrySet: 'IL,PS' }); return j.results.map(toPlace); }
export async function nearby(kind, pos, key) { const [categorySet, radius] = KINDS[kind], j = await ask('/search/2/nearbySearch/.json', { key, ...at(pos), radius, limit: 12, categorySet }, HE); return j.results.map(toPlace); }
export async function nameOf(p, key) { const j = await ask(`/search/2/reverseGeocode/${p.lat.toFixed(6)},${p.lon.toFixed(6)}.json`, { key }, HE), a = j.addresses?.[0]?.address ?? {}; return { name: [a.streetName, a.streetNumber].filter(Boolean).join(' ') || a.freeformAddress || 'נקודה במפה', addr: a.municipality ?? '' }; }
/** Free and total plugs of a charging station. */
export async function plugs(id, key) { const j = await ask('/search/2/chargingAvailability.json', { key, chargingAvailability: id }); let free = 0, all = 0; for (const c of j.connectors ?? []) { all += c.total ?? 0; free += c.availability?.current?.available ?? 0; } return { free, all }; }

export async function routes(from, stops, key, { heading, tolls = true, motorways = true, alternatives = 2 } = {}) {
  const P = [from, ...stops.map((s) => s.drive ?? s)].map((p) => `${p.lat.toFixed(6)},${p.lon.toFixed(6)}`).join(':'), avoid = [...(tolls ? [] : ['tollRoads']), ...(motorways ? [] : ['motorways'])];
  return ask(`/routing/1/calculateRoute/${P}/json`, { key, traffic: 'true', travelMode: 'car', routeType: 'fastest', instructionsType: 'coded', maxAlternatives: stops.length > 1 ? 0 : alternatives, avoid, vehicleHeading: heading == null ? null : ((Math.round(heading) % 360) + 360) % 360, sectionType: ['traffic', 'speedLimit', 'lanes'] }, { ...HE, sectionType: ['traffic', 'speedLimit', 'lanes', 'toll'] });
}
/** Accidents, works and closures inside a box around a point. */
export async function incidents(p, km, key) {
  const dy = km / 110.574, dx = dy / Math.cos((p.lat * Math.PI) / 180), j = await ask('/traffic/services/5/incidentDetails', { key, bbox: [p.lon - dx, p.lat - dy, p.lon + dx, p.lat + dy].map((v) => v.toFixed(4)).join(','), fields: '{incidents{type,geometry{type,coordinates},properties{iconCategory,magnitudeOfDelay,delay,length,from,to,roadNumbers}}}', timeValidityFilter: 'present' });
  return (j.incidents ?? []).map((i) => { const c = i.geometry.type === 'Point' ? [i.geometry.coordinates] : i.geometry.coordinates, m = c[Math.floor(c.length / 2)]; return { kind: i.properties.iconCategory, level: i.properties.magnitudeOfDelay, delay: i.properties.delay ?? 0, lat: m[1], lon: m[0], line: c }; });
}
export const flowTile = (z, x, y, key) => url(`/traffic/map/4/tile/flow/relative0-dark/${z}/${x}/${y}.png`, { key });
