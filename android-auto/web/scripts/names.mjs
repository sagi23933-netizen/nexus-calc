// How places are written in Arabic and Latin letters, as road signs need them. © OpenStreetMap contributors, ODbL.
// Run: node scripts/names.mjs saved-overpass-answer.json …   (places, motorway junctions, roads with destinations)
import { readFile, writeFile } from 'node:fs/promises';
import { Names } from '../src/names.js';
const n = new Names(), keep = new Map(), ok = (s) => (s && /[\u0600-\u06ff]/.test(s) ? s : ''), latin = (s) => (s && /^[\x20-\x7e\u00c0-\u024f\u2018\u2019]+$/.test(s) ? s.replace(/[\u2018\u2019]/g, "'") : '');
const add = n.add; n.add = (he, ar, en) => { const c = String(he ?? '').replace(/[|\n]/g, ' ').trim(); if (!/[\u05d0-\u05ea]/.test(c)) return; ar = ok(ar); en = latin(en); if (ar || en) { const q = keep.get(c) ?? ['', '']; keep.set(c, [q[0] || ar.replace(/[|\n]/g, ' '), q[1] || en.replace(/[|\n]/g, ' ')]); add.call(n, c, ar, en, false); } };
for (const f of process.argv.slice(2)) for (const e of JSON.parse(await readFile(f, 'utf8')).elements) n.learn(e.tags ?? {});
await writeFile(new URL('../public/gov/names.txt', import.meta.url), [...keep].map(([he, [ar, en]]) => `${he}|${ar}|${en}`).join('\n')); console.log(keep.size, 'names');
