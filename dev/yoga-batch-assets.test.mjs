import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function loadYogaModel() {
  const context = vm.createContext({ URL });
  for (const filename of [
    '../public/workbench-v6/prep-workbench-six-modules-v1/language-goals.js',
    '../workbench-ui/yoga/model.js',
  ]) {
    vm.runInContext(readFileSync(new URL(filename, import.meta.url), 'utf8'), context);
  }
  return context.YogaModel;
}

function makeConfirmedCourse(model) {
  const pages = [
    ['scene', null],
    ['transition', null],
    ['action', 'Tree Pose'],
    ['action', 'Warrior II'],
    ['return', 'Savasana'],
    ['ending', null],
  ].map(([type, pose]) => ({ type, pose, subtitle: 'Follow the light.' }));
  let state = model.createState();
  state = model.useBackendCourse(state, state.settings, { title: 'Batch Test', pages });
  state = model.selectVoice(state, model.VOICES[0].id);
  return model.confirmContent(state);
}

test('startAssets and finishAssets support multi-kind batch generation with failedKinds partial failure', () => {
  const model = loadYogaModel();
  let state = makeConfirmedCourse(model);
  const pages = state.draft.pages;
  const pageIds = pages.map(p => p.id);

  state = model.startAssets(state, {
    pageIds,
    requireVoice: true,
    kinds: ['background', 'voice'],
  });
  assert.equal(state.job.tasks.length, pages.length);

  const media = Object.fromEntries(pages.map((p, idx) => [
    p.id,
    idx === 1
      ? { background: `/uploads/yoga/p${idx}.png` }
      : { background: `/uploads/yoga/p${idx}.png`, voice: `/uploads/yoga/v${idx}.mp3` },
  ]));
  state = model.finishAssets(state, state.job.id, {
    media,
    failedKinds: {
      [pages[1].id]: ['voice'],
    },
  });

  assert.equal(state.job, null);
  assert.equal(state.lastJob.status, 'failed');
  assert.deepEqual(Array.from(state.lastJob.failedPageIds), [pages[1].id]);
  assert.deepEqual(Array.from(state.lastJob.completedPageIds), Array.from(pages).filter((_, i) => i !== 1).map(p => p.id));

  // Succeeded background on partially-failed page is preserved while failed voice stays missing
  assert.equal(state.draft.pages[1].assets.background, 'ready');
  assert.equal(state.draft.pages[1].backgroundUrl, '/uploads/yoga/p1.png');
  assert.equal(state.draft.pages[1].assets.voice, 'missing');
  assert.equal(state.draft.pages[0].assets.voice, 'ready');
  assert.equal(state.draft.pages[0].voiceUrl, '/uploads/yoga/v0.mp3');

  assert.doesNotThrow(() => model.validateState(state));
});

test('finishAssets keeps backward compatibility with failed: true and failed: [pageId]', () => {
  const model = loadYogaModel();
  const base = makeConfirmedCourse(model);
  const pages = base.draft.pages;

  let allFailed = model.startAssets(base, { kinds: ['background', 'voice'] });
  allFailed = model.finishAssets(allFailed, allFailed.job.id, {
    failed: true,
    media: { [pages[0].id]: { background: '/uploads/yoga/p0.png', voice: '/uploads/yoga/v0.mp3' } },
  });
  assert.equal(allFailed.lastJob.status, 'failed');
  assert.equal(allFailed.lastJob.failedPageIds.length, pages.length);
  assert.equal(allFailed.draft.pages[0].assets.background, 'missing');
  assert.equal(allFailed.draft.pages[0].assets.voice, 'missing');
  assert.doesNotThrow(() => model.validateState(allFailed));

  let oneFailed = model.startAssets(base, { kinds: ['background', 'voice'] });
  oneFailed = model.finishAssets(oneFailed, oneFailed.job.id, {
    failed: [pages[1].id],
    media: {
      [pages[0].id]: { background: '/uploads/yoga/p0.png', voice: '/uploads/yoga/v0.mp3' },
      [pages[1].id]: { background: '/uploads/yoga/p1.png', voice: '/uploads/yoga/v1.mp3' },
    },
  });
  assert.equal(oneFailed.lastJob.status, 'failed');
  assert.deepEqual(Array.from(oneFailed.lastJob.failedPageIds), [pages[1].id]);
  assert.equal(oneFailed.draft.pages[0].assets.background, 'ready');
  assert.equal(oneFailed.draft.pages[1].assets.background, 'missing');
  assert.equal(oneFailed.draft.pages[1].assets.voice, 'missing');
  assert.doesNotThrow(() => model.validateState(oneFailed));
});

test('yoga source syntax and packaged yoga.html batch controls are in place', () => {
  const modelPath = new URL('../workbench-ui/yoga/model.js', import.meta.url).pathname;
  const appPath = new URL('../workbench-ui/yoga/app.js', import.meta.url).pathname;
  execFileSync(process.execPath, ['--check', modelPath]);
  execFileSync(process.execPath, ['--check', appPath]);

  const html = readFileSync(new URL('../public/workbench-v6/yoga.html', import.meta.url), 'utf8');
  assert.match(html, /assets-generate-all/);
  assert.match(html, /pendingCourseAssets/);
  assert.match(html, /failedKinds/);
  assert.match(html, /runPool\(bgItems,8\)/);
});
