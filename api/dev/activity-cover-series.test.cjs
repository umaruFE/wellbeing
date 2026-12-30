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
    './author-work-write':{withAuthorWorkWrite:fn=>fn({query:async (sql,[key,legacy])=>{
      assert.match(sql,/ON CONFLICT \(id\) DO NOTHING/);
      records.set(key,records.get(legacy));
    }})},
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

test('both libraries reuse original artwork across edits, even if a series replacement exists', async () => {
  const { row, records, key, writes, check } = fixture();
  for (const module of ['song','music','yoga','doodle','move-match','picture-books']) {
    for (const [scope,owner] of [['work','teacher'],['case','case']]) {
      const url = '/original-'+module+'-'+scope+'.webp';
      records.set(key(module,'library-cover-v1',owner),{status:'succeeded',result:{url}});
      records.set(key(module,'library-cover-v2',owner),{status:'succeeded',result:{url:'/replacement.webp'}});
      assert.equal((await check(module,false,scope)).url,url);
      row.title += ' edited';
      assert.equal((await check(module,true,scope)).url,url);
    }
  }
  assert.equal(writes.length,0);
});

test('a dedicated book or song image wins, but a saved first page allows the original book cover', async () => {
  const { row, records, key, writes, check } = fixture();
  row.cover_url='/dedicated.webp';
  for (const module of ['picture-books','song']) {
    records.set(key(module,'library-cover-v1'),{status:'succeeded',result:{url:'/generated.webp'}});
    assert.equal((await check(module)).url,'/dedicated.webp');
  }
  row.data.pages=[{img:row.cover_url}];
  assert.equal((await check('picture-books')).url,'/generated.webp');
  assert.equal(writes.length,0);
});

test('legacy prompt images are retained and only genuinely missing artwork is created once', async () => {
  const { row, records, key, writes, check } = fixture();
  records.set(key('doodle','doodleFamily'),{status:'succeeded',result:{url:'/legacy.webp'}});
  assert.equal((await check('doodle')).url,'/legacy.webp');
  row.title='Edited';
  assert.equal((await check('doodle')).url,'/legacy.webp');
  assert.equal((await check('music',false)).status,'missing');
  assert.equal(writes.length,0);
  assert.equal((await check('music')).url,'/new-art.webp');
  row.title='Edited again';
  assert.equal((await check('music')).url,'/new-art.webp');
  assert.deepEqual(writes,[key('music','library-cover-v1')]);
});

test('custom speaking cases preserve their original art, never the illustrated replacement', async () => {
  const { row, records, writes, check, key } = fixture();
  row.data={game:'tempo'};
  assert.equal((await check('spin-speak',true,'case')).status,'empty');
  records.set(key('spin-speak','library-cover-v1','case'),{status:'succeeded',series:false,result:{url:'/original.webp'}});
  assert.equal((await check('spin-speak',true,'case')).url,'/original.webp');
  assert.equal(writes.length,0);
});

test('built-in games and copies keep their original module artwork without generation', async () => {
  const { row, writes, check } = fixture();
  for (const game of ['volume','tempo','energy','role','silly','flip','words']) {
    row.data={game};
    const scene = ['tempo','energy','volume'].includes(game)
      ? 'library-covers/'+game+'-v2.jpg' : 'scenes-v7/'+game+'.png';
    assert.equal((await check('spin-speak')).url,'/workbench-v6/spin-speak-v1/assets/'+scene);
  }
  row.data={};
  for (const [module,source,url] of [
    ['move-match','articles-two','/workbench-v6/move-match-v1/covers/articles-two.webp'],
    ['music','sunny-move','/activity-covers/music-sunny-move.webp'],
    ['song','animals','/activity-covers/song-animals.webp'],
    ['doodle','food','/activity-covers/doodle-food.webp'],
  ]) {
    row.id=source;
    assert.equal((await check(module,true,'case')).url,url);
    row.id='copy';
    row.template_id=source;
    assert.equal((await check(module)).url,url);
    assert.ok(fs.existsSync(require('node:path').join(__dirname, '../../public',url)));
  }
  assert.equal(writes.length,0);
});
