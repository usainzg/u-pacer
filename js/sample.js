// A made-up race, so the app has something to show before you open your own.
const SHAPE = [[0, 450], [2, 480], [9, 1650], [16, 760], [21, 1240], [27, 820], [35.8, 2010], [42, 900], [50, 1380], [56, 980], [64, 1720], [71, 1010], [75, 1230], [80, 520], [82, 450]];

export function samplePoints() {
  const points = [], step = 25, end = SHAPE.at(-1)[0] * 1000;
  let lng = -0.72, lat = 42.71, k = 0;
  for (let d = 0; d <= end; d += step) {
    while (k < SHAPE.length - 2 && d / 1000 > SHAPE[k + 1][0]) k++;
    const [a, low] = SHAPE[k], [b, high] = SHAPE[k + 1], t = Math.min(1, (d / 1000 - a) / (b - a));
    const eased = t * 0.55 + (0.5 - Math.cos(t * Math.PI) / 2) * 0.45;
    const ripple = Math.sin(d / 310) * 5 + Math.sin(d / 830) * 9;
    points.push([lng, lat, Math.round((low + (high - low) * eased + ripple) * 10) / 10]);
    const heading = (d / end) * 2 * Math.PI + Math.sin(d / 1900) * 0.9;
    lng += (Math.sin(heading) * step) / (111195 * Math.cos((lat * Math.PI) / 180));
    lat += (Math.cos(heading) * step) / 111195;
  }
  return points;
}

export const SAMPLE_STATIONS = [
  { name: 'Larch hut', km: 16, stop: 3, water: true, bag: false, crew: false, cutoff: null, eat: 0 },
  { name: 'Mill bridge', km: 27, stop: 6, water: true, bag: false, crew: true, cutoff: 5.5 * 3600, eat: 20 },
  { name: 'Riverside school', km: 42, stop: 15, water: true, bag: true, crew: true, cutoff: 8.5 * 3600, eat: 40 },
  { name: 'Stone chapel', km: 56, stop: 4, water: true, bag: false, crew: false, cutoff: 10.5 * 3600, eat: 0 },
  { name: 'High farm', km: 71, stop: 6, water: true, bag: true, crew: false, cutoff: 13.25 * 3600, eat: 20 },
];
export const SAMPLE_FINISH = 16 * 3600;

/** The third Saturday of the next June. */
export function sampleDate(now = new Date()) {
  const year = now.getFullYear() + (now.getMonth() > 4 ? 1 : 0), first = new Date(Date.UTC(year, 5, 1)).getUTCDay();
  return `${year}-06-${String(1 + ((6 - first + 7) % 7) + 14).padStart(2, '0')}`;
}
