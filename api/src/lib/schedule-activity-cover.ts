import { ensureActivityCover } from './activity-covers';
import { coverSubject, type CoverScope } from './activity-cover-source';

// Called after the work transaction commits. A failed media job must never undo the teacher's save.
export function scheduleActivityCover(moduleId: string, id: string | number, scope: CoverScope, userId: string) {
  void ensureActivityCover(moduleId, id, scope, userId).catch(error => {
    console.error('[activity-covers] enqueue failed', moduleId, (error as Error).name);
  });
}

type GameRecord = {id?: string; draft?: {lesson?: unknown}};
type GameSnapshot = {activities?: GameRecord[]; items?: GameRecord[]; draft?: GameRecord};
function gameSubjects(moduleId: string, snapshot?: GameSnapshot) {
  const rows = moduleId === 'move-match' ? snapshot?.activities : snapshot?.items;
  const subjects = new Map<string, string>();
  function add(row?: GameRecord) {
    if (row?.id && typeof row.id === 'string') {
      subjects.set(row.id, coverSubject(moduleId === 'move-match' ? row.draft?.lesson : row));
    }
  }
  if (Array.isArray(rows)) rows.forEach(add);
  if (moduleId === 'spin-speak') add(snapshot?.draft);
  return subjects;
}

// These three modules synchronize whole libraries, including classroom sessions. Enqueue only
// activities whose actual cover subject changed, including changes under an existing title.
export function scheduleChangedGameCovers(moduleId: string, before: GameSnapshot, after: GameSnapshot, userId: string) {
  const previous = gameSubjects(moduleId, before);
  gameSubjects(moduleId, after).forEach((subject, id) => {
    if (subject && previous.get(id) !== subject) scheduleActivityCover(moduleId, id, 'work', userId);
  });
}
