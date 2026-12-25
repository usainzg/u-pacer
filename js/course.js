// Measures a line: distance, smoothed elevation, gradients, climbs, descents and where places lie on it.
const FINE = 10; // metres between the points used for smoothing
const BLUR = 3; // fine points averaged each way: about 60 m, as in u-planner
export const STEP = 50; // metres, about, between the points used for timing
const RAD = Math.PI / 180;

export function metres(a, b) {
  const s = Math.sin(((b[1] - a[1]) * RAD) / 2) ** 2
    + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(((b[0] - a[0]) * RAD) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Total climb and drop, ignoring wobbles smaller than `least` metres. */
export function climb(ele, least = 4) {
  let up = 0, down = 0, top = ele[0], low = ele[0], ref = ele[0], dir = 0;
  for (const e of ele) {
    top = Math.max(top, e); low = Math.min(low, e);
    if (dir >= 0 && top - e >= least) { if (dir) up += top - ref; else up += top - ele[0]; dir = -1; ref = top; low = e; }
    else if (dir <= 0 && e - low >= least) { if (dir) down += ref - low; else down += ele[0] - low; dir = 1; ref = low; top = e; }
  }
  if (dir > 0) up += top - ref;
  if (dir < 0) down += ref - low;
  return { up, down };
}

/** Fills gaps in the elevation from the points either side. Null when there is none at all. */
function filled(ele, cum) {
  const known = ele.flatMap((e, i) => (e === null ? [] : [i]));
  if (!known.length) return null;
  let k = 0;
  return ele.map((e, i) => {
    if (e !== null) return e;
    while (k < known.length && known[k] < i) k++;
    const a = known[k - 1], b = known[k];
    if (a === undefined) return ele[b];
    if (b === undefined) return ele[a];
    return ele[a] + ((ele[b] - ele[a]) * (cum[i] - cum[a])) / (cum[b] - cum[a] || 1);
  });
}

/** A function giving ys at any x, by straight lines between the known points. xs must rise. */
export function along(xs, ys) {
  return (x) => {
    let lo = 0, hi = xs.length - 1;
    if (x <= xs[0]) return ys[0];
    if (x >= xs[hi]) return ys[hi];
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] <= x) lo = mid; else hi = mid; }
    return ys[lo] + ((ys[hi] - ys[lo]) * (x - xs[lo])) / (xs[hi] - xs[lo] || 1);
  };
}

/**
 * points: [lng, lat, ele|null], and in a plan from a link also the distance there, as the line itself is only rough
 * (`rough` is then true). Gives { distance, step, count, ele, grade, hasEle, eleAt, up, down, cum, points }.
 * `ele` has count + 1 heights; `grade` has the gradient in % of each step, measured over 100 m.
 */
export function measure(points) {
  const known = points[0].length > 3, cum = known ? points.map((p) => p[3]) : [0];
  if (!known) for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + metres(points[i - 1], points[i]));
  const distance = cum.at(-1);
  const raw = filled(points.map((p) => p[2]), cum), hasEle = raw !== null;
  const rawAt = hasEle ? along(cum, raw) : () => 0;
  const fineCount = Math.max(1, Math.round(distance / FINE)), fine = distance / fineCount;
  const rough = Array.from({ length: fineCount + 1 }, (_, i) => rawAt(i * fine));
  const sums = [0];
  for (const e of rough) sums.push(sums.at(-1) + e);
  const smooth = rough.map((_, i) => {
    const r = Math.min(BLUR, i, fineCount - i); // keeps the start and finish heights as they are
    return (sums[i + r + 1] - sums[i - r]) / (2 * r + 1);
  });
  const eleAt = (d) => {
    const x = Math.max(0, Math.min(fineCount, d / fine)), i = Math.min(fineCount - 1, Math.floor(x));
    return smooth[i] + (smooth[i + 1] - smooth[i]) * (x - i);
  };
  const count = Math.max(1, Math.round(distance / STEP)), step = distance / count;
  const ele = Array.from({ length: count + 1 }, (_, i) => eleAt(i * step));
  const grade = Array.from({ length: count }, (_, i) => {
    const mid = (i + 0.5) * step, a = Math.max(0, mid - 50), b = Math.min(distance, mid + 50);
    return b > a ? ((eleAt(b) - eleAt(a)) / (b - a)) * 100 : 0;
  });
  return { distance, step, count, ele, grade, hasEle, eleAt, ...climb(smooth), cum, points, rough: known };
}

/** Climb and drop between two distances. */
export function between(course, from, to) {
  const n = Math.max(1, Math.round((to - from) / 20));
  return climb(Array.from({ length: n + 1 }, (_, i) => course.eleAt(from + ((to - from) * i) / n)));
}

/** Climbs by how steep they are: the least gradient of each level, in %. Level 0 is everything gentler, and downhill. */
export const STEEP = [6, 12, 18];

/** Cuts the course where the climbing gets steeper or gentler: [{ from, to, level }]. Parts are at least `least` metres long. */
export function steepness(course, least = 200) {
  const { count, step, distance } = course, parts = [];
  for (let i = 0; i < count; i++) {
    const mid = (i + 0.5) * step, a = Math.max(0, mid - 150), b = Math.min(distance, mid + 150);
    const grade = ((course.eleAt(b) - course.eleAt(a)) / (b - a)) * 100, level = STEEP.filter((g) => grade >= g).length;
    if (parts.at(-1)?.level === level) parts.at(-1).to = (i + 1) * step;
    else parts.push({ from: i * step, to: (i + 1) * step, level });
  }
  const out = [];
  for (const p of parts) {
    const last = out.at(-1);
    if (last && (p.level === last.level || p.to - p.from < least)) last.to = p.to;
    else out.push(p);
  }
  return out;
}

/** The tops worth naming, highest first: [{ at, ele }]. Each stands out by an eighth of the height range, or 40 m. */
export function summits(course) {
  const { ele, step } = course, least = Math.max(40, (Math.max(...ele) - Math.min(...ele)) / 8), out = [];
  let top = 0, low = 0, rising = true;
  for (let i = 1; i < ele.length; i++) {
    if (rising) {
      if (ele[i] > ele[top]) top = i;
      else if (ele[top] - ele[i] >= least) { if (top) out.push(top); rising = false; low = i; }
    } else if (ele[i] < ele[low]) low = i;
    else if (ele[i] - ele[low] >= least) { rising = true; top = i; }
  }
  if (rising && ele[top] - ele[low] >= least) out.push(top);
  return out.map((i) => ({ at: i * step, ele: ele[i] })).sort((a, b) => b.ele - a.ele);
}

const RISE = 30; // a rise smaller than this does not end a descent
const DROP = 100; // the least drop worth listing

/** The long descents: [{ id, from, to, drop, grade }], distances in metres. */
export function descents(course) {
  const { ele, step } = course, out = [];
  let top = 0, low = 0;
  const close = () => {
    const drop = ele[top] - ele[low];
    if (drop < DROP) return;
    // Flat ground at the top and in the valley is not part of the descent.
    let a = top, b = low;
    while (ele[a + 1] > ele[top] - drop * 0.02) a++;
    while (ele[b - 1] < ele[low] + drop * 0.02) b--;
    out.push({ id: `d${Math.round((a * step) / 100)}`, from: a * step, to: b * step, drop, grade: ((ele[b] - ele[a]) / ((b - a) * step)) * 100 });
  };
  for (let i = 1; i < ele.length; i++) {
    if (ele[i] <= ele[low]) low = i;
    if (ele[i] - ele[low] >= RISE) { close(); top = low = i; }
    else if (ele[i] >= ele[top]) { if (ele[top] - ele[low] >= DROP) close(); top = low = i; }
  }
  close();
  return out;
}

/** The long climbs: [{ from, to, gain, grade }]. A climb is a descent of the same line upside down. */
export const ascents = (course) =>
  descents({ ...course, ele: course.ele.map((e) => -e) }).map(({ from, to, drop, grade }) => ({ from, to, gain: drop, grade: -grade }));

/** How rough a descent is. `slow` is the extra time compared with the descents in your own runs. */
export const ROUGH = [
  { name: 'Like my runs', slow: 0 },
  { name: 'Rocky', slow: 0.15 },
  { name: 'Technical', slow: 0.3 },
  { name: 'Very technical', slow: 0.5 },
];
/** A first guess from steepness alone. A GPX file says nothing about the ground. */
export const guessRough = (grade) => (grade <= -25 ? 2 : grade <= -17 ? 1 : 0);

const REACH = 500; // metres from the line within which a place belongs to the race
const AGAIN = 60; // metres, for a place that the line passes more than once

/** Distances along the line where it passes a place. Empty when the place is not on the course. */
export function passes(course, place) {
  const { points, cum } = course, kx = Math.cos(place.lat * RAD) * 111195, ky = 111195, spots = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const ax = (points[i][0] - place.lng) * kx, ay = (points[i][1] - place.lat) * ky;
    const bx = (points[i + 1][0] - place.lng) * kx, by = (points[i + 1][1] - place.lat) * ky;
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    spots.push({ off: Math.hypot(ax + t * dx, ay + t * dy), at: cum[i] + t * (cum[i + 1] - cum[i]) });
  }
  const out = [];
  for (const s of spots.sort((a, b) => a.off - b.off)) {
    if (s.off > (out.length ? AGAIN : REACH)) break;
    if (out.every((at) => Math.abs(at - s.at) > 1000)) out.push(s.at);
  }
  return out.sort((a, b) => a - b);
}
