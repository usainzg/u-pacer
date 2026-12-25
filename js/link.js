// The whole plan inside a link, to open on another phone. The part after # is never sent to the server.
// The course goes as its height profile, with only a rough position, so that the link is short enough for a message.

const FINE = 10; // metres between the heights looked at
const OFF = 1; // metres a height may be off
const TALL = 5; // heights are written in fifths of a metre
const WIDE = 1000; // positions in thousandths of a degree: enough to know when it gets dark
const BAD = () => { throw new Error('This link is not complete. Ask for it again, or for the plan as a file.'); };

async function pipe(bytes, transform) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(transform)).arrayBuffer());
}

/** Whole numbers as text, small ones in one character, like Google's encoded lines. The same as in u-planner. */
function toText(numbers) {
  let out = '';
  for (const n of numbers) {
    let v = n < 0 ? -2 * n - 1 : 2 * n;
    for (; v >= 32; v = Math.floor(v / 32)) out += String.fromCharCode((v % 32) + 95);
    out += String.fromCharCode(v + 63);
  }
  return out;
}
function fromText(line) {
  const out = [];
  for (let i = 0, value = 0, unit = 1; i < line.length; i++) {
    const v = line.charCodeAt(i) - 63;
    if (!(v >= 0 && v < 64)) BAD();
    value += (v % 32) * unit;
    unit *= 32;
    if (v < 32) { out.push(value % 2 ? -(value + 1) / 2 : value / 2); value = 0; unit = 1; }
  }
  return out;
}

/** The heights that matter: between two of them, a straight line is never more than OFF metres wrong. */
function corners(heights) {
  const keep = new Set([0, heights.length - 1]), todo = [[0, heights.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop();
    let worst = OFF, at = -1;
    for (let i = a + 1; i < b; i++) {
      const off = Math.abs(heights[i] - (heights[a] + ((heights[b] - heights[a]) * (i - a)) / (b - a)));
      if (off > worst) { worst = off; at = i; }
    }
    if (at > 0) { keep.add(at); todo.push([a, at], [at, b]); }
  }
  return [...keep].sort((a, b) => a - b);
}

/** Each point as the difference from the one before: distance in metres, height, and position. */
export function packCourse(course) {
  const n = Math.max(1, Math.round(course.distance / FINE)), step = course.distance / n;
  let k = 0, last = [0, 0, 0, 0];
  return toText(corners(Array.from({ length: n + 1 }, (_, i) => course.eleAt(i * step))).flatMap((i) => {
    const d = i * step;
    while (k + 1 < course.cum.length && course.cum[k + 1] <= d) k++;
    const [x, y] = course.points[k], now = [Math.round(d), Math.round(course.eleAt(d) * TALL), Math.round(x * WIDE), Math.round(y * WIDE)];
    const out = now.map((v, j) => v - last[j]);
    last = now;
    return out;
  }));
}
/** Points as [lng, lat, height, distance], for measure(). */
export function unpackCourse(text, hasEle = true) {
  const numbers = fromText(String(text)), points = [];
  if (numbers.length < 8 || numbers.length % 4) BAD();
  for (let i = 0, now = [0, 0, 0, 0]; i < numbers.length; i += 4) {
    now = now.map((v, j) => v + numbers[i + j]);
    points.push([now[2] / WIDE, now[3] / WIDE, hasEle ? now[1] / TALL : null, now[0]]);
  }
  return points;
}

/** The plan as the text after #plan=. Recorded runs stay out: only the pace learned from them goes along. */
export async function packPlan(state, course) {
  const { points, actual, sample, ...race } = state.race, { runs, metres, ...runner } = state.runner;
  const text = JSON.stringify({ v: 1, line: packCourse(course), flat: !course.hasEle, race, runner, fuel: state.fuel });
  const bytes = await pipe(new TextEncoder().encode(text), new CompressionStream('deflate-raw'));
  let raw = '';
  for (const b of bytes) raw += String.fromCharCode(b);
  return btoa(raw).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
/** A plan for clean() in store.js, which checks every value: links can come from anyone. */
export async function unpackPlan(packed) {
  let d;
  try {
    const raw = atob(packed.replaceAll('-', '+').replaceAll('_', '/'));
    d = JSON.parse(new TextDecoder().decode(await pipe(Uint8Array.from(raw, (c) => c.charCodeAt(0)), new DecompressionStream('deflate-raw'))));
  } catch { BAD(); }
  if (d?.v !== 1 || typeof d.race !== 'object') BAD();
  return { race: { ...d.race, points: unpackCourse(d.line, !d.flat) }, runner: d.runner, fuel: d.fuel };
}
