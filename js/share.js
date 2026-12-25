// What leaves the app for others: a message for the crew, and a GPX for the watch.
import { km, litres } from './format.js';

/** The plan for the crew as plain text, to send in any chat. `bag(supply)` lists what goes in one bag. */
export function crewText(m, bag) {
  const { race, sim, plan } = m, last = sim.points.length - 1, when = (t) => m.when(t, 'clock');
  const lines = [`${race.name}: ${m.dateText}, start ${race.time}, ${km(m.course.distance)} km`];
  m.places.forEach((place, i) => {
    if (!i || !place.crew) return;
    const p = sim.points[i], supply = plan.supplies.find((s) => s.point === i), leg = plan.legs.find((l) => l.from === i);
    lines.push('', `${m.names[i]}, km ${km(p.at)}`, `Likely ${when(p.likely)}, between ${when(p.best)} and ${when(p.worst)}`);
    if (m.limits[i]) lines.push(`Cut-off ${when(m.limits[i])}`);
    const things = [...(leg && i < last ? [`${litres(Math.min(leg.water, m.fuel.flasks))} of water`] : []), ...(supply ? bag(supply).map((x) => x.text) : [])];
    if (things.length) lines.push(`Bring: ${things.join(', ')}`);
  });
  if (!m.places[last].crew) lines.push('', `Finish: likely ${when(sim.points[last].likely)}`);
  if (race.note) lines.push('', race.note);
  return lines.join('\n');
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/**
 * The race with its aid stations as waypoints. spots: [{ at, name }] in order, `at` in metres. Suunto watches only show
 * waypoints that are exactly on a point of the line, so the line gets an extra point at each.
 */
export function watchGpx(name, course, spots) {
  const { points, cum } = course, place = ([lng, lat]) => `lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}"`;
  const point = (p) => `<trkpt ${place(p)}>${p[2] === null ? '' : `<ele>${p[2].toFixed(1)}</ele>`}</trkpt>`;
  const track = [], ways = [];
  let next = 0;
  points.forEach((p, i) => {
    track.push(point(p));
    while (next < spots.length && i + 1 < points.length && spots[next].at <= cum[i + 1]) {
      const q = points[i + 1], t = Math.max(0, (spots[next].at - cum[i]) / (cum[i + 1] - cum[i] || 1));
      const here = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] === null || q[2] === null ? null : p[2] + (q[2] - p[2]) * t];
      track.push(point(here));
      ways.push(`<wpt ${place(here)}><name>${esc(spots[next].name)}</name><type>Aid_station</type></wpt>`);
      next++;
    }
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="u-pacer" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>${esc(name)}</name></metadata>
${ways.join('\n')}
<trk><name>${esc(name)}</name><trkseg>
${track.join('\n')}
</trkseg></trk>
</gpx>
`;
}
