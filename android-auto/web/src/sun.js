// Sun and moon positions plus Israel wall-clock time. No network needed.
const R = Math.PI / 180;
const mod = (x, m) => ((x % m) + m) % m;

function equatorialToHorizontal(ra, dec, jd, lat, lon) {
  const gmst = mod(280.46061837 + 360.98564736629 * (jd - 2451545), 360);
  const H = (gmst + lon) * R - ra, p = lat * R;
  const el = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(p) - Math.sin(p) * Math.cos(H));
  return { el, az: mod(az, 2 * Math.PI) }; // radians; azimuth clockwise from north
}
const julian = (ms) => ms / 86400000 + 2440587.5;

function sunEcliptic(d) {
  const g = mod(357.529 + 0.98560028 * d, 360) * R, q = mod(280.459 + 0.98564736 * d, 360);
  return mod(q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g), 360) * R;
}
export function sunPosition(ms, lat, lon) {
  const jd = julian(ms), d = jd - 2451545, L = sunEcliptic(d), e = (23.439 - 3.6e-7 * d) * R;
  return equatorialToHorizontal(Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)),
    Math.asin(Math.sin(e) * Math.sin(L)), jd, lat, lon);
}
export function moonPosition(ms, lat, lon) {
  const jd = julian(ms), d = jd - 2451545, e = 23.439 * R;
  const M = mod(134.963 + 13.064993 * d, 360) * R, F = mod(93.272 + 13.22935 * d, 360) * R;
  const l = mod(218.316 + 13.176396 * d, 360) * R + 6.289 * R * Math.sin(M), b = 5.128 * R * Math.sin(F);
  const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
  const dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
  const phase = mod(l - sunEcliptic(d), 2 * Math.PI);
  return { ...equatorialToHorizontal(ra, dec, jd, lat, lon), illum: (1 - Math.cos(phase)) / 2 };
}
const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', weekday: 'short', month: 'numeric', hourCycle: 'h23',
});
let minute = null, known = null;
/** The wall clock in Israel. Nothing in it changes within a minute, so the answer is kept that long. */
export function israelTime(ms) {
  const m = Math.floor(ms / 60000); if (m === minute) return known; minute = m;
  const p = Object.fromEntries(fmt.formatToParts(ms).map((x) => [x.type, x.value]));
  return (known = { text: `${p.hour}:${p.minute}`, hour: +p.hour + +p.minute / 60,
    day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday), month: +p.month });
}
