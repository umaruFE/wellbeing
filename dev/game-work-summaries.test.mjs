import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import test from 'node:test';

const { outputFiles } = buildSync({
  entryPoints: ['api/src/lib/game-work-summaries.ts'],
  bundle: true,
  write: false,
  format: 'esm',
});
const source = Buffer.from(outputFiles[0].contents).toString('base64');
const { gameWorkSummaries } = await import('data:text/javascript;base64,' + source);

test('classification cards show the current draft title and only the chosen release', () => {
  const record = {
    id: 'sorting', draft: { lesson: { title: 'Art Table', subtitle: 'tools or colours' } },
    releases: [{ id: 'first', number: 1 }, { id: 'second', number: 2 }], activeReleaseId: 'first',
  };
  const [card, draft] = gameWorkSummaries('move-match', { activities: [record, { ...record, id: 'draft', releases: [] }] });
  assert.equal(card.title, 'Art Table');
  assert.equal(card.excerpt, 'tools or colours');
  assert.equal(card.version, 1);
  assert.equal(draft.version, 0);
});

test('doodle cards offer teaching for a saved word bank, and exclude unfinished blank workspaces', () => {
  const record = { id: 'drawing', title: 'Coastal Words', _publication: { version: 3, draft: { words: ['lighthouse'] } } };
  const cards = gameWorkSummaries('doodle', { draft: { title: '' }, items: [record, { id: 'draft', title: 'Harbour' }] });
  assert.deepEqual(cards.map(card => [card.id, card.version]), [['drawing', 3], ['draft', 0]]);
  assert.deepEqual(gameWorkSummaries('doodle', { draft: {} }), []);
});
