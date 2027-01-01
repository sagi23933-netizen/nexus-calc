import { work } from './work.js';

const FILE = (n) => new URL(`gov/${n}`, document.baseURI).href;
/** Letters only, so that quotes, hyphens and final spaces never stand between a name and its search. */
export const plain = (s) => s.replace(/[-–־.,/()]/g, ' ').replace(/[\u0591-\u05c7'"`׳״’”“]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
export function unpack(flat) { const L = []; for (let i = 0, a = 0, b = 0; i + 1 < flat.length; i += 2) L.push({ lat: (a += flat[i]) / 1e5, lon: (b += flat[i + 1]) / 1e5 }); return L; }

/** Official open data that travels inside the app: junctions with traffic lights, and every street in the country. No key, no network. */
export class Gov {
  constructor() { this.lights = []; this.boards = []; this.version = 0; this.towns = null; }
  async start() { try { this.lights = unpack(await (await fetch(FILE('lights.json'))).json()); this.version++; } catch (e) { console.warn('lights', e.message); } try { this.boards = signposts(await (await fetch(FILE('signs.txt'))).text()); this.version++; } catch (e) { console.warn('signs', e.message); } }
  /** Junctions with traffic lights in a box of r metres around a point. */
  near(p, r) { const a = r / 110900, b = r / (111320 * Math.cos((p.lat * Math.PI) / 180)); return this.lights.filter((q) => Math.abs(q.lat - p.lat) < a && Math.abs(q.lon - p.lon) < b); }
  /** Roads whose direction signs are known, in the same box. */
  signs(p, r) { const a = r / 110900, b = r / (111320 * Math.cos((p.lat * Math.PI) / 180)); return this.boards.filter((q) => Math.abs(q.p[0].lat - p.lat) < a && Math.abs(q.p[0].lon - p.lon) < b); }
  /** Read the street list; it happens once, when somebody first looks for an address. */
  open() { return (this.opening ??= (async () => { const text = await (await fetch(FILE('streets.txt'))).text(); await new Promise((ok) => { const me = this; work.add('towns', (function* () { me.towns = yield* towns(text); ok(); })(), 1); }); })().catch((e) => { this.opening = null; console.warn('streets', e.message); })); }
  suggest(text, near = [], n = 8) { return this.towns ? suggest(this.towns, text, near, n) : []; }
}
/** What the signs over the roads say, in the words of the map's own tags. */
export const signposts = (text) => text.split('\n').filter(Boolean).map((l) => { const [g, to, ref, sym, highway] = l.split('|'), tags = { highway, destination: to }; if (ref) tags['destination:ref'] = ref; if (sym) tags['destination:symbol'] = sym; return { p: unpack(g.split(' ').map(Number)), tags }; });
export function* towns(text) { const out = []; for (const line of text.split('\n')) { const [name, list] = line.split('\t'), streets = list ? list.split('|') : []; out.push({ name: name.replace(/ - /g, '-'), key: plain(name), streets, keys: null, size: streets.length }); if (out.length % 40 === 0) yield; } for (const t of out) { t.keys = t.streets.map((s) => ` ${plain(s)}`); yield; } return out; }
/** Streets whose words begin the way the typed words do. Towns named in `near` come first, then the larger ones. */
export function suggest(list, text, near = [], n = 8) {
  const number = text.match(/(?:^|\s)(\d{1,4}[א-ת]?)(?=\s|,|$)/)?.[1] ?? '', words = plain(number ? text.replace(number, ' ') : text).split(' ').filter(Boolean); if (!words.length || words.join('').length < 2) return []; const close = near.map(plain), out = [];
  for (const t of list) {
    const town = ` ${t.key}`, left = [], named = []; for (const w of words) (town.includes(` ${w}`) ? named : left).push(w); const c = close.indexOf(t.key), rank = (c >= 0 ? 3000 - c * 40 : 0) + Math.min(900, t.size / 3);
    if (!left.length && t.key.startsWith(words[0])) out.push({ name: t.name, addr: '', score: 2500 + rank }); if (!t.keys) continue; let took = 0;
    for (let i = 0; i < t.keys.length && took < 6; i++) { const k = t.keys[i]; let ok = true; for (const w of left) if (!k.includes(` ${w}`)) { ok = false; break; } if (!ok || (!left.length && !words.every((w) => k.includes(` ${w}`)))) continue; const all = words.every((w) => k.includes(` ${w}`)); out.push({ name: number ? `${t.streets[i]} ${number}` : t.streets[i], addr: t.name, score: rank + (k.startsWith(` ${(all ? words : left)[0]}`) ? 260 : 0) + (k === ` ${(all ? words : left).join(' ')}` ? 700 : 0) + (left.length && named.length ? 1500 * (named.join(' ').length / t.key.length) : 0) }); took++; }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, n);
}
