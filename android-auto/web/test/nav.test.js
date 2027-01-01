import test from 'node:test';
import assert from 'node:assert/strict';
import { km, mins, move, Nav, phrase, Route } from '../src/nav.js';
import { Finder } from '../src/finder.js';
import { incidents, nearby, plugs, routes, search } from '../src/tomtom.js';

const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m ?? ''} ${a} !~ ${b}`), O = { lat: 32.07, lon: 34.79 }, KX = 111320 * Math.cos((O.lat * Math.PI) / 180);
const P = (x, y) => ({ latitude: O.lat + y / 110574, longitude: O.lon + x / KX }), pos = (x, y, heading = 0) => ({ lat: O.lat + y / 110574, lon: O.lon + x / KX, heading });
/** North for 1 km, right for 500 m, left for 300 m; a jam on the second leg. */
const answer = (extra = {}) => ({ summary: { lengthInMeters: 1800, travelTimeInSeconds: 240, trafficDelayInSeconds: 90 }, legs: [{ points: [P(0, 0), P(0, 500), P(0, 1000), P(250, 1000), P(500, 1000), P(500, 1300)] }],
  sections: [{ sectionType: 'TRAFFIC', startPointIndex: 3, endPointIndex: 4, simpleCategory: 'JAM', magnitudeOfDelay: 2, delayInSeconds: 90, effectiveSpeedInKmh: 12 }, { sectionType: 'SPEED_LIMIT', startPointIndex: 0, endPointIndex: 2, maxSpeedLimitInKmh: 70 }, { sectionType: 'LANES', startPointIndex: 1, endPointIndex: 2, lanes: [{ directions: ['STRAIGHT'] }, { directions: ['RIGHT'], follow: 'RIGHT' }] }],
  guidance: { instructions: [{ routeOffsetInMeters: 0, travelTimeInSeconds: 0, maneuver: 'DEPART', street: 'נמיר', roadNumbers: ['2'] }, { routeOffsetInMeters: 1000, travelTimeInSeconds: 80, maneuver: 'TURN_RIGHT', street: 'ז׳בוטינסקי' }, { routeOffsetInMeters: 1500, travelTimeInSeconds: 200, maneuver: 'TURN_LEFT', street: 'אלנבי' }, { routeOffsetInMeters: 1800, travelTimeInSeconds: 240, maneuver: 'ARRIVE' }] }, ...extra });
const start = async (api) => { const said = [], notes = [], world = { pos: pos(0, 0), here: null, speed: 15, key: 'K' }, n = new Nav(world, { say: (t) => said.push(t), note: (t) => notes.push(t), api }); assert.ok(await n.plan([{ name: 'הבית', lat: 1, lon: 1 }])); n.start(); return { n, world, said, notes }; };

test('Hebrew words for distances, times and turns', () => {
  assert.deepEqual([km(47), km(1234), km(23456)], ['50 מ׳', '1.2 ק״מ', '23 ק״מ']); assert.deepEqual([mins(20), mins(600), mins(3900)], ['1 דק׳', '10 דק׳', '1:05 שעות']);
  assert.equal(phrase({ code: 'TURN_RIGHT', street: 'הרצל' }, 300), 'בעוד 300 מטר פנו ימינה אל הרצל'); assert.equal(phrase({ code: 'TURN_LEFT' }, 0, { code: 'TURN_RIGHT' }), 'פנו שמאלה, ואז פנו ימינה'); assert.equal(move({ code: 'ROUNDABOUT_LEFT', rb: 3 }).text, 'בכיכר צאו ביציאה השלישית'); assert.equal(move({ code: 'SOMETHING_NEW' }).text, 'המשיכו'); assert.equal(phrase({ code: 'ARRIVE_LEFT' }, 1000), 'בעוד קילומטר תגיעו ליעד');
});
test('a route knows where things are along it', () => {
  const r = new Route(answer()); near(r.len, 1800, 3); near(r.steps[1].at, 1000, 3); assert.equal(r.via, 'כביש 2'); const q = r.locate(pos(260, 1008)); near(q.s, 1260, 3); near(q.d, 8, 1); near(r.timeAt(500), 40, 1); near(r.point(1250).heading, 90, 0.5); near(r.ahead(900, 300, pos(0, 900)).at(-1)[0], 200, 3); assert.equal(r.in(r.limits, 400).v, 70); assert.equal(r.in(r.limits, 1400), undefined);
});
test('guidance along the whole drive: turns in order, each announced in stages, and arrival', async () => {
  const { n, world, said } = await start({ routes: async () => ({ routes: [answer()] }) }), r = n.route, seen = []; let arrived = null, t = Date.now(); n.arrived = (d) => (arrived = d);
  for (let s = 0; s < 1800 && n.on; s += 7.5) { const p = r.point(s); world.here = { lat: p.lat, lon: p.lon, heading: p.heading }; t += 500; n.tick(t, 0.5); const v = n.view; if (v && seen.at(-1) !== v.next.code) seen.push(v.next.code); if (v && Math.abs(s - 600) < 4) { near(v.dist, 400, 9); assert.equal(v.then, null); assert.equal(v.limit, 70); assert.deepEqual(v.lanes.map((l) => l.go), [null, 'RIGHT']); near(v.jam.dist, 650, 9); near(v.jam.long, 250, 3); near(v.left, 1200, 9); } }
  assert.deepEqual(seen, ['TURN_RIGHT', 'TURN_LEFT', 'ARRIVE']); assert.equal(arrived?.name, 'הבית'); assert.equal(n.on, false); assert.equal(said[0], 'יוצאים אל הבית'); assert.equal(said.at(-1), 'הגעתם ליעד'); assert.equal(said.filter((x) => /ימינה/.test(x)).length, 3, said.join(' | ')); assert.ok(said.includes('פנו ימינה'));
});
test('leaving the route asks for a new one from here; a wandering fix does not', async () => {
  let asked = 0; const { n, world, said } = await start({ routes: async () => { asked++; return { routes: [answer()] }; } }); let t = Date.now(); const go = async (x, y, sec) => { for (let i = 0; i < sec * 2; i++) { world.here = pos(x, y); t += 500; n.tick(t, 0.5); await null; } await new Promise((r) => setTimeout(r, 5)); };
  await go(12, 300, 10); assert.equal(asked, 1); await go(120, 400, 5); assert.equal(asked, 2); assert.ok(said.includes('מחשב מסלול חדש')); assert.equal(n.on, true);
});
test('a faster way is taken only when it saves real time', async () => {
  const quick = () => answer({ summary: { lengthInMeters: 900, travelTimeInSeconds: 60, trafficDelayInSeconds: 0 }, legs: [{ points: [P(0, 0), P(450, 300), P(500, 1300)] }], sections: [] }), slow = () => ({ ...quick(), summary: { lengthInMeters: 900, travelTimeInSeconds: 200 } });
  for (const [other, taken] of [[slow, false], [quick, true]]) { let k = 0; const { n, world, notes } = await start({ routes: async () => ({ routes: [k++ ? other() : answer()] }) }), was = n.route; world.here = pos(0, 30); n.tick(Date.now() + 200000, 0.5); await new Promise((r) => setTimeout(r, 10)); assert.equal(n.route !== was, taken); assert.equal(notes.some((x) => /מהירה/.test(x)), taken); }
});
test('a drive survives a restart and follows a choice made on another screen; an old one is forgotten', async () => {
  const mem = {}, store = { get: (k) => mem[k] ?? null, set: (k, v) => (mem[k] = v) }, api = { routes: async () => ({ routes: [answer()] }) }, w = { pos: pos(0, 0), speed: 0, key: 'K' }, a = new Nav(w, { store, api }), b = new Nav(w, { store, api }); await a.plan([{ name: 'א', lat: 1, lon: 1 }]); a.start(); await b.resume(); assert.equal(b.on, true); assert.equal(b.dest.name, 'א'); a.stop(); await b.follow(); assert.equal(b.on, false);
  mem.drive = { stops: [{ name: 'ב', lat: 1, lon: 1 }], t: Date.now() - 7 * 3600e3 }; await b.resume(); assert.equal(b.on, false);
});
test('a failed request leaves a reason and no route', async () => { const n = new Nav({ pos: pos(0, 0), speed: 0, key: 'K' }, { api: { routes: async () => { throw Object.assign(new Error(), { status: 403 }); } } }); assert.equal(await n.plan([{ name: 'א', lat: 1, lon: 1 }]), false); assert.equal(n.err, 403); assert.equal(n.busy, false); });

/** TomTom as the app calls it. */
const serve = async (reply, job) => { const real = globalThis.fetch, calls = []; globalThis.fetch = async (u) => { const q = new URL(u); calls.push(q); const r = reply(q); return typeof r === 'number' ? { ok: false, status: r } : { ok: true, status: 200, json: async () => r }; }; try { return [await job(), calls]; } finally { globalThis.fetch = real; } };
test('search asks near the car in Hebrew, and again without the language when that is refused', async () => {
  const hit = { results: [{ id: 'a', dist: 120, poi: { name: 'קניון' }, address: { freeformAddress: 'דרך אבא הלל 301, רמת גן' }, position: { lat: 32.1, lon: 34.8 }, entryPoints: [{ type: 'main', position: { lat: 32.11, lon: 34.81 } }] }, { id: 'b', address: { streetName: 'הרצל', streetNumber: '12', municipality: 'תל אביב-יפו' }, position: { lat: 32.2, lon: 34.9 } }] };
  const [l, calls] = await serve((q) => (q.searchParams.has('language') ? 400 : hit), () => search('הרצל 12/3', O, 'K')); assert.equal(calls.length, 2); assert.equal(calls[0].host, 'api.tomtom.com'); assert.equal(decodeURIComponent(calls[0].pathname), '/search/2/search/הרצל 12/3.json'); assert.equal(calls[0].searchParams.get('lat'), '32.07000'); assert.deepEqual(l.map((p) => [p.name, p.addr]), [['קניון', 'דרך אבא הלל 301, רמת גן'], ['הרצל 12', 'תל אביב-יפו']]); assert.equal(l[0].drive.lat, 32.11);
  await assert.rejects(serve(() => 403, () => search('א', O, 'K')), { status: 403 });
});
test('routes, charging and incidents are asked for and read correctly', async () => {
  const [, c] = await serve(() => ({ routes: [] }), () => routes(O, [{ lat: 32.1, lon: 34.8 }, { lat: 1, lon: 1, drive: { lat: 32.2, lon: 34.9 } }], 'K', { heading: -10, tolls: false })); assert.equal(decodeURIComponent(c[0].pathname), '/routing/1/calculateRoute/32.070000,34.790000:32.100000,34.800000:32.200000,34.900000/json'); const q = c[0].searchParams; assert.equal(q.get('vehicleHeading'), '350'); assert.equal(q.get('avoid'), 'tollRoads'); assert.equal(q.get('traffic'), 'true'); assert.ok(q.getAll('sectionType').includes('lanes'));
  const [n] = await serve(() => ({ results: [{ id: 'x', poi: { name: 'תחנה' }, address: {}, position: O, chargingPark: { connectors: [{ ratedPowerKW: 50 }, { ratedPowerKW: 150 }] }, dataSources: { chargingAvailability: { id: 'E' } } }] }), () => nearby('charge', O, 'K')); assert.deepEqual([n[0].kw, n[0].ev], [150, 'E']);
  const [s] = await serve(() => ({ connectors: [{ total: 4, availability: { current: { available: 1 } } }, { total: 2, availability: { current: { available: 2 } } }] }), () => plugs('E', 'K')); assert.deepEqual(s, { free: 3, all: 6 });
  const [i] = await serve(() => ({ incidents: [{ geometry: { type: 'LineString', coordinates: [[34.7, 32], [34.71, 32.01], [34.72, 32.02]] }, properties: { iconCategory: 9, magnitudeOfDelay: 1 } }] }), () => incidents(O, 9, 'K')); assert.deepEqual([i[0].kind, i[0].lat, i[0].lon], [9, 32.01, 34.71]);
});
test('the car\'s own keyboard: saved places first, official streets at once, exact places after them, and a choice that leads on', async () => {
  const real = globalThis.fetch, sent = [], world = { pos: pos(0, 0), key: 'K' }, mem = { home: { name: 'הרצל 12', addr: 'תל אביב', ...O }, recent: [{ name: 'נמל', addr: 'תל אביב', lat: O.lat + 0.01, lon: O.lon }] }; let chosen = null, closed = 0, opened = 0, answer = [], code = 200;
  const street = { name: 'דיזנגוף', addr: 'תל אביב-יפו' }, gov = { towns: [1], suggest: (t) => (street.name.startsWith(t) ? [street] : []) }, drive = { towns: () => [], openGo: () => opened++, choose: (p) => (chosen = p) }, f = new Finder({ world, gov, drive, store: { get: (k) => mem[k] }, send: (o) => sent.push(o), done: () => closed++ }), last = () => sent.at(-1), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const hit = (name, d) => ({ id: name, address: { streetName: name, streetNumber: '50', municipality: 'תל אביב-יפו' }, position: { lat: O.lat + d, lon: O.lon } }); globalThis.fetch = async () => ({ ok: code === 200, status: code, json: async () => ({ results: answer }) });
  try {
    f.find(''); assert.deepEqual(last().list.map((q) => q.k), ['home', 'fuel', 'charge', 'recent']); assert.match(last().list[3].s, /1.1 ק״מ/); await f.take(0); assert.equal(chosen.name, 'הרצל 12'); assert.deepEqual([closed, opened], [1, 1]);
    answer = [hit('דיזנגוף', 0.02)]; f.find('דיז'); assert.equal(last().list[0].k, 'street'); assert.equal(last().busy, true); f.find('דיזנ'); await wait(320); assert.equal(last().list[0].t, 'דיזנגוף 50'); assert.equal(last().busy, false); await f.take(0); assert.ok(Math.abs(chosen.lat - O.lat - 0.02) < 1e-9);
    f.find('דיז'); await f.take(0); assert.equal(chosen.name, 'דיזנגוף 50', 'a street without a point is looked up before it is taken'); answer = []; f.find('קקק'); await wait(320); assert.match(last().hint, /לא נמצאו/); code = 403; f.find('קקקק'); await wait(320); assert.ok(last().hint.length > 5);
    code = 200; answer = [hit('תחנה', 0.005)]; f.find(''); const n = closed; await f.take(1); assert.equal(last().list[0].t, 'תחנה 50'); assert.equal(closed, n, 'a list of stations stays open'); await f.take(7); await f.take(0); assert.equal(closed, n + 1); world.key = ''; f.find('דיז'); assert.equal(last().list.length, 1); assert.match(last().hint, /מפתח/);
  } finally { globalThis.fetch = real; }
});
