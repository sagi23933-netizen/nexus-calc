import test from 'node:test';
import assert from 'node:assert/strict';
import { describe, Frame, parsePoints, parseWays, project } from '../src/geo.js';
import { parseFlow, parseMet, parseWeather, Feeds } from '../src/feeds.js';
import { Graph } from '../src/graph.js';
import { Line } from '../src/line.js';
import { decode, mx, my, unmx, unmy } from '../src/streets.js';
import { Track } from '../src/track.js';
import { encode } from './tile.js';
import { reason, status } from '../src/status.js';
import { LEVELS, Quality } from '../src/quality.js';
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
test('slower traffic means more cars', () => { let last = 0; for (const v of [110, 90, 60, 30, 10, 0]) { const d = density(v, 110); assert.ok(d >= last); last = d; } assert.ok(density(0, 110) > 80 && density(110, 110) < 15); assert.ok(Number.isFinite(density(0, 0))); });
test('weather and flow answers', () => {
  const w = parseWeather({ current: { interval: 900, temperature_2m: 14.2, precipitation: 1, weather_code: 63, cloud_cover: 90, wind_speed_10m: 6, visibility: 9000 } }); assert.equal(w.rain, 4); near(w.cloud, 0.9, 1e-9); assert.equal(w.temp, 14.2);
  assert.ok(parseWeather({ current: { weather_code: 45, visibility: 20000 } }).vis <= 600); assert.equal(parseWeather({ current: { weather_code: 0 } }).rain, 0); assert.equal(parseWeather({ current: { weather_code: 95 } }).thunder, true);
  assert.deepEqual(parseFlow({ flowSegmentData: { currentSpeed: 31, freeFlowSpeed: 88, confidence: 1, roadClosure: false } }), { live: true, current: 31, free: 88, closed: false, confidence: 1 });
});
/** The streets around P in metres, the way the app holds them. */
const net = (list) => { const g = new Graph(), f = new Frame(P); for (const w of parseWays({ elements: list })) g.add(w.id, w.tags, w.geom.map((q) => f.at(...q))); return [g, f]; };
test('road matching respects direction, and the road continues onto the next way', () => {
  const [g] = net([way(1, { highway: 'motorway', ref: '20;2', 'name:he': 'נתיבי איילון', maxspeed: '90', lanes: '4', oneway: 'yes' }, [[32.06, 34.79], [32.071, 34.79]]), way(2, { highway: 'motorway', lanes: '3', oneway: 'yes' }, [[32.08, 34.7898], [32.06, 34.7898]]), way(3, { highway: 'motorway', oneway: 'yes' }, [[32.071, 34.79], [32.08, 34.79]])]);
  assert.equal(g.match(0, 0, 0).way.id, 1); assert.equal(g.match(0, 0, 180).way.id, 2); assert.equal(g.match(5000, 0, 0), null); const m = g.match(0, 0, 2), d = describe(m.way.tags); assert.deepEqual([d.ref, d.limit, d.lanes, d.one, d.urban, d.name], ['20', 90, 4, true, false, 'נתיבי איילון']);
  const p = g.path(m); assert.ok(p.at(-1)[1] > 1000, 'continues onto way 3'); assert.ok(p[0][1] < -150, 'starts behind the car');
  const line = new Line(p), at = line.locate(0, 0).d; line.survey(g, at); const c = line.cell(Math.floor(at / 25)); assert.deepEqual([c.lanes, c.left], [4, 3], 'both carriageways of the divided road'); assert.ok(c.median > 0.5);
});
test('a one-way street drawn backwards is turned round, and a two-way street works both ways', () => {
  const [g] = net([way(1, { highway: 'residential', oneway: '-1' }, [[32.071, 34.79], [32.069, 34.79]]), way(2, { highway: 'residential' }, [[32.07, 34.792], [32.07, 34.795]])]); assert.equal(g.match(0, 0, 0).way.id, 1); assert.equal(g.match(0, 0, 180), null); assert.equal(g.match(300, 0, 90).fwd, true); assert.equal(g.match(300, 0, 270).fwd, false);
});
test('a centre line keeps its length and bends to the right with the right radius', () => {
  const R = 200, arc = Array.from({ length: 60 }, (_, i) => [R - R * Math.cos(i * 0.02), R * Math.sin(i * 0.02)]), l = new Line(arc); near(l.len, R * 59 * 0.02, 6); const a = l.at(100), b = l.at(150); near((b.h - a.h) / 50, 1 / R, 4e-4); near(Math.hypot(a.x - R, a.y), R, 1);
  const q = l.locate(a.x + Math.cos(a.h) * 7, a.y - Math.sin(a.h) * 7); near(q.d, 100, 1.5); near(q.off, 7, 0.3, 'right is positive');
});
test('the car glides between fixes instead of jumping, and stands still when it stands still', () => {
  const t = new Track(), w = { pos: { ...P, heading: 0 }, show: 20, yaw: 0 }; t.update(w, 0.05); let last = 0, jump = 0; for (let i = 1; i <= 200; i++) { if (i % 20 === 0) w.pos = { lat: P.lat + (i * 0.05 * 20) / 110574, lon: P.lon, heading: 0 }; const y = project(t.update(w, 0.05).lat, P.lon, P)[1]; jump = Math.max(jump, Math.abs(y - last)); last = y; } near(last, 200, 12); assert.ok(jump < 2.5, `steps of ${jump} m`);
  w.show = 0; const a = { ...t.here }; w.pos = { lat: a.lat + 3 / 110574, lon: a.lon, heading: 0 }; for (let i = 0; i < 40; i++) t.update(w, 0.05); near(project(t.here.lat, t.here.lon, a)[1], 0, 1);
});
test('vector tiles: streets, houses and Hebrew names come out where they were put', () => {
  const z = 14, x = Math.floor(mx(P.lon) * 2 ** z), y = Math.floor(my(P.lat) * 2 ** z), at = [32.0702, 34.7903]; near(unmy(my(P.lat)), P.lat, 1e-9); near(unmx(mx(P.lon)), P.lon, 1e-9);
  const t = decode(encode(z, x, y, { transportation: [{ type: 2, tags: { class: 'primary', oneway: 1 }, lines: [[[32.0695, 34.79], at]] }], building: [{ type: 3, tags: { render_height: 21 }, lines: [[[32.07, 34.79], [32.07, 34.7902], [32.0702, 34.7902], [32.0702, 34.79], [32.07, 34.79]]] }], transportation_name: [{ type: 2, tags: { class: 'primary', name: 'Herzl', 'name:he': 'הרצל' }, lines: [[[32.0695, 34.79], at]] }] }), z, x, y);
  assert.equal(t.roads.length, 1); assert.equal(t.roads[0].rank, 2); assert.equal(t.roads[0].one, 1); assert.equal(t.buildings[0].h, 21); assert.equal(t.names[0].t, 'הרצל'); const f = new Frame(P), [px, py] = f.tile(t)(t.roads[0].g.at(-1)), [qx, qy] = f.at(...at); near(px, qx, 0.5); near(py, qy, 0.5); near(Math.hypot(...project(...at, P)), Math.hypot(qx, qy), 0.5);
});
test('signals, crossings and cameras are read from the map', () => { const p = parsePoints({ elements: [{ type: 'node', lat: 1, lon: 2, tags: { highway: 'traffic_signals' } }, { type: 'node', lat: 1, lon: 2, tags: { highway: 'speed_camera', maxspeed: '90' } }, { type: 'node', lat: 1, lon: 2 }] }); assert.deepEqual(p.map((q) => q.kind), ['traffic_signals', 'speed_camera']); });
test('live feeds reach the world; when they fail, nothing is made up', async () => {
  const calls = [], world = { speed: 20, pos: { ...P, heading: 0 }, key: 'K', traffic: {}, weather: {} }; let down = false; const real = globalThis.fetch;
  globalThis.fetch = async (u) => { calls.push(String(u)); if (down) throw new Error('offline'); const body = /open-meteo/.test(u) ? { current: { weather_code: 3, temperature_2m: 21 } } : /tomtom/.test(u) ? { flowSegmentData: { currentSpeed: 22, freeFlowSpeed: 90 } } : { elements: [way(7, { highway: 'trunk', name: 'x' }, [[32.06, 34.79], [32.08, 34.79]]), { type: 'node', lat: 32.07, lon: 34.79, tags: { highway: 'crossing' } }] }; return { ok: true, json: async () => body }; };
  const wait = () => new Promise((r) => setTimeout(r, 20));
  try {
    const f = new Feeds(world), t = Date.now(); f.tick(t); await wait(); f.tick(t + 1500); await wait(); assert.equal(world.weather.temp, 21); assert.equal(world.traffic.live, true); assert.equal(world.traffic.current, 22); assert.deepEqual([f.ways[0].tags.highway, f.points[0].kind, f.version], ['trunk', 'crossing', 1]);
    assert.equal(calls.length, 3, 'one request per source'); down = true; f.tick(t + 400000); await wait(); f.tick(t + 401000); assert.equal(world.traffic.live, false); assert.equal(world.traffic.current, null, 'no measurement, no number');
    for (let i = 0; i < 40; i++) f.tick(t + 402000 + i * 1100); near(world.traffic.current, 72, 1, 'our own speed');
  } finally { globalThis.fetch = real; }
});
test('the weather alone can be asked for', async () => {
  const calls = [], w = { speed: 0, pos: { ...P }, key: 'K', weather: {} }, real = globalThis.fetch;
  globalThis.fetch = async (u) => { calls.push(String(u)); return { ok: true, json: async () => ({ current: { weather_code: 61, temperature_2m: 12 } }) }; };
  try { const f = new Feeds(w); f.weather(Date.now()); await new Promise((r) => setTimeout(r, 20)); f.weather(Date.now()); assert.equal(calls.length, 1); assert.equal(w.weather.temp, 12); w.pos = null; f.weather(Date.now() + 1e7); assert.equal(calls.length, 1); } finally { globalThis.fetch = real; }
});
test('the second weather service steps in when the first refuses', async () => {
  const calls = [], w = { speed: 0, pos: { ...P }, weather: {} }, real = globalThis.fetch, met = { properties: { timeseries: [{ data: { instant: { details: { air_temperature: 14.1, cloud_area_fraction: 88, wind_speed: 3 } }, next_1_hours: { summary: { symbol_code: 'lightrainshowers_day' }, details: { precipitation_amount: 1.4 } } } }] } };
  globalThis.fetch = async (u) => { calls.push(String(u)); return /open-meteo/.test(u) ? { ok: false, status: 429 } : { ok: true, json: async () => met }; };
  try { const f = new Feeds(w); f.weather(Date.now()); await new Promise((r) => setTimeout(r, 20)); assert.equal(calls.length, 2); assert.equal(w.weather.live, true); assert.equal(w.weather.temp, 14.1); assert.equal(w.weather.rain, 1.4); assert.equal(w.weather.code, 80); near(w.weather.cloud, 0.88, 1e-9); } finally { globalThis.fetch = real; }
  assert.equal(parseMet({ properties: { timeseries: [{ data: { instant: { details: { air_temperature: 9 } } } }] } }).code, 0);
});
test('the menu says why live traffic is missing, and a new key is tried at once', async () => {
  const w = { speed: 0, pos: { ...P }, key: 'K', traffic: {}, weather: {} }, real = globalThis.fetch; let code = 403, asked = 0;
  globalThis.fetch = async (u) => { if (/tomtom/.test(u)) { asked++; return code ? { ok: false, status: code } : { ok: true, json: async () => ({ flowSegmentData: { currentSpeed: 40, freeFlowSpeed: 80 } }) }; } throw new Error('offline'); };
  const wait = () => new Promise((r) => setTimeout(r, 20)), f = new Feeds(w), line = (i) => status(w, f, Date.now(), 'בהיר')[i];
  try { const t = Date.now(); f.tick(t); await wait(); assert.deepEqual(line(2).slice(1), ['bad', reason(403)]); assert.equal(line(1)[1], 'bad'); f.tick(t + 100); await wait(); assert.equal(asked, 1); code = 0; f.retry('flow'); f.tick(t + 200); await wait(); f.tick(t + 300); assert.equal(asked, 2); assert.equal(line(2)[1], 'ok'); assert.match(line(2)[2], /40/);
    w.key = ''; assert.equal(line(2)[1], 'bad'); w.pos = null; assert.equal(line(0)[1], 'wait'); w.perm = false; assert.equal(line(0)[1], 'bad'); } finally { globalThis.fetch = real; }
});
test('quality: drops detail only when that helps, comes back, and is not fooled by a hiccup', () => {
  // A machine that needs cost[level] milliseconds for a frame and shows at most `cap` a second.
  const run = (q, cost, sec, cap = 60, hiccup = 0) => { let ms = 0; for (let t = 0, i = 0; t < sec; i++) { const dt = Math.max(1 / cap, (Array.isArray(cost) ? cost[q.level] : cost) / 1000, hiccup && i % hiccup === 0 ? 0.25 : 0); t += dt; ms += dt * 1000; if (!q.skip(ms)) { q.measure((ms - (q.at ?? ms)) / 1000 || dt); q.at = ms; } } return q; }, make = (l = 2, fixed = null) => new Quality(l, fixed, () => {});
  assert.equal(run(make(), 5, 60).level, 0, 'a fast phone gets the best picture'); assert.equal(run(make(), 5, 60, 60, 90).level, 0, 'a hiccup now and then changes nothing');
  const slow = run(make(), [60, 50, 40, 30, 20, 13], 40); assert.ok(slow.level >= 4); const capped = run(make(), 5, 90, 30); assert.ok(capped.level <= 2, 'a screen that shows 30 a second costs no sharpness'); assert.equal(capped.half, false); assert.ok(capped.wall > 28);
  const busy = run(make(), 45, 60); assert.ok(busy.level <= 2, 'when the picture is not what takes the time it stays sharp'); const back = run(make(), [200, 200, 200, 200, 100, 80], 12); assert.ok(back.level >= 4); run(back, 5, 90); assert.equal(back.level, 0, 'a slow start is forgotten');
  const even = run(make(), [50, 40, 32, 26, 22, 21], 30); assert.ok(even.level >= 4); const edge = make(4); let swaps = 0; edge.apply = () => swaps++; run(edge, [30, 25, 22, 21, 15, 12], 300); assert.ok(swaps < 16, `no endless to and fro: ${swaps}`);
  assert.equal(run(make(2, 1), 90, 20).level, 1); const hot = run(make(), 5, 30); hot.heat(3); run(hot, 5, 60); assert.equal(hot.level, 3); hot.heat(0); run(hot, 5, 90); assert.equal(hot.level, 0);
  assert.ok(LEVELS.slice(0, 4).every((l) => l.h >= 1080)); assert.ok(LEVELS.slice(0, 5).every((l) => l.hero === 0), 'the car itself keeps every detail');
});
test('without fixes, as in a tunnel, the car stays on its road', () => {
  const P = { lat: 32.1, lon: 34.8 }, t = new Track(), w = { pos: { ...P, heading: 0 }, show: 20, yaw: 0 }; t.update(w, 0.05); const R = 300, at = () => { const [x, y] = project(t.here.lat, t.here.lon, P); return { x, y, a: Math.atan2(y, R - x) }; }; // a bend to the right, 300 m wide
  const road = () => { const { x, y, a } = at(); return { heading: (a * 180) / Math.PI, off: R - Math.hypot(R - x, y) }; }; let worst = 0; for (let i = 0; i < 400; i++) { t.update(w, 0.05, road); const { x, y } = at(); worst = Math.max(worst, Math.abs(Math.hypot(R - x, y) - R)); } assert.ok(worst < 9, `strayed ${worst.toFixed(1)} m`); assert.ok(at().a > 1, 'and it did go round the bend');
});
