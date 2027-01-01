import { israelTime } from './sun.js';

const OK = 'ok', WAIT = 'wait', BAD = 'bad';
const at = (ms) => israelTime(ms).text;
/** Why a request failed, in words a driver can act on. */
export function reason(code) {
  return code === 401 || code === 403 ? 'המפתח לא התקבל. בדוק אותו בטלפון' : code === 429 ? 'נגמרה מכסת הבקשות, מנסה שוב מאוחר יותר' : code === 400 ? 'אין מדידה לכביש הזה' : code ? `תקלה בשרת (${code}), מנסה שוב` : 'אין תשובה מהאינטרנט, מנסה שוב';
}
/** The live sources, one line each: [name, state, text]. */
export function status(w, feeds, now, weatherName, streets = null) {
  const s = feeds.st, v = Math.round(w.speed * 3.6), t = w.traffic;
  const place = w.perm === false ? [BAD, 'אין הרשאת מיקום. אשר אותה באפליקציה בטלפון'] : !w.pos || w.stale ? [WAIT, 'מחפש לוויינים'] : w.source ? [OK, `${v} קמ״ש ${w.source === 'car' ? 'ממחשב הרכב' : 'לפי GPS'}`] : [WAIT, 'יש מיקום, עדיין אין מהירות'];
  const sky = w.weather.live ? [OK, `${Math.round(w.weather.temp)}° ${weatherName}, נמדד ב־${at(s.weather.at)}`] : !w.pos ? [WAIT, 'מחכה למיקום'] : s.weather.err !== undefined ? [BAD, reason(s.weather.err)] : [WAIT, 'טוען'];
  const load = !w.key ? [BAD, 'לא הוכנס מפתח בטלפון, ולכן אין נתוני עומס'] : t.live ? [OK, `${Math.round(t.current)} קמ״ש עכשיו, ${Math.round(t.free)} כשפנוי, ${at(s.flow.at)}`] : !w.pos ? [WAIT, 'מחכה למיקום'] : s.flow.err !== undefined ? [BAD, reason(s.flow.err)] : [WAIT, 'מתחבר'];
  const map = w.road ? [OK, [w.road.ref, w.road.name].filter(Boolean).join(' · ') || 'כביש ללא שם'] : !w.pos ? [WAIT, 'מחכה למיקום'] : s.roads.err !== undefined ? [BAD, reason(s.roads.err)] : s.roads.at ? [WAIT, 'אין כביש ממש לידך'] : [WAIT, 'טוען מפה'];
  const tiles = !streets || !w.pos ? [WAIT, 'מחכה למיקום'] : streets.err !== undefined ? [BAD, reason(streets.err)] : streets.version ? [OK, 'רחובות ובניינים נטענו'] : [WAIT, 'טוען'];
  return [['מהירות', ...place], ['מזג אוויר', ...sky], ['עומס TomTom', ...load], ['כביש', ...map], ['מפה', ...tiles]];
}
