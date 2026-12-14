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
  if (!title || title.length > 60 || !/[a-z]/i.test(title) || /[\u4e00-\u9fff\r\n]/.test(title)) throw Error('请生成简短的英文歌名。');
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
    caption: `${p.style}, English classroom song, ${p.bpm} BPM in 4/4. One clear lead singer sings all ${lyrics.length} written lines in order, including both written choruses. Crisp English diction, one note per syllable. One lyric line per four-beat bar with a brief breath at the end. Steady kick, handclaps on beats two and four, light synth behind the voice. Start singing within three seconds, go straight from section to section, finish within two seconds of the last word. No ad libs or extra repetitions.`,
  };
}

type TimedLine = { text: string; start: number; end: number; url?: string };
type TimedWord = { word: string; start: number; end: number };
const sameWords = (a: string, b: string) => tokens(a).join(' ') === tokens(b).join(' ');
export const teachingBoundaryTolerance = .08;

// A review is a playable take with the transcriber's own lines. It does not
// certify that the original lyrics were sung or that each line is four beats.
export function reviewTeachingTake(p: Profile, lyrics: {text: string}[], audio: {
  actualDuration: number; lyrics: TimedLine[];
}) {
  const rows = audio.lyrics;
  if (lyrics.length !== p.lines * 4 || !Array.isArray(rows) ||
      rows.length < p.lines || rows.length > lyrics.length + p.lines ||
      !Number.isFinite(audio.actualDuration) || audio.actualDuration <= 0 || audio.actualDuration > p.limit) return null;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row || typeof row.text !== 'string' || !tokens(row.text).length ||
        !Number.isFinite(row.start) || !Number.isFinite(row.end) ||
        row.start < (i ? rows[i - 1].end - teachingBoundaryTolerance : 0) ||
        row.end <= row.start || row.end > audio.actualDuration) return null;
  }

  const expectedWords: { word: string; line: number; section: number }[] = [];
  const sectionTotals = [0, 0, 0, 0];
  lyrics.forEach((line, lineIdx) => {
    const section = Math.floor(lineIdx / p.lines);
    for (const word of tokens(line.text)) {
      expectedWords.push({ word, line: lineIdx, section });
      sectionTotals[section]++;
    }
  });
  const heardWords: { word: string; row: number }[] = [];
  rows.forEach((row, rowIdx) => {
    for (const word of tokens(row.text)) {
      heardWords.push({ word, row: rowIdx });
    }
  });
  if (!expectedWords.length || !heardWords.length || heardWords.length > expectedWords.length * 3) return null;

  const m = expectedWords.length;
  const n = heardWords.length;
  const lcs = (a: string[], b: string[]) => {
    const dp = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
    for (let x = a.length - 1; x >= 0; x--) {
      for (let y = b.length - 1; y >= 0; y--) {
        if (a[x] === b[y]) dp[x][y] = dp[x + 1][y + 1] + 1;
        else dp[x][y] = dp[x + 1][y] >= dp[x][y + 1] ? dp[x + 1][y] : dp[x][y + 1];
      }
    }
    return dp;
  };
  const dp = lcs(expectedWords.map(w => w.word), heardWords.map(w => w.word));
  const matchedCount = dp[0][0];
  if (matchedCount / m < 0.65 || matchedCount / n < 0.65) return null;

  const sectionMatched = [0, 0, 0, 0];
  const lineMatchedWords = new Array<number>(lyrics.length).fill(0);
  const lineMatchedRows: number[][] = Array.from({ length: lyrics.length }, () => []);
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (expectedWords[i].word === heardWords[j].word) {
      const { line, section } = expectedWords[i];
      const rowIdx = heardWords[j].row;
      sectionMatched[section]++;
      lineMatchedWords[line]++;
      const rowList = lineMatchedRows[line];
      if (!rowList.length || rowList[rowList.length - 1] !== rowIdx) rowList.push(rowIdx);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  for (let s = 0; s < 4; s++) {
    if (!sectionTotals[s] || sectionMatched[s] / sectionTotals[s] < 0.30) return null;
    if (rows.length === lyrics.length) {
      const expSec = lyrics.slice(s * p.lines, (s + 1) * p.lines).flatMap(l => tokens(l.text));
      const heardSec = rows.slice(s * p.lines, (s + 1) * p.lines).flatMap(r => tokens(r.text));
      if (!expSec.length || lcs(expSec, heardSec)[0][0] / expSec.length < 0.30) return null;
    }
  }

  const differences: { line: number; expected: string; heard: string }[] = [];
  if (rows.length === lyrics.length) {
    for (let lineIdx = 0; lineIdx < lyrics.length; lineIdx++) {
      if (!sameWords(lyrics[lineIdx].text, rows[lineIdx].text)) {
        differences.push({ line: lineIdx + 1, expected: lyrics[lineIdx].text, heard: rows[lineIdx].text });
      }
    }
  } else {
    for (let lineIdx = 0; lineIdx < lyrics.length; lineIdx++) {
      const matchedRows = lineMatchedRows[lineIdx];
      if (!matchedRows.length || lineMatchedWords[lineIdx] === 0) {
        differences.push({ line: lineIdx + 1, expected: lyrics[lineIdx].text, heard: '（未识别到该句）' });
        continue;
      }
      const heardText = matchedRows.map(idx => rows[idx].text).join(' / ');
      const expNorm = tokens(lyrics[lineIdx].text).join(' ');
      const heardNorm = tokens(heardText).join(' ');
      if (expNorm !== heardNorm && !(' ' + heardNorm + ' ').includes(' ' + expNorm + ' ')) {
        differences.push({ line: lineIdx + 1, expected: lyrics[lineIdx].text, heard: heardText });
      }
    }
  }
  return { differences };
}

export function alignTeachingLyrics(p: Profile, lyrics: {text: string}[], audio: {
  actualDuration: number; lyrics: TimedLine[]; recognizedWords?: {words?: TimedWord[]}[];
}) {
  const duration = audio.actualDuration;
  if (!Number.isFinite(duration) || duration <= 0 || duration > p.limit) throw Error(`整曲须在 ${p.limit} 秒内结束。`);
  if (lyrics.length !== p.lines * 4) throw Error('整曲歌词行数不符合分龄要求。');
  let rows: TimedLine[];
  if (audio.lyrics.length === lyrics.length && lyrics.every((l, i) => sameWords(l.text, audio.lyrics[i].text))) {
    rows = lyrics.map((l, i) => ({ ...audio.lyrics[i], text: l.text }));
  } else {
    // Consume the recognized words in recording order, including the second chorus.
    // Whisper may return standalone punctuation with a zero-length timestamp.
    const words = (audio.recognizedWords || []).flatMap(s => s.words || []).filter(w => tokens(w.word).length);
    if (!words.length) throw Error('音频已生成，但未识别到可对齐的英文歌词。');
    if (words.every(w => /^(ah|uh|oh|hmm)$/.test(tokens(w.word).join(' '))) &&
        !sameWords(lyrics.map(l => l.text).join(' '), words.map(w => w.word).join(' '))) {
      throw Error('音频已生成，但只识别到哼唱音节，无法对齐教学歌词。');
    }
    let cursor = 0;
    const wordRows = lyrics.map((line, i) => {
      const start = cursor, length = tokens(line.text).length;
      // One timestamped ASR item may contain several words ("all day").
      for (let count = 0; cursor < words.length && count < length; cursor++) count += tokens(words[cursor].word).length;
      const slice = words.slice(start, cursor);
      if (!slice.length || !sameWords(line.text, slice.map(w => w.word).join(' '))) throw Error(`音频已生成，但第 ${i + 1} 行的识别结果与教学歌词不一致，无法逐行对齐。`);
      return slice;
    });
    if (cursor !== words.length) throw Error('录音包含额外唱词。');
    rows = wordRows.map((slice, i) => {
      // Only line boundaries are used for playback. Interior word spans can
      // touch, overlap or collapse to a point while staying in recording order.
      if (slice.some((w, j) => !Number.isFinite(w.start) || !Number.isFinite(w.end) ||
          w.start < 0 || w.end < w.start || w.end > duration ||
          (j > 0 && (w.start < slice[j-1].start || w.end < slice[j-1].end)))) {
        throw Error(`第 ${i + 1} 行的识别时间无效，无法确定播放范围。`);
      }
      return { text: lyrics[i].text, start: slice[0].start, end: slice[slice.length - 1].end };
    });
  }
  const bar = 240 / p.bpm;
  let lastEnd = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const nextStart = rows[i + 1]?.start;
    if (Number.isFinite(nextStart) && row.end <= duration && row.start < nextStart) {
      const gap = nextStart - row.end;
      const span = row.end - row.start;
      // Adjacent ASR spans may overlap slightly. A short sung phrase can
      // also finish its four-beat bar with a breath before the next onset.
      if ((gap < 0 && gap >= -teachingBoundaryTolerance) ||
          (gap > 0 && gap <= bar * .3 && span >= bar * .60 && span < bar * .85 &&
           nextStart - row.start >= bar * .85 && nextStart - row.start <= bar * 1.15)) {
        row.end = nextStart;
        delete row.url; // Play this adjusted range from the full recording.
      }
    }
    const ratio = (row.end - row.start) / bar;
    if (!Number.isFinite(ratio) || row.start < lastEnd || row.end > duration || ratio < .85 || ratio > 1.15) throw Error(`第 ${i + 1} 行的实唱时间不符合四拍要求。`);
    lastEnd = row.end;
  }
  if (rows[0].start > 3 || duration - lastEnd > 2) throw Error('歌曲前奏超过 3 秒或尾奏超过 2 秒。');
  return rows;
}
