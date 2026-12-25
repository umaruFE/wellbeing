const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function load(name, deps) {
  const file = require.resolve('../src/lib/' + name + '.ts');
  const { outputText } = ts.transpileModule(fs.readFileSync(file,'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  vm.runInNewContext(outputText, {exports, require: id => deps[id] || require(id), URL, console});
  return exports;
}

function fixture() {
  const records = new Map();
  const row = { id:'item', title:'Family', data:{} };
  const db = {query: async (sql,[key]) => {
    if (sql.includes('FROM generation_tasks')) return { rows: records.has(key) ? [records.get(key)] : [] };
    return {rows:[row]};
  }};
  const sources = load('activity-cover-source', {
    './db':{db}, './course/course-teaching.mjs':{}, './workshop-lessons':{planningModules:new Set()},
  });
  const jobs = load('activity-cover-jobs', {
    './db':{db}, './background-tasks':{}, './author-work-write':{}, './n8n/media':{},
    './n8n/client':{}, './n8n/cover-submission':{}, './persistRemoteImage':{},
  });
  const writes = [];
  const covers = load('activity-covers', {
    './activity-cover-source':sources,
    '@/prompts/activity-covers':{buildActivityCoverPrompt:async (module,subject)=>module+subject},
    './activity-cover-jobs':{ ...jobs, ensureCoverJob:async (key,user,title,prompt)=>{
      assert.match(prompt,/^Series art direction:.*gouache/);
      writes.push(key);
      records.set(key,{status:'succeeded',series:true,result:{url:'/new-art.webp'}});
    }},
  });
  return { row, records, writes, key:(module,seed)=>jobs.coverTaskId([module,'teacher','item'],seed),
    check:(module,create=true)=>covers.activityCoverState(module,'item','work','teacher',create) };
}

test('library art is stable across content edits, and books keep their own original cover', async () => {
  const { row, writes, check } = fixture();
  for (const module of ['song','music','yoga','doodle','move-match','picture-books']) {
    if(module==='picture-books') row.cover_url='/original-book.webp';
    assert.equal((await check(module)).url,'/new-art.webp');
    row.title += ' edited';
    assert.equal((await check(module)).url,'/new-art.webp');
  }
  assert.equal(writes.length,6);
  assert.equal(row.cover_url,'/original-book.webp');
});

test('only old unstyled copies need a one-time upgrade, and a lookup never submits a job', async () => {
  const { row, key, writes, records, check } = fixture();
  records.set(key('music','library-cover-v1'),{status:'succeeded',series:true,result:{url:'/keep.webp'}});
  assert.equal((await check('music')).url,'/keep.webp');
  const oldKey = key('doodle','library-cover-v1');
  records.set(oldKey,{status:'succeeded',series:false,result:{url:'/old.webp'}});
  assert.equal((await check('doodle',false)).status,'missing');
  assert.equal(writes.length,0);
  assert.equal((await check('doodle')).url,'/new-art.webp');
  row.title='A different title';
  assert.equal((await check('doodle')).url,'/new-art.webp');
  assert.deepEqual(writes,[key('doodle','library-cover-v2')]);
  assert.equal(records.get(oldKey).result.url,'/old.webp');
});

test('built-in game and yoga copies use bundled art without generation', async () => {
  const { row, writes, check } = fixture();
  for (const game of ['volume','tempo','energy','role','silly','flip','words']) {
    row.data={game};
    const scene = ['tempo','energy','volume'].includes(game)
      ? 'library-covers/'+game+'-v2.jpg' : 'scenes-v7/'+game+'.png';
    assert.equal((await check('spin-speak')).url,'/workbench-v6/spin-speak-v1/assets/'+scene);
  }
  row.template_id='wonder';
  assert.equal((await check('yoga')).url,'/activity-covers/yoga-wonder.webp');
  row.template_id='articles-two';
  assert.equal((await check('move-match')).url,'/activity-covers/articles-two.webp');
  assert.equal(writes.length,0);
});
