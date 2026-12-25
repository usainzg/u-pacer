// Holds the plan, works everything out again after each change, and answers clicks, typing and files.
import { ascents, descents, guessRough, measure, metres, passes, steepness, summits } from './course.js';
import { clock, dayName, km, longDate, moment, pace, parsePace, parseSpan, sinceStart, span, weekday } from './format.js';
import { follow, timeAt } from './follow.js';
import { planFuel } from './fuel.js';
import { readRace } from './gpx.js';
import { estimate, learn, paceAt, piecesOf } from './pace.js';
import { drop, everyRace, keep, take } from './library.js';
import { packPlan, unpackPlan } from './link.js';
import { readRecording } from './recording.js';
import { crewText, watchGpx } from './share.js';
import { simulate } from './simulate.js';
import { readStations } from './stations.js';
import { clean, load, loadGuest, newId, newStation, save, saveGuest } from './store.js';
import { curveScale, heights, profileBox } from './ui/charts.js';
import { html, show } from './ui/dom.js';
import * as views from './ui/views.js';

const $ = (id) => document.getElementById(id);
const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
let state = load(HERE), model = null, width = 0;
/** The link this plan came from, or null for your own. Such a plan is kept apart, so that it never replaces yours. */
let guest = location.hash.startsWith('#plan=') ? location.hash.slice(6) : null, broken = null;
if (guest) {
  try {
    const kept = loadGuest(guest, HERE), shared = kept ?? clean(await unpackPlan(guest), HERE);
    if (!shared) throw new Error('This link holds no plan.');
    if (!kept) shared.ui.tab = 'day';
    state = shared;
  } catch (err) { broken = err.message; guest = null; history.replaceState(null, '', location.pathname); }
}
const store = () => (guest ? saveGuest(state, guest) : save(state));
const zones = [...new Set([HERE, state.race.zone, ...(Intl.supportedValuesOf?.('timeZone') ?? []), 'UTC'])].map((z) => [z, z.replaceAll('_', ' ')]);

// ---- Work everything out ----
let measured = { points: null };
/** Many changes, such as another tab or a packed bag, leave the times as they are: the last few results are kept. */
function remember(key, make) {
  const { done } = measured, had = done.get(key), value = had ?? make();
  done.delete(key); done.set(key, value);
  if (done.size > 8) done.delete(done.keys().next().value);
  return value;
}
function work() {
  const { race, runner, fuel, ui, packed } = state;
  if (measured.points !== race.points) {
    const course = measure(race.points);
    measured = { points: race.points, course, done: new Map(), rises: ascents(course), slopes: descents(course), steep: steepness(course, Math.max(200, course.distance / 120)), tops: summits(course) };
  }
  const { course } = measured, end = course.distance;
  for (const s of race.stations) s.km = Math.max(0.05, Math.min(end / 1000 - 0.05, s.km));
  race.stations.sort((a, b) => a.km - b.km);
  const slopes = measured.slopes.map((s) => ({ ...s, level: race.levels[s.id] ?? guessRough(s.grade) }));
  const start = moment(race.date, race.time, race.zone), [h, min] = race.time.split(':').map(Number);
  const stops = race.stations.map((s) => ({ at: s.km * 1000, stop: s.stop * 60, cutoff: s.cutoff }));
  const slow = race.slow.map((s) => ({ from: Math.min(s.from, s.to) * 1000, to: Math.min(end, Math.max(s.from, s.to) * 1000), percent: s.percent })).filter((s) => s.to > s.from);
  const run = (more) => {
    const { runs, metres: _, ...pacing } = runner, how = { startMinute: h * 60 + min, limit: race.finishCutoff, slow, heat: race.heat, ...more };
    return remember(JSON.stringify([slopes.map((s) => s.level), stops, pacing, start, how]), () => simulate(course, slopes, stops, runner, start, how));
  };
  const sim = run({ goal: race.goal }), real = [...race.stations.map((s) => s.id), 'finish'].map((id) => race.log[id] ?? null);
  const places = [
    { id: 'start', water: true, bag: false, crew: false, eat: 0, extras: race.startExtras }, ...race.stations,
    { id: 'finish', water: false, bag: false, crew: race.finishCrew, eat: 0, stop: 0, extras: [] },
  ];
  const atClock = (t) => clock(start + t * 1000, race.zone), firstDay = weekday(start, race.zone);
  const climbs = measured.rises.map((c) => {
    const from = sim.clockAt(c.from), rest = stops.reduce((t, s) => t + (s.at > c.from && s.at <= c.to ? s.stop : 0), 0);
    return { ...c, start: from, time: Math.max(60, sim.clockAt(c.to) - from - rest) };
  });
  model = {
    guest: guest !== null, climbs, race, runner, fuel, ui, packed, run, course, slow, real, start, slopes, sim, places, steep: measured.steep, tops: measured.tops,
    names: ['Start', ...race.stations.map((s) => s.name || 'Aid station'), 'Finish'],
    limits: [null, ...race.stations.map((s) => s.cutoff), race.finishCutoff],
    plan: planFuel(sim.sections, places, fuel), startMinute: h * 60 + min, clock: atClock, dateText: longDate(start, race.zone),
    /** The same without the day, and the day by itself: null when showing race time. */
    time: (t) => (ui.times === 'race' ? span(t) : atClock(t)),
    day: (t) => (ui.times === 'race' ? null : dayName(start + t * 1000, race.zone)),
    /** A moment of the race as the runner chose to see it. Later days get their name. */
    when: (t, how = ui.times) => {
      if (how === 'race') return span(t);
      const day = weekday(start + t * 1000, race.zone);
      return `${day === firstDay && t < 86400 ? '' : `${day} `}${atClock(t)}`;
    },
  };
  // Only this tab needs the race as it is going, and it is slow to work out.
  if (ui.tab === 'day') {
    model.live = real.some((t) => t !== null) || race.goal ? run({ real }) : sim;
    model.livePlan = planFuel(model.live.sections, places, fuel);
    model.liveGoal = race.goal && run({ real, goal: race.goal, only: 'goal' }).goal;
  }
}

function draw() {
  width = Math.floor($('head').clientWidth);
  show($('head'), views.head(model, width, zones));
  show($('tabs'), html`${views.tabs(model)}`);
  const { tab } = model.ui, bar = $('tabs'), chosen = $(`tab-${tab}`), view = { splits: views.splits, course: views.course, pace: views.myPace, fuel: views.fuel, bags: views.bags, day: views.raceDay }[tab];
  // On a phone the tabs do not all fit: bring the chosen one into sight.
  if (document.body.dataset.tab !== tab) bar.scrollLeft = chosen.offsetLeft - bar.offsetLeft - (bar.clientWidth - chosen.offsetWidth) / 2;
  if ($('view').dataset.tab !== tab) { $('view').replaceChildren(); $('view').dataset.tab = tab; }
  show($('view'), view ? view(model, width) : html``);
  $('view').hidden = tab === 'cards';
  document.body.dataset.tab = tab; // on a phone, Race day hides the profile
  // The cards are always on the page, so that Ctrl+P prints them from any tab.
  $('cards').classList.toggle('shown', tab === 'cards');
  show($('cards'), views.cards(model));
  $('view').setAttribute('aria-labelledby', `tab-${tab}`);
  $('undo').disabled = !past.length;
  $('guest').hidden = !guest;
  document.body.classList.toggle('guest', Boolean(guest));
  document.title = `${model.race.name || 'Race'} · u-pacer`;
}

const past = [];
/** What Undo needs. The line of the race is kept as it is, because it is long and never edited. */
const picture = () => ({ points: state.race.points, text: JSON.stringify({ ...state, ui: null, race: { ...state.race, points: null } }) });
let full = false;
function change(edit, { undo = true } = {}) {
  const before = undo ? picture() : null;
  edit();
  if (before && before.text !== picture().text) { past.push(before); if (past.length > 40) past.shift(); }
  work(); draw();
  keepSoon();
  const kept = store();
  if (!kept && !full) say('This browser has no room to remember the plan. Save it as a file under My races.', true);
  full = !kept;
}
function undo() {
  const last = past.pop();
  if (!last) return;
  const old = JSON.parse(last.text);
  state = { ...old, ui: state.ui, race: { ...old.race, points: last.points } };
  work(); draw(); store(); keepSoon();
}

// ---- My races ----
let waiting = 0, armed = null;
/** Keeps the open race in the database, once the typing pauses. The made-up race is not worth keeping. */
function keepNow() {
  clearTimeout(waiting); waiting = 0;
  const { race, packed } = state;
  if (race.sample || guest) return Promise.resolve();
  return keep(structuredClone({ id: race.id, name: race.name || 'Race', date: race.date, km: measured.course.distance / 1000, saved: Date.now(), race, packed })).catch(() => {});
}
function keepSoon() { clearTimeout(waiting); waiting = setTimeout(keepNow, 500); }
document.addEventListener('visibilitychange', () => { if (document.hidden && waiting) keepNow(); });
async function listRaces() {
  await keepNow();
  show($('races'), views.races(await everyRace().catch(() => []), state.race.id, armed));
  if (!$('races').open) $('races').showModal();
}

function say(text, bad = false) {
  $('notice').hidden = !text;
  $('notice').classList.toggle('bad', bad);
  $('notice-text').textContent = text;
}

// ---- Typing ----
const READ = {
  arrival: (v, el) => sinceStart(v, model.startMinute, Number(el.dataset.near)),
  text: (v) => v.trim(), bool: (_, el) => el.checked, whole: (v) => Number(v), date: (v) => v || undefined, time: (v) => v || undefined,
  span: (v) => (v.trim() ? parseSpan(v) || undefined : null), pace: (v) => parsePace(v) ?? undefined,
  number: (v, el) => {
    const n = v.trim() === '' ? NaN : Number(v);
    return Number.isFinite(n) ? Math.max(Number(el.min), Math.min(Number(el.max), n)) : undefined;
  },
};
function setPath(path, value) {
  const keys = path.split('.'), last = keys.pop();
  keys.reduce((o, k) => o[k], state)[last] = value;
}
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.type === 'file') { openFiles(el.id, [...el.files]); el.value = ''; return; }
  if (el.dataset.pack) {
    change(() => { if (el.checked) state.packed[el.dataset.pack] = true; else delete state.packed[el.dataset.pack]; });
    return;
  }
  const { set: path, as } = el.dataset;
  if (!path) return;
  const value = READ[as](el.value, el);
  // Not a value this field can hold: put the old one back.
  if (value === undefined) { say('That value was not understood, so the old one is back. Times are written 6:30.', true); draw(); return; }
  say('');
  change(() => {
    setPath(path, value);
    if (/^runner\.runs\.\d+\.on$/.test(path)) relearn();
    if (path === 'race.name' && state.race.sample) { state.race.sample = false; state.race.id = newId(); }
  });
});

function relearn() {
  const { runner } = state, found = learn(runner.runs.filter((r) => r.on).map((r) => r.pieces));
  runner.metres = found?.metres ?? null;
  runner.learnedFade = found !== null && found.fade !== null;
  if (!found) return false;
  runner.curve = found.curve;
  if (found.fade !== null) runner.fade = Math.round(found.fade * 1000) / 10;
  return true;
}

function download(text, type, ending) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `${state.race.name.replace(/[^\p{L}\p{N}]+/gu, '-') || 'race'}${ending}` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---- Clicks ----
const DO = {
  choose: ({ input }) => $(input).click(),
  undo,
  hush: () => say(''),
  print: () => window.print(),
  pick: ({ path, value }) => change(() => setPath(path, value), { undo: false }),
  'add-station': () => {
    // In the middle of the longest gap, where it is easiest to find.
    const ends = [0, ...state.race.stations.map((s) => s.km), model.course.distance / 1000];
    const gap = ends.slice(1).map((v, i) => [v - ends[i], (v + ends[i]) / 2]).sort((a, b) => b[0] - a[0])[0];
    const made = newStation({ km: Math.round(gap[1] * 10) / 10, name: `Aid station ${state.race.stations.length + 1}` });
    change(() => { state.race.stations.push(made); });
    $(`f-race.stations.${state.race.stations.indexOf(made)}.name`)?.select();
  },
  'remove-station': ({ i }) => change(() => state.race.stations.splice(i, 1)),
  'paste-stations': () => {
    const length = model.course.distance / 1000, typed = $('paste-length').value.trim(), official = typed ? Number(typed.replace(',', '.')) : length;
    if (!(official > length * 0.7 && official < length * 1.4)) { say(`The official length should be close to the ${length.toFixed(1)} km of your GPX.`, true); return; }
    const rows = readStations($('paste').value, length, length / official).map(newStation);
    if (!rows.length) { say('No line had a kilometre inside the race. Write one per line, such as “16.2 Larch hut”.', true); return; }
    change(() => { state.race.stations = rows; });
    say(`${rows.length} aid stations added. Set their stops, cut-offs and drop bags.`);
  },
  estimate: () => {
    change(() => { state.runner.curve = estimate(state.runner.curve[4]); state.runner.metres = null; });
    say(`All paces now follow from ${pace(state.runner.curve[4])} on the flat.`);
  },
  'remove-run': ({ i }) => change(() => { state.runner.runs.splice(i, 1); relearn(); }),
  'add-product': () => change(() => state.fuel.products.push({ id: newId(), name: 'New product', kind: 'gel', carbs: 25, sodium: 0, ml: 500, share: 20 })),
  'remove-product': ({ i }) => change(() => state.fuel.products.splice(i, 1)),
  'remove-extra': ({ point, i }) => change(() => model.places[point].extras.splice(i, 1)),
  races: () => { armed = null; listRaces(); },
  'close-races': () => $('races').close(),
  'open-kept': async ({ id }) => {
    const found = await take(id), safe = found && clean({ ...state, race: found.race, packed: found.packed }, HERE);
    if (!safe) { say('That race could not be opened.', true); return; }
    change(() => { state.race = safe.race; state.packed = safe.packed; });
    $('races').close();
    say(`Opened ${state.race.name}.`);
  },
  'drop-kept': async ({ id }) => {
    if (armed === id) { armed = null; await drop(id); } else armed = id;
    listRaces();
  },
  'remove-actual': () => change(() => { state.race.actual = null; }),
  'match-effort': () => {
    const real = timeAt(state.race.actual.marks, model.course.distance), { push } = model.run({ goal: real, only: 'goal' }).goal;
    const effort = Math.round(((1 + state.runner.effort / 100) * (1 + push) - 1) * 1000) / 10;
    change(() => { state.runner.effort = Math.max(-30, Math.min(50, effort)); state.race.goal = null; });
    say(`Effort is now ${Math.abs(state.runner.effort)}% ${state.runner.effort < 0 ? 'faster' : 'slower'} than your runs, under My pace. It applies to all your races.`);
  },
  'save-plan': () => download(JSON.stringify({ app: 'u-pacer', ...state }), 'application/json', '.u-pacer.json'),
  'watch-gpx': () => {
    const spots = state.race.stations.map((s, i) => ({ at: s.km * 1000, name: `${model.names[i + 1]} ${model.clock(model.sim.points[i + 1].likely)}` }));
    download(watchGpx(state.race.name, model.course, spots), 'application/gpx+xml', '.gpx');
  },
  'crew-link': async () => {
    const url = `${location.origin}${location.pathname}#plan=${await packPlan(state, model.course)}`;
    if (navigator.share) {
      try { await navigator.share({ title: `${state.race.name}: the plan`, url }); return; } catch (err) { if (err.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); say('The link is copied. Paste it into a message to your crew. After changing the plan, send a new link.'); }
    catch { say('This browser does not allow copying. Save the plan as a file under My races and send that.', true); }
  },
  'own-plan': () => {
    if (armed !== 'own' && load(HERE).runner.runs.length) {
      armed = 'own';
      say('This replaces the pace learned from your runs, and your products, with the ones in this plan. Press “Make it my plan” again to go ahead.', true);
      return;
    }
    armed = guest = null;
    history.replaceState(null, '', location.pathname);
    state.race.id = newId();
    past.length = 0;
    change(() => {}, { undo: false });
    say('This is now your plan. The races you had are under My races.');
  },
  'send-crew': async () => {
    const text = crewText(model, (supply) => views.contents(model, supply));
    if (navigator.share) {
      try { await navigator.share({ text }); return; } catch (err) { if (err.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(text); say('The plan for your crew is copied. Paste it into a message.'); }
    catch { say('This browser does not allow copying. Print the crew card instead.', true); }
  },
  'add-slow': () => {
    const middle = Math.round(model.course.distance / 2000);
    change(() => state.race.slow.push({ from: middle, to: Math.min(middle + 2, model.course.distance / 1000), percent: 20 }));
  },
  'remove-slow': ({ i }) => change(() => state.race.slow.splice(i, 1)),
  'here-now': ({ id }) => {
    const now = Math.round((Date.now() - model.start) / 1000);
    if (now <= 0 || now > model.sim.points.at(-1).worst * 1.5 + 6 * 3600) {
      say(`By the start set above, ${model.dateText} at ${state.race.time}, the race is not on now. Correct the start, or type the time below.`, true);
      return;
    }
    change(() => { state.race.log[id] = now; });
  },
  'clear-log': () => change(() => { state.race.log = {}; }),
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]');
  if (b) DO[b.dataset.do]({ ...b.dataset });
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const { add } = e.target.dataset, input = e.target.elements.thing, text = input.value.trim();
  if (!text) return;
  input.value = '';
  change(() => model.places[add].extras.push(text));
});
$('tabs').addEventListener('keydown', (e) => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!step) return;
  const all = [...$('tabs').children], next = all[(all.indexOf(document.activeElement) + step + all.length) % all.length];
  next.click(); next.focus();
});

// ---- Files ----
async function openRace(file) {
  const found = readRace(await file.text(), file.name), course = measure(found.points);
  if (course.distance < 500) throw new Error('The line in this file is shorter than 500 m.');
  let twice = 0;
  const stations = found.places.flatMap((place, k) => {
    const at = passes(course, place).filter((d) => d > 300 && d < course.distance - 300);
    if (at.length > 1) twice++;
    const name = place.name || `Aid station ${k + 1}`;
    return at.map((d, i) => newStation({ km: Math.round(d / 10) / 100, name: i ? `${name} (${i + 1})` : name }));
  });
  change(() => {
    state.race = {
      ...state.race, id: newId(), goal: null, actual: null, log: {}, slow: [], heat: 0, name: found.name || 'Race', sample: false, points: found.points, stations,
      finishCutoff: null, finishCrew: false, startExtras: [], levels: {}, note: '',
    };
    state.packed = {};
    state.ui.tab = 'course';
  });
  const far = Math.abs(found.points[0][0] / 15 - (moment(state.race.date, '12:00', 'UTC') - moment(state.race.date, '12:00', state.race.zone)) / 3600000) > 3.5;
  say([
    stations.length ? `Opened with ${stations.length} aid station${stations.length > 1 ? 's' : ''} from the file.` : 'Opened. The file marks no aid stations, so add them below.',
    twice ? 'The race passes some of them more than once: remove any that do not count.' : '',
    far ? 'The race looks far from the time zone above: check it.' : 'Check the start date and time.',
  ].filter(Boolean).join(' '));
}
async function openRuns(files) {
  const added = [], failed = [];
  for (const file of files) {
    try {
      const run = readRecording(await file.arrayBuffer(), file.name), pieces = piecesOf(run);
      if (!pieces.length) throw new Error('It has no elevation, or is too short.');
      if (state.runner.runs.some((r) => r.id === run.id) || added.some((r) => r.id === run.id)) throw new Error('It is already in the list.');
      const length = run.points.reduce((t, p, i, all) => t + (i ? metres([all[i - 1][1], all[i - 1][2]], [p[1], p[2]]) : 0), 0);
      const day = new Date(run.start).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
      added.push({ id: run.id, name: `${file.name.replace(/\.[^.]+$/, '').slice(0, 40)}, ${day}`, km: length / 1000, hours: pieces.at(-1)[2], on: true, pieces });
    } catch (err) { failed.push(`${file.name}: ${err.message}`); }
  }
  let learned = false;
  if (added.length) change(() => { state.runner.runs.push(...added); learned = relearn(); });
  say([
    added.length && learned ? `Your pace now comes from ${state.runner.runs.filter((r) => r.on).length} runs.` : '',
    added.length && !learned ? 'Not enough yet: the runs need 3 km on the move between them.' : '', ...failed,
  ].filter(Boolean).join(' '), failed.length > 0 || !learned);
}
async function openActual(file) {
  const run = readRecording(await file.arrayBuffer(), file.name), { marks, reached } = follow(model.course, run.points);
  if (reached < model.course.distance * 0.3) throw new Error('This recording does not follow the race.');
  change(() => { state.race.actual = { name: file.name.replace(/\.[^.]+$/, '').slice(0, 60), marks }; });
}
async function openPlan(file) {
  let saved = null;
  try { saved = clean(JSON.parse(await file.text()), HERE); } catch { /* said below */ }
  if (!saved) throw new Error('This is not a plan saved from u-pacer.');
  if (!saved.race.sample) saved.race.id = newId(); // never writes over a race you already have
  change(() => { state = saved; });
  $('races').close();
  say(`Opened the plan for ${state.race.name}.`);
}
async function openFiles(kind, files) {
  if (!files.length) return;
  if (guest) { say('This plan was shared with you. Go to your own plans to open files.', true); return; }
  try {
    if (kind === 'runs-file') await openRuns(files);
    else if (kind === 'actual-file') await openActual(files[0]);
    else if (kind === 'plan-file' || /\.json$/i.test(files[0].name)) await openPlan(files[0]);
    else await openRace(files[0]);
  } catch (err) { say(`${files[0].name}: ${err.message}`, true); }
}
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => {
  e.preventDefault();
  openFiles(state.ui.tab === 'pace' ? 'runs-file' : 'race-file', [...e.dataTransfer.files]);
});

// ---- Reading the charts ----
const tip = $('tip');
function point(svg, x, y, lines) {
  const cross = svg.querySelector('.cross'), box = svg.getBoundingClientRect();
  cross.setAttribute('visibility', 'visible');
  cross.firstElementChild.setAttribute('x1', x); cross.firstElementChild.setAttribute('x2', x);
  cross.lastElementChild.setAttribute('cx', x); cross.lastElementChild.setAttribute('cy', y);
  tip.replaceChildren(...lines.map((text, i) => Object.assign(document.createElement(i ? 'span' : 'b'), { textContent: text })));
  tip.hidden = false;
  const at = box.left + x, w = tip.offsetWidth;
  tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, at + (at + w + 24 > innerWidth ? -w - 14 : 14)))}px`;
  tip.style.top = `${Math.max(8, box.top + 34)}px`;
}
const spot = { profile: 0, curve: 0 };
const READOUT = {
  profile(svg, d) {
    const { course, sim } = model, box = profileBox(width), { y: height } = heights(course, box);
    const at = Math.max(0, Math.min(course.distance, d)), i = Math.min(course.count - 1, Math.floor(at / course.step)), t = sim.clockAt(at);
    spot.profile = at;
    const next = sim.points.findIndex((p, k) => k && p.at >= at - 1);
    const slope = model.slopes.find((s) => s.level && s.from <= at && s.to >= at);
    point(svg, box.left + (at / course.distance) * box.inner, height(course.eleAt(at)), [
      `${model.when(t, 'clock')}, after ${span(t)}`, `km ${km(at)}, ${Math.round(course.eleAt(at))} m`,
      `Gradient ${course.grade[i].toFixed(0).replace('-', '−')}%${slope ? ', rough descent' : ''}${sim.darkAt(t) > 0.5 ? ', dark' : ''}`,
      `${km(Math.max(0, sim.points[next].at - at))} km to ${model.names[next]}`,
    ]);
  },
  curve(svg, g) {
    const at = Math.max(-30, Math.min(30, Math.round(g))), { x, y } = curveScale(model, width), s = paceAt(state.runner.curve, at);
    spot.curve = at;
    const up = Math.abs(Math.round((at * 36000) / s));
    point(svg, x(at), y(s), [`${pace(s)} /km`, `At ${at > 0 ? '+' : at < 0 ? '−' : ''}${Math.abs(at)}%`, ...(at ? [`${up} m ${at > 0 ? 'up' : 'down'} per hour`] : [])]);
  },
};
const hide = () => { tip.hidden = true; for (const c of document.querySelectorAll('.cross')) c.setAttribute('visibility', 'hidden'); };
document.addEventListener('pointermove', (e) => {
  const svg = e.target.closest?.('#profile, #curve');
  if (!svg) { if (!tip.hidden && !document.activeElement.matches('#profile, #curve')) hide(); return; }
  const x = e.clientX - svg.getBoundingClientRect().left;
  if (svg.id === 'profile') { const box = profileBox(width); READOUT.profile(svg, ((x - box.left) / box.inner) * model.course.distance); }
  else READOUT.curve(svg, curveScale(model, width).g(x));
});
document.addEventListener('keydown', (e) => {
  const svg = e.target.closest?.('#profile, #curve'), way = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!svg || !way) return;
  e.preventDefault();
  READOUT[svg.id](svg, spot[svg.id] + way * (svg.id === 'curve' ? 1 : model.course.distance / 100));
});
document.addEventListener('focusout', (e) => { if (e.target.matches?.('#profile, #curve')) hide(); });
document.addEventListener('scroll', hide, { passive: true });
const resized = new ResizeObserver(() => { if (Math.floor($('head').clientWidth) !== width) draw(); });

work(); draw();
if (broken) say(broken, true);
if (guest) store();
addEventListener('hashchange', () => { if (location.hash.startsWith('#plan=')) location.reload(); });
resized.observe($('head'));
if (!state.race.sample) keepSoon();

if ('serviceWorker' in navigator && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data === 'updated') say('A new version is ready. Reload the page to use it.'); });
}
