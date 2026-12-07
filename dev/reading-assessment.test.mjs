import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import test from 'node:test';

const ts = createRequire(new URL('../api/package.json', import.meta.url))('typescript');
const source = readFileSync(new URL('../api/src/lib/experience/reading-assessment.ts', import.meta.url),'utf8');
const {outputText} = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {assessRecording} = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

test('transcript is independent of the target and scoring receives the actual audio', async t => {
  const originalKey = process.env.DASHSCOPE_API_KEY;
  process.env.DASHSCOPE_API_KEY = 'test';
  t.after(() => {
    if (originalKey === undefined) delete process.env.DASHSCOPE_API_KEY;
    else process.env.DASHSCOPE_API_KEY = originalKey;
  });
  const requests = [];
  const scores = {audible:true,pronunciation:80,fluency:82,completeness:60,
    details:{pronunciation:[],fluency:[],completeness:['未读到 family']},feedback:'people 读得清楚！下次把 family 连到句末。'};
  t.mock.method(globalThis,'fetch',async (_, options) => {
    const request = JSON.parse(options.body);
    requests.push(request);
    if (requests.length === 1) return Response.json({choices:[{message:{content:'four people'}}]});
    const data = JSON.stringify(scores);
    const delta = content => 'data: ' + JSON.stringify({choices:[{delta:{content}}]}) + '\n\n';
    return new Response(delta(data.slice(0,30)) + delta(data.slice(30)) + 'data: [DONE]\n\n');
  });
  const reference = 'There are four people in my family.';
  const result = await assessRecording(reference,'audio-fixture','音量挑战',new AbortController().signal);
  assert.ok(!JSON.stringify(requests[0]).includes('family'));
  const audio = requests[0].messages[0].content[0];
  assert.equal(audio.input_audio.data,'data:audio/wav;base64,audio-fixture');
  assert.deepEqual(requests[1].messages[1].content[0],audio);
  assert.equal(result.transcript,'four people');
  assert.equal(result.completeness,60);
  assert.deepEqual(result.details,scores.details);
});
