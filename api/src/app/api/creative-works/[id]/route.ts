import { removePublishedCase } from '@/lib/case-management';
import { scheduleActivityCover } from '@/lib/schedule-activity-cover';
import { planningModules } from '@/lib/workshop-lessons';
import { previewAuthorWrites, withAuthorWorkWrite } from '@/lib/author-work-write';
import { playableMusicManifest, musicPublicOrigin, refreshMusicLyricUrls } from '@/lib/musicPlayback';
import { assertMusicAudioUrls } from '@/lib/musicAudioUrls';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { authenticate } from '@/lib/auth';
import { renderYogaHtml, YogaPage, YogaPlan, YogaResult, MusicResult } from '@/lib/experience/generator';
import { previewYogaWrites, withYogaWorkWrite, yogaModuleId } from '@/lib/yoga-work-write';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/creative-works/[id] — 获取当前用户的单条创作工坊草稿
export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const authResult = authenticate(request);
    if (!authResult.success) {
      return NextResponse.json({ error: authResult.error || '认证失败' }, { status: 401 });
    }
    const userId = authResult.user?.id;
    const numericId = Number(params.id);
    if (!userId || !Number.isInteger(numericId) || numericId <= 0) {
      return NextResponse.json({ error: '参数无效' }, { status: 400 });
    }

    const { rows } = await db.query(
      `SELECT id, module_id, module_name, title, parameters, status,
              (html IS NOT NULL) AS has_html, result, created_at, updated_at
       FROM creative_works WHERE id = $1 AND user_id = $2`,
      [numericId, userId]
    );
    if (!rows.length) {
      return NextResponse.json({ error: '作品不存在' }, { status: 404 });
    }
    const work = rows[0];
    if (work.module_id === 'music-star-quest' && work.result?.audio?.transcription?.storage === 'ftp') {
      const audio = work.result.audio;
      const playable = playableMusicManifest(audio.transcription, musicPublicOrigin(request));
      if (Array.isArray(work.result.lyrics)) work.result.lyrics = refreshMusicLyricUrls(work.result.lyrics, playable, Boolean(audio.segments?.length));
      work.result.audio = { ...audio, vocal: playable.url, backing: playable.backingUrl || '', segments: audio.segments?.length ? playable.segments : [], transcription: playable };
    }
    return NextResponse.json({ data: work });
  } catch (error) {
    console.error('[creative-works] GET by id failed:', error);
    return NextResponse.json({ error: '获取作品失败' }, { status: 500 });
  }
}

// PUT /api/creative-works/[id] — 保存步骤数据（基础信息/标题/方案/逐页设计），瑜伽作品同步重渲染成品 HTML
export async function PUT(request: NextRequest, { params }: { params: { id: string } }) {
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

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: '请求体无效' }, { status: 400 });
    }
    const expectedUpdatedAt = body.expectedUpdatedAt;
    if (expectedUpdatedAt !== undefined && (typeof expectedUpdatedAt !== 'string' || !Number.isFinite(Date.parse(expectedUpdatedAt)))) {
      return NextResponse.json({ error: '保存版本无效' }, { status: 400 });
    }

    const { rows } = await db.query(
      `SELECT id, module_id, title, parameters, result FROM creative_works WHERE id = $1 AND user_id = $2`,
      [numericId, userId]
    );
    const work = rows[0];
    if (!work) {
      return NextResponse.json({ error: '作品不存在' }, { status: 404 });
    }
    if (previewYogaWrites() && work.module_id !== yogaModuleId && !previewAuthorWrites()) {
      return NextResponse.json({ error: '当前模块未开放作品写入。' }, { status: 403 });
    }

    if (body.action === 'confirmTeaching' || body.action === 'publishCase') {
      if (!planningModules.has(work.module_id) || !expectedUpdatedAt) return NextResponse.json({ error: '授课操作无效。' }, { status: 400 });
      const publishing = body.action === 'publishCase';
      if (publishing && authResult.user?.role !== 'super_admin') return NextResponse.json({ error: '只有管理员可以发布案例。' }, { status: 403 });
      if (!work.title?.trim() || !work.parameters?.goals?.trim()) return NextResponse.json({ error: '请先保存作品名称和教学目标。' }, { status: 400 });
      const previous = work.result?.teachingEdition;
      if (publishing && !previous) return NextResponse.json({ error: '请先确认授课版。' }, { status: 400 });
      const snapshot = publishing ? previous : {
        title: work.title, parameters: work.parameters, version: Number(previous?.version || 0) + 1,
      };
      const { rows } = await withAuthorWorkWrite(client => client.query(
        `UPDATE creative_works SET result=coalesce(result,'{}'::jsonb) || jsonb_build_object($3::text,$4::jsonb),
           updated_at=GREATEST(clock_timestamp(),updated_at + interval '1 millisecond')
         WHERE id=$1 AND user_id=$2 AND date_trunc('milliseconds',updated_at)=$5::timestamptz RETURNING id`,
        [numericId,userId,publishing ? 'workshopCase' : 'teachingEdition',JSON.stringify(snapshot),expectedUpdatedAt]));
      if (!rows.length) return NextResponse.json({error: '作品已更新，请重新打开后再确认。'}, {status:409});
      if (publishing) scheduleActivityCover(work.module_id, numericId, 'case', userId);
      return NextResponse.json({data:{id:numericId, version:snapshot.version}});
    }

    const parameters = (work.parameters && typeof work.parameters === 'object') ? { ...work.parameters } : {};
    if (body.parameters && typeof body.parameters === 'object') {
      Object.assign(parameters, body.parameters);
    }

    const existing = (work.result && typeof work.result === 'object') ? { ...work.result } as Partial<YogaResult & MusicResult> : {};
    if (body.plan !== undefined) existing.plan = body.plan as YogaPlan;
    if (Array.isArray(body.pages)) existing.pages = body.pages as YogaPage[];
    // 星光录音棚：歌曲 / 练习 / 音频 分段保存（音频已上传 FTP，仅保存 URL）
    if (body.song && typeof body.song === 'object') {
      if (body.song.songMeta !== undefined) existing.songMeta = body.song.songMeta;
      if (Array.isArray(body.song.lyrics)) existing.lyrics = body.song.lyrics;
      if (Array.isArray(body.song.targetPatterns)) existing.targetPatterns = body.song.targetPatterns;
    }
    if (body.exercises && typeof body.exercises === 'object') {
      if (Array.isArray(body.exercises.ex1FillData)) existing.ex1FillData = body.exercises.ex1FillData;
      if (Array.isArray(body.exercises.ex2Items)) existing.ex2Items = body.exercises.ex2Items;
      if (Array.isArray(body.exercises.ex3Data)) existing.ex3Data = body.exercises.ex3Data;
      if (Array.isArray(body.exercises.starRoles)) existing.starRoles = body.exercises.starRoles;
      if (Array.isArray(body.exercises.melodyActions)) existing.melodyActions = body.exercises.melodyActions;
      if (Array.isArray(body.exercises.melodyInstruments)) existing.melodyInstruments = body.exercises.melodyInstruments;
      if (Array.isArray(body.exercises.melodySlots)) existing.melodySlots = body.exercises.melodySlots;
      if (body.exercises.teachingPlans !== undefined) existing.teachingPlans = body.exercises.teachingPlans;
    }
    if (body.audio !== undefined) {
      if (work.module_id === 'music-star-quest') {
        try { assertMusicAudioUrls(body.audio); } catch (error) { return NextResponse.json({ error: (error as Error).message }, { status: 400 }); }
      }
      existing.audio = body.audio;
    }
    if (typeof body.title === 'string' && body.title.trim()) existing.title = body.title.trim();
    const title = existing.title || work.title;

    // 瑜伽作品：有逐页设计就重渲染成品；其他模块不动 html（音乐课件由 render 路由显式生成）
    let html: string | null = null;
    if (work.module_id === 'interactive-yoga' && Array.isArray(existing.pages) && existing.pages.length) {
      html = renderYogaHtml({ title, pages: existing.pages }, work.title);
    }

    const sql = `UPDATE creative_works
       SET parameters = $1::jsonb, result = $2::jsonb, title = $3, html = COALESCE($4, html),
           updated_at = GREATEST(clock_timestamp(), updated_at + interval '1 millisecond')
       WHERE id = $5 AND user_id = $6 AND module_id = $7 ${expectedUpdatedAt === undefined ? '' : "AND date_trunc('milliseconds', updated_at) = $8::timestamptz"}
       RETURNING id, module_id, module_name, title, parameters, status, result, created_at, updated_at`;
    const values = [JSON.stringify(parameters), JSON.stringify(existing), title, html, numericId, userId, work.module_id,
      ...(expectedUpdatedAt === undefined ? [] : [expectedUpdatedAt])];
    const { rows: updated } = work.module_id === yogaModuleId
      ? await withYogaWorkWrite(client => client.query(sql, values))
      : await withAuthorWorkWrite(client => client.query(sql, values));
    if (!updated.length && expectedUpdatedAt !== undefined) return NextResponse.json({ error: '后台课程已更新，当前修改已保留。' }, { status: 409 });

    if (!parameters.workbenchMusicCandidate) scheduleActivityCover(work.module_id, numericId, 'work', userId);
    return NextResponse.json({ data: updated[0] });
  } catch (error) {
    console.error('[creative-works] PUT failed:', error);
    return NextResponse.json({ error: '保存失败' }, { status: 500 });
  }
}

// DELETE /api/creative-works/[id] — 删除自己的草稿
export async function DELETE(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const authResult = authenticate(request);
    if (!authResult.success) {
      return NextResponse.json({ error: authResult.error || '认证失败' }, { status: 401 });
    }
    const userId = authResult.user?.id;
    const { id } = params;
    const numericId = Number(id);
    if (!userId || !Number.isInteger(numericId)) {
      return NextResponse.json({ error: '参数无效' }, { status: 400 });
    }

    if (request.nextUrl.searchParams.get('scope') === 'case') {
      return removePublishedCase(request, client => client.query(
        `UPDATE creative_works SET result=result - 'workshopCase', updated_at=NOW()
         WHERE id=$1 AND module_id=ANY($2::text[]) AND result ? 'workshopCase'`,
        [numericId, Array.from(planningModules)],
      ));
    }
    const result = await withAuthorWorkWrite(client => client.query(
      `DELETE FROM creative_works WHERE id = $1 AND user_id = $2 RETURNING id`,
      [numericId, userId]
    ));
    if (!result.rows.length) {
      return NextResponse.json({ error: '草稿不存在或无权删除' }, { status: 404 });
    }
    return NextResponse.json({ data: { id: numericId } });
  } catch (error) {
    console.error('[creative-works] DELETE failed:', error);
    return NextResponse.json({ error: '删除草稿失败' }, { status: 500 });
  }
}
