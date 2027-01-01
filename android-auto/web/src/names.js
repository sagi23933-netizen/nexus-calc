import { plain } from './gov.js';

/* The manual's own words for what follows a town's name on a sign. */
const WORDS = { צפון: ['شمال', 'North'], דרום: ['جنوب', 'South'], מזרח: ['شرق', 'East'], מערב: ['غرب', 'West'], מרכז: ['مركز', 'Center'] };
/** Signs in Israel carry three languages. This knows how places are written in Arabic and in Latin letters, from the map itself; what the map does not say stays out. */
export class Names {
  constructor() { this.all = new Map(); }
  async start() { try { this.read(await (await fetch(new URL('gov/names.txt', document.baseURI).href)).text()); } catch (e) { console.warn('names', e.message); } return this; }
  read(text) { for (const l of text.split('\n')) { const [he, ar, en] = l.split('|'); if (he) this.add(he, ar, en, false); } }
  add(he, ar, en, over = true) { const k = plain(he ?? ''); if (!k || (!ar && !en)) return; const q = this.all.get(k); if (!q || over) this.all.set(k, { ar: ar || q?.ar || '', en: en || q?.en || '' }); }
  /** Take in what a road of the map says about its own destinations. */
  learn(t) {
    if (t.name) this.add(t['name:he'] ?? t.name, t['name:ar'], t['name:en'], false); const all = list(t.destination), to = places(t), ar = list(t['destination:ar'] ?? t['destination:lang:ar'] ?? all.filter((s) => ARABIC.test(s)).join(';')), en = list(t['destination:en'] ?? t['destination:lang:en'] ?? all.filter((s) => !HEBREW.test(s) && !ARABIC.test(s)).join(';'));
const A = this.#pair(to, ar, 'ar'), E = this.#pair(to, en, 'en'); to.forEach((he, i) => this.add(he, A[i], E[i], false));
  }
  /** On a sign of two places the other languages stand in the opposite order, and people write them down either way. Names already known tell which; otherwise nothing is guessed. */
  #pair(to, other, lang) {
    if (to.length !== other.length) return []; if (to.length === 1) return other; const same = (l) => to.filter((he, i) => { const q = this.all.get(plain(he))?.[lang]; return q && plain(q) === plain(l[i]); }).length, back = other.toReversed(), a = same(other), b = same(back); return a > b ? other : b > a ? back : [];
  }
  find(he) {
    const hit = this.all.get(plain(he)); if (hit) return { he, ...hit }; const m = he.match(/^(.+?)\s*\(([^)]+)\)$/); if (m) { const a = this.all.get(plain(m[1])), b = WORDS[m[2].trim()] ?? (this.all.has(plain(m[2])) ? [this.all.get(plain(m[2])).ar, this.all.get(plain(m[2])).en] : null); if (a && b) return { he, ar: a.ar && b[0] ? `${a.ar} (${b[0]})` : '', en: a.en && b[1] ? `${a.en} (${b[1]})` : '' }; }
    const s = he.match(/^(?:רח['׳]?|רחוב)\s+(.+)$/); if (s) { const q = this.all.get(plain(s[1])); if (q) return { he, ...q }; } return { he, ar: '', en: '' };
  }
}
const HEBREW = /[\u05d0-\u05ea]/, ARABIC = /[\u0600-\u06ff]/;
/** The places on a sign, in Hebrew. Some people write all three languages into one list. */
export function places(t) { const l = list(t['destination:he'] ?? t['destination:lang:he'] ?? t.destination), he = l.filter((s) => HEBREW.test(s)); return he.length ? he : l; }
export const list = (s) => String(s ?? '').split(';').map((q) => q.trim()).filter(Boolean);
