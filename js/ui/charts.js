// The two charts: the race profile under the sky of the hour you pass, and your pace at each gradient.
import { GRADES, paceAt } from '../pace.js';
import { km, pace } from '../format.js';
import { html } from './dom.js';

const SKY = [[-12, 52, 54, 120], [-6, 88, 78, 150], [-2, 196, 132, 158], [1, 246, 196, 160], [8, 214, 231, 243], [25, 229, 240, 248]];
function skyColour(h) {
  const above = SKY.findIndex((s) => s[0] > h), i = above < 0 ? SKY.length - 2 : Math.max(0, above - 1);
  const [a, b] = [SKY[i], SKY[i + 1]], t = Math.max(0, Math.min(1, (h - a[0]) / (b[0] - a[0])));
  return [1, 2, 3].map((k) => Math.round(a[k] + (b[k] - a[k]) * t));
}
/** A round step that gives about `want` parts. */
function nice(range, want, steps) {
  const all = steps ?? [1, 2, 5, 10, 20, 50, 100, 200, 250, 500, 1000, 2000];
  return all.find((s) => range / s <= want) ?? all.at(-1);
}

const f = (v) => v.toFixed(1);

export function profileBox(width) {
  const small = width < 600;
  return { width, small, left: small ? 38 : 48, right: small ? 14 : 30, top: 26, plot: small ? 210 : 310, get inner() { return this.width - this.left - this.right; } };
}
/** The heights shown, with room above for the names of the tops, and where each one is drawn. */
export function heights(course, { top, plot }) {
  const low = Math.min(...course.ele), high = Math.max(...course.ele), range = Math.max(100, high - low);
  const floor = low - range * 0.12, roof = high + range * 0.17;
  return { low, high, range, floor, roof, y: (e) => top + plot - ((e - floor) / (roof - floor)) * plot };
}
/** Draws parts of the ground: the line of the profile, and the area under it. */
function ground(course, x, y, base, inner) {
  const n = Math.min(course.count, Math.round(inner));
  const line = (from, to) => {
    const parts = Math.max(2, Math.ceil(((to - from) / course.distance) * n));
    return Array.from({ length: parts + 1 }, (_, i) => { const d = from + ((to - from) * i) / parts; return `${f(x(d))} ${f(y(course.eleAt(d)))}`; }).join('L');
  };
  return { line, area: (from, to) => `M${f(x(from))} ${f(base)}L${line(from, to)}L${f(x(to))} ${f(base)}Z` };
}
/** The highest tops whose labels fit without touching: [{ x, y, text, at }]. */
function topLabels(m, x, y, wide, left, right) {
  const out = [];
  for (const { at, ele } of m.tops) {
    const px = Math.max(left + wide / 2, Math.min(right - wide / 2, x(at)));
    if (out.every((o) => Math.abs(o.x - px) > wide + 6)) out.push({ x: px, y: y(ele) - 9, text: `${Math.round(ele)} m`, at });
  }
  return out;
}
const kmMarks = (distance, want) => {
  const step = nice(distance / 1000, want), out = [];
  for (let k = 0; k * 1000 <= distance; k += step) out.push(k);
  return out;
};

export function profile(m, width) {
  const box = profileBox(width), { left, top, plot, inner, small } = box, { course, sim, names, slopes } = m;
  const { low, high, range, floor, roof, y } = heights(course, box);
  const x = (d) => left + (d / course.distance) * inner, base = top + plot, right = left + inner;
  const { line, area } = ground(course, x, y, base, inner);
  const sky = (d) => skyColour(sim.sun(sim.clockAt(d)));
  const stops = Array.from({ length: 61 }, (_, i) => html`<stop offset="${(i / 60).toFixed(4)}" stop-color="rgb(${sky((course.distance * i) / 60).join(' ')})"/>`);

  // Clock times along the top, where you are at each of them.
  const finish = sim.points.at(-1).likely, every = nice(finish / 3600, small ? 4 : 10, [0.5, 1, 2, 3, 4, 6, 12, 24]) * 3600;
  const times = [];
  const offset = (every - ((m.startMinute * 60) % every)) % every;
  for (let t = offset, i = 0; t < finish; t += every) {
    while (i < course.count && sim.clockAt(i * course.step) < t) i++;
    const at = x(i * course.step);
    if (at > left + 16 && at < width - 24 && (!times.length || at - times.at(-1).at > 44)) times.push({ at, text: m.clock(t) });
  }
  const eleStep = nice(range, small ? 3 : 5), eles = [];
  for (let e = Math.ceil(floor / eleStep) * eleStep; e < roof; e += eleStep) eles.push(e);

  // Under the profile: a numbered dot for each place, its name and time, and the figures of the section between two dots.
  const last = sim.points.length - 1, rowEnd = [-99, -99], dots = base + 42;
  const spots = sim.points.map((p, i) => {
    const at = x(p.at), row = at - rowEnd[0] < 22 && i !== last ? 1 : 0;
    rowEnd[row] = at;
    return { at, row, y: dots + row * 23, text: i === 0 ? 'S' : i === last ? 'F' : i };
  });
  const under = dots + (spots.some((s) => s.row) ? 23 : 0), wide = (text) => String(text).length * 6.9;
  const room = small ? 0 : width - 2, lastWide = Math.max(wide(names[last]), 60);
  let edge = 0;
  const marks = sim.points.map((p, i) => {
    const { at, row, y: dot, text } = spots[i], w = Math.max(wide(names[i]), i ? 58 : 34);
    const mid = i === last ? Math.min(at, room - lastWide / 2) : Math.max(at, w / 2);
    const fits = !small && mid - w / 2 >= edge && (i === last || mid + w / 2 < room - lastWide - 8);
    if (fits) edge = mid + w / 2 + 10;
    const s = sim.sections[i], gap = i < last ? spots[i + 1].at - at - 28 : 0, middle = i < last ? (at + spots[i + 1].at) / 2 : 0;
    const flat = !small && s && !row && !spots[i + 1].row;
    return html`<g>${i > 0 && i < last && html`<line class="post" x1="${f(at)}" x2="${f(at)}" y1="${f(y(course.eleAt(p.at)))}" y2="${f(base)}"/>`}
      <circle class="dot" cx="${f(at)}" cy="${dot}" r="10"/><text class="num" x="${f(at)}" y="${dot + 4}">${text}</text>
      ${flat && gap > 48 && html`<text class="leg mid" x="${f(middle)}" y="${dots - 2}">${km(s.distance)} km</text>
        <text class="tick mid" x="${f(middle)}" y="${dots + 13}">${gap > 104 ? `+${Math.round(s.up)} −${Math.round(s.down)} m` : `+${Math.round(s.up)} m`}</text>`}
      ${fits && html`<text class="name" x="${f(mid)}" y="${under + 30}">${names[i]}</text><text class="tick mid" x="${f(mid)}" y="${under + 46}">${m.when(p.likely)}</text>`}</g>`;
  });
  const height = under + (small ? 16 : 54);
  return html`<svg id="profile" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" tabindex="0" role="img"
      aria-label="Race profile: ${km(course.distance)} km, ${Math.round(low)} to ${Math.round(high)} m. Use the arrow keys to read it.">
    <defs><linearGradient id="sky">${stops}</linearGradient></defs>
    <rect x="${left}" y="${top}" width="${inner}" height="${plot}" fill="url(#sky)"/>
    ${eles.map((e) => html`<line class="grid" x1="${left}" x2="${right}" y1="${f(y(e))}" y2="${f(y(e))}"/><text class="tick end" x="${left - 6}" y="${f(y(e) + 4)}">${e}</text>`)}
    <path class="land" d="${area(0, course.distance)}"/>
    ${m.steep.filter((s) => s.level).map((s) => html`<path class="steep s${s.level}" d="${area(s.from, s.to)}"/>`)}
    ${slopes.filter((s) => s.level).map((s) => html`<path class="rough" d="${area(s.from, s.to)}"/>`)}
    <path class="edge" d="M${line(0, course.distance)}"/>
    ${m.slow.map((s) => html`<path class="slow" d="M${line(s.from, s.to)}"/>`)}
    ${topLabels(m, x, y, 46, left, right).map((t) => { const [r, g, b] = sky(t.at); return html`<text class="top ${r * 0.3 + g * 0.6 + b * 0.1 > 150 ? 'day' : 'night'}" x="${f(t.x)}" y="${f(t.y)}">${t.text}</text>`; })}
    ${times.map((t) => html`<line class="hour" x1="${f(t.at)}" x2="${f(t.at)}" y1="${top - 5}" y2="${top}"/><text class="tick mid" x="${f(t.at)}" y="${top - 10}">${t.text}</text>`)}
    ${kmMarks(course.distance, small ? 5 : 11).map((k, i) => html`<text class="tick mid" x="${f(x(k * 1000))}" y="${base + 16}">${k}${i ? '' : ' km'}</text>`)}
    ${marks}
    <g class="cross" id="cross" visibility="hidden"><line y1="${top}" y2="${base}"/><circle r="5"/></g></svg>`;
}

/**
 * The profile for the cards: black, white and greys, so that any printer can do it. Night is a grey sky, steeper
 * climbs are darker, rough descents are striped. `width` is in units of about a quarter of a millimetre.
 */
export function paperProfile(m, width, id) {
  const box = { left: 2, top: 9, plot: width > 500 ? 130 : 84 }, inner = width - 4, base = box.top + box.plot, { course, sim } = m;
  const { y } = heights(course, box), x = (d) => box.left + (d / course.distance) * inner, last = sim.points.length - 1;
  const { line, area } = ground(course, x, y, base, inner), nights = [];
  for (let i = 0; i < 200; i++) {
    const from = (course.distance * i) / 200, to = (course.distance * (i + 1)) / 200;
    if (sim.darkAt(sim.clockAt((from + to) / 2)) <= 0.5) continue;
    if (nights.length && Math.abs(nights.at(-1).to - from) < 1) nights.at(-1).to = to; else nights.push({ from, to });
  }
  let before = -99, up = 0, rows = 0;
  const spots = sim.points.slice(1, -1).map((p, i) => {
    const at = x(p.at); up = at - before < 15 ? 1 - up : 0; before = at; rows = Math.max(rows, up);
    return html`<line class="p-post" x1="${f(at)}" x2="${f(at)}" y1="${f(y(course.eleAt(p.at)))}" y2="${base + 12 + up * 14}"/><circle class="p-dot" cx="${f(at)}" cy="${base + 20 + up * 14}" r="6.5"/><text class="p-num" x="${f(at)}" y="${base + 23 + up * 14}">${i + 1}</text>`;
  });
  const height = base + 30 + rows * 14;
  return html`<svg class="paper-profile" viewBox="0 0 ${width} ${height}" role="img" aria-label="Race profile">
    <defs><pattern id="${id}" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="4" fill="#fff"/><rect width="2" height="4" fill="#000"/></pattern></defs>
    ${nights.map((n) => html`<rect class="p-night" x="${f(x(n.from))}" y="0" width="${f(x(n.to) - x(n.from))}" height="${base}"/>`)}
    <path class="p-land" d="${area(0, course.distance)}"/>
    ${m.steep.filter((s) => s.level > 1).map((s) => html`<path class="p-steep s${s.level}" d="${area(s.from, s.to)}"/>`)}
    ${m.slopes.filter((s) => s.level).map((s) => html`<path fill="url(#${id})" d="${area(s.from, s.to)}"/>`)}
    <path class="p-edge" d="M${line(0, course.distance)}"/>${m.slow.map((s) => html`<path class="p-edge p-slow" d="M${line(s.from, s.to)}"/>`)}<line class="p-base" x1="${box.left}" x2="${box.left + inner}" y1="${base}" y2="${base}"/>
    ${topLabels(m, x, y, 34, box.left, box.left + inner).map((t) => html`<text class="p-top" x="${f(t.x)}" y="${f(t.y + 4)}">${t.text}</text>`)}
    ${spots}
    ${last > 1 && x(sim.points[1].at) < 36 ? '' : html`<text x="${box.left}" y="${base + 23}">Start</text>`}
    ${last > 1 && before > box.left + inner - 48 ? '' : html`<text class="end" x="${box.left + inner}" y="${base + 23}">${km(sim.points[last].at)} km</text>`}</svg>`;
}

export const CURVE = { left: 46, right: 14, top: 12, plot: 230 };
export function curveScale(m, width) {
  const { left, right, top, plot } = CURVE, top30 = Math.max(...m.runner.curve) * 1.08;
  const fast = Math.min(...m.runner.curve) * 0.7;
  return {
    x: (g) => left + ((g + 32) / 64) * (width - left - right), g: (px) => ((px - left) / (width - left - right)) * 64 - 32,
    y: (s) => top + plot - ((Math.min(top30, s) - fast) / (top30 - fast)) * plot, slowest: top30, fast,
  };
}
export function curveChart(m, width) {
  const { x, y, slowest, fast } = curveScale(m, width), { left, right, top, plot } = CURVE, base = top + plot;
  const line = Array.from({ length: 121 }, (_, i) => { const g = -30 + i / 2; return `${f(x(g))} ${f(y(paceAt(m.runner.curve, g)))}`; }).join('L');
  const step = nice((slowest - fast) / 60, 5, [1, 2, 5, 10, 20, 50]) * 60, lines = [];
  for (let s = Math.ceil(fast / step) * step; s < slowest; s += step) lines.push(s);
  const all = m.runner.runs.filter((r) => r.on).flatMap((r) => r.pieces), skip = Math.max(1, Math.ceil(all.length / 500));
  const dots = all.filter((p, i) => i % skip === 0 && Math.abs(p[0]) <= 31 && p[1] < slowest && p[1] > fast);
  return html`<svg id="curve" viewBox="0 0 ${width} ${base + 40}" width="${width}" height="${base + 40}" tabindex="0" role="img" aria-label="Your pace at each gradient. The same values are in the fields below.">
    ${lines.map((s) => html`<line class="grid" x1="${left}" x2="${width - right}" y1="${f(y(s))}" y2="${f(y(s))}"/><text class="tick end" x="${left - 6}" y="${f(y(s) + 4)}">${pace(s)}</text>`)}
    ${[-30, -20, -10, 0, 10, 20, 30].map((g) => html`<text class="tick mid" x="${f(x(g))}" y="${base + 18}">${g > 0 ? '+' : ''}${g}%</text>`)}
    <text class="tick" x="${left}" y="${base + 36}">Downhill</text><text class="tick end" x="${width - right}" y="${base + 36}">Uphill</text>
    ${dots.map((p) => html`<circle class="piece" cx="${f(x(p[0]))}" cy="${f(y(p[1]))}" r="2.5"/>`)}
    <path class="curve" d="M${line}"/>
    ${GRADES.map((g, i) => html`<circle class="knot" cx="${f(x(g))}" cy="${f(y(m.runner.curve[i]))}" r="4.5"/>`)}
    <g class="cross" id="curve-cross" visibility="hidden"><line y1="${top}" y2="${base}"/><circle r="5"/></g></svg>`;
}
