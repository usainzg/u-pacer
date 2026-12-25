// Your pace at each gradient: the built-in estimate, and what your own recorded runs say.
import { along, measure } from './course.js';

export const GRADES = [-30, -20, -10, -5, 0, 5, 10, 20, 30]; // %

/**
 * An estimate from flat pace alone: the energy cost of running on a slope (Minetti et al., 2002), with a
 * floor downhill because nobody descends a trail as fast as the energy cost suggests.
 */
export function estimate(flat) {
  return GRADES.map((percent) => {
    const g = percent / 100;
    if (g < -0.15) return Math.round(flat * (0.9 + (-g - 0.15) * 3));
    const cost = 155.4 * g ** 5 - 30.4 * g ** 4 - 43.3 * g ** 3 + 46.3 * g ** 2 + 19.5 * g + 3.6;
    return Math.round(flat * Math.max(0.9, cost / 3.6));
  });
}

/** How much each of the paces counts at a gradient. Past the ends, vertical speed stays constant. */
export function shares(grade) {
  const g = Math.max(-60, Math.min(60, grade)), out = GRADES.map(() => 0), last = GRADES.length - 1;
  if (g <= GRADES[0]) out[0] = g / GRADES[0];
  else if (g >= GRADES[last]) out[last] = g / GRADES[last];
  else {
    const i = GRADES.findIndex((v) => v > g) - 1, t = (g - GRADES[i]) / (GRADES[i + 1] - GRADES[i]);
    out[i] = 1 - t; out[i + 1] = t;
  }
  return out;
}
const mix = (share, curve) => share.reduce((t, s, i) => t + s * curve[i], 0);

/** Seconds per km at a gradient in %. */
export const paceAt = (curve, grade) => mix(shares(grade), curve);

const MOST = 0.8; // however long the race, tiredness makes you at most this much slower
/**
 * How many times longer a km takes after `hours` on the move. `rate` is the slowdown per hour (0.02 = 2%).
 * The first hour is free, then it grows by `rate` an hour and levels off in very long races.
 */
export const tired = (rate, hours) =>
  (hours <= 1 || rate <= 0 ? 1 : 1 + MOST * (1 - Math.exp((-rate * (hours - 1)) / MOST)));

const HOP = 5; // metres to move before a GPS point counts, so standing still is not distance
const STILL = 0.15; // m/s: slower than this is a stop

/** Cuts a recording into 50 m pieces of [gradient %, seconds per km, hours on the move]. */
export function piecesOf(recording) {
  const kept = [], moving = [0];
  let last = null;
  for (const [t, lng, lat, ele] of recording.points) {
    if (last) {
      const d = Math.hypot((lng - last[1]) * Math.cos(lat * Math.PI / 180), lat - last[2]) * 111195;
      if (d < HOP) continue;
      const dt = t - last[0];
      moving.push(moving.at(-1) + (d / dt < STILL ? d : dt));
    }
    last = [t, lng, lat, ele];
    kept.push([lng, lat, ele]);
  }
  if (kept.length < 2) return [];
  const line = measure(kept);
  if (!line.hasEle) return [];
  const timeAt = along(line.cum, moving), out = [];
  for (let i = 1; i + 1 < line.count; i++) {
    // Time over the same 100 m as the gradient.
    const mid = (i + 0.5) * line.step, s = (timeAt(mid + 50) - timeAt(mid - 50)) * 10;
    if (s > 120 && s < 6000) out.push([Math.round(line.grade[i] * 10) / 10, Math.round(s), Math.round(timeAt(mid) / 36) / 100]);
  }
  return out;
}

/** Solves a small set of linear equations with a symmetric matrix. */
function solve(A, b) {
  const M = A.map((r, i) => [...r, b[i]]), n = b.length, x = Array(n).fill(0);
  for (let i = 0; i < n; i++) for (let k = i + 1; k < n; k++) {
    const f = M[k][i] / M[i][i];
    for (let j = i; j <= n; j++) M[k][j] -= f * M[i][j];
  }
  for (let i = n - 1; i >= 0; i--) x[i] = (M[i][n] - x.reduce((t, v, j) => t + (j > i ? v * M[i][j] : 0), 0)) / M[i][i];
  return x;
}

const PIECE = 50; // metres
const LEAST = 3000; // metres on the move needed to say anything
export const LITTLE = 500; // metres near a gradient below which its pace is mostly an estimate
const LONG = 2.5; // hours a run must last to say something about tiredness
export const USUAL_FADE = 0.015;

function fitCurve(rows) {
  const total = rows.reduce((t, r) => t + r.pace, 0), base = estimate(400);
  const level = total / rows.reduce((t, r) => t + mix(r.share, base), 0);
  const usual = base.map((v) => v * level), pull = LITTLE / PIECE / 2;
  let x = usual;
  for (let round = 0; round < 8; round++) {
    // Where a gradient is missing from your runs, lean on the estimate at your own level.
    const A = usual.map((_, i) => usual.map((__, j) => (i === j ? pull : 0))), b = usual.map((v) => v * pull);
    for (const { pace, share } of rows) {
      const now = mix(share, x), weight = Math.min(1, (0.25 * now) / (Math.abs(pace - now) || 1)); // odd pieces count less
      share.forEach((si, i) => {
        if (!si) return;
        b[i] += weight * si * pace;
        share.forEach((sj, j) => { A[i][j] += weight * si * sj; });
      });
    }
    x = solve(A, b);
  }
  // The curve should give these runs the time they really took.
  const scale = total / rows.reduce((t, r) => t + mix(r.share, x), 0);
  return x.map((v) => Math.max(120, Math.min(7200, v * scale)));
}

/** Slowdown per hour, comparing each long run only with itself. Null when no run is long enough. */
function fitFade(runs, curve) {
  let top = 0, bottom = 0;
  for (const pieces of runs) {
    if (!pieces.length || pieces.at(-1)[2] < LONG) continue;
    const rows = pieces.map(([g, s, h]) => [Math.max(0, h - 1), Math.max(0.5, Math.min(2, s / paceAt(curve, g)))]);
    const mean = (k) => rows.reduce((t, r) => t + r[k], 0) / rows.length, mx = mean(0), my = mean(1);
    const sxx = rows.reduce((t, r) => t + (r[0] - mx) ** 2, 0), sxy = rows.reduce((t, r) => t + (r[0] - mx) * (r[1] - my), 0);
    const slope = sxy / sxx, start = my - slope * mx;
    if (start > 0) { top += (slope / start) * sxx; bottom += sxx; }
  }
  return bottom ? Math.max(0, Math.min(0.06, top / bottom)) : null;
}

/**
 * Learns from the pieces of several runs: { curve, metres, fade, distance }, or null when they say too little.
 * `metres` is how far you moved near each gradient. `fade` is null when no run is long enough to tell.
 */
export function learn(runs) {
  const pieces = runs.flat(), distance = pieces.length * PIECE;
  if (distance < LEAST) return null;
  const shared = pieces.map(([g]) => shares(g));
  let fade = null, curve;
  for (let round = 0; round < 4; round++) {
    curve = fitCurve(pieces.map(([, s, h], i) => ({ pace: s / tired(fade ?? USUAL_FADE, h), share: shared[i] })));
    fade = fitFade(runs, curve);
    if (fade === null) break;
  }
  return {
    curve: curve.map(Math.round), fade, distance,
    metres: GRADES.map((_, k) => Math.round(shared.reduce((t, s) => t + Math.min(1, s[k]), 0) * PIECE)),
  };
}
