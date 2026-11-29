import { scheduleActivityCover } from '@/lib/schedule-activity-cover';
import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { withAuthorWorkWrite } from '@/lib/author-work-write';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

const kinds = { image: '图片素材', audio: '音频素材', video: '视频素材' } as const;
type Kind = keyof typeof kinds;
type Context = { params: { kind: string } };

function isKind(kind: string): kind is Kind {
  return Object.prototype.hasOwnProperty.call(kinds, kind);
}

function validMediaUrl(value: unknown) {
  if (typeof value !== 'string' || value.length > 8192) return false;
  if (/^\/api\/[a-zA-Z0-9/-]+(?:\?[^\s]*)?$/.test(value)) return true;
  try { return ['http:', 'https:'].includes(new URL(value).protocol); }
  catch { return false; }
}

export async function GET(request: NextRequest, { params: { kind } }: Context) {
  const user = authenticate(request).user;
  if (!user) return NextResponse.json({ error: '请先登录。' }, { status: 401 });
  if (!isKind(kind)) return NextResponse.json({ error: '素材类型无效。' }, { status: 404 });
  try {
    const { rows } = await db.query(
      `SELECT id, title AS name, result->>'url' AS url, parameters->>'description' AS description,
              parameters->>'duration' AS duration, parameters->'tags' AS tags,
              created_at, updated_at FROM creative_works
       WHERE user_id=$1 AND module_id=$2 ORDER BY created_at DESC, id DESC`,
      [user.id, 'teaching-' + kind]
    );
    return NextResponse.json({ data: rows.map((row) => ({
      ...row, workId: row.id, id: 'work-' + row.id, source: 'AI生成', [kind + '_url']: row.url,
    })) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[teaching-assets] read failed', error);
    return NextResponse.json({ error: '暂时无法读取我的素材。' }, { status: 503 });
  }
}

export async function POST(request: NextRequest, { params: { kind } }: Context) {
  const user = authenticate(request).user;
  if (!user) return NextResponse.json({ error: '请先登录。' }, { status: 401 });
  if (!isKind(kind)) return NextResponse.json({ error: '素材类型无效。' }, { status: 404 });
  if (!['super_admin', 'org_admin', 'research_leader', 'creator'].includes(user.role)) {
    return NextResponse.json({ error: '当前账号无法制作素材。' }, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  const title = typeof body?.name === 'string' ? body.name.trim().slice(0, 160) : '';
  if (!title || !validMediaUrl(body?.url)) {
    return NextResponse.json({ error: '请填写名称并提供已生成的素材地址。' }, { status: 400 });
  }
  const moduleId = 'teaching-' + kind;
  const parameters = {
    description: typeof body.description === 'string' ? body.description.trim().slice(0, 4000) : '',
    duration: typeof body.duration === 'string' ? body.duration.slice(0, 30) : '',
    tags: Array.isArray(body.tags) ? body.tags.filter((tag: unknown) => typeof tag === 'string' && tag.length <= 40).slice(0, 12) : [],
  };
  try {
    const result = await withAuthorWorkWrite(async (client) => {
      const key = JSON.stringify([user.id, kind, body.url]);
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [key]);
      const existing = await client.query(
        `SELECT id FROM creative_works WHERE user_id=$1 AND module_id=$2 AND result->>'url'=$3 LIMIT 1`,
        [user.id, moduleId, body.url]
      );
      if (existing.rows.length) return { id: existing.rows[0].id, created: false };
      const saved = await client.query(
        `INSERT INTO creative_works (user_id,module_id,module_name,title,parameters,result,status)
         VALUES ($1,$2,$3,$4,$5,$6,'done') RETURNING id`,
        [user.id, moduleId, kinds[kind], title, parameters, { url: body.url }]
      );
      return { id: saved.rows[0].id, created: true };
    });
    if (kind !== 'image') scheduleActivityCover(moduleId, result.id, 'work', user.id);
    return NextResponse.json({ data: { id: result.id } }, { status: result.created ? 201 : 200 });
  } catch (error) {
    console.error('[teaching-assets] save failed', error);
    return NextResponse.json({ error: '素材未保存，请重试。' }, { status: 503 });
  }
}
