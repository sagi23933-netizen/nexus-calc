import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { itm } from '../src/itm.js';
import { plain, suggest, towns, unpack } from '../src/gov.js';
import { wording } from '../src/gantry.js';
import { parsePoints } from '../src/geo.js';
import { Relief, heights } from '../src/relief.js';
import { Work, finish } from '../src/work.js';

const file = (n) => readFile(new URL(`../public/gov/${n}`, import.meta.url), 'utf8');

test('the national grid lands within two metres of the reference conversion', () => {
  for (const [x, y, lat, lon] of [[177214.27, 622871.42, 31.6975865, 34.7588661], [180000, 665000, 32.0776019, 34.7865377], [220000, 630000, 31.7626535, 35.2101795], [195000, 385000, 29.5525195, 34.9520974]]) { const p = itm(x, y); assert.ok(Math.hypot((p.lat - lat) * 110900, (p.lon - lon) * 94300) < 2); }
});
test('every bundled junction with lights is in the country', async () => {
  const l = unpack(JSON.parse(await file('lights.json'))); assert.ok(l.length > 3000); assert.ok(l.every((p) => p.lat > 29.4 && p.lat < 33.4 && p.lon > 34.2 && p.lon < 35.95));
  const azrieli = l.filter((p) => Math.hypot((p.lat - 32.0743) * 110900, (p.lon - 34.7919) * 94300) < 700); assert.ok(azrieli.length >= 4);
});
test('official streets are found while typing, nearest town first, house number kept', async () => {
  const t = finish(towns(await file('streets.txt'))); assert.ok(t.length > 1200); const near = ['תל אביב–יפו', 'רמת גן'], first = (s, n = near) => { const q = suggest(t, s, n)[0]; return q && [q.name, q.addr].filter(Boolean).join(', '); };
  assert.equal(first('הרצ'), 'הרצל, תל אביב-יפו'); assert.equal(first('הרצל 12 חיפה'), 'הרצל 12, חיפה'); assert.equal(first('דיזנגוף 99, תל אביב-יפו'), 'דיזנגוף 99, תל אביב-יפו'); assert.equal(first('חיפה'), 'חיפה'); assert.deepEqual(suggest(t, '5'), []); assert.deepEqual(suggest(t, 'קקקקק'), []); assert.equal(plain('תל־אביב – יפו'), 'תל אביב יפו');
});
test('direction signs say what the map says, or nothing', () => {
  assert.deepEqual(wording({ destination: 'תל אביב-יפו;ירושלים', 'destination:ref': '1;4', 'destination:symbol': 'airport' }), { to: ['תל אביב-יפו', 'ירושלים'], ref: ['1', '4'], en: [], air: true, med: false, name: '' });
  assert.deepEqual(wording({ 'destination:he': 'חיפה', destination: 'Haifa', 'destination:en': 'Haifa' }).to, ['חיפה']); assert.equal(wording({ highway: 'motorway_link' }), null);
});
test('road signs are read from their name or Israeli number', () => {
  const kinds = (...l) => parsePoints({ elements: l.map((tags) => ({ type: 'node', lat: 32, lon: 34, tags })) }).map((p) => p.kind);
  assert.deepEqual(kinds({ traffic_sign: 'IL:302' }, { traffic_sign: 'give_way' }, { traffic_sign: 'maxspeed', maxspeed: '80' }, { traffic_sign: 'IL:426[50]' }, { traffic_sign: 'city_limit' }, { highway: 'traffic_signals' }, { traffic_sign: 'maxspeed', maxspeed: 'signals' }), ['stop', 'give_way', 'limit80', 'limit50', 'traffic_signals']);
});
test('ground heights are read from the elevation picture and joined between points', async () => {
  const d = new Uint8ClampedArray(256 * 256 * 4); for (let i = 0; i < 65536; i++) { const h = 32768 + 100 + (i % 256); d[i * 4] = h >> 8; d[i * 4 + 1] = h & 255; } const h = heights(d); assert.ok(Math.abs(h[128 * 256 + 100] - 200) < 0.01);
  const r = new Relief(async () => h); assert.equal(r.at(0.5, 0.5), null); r.want(0.5001, 0.5001, 1e-6); await new Promise((ok) => setTimeout(ok, 5)); assert.equal(r.version, 1); const T = 4096 * 256, x = (Math.floor(0.5001 * 4096) * 256 + 100.5 + 0.5) / T; assert.ok(Math.abs(r.at(x, 0.5001) - 200.5) < 0.01);
});
test('heavy work is done in bites, urgent first, and a failure stops only itself', () => {
  const w = new Work(), log = []; const job = (n, k) => (function* () { for (let i = 0; i < k; i++) { const e = performance.now() + 2; while (performance.now() < e); log.push(n); yield; } })();
  w.add('a', job('a', 3), 1); w.add('b', job('b', 2), 0); const t = performance.now(); w.run(3); assert.ok(performance.now() - t < 12); assert.equal(log[0], 'b'); assert.ok(w.busy); const warn = console.warn; console.warn = () => {}; w.add('bad', (function* () { yield; throw new Error('x'); })(), 0); while (w.busy) w.run(50); console.warn = warn; assert.equal(log.filter((q) => q === 'a').length, 3);
});
