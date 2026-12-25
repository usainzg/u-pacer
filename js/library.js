// Keeps every race you have opened, in this browser's database. Your pace and products are shared by all of them.
let opened = null;
const base = () => (opened ??= new Promise((done, fail) => {
  const ask = indexedDB.open('u-pacer', 1);
  ask.onupgradeneeded = () => ask.result.createObjectStore('races', { keyPath: 'id' });
  ask.onsuccess = () => done(ask.result);
  ask.onerror = () => { opened = null; fail(ask.error); };
}));
async function run(mode, act) {
  const db = await base();
  return new Promise((done, fail) => {
    const task = db.transaction('races', mode), ask = act(task.objectStore('races'));
    task.oncomplete = () => done(ask.result);
    task.onabort = task.onerror = () => fail(task.error);
  });
}
/** entry: { id, name, date, km, saved, race, packed } */
export const keep = (entry) => run('readwrite', (races) => races.put(entry));
export const take = (id) => run('readonly', (races) => races.get(id));
export const drop = (id) => run('readwrite', (races) => races.delete(id));
/** All of them, the next race first. */
export const everyRace = async () => (await run('readonly', (races) => races.getAll()))
  .map(({ id, name, date, km }) => ({ id, name, date, km })).sort((a, b) => b.date.localeCompare(a.date));
