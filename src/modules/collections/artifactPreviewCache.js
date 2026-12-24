import { openDB } from 'idb';

// Only look up entries from the authenticated list. Store the original bytes,
// never a running document or its state. The server remains the source of truth.
const maxBytes = 256 * 1024 * 1024;
const store = 'documents';
let connection;
let latest;

function database() {
  if (!connection) {
    connection = openDB('wellbeing-artifact-previews', 1, {
      upgrade(db) {
        db.createObjectStore(store).createIndex('saved', 'saved');
      },
      terminated() { connection = undefined; },
    }).catch(() => null);
  }
  return connection;
}

function cacheKey(owner, item) {
  return owner && item?.id && item.updated_at ? owner + '/' + item.id : null;
}

export async function readPreview(owner, item) {
  const key = cacheKey(owner, item);
  if (!key) return null;
  try {
    const entry = latest?.key === key ? latest : await (await database())?.get(store, key);
    if (entry?.version !== item.updated_at || !(entry.blob instanceof Blob) ||
        (item.size && entry.blob.size !== item.size)) return null;
    latest = entry;
    return entry.blob;
  } catch {
    return null;
  }
}

export async function rememberPreview(owner, item, blob) {
  const key = cacheKey(owner, item);
  if (!key || !blob.size || (item.size && item.size !== blob.size)) return;
  const entry = { key, version:item.updated_at, blob, saved:Date.now() };
  latest = entry;
  try {
    const db = await database();
    if (!db || latest !== entry) return;
    const tx = db.transaction(store, 'readwrite');
    const done = tx.done.catch(() => {});
    await tx.store.put(entry, key);
    let bytes = 0;
    let count = 0;
    for (let cursor = await tx.store.index('saved').openCursor(null, 'prev'); cursor; cursor = await cursor.continue()) {
      bytes += cursor.value.blob.size;
      if (bytes > maxBytes || ++count > 32) await cursor.delete();
    }
    await done;
  } catch {
    // Storage may be disabled or full. The in-memory copy still works.
  }
}

export async function forgetPreview(owner, item) {
  const key = cacheKey(owner, item);
  if (!key) return;
  if (latest?.key === key) latest = undefined;
  try { await (await database())?.delete(store, key); } catch { /* Best effort. */ }
}

export async function clearPreviews() {
  latest = undefined;
  try { await (await database())?.clear(store); } catch { /* Storage is optional. */ }
}
