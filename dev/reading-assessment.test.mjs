import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const ts = createRequire(new URL('../api/package.json', import.meta.url))('typescript');
const source = readFileSync(new URL('../api/src/lib/experience/reading-assessment.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { assessRecording, transcribeRecording } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

test('an empty webhook response retries only the requested clip, with a single retry limit', async t => {
  const original = process.env.N8N_API_KEY;
  process.env.N8N_API_KEY = 'test';
  t.after(() => {
    if (original === undefined) delete process.env.N8N_API_KEY;
    else process.env.N8N_API_KEY = original;
  });
  const calls = [];
  const signal = new AbortController().signal;
  let retries = 0;
  const retry = async () => { retries++; };
  const responses = [
    new Response(''), Response.json({ segments:[{text:'Test',start:0,end:1}] }),
    new Response(''), new Response(''), Response.json({ transcript:'',segments:[] }),
    new Response(''), new Response(''), new Response('',{status:403}),
  ];
  t.mock.method(console,'error',()=>{});
  t.mock.method(globalThis,'fetch',async (url,options) => {
    calls.push(JSON.parse(options.body).audio);
    return responses.shift();
  });
  const success = await transcribeRecording('first',signal,retry);
  assert.equal(success.segments[0].text,'Test');
  await assert.rejects(transcribeRecording('offline',signal,retry),{status:502});
  assert.deepEqual((await transcribeRecording('silence',signal,retry)).segments,[]);
  await assert.rejects(transcribeRecording('reading',signal),{status:502});
  assert.equal(retries,2);
  const cancelled = new AbortController();
  await assert.rejects(transcribeRecording('cancel',cancelled.signal,async () => cancelled.abort()),{name:'AbortError'});
  await assert.rejects(transcribeRecording('denied',signal,retry),{status:503,retryable:false});
  assert.deepEqual(calls,['first','first','offline','offline','silence','reading','cancel','denied']);
});

test('transcript is independent of the target and DeepSeek receives objective metrics', async t => {
  const originalKey = process.env.N8N_API_KEY;
  process.env.N8N_API_KEY = 'test-n8n-key';
  t.after(() => {
    if (originalKey === undefined) delete process.env.N8N_API_KEY;
    else process.env.N8N_API_KEY = originalKey;
  });
  const calls = [];
  const scores = {
    audible: true, pronunciation: 80, fluency: 82, completeness: 57,
    details: { pronunciation: [], fluency: [], completeness: ['未读到 family'] },
    feedback: 'people 读得清楚！下次把 family 连到句末。',
  };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({ url: String(url), headers: options.headers, body });
    if (String(url).includes('wellbeing-transcribe-speaking')) {
      return Response.json({
        transcript: 'four people',
        segments: [{ text: 'four people', start: 0.1, end: 1.1, needsReview: false, lowConfidence: false }],
        duration: 1.5,
      });
    }
    return Response.json({ content: JSON.stringify(scores) });
  });
  const reference = 'There are four people in my family.';
  const result = await assessRecording(reference, 'audio-fixture', '音量挑战', new AbortController().signal);
  assert.ok(calls[0].url.endsWith('/webhook/wellbeing-transcribe-speaking'));
  assert.ok(calls[0].headers['X-Wellbeing-Speech']);
  assert.ok(!JSON.stringify(calls[0].body).includes('family'));
  assert.equal(calls[0].body.audio, 'audio-fixture');

  assert.ok(calls[1].url.endsWith('/webhook/ai-deepseek-generation'));
  const llmInput = JSON.parse(calls[1].body.userPrompt);
  assert.equal(llmInput.transcript, 'four people');
  assert.equal(llmInput.metrics.matchedCount, 2);
  assert.ok(llmInput.metrics.missingWords.includes('family'));
  assert.equal(result.transcript, 'four people');
  assert.equal(result.completeness, 57);
  assert.deepEqual(result.details, scores.details);
});

test('supports ___ free-fill slots and safely truncates long feedback instead of failing', async t => {
  const originalKey = process.env.N8N_API_KEY;
  process.env.N8N_API_KEY = 'test-n8n-key';
  t.after(() => {
    if (originalKey === undefined) delete process.env.N8N_API_KEY;
    else process.env.N8N_API_KEY = originalKey;
  });
  let llmPayload;
  const longFeedback = '你把整句都读得很完整，语速也很稳定。建议下次注意把 basketball 和 weekend 的尾音读得更加清晰一点，继续加油练习吧，表现非常棒！';
  const scores = {
    audible: true, pronunciation: 92.4, fluency: 94.8, completeness: 100,
    details: { pronunciation: [], fluency: [], completeness: [] },
    feedback: longFeedback,
  };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (String(url).includes('wellbeing-transcribe-speaking')) {
      return Response.json({
        transcript: 'We play basketball together every weekend.',
        segments: [{ text: 'We play basketball together every weekend.', start: 0.1, end: 2.4 }],
        duration: 2.6,
      });
    }
    llmPayload = JSON.parse(JSON.parse(options.body).userPrompt);
    return Response.json({ content: '```json\n' + JSON.stringify(scores) + '\n```' });
  });
  const result = await assessRecording('We ___ together every weekend', 'audio-fixture', '动作挑战', new AbortController().signal);
  assert.equal(llmPayload.metrics.blankFilled, true);
  assert.equal(llmPayload.metrics.completenessRatio, 100);
  assert.equal(result.pronunciation, 92);
  assert.equal(result.fluency, 95);
  assert.equal(result.completeness, 100);
  assert.ok(Array.from(result.feedback).length <= 80);
});
