// Use the youngest learner in overlapping classroom age ranges.
export function yogaLanguageLevel(age: string) {
  const lower = Number(age.match(/\d+/)?.[0]);
  if (lower <= 4) return { maxWords: 6, guidance: '用熟悉的具体名词和单步口令，每句约 2–6 个英文词，一次只说一个意思。例如：Look at the tree.' };
  if (lower === 5) return { maxWords: 8, guidance: '用可模仿的完整短句、重复句框和简单问答，每句约 4–8 个英文词。例如：Can you stand like a tree?' };
  if (lower < 8) return { maxWords: 11, guidance: '用动作、位置或顺序描述观察，每句约 5–11 个英文词。例如：Stretch your arms above your head like branches.' };
  if (lower >= 8) return { maxWords: 15, guidance: '邀请孩子比较、预测或解释，适当用 when、if 或 because 连起想法，每句约 7–15 个英文词。例如：What happens to your balance when your branches reach higher?' };
  return { maxWords: 15, guidance: '按教师填写的年龄和英语水平选择词汇、句长和问法。' };
}

export function yogaLanguagePrompt(age: string, targets: string) {
  const level = yogaLanguageLevel(age);
  return `\n学生年龄为 ${age}。${level.guidance} 方案里的示范句、逐页 subtitle 和 teacherLang 中请学生跟说的英语都采用这个难度，口语自然，动作之间给儿童回应的空间。\n` +
    (targets ? `教师的语言目标（每行一个）：\n${targets}\n请将目标词、短语或句型自然分布在学生实际听到的字幕中。保留指定目标句的原文，句型留空处填入情境词。\n` : '');
}

export function longYogaSubtitles(pages: {subtitle: string}[], age: string, targets: string): number[] {
  const {maxWords} = yogaLanguageLevel(age);
  const exactTargets = targets.split('\n').map(line => line.trim().toLowerCase().replace(/[.!?]+$/, ''));
  return pages.flatMap(({subtitle}, index) => {
    const sentences = String(subtitle).split(/[.!?…]+/);
    return sentences.some(sentence => (sentence.match(/[a-z]+(?:['’-][a-z]+)*/gi) || []).length > maxWords &&
      !exactTargets.includes(sentence.trim().toLowerCase())) ? [index + 1] : [];
  });
}
