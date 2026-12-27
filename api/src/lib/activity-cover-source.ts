import { db } from './db';
import { getCourseData, getCourseOverview } from './course/course-teaching.mjs';
import { planningModules } from './workshop-lessons';

const aliases = new Map([['song-writing','song'], ['music-star-quest','music'], ['interactive-yoga','yoga']]);
const games = new Set(['move-match', 'spin-speak', 'doodle']);
const workbench = new Set([...Array.from(games), 'song', 'music', 'yoga']);
export type CoverScope = 'case' | 'work';

export function coverModule(value: unknown) {
  if (typeof value !== 'string') return null;
  const moduleId = aliases.get(value) || value;
  return workbench.has(moduleId) || planningModules.has(moduleId) || ['picture-books','courses','teaching-audio','teaching-video'].includes(moduleId) ? moduleId : null;
}

// Library thumbnails are independent from the teacher's own art and page images.
// Use the same curated set for cases and works. Keep the order stable so edits,
// different devices and cache evictions cannot change a work's illustration.
const libraryArt = new Map<string, string[]>([
  ['song', ['song-animals', 'song-feelings', 'speak-tempo', 'music-sunny-journey', 'speak-default']],
  ['music', ['music-sunny-move', 'music-sunny-journey', 'music-space-journey', 'speak-words', 'speak-tempo']],
  ['yoga', ['yoga-wonder', 'yoga-ocean', 'yoga-forest']],
  ['move-match', ['articles-four', 'articles-two', 'be-three', 'move-default', 'speak-flip', 'speak-words']],
  ['doodle', ['doodle-animals', 'doodle-food', 'doodle-everyday']],
  ['picture-books', ['picture-book', 'speak-role', 'speak-silly', 'speak-energy', 'articles-four', 'yoga-wonder', 'be-three']],
]);

export function libraryIllustration(moduleId: string, id: string, originalId: unknown, game?: string) {
  if (moduleId === 'spin-speak') {
    const mode = game || id;
    if (['tempo','energy','volume'].includes(mode)) return '/workbench-v6/spin-speak-v1/assets/library-covers/' + mode + '-v2.jpg';
    if (['words','role','flip','silly'].includes(mode)) return '/workbench-v6/spin-speak-v1/assets/scenes-v7/' + mode + '.png';
    return null;
  }
  const choices = libraryArt.get(moduleId);
  if (!choices) return null;
  const source = typeof originalId === 'string' ? originalId : '';
  const native = moduleId === 'move-match' ? source : moduleId + '-' + source;
  if (choices.includes(native)) return '/activity-covers/' + native + '.webp';
  // Published custom cases and their copies share the same persistent case ID.
  const seed = source.startsWith('work-') ? source : id;
  let index = 0;
  for (const ch of seed) index = (Math.imul(index, 31) + ch.charCodeAt(0)) >>> 0;
  return '/activity-covers/' + choices[index % choices.length] + '.webp';
}

// Only teaching content enters a prompt. Never include stored account data, file URLs,
// earlier revisions, generated HTML, or an arbitrary string supplied to the cover endpoint.
export function coverSubject(value: any) {
  const parts = new Set<string>();
  function take(item: any, depth = 0) {
    if (depth > 6 || parts.size >= 22 || !item) return;
    if (typeof item === 'string') {
      const text = item.trim().replace(/\s+/g, ' ').slice(0, 180);
      if (text && !/^(https?:|data:|blob:|\/|<|新建(?:分类活动|动作答题)$|未命名|Untitled\b)/i.test(text)) parts.add(text);
      return;
    }
    if (Array.isArray(item)) { item.slice(0, 8).forEach(v => take(v, depth + 1)); return; }
    if (typeof item !== 'object') return;
    for (const field of [
      'nameZh','title','songTitle','name','theme','topic','description','goal','goals','vocabulary','languageGoals',
      'categoryNames','targets','keywords','word','label','text','englishText','sentence','keyword','pose','actionName',
      'input','requirements','storyTitleEn','storyTitleZh','storyContent','storyTitle','storyline','themes','themeOther','overallContext','storyContext','activityPlan','courseTitle','unit','basicInfo','settings','preparation','creationConditions','categories','words','lines',
      'items','pages','lyrics','preview','parameters','brief','subtitle','meta','lesson','draft','form','plan',
    ]) take(item[field], depth + 1);
  }
  take(value);
  return Array.from(parts).join(' · ').slice(0, 1300);
}

export async function coverSource(moduleId: string, scope: CoverScope, id: string, userId: string) {
  let sql: string;
  let values: string[] = [id, userId];
  if (scope === 'case' && workbench.has(moduleId)) {
    sql = 'SELECT case_id AS id, payload AS data FROM workbench_cases WHERE published AND case_id=$1 AND module_id=$2';
    values = [id, moduleId];
  } else if (moduleId === 'courses') {
    sql = `SELECT id,title,course_data,jsonb_build_object('theme',theme,'keywords',keywords,'description',description) AS data FROM courses
      WHERE id::text=$1 AND ${scope === 'case' ? "is_public IS TRUE AND status='published'" : 'user_id=$2'}`;
    if (scope === 'case') values = [id];
  } else if (moduleId === 'picture-books') {
    sql = `SELECT b.id,b.title,b.cover_url,b.book_data AS data FROM picture_books b
      ${scope === 'case' ? 'JOIN users u ON u.id::text=b.user_id::text' : ''}
      WHERE b.id::text=$1 AND ${scope === 'case' ? "u.role='super_admin' AND b.status='published' AND NOT EXISTS (SELECT 1 FROM picture_books s WHERE s.user_id=b.user_id AND s.book_data->>'_caseSourceId'=b.id::text)" : "b.user_id=$2 AND NOT (COALESCE(b.book_data,'{}'::jsonb) ? '_caseSourceId')"}`;
    if (scope === 'case') values = [id];
  } else if (scope === 'case' && ['teaching-audio','teaching-video'].includes(moduleId)) {
    return null;
  } else if (scope === 'case') {
    sql = `SELECT w.id,w.result->'workshopCase' AS data FROM creative_works w JOIN users u ON u.id=w.user_id
       WHERE w.id::text=$1 AND w.module_id=$2 AND u.role='super_admin' AND w.result ? 'workshopCase'`;
    values = [id,moduleId];
  } else if (moduleId === 'song') {
    sql = `SELECT id,title,cover_url,COALESCE(work_data#>'{workbench,draft}',work_data->'workbench',work_data) AS data FROM song_writing_works WHERE user_id=$2
       AND (id::text=$1 OR work_data#>>'{workbench,id}'=$1) ORDER BY (id::text=$1) DESC LIMIT 1`;
  } else if (games.has(moduleId)) {
    sql = `SELECT entry->>'id' AS id, entry->>'templateId' AS template_id, CASE WHEN $3='move-match' THEN entry#>'{draft,lesson}' ELSE entry END AS data
      FROM workbench_activities w JOIN users u ON u.id=w.user_id AND w.organization_key=COALESCE(u.organization_id::text,'')
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN $3='spin-speak' THEN jsonb_build_array(w.snapshot->'draft') ELSE '[]'::jsonb END ||
        COALESCE(w.snapshot->(CASE WHEN $3='move-match' THEN 'activities' ELSE 'items' END),'[]'::jsonb)
      ) WITH ORDINALITY AS entries(entry,ord) WHERE w.user_id=$2 AND w.module_id=$3 AND entry->>'id'=$1 ORDER BY ord LIMIT 1`;
    values.push(moduleId);
  } else {
    const studio = moduleId === 'music' ? 'music-star-quest' : moduleId === 'yoga' ? 'interactive-yoga' : moduleId;
    sql = `SELECT id,title,CASE WHEN module_id='interactive-yoga' THEN parameters#>>'{workbenchYoga,sourceCaseId}' END AS template_id,
      CASE WHEN module_id='music-star-quest' THEN COALESCE(parameters#>'{workbench,draft}',parameters->'workbench',parameters)
      WHEN module_id='interactive-yoga' THEN COALESCE(parameters#>'{workbenchYoga,state,draft}',parameters#>'{workbenchYoga,state,settings}',parameters)
      ELSE parameters END AS data FROM creative_works WHERE user_id=$2 AND module_id=$3
      AND (id::text=$1 OR parameters#>>'{workbench,activityId}'=$1 OR parameters#>>'{workbenchYoga,id}'=$1)
      AND (parameters->>'workbenchMusicCandidate') IS DISTINCT FROM 'true' ORDER BY (id::text=$1) DESC LIMIT 1`;
    values.push(studio);
  }
  const row = (await db.query(sql, values)).rows[0];
  if (!row) return null;
  const raw = row.data || {};
  const data = moduleId === 'yoga' && raw.state ? { meta: raw.meta, draft: raw.state.draft, settings: raw.state.settings } : raw;
  const title = row.title || data.nameZh || data.title || data.meta?.title || data.meta?.name || '';
  const originalId = scope === 'case' ? id : raw.sourceCaseId || raw.originId || row.template_id;
  let url = libraryIllustration(moduleId, String(row.id), originalId, raw.game) || row.cover_url;
  if (moduleId === 'spin-speak' && scope === 'case' && raw.game && raw.game !== id) url = null;
  const overview = moduleId === 'courses' ? getCourseOverview(row) : {};
  if (moduleId === 'courses') {
    const stored = getCourseData(row);
    for (const group of [row,stored,overview,stored.courseData,stored.data]) {
      if (!group || url) continue;
      url = group.themeImageUrl || group.theme_image_url || group.coverUrl || group.cover_url
        || group.coverImageUrl || group.cover_image_url || group.thumbnail || group.thumbnail_url || group.thumbnailUrl;
    }
  }
  const existingUrl = typeof url === 'string' && /^(https?:\/\/|\/(?!\/))/.test(url) ? url : null;
  return { id: String(row.id), title: String(title), subject: coverSubject({ ...data, title, lesson: data.lesson || overview }), existingUrl };
}
