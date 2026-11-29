import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { transformSync } from 'esbuild';

const source = readFileSync(new URL('../api/src/lib/speaking-work-summaries.ts', import.meta.url), 'utf8');
const { code } = transformSync(source, { loader: 'ts', format: 'esm' });
const { speakingWorkSummaries } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

test('My Works indexes the latest draft exactly once and keeps its saved teaching version', () => {
  const old = { id: 'draft-1730000001000', title: '原版', input: 'Read a book.' };
  const current = {
    ...old, title: '新版', input: '  Read in the library.  ', finalized: false,
    published: { title: '上次授课', content: '课堂内容' }, history: [{}, {}],
  };
  const works = speakingWorkSummaries({ draft: current, items: [old, { id: 'legacy', title: '旧草稿' }] });
  assert.deepEqual(works, [
    { id: old.id, title: '新版', excerpt: 'Read in the library.', version: 2, createdAt: new Date(1730000001000).toISOString() },
    { id: 'legacy', title: '旧草稿', excerpt: '', version: 0, createdAt: null },
  ]);
});

test('blank workspaces stay empty and current-only drafts appear as soon as they have content', () => {
  const draft = { id: 'current', title: '未命名口语活动', input: '  ' };
  assert.deepEqual(speakingWorkSummaries(), []);
  assert.deepEqual(speakingWorkSummaries({ draft, items: [] }), []);
  const [work] = speakingWorkSummaries({ draft: { ...draft, input: 'A short sentence.' }, items: [] });
  assert.equal(work.id, 'current');
  assert.equal(work.excerpt, 'A short sentence.');
  assert.equal(work.version, 0);
});
