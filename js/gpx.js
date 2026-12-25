// Reads a race GPX: the line to follow and the places marked on it.
const SKIP = /^(peak|summit|sight|scenic|danger|parking|left|right|straight|sharp|slight|u-?turn)/i;

export function readRace(text, fileName = '') {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('This file is not valid GPX.');
  const all = (tag) => [...doc.getElementsByTagNameNS('*', tag)];
  const place = (n) => {
    const lng = parseFloat(n.getAttribute('lon')), lat = parseFloat(n.getAttribute('lat'));
    return Math.abs(lng) <= 180 && Math.abs(lat) <= 85 ? [lng, lat] : null;
  };
  const child = (n, tag) => [...n.children].find((c) => c.localName === tag)?.textContent.trim() ?? '';
  const nodes = all('trkpt').length ? all('trkpt') : all('rtept');
  const points = [];
  for (const n of nodes) {
    const p = place(n), last = points.at(-1);
    if (!p || (last && last[0] === p[0] && last[1] === p[1])) continue;
    const ele = parseFloat(child(n, 'ele'));
    points.push([p[0], p[1], Number.isFinite(ele) ? ele : null]);
  }
  if (points.length < 2) throw new Error('This GPX file has no track or route in it.');
  const owner = nodes[0].closest('trk, rte'), meta = all('metadata')[0];
  const name = (owner && child(owner, 'name')) || (meta && child(meta, 'name')) || fileName.replace(/\.gpx$/i, '');
  const places = all('wpt').flatMap((n) => {
    const p = place(n), type = child(n, 'type'), sym = child(n, 'sym');
    if (!p || SKIP.test(type) || SKIP.test(sym)) return [];
    return [{ lng: p[0], lat: p[1], name: child(n, 'name') }];
  });
  return { name: name.slice(0, 80), points, places };
}
