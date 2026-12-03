import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const context = vm.createContext({ URL });
for (const filename of ['../public/workbench-v6/prep-workbench-six-modules-v1/language-goals.js', '../workbench-ui/yoga/model.js']) {
  vm.runInContext(readFileSync(new URL(filename, import.meta.url), 'utf8'), context);
}
const model = context.YogaModel;

function makeCourse() {
  const pages = [
    ['scene', null], ['transition', null], ['action', 'Tree Pose'],
    ['action', 'Garland Pose (Malasana)'], ['return', 'Savasana'], ['ending', null],
  ].map(([type, pose], i) => ({ type, pose, subtitle: 'Follow the light.', img: '/uploads/yoga/' + i + '.png' }));
  const state = model.createState();
  return model.useBackendCourse(state, state.settings, { title:'Night Walk', pages });
}

test('new workbench courses bind the selected character to each supported pose, including a resting return', () => {
  let state = makeCourse();
  assert.deepEqual(Array.from(state.draft.pages, page => page.assets.motion), ['na','na','ready','ready','ready','na']);
  assert.equal(state.draft.pages[4].backendType,'return');
  assert.equal(state.draft.pages[4].actionId,'savasana');
  assert.equal(model.actionForPose('Malasana').id,'garland');
  assert.equal(model.actionForPose('Seated Mountain Pose'),undefined);
  state = model.editContent(state,{target:'settings',values:{characterId:'milo'}});
  assert.equal(JSON.parse(state.draft.pages[2].assetSources.motion)[1],'milo');
  assert.equal(model.readiness(state).stale.some(entry=>entry.kind==='motion'),false);
  assert.doesNotThrow(()=>model.validateState(state));
});

test('published snapshots without motion stay readable and acquire matching rigs when copied', () => {
  let state=model.confirmContent(makeCourse());
  state=model.startAssets(state,{kinds:['voice']});
  state=model.finishAssets(state,state.job.id);
  const page=state.draft.pages[3];
  page.actionId=null;page.assets.motion='na';page.assetSources.motion=null;
  const published=model.publish(state);
  const saved=JSON.stringify(published.published);
  assert.doesNotThrow(()=>model.validateState(published));
  assert.equal(model.pageAction(published.published.course.pages[3]).id,'garland');
  const copy=model.forkDraft(published);
  assert.equal(copy.draft.pages[3].actionId,'garland');
  assert.equal(copy.draft.pages[3].assets.motion,'ready');
  assert.equal(JSON.stringify(copy.published),saved);
});

test('teacher narration permits a mixed class without claiming missing recordings are ready', () => {
  let state = model.confirmContent(makeCourse());
  const id = state.draft.pages[0].id;
  state = model.startAssets(state, { kinds: ['voice'], pageIds: [id] });
  state = model.finishAssets(state, state.job.id, { media: { [id]: { voice: '/uploads/yoga/intro.mp3' } } });
  assert.equal(model.readiness(state).canPublish, false);
  state = model.selectTeacherNarration(state, true);
  const saved = model.publish(state).published.course;
  assert.equal(model.teacherNarrates(saved, saved.pages[0]), false);
  assert.equal(saved.pages[0].voiceUrl, '/uploads/yoga/intro.mp3');
  assert.equal(model.teacherNarrates(saved, saved.pages[1]), true);
  assert.equal(saved.pages[1].assets.voice, 'missing');
  assert.equal(model.readiness(model.selectTeacherNarration(state, false)).canPublish, false);
});

test('narration sends natural delivery instructions separately from the original English', async () => {
  const requests = [];
  const data = new Map([['token','fixture'],['wellbeing-workbench-tab','fixture']]);
  const storage = {getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
  const env = vm.createContext({
    addEventListener(){},YogaModel:model,YogaLibrary:{KEY:'test-yoga'},localStorage:storage,sessionStorage:storage,
    WBWorkbenchApi:{request:async(path,{body})=>{requests.push({path,body});return {url:'/uploads/voice.mp3'};}},
  });
  env.window = env;
  vm.runInContext(readFileSync(new URL('../workbench-ui/yoga/existing-backend.js',import.meta.url),'utf8'),env);
  const backend = env.YogaExistingBackend.createStore();
  const page = {kind:'action',english:'Can you see the tree?'};
  for (const voice of model.VOICES) assert.equal(await backend.voice(page,voice),'/uploads/voice.mp3');
  assert.equal(new Set(requests.map(({body})=>body.emotion_prompt)).size,3);
  assert.ok(requests.every(({path,body})=>path==='/api/ai/generate-voice' && body.text===page.english && body.emotion_prompt.includes('问句')));
  await backend.voice({kind:'ending',english:'Goodbye, tree.'},model.VOICES[0]);
  assert.match(requests.at(-1).body.emotion_prompt,/放缓收尾/);
});
