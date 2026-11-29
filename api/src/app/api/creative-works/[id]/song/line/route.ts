import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { db } from '@/lib/db';
import { withAuthorWorkWrite } from '@/lib/author-work-write';
import { generateMusicLyricLine, MusicResult } from '@/lib/experience/generator';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// POST /api/creative-works/[id]/song/line — 按关键词生成/重新生成单行歌词
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const authResult = authenticate(request);
    if (!authResult.success) return NextResponse.json({ error: authResult.error || '认证失败' }, { status: 401 });
    const userId = authResult.user?.id;
    const numericId = Number(params.id);
    const body = await request.json().catch(() => null);
    const index = Number(body?.index);
    const keywords = String(body?.keywords || '').trim().slice(0, 200);
    const adjustment = String(body?.adjustment || '').trim().slice(0, 500);
    if (!userId || !Number.isInteger(numericId) || numericId <= 0 || !Number.isInteger(index) || index < 0) {
      return NextResponse.json({ error: '参数无效' }, { status: 400 });
    }

    const { rows } = await db.query(
      `SELECT id, module_id, title, parameters, result FROM creative_works WHERE id = $1 AND user_id = $2`,
      [numericId, userId]
    );
    const work = rows[0];
    if (!work) return NextResponse.json({ error: '作品不存在' }, { status: 404 });
    if (work.module_id !== 'music-star-quest') return NextResponse.json({ error: '该模块不支持歌词生成' }, { status: 400 });

    const existing = (work.result && typeof work.result === 'object') ? work.result as Partial<MusicResult> : {};
    const lyrics = Array.isArray(existing.lyrics) ? existing.lyrics.map((line) => ({ ...line })) : [];
    if (!lyrics[index]) return NextResponse.json({ error: '歌词行不存在' }, { status: 404 });
    const scalarParams: Record<string, string> = {};
    for (const [key, value] of Object.entries(work.parameters || {})) {
      if (value !== null && value !== undefined) scalarParams[key] = String(value);
    }
    const text = await generateMusicLyricLine(scalarParams, {
      index,
      time: String(lyrics[index].time || ''),
      currentText: String(lyrics[index].text || ''),
      keywords,
      adjustment,
      lyrics,
      targetPatterns: Array.isArray(existing.targetPatterns) ? existing.targetPatterns.map(String) : [],
    });
    const original = lyrics[index];
    const line = { ...original, text };
    const { rows: saved } = await withAuthorWorkWrite(client => client.query(
      `UPDATE creative_works
       SET result = jsonb_set(result, ARRAY['lyrics', $3::text], $4::jsonb), updated_at = NOW()
       WHERE id = $1 AND user_id = $2 AND result #> ARRAY['lyrics', $3::text] = $5::jsonb
       RETURNING result->'lyrics' AS lyrics`,
      [numericId, userId, index, JSON.stringify(line), JSON.stringify(original)]
    ));
    if (!saved.length) return NextResponse.json({ error: '这行歌词已更新，请按当前内容再生成。' }, { status: 409 });
    return NextResponse.json({ data: { index, line, lyrics: saved[0].lyrics } });
  } catch (error) {
    console.error('[creative-works/song/line] failed:', error);
    return NextResponse.json({ error: (error as Error).message || '单行歌词生成失败，请重试' }, { status: 502 });
  }
}
