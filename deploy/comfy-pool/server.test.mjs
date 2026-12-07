import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { createScheduler } from './server.mjs';

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}

async function close(server) {
  if (!server.listening) return;
  const closed = once(server, 'close');
  server.close();
  server.closeAllConnections();
  await closed;
}

async function gpu(t, name) {
  const state = { jobs: [], order: [], inputs: [], online: true, disconnect: false, depth: 0 };
  const server = createServer(async (req, res) => {
    assert.equal(req.headers.authorization, 'Bearer worker');
    const url = new URL(req.url, 'http://localhost');
    if (!state.online) { res.writeHead(503).end(); return; }
    if (url.pathname === '/upload/image') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const form = await new Response(Buffer.concat(chunks), {headers:{'content-type':req.headers['content-type']}}).formData();
      state.inputs.push(form.get('image').name);
      return res.end(JSON.stringify({name:state.inputs.at(-1),subfolder:'',type:'input'}));
    }
    if (req.method === 'POST') {
      let data = '';
      for await (const chunk of req) data += chunk;
      const graph = JSON.parse(data).prompt;
      const node = graph['1'];
      state.order.push(graph.tag?.inputs?.label || '');
      if (graph.source?.class_type === 'LoadImage') assert.ok(state.inputs.includes(graph.source.inputs.image));
      const file = node.inputs.filename_prefix.split('/').pop() + (node.class_type === 'SaveAudio' ? '.flac' : '.png');
      const id = String(state.jobs.push(file));
      state.depth++;
      await delay(25);
      if (state.disconnect) return res.destroy();
      return res.end(JSON.stringify({ prompt_id: id }));
    }
    if (url.pathname === '/prompt') return res.end(JSON.stringify({ exec_info: { queue_remaining: state.depth } }));
    if (url.pathname.startsWith('/history/')) {
      const id = url.pathname.split('/').pop();
      const filename = state.jobs[Number(id) - 1];
      return res.end(JSON.stringify(filename ? { [id]: { filename } } : {}));
    }
    assert.equal(url.pathname, '/view');
    assert.ok(state.jobs.includes(url.searchParams.get('filename')));
    res.end(name);
  });
  await listen(server);
  t.after(() => close(server));
  return Object.assign(state, { port: server.address().port });
}

async function eventually(predicate) {
  for (let i=0; i<200; i++) {
    if (await predicate()) return;
    await delay(15);
  }
  assert.fail('Condition did not become true');
}

test('one pool for concurrent image and voice jobs, stable routes across restarts and outages', async t => {
  const cards = [];
  for (const name of ['A', 'B', 'C', 'D']) cards.push(await gpu(t, name));
  const groups = cards.map(({ port }) => ({ host: '127.0.0.1', ports: [port] }));
  const dir = await mkdtemp(path.join(tmpdir(),'gpu-queue-test-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const headers = { Authorization: 'Bearer scheduler' };
  async function start(list) {
    const server = await createScheduler({ groups: list, token: 'scheduler', workerToken: 'worker', interval: 50, queueFile:path.join(dir,'queue.sqlite') });
    t.after(() => close(server));
    return { server, origin: await listen(server) };
  }
  let { server, origin } = await start(groups);
  async function submit(kind) {
    return fetch(origin + '/' + kind + '/prompt', { method: 'POST', headers, body: JSON.stringify({
      prompt: { 1: { class_type: kind === 'voice' ? 'SaveAudio' : 'SaveImage', inputs: { filename_prefix: 'media/ComfyUI' } } }
    }) });
  }
  assert.equal((await fetch(origin + '/health')).status, 401);
  const responses = await Promise.all(['image', 'voice', 'voice', 'image'].map(submit));
  const jobs = await Promise.all(responses.map(async res => {
    assert.equal(res.status, 200);
    return (await res.json()).prompt_id;
  }));
  await eventually(() => cards.every(c => c.jobs.length === 1));
  await eventually(async () => Object.keys(await (await fetch(origin+'/history/'+jobs[0],{headers})).json()).length);
  assert.deepEqual(cards.map(c => c.jobs.length), [1, 1, 1, 1]);
  assert.equal(new Set(jobs).size, 4);
  await close(server);
  ({ origin } = await start([...groups].reverse()));
  for (const job of jobs) {
    await eventually(async () => Object.keys(await (await fetch(origin+'/history/'+job,{headers})).json()).length);
    const history = await (await fetch(origin + '/history/' + job, { headers })).json();
    const { filename } = history[job];
    const result = await fetch(origin + '/view?type=output&filename=' + filename, { headers });
    assert.equal(await result.text(), 'ABCD'[cards.findIndex(card => card.jobs.includes(filename))]);
  }
  cards[0].online = false;
  cards[1].depth = 10;
  cards[2].depth = 5;
  cards[3].depth = 0;
  await delay(160);
  const next = await submit('image');
  assert.equal(next.status, 200);
  await eventually(() => cards[3].jobs.length === 2);
  assert.deepEqual(cards.map(c => c.jobs.length), [1, 1, 1, 2]);
  cards.forEach(card => { card.online = false; });
  await delay(160);
  assert.equal((await submit('voice')).status, 503);
  cards[2].online = true;
  cards[2].disconnect = true;
  cards[2].depth = 0;
  await delay(160);
  const ambiguous = (await (await submit('voice')).json()).prompt_id;
  await eventually(async () => (await (await fetch(origin+'/history/'+ambiguous,{headers})).json())[ambiguous]?.status?.status_str === 'error');
  assert.deepEqual(cards.map(c => c.jobs.length), [1, 1, 2, 2]);
});

test('queued pages survive restart and rotate between active workflows; uploads stay on their worker', async t => {
  const a = await gpu(t,'A'), b = await gpu(t,'B');
  a.depth = 1;
  b.depth = 1;
  const dir = await mkdtemp(path.join(tmpdir(),'gpu-fair-test-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const config = { groups:[{host:'127.0.0.1',ports:[a.port,b.port],kinds:['image','video']}],
    token:'scheduler', workerToken:'worker', interval:35, queueFile:path.join(dir,'queue.sqlite') };
  const headers = {Authorization:'Bearer scheduler'};
  let server = await createScheduler(config);
  let origin = await listen(server);
  t.after(() => close(server));
  async function page(lane, label, extra={}) {
    const res = await fetch(origin+'/'+lane+'/prompt',{method:'POST',headers,body:JSON.stringify({prompt:{
      1:{ class_type:'SaveImage', inputs:{filename_prefix:'page'} }, tag:{inputs:{label}}, ...extra
    }})});
    assert.equal(res.status,200);
    return (await res.json()).prompt_id;
  }
  const ids = [];
  for (const tag of ['book1','book2','book3','yoga1','yoga2']) {
    ids.push(await page(tag.startsWith('book')?'picturebook':'yoga',tag));
  }
  assert.deepEqual(await (await fetch(origin+'/history/'+ids[0],{headers})).json(),{});
  await close(server);
  server = await createScheduler(config);
  origin = await listen(server);
  // Free one card repeatedly while the second is occupied with an external job.
  for (let n=1;n<=5;n++) {
    a.depth=0;
    await eventually(() => a.order.length===n);
    await delay(45);
  }
  assert.deepEqual(a.order,['book1','yoga1','book2','yoga2','book3']);
  b.depth=0;
  await delay(100);
  const form=new FormData();
  form.set('image',new Blob(['image']), 'input.png');
  const uploaded=await (await fetch(origin+'/video/upload/image',{method:'POST',headers,body:form})).json();
  assert.ok(b.inputs.includes(uploaded.name));
  await page('video','clip',{source:{class_type:'LoadImage',inputs:{image:uploaded.name}}});
  await eventually(() => b.order.includes('clip'));
});

test('one workflow can occupy eight free cards; waiting yoga and book pages share the next eight turns', async t => {
  const cards = await Promise.all(Array.from({length:8},(_,i)=>gpu(t,String(i))));
  const server=await createScheduler({groups:[{host:'127.0.0.1',ports:cards.map(c=>c.port)}],
    token:'scheduler',workerToken:'worker',interval:40});
  t.after(()=>close(server));
  const origin=await listen(server);
  const headers={Authorization:'Bearer scheduler'};
  async function page(lane) {
    const res=await fetch(origin+'/'+lane+'/prompt',{method:'POST',headers,body:JSON.stringify({prompt:{
      1:{class_type:'SaveImage',inputs:{filename_prefix:'page'}}, tag:{inputs:{label:lane}}
    }})});
    assert.equal(res.status,200);
  }
  await Promise.all(Array.from({length:12},()=>page('picturebook')));
  await eventually(()=>cards.every(c=>c.order.length===1));
  await Promise.all(Array.from({length:4},()=>page('yoga')));
  await delay(80);
  for(const card of cards) card.depth=0;
  await eventually(()=>cards.every(c=>c.order.length===2));
  assert.equal(cards.filter(c=>c.order[1]==='yoga').length,4);
});
