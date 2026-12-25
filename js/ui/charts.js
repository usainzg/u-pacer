// The two charts: the race profile under the sky of the hour you pass, and your pace at each gradient.
import { GRADES, paceAt } from '../pace.js';
import { km, pace } from '../format.js';
import { html } from './dom.js';

const SKY = [[-12, 52, 54, 120], [-6, 88, 78, 150], [-2, 196, 132, 158], [1, 246, 196, 160], [8, 214, 231, 243], [25, 229, 240, 248]];
function skyColour(h) {
  const i = Math.max(0, Math.min(SKY.length - 2, SKY.findIndex((s) => s[0] > h) - 1 + (h >= 25 ? SKY.length : 0)));
  const [a, b] = [SKY[i], SKY[i + 1]], t = Math.max(0, Math.min(1, (h - a[0]) / (b[0] - a[0])));
  return `rgb(${[1, 2, 3].map((k) => Math.round(a[k] + (b[k] - a[k]) * t)).join(' ')})`;
}
/** A round step that gives about `want` parts. */
function nice(range, want, steps) {
  const all = steps ?? [1, 2, 5, 10, 20, 50, 100, 200, 250, 500, 1000, 2000];
  return all.find((s) => range / s <= want) ?? all.at(-1);
}

export function profileBox(width) {
  const small = width < 600;
  return { width, small, left: small ? 38 : 48, right: 12, top: 26, plot: small ? 170 : 250, get inner() { return this.width - this.left - this.right; } };
}

export function profile(m, width) {
  const box = profileBox(width), { left, top, plot, inner, small } = box, { course, sim, names, slopes } = m;
  const low = Math.min(...course.ele), high = Math.max(...course.ele), range = Math.max(100, high - low);
  const floor = low - range * 0.12, roof = high + range * 0.12;
  const x = (d) => left + (d / course.distance) * inner, y = (e) => top + plot - ((e - floor) / (roof - floor)) * plot;
  const n = Math.min(course.count, Math.round(inner)), f = (v) => v.toFixed(1);
  const path = (from, to) => {
    const parts = Math.max(2, Math.ceil(((to - from) / course.distance) * n));
    return Array.from({ length: parts + 1 }, (_, i) => { const d = from + ((to - from) * i) / parts; return `${f(x(d))} ${f(y(course.eleAt(d)))}`; }).join('L');
  };
  const base = top + plot, area = (from, to) => `M${f(x(from))} ${base}L${path(from, to)}L${f(x(to))} ${base}Z`;
  const stops = Array.from({ length: 61 }, (_, i) => html`<stop offset="${(i / 60).toFixed(4)}" stop-color="${skyColour(sim.sun(sim.clockAt((course.distance * i) / 60)))}"/>`);

  // Clock times along the top, where you are at each of them.
  const finish = sim.points.at(-1).likely, every = nice(finish / 3600, small ? 4 : 10, [0.5, 1, 2, 3, 4, 6, 12, 24]) * 3600;
  const times = [];
  const offset = (every - ((m.startMinute * 60) % every)) % every;
  for (let t = offset, i = 0; t < finish; t += every) {
    while (i < course.count && sim.clockAt(i * course.step) < t) i++;
    const at = x(i * course.step);
    if (at > left + 16 && at < width - 24 && (!times.length || at - times.at(-1).at > 44)) times.push({ at, text: m.clock(t) });
  }
  const kmStep = nice(course.distance / 1000, small ? 5 : 11), kms = [];
  for (let k = 0; k * 1000 <= course.distance; k += kmStep) kms.push(k);
  const eleStep = nice(range, small ? 3 : 5), eles = [];
  for (let e = Math.ceil(floor / eleStep) * eleStep; e < roof; e += eleStep) eles.push(e);

  // Names go under the profile where they fit; the number always shows.
  let edge = left - 10;
  const marks = sim.points.slice(1, -1).map((p, i) => {
    const at = x(p.at), wide = names[i + 1].length * 6.6;
    const fits = !small && at - wide / 2 > edge && at + wide / 2 < width - 4;
    if (fits) edge = at + wide / 2 + 10;
    return html`<g><line class="post" x1="${f(at)}" x2="${f(at)}" y1="${f(y(course.eleAt(p.at)))}" y2="${base + 28}"/>
      <circle class="dot" cx="${f(at)}" cy="${base + 36}" r="10"/><text class="num" x="${f(at)}" y="${base + 40}">${i + 1}</text>
      ${fits && html`<text class="name" x="${f(at)}" y="${base + 62}">${names[i + 1]}</text>`}</g>`;
  });
  const height = base + (small ? 50 : 70);
  return html`<svg id="profile" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" tabindex="0" role="img"
      aria-label="Race profile: ${km(course.distance)} km, ${Math.round(low)} to ${Math.round(high)} m. Use the arrow keys to read it.">
    <defs><linearGradient id="sky">${stops}</linearGradient></defs>
    <rect x="${left}" y="${top}" width="${inner}" height="${plot}" fill="url(#sky)"/>
    ${eles.map((e) => html`<line class="grid" x1="${left}" x2="${width - 12}" y1="${f(y(e))}" y2="${f(y(e))}"/><text class="tick end" x="${left - 6}" y="${f(y(e) + 4)}">${e}</text>`)}
    <path class="land" d="${area(0, course.distance)}"/>
    ${slopes.filter((s) => s.level).map((s) => html`<path class="rough r${s.level}" d="${area(s.from, s.to)}"/>`)}
    <path class="edge" d="M${path(0, course.distance)}"/>
    ${times.map((t) => html`<line class="hour" x1="${f(t.at)}" x2="${f(t.at)}" y1="${top - 5}" y2="${top}"/><text class="tick mid" x="${f(t.at)}" y="${top - 10}">${t.text}</text>`)}
    ${kms.map((k, i) => html`<text class="tick mid" x="${f(x(k * 1000))}" y="${base + 16}">${k}${i ? '' : ' km'}</text>`)}
    ${marks}
    <g class="cross" id="cross" visibility="hidden"><line y1="${top}" y2="${base}"/><circle r="5"/></g></svg>`;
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
  const { x, y, slowest, fast } = curveScale(m, width), { left, right, top, plot } = CURVE, base = top + plot, f = (v) => v.toFixed(1);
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
