// The plan as it is saved: what is in it, how it starts, and how it is kept in this browser.
import { estimate, GRADES, USUAL_FADE } from './pace.js';
import { SAMPLE_FINISH, SAMPLE_STATIONS, sampleDate, samplePoints } from './sample.js';

const KEY = 'u-pacer';
let made = 0;
export const newId = () => `${Date.now().toString(36)}${(made++).toString(36)}`;

export const PRODUCTS = [
  { id: 'mix', name: 'Drink mix', kind: 'drink', carbs: 40, sodium: 300, ml: 500, share: 40 },
  { id: 'gel', name: 'Gel', kind: 'gel', carbs: 25, sodium: 50, ml: 0, share: 40 },
  { id: 'bar', name: 'Rice bar', kind: 'solid', carbs: 30, sodium: 100, ml: 0, share: 20 },
  { id: 'cap', name: 'Salt capsule', kind: 'salt', carbs: 0, sodium: 250, ml: 0, share: 0 },
];

const RUNNER = {
  curve: estimate(390), runs: [], metres: null, learnedFade: false,
  effort: 0, fade: USUAL_FADE * 100, nightFlat: 8, nightDown: 15, swing: 5,
};
const FUEL = { carbs: 60, water: 500, sodium: 500, heat: 20, packFor: 'likely', flasks: 1500, spare: 1, products: PRODUCTS };

export const newStation = (more = {}) => ({
  id: newId(), name: 'Aid station', km: 0, stop: 5, cutoff: null, water: true, bag: false, crew: false, eat: 0, extras: [], ...more,
});

export function sampleRace(zone) {
  return {
    id: 'sample', name: 'Example ultra 82K', sample: true, goal: null, actual: null, log: {}, slow: [], heat: 0, points: samplePoints(), date: sampleDate(), time: '23:00', zone,
    stations: SAMPLE_STATIONS.map((s) => newStation(s)), finishCutoff: SAMPLE_FINISH, finishCrew: true,
    startExtras: [], levels: {}, note: '',
  };
}

export const fresh = (zone) => structuredClone({
  v: 1, race: sampleRace(zone), runner: RUNNER, fuel: FUEL, packed: {},
  ui: { tab: 'splits', times: 'clock', card: 'both', profile: true },
});

const num = (v, low, high, or) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(low, Math.min(high, v)) : or);
const str = (v, or = '') => (typeof v === 'string' ? v.slice(0, 500) : or);
const list = (v) => (Array.isArray(v) ? v : []);

const cleanActual = (a) => {
  const marks = list(a?.marks).filter((m) => Array.isArray(m) && m.length === 2 && m.every(Number.isFinite));
  return marks.length > 1 ? { name: str(a.name, 'Recording'), marks } : null;
};

/** A saved plan made safe to use: anything missing or odd gets its starting value. Null when it is not a plan. */
export function clean(saved, zone) {
  const base = fresh(zone);
  const points = list(saved?.race?.points).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
    .map(([x, y, z, d]) => [x, y, Number.isFinite(z) ? z : null, d]);
  if (points.length < 2) return null;
  // Only plans from a link know the distance at each point. See measure().
  if (!points.every((p, i) => Number.isFinite(p[3]) && (i ? p[3] > points[i - 1][3] : p[3] === 0))) for (const p of points) p.length = 3;
  const { race: r, runner = {}, fuel = {}, ui = {} } = saved;
  let known = zone;
  try { new Intl.DateTimeFormat('en', { timeZone: r.zone }); known = r.zone ?? zone; } catch { /* a zone this browser does not know */ }
  const strings = (v) => list(v).filter((x) => typeof x === 'string').map((x) => x.slice(0, 80));
  return {
    v: 1,
    race: {
      id: str(r.id) || newId(), goal: num(r.goal, 60, 720000, null), actual: cleanActual(r.actual),
      log: Object.fromEntries(Object.entries(r.log ?? {}).filter(([, t]) => Number.isFinite(t) && t > 0)), heat: num(r.heat, 0, 100, 0),
      slow: list(r.slow).map((x) => ({ from: num(x?.from, 0, 2000, 0), to: num(x?.to, 0, 2000, 0), percent: num(x?.percent, 0, 300, 20) })),
      name: str(r.name, 'Race'), sample: r.sample === true, points, zone: known,
      date: /^\d{4}-\d\d-\d\d$/.test(r.date) ? r.date : base.race.date, time: /^\d\d:\d\d$/.test(r.time) ? r.time : '08:00',
      stations: list(r.stations).map((s) => newStation({
        id: str(s.id) || newId(), name: str(s.name, 'Aid station'), km: num(s.km, 0, 2000, 0), stop: num(s.stop, 0, 1440, 0),
        cutoff: num(s.cutoff, 60, 720000, null), water: s.water !== false, bag: s.bag === true, crew: s.crew === true,
        eat: num(s.eat, 0, 500, 0), extras: strings(s.extras),
      })),
      finishCutoff: num(r.finishCutoff, 60, 720000, null), finishCrew: r.finishCrew === true, startExtras: strings(r.startExtras),
      levels: Object.fromEntries(Object.entries(r.levels ?? {}).filter(([, v]) => [0, 1, 2, 3].includes(v))), note: str(r.note),
    },
    runner: {
      curve: list(runner.curve).length === GRADES.length ? runner.curve.map((v, i) => num(v, 120, 7200, RUNNER.curve[i])) : RUNNER.curve,
      runs: list(runner.runs).filter((x) => Array.isArray(x?.pieces)).map((x) => ({
        id: str(x.id), name: str(x.name, 'Run'), km: num(x.km, 0, 2000, 0), hours: num(x.hours, 0, 400, 0), on: x.on !== false,
        pieces: x.pieces.filter((p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)),
      })),
      metres: list(runner.metres).length === GRADES.length ? runner.metres.map((v) => num(v, 0, 1e9, 0)) : null,
      learnedFade: runner.learnedFade === true,
      effort: num(runner.effort, -30, 50, 0), fade: num(runner.fade, 0, 10, 1.5), nightFlat: num(runner.nightFlat, 0, 60, 8),
      nightDown: num(runner.nightDown, 0, 100, 15), swing: num(runner.swing, 1, 20, 5),
    },
    fuel: {
      carbs: num(fuel.carbs, 0, 150, 60), water: num(fuel.water, 0, 2000, 500), sodium: num(fuel.sodium, 0, 3000, 500),
      heat: num(fuel.heat, 0, 200, 0), packFor: ['best', 'likely', 'worst'].includes(fuel.packFor) ? fuel.packFor : 'likely',
      flasks: num(fuel.flasks, 0, 10000, 1500), spare: num(fuel.spare, 0, 20, 1),
      products: (Array.isArray(fuel.products) ? fuel.products : PRODUCTS).map((p) => ({
        id: str(p.id) || newId(), name: str(p.name, 'Food'), kind: ['drink', 'gel', 'solid', 'salt'].includes(p.kind) ? p.kind : 'gel',
        carbs: num(p.carbs, 0, 300, 0), sodium: num(p.sodium, 0, 5000, 0), ml: num(p.ml, 0, 3000, 0), share: num(p.share, 0, 100, 0),
      })),
    },
    packed: Object.fromEntries(Object.keys(saved.packed ?? {}).map((k) => [k, true])),
    ui: { ...base.ui, ...Object.fromEntries(Object.entries(ui).filter(([k, v]) => k in base.ui && typeof v === typeof base.ui[k])) },
  };
}

export function load(zone) {
  try { return clean(JSON.parse(localStorage.getItem(KEY)), zone) ?? fresh(zone); } catch { return fresh(zone); }
}
const GUESTS = `${KEY}-shared`, MOST = 6; // plans from links are kept apart from your own, the last few of them
const guestKey = (link) => { let h = 2166136261; for (const c of link) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return `${GUESTS}-${(h >>> 0).toString(36)}`; };
/** What this device kept of a plan from a link, with the times noted since. Null the first time. */
export function loadGuest(link, zone) {
  try { return clean(JSON.parse(localStorage.getItem(guestKey(link))), zone); } catch { return null; }
}
export function saveGuest(state, link) {
  try {
    const key = guestKey(link), all = [...list(JSON.parse(localStorage.getItem(GUESTS))).filter((k) => k !== key), key];
    for (const old of all.splice(0, all.length - MOST)) localStorage.removeItem(old);
    localStorage.setItem(GUESTS, JSON.stringify(all));
    localStorage.setItem(key, JSON.stringify(state));
    return true;
  } catch { return false; }
}
/** False when the browser has no room or does not allow it. */
export function save(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
}
