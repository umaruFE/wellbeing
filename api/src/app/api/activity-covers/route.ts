import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { coverModule } from '@/lib/activity-cover-source';
import { activityCoverState } from '@/lib/activity-covers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const json = (value: unknown, status = 200) => NextResponse.json(value,{status,headers:{'Cache-Control':'no-store'}});

async function handle(request: NextRequest, create: boolean) {
  const user = authenticate(request).user;
  if (!user?.id) return json({error:'请登录后查看活动封面。'},401);
  const body = create ? await request.json().catch(() => null) : Object.fromEntries(request.nextUrl.searchParams);
  const moduleId = coverModule(body?.moduleId);
  const scope = body?.scope;
  const id = typeof body?.id === 'string' || Number.isSafeInteger(body?.id) ? String(body.id).trim() : '';
  if (!moduleId || !['case','work'].includes(scope) || !id || id.length > 160) return json({error:'活动封面参数无效。'},400);
  try {
    const state = await activityCoverState(moduleId,id,scope,user.id,create,body.retry===true);
    return state ? json(state) : json({error:'找不到可访问的活动。'},404);
  } catch (error) {
    console.error('[activity-covers] request failed', (error as {code?:string}).code || (error as Error).name);
    return json({error:'暂时无法读取或保存活动封面，请重试。'},503);
  }
}
export const GET = (request: NextRequest) => handle(request,false);
export const POST = (request: NextRequest) => handle(request,true);
