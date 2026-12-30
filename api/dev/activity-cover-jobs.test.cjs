const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function loadJobs(dependencies) {
  const filename = require.resolve('../src/lib/activity-cover-jobs.ts');
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(source, {
    exports, require: id => dependencies[id] || require(id), URL, Date, console,
    setTimeout: () => ({ unref() {} }),
  });
  return exports;
}

async function runJob(options = {}) {
  const job = {
    id:'cover-job', user_id:'teacher', started_at:new Date(), external_task_id:options.externalId || null,
    input:{lease:'claim-token',retryCount:options.retries || 0,prompt:'A picnic for two',style:options.style},
    previous_lease:options.previousLease,
  };
  let finish;
  const write = new Promise(resolve => { finish = resolve; });
  const calls = [];
  const db = {query:async (sql,params) => {
    if (sql.includes('WITH candidate')) return {rows:[job]};
    if (sql.includes('UPDATE generation_tasks')) finish({sql,params});
    return {rows:[]};
  }};
  const jobs = loadJobs({
    './db':{db}, './background-tasks':{}, './author-work-write':{withAuthorWorkWrite:fn => fn(db)},
    './n8n/media':{mediaFailureMessage:(reason,message) => message},
    './n8n/cover-submission':{coverSubmissionReceipt:async () => options.receipt || {}},
    './persistRemoteImage':{persistComfyImageUrl:async () => {
      if (options.persistFailure) throw Error('transfer failed');
      return '/api/media/oss?path=activity-covers%2Fcover.png';
    }},
    './n8n/client':{n8nClient:{
      baseUrl:'https://workflow.example',
      submitMedia:async (workflow,payload) => {
        if (options.style) {
          calls.push({workflow,payload});
          return {executionId:'gpu-styled'};
        }
        calls.push('submit');
        throw Error('submission failed');
      },
      call:async (workflow,payload) => {
        calls.push(payload.executionId);
        return {status:'completed',url:'https://workflow.example/webhook/ai-comfyui-view?filename=scene.png'};
      },
    }},
  });
  jobs.wakeCoverWorker();
  return {row:await write,calls};
}

test('worker passes the saved cover style separately from the scene brief', async () => {
  const style='Wax crayon on white paper';
  const {calls}=await runJob({style});
  assert.equal(calls[0].workflow,'ai-free-image-generation');
  assert.equal(calls[0].payload.cover_style,style);
  assert.equal(calls[0].payload.prompt,'A picnic for two');
  assert.equal(calls[0].payload.cover_request_id,'claim-token');
});

test('a finished accepted task saves the actual stable media URL', async () => {
  const {row,calls} = await runJob({externalId:'gpu-1'});
  assert.deepEqual(calls,['gpu-1']);
  assert.equal(row.params[2],'succeeded');
  assert.equal(JSON.parse(row.params[4]).url,'/api/media/oss?path=activity-covers%2Fcover.png');
});

test('a storage outage retries the same GPU task without resubmission', async () => {
  const {row,calls} = await runJob({externalId:'gpu-1',persistFailure:true});
  assert.deepEqual(calls,['gpu-1']);
  assert.equal(row.params[2],'running');
  assert.equal(row.params[3],'gpu-1');
  assert.equal(row.params[6],30);
});

test('only a confirmed pre-submission GPU outage permits automatic resubmission', async () => {
  for (const [previous, delay] of [[0,30],[1,120]]) {
    const {row} = await runJob({receipt:{offline:true},retries:previous});
    assert.equal(row.params[2],'queued');
    assert.equal(row.params[6],delay);
  }
  const {row} = await runJob({receipt:{offline:true},retries:2});
  assert.equal(row.params[2],'failed');
  assert.match(row.params[5],/GPU/);
  assert.equal((await runJob()).row.params[2],'failed');
});

test('worker restart can recover a receipt without submitting a second image', async () => {
  const {row,calls} = await runJob({previousLease:'old-claim',receipt:{id:'gpu-original'}});
  assert.deepEqual(calls,[]);
  assert.equal(row.params[2],'running');
  assert.equal(row.params[3],'gpu-original');
});
