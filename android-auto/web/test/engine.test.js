import test from 'node:test';
import assert from 'node:assert/strict';
import { curvatureOf, describe, matchWay, parseWays, project, routeAhead } from '../src/geo.js';
import { parseFlow, parseWeather, typicalDemand, Feeds } from '../src/feeds.js';
import { israelTime, sunPosition } from '../src/sun.js';
import { density } from '../src/traffic.js';

const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m ?? ''} ${a} !~ ${b}`), deg = (r) => (r * 180) / Math.PI;
const way = (id, tags, pts) => ({ type: 'way', id, tags, geometry: pts.map(([lat, lon]) => ({ lat, lon })) });
const P = { lat: 32.07, lon: 34.79 };

test('Israel clock follows daylight saving', () => { assert.equal(israelTime(Date.UTC(2026, 0, 1, 10)).text, '12:00'); assert.equal(israelTime(Date.UTC(2026, 6, 1, 10)).text, '13:00'); assert.equal(israelTime(Date.UTC(2026, 6, 4, 10)).day, 6); });
test('sun over Tel Aviv: high at solstice noon, low in winter, below the horizon at night', () => {
  const noon = sunPosition(Date.UTC(2026, 5, 21, 9, 43), P.lat, P.lon); near(deg(noon.el), 81.4, 0.6); near(deg(sunPosition(Date.UTC(2026, 11, 21, 9, 39), P.lat, P.lon).el), 34.5, 0.6); assert.ok(sunPosition(Date.UTC(2026, 5, 21, 22), P.lat, P.lon).el < 0);
  near(deg(sunPosition(Date.UTC(2026, 2, 20, 4), P.lat, P.lon).az), 90, 4, 'sunrise is in the east');
});
test('slower traffic means more cars', () => { let last = 0; for (const v of [110, 90, 60, 30, 10, 0]) { const d = density(v, 110, 0.5); assert.ok(d >= last); last = d; } assert.ok(density(0, 110) > 80 && density(110, 110) < 15); assert.ok(Number.isFinite(density(0, 0))); });
test('typical demand: rush hour, night, Saturday', () => { assert.ok(typicalDemand({ hour: 8, day: 0 }) > 0.7); assert.ok(typicalDemand({ hour: 3, day: 0 }) < 0.2); assert.ok(typicalDemand({ hour: 8, day: 6 }) < typicalDemand({ hour: 8, day: 0 }) / 2); });
test('weather and flow answers', () => {
  const w = parseWeather({ current: { interval: 900, temperature_2m: 14.2, precipitation: 1, weather_code: 63, cloud_cover: 90, wind_speed_10m: 6, visibility: 9000 } }); assert.equal(w.rain, 4); near(w.cloud, 0.9, 1e-9); assert.equal(w.temp, 14.2);
  assert.ok(parseWeather({ current: { weather_code: 45, visibility: 20000 } }).vis <= 600); assert.equal(parseWeather({ current: { weather_code: 0 } }).rain, 0); assert.equal(parseWeather({ current: { weather_code: 95 } }).thunder, true);
  assert.deepEqual(parseFlow({ flowSegmentData: { currentSpeed: 31, freeFlowSpeed: 88, confidence: 1, roadClosure: false } }), { live: true, current: 31, free: 88, closed: false, confidence: 1 });
});
test('road matching respects direction, and the route continues onto the next way', () => {
  const ways = parseWays({ elements: [way(1, { highway: 'motorway', ref: '20;2', 'name:he': 'נתיבי איילון', maxspeed: '90', lanes: '4', oneway: 'yes' }, [[32.06, 34.79], [32.071, 34.79]]), way(2, { highway: 'motorway', oneway: 'yes' }, [[32.08, 34.7897], [32.06, 34.7897]]), way(3, { highway: 'motorway', oneway: 'yes' }, [[32.071, 34.79], [32.08, 34.79]]), { type: 'node' }] });
  assert.equal(ways.length, 3); assert.equal(matchWay(ways, P, 0).way.id, 1); assert.equal(matchWay(ways, P, 180).way.id, 2); assert.equal(matchWay(ways, { lat: 31, lon: 35 }, 0), null);
  const m = matchWay(ways, P, 2), d = describe(m); assert.deepEqual([d.ref, d.limit, d.lanes, d.divided, d.urban], ['20', 90, 4, true, false]); const r = routeAhead(ways, m, P); assert.ok(r.at(-1)[1] > 600, 'continues onto way 3');
});
test('curvature is positive to the right with the right radius', () => { const R = 200, arc = Array.from({ length: 60 }, (_, i) => [R - R * Math.cos(i * 0.02), R * Math.sin(i * 0.02)]); const c = curvatureOf(arc, 5); near(c[15], 1 / R, 4e-4); near(project(32.071, 34.79, P)[1], 110.6, 0.1); });
test('live feeds reach the world, and failures fall back to an estimate', async () => {
  const calls = [], world = { speed: 20, pos: { ...P, heading: 0 }, key: 'K', traffic: {}, weather: {} }, road = { setGeometry(c) { this.c = c; }, clearGeometry() {} }; let down = false; const real = globalThis.fetch;
  globalThis.fetch = async (u) => { calls.push(String(u)); if (down) throw new Error('offline'); const body = /open-meteo/.test(u) ? { current: { weather_code: 3, temperature_2m: 21 } } : /tomtom/.test(u) ? { flowSegmentData: { currentSpeed: 22, freeFlowSpeed: 90 } } : { elements: [way(1, { highway: 'trunk', oneway: 'yes' }, [[32.06, 34.79], [32.08, 34.79]])] }; return { ok: true, json: async () => body }; };
  try {
    const f = new Feeds(world, road), t = Date.now(), wait = () => new Promise((r) => setTimeout(r, 20)); f.tick(t); await wait(); f.tick(t + 1500); await wait(); assert.equal(world.weather.temp, 21); assert.equal(world.traffic.live, true); assert.equal(world.traffic.current, 22); assert.equal(world.road.cls, 'trunk'); assert.ok(road.c.length > 50);
    assert.equal(calls.length, 3, 'one request per source'); down = true; f.tick(t + 400000); await wait(); f.tick(t + 401000); assert.equal(world.traffic.live, false); assert.ok(world.traffic.current > 0);
  } finally { globalThis.fetch = real; }
});
test('parked mode takes only the weather from the live feeds', async () => {
  const calls = [], w = { speed: 0, pos: { ...P }, key: 'K', weather: {} }, real = globalThis.fetch;
  globalThis.fetch = async (u) => { calls.push(String(u)); return { ok: true, json: async () => ({ current: { weather_code: 61, temperature_2m: 12 } }) }; };
  try { const f = new Feeds(w, {}); f.weather(Date.now()); await new Promise((r) => setTimeout(r, 20)); f.weather(Date.now()); assert.equal(calls.length, 1); assert.equal(w.weather.temp, 12); w.pos = null; f.weather(Date.now() + 1e7); assert.equal(calls.length, 1); } finally { globalThis.fetch = real; }
});
