import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { withAuthorWorkWrite } from '@/lib/author-work-write';
import { authenticate } from '@/lib/auth';
import { generateMusicSong, MusicResult } from '@/lib/experience/generator';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 900;

// Whitespace keeps the HTTP connection active while the lyric service composes.
// The completed body is a single JSON document for the normal workbench client.
function streamSong(result: Promise<unknown>) {
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval>;
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const heartbeat = () => controller.enqueue(encoder.encode('\n'));
      heartbeat();
      timer = setInterval(heartbeat, 15000);
      const finish = (body: unknown) => {
        clearInterval(timer);
        if (cancelled) return;
        controller.enqueue(encoder.encode(JSON.stringify(body)));
        controller.close();
      };
      void result.then(finish, error => {
        console.error('[creative-works/song] failed:', error);
        finish({ success: false, error: error?.message || '歌曲生成失败，请重试' });
      });
    },
    cancel() {
      cancelled = true;
      clearInterval(timer);
    },
  });
  return new Response(stream, { headers: {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no',
  } });
}

// POST /api/creative-works/[id]/song — 星光录音棚歌曲创作（工作室 step 2）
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
    const body = await request.json().catch(() => ({}));
    const adjustment = typeof body?.adjustment === 'string' ? body.adjustment.trim().slice(0, 500) : '';

    const { rows } = await db.query(
      `SELECT id, module_id, title, parameters, result FROM creative_works WHERE id = $1 AND user_id = $2`,
      [numericId, userId]
    );
    const work = rows[0];
    if (!work) {
      return NextResponse.json({ error: '作品不存在' }, { status: 404 });
    }
    if (work.module_id !== 'music-star-quest') {
      return NextResponse.json({ error: '该模块不支持歌曲生成' }, { status: 400 });
    }

    const parameters = (work.parameters && typeof work.parameters === 'object') ? work.parameters : {};
    const scalarParams: Record<string, string> = {};
    for (const [k, v] of Object.entries(parameters as Record<string, unknown>)) {
      if (v !== null && v !== undefined) scalarParams[k] = String(v);
    }
    if (work.title && !scalarParams.title) scalarParams.title = work.title;

    const compose = async () => {
      const { title, song } = await generateMusicSong(scalarParams, adjustment);
      // Lyrics are generated before audio; LLM ranges cannot represent actual alignment.
      song.lyrics = song.lyrics.map(line => ({ ...line, time: '' }));

      const existing = (work.result && typeof work.result === 'object') ? work.result as Partial<MusicResult> : {};
      const nextResult: Partial<MusicResult> = {
        ...existing,
        title: title || existing.title || work.title,
        songMeta: song.songMeta,
        lyrics: song.lyrics,
        targetPatterns: song.targetPatterns,
        audio: { vocal: '', backing: '', segments: [], segmentFailures: [], alignmentStatus: 'pending' },
      };

      await withAuthorWorkWrite(client => client.query(
        `UPDATE creative_works SET result = $1::jsonb, title = $2, updated_at = NOW() WHERE id = $3 AND user_id = $4`,
        [JSON.stringify(nextResult), nextResult.title, numericId, userId]
      ));

      return { data: { title: nextResult.title, song } };
    };

    if (body?.keepAlive === true && scalarParams.musicRules === 'age-bars-v1') return streamSong(compose());
    return NextResponse.json(await compose());
  } catch (error) {
    console.error('[creative-works/song] failed:', error);
    return NextResponse.json({ error: (error as Error).message || '歌曲生成失败，请重试' }, { status: 502 });
  }
}
