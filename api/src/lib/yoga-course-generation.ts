import { createHash, randomUUID } from 'node:crypto';
import { db } from './db';
import { withYogaWorkWrite } from './yoga-work-write';
import { generateYogaDesign, generateYogaPlan, type YogaPlan } from './experience/generator';

type Params = Record<string, string>;
const designTimeoutMs = 10 * 60_000;
// A design may make one corrective model call for an unsupported pose.
const staleAfterMs = 2 * designTimeoutMs + 2 * 60_000;
const fields = 'attempt, phase, plan, design, error, updated_at';

function progress(row: Record<string, any>) {
  if (row.phase === 'complete') return { phase: 'complete', jobId: row.attempt, ...row.design, plan: row.plan };
  // A stopped Node process leaves its attempt behind. A subsequent click can reclaim it.
  if (['planning', 'designing'].includes(row.phase) && Date.now() - new Date(row.updated_at).getTime() > staleAfterMs) {
    return { phase: 'failed', jobId: row.attempt, error: '编排已中断，请点击生成课程继续。' };
  }
  return { phase: row.phase, jobId: row.attempt, ...(row.error && { error: row.error }) };
}

async function run(workId: number, userId: string, attempt: string, params: Params, previousPlan: YogaPlan | null) {
  const key = [workId, userId, attempt];
  let plan = previousPlan;
  let planSaved = !!previousPlan;
  try {
    if (!plan) {
      plan = (await generateYogaPlan(params)).plan;
      const saved = await withYogaWorkWrite(client => client.query(
        "UPDATE yoga_course_generation SET plan=$4, phase='designing', updated_at=now() WHERE work_id=$1 AND user_id=$2 AND attempt=$3",
        [...key, plan],
      ));
      if (!saved.rowCount) return;
      planSaved = true;
    }
    const design = await generateYogaDesign(params, plan, designTimeoutMs);
    await withYogaWorkWrite(client => client.query(
      "UPDATE yoga_course_generation SET design=$4, phase='complete', updated_at=now() WHERE work_id=$1 AND user_id=$2 AND attempt=$3",
      [...key, design],
    ));
  } catch (error) {
    console.error('[yoga-course] generation failed for work', workId, error instanceof Error ? error.name : 'Error');
    const message = planSaved
      ? '逐页编排暂未完成。课程方案已保存，点击生成课程可继续编排。'
      : '课程方案暂未生成。基本信息已保留，点击生成课程可重试。';
    await withYogaWorkWrite(client => client.query(
      "UPDATE yoga_course_generation SET phase='failed', error=$4, updated_at=now() WHERE work_id=$1 AND user_id=$2 AND attempt=$3",
      [...key, message],
    ));
  }
}

export async function beginYogaCourse(workId: number, userId: string, params: Params) {
  const inputHash = createHash('sha256').update('age-graded-subtitles-v1\n').update(JSON.stringify(params, Object.keys(params).sort())).digest('hex');
  const attempt = randomUUID();
  const row = await withYogaWorkWrite(async client => {
    // Serialize the first insert as well as retries from simultaneous tabs.
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', ['yoga-course:'+workId]);
    const current = (await client.query(`SELECT input_hash, ${fields} FROM yoga_course_generation WHERE work_id=$1 AND user_id=$2 FOR UPDATE`, [workId,userId])).rows[0];
    const same = current?.input_hash === inputHash;
    if (same && progress(current).phase !== 'failed') return current;
    const plan = same ? current.plan : null;
    const result = await client.query(
      `INSERT INTO yoga_course_generation(work_id,user_id,input_hash,attempt,phase,plan) VALUES($1,$2,$3,$4,$5,$6)
       ON CONFLICT(work_id) DO UPDATE SET input_hash=excluded.input_hash,attempt=excluded.attempt,phase=excluded.phase,
         plan=excluded.plan,design=NULL,error=NULL,updated_at=now() WHERE yoga_course_generation.user_id=excluded.user_id
       RETURNING ${fields}`, [workId,userId,inputHash,attempt,plan?'designing':'planning',plan],
    );
    if (!result.rowCount) throw new Error('课程归属已变化');
    return result.rows[0];
  });
  if (row.attempt === attempt) {
    void run(workId, userId, attempt, params, row.plan).catch(() => console.error('[yoga-course] could not persist job status', workId));
  }
  return progress(row);
}

export async function readYogaCourse(workId: number, userId: string, jobId: string) {
  const result = await db.query(`SELECT ${fields} FROM yoga_course_generation WHERE work_id=$1 AND user_id=$2 AND attempt=$3`, [workId,userId,jobId]);
  return result.rows.length ? progress(result.rows[0]) : null;
}
