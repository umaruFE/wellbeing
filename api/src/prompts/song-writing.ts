export const SONG_WRITING_SYSTEM_PROMPTS = [
  'For the Word Bank, return a wordEmojis object in addition to words. Each key must exactly match one item in words, and each value must be one emoji that directly represents that word or phrase. Keep words as plain English text only: do not put emojis inside words, because the words are inserted into lyric blanks.',
  '你是儿童英语歌曲创编与幸福力教学专家。仅返回合法 JSON。歌词必须严格适配指定旋律的节奏、句长和副歌结构；词库只提供能够填入歌词 ______ 的单词或短语，不能使用无关词。',
] as const;

export const SONG_WRITING_WIKI_DOCS = {
  Edelweiss: 'wellbeing/docs/song-writing-edelweiss',
  'You Are My Sunshine': 'wellbeing/docs/song-writing-sunshine',
  'Twinkle, Twinkle, Little Star': 'wellbeing/docs/song-writing-twinkle',
  "If You're Happy and You Know It": 'wellbeing/docs/song-writing-if-youre-happy',
  lessonPlan: 'wellbeing/docs/song-writing-lesson-plan-spec',
} as const;

// 各旋律的详细歌词规范（来源于 api/src/md/audio/歌词规范*.md；Wiki.js 可运行时覆盖）
export const MELODY_RULES: Record<string, string> = {
  Edelweiss: `【旋律：Edelweiss · 硬约束与软空间】
原词音节对照（8 行独立单峰结构）：
- L1: Edelweiss, Edelweiss (3+3) → 3+3 对仗，轻柔定调
- L2: Every morning you greet me (~7) → 6-8 音节（含填空词），流动舒展
- L3: Small and white, clean and bright (3+3) → 3+3 对仗，与 L1 平行或呼应
- L4: You look happy to meet me (~7) → 6-8 音节（含填空词），与 L2 平行
- L5: Blossom of snow may you bloom and grow (~10) → 7-9 音节（含填空词），★旋律最高点/情感峰
- L6: Bloom and grow forever (~6) → 6-8 音节（含填空词），从高峰回落
- L7: Edelweiss, Edelweiss (3+3) → 3+3 回归 L1 结构，★点题句位置（固定不设空）
- L8: Bless my homeland forever (~7) → 7-8 音节，最终落定，★收束句位置（固定不设空）

规则要点：
- 固定 8 行；每行最多 1 个空格（______），空格总行数 2-4 行（建议 L2/L4/L5/L6）；空格绝不放在行末，保证尾词押韵
- 避免同一句式重复出现，L2/L4/L5/L6 每行句式应有变化；预留音节取 Word Bank 中位数
- 设计五步：先定歌名 & L7 点题句 → L8 收束句 → L5 高潮行 → L1+L3 对仗 → 分配空格并逐行验算音节

参考范例《A Sky Inside》：
L1: Feelings come, feelings go [固定 6]
L2: I am ______, I will say [固定 6 + 空≤2 = 8]
L3: Big and small, fast and slow [固定 6]
L4: When I'm ______ I sing a song [固定 5 + 空≤2 = 7]
L5: Sometimes ______ and that's okay [固定 5 + 空≤2 = 7] ★高潮
L6: Tell me, are you ______ today? [固定 6 + 空≤2 = 8]
L7: Feelings come, feelings go [固定 6 点题]
L8: Every feeling, let it show [固定 8 收束]`,

  "You Are My Sunshine": `【旋律：You Are My Sunshine · 硬约束与软空间】
原词音节对照（2 段 × 4 行 = 8 行双峰结构，每行中间必须有逗号形成“前半句—停顿—后半句”）：
- 第一段 L1: You're my sunshine, my only sunshine (~9) → 7-9 音节（含填空词），起句
- L2: You make me happy when skies are grey (~9) → 7-9 音节（含填空词），承接
- L3: You never know dear how much I love you (~10) → 7-9 音节（含填空词），第一段情感高点
- L4: Please don't take my sunshine away (~8) → 7-8 音节，★第一段点题句（固定不设空）
- 第二段 L5: The other night dear as I lay sleeping (~10) → 7-9 音节（含填空词），第二段起句
- L6: I dreamed I held you in my arms (~8) → 7-9 音节（含填空词），承接
- L7: But when I awoke dear I was mistaken (~11) → 7-9 音节（含填空词），★全曲情感最高点
- L8: So I hung my head and I cried (~8) → 7-8 音节，★第二段收束句（固定不设空）

规则要点：
- 固定 8 行（2×4 段落感），L1/L2/L3 与 L5/L6/L7 每行中间必须有逗号分隔
- 每行最多 1 个空格（______），空格放在前半句逗号前，后半句固定保证尾词自然押韵（绝不把空格放在行末）
- 默认每段 3 个空格共 6 个（L1/L2/L3 + L5/L6/L7）；若要求减少填空则每段 2 个共 4 个
- 前半句两段使用统一句型模板（如 "When I am ______" / "In the ______"），后半句动作或感受各不重复
- 设计流程：先定 L4 点题句 → L8 收束句 → 前半句统一模板 → 后半句动作 → 分配空格并逐行验算音节

参考范例《Sky Inside Me》：
L1: When I am ______, I want to sing. [固定 7 + 空≤2 = 9]
L2: When I am ______, I want to sleep. [固定 7 + 空≤2 = 9]
L3: When I feel ______, I close my eyes. [固定 7 + 空≤2 = 9]
L4: Oh, my feelings change like the sky. [固定 8 点题]
L5: When I am ______, I want to hide. [固定 7 + 空≤2 = 9]
L6: When I am ______, I want to cry. [固定 7 + 空≤2 = 9]
L7: When I feel ______, I breathe in deep. [固定 7 + 空≤2 = 9]
L8: Oh, my feelings, mine to keep. [固定 7 收束]`,

  'Twinkle, Twinkle, Little Star': `【旋律：Twinkle, Twinkle, Little Star · 硬约束与软空间】
原词音节对照（6 行 A-B-C-D-A-B 循环式，全曲节奏均匀、每行是完整短语无行内逗号停顿）：
- L1: Twinkle, twinkle, little star (7) → ~7 音节（含填空词），起句，承载核心意象
- L2: How I wonder what you are (7) → ~7 音节（含填空词），上扬疑问或号召，呼应 L1
- L3: Up above the world so high (7) → ~7 音节（含填空词），展开画面
- L4: Like a diamond in the sky (7) → ~7 音节（含填空词），回落收束第一轮画面
- L5: Twinkle, twinkle, little star (7) → ★必须与 L1 逐字完全相同
- L6: How I wonder what you are (7) → ★必须与 L2 逐字完全相同

规则要点：
- 固定 6 行 A-B-C-D-A-B 循环；每行 ~7 音节（6-8 音节最佳），无行内逗号停顿
- 每行最多 1 个空格（______），空格总行数 2-4 行；空格绝不放在行末，保证尾词押韵
- L1/L2 通常固定，若 L1/L2 设空则 L5/L6 对应位置必须完全一致；L1/L2 与 L3/L4 句式应有变化
- 设计流程：先定歌名 & L1 核心意象 → L2 号召/疑问 → L3-L4 展开画面 → 分配空格并逐行验算音节

参考范例《Treasure Box》：
L1: I have a ______, I have two, [固定 5 + 空≤1 = 6]
L2: Do you have a ______? I do. [固定 6 + 空≤1 = 7]
L3: Treasures, treasures, small and bright, [固定 7]
L4: My ______ is here, come and see. [固定 5 + 空≤1 = 6]
L5: I have a ______, I have two, [固定 5 + 空≤1 = 6]
L6: Do you have a ______? I do. [固定 6 + 空≤1 = 7]`,

  "If You're Happy and You Know It": `【旋律：If You're Happy and You Know It · 硬约束与软空间】
原词音节对照（8 行条件-动作交替，“呼—吸—呼—吸”互动结构）：
- L1: If you're happy and you know it (~9) → 条件句，~7-9 音节，按主题重写，★不设空格
- L2: Clap your hands (~3) → ★短动作句，固定 2 音节 + 空 ≤ 1 音节 = ~3 音节，★必含 1 个空格
- L3: If you're happy and you know it (~9) → ★与 L1 逐字完全相同
- L4: Clap your hands (~3) → ★短动作句，~3-4 音节，★必含 1 个空格
- L5: If you're happy and you know it (~9) → ★与 L1 逐字完全相同
- L6: And you really want to show it (~8) → 桥接句，~7-8 音节，可设 0-1 个空
- L7: If you're happy and you know it (~9) → ★与 L1 逐字完全相同
- L8: Clap your hands (~3) → ★短动作句，~3-4 音节，★必含 1 个空格

规则要点：
- 固定 8 行，L1/L3/L5/L7 必须逐字完全一致且不含空格；L2/L4/L8 为极短动作句，各含 1 个 ______（可位于短句末尾如 "Here's a ______" 或 "See my ______"，总长 ~3-4 音节，Word Bank 优先单音节词）
- 空格总行数 3-4 行（L2/L4/L8 必设 + L6 可选），每行最多 1 个空格；L2/L4/L8 句式可有变化
- 设计流程：先定主题和歌名 → L1 条件句（4 行一致）→ L2/L4/L8 短动作句 → L6 桥接句 → 逐行验算音节

参考范例《Show and Tell》：
L1: Let me show you what I have [固定 7]
L2: Here's a ______ [固定 2 + 空≤1 = 3]
L3: Let me show you what I have [固定 7]
L4: A ______ too [固定 2 + 空≤1 = 3]
L5: Let me show you what I have [固定 7]
L6: And I want to show my ______ [固定 6 + 空≤1 = 7]
L7: Let me show you what I have [固定 7]
L8: See my ______ [固定 2 + 空≤1 = 3]`,
};

export function getMelodyRules(melody: string): string {
  return MELODY_RULES[melody] || '';
}

export function getLearnerLanguageRules(age: string, level: string): string {
  const normalizedAge = String(age || '').replace(/[–—~～]/g, '-');
  let ageRules: string;
  if (/(?:3|4)\s*-\s*6|3到6|4到6/.test(normalizedAge)) {
    ageRules = '使用可看见、可表演的具体概念和生活情境；高频重复、动作指令和拟声表达优先；避免抽象隐喻，每个固定歌词片段尽量不超过 6 个英文单词。';
  } else if (/7\s*-\s*9|7到9/.test(normalizedAge)) {
    ageRules = '围绕家庭、学校、朋友、身体、自然和基本情绪；允许简单叙述与因果，但表达保持直白；每行只承载一个主要意思。';
  } else if (/10\s*-\s*12|10到12/.test(normalizedAge)) {
    ageRules = '可涉及自我认知、合作、成长和较丰富的情绪；允许清晰的比较、原因与结果以及容易理解的意象，但避免成人化说教。';
  } else {
    ageRules = '内容应尊重青少年表达方式，可讨论身份、关系、压力、选择和成长；避免幼儿化措辞，但仍须保持自然、可唱和符合课堂语境。';
  }

  let levelRules: string;
  if (/零基础|英语启蒙|启蒙/.test(level)) {
    levelRules = '按 Pre-A1：只用最常见的单词、固定短语和 I am/I like/I can/This is 等句型；通过重复适配旋律；全曲重点实义词约 3-5 个，Word Bank 只用单个词。';
  } else if (/初级/.test(level)) {
    levelRules = '按 A1：使用高频词、一般现在时、be 动词和 can 等简单结构；不使用复杂从句和低频抽象词；全曲重点实义词约 5-8 个，Word Bank 优先单个词。';
  } else if (/中级/.test(level)) {
    levelRules = '按 A2-B1：可使用 because/when/if 连接的简短复句、常见过去或将来表达和基础情绪词；全曲重点词约 8-12 个，避免罕见书面词。';
  } else {
    levelRules = '按 B1-B2：可使用较丰富的情绪词、意象和复合句，但避免生僻文学词与过长句；全曲重点词约 10-14 个，歌词仍应自然、清晰、易唱。';
  }

  return `【年龄 × 英文水平 · 最高优先级硬约束】
- 年龄要求（${age || '未指定'}）：${ageRules}
- 水平要求（${level || '未指定'}）：${levelRules}
- 两项要求必须同时满足；若发生冲突，以较简单的一项为准，不得为了押韵或凑音节提高语言难度
- 用户明确指定的核心词和句型必须保留；其余词汇必须匹配上述分级
- 返回前逐行检查词汇、语法、句长和主题成熟度，替换所有不符合所选年龄或水平的表达`;
}

export interface SongWritingPromptInput {
  age: string;
  level: string;
  participants: string;
  themeText: string;
  vocabulary: string;
  grammar: string;
  melody: string;
  melodyReference: string;
  adjustmentRequest?: string;
  currentLines?: string[];
  currentWords?: string[];
  wikiSpecDoc?: string | null;
  wikiLessonPlanDoc?: string | null;
}

export function buildSongWritingUserPrompt(input: SongWritingPromptInput) {
  const conditions = [
    `学生年龄=${input.age || '7-9岁'}`,
    `英文水平=${input.level || '初级（会字母和简单词）'}`,
    `参与人数=${input.participants || '未指定'}`,
    `幸福力主题=${input.themeText}`,
    `核心词汇=${input.vocabulary || '未指定，请根据主题和年龄自选适合的词汇'}`,
    `核心句型/语法=${input.grammar || '未指定，请根据主题和水平自选适合的句型'}`,
    `旋律=${input.melody}`,
    `本次具体调整需求=${input.adjustmentRequest || '无额外要求'}`,
  ];

  const rules = input.wikiSpecDoc?.trim()
    ? `## 旋律规范文档（Wiki.js 权威版本，与内置摘要冲突时以此文档为准）\n${input.wikiSpecDoc.trim()}`
    : getMelodyRules(input.melody);
  const lessonPlanSection = input.wikiLessonPlanDoc?.trim()
    ? `\n## 通用教案标准与框架（Wiki.js 权威版本）\n${input.wikiLessonPlanDoc.trim()}\n`
    : '';
  const learnerRules = getLearnerLanguageRules(input.age, input.level);
  const isRevision = Boolean(input.adjustmentRequest?.trim() && input.currentLines?.length);
  const currentBlankCount = (input.currentLines || []).reduce((total, line) => total + (line.match(/______/g) || []).length, 0);
  const requestedBlankTarget = input.adjustmentRequest?.includes('填空太多')
    ? Math.max(0, currentBlankCount - 2)
    : input.adjustmentRequest?.includes('填空太少')
      ? currentBlankCount + 1
      : null;
  const currentVersion = isRevision
    ? `\n当前版本（必须以此为基础做出可见修改）：\n歌词：\n${input.currentLines!.map((line, index) => `L${index + 1}: ${line}`).join('\n')}\nWord Bank：${(input.currentWords || []).join(', ') || '无'}\n`
    : '';
  const revisionRules = isRevision
    ? `\n本次是定向修订，不是重新随机创作。调整需求的优先级高于“建议空格位置/建议空格数量”，但仍须满足旋律、行数和音节硬约束。逐项落实用户要求：
- “核心语言点丢失”：必须让核心词汇和核心句型真实出现在固定歌词或可由 Word Bank 填入的空格中；如果核心词汇未填写，则优先保留当前 Word Bank 的关键词。
- “填空太多”：空格总数必须少于当前版本，并把被移除的空格补成完整歌词。本次当前版本有 ${currentBlankCount} 个空格，返回结果必须恰好有 ${requestedBlankTarget} 个。
- “填空太少”：空格总数必须多于当前版本。本次应返回 ${requestedBlankTarget ?? currentBlankCount + 1} 个空格。
- “词汇太难/太简单”：同步改写歌词与 Word Bank，而不只是替换词库。
- 指定某一行时，必须重点修改该行。
不要原样返回当前歌词；返回前自行核对调整是否产生可见变化。`
    : '';

  return `根据以下条件生成一首可课堂互动的英文歌曲与五步教案：\n${conditions.join('；\n')}。

${learnerRules}

${rules}
${lessonPlanSection}${currentVersion}${revisionRules}

旋律案例参考（仅用于借鉴节奏、句式和词库方向，绝不是照抄内容；请优先匹配本次语言目标与主题）：${input.melodyReference}

关键要求：
1. 歌名（title）必须是简短、有画面感或核心隐喻的原创英文歌名（2–6 个英文单词，Title Case，如 "A Sky Inside"、"Treasure Box"、"Show and Tell"、"At Our Table"、"Green In My Heart"）；严禁包含任何中文字符，严禁直接复用旋律原名（如 Twinkle, Twinkle, Little Star、You Are My Sunshine、Edelweiss、If You're Happy and You Know It），也不要直接照搬一句问句或目标句型（如 "How Do You Feel Today?"、"I Like My Cat"、"When I Feel Happy"）。
2. 歌词行数与音节必须严格适配上方旋律硬约束（Twinkle 固定 6 行且 L5=L1、L6=L2；Edelweiss / You Are My Sunshine / If You're Happy 固定 8 行，其中 If You're Happy 的 L1=L3=L5=L7 且不含空、L2/L4/L8 各为约 3 音节短动作句含 1 个空）。
3. 返回前逐行验算「固定音节数 + 空格数 × Word Bank 中位数音节数」，确保不超过旋律允许音节（最坏情况最多略超 1 音节）。
4. 填词模板设计要求：每个空格统一写成 6 个下划线 ______，每行最多 1 个空格；除 If You're Happy 的短动作句（L2/L4/L8）外，空格绝不放在行末以保证自然押韵；同一类空位对应的 Word Bank 词卡词性与语义相容，任意匹配词填入均自然通顺；words 只放纯英文单词或短语（禁止整句或无关凑数词）。
5. 教案（activityPlan）严格按《歌曲编唱屋 · 通用教案标准与框架》固定五步流程输出（15–25 分钟），突出「无标准答案（There's no wrong answer! This is YOUR song.）」、感官锚定配对、0.75x→1x 变速学唱与歌词核心隐喻收尾，每步包含中英双语教学引导语。

返回严格 JSON：{ "title":"原创英文歌名", "words":["可填入空格的纯英文词卡，数量=空格数+2-3个干扰词"], "wordEmojis":{"每个 words 中的原始单词":"对应单个 emoji，禁止统一使用 💬"}, "lines":["歌词行，含 ______ 标记空格"], "activityPlan":{"englishGoal":"能认读/说出/填入的具体英文目标","wellbeingGoal":"能识别/表达的幸福力目标及核心隐喻","coreMetaphor":"歌词核心隐喻句","deliverable":"本课可见可听产出物","materials":["材料"],"steps":[{"title":"环节一：感知热身","duration":"5分钟","minutes":5,"teacherGuide":"中文操作要点与观察提示 + 含动作标注的课堂流程","classroomPrompt":"可直接读出的英文课堂引导语"},{"title":"环节二：歌曲创编","duration":"8分钟","minutes":8,"teacherGuide":"含熟悉旋律、理解结构、集体填词与不纠正孩子选择的开放引导","classroomPrompt":"英文课堂提问，包含 There is no wrong answer!"},{"title":"环节三：学唱练习","duration":"5分钟","minutes":5,"teacherGuide":"0.75x 慢速 echo 跟唱到 1x 提速齐唱与 TPR 动作","classroomPrompt":"英文跟唱指令"},{"title":"环节四：完整演出","duration":"3分钟","minutes":3,"teacherGuide":"分配乐器、演奏信号与 1x/1.25x 合唱表演","classroomPrompt":"英文演出指令"},{"title":"环节五：主题收尾","duration":"2分钟","minutes":2,"teacherGuide":"一句话分享与引用核心隐喻句总结仪式","classroomPrompt":"英文收尾提问与仪式用语"}]}}。wordEmojis 必须覆盖 words 每一项且键名完全一致。`;
}

const STANDARD_MELODY_NAMES = new Set([
  'twinkletwinklelittlestar',
  'youaremysunshine',
  'edelweiss',
  'ifyourehappyandyouknowit',
]);

function normalizeTitleComparison(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function normalizeLineComparison(value: string): string {
  return value
    .toLowerCase()
    .replace(/______/g, '__blank__')
    .replace(/[.,!?;:'"’‘，。！？；：]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeSongWritingBlanks(line: string): string {
  return String(line || '').replace(/_{2,}/g, '______');
}

export function splitLanguageGoals(vocabulary?: string, grammar?: string): { vocabulary: string; grammar: string } {
  const vocabRaw = typeof vocabulary === 'string' ? vocabulary.trim() : '';
  const grammarRaw = typeof grammar === 'string' ? grammar.trim() : '';
  if (vocabRaw || !grammarRaw) {
    return { vocabulary: vocabRaw, grammar: grammarRaw };
  }
  const items = grammarRaw.split(/[;；\n]+/).map(item => item.trim()).filter(Boolean);
  const vocabItems: string[] = [];
  const patternItems: string[] = [];
  for (const item of items) {
    const hasPatternPlaceholder = /\.\.\.|…|_{2,}/.test(item);
    const hasCjk = /[\u4e00-\u9fff]/.test(item);
    const words = item.split(/\s+/).filter(Boolean);
    const hasSentencePunct = /[?!.。？!]/.test(item) && words.length >= 3;
    if (!hasPatternPlaceholder && !hasCjk && !hasSentencePunct && /[A-Za-z]/.test(item) && words.length <= 3) {
      vocabItems.push(item);
    } else {
      patternItems.push(item);
    }
  }
  return {
    vocabulary: vocabItems.join('，'),
    grammar: patternItems.join('；'),
  };
}

export function resolveSongThemeText(themeList: string[], vocabulary: string, grammar: string): string {
  const cleanedThemes = themeList.map(item => String(item || '').trim()).filter(Boolean);
  if (cleanedThemes.length) return cleanedThemes.join('、');
  if (vocabulary.trim() || grammar.trim()) return '根据核心词汇与句型自然设定主题';
  return '情绪表达';
}

export function isValidOriginalEnglishTitle(title: unknown, melody?: string): title is string {
  if (typeof title !== 'string') return false;
  const trimmed = title.trim();
  if (!trimmed || trimmed.length > 80) return false;
  if (!/[A-Za-z]/.test(trimmed) || /[\u4e00-\u9fff]/.test(trimmed)) return false;
  const normalized = normalizeTitleComparison(trimmed);
  if (!normalized || STANDARD_MELODY_NAMES.has(normalized)) return false;
  if (melody && normalizeTitleComparison(melody) === normalized) return false;
  return true;
}

export function fallbackEnglishTitle(words: string[], lines: string[], melody?: string): string {
  const candidates: string[] = [];
  const cleanWord = words
    .map(w => String(w || '').trim())
    .find(w => /^[A-Za-z][A-Za-z '-]{0,24}$/.test(w) && !/[\u4e00-\u9fff]/.test(w));
  if (cleanWord) {
    const cap = cleanWord.replace(/\b[a-z]/g, ch => ch.toUpperCase());
    candidates.push(`Sing With ${cap}`, `My ${cap} Song`, `Our ${cap} Day`);
  }
  const content = `${lines.join(' ')} ${words.join(' ')}`;
  if (/\b(cat|dog|bird|duck|frog|rabbit|fox|animal)\b/i.test(content)) candidates.push('Hello, Animal Friends');
  if (/\b(happy|calm|brave|sad|feel|smile)\b/i.test(content)) candidates.push('Feel the Happy Beat');
  candidates.push('Our Happy Song', 'Happy Classroom Song', 'Sing Together Today');
  for (const candidate of candidates) {
    if (isValidOriginalEnglishTitle(candidate, melody)) return candidate.slice(0, 80);
  }
  return 'Happy Classroom Song';
}

const SPECIAL_SYLLABLES: Record<string, number> = {
  im: 1, youre: 1, were: 1, theyre: 1, hes: 1, shes: 1, its: 1, thats: 1,
  whats: 1, theres: 1, heres: 1, lets: 1, dont: 1, cant: 1, wont: 1,
  arent: 1, isnt: 2, didnt: 2, doesnt: 2, ill: 1, well: 1, youll: 1,
  ive: 1, weve: 1, youve: 1, id: 1, wed: 1, youd: 1,
  every: 2, evening: 2, little: 2, people: 2, apple: 2, table: 2, twinkle: 2,
  edelweiss: 3, forever: 3, together: 3, diamond: 2, wonder: 2, happy: 2,
  excited: 3, favorite: 2, favourite: 2, family: 3, animal: 3, animals: 3,
  different: 2, chocolate: 2, camera: 2, smile: 1, breathe: 1, share: 1,
  shine: 1, breeze: 1, close: 1, voice: 1, noise: 1, peace: 1, heart: 1,
  eyes: 1, blue: 1, true: 1, quiet: 2, create: 2, lion: 2, giant: 2,
  tired: 1, fire: 2, hour: 1, our: 1, flower: 2, flowers: 2, shower: 2,
  orange: 2, elephant: 3, butterfly: 3, beautiful: 3, feelings: 2,
};

export function countWordSyllables(rawWord: string): number {
  const key = String(rawWord || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!key) return 0;
  if (Object.hasOwn(SPECIAL_SYLLABLES, key)) return SPECIAL_SYLLABLES[key];
  let base = key;
  if (base.length > 3 && base.endsWith('ed') && !/[td]ed$/.test(base)) {
    base = base.slice(0, -2);
  } else if (base.length > 3 && base.endsWith('es') && !/(?:s|x|z|sh|ch|ge|ce)es$/.test(base)) {
    base = base.slice(0, -2);
  }
  if (base.length > 2 && base.endsWith('e') && !/[^aeiou]le$/.test(base) && !/[aeiou]e$/.test(base)) {
    base = base.slice(0, -1);
  }
  return Math.max(1, (base.match(/[aeiouy]+/g) || []).length);
}

export function estimateLineSyllables(line: string, blankSyllables = 2): number {
  const normalized = normalizeSongWritingBlanks(String(line || '').trim());
  const blanks = (normalized.match(/______/g) || []).length;
  const fixedText = normalized.replace(/______/g, ' ');
  const fixedWords = fixedText.match(/[A-Za-z]+(?:['’][A-Za-z]+)*/g) || [];
  const fixedCount = fixedWords.reduce((sum, word) => sum + countWordSyllables(word), 0);
  return fixedCount + blanks * blankSyllables;
}

function medianWordSyllables(words: string[], fallback = 2): number {
  const counts = words
    .map(w => String(w || '').trim().split(/\s+/).reduce((s, part) => s + countWordSyllables(part), 0))
    .filter(n => n > 0)
    .sort((a, b) => a - b);
  if (!counts.length) return fallback;
  const mid = counts[Math.floor(counts.length / 2)];
  return Math.max(1, Math.min(2, mid));
}

function hasBlankAtLineEnd(line: string): boolean {
  return /______\s*[.,!?;:'"’”)\]]*$/.test(line.trim());
}

function isPatternCopiedTitle(title: string): boolean {
  const trimmed = title.trim();
  return /\?$/.test(trimmed)
    || /^(how do you|do you have|when i am|when i feel|i feel |i like |i have |i can )/i.test(trimmed);
}

export function validateSongWritingDraft(
  data: { title?: unknown; lines?: unknown; words?: unknown } | null | undefined,
  melody?: string,
): { ok: boolean; issues: string[] } {
  const issues: string[] = [];
  if (!isValidOriginalEnglishTitle(data?.title, melody)) {
    issues.push('title 必须是原创英文歌名（不可包含中文，也不可与所选旋律名称相同）');
  } else if (isPatternCopiedTitle(data.title)) {
    issues.push('title 应为有画面感或核心隐喻的英文歌名（如 A Sky Inside、Treasure Box），不要直接照搬问句或“I feel / I like / When I ...”目标句型');
  }
  const rawLines = Array.isArray(data?.lines)
    ? data.lines.filter((line): line is string => typeof line === 'string' && line.trim().length > 0)
    : [];
  const lines = rawLines.map(line => normalizeSongWritingBlanks(line.trim()));
  const expectedCount =
    melody === 'Twinkle, Twinkle, Little Star' ? 6
      : melody === 'Edelweiss' || melody === 'You Are My Sunshine' || melody === "If You're Happy and You Know It" ? 8
        : null;
  if (expectedCount !== null && lines.length !== expectedCount) {
    issues.push(`lines 必须恰好包含 ${expectedCount} 行（当前 ${lines.length} 行）`);
  } else if (expectedCount === null && (lines.length < 4 || lines.length > 8)) {
    issues.push(`lines 行数应为 4–8 行（当前 ${lines.length} 行）`);
  }

  lines.forEach((line, idx) => {
    const lineBlanks = (line.match(/______/g) || []).length;
    if (lineBlanks > 1) {
      issues.push(`L${idx + 1} 包含 ${lineBlanks} 个空格，每行最多只能有 1 个 ______`);
    }
    const allowEndBlank = melody === "If You're Happy and You Know It" && [1, 3, 5, 7].includes(idx);
    if (lineBlanks > 0 && !allowEndBlank && hasBlankAtLineEnd(line)) {
      issues.push(`L${idx + 1} 不应把空格放在行末，请在 ______ 后保留固定尾词以保证押韵与节奏`);
    }
  });

  const blankCount = lines.reduce((sum, line) => sum + (line.match(/______/g) || []).length, 0);
  if (blankCount < 2) {
    issues.push(`歌词中的 ______ 填空数量过少（当前 ${blankCount} 处，至少需要 2 处）`);
  }

  const rawWords = Array.isArray(data?.words)
    ? data.words.filter((w): w is string => typeof w === 'string' && w.trim().length > 0 && !/[\u4e00-\u9fff]/.test(w))
    : [];
  const minWords = Math.min(4, blankCount + 2);
  if (rawWords.length < minWords) {
    issues.push(`words 英文词卡数量不足（当前 ${rawWords.length} 个，至少需要 ${minWords} 个）`);
  }

  const blankSyl = medianWordSyllables(rawWords, melody === "If You're Happy and You Know It" ? 1 : 2);
  const checkBounds = (idx: number, min: number, max: number) => {
    if (!lines[idx]) return;
    const syl = estimateLineSyllables(lines[idx], blankSyl);
    if (syl < min || syl > max) {
      issues.push(`L${idx + 1} 估算音节数为 ${syl}，超出该位置允许范围（${min}–${max} 音节）`);
    }
  };

  if (melody === 'Twinkle, Twinkle, Little Star' && lines.length === 6) {
    const distinctTwinkleBlanks = lines.slice(0, 4).reduce((sum, line) => sum + (line.match(/______/g) || []).length, 0);
    if (distinctTwinkleBlanks < 2 || distinctTwinkleBlanks > 4) {
      issues.push(`Twinkle 旋律前四行独立空格数为 ${distinctTwinkleBlanks}，应为 2–4 处`);
    }
    if (normalizeLineComparison(lines[4]) !== normalizeLineComparison(lines[0])) {
      issues.push('Twinkle 旋律要求第 5 行与第 1 行完全一致');
    }
    if (normalizeLineComparison(lines[5]) !== normalizeLineComparison(lines[1])) {
      issues.push('Twinkle 旋律要求第 6 行与第 2 行完全一致');
    }
    for (let i = 0; i < 6; i++) checkBounds(i, 5, 9);
  } else if (melody === 'Edelweiss' && lines.length === 8) {
    if (blankCount > 5) issues.push(`Edelweiss 旋律空格总数为 ${blankCount}，建议控制在 2–4 处`);
    if (/______/.test(lines[6])) issues.push('Edelweiss 旋律 L7 点题句应固定不设空格');
    if (/______/.test(lines[7])) issues.push('Edelweiss 旋律 L8 收束句应固定不设空格');
    [0, 2, 6].forEach(i => checkBounds(i, 4, 8));
    [1, 3, 5, 7].forEach(i => checkBounds(i, 5, 10));
    checkBounds(4, 6, 11);
  } else if (melody === 'You Are My Sunshine' && lines.length === 8) {
    if (blankCount < 4 || blankCount > 6) issues.push(`You Are My Sunshine 旋律空格总数为 ${blankCount}，应为 4–6 处`);
    if (/______/.test(lines[3])) issues.push('You Are My Sunshine 旋律 L4 第一段点题句应固定不设空格');
    if (/______/.test(lines[7])) issues.push('You Are My Sunshine 旋律 L8 第二段收束句应固定不设空格');
    [0, 1, 2, 4, 5, 6].forEach(i => {
      checkBounds(i, 6, 11);
      if (!lines[i].includes(',') && !lines[i].includes('，')) {
        issues.push(`You Are My Sunshine 旋律 L${i + 1} 需要行内逗号停顿（前半句，后半句）`);
      }
    });
    [3, 7].forEach(i => checkBounds(i, 6, 10));
  } else if (melody === "If You're Happy and You Know It" && lines.length === 8) {
    if (blankCount < 3 || blankCount > 4) issues.push(`If You're Happy 旋律空格总数为 ${blankCount}，应为 3–4 处`);
    const condNorm = normalizeLineComparison(lines[0]);
    for (const idx of [0, 2, 4, 6]) {
      if (/______/.test(lines[idx])) issues.push(`If You're Happy 旋律条件句 L${idx + 1} 不设空格`);
      if (idx > 0 && normalizeLineComparison(lines[idx]) !== condNorm) {
        issues.push(`If You're Happy 旋律要求 L1/L3/L5/L7 条件句完全一致（L${idx + 1} 与 L1 不符）`);
      }
      checkBounds(idx, 6, 11);
    }
    for (const idx of [1, 3, 7]) {
      if (!/______/.test(lines[idx])) issues.push(`If You're Happy 旋律动作句 L${idx + 1} 必须包含 1 个空格`);
      checkBounds(idx, 2, 5);
    }
    checkBounds(5, 6, 10);
  }

  return { ok: issues.length === 0, issues };
}

// 单行歌词重新生成
export interface SongWritingLinePromptInput {
  age: string;
  level: string;
  melody: string;
  themeText: string;
  vocabulary: string;
  grammar: string;
  lines: string[];
  regenerateIndex: number;
  melodyReference: string;
  adjustmentRequest?: string;
  wikiSpecDoc?: string | null;
}

export function buildSongWritingLinePrompt(input: SongWritingLinePromptInput) {
  const rules = input.wikiSpecDoc?.trim()
    ? `## 旋律规范文档（Wiki.js 权威版本，与内置摘要冲突时以此文档为准）\n${input.wikiSpecDoc.trim()}`
    : getMelodyRules(input.melody);
  const learnerRules = getLearnerLanguageRules(input.age, input.level);
  const currentLines = input.lines.map((line, i) => `L${i + 1}: ${line}`).join('\n');

  return `你是儿童英语歌曲创编专家。以下是一首基于「${input.melody}」旋律的英文歌曲，请仅重新生成第 L${input.regenerateIndex + 1} 行歌词，其余行保持不变。

主题：${input.themeText}
学生年龄：${input.age}
英文水平：${input.level}
核心词汇：${input.vocabulary || '未指定'}
核心句型：${input.grammar || '未指定'}
本次具体调整需求：${input.adjustmentRequest || '无额外要求'}

${learnerRules}

${rules}

当前完整歌词：
${currentLines}

请重新生成 L${input.regenerateIndex + 1}，要求：
1. 严格遵循该行在旋律约束中的音节数和结构要求
2. 保持与其他行的语义连贯和押韵
3. 如果该行原本含 ______ 填空标记，新歌词也必须保留空格
4. 如果该行原本不含空格，新歌词也不应添加空格

返回严格 JSON：{ "line": "重新生成的歌词行" }`;
}
