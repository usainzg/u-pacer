// Reads a list of aid stations copied from a race website.
const VALUE = String.raw`(\d+(?:[.,]\d+)?)`;
const KM = [new RegExp(`${VALUE}\\s*km\\b`, 'i'), new RegExp(`\\bkm\\.?\\s*${VALUE}`, 'i'), /(\d+[.,]\d+)/, /(\d+)/];

/** [{ km, name }] from one line each, with the kilometres stretched by `scale`. Lines without one inside the race are skipped. */
export function readStations(text, length, scale = 1) {
  return text.split('\n').flatMap((line) => {
    const plain = line.replace(/^\s*\d+\s*[.)]\s+(?=.*\d)/, ''); // "3. Hut 16 km"
    const found = KM.map((r) => plain.match(r)).find(Boolean);
    if (!found) return [];
    const km = Math.round(Number(found[1].replace(',', '.')) * scale * 100) / 100;
    const name = plain.replace(found[0], ' ').replace(/\s+/g, ' ').replace(/^[\s:;,\-–|()]+|[\s:;,\-–|()]+$/g, '').slice(0, 60);
    return km > 0 && km < length ? [{ km, name: name || `Aid station at km ${found[1]}` }] : [];
  });
}
