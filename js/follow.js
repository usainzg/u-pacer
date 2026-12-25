// Lines up a recording of the race with the course, to compare the real times with the predicted ones.
import { along } from './course.js';

const NEAR = 80; // metres from the line that still count as on the course
const FASTEST = 6; // m/s: how far ahead to look after a gap in the GPS
const EVERY = 100; // metres between the times that are kept

/**
 * points: [seconds, lng, lat, ...] of a recording. Gives { marks: [[metres along the course, seconds since the
 * start]], reached }, with the first time each place was reached. Going off course and back is allowed.
 */
export function follow(course, points) {
  const { cum, points: line } = course, marks = [];
  const lat0 = line[0][1], kx = Math.cos((lat0 * Math.PI) / 180) * 111195, ky = 111195;
  let at = 0, first = null, seen = 0, checked = -9, low = 0;
  for (const [t, lng, lat] of points) {
    if (t - checked < 3) continue;
    checked = t;
    const ahead = at + 400 + (first === null ? 0 : FASTEST * (t - seen));
    while (low + 2 < cum.length && cum[low + 1] < at - 50) low++;
    let best = null, least = Infinity;
    for (let i = low; i + 1 < cum.length && cum[i] <= ahead; i++) {
      const ax = (line[i][0] - lng) * kx, ay = (line[i][1] - lat) * ky, bx = (line[i + 1][0] - lng) * kx, by = (line[i + 1][1] - lat) * ky;
      const dx = bx - ax, dy = by - ay, u = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      const off = Math.hypot(ax + u * dx, ay + u * dy), here = cum[i] + u * (cum[i + 1] - cum[i]);
      // Where the course comes back past the same spot, the nearer part of it is the likelier one.
      const score = off + Math.max(0, here - at) * 0.03;
      if (off <= NEAR && score < least) { least = score; best = here; }
    }
    if (best === null) continue;
    if (first === null) { first = t; marks.push([0, 0]); }
    seen = t;
    if (best <= at) continue;
    at = best;
    if (at - marks.at(-1)[0] >= EVERY || course.distance - at < 30) marks.push([Math.round(at), Math.round(t - first)]);
  }
  return { marks, reached: at };
}

/** Seconds since the start at a distance, or null when the recording did not get there. */
export function timeAt(marks, distance) {
  if (marks.length < 2 || distance > marks.at(-1)[0] + 150) return null;
  return along(marks.map((m) => m[0]), marks.map((m) => m[1]))(distance);
}
