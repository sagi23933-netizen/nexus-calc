// Official Israeli open data, made small enough to travel inside the app. Run: npm run gov
//   public/gov/streets.txt  every street of every town (Population and Immigration Authority)
//   public/gov/lights.json  every junction with traffic lights (Ministry of Transport)
import { mkdir, writeFile } from 'node:fs/promises';
import { itm } from '../src/itm.js';

const API = 'https://data.gov.il/api/3/action/datastore_search', out = new URL('../public/gov/', import.meta.url);
async function table(id) { const rows = []; for (;;) { const r = await fetch(`${API}?${new URLSearchParams({ resource_id: id, limit: 32000, offset: rows.length })}`, { signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); const { result } = await r.json(); rows.push(...result.records); if (!result.records.length || rows.length >= result.total) return rows; } }
const [streets, lights] = await Promise.all([table('9ad3862c-8391-4b2f-84a4-2d4c68625f4b'), table('77c61c20-8bcb-45d9-98b3-5623375e5b33')]); await mkdir(out, { recursive: true });
const clean = (s) => String(s ?? '').replace(/[|\t\n]/g, ' ').replace(/\s+/g, ' ').trim(), towns = new Map(); for (const r of streets) { const c = clean(r['שם_ישוב']), s = clean(r['שם_רחוב']); if (!c) continue; if (!towns.has(c)) towns.set(c, new Set()); if (s && s !== c) towns.get(c).add(s); }
await writeFile(new URL('streets.txt', out), [...towns].sort((a, b) => b[1].size - a[1].size).map(([c, l]) => `${c}\t${[...l].join('|')}`).join('\n'));
const at = new Set(); for (const r of lights) { const x = +r.X, y = +r.Y; if (!(x > 1e5 && x < 3.2e5 && y > 3.5e5 && y < 8.2e5)) continue; const p = itm(x, y); at.add(`${Math.round(p.lat * 1e5)},${Math.round(p.lon * 1e5)}`); }
let a = 0, b = 0; const flat = []; for (const [lat, lon] of [...at].map((s) => s.split(',').map(Number)).sort((p, q) => p[0] - q[0])) { flat.push(lat - a, lon - b); a = lat; b = lon; } await writeFile(new URL('lights.json', out), JSON.stringify(flat));
console.log(`${towns.size} towns, ${[...towns.values()].reduce((n, s) => n + s.size, 0)} streets, ${at.size} junctions with lights`);
