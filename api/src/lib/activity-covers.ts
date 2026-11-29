import { buildActivityCoverPrompt } from '@/prompts/activity-covers';
import { coverModule, coverSource, type CoverScope } from './activity-cover-source';
import { coverJobState, coverTaskId, ensureCoverJob, wakeCoverWorker } from './activity-cover-jobs';

export async function activityCoverState(moduleId: string, id: string | number, scope: CoverScope, userId: string, create: boolean, retry = false) {
  const module = coverModule(moduleId);
  if (!module) return null;
  const source = await coverSource(module,scope,String(id),userId);
  if (!source) return null;
  if (source.existingUrl) return {status:'ready',url:source.existingUrl};
  if (!source.subject) return {status:'empty'};
  const prompt = await buildActivityCoverPrompt(module,source.subject);
  const owner = module === 'courses' ? 'course' : scope === 'work' ? userId : 'case';
  const key = coverTaskId([module,owner,source.id],prompt);
  if (create) await ensureCoverJob(key,userId,source.title,prompt,retry);
  const state = await coverJobState(key);
  if (state.status === 'pending') wakeCoverWorker();
  return state;
}

export function ensureActivityCover(moduleId: string, id: string | number, scope: CoverScope, userId: string) {
  return activityCoverState(moduleId,id,scope,userId,true);
}
