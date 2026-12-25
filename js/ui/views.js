// The HTML of each part of the page. `m` is the worked-out plan from app.js.
import { ROUGH } from '../course.js';
import { km, litres, pace, span } from '../format.js';
import { KINDS } from '../fuel.js';
import { GRADES, LITTLE } from '../pace.js';
import { curveChart, profile } from './charts.js';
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

const TABS = [['splits', 'Splits'], ['course', 'Course'], ['pace', 'My pace'], ['fuel', 'Fuel'], ['bags', 'Drop bags'], ['cards', 'Cards']];
export const tabs = (m) => TABS.map(([id, name]) =>
  html`<button type="button" role="tab" id="tab-${id}" aria-controls="view" aria-selected="${id === m.ui.tab ? 'true' : 'false'}" tabindex="${id === m.ui.tab ? 0 : -1}" data-do="pick" data-path="ui.tab" data-value="${id}">${name}</button>`);

export function head(m, width, zones) {
  const { race, course, sim } = m, end = sim.points.at(-1), dark = sim.sections.reduce((t, s) => t + s.dark, 0);
  const goal = (key, name) => html`<div class="${key}"><dt>${name}</dt><dd>${span(end[key])}</dd><dd class="soft">${m.when(end[key], 'clock')}</dd></div>`;
  return html`<div class="title">
      <div class="who">${field('race.name', 'text', race.name, html`class="race" aria-label="Race name" maxlength="80"`)}
        <p class="soft">${km(course.distance)} km, ${Math.round(course.up)} m up, ${Math.round(course.down)} m down, ${dark ? `${span(dark)} h in the dark` : 'all in daylight'}${race.sample && '. A made-up race: open your own GPX to replace it.'}</p>
        <div class="start"><label>Start ${field('race.date', 'date', race.date, html`type="date"`)}</label>
          <label><span class="hide">Start time</span>${field('race.time', 'time', race.time, html`type="time"`)}</label>
          <label><span class="hide">Time zone</span>${choice('race.zone', zones, race.zone, 'text', 'Time zone of the race')}</label></div></div>
      <dl class="finish" aria-label="Predicted finish">${goal('best', 'Best')}${goal('likely', 'Likely finish')}${goal('worst', 'Worst')}</dl></div>
    <div class="chart" id="profile-box">${profile(m, width)}</div>
    <p class="key"><span>The sky shows the light at the hour you get there.</span>${m.slopes.some((s) => s.level) && html`<span><i class="swatch"></i>Rough descent</span>`}</p>
    ${!course.hasEle && html`<p class="warn">This GPX has no elevation, so every section is timed as flat. Export it again with elevation for useful times.</p>`}`;
}

function cutoff(m, i) {
  const limit = m.limits[i], { likely, chance } = m.sim.points[i];
  if (!limit) return html`<span class="soft">–</span>`;
  const [kind, word] = chance >= 0.95 ? ['good', 'Safe'] : chance >= 0.7 ? ['tight', 'Tight'] : ['bad', 'At risk'];
  const spare = limit - likely;
  return html`<b class="state ${kind}">${word}</b>, ${Math.floor(chance * 100)}% make it<small>${m.when(limit)}, ${span(Math.abs(spare))} ${spare < 0 ? 'late' : 'spare'}</small>`;
}

export function splits(m) {
  const { sim, names } = m;
  return html`<section>
    <div class="bar"><h2>When you reach each aid station</h2>${segments('ui.times', [['clock', 'Clock time'], ['race', 'Race time']], m.ui.times)}</div>
    <div class="scroll"><table class="splits"><thead><tr><th>Aid station</th><th class="wide">Section</th><th class="wide">On the move</th><th>Best</th><th>Likely</th><th>Worst</th><th class="wide">Stop</th><th class="wide">Cut-off</th></tr></thead>
    <tbody>${sim.points.slice(1).map((p, k) => {
      const i = k + 1, s = sim.sections[k], last = i === sim.points.length - 1;
      return html`<tr class="${last ? 'last' : ''}"><th scope="row"><div class="place"><span class="pin">${last ? 'F' : i}</span><span>${names[i]}<small>km ${km(p.at)}</small><span class="narrow">${m.limits[i] && cutoff(m, i)}</span></span></div></th>
        <td class="wide">${km(s.distance)} km<small>+${Math.round(s.up)} / −${Math.round(s.down)} m</small></td>
        <td class="wide">${span(s.likely)}<small>${pace(s.likely / (s.distance / 1000 || 1))} /km${s.dark > 600 && `, ${span(s.dark)} dark`}</small></td>
        <td>${m.when(p.best)}</td><td class="main">${m.when(p.likely)}</td><td>${m.when(p.worst)}</td>
        <td class="wide">${last ? '' : `${m.places[i].stop} min`}</td><td class="wide">${cutoff(m, i)}</td></tr>`;
    })}</tbody></table></div>
    <p class="soft">The race is run 500 times with good and bad days. One in ten is faster than best, and one in ten slower than worst. A cut-off is safe when at least 95% of them make it, and at risk under 70%.</p>
    ${sim.points.length === 2 && html`<p class="warn">This race has no aid stations yet. <button type="button" class="link" data-do="pick" data-path="ui.tab" data-value="course">Add them under Course</button>.</p>`}
  </section>`;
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
      <textarea id="paste" rows="5" aria-label="List of aid stations"></textarea><div class="row"><button type="button" data-do="paste-stations">Use this list</button></div></details>
    <div class="fields two">${row('Finish cut-off', field('race.finishCutoff', 'span', race.finishCutoff ? span(race.finishCutoff) : '', html`placeholder="none" aria-label="Finish cut-off"`), 'h:mm')}
      <div class="field">${tick('race.finishCrew', race.finishCrew, 'My crew is at the finish')}</div></div></section>
  <section><h2>Descents</h2><p class="soft">A GPX says how steep a descent is, not how rough. The first choice is a guess from steepness, so correct the ones you know.</p>
    ${slopes.length ? html`<div class="scroll"><table class="edit"><thead><tr><th>Where</th><th>Drop</th><th>Average</th><th>Ground</th></tr></thead><tbody>${slopes.map((s) => html`<tr>
      <td data-l="Where">km ${km(s.from)} to ${km(s.to)}</td><td data-l="Drop">${Math.round(s.drop)} m</td><td data-l="Average">−${Math.abs(s.grade).toFixed(0)}%</td>
      <td data-l="Ground">${choice(`race.levels.${s.id}`, ROUGH.map((r, i) => [i, r.slow ? `${r.name}, ${r.slow * 100}% slower` : r.name]), s.level, 'whole', `Ground from km ${km(s.from)}`)}</td></tr>`)}</tbody></table></div>`
      : html`<p class="soft">No descent of 100 m or more.</p>`}</section>`;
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
  const { race, sim, plan, names } = m, last = sim.points.length - 1;
  /** From best to worst, naming the day once when both fall on it. */
  const range = (p) => {
    const a = m.when(p.best), b = m.when(p.worst), day = b.split(' ')[0];
    return `${a} to ${b.includes(' ') && a.startsWith(`${day} `) ? b.slice(day.length + 1) : b}`;
  };
  const line = (p) => html`<b>${m.when(p.likely)}</b><small>${range(p)}</small>`;
  const crew = m.places.map((p, i) => i).filter((i) => i > 0 && m.places[i].crew);
  const supplyAt = new Map(plan.supplies.map((s) => [s.point, s]));
  const water = new Map(plan.legs.map((l) => [l.from, l]));
  const facts = `${m.dateText}, start ${race.time}. ${km(m.course.distance)} km, ${Math.round(m.course.up)} m up.`;
  return html`<section class="screen"><div class="bar"><h2>Cards to print</h2>${segments('ui.card', [['runner', 'Runner'], ['crew', 'Crew'], ['both', 'Both']], m.ui.card)}
      ${segments('ui.times', [['clock', 'Clock time'], ['race', 'Race time']], m.ui.times)}<button type="button" class="primary" data-do="print">Print or save as PDF</button></div>
    <div class="field wide-field"><label for="f-race.note">Note on the cards</label>${field('race.note', 'text', race.note, html`placeholder="Crew phone, bib number, car park" maxlength="200"`)}</div>
    <p class="soft">The runner card is 10.5 cm wide, to fold into a pocket or a phone case. Print at 100%.</p></section>
  <div class="paper ${m.ui.card}">
    <article class="card runner"><h3>${race.name}</h3><p>${facts} Finish ${m.when(sim.points[last].likely)} (${range(sim.points[last])}).</p>
      <table><thead><tr><th>Place</th><th>Arrive</th><th>Until the next one</th></tr></thead><tbody>${sim.points.map((p, i) => { const s = sim.sections[i], f = plan.sections[i], w = water.get(i); return html`<tr>
        <th scope="row">${names[i]}<small>km ${km(p.at)}</small></th><td>${i ? line(p) : html`<b>${m.when(0)}</b>`}${m.limits[i] && html`<small class="ink">Cut-off ${m.when(m.limits[i])}</small>`}</td>
        <td>${s ? html`${km(s.distance)} km, +${Math.round(s.up)} m, ${span(s.likely)}<small class="ink">${things(f.items)}</small>${w && html`<small class="ink">Fill ${litres(Math.min(w.water, m.fuel.flasks))}${supplyAt.has(i) && i > 0 ? (m.places[i].bag ? '. Pick up your bag' : '. Restock from your crew') : ''}</small>`}${!w && html`<small class="ink">No water here</small>`}` : 'Done'}</td></tr>`; })}</tbody></table>
      ${race.note && html`<p>${race.note}</p>`}</article>
    <article class="card crew"><h3>${race.name}: crew</h3><p>${facts}</p>
      ${crew.length ? html`<table><thead><tr><th>Where</th><th>Be there by</th><th>Likely</th><th>Latest</th><th>Hand over</th></tr></thead><tbody>${crew.map((i) => { const p = sim.points[i], s = supplyAt.get(i); return html`<tr>
        <th scope="row">${names[i]}<small>km ${km(p.at)}</small>${m.limits[i] && html`<small>Cut-off ${m.when(m.limits[i])}</small>`}</th><td>${m.when(Math.max(0, p.best - 900))}</td><td><b>${m.when(p.likely)}</b>${i < last && html`<small>Stops ${m.places[i].stop} min</small>`}</td><td>${m.when(p.worst)}</td>
        <td>${s ? html`<ul>${contents(m, s).map((x) => html`<li>${x.text}</li>`)}</ul>` : ''}${water.has(i) && html`<small class="ink">Fill ${litres(Math.min(water.get(i).water, m.fuel.flasks))} of water</small>`}</td></tr>`; })}</tbody></table>
        <p>“Be there by” is 15 minutes before the best time. One race in ten arrives after the latest time.</p>` : html`<p>No aid station has crew. Tick “Crew” on one under Course.</p>`}
      ${race.note && html`<p>${race.note}</p>`}</article></div>`;
}
