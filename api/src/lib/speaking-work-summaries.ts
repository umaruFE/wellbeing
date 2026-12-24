interface SpeakingDraft {
  id?: string;
  title?: string;
  input?: string;
  game?: string;
  sourceCaseId?: string;
  pack?: { unit?: unknown };
  createdAt?: string;
  published?: { title?: string; createdAt?: string };
  history?: unknown[];
}

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

export function speakingWorkSummaries(snapshot?: { draft?: SpeakingDraft; items?: SpeakingDraft[] }) {
  const works = new Map<string, SpeakingDraft>();
  for (const item of Array.isArray(snapshot?.items) ? snapshot.items : []) {
    if (item && typeof item.id === 'string' && item.id) works.set(item.id, item);
  }
  const draft = snapshot?.draft;
  if (draft && typeof draft.id === 'string' && draft.id && (
    works.has(draft.id) || text(draft.input) || draft.pack || draft.published
    || (text(draft.title) && text(draft.title) !== '未命名口语活动')
  )) works.set(draft.id, draft);

  return Array.from(works, ([id, item]) => {
    const match = /^draft-(\d{13})$/.exec(id);
    const createdAt = item.createdAt || (match ? new Date(Number(match[1])).toISOString() : item.published?.createdAt);
    return {
      id,
      title: text(item.title) || text(item.published?.title) || '未命名口语活动',
      ...(item.game ? {game:item.game,sourceCaseId:item.sourceCaseId} : {}),
      ...(text(item.pack?.unit) ? { topic: text(item.pack?.unit) } : {}),
      excerpt: text(item.input).slice(0, 160),
      version: item.published ? (Array.isArray(item.history) && item.history.length || 1) : 0,
      createdAt: createdAt || null,
    };
  });
}
