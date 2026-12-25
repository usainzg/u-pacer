// Turns seconds, clock times and paces into text, and text typed by the runner back into numbers.
const two = (n) => String(n).padStart(2, '0');

/** Seconds as h:mm, rounded to the minute. */
export function span(s) {
  const m = Math.round(Math.abs(s) / 60);
  return `${s < 0 && m ? '−' : ''}${Math.floor(m / 60)}:${two(m % 60)}`;
}

/** "6:30", "6h30", "6h" or "6" (hours) to seconds; null when empty or not a time. */
export function parseSpan(text) {
  const m = String(text).trim().match(/^(\d{1,3})(?:\s*[:h.]\s*(\d{1,2})?)?$/i);
  return !m || Number(m[2] ?? 0) > 59 ? null : Number(m[1]) * 3600 + Number(m[2] ?? 0) * 60;
}

/** Seconds since the start for a clock time, on the day that comes closest to `near` seconds. Null when it is not a time. */
export function sinceStart(text, startMinute, near) {
  const m = String(text).match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const first = (Number(m[1]) * 60 + Number(m[2]) - startMinute) * 60, t = first + Math.round((near - first) / 86400) * 86400;
  return t > 0 ? t : t + 86400;
}

/** Seconds per km as m:ss. */
export function pace(s) {
  const t = Math.round(s);
  return `${Math.floor(t / 60)}:${two(t % 60)}`;
}

/** "6:30" or "6" (minutes) to seconds per km; null when it is not a believable pace. */
export function parsePace(text) {
  const m = String(text).trim().match(/^(\d{1,3})(?:[:.](\d{1,2}))?$/);
  if (!m || Number(m[2] ?? 0) > 59) return null;
  const s = Number(m[1]) * 60 + Number(m[2] ?? 0);
  return s >= 120 && s <= 7200 ? s : null;
}

export const km = (m, digits = 1) => (m / 1000).toFixed(digits);
export const litres = (ml) => `${(ml / 1000).toFixed(1)} L`;

const formats = new Map();
function formatter(zone, options) {
  const key = zone + JSON.stringify(options);
  if (!formats.has(key)) formats.set(key, new Intl.DateTimeFormat('en-GB', { timeZone: zone, ...options }));
  return formats.get(key);
}
/** Clock time in the race's time zone. `ms` is a moment in UTC milliseconds. */
export const clock = (ms, zone) =>
  formatter(zone, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(Math.round(ms / 60000) * 60000);
export const weekday = (ms, zone) => formatter(zone, { weekday: 'short' }).format(Math.round(ms / 60000) * 60000);
export const dayName = (ms, zone) => formatter(zone, { weekday: 'long', day: 'numeric', month: 'long' }).format(Math.round(ms / 60000) * 60000);
export const longDate = (ms, zone) =>
  formatter(zone, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(ms);

/** How far a zone is ahead of UTC at a moment, in milliseconds. */
export function zoneOffset(ms, zone) {
  const parts = Object.fromEntries(formatter(zone, {
    year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23',
  }).formatToParts(ms).map((p) => [p.type, Number(p.value)]));
  const local = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return local - Math.floor(ms / 1000) * 1000;
}

/** The moment (UTC ms) at which clocks in `zone` show this date and time. */
export function moment(date, time, zone) {
  const local = Date.parse(`${date}T${time}:00Z`);
  const first = local - zoneOffset(local, zone);
  return local - zoneOffset(first, zone);
}
