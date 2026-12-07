// One scheduler process coordinates all n8n executions, including overlapping submissions.
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { JobQueue } from './job-queue.mjs';

const capability = { image: 'image', yoga: 'image', picturebook: 'image', overview: 'image',
  character: 'image', storyboard: 'image', voice: 'voice', music: 'music', song: 'music', video: 'video' };

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

export function workersFrom(groups) {
  const workers = new Map();
  for (const { host, ports = [8188, 8189, 8190, 8191], kinds = ['image', 'voice'], protocol = 'http' } of groups) {
    if (!['http', 'https'].includes(protocol) || typeof host !== 'string' || !/^[a-z0-9.-]+$/i.test(host) ||
        !Array.isArray(kinds) || !kinds.length || kinds.some(k => !['image', 'voice', 'music', 'video'].includes(k))) {
      throw new Error('Invalid GPU host or kinds');
    }
    for (const port of ports) {
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid GPU port');
      const origin = new URL(`${protocol}://${host}:${port}`).origin;
      const id = createHash('sha256').update(origin).digest('hex').slice(0, 16);
      if (workers.has(id)) throw new Error(`Duplicate GPU endpoint: ${origin}`);
      workers.set(id, { id, origin, kinds, online: false, load: 0, issued: 0, sending: 0, last: 0 });
    }
  }
  if (!workers.size) throw new Error('Configure at least one GPU endpoint');
  return workers;
}

function taggedWorker(value, workers) {
  const match = /^gpu_([0-9a-f]{16})__(.+)$/.exec(value);
  const worker = match && workers.get(match[1]);
  if (!worker) throw httpError(404, 'Unknown GPU route');
  return { worker, value: match[2] };
}

async function readBytes(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw httpError(413, 'Prompt too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readPrompt(req) {
  const bytes = await readBytes(req, 8 * 1024 * 1024);
  try {
    const body = JSON.parse(bytes.toString());
    if (body.prompt && typeof body.prompt === 'object' && !Array.isArray(body.prompt)) return body;
  } catch { /* invalid submission */ }
  throw httpError(400, 'Expected a ComfyUI prompt');
}

export async function createScheduler({ groups, token, workerToken, interval = 1500, queueFile = ':memory:' }) {
  if (!token) throw new Error('GPU_SCHEDULER_TOKEN is required');
  const workers = workersFrom(groups);
  const bearer = Buffer.from('Bearer ' + token);
  const gpuHeaders = workerToken ? { Authorization: 'Bearer ' + workerToken } : {};
  const queue = new JobQueue(queueFile);
  let sequence = 0;
  let stopping = false;
  const transfers = new Set();

  function upstream(worker, route, options = {}, timeout = 30000) {
    return fetch(worker.origin + route, { ...options, headers: { ...gpuHeaders, ...options.headers },
      redirect: 'error', signal: AbortSignal.timeout(timeout) });
  }

  async function probe(worker) {
    if (worker.probing) return;
    worker.probing = true;
    const start = worker.issued;
    const inFlight = worker.sending;
    try {
      const res = await upstream(worker, '/prompt', {}, 2000);
      if (!res.ok) { await res.body?.cancel(); throw new Error('Probe failed'); }
      const depth = (await res.json()).exec_info?.queue_remaining;
      if (!Number.isSafeInteger(depth) || depth < 0) throw new Error('Invalid queue depth');
      // Account conservatively for POSTs the GPU might not yet have seen at snapshot time.
      worker.load = depth + inFlight + (worker.issued - start);
      worker.online = true;
    } catch {
      worker.online = false;
    } finally {
      worker.probing = false;
    }
  }
  function available(kind, pinned) {
    return [...workers.values()].filter(w => w.online && w.kinds.includes(kind) && (!pinned || w.id === pinned))
      .sort((a, b) => a.load - b.load || a.last - b.last);
  }

  function ownerOfInputs(body) {
    const owners = new Set();
    for (const node of Object.values(body.prompt)) {
      if (!['LoadImage','LoadAudio','LoadVideo'].includes(node?.class_type)) continue;
      for (const file of [node.inputs?.image, node.inputs?.audio, node.inputs?.video]) {
        const tag = typeof file === 'string' && /(?:^|\/)gpu_([0-9a-f]{16})__/.exec(file);
        if (tag) owners.add(tag[1]);
      }
    }
    if (owners.size > 1) throw httpError(400, '输入文件位于不同的 GPU');
    return [...owners][0] || null;
  }

  function dispatch() {
    if (stopping) return;
    for (const w of [...workers.values()].sort((a,b) => a.last-b.last)) {
      if (!w.online || w.load !== 0 || w.sending) continue;
      const job = queue.claim(w);
      if (!job) continue;
      const transfer = submit(w, JSON.parse(job.payload)).then(remote => queue.finish(job.id, remote, null))
        .catch(error => queue.finish(job.id, null, error.message));
      transfers.add(transfer);
      transfer.finally(() => transfers.delete(transfer));
    }
  }

  await Promise.all([...workers.values()].map(probe));
  dispatch();
  const ticker = setInterval(() => {
    for (const w of workers.values()) void probe(w).then(dispatch);
  }, interval);
  ticker.unref();

  async function submit(worker, body) {
    // Tag the basename on disk, so both /view and n8n's shared file store keep the origin.
    const tag = 'gpu_' + worker.id + '__';
    const unique = randomUUID();
    for (const node of Object.values(body.prompt)) {
      if (!['SaveImage', 'SaveAudio', 'SaveAudioMP3', 'SaveAudioOpus', 'SaveVideo', 'VHS_VideoCombine'].includes(node?.class_type)) continue;
      const prefix = node.inputs.filename_prefix ?? 'ComfyUI';
      if (typeof prefix !== 'string') throw httpError(400, 'Expected a literal output prefix');
      node.inputs.filename_prefix = path.posix.join(path.posix.dirname(prefix), tag + unique + '_' + path.posix.basename(prefix));
    }
    worker.sending++;
    worker.issued++;
    worker.load++;
    worker.last = ++sequence;
    try {
      const res = await upstream(worker, '/prompt', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body) });
      if (res.status >= 500 || [401,403].includes(res.status)) worker.online = false;
      const result = await res.json();
      if (!res.ok) throw httpError(res.status, 'GPU 拒绝任务，HTTP ' + res.status);
      if (!result.prompt_id) throw new Error('GPU returned no prompt_id');
      return String(result.prompt_id);
    } catch (error) {
      if (error.status && error.status < 500) throw error;
      worker.online = false;
      throw httpError(502, 'GPU 提交结果未确认，请核对原 GPU 后重试');
    } finally {
      worker.sending--;
    }
  }

  function json(res, status, data) {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  }

  const server = createServer(async (req, res) => {
    try {
      const auth = Buffer.from(req.headers.authorization ?? '');
      if (auth.length !== bearer.length || !timingSafeEqual(auth, bearer)) throw httpError(401, 'Unauthorized');
      const url = new URL(req.url, 'http://scheduler');
      if (req.method === 'GET' && url.pathname === '/health') {
        const status = [...workers.values()].map(({origin, kinds, online, load}) => ({origin, kinds, online, load}));
        return json(res, status.some(w => w.online) ? 200 : 503, { workers: status, waiting: queue.waiting() });
      }
      const upload = /^\/(storyboard|video)\/upload\/image$/.exec(url.pathname);
      if (req.method === 'POST' && upload) {
        const kind = capability[upload[1]];
        const bytes = await readBytes(req, 32 * 1024 * 1024);
        const multipart = new Response(bytes, { headers: { 'content-type': req.headers['content-type'] || '' } });
        const form = await multipart.formData();
        const file = form.get('image');
        if (!file || typeof file === 'string') throw httpError(400, '缺少输入图片');
        const worker = available(kind)[0];
        if (!worker) throw httpError(503, '没有可用的 GPU: ' + kind);
        worker.last = ++sequence;
        const ext = path.extname(file.name || '').toLowerCase();
        if (!/^\.[a-z0-9]{1,8}$/.test(ext)) throw httpError(400, '无效的图片扩展名');
        const name = 'gpu_' + worker.id + '__' + randomUUID() + ext;
        const forwarded = new FormData();
        forwarded.set('image', file, name);
        forwarded.set('type','input');
        const response = await upstream(worker, '/upload/image', { method:'POST', body:forwarded });
        const result = await response.json();
        if (response.ok && result.name !== name) throw httpError(502,'GPU 返回了不匹配的输入文件名');
        return json(res,response.status,result);
      }
      const post = /^\/([a-z]+)\/prompt$/.exec(url.pathname);
      if (req.method === 'POST' && post && Object.hasOwn(capability,post[1])) {
        const body = await readPrompt(req);
        const kind = capability[post[1]];
        const pinned = ownerOfInputs(body);
        if (!available(kind,pinned).length) throw httpError(503, '没有可用的 GPU: ' + kind);
        const id = queue.add(post[1],kind,pinned,body);
        dispatch();
        return json(res,200,{ prompt_id:id, node_errors:{} });
      }
      const history = /^\/history\/([\w-]+)$/.exec(url.pathname);
      if (req.method === 'GET' && history) {
        let route;
        if (history[1].startsWith('pool_')) {
          const job = queue.lookup(history[1]);
          if (!job) throw httpError(404,'未知的调度任务');
          if (job.state === 'failed') return json(res,200,{ [history[1]]: { status: { status_str:'error', completed:false, error:job.error } } });
          if (job.state !== 'submitted') return json(res,200,{});
          route = { worker:workers.get(job.worker), value:encodeURIComponent(job.remote) };
          if (!route.worker) throw httpError(503, '任务所在 GPU 已移出配置');
        } else {
          route = taggedWorker(history[1], workers);
        }
        const upstreamRes = await upstream(route.worker, '/history/' + route.value);
        const data = await upstreamRes.json();
        if (!upstreamRes.ok) return json(res, upstreamRes.status, data);
        return json(res, 200, data[route.value] ? { [history[1]]: data[route.value] } : {});
      }
      if (req.method === 'GET' && url.pathname === '/view') {
        const job = url.searchParams.has('job') && queue.lookup(url.searchParams.get('job'));
        const worker = job ? workers.get(job.worker) : taggedWorker(url.searchParams.get('filename') || '', workers).worker;
        if (!worker) throw httpError(503, '任务所在 GPU 不可用');
        url.searchParams.delete('job');
        const upstreamRes = await upstream(worker, '/view' + url.search);
        res.statusCode = upstreamRes.status;
        for (const key of ['content-type', 'content-disposition']) {
          if (upstreamRes.headers.has(key)) res.setHeader(key, upstreamRes.headers.get(key));
        }
        if (!upstreamRes.body) return res.end();
        return await pipeline(Readable.fromWeb(upstreamRes.body), res);
      }
      throw httpError(404, 'Unknown route');
    } catch (error) {
      if (!res.headersSent && !res.destroyed) json(res, error.status || 502, { error: error.status ? error.message : 'GPU request failed' });
      else res.destroy();
    }
  });
  server.on('close', () => {
    stopping = true;
    clearInterval(ticker);
    Promise.allSettled(transfers).then(() => queue.close());
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = await createScheduler({
    groups: JSON.parse(readFileSync(process.argv[2], 'utf8')),
    token: process.env.GPU_SCHEDULER_TOKEN, workerToken: process.env.COMFYUI_BEARER_TOKEN,
    queueFile: process.env.GPU_QUEUE_DB || path.resolve('gpu-queue.sqlite')
  });
  server.listen(Number(process.env.PORT || 8199), process.env.LISTEN_HOST || '127.0.0.1', () => {
    console.log('GPU scheduler listening', server.address());
  });
}
