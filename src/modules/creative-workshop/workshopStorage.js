/**
 * 创作工坊草稿存储 — 后端数据库版（表 creative_works）
 * API：GET/POST /api/creative-works，DELETE /api/creative-works/:id
 */

const authHeaders = () => {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('token') : '';
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

const parseResponse = async (response) => {
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(json.error || `请求失败（${response.status}）`);
  }
  return json;
};

// 数据库行 → 页面字段（camelCase），保持原 localStorage 结构兼容
function normalize(row) {
  const music = row.parameters?.workbench?._publication;
  const yoga = row.parameters?.workbenchYoga?.state?.published;
  const edition = row.result?.teachingEdition
    || (music?.draft?.lines?.length ? music : null)
    || (yoga?.course?.pages?.length ? yoga : null);
  return {
    id: row.id,
    moduleId: row.module_id,
    coverUrl: row.cover_url,
    moduleName: row.module_name,
    title: row.title,
    parameters: row.parameters || {},
    status: edition ? 'teaching' : row.status,
    teachingVersion: Number(edition?.version) || 0,
    canTeach: Boolean(edition),
    hasHtml: Boolean(row.has_html),
    result: row.result || null,
    isSummary: Boolean(row.is_summary),
    lyricCount: Number(row.lyric_count || 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const getCreativeWorks = async (moduleId, scope) => {
  const query = moduleId ? `?moduleId=${encodeURIComponent(moduleId)}${scope ? '&scope=' + scope : ''}` : '';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(`/api/creative-works${query}`, { headers: authHeaders(), signal: controller.signal });
    const json = await parseResponse(response);
    if (!Array.isArray(json.data)) throw new Error('后台返回的作品列表无效');
    return json.data.filter(row => {
      if (moduleId || row.module_id !== 'music-star-quest') return true;
      const record = row.parameters?.workbench;
      if (record?.selectedStages?.length) return record.selectedStages.includes('mover');
      return !record?.stage || record.mode === 'full' || record.stage === 'mover';
    }).map(row => ({ ...normalize(row), canDelete: json.canDelete !== false }));
  } catch (error) {
    if (controller.signal.aborted) throw new Error('创作列表加载超时，请检查本地 API 和数据库连接后重试');
    throw error;
  } finally { clearTimeout(timeout); }
};

export const gameModules = ['spin-speak', 'doodle', 'move-match'];
export const libraryModules = ['picture-books', 'song-writing', 'courses'];

export async function getLibraryWorks(moduleId) {
  const game = gameModules.includes(moduleId);
  const url = game ? `/api/workbench-activities/${moduleId}?view=works` : `/api/my-works?source=${moduleId}`;
  const response = await fetch(url, { headers: authHeaders(), signal: AbortSignal.timeout(20000) });
  const { data } = await parseResponse(response);
  if (!Array.isArray(data)) throw new Error('后台返回的作品列表无效');
  return data.map(item => {
    const version = Number(item.version) || 0;
    const canTeach = game ? version > 0 : item.can_teach === true;
    return {
      id: moduleId + ':' + item.id, activityId: item.id, moduleId, title: item.title, game:item.game, topic:item.topic, sourceCaseId:item.sourceCaseId,
      canDelete: true, coverUrl: item.cover_url, parameters: { notes: item.excerpt }, canTeach,
      status: version && canTeach ? 'teaching' : item.status === 'published' ? 'published' : 'draft',
      teachingVersion: canTeach ? version : 0, createdAt: item.createdAt || item.created_at,
    };
  });
}

export const getCreativeWork = async (id) => {
  // Full audio belongs to the detail request, which may take longer than a list.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120000);
  try {
    const response = await fetch(`/api/creative-works/${id}`, { headers: authHeaders(), signal: controller.signal });
    const json = await parseResponse(response);
    return normalize(json.data);
  } catch (error) {
    if (controller.signal.aborted) throw new Error('作品音频加载超时，请检查网络和数据库连接后重试');
    throw error;
  } finally { clearTimeout(timeout); }
};

// 触发生成（LLM + 模板注入，耗时 30-120 秒）
export const generateCreativeWork = async (id) => {
  const response = await fetch(`/api/creative-works/${id}/generate`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const json = await parseResponse(response);
  return { ...normalize({ ...json.data, module_id: '', module_name: '', title: '', parameters: {} }), ...json.data };
};

export const createCreativeWork = async ({ moduleId, moduleName, title, parameters }) => {
  const response = await fetch('/api/creative-works', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ moduleId, moduleName, title, parameters }),
  });
  const json = await parseResponse(response);
  return normalize(json.data);
};

// 保存步骤数据（瑜伽工作室）：{ title?, parameters?, plan?, pages? }，服务端同步重渲染 HTML
export const updateCreativeWork = async (id, payload) => {
  const response = await fetch(`/api/creative-works/${id}`, {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  const json = await parseResponse(response);
  return json.data;
};

// AI 生成活动方案（工作室 step 2）→ { title, plan }
export const generateCreativeWorkPlan = async (id) => {
  const response = await fetch(`/api/creative-works/${id}/plan`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const json = await parseResponse(response);
  return json.data;
};

// AI 生成逐页设计（工作室 step 3，结合已存方案）→ { title, pages }
export const generateCreativeWorkDesign = async (id) => {
  const response = await fetch(`/api/creative-works/${id}/design`, {
    method: 'POST',
    headers: authHeaders(),
  });
  const json = await parseResponse(response);
  return json.data;
};

// ── 星光录音棚（Music Star Quest）──

// AI 生成歌曲（歌名 + 歌词时间轴 + 目标句型）→ { title, song }
export const generateCreativeWorkSong = async (id, adjustment) => {
  const response = await fetch(`/api/creative-works/${id}/song`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(adjustment ? { adjustment } : {}),
  });
  const json = await parseResponse(response);
  return json.data;
};

// 根据关键词生成/重新生成单行歌词，服务端保留该行 time
export const generateCreativeWorkLyricLine = async (id, index, keywords, adjustment) => {
  const response = await fetch(`/api/creative-works/${id}/song/line`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ index, keywords, adjustment }),
  });
  const json = await parseResponse(response);
  return json.data;
};

// AI 生成第一关练习 + 四关教学方案（基于已存歌词）→ exercises
export const generateCreativeWorkExercises = async (id, section, adjustment) => {
  const response = await fetch(`/api/creative-works/${id}/exercises`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ section, adjustment }),
  });
  const json = await parseResponse(response);
  return json.data;
};

// 渲染四关游戏课件（显式触发，携带音频 data URI）→ { html, hasAudio }
export const renderCreativeWork = async (id, audio) => {
  const response = await fetch(`/api/creative-works/${id}/render`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ audio }),
  });
  const json = await parseResponse(response);
  return json.data;
};

export const deleteCreativeWork = async (id, isCase = false) => {
  const response = await fetch(`/api/creative-works/${encodeURIComponent(id)}${isCase ? '?scope=case' : ''}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  await parseResponse(response);
};

export async function deletePersonalWork(work) {
  if (work.activityId == null) return deleteCreativeWork(work.id);
  const game = gameModules.includes(work.moduleId);
  const library = { 'picture-books': 'picture-books', 'song-writing': 'song-writing-works', courses: 'courses' };
  const url = game ? `/api/workbench-activities/${work.moduleId}` : `/api/${library[work.moduleId]}/${encodeURIComponent(work.activityId)}`;
  await parseResponse(await fetch(url, {
    method: 'DELETE', headers: authHeaders(), ...(game ? {body: JSON.stringify({id: work.activityId})} : {}),
  }));
}
