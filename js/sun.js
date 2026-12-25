// Where the sun is, to know which parts of the race are run in the dark.
const RAD = Math.PI / 180;

/** Height of the sun above the horizon in degrees. Good to about a tenth of a degree. */
export function sunHeight(ms, lng, lat) {
  const d = ms / 86400000 + 2440587.5 - 2451545;
  const g = (357.529 + 0.98560028 * d) * RAD;
  const l = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l));
  const hour = (280.46061837 + 360.98564736629 * d + lng) * RAD - ra;
  return Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(hour)) / RAD;
}

/** 0 in daylight, 1 when it is too dark to run without a light, and in between at dusk and dawn. */
export const darkness = (height) => Math.max(0, Math.min(1, (-1 - height) / 5));
