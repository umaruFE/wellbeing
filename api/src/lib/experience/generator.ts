/**
 * 创作工坊「体验类」生成器：互动式情境瑜伽 / 星光录音棚
 *
 * 链路：提示词（registry，Wiki 可覆盖）→ n8n DeepSeek 生成 JSON → 校验 → 注入 HTML 模板 → 成品 HTML
 * 模板位于 api/public/templates/（Docker 运行时路径 /app/public/templates/）
 */

import * as fs from 'fs';
import * as path from 'path';
import { headers } from 'next/headers';
import targetRanges from './yogaTargets';
import { yogaLanguagePrompt, longYogaSubtitles } from './yogaLanguage';
import { getPromptPair } from '@/prompts/registry';
import { loadWikiPage } from '@/lib/prompt-library';
import { YOGA_POSE_LIBRARY_TEXT, findYogaPose } from '@/lib/experience/yogaPoses';
import { availableYogaMotions, pageYogaMotion, type YogaMotionRef } from '@/lib/yoga-motions';
import { songProfile, teachingLyricPrompt, teachingLyrics } from './teaching-song';
import { generateWithDeepSeek } from '@/lib/n8n/deepseek';

export interface YogaPage {
  id: string;
  type: 'scene' | 'transition' | 'action' | 'return' | 'ending';
  pose: string | null;
  subtitle: string;
  teacherLang: string;
  motionRef?: YogaMotionRef;
  subtitleHighlights?: number[][];
  expression?: string;
  action?: string;
  /** 中文画面描述（供 AI 插图） */
  imagePrompt?: string;
  node?: string;
  /** 插图 URL（生成后写回，模板直接使用） */
  img?: string;
}

export interface YogaPlan {
  storyTitleEn?: string;
  storyTitleZh?: string;
  recommendedPageCount?: number;
  storyContent?: string;
  englishGoal?: string;
  wellbeingGoal?: string;
  outputGoal?: string;
  materials?: string;
}

/** 工作室流程的 result 结构：方案 + 逐页设计 */
export interface YogaResult {
  title: string;
  plan?: YogaPlan;
  pages: YogaPage[];
}

export interface MusicSong {
  title: string;
  songMeta: { goals?: string; age?: string; level?: string; duration?: string; style?: string };
  lyrics: { time: string; text: string }[];
  targetPatterns: string[];
}

/** Stage 1 三类练习（结构对齐游戏模板 music-star-quest.html 的注入点） */
export interface MusicExercises {
  /** 选词填空：sentence 片段数组（'' 为空位）、blanks 答案、options 候选、emoji */
  ex1FillData: { sentence: string[]; blanks: string[]; options: string[]; emoji?: string; imageUrl?: string }[];
  /** 连词成句：answer 完整句、words 拆词 */
  ex2Items: { answer: string; words: string[] }[];
  /** 听音选词：options[correct] 为正确句；time 为正确句对应歌词行的时间段（如 "00:13–00:14"） */
  ex3Data: { question: string; options: string[]; correct: number; time?: string }[];
  /** 第四关 Stage Star 分工：与歌词行一一对应的角色（all=齐唱/teacher=教师/student=学生/solo=独唱），游戏内可再手动改色 */
  starRoles: string[];
  melodyActions?: string[];
  melodyInstruments?: string[];
  /** 第二关 Melody Mover 按歌词行预填的缺省槽位：type=action|inst，name 与动作/乐器池名称一致 */
  melodySlots?: { type: string; name: string }[][];
  teachingPlans: Record<string, { title?: string; sections?: { title: string; content: string }[] }>;
  /** 第三关 Echo Master 回声大师跟唱遮挡：intermediate/challenge 均与歌词行一一对应（原词数组，可为空） */
  echoData?: { intermediate: string[][]; challenge: string[][] };
}

export interface MusicResult extends MusicSong, MusicExercises {
  /** 歌曲与伴奏 FTP/CDN URL */
  audio?: {
    vocal?: string;
    backing?: string;
    vocalName?: string;
    backingName?: string;
    segments?: string[];
    segmentFailures?: number[];
    actualDuration?: number;
    alignmentStatus?: string;
  };
}

async function callLLM(system: string, user: string, timeout?: number): Promise<string> {
  return generateWithDeepSeek(system, user, timeout);
}

/** 剥离可能的 ```json 代码围栏后解析 JSON */
function parseJson<T>(raw: string): T {
  const stripped = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  return JSON.parse(stripped) as T;
}

function escapeHtml(s: string): string {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
}

/** 把历史教学方案中的 HTML 转为可编辑纯文本；新生成内容也统一经过这里。 */
function htmlToPlainText(value: unknown): string {
  return String(value || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|div|ul|ol|h[1-6])>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeTeachingPlans(value: MusicExercises['teachingPlans'] | undefined): MusicExercises['teachingPlans'] {
  const plans = value && typeof value === 'object' ? value : {};
  return Object.fromEntries(Object.entries(plans).map(([key, plan]) => [key, {
    title: String(plan?.title || ''),
    sections: (Array.isArray(plan?.sections) ? plan.sections : []).map((section) => ({
      title: htmlToPlainText(section?.title),
      content: htmlToPlainText(section?.content),
    })),
  }]));
}

function readTemplate(name: string): string {
  const file = path.join(process.cwd(), 'public', 'templates', name);
  return fs.readFileSync(file, 'utf-8');
}

// ─────────────────────────────────────────────────────────────
// 互动式情境瑜伽
// ─────────────────────────────────────────────────────────────
const YOGA_PAGE_TYPES = new Set(['scene', 'transition', 'action', 'return', 'ending']);

// Wiki.js 上维护的瑜伽权威规范文档（wellbeing/docs/），生成时注入提示词；
// 加载失败自动跳过（提示词内置规则仍生效）。教研在 Wiki 改文档，缓存 TTL 后生成即生效。
const YOGA_SPEC_DOCS = {
  lessonPlan: { path: 'wellbeing/docs/yoga-lesson-plan-spec', label: '教案规范' },
  content: { path: 'wellbeing/docs/yoga-content-spec', label: '内容规范' },
  poseLibrary: { path: 'wellbeing/docs/yoga-pose-library', label: '体式-身体反应-情境匹配库' },
};

async function loadSpecDocs(...keys: (keyof typeof YOGA_SPEC_DOCS)[]): Promise<string> {
  const parts = (await Promise.all(keys.map(async (key) => {
    const { path: docPath, label } = YOGA_SPEC_DOCS[key];
    const text = await loadWikiPage(docPath);
    return text ? `【${label}】\n${text}` : '';
  }))).filter(Boolean);
  return parts.join('\n\n');
}

/** 把规范文档追加为 system 提示词的权威参考（无文档时原样返回） */
export async function withSpecDocs(system: string, ...keys: (keyof typeof YOGA_SPEC_DOCS)[]): Promise<string> {
  const docs = await loadSpecDocs(...keys);
  if (!docs) return system;
  return `${system}\n\n## 权威规范文档（Wiki 维护版本，与其冲突时以下方文档为准，必须遵守）\n${docs}`;
}

const yogaVars = (params: Record<string, string>) => ({
  theme: params.theme || '自然探索',
  goals: params.goals || '',
  age: params.age || '7-9岁',
  duration: params.duration || params.duracion || '5-8分钟',
  props: params.props || '无道具（纯身体练习）',
  requirements: params.requirements || params.notes || '无',
});

/** 把活动方案对象压成注入 design prompt 的纯文本摘要 */
function planSummary(plan?: YogaPlan | null): string {
  if (!plan || typeof plan !== 'object') return '';
  const lines = [
    plan.storyTitleEn && `- 英文标题：${plan.storyTitleEn}`,
    plan.storyContent && `- 情境旅程：${plan.storyContent}`,
    plan.englishGoal && `- 目标语言点：${plan.englishGoal}`,
    plan.recommendedPageCount && `- 建议页数：${plan.recommendedPageCount}`,
    plan.wellbeingGoal && `- 身心目标：${plan.wellbeingGoal}`,
  ].filter(Boolean);
  return lines.length ? `\n已确认的活动方案（逐页设计必须与之一致）：\n${lines.join('\n')}\n` : '';
}

function normalizeYogaPages(pages: YogaPage[]): YogaPage[] {
  return pages.map((p, i) => ({
    ...p,
    id: p.id || `P${i + 1}`,
    pose: p.pose || null,
    imagePrompt: p.imagePrompt || [p.subtitle, p.action].filter(Boolean).join('，'),
    img: p.img || '',
    node: p.node || '🌿',
  }));
}

function validateYogaPages(pages: YogaPage[]): void {
  if (pages.length < 6) throw new Error(`生成的页数不足（${pages.length} 页，至少 6 页），请重试`);
  for (const p of pages) {
    if (!p.subtitle) throw new Error('存在缺少 subtitle 的页面，请重试');
    if (!YOGA_PAGE_TYPES.has(p.type)) throw new Error(`页面类型非法: ${p.type}`);
  }
}

/** 把 {title, pages} 注入授课 HTML 模板（成品为自包含单文件） */
export function renderYogaHtml(result: { title?: string; pages: YogaPage[] }, fallbackTitle = '情境瑜伽活动'): string {
  let html = readTemplate('interactive-yoga.html');
  // A downloaded HTML file needs the original service origin for its immutable asset URLs.
  let origin = 'https://wellbeing.newstaredu.cn';
  try {
    const requestOrigin = headers().get('origin') || headers().get('referer');
    const url = requestOrigin && new URL(requestOrigin);
    if (url && ['http:', 'https:'].includes(url.protocol) &&
        (url.hostname === 'wellbeing.newstaredu.cn' || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) {
      origin = url.origin;
    }
  } catch { /* Rendering outside a web request uses the platform origin. */ }
  html = html.replace('__MEDIA_ORIGIN__', origin);
  const pages = JSON.stringify(result.pages).replace(/</g, '\\u003c');
  html = html.replace(/__TITLE__/g, () => escapeHtml(result.title || fallbackTitle));
  html = html.replace(/^const pages = \[[\s\S]*?\n\];/m, () => `const pages = ${pages};`);
  return html;
}

// ── 一键生成（旧流程，generate 路由仍在用）─────────────────────
export async function generateYoga(params: Record<string, string>): Promise<{ result: { title: string; pages: YogaPage[] }; html: string }> {
  const result = await generateYogaDesign(params);
  return { result, html: renderYogaHtml(result, result.title) };
}

// ── 工作室流程 step 2：活动方案 ────────────────────────────────
export async function generateYogaPlan(params: Record<string, string>): Promise<{ title: string; plan: YogaPlan }> {
  const motions = await availableYogaMotions(params);
  const vars = yogaVars(params);
  if (motions.length) vars.requirements += '\n可选角色体式：' + motions.flatMap(clip => clip.pose ? [clip.pose] : []).join('、');
  const base = await getPromptPair('experience-yoga-plan', {}, vars);
  const { system, user } = { system: await withSpecDocs(base.system, 'lessonPlan', 'content'), user: base.user };
  const raw = await callLLM(system + yogaLanguagePrompt(vars.age, params.languageTargets || params.goals || ''), user, 300_000);
  const parsed = parseJson<YogaPlan>(raw);

  if (!parsed.storyTitleEn && !parsed.storyContent) throw new Error('方案生成结果为空，请重试');
  const plan: YogaPlan = {
    storyTitleEn: parsed.storyTitleEn || '',
    storyTitleZh: parsed.storyTitleZh || '',
    recommendedPageCount: Number(parsed.recommendedPageCount) || 8,
    storyContent: parsed.storyContent || '',
    englishGoal: parsed.englishGoal || '',
    wellbeingGoal: parsed.wellbeingGoal || '',
    outputGoal: parsed.outputGoal || '',
    materials: parsed.materials || '',
  };
  return { title: plan.storyTitleEn || '', plan };
}

// ── 工作室流程 step 3：逐页设计（结合活动方案）──────────────────
export async function generateYogaDesign(
  params: Record<string, string>,
  plan?: YogaPlan | null,
  timeout = 300_000,
  editedPage?: number,
): Promise<{ title: string; pages: YogaPage[] }> {
  const vars = yogaVars(params);
  const motions = await availableYogaMotions(params);
  const requested = new Set((params.supportedMotionPoses || '').split(',').map(name => name.trim()).filter(Boolean));
  const poses = motions.filter(clip => clip.pose && (!requested.size || requested.has(clip.pose)));
  if (motions.length && !poses.length) throw new Error('没有可演示的体式，请重新打开备课页。');
  const poseNames = poses.map(clip => clip.pose!);
  const base = await getPromptPair(
    'experience-yoga-design',
    { poseLibrary: poses.length ? poses.map(clip => `${clip.pose}（${clip.name}｜${clip.teacher}）`).join(' / ') : YOGA_POSE_LIBRARY_TEXT },
    { ...vars, plan: planSummary(plan) }
  );
  const { system, user } = { system: await withSpecDocs(base.system, 'content', 'poseLibrary'), user: base.user };
  const sceneContract = poses.length
    ? `\n本课使用独立的角色动作层。action 页的 pose 必须逐字选择以下可演示的体式：${poseNames.join('、')}。return 页仅在可选列表含 Savasana 时可选它，其余非动作页为 null。教师提示、故事动作和字幕均须与选中的动作一致。imagePrompt 专门用于无字背景层，仅写本课的环境、故事道具、光线和远近构图，可画情节所需的动物。留出前景地面放置角色；人物、引导角色、体式、动作箭头和标题由播放器叠加。\n`
    : '';
  const targets = params.languageTargets || params.goals || '';
  const languagePrompt = yogaLanguagePrompt(vars.age, targets);
  const generate = async (correction = '') => {
    const raw = await callLLM(system + sceneContract + languagePrompt, user + correction, timeout);
    const parsed = parseJson<{ title?: string; pages?: YogaPage[] }>(raw);
    const pages = Array.isArray(parsed.pages) ? parsed.pages : [];
    validateYogaPages(pages);
    return { title: parsed.title, pages };
  };
  const unsupported = (pages: YogaPage[]) => poses.length && pages.some(page =>
    page.type === 'action' ? !poseNames.includes(page.pose || '') :
      page.pose && !(page.type === 'return' && page.pose === 'Savasana' && poseNames.includes(page.pose)));
  const feedback = (pages: YogaPage[]) => {
    const long = longYogaSubtitles(pages, vars.age, targets).filter(number => !editedPage || number === editedPage);
    return [
      unsupported(pages) && '请逐字使用可演示体式列表中的英文全名，并同步动作口令。',
      long.length && `第 ${long.join('、')} 页的字幕超出此年龄段的单句长度。请重写这些长句，保留教学目标。`,
    ].filter(Boolean).join(' ');
  };
  let parsed = await generate();
  const correction = feedback(parsed.pages);
  if (correction) {
    parsed = await generate('\n' + correction);
    const remaining = feedback(parsed.pages);
    if (remaining) throw new Error('课程编排需要调整：' + remaining);
  }

  const title = parsed.title || plan?.storyTitleEn || params.theme || params.title || '情境瑜伽活动';
  const pages = normalizeYogaPages(parsed.pages).map(page => {
    // The server selects the executable asset; generated text only supplies a canonical pose name.
    delete page.motionRef;
    page.subtitleHighlights = targetRanges(page.subtitle, targets.split('\n').filter(Boolean));
    if (motions.length) page.motionRef = pageYogaMotion(page, motions);
    return page;
  });
  return { title, pages };
}

/** 导出给生图链路：按英文名取体式的身体反应描述（找不到返回空串） */
export function yogaPoseBody(pose: string | null | undefined): string {
  return findYogaPose(pose || '')?.body || '';
}

// ─────────────────────────────────────────────────────────────
// 星光录音棚（Music Star Quest 四关游戏课件）
// ─────────────────────────────────────────────────────────────
// Wiki.js 上维护的星光录音棚权威规范文档，生成时注入提示词（失败自动跳过）
const MUSIC_SPEC_DOCS = {
  flow: { path: 'wellbeing/docs/music-flow-spec', label: '流程与功能模块规范' },
  level1: { path: 'wellbeing/docs/music-level1-spec', label: '第一关题型设计规范' },
};

async function withMusicSpecDocs(system: string, ...keys: (keyof typeof MUSIC_SPEC_DOCS)[]): Promise<string> {
  const parts = (await Promise.all(keys.map(async (key) => {
    const { path: docPath, label } = MUSIC_SPEC_DOCS[key];
    const text = await loadWikiPage(docPath);
    return text ? `【${label}】\n${text}` : '';
  }))).filter(Boolean);
  if (!parts.length) return system;
  return `${system}\n\n## 权威规范文档（Wiki 维护版本，与其冲突时以下方文档为准，必须遵守）\n${parts.join('\n\n')}`;
}

const musicVars = (params: Record<string, string>) => ({
  goals: params.goals || '',
  theme: params.theme || params.title || '英语学习',
  age: params.age || '7-10 岁',
  level: params.level || '初级',
  style: params.style || '欢快',
  duration: params.duration || '中 (60-90s)',
  structure: params.structure || '主歌+副歌',
  requirements: params.requirements || params.notes || '无',
});

function normalizeMusicLyrics(lyrics: unknown): { time: string; text: string }[] {
  return (Array.isArray(lyrics) ? lyrics : [])
    .map((l) => ({
      time: String((l as { time?: unknown })?.time || ''),
      text: String((l as { text?: unknown })?.text || '')
        .replace(/[\u2600-\u27BF\uD83C-\uDBFF\uDC00-\uDFFF\uFE0F\u200D]/g, '')
        .replace(/\s*[—–]\s*/g, ' ')
        .replace(/\s+-\s+/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim(),
    }))
    .filter((l) => l.text);
}

const STAR_ROLE_NAMES = ['poppy', 'edi', 'rolly', 'milo', 'ace'];
const STAR_ROLES = new Set(STAR_ROLE_NAMES);
/** 第四关人物分工归一化：旧角色值按行映射为五位人物。 */
function normalizeStarRoles(roles: unknown, lyricsCount: number): string[] {
  const list = Array.isArray(roles) ? roles : [];
  const out: string[] = [];
  for (let i = 0; i < lyricsCount; i++) {
    const role = String(list[i] || '').toLowerCase().trim();
    out.push(STAR_ROLES.has(role) ? role : STAR_ROLE_NAMES[i % STAR_ROLE_NAMES.length]);
  }
  return out;
}

/** 第三关回声大师遮挡数据归一化：intermediate/challenge 均与歌词行一一对齐（缺行补空、多余截断），每行仅保留非空原词 */
function normalizeEchoData(value: MusicExercises['echoData'], lyrics: { text: string }[]): NonNullable<MusicExercises['echoData']> {
  const lyricsCount = lyrics.length;
  const cleanRow = (row: unknown): string[] => (Array.isArray(row) ? row : []).map((w) => String(w || '').trim()).filter(Boolean);
  const rows = (level: unknown): string[][] => (Array.isArray(level) ? level : []).map(cleanRow);
  const align = (list: string[][]): string[][] => {
    const out: string[][] = [];
    for (let i = 0; i < lyricsCount; i++) out.push(list[i] || []);
    return out;
  };
  const data = value && typeof value === 'object' ? value : {};
  const intermediate = align(rows((data as { intermediate?: unknown }).intermediate));
  const challenge = align(rows((data as { challenge?: unknown }).challenge));
  lyrics.forEach((line, index) => {
    const words = Array.from(new Map((line.text.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) || []).map((word) => [word.toLowerCase(), word])).values());
    const valid = new Map(words.map((word) => [word.toLowerCase(), word]));
    intermediate[index] = Array.from(new Set(intermediate[index].map((word) => valid.get(word.toLowerCase())).filter(Boolean) as string[])).slice(0, 2);
    challenge[index] = Array.from(new Set(challenge[index].map((word) => valid.get(word.toLowerCase())).filter(Boolean) as string[])).slice(0, 2);
    if (!intermediate[index].length && words.length) intermediate[index] = [words.slice().sort((a, b) => b.length - a.length)[0]];
    if (!challenge[index].length && words.length) challenge[index] = words.slice(0, 2);
  });
  return { intermediate, challenge };
}

/** 第二关缺省槽位归一化：与歌词行一一对齐（缺行补空、多余截断），仅保留 action/inst 且名称非空的条目 */
function normalizeMelodySlots(value: MusicExercises['melodySlots'], lyricsCount: number): NonNullable<MusicExercises['melodySlots']> {
  const rows = Array.isArray(value) ? value : [];
  const out: { type: string; name: string }[][] = [];
  for (let i = 0; i < lyricsCount; i++) {
    const row = Array.isArray(rows[i]) ? rows[i] : [];
    out.push(row
      .filter((slot): slot is { type: string; name: string } => Boolean(slot) && (slot.type === 'action' || slot.type === 'inst') && Boolean(String(slot?.name || '').trim()))
      .map((slot) => ({ type: slot.type, name: String(slot.name).trim() }))
      .slice(0, 4));
  }
  return out;
}

/** 渲染四关游戏课件（单文件 HTML；音频引用 FTP/CDN URL，可为空串） */
export function renderMusicGameHtml(result: MusicResult, fallbackTitle = 'Music Star Quest'): string {
  let html = readTemplate('music-star-quest.html');
  const ipNames = ['poppy', 'edi', 'rolly', 'milo', 'ace'];
  const ipImages = Object.fromEntries(ipNames.map((name) => [name, `data:image/png;base64,${fs.readFileSync(path.join(process.cwd(), 'public', 'ip', `${name}.png`)).toString('base64')}`]));
  html = html.replace('__IP_IMAGES_JSON__', JSON.stringify(ipImages));
  const actionImageNames = ['Arms Circle.png', 'Make A Heart.png', 'Jump.png', 'Arms up.png', 'Knee Pat.png', 'Chest Pat.png', 'Stomp.png', 'Head Pat.png', 'Shoulder Pat.png', 'Snap.png', 'Wave.png', 'Touch Toes.png'];
  const actionImageDirs = [path.join(process.cwd(), 'public', 'ip'), path.resolve(process.cwd(), '..', 'public', 'ip')];
  const actionImageDir = actionImageDirs.find((dir) => fs.existsSync(path.join(dir, actionImageNames[0])));
  const actionImages = Object.fromEntries(actionImageNames.map((name) => {
    const file = actionImageDir && path.join(actionImageDir, name);
    return [name, file && fs.existsSync(file) ? `data:image/png;base64,${fs.readFileSync(file).toString('base64')}` : ''];
  }));
  html = html.replace('__ACTION_IMAGES_JSON__', JSON.stringify(actionImages));
  // 旧作品存的是历史动作名（如 👏 Clap），统一迁移为 public/ip 里的 12 个规范动作
  const canonicalActions = actionImageNames.map((name) => name.replace(/\.png$/, ''));
  const rawActions = (Array.isArray(result.melodyActions) ? result.melodyActions : []).map((item) => String(item));
  const melodyActions = rawActions.length && rawActions.every((item) => canonicalActions.includes(item)) ? rawActions : canonicalActions;
  html = html.replace('__SONG_TITLE_JSON__', JSON.stringify(result.title || fallbackTitle).replace(/</g, '\\u003c'));
  // Preserve the user's template edits; fix fractional-second parsing only in the rendered output.
  html = html.replace(/function parseTimeSeconds\(timeStr\) \{[\s\S]*?\n\}/, `function parseTimeSeconds(timeStr) {
  var parts = String(timeStr || '').split(/[–—-]/);
  function toSec(s) { var p = s.trim().split(':'); return Number(p[0])*60 + Number(p[1]); }
  return parts.length === 2 ? {start: toSec(parts[0]), end: toSec(parts[1])} : {start: Infinity, end: Infinity};
}`);
  html = html.replace(/var lyrics = \[[\s\S]*?\n\];/, `var lyrics = ${JSON.stringify(result.lyrics)};`);
  html = html.replace(/var lineAudioSegments = \[[\s\S]*?\n\];/, `var lineAudioSegments = ${JSON.stringify(result.audio?.segments || [])};`);
  html = html.replace(/var lineAudioFailures = \[[\s\S]*?\n\];/, `var lineAudioFailures = ${JSON.stringify(result.audio?.segmentFailures || [])};`);
  html = html.replace(/var ex1FillData = \[[\s\S]*?\n\];/, `var ex1FillData = ${JSON.stringify(result.ex1FillData)};`);
  html = html.replace(/var ex2Items = \[[\s\S]*?\n\];/, `var ex2Items = ${JSON.stringify(result.ex2Items)};`);
  html = html.replace(/var ex3Data = \[[\s\S]*?\n\];/, `var ex3Data = ${JSON.stringify(result.ex3Data)};`);
  html = html.replace(/var starRoles = \[[\s\S]*?\n\];/, `var starRoles = ${JSON.stringify(normalizeStarRoles(result.starRoles, result.lyrics?.length || 0))};`);
  html = html.replace(/var echoData = \{[\s\S]*?\n\};/, `var echoData = ${JSON.stringify(normalizeEchoData(result.echoData, result.lyrics || []))};`);
  html = html.replace(/var teacherActions = \[[\s\S]*?\n\];/, `var teacherActions = ${JSON.stringify(melodyActions)};`);
  html = html.replace(/var teacherInstruments = \[[\s\S]*?\n\];/, `var teacherInstruments = ${JSON.stringify(result.melodyInstruments || [])};`);
  html = html.replace(/var teacherSlots = \[[\s\S]*?\n\];/, `var teacherSlots = ${JSON.stringify(normalizeMelodySlots(result.melodySlots, result.lyrics?.length || 0))};`);
  html = html.replace(/var teachingPlans = \{[\s\S]*?\n\};/, `var teachingPlans = ${JSON.stringify(normalizeTeachingPlans(result.teachingPlans))};`);
  html = html.replace(/__TITLE__/g, escapeHtml(result.title || fallbackTitle));
  const vocal = result.audio?.vocal || '';
  const backing = result.audio?.backing || '';
  html = html.replace(/(<audio id="audioOriginal" src=")[^"]*(")/, `$1${escapeHtml(vocal)}$2`);
  html = html.replace(/(<audio id="audioAccomp" src=")[^"]*(")/, `$1${escapeHtml(backing)}$2`);
  return html;
}

// ── 工作室流程 step 2：歌曲创作 ────────────────────────────────
// DeepSeek 生成整曲（16 行歌词）实测约 220s，默认 180s 会超时；与路由 maxDuration 对齐到 300s。
// 练习 + 四关教案的输出更长，同用这一档。
const MUSIC_GEN_TIMEOUT_MS = 300000;

export async function generateMusicSong(
  params: Record<string, string>,
  adjustment?: string
): Promise<{ title: string; song: { songMeta: MusicSong['songMeta']; lyrics: MusicSong['lyrics']; targetPatterns: string[] } }> {
  if (params.musicRules === 'age-bars-v1') {
    const profile = songProfile(params.age);
    const goals = params.goals?.trim();
    if (!goals) throw Error('请填写语言目标。');
    let correction = '';
    let llmRetries = 0;
    const deadline = Date.now() + 890_000; // Allow for a second validated draft within the 15-minute route limit.
    for (let attempt = 0; ; ) {
      const prompt = JSON.stringify({ age: params.age, goals, correction });
      let raw: string;
      try {
        raw = await callLLM(teachingLyricPrompt(profile), prompt, Math.max(1000, deadline - Date.now()));
      } catch (error) {
        const msg = (error as Error)?.message || '';
        if (/DeepSeek|ECONNRESET|fetch failed|N8N调用超时|N8N call failed: 50[234]/i.test(msg) &&
            llmRetries < 1 && deadline - Date.now() >= 90_000) {
          llmRetries++;
          console.warn(`[experience/music] transient DeepSeek error (retry ${llmRetries}): ${msg}`);
          continue;
        }
        throw error;
      }
      try {
        const { title, lyrics, targets } = teachingLyrics(parseJson(raw), profile, goals);
        return { title, song: { lyrics, targetPatterns: targets,
          songMeta: { age: params.age, goals, style: profile.style, duration: profile.duration + 's' } } };
      } catch (error) {
        if (attempt >= 2 || deadline - Date.now() < 15000) throw error;
        correction = (error as Error).message;
        attempt++;
      }
    }
  }
  const vars = musicVars(params);
  const base = await getPromptPair('experience-music-song', {}, vars);
  const system = await withMusicSpecDocs(base.system, 'flow');
  const user = adjustment
    ? `${base.user}\n\n## 重新生成调整方向（用户提示词，必须优先遵循）\n${adjustment}`
    : base.user;
  const raw = await callLLM(system, user, MUSIC_GEN_TIMEOUT_MS);
  const song = parseJson<MusicSong>(raw);

  const lyrics = normalizeMusicLyrics(song.lyrics);
  if (lyrics.length < 8) throw new Error(`生成的歌词行数不足（${lyrics.length} 行，至少 8 行），请重试`);
  if (!song.title) throw new Error('缺少歌名，请重试');

  return {
    title: song.title,
    song: {
      songMeta: song.songMeta || {},
      lyrics,
      targetPatterns: Array.isArray(song.targetPatterns) ? song.targetPatterns.filter(Boolean).map(String) : [],
    },
  };
}

/** 按用户关键词生成/重写一行歌词；时间段由调用方保留，避免破坏音频同步。 */
export async function generateMusicLyricLine(
  params: Record<string, string>,
  input: {
    index: number;
    time: string;
    keywords: string;
    adjustment?: string;
    currentText?: string;
    lyrics: MusicSong['lyrics'];
    targetPatterns: string[];
  }
): Promise<string> {
  const vars = musicVars(params);
  const system = await withMusicSpecDocs(`你是儿童英语教学歌曲创作专家。请只生成一行适合 ${vars.age}、${vars.level} 水平儿童演唱的英文歌词。
要求：语言简单、节奏自然、易唱、尽量押韵；贴合歌曲主题和目标语言点；严格输出 JSON：{"text":"一行英文歌词"}。不要输出时间、解释或其他字段。`, 'flow');
  const context = input.lyrics
    .map((line, i) => `${i === input.index ? '→' : ' '} ${line.time} ${line.text}`)
    .join('\n');
  const baseUser = `歌曲主题：${vars.theme}
教学目标：${vars.goals || '无'}
目标句型/词汇：${input.targetPatterns.join('；') || '无'}
当前第 ${input.index + 1} 行：${input.currentText || '（尚未生成）'}
该行时间段：${input.time || '未设置'}
用户调整关键词：${input.adjustment || input.keywords || '无额外关键词，请结合上下文自然生成'}
完整歌词上下文：
${context}`;
  const normalizeForCompare = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const current = normalizeForCompare(input.currentText || '');
  const generateCandidate = async (extraInstruction: string) => {
    const parsed = parseJson<{ text?: unknown }>(await callLLM(
      system,
      `${baseUser}\n\n${extraInstruction}`
    ));
    return String(parsed.text || '').replace(/[\r\n]+/g, ' ').trim();
  };

  let text = await generateCandidate(input.currentText
    ? '这是“重新生成”操作。新歌词必须明显区别于当前歌词，不能原样返回；请改变措辞或句式，同时优先融入用户调整关键词。'
    : '请生成这一行歌词。');
  if (current && normalizeForCompare(text) === current) {
    text = await generateCandidate(`第一次改写与原句重复，必须重新创作一个不同版本。禁止输出："${input.currentText}"。请更换动词、意象或句式，并保持可唱性。`);
  }
  if (!text) throw new Error('单行歌词生成结果为空，请重试');
  if (current && normalizeForCompare(text) === current) {
    throw new Error('AI 连续返回相同歌词，请补充更具体的调整关键词后重试');
  }
  return text;
}

// ── 工作室流程 step 3：第一关练习 + 四关教学方案（基于最终歌词）──
export async function generateMusicExercises(
  params: Record<string, string>,
  song: { title: string; lyrics: MusicSong['lyrics']; targetPatterns: string[] },
  adjustment?: string
): Promise<MusicExercises> {
  const lyricsText = song.lyrics.map((l) => `${l.time} ${l.text}`).join('\n');
  const vars = {
    ...musicVars(params),
    title: song.title || '',
    lyricsText: lyricsText || '（无歌词）',
    targetPatterns: (song.targetPatterns || []).join('；') || '无',
  };
  const base = await getPromptPair('experience-music-exercises', {}, vars);
  const systemWithDocs = await withMusicSpecDocs(base.system, 'flow', 'level1');
  const system = `${systemWithDocs}\n\n## 当前产品硬约束（必须执行）\n每道 ex1FillData 必须且只能有 1 个空、1 个正确答案和 4 个候选词（正确答案 + 3 个干扰项）；sentence 中空字符串的数量必须等于 blanks 数量；不同题目的 blanks 答案不得重复。teachingPlans 中所有 title 和 content 必须是纯文本，禁止任何 HTML 标签，可用换行、序号和项目符号排版。`;
  const user = adjustment
    ? `${base.user}\n\n## 重新生成调整方向（用户提示词，必须优先遵循）\n${adjustment}`
    : base.user;

  const semanticEmoji = (answer: string, sentenceText = '') => {
    const text = `${answer} ${sentenceText}`.toLowerCase();
    const countryEmojis: Record<string, string> = {
      china: '🇨🇳', usa: '🇺🇸', america: '🇺🇸', uk: '🇬🇧', britain: '🇬🇧',
      canada: '🇨🇦', japan: '🇯🇵', france: '🇫🇷', australia: '🇦🇺',
    };
    const country = Object.entries(countryEmojis).find(([word]) => new RegExp(`\\b${word}\\b`, 'i').test(answer));
    if (country) return country[1];
    if (/\b(hello|hi|friend|friends|welcome)\b/.test(text)) return '👋';
    if (/\b(home|house|family)\b/.test(text)) return '🏠';
    if (/\b(country|world|earth)\b/.test(text)) return '🌍';
    if (/\b(snow|white|cold)\b/.test(text)) return '❄️';
    if (/\b(tea|drink)\b/.test(text)) return '☕';
    if (/\b(love|heart)\b/.test(text)) return '❤️';
    if (/\b(star|bright|light|shine)\b/.test(text)) return '✨';
    if (/\b(proud|strong|tall)\b/.test(text)) return '💪';
    if (/\b(warm|sun)\b/.test(text)) return '☀️';
    return '🎤';
  };
  const normalizeFillItems = (items: MusicExercises['ex1FillData'] | undefined) => (Array.isArray(items) ? items : []).map((x) => {
    const blanks = (Array.isArray(x.blanks) ? x.blanks : []).map(String).filter(Boolean).slice(0, 1);
    let sentence = (Array.isArray(x.sentence) ? x.sentence : []).map(String);
    // 模型常返回 ['前文','后文']；有明确答案时可安全补成 ['前文','','后文']。
    if (!sentence.includes('') && blanks.length && sentence.length === blanks.length + 1) {
      sentence = sentence.flatMap((part, index) => index < blanks.length ? [part, ''] : [part]);
    }
    let blankIndex = 0;
    const sentenceText = sentence.map((part) => part === '' ? (blanks[blankIndex++] || '') : part).join('');
    const candidates = (Array.isArray(x.options) ? x.options : []).map(String).map((word) => word.trim()).filter(Boolean);
    const answer = blanks[0] || '';
    const options = [answer, ...candidates.filter((word) => word.toLowerCase() !== answer.toLowerCase())];
    for (const fallback of ['happy', 'friend', 'music', 'world', 'hello']) {
      if (options.length >= 4) break;
      if (!options.some((word) => word.toLowerCase() === fallback)) options.push(fallback);
    }
    return {
      sentence,
      blanks,
      options: options.slice(0, 4),
      emoji: semanticEmoji(blanks[0] || '', sentenceText),
    };
  });
  const fillErrors = (items: MusicExercises['ex1FillData']) => {
    const errors: string[] = [];
    const usedAnswers = new Set<string>();
    items.forEach((item, index) => {
      const emptyCount = item.sentence.filter((part) => part === '').length;
      if (!item.blanks.length) errors.push(`第 ${index + 1} 题没有填空答案`);
      if (emptyCount !== item.blanks.length) errors.push(`第 ${index + 1} 题空位数与答案数不一致`);
      for (const blank of item.blanks) {
        const key = blank.trim().toLowerCase();
        if (usedAnswers.has(key)) errors.push(`答案「${blank}」重复`);
        usedAnswers.add(key);
        if (!item.options.some((option) => option.trim().toLowerCase() === key)) errors.push(`答案「${blank}」不在候选词中`);
      }
    });
    return errors;
  };
  const buildValidFillFallback = (): MusicExercises['ex1FillData'] => {
    const duration = String(params.duration || '').toLowerCase();
    const count = duration.includes('长') || duration.includes('90-120') ? 7
      : duration.includes('中') || duration.includes('60-90') ? 5 : 4;
    const stopWords = new Set(['the', 'and', 'with', 'from', 'this', 'that', 'your', 'you', 'are', 'is', 'am', 'my', 'our', 'come', 'sing']);
    const targetWords = new Set((song.targetPatterns || []).flatMap((pattern) => String(pattern).toLowerCase().match(/[a-z]+/g) || []));
    const allCandidates = song.lyrics.flatMap((line) => Array.from(line.text.matchAll(/[A-Za-z]+(?:'[A-Za-z]+)?/g)).map((match) => match[0]));
    const uniquePool = Array.from(new Map(allCandidates.map((word) => [word.toLowerCase(), word])).values());
    const used = new Set<string>();
    const result: MusicExercises['ex1FillData'] = [];

    for (const line of song.lyrics) {
      if (result.length >= count) break;
      const matches = Array.from(line.text.matchAll(/[A-Za-z]+(?:'[A-Za-z]+)?/g));
      const choices = matches
        .filter((match) => {
          const word = match[0];
          const key = word.toLowerCase();
          return !used.has(key) && !stopWords.has(key) && (word.length > 2 || word === word.toUpperCase());
        })
        .sort((a, b) => {
          const targetDiff = Number(targetWords.has(b[0].toLowerCase())) - Number(targetWords.has(a[0].toLowerCase()));
          return targetDiff || b[0].length - a[0].length;
        });
      const selected = choices[0];
      if (!selected || selected.index === undefined) continue;
      const answer = selected[0];
      used.add(answer.toLowerCase());
      const distractors = uniquePool
        .filter((word) => word.toLowerCase() !== answer.toLowerCase() && !used.has(word.toLowerCase()))
        .slice(0, 4);
      for (const fallback of ['music', 'happy', 'friend', 'home', 'world']) {
        if (distractors.length >= 4) break;
        if (fallback !== answer.toLowerCase() && !distractors.some((word) => word.toLowerCase() === fallback)) distractors.push(fallback);
      }
      result.push({
        emoji: semanticEmoji(answer, line.text),
        blanks: [answer],
        options: [answer, ...distractors],
        sentence: [line.text.slice(0, selected.index), '', line.text.slice(selected.index + answer.length)],
      });
    }
    return result;
  };

  let ex = parseJson<MusicExercises>(await callLLM(system, user, MUSIC_GEN_TIMEOUT_MS));
  let normalizedFill: MusicExercises['ex1FillData'] = normalizeFillItems(ex.ex1FillData);
  let errors = fillErrors(normalizedFill);
  if (errors.length) {
    ex = parseJson<MusicExercises>(await callLLM(
      `${system}\n上一次 ex1FillData 不合格：${errors.join('；')}。请重新生成完整 JSON 并逐项修正。`,
      user,
      MUSIC_GEN_TIMEOUT_MS
    ));
    normalizedFill = normalizeFillItems(ex.ex1FillData);
    errors = fillErrors(normalizedFill);
  }
  if (errors.length) {
    console.warn('[experience/music] AI ex1FillData remained invalid; using deterministic lyric fallback:', errors.join('；'));
    normalizedFill = buildValidFillFallback();
    errors = fillErrors(normalizedFill);
  }

  if (!Array.isArray(ex.ex1FillData) || !ex.ex1FillData.length) throw new Error('选词填空生成失败，请重试');
  if (!normalizedFill.length || errors.length) throw new Error(`选词填空数据不合格：${errors.join('；') || '无法从歌词构造题目'}`);
  if (!Array.isArray(ex.ex2Items) || !ex.ex2Items.length) throw new Error('连词成句生成失败，请重试');
  if (!Array.isArray(ex.ex3Data) || !ex.ex3Data.length) throw new Error('听音选词生成失败，请重试');

  return {
    ex1FillData: normalizedFill,
    ex2Items: (Array.isArray(ex.ex2Items) ? ex.ex2Items : []).map((x) => ({
      answer: String(x.answer || ''),
      words: (Array.isArray(x.words) ? x.words : []).map(String),
    })),
    ex3Data: (Array.isArray(ex.ex3Data) ? ex.ex3Data : []).map((x, index) => {
      const sourceOptions = (Array.isArray(x.options) ? x.options : []).map(String).filter(Boolean);
      const sourceCorrect = Math.min(Math.max(Number(x.correct) || 0, 0), Math.max(sourceOptions.length - 1, 0));
      const answer = sourceOptions[sourceCorrect] || '';
      // Keep authoring and generated courseware consistent while ensuring the answer is not always A.
      const targetCorrect = sourceOptions.length ? index % sourceOptions.length : 0;
      const options = sourceOptions.filter((_, optionIndex) => optionIndex !== sourceCorrect);
      options.splice(targetCorrect, 0, answer);
      return {
        question: String(x.question || 'Choose the sentence you hear:'),
        options,
        correct: targetCorrect,
        time: x.time ? String(x.time) : '',
      };
    }),
    starRoles: normalizeStarRoles(ex.starRoles, song.lyrics.length),
    teachingPlans: normalizeTeachingPlans(ex.teachingPlans),
    echoData: normalizeEchoData(ex.echoData, song.lyrics),
  };
}

// ── 一键生成（旧接口兼容）：歌曲 → 练习 → 游戏课件 ──────────────
export async function generateMusic(params: Record<string, string>): Promise<{ result: MusicResult; html: string }> {
  const { title, song } = await generateMusicSong(params);
  const exercises = await generateMusicExercises(params, { title, lyrics: song.lyrics, targetPatterns: song.targetPatterns });
  const result: MusicResult = { title, ...song, ...exercises };
  const html = renderMusicGameHtml(result, title);
  return { result, html };
}

export const experienceGenerators = {
  yoga: generateYoga,
  music: generateMusic,
};
