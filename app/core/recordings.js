// ================= your own recordings, on this device only =================
// Record yourself while you practise and listen back (docs/practice-research.md: you hear rushing, dragging and tone
// you miss while playing). Stored in this browser's IndexedDB, never uploaded: audio is heavy and only useful here.
// One record per take: { id, key ("<item id>/<part key>"), at (ms), bpm, secs, mime, blob }; the last KEEP per part.
const DB = "pa-recordings", STORE = "takes", KEEP = 5;
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" }).createIndex("key", "key");
    r.onsuccess = () => res(r.result); r.onerror = () => { dbp = null; rej(r.error); };
  });
  return dbp;
}
const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(STORE, mode), q = fn(t.objectStore(STORE)); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
// the takes of one part, newest first
async function takesOf(key) {
  const all = await tx("readonly", s => s.index("key").getAll(key));
  return (all || []).sort((a, b) => b.at - a.at);
}
async function saveTake(take) {
  await tx("readwrite", s => s.put(take));
  const old = (await takesOf(take.key)).slice(KEEP);
  for (const t of old) await deleteTake(t.id);
}
const deleteTake = id => tx("readwrite", s => s.delete(id));

export { KEEP, deleteTake, saveTake, takesOf };
