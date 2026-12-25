import { buildActivityCoverPrompt } from '@/prompts/activity-covers';
import { coverModule, coverSource, type CoverScope } from './activity-cover-source';
import { coverJobState, coverTaskId, ensureCoverJob, wakeCoverWorker } from './activity-cover-jobs';

export async function activityCoverState(moduleId: string, id: string | number, scope: CoverScope, userId: string, create: boolean, retry = false) {
  const module = coverModule(moduleId);
  if (!module) return null;
  const source = await coverSource(module,scope,String(id),userId);
  if (!source) return null;
  if (source.existingUrl) return {status:'ready',url:source.existingUrl};
  const owner = module === 'courses' ? 'course' : scope === 'work' ? userId : 'case';
  const identity = [module,owner,source.id];
  // Speaking cards draw their original game artwork in the workbench. A
  // previously published custom illustration can still be displayed as-is.
  if (module === 'spin-speak') {
    let original = await coverJobState(coverTaskId(identity, 'library-cover-v1'));
    if (original.status === 'missing' && source.subject) {
      original = await coverJobState(coverTaskId(identity, await buildActivityCoverPrompt(module,source.subject)));
    }
    if (original.status === 'pending') wakeCoverWorker();
    return original.status === 'ready' || original.status === 'pending' ? original : {status:'empty'};
  }
  const fixed = ['song','music','yoga','move-match','doodle','picture-books'].includes(module);
  let key = coverTaskId(identity, fixed ? 'library-cover-v1' : await buildActivityCoverPrompt(module,source.subject));
  let state = await coverJobState(key, fixed);
  // Older prompt-based images were sometimes copied into v1. Leave that history
  // intact and upgrade only those copies, once per work. Keep styled v1 jobs.
  if (state.status === 'legacy') {
    key = coverTaskId(identity, 'library-cover-v2');
    state = await coverJobState(key);
  }
  if (state.status === 'missing' || (retry && state.status === 'failed')) {
    if (!source.subject) return {status:'empty'};
    if (create) {
      const original = await buildActivityCoverPrompt(module,source.subject);
      const style = 'Series art direction: full bleed 16:9 gouache on subtly textured paper, rounded expressive characters, warm cream highlights, teal shadows and coral accents, soft edges, medium-wide scene, uncluttered silhouettes. Absolutely no lettering, numbers, logos or borders.';
      await ensureCoverJob(key,userId,source.title,fixed ? style + '\n' + original : original,retry);
      state = await coverJobState(key);
    }
  }
  if (state.status === 'pending') wakeCoverWorker();
  return state;
}

export function ensureActivityCover(moduleId: string, id: string | number, scope: CoverScope, userId: string) {
  return activityCoverState(moduleId,id,scope,userId,true);
}
