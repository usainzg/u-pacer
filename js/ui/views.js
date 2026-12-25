// The HTML of each part of the page. `m` is the worked-out plan from app.js.
import { ROUGH, STEEP } from '../course.js';
import { km, litres, pace, span } from '../format.js';
import { KINDS } from '../fuel.js';
import { timeAt } from '../follow.js';
import { GRADES, LITTLE } from '../pace.js';
import { curveChart, paperProfile, profile } from './charts.js';
import { html } from './dom.js';

const round = (v, to = 1) => Math.round(v / to) * to;
const signed = (g) => (g > 0 ? `+${g}%` : g < 0 ? `−${-g}%` : 'Flat');
/** An input tied to a value in the plan. `path` says which one, `as` how to read what is typed. */
const field = (path, as, value, more = html``) =>
  html`<input id="f-${path}" data-set="${path}" data-as="${as}" value="${value}" ${more} autocomplete="off">`;
const number = (path, value, low, high, step = 1, label = '') =>
  field(path, 'number', value, html`type="number" inputmode="decimal" min="${low}" max="${high}" step="${step}" aria-label="${label}"`);
const tick = (path, on, label) => html`<label class="tickbox"><input type="checkbox" id="f-${path}" data-set="${path}" data-as="bool" ${on && html`checked`}><span>${label}</span></label>`;
const choice = (path, options, value, as = 'text', label = '') =>
  html`<select id="f-${path}" data-set="${path}" data-as="${as}" aria-label="${label}">${options.map(([v, text]) => html`<option value="${v}" ${v === value && html`selected`}>${text}</option>`)}</select>`;
const row = (label, control, unit, help) =>
  html`<div class="field"><label>${label}${help && html`<small>${help}</small>`}</label><span class="unit">${control}<i>${unit}</i></span></div>`;
const segments = (path, options, value) =>
  html`<div class="seg" role="group">${options.map(([v, text]) => html`<button type="button" data-do="pick" data-path="${path}" data-value="${v}" aria-pressed="${v === value ? 'true' : 'false'}">${text}</button>`)}</div>`;

const TABS = [['splits', 'Splits'], ['course', 'Course'], ['pace', 'My pace'], ['fuel', 'Fuel'], ['bags', 'Drop bags'], ['cards', 'Cards'], ['day', 'Race day']];
export const tabs = (m) => TABS.map(([id, name]) =>
  html`<button type="button" role="tab" id="tab-${id}" aria-controls="view" aria-selected="${id === m.ui.tab ? 'true' : 'false'}" tabindex="${id === m.ui.tab ? 0 : -1}" data-do="pick" data-path="ui.tab" data-value="${id}">${name}</button>`);

export function head(m, width, zones) {
  const { race, course, sim } = m, end = sim.points.at(-1), dark = sim.sections.reduce((t, s) => t + s.dark, 0);
  const goal = (key, name) => html`<div class="${key}"><dt>${name}</dt><dd>${span(end[key])}</dd><dd class="soft">${m.when(end[key], 'clock')}</dd></div>`;
  return html`<div class="title">
      <div class="who">${field('race.name', 'text', race.name, html`class="race ${race.name.length > 28 ? 'long-name' : ''}" aria-label="Race name" maxlength="80"`)}
        <p class="soft">${km(course.distance)} km, ${Math.round(course.up)} m up, ${Math.round(course.down)} m down, ${dark ? `${span(dark)} h in the dark` : 'all in daylight'}${race.sample && '. A made-up race: open your own GPX to replace it.'}</p>
        <div class="start"><label>Start ${field('race.date', 'date', race.date, html`type="date"`)}</label>
          <label><span class="hide">Start time</span>${field('race.time', 'time', race.time, html`type="time"`)}</label>
          <label><span class="hide">Time zone</span>${choice('race.zone', zones, race.zone, 'text', 'Time zone of the race')}</label>
          <label>Goal ${field('race.goal', 'span', race.goal ? span(race.goal) : '', html`class="goal" placeholder="none" aria-label="Goal time, hours and minutes"`)}</label></div>
        ${sim.goal && goalLine(race.goal, sim.goal)}</div>
      <dl class="finish" aria-label="Predicted finish">${goal('best', 'Best')}${goal('likely', sim.goal ? 'Goal finish' : 'Likely finish')}${goal('worst', 'Worst')}</dl></div>
    <div class="chart" id="profile-box">${profile(m, width)}</div>
    <p class="key"><span>Sky: the light when you get there.</span>${STEEP.map((g, i) => m.steep.some((s) => s.level === i + 1) && html`<span><i class="swatch s${i + 1}"></i>${i ? '' : 'Climb over '}${g}%${i === STEEP.length - 1 ? ' or more' : ''}</span>`)}${m.slopes.some((s) => s.level) && html`<span><i class="swatch"></i>Rough descent</span>`}${m.slow.length > 0 && html`<span><i class="swatch slow-key"></i>Slow ground</span>`}</p>
    ${!course.hasEle && html`<p class="warn">This GPX has no elevation, so every section is timed as flat. Export it again with elevation for useful times.</p>`}`;
}

function goalLine(goal, { push, chance, reached }) {
  if (!reached) return html`<p class="warn">${span(goal)} is out of reach for any pace, with these stops.</p>`;
  const share = Math.abs(push * 100), often = Math.round(chance * 100);
  const how = share < 0.5 ? 'is your own pace' : `means running ${share.toFixed(share < 10 ? 1 : 0)}% ${push < 0 ? 'faster' : 'slower'} than your own pace all the way`;
  return html`<p class="${push < -0.05 ? 'warn' : 'soft'}">${span(goal)} ${how}. At your own pace, ${often < 1 ? 'fewer than 1' : often} in 100 races make it. The whole plan now follows the goal.</p>`;
}

/** The real times of a recording of this race, beside the predicted ones. */
function compared(m) {
  const { actual } = m.race;
  if (m.course.rough) return ''; // a plan from a link has no line to compare with
  if (!actual) return html`<div class="compare"><p class="soft">Have you run this race before? Add the recording to see how close the prediction comes.</p>
    <button type="button" data-do="choose" data-input="actual-file">Compare with a recording</button></div>`;
  const all = m.sim.points.slice(1), real = all.map((p) => timeAt(actual.marks, p.at)), seen = real.filter((t) => t !== null).length;
  const inside = all.filter((p, i) => real[i] !== null && real[i] >= p.best && real[i] <= p.worst).length, end = real.at(-1), gap = end - all.at(-1).likely;
  return html`<div class="compare"><p><b>${actual.name}:</b> ${end === null ? `stops at km ${km(actual.marks.at(-1)[0])}` : `${span(end)}, ${Math.abs(gap) < 60 ? 'just as predicted' : `${span(Math.abs(gap))} ${gap > 0 ? 'slower' : 'faster'} than ${m.race.goal ? 'the goal' : 'likely'}`}`}. ${inside} of ${seen} times fall between best and worst.</p>
    ${end !== null && Math.abs(gap) >= 60 && html`<button type="button" data-do="match-effort">Match my effort to it</button>`}<button type="button" class="quiet" data-do="remove-actual">Remove</button></div>`;
}
const realTime = (m, p) => {
  const t = m.race.actual && timeAt(m.race.actual.marks, p.at);
  if (t === null) return '';
  const gap = Math.round((t - p.likely) / 60);
  return html`<small>Real ${m.when(t)}, ${gap === 0 ? 'the same' : `${span(Math.abs(gap) * 60)} ${gap > 0 ? 'later' : 'earlier'}`}</small>`;
};

function cutoff(m, i, point = m.sim.points[i]) {
  const limit = m.limits[i], { likely, chance } = point;
  if (!limit) return html`<span class="soft">–</span>`;
  const [kind, word] = chance >= 0.95 ? ['good', 'Safe'] : chance >= 0.7 ? ['tight', 'Tight'] : ['bad', 'At risk'];
  const spare = limit - likely;
  return html`<b class="state ${kind}">${word}</b>, ${Math.floor(chance * 100)}% make it<small>${m.when(limit)}, ${span(Math.abs(spare))} ${spare < 0 ? 'late' : 'spare'}</small>`;
}

export function splits(m) {
  const { sim, names } = m;
  return html`<section>
    <div class="bar"><h2>When you reach each aid station</h2>${segments('ui.times', [['clock', 'Clock time'], ['race', 'Race time']], m.ui.times)}</div>
    <div class="scroll"><table class="splits"><thead><tr><th>Aid station</th><th class="wide">Section</th><th class="wide">On the move</th><th>Best</th><th>${sim.goal ? 'Goal' : 'Likely'}</th><th>Worst</th><th class="wide">Stop</th><th class="wide">Cut-off</th></tr></thead>
    <tbody>${sim.points.slice(1).map((p, k) => {
      const i = k + 1, s = sim.sections[k], last = i === sim.points.length - 1;
      return html`<tr class="${last ? 'last' : ''}"><th scope="row"><div class="place"><span class="pin">${last ? 'F' : i}</span><span>${names[i]}<small>km ${km(p.at)}</small><span class="narrow">${m.limits[i] && cutoff(m, i)}</span></span></div></th>
        <td class="wide">${km(s.distance)} km<small>+${Math.round(s.up)} / −${Math.round(s.down)} m</small></td>
        <td class="wide">${span(s.likely)}<small>${pace(s.likely / (s.distance / 1000 || 1))} /km${s.dark > 600 && `, ${span(s.dark)} dark`}</small></td>
        <td>${m.when(p.best)}</td><td class="main">${m.when(p.likely)}${realTime(m, p)}</td><td>${m.when(p.worst)}</td>
        <td class="wide">${last ? '' : `${m.places[i].stop} min`}</td><td class="wide">${cutoff(m, i)}</td></tr>`;
    })}</tbody></table></div>
    ${compared(m)}
    ${sim.goal && html`<p class="${sim.goal.push < -0.05 ? 'warn' : 'soft'}">These times and cut-off odds hold only if you can keep up the goal pace. Clear the goal to see them at your own pace.</p>`}
    <p class="soft">The race is run 500 times with good and bad days. One in ten is faster than best, and one in ten slower than worst. A cut-off is safe when at least 95% of them make it, and at risk under 70%.</p>
    ${sim.points.length === 2 && html`<p class="warn">This race has no aid stations yet. <button type="button" class="link" data-do="pick" data-path="ui.tab" data-value="course">Add them under Course</button>.</p>`}
  </section>
  ${m.climbs.length > 0 && html`<section><h2>Long climbs</h2>
    <p class="soft">Compare the metres up per hour with what you climb in training. If they look wrong, correct your uphill pace under My pace.</p>
    <div class="scroll"><table class="climbs"><thead><tr><th>Where</th><th>Climb</th><th class="wide">Average</th><th class="wide">You start it</th><th>It takes</th><th>Up per hour</th></tr></thead><tbody>${m.climbs.map((c) => html`<tr>
      <th scope="row">km ${km(c.from)} to ${km(c.to)}</th><td>${Math.round(c.gain)} m</td><td class="wide">${c.grade.toFixed(0)}%</td><td class="wide">${m.when(c.start)}</td><td><b>${span(c.time)}</b></td><td>${round(c.gain / (c.time / 3600), 10)} m</td></tr>`)}</tbody></table></div></section>`}`;
}

export function course(m) {
  const { race, slopes } = m;
  return html`<section><h2>Aid stations</h2>
    ${race.stations.length ? html`<div class="scroll"><table class="edit"><thead><tr><th>Name</th><th>At km</th><th>Stop, min</th><th>Cut-off, h:mm after start</th><th>Carbs eaten there, g</th><th>What is there</th><th></th></tr></thead>
    <tbody>${race.stations.map((s, i) => { const p = `race.stations.${i}`; return html`<tr>
      <td data-l="Name">${field(`${p}.name`, 'text', s.name, html`aria-label="Name" maxlength="60" class="long"`)}</td>
      <td data-l="At km">${number(`${p}.km`, round(s.km, 0.01).toFixed(1).replace(/\.0$/, ''), 0, km(m.course.distance, 2), 'any', `Km of ${s.name}`)}</td>
      <td data-l="Stop, min">${number(`${p}.stop`, s.stop, 0, 1440, 1, `Minutes stopped at ${s.name}`)}</td>
      <td data-l="Cut-off, h:mm">${field(`${p}.cutoff`, 'span', s.cutoff ? span(s.cutoff) : '', html`placeholder="none" inputmode="text" aria-label="Cut-off at ${s.name}"`)}</td>
      <td data-l="Carbs there, g">${number(`${p}.eat`, s.eat, 0, 500, 5, `Carbs eaten at ${s.name}`)}</td>
      <td data-l="There is"><span class="ticks">${tick(`${p}.water`, s.water, 'Water')}${tick(`${p}.bag`, s.bag, 'Drop bag')}${tick(`${p}.crew`, s.crew, 'Crew')}</span></td>
      <td><button type="button" class="quiet" data-do="remove-station" data-i="${i}" aria-label="Remove ${s.name}">Remove</button></td></tr>`; })}</tbody></table></div>`
      : html`<p class="soft">None yet. Add them one by one, or paste the list from the race website.</p>`}
    <div class="row"><button type="button" data-do="add-station">Add aid station</button></div>
    <details><summary>Paste a list</summary><p class="soft">One per line, with the kilometre and the name, such as “16.2 Larch hut”. It replaces the stations above.</p>
      <div class="field paste-length"><label for="paste-length">Official length of the race<small>If it differs from your GPX, the kilometres are stretched to fit.</small></label><span class="unit"><input id="paste-length" inputmode="decimal" placeholder="${km(m.course.distance)}" autocomplete="off"><i>km</i></span></div>
      <textarea id="paste" rows="5" aria-label="List of aid stations"></textarea><div class="row"><button type="button" data-do="paste-stations">Use this list</button></div></details>
    <div class="fields two">${row('Finish cut-off', field('race.finishCutoff', 'span', race.finishCutoff ? span(race.finishCutoff) : '', html`placeholder="none" aria-label="Finish cut-off"`), 'h:mm')}
      <div class="field">${tick('race.finishCrew', race.finishCrew, 'My crew is at the finish')}</div></div></section>
  <section><h2>Descents</h2><p class="soft">A GPX says how steep a descent is, not how rough. The first choice is a guess from steepness, so correct the ones you know.</p>
    ${slopes.length ? html`<div class="scroll"><table class="edit"><thead><tr><th>Where</th><th>Drop</th><th>Average</th><th>Ground</th></tr></thead><tbody>${slopes.map((s) => html`<tr>
      <td data-l="Where">km ${km(s.from)} to ${km(s.to)}</td><td data-l="Drop">${Math.round(s.drop)} m</td><td data-l="Average">−${Math.abs(s.grade).toFixed(0)}%</td>
      <td data-l="Ground">${choice(`race.levels.${s.id}`, ROUGH.map((r, i) => [i, r.slow ? `${r.name}, ${r.slow * 100}% slower` : r.name]), s.level, 'whole', `Ground from km ${km(s.from)}`)}</td></tr>`)}</tbody></table></div>`
      : html`<p class="soft">No descent of 100 m or more.</p>`}</section>
  <section><h2>Heat and slow ground</h2><div class="fields two">${row('Slower from 12:00 to 18:00', number('race.heat', race.heat, 0, 100, 1, 'Slower in the afternoon'), '%', 'For a hot day. Extra water for those hours is under Fuel.')}</div>
    <p class="soft">Mud, snow, sand, scrambling or a queue: anywhere that is slower than its gradient, up or down.</p>
    ${race.slow.length > 0 && html`<div class="scroll"><table class="edit"><thead><tr><th>From km</th><th>To km</th><th>Slower, %</th><th></th></tr></thead><tbody>${race.slow.map((x, i) => html`<tr>
      <td data-l="From km">${number(`race.slow.${i}.from`, x.from, 0, km(m.course.distance, 2), 'any', 'From km')}</td><td data-l="To km">${number(`race.slow.${i}.to`, x.to, 0, km(m.course.distance, 2), 'any', 'To km')}</td>
      <td data-l="Slower, %">${number(`race.slow.${i}.percent`, x.percent, 0, 300, 5, 'Slower, %')}</td><td><button type="button" class="quiet" data-do="remove-slow" data-i="${i}" aria-label="Remove slow ground from km ${x.from}">Remove</button></td></tr>`)}</tbody></table></div>`}
    <div class="row"><button type="button" data-do="add-slow">Add slow ground</button></div></section>`;
}

export function myPace(m, width) {
  const r = m.runner, on = r.runs.filter((x) => x.on).length;
  return html`<section><div class="bar"><h2>Your pace at each gradient</h2><button type="button" class="primary" data-do="choose" data-input="runs-file">Add recorded runs</button></div>
    <p class="soft">${on ? `Learned from ${on} run${on > 1 ? 's' : ''}, without the stops. You can still change any value.` : 'An estimate for now. Add FIT, GPX or TCX files of your own runs, long and hilly ones above all, to use your real pace.'}</p>
    <div class="chart" id="curve-box">${curveChart(m, width)}</div>
    ${on > 0 && html`<p class="key"><span>Each dot is a short piece of your runs. The line is your pace when fresh, so tired pieces sit above it.</span></p>`}
    <div class="knots">${GRADES.map((g, i) => html`<label class="${r.metres && r.metres[i] < LITTLE ? 'unsure' : ''}"><span>${signed(g)}</span>${field(`runner.curve.${i}`, 'pace', pace(r.curve[i]), html`inputmode="text" aria-label="Pace at ${signed(g)}, minutes per km"`)}<small>${r.metres ? (r.metres[i] < LITTLE ? 'estimated' : `${km(r.metres[i])} km seen`) : 'min/km'}</small></label>`)}</div>
    <div class="row"><button type="button" data-do="estimate">Estimate all from my flat pace</button></div>
    ${r.runs.length > 0 && html`<h3>Runs used</h3><ul class="runs">${r.runs.map((x, i) => html`<li>${tick(`runner.runs.${i}.on`, x.on, x.name)}<span class="soft">${x.km.toFixed(1)} km, ${span(x.hours * 3600)}</span><button type="button" class="quiet" data-do="remove-run" data-i="${i}" aria-label="Remove ${x.name}">Remove</button></li>`)}</ul>`}</section>
  <section><h2>On race day</h2><div class="fields two">
    ${row('Effort compared with those runs', number('runner.effort', r.effort, -30, 50, 1, 'Effort'), '% slower', 'Use a minus to race faster than you train.')}
    ${row('Slower with every hour', number('runner.fade', round(r.fade, 0.1).toFixed(1), 0, 10, 0.1, 'Tiredness'), '% per hour', r.learnedFade ? 'Learned from your long runs. Starts after the first hour.' : 'Starts after the first hour. A run of 2.5 h or more teaches it.')}
    ${row('Slower in the dark', number('runner.nightFlat', r.nightFlat, 0, 60, 1, 'Slower in the dark'), '%', 'Half of this on climbs.')}
    ${row('Slower in the dark, downhill', number('runner.nightDown', r.nightDown, 0, 100, 1, 'Slower in the dark, downhill'), '%')}
    ${row('Good and bad days', number('runner.swing', r.swing, 1, 20, 1, 'Good and bad days'), '± %', 'Raise it if you are unsure of your pace: best and worst move apart.')}
  </div></section>`;
}

const things = (items) => items.map(({ product, count }) => `${count} × ${product.name}`).join(', ');

export function fuel(m) {
  const f = m.fuel, plan = m.plan, t = plan.totals, last = plan.sections.length;
  const rate = t.hours ? (t.givenCarbs + t.eaten) / t.hours : 0, share = f.products.filter((p) => p.kind !== 'salt').reduce((a, p) => a + p.share, 0);
  const carriers = plan.legs.filter((l) => l.over > 50);
  return html`<section><h2>Each hour</h2><div class="fields three">
    ${row('Carbs', number('fuel.carbs', f.carbs, 0, 150, 5, 'Carbs per hour'), 'g')}${row('Water', number('fuel.water', f.water, 0, 2000, 50, 'Water per hour'), 'ml')}${row('Sodium', number('fuel.sodium', f.sodium, 0, 3000, 50, 'Sodium per hour'), 'mg')}
    ${row('Extra water from 12:00 to 18:00', number('fuel.heat', f.heat, 0, 200, 5, 'Extra water in the afternoon'), '%')}${row('Your flasks hold', number('fuel.flasks', f.flasks, 0, 10000, 100, 'Flasks hold'), 'ml')}
    ${row('Pack for', choice('fuel.packFor', [['best', 'Best time'], ['likely', 'Likely time'], ['worst', 'Worst time']], f.packFor, 'text', 'Pack for'), '')}</div>
    ${f.carbs > 90 && html`<p class="warn">Over 90 g of carbs an hour is hard on the stomach. Only plan it if you have trained with it.</p>`}
    ${f.water > 800 && html`<p class="warn">Drinking more than you sweat is dangerous in a long race. Plan over 800 ml an hour only if you have measured that you sweat it, and drink to thirst.</p>`}</section>
  <section><h2>Section by section</h2><div class="scroll"><table class="stack"><thead><tr><th>Section</th><th>Time</th><th>Carbs</th><th>Water</th><th>Sodium</th><th>Take</th></tr></thead><tbody>
    ${plan.sections.map((s, i) => html`<tr><th scope="row">${m.names[i]} to ${m.names[i + 1]}</th><td data-l="Time">${span(s.hours * 3600)}</td><td data-l="Carbs">${round(s.carbs, 5)} g${s.eaten > 0 && html`<small>${round(s.eaten)} g at the station</small>`}</td>
      <td data-l="Water">${litres(s.water)}</td><td data-l="Sodium">${round(s.sodium, 10)} mg</td><td data-l="Take" class="take">${things(s.items) || '–'}</td></tr>`)}
    <tr class="last"><th scope="row">Whole race</th><td data-l="Time">${span(t.hours * 3600)}</td><td data-l="Carbs">${round(t.carbs, 5)} g</td><td data-l="Water">${litres(t.water)}</td><td data-l="Sodium">${round(t.sodium, 10)} mg</td><td data-l="Take" class="take">${things(plan.shopping)}<small>with spares</small></td></tr>
    </tbody></table></div>
    ${carriers.map((l) => html`<p class="warn">You need ${litres(l.water)} from ${m.names[l.from]} to ${m.names[l.to]}, but your flasks hold ${litres(f.flasks)}. Carry another flask, or drink ${litres(l.over)} at ${m.names[l.from]}.</p>`)}
    ${last > 0 && Math.abs(rate - f.carbs) > 6 && html`<p class="warn">What you pack gives ${round(rate)} g of carbs an hour, not ${f.carbs}. Check the products below.</p>`}
    <p class="soft">Whole servings rarely match a section exactly, so the difference is made up in the next one. These are planning figures: try them in training, and drink to thirst.</p></section>
  <section><h2>What you eat and drink</h2><p class="soft">Copy the figures per serving from the packet. The share is how much of your carbs come from each.</p>
    <div class="scroll"><table class="edit"><thead><tr><th>Name</th><th>Kind</th><th>Carbs, g</th><th>Sodium, mg</th><th>Water, ml</th><th>Share, %</th><th></th></tr></thead><tbody>
    ${f.products.map((p, i) => { const q = `fuel.products.${i}`; return html`<tr><td data-l="Name">${field(`${q}.name`, 'text', p.name, html`aria-label="Name" maxlength="40" class="long"`)}</td>
      <td data-l="Kind">${choice(`${q}.kind`, Object.entries(KINDS), p.kind, 'text', `Kind of ${p.name}`)}</td><td data-l="Carbs, g">${number(`${q}.carbs`, p.carbs, 0, 300, 'any', `Carbs in ${p.name}`)}</td>
      <td data-l="Sodium, mg">${number(`${q}.sodium`, p.sodium, 0, 5000, 'any', `Sodium in ${p.name}`)}</td><td data-l="Water, ml">${p.kind === 'drink' ? number(`${q}.ml`, p.ml, 0, 3000, 50, `Water for ${p.name}`) : html`<span class="soft">–</span>`}</td>
      <td data-l="Share, %">${p.kind === 'salt' ? html`<span class="soft">–</span>` : number(`${q}.share`, p.share, 0, 100, 5, `Share of ${p.name}`)}</td><td><button type="button" class="quiet" data-do="remove-product" data-i="${i}" aria-label="Remove ${p.name}">Remove</button></td></tr>`; })}</tbody></table></div>
    ${share !== 100 && share > 0 && html`<p class="soft">The shares add up to ${round(share)}%, so they are scaled to 100%.</p>`}
    <div class="row"><button type="button" data-do="add-product">Add product</button></div></section>`;
}

/** Everything to put in one bag: food from the plan, a light if it gets dark, and your own things. */
export function contents(m, supply) {
  const place = m.places[supply.point];
  return [
    ...supply.items.map(({ product, count }) => ({ key: `${place.id}:${product.id}:${count}`, text: `${count} × ${product.name}` })),
    ...(supply.light ? [{ key: `${place.id}:${supply.light}`, text: supply.light }] : []),
    ...place.extras.map((text, i) => ({ key: `${place.id}:+${text}`, text, extra: i })),
  ];
}
const how = (m, supply) => (supply.point === 0 ? 'Carry from the start' : m.places[supply.point].bag ? (m.places[supply.point].crew ? 'Drop bag, crew there too' : 'Drop bag') : 'From your crew');

export function bags(m) {
  const IDEAS = ['Dry socks', 'Dry shirt', 'Warm layer', 'Rain jacket', 'Blister kit', 'Anti-chafing cream', 'Charged phone battery', 'Sunglasses and cap', 'Spare shoes', 'Poles'];
  const { supplies, shopping } = m.plan;
  return html`<section><div class="bar"><h2>What goes in each bag</h2>${row('Spare gels per bag', number('fuel.spare', m.fuel.spare, 0, 20, 1, 'Spare gels per bag'), '')}</div>
    <datalist id="ideas">${IDEAS.map((x) => html`<option value="${x}">`)}</datalist>
    <div class="bags">${supplies.map((s) => { const place = m.places[s.point], all = contents(m, s), left = all.filter((x) => !m.packed[x.key]).length; return html`<article>
      <h3>${m.names[s.point]}</h3><p class="soft">${how(m, s)}, for ${km(m.sim.points[s.to].at - m.sim.points[s.point].at)} km until ${m.names[s.to]}. ${all.length ? (left ? `${left} to pack.` : 'All packed.') : ''}</p>
      <ul class="checks">${all.map((x) => html`<li><label class="tickbox"><input type="checkbox" id="p-${x.key}" data-pack="${x.key}" ${m.packed[x.key] && html`checked`}><span>${x.text}</span></label>${x.extra !== undefined && html`<button type="button" class="quiet" data-do="remove-extra" data-point="${s.point}" data-i="${x.extra}" aria-label="Remove ${x.text}">Remove</button>`}</li>`)}</ul>
      <form class="add" data-add="${s.point}"><input id="add-${place.id}" name="thing" list="ideas" placeholder="Add something" aria-label="Add something for ${m.names[s.point]}" maxlength="80" autocomplete="off"><button>Add</button></form></article>`; })}</div>
    ${supplies.length === 1 && html`<p class="soft">Everything is carried from the start. Tick “Drop bag” or “Crew” on an aid station under Course to spread it out.</p>`}</section>
  <section><h2>To buy</h2>${shopping.length ? html`<ul class="buy">${shopping.map((x) => html`<li><b>${x.count}</b> ${x.product.name}</li>`)}</ul>` : html`<p class="soft">Nothing yet. Add products under Fuel.</p>`}</section>`;
}

export function cards(m) {
  const { race, sim, plan, names, course } = m, last = sim.points.length - 1, end = sim.points[last];
  /** A time without its day, unless that is not the day of the row it stands in. */
  const near = (t, row) => (m.day(t) === m.day(row) ? m.time(t) : m.when(t));
  const range = (p) => `${near(p.best, p.likely)} to ${near(p.worst, p.likely)}`;
  const crew = m.places.map((p, i) => i).filter((i) => i > 0 && m.places[i].crew);
  const supplyAt = new Map(plan.supplies.map((s) => [s.point, s])), water = new Map(plan.legs.map((l) => [l.from, l]));
  const fill = (i) => litres(Math.min(water.get(i).water, m.fuel.flasks));
  const pin = (i) => html`<span class="pin">${i === 0 ? 'S' : i === last ? 'F' : i}</span>`;
  const newDay = (t, before) => m.day(t) !== null && (before === null || m.day(t) !== m.day(before));
  const top = (what) => html`<header><h3>${race.name}</h3><span>${what}</span></header>
    <p class="facts">${m.dateText}, start ${race.time}. ${km(course.distance)} km, +${Math.round(course.up)} m, −${Math.round(course.down)} m.</p>`;
  const rough = m.slopes.some((s) => s.level), night = sim.sections.some((s) => s.dark > 0), steep = m.steep.some((s) => s.level > 1);
  const picture = (width, id) => m.ui.profile && html`<figure>${paperProfile(m, width, id)}<figcaption>${[night && 'Grey sky: night', steep && 'dark ground: steep climb', rough && 'stripes: rough descent', m.slow.length && 'thick line: slow ground'].filter(Boolean).join(', ')}</figcaption></figure>`;

  const runner = sim.points.map((p, i) => {
    const s = sim.sections[i], place = m.places[i];
    return html`${newDay(p.likely, i ? sim.points[i - 1].likely : null) && html`<p class="day">${m.day(p.likely)}</p>`}
      <div class="stop">${pin(i)}<div class="where"><b>${names[i]}</b><span>km ${km(p.at)}${m.limits[i] && html`, <strong>cut-off ${near(m.limits[i], p.likely)}</strong>`}</span></div>
        <div class="at"><b>${m.time(p.likely)}</b>${i > 0 && html`<span>${range(p)}</span>`}</div></div>
      ${s && html`<div class="leg">
        <p><b>${km(s.distance)} km</b> +${Math.round(s.up)} −${Math.round(s.down)} m, <b>${span(s.likely)}</b> to ${names[i + 1]}</p>
        <p>${water.has(i) ? html`<b>Fill ${fill(i)}</b>` : html`<b>No water here</b>`}${i > 0 && place.bag ? ', pick up your bag' : i > 0 && place.crew ? ', restock from your crew' : ''}</p>
        ${plan.sections[i].items.length > 0 && html`<p>${things(plan.sections[i].items)}</p>`}</div>`}`;
  });

  const meet = crew.map((i, k) => {
    const p = sim.points[i], s = supplyAt.get(i);
    return html`${newDay(p.likely, k ? sim.points[crew[k - 1]].likely : null) && html`<p class="day">${m.day(p.likely)}</p>`}
      <div class="meet"><div class="stop">${pin(i)}<div class="where"><b>${names[i]}</b><span>km ${km(p.at)}${i < last && html`, stops ${m.places[i].stop} min`}</span></div></div>
        <dl><div><dt>Be there by</dt><dd>${near(Math.max(0, p.best - 900), p.likely)}</dd></div><div class="main"><dt>Likely</dt><dd>${m.time(p.likely)}</dd></div>
          <div><dt>Latest</dt><dd>${near(p.worst, p.likely)}</dd></div><div><dt>Cut-off</dt><dd>${m.limits[i] ? near(m.limits[i], p.likely) : '–'}</dd></div><div class="write"><dt>Came in at</dt><dd></dd></div></dl>
        ${s && html`<ul>${water.has(i) && html`<li>Fill ${fill(i)} of water</li>`}${contents(m, s).map((x) => html`<li>${x.text}</li>`)}</ul>`}</div>`;
  });

  return html`<section class="screen"><div class="bar"><h2>Cards to print</h2>${segments('ui.card', [['runner', 'Runner'], ['crew', 'Crew'], ['both', 'Both'], ['tags', 'Bag labels']], m.ui.card)}
      ${segments('ui.times', [['clock', 'Clock time'], ['race', 'Race time']], m.ui.times)}${tick('ui.profile', m.ui.profile, 'Race profile')}<button type="button" class="primary" data-do="print">Print or save as PDF</button></div>
    <div class="field wide-field"><label for="f-race.note">Note on the cards</label>${field('race.note', 'text', race.note, html`placeholder="Crew phone, bib number, car park" maxlength="200"`)}</div>
    <p class="soft">The runner card is 10.5 cm wide, to fold into a pocket or a phone case. Print at 100%. Everything reads in black and white.</p>
    <div class="row"><button type="button" data-do="crew-link">Link for my crew</button><button type="button" data-do="send-crew">Send as a message</button>${!course.rough && html`<button type="button" data-do="watch-gpx">GPX for my watch</button>`}</div>
    <p class="soft">The link opens this whole plan on their phone, where they can note when you come in and see the new times. It holds your aid stations, notes, fuel and pace, but no recorded runs, and nothing is sent back to you. The message is only text. ${!course.rough && 'The GPX has your aid stations as waypoints, each named with its likely time.'}</p></section>
  <div class="paper ${m.ui.card}">
    <article class="card runner">${top('Runner')}${picture(366, 'stripes-runner')}${runner}
      <p class="foot">Under each time: from a good day to a bad day. Finish ${m.when(end.likely)}.</p>${race.note && html`<p class="note">${race.note}</p>`}</article>
    <article class="card crew">${top('Crew')}${picture(660, 'stripes-crew')}
      ${crew.length ? html`${meet}<p class="foot">“Be there by” is 15 minutes before a very good day. One race in ten comes in after “Latest”.</p>` : html`<p>No aid station has crew. Tick “Crew” on one under Course.</p>`}
      ${race.note && html`<p class="note">${race.note}</p>`}</article>
    <div class="labels">${labels(m)}</div></div>`;
}

/** One label for each drop bag, to tape on the bag and to pack by. */
function labels(m) {
  const mine = m.plan.supplies.filter((s) => s.point > 0 && m.places[s.point].bag);
  if (!mine.length) return html`<article class="card"><p class="facts">No aid station has a drop bag. Tick “Drop bag” on one under Course.</p></article>`;
  return mine.map((s) => html`<article class="card label"><header><h3>${m.names[s.point]}</h3><span>Drop bag, km ${km(m.sim.points[s.point].at)}</span></header>
    <p class="facts">${m.race.name}, ${m.dateText}. Likely in at ${m.when(m.sim.points[s.point].likely, 'clock')}.</p>
    <dl><div class="write"><dt>Name</dt><dd></dd></div><div class="write"><dt>Bib</dt><dd></dd></div></dl>
    <ul>${contents(m, s).map((x) => html`<li>${x.text}</li>`)}</ul>${m.race.note && html`<p class="note">${m.race.note}</p>`}</article>`);
}

export function races(all, current, armed) {
  return html`<div class="bar"><h2>My races</h2><button type="button" class="quiet" data-do="close-races">Close</button></div>
    ${all.length ? html`<ul class="races">${all.map((r) => html`<li><div><b>${r.name}</b><small>${r.date}, ${r.km.toFixed(1)} km</small></div>
      ${r.id === current ? html`<span class="soft">Open now</span>` : html`<button type="button" data-do="open-kept" data-id="${r.id}" aria-label="Open ${r.name}">Open</button>
        <button type="button" class="quiet" data-do="drop-kept" data-id="${r.id}" aria-label="Delete ${r.name}">${armed === r.id ? 'Really delete?' : 'Delete'}</button>`}</li>`)}</ul>`
      : html`<p class="soft">Every race you open is kept here, with its aid stations and bags.</p>`}
    <p class="soft">They stay in this browser. Your pace, fuel and products are the same for all of them. A plan file moves one race, with your pace, to another device.</p>
    <div class="row"><button type="button" data-do="save-plan">Save this plan as a file</button><button type="button" data-do="choose" data-input="plan-file">Open a plan file</button></div>`;
}

export function raceDay(m) {
  const { live, sim, names, plan } = m, last = names.length - 1, real = [0, ...m.real], at = real.findLastIndex((t) => t !== null), next = at + 1;
  const end = live.points[last], late = Math.round((end.likely - sim.points[last].likely) / 60), when = (t) => m.when(t, 'clock');
  const gap = (t, planned) => { const d = Math.round((t - planned) / 60); return d ? `${span(Math.abs(d) * 60)} ${d > 0 ? 'behind' : 'ahead of'} plan` : 'on plan'; };
  const mixed = real.filter((t) => t !== null).some((t, i, all) => i && t <= all[i - 1]);
  const s = m.livePlan.sections[at], leg = m.livePlan.legs.find((l) => l.from === at), ahead = live.sections[at], who = m.guest ? 'Runner is at' : 'I am at';
  // What is in the bags was packed for the plan. Until the next bag, is it enough for the race as it goes?
  const until = plan.supplies.find((x) => x.point > at)?.point ?? last, sum = (p, key) => p.sections.slice(at, until).reduce((t, x) => t + x[key], 0);
  const carbs = sum(m.livePlan, 'carbs') - sum(plan, 'carbs'), dark = (x) => x.sections.slice(at, until).some((y) => y.mayBeDark);
  return html`<section>
    ${mixed && html`<p class="warn">These times are not in order. Check them below.</p>`}
    ${at === last ? html`<h2>Finished in ${span(real[last])}</h2><p>${gap(real[last], sim.points[last].likely)}. Well run.</p>` : html`
    <div class="now"><div><p class="soft">Next, in ${km(ahead.distance)} km with ${Math.round(ahead.up)} m up and ${Math.round(ahead.down)} m down</p><h2>${names[next]}</h2>
        <p class="eta">${when(live.points[next].likely)}</p><p>Between ${when(live.points[next].best)} and ${when(live.points[next].worst)}.</p>${m.limits[next] && html`<p>Cut-off: ${cutoff(m, next, live.points[next])}</p>`}</div>
      <div><p class="soft">Take from ${names[at]}</p><p>${things(s.items) || 'No food'}${leg ? `, and fill ${litres(Math.min(leg.water, m.fuel.flasks))}` : ', no water here'}</p>
        ${ahead.dark > 600 && html`<p>Dark for ${span(ahead.dark)} of it.</p>`}
        <button type="button" class="primary" data-do="here-now" data-id="${m.places[next].id}">${who} ${names[next]} now</button></div></div>
    ${at > 0 && carbs >= 25 && html`<p class="warn">Until ${names[until]} you need about ${round(carbs, 5)} g more carbs than was packed. Take extra at ${names[at]}.</p>`}
    ${at > 0 && dark(live) && !dark(sim) && html`<p class="warn">It can get dark before ${names[until]}, which was not in the plan. Take a headlamp.</p>`}
    <p>Finish: <b>${when(end.likely)}</b>, between ${when(end.best)} and ${when(end.worst)}. ${at ? `${late ? `${span(Math.abs(late) * 60)} ${late > 0 ? 'later' : 'earlier'} than planned` : 'As planned'}.` : 'This is the plan until you log your first aid station.'}</p>
    ${at > 0 && m.liveGoal && html`<p>${m.liveGoal.reached ? `To still make ${span(m.race.goal)}, run ${Math.abs(m.liveGoal.push * 100).toFixed(0)}% ${m.liveGoal.push < 0 ? 'faster' : 'slower'} than your own pace from here.` : `${span(m.race.goal)} is out of reach now.`}</p>`}`}</section>
  <section><h2>Every aid station</h2><div class="scroll"><table class="log"><thead><tr><th>Aid station</th><th class="wide">Plan</th><th>Came in at</th><th>Now likely</th><th class="wide">Cut-off</th></tr></thead><tbody>
    ${m.places.slice(1).map((place, k) => { const i = k + 1, p = live.points[i], t = real[i]; return html`<tr class="${i === last ? 'last' : ''}"><th scope="row"><div class="place"><span class="pin">${i === last ? 'F' : i}</span><span>${names[i]}<small>km ${km(p.at)}</small><span class="narrow">${t === null && i > at && m.limits[i] && cutoff(m, i, p)}</span></span></div></th>
      <td class="wide">${when(sim.points[i].likely)}</td><td><input type="time" id="log-${place.id}" data-set="race.log.${place.id}" data-as="arrival" data-near="${Math.round(p.likely)}" value="${t === null ? '' : m.clock(t)}" aria-label="Came in at ${names[i]}"></td>
      <td>${t !== null ? gap(t, sim.points[i].likely) : i < at ? html`<span class="soft">Not noted</span>` : html`<b>${when(p.likely)}</b><small>${when(p.best)} to ${when(p.worst)}</small>`}</td>
      <td class="wide">${t !== null && m.limits[i] ? (t <= m.limits[i] ? 'Made it' : 'Missed') : i < at ? '' : cutoff(m, i, p)}</td></tr>`; })}</tbody></table></div>
    <p class="soft">Each time you note moves the ones after it: the longer you have run, the more your pace so far counts. What to take follows the new times; your cards and bags stay as planned. Everything is kept on this device and works without a signal.</p>
    ${at > 0 && html`<div class="row"><button type="button" data-do="clear-log">Clear all times</button></div>`}</section>`;
}
