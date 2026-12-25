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
  return { row, records, writes, key:(module,seed,owner='teacher')=>jobs.coverTaskId([module,owner,row.id],seed),
    check:(module,create=true,scope='work')=>covers.activityCoverState(module,row.id,scope,'teacher',create) };
}

test('all six illustrated libraries use bundled art before and after edits, including older works', async () => {
  const { row, records, key, writes, check } = fixture();
  row.cover_url='/original-book.webp';
  for (const module of ['song','music','yoga','doodle','move-match','picture-books']) {
    for (const seed of ['library-cover-v1','library-cover-v2']) {
      records.set(key(module,seed),{status:'succeeded',series:true,result:{url:'/mixed-style.webp'}});
    }
    const before = await check(module,false);
    assert.equal(before.status,'ready');
    assert.match(before.url,/^\/activity-covers\/[a-z0-9-]+\.webp$/);
    assert.ok(fs.existsSync(require('node:path').join(__dirname, '../../public',before.url)));
    row.title += ' edited';
    assert.equal((await check(module)).url,before.url);
    assert.equal((await check(module,false,'case')).url,before.url);
  }
  assert.equal(writes.length,0);
  assert.equal(row.cover_url,'/original-book.webp');
});

test('custom speaking cases preserve their original art, never the illustrated replacement', async () => {
  const { row, records, writes, check, key } = fixture();
  row.data={game:'tempo'};
  assert.equal((await check('spin-speak',true,'case')).status,'empty');
  records.set(key('spin-speak','library-cover-v1','case'),{status:'succeeded',series:false,result:{url:'/original.webp'}});
  assert.equal((await check('spin-speak',true,'case')).url,'/original.webp');
  assert.equal(writes.length,0);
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
