// Direction signs of the whole country and how places are written in Arabic and Latin letters. © OpenStreetMap contributors, ODbL.
//   public/gov/names.txt  Hebrew|Arabic|Latin
//   public/gov/signs.txt  the first 130 m of every road with a known sign|destinations|road numbers|symbols|kind of road
// Run: node scripts/names.mjs saved-overpass-answer.json …   (places first; roads with destinations as "out tags geom")
import { readFile, writeFile } from 'node:fs/promises';
import { Names, list, places } from '../src/names.js';
const n = new Names(), keep = new Map(), signs = [], hebrew = /[\u05d0-\u05ea]/, ok = (s) => (s && /[\u0600-\u06ff]/.test(s) ? s : ''), latin = (s) => (s && /^[\x20-\x7e\u00c0-\u024f\u2018\u2019]+$/.test(s) ? s.replace(/[\u2018\u2019]/g, "'") : ''), tidy = (s) => String(s ?? '').replace(/[|\n]/g, ' ').trim();
const add = n.add; n.add = (he, ar, en) => { const c = tidy(he); if (!hebrew.test(c)) return; ar = tidy(ok(ar)); en = tidy(latin(en)); if (ar || en) { const q = keep.get(c) ?? ['', '']; keep.set(c, [q[0] || ar, q[1] || en]); add.call(n, c, ar, en, false); } };
for (const f of process.argv.slice(2)) for (const e of JSON.parse(await readFile(f, 'utf8')).elements) {
  const t = e.tags ?? {}, to = places(t); n.learn(t); if (!e.geometry || !to.some((s) => hebrew.test(s)) || t.highway === 'construction' || (t.oneway !== 'yes' && !t.highway.endsWith('_link'))) continue;
  const out = []; let a = 0, b = 0, run = 0, was = null; for (const p of e.geometry) { const y = Math.round(p.lat * 1e5), x = Math.round(p.lon * 1e5); out.push(y - a, x - b); a = y; b = x; if (was) run += Math.hypot((p.lat - was.lat) * 110900, (p.lon - was.lon) * 94000); was = p; if (run > 130) break; } signs.push(`${out.join(' ')}|${tidy(to.join(';'))}|${tidy(list(t['destination:ref']).join(';'))}|${tidy(t['destination:symbol'])}|${t.highway}`);
}
const put = (f, l) => writeFile(new URL(`../public/gov/${f}`, import.meta.url), l.join('\n')); await put('names.txt', [...keep].map(([he, [ar, en]]) => `${he}|${ar}|${en}`)); await put('signs.txt', signs); console.log(keep.size, 'names', signs.length, 'signs');
