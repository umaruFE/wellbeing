import { beginYogaCourse, readYogaCourse } from '@/lib/yoga-course-generation';
import { generationParams } from '@/lib/yoga-motions';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { withYogaWorkWrite } from '@/lib/yoga-work-write';
import { authenticate } from '@/lib/auth';
import { generateYogaDesign, renderYogaHtml, YogaPlan, YogaPage, YogaResult } from '@/lib/experience/generator';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const { user } = authenticate(request);
  if (!user?.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
  const jobId = request.nextUrl.searchParams.get('job');
  if (!jobId || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(jobId) || !/^\d+$/.test(params.id)) {
    return NextResponse.json({ error: '编排任务编号无效' }, { status: 400 });
  }
  const data = await readYogaCourse(Number(params.id), user.id, jobId);
  if (!data) return NextResponse.json({ error: '未找到当前课程的编排任务，请重新打开课程。' }, { status: 404 });
  return NextResponse.json({ data }, { headers: { 'Cache-Control': 'private, no-store' } });
}

// POST /api/creative-works/[id]/design — 生成互动式情境瑜伽逐页设计（工作室 step 3，结合活动方案）
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const authResult = authenticate(request);
    if (!authResult.success) {
      return NextResponse.json({ error: authResult.error || '认证失败' }, { status: 401 });
    }
    const userId = authResult.user?.id;
    const numericId = Number(params.id);
    if (!userId || !Number.isInteger(numericId)) {
      return NextResponse.json({ error: '参数无效' }, { status: 400 });
    }

    const { rows } = await db.query(
      `SELECT id, module_id, title, parameters, result FROM creative_works WHERE id = $1 AND user_id = $2`,
      [numericId, userId]
    );
    const work = rows[0];
    if (!work) {
      return NextResponse.json({ error: '作品不存在' }, { status: 404 });
    }
    if (work.module_id !== 'interactive-yoga') {
      return NextResponse.json({ error: '该模块不支持逐页设计生成' }, { status: 400 });
    }
    const input = await request.json().catch(() => null);
    const preview = input?.preview === true;
    if (preview && input.requirements != null && (typeof input.requirements !== 'string' || input.requirements.length > 16000)) {
      return NextResponse.json({ error: '调整要求无效或过长' }, { status: 400 });
    }

    const parameters = (work.parameters && typeof work.parameters === 'object') ? work.parameters : {};
    const scalarParams = generationParams(parameters);
    if (work.title && !scalarParams.title) scalarParams.title = work.title;
    if (preview && input.compose === true) {
      const data = await beginYogaCourse(numericId, userId, scalarParams);
      return NextResponse.json({ data }, { status: data.phase === 'complete' ? 200 : 202 });
    }
    if (preview && input.requirements) scalarParams.requirements = [scalarParams.requirements, input.requirements].filter(Boolean).join('\n');

    const existing = (work.result && typeof work.result === 'object') ? work.result as Partial<YogaResult> : {};
    const previewPlan = preview && input.plan && typeof input.plan === 'object' && !Array.isArray(input.plan)
      ? Object.fromEntries(['storyTitleEn', 'storyTitleZh', 'storyContent', 'englishGoal', 'wellbeingGoal', 'outputGoal', 'materials']
          .map(key => [key, typeof input.plan[key] === 'string' ? input.plan[key].slice(0, 3000) : ''])) as YogaPlan
      : null;
    const editedPage = preview && input.requirements && Number.isInteger(input.editedPage) &&
      input.editedPage >= 1 && input.editedPage <= 32 ? input.editedPage as number : undefined;
    const { title, pages } = await generateYogaDesign(scalarParams, previewPlan || existing.plan || null, undefined, editedPage);
    if (preview) return NextResponse.json({ data: { title, pages } });

    const nextResult: Partial<YogaResult> = { ...existing, title: title || existing.title || work.title, pages };
    const html = renderYogaHtml({ title: nextResult.title, pages }, work.title);

    const saved = await withYogaWorkWrite(client => client.query(
      `UPDATE creative_works SET result = $1::jsonb, html = $2, updated_at = NOW() WHERE id = $3 AND user_id = $4 AND result IS NOT DISTINCT FROM $5::jsonb`,
      [JSON.stringify(nextResult), html, numericId, userId, work.result == null ? null : JSON.stringify(work.result)]
    ));
    if (!saved.rowCount) return NextResponse.json({ error: '课程已更新，请按当前内容再生成。' }, { status: 409 });

    return NextResponse.json({ data: { title: nextResult.title, pages } });
  } catch (error) {
    console.error('[creative-works/design] failed:', error);
    return NextResponse.json({ error: (error as Error).message || '逐页设计生成失败，请重试' }, { status: 502 });
  }
}
