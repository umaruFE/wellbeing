import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const document = readFileSync(new URL('../public/workbench-v6/music.html', import.meta.url), 'utf8');
const { music: cases } = JSON.parse(readFileSync(new URL('../api/db/workbench-cases.json', import.meta.url), 'utf8'));
const scripts = new Map(Array.from(document.matchAll(/<script data-build-source="([^"]+)">([\s\S]*?)<\/script>/g), match => [match[1], match[2]]));
const app = scripts.get('app.js');

test('a case library preview with a live backend opens the designed stage for the selected draft', () => {
  const draft = cases.find(row => row.id === 'space-journey').draft;
  let opened;
  const render = app.slice(app.indexOf('function render(){'), app.indexOf('\nfunction syncPlayback(){'));
  vm.runInNewContext(render + '\nrender();', {
    classroom:true, classReturn:{preview:true, view:'library'}, musicBackend:{}, d:draft,
    openStarlightPreview(value) { opened = value; }
  });
  assert.equal(opened, draft);
});

test('teaching a personal activity opens the game with its published snapshot', () => {
  const snapshot = { ...cases[0].draft, title:'Published song' };
  const item = { ...snapshot, title:'Edited song', _publication:{version:2, draft:snapshot} };
  const handler = app.slice(app.indexOf("case 'entry-teach':"), app.indexOf("case 'entry-delete':"));
  const render = app.slice(app.indexOf('function render(){'), app.indexOf('\nfunction syncPlayback(){'));
  let opened;
  const scope = {
    el:{dataset:{source:'mine',entry:'my-song'}}, entryData:() => item, entryMeta:() => ({ready:true}),
    dialog:{close() {}}, classroom:true, classReturn:{preview:false,view:'library'}, musicBackend:{},
    launch(draft, label) {
      assert.equal(label, '授课版 V2');
      vm.runInNewContext(render + '\nrender();', {...scope, d:draft});
    },
    openStarlightPreview(draft) { opened = draft; }
  };
  vm.runInNewContext("switch ('entry-teach') {" + handler + '}', scope);
  assert.equal(opened, snapshot);
});

test('the designed stage uses each saved song and its own questions, masks, timing and singers', () => {
  const scope = vm.createContext({});
  scope.window = scope;
  for (const name of ['language-goals','happy-beat','model','instrument-art','catalog','lyric-audio']) {
    vm.runInContext(scripts.get(name + '.js'), scope);
  }
  vm.runInContext(readFileSync(new URL('../public/workbench-v6/starlight-art.js', import.meta.url), 'utf8'), scope);
  scope.M = scope.WB;
  const adapter = app.slice(app.indexOf('function starlightCasePreview('), app.indexOf('function openStarlightPreview('));
  vm.runInContext(adapter, scope);
  for (const { draft } of cases) {
    const before = JSON.stringify(draft);
    const preview = scope.starlightCasePreview(draft);
    assert.equal(preview.title, draft.title);
    if(scope.M.moverCharacter(draft)==='poppy'){
      for(const action of preview.actions)assert.equal(action.art,scope.Starlight.poseFor(action.id));
    }
    assert.deepEqual(Array.from(preview.lines, line => line.text), draft.lines.map(line => line.text));
    if (scope.M.selectedStageIds(draft).includes('hunter')) {
      assert.equal(preview.questions.length, draft.questions.length);
      for (const [i, item] of draft.questions.entries()) {
        const q = preview.questions[i];
        if (q.type === 'order') assert.equal(q.tokens.map(token => token.text).join(' '), draft.lines[item.line].text);
        else assert.equal(q.answer, item.options.find(option => option.id === item.correct).text);
      }
    }
    for (const key of draft.masks) {
      const [line, index] = key.split(':').map(Number);
      assert.ok(preview.state.echo.masks[preview.lines[line].id].includes(index));
    }
    for (const [i, singers] of draft.groups.entries()) {
      const ids = preview.state.star.assignments[preview.lines[i].id];
      assert.deepEqual(Array.from(ids, id => preview.state.star.roles.find(role => role.id === id).avatar.id), singers.filter(id => id !== 'all'));
    }
    if (draft.media?.vocal) {
      assert.equal(preview.clips[0].src, draft.media.vocal.src);
      assert.equal(preview.clips[0].start, draft.lines[0].time);
    }
    assert.equal(preview.duration, scope.M.songDuration(draft));
    assert.equal(JSON.stringify(draft), before);
  }
  const outroDraft = JSON.parse(JSON.stringify(cases[0].draft));
  outroDraft.duration = 60;
  if (outroDraft.media) outroDraft.media.duration = 60;
  outroDraft.lines.at(-1).end = 44.5;
  const outroPreview = scope.starlightCasePreview(outroDraft);
  assert.equal(outroPreview.duration, 60);
  assert.equal(outroPreview.beatScore.rows.at(-1).end, 44.5);
});

test('Melody Mover teacher tools describe only controls that remain available', () => {
  const stage = readFileSync(new URL('../public/workbench-v6/starlight-preview.html', import.meta.url), 'utf8');
  const controls = stage.slice(stage.indexOf('function showGuide(){'),stage.indexOf('async function toggleFullscreen(){',stage.indexOf('function showGuide(){')));
  assert.match(controls,/旋律舞者玩法说明/);
  assert.match(controls,/重唱本句/);
  assert.doesNotMatch(controls,/teacher-notes|showNotes|原型说明|歌词猎人|魔法笔遮词|晴日合唱舞台/);
});
