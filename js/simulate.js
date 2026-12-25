// Runs the race: once as expected, and many times with things going better or worse.
import { ROUGH, between } from './course.js';
import { paceAt, tired } from './pace.js';
import { darkness, sunHeight } from './sun.js';

const TIMES = 500; // races run for the best and worst times
export const BEST = 0.1, WORST = 0.9; // 1 race in 10 is faster than "best", 1 in 10 slower than "worst"
const SHAKY = 0.08; // how far the time of one hour can be off without it saying anything about your day
const SLOT = 300; // seconds between looks at the sun
const LONGEST = 200 * 3600;

/** Always the same random numbers, so the times change only when the plan does. */
function dice(seed) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
}

const pick = (sorted, share) => {
  const x = share * (sorted.length - 1), i = Math.floor(x);
  return sorted[i] + ((sorted[i + 1] ?? sorted[i]) - sorted[i]) * (x - i);
};

/**
 * course: from measure(). slopes: descents with { from, to, level }. start: UTC ms.
 * stops: [{ at, stop, cutoff }] in order, with `at` in metres and the rest in seconds.
 * startMinute: clock time of the start, in minutes. limit: cut-off at the finish, in seconds, or null.
 * real: seconds at which each stop, and last the finish, was really reached; null where not yet.
 * slow: ground slower than its gradient, [{ from, to, percent }]. heat: % slower from 12:00 to 18:00.
 * runner: { curve, effort %, fade % per hour, nightFlat %, nightDown %, swing % }.
 *
 * goal: seconds to finish in, or null. With a goal every step is made faster or slower by the same share, and the result
 * has goal: { push, chance, reached }: 0.05 is 5% slower than your own pace, `chance` how often your own pace is enough.
 *
 * only: 'goal' works out just that, without the chance, which is much faster.
 *
 * Gives { points, sections, clockAt, darkAt, goal }. points[0] is the start and the last is the finish, each with
 * { at, best, likely, worst, leave, chance }: seconds since the start, `leave` after the likely stop, and
 * `chance` the share of races inside the cut-off. sections[i] runs from points[i] to points[i + 1], with
 * { distance, up, down, best, likely, worst, dark, mayBeDark, heat }, in seconds on the move.
 */
export function simulate(course, slopes, stops, runner, start, { startMinute = 0, limit = null, goal = null, real = [], slow = [], heat = 0, only = null } = {}) {
  const { count, step, grade } = course;
  const plain = new Float64Array(count), rough = new Float64Array(count), night = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    plain[i] = (step / 1000) * paceAt(runner.curve, grade[i]) * (1 + runner.effort / 100);
    // Dark matters most downhill, and half as much on climbs, where you walk anyway.
    night[i] = (grade[i] < -3 ? runner.nightDown : grade[i] > 8 ? runner.nightFlat / 2 : runner.nightFlat) / 100;
  }
  for (const s of slow) {
    for (let i = Math.floor(s.from / step); i < Math.min(count, s.to / step); i++) plain[i] *= 1 + s.percent / 100;
  }
  for (const s of slopes) {
    for (let i = Math.floor(s.from / step); i < Math.min(count, s.to / step); i++) if (grade[i] < -3) rough[i] = ROUGH[s.level].slow;
  }
  const middle = course.points[course.points.length >> 1], sky = [];
  const darkAt = (t) => {
    const k = Math.min(LONGEST / SLOT, Math.max(0, Math.round(t / SLOT)));
    return (sky[k] ??= darkness(sunHeight(start + k * SLOT * 1000, middle[0], middle[1])));
  };
  const places = [...stops, { at: course.distance, stop: 0, cutoff: limit }];

  const hot = (t) => { const hour = ((startMinute + t / 60) % 1440) / 60; return hour >= 12 && hour < 18; };

  /** One race. Where you have really been, the clock is set to the real time; `asIs` leaves that out. */
  const race = (luck, clocks, asIs = false) => {
    const arrive = [], fade = (runner.fade / 100) * luck.fade;
    let t = 0, moving = 0, next = 0;
    if (clocks) clocks[0] = 0;
    for (let i = 0; i < count; i++) {
      const dt = plain[i] * luck.pace * luck.section[next] * tired(fade, moving / 3600)
        * (1 + rough[i] * luck.rough) * (1 + night[i] * luck.night * darkAt(t)) * (heat && hot(t) ? 1 + heat / 100 : 1);
      const end = (i + 1) * step;
      let paused = 0;
      while (next < places.length - 1 && places[next].at <= end) {
        const guess = t + paused + dt * Math.max(0, (places[next].at - i * step) / step), here = asIs ? guess : real[next] ?? guess;
        arrive.push(here);
        paused += here - guess; moving = Math.max(0, moving + here - guess);
        paused += places[next].stop * luck.stop;
        next++;
      }
      t += dt + paused; moving += dt;
      if (clocks) clocks[i + 1] = t;
    }
    arrive.push(asIs ? t : real[places.length - 1] ?? t);
    return arrive;
  };
  const even = { pace: 1, fade: 1, rough: 1, night: 1, stop: 1, section: places.map(() => 1) };
  let swing = runner.swing / 100;
  const known = places.findLastIndex((_, i) => real[i] != null);
  if (known >= 0) {
    // How the race is going says something about your day: more the longer you have run, less the surer you were before.
    const own = race(even, null, true)[known], noise = SHAKY / Math.sqrt(Math.max(0.25, real[known] / 3600));
    const trust = swing ** 2 / (swing ** 2 + noise ** 2);
    even.pace = Math.exp(trust * Math.max(-0.7, Math.min(0.7, Math.log(real[known] / own))));
    swing *= Math.sqrt(1 - trust);
  }
  /** Runs the race many times: when each place is reached, and how long each section takes. */
  const often = () => {
    const roll = dice(20260), arrivals = places.map(() => []), lengths = places.map(() => []);
    for (let n = 0; n < TIMES; n++) {
      const about = (spread) => Math.exp(roll() * spread);
      const luck = {
        pace: even.pace * about(swing), fade: about(0.45), rough: about(0.35), night: about(0.35), stop: about(0.35),
        section: places.map(() => about(0.03)),
      };
      const arrive = race(luck);
      arrive.forEach((t, i) => {
        arrivals[i].push(t);
        lengths[i].push(t - (i ? arrive[i - 1] + places[i - 1].stop * luck.stop : 0));
      });
    }
    return { arrivals, lengths };
  };

  let aim = null;
  if (goal) {
    const chance = only ? null : often().arrivals.at(-1).filter((t) => t <= goal).length / TIMES;
    let low = 0.3, high = 4;
    for (let n = 0; n < 30; n++) {
      const mid = (low + high) / 2;
      if (race({ ...even, pace: mid }).at(-1) > goal) high = mid; else low = mid;
    }
    const push = (low + high) / 2;
    for (let i = 0; i < count; i++) plain[i] *= push;
    even.pace = 1;
    aim = { push: push - 1, chance, reached: push > 0.31 && push < 3.99 };
    if (only) return { goal: aim };
  }
  const clocks = new Float64Array(count + 1), likely = race(even, clocks), { arrivals, lengths } = often();
  const range = (all, middleValue) => {
    const sorted = [...all].sort((a, b) => a - b);
    return { best: Math.min(middleValue, pick(sorted, BEST)), likely: middleValue, worst: Math.max(middleValue, pick(sorted, WORST)) };
  };
  const points = [{ at: 0, best: 0, likely: 0, worst: 0, leave: 0, chance: null }];
  places.forEach((p, i) => points.push({
    at: p.at, ...range(arrivals[i], likely[i]), leave: likely[i] + p.stop,
    chance: p.cutoff ? arrivals[i].filter((t) => t <= p.cutoff).length / TIMES : null,
  }));
  const sections = places.map((p, i) => {
    const a = points[i], b = points[i + 1], every = 60;
    let dark = 0, heated = 0, all = 0, mayBeDark = false;
    for (let t = a.leave; t < b.likely; t += every) {
      all++; dark += darkAt(t) > 0.5 ? 1 : 0; heated += hot(t) ? 1 : 0;
    }
    for (let t = a.best + a.leave - a.likely; t <= b.worst; t += SLOT) if (darkAt(t) > 0.5) { mayBeDark = true; break; }
    return {
      distance: b.at - a.at, ...between(course, a.at, b.at), ...range(lengths[i], Math.max(0, b.likely - a.leave)),
      dark: all ? (dark / all) * (b.likely - a.leave) : 0, mayBeDark, heat: all ? heated / all : 0,
    };
  });
  const clockAt = (d) => {
    const x = Math.max(0, Math.min(count, d / step)), i = Math.min(count - 1, Math.floor(x));
    return clocks[i] + (clocks[i + 1] - clocks[i]) * (x - i);
  };
  return { points, sections, clockAt, darkAt, goal: aim, sun: (t) => sunHeight(start + t * 1000, middle[0], middle[1]) };
}
