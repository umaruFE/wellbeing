import { scheduleChangedGameCovers } from '@/lib/schedule-activity-cover';
import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { withAuthorWorkWrite } from '@/lib/author-work-write';
import type { PoolClient } from 'pg';
import { gameWorkSummaries } from '@/lib/game-work-summaries';
import { authenticate } from '@/lib/auth';
import { createServerClient, db } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: { moduleId: string } };
type Snapshot = Record<string, unknown>;
const modules = new Set(['move-match', 'spin-speak', 'doodle']);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const maxBytes = 16 * 1024 * 1024;

function isObject(value: unknown): value is Snapshot {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validSnapshot(moduleId: string, snapshot: unknown) {
  if (!isObject(snapshot)) return false;
  if (moduleId === 'move-match') {
    return snapshot.schemaVersion === 1 && Number.isSafeInteger(snapshot.revision)
      && Array.isArray(snapshot.activities) && Array.isArray(snapshot.sessions);
  }
  if (moduleId === 'doodle') return snapshot.schemaVersion === 1 && Array.isArray(snapshot.items);
  return isObject(snapshot.draft) && Array.isArray(snapshot.items);
}

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function activityUserId(request: NextRequest, moduleId: string) {
  const auth = authenticate(request);
  if (!auth.success || !auth.user || !uuid.test(auth.user.id)) {
    return json({ error: '请重新登录后访问活动。' }, 401);
  }
  if (!modules.has(moduleId)) return json({ error: '活动类型不存在。' }, 404);
  return auth.user.id;
}

async function accountKey(userId: string, moduleId: string, connection?: PoolClient) {
  // Organization membership comes from the current account record, not from the browser token.
  const { rows } = await (connection ?? db).query(
    `SELECT COALESCE(organization_id::text, '') AS organization_key FROM users WHERE id = $1${connection ? ' FOR SHARE' : ''}`,
    [userId],
  );
  return rows.length ? [userId, rows[0].organization_key, moduleId] : null;
}

function missingAccount() {
  return json({ error: '当前账号无法访问活动。' }, 401);
}

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const userId = activityUserId(request, params.moduleId);
    if (userId instanceof NextResponse) return userId;
    const key = await accountKey(userId, params.moduleId);
    if (!key) return missingAccount();
    const { rows } = await db.query(
      `SELECT version, snapshot FROM workbench_activities
       WHERE user_id = $1 AND organization_key = $2 AND module_id = $3`, key,
    );
    if (new URL(request.url).searchParams.get('view') === 'works') {
      return json({ data: gameWorkSummaries(params.moduleId, rows[0]?.snapshot) });
    }
    return json({ data: rows[0] || { version: 0, snapshot: null } });
  } catch (error) {
    console.error('[workbench-activities] read failed:', error);
    if ((error as { code?: string }).code === '42P01') {
      return json({ error: '后台活动库尚未初始化。', code: 'WORKBENCH_STORAGE_NOT_READY' }, 503);
    }
    return json({ error: '暂时无法读取后台活动，请稍后重试。' }, 503);
  }
}

export async function PUT(request: NextRequest, { params }: Context) {
  try {
    const userId = activityUserId(request, params.moduleId);
    if (userId instanceof NextResponse) return userId;
    if (Number(request.headers.get('content-length')) > maxBytes) {
      return json({ error: '活动数据过大，请减少活动中嵌入的大图片后重试。' }, 413);
    }
    const raw = await request.text();
    if (Buffer.byteLength(raw) > maxBytes) {
      return json({ error: '活动数据过大，请减少活动中嵌入的大图片后重试。' }, 413);
    }
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: '活动数据格式无效。' }, 400); }
    const { version, writeId, snapshot } = body || {};
    if (!Number.isInteger(version) || version < 0 || version >= 2147483647
      || typeof writeId !== 'string' || !uuid.test(writeId) || !validSnapshot(params.moduleId, snapshot)) {
      return json({ error: '活动数据不完整。' }, 400);
    }

    const connection = await createServerClient().connect();
    let discardConnection = false;
    try {
      // The local preview authorizes writes on this route while keeping the pool's default read-only.
      const previewWrites = process.env.WELLBEING_PREVIEW_ACTIVITY_WRITES === 'true';
      await connection.query(previewWrites ? 'BEGIN READ WRITE' : 'BEGIN');
      const key = await accountKey(userId, params.moduleId, connection);
      if (!key) {
        await connection.query('ROLLBACK');
        return missingAccount();
      }

      const previous = version > 0 ? (await connection.query(
        'SELECT snapshot FROM workbench_activities WHERE user_id=$1 AND organization_key=$2 AND module_id=$3 AND version=$4',
        [...key, version],
      )).rows[0]?.snapshot : null;
      const values = [...key, writeId, JSON.stringify(snapshot)];
      const { rows } = version === 0
        ? await connection.query(
          `INSERT INTO workbench_activities (user_id, organization_key, module_id, write_id, snapshot)
           VALUES ($1, $2, $3, $4, $5::jsonb)
           ON CONFLICT DO NOTHING RETURNING version`, values,
        )
        : await connection.query(
          `UPDATE workbench_activities SET write_id = $4, snapshot = $5::jsonb, version = version + 1
           WHERE user_id = $1 AND organization_key = $2 AND module_id = $3 AND version = $6
           RETURNING version`, [...values, version],
        );

      // A retry after a dropped response acknowledges the same write without applying it twice.
      const saved = rows[0] ?? (await connection.query(
        `SELECT version FROM workbench_activities
         WHERE user_id = $1 AND organization_key = $2 AND module_id = $3
           AND write_id = $4 AND snapshot = $5::jsonb AND version = $6`, [...values, version + 1],
      )).rows[0];
      await connection.query('COMMIT');
      if (saved) {
        if (rows.length) scheduleChangedGameCovers(params.moduleId, previous, snapshot, userId);
        return json({ data: saved });
      }
      return json({ error: '后台已有更新。当前修改已保留，请导出备份后载入最新版本。' }, 409);
    } catch (error) {
      discardConnection = true;
      await connection.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      connection.release(discardConnection);
    }
  } catch (error) {
    console.error('[workbench-activities] save failed:', error);
    return json({ error: '暂时无法同步后台，当前修改已保留。' }, 503);
  }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  const { moduleId } = params;
  const userId = activityUserId(request, moduleId);
  if (userId instanceof NextResponse) return userId;
  const { id } = (await request.json().catch(() => null)) || {};
  if (typeof id !== 'string' || !id) return json({ error: '作品编号无效。' }, 400);
  return withAuthorWorkWrite(async client => {
    const key = await accountKey(userId, moduleId, client);
    if (!key) return missingAccount();
    const { rows } = await client.query(
      'SELECT snapshot FROM workbench_activities WHERE user_id=$1 AND organization_key=$2 AND module_id=$3 FOR UPDATE', key,
    );
    const snapshot = rows[0]?.snapshot;
    if (!gameWorkSummaries(moduleId, snapshot).some(work => work.id === id)) return json({ error: '作品已不存在。' }, 404);
    if (moduleId === 'move-match') {
      snapshot.activities = snapshot.activities.filter((work: {id: string}) => work.id !== id);
      snapshot.sessions = snapshot.sessions.filter((session: {activityId: string}) => session.activityId !== id);
      snapshot.revision++;
    } else {
      snapshot.items = snapshot.items.filter((work: {id: string}) => work.id !== id);
      if (moduleId === 'spin-speak' && snapshot.draft?.id === id) snapshot.draft = {};
    }
    await client.query(
      `UPDATE workbench_activities SET version=version+1, write_id=$4, snapshot=$5::jsonb
       WHERE user_id=$1 AND organization_key=$2 AND module_id=$3`,
      [...key, randomUUID(), JSON.stringify(snapshot)],
    );
    return json({ success: true });
  }, process.env.WELLBEING_PREVIEW_ACTIVITY_WRITES === 'true');
}
