import { NextRequest, NextResponse } from 'next/server';
import { generateJsonWithDeepSeek } from '@/lib/n8n/deepseek';
import { loadWikiPage } from '@/lib/prompt-library';
import {
  SONG_WRITING_SYSTEM_PROMPTS,
  SONG_WRITING_WIKI_DOCS,
  buildSongWritingUserPrompt,
  fallbackEnglishTitle,
  isValidOriginalEnglishTitle,
  normalizeSongWritingBlanks,
  resolveSongThemeText,
  splitLanguageGoals,
  validateSongWritingDraft,
} from '@/prompts';

export const runtime = 'nodejs';

const melodyReferences: Record<string, string> = {
  Edelweiss: '参考：自然场景与方位表达。可借鉴“Dancing ______ in the mountain breeze”“In the ______ I walk and dream”等短句长度与舒缓节奏；词库可围绕 mountain, river, forest, grass, lake 等。',
  'You Are My Sunshine': '参考：情绪词与 When I am/feel... 句型。可借鉴“When I am ______, I want to sing.”“When I feel ______, I close my eyes.”的重复句式；词库可围绕 happy, excited, sad, calm 等。',
  'Twinkle, Twinkle, Little Star': '参考：动作与身体/伙伴主题。可借鉴“Twinkle, twinkle, monster friend, Let’s ______ together”及短小重复副歌；词库可围绕 play, sing, dance, jump, hands, heart 等。',
  "If You're Happy and You Know It": '参考：身体部位与动作指令。可借鉴“If you’re happy and you know it, touch your ______!”“shake your ______!”的节奏与重复结构；词库可围绕 head, face, hand, knee, foot 等。',
};

function fallbackWordEmoji(word: string) {
  const value = word.toLowerCase();
  if (/(happy|joy|cheerful|smile)/.test(value)) return '😊';
  if (/(sad|cry|blue)/.test(value)) return '😢';
  if (/(angry|mad)/.test(value)) return '😠';
  if (/(calm|quiet|peace|relax)/.test(value)) return '😌';
  if (/(scared|afraid|fear)/.test(value)) return '😨';
  if (/(excited|wow)/.test(value)) return '🤩';
  if (/(tired|sleepy|sleep)/.test(value)) return '😴';
  if (/(brave|strong|bold)/.test(value)) return '💪';
  if (/(sun|sunny|bright|shine)/.test(value)) return '☀️';
  if (/(cloud|cloudy)/.test(value)) return '☁️';
  if (/(tree|forest)/.test(value)) return '🌳';
  if (/(leaf|leaves|grass)/.test(value)) return '🍃';
  if (/(river|ocean|wave|lake|water)/.test(value)) return '🌊';
  if (/(flower|bloom)/.test(value)) return '🌸';
  if (/(heart|love|kind)/.test(value)) return '❤️';
  if (/(hand|clap)/.test(value)) return '👏';
  if (/(hug|hold)/.test(value)) return '🤗';
  if (/(jump|hop)/.test(value)) return '🦘';
  if (/(dance|move|wiggle)/.test(value)) return '💃';
  if (/(sing|song)/.test(value)) return '🎵';
  if (/(breathe|breath|air)/.test(value)) return '🌬️';
  if (/(stand|tall|up)/.test(value)) return '🧍';
  if (/(pause|stop)/.test(value)) return '⏸️';
  return '✨';
}

function countBlanks(lines: unknown[]): number {
  return lines.reduce<number>((total, line) => total + (typeof line === 'string' ? (line.match(/______/g) || []).length : 0), 0);
}

function enforceFewerBlanks(lines: string[], words: string[], currentLines: unknown[]): string[] {
  const currentCount = countBlanks(currentLines);
  const targetCount = Math.max(0, currentCount - 2);
  let remainingToRemove = Math.max(0, countBlanks(lines) - targetCount);
  if (!remainingToRemove) return lines;

  const blankLineIndexes = lines.flatMap((line, index) => line.includes('______') ? [index] : []);
  const preferredIndexes = blankLineIndexes.filter((_, position) => position % 2 === 1)
    .concat(blankLineIndexes.filter((_, position) => position % 2 === 0).reverse());
  const removeFrom = new Set(preferredIndexes.slice(0, remainingToRemove));
  let wordIndex = 0;
  return lines.map((line, lineIndex) => {
    if (!removeFrom.has(lineIndex) || !line.includes('______')) return line;
    return line.replace(/______/g, () => {
      if (remainingToRemove <= 0) return '______';
      remainingToRemove -= 1;
      const replacement = words[wordIndex % Math.max(words.length, 1)] || 'happy';
      wordIndex += 1;
      return replacement;
    });
  });
}

function parseStepMinutes(minutes: unknown, duration: unknown): number | undefined {
  if (typeof minutes === 'number' && Number.isFinite(minutes) && minutes > 0) return minutes;
  const matched = String(duration || '').match(/\d+(?:\.\d+)?/);
  if (!matched) return undefined;
  const parsed = Number(matched[0]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function normalizeActivityPlan(rawPlan: any) {
  const plan = rawPlan && typeof rawPlan === 'object' ? rawPlan : {};
  const englishGoal = typeof plan.englishGoal === 'string' && plan.englishGoal.trim()
    ? plan.englishGoal.trim()
    : typeof plan.english === 'string' ? plan.english.trim() : '';
  const coreMetaphor = typeof plan.coreMetaphor === 'string' ? plan.coreMetaphor.trim() : '';
  const rawWellbeing = typeof plan.wellbeingGoal === 'string' && plan.wellbeingGoal.trim()
    ? plan.wellbeingGoal.trim()
    : typeof plan.wellbeing === 'string' ? plan.wellbeing.trim() : '';
  const wellbeingGoal = coreMetaphor && rawWellbeing && !rawWellbeing.includes(coreMetaphor)
    ? `${rawWellbeing}（核心隐喻：${coreMetaphor}）`
    : rawWellbeing || coreMetaphor;
  const materials = Array.isArray(plan.materials)
    ? plan.materials.filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0).map((item: string) => item.trim())
    : [];
  const rawSteps = Array.isArray(plan.steps) ? plan.steps : [];
  const steps = rawSteps.map((step: any, index: number) => {
    const minutes = parseStepMinutes(step?.minutes, step?.duration);
    const teacherGuide = typeof step?.teacherGuide === 'string' && step.teacherGuide.trim()
      ? step.teacherGuide.trim()
      : typeof step?.content === 'string' ? step.content.trim() : '';
    const classroomPrompt = typeof step?.classroomPrompt === 'string' && step.classroomPrompt.trim()
      ? step.classroomPrompt.trim()
      : typeof step?.prompt === 'string' ? step.prompt.trim() : '';
    return {
      title: typeof step?.title === 'string' && step.title.trim() ? step.title.trim() : `环节 ${index + 1}`,
      duration: typeof step?.duration === 'string' && step.duration.trim() ? step.duration.trim() : (minutes ? `${minutes}分钟` : ''),
      ...(minutes ? { minutes } : {}),
      teacherGuide,
      content: teacherGuide,
      ...(classroomPrompt ? { classroomPrompt, prompt: classroomPrompt } : {}),
    };
  });
  return {
    ...plan,
    englishGoal,
    english: englishGoal,
    wellbeingGoal,
    wellbeing: wellbeingGoal,
    ...(coreMetaphor ? { coreMetaphor } : {}),
    ...(typeof plan.deliverable === 'string' && plan.deliverable.trim() ? { deliverable: plan.deliverable.trim() } : {}),
    materials,
    steps,
  };
}

export async function POST(request: NextRequest) {
  try {
    const { age, level, participants, themes, themeOther, vocabulary, grammar, melody, adjustmentRequest, currentLines, currentWords } = await request.json();
    const themeList = Array.isArray(themes) ? themes.filter(Boolean) : [];
    if (themeOther) themeList.push(themeOther);
    const separated = splitLanguageGoals(vocabulary, grammar);
    const themeText = resolveSongThemeText(themeList, separated.vocabulary, separated.grammar);
    const normalizedCurrentLines = Array.isArray(currentLines)
      ? currentLines.map((line: unknown) => typeof line === 'string' ? normalizeSongWritingBlanks(line) : line)
      : currentLines;
    const melodyReference = melodyReferences[melody] || '暂无专属案例，可根据该旋律的节奏、重复句式和副歌结构自由创编。';
    const melodyDocPath = melody && melody !== 'lessonPlan'
      ? (SONG_WRITING_WIKI_DOCS as Record<string, string>)[melody] || ''
      : '';
    const [wikiSpecDoc, wikiLessonPlanDoc] = await Promise.all([
      melodyDocPath ? loadWikiPage(melodyDocPath) : Promise.resolve(null),
      loadWikiPage(SONG_WRITING_WIKI_DOCS.lessonPlan),
    ]);
    const basePrompt = buildSongWritingUserPrompt({
      age,
      level,
      participants,
      themeText,
      vocabulary: separated.vocabulary,
      grammar: separated.grammar,
      melody,
      melodyReference,
      adjustmentRequest,
      currentLines: normalizedCurrentLines,
      currentWords,
      wikiSpecDoc,
      wikiLessonPlanDoc,
    });
    const isRevision = Boolean(adjustmentRequest?.trim() && Array.isArray(normalizedCurrentLines) && normalizedCurrentLines.length);
    const deadline = Date.now() + 300_000;
    const maxAttempts = 3;
    let data: any;
    let lastValidationIssues: string[] = [];
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const retryInstruction = attempt > 0
        ? isRevision
          ? `\n上一次候选结果未通过变化校验。第 ${attempt + 1} 次必须改写至少两行固定歌词，并逐项落实“${adjustmentRequest}”；禁止原样返回当前歌词。`
          : `\n上一次候选结果未通过质量校验（${lastValidationIssues.join('；')}）。第 ${attempt + 1} 次必须逐项修正以上问题，确保返回原创英文歌名与完整可唱的填词模板。`
        : '';
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) throw new Error('歌曲生成超时，请重试。');
      data = await generateJsonWithDeepSeek<any>(
        SONG_WRITING_SYSTEM_PROMPTS.join('\n\n'),
        basePrompt + retryInstruction,
        remainingMs,
      );
      const normalizedLines = Array.isArray(data?.lines)
        ? data.lines.map((line: unknown) => typeof line === 'string' ? normalizeSongWritingBlanks(line.trim()) : '')
        : [];
      if (isRevision) {
        const linesChanged = JSON.stringify(normalizedLines) !== JSON.stringify(normalizedCurrentLines);
        const blankCountChangedAsRequested = !adjustmentRequest?.includes('填空太多') || countBlanks(normalizedLines) < countBlanks(normalizedCurrentLines || []);
        const moreBlanksChangedAsRequested = !adjustmentRequest?.includes('填空太少') || countBlanks(normalizedLines) > countBlanks(normalizedCurrentLines || []);
        if (linesChanged && blankCountChangedAsRequested && moreBlanksChangedAsRequested) break;
      } else {
        const validation = validateSongWritingDraft({ ...data, lines: normalizedLines }, melody);
        if (validation.ok) break;
        lastValidationIssues = validation.issues;
      }
    }
    if (!Array.isArray(data?.lines) || !Array.isArray(data?.words) || !data?.activityPlan) throw new Error('大模型返回内容不完整');
    const normalizedLines = data.lines
      .filter((line: unknown): line is string => typeof line === 'string' && line.trim().length > 0)
      .map((line: string) => normalizeSongWritingBlanks(line.trim()));
    if (!normalizedLines.length) throw new Error('大模型返回内容不完整');
    if (isRevision && JSON.stringify(normalizedLines) === JSON.stringify(normalizedCurrentLines)) throw new Error('AI 未能生成有效变化，请重新尝试或补充更具体的调整要求');
    const rawWords = Array.from(new Set<string>(
      data.words
        .filter((word: unknown): word is string => typeof word === 'string')
        .map((word: string) => word.trim())
        .filter((word: string) => word.length > 0 && !/[\u4e00-\u9fff]/.test(word)),
    ));
    const adjustedLines = adjustmentRequest?.includes('填空太多') && Array.isArray(normalizedCurrentLines)
      ? enforceFewerBlanks(normalizedLines, rawWords, normalizedCurrentLines)
      : normalizedLines;
    const expectedLineCount = melody === 'Twinkle, Twinkle, Little Star' ? 6 : 8;
    const finalLines = adjustedLines.slice(0, expectedLineCount);
    const blankCount = countBlanks(finalLines);
    const words = rawWords.slice(0, Math.min(12, Math.max(blankCount + 2, blankCount + 3)));
    const title = isValidOriginalEnglishTitle(data.title, melody)
      ? data.title.trim().slice(0, 80)
      : fallbackEnglishTitle(words, finalLines, melody);
    const wordEmojis = Object.fromEntries(
      words.map((word: string) => {
        const generated = typeof data.wordEmojis?.[word] === 'string' ? data.wordEmojis[word].trim() : '';
        return [word, generated && generated !== '💬' ? generated : fallbackWordEmoji(word)];
      }),
    );
    const activityPlan = normalizeActivityPlan(data.activityPlan);
    return NextResponse.json({ success: true, data: { ...data, title, words, wordEmojis, lines: finalLines, activityPlan } });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : '歌曲生成失败' }, { status: 500 });
  }
}
