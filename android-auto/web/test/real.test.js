import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { itm } from '../src/itm.js';
import { plain, suggest, towns, unpack } from '../src/gov.js';
import { wording } from '../src/gantry.js';
import { INK, lines, pieces, plan, shieldInk } from '../src/board.js';
import { Names } from '../src/names.js';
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
const known = async () => { const n = new Names(); n.read(await file('names.txt')); return n; }, flat = (s, l) => s.length * (l === 'ar' ? 0.6 : 0.95);
test('direction signs say what the map says, in three languages where the map knows them, or nothing', async () => {
  const n = await known(), w = wording({ destination: 'ירושלים;מקום לא מוכר', 'destination:ref': '1;4', 'destination:symbol': 'airport' }, n);
  assert.deepEqual(w, { to: [{ he: 'ירושלים', ar: 'القدس', en: 'Jerusalem' }, { he: 'מקום לא מוכר', ar: '', en: '' }], ref: ['1', '4'], air: true, med: false }); assert.equal(wording({ highway: 'motorway_link' }, n), null); assert.equal(wording({ 'destination:he': 'חיפה', destination: 'Haifa' }, n).to[0].en, 'Haifa');
  const mixed = { destination: 'ירושלים;חיפה;Jerusalem;Haifa' }; assert.deepEqual(wording(mixed, n).to.map((q) => q.en), ['Jerusalem', 'Haifa']);
  n.learn({ destination: 'ירושלים;עיר א', 'destination:lang:en': 'Town A;Jerusalem' }); assert.equal(n.find('עיר א').en, 'Town A', 'the order on the sign is read from a name that is known'); n.learn({ destination: 'עיר ב;עיר ג', 'destination:lang:en': 'Town C;Town B' }); assert.equal(n.find('עיר ב').en, '', 'never guessed');
  n.learn({ destination: 'איילון צפון', 'destination:lang:ar': 'أيالون شمال', 'destination:lang:en': 'Ayalon North' }); assert.equal(n.find('איילון צפון').en, 'Ayalon North'); assert.equal(n.find('חיפה (מרכז)').en, 'Haifa (Center)');
});
test('signs keep the measures of the official manual', async () => {
  const n = await known(), to = ['חיפה', 'נתניה'].map((q) => n.find(q)); assert.deepEqual(lines(to).map((l) => l[1]), ['he', 'he', 'ar', 'ar', 'en', 'en']); assert.deepEqual(lines(to).slice(2, 4).map((l) => l[0]), [to[1].ar, to[0].ar], 'the nearest line to the Hebrew names comes first');
  const exit = plan({ kind: 'exit', to: [to[0]], ref: ['2'], side: 1, blue: true }, flat), two = plan({ kind: 'exit', to, ref: ['2', '20'], side: 1 }, flat); assert.ok(exit.t >= 0.8 + 2 + 3 + 2 * 0.8 && exit.w > 8 && exit.w < 20); assert.ok(two.t > exit.t); assert.equal(exit.fill, INK.blue); assert.equal(two.fill, INK.green);
  const over = plan({ kind: 'ahead', to, ref: ['2'], lanes: 4, pitch: 9 }, flat); assert.ok(over.w >= 3 * 9 + 2, 'an arrow over the middle of every lane'); assert.deepEqual(['2', '90', '431', '5504', '20'].map((r) => shieldInk(r, new Set(['20']))), [INK.red, INK.red, INK.green, INK.black, INK.blue]);
  assert.deepEqual(pieces('כביש 90').map((p) => p.ltr ?? p.ch).join('|'), 'כ|ב|י|ש| |90');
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
