const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { randomUUID } = require('node:crypto');
const ts = require('typescript');
const { Client } = require('pg');

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

test('yoga composition resumes the same job, retries design from the saved plan and keeps results with their owner', {
  skip: !process.env.COURSE_TEST_DATABASE_URL,
}, async () => {
  const db = new Client({ connectionString: process.env.COURSE_TEST_DATABASE_URL });
  await db.connect();
  try {
    const owner = randomUUID();
    await db.query('SET search_path TO pg_temp; CREATE TEMP TABLE users(id uuid PRIMARY KEY); CREATE TEMP TABLE creative_works(id bigint PRIMARY KEY)');
    await db.query(fs.readFileSync(path.join(__dirname,'../db/yoga-course-generation.sql'),'utf8').replace('CREATE TABLE IF NOT EXISTS','CREATE TEMP TABLE'));
    await db.query('INSERT INTO users VALUES ($1)',[owner]);
    await db.query('INSERT INTO creative_works VALUES (1)');
    let plans = 0, designs = 0;
    const first = deferred();
    const generator = {
      async generateYogaPlan(params) { plans++; return { plan: { storyTitleEn: params.title } }; },
      async generateYogaDesign(params) {
        designs++;
        if (designs === 1) { await first.promise; throw new Error('test provider unavailable'); }
        return { title: params.title, pages: Array(8).fill({ subtitle: 'Reach high.' }) };
      },
    };
    const deps = { './db': { db }, './yoga-work-write': { withYogaWorkWrite: fn=>fn(db) }, './experience/generator': generator };
    const exports = {};
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/lib/yoga-course-generation.ts'),'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,{ exports, require: id => deps[id] || require(id), console: { error() {} } });
    async function until(job, phase) {
      for(let i=0;i<100;i++){
        const data=await exports.readYogaCourse(1,owner,job);
        if(data?.phase===phase)return data;
        await new Promise(resolve=>setTimeout(resolve,10));
      }
      assert.fail('expected '+phase);
    }
    const params = { title: 'Forest walk' };
    const start = await exports.beginYogaCourse(1,owner,params);
    await until(start.jobId,'designing');
    assert.equal((await exports.beginYogaCourse(1,owner,params)).jobId,start.jobId);
    assert.equal(await exports.readYogaCourse(1,randomUUID(),start.jobId),null);
    first.resolve();
    assert.match((await until(start.jobId,'failed')).error,/方案已保存/);
    const retry=await exports.beginYogaCourse(1,owner,params);
    assert.notEqual(retry.jobId,start.jobId);
    const done=await until(retry.jobId,'complete');
    assert.equal(done.pages.length,8);
    assert.equal(done.plan.storyTitleEn,params.title);
    assert.equal((await exports.beginYogaCourse(1,owner,params)).jobId,retry.jobId);
    assert.deepEqual([plans,designs],[1,2]);
    const edited=await exports.beginYogaCourse(1,owner,{title:'Ocean walk'});
    assert.equal((await until(edited.jobId,'complete')).title,'Ocean walk');
    assert.equal(await exports.readYogaCourse(1,owner,retry.jobId),null);
  } finally { await db.end(); }
});
