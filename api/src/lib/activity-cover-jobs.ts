import { createHash, randomUUID } from 'node:crypto';
import { db } from './db';
import { ensureGenerationTasksTable } from './background-tasks';
import { withAuthorWorkWrite } from './author-work-write';
import { n8nClient } from './n8n/client';
import { mediaFailureMessage } from './n8n/media';
import { coverSubmissionReceipt } from './n8n/cover-submission';
import { persistComfyImageUrl } from './persistRemoteImage';

const provider = 'activity-cover';
const pollMs = 4000;

export function coverTaskId(identity: string[], prompt: string) {
  // The seed is constant for new library covers. The old prompt seed is still
  // accepted when adopting an existing illustration on the first lookup.
  const hex = createHash('sha256').update(JSON.stringify([...identity, prompt])).digest('hex').slice(0, 32);
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}

export async function ensureCoverJob(id: string, userId: string, title: string, prompt: string, retry: boolean) {
  const enqueue = () => withAuthorWorkWrite(client => client.query(
    `INSERT INTO generation_tasks (id,user_id,type,title,provider,status,input)
     VALUES ($1,$2,'image',$3,$4,'queued',$5::jsonb)
     ON CONFLICT (id) DO UPDATE SET status=CASE WHEN generation_tasks.input->>'resume'='true' THEN 'running' ELSE 'queued' END,
       progress=0, started_at=now(), finished_at=NULL, updated_at=now(), error_message=NULL,
       external_task_id=CASE WHEN generation_tasks.input->>'resume'='true' THEN generation_tasks.external_task_id ELSE NULL END,
       input=EXCLUDED.input
     WHERE generation_tasks.provider=EXCLUDED.provider AND generation_tasks.status='failed' AND $6`,
    [id,userId,('活动封面 · ' + title).slice(0,180),provider,JSON.stringify({prompt}),retry],
  ));
  try {
    await enqueue();
  } catch (error) {
    if ((error as {code?:string}).code !== '42P01') throw error;
    // A new installation may not have used the task centre yet.
    await withAuthorWorkWrite(async client => {
      await client.query("SELECT pg_advisory_xact_lock(hashtext('wellbeing-generation-tasks-schema'))");
      await ensureGenerationTasksTable(client);
    });
    await enqueue();
  }
}

export async function coverJobState(id: string, seriesOnly = false) {
  const { rows } = await db.query("SELECT status,result,error_message,input->>'retryAt' AS retry_at, (input->>'prompt') LIKE 'Series art direction:%' AS series FROM generation_tasks WHERE id=$1 AND provider=$2", [id,provider]).catch(error => {
    if ((error as {code?:string}).code === '42P01') return {rows:[]};
    throw error;
  });
  const job = rows[0];
  if (!job) return {status:'missing'};
  if (job.status === 'succeeded' && job.result?.url) {
    if (seriesOnly && !job.series) return {status:'legacy'};
    return {status:'ready', url:job.result.url};
  }
  if (['failed','cancelled'].includes(job.status)) return {status:'failed', error:job.error_message || '封面生成失败，请重试。'};
  const remaining = job.retry_at ? new Date(job.retry_at).getTime() - Date.now() : 0;
  return {status:'pending',retryAfterMs:Math.max(pollMs, remaining)};
}

// Reserve capacity in PostgreSQL, then release the transaction before calling n8n.
// A lease also prevents two server processes from persisting the same image.
async function claim() {
  return withAuthorWorkWrite(async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('wellbeing-activity-cover-workers'))");
    const {rows} = await client.query(
      `WITH candidate AS (
        SELECT id, input->>'lease' AS previous_lease FROM generation_tasks WHERE provider=$1
          AND COALESCE((input->>'retryAt')::timestamptz,'-infinity') < now() AND (
          (status='running' AND updated_at < now() - interval '3 seconds'
            AND COALESCE((input->>'leaseUntil')::timestamptz,'-infinity') < now())
          OR (status='queued' AND (SELECT count(*) FROM generation_tasks WHERE provider=$1 AND status='running') < 2)
        ) ORDER BY (status='running') DESC, updated_at LIMIT 1 FOR UPDATE SKIP LOCKED
      )
      UPDATE generation_tasks t SET status='running', started_at=COALESCE(started_at,now()), updated_at=now(),
        input=t.input || jsonb_build_object('lease',$2::text,'leaseUntil',now()+interval '5 minutes')
      FROM candidate c WHERE c.id=t.id RETURNING t.id,t.user_id,t.external_task_id,t.input,t.started_at,c.previous_lease`,
      [provider,randomUUID()],
    );
    return rows[0];
  });
}

async function release(job: any, status: string, externalId: string | null, result: string | null = null, error: string | null = null, resume = false) {
  await withAuthorWorkWrite(client => client.query(
    `UPDATE generation_tasks SET status=$3, external_task_id=$4, result=$5::jsonb, error_message=$6,
       input=(input-'lease'-'leaseUntil') || jsonb_build_object('resume',$7::boolean),
       progress=CASE WHEN $3='running' THEN 15 ELSE 100 END,
       finished_at=CASE WHEN $3='running' THEN NULL ELSE now() END, updated_at=now()
     WHERE id=$1 AND input->>'lease'=$2 AND provider=$8`,
    [job.id,job.input.lease,status,externalId,result && JSON.stringify({url:result}),error,resume,provider],
  ));
}

// Two automatic retries survive a restart; terminal errors wait for an explicit retry.
async function backoff(job: any, externalId: string | null, message: string) {
  const delays = [30,120];
  const attempt = Number(job.input.retryCount || 0);
  if (attempt >= delays.length) return false;
  await withAuthorWorkWrite(client => client.query(
    `UPDATE generation_tasks SET status=$3,external_task_id=$4,error_message=$5,updated_at=now(),
       input=(input-'lease'-'leaseUntil') || jsonb_build_object('retryCount',$6::integer,'retryAt',now()+$7::int*interval '1 second')
     WHERE id=$1 AND input->>'lease'=$2 AND provider=$8`,
    [job.id,job.input.lease,externalId ? 'running' : 'queued',externalId,message,attempt+1,delays[attempt],provider],
  ));
  return true;
}

async function advance(job: any) {
  let externalId: string | null = job.external_task_id;
  let persistFailure = false;
  let polling = false;
  try {
    if (Date.now() - new Date(job.started_at).getTime() > 20 * 60000) throw Error('封面生成超时，请重试。');
    if (!externalId) {
      // If the previous worker disappeared during submission, recover its receipt before any new submission.
      const requestId = job.previous_lease || job.input.lease;
      try {
        if (job.previous_lease) throw Error('上次提交的回执需要核对。');
        const task = await n8nClient.submitMedia('ai-free-image-generation', {
          prompt:job.input.prompt, width:1024, height:576, user_id:job.user_id, cover_request_id:requestId,
        });
        externalId = task.executionId;
      } catch {
        const receipt = await coverSubmissionReceipt(requestId);
        if (receipt.offline) {
          const message = '图片生成服务未连上 GPU，请稍后重试。';
          if (!await backoff(job,null,message)) await release(job,'failed',null,null,message);
          return;
        }
        if (!receipt.id) throw Error('生成服务未确认任务，请重试。');
        externalId = receipt.id;
      }
      await release(job,'running',externalId);
      return;
    }
    polling = true;
    const result = await n8nClient.call('ai-task-status', {executionId:externalId,workflowType:'image'}, {timeout:20000});
    if (!result?.status) throw Error('未取得任务状态。');
    polling = false;
    if (['failed','error'].includes(result.status)) throw Error(result?.error || '生图服务暂不可用。');
    if (result.status !== 'completed') {
      await release(job,'running',externalId);
      return;
    }
    // The status workflow returns a trusted n8n view URL. Require an actual transfer
    // to configured durable media storage before exposing a completed cover.
    const source = new URL(result.url);
    if (source.origin !== new URL(n8nClient.baseUrl).origin || !['/webhook/ai-comfyui-view','/webhook/files'].includes(source.pathname)) {
      throw Error('生成服务没有返回可保存的图片。');
    }
    persistFailure = true;
    const url = await persistComfyImageUrl(source.href, 'activity-covers');
    if (!url || url === source.href) throw Error('图片未保存。');
    await release(job,'succeeded',externalId,url);
  } catch (error) {
    const reason = error instanceof Error ? error.message : '';
    const message = persistFailure ? '图片已生成，封面保存失败，请重试。' : mediaFailureMessage(reason,'封面生成失败，请重试。');
    if ((polling || persistFailure) && await backoff(job,externalId,message)) return;
    await release(job,'failed',externalId,null,message,polling || persistFailure);
  }
}

let running = false;
let wakeRequested = false;
export function wakeCoverWorker() {
  if (running) { wakeRequested = true; return; }
  running = true;
  const drain = async () => {
    try {
      wakeRequested = false;
      const job = await claim();
      if (job) {
        await advance(job);
        setTimeout(drain,100).unref();
        return;
      }
      const pending = await db.query("SELECT 1 FROM generation_tasks WHERE provider=$1 AND status IN ('queued','running') LIMIT 1",[provider]);
      if (pending.rowCount || wakeRequested) { setTimeout(drain,pollMs).unref(); return; }
    } catch (error) {
      console.error('[activity-covers] worker interrupted', (error as Error).name);
      setTimeout(drain,pollMs * 3).unref();
      return;
    }
    running = false;
  };
  void drain();
}
