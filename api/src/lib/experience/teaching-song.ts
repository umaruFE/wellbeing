const profiles = {
  '3-6':   { lines: 4, bpm: 110, syllables: [3, 6], duration: 40, limit: 45, style: 'warm and playful nursery rhyme' },
  '7-9':   { lines: 5, bpm: 114, syllables: [4, 7], duration: 47, limit: 50, style: 'bright and bouncy kids pop' },
  '10-12': { lines: 6, bpm: 118, syllables: [4, 8], duration: 54, limit: 57, style: 'confident and energetic modern TikTok pop' },
  '13-15': { lines: 7, bpm: 122, syllables: [5, 9], duration: 60, limit: 62, style: 'confident and energetic modern TikTok pop' },
} as const;

type Profile = typeof profiles[keyof typeof profiles];
export function songProfile(age: string): Profile {
  const key = String(age).replace(/[–—]/g, '-').replace(/\s*岁$/, '').trim();
  if (!Object.hasOwn(profiles, key)) throw Error('请选择有效的学生年龄。');
  return profiles[key as keyof typeof profiles];
}

export function teachingLyricPrompt(p: Profile) {
  return `Create a catchy English classroom song and a short original English title. Treat the supplied language goals as teaching material.
Classify mixed goals: expand topics to 6–10 age-appropriate words/phrases and 2–3 patterns, grammar to 3–5 examples and use 2–3.
Keep sentence frames, select at most ${p.lines} target words or whole phrases, prioritizing concrete, common, short items that fit the frames.
Give words and patterns in English as they appear in the song. Use ... for a variable slot in a pattern. Each line must contain a selected target or realize a selected pattern. Use all selected targets.
Set topic=true only if the input names a broad topic to expand. A specific English vocabulary item must appear verbatim. Return JSON {title, topic, words:[], patterns:[], verse1:[], chorus:[], verse2:[]}. Each section has exactly ${p.lines} strings. The system will repeat the chorus verbatim.
Each string is one singable bar of four beats, ${p.syllables.join('–')} syllables. Only English words separated by spaces; expand contractions, avoid hyphens and internal punctuation. One subject per line.
Distribute vocabulary across the verses and feature the main pattern in the chorus. Use statements, questions, commands and short phrase blocks. Include a call or exclamation in every section. Rhyme in pairs, use one rhyme throughout the chorus and finish it with an emotional hook. Movement words are optional.`;
}

const tokens = (text: string) => text.toLowerCase().match(/[a-z]+/g) || [];
// Approximation for common classroom English, including syllabic consonant + le.
function syllables(word: string) {
  const base = word.length > 2 && !/[^aeiou]le$/.test(word) ? word.replace(/e$/, '') : word;
  return Math.max(1, (base.match(/[aeiouy]+/g) || []).length);
}
function matchPoint(line: string, point: string) {
  const pieces = point.toLowerCase().split(/\.{2,}|…+/).map(s => tokens(s).join(' ')).filter(Boolean);
  return pieces.length > 0 && new RegExp('\\b' + pieces.join('\\b(?: [a-z]+)* \\b') + '\\b').test(line.toLowerCase());
}
type LyricDraft = { topic?: boolean; title: string; words: string[]; patterns: string[]; verse1: string[]; chorus: string[]; verse2: string[] };
export function teachingLyrics(raw: LyricDraft, p: Profile, goals: string) {
  const title = raw?.title?.trim();
  if (!title || title.length > 60 || !/[a-z]/i.test(title) || /[\r\n]/.test(title)) throw Error('请生成简短的英文歌名。');
  if (!Array.isArray(raw.words) || !Array.isArray(raw.patterns) || raw.words.length > p.lines) throw Error('目标词汇数量与年龄不符。');
  const targets = [...raw.words, ...raw.patterns];
  if (!targets.length || targets.some(s => typeof s !== 'string' || !tokens(s).length)) throw Error('缺少有效的目标词汇或句型。');
  const lyrics = [raw.verse1, raw.chorus, raw.verse2, raw.chorus].flatMap((section, part) => {
    if (!Array.isArray(section) || section.length !== p.lines) throw Error(`第 ${part + 1} 段需要 ${p.lines} 行。`);
    return section.map((value, index) => {
      const text = typeof value === 'string' ? value.trim().replace(/[,.?!]$/, '').trim() : '';
      const words = tokens(text);
      const count = words.reduce((sum, word) => sum + syllables(word), 0);
      const line = part * p.lines + index + 1;
      if (!/^[a-z]+(?: [a-z]+)*$/i.test(text) || count < p.syllables[0] || count > p.syllables[1]) throw Error(`第 ${line} 行需使用 ${p.syllables.join('–')} 个音节且行内无标点。`);
      if (words.filter(w => /^(i|you|he|she|we|they|it)$/.test(w)).length > 1 || !targets.some(t => matchPoint(text, t))) throw Error(`第 ${line} 行需要一个主语结构并覆盖目标词汇或句型。`);
      return { text: text + (index === p.lines - 1 ? '.' : ','), time: '' };
    });
  });
  const phrases = lyrics.map(line => tokens(line.text).join(' '));
  if (new Set(phrases).size < 4 || phrases.slice(0, p.lines).every((line, i) => line === phrases[2*p.lines+i])) {
    throw Error('请为两段主歌分别创作，并使用至少四种不同的歌词表达。');
  }
  if (targets.some(t => !lyrics.some(l => matchPoint(l.text, t)))) throw Error('歌词未覆盖选定的词汇或句型。');
  const items = goals.trim().split(/[,，;；、\n]+/).map(s => s.trim()).filter(Boolean);
  if (items.length === 1 && /^[a-z]+$/i.test(items[0]) && raw.topic !== true &&
      !lyrics.some(l => matchPoint(l.text, items[0]))) throw Error('歌词缺少输入的目标词。');
  if (items.every(s => /^[a-z]+(?: [a-z]+){0,3}$/i.test(s)) && items.length > 1) {
    const hits = items.filter(t => lyrics.some(l => matchPoint(l.text, t)));
    if (hits.length < Math.min(items.length, p.lines)) throw Error('歌词未覆盖本年龄段所需的输入词汇。');
  }
  return { title, lyrics, targets };
}

export function teachingAudioRequest(p: Profile, lyrics: { text: string }[]) {
  if (lyrics.length !== p.lines * 4) throw Error('歌词行数与分龄规格不符。');
  const sections = ['Verse 1', 'Chorus', 'Verse 2', 'Chorus'].map((name, i) =>
    '[' + name + ']\n' + lyrics.slice(i * p.lines, (i + 1) * p.lines).map(l => l.text).join('\n'));
  return {
    bpm: p.bpm, duration: p.duration, lyrics: sections.join('\n\n'),
    caption: `${p.style}, catchy English classroom song, ${p.bpm} BPM in 4/4. Four-on-the-floor kick, handclaps on 2 and 4, bright synth and punchy electronic drums. Clear staccato vocals, one note per syllable. Every lyric line is exactly one bar of four beats. Do not split a line across two phrases. Do not merge two lines into one phrase. Brief pause at each line ending. Sing all four sections verbatim in order including both choruses. No instrumental intro longer than three seconds. Start singing almost immediately, no interludes, end within two seconds after the final line. Repeat the hook often, keep the voice clear with a bright chorus effect. No R&B, rap, swing, shuffle, syncopation, melisma, rock guitar, disco, ballad, cartoon sounds, legato, ad libs, drum fills, build-ups or long fade out.`,
  };
}

type TimedLine = { text: string; start: number; end: number; url?: string };
type TimedWord = { word: string; start: number; end: number };
export function alignTeachingLyrics(p: Profile, lyrics: {text: string}[], audio: {
  actualDuration: number; lyrics: TimedLine[]; recognizedWords?: {words?: TimedWord[]}[];
}) {
  const duration = audio.actualDuration;
  if (!Number.isFinite(duration) || duration <= 0 || duration > p.limit) throw Error(`整曲须在 ${p.limit} 秒内结束。`);
  if (lyrics.length !== p.lines * 4) throw Error('整曲歌词行数不符合分龄要求。');
  const same = (a: string, b: string) => tokens(a).join(' ') === tokens(b).join(' ');
  let rows: TimedLine[];
  if (audio.lyrics.length === lyrics.length && lyrics.every((l, i) => same(l.text, audio.lyrics[i].text))) {
    rows = lyrics.map((l, i) => ({ ...audio.lyrics[i], text: l.text }));
  } else {
    // Consume the recognized words in recording order, including the second chorus.
    const words = (audio.recognizedWords || []).flatMap(s => s.words || []);
    if (words.some((w, i) => !Number.isFinite(w.start) || !Number.isFinite(w.end) || w.start < (i ? words[i-1].end : 0) || w.end <= w.start || w.end > duration)) throw Error('识别词的时间顺序无效。');
    let cursor = 0;
    rows = lyrics.map(line => {
      const slice = words.slice(cursor, cursor + tokens(line.text).length);
      cursor += slice.length;
      if (!slice.length || !same(line.text, slice.map(w => w.word).join(' '))) throw Error('录音与歌词不一致，无法逐行对齐。');
      return { text: line.text, start: slice[0].start, end: slice[slice.length - 1].end };
    });
    if (cursor !== words.length) throw Error('录音包含额外唱词。');
  }
  const bar = 240 / p.bpm;
  let lastEnd = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const ratio = (row.end - row.start) / bar;
    if (!Number.isFinite(ratio) || row.start < lastEnd || row.end > duration || ratio < .85 || ratio > 1.15) throw Error(`第 ${i + 1} 行的实唱时间不符合四拍要求。`);
    lastEnd = row.end;
  }
  if (rows[0].start > 3 || duration - lastEnd > 2) throw Error('歌曲前奏超过 3 秒或尾奏超过 2 秒。');
  return rows;
}
