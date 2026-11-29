import { lessonText } from './lesson-design/lessonDesignUtils';

export const workflowSteps = [
  { key: 'map', title: '课程地图' },
  { key: 'lesson', title: '教案设计' },
  { key: 'ppt', title: 'PPT 课件' },
  // { key: 'reading', title: '阅读材料' },
];

export const phaseTemplates = [
  { key: 'engage', title: 'Engage', name: '引入' },
  { key: 'empower', title: 'Empower', name: '赋能' },
  { key: 'execute', title: 'Execute', name: '实践' },
  { key: 'elevate', title: 'Elevate', name: '升华' },
].map(phase => ({ ...phase, tone: phase.key, duration: '0分钟', steps: [] }));

export const coursePhasePalette = {
  engage: { tint: '#fae5dd', accent: '#9e5034' },
  empower: { tint: '#f6edcc', accent: '#806210' },
  execute: { tint: '#e2eef2', accent: '#326c81' },
  elevate: { tint: '#e5eddf', accent: '#506d39' },
};

export const readingTemplates = [
  {
    id: 'story-reader',
    title: 'Mission Story Reader',
    type: '绘本阅读',
    level: 'A2',
    pages: [
      {
        title: 'A New Mission',
        text: 'Today, we receive a special mission. We look, listen, and ask questions. Everyone has an important idea.',
        prompt: 'What is the mission? Circle the words that show action.',
      },
      {
        title: 'The Language Toolbox',
        text: 'We use our words to explain feelings, objects, and choices. When we speak clearly, our team can work better.',
        prompt: 'Underline one sentence you can use in class.',
      },
      {
        title: 'Show and Share',
        text: 'At the end, each team shares a creative work. We celebrate good ideas and kind feedback.',
        prompt: 'Write one praise for another team.',
      },
    ],
  },
  {
    id: 'vocab-cards',
    title: 'Vocabulary Mission Cards',
    type: '词汇学习',
    level: 'Starter',
    pages: [
      {
        title: 'Look and Say',
        text: 'Read the word. Match it with a picture. Then say a sentence with your partner.',
        prompt: 'Choose three words and draw quick icons.',
      },
      {
        title: 'Ask and Answer',
        text: 'Use the target sentence to ask your partner. Listen and check the answer.',
        prompt: 'Write your partner\u2019s answer.',
      },
    ],
  },
];

function extractFieldFromText(text, fieldName) {
  const regex = new RegExp(`"${fieldName}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`, 's');
  const match = text.match(regex);
  if (!match) return null;
  try {
    return JSON.parse('"' + match[1] + '"');
  } catch {
    return match[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
}

function translatePath(pathValue, isEn) {
  const pathMap = {
    'art': isEn ? 'Artistic Expression' : '艺术表达',
    'body': isEn ? 'Physical Exploration' : '体感探索',
    'music': isEn ? 'Musical Rhythm' : '音乐律动',
    'AI Auto Match': isEn ? 'AI Auto Match' : 'AI 自动匹配',
    '艺术表达': isEn ? 'Artistic Expression' : '艺术表达',
    '体感探索': isEn ? 'Physical Exploration' : '体感探索',
    '音乐律动': isEn ? 'Musical Rhythm' : '音乐律动',
    'AI 自动匹配': isEn ? 'AI Auto Match' : 'AI 自动匹配',
  };
  return pathMap[pathValue] || pathValue || '';
}

function translateLanguageSkill(skill, isEn) {
  const skillMap = {
    'listening': isEn ? 'Listening' : '听力理解',
    'speaking': isEn ? 'Speaking' : '口语表达',
    'reading': isEn ? 'Reading' : '阅读理解',
    'writing': isEn ? 'Writing' : '书面表达',
    'integrated': isEn ? 'Integrated Skills' : '综合能力',
    '听力理解': isEn ? 'Listening' : '听力理解',
    '口语表达': isEn ? 'Speaking' : '口语表达',
    '阅读理解': isEn ? 'Reading' : '阅读理解',
    '书面表达': isEn ? 'Writing' : '书面表达',
    '综合能力': isEn ? 'Integrated Skills' : '综合能力',
  };
  return skillMap[skill] || skill;
}

function translateLanguageSkills(skills, isEn) {
  if (!skills || !Array.isArray(skills)) {
    return [];
  }
  return skills.map(skill => translateLanguageSkill(skill, isEn));
}

function translateAge(ageValue, isEn) {
  const ageMap = {
    '3-6': '3-6',
    '3-6岁': '3-6',
    '7-9': '7-9',
    '7-9岁': '7-9',
    '9-12': '9-12',
    '9-12岁': '9-12',
  };
  return ageMap[ageValue] || ageValue || '—';
}

function translateDuration(durationValue, isEn) {
  const durationMap = {
    '40': '40 min',
    '40分钟': '40 min',
    '40 min': '40 min',
    '60': '60 min',
    '60分钟': '60 min',
    '60 min': '60 min',
    '120': '120 min',
    '120分钟': '120 min',
    '120 min': '120 min',
  };
  return durationMap[durationValue] || durationValue || '—';
}

function translateClassSize(classSizeValue, isEn) {
  const sizeMap = {
    '<=8': '<=8',
    '≤8': '<=8',
    '≤ 8人': '<=8',
    '9-15': '9-15',
    '9-15人': '9-15',
    '>=16': '>=16',
    '≥16': '>=16',
    '≥ 16人': '>=16',
  };
  return sizeMap[classSizeValue] || classSizeValue || '—';
}

export function buildCourseMap(course = {}) {
  let overview = course.courseOverview || {};
  const rawText = overview.text && typeof overview.text === 'string' ? overview.text : null;

  if (rawText) {
    try {
      overview = JSON.parse(rawText);
      overview = overview.courseOverview || overview;
    } catch {
      overview = {
        courseTitle: extractFieldFromText(rawText, 'courseTitle'),
        theme: extractFieldFromText(rawText, 'theme'),
        overallContext: extractFieldFromText(rawText, 'overallContext'),
        themeImagePrompt: extractFieldFromText(rawText, 'themeImagePrompt'),
        selGoals: extractFieldFromText(rawText, 'selGoals'),
        permaGoals: extractFieldFromText(rawText, 'permaGoals'),
        finalTask: extractFieldFromText(rawText, 'finalTask'),
        languageGoals: (() => {
          const vocab = extractFieldFromText(rawText, 'vocabulary');
          const gram = extractFieldFromText(rawText, 'grammar');
          return (vocab || gram) ? { vocabulary: vocab, grammar: gram } : null;
        })(),
      };
    }
  }
  const isEn = (course.language === 'en' || course.outputLanguage === 'English');
  const title = course.courseTitle || course.title || overview.courseTitle || '';
  const rawPath = course.experiencePath;
  const path = translatePath(rawPath, isEn);
  const vocabularies = lessonText(course.vocabularies).trim().split(/\n+/).filter(Boolean);
  const grammars = lessonText(course.grammars).trim();
  const languageSkills = translateLanguageSkills(course.languageSkills, isEn);

  return {
    title,
    path,
    age: translateAge(course.age, isEn),
    duration: translateDuration(course.duration, isEn),
    classSize: translateClassSize(course.classSize, isEn),
    storyline: lessonText(overview.overallContext).trim() || lessonText(course.storyContext).trim(),
    toolkit: overview.languageGoals
      ? [
          lessonText(overview.languageGoals.vocabulary).trim(),
          lessonText(overview.languageGoals.grammar).trim(),
        ].filter(Boolean).join('\n')
      : [
          vocabularies.length ? `Core Vocabulary: ${vocabularies.join(', ')}` : '',
          grammars ? `Core Sentence:\n${grammars}` : '',
          languageSkills.length ? (isEn ? `Skill Focus: ${languageSkills.join(', ')}` : `能力侧重：${languageSkills.join('、')}`) : '',
        ].filter(Boolean).join('\n'),
    keyOutcome: lessonText(overview.finalTask).trim() || lessonText(course.keyOutcome).trim(),
    growth: [overview.selGoals, overview.permaGoals].map(lessonText).filter(Boolean).join('\n'),
    experience: lessonText(overview.experience || overview.experiencePath || path).trim(),
    themeImageUrl: course.themeImageUrl || course.courseData?.themeImageUrl || course.course_data?.themeImageUrl || null,
    themeImagePrompt: overview.themeImagePrompt || null,
  };
}
