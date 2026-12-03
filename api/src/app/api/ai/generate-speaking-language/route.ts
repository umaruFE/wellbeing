import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { generateJsonWithDeepSeek } from '@/lib/n8n/deepseek';
import { getPromptPair } from '@/prompts/registry';

export const runtime = 'nodejs';
export const maxDuration = 230;

const speakingRoles = new Set([
  'super_admin', 'org_admin', 'research_leader', 'creator', 'picture_song_creator', 'viewer',
]);

function englishText(value: unknown, maxLength: number) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!/[a-z]/i.test(text) || /[<>]/.test(text) || text.length > maxLength) {
    throw new Error('操练语言的字段格式有误');
  }
  return text;
}

type GeneratedLanguage = {
  unit?: unknown;
  sentences?: { main?: unknown; full?: unknown };
  dialog?: unknown;
  pools?: { acts?: unknown };
};

function normalizePack(generated: GeneratedLanguage | null) {
  const dialogs = generated?.dialog;
  const actions = generated?.pools?.acts;
  if (!Array.isArray(dialogs) || dialogs.length !== 3 || !Array.isArray(actions) || actions.length > 6) {
    throw new Error('操练语言的问答或动作格式有误');
  }

  const dialog = dialogs.map((pair) => ({
    q: englishText(pair?.q, 500),
    a: englishText(pair?.a, 500),
  }));
  return {
    unit: englishText(generated?.unit, 100),
    sentences: {
      main: englishText(generated?.sentences?.main, 800),
      full: englishText(generated?.sentences?.full, 1800),
    },
    dialog,
    pools: { acts: Array.from(new Set(actions.map((action) => englishText(action, 80)))) },
    sel: { main: true, full: true, d: dialog.map(() => true) },
  };
}

function generationFailure(error: unknown, message: string) {
  const timedOut = error instanceof Error && /调用超时/.test(error.message);
  const cause = timedOut ? 'upstream timeout' : error instanceof Error ? error.name : 'unknown';
  console.error('[generate-speaking-language]', message, cause);
  return NextResponse.json({
    success: false, error: timedOut ? '生成服务响应超时。已保留你的输入，可以重新生成。' : message,
  }, { status: timedOut ? 504 : 502 });
}

const generationTimeout = 210_000;

const moods = [
  ['SUPER!', '🤩'], ['HAPPY', '😄'], ['READY', '🙂'],
  ['SO-SO', '😐'], ['TIRED', '😴'], ['EMPTY', '🪫'],
] as const;

async function generateEnergyPreview(question: unknown, answer: unknown) {
  let pair: { question: string; answer: string };
  try {
    pair = { question: englishText(question, 1800), answer: englishText(answer, 1800) };
  } catch {
    return NextResponse.json({ success: false, error: '请确认问题和回答均为有效的英文文本，每项最多 1800 字符。' }, { status: 400 });
  }

  try {
    const { system, user } = await getPromptPair('ai.speaking-energy', {}, { pair: JSON.stringify(pair) });
    const variants = await generateJsonWithDeepSeek<Record<string, unknown>>(system, user, generationTimeout);
    const words = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const used = new Set([words(pair.answer)]);
    const answers = moods.map(([label, em]) => {
      if (label === 'READY') return { label, em, text: pair.answer };
      const value = variants?.[label];
      const choices: unknown[] = Array.isArray(value) ? value : [value];
      const text = choices.map(choice => englishText(choice, 1800)).find(choice => !used.has(words(choice)));
      if (!text) throw new Error('情绪答句重复');
      used.add(words(text));
      return { label, em, text };
    });
    return NextResponse.json({ success: true, data: { question: pair.question, answers } });
  } catch (error) {
    return generationFailure(error, '情绪答句生成失败，请重新生成预览。');
  }
}

export async function POST(request: NextRequest) {
  const { user, error } = authenticate(request);
  if (!user?.id) {
    return NextResponse.json({ success: false, error: error || '请先登录' }, { status: 401 });
  }
  if (!speakingRoles.has(user.role)) {
    return NextResponse.json({ success: false, error: '当前账号没有口语活动权限' }, { status: 403 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: '请求需要使用 JSON 格式' }, { status: 400 });
  }
  if (body?.mode === 'energy') return generateEnergyPreview(body.question, body.answer);
  const input = typeof body?.input === 'string' ? body.input.trim() : '';
  if (!/[a-z]{2}/i.test(input) || input.length > 6000) {
    return NextResponse.json({ success: false, error: '请输入最多 6000 字符的英文课文、句子或问答' }, { status: 400 });
  }

  try {
    const { system, user: prompt } = await getPromptPair('ai.speaking-language', {}, { input: JSON.stringify(input) });
    const generated = await generateJsonWithDeepSeek<GeneratedLanguage>(system + "\n节奏挑战的目标句应有自然的英语重音，优先使用重复词组、平行短句及可拍手的停顿；保留学生原课文的主题和语言水平。", prompt, generationTimeout);
    return NextResponse.json({ success: true, data: normalizePack(generated) });
  } catch (error) {
    return generationFailure(error, '后台未能生成操练语言，请稍后重试。');
  }
}
