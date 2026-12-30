import { withAuthorWorkWrite } from './author-work-write';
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
  const key = coverTaskId(identity, fixed ? 'library-cover-v1' : await buildActivityCoverPrompt(module,source.subject));
  let state = await coverJobState(key);
  if (state.status === 'missing' || (retry && state.status === 'failed')) {
    if (!source.subject) return {status:'empty'};
    const original = await buildActivityCoverPrompt(module,source.subject);
    if (fixed && state.status === 'missing') {
      const legacy = coverTaskId(identity, original);
      const old = await coverJobState(legacy);
      if (old.status === 'pending') { wakeCoverWorker(); return old; }
      if (old.status === 'ready') {
        // Retain the original task for the user's creation history.
        await withAuthorWorkWrite(client => client.query(`INSERT INTO generation_tasks (id,user_id,type,title,provider,status,input,result,progress,finished_at)
          SELECT $1,user_id,type,title,provider,status,input,result,progress,finished_at FROM generation_tasks
          WHERE id=$2 AND provider='activity-cover' AND status='succeeded' ON CONFLICT (id) DO NOTHING`, [key,legacy]));
        return coverJobState(key);
      }
    }
    if (create) {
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
