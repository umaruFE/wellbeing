import test from 'node:test';
import assert from 'node:assert/strict';
import {watchActivityCover} from '../public/activity-cover-client.mjs';

const ref = {moduleId:'song', scope:'work', id:42};
const ready = {status:'ready',url:'/covers/a-song.webp'};

test('reopening an existing cover only reads the saved result', async () => {
  const calls = [], updates = [];
  await watchActivityCover(ref, state => updates.push(state), {
    signal:new AbortController().signal,
    request:async (url, options) => { calls.push([url, options]); return ready; },
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1].method, undefined);
  assert.equal(new URL(calls[0][0], 'http://localhost').searchParams.get('id'), '42');
  assert.deepEqual(updates, [ready]);
});

test('browsing a pack does not submit missing covers for generation', async () => {
  const updates = [];
  await watchActivityCover(ref, state => updates.push(state.status), {
    signal:new AbortController().signal, create:false,
    request:async (_url, options) => {
      assert.notEqual(options.method, 'POST');
      return {status:'missing'};
    },
  });
  assert.deepEqual(updates, ['missing']);
});

test('new cover submission only sends a saved work reference', async () => {
  const controller = new AbortController();
  const calls = [];
  await watchActivityCover({...ref, title:'never a client prompt'}, state => {
    assert.equal(state.status, 'pending');
    controller.abort();
  }, {signal:controller.signal, request:async (_url, options) => {
    calls.push(options);
    return options.method === 'POST' ? {status:'pending'} : {status:'missing'};
  }});
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].body, {moduleId:'song',scope:'work',id:'42',retry:false});
});

test('failed covers can be retried, and empty drafts do not create jobs', async () => {
  for (const [initial,retry,writes] of [['empty',false,0],['failed',false,0],['failed',true,1]]) {
    let submissions = 0;
    const updates = [];
    await watchActivityCover(ref, state => updates.push(state.status), {
      signal:new AbortController().signal, retry, request:async (_url,options) => {
        if (!options.method) return {status:initial};
        assert.equal(options.body.retry, true);
        submissions++;
        return ready;
      },
    });
    assert.equal(submissions,writes);
    assert.deepEqual(updates,[writes ? 'ready' : initial]);
  }
});
