import { clamp, lerp, smooth } from './util.js';
import { curvatureOf, describe, matchWay, parseWays, project, routeAhead } from './geo.js';
import { israelTime } from './sun.js';
import { DS } from './road.js';

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const getJson = async (url, opt) => { const r = await fetch(url, { ...opt, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status }); return r.json(); };

/** How busy Israeli roads usually are at this hour (0..1). Only used when there is no live traffic source. */
export function typicalDemand({ hour, day }) {
  const bump = (c, w) => Math.exp(-(((hour - c) / w) ** 2)), base = 0.1 + 0.42 * smooth(5.5, 8, hour) * (1 - smooth(20, 24, hour));
  if (day === 6) return clamp(base * 0.5 + 0.45 * bump(18.5, 2.2)); // Saturday: quiet until the evening return
  if (day === 5) return clamp(base + 0.3 * bump(12.5, 2.2) - 0.35 * smooth(16, 19, hour), 0.06);
  return clamp(base + 0.5 * bump(8, 1.3) + 0.5 * bump(17, 1.9));
}
export function parseWeather(j) {
  const c = j.current, rate = (c.precipitation || 0) * (3600 / (c.interval || 900)), code = c.weather_code ?? 0, wet = code >= 51 && code <= 99 && !(code >= 71 && code <= 77);
  return { live: true, code, temp: c.temperature_2m, cloud: clamp((c.cloud_cover ?? 20) / 100), rain: wet ? Math.max(rate, code >= 80 || code >= 61 ? 0.8 : 0.3) : rate, vis: code === 45 || code === 48 ? Math.min(c.visibility ?? 300, 600) : Math.max(c.visibility ?? 20000, 150), wind: c.wind_speed_10m ?? 2, thunder: code >= 95 };
}
/** The same from the Norwegian Meteorological Institute, used when the first service does not answer. */
const MET = [[/thunder/, 95], [/fog/, 45], [/snow|sleet/, 71], [/showers/, 80], [/rain/, 61], [/^cloudy/, 3], [/partlycloudy/, 2], [/fair/, 1], [/./, 0]];
export function parseMet(j) {
  const d = j.properties.timeseries[0].data, i = d.instant.details, n = d.next_1_hours ?? { summary: { symbol_code: 'clearsky' }, details: {} }, code = MET.find(([r]) => r.test(n.summary.symbol_code))[1];
  return parseWeather({ current: { interval: 3600, temperature_2m: i.air_temperature, precipitation: n.details.precipitation_amount ?? 0, weather_code: code, cloud_cover: i.cloud_area_fraction, wind_speed_10m: i.wind_speed } });
}
export function parseFlow(j) { const f = j.flowSegmentData; return { live: true, current: f.currentSpeed, free: f.freeFlowSpeed, closed: !!f.roadClosure, confidence: f.confidence }; }

/** Pulls live road, traffic and weather data around the car and writes it into `world`. */
export class Feeds {
  constructor(world, road) { this.world = world; this.road = road; this.ways = []; this.t = {}; this.busy = {}; this.fail = {}; this.probe = []; this.st = { weather: {}, roads: {}, flow: {} }; }
  #due(k, every, now) { return !this.busy[k] && now - (this.t[k] ?? -1e12) > every * (this.fail[k] ? Math.min(2 ** this.fail[k], 16) : 1) * 1000; }
  async #run(k, now, job) { this.busy[k] = true; this.t[k] = now; try { await job(); this.fail[k] = 0; this.st[k] = { at: now }; } catch (e) { this.fail[k] = (this.fail[k] || 0) + 1; this.st[k] = { ...this.st[k], err: e.status ?? 0 }; console.warn(k, e.message); } finally { this.busy[k] = false; } }
  #moved(a) { const p = this.world.pos; return a ? Math.hypot(...project(p.lat, p.lon, a)) : 1e9; }
  weather(now) {
    const w = this.world, p = w.pos; if (!p) return;
    if (this.#moved(this.wAt) > 8000 ? this.#due('weather', 20, now) : this.#due('weather', 600, now)) this.#run('weather', now, async () => {
      const q = new URLSearchParams({ latitude: p.lat.toFixed(2), longitude: p.lon.toFixed(2), current: 'temperature_2m,precipitation,weather_code,cloud_cover,wind_speed_10m,visibility', wind_speed_unit: 'ms', timezone: 'auto' });
      try { this.sky = parseWeather(await getJson(`https://api.open-meteo.com/v1/forecast?${q}`)); } catch { this.sky = parseMet(await getJson(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${p.lat.toFixed(2)}&lon=${p.lon.toFixed(2)}`)); } w.weather = this.sky; this.wAt = { ...p }; });
  }
  /** A new key deserves an immediate try. */
  retry(k) { delete this.t[k]; delete this.fail[k]; this.st[k] = {}; if (k === 'flow') this.flow = null; }
  tick(now) {
    const w = this.world, p = w.pos; if (!p) { this.#estimate(now); return; } const moved = (a) => this.#moved(a); this.weather(now);
    const rad = clamp(w.speed * 45, 600, 1700); if (moved(this.rAt) > (this.rad || 0) * 0.5 && this.#due('roads', 8, now)) this.#run('roads', now, async () => {
      const q = `[out:json][timeout:15];way(around:${Math.round(rad)},${p.lat.toFixed(5)},${p.lon.toFixed(5)})[highway~"^(motorway|trunk|primary|secondary|tertiary${rad < 900 ? '|unclassified|residential|living_street' : ''})(_link)?$"];out tags geom qt;`;
      this.ways = parseWays(await getJson(OVERPASS[(this.fail.roads || 0) % OVERPASS.length], { method: 'POST', body: new URLSearchParams({ data: q }) })); this.rAt = { ...p }; this.rad = rad; });
    if (now - (this.mT || 0) > 1000) { this.mT = now; this.#match(); }
    if (w.key && (moved(this.fAt) > 500 ? this.#due('flow', 20, now) : this.#due('flow', 60, now))) this.#run('flow', now, async () => {
      const q = new URLSearchParams({ point: `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`, unit: 'KMPH', key: w.key }); this.flow = parseFlow(await getJson(`https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/12/json?${q}`)); this.flowT = now; this.fAt = { ...p }; });
    if (this.flow && now - this.flowT < 240000) w.traffic = this.flow; else this.#estimate(now);
  }
  #match() {
    const w = this.world, p = w.pos, m = this.ways.length && matchWay(this.ways, p, w.speed > 2 ? p.heading : this.lastHeading ?? null, this.id);
    if (!m) { if (w.speed > 5) { w.ahead = null; w.road = null; this.road.clearGeometry(); } return; }
    if (w.speed > 2) this.lastHeading = p.heading; this.id = m.way.id; w.road = describe(m);
    w.ahead = routeAhead(this.ways, m, p);
    const c = curvatureOf(w.ahead, DS); if (c.length) this.road.setGeometry(c);
  }
  #estimate(now) { // No live source: typical demand for the hour, corrected by how fast we are really moving.
    const w = this.world, free = w.road?.free ?? 90, d = typicalDemand(israelTime(now)); let cur = free * lerp(1, 0.42, smooth(0.45, 1, d));
    if (now - (this.pT || 0) > 1000) { this.pT = now; this.probe.push(w.speed * 3.6); if (this.probe.length > 90) this.probe.shift(); }
    if (this.probe.length > 30) { const avg = this.probe.reduce((a, b) => a + b, 0) / this.probe.length; if (avg > 3) cur = lerp(cur, clamp(avg, 5, free), 0.6); }
    w.traffic = { live: false, current: cur, free, demand: d };
  }
}
