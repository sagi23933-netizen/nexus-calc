import { paint } from '../src/fronts.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { choose, metres, tall } from '../src/rail.js';
import { spring } from '../src/glass.js';
import { skyKind, skyPicture, trouble } from '../src/hud.js';
import { swing } from '../src/guide.js';
import { hubs } from '../src/fleet.js';
import { seenSpin } from '../src/util.js';
import { Hands, trip } from '../src/car.js';

test('signs: nearest first, gone once passed, never more than fit, the one on screen stays', () => {
  const S = [{ id: 'a', kind: 'crossing', d: 150 }, { id: 'b', kind: 'crossing', d: 180 }, { id: 'c', kind: 'speed_camera', d: 420 }, { id: 'd', kind: 'limit50', d: 120 }, { id: 'e', kind: 'board', d: 500 }, { id: 'f', kind: 'nothing known', d: 110 }], ids = (l) => l.map((s) => s.id).join('');
  assert.equal(ids(choose(S, 100, new Set(), 100)), 'edac'); assert.equal(ids(choose(S, 149.5, new Set(), 100)), 'ebc', 'passed signs go'); assert.equal(ids(choose(S, 9000, new Set(), 100)), '');
  for (const room of [10, 13.3, 26.5, 40, 60]) assert.ok(choose(S, 100, new Set(), room).reduce((a, s) => a + tall(s), 0) <= room); assert.equal(ids(choose(S, 100, new Set(), 24.5)), 'c', 'a camera matters more than a crossing'); assert.ok(ids(choose(S, 100, new Set(['d']), 13.3)) === 'd');
  assert.equal(metres(8), '10 מ׳'); assert.equal(metres(2), '10 מ׳'); assert.equal(metres(124), '120 מ׳'); assert.equal(metres(1240), '1.2 ק״מ');
});
test('springs settle on their target at any frame rate', () => { for (const fps of [10, 30, 60, 144]) { const s = [0, 0]; for (let t = 0; t < 2; t += 1 / fps) { spring(s, 1, 1 / fps); assert.ok(Math.abs(s[0]) < 1.6, `${fps} fps`); } assert.ok(Math.abs(s[0] - 1) < 0.01, `${fps} fps`); } });
test('the sky picture follows the measured weather and the sun', () => {
  assert.deepEqual([[0, true], [0, false], [1, true], [2, false], [3, true], [45, true], [55, true], [63, false], [73, true], [81, true], [86, true], [95, false]].map(([c, d]) => skyKind(c, d)), ['clear-day', 'clear-night', 'part-day', 'part-night', 'cloud', 'fog', 'drizzle', 'rain', 'snow', 'rain', 'snow', 'storm']);
  for (const k of ['clear-day', 'clear-night', 'part-day', 'part-night', 'cloud', 'fog', 'drizzle', 'rain', 'snow', 'storm']) assert.ok(!/undefined|NaN/.test(skyPicture(k)));
});
test('a shop keeps the colours of its chain, and any other name always gets the same board', () => { assert.deepEqual(paint('סופר-פארם דיזנגוף'), paint('Super-Pharm')); assert.deepEqual(paint('בנק לאומי'), ['#1a4fa0', '#fff']); assert.deepEqual(paint('המכולת של משה'), paint('המכולת של משה')); assert.equal(paint('המכולת של משה').length, 2); });
test('the screen says what is missing, and nothing when all is well', () => { assert.match(trouble({ perm: false }), /הרשאת/); assert.match(trouble({ perm: true }), /מיקום/); assert.equal(trouble({ perm: true, pos: {}, road: {} }), ''); });
test('wheels are found in a car body and everything in them turns about the hub', () => {
  const geo = (g) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', g.attributes.position.clone()); q.setIndex(g.index.clone()); return q; }, wheel = (x, z, r = 0.33) => new THREE.CylinderGeometry(r, r, 0.22, 24).rotateZ(Math.PI / 2).translate(x, 0.33, z), parts = [];
  for (const x of [-0.8, 0.8]) for (const z of [-1.3, 1.35]) parts.push({ geo: geo(wheel(x, z)) }, { geo: geo(wheel(x * 1.02, z, 0.2)) }); parts.push({ geo: geo(new THREE.BoxGeometry(1.7, 1, 4.2).translate(0, 0.9, 0)) });
  const found = hubs(parts); assert.equal(found.length, 4); assert.ok(found.every((f) => Math.abs(f.r - 0.33) < 0.01 && Math.abs(f.y - 0.33) < 0.01)); assert.ok(parts.slice(0, 8).every((p) => p.hub?.[3] > 0)); assert.equal(parts[8].hub, undefined); assert.equal(parts[0].hub[3], 2, 'front wheels steer'); assert.equal(parts[2].hub[3], 1);
});
test('a wheel is never drawn turning so fast that it seems to run backwards', () => { let was = -1; for (let v = 0; v <= 60; v += 0.5) { const w = seenSpin(v / 0.355); assert.ok(w >= was && w <= 18.01); was = w; } assert.equal(seenSpin(5), 5); });
test('a turn is shown to the side it goes, and going straight on is not a turn', () => {
  const q = (code, turned, more = {}) => swing({ code, ...more }, turned); assert.equal(q('TURN_RIGHT', 1.57).side, 1); assert.equal(q('TURN_LEFT', -1.57).side, -1); assert.equal(q('MAKE_UTURN', 0.1).side, -1); assert.equal(q('STRAIGHT', 0.02), null); assert.equal(q('ARRIVE', 0), null);
  assert.equal(q('ROUNDABOUT_LEFT', 0, { angle: -90, rb: 3 }).side, -1); assert.equal(q('ROUNDABOUT_CROSS', 0, { angle: 5, rb: 2 }), null); for (const a of [0.3, 1, 1.6, 3]) { const s = q('TURN_RIGHT', a); assert.ok(s.angle >= 0.8 && s.angle <= 1.2); }
});
test('the car hears the next turn in plain figures', () => {
  const v = { next: { code: 'TURN_LEFT', street: '', sign: '', roads: ['4'] }, dist: 500, left: 10000, time: 1000, eta: 1.8e12 }; const t = trip(v, { name: 'בית' }, 'דרך נמיר');
  assert.deepEqual([t.icon, t.side, t.exit, t.d, t.t, t.left, t.street, t.to, t.off], ['turn', 'left', 0, 500, 50, 10000, 'כביש 4', 'בית', false]); assert.equal(trip(null, { name: 'x' }), null); assert.equal(trip(v, null), null);
  assert.equal(trip({ ...v, next: { code: 'ROUNDABOUT_LEFT', street: 'א', roads: [], rb: 3 } }, { addr: 'כתובת' }).exit, 3); assert.ok(!/NaN|null/.test(JSON.stringify(trip({ ...v, left: 0, dist: 0, time: 0 }, { name: 'x' }))));
});
test('letters are locked while the car rolls and free again soon after it stands', () => {
  const h = new Hands(); assert.equal(h.update(0, 0.5), false); assert.equal(h.update(0.9, 0.5), false, 'GPS noise at a light'); assert.equal(h.update(8, 0.5), true); assert.equal(h.update(0, 0.5), true); for (let i = 0; i < 3; i++) h.update(0, 0.5); assert.equal(h.update(0, 0.5), false); assert.equal(h.update(8, 0.5), true); for (let i = 0; i < 20; i++) h.update(1, 0.5); assert.equal(h.busy, true, 'creeping is not standing');
});
