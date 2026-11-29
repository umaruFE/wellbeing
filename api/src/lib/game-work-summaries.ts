import { speakingWorkSummaries } from './speaking-work-summaries';

type GameWork = {
  id?: string;
  title?: string;
  description?: string;
  createdAt?: string;
  draft?: { lesson?: { title?: string; subtitle?: string } };
  activeReleaseId?: string;
  releases?: { id: string; number: number }[];
  _publication?: { version: number; draft?: { words?: string[]; rawWords?: string } };
};

export function gameWorkSummaries(moduleId: string, snapshot?: Record<string, unknown>) {
  if (moduleId === 'spin-speak') return speakingWorkSummaries(snapshot);
  const classification = moduleId === 'move-match';
  const works = classification ? snapshot?.activities : snapshot?.items;
  if (!Array.isArray(works)) return [];
  return works.filter((work): work is GameWork => typeof work?.id === 'string' && !!work.id).map(work => {
    const lesson = work.draft?.lesson;
    const release = Array.isArray(work.releases) && work.releases.find(r => r.id === work.activeReleaseId);
    const published = work._publication;
    const words = published?.draft?.words;
    return {
      id: work.id, title: (classification ? lesson?.title : work.title) || '',
      excerpt: classification ? lesson?.subtitle : work.description,
      version: classification ? (release ? release.number : 0)
        : (Array.isArray(words) && words.length ? published?.version : 0),
      createdAt: work.createdAt || null,
    };
  });
}
