// Turns the time of each section into carbs, water and sodium, then into things to pack.

export const KINDS = { drink: 'Drink mix', gel: 'Gel or chew', solid: 'Solid food', salt: 'Salt capsule' };

/**
 * sections: from simulate(). places: one per point (start, stations, finish) with { water, bag, crew, eat }.
 * fuel: { carbs g/h, water ml/h, sodium mg/h, heat %, packFor, flasks ml, spare, products }.
 *
 * Gives { sections, legs, supplies, shopping, totals }.
 *  sections[i]: { hours, carbs, water, sodium (needed), eaten (at the station before), items: [{ product, count }],
 *                 givenCarbs, givenSodium }
 *  legs: water carried between refills: [{ from, to, water, over }]
 *  supplies: where you pick things up, start first: [{ point, to, items, light }]
 */
export function planFuel(sections, places, fuel) {
  const food = fuel.products.filter((p) => p.kind !== 'salt' && p.carbs > 0 && p.share > 0);
  const salt = fuel.products.find((p) => p.kind === 'salt' && p.sodium > 0);
  const shares = food.reduce((t, p) => t + p.share, 0);
  // Whole gels cannot match every section exactly, so what is left over is carried to the next one.
  const given = new Map(food.map((p) => [p.id, 0]));
  let wanted = 0, got = 0, saltOwed = 0;

  const out = sections.map((s, i) => {
    const hours = s[fuel.packFor] / 3600, water = hours * fuel.water * (1 + (fuel.heat / 100) * s.heat);
    const carbs = hours * fuel.carbs, sodium = hours * fuel.sodium, eaten = Math.min(carbs, places[i].eat || 0);
    const counts = new Map();
    wanted += carbs - eaten;
    let drunk = 0;
    for (;;) {
      const left = wanted - got;
      const next = food
        .filter((p) => left > p.carbs / 2 && (p.kind !== 'drink' || drunk + p.ml <= water + p.ml * 0.25))
        .map((p) => ({ p, owed: (wanted * p.share / shares - given.get(p.id)) / p.carbs }))
        .sort((a, b) => b.owed - a.owed)[0]?.p;
      if (!next) break;
      counts.set(next, (counts.get(next) ?? 0) + 1);
      given.set(next.id, given.get(next.id) + next.carbs);
      got += next.carbs;
      if (next.kind === 'drink') drunk += next.ml;
    }
    const sum = (key) => [...counts].reduce((t, [p, n]) => t + p[key] * n, 0);
    saltOwed += sodium - sum('sodium');
    if (salt) {
      const n = Math.max(0, Math.round(saltOwed / salt.sodium));
      if (n) counts.set(salt, n);
      saltOwed -= n * salt.sodium;
    }
    saltOwed = Math.max(saltOwed, -sodium); // salty food early on does not cover the whole race
    const items = fuel.products.filter((p) => counts.get(p)).map((product) => ({ product, count: counts.get(product) }));
    return { hours, carbs, water, sodium, eaten, items, givenCarbs: sum('carbs'), givenSodium: sum('sodium') };
  });

  /** Sections grouped by where something can be picked up. */
  const group = (stopsHere) => {
    const starts = places.slice(0, -1).flatMap((p, i) => (i === 0 || stopsHere(p) ? [i] : []));
    return starts.map((from, k) => ({ from, to: starts[k + 1] ?? sections.length }));
  };
  const legs = group((p) => p.water).map(({ from, to }) => {
    const water = out.slice(from, to).reduce((t, s) => t + s.water, 0);
    return { from, to, water, over: Math.max(0, water - fuel.flasks) };
  });

  const spare = food.find((p) => p.kind === 'gel') ?? food.find((p) => p.kind === 'solid') ?? food[0];
  let lit = false;
  const supplies = group((p) => p.bag || p.crew).map(({ from, to }) => {
    const counts = new Map();
    for (const s of out.slice(from, to)) for (const { product, count } of s.items) counts.set(product, (counts.get(product) ?? 0) + count);
    if (spare && fuel.spare) counts.set(spare, (counts.get(spare) ?? 0) + fuel.spare);
    // A light is packed for a slow day too, and at the last pick-up before it gets dark.
    const dark = sections.slice(from, to).some((s) => s.mayBeDark);
    const light = dark ? (lit ? 'Spare headlamp battery' : 'Headlamp') : null;
    lit ||= dark;
    return { point: from, to, light, items: fuel.products.filter((p) => counts.get(p)).map((product) => ({ product, count: counts.get(product) })) };
  });

  const sumOf = (key) => out.reduce((t, s) => t + s[key], 0);
  return {
    sections: out, legs, supplies,
    shopping: fuel.products.flatMap((product) => {
      const count = supplies.reduce((t, s) => t + (s.items.find((i) => i.product === product)?.count ?? 0), 0);
      return count ? [{ product, count }] : [];
    }),
    totals: {
      hours: sumOf('hours'), carbs: sumOf('carbs'), water: sumOf('water'), sodium: sumOf('sodium'),
      eaten: sumOf('eaten'), givenCarbs: sumOf('givenCarbs'), givenSodium: sumOf('givenSodium'),
    },
  };
}
