export type TempoMaterial = { source: string; lines: string[]; dialog: { q: string; a: string }[]; edited: string[] };
type TempoDraft = { kind?: string; frame?: string; beats?: unknown };

const kinds = new Set(['word', 'phrase', 'pattern', 'grammar', 'topic', 'passage']);
const functionWords = 'a an the this that these those it its is are am was were be been being i me my mine you your yours we us our ours he him his she her hers they them their theirs who what which how where when there of to for in on at by with from as and or but so do does did have has had can could will would should may not yes no'.split(' ');
const words = (s: string): string[] => s.toLowerCase().replace(/’/g, "'").match(/[a-z0-9]+(?:'[a-z]+)*|_+/g) || [];
const plain = (s: string) => words(s).join(' ');

function underlyingWords(text: string) {
  return words(text.toLowerCase().replace(/’/g, "'").replace(/\bcan't\b/g, 'can not').replace(/\bwon't\b/g, 'will not')
    .replace(/n't\b/g, ' not').replace(/'(?:re|ve|ll|m|d|s)\b/g, ''));
}

function repeatedFrame(frame: string, lines: string[]) {
  // Match the fixed words and require repeated slots to contain the same phrase within a line.
  const parts = frame.toLowerCase().replace(/’/g, "'").match(/\{[xy]\}|[a-z0-9]+(?:'[a-z]+)*|_+/g) || [];
  if (!parts.length || (new Set(parts).size === parts.length && parts.every(p => p.startsWith('{')))) return false;
  const slots = new Map<string, number>();
  const pattern = parts.map(part => {
    if (!part.startsWith('{')) return part;
    const previous = slots.get(part);
    if (previous) return '\\' + previous;
    slots.set(part, slots.size + 1);
    return '([a-z0-9\'_]+(?: [a-z0-9\'_]+)*?)';
  });
  const check = new RegExp('^' + pattern.join(' ') + '$');
  return lines.every(line => check.test(plain(line)));
}

export function normalizeTempo(raw: TempoDraft | null, material: TempoMaterial) {
  if (!raw?.kind || !kinds.has(raw.kind) || !Array.isArray(raw.beats) || raw.beats.length !== 4) {
    throw Error('请生成四行并标明目标语言类型。');
  }
  const beats: string[][] = raw.beats.map((row: unknown, i: number) => {
    if (!Array.isArray(row) || row.length !== 4) throw Error('第 ' + (i + 1) + ' 行需要四个自然重音组。');
    return row.map(group => {
      if (typeof group !== 'string' || group.length > 80 || !/^(?=.*(?:[a-z0-9]|\(_+\)))[a-z0-9 ,.!?'’"()_-]+$/i.test(group)) {
        throw Error('每拍需写出可朗读的英文词组，姓名可用括号留空。');
      }
      return group.trim().replace(/ +/g, ' ');
    });
  });
  const lines = beats.map(row => row.join(' '));
  const inputItems = material.source.trim().split(/[,，;；、\n]+/).map(item => item.trim());
  const targetList = inputItems.length > 1 && inputItems.every(item => /^[a-z]+(?:[ '-][a-z]+){0,3}$/i.test(item));
  if ((raw.kind !== 'passage' || targetList && /[,，;；、]/.test(material.source)) && (typeof raw.frame !== 'string' || raw.frame.length > 240 || !repeatedFrame(raw.frame, lines))) {
    throw Error('四行需要使用同一个可匹配的英文句式，仅替换关键词。');
  }
  const confirmed = [...material.lines, ...material.dialog.flatMap(pair => [pair.q, pair.a])];
  const allowed = new Set([...functionWords, ...underlyingWords(material.source), ...material.edited.flatMap(underlyingWords)]);
  // A topic or grammar point needs examples. Its content words come from the confirmed lesson.
  if (!targetList && (raw.kind === 'topic' || raw.kind === 'grammar')) confirmed.flatMap(underlyingWords).forEach(word => allowed.add(word));
  if (targetList || (raw.kind === 'word' || raw.kind === 'phrase') && inputItems.length === 1 && /^[a-z]+(?:[ '-][a-z]+){0,3}$/i.test(inputItems[0])) {
    const targets = Array.from(new Set(inputItems.map(plain))).filter(Boolean);
    const matching = (line: string, target: string) => (' ' + plain(line) + ' ').includes(' ' + target + ' ');
    if (lines.some(line => !targets.some(target => matching(line, target))) ||
        targets.filter(target => lines.some(line => matching(line, target))).length < Math.min(4, targets.length)) {
      throw Error('每行须练习给定的目标词或完整短语，有多个目标时请分别覆盖。');
    }
  }
  for (const row of beats) {
    if (row.some(beat => /^(a|an|the)$/.test(plain(beat)))) throw Error('请把轻读的冠词并入相邻的重音组。');
    for (const word of underlyingWords(row.join(' '))) {
      if (!allowed.has(word) && !/^_+$/.test(word)) throw Error('请使用给定目标语言，替换额外引入的词 ' + word + '。');
    }
    const split = row.map(plain).join('|');
    if (/\bthank\|you\b/.test(split) || /\bnice(?: |\|)to(?: |\|)meet(?: |\|)you\b/.test(split) && !/\bnice\|to\|meet\|you\b/.test(split)) {
      throw Error('请按给定读法为 Thank you 和 Nice to meet you 分拍。');
    }
  }
  return { lines, beats };
}
