import { ascents, between, climb, descents, measure, passes, steepness, summits } from '../js/course.js';
import { clock, moment, pace, parsePace, parseSpan, sinceStart, span } from '../js/format.js';
import { follow, timeAt } from '../js/follow.js';
import { planFuel } from '../js/fuel.js';
import { readRace } from '../js/gpx.js';
import { GRADES, estimate, learn, paceAt, piecesOf, shares, tired } from '../js/pace.js';
import { readRecording } from '../js/recording.js';
import { SAMPLE_STATIONS, sampleDate, samplePoints } from '../js/sample.js';
import { drop, everyRace, keep, take } from '../js/library.js';
import { packPlan, unpackPlan } from '../js/link.js';
import { readStations } from '../js/stations.js';
import { clean, fresh, loadGuest, saveGuest } from '../js/store.js';
import { crewText, watchGpx } from '../js/share.js';
import { simulate } from '../js/simulate.js';
import { darkness, sunHeight } from '../js/sun.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`.slice(0, 400)); };
const near = (a, b, tol, m = '') => { if (!(Math.abs(a - b) <= tol)) throw new Error(`${m} got ${a}, expected ${b} ± ${tol}`); };
const ok = (v, m) => { if (!v) throw new Error(m); };

/** A straight line north. profile: height in metres at a distance in metres. */
const line = (length, profile, step = 10) =>
  Array.from({ length: Math.round(length / step) + 1 }, (_, i) => [0, (i * step) / 111194.93, profile(i * step)]);
const RUNNER = { curve: estimate(360), effort: 0, fade: 0, nightFlat: 0, nightDown: 0, swing: 5 };
const NOON = Date.UTC(2027, 5, 19, 10), MIDNIGHT = Date.UTC(2027, 5, 19, 23);

// ---- text ----
test('times: written and read', () => {
  eq([span(0), span(3599), span(37 * 3600 + 300), span(-600)], ['0:00', '1:00', '37:05', '−0:10']);
  eq([parseSpan('6:30'), parseSpan('6h30'), parseSpan('6'), parseSpan(''), parseSpan('6:75')], [23400, 23400, 21600, null, null]);
  eq([pace(359.6), parsePace('6:30'), parsePace('6'), parsePace('1:00'), parsePace('x')], ['6:00', 390, 360, null, null]);
});
test('clock: race time zone, and the night the clocks change', () => {
  eq(moment('2027-06-19', '23:00', 'Europe/Madrid'), Date.UTC(2027, 5, 19, 21));
  eq(clock(Date.UTC(2027, 5, 19, 21), 'Europe/Madrid'), '23:00');
  const start = moment('2027-10-30', '22:00', 'Europe/Madrid');
  eq(clock(start + 8 * 3600000, 'Europe/Madrid'), '05:00');
});

// ---- course ----
test('climb: ignores wobble, counts real climbs', () => {
  eq(climb([0, 1, 0, 1, 0]), { up: 0, down: 0 });
  eq(climb([0, 100, 50, 150, 0]), { up: 200, down: 200 });
  eq(climb([100, 0, 50]), { up: 50, down: 100 });
});
test('measure: distance, climb and gradient', () => {
  const c = measure(line(10000, (d) => d * 0.1));
  near(c.distance, 10000, 1); near(c.up, 1000, 1); near(c.grade[100], 10, 0.01); near(c.grade[0], 10, 0.5);
});
test('measure: works without elevation, and fills gaps', () => {
  const flat = measure(line(1000, () => null));
  eq([flat.hasEle, flat.up], [false, 0]);
  near(measure(line(1000, (d) => (d > 200 && d < 800 ? null : d * 0.1))).eleAt(500), 50, 0.1);
});
test('descents: found with their steepness; a small rise does not split one', () => {
  const c = measure(line(6000, (d) => (d < 2000 ? d * 0.2 : d < 3000 ? 400 - (d - 2000) * 0.2 : d < 3100 ? 200 + (d - 3000) * 0.1 : Math.max(0, 210 - (d - 3100) * 0.2))));
  const found = descents(c);
  eq(found.length, 1); near(found[0].from, 2000, 80); near(found[0].drop, 400, 6); near(found[0].grade, -18, 1.5);
});
test('steepness: climbs by level, downhill and short bits left out', () => {
  const c = measure(line(6000, (d) => (d < 2000 ? 0 : d < 4000 ? (d - 2000) * 0.15 : 300 - (d - 4000) * 0.15)));
  const parts = steepness(c);
  eq(parts.at(0).from, 0); near(parts.at(-1).to, 6000, 1);
  parts.slice(1).forEach((p, i) => near(p.from, parts[i].to, 1e-6));
  const main = parts.find((p) => p.level === 2);
  near(main.from, 2100, 120); near(main.to, 3950, 120); eq(parts.at(-1).level, 0);
});
test('summits: the real tops, highest first, without small bumps', () => {
  const c = measure(line(9000, (d) => 400 + 300 * Math.sin(d / 900) + (d > 5000 ? 100 : 0) + 10 * Math.sin(d / 100)));
  const tops = summits(c);
  eq(tops.length, 2); ok(tops[0].ele > tops[1].ele && tops[0].at > 6000, 'order'); near(tops[1].at, 1414, 250);
  eq(summits(measure(line(3000, () => 100))), []);
});
test('passes: out and back goes by twice, a far place never', () => {
  const out = line(5000, () => 0), c = measure([...out, ...out.slice(0, -1).reverse()]);
  const at = passes(c, { lng: 0.0001, lat: 2000 / 111194.93 });
  eq(at.length, 2); near(at[0], 2000, 5); near(at[1], 8000, 5);
  eq(passes(c, { lng: 0.1, lat: 0 }), []);
});

// ---- gpx ----
test('gpx: line, name and stations; peaks are left out', () => {
  const race = readRace(`<gpx xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>File</name></metadata>
    <wpt lat="43" lon="-2"><name>Aid &amp; soup</name><type>Aid_station</type></wpt><wpt lat="43" lon="-2"><name>Top</name><type>Peak</type></wpt>
    <trk><name>My race</name><trkseg><trkpt lat="43" lon="-2"><ele>10</ele></trkpt><trkpt lat="43" lon="-2"><ele>10</ele></trkpt><trkpt lat="43.01" lon="-2"/></trkseg></trk></gpx>`);
  eq([race.name, race.points.length, race.points[1][2], race.places.map((p) => p.name)], ['My race', 2, null, ['Aid & soup']]);
});
test('gpx: refuses files without a line', () => {
  for (const bad of ['nonsense', '<gpx/>']) { let threw = false; try { readRace(bad); } catch { threw = true; } ok(threw, bad); }
});

// ---- pace ----
test('pace: passes through the values you set, and keeps vertical speed past the ends', () => {
  const curve = [900, 500, 400, 380, 360, 450, 560, 900, 1300];
  GRADES.forEach((g, i) => near(paceAt(curve, g), curve[i], 1e-9));
  near(paceAt(curve, 15), 730, 1e-9); near(paceAt(curve, 45), 1950, 1e-9);
  near(shares(7).reduce((a, b) => a + b), 1, 1e-9);
});
test('tiredness: free for an hour, grows, levels off', () => {
  eq([tired(0.02, 0.5), tired(0, 20)], [1, 1]);
  near(tired(0.02, 2), 1.02, 0.001);
  ok(tired(0.05, 100) < 1.8 && tired(0.05, 100) > tired(0.05, 20), 'levels off');
});

/** A recorded run on rolling ground by a runner whose true paces are known. */
function recorded(curve, fade, length, pauseAt = -1) {
  const pts = line(length, (d) => 300 + 150 * Math.sin(d / 700)), rows = [];
  let t = 0, moving = 0;
  pts.forEach(([lng, lat, ele], i) => {
    if (i) {
      const dt = 0.01 * paceAt(curve, ((ele - pts[i - 1][2]) / 10) * 100) * tired(fade, moving / 3600);
      t += dt; moving += dt;
    }
    if (i === pauseAt) t += 1800;
    rows.push([t, lng, lat, ele, null]);
  });
  return { points: rows, seconds: moving };
}
test('learning: finds the true paces and tiredness from recordings', () => {
  const truth = estimate(380).map((v, i) => Math.round(v * (i > 5 ? 1.15 : 1)));
  const found = learn([piecesOf(recorded(truth, 0.03, 32000)), piecesOf(recorded(truth, 0.03, 12000))]);
  for (const i of [1, 2, 3, 4, 5, 6, 7]) near(found.curve[i] / truth[i], 1, 0.05, `${GRADES[i]}%:`);
  near(found.fade, 0.03, 0.006);
});
test('learning: a rest is not slow running', () => {
  const curve = estimate(380);
  const a = learn([piecesOf(recorded(curve, 0, 10000))]), b = learn([piecesOf(recorded(curve, 0, 10000, 500))]);
  near(a.curve[4], b.curve[4], 4); eq(a.fade, null);
});
test('learning: says nothing from a very short run', () => eq(learn([piecesOf(recorded(estimate(380), 0, 2000))]), null));
test('recordings: a GPX with times is read', () => {
  const pt = (i) => `<trkpt lat="${43 + i / 10000}" lon="-2"><ele>${i}</ele><time>2026-01-01T10:00:${10 + i}Z</time></trkpt>`;
  const xml = `<gpx creator="Watch"><trk><trkseg>${[0, 1, 2, 3].map(pt).join('')}</trkseg></trk></gpx>`;
  eq(readRecording(new TextEncoder().encode(xml).buffer).points.length, 4);
});

// ---- sun ----
test('sun: sunset and sunrise in Madrid on 19 June 2027', () => {
  near(sunHeight(Date.UTC(2027, 5, 19, 19, 48), -3.70, 40.42), -0.83, 0.5);
  near(sunHeight(Date.UTC(2027, 5, 19, 4, 44), -3.70, 40.42), -0.83, 0.5);
  eq([darkness(10), darkness(-12)], [0, 1]);
});

// ---- simulation ----
const flat = measure(line(20000, () => 100));
test('race: flat pace times distance, with stops added after arriving', () => {
  const r = simulate(flat, [], [{ at: 10010, stop: 600, cutoff: null }], RUNNER, NOON);
  near(r.points[1].likely, 3604, 3); near(r.points[1].leave, 4204, 3); near(r.points[2].likely, 7800, 4);
  near(r.sections[1].likely, 3596, 4); near(r.clockAt(9900), 3564, 3); near(r.clockAt(10110), 4240, 3);
});
test('race: best, likely and worst are in order and spread out along the way', () => {
  const c = measure(samplePoints()), stops = SAMPLE_STATIONS.map((s) => ({ at: s.km * 1000, stop: s.stop * 60, cutoff: s.cutoff }));
  const r = simulate(c, descents(c).map((d) => ({ ...d, level: 1 })), stops, { ...RUNNER, curve: estimate(390), fade: 1.5, nightFlat: 8, nightDown: 15 }, MIDNIGHT, 0);
  let before = 0;
  for (const p of r.points.slice(1)) { ok(p.best < p.likely && p.likely < p.worst, 'order'); ok(p.worst - p.best > before, 'spread'); before = p.worst - p.best; }
  r.points.slice(1).forEach((p, i) => near(p.likely, r.points[i].leave + r.sections[i].likely, 1));
  const again = simulate(c, [], stops, RUNNER, MIDNIGHT), same = simulate(c, [], stops, RUNNER, MIDNIGHT);
  eq(again.points, same.points, 'repeatable');
});
test('race: tiredness, rough descents and night each cost time', () => {
  const c = measure(line(20000, (d) => 2000 - d * 0.1)), time = (r, s = [], at = NOON) => simulate(c, s, [], { ...RUNNER, ...r }, at).points.at(-1).likely;
  const plain = time({});
  ok(time({ fade: 3 }) > plain, 'fade');
  near(time({}, [{ from: 0, to: 20000, level: 2 }]) / plain, 1.3, 0.001);
  near(time({ nightDown: 10 }, [], MIDNIGHT) / plain, 1.1, 0.01);
  eq(time({ nightDown: 10 }), plain, 'no night at noon');
});
test('race: chance of making a cut-off', () => {
  const chance = (cutoff) => simulate(flat, [], [{ at: 10000, stop: 0, cutoff }], RUNNER, NOON).points[1].chance;
  eq([chance(7200), chance(1800), chance(null)], [1, 0, null]); near(chance(3600), 0.5, 0.1);
});
test('race: afternoon heat is a share of the section', () => {
  near(simulate(flat, [], [], RUNNER, NOON, { startMinute: 11 * 60 }).sections[0].heat, 0.5, 0.02);
});
test('race: two stations on the same spot do not break it', () => {
  const r = simulate(flat, [], [{ at: 5000, stop: 60 }, { at: 5000, stop: 60 }, { at: 19999, stop: 0 }], RUNNER, NOON);
  ok(r.points.every((p) => Number.isFinite(p.likely)), 'finite'); near(r.points[2].likely - r.points[1].likely, 60, 1);
});

test('goal: the plan finishes on it, and says what it takes', () => {
  const c = measure(samplePoints()), stops = SAMPLE_STATIONS.map((s) => ({ at: s.km * 1000, stop: s.stop * 60 })), r = { ...RUNNER, fade: 1.5, nightFlat: 8, nightDown: 15 };
  const go = (goal, runner = r) => simulate(c, [], stops, runner, MIDNIGHT, { goal }), own = go(null).points.at(-1).likely;
  eq(go(null).goal, null);
  const fast = go(own * 0.9);
  near(fast.points.at(-1).likely, own * 0.9, 5); ok(fast.goal.push < -0.08 && fast.goal.push > -0.13, 'push'); ok(fast.goal.chance < 0.2, 'odds');
  near(go(own).goal.push, 0, 0.001); near(go(own).goal.chance, 0.5, 0.15);
  // The same pace set as effort gives the same race.
  near(go(null, { ...r, effort: fast.goal.push * 100 }).points[3].likely, fast.points[3].likely, 5);
  eq(go(600).goal.reached, false);
});

test('race day: real times move the rest, more so the longer you have run', () => {
  const stops = [5000, 10000, 15000].map((at) => ({ at, stop: 0, cutoff: 5600 })), go = (real, more = {}) => simulate(flat, [], stops, RUNNER, NOON, { real, ...more });
  const plan = go([]), slow = go([1980, 3960]), [, a, b, c, end] = slow.points; // 10% slower than 6:00 per km
  eq([a.best, a.likely, a.worst, b.likely], [1980, 1980, 1980, 3960]);
  const rest = end.likely - 3960;
  ok(rest > 3600 * 1.01 && rest < 3600 * 1.1, `between the plan and the pace so far: ${rest}`);
  ok(end.worst - end.best < plan.points[4].worst - plan.points[4].best, 'surer');
  ok(c.chance < plan.points[3].chance, 'cut-off odds');
  ok(go([1980]).points[4].likely - 1980 - 5400 < (rest - 3600) * 1.5, 'one time says less');
  const push = go([1980, 3960], { goal: 7200 }).goal.push; near(push, -0.1, 0.005);
  eq(go([1800, 3600, 5400, 7300]).points[4].likely, 7300);
  near(go([null, 3960]).points[2].likely, 3960, 0);
});
test('race day: a clock time lands on the right day', () => {
  eq([sinceStart('03:30', 23 * 60, 16000), sinceStart('23:10', 23 * 60, 1200), sinceStart('01:00', 18 * 60, 110000), sinceStart('', 0, 0)], [16200, 600, 111600, null]);
});
test('slow ground and heat add time only where they are', () => {
  const time = (more) => simulate(flat, [], [], RUNNER, NOON, more).points.at(-1).likely;
  near(time({ slow: [{ from: 5000, to: 10000, percent: 20 }] }), 7200 + 360, 4);
  near(time({ heat: 10, startMinute: 13 * 60 }), 7920, 3); near(time({ heat: 10, startMinute: 60 }), 7200, 3);
});

// ---- sharing ----
test('watch GPX: waypoints are exactly on the line, and it opens again', () => {
  const c = measure(line(3000, (d) => d / 10, 70)), text = watchGpx('A & B', c, [{ at: 1000, name: 'Hut <1> 03:34' }, { at: 1000, name: 'Same' }, { at: 2990, name: 'End' }]);
  const race = readRace(text);
  eq([race.name, race.places.map((p) => p.name)], ['A & B', ['Hut <1> 03:34', 'Same', 'End']]);
  for (const p of race.places) ok(race.points.some((q) => q[0] === p.lng && q[1] === p.lat), p.name);
  near(measure(race.points).distance, c.distance, 1); near(passes(c, race.places[0])[0], 1000, 1);
});
test('crew message: only crew stations, with times and what to bring', () => {
  const m = {
    race: { name: 'R', time: '08:00', note: 'Call me' }, dateText: 'Sat', course: { distance: 20000 }, names: ['Start', 'Hut', 'School', 'Finish'], fuel: { flasks: 1000 },
    places: [{}, { crew: false }, { crew: true }, { crew: false }], limits: [null, null, 9000, null], when: (t) => span(t),
    sim: { points: [0, 3600, 7200, 10800].map((t) => ({ at: t, best: t - 60, likely: t, worst: t + 60 })) },
    plan: { supplies: [{ point: 2 }], legs: [{ from: 2, water: 1500 }] },
  };
  const text = crewText(m, () => [{ text: '2 × Gel' }]);
  ok(!text.includes('Hut'), 'no crew there'); ok(/School, km 7.2\nLikely 2:00, between 1:59 and 2:01\nCut-off 2:30\nBring: 1.0 L of water, 2 × Gel/.test(text), text); ok(text.endsWith('Call me'), 'note');
});

// ---- a plan in a link ----
const timed = (state) => {
  const c = measure(state.race.points), stops = state.race.stations.map((s) => ({ at: s.km * 1000, stop: s.stop * 60, cutoff: s.cutoff }));
  return [c, simulate(c, [], stops, state.runner, MIDNIGHT).points.map((p) => p.likely)];
};
test('link: the same race on another phone, within a minute, and without the runs', async () => {
  const s = fresh('Europe/Madrid');
  s.race.stations[0].name = 'Büro <1> 🏔'; s.race.log = { x: 100 }; s.runner.fade = 2.5; s.race.note = 'Call me';
  s.runner.runs = [{ id: 'secret', name: 'Home run', km: 10, hours: 1, on: true, pieces: [[1, 2, 3]] }];
  const [course, times] = timed(s), link = await packPlan(s, course), back = clean(await unpackPlan(link), 'UTC'), [c, again] = timed(back);
  ok(/^[\w-]+$/.test(link) && link.length < 4000, `length ${link.length}`);
  near(c.distance, course.distance, 1); near(c.up, course.up, 15); ok(c.rough && !course.rough, 'known to be rough');
  times.forEach((t, i) => near(again[i], t, 60, `point ${i}`));
  eq([back.race.stations[0].name, back.race.log, back.runner.fade, back.race.note, back.runner.runs, back.race.zone], ['Büro <1> 🏔', { x: 100 }, 2.5, 'Call me', [], 'Europe/Madrid']);
  ok(!JSON.stringify(await unpackPlan(link)).includes('Home run'), 'runs stay home');
});
test('link: without elevation, and broken links are refused', async () => {
  const s = fresh('UTC'); s.race.points = s.race.points.map(([x, y]) => [x, y, null]);
  const course = measure(s.race.points), link = await packPlan(s, course), back = clean(await unpackPlan(link), 'UTC');
  eq(measure(back.race.points).hasEle, false); near(measure(back.race.points).distance, course.distance, 1);
  for (const bad of ['', 'x', link.slice(0, -40), '%%%']) {
    let refused = false;
    try { refused = !clean(await unpackPlan(bad), 'UTC'); } catch { refused = true; }
    ok(refused, `refused: ${bad.slice(0, 5)}`);
  }
  const odd = clean({ race: { points: [[0, 0, 1, 0], [0, 1, 2, 50], [0, 2, 3, 40]] } }, 'UTC');
  eq(odd.race.points[0].length, 3, 'distances that go back are not used');
});
test('link: kept apart from your own plan, and only the last few', () => {
  const s = fresh('UTC'), own = localStorage.getItem('u-pacer');
  for (let i = 0; i < 8; i++) { s.race.note = `n${i}`; ok(saveGuest(s, `link${i}`), 'saved'); }
  eq([loadGuest('link0', 'UTC'), loadGuest('link7', 'UTC').race.note, loadGuest('link2', 'UTC').race.note], [null, 'n7', 'n2']);
  eq(localStorage.getItem('u-pacer'), own);
  for (const k of Object.keys(localStorage)) if (k.startsWith('u-pacer-shared')) localStorage.removeItem(k);
});
test('climbs: where, how much, how steep', () => {
  const c = measure(line(10000, (d) => (d < 2000 ? 100 : d < 6000 ? 100 + (d - 2000) * 0.1 : 500 - (d - 6000) * 0.1)));
  const [a, ...more] = ascents(c); eq(more.length, 0);
  near(a.from, 2000, 150); near(a.to, 6000, 150); near(a.gain, 400, 5); near(a.grade, 10, 0.5); eq(descents(c).length, 1);
});
test('goal alone gives the same answer, faster', () => {
  const full = simulate(flat, [], [], RUNNER, NOON, { goal: 6600 }).goal, quick = simulate(flat, [], [], RUNNER, NOON, { goal: 6600, only: 'goal' }).goal;
  eq(quick.push, full.push); eq(quick.chance, null);
});

// ---- comparing with a recording ----
test('follow: times along the course, with GPS noise, a rest and a wrong turn', () => {
  const c = measure(line(5000, () => 0)), rec = [];
  let t = 100;
  for (let d = 0; d <= 5000; d += 10) {
    t += 4 + (d === 3000 ? 600 : 0);
    rec.push([t, (Math.sin(d) * 8) / 111195, d / 111194.93]);
    if (d === 2000) for (let k = 1; k <= 40; k++) rec.push([(t += 4), ((k < 20 ? k : 40 - k) * 10) / 111195, d / 111194.93]);
  }
  const { marks, reached } = follow(c, rec);
  near(reached, 5000, 30); near(timeAt(marks, 1000), 400, 45); near(timeAt(marks, 2900), 1160 + 160, 60); near(timeAt(marks, 4000), 1600 + 160 + 600, 60);
});
test('follow: out and back is not cut short, and an unfinished race stops where it stopped', () => {
  const out = line(4000, () => 0), c = measure([...out, ...out.slice(0, -1).reverse()]);
  const rec = [...out, ...out.slice(0, -1).reverse()].map(([x, y], i) => [i * 4, x, y]);
  near(timeAt(follow(c, rec).marks, 6000), 2400, 60);
  const half = follow(c, rec.slice(0, 501));
  near(half.reached, 5000, 60); eq(timeAt(half.marks, 7000), null);
  ok(follow(c, rec.map(([t, x, y]) => [t, x + 1, y])).reached === 0, 'elsewhere');
});

// ---- lists and kept races ----
test('stations: lists as race websites write them', () => {
  eq(readStations('16.2 Larch hut\nkm 27: Mill bridge\n3. Stone chapel 40,5 km\nBriefing\n90 Too far\nHigh farm (55 km)', 80).map((s) => [s.km, s.name]),
    [[16.2, 'Larch hut'], [27, 'Mill bridge'], [40.5, 'Stone chapel'], [55, 'High farm']]);
  eq(readStations('50 Half way', 98, 0.98)[0].km, 49);
});
/** Waits for the database. Headless Chrome skips time while nothing loads, which would end the tests first, so keep loading. */
async function stored(promise) {
  let done = false;
  const end = promise.finally(() => { done = true; });
  while (!done) await fetch('index.html', { cache: 'no-store' });
  return end;
}
test('kept races: saved, listed, opened and deleted', async () => {
  await stored(keep({ id: 'test-a', name: 'A', date: '2027-01-01', km: 1, race: { points: [[1, 2]] } }));
  await stored(keep({ id: 'test-b', name: 'B', date: '2027-02-01', km: 2, race: {} }));
  eq((await stored(everyRace())).filter((r) => r.id.startsWith('test-')).map((r) => r.name), ['B', 'A']);
  eq((await stored(take('test-a'))).race.points, [[1, 2]]);
  await stored(drop('test-a')); await stored(drop('test-b')); eq(await stored(take('test-a')), undefined);
});
test('every module is stored for offline use', async () => {
  const worker = await (await fetch('../sw.js')).text(), listed = worker.match(/const MODULES = \[([^\]]*)/)[1].match(/[\w/-]+/g);
  const found = new Set(), look = async (name) => {
    if (found.has(name)) return;
    found.add(name);
    const text = await (await fetch(`../js/${name}.js`)).text();
    for (const [, path] of text.matchAll(/from '(\.\.?\/[\w/-]+)\.js'/g)) await look(new URL(path, `http://x/${name}`).pathname.slice(1));
  };
  await look('app');
  eq(listed.sort(), [...found].sort());
});

// ---- fuel ----
const GEL = { id: 'g', name: 'Gel', kind: 'gel', carbs: 25, sodium: 50, ml: 0, share: 50 };
const MIX = { id: 'm', name: 'Mix', kind: 'drink', carbs: 40, sodium: 300, ml: 500, share: 50 };
const CAP = { id: 's', name: 'Cap', kind: 'salt', carbs: 0, sodium: 250, ml: 0, share: 0 };
const FUEL = { carbs: 60, water: 500, sodium: 500, heat: 0, packFor: 'likely', flasks: 1000, spare: 0, products: [MIX, GEL, CAP] };
const sec = (h, more = {}) => ({ best: h * 3000, likely: h * 3600, worst: h * 4500, heat: 0, mayBeDark: false, ...more });
const at = (more = {}) => ({ water: true, bag: false, crew: false, eat: 0, ...more });
test('fuel: totals stay within one serving of the target at every station', () => {
  const secs = [1.3, 0.7, 2.6, 1.9, 3.1].map((h) => sec(h)), p = planFuel(secs, [at(), at(), at(), at(), at(), at()], FUEL);
  let want = 0, got = 0, salt = 0, saltWant = 0;
  for (const s of p.sections) {
    want += s.carbs; got += s.givenCarbs; salt += s.givenSodium; saltWant += s.sodium;
    near(got, want, 20.01); near(salt, saltWant, 126);
  }
  near(p.sections[0].water, 650, 0.1); near(p.totals.hours, 9.6, 1e-6);
});
test('fuel: food eaten at a station is not packed, and mix never needs more water than you carry', () => {
  const p = planFuel([sec(2), sec(2)], [at(), at({ eat: 60 }), at()], FUEL);
  near(p.totals.givenCarbs, 180, 20);
  const only = planFuel([sec(4)], [at(), at()], { ...FUEL, water: 250, products: [MIX, GEL] });
  eq(only.sections[0].items.find((i) => i.product === MIX).count, 2);
});
test('fuel: water is carried past stations without it, and heat adds to it', () => {
  const p = planFuel([sec(1), sec(2, { heat: 0.5 }), sec(1)], [at(), at({ water: false }), at(), at()], { ...FUEL, heat: 40 });
  eq(p.legs.map((l) => [l.from, l.to, Math.round(l.water), Math.round(l.over)]), [[0, 2, 1700, 700], [2, 3, 500, 0]]);
});
test('packing: bags hold everything until the next one, with a spare and a light before dark', () => {
  const secs = [sec(2), sec(2, { mayBeDark: true }), sec(2, { mayBeDark: true }), sec(2)];
  const p = planFuel(secs, [at(), at(), at({ bag: true }), at({ crew: true }), at()], { ...FUEL, spare: 1 });
  eq(p.supplies.map((s) => [s.point, s.to, s.light]), [[0, 2, 'Headlamp'], [2, 3, 'Spare headlamp battery'], [3, 4, null]]);
  const packed = (id) => p.supplies.reduce((t, s) => t + (s.items.find((i) => i.product.id === id)?.count ?? 0), 0);
  const eaten = p.sections.reduce((t, s) => t + (s.items.find((i) => i.product.id === 'g')?.count ?? 0), 0);
  eq(packed('g'), eaten + 3); eq(p.shopping.find((i) => i.product.id === 'g').count, packed('g'));
});
test('fuel: no products, or a pack for the slow day', () => {
  eq(planFuel([sec(2)], [at(), at()], { ...FUEL, products: [] }).sections[0].items, []);
  near(planFuel([sec(2)], [at(), at()], { ...FUEL, packFor: 'worst' }).totals.hours, 2.5, 1e-9);
});

test('sample: the made-up race is as long and as steep as it says', () => {
  const c = measure(samplePoints()); near(c.distance, 82000, 100); near(c.up, 4400, 350);
  eq(sampleDate(new Date(2026, 11, 25)), '2027-06-19');
});

test('saved plan: comes back the same, and a damaged one is made safe', () => {
  const plan = fresh('Europe/Madrid'), back = clean(JSON.parse(JSON.stringify(plan)), 'UTC');
  const flat = (v, at = '') => (v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => flat(x, `${at}.${k}`)) : [`${at}=${v}`]).sort();
  const a = flat(plan), b = new Set(flat(back));
  eq([a.filter((x) => !b.has(x)), b.size], [[], a.length]);
  eq([clean(null, 'UTC'), clean({ race: { points: [[1, 2]] } }, 'UTC')], [null, null]);
  const odd = clean({ race: { points: [[1, 2], [1, 3, 'x']], zone: 'Mars/Base', stations: [{ km: 'a', stop: -5 }] }, runner: { curve: [1] }, fuel: { products: 7 } }, 'UTC');
  eq([odd.race.zone, odd.race.stations[0].km, odd.race.stations[0].stop, odd.runner.curve.length, odd.fuel.products.length], ['UTC', 0, 0, 9, 4]);
});

let failed = 0;
for (const [name, fn] of tests) {
  const li = document.createElement('li');
  try { await fn(); li.textContent = name; } catch (e) { failed++; li.className = 'fail'; li.textContent = `FAILED ${name}: ${e.message}`; }
  document.getElementById('out').append(li);
}
document.getElementById('sum').textContent = failed ? `${failed} of ${tests.length} failed` : `All ${tests.length} tests passed`;
