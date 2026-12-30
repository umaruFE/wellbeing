const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function load(name, deps = {}) {
  const file = require.resolve('../src/lib/' + name + '.ts');
  const { outputText } = ts.transpileModule(fs.readFileSync(file,'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  vm.runInNewContext(outputText, {exports, require: id => deps[id] || require(id), URL, console, process:{env:{}}});
  return exports;
}

// Exercise the real registry, placeholder rendering and queue boundary offline.
const templates = load('../prompts/activity-cover-templates');
const library = load('prompt-library');
const builtin = load('../prompts/builtin', {
  './activity-cover-templates':templates, './picture-book':{}, './experience':{},
  './n8n-templates.json':{default:{}},
});
function promptService(overrides = {}) {
  const deps = {
    './activity-cover-templates':templates, './builtin':builtin,
    '@/lib/prompt-library':{...library,loadPromptSection:async key=>overrides[key] || null},
  };
  return load('../prompts/activity-covers',{...deps, './registry':load('../prompts/registry',deps)});
}
const prompts = promptService();

const workflow = require('../../n8n/图片/AI自由生图.json');
const prepare = workflow.nodes.find(node=>node.name==='🎨 准备生成参数').parameters.jsCode;
function gpuInput(body) {
  // Simulate a scene summary that dropped every art direction.
  const scene = 'A family gathers outdoors in the afternoon sunshine.';
  const result = vm.runInNewContext('(function(){'+prepare+'})()', {
    $input:{first:()=>({json:{text:scene}})},
    $:()=>({first:()=>({json:{body,aliveGpuUrls:['offline']}})}),
  });
  return result.comfyui_payload.prompt;
}

function fixture() {
  const records = new Map();
  const writes = [];
  const row = { id:'item', title:'Family', data:{} };
  const db = {query: async (sql,[key]) => {
    if (sql.includes('FROM generation_tasks')) return { rows: records.has(key) ? [records.get(key)] : [] };
    return {rows:[row]};
  }};
  const sources = load('activity-cover-source', {
    './db':{db}, './course/course-teaching.mjs':{}, './workshop-lessons':{planningModules:new Set()},
  });
  const jobs = load('activity-cover-jobs', {
    './db':{db}, './background-tasks':{}, './n8n/media':{},
    './author-work-write':{withAuthorWorkWrite:fn=>fn({query:async (sql,[key,,,,input])=>{
      assert.match(sql,/INSERT INTO generation_tasks/);
      writes.push(key);
      records.set(key,{status:'succeeded',input:JSON.parse(input),result:{url:'/new-art.webp'}});
    }})},
    './n8n/client':{}, './n8n/cover-submission':{}, './persistRemoteImage':{},
  });
  const covers = load('activity-covers', {
    './activity-cover-source':sources,
    './author-work-write':{withAuthorWorkWrite:fn=>fn({query:async (sql,[key,legacy])=>{
      assert.match(sql,/ON CONFLICT \(id\) DO NOTHING/);
      records.set(key,records.get(legacy));
    }})},
    '@/prompts/activity-covers':prompts,
    './activity-cover-jobs':jobs,
  });
  return { row, records, writes, key:(module,seed,owner='teacher')=>jobs.coverTaskId([module,owner,row.id],seed),
    check:(module,create=true,scope='work')=>covers.activityCoverState(module,row.id,scope,'teacher',create) };
}

test('one subject produces six distinct art directions, identical across cases and works of each studio', async () => {
  const {records, writes, key, check} = fixture();
  const directions = [
    ['picture-books','picture-books','watercolour','dusty rose','lower quarter'],
    ['song-writing','song','folk-art gouache','warm ochre','eye-level singalong'],
    ['music-star-quest','music','3D animated dance stage','electric violet','full-body dancer'],
    ['interactive-yoga','yoga','flat vector landscape','mist blue','Level horizon'],
    ['doodle','doodle','wax crayon','primary colours','Overhead close-up'],
    ['move-match','move-match','sports comic','vermilion','diagonal pose'],
  ];
  const rendered = new Set();
  for (const [alias,module,medium,palette,framing] of directions) {
    await check(alias);
    await check(module,true,'case');
    const input = records.get(key(module,'library-cover-v1')).input;
    const {prompt:text, style} = input;
    assert.deepEqual(input,records.get(key(module,'library-cover-v1','case')).input);
    for (const detail of [medium,palette,framing,'16:9','No text','Activity content: Family']) {
      assert.ok(text.includes(detail), module + ' missing ' + detail);
    }
    assert.doesNotMatch(text,/Series art direction|layered matte paper shapes|\{\{subject\}\}/);
    for (const [,,other] of directions) if (other!==medium) assert.ok(!text.includes(other));
    const gpu = gpuInput({cover_request_id:'test',cover_style:style,prompt:text});
    const positive = gpu[6].inputs.text;
    for (const detail of [medium,palette,framing]) assert.ok(positive.includes(detail));
    assert.doesNotMatch(positive,/picture-book illustration|Activity content/);
    assert.match(gpu[7].inputs.text,/typography/);
    rendered.add(positive);
  }
  assert.equal(rendered.size,6);
  assert.equal(writes.length,12);
});

test('normal images and legacy cover requests keep their existing workflow', () => {
  assert.equal(gpuInput({prompt:'Draw a pear',cover_style:'ignored'})[6].inputs.text,'Draw a pear');
  assert.match(gpuInput({cover_request_id:'old'})[6].inputs.text,/picture-book illustration/);
});

test('custom Wiki directions remain authoritative, while old default copies adopt the new style', async () => {
  const old = templates.originalCoverTemplate('music');
  const service = promptService({'cover.music':old,'cover.song':'Custom look for {{subject}}'});
  const music = await service.resolveActivityCoverPrompts('music','Family');
  assert.match(music.prompt,/3D animated dance stage/);
  assert.equal(music.legacyPrompt,old.replace('{{subject}}','Family'));
  assert.equal(await service.buildActivityCoverPrompt('song','Family'),'Custom look for Family');
  for (const module of ['spin-speak','courses']) {
    assert.equal(prompts.libraryCoverStyle(module),undefined);
    assert.equal(await service.buildActivityCoverPrompt(module,'Family'),
      templates.originalCoverTemplate(module).replace('{{subject}}','Family'));
  }
});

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
  // Actual pre-style task ID for ["doodle", "teacher", "item", old prompt for "Family"].
  records.set('88d8c15e-58ae-b81d-944f-1c43a26d1369',{status:'succeeded',result:{url:'/legacy.webp'}});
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
