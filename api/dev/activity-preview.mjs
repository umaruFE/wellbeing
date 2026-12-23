import { createHmac, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import next from 'next';
import { signSessionToken } from '../src/lib/session-token.mjs';

const host = '127.0.0.1';
const [appDirectory, keyFile, listenPort = '4016', existingApiPort = '4015', databasePort = '15432'] = process.argv.slice(2);
const port = Number(listenPort);
const upstreamPort = Number(existingApiPort);
const dbPort = Number(databasePort);
const validPort = value => Number.isInteger(value) && value > 0 && value <= 65535;
if (!appDirectory || !keyFile || ![port, upstreamPort, dbPort].every(validPort) || port === upstreamPort) {
  throw new Error('Usage: node activity-preview.mjs app-directory proxy-key-file [port] [existing-api-port] [database-port]');
}

const proxyKey = readFileSync(keyFile, 'utf8');
if (!proxyKey.trim()) throw new Error('The preview proxy key is empty');
const keyHeader = 'x-wellbeing-local-preview';
const sessionSecret = randomBytes(32).toString('hex');

Object.assign(process.env, {
  NODE_ENV: 'development',
  NEXT_TELEMETRY_DISABLED: '1',
  DB_HOST: host,
  DB_PORT: String(dbPort),
  PGOPTIONS: '-c default_transaction_read_only=on -c statement_timeout=10000',
  PGAPPNAME: 'wellbeing-activity-preview',
  JWT_SECRET: sessionSecret,
  MUSIC_PREVIEW_PLAYBACK_KEY: createHmac('sha256', proxyKey).update('activity-preview-music').digest('hex'),
  WELLBEING_PREVIEW_ACTIVITY_WRITES: 'true',
  WELLBEING_PREVIEW_YOGA_WRITES: 'true',
  WELLBEING_PREVIEW_AUTHOR_WRITES: 'true',
  WELLBEING_PREVIEW_FAVORITE_WRITES: 'true',
});

const activityPaths = new Set([
  '/api/workbench-activities/spin-speak',
  '/api/workbench-activities/doodle',
  '/api/workbench-activities/move-match',
]);
const generationPaths = new Set([
  '/api/ai/generate-speaking-language',
  '/api/ai/verify-speaking',
  '/api/ai/transcribe-song',
  '/api/upload',
  '/api/ai/beat-song',
  '/api/ai/generate-word-emojis',
  '/api/ai/generate-course-overview',
  '/api/ai/generate-course-overview-adjustment-tips',
  '/api/ai/regenerate-theme-image',
  '/api/ai/generate-course-idea',
  '/api/ai/polish-course-content',
  '/api/ai/generate-course-journey',
  '/api/ai/generate-ppt-content',
  '/api/ai/generate-song-writing',
  '/api/ai/generate-song-writing-line',
  '/api/rag/generate',
  '/api/ai/generate-classification',
  '/api/ai/guess-doodle',
  '/api/ai/generate-step',
  '/api/ai/generate-course',
  '/api/ai/regenerate-phase',
  '/api/ai/generate-images',
  '/api/ai/generate-ppt-asset',
  '/api/ai/generate-storyboard',
  '/api/ai/generate-video',
  '/api/ai/generate-voice',
  '/api/ai/generate-audio',
]);

// API templates and local media are resolved from the application directory.
process.chdir(appDirectory);
const app = next({ dev: true, dir: process.cwd(), hostname: host, port });
const handle = app.getRequestHandler();
await app.prepare();

function reply(response, statusCode, error) {
  if (response.writableEnded || response.destroyed) return;
  response.writeHead(statusCode, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify({ error }));
}

function forwardToExistingApi(request, response) {
  const upstream = httpRequest({
    hostname: host,
    port: upstreamPort,
    path: request.url,
    method: request.method,
    headers: { ...request.headers, host: `${host}:${upstreamPort}` },
  }, result => {
    response.writeHead(result.statusCode, result.headers);
    result.on('error', () => response.destroy());
    result.pipe(response);
  });
  upstream.on('error', () => {
    if (response.headersSent) response.destroy();
    else reply(response, 502, '后台暂时无法连接，请稍后再试。');
  });
  request.on('aborted', () => upstream.destroy());
  response.on('close', () => upstream.destroy());
  request.pipe(upstream);
}

async function signedInUser(authorization) {
  if (!authorization?.startsWith('Bearer ')) return null;
  // Keep existing sessions valid by verifying them with the server that issued them.
  const result = await fetch(`http://${host}:${upstreamPort}/api/auth/me`, {
    headers: { Authorization: authorization, [keyHeader]: proxyKey },
    signal: AbortSignal.timeout(10000),
  });
  if (result.status === 401) return null;
  if (!result.ok) throw new Error('The existing authentication server did not respond');
  const { success, user } = await result.json();
  return success && typeof user?.id === 'string' && typeof user.role === 'string' ? user : null;
}

async function dispatch(request, response) {
  if (request.headers[keyHeader] !== proxyKey) {
    return reply(response, 403, '请通过本地平台访问服务。');
  }

  const { method, url } = request;
  const activityWrite = ['PUT','DELETE'].includes(method) && activityPaths.has(url);
  const generationRequest = method === 'POST' && generationPaths.has(url);
  const caseRequest = ['GET','POST','DELETE'].includes(method) && /^\/api\/workbench-cases\/[a-z-]+$/.test(url);
  const caseList = method === 'GET' && url === '/api/workbench-cases';
  const favoriteRequest = url === '/api/lesson-step-favorites' && ['GET', 'PUT', 'DELETE'].includes(method);
  const path = new URL(url, 'http://localhost').pathname;
  if (['GET', 'HEAD'].includes(method) && path === '/api/media/music' && new URL(url, 'http://localhost').searchParams.get('preview') === 'activity') {
    return handle(request, response);
  }
  const coverRequest = path === '/api/activity-covers' && ['GET','POST'].includes(method);
  const workList = method === 'GET' && ['/api/creative-works', '/api/song-writing-works', '/api/picture-books'].includes(path);
  const createWork = method === 'POST' && ['/api/creative-works','/api/song-writing-works','/api/picture-books','/api/courses'].includes(path);
  const updateWork = ['PUT','DELETE'].includes(method) && (/^\/api\/(creative-works|song-writing-works|picture-books)\/[1-9]\d*$/.test(path)
    || /^\/api\/courses\/[0-9a-f-]{36}$/i.test(path));
  const courseCopy = method === 'POST' && /^\/api\/courses\/[0-9a-f-]{36}\/copy$/i.test(path);
  const workGeneration = method === 'POST' && /^\/api\/creative-works\/[1-9]\d*\/(plan|design|song|song\/line|music|exercises)$/.test(path);
  const personalMedia = ['GET', 'POST'].includes(method) && /^\/api\/teaching-assets\/(image|audio|video)$/.test(path);
  const musicProgress = method === 'GET' && /^\/api\/creative-works\/[1-9]\d*\/music$/.test(path);
  if (['/api/activity-packs','/api/imported-artifacts'].includes(path) || coverRequest || activityWrite || generationRequest || caseRequest || caseList || favoriteRequest || workList || createWork || updateWork || courseCopy || workGeneration || musicProgress || personalMedia) {
    const user = await signedInUser(request.headers.authorization);
    if (!user) return reply(response, 401, '请重新登录后继续。');
    // The newly signed token is used only inside this loopback worker.
    request.headers.authorization = `Bearer ${signSessionToken(user, sessionSecret)}`;
    delete request.headers[keyHeader];
    return handle(request, response);
  }

  if (method === 'GET' || method === 'HEAD' || (method === 'POST' && url === '/api/auth/login')) {
    return forwardToExistingApi(request, response);
  }
  return reply(response, 403, '当前操作暂不可用。');
}

const server = createServer((request, response) => {
  dispatch(request, response).catch(error => {
    console.error('Activity preview request failed:', error.name);
    if (response.headersSent) response.destroy();
    else reply(response, 503, '后台暂时无法处理请求，请稍后重试。');
  });
});
server.listen(port, host, () => console.log(`Activity preview listening on http://${host}:${port}`));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => process.exit(0)));
}
