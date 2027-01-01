import { getJson } from './net.js';
import { clamp } from './util.js';
import { parsePoints, parseWays, project } from './geo.js';

/* Three public servers hold the same map; when one is busy the next is asked at once. */
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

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

/** A small store of street data by place, kept on the device. */
async function recall(k) { try { const r = await (await caches.open('streets')).match(`/streets/${k}`); return r ? await r.json() : null; } catch { return null; } }
async function remember(k, v) { try { const c = await caches.open('streets'); await c.put(`/streets/${k}`, new Response(JSON.stringify(v))); const l = await c.keys(); for (const q of l.slice(0, Math.max(0, l.length - 120))) c.delete(q); } catch { /* no room */ } }

/** Pulls live road, traffic and weather data around the car and writes it into `world`. */
export class Feeds {
  constructor(world) { this.world = world; this.ways = []; this.points = []; this.version = 0; this.t = {}; this.busy = {}; this.fail = {}; this.probe = []; this.st = { weather: {}, roads: {}, flow: {} }; }
  #due(k, every, now) { return !this.busy[k] && now - (this.t[k] ?? -1e12) > every * (this.fail[k] ? Math.min(2 ** this.fail[k], 16) : 1) * 1000; }
  async #run(k, now, job) { this.busy[k] = true; this.t[k] = now; try { await job(); this.fail[k] = 0; this.st[k] = { at: now }; } catch (e) { this.fail[k] = (this.fail[k] || 0) + 1; this.st[k] = { ...this.st[k], err: e.status ?? 0 }; console.warn(k, e.message); } finally { this.busy[k] = false; } }
  #moved(a) { const p = this.world.pos; return a ? Math.hypot(...project(p.lat, p.lon, a)) : 1e9; }
  weather(now) {
    const w = this.world, p = w.pos; if (!p) return;
    if (this.#moved(this.wAt) > 8000 ? this.#due('weather', 20, now) : this.#due('weather', 600, now)) this.#run('weather', now, async () => {
      const q = new URLSearchParams({ latitude: p.lat.toFixed(2), longitude: p.lon.toFixed(2), current: 'temperature_2m,precipitation,weather_code,cloud_cover,wind_speed_10m,visibility', wind_speed_unit: 'ms', timezone: 'auto' });
      const first = getJson(`https://api.open-meteo.com/v1/forecast?${q}`).then(parseWeather).catch(() => null), sky = await Promise.race([first, new Promise((ok) => setTimeout(ok, 3000))]); if (sky) this.sky = sky; else { this.sky = parseMet(await getJson(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${p.lat.toFixed(2)}&lon=${p.lon.toFixed(2)}`)); } w.weather = this.sky; this.wAt = { ...p }; });
  }
  /** A new key deserves an immediate try. */
  retry(k) { delete this.t[k]; delete this.fail[k]; this.st[k] = {}; if (k === 'flow') this.flow = null; }
  tick(now) {
    const w = this.world, p = w.pos; if (!p) { this.#own(now); return; } const moved = (a) => this.#moved(a); this.weather(now);
    const rad = clamp(w.speed * 45, 700, 1700); if (moved(this.rAt) > (this.rad || 0) * 0.5 && this.#due('roads', 8, now)) this.#run('roads', now, async () => {
      const at = `(around:${Math.round(rad)},${p.lat.toFixed(5)},${p.lon.toFixed(5)})`, q = `[out:json][timeout:15];(way${at}[highway~"^(motorway|trunk|primary|secondary|tertiary${rad < 1000 ? '|unclassified|residential|living_street' : ''})(_link)?$"];node${at}[highway~"^(traffic_signals|crossing|stop|give_way|speed_camera|motorway_junction)$"];node${at}[traffic_sign];);out tags geom qt;`;
      // Streets hardly change: what was fetched here in the last days is used at once, and is still there when the free service is busy.
      const take = (j) => { this.ways = parseWays(j); this.points = parsePoints(j); this.version++; this.rAt = { ...p }; this.rad = rad; }, k = `${p.lat.toFixed(2)}_${p.lon.toFixed(2)}_${rad < 1000 ? 's' : 'l'}`, old = await recall(k); if (old && now - old.t < 6e8 && (old.rad ?? 0) >= 1000) { take(old.j); this.rad = Math.max(200, old.rad - Math.hypot(...project(p.lat, p.lon, old.at))); return; }
      const wide = Math.max(rad, 1100); try { let j = null, bad; for (let i = 0; i < OVERPASS.length && !j; i++) try { const r = await getJson(OVERPASS[((this.fail.roads || 0) + i) % OVERPASS.length], { method: 'POST', body: new URLSearchParams({ data: q.replaceAll(`around:${Math.round(rad)},`, `around:${Math.round(wide)},`) }) }); if (r.elements?.length) j = r; else bad = Object.assign(new Error('empty answer'), { status: 204 }); } catch (e) { bad = e; } if (!j) throw bad; take(j); this.rad = wide; remember(k, { t: now, rad: wide, at: { lat: p.lat, lon: p.lon }, j }); } catch (e) { if (old && this.rAt !== old) { take(old.j); } throw e; } });
    if (w.key && (moved(this.fAt) > 500 ? this.#due('flow', 20, now) : this.#due('flow', 60, now))) this.#run('flow', now, async () => {
      const q = new URLSearchParams({ point: `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`, unit: 'KMPH', key: w.key }); this.flow = parseFlow(await getJson(`https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/12/json?${q}`)); this.flowT = now; this.fAt = { ...p }; });
    if (this.flow && now - this.flowT < 240000) w.traffic = this.flow; else this.#own(now);
  }
  /** No live measurement for this road: all we know is how fast we are moving ourselves. */
  #own(now) {
    const w = this.world, free = w.road?.free ?? 90; if (now - (this.pT || 0) > 1000) { this.pT = now; this.probe.push(w.speed * 3.6); if (this.probe.length > 90) this.probe.shift(); }
    const avg = this.probe.length > 30 ? this.probe.reduce((a, b) => a + b, 0) / this.probe.length : 0; w.traffic = { live: false, current: avg > 3 ? clamp(avg, 5, free) : null, free };
  }
}
