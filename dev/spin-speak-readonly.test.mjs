import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const sourceRoot = new URL('../workbench-ui/spin-speak-v1/', import.meta.url);
const modelSource = readFileSync(new URL('model.js', sourceRoot), 'utf8');
const appSource = readFileSync(new URL('app.js', sourceRoot), 'utf8');
const artSource = readFileSync(new URL('../public/workbench-v6/spin-speak-v1/art.js', import.meta.url), 'utf8');

const topicSource = readFileSync(new URL('../public/workbench-v6/spin-speak-v1/topic-art.js',import.meta.url),'utf8');

async function openActivityLibrary({ readOnly, storedActivity = false, rejectWrites = false, prepare, flush, request, search = '', items = [], catalog }) {
  const listeners = new Map();
  const writes = [];
  const title = { matches: () => true };
  const checkbox = { matches: () => false };
  const warning = { hidden: true, querySelector: () => ({}) };
  const app = {
    get innerHTML() { return this.html; },
    set innerHTML(html) {
      this.html = html;
      this.actions = [...html.matchAll(/<button[^>]*\bdata-action="([^"]+)"/g)]
        .map(([, action]) => ({ dataset: { action }, disabled: false }));
    },
    addEventListener(name, callback) { listeners.set(name, callback); },
    querySelectorAll(selector) {
      if (selector === 'button[data-action]') return this.actions;
      if (this.html.includes('speak-authoring')) return [title, checkbox];
      return [];
    },
  };
  const nodes = new Map([
    ['#app', app],
    ['#player', { open: false, showModal() { this.open = true; }, addEventListener() {} }],
    ['#player-title', {}],
    ['#player-frame', {}],
    ['#player-close', {}],
    ['#storage-warning', warning],
    ['#toast', { classList: { add() {}, remove() {} } }],
  ]);
  const sessionStorage = new Map();
  const context = vm.createContext({
    sessionStorage: { setItem: (key, value) => sessionStorage.set(key,value), removeItem: key => sessionStorage.delete(key) },
    AbortController, URLSearchParams, location: { search }, scrollTo() {},
    document: {
      querySelector: selector => nodes.get(selector),
      querySelectorAll: () => [],
      addEventListener() {},
    },
    WBPlatform: { navigation: () => '' },
    setTimeout: () => 1,
    clearTimeout() {},
    addEventListener() {},
  });
  context.window = context;
  vm.runInContext(modelSource, context);
  vm.runInContext(artSource, context);
  vm.runInContext(topicSource, context);
  const saved = {
    ...context.SpeakModel.initial(), id: 'stored-draft',
    title: '后台口语草稿', input: 'We speak English.',
  };
  if(prepare) prepare(saved,context.SpeakModel);
  let dirty=false;
  let snapshot = storedActivity ? JSON.stringify({ draft: saved, items }) : null;
  context.WBWorkbenchApi = {
    readOnly, request,
    caseLibrary: catalog && (() => ({
      items: catalog, load: async () => {}, find: id => catalog.find(item => item.id === id),
      deleteButton: () => '',
    })),
    activityStore: () => ({
      readOnly,
      load: async () => {},
      importLocal() {},
      get dirty(){return dirty;},
      flush: async () => {
        const ok=flush ? await flush() : true;
        if(ok) dirty=false;
        return ok;
      },
      storage: {
        getItem: () => snapshot,
        setItem(_key, value) {
          writes.push(JSON.parse(value));
          if (readOnly || rejectWrites) throw Error('Storage is not writable');
          snapshot = value; dirty=true;
        },
      },
    }),
  };
  vm.runInContext(appSource, context);
  await new Promise(resolve => setImmediate(resolve));
  return {
    app, title, checkbox, warning, writes,
    playerURL: () => new URL(nodes.get('#player-frame').src, 'https://example.test/'),
    session: id => JSON.parse(sessionStorage.get('wellbeing-six-modules-v1-speak-session:' + id)),
    snapshot: () => JSON.parse(snapshot),
    canLeave: () => context.WBPrepareModuleSwitch(),
    control: action => app.actions.find(button => button.dataset.action === action),
    click: (action, attrs = {}) => listeners.get('click')({
      target: { closest: () => ({ dataset: { action, ...attrs } }) },
      preventDefault() {},
    }),
  };
}

test('an empty read-only activity library prevents a new draft and releases menu navigation', async () => {
  const page = await openActivityLibrary({ readOnly: true });
  assert.equal(page.control('case-preview').disabled, false);
  assert.equal(page.control('use-case').disabled, true);
  assert.equal(page.control('new').disabled, true);
  await page.click('new');
  await page.click('tab', { tab: 'mine' });
  assert.match(page.app.innerHTML, /暂无我制作的活动/);
  assert.equal(page.control('case-preview'), undefined);
  assert.equal(page.warning.hidden, true);
  assert.equal(await page.canLeave(), true);
  assert.deepEqual(page.writes, []);
});

test('each published case opens its own content with reading scores, including teacher-published IDs', async () => {
  const games = ['role', 'tempo', 'volume', 'energy', 'words', 'silly', 'flip'];
  const catalog = games.map(game => ({
    id: 'published-' + game, game, title: game, preview: { line: 'A sentence for ' + game },
  }));
  const page = await openActivityLibrary({ readOnly: true, catalog });
  assert.equal(page.app.actions.filter(button => button.dataset.action === 'case-preview').length, games.length);
  for (const item of catalog) {
    await page.click('case-preview', { game: item.id });
    const url = page.playerURL();
    const file = ['energy','volume'].includes(item.game) ? item.game + '-v3' : item.game;
    assert.equal(url.pathname, '/games/' + file + '.html');
    assert.equal(url.searchParams.get('practice'), 'case');
    assert.deepEqual(page.session(url.searchParams.get('session')), item.preview);
  }
  assert.deepEqual(page.writes, []);
});

test('an existing backend draft can be viewed and left without a save in read-only mode', async () => {
  const page = await openActivityLibrary({ readOnly: true, storedActivity: true });
  assert.doesNotMatch(page.app.innerHTML, /后台口语草稿/);
  await page.click('tab', { tab: 'mine' });
  assert.equal(page.control('resume').disabled, false);
  await page.click('resume');
  assert.match(page.app.innerHTML, /后台口语草稿/);
  assert.match(page.app.innerHTML, /We speak English\./);
  assert.equal(page.title.readOnly, true);
  assert.equal(page.checkbox.disabled, true);
  assert.equal(page.control('generate').disabled, true);
  assert.equal(await page.canLeave(), true);
  await page.click('home');
  assert.match(page.app.innerHTML, /查看备课/);
  assert.deepEqual(page.writes, []);
});

test('a real save failure in an editable activity still protects the draft on navigation', async () => {
  const page = await openActivityLibrary({ readOnly: false, rejectWrites: true });
  assert.equal(page.control('new').disabled, false);
  await page.click('new');
  assert.doesNotMatch(page.app.innerHTML, /start-game|选择活动类型|节奏挑战 · 输入/);
  assert.match(page.app.innerHTML, /id="source"/);
  assert.match(page.app.innerHTML, /speak-authoring/);
  assert.equal(page.writes.length, 1);
  assert.equal(await page.canLeave(), false);
});

test('a My Works link opens the selected saved activity and keeps the current draft', async () => {
  const page = await openActivityLibrary({
    readOnly: false, storedActivity: true, search: '?work=older-item',
    items: [{ id: 'older-item', title: '另一份备课', input: 'I have a library card.', step: 1 }],
  });
  assert.match(page.app.innerHTML, /另一份备课/);
  assert.doesNotMatch(page.app.innerHTML, /后台口语草稿/);
  assert.equal(await page.canLeave(), true);
  const snapshot = page.snapshot();
  assert.equal(snapshot.draft.id, 'older-item');
  assert.ok(snapshot.items.some(item => item.id === 'stored-draft' && item.title === '后台口语草稿'));
});

test('an unavailable My Works link returns to the personal library without writing', async () => {
  const page = await openActivityLibrary({
    readOnly: true, storedActivity: true, search: '?work=missing-item&action=teach',
  });
  assert.match(page.app.innerHTML, /后台口语草稿/);
  assert.doesNotMatch(page.app.innerHTML, /speak-authoring/);
  assert.deepEqual(page.writes, []);
});

function reviewedDraft(draft, model) {
  const pack=model.buildLanguage('Do you have a card?\nYes, I do.');
  Object.assign(draft,{
    game:'energy',pack,confirmed:true,reviewed:true,step:5,previewEdited:true,
    preview:{question:'Do you have a card?',answers:[{label:'READY',text:'I use my library card.'}]}
  });
}

test('a kept preview survives returning to the activity picker and switching activities', async () => {
  const page=await openActivityLibrary({readOnly:false,storedActivity:true,prepare:reviewedDraft});
  await page.click('resume');
  await page.click('step',{step:'3'});
  await page.click('choose',{game:'energy'});
  await page.click('generate-preview');
  assert.equal(page.snapshot().draft.preview.answers[0].text,'I use my library card.');
  await page.click('back');
  await page.click('choose',{game:'tempo'});
  await page.click('choose',{game:'energy'});
  await page.click('generate-preview');
  assert.equal(page.snapshot().draft.step,4);
  assert.equal(page.snapshot().draft.preview.answers[0].text,'I use my library card.');
});

test('pending or failed publication cannot start a class; retry reuses the same version', async () => {
  let acknowledge;
  const page=await openActivityLibrary({
    readOnly:false,storedActivity:true,prepare:reviewedDraft,
    flush:()=>new Promise(resolve=>{acknowledge=resolve;})
  });
  await page.click('resume');
  const first=page.click('publish');
  assert.match(page.app.innerHTML,/正在保存授课版/);
  assert.equal(page.control('teach-current'),undefined);
  await page.click('publish');
  const snapshot=page.snapshot().draft;
  acknowledge(false);await first;
  assert.match(page.app.innerHTML,/授课版尚未同步到后台/);
  assert.ok(page.control('retry-release'));
  assert.equal(page.control('teach-current'),undefined);
  const retry=page.click('retry-release');
  acknowledge(true);await retry;
  assert.deepEqual(page.snapshot().draft.history,snapshot.history);
  assert.equal(snapshot.history.length,1);
  assert.ok(page.control('teach-current'));
});

test('changing activity during energy preparation discards a late response', async () => {
  let finish, requestSignal;
  const page=await openActivityLibrary({
    readOnly:false,storedActivity:true,
    prepare(draft,model){
      reviewedDraft(draft,model);
      Object.assign(draft,{step:3,preview:null,reviewed:false});
    },
    request:(_url,options)=>{
      requestSignal=options.signal;
      return new Promise(done=>{finish=done;});
    }
  });
  await page.click('resume');
  const loading=page.click('generate-preview');
  assert.match(page.app.innerHTML,/正在生成本课的情绪答句/);
  await page.click('choose',{game:'role'});
  assert.ok(requestSignal.aborted);
  finish({data:{question:'Do you have a card?',answers:[]}});
  await loading;
  assert.equal(page.snapshot().draft.game,'role');
  assert.equal(page.snapshot().draft.step,3);
  assert.equal(page.snapshot().draft.preview,null);
  assert.doesNotMatch(page.app.innerHTML,/正在生成本课的情绪答句|后台未返回完整的情绪答句/);
});

test('tempo sends the original goal and selected dialogue and saves all sixteen beat groups', async () => {
  const beats = ['dad','mum','sister','father'].map(person=>['My '+person,'and I','cook','together.']);
  let sent;
  const page = await openActivityLibrary({readOnly:false,storedActivity:true,
    prepare(draft,model) {
      const pack=model.buildLanguage(model.samples.family.input);
      pack.sel={main:false,full:false,d:[false,false,true]};
      Object.assign(draft,{input:model.samples.family.input,game:'tempo',pack,confirmed:true,step:3});
    },
    async request(path,options) { sent=options.body;return {data:{beats}}; }
  });
  await page.click('resume');
  await page.click('generate-preview');
  assert.equal(sent.mode,'tempo');
  assert.equal(sent.lines.length,0);
  assert.equal(sent.dialog.length,1);
  assert.match(sent.source,/My father/);
  assert.deepEqual(page.snapshot().draft.preview, {beats,lines:beats.map(row=>row.join(' '))});
});

test('confirming selected language recommends only playable games and keeps a teacher override', async () => {
  const calls = [];
  const page = await openActivityLibrary({readOnly:false,storedActivity:true,
    prepare(draft,model) {
      const pack = model.buildLanguage(model.samples.family.input);
      pack.sel = {main:false,full:false,d:[true,false,false]};
      Object.assign(draft,{pack,step:2});
    },
    async request(_url,{body}) {
      calls.push(body);
      return {data:{game:'energy',reason:'用不同语气作答。'}};
    },
  });
  await page.click('resume');
  assert.equal(calls.length,0);
  await page.click('confirm');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls[0].mode,'recommend');
  assert.equal(calls[0].dialog.length,1);
  assert.deepEqual([...calls[0].candidates],['tempo','energy']);
  assert.match(page.app.innerHTML,/AI 推荐 · 情绪应答/);
  assert.equal(page.snapshot().draft.game,'energy');
  await page.click('choose',{game:'tempo'});
  await page.click('back');
  await page.click('confirm');
  assert.equal(page.snapshot().draft.game,'tempo');
  assert.equal(calls.length,1);
});

test('a late AI suggestion cannot change a manual choice', async () => {
  let finish,signal;
  const page = await openActivityLibrary({readOnly:false,storedActivity:true,
    prepare(draft,model) {
      Object.assign(draft,{pack:model.buildLanguage(model.samples.family.input),step:2});
    },
    request:(_url,options) => {
      signal=options.signal;
      return new Promise(resolve => {finish=resolve;});
    },
  });
  await page.click('resume');
  await page.click('confirm');
  await page.click('choose',{game:'role'});
  assert.ok(signal.aborted);
  finish({data:{game:'volume',reason:'练习发声。'}});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.snapshot().draft.game,'role');
  assert.doesNotMatch(page.app.innerHTML,/练习发声。/);
});

test('personal cards reuse the game poster and place a topic illustration beside the title', async () => {
  const context = {window:{}};
  vm.runInNewContext(topicSource,context);
  const topic = context.window.WBSpeakingTopic;
  assert.equal(topic('My Family · 节奏挑战'),topic('我的家人'));
  assert.equal(topic('My Family','Sports'),topic('Family'));
  assert.notEqual(topic('My Family'),topic('Sports'));
  assert.notEqual(topic('My Family'),topic(''));
  const page = await openActivityLibrary({storedActivity:true,readOnly:false,
    prepare(draft) {draft.title='My Family';}
  });
  await page.click('mine');
  assert.match(page.app.innerHTML,/speak-work-title"><h3>My Family<\/h3><img/);
  assert.doesNotMatch(page.app.innerHTML,/speak-game-badge/);
});
