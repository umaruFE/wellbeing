import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from './auth';
import { withAuthorWorkWrite } from './author-work-write';
import { db } from './db';

type Kind = 'image' | 'audio' | 'voice' | 'video' | 'storyboard' | 'regenerated-image';

export async function recordMediaJob(userId: string, kind: Kind, id: unknown, sourceUrl?: string) {
  if (!id || !['string', 'number'].includes(typeof id)) throw new Error('生成服务未返回任务编号');
  const saved = await withAuthorWorkWrite(client => client.query(
    `INSERT INTO media_job_owners (kind, external_id, user_id, source_url) VALUES ($1,$2,$3,$4)
     ON CONFLICT (kind, external_id) DO UPDATE SET source_url=COALESCE(media_job_owners.source_url, EXCLUDED.source_url)
     WHERE media_job_owners.user_id = EXCLUDED.user_id`, [kind, String(id), userId, sourceUrl || null],
  ));
  if (!saved.rowCount) throw new Error('生成任务归属无法确认');
}

export async function readMediaJob(request: NextRequest, id: string, kinds: Kind[]) {
  const { user } = authenticate(request);
  if (!user?.id) return NextResponse.json({ error: '请先登录' }, { status: 401 });
  const { rows } = await db.query(
    'SELECT source_url FROM media_job_owners WHERE external_id=$1 AND kind=ANY($2) AND user_id=$3',
    [id, kinds, user.id],
  );
  return rows[0] as { source_url: string | null } | undefined
    ?? NextResponse.json({ error: '未找到当前账号的生成任务' }, { status: 404 });
}
