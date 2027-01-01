import { PbfWriter } from 'pbf';
import { mx, my } from '../src/streets.js';
/** Writes a small vector tile, so that the reader is tested against the real format. layers: { name: [{ type, tags, lines: [[[lat, lon]...]] }] } */
export function encode(z, x, y, layers, extent = 4096) {
  const pbf = new PbfWriter(), P = ([lat, lon]) => [Math.round((mx(lon) * 2 ** z - x) * extent), Math.round((my(lat) * 2 ** z - y) * extent)], zz = (v) => (v << 1) ^ (v >> 31);
  for (const [name, features] of Object.entries(layers)) pbf.writeMessage(3, () => {
    const keys = [], values = [], id = (l, v) => { let i = l.indexOf(v); if (i < 0) i = l.push(v) - 1; return i; }; pbf.writeVarintField(15, 2); pbf.writeStringField(1, name); pbf.writeVarintField(5, extent);
    for (const f of features) pbf.writeMessage(2, () => {
      const tags = Object.entries(f.tags).flatMap(([k, v]) => [id(keys, k), id(values, v)]), g = []; let cx = 0, cy = 0;
      for (const line of f.lines) { let q = line.map(P); if (f.type === 3) { let a = 0; for (let i = 0; i < q.length; i++) { const [x1, y1] = q[i], [x2, y2] = q[(i + 1) % q.length]; a += x1 * y2 - x2 * y1; } if (a < 0) q = q.reverse(); } q.forEach(([px, py], i) => { if (i === 0) g.push((1 << 3) | 1); if (i === 1) g.push(((q.length - 1) << 3) | 2); g.push(zz(px - cx), zz(py - cy)); cx = px; cy = py; }); if (f.type === 3) g.push((1 << 3) | 7); }
      pbf.writePackedVarint(2, tags); pbf.writeVarintField(3, f.type); pbf.writePackedVarint(4, g);
    }, null);
    for (const k of keys) pbf.writeStringField(3, k); for (const v of values) pbf.writeMessage(4, () => (typeof v === 'string' ? pbf.writeStringField(1, v) : Number.isInteger(v) ? pbf.writeVarintField(5, v) : pbf.writeDoubleField(3, v)), null);
  }, null);
  return pbf.finish();
}
