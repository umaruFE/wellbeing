import { randomUUID } from 'crypto';
import { db } from '@/lib/db';

export type GenerationTaskStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';

export function imageTaskStatusUrl(id: string, apiUrl: string | undefined, workflow: string, openCenter?: boolean) {
  const params = new URLSearchParams({ useComfyUI: 'true' });
  if (workflow === 'doodle-word') params.set('output', openCenter ? 'doodle-open' : 'doodle-word');
  if (apiUrl) params.set('apiUrl', apiUrl);
  return `/api/ai/task-status/${encodeURIComponent(id)}?${params}`;
}

export interface CreateGenerationTaskInput {
  userId?: string | null;
  organizationId?: string | null;
  courseId?: string | null;
  type: 'image' | 'video' | 'audio';
  title: string;
  count?: number;
  related?: string;
  provider?: string;
  externalTaskId?: string | null;
  statusUrl?: string | null;
  input?: Record<string, any>;
  result?: Record<string, any> | null;
  status?: GenerationTaskStatus;
}

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validUuid(value?: string | null) {
  return value && uuidRegex.test(value) ? value : null;
}

export async function ensureGenerationTasksTable(client: {query(sql: string): Promise<unknown>} = db) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS generation_tasks (
      id uuid PRIMARY KEY,
      user_id uuid NULL,
      organization_id uuid NULL,
      course_id uuid NULL,
      type text NOT NULL,
      title text NOT NULL,
      count int NOT NULL DEFAULT 1,
      related text NULL,
      status text NOT NULL DEFAULT 'queued',
      progress int NOT NULL DEFAULT 0,
      queue_position int NULL,
      provider text NULL,
      external_task_id text NULL,
      status_url text NULL,
      input jsonb NOT NULL DEFAULT '{}'::jsonb,
      result jsonb NULL,
      error_message text NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      started_at timestamptz NULL,
      finished_at timestamptz NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS generation_tasks_user_idx ON generation_tasks(user_id);
    CREATE INDEX IF NOT EXISTS generation_tasks_status_idx ON generation_tasks(status);
    CREATE INDEX IF NOT EXISTS generation_tasks_created_idx ON generation_tasks(created_at DESC);
  `);
}

export async function createGenerationTask(input: CreateGenerationTaskInput) {
  if (input.provider === 'activity-cover') throw Error('请通过活动封面服务创建任务。');
  await ensureGenerationTasksTable();

  const status = input.status || (input.externalTaskId ? 'running' : 'queued');
  const progress = status === 'succeeded' ? 100 : status === 'running' ? 10 : 0;

  const { rows } = await db.query(`
    INSERT INTO generation_tasks (
      id, user_id, organization_id, course_id, type, title, count, related,
      status, progress, provider, external_task_id, status_url, input, result, started_at
    )
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15::jsonb,$16)
    RETURNING *
  `, [
    randomUUID(),
    validUuid(input.userId),
    validUuid(input.organizationId),
    validUuid(input.courseId),
    input.type,
    input.title,
    input.count || 1,
    input.related || null,
    status,
    progress,
    input.provider || null,
    input.externalTaskId || null,
    input.statusUrl || null,
    JSON.stringify(input.input || {}),
    input.result ? JSON.stringify(input.result) : null,
    status === 'running' ? new Date().toISOString() : null,
  ]);

  return rows[0];
}

export async function attachGenerationTaskTracking(
  id: string,
  externalTaskId?: string | null,
  statusUrl?: string | null,
) {
  const { rows } = await db.query(`
    UPDATE generation_tasks
    SET external_task_id = COALESCE($1, external_task_id),
        status_url = COALESCE($2, status_url),
        status = 'running',
        progress = GREATEST(progress, 10),
        started_at = COALESCE(started_at, now()),
        updated_at = now()
    WHERE id = $3
    RETURNING *
  `, [externalTaskId || null, statusUrl || null, id]);
  return rows[0] || null;
}

export async function finishGenerationTask(
  id: string,
  status: 'succeeded' | 'failed',
  result?: Record<string, any> | null,
  errorMessage?: string | null,
) {
  const { rows } = await db.query(`
    UPDATE generation_tasks
    SET status = $1,
        progress = 100,
        result = COALESCE($2::jsonb, result),
        error_message = $3,
        finished_at = now(),
        updated_at = now()
    WHERE id = $4
    RETURNING *
  `, [
    status,
    result ? JSON.stringify(result) : null,
    errorMessage || null,
    id,
  ]);
  return rows[0] || null;
}

function findGeneratedUrl(value: any, depth = 0): string | null {
  if (!value || depth > 6) return null;
  if (typeof value === 'string') {
    return /^(https?:\/\/|\/api\/|\/upload\/)/.test(value) ? value : null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const url = findGeneratedUrl(item, depth + 1);
      if (url) return url;
    }
    return null;
  }
  if (typeof value === 'object') {
    for (const key of ['url', 'imageUrl', 'image_url', 'videoUrl', 'video_url', 'audioUrl', 'audio_url', 'outputUrl', 'assetUrl']) {
      const url = findGeneratedUrl(value[key], depth + 1);
      if (url) return url;
    }
    for (const item of Object.values(value)) {
      const url = findGeneratedUrl(item, depth + 1);
      if (url) return url;
    }
  }
  return null;
}

function normalizeExternalStatus(data: any) {
  const status = String(data?.status || data?.data?.status || '').toLowerCase();
  const url = findGeneratedUrl(data);

  if (['completed', 'success', 'succeeded', 'done', 'finished'].includes(status) || data?.success === true && url) {
    return {
      status: 'succeeded' as GenerationTaskStatus,
      progress: 100,
      result: {
        ...data,
        url,
      },
    };
  }

  if (['error', 'failed', 'cancelled', 'canceled'].includes(status) || data?.success === false) {
    return {
      status: 'failed' as GenerationTaskStatus,
      progress: 100,
      errorMessage: data?.error || data?.details || '任务执行失败',
    };
  }

  return {
    status: 'running' as GenerationTaskStatus,
    progress: data?.progress || data?.data?.progress || 35,
  };
}

async function pollTaskStatus(task: any, authorization: string | null) {
  if (!task.status_url || task.status !== 'running') return task;

  try {
    const baseUrl = process.env.INTERNAL_API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000';
    const statusUrl = new URL(task.status_url, baseUrl);
    const allowed = /^\/api\/ai\/(?:task-status\/[a-zA-Z0-9_-]+|video-task-status\/[a-zA-Z0-9_-]+|video-status|generate-audio|generate-voice|generate-storyboard)$/;
    if (statusUrl.origin !== new URL(baseUrl).origin || !allowed.test(statusUrl.pathname) || !authorization) return task;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);
    const response = await fetch(statusUrl, { signal: controller.signal, redirect: 'error', headers: { Authorization: authorization } });
    clearTimeout(timeoutId);

    if (!response.ok) return task;
    const statusData = await response.json();
    const normalized = normalizeExternalStatus(statusData);

    const finishedAt = ['succeeded', 'failed'].includes(normalized.status) ? new Date().toISOString() : null;
    const { rows } = await db.query(`
      UPDATE generation_tasks
      SET status = $1,
          progress = $2,
          result = COALESCE($3::jsonb, result),
          error_message = COALESCE($4, error_message),
          finished_at = COALESCE($5, finished_at),
          updated_at = now()
      WHERE id = $6
      RETURNING *
    `, [
      normalized.status,
      normalized.progress,
      normalized.result ? JSON.stringify(normalized.result) : null,
      normalized.errorMessage || null,
      finishedAt,
      task.id,
    ]);
    return rows[0] || task;
  } catch (error) {
    console.warn('[background-tasks] poll failed:', error instanceof Error ? error.message : error);
    return task;
  }
}

export async function listGenerationTasks(userId: string | null, scope: 'active' | 'history', authorization: string | null) {
  const statuses = scope === 'active'
    ? ['queued', 'running']
    : ['succeeded', 'failed', 'cancelled'];

  const { rows } = await db.query(`
    SELECT generation_tasks.*, current_setting('transaction_read_only') = 'on' AS read_only_session
    FROM generation_tasks
    WHERE status = ANY($1) AND user_id=$2 AND provider IS DISTINCT FROM 'activity-cover'
    ORDER BY created_at DESC
    LIMIT 100
  `, [statuses, validUuid(userId)]);

  const tasks = rows.map(({ read_only_session, ...task }) => task);
  if (scope === 'active' && rows[0]?.read_only_session === false) {
    const updated = [];
    for (const task of tasks) {
      updated.push(await pollTaskStatus(task, authorization));
    }
    return updated.filter((task) => statuses.includes(task.status));
  }

  return tasks;
}

export async function getGenerationTask(id: string, userId: string, authorization: string | null) {
  const { rows } = await db.query(
    "SELECT generation_tasks.*, current_setting('transaction_read_only') = 'on' AS read_only_session FROM generation_tasks WHERE id = $1 AND user_id = $2 AND provider IS DISTINCT FROM 'activity-cover'",
    [id, validUuid(userId)],
  );
  if (!rows.length) return null;
  const { read_only_session, ...task } = rows[0];
  return read_only_session ? task : pollTaskStatus(task, authorization);
}

export async function cancelGenerationTask(id: string, userId?: string | null) {
  await ensureGenerationTasksTable();
  const { rows } = await db.query(`
    UPDATE generation_tasks
    SET status = 'cancelled', progress = 100, finished_at = now(), updated_at = now()
    WHERE id = $1 AND user_id = $2 AND provider IS DISTINCT FROM 'activity-cover' AND status IN ('queued','running')
    RETURNING *
  `, [id, validUuid(userId)]);
  return rows[0] || null;
}
