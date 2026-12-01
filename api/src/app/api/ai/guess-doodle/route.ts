import { createHmac } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { n8nClient } from '@/lib/n8n/client';

export const runtime = 'nodejs';
export const maxDuration = 25;

const maxBody = 230_100;
const accounts = new Map<string, { since: number; count: number; active: number }>();
let lastCleanup = 0;

function acquire(user: string) {
  const now = Date.now();
  if (now - lastCleanup >= 60_000) {
    accounts.forEach((bucket, id) => {
      if (!bucket.active && now - bucket.since >= 60_000) accounts.delete(id);
    });
    lastCleanup = now;
  }
  const bucket = accounts.get(user) || { since: now, count: 0, active: 0 };
  if (now - bucket.since >= 60_000) { bucket.since = now; bucket.count = 0; }
  if (bucket.active >= 3 || bucket.count >= 80) return null;
  accounts.set(user, bucket);
  bucket.count++;
  bucket.active++;
  return () => { bucket.active--; };
}

async function readDrawing(request: NextRequest): Promise<string | null> {
  if (Number(request.headers.get('content-length')) > maxBody || !request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > maxBody) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const { image } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (typeof image !== 'string' || !/^data:image\/png;base64,[a-z\d+/]+={0,2}$/i.test(image)) return null;
  const png = Buffer.from(image.slice(22), 'base64');
  if (png.length < 45 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
      png.toString('ascii', 12, 16) !== 'IHDR' || png.readUInt32BE(16) !== 384 || png.readUInt32BE(20) !== 384) return null;
  return image;
}

export async function POST(request: NextRequest) {
  const auth = authenticate(request);
  const error = (message: string, status: number) => NextResponse.json({ error: message }, { status });
  if (!auth.success || !auth.user) return error('请登录后开始猜画。', 401);
  const image = await readDrawing(request).catch(() => null);
  if (!image) return error('画板图片无效。', 400);
  const token = process.env.DOODLE_VISION_WEBHOOK_TOKEN || (process.env.N8N_API_KEY &&
    createHmac('sha256', process.env.N8N_API_KEY).update('wellbeing/doodle-vision/webhook/v1').digest('hex'));
  if (!token) return error('猜画服务暂未配置。', 503);
  const release = acquire(auth.user.id);
  if (!release) return error('正在处理画面，请稍候。', 429);
  try {
    const response = await fetch(n8nClient.baseUrl + '/webhook/wellbeing-doodle-vision', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Doodle-Service': token },
      body: JSON.stringify({ image }), cache: 'no-store',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(21_000)]),
    });
    if (!response.ok) throw new Error('Vision unavailable');
    const { text } = await response.json();
    if (typeof text !== 'string') throw new Error('Missing prediction');
    const { guess, confidence } = JSON.parse(text.trim().replace(/^\x60{3}(?:json)?\s*/i, '').replace(/\s*\x60{3}$/, ''));
    if (!(guess === null || (typeof guess === 'string' && /^[a-z][a-z '-]{0,49}$/i.test(guess.trim()))) ||
        !Number.isFinite(confidence) || confidence < 0 || confidence > 1) throw new Error('Invalid prediction');
    return NextResponse.json({ success: true, data: { guess: guess?.trim().toLowerCase() || null, confidence } },
      { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return error('暂时无法识别画面，可以继续绘画。', 502);
  } finally {
    release();
  }
}
