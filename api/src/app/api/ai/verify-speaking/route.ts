import { createHmac } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { n8nClient } from '@/lib/n8n/client';

export const runtime = 'nodejs';
export const maxDuration = 90;
const active = new Map<string, number>();
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: NextRequest) {
  const { user } = authenticate(request);
  if (!user) return fail('请先登录，再开始口语验证。', 401);
  if (!request.body) return fail('缺少朗读记录。', 400);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 24000) { await reader.cancel(); return fail('朗读记录太长。', 413); }
    chunks.push(value);
  }
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString()); } catch { return fail('朗读记录格式错误。', 400); }
  const { reference, words, clipped } = data || {};
  if (typeof reference !== 'string' || !/[a-z]/i.test(reference) || reference.length > 2000 ||
    !Array.isArray(words) || !words.length || words.length > 300 ||
    !words.every(w => w && typeof w.word === 'string' && /^[a-z]+(?:[-'][a-z]+)*$/.test(w.word) && w.word.length <= 60 &&
      Number.isFinite(w.conf) && w.conf >= 0 && w.conf <= 1) ||
    !Number.isFinite(clipped) || clipped < 0 || clipped > 1) return fail('请重新朗读完整的英文目标句。', 422);
  if ((active.get(user.id) || 0) >= 2) return fail('正在验证上一段朗读。', 429);
  const key = process.env.N8N_API_KEY;
  if (!key) return fail('口语验证服务暂不可用。', 503);
  active.set(user.id, (active.get(user.id) || 0) + 1);
  try {
    const token = createHmac('sha256', key).update('wellbeing/speaking/webhook/v1').digest('hex');
    const res = await fetch(n8nClient.baseUrl + '/webhook/wellbeing-verify-speaking', {
      method:'POST', headers:{'Content-Type':'application/json','X-Wellbeing-Speech':token},
      body:JSON.stringify({reference, words:words.map(({word,conf}: {word:string; conf:number}) => ({word,conf})), clipped}),
      signal:AbortSignal.any([request.signal, AbortSignal.timeout(85000)]), cache:'no-store'
    });
    if (!res.ok) throw Error();
    const out = await res.json();
    if (![out.pronunciation,out.clarity].every(n => Number.isInteger(n) && n >= 0 && n <= 100) ||
        typeof out.transcript !== 'string' || !out.feedback || typeof out.feedback !== 'string') throw Error();
    return NextResponse.json({data:out}, {headers:{'Cache-Control':'no-store'}});
  } catch { return fail('口语验证暂时没有返回结果，请重试。', 502); }
  finally { const left = active.get(user.id)! - 1; if (left) active.set(user.id,left); else active.delete(user.id); }
}
