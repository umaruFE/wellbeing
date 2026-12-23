import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';

const requireApi = createRequire(new URL('../api/package.json', import.meta.url));
const ts = requireApi('typescript');
const promptSource = readFileSync(new URL('../api/src/prompts/song-writing.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(promptSource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const prompts = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

const songHtml = readFileSync(new URL('../public/workbench-v6/song.html', import.meta.url), 'utf8');
const backendSource = readFileSync(new URL('../public/workbench-v6/song-music-backend.js', import.meta.url), 'utf8');

function loadSongEnv() {
  const scripts = new Map(
    [...songHtml.matchAll(/<script\b[^>]*data-build-source="([^"]+)"[^>]*>([\s\S]*?)<\/script>/g)].map(m => [m[1], m[2]]),
  );
  const scope = vm.createContext({ URL, WB_WEB_SCOPE: 'test' });
  scope.window = scope;
  scope.globalThis = scope;
  for (const name of [
    'song/../language-goals.js',
    'song/../version-core.js',
    'song/word-illustrations.js',
    'song/model.js',
  ]) {
    vm.runInContext(scripts.get(name), scope);
  }
  const capturedRequests = [];
  scope.WBWorkbenchApi = {
    offline: false,
    readOnly: false,
    async request(path, options) {
      capturedRequests.push({ path, options });
      return {
        data: {
          title: options?.mockTitle ?? 'My Happy Animals',
          words: ['cat', 'dog', 'bird', 'fish', 'frog'],
          wordEmojis: { cat: '🐱', dog: '🐶', bird: '🐦', fish: '🐟', frog: '🐸' },
          lines: [
            'I like my ___ today,',
            'I see my ___ at play.',
            'My little friend is here,',
            'We sing a happy song,',
            'I like my ______ today,',
            'I see my ____ at play.',
          ],
          activityPlan: {
            englishGoal: 'Recognize and use cat, dog, bird in "I like my ______".',
            wellbeingGoal: 'Express affection for animal friends.',
            coreMetaphor: 'Every little friend brings joy to our song.',
            deliverable: 'A co-created animal song with percussion.',
            materials: ['Picture cards', 'Shaker'],
            steps: [
              { title: '环节一：感知热身', duration: '5分钟', teacherGuide: 'Show animal cards and warm up.', classroomPrompt: 'Who loves animals today?' },
            ],
          },
        },
      };
    },
  };
  vm.runInContext(backendSource, scope);
  return {
    model: scope.SongModel,
    backend: scope.WBSongMusicBackend,
    capturedRequests,
    appSource: scripts.get('song/app.js'),
  };
}

test('getLearnerLanguageRules matches Unicode en-dash ages and 英语启蒙 level accurately', () => {
  const r46 = prompts.getLearnerLanguageRules('4–6 岁', '英语启蒙');
  assert.match(r46, /具体概念和生活情境/);
  assert.match(r46, /按 Pre-A1/);
  assert.doesNotMatch(r46, /尊重青少年表达方式/);
  assert.doesNotMatch(r46, /按 B1-B2/);

  const r79 = prompts.getLearnerLanguageRules('7–9 岁', '初级');
  assert.match(r79, /家庭、学校、朋友/);
  assert.match(r79, /按 A1/);

  const r1012 = prompts.getLearnerLanguageRules('10–12 岁', '中级');
  assert.match(r1012, /自我认知、合作/);
  assert.match(r1012, /按 A2-B1/);

  const r1315 = prompts.getLearnerLanguageRules('13–15 岁', '高级');
  assert.match(r1315, /尊重青少年表达方式/);
  assert.match(r1315, /按 B1-B2/);
});

test('splitLanguageGoals, resolveSongThemeText, and blank normalization helpers', () => {
  assert.equal(prompts.normalizeSongWritingBlanks('I feel ___ and __ today.'), 'I feel ______ and ______ today.');

  const split = prompts.splitLanguageGoals('', 'cat；dog；bird；I like ...；情绪表达用句');
  assert.equal(split.vocabulary, 'cat，dog，bird');
  assert.equal(split.grammar, 'I like ...；情绪表达用句');

  const keepVocab = prompts.splitLanguageGoals('happy, sad', 'I feel ...');
  assert.equal(keepVocab.vocabulary, 'happy, sad');
  assert.equal(keepVocab.grammar, 'I feel ...');

  assert.equal(prompts.resolveSongThemeText([], 'cat, dog', 'I like ...'), '根据核心词汇与句型自然设定主题');
  assert.equal(prompts.resolveSongThemeText([], '', ''), '情绪表达');
  assert.equal(prompts.resolveSongThemeText(['动物朋友'], 'cat', ''), '动物朋友');
});

test('title validation and draft validation enforce original English titles and template structure', () => {
  assert.equal(prompts.isValidOriginalEnglishTitle('Twinkle, Twinkle, Little Star', 'Twinkle, Twinkle, Little Star'), false);
  assert.equal(prompts.isValidOriginalEnglishTitle('一闪一闪小星星', 'Twinkle, Twinkle, Little Star'), false);
  assert.equal(prompts.isValidOriginalEnglishTitle('Happy Little Star（一闪一闪）', 'Twinkle, Twinkle, Little Star'), false);
  assert.equal(prompts.isValidOriginalEnglishTitle('I Like My Cat', 'Twinkle, Twinkle, Little Star'), true);

  const fallback = prompts.fallbackEnglishTitle(['cat', 'dog'], ['I like my ______ today'], 'Twinkle, Twinkle, Little Star');
  assert.equal(prompts.isValidOriginalEnglishTitle(fallback, 'Twinkle, Twinkle, Little Star'), true);

  const badDraft = prompts.validateSongWritingDraft({
    title: 'Twinkle, Twinkle, Little Star',
    words: ['cat', '小狗'],
    lines: ['Line 1', 'Line 2', 'Line 3', 'Line 4', 'Different 5', 'Different 6'],
  }, 'Twinkle, Twinkle, Little Star');
  assert.equal(badDraft.ok, false);
  assert.ok(badDraft.issues.some(i => i.includes('title')));
  assert.ok(badDraft.issues.some(i => i.includes('填空数量')));
  assert.ok(badDraft.issues.some(i => i.includes('第 5 行')));

  const goodDraft = prompts.validateSongWritingDraft({
    title: 'My Pet Friends',
    words: ['cat', 'dog', 'bird', 'fish', 'frog'],
    lines: [
      'I like my ______ to play',
      'Come and sing a song with me',
      'See the ______ jump and play',
      'Happy little friends are we',
      'I like my ______ to play',
      'Come and sing a song with me',
    ],
  }, 'Twinkle, Twinkle, Little Star');
  assert.equal(goodDraft.ok, true, `Unexpected validation issues: ${goodDraft.issues.join('; ')}`);

  // Gold-standard examples for Edelweiss, You Are My Sunshine, Twinkle, If You're Happy
  assert.equal(prompts.validateSongWritingDraft({
    title: 'A Sky Inside',
    words: ['happy', 'sad', 'angry', 'tired', 'shy', 'excited', 'bored'],
    lines: [
      'Feelings come, feelings go',
      'I am ______, I will say',
      'Big and small, fast and slow',
      "When I'm ______ I sing a song",
      "Sometimes ______ and that's okay",
      'Tell me, are you ______ today?',
      'Feelings come, feelings go',
      'Every feeling, let it show',
    ],
  }, 'Edelweiss').ok, true);

  assert.equal(prompts.validateSongWritingDraft({
    title: 'Sky Inside Me',
    words: ['happy', 'excited', 'sad', 'angry', 'tired', 'bored', 'shy', 'calm'],
    lines: [
      'When I am ______, I want to sing.',
      'When I am ______, I want to sleep.',
      'When I feel ______, I close my eyes.',
      'Oh, my feelings change like the sky.',
      'When I am ______, I want to hide.',
      'When I am ______, I want to cry.',
      'When I feel ______, I breathe in deep.',
      'Oh, my feelings, mine to keep.',
    ],
  }, 'You Are My Sunshine').ok, true);

  assert.equal(prompts.validateSongWritingDraft({
    title: 'Treasure Box',
    words: ['ball', 'doll', 'boat', 'car', 'box', 'cap', 'map'],
    lines: [
      'I have a ______, I have two',
      'Do you have a ______? I do.',
      'Treasures, treasures, small and bright',
      'My ______ is here, come and see',
      'I have a ______, I have two',
      'Do you have a ______? I do.',
    ],
  }, 'Twinkle, Twinkle, Little Star').ok, true);

  assert.equal(prompts.validateSongWritingDraft({
    title: 'Show and Tell',
    words: ['ball', 'doll', 'boat', 'car', 'box', 'cap', 'map'],
    lines: [
      'Let me show you what I have',
      "Here's a ______",
      'Let me show you what I have',
      'A ______ too',
      'Let me show you what I have',
      'And I want to show my ______',
      'Let me show you what I have',
      'See my ______',
    ],
  }, "If You're Happy and You Know It").ok, true);

  // Reject pattern-copied question title, blank at line end on Edelweiss, syllable overflow, and unequal Happy condition lines
  const patternTitle = prompts.validateSongWritingDraft({
    title: 'How Do You Feel Today?',
    words: ['happy', 'sad', 'calm', 'brave'],
    lines: [
      'Feelings come, feelings go',
      'I am ______, I will say',
      'Big and small, fast and slow',
      'Tell me how you feel ______',
      'We can sing a song so bright',
      'Tell me, are you ______ today?',
      'Feelings come, feelings go',
      'Every feeling, let it show',
    ],
  }, 'Edelweiss');
  assert.equal(patternTitle.ok, false);
  assert.ok(patternTitle.issues.some(i => i.includes('画面感')));
  assert.ok(patternTitle.issues.some(i => i.includes('行末')));

  const overflow = prompts.estimateLineSyllables('I am walking along the beautiful river every morning today', 2);
  assert.ok(overflow > 12);

  const unequalHappy = prompts.validateSongWritingDraft({
    title: 'Show and Tell',
    words: ['ball', 'doll', 'boat', 'car', 'box'],
    lines: [
      'Let me show you what I have',
      "Here's a ______",
      'Different condition sentence here now',
      'A ______ too',
      'Let me show you what I have',
      'And I want to show my song',
      'Let me show you what I have',
      'See my ______',
    ],
  }, "If You're Happy and You Know It");
  assert.equal(unequalHappy.ok, false);
  assert.ok(unequalHappy.issues.some(i => i.includes('条件句完全一致')));

  // Verify wikiSpecDoc + wikiLessonPlanDoc injection
  const promptWithWiki = prompts.buildSongWritingUserPrompt({
    age: '7–9 岁',
    level: '初级',
    participants: '全班',
    themeText: '情绪表达',
    vocabulary: 'happy, sad',
    grammar: 'I feel ...',
    melody: 'Edelweiss',
    melodyReference: 'ref',
    wikiSpecDoc: '# Custom Wiki Edelweiss Spec',
    wikiLessonPlanDoc: '# Custom Wiki 5-Step Lesson Plan',
  });
  assert.match(promptWithWiki, /Wiki\.js 权威版本/);
  assert.match(promptWithWiki, /# Custom Wiki Edelweiss Spec/);
  assert.match(promptWithWiki, /# Custom Wiki 5-Step Lesson Plan/);
});

test('WBSongMusicBackend.composeSong splits goals, normalizes blanks, and rejects Chinese or melody titles', async () => {
  const { model, backend, capturedRequests } = loadSongEnv();
  let draft = model.emptyDraft();
  draft = model.updateSettings(draft, {
    age: '4–6 岁',
    level: '零基础',
    languageGoals: ['cat', 'dog', 'I like ...'],
  });
  draft.melodyId = 'twinkle';

  const result = await backend.composeSong(model, draft);
  assert.equal(capturedRequests[0].path, '/api/ai/generate-song-writing');
  assert.equal(capturedRequests[0].options.body.vocabulary, 'cat，dog');
  assert.equal(capturedRequests[0].options.body.grammar, 'I like ...');
  assert.equal(result.songTitle, 'My Happy Animals');
  assert.equal(result.lines[0].text, 'I like my ____ today,');
  assert.equal(result.lines[0].blanks.length, 1);
  assert.match(result.teachingPlan.english, /Recognize and use/);
  assert.match(result.teachingPlan.wellbeing, /核心隐喻：Every little friend brings joy to our song\./);
  assert.equal(result.teachingPlan.steps[0].minutes, 5);
  assert.equal(result.teachingPlan.steps[0].content, 'Show animal cards and warm up.');
  assert.equal(result.teachingPlan.steps[0].prompt, 'Who loves animals today?');

  const fallbackFromMelodyTitle = backend.hydrateSong(model, {
    id: 42,
    title: '歌曲编唱屋 2026-12-14',
    updated_at: '2026-12-14T00:00:00Z',
    created_at: '2026-12-14T00:00:00Z',
    work_data: {
      form: { melody: 'twinkle', age: '4–6 岁', level: '零基础' },
      draft: {
        title: '一闪一闪小星星',
        lines: ['I like my ______ today', 'Play with me today'],
        words: ['cat', 'dog'],
      },
    },
  }, 'server-song-42');
  assert.doesNotMatch(fallbackFromMelodyTitle.songTitle, /[\u4e00-\u9fff]|Twinkle/i);
});

test('packaged song.html enforces English song titles across model, co-create, singing, and player bars', () => {
  const { model, appSource } = loadSongEnv();
  const base = model.createDraft({ templateId: 'feelings' });

  // SongModel.songTitle rejects Chinese and falls back to English
  assert.doesNotMatch(model.songTitle({ ...base, songTitle: '一闪一闪小星星' }), /[\u4e00-\u9fff]/);
  assert.throws(() => model.updateSongTitle(base, '小星星之歌'), /请使用英文/);

  // SongModel.setSongLines normalizes 2+ underscore blanks
  const normalized = model.setSongLines(base, [{ text: 'I feel ___ today.' }]);
  assert.equal(normalized.lines[0].text, 'I feel ____ today.');
  assert.equal(normalized.lines[0].blanks.length, 1);

  // Co-create header/player and step-2 player render M.songTitle(d), never chineseTitle lookup
  const classroomPlayerMatch = appSource.match(/function classroomPlayerHTML[\s\S]*?return `<div/);
  assert.ok(classroomPlayerMatch);
  assert.match(classroomPlayerMatch[0], /M\.songTitle\(d\)/);
  assert.doesNotMatch(classroomPlayerMatch[0], /['"]chineseTitle['"]/);

  const playerMatch = appSource.match(/function playerHTML[\s\S]*?return `<div class="player/);
  assert.ok(playerMatch);
  assert.match(playerMatch[0], /M\.songTitle\(d\)/);
  assert.doesNotMatch(playerMatch[0], /['"]chineseTitle['"]/);
});

test('SongLyricTimeline aligns the four fixed songs accurately across intro, verses, outro, and fallback', async () => {
  const scripts = new Map(
    [...songHtml.matchAll(/<script\b[^>]*data-build-source="([^"]+)"[^>]*>([\s\S]*?)<\/script>/g)].map(m => [m[1], m[2]]),
  );
  const scope = vm.createContext({ URL, WB_WEB_SCOPE: 'test' });
  scope.window = scope;
  scope.globalThis = scope;
  for (const name of [
    'song/../language-goals.js',
    'song/../version-core.js',
    'song/word-illustrations.js',
    'song/model.js',
    'song/audio.js',
    'song/lyric-timeline.js',
  ]) {
    vm.runInContext(scripts.get(name), scope);
  }
  scope.WBWorkbenchApi = {
    offline: false,
    readOnly: false,
    async request(path) {
      assert.equal(path, '/api/song-library');
      return {
        data: [
          { id: 1, melody_type: 'Twinkle, Twinkle, Little Star', vocal_url: '/audio/twinkle-little-star.mp3', instrumental_url: '/audio/twinkle-little-star.mp3', lyrics: 'A\nB\nC\nD\nE\nF' },
          { id: 2, melody_type: 'Edelweiss', vocal_url: '/audio/edelweiss.mp3', instrumental_url: '/audio/edelweiss.mp3', lyrics: '1\n2\n3\n4\n5\n6\n7\n8' },
          { id: 3, melody_type: 'You Are My Sunshine', vocal_url: '/audio/you-are-my-sunshine.mp3', instrumental_url: '/audio/you-are-my-sunshine.mp3', lyrics: '1\n2\n3\n4\n5\n6\n7\n8' },
          { id: 4, melody_type: "If You're Happy and You Know It", vocal_url: '/audio/happy.mp3', instrumental_url: '/audio/happy.mp3', lyrics: '1\n2\n3\n4\n5\n6\n7\n8' },
        ],
      };
    },
  };
  vm.runInContext(backendSource, scope);

  const L = scope.SongLyricTimeline;
  const M = scope.SongModel;
  const A = scope.SongAudio;
  const B = scope.WBSongMusicBackend;

  // 1. Exact fixed timings for all four songs
  const twinkleTl = L.timelineFor({ melodyId: 'twinkle', lines: Array(6).fill({}) }, 35.76);
  assert.equal(twinkleTl.source, 'aligned');
  assert.deepEqual(Array.from(twinkleTl.starts), [2.77, 7.57, 12.37, 17.17, 21.97, 26.77]);
  assert.equal(L.indexAt(twinkleTl, 0), -1);
  assert.equal(L.indexAt(twinkleTl, 2.76), -1);
  assert.equal(L.indexAt(twinkleTl, 2.77), 0);
  assert.equal(L.indexAt(twinkleTl, 7.57), 1);
  assert.equal(L.indexAt(twinkleTl, 26.77), 5);
  assert.equal(L.indexAt(twinkleTl, 31.56), 5);
  assert.equal(L.indexAt(twinkleTl, 31.57), -1);

  const edelweissTl = L.timelineFor({ melodyId: 'edelweiss', lines: Array(8).fill({}) }, 73.67);
  assert.equal(edelweissTl.source, 'aligned');
  assert.deepEqual(Array.from(edelweissTl.starts), [8.94, 16.20, 23.44, 30.80, 38.20, 45.87, 53.54, 61.35]);
  assert.equal(L.indexAt(edelweissTl, 8.93), -1);
  assert.equal(L.indexAt(edelweissTl, 8.94), 0);
  assert.equal(L.indexAt(edelweissTl, 38.20), 4);
  assert.equal(L.indexAt(edelweissTl, 68.99), 7);
  assert.equal(L.indexAt(edelweissTl, 69.00), -1);

  const sunshineTl = L.timelineFor({ melodyId: 'sunshine', lines: Array(8).fill({}) }, 63.26);
  assert.equal(sunshineTl.source, 'aligned');
  assert.deepEqual(Array.from(sunshineTl.starts), [7.07, 13.05, 19.29, 25.55, 32.12, 38.02, 44.21, 50.35]);
  assert.equal(L.indexAt(sunshineTl, 7.06), -1);
  assert.equal(L.indexAt(sunshineTl, 7.07), 0);
  assert.equal(L.indexAt(sunshineTl, 32.12), 4);
  assert.equal(L.indexAt(sunshineTl, 56.99), 7);
  assert.equal(L.indexAt(sunshineTl, 57.00), -1);

  const happyTl = L.timelineFor({ melodyId: 'happy-clap', lines: Array(8).fill({}) }, 89.42);
  assert.equal(happyTl.source, 'aligned');
  assert.deepEqual(Array.from(happyTl.starts), [8.10, 10.10, 12.10, 14.10, 16.10, 18.10, 20.10, 22.10]);
  assert.equal(L.indexAt(happyTl, 8.09), -1);
  assert.equal(L.indexAt(happyTl, 8.10), 0);
  assert.equal(L.indexAt(happyTl, 24.10), 0);
  assert.equal(L.indexAt(happyTl, 38.10), 7);
  assert.equal(L.indexAt(happyTl, 40.10), 0);
  assert.equal(L.indexAt(happyTl, 72.10), 0);
  assert.equal(L.indexAt(happyTl, 88.09), 7);
  assert.equal(L.indexAt(happyTl, 88.10), -1);

  // 2. Offline synthesized twinkle (30s) preserves equal 5s divisions starting at 0
  const demoTwinkleTl = L.timelineFor({ melodyId: 'twinkle', lines: Array(6).fill({}) }, 30);
  assert.equal(demoTwinkleTl.source, 'demo');
  assert.deepEqual(Array.from(demoTwinkleTl.starts), [0, 5, 10, 15, 20, 25]);
  assert.equal(L.indexAt(demoTwinkleTl, 0), 0);

  // 3. Legacy 4-line sunshine cycles across both verses; custom line counts distribute within [firstStart, end]
  const sunshine4Tl = L.timelineFor({ melodyId: 'sunshine', lines: Array(4).fill({}) }, 63.26);
  assert.deepEqual(Array.from(sunshine4Tl.starts), [7.07, 13.05, 19.29, 25.55]);
  assert.equal(L.indexAt(sunshine4Tl, 19.29), 2);
  assert.equal(L.indexAt(sunshine4Tl, 32.12), 0);
  assert.equal(L.indexAt(sunshine4Tl, 50.35), 3);
  assert.equal(L.indexAt(sunshine4Tl, 57.00), -1);

  const customEdelTl = L.timelineFor({ melodyId: 'edelweiss', lines: Array(4).fill({}) }, 73.67);
  assert.equal(customEdelTl.starts[0], 8.94);
  assert.equal(customEdelTl.starts.length, 4);
  assert.ok(customEdelTl.starts[3] < 69.00);

  // 4. startAt, progressAt, and lineRange helpers
  assert.equal(L.startAt(happyTl, 2), 12.10);
  assert.equal(L.progressAt(happyTl, 5.0), null);
  const prog = L.progressAt(happyTl, 25.10);
  assert.equal(prog.index, 0);
  assert.equal(prog.start, 24.10);
  assert.equal(prog.end, 26.10);
  assert.ok(Math.abs(prog.progress - 0.5) < 1e-6);
  assert.deepEqual({ ...L.lineRange('twinkle', 5, 6, 35.76) }, { start: 26.77, end: 31.57 });

  // 5. loadMelodies exposes known durations and aligned lineRange boundaries
  await B.loadMelodies(M, A);
  assert.equal(A.duration('edelweiss'), 73.67);
  assert.equal(A.duration('sunshine'), 63.26);
  assert.equal(A.duration('happy-clap'), 89.42);
  assert.equal(A.duration('twinkle'), 35.76);
  assert.deepEqual({ ...A.lineRange('edelweiss', 0, 8) }, { start: 8.94, end: 16.20 });
  assert.deepEqual({ ...A.lineRange('sunshine', 7, 8) }, { start: 50.35, end: 57.00 });
  assert.deepEqual({ ...A.lineRange('happy-clap', 0, 8) }, { start: 8.10, end: 10.10 });
  assert.deepEqual({ ...A.lineRange('twinkle', 0, 6) }, { start: 2.77, end: 7.57 });

  // 6. Combined 8-line happy-clap lyrics use 4.00s per line across verses 1-5, while split 8-line keeps 2.00s
  const combinedHappyLines = [
    { text: "If you're happy and you know it, ____" },
    { text: "If you're happy and you know it, ____" },
    { text: "If you're happy and you know it, then your face will surely show it." },
    { text: "If you're happy and you know it, ____" },
    { text: "If you're happy and you know it, ____" },
    { text: "If you're happy and you know it, ____" },
    { text: "If you're happy and you know it, then your face will surely show it." },
    { text: "If you're happy and you know it, ____" },
  ];
  const combinedHappyTl = L.timelineFor({ melodyId: 'happy-clap', lines: combinedHappyLines }, 89.42);
  assert.equal(combinedHappyTl.source, 'aligned');
  assert.deepEqual(Array.from(combinedHappyTl.starts), [8.10, 12.10, 16.10, 20.10, 24.10, 28.10, 32.10, 36.10]);
  assert.equal(L.indexAt(combinedHappyTl, 8.09), -1);
  assert.equal(L.indexAt(combinedHappyTl, 8.10), 0);
  assert.equal(L.indexAt(combinedHappyTl, 12.10), 1);
  assert.equal(L.indexAt(combinedHappyTl, 36.10), 7);
  assert.equal(L.indexAt(combinedHappyTl, 40.10), 0);
  assert.equal(L.indexAt(combinedHappyTl, 68.10), 7);
  assert.equal(L.indexAt(combinedHappyTl, 72.10), 0);
  assert.equal(L.indexAt(combinedHappyTl, 84.10), 3);
  assert.equal(L.indexAt(combinedHappyTl, 88.10), -1);
  assert.deepEqual({ ...L.lineRange('happy-clap', 0, 8, 89.42, combinedHappyLines) }, { start: 8.10, end: 12.10 });

  const splitHappyLines = [
    { text: "If you're happy and you know it" },
    { text: "Clap your ____" },
    { text: "If you're happy and you know it" },
    { text: "Clap your ____" },
    { text: "If you're happy and you know it" },
    { text: "And you really want to ____" },
    { text: "If you're happy and you know it" },
    { text: "Clap your ____" },
  ];
  const splitHappyTl = L.timelineFor({ melodyId: 'happy-clap', lines: splitHappyLines }, 89.42);
  assert.deepEqual(Array.from(splitHappyTl.starts), [8.10, 10.10, 12.10, 14.10, 16.10, 18.10, 20.10, 22.10]);
});

test('packaged song.html omits spurious icons on plain lyric words and styles inline filled phrase cues', () => {
  const scripts = new Map(
    [...songHtml.matchAll(/<script\b[^>]*data-build-source="([^"]+)"[^>]*>([\s\S]*?)<\/script>/g)].map(m => [m[1], m[2]]),
  );
  const scope = vm.createContext({ URL, WB_WEB_SCOPE: 'test' });
  scope.window = scope;
  scope.globalThis = scope;
  vm.runInContext(scripts.get('song/activity-themes.js'), scope);

  const T = scope.SongActivityThemes;
  const plainHtml = T.textHTML("If you're happy and you know it, ");
  assert.doesNotMatch(plainHtml, /lyric-cue/);
  assert.doesNotMatch(plainHtml, /lyric-cue-picture/);
  assert.doesNotMatch(plainHtml, /data-symbol="sun"/);
  assert.match(plainHtml, /<span class="lyric-word">happy<\/span>/);

  const filledHtml = T.cueHTML('touch your eyes', {
    filled: true,
    pictureHTML: '<img src="/uploads/eyes.png" alt="" data-song-word-image data-word-text="touch your eyes">',
  });
  assert.match(filledHtml, /class="lyric-cue lyric-filled"/);
  assert.match(filledHtml, /<span class="lyric-cue-picture"><img src="\/uploads\/eyes\.png"/);
  assert.match(filledHtml, /<span class="lyric-cue-word">touch your eyes<\/span>/);

  const cueStyleMatch = songHtml.match(/<style data-song-cue-layout>([\s\S]*?)<\/style>/);
  assert.ok(cueStyleMatch, 'Expected <style data-song-cue-layout> in packaged song.html');
  assert.match(cueStyleMatch[1], /\.lyric-cue-picture\s*>\s*:is\(img,\s*svg,\s*\.lyric-hint-icon\)[\s\S]*object-fit:\s*contain/);
  assert.match(cueStyleMatch[1], /\.workspace-slot\.filled\s*\.lyric-cue\.lyric-filled[\s\S]*display:\s*inline-flex/);
  assert.match(cueStyleMatch[1], /:is\(\.scene-follow-copy,\s*\.whole-line strong,\s*\.scene-current-lyric\)\s*\.lyric-cue\.lyric-filled[\s\S]*display:\s*inline-flex/);

  const appSource = scripts.get('song/app.js');
  assert.match(appSource, /function singingHTML[\s\S]*data-has-instruments="\$\{d\.lines\.some\(l=>l\.instruments\?\.length\)\}"/);
  assert.match(appSource, /function singingHTML[\s\S]*data-line-instruments=/);
  assert.match(appSource, /function updateSingingLine[\s\S]*instruments\.dataset\.hasInstruments=/);
  assert.match(appSource, /function updateSingingLine[\s\S]*instruments\.dataset\.lineInstruments=/);

  assert.match(cueStyleMatch[1], /\.song-experience\.classroom-singing\s*\{[\s\S]*height:\s*100vh;[\s\S]*height:\s*100dvh;/);
  assert.match(cueStyleMatch[1], /\.scene-follow-instruments\[data-has-instruments="false"\]\s*\{[\s\S]*display:\s*none/);
  assert.match(cueStyleMatch[1], /\.song-experience\.classroom-singing\s*\.scene-stage\s*\{[\s\S]*min-height:\s*140px/);
  assert.match(cueStyleMatch[1], /@media\s*\(max-height:\s*780px\)/);
});

function songCasePage(songBackend) {
  const { model: M, appSource } = loadSongEnv();
  const actions = readFileSync(new URL('../workbench-ui/song/case-actions.js', import.meta.url), 'utf8');
  assert.ok(appSource.includes(actions.trim()));
  assert.match(appSource, /else if\(a==='copy'\)await addSongCase\(b\)/);
  const template = M.createDraft({templateId: 'feelings'});
  const values = new Map();
  const page = vm.createContext({
    M, songBackend, KEY:'works', LEGACY_KEY:'legacy', loaded:{}, items:[], dirty:false,
    ui:{page:'home',tab:'cases',query:'happy',filter:'all'},
    caseDraft:id => id === 'feelings' ? template : null,
    storage:{getItem:key=>values.get(key) ?? null, setItem:(key,value)=>values.set(key,value)},
    openDraft(copy) { page.draft=copy; page.ui.page='editor'; },
    queueAutoSave() { page.queued=true; },
    toast(message) { page.notice=message; },
    render() {},
    WBWorkbenchApi:{highlightWork(id) { page.highlighted=id; }},
  });
  page.window = page;
  vm.runInContext(actions, page);
  return { page, template, values, button:{dataset:{template:'feelings'}, setAttribute(){}, removeAttribute(){}} };
}

test('new song opens a fresh blank or an independent template draft and schedules autosave', () => {
  const {page, template} = songCasePage();
  page.newDraft('blank');
  assert.equal(page.draft.lines.length, 0);
  assert.equal(page.draft.sourceCaseId, undefined);
  assert.ok(page.dirty && page.queued);
  const blankId = page.draft.id;
  page.queued=false;
  page.newDraft('feelings');
  assert.ok(page.dirty && page.queued);
  assert.equal(page.draft.sourceCaseId, 'feelings');
  assert.notEqual(page.draft.id, blankId);
  assert.notEqual(page.draft.id, template.id);
  assert.notEqual(page.draft.lines[0], template.lines[0]);
});

test('song case addition waits for confirmation, retains search on failure and retries with one ID', async () => {
  const ids = [];
  let reject;
  const backend = {idForDraft(copy) {
    ids.push(copy.id);
    if (ids.length===1) return new Promise((_,fail)=>{ reject=fail; });
    return '42';
  }};
  const {page, button, values} = songCasePage(backend);
  const first = page.addSongCase(button);
  assert.ok(button.disabled);
  await page.addSongCase(button);
  assert.equal(ids.length, 1);
  reject(Error('连接中断'));
  await first;
  assert.equal(page.ui.page, 'home');
  assert.equal(page.ui.tab, 'cases');
  assert.equal(page.ui.query, 'happy');
  assert.equal(values.size, 0);
  assert.equal(page.draft, undefined);
  assert.equal(page.highlighted, undefined);
  assert.match(page.notice, /重试/);
  assert.equal(button.disabled, false);
  await page.addSongCase(button);
  assert.deepEqual(ids, [ids[0], ids[0]]);
  assert.equal(page.ui.tab, 'mine');
  assert.equal(page.ui.query, '');
  assert.equal(page.highlighted, ids[0]);
  assert.match(page.notice, /已加入/);
  assert.equal(JSON.parse(values.get('works')).items.length, 1);
  await page.addSongCase(button);
  assert.notEqual(ids[2],ids[0]);
  assert.equal(page.items.length, 2);
});

test('offline song addition handles storage failure and respects read-only collections', async () => {
  const {page, button} = songCasePage(null);
  const write = page.storage.setItem;
  page.storage.setItem = () => { throw Error('空间不足'); };
  await page.addSongCase(button);
  assert.equal(page.ui.tab, 'cases');
  assert.equal(page.items.length, 0);
  assert.match(page.notice, /空间不足/);
  page.storage.setItem=write;
  await page.addSongCase(button);
  assert.equal(page.items.length, 1);
  const readOnly = songCasePage({readOnly:true});
  await readOnly.page.addSongCase(readOnly.button);
  assert.match(readOnly.page.notice, /只读/);
  assert.equal(readOnly.values.size, 0);
});
