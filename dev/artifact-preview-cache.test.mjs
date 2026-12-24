import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearPreviews, forgetPreview, readPreview, rememberPreview,
} from '../src/modules/collections/artifactPreviewCache.js';

// Node has no IndexedDB, exercising the same fallback used when storage is unavailable.
const file = new Blob(['<main>课堂</main>']);
const item = { id: 'lesson', updated_at: 'v1', size: file.size };

test('HTML preview reuse requires the same account, document, version and size', async () => {
  await rememberPreview('alice', item, file);
  assert.equal(await readPreview('bob', item), null);
  assert.equal(await readPreview(undefined, item), null);
  assert.equal(await readPreview('alice', { ...item, id: 'other' }), null);
  assert.equal(await readPreview('alice', { ...item, updated_at: 'v2' }), null);
  assert.equal(await readPreview('alice', { ...item, size: file.size + 1 }), null);
  assert.equal(await readPreview('alice', { ...item }), file);
  await clearPreviews();
});

test('incomplete files are skipped and deletion and logout discard cached previews', async () => {
  await rememberPreview('alice', item, file.slice(0, 1));
  assert.equal(await readPreview('alice', item), null);
  await rememberPreview('alice', item, file);
  await forgetPreview('alice', item);
  assert.equal(await readPreview('alice', item), null);
  await rememberPreview('alice', item, file);
  await clearPreviews();
  assert.equal(await readPreview('alice', item), null);
});
