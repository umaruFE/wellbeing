import { createHmac } from 'node:crypto';

const defaultN8nBase = 'http://117.50.218.161:5678';

export class ReadingServiceError extends Error {
  constructor(message: string, readonly status: number, readonly retryable = false) { super(message); }
}

interface TranscriptSegment {
  text: string;
  start: number;
  end: number;
  needsReview?: boolean;
  lowConfidence?: boolean;
}

const rubric = `你是儿童英语朗读教师。下面是基于 8 卡 GPU faster-whisper 转写得到的结果、目标文本、朗读任务和客观匹配指标（metrics）。
请结合目标文本、实际转写与客观指标，给出公平、准确的评分和鼓励评语：
1. pronunciation（发音准确，0-100整数）：主要依据目标词被清晰识别的比例（metrics.matchedCount / metrics.targetCount）估算整体清晰度与可懂度。注意：不能仅凭文本转写编造未观测到的具体音素或重音错误；若全部目标词均被准确识别，即使有少量片段标记 lowConfidence/needsReview 也应给 85–95 分，只在大量词未识别或识别错乱时扣分。
2. fluency（朗读流畅，0-100整数）：依据长停顿（metrics.longPauses）、重复词（metrics.repeats）、语速（metrics.wpm，正常约 85-180 词/分，过慢或过快可略扣）以及停顿自然度打分。
3. completeness（内容完整，0-100整数）：必须严格对齐 metrics.completenessRatio 与 metrics.missingWords。若 target 全部读到（missingWords 为空，且 ___ 自由填空位也有合理英文词填入），应给 95–100 分；若漏读一半，按比例扣分并在 details.completeness 中写明漏读的词。
4. details：包含 pronunciation、fluency、completeness 三个字符串数组，列出具体问题（无问题则为空数组 []）。
5. feedback：不超过 50 字的中文鼓励式评语，先具体肯定表现好的地方，再针对最低分维度给一条下次可执行的建议。真诚具体，不空泛表扬，不贴负面标签。
仅当转写完全为空或明显是纯乱码噪声时返回 {"audible":false}；否则只返回合法 JSON：
{"audible":true,"pronunciation":0,"fluency":0,"completeness":0,"details":{"pronunciation":[],"fluency":[],"completeness":[]},"feedback":"..."}`;

function tokenize(text: string): string[] {
  return text
    .replace(/[’‘]/g, "'")
    .toLowerCase()
    .match(/[a-z]+(?:['-][a-z]+)*/g) || [];
}

function normalizeToken(token: string): string {
  const clean = token.replace(/'/g, '');
  const map: Record<string, string> = {
    im: 'iam', youd: 'youwould', id: 'iwould', wed: 'wewould', theyd: 'theywould',
    cant: 'cannot', dont: 'donot', doesnt: 'doesnot', didnt: 'didnot',
    wont: 'willnot', isnt: 'isnot', arent: 'arenot', wasnt: 'wasnot', werent: 'werenot',
    thats: 'thatis', whats: 'whatis', its: 'itis', hes: 'heis', shes: 'sheis',
    youre: 'youare', were: 'weare', theyre: 'theyare', ive: 'ihave', youve: 'youhave',
  };
  return map[clean] || clean;
}

function lcsMatch(target: string[], heard: string[]) {
  const m = target.length, n = heard.length;
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = normalizeToken(target[i - 1]) === normalizeToken(heard[j - 1])
        ? 1 + dp[i - 1][j - 1]
        : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  let i = m, j = n;
  const missingWords: string[] = [];
  const matched: string[] = [];
  const extraWords: string[] = [];
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && normalizeToken(target[i - 1]) === normalizeToken(heard[j - 1])) {
      matched.unshift(target[i - 1]);
      i--;
      j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      extraWords.unshift(heard[--j]);
    } else {
      missingWords.unshift(target[--i]);
    }
  }
  return { matched, missingWords, extraWords };
}

function analyzeReading(reference: string, transcript: string, segments: TranscriptSegment[], duration: number) {
  const heard = tokenize(transcript);
  const parts = reference.split('___');
  let targetCount = 0;
  let matchedCount = 0;
  let missingWords: string[] = [];
  let extraWords: string[] = [];
  let blankFilled: boolean | null = null;

  if (parts.length === 2) {
    const prefix = tokenize(parts[0]);
    const suffix = tokenize(parts[1]);
    const splitAt = Math.max(prefix.length, heard.length - suffix.length);
    const fillTokens = heard.slice(prefix.length, splitAt);
    blankFilled = fillTokens.length > 0;
    const fixedTarget = [...prefix, ...suffix];
    const fixedHeard = [...heard.slice(0, prefix.length), ...heard.slice(splitAt)];
    const alignment = lcsMatch(fixedTarget, fixedHeard);
    targetCount = fixedTarget.length + 1;
    matchedCount = alignment.matched.length + (blankFilled ? 1 : 0);
    missingWords = blankFilled ? alignment.missingWords : [...alignment.missingWords, '___(未填入内容)'];
    extraWords = alignment.extraWords;
  } else {
    const target = tokenize(reference);
    const alignment = lcsMatch(target, heard);
    targetCount = target.length;
    matchedCount = alignment.matched.length;
    missingWords = alignment.missingWords;
    extraWords = alignment.extraWords;
  }

  let longPauses = 0;
  for (let k = 1; k < segments.length; k++) {
    if (segments[k].start - segments[k - 1].end > 1.2) longPauses++;
  }
  let repeats = 0;
  for (let k = 1; k < heard.length; k++) {
    if (heard[k] === heard[k - 1]) repeats++;
  }
  const firstStart = segments.length ? segments[0].start : 0;
  const lastEnd = segments.length ? segments[segments.length - 1].end : duration;
  const spokenSeconds = Math.max(0.4, (lastEnd > firstStart ? lastEnd - firstStart : duration) || 0.4);
  const wpm = Math.round((heard.length * 60) / spokenSeconds);
  const lowConfidenceCount = segments.filter(s => s.lowConfidence).length;
  const needsReviewCount = segments.filter(s => s.needsReview).length;
  const completenessRatio = Math.round((matchedCount * 100) / Math.max(1, targetCount));

  return {
    targetCount,
    heardCount: heard.length,
    matchedCount,
    completenessRatio,
    missingWords: missingWords.slice(0, 20),
    extraWords: extraWords.slice(0, 12),
    blankFilled,
    longPauses,
    repeats,
    spokenSeconds: Number(spokenSeconds.toFixed(2)),
    wpm,
    lowConfidenceCount,
    needsReviewCount,
  };
}

function clampFeedback(value: unknown) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return '';
  const chars = Array.from(text);
  if (chars.length <= 80) return text;
  const sliced = chars.slice(0, 80).join('');
  const cut = Math.max(sliced.lastIndexOf('。'), sliced.lastIndexOf('！'), sliced.lastIndexOf('？'));
  return cut >= 15 ? sliced.slice(0, cut + 1) : sliced;
}

export async function transcribeRecording(
  base64: string, signal: AbortSignal, beforeRetry?: () => Promise<void>,
) {
  try {
    return await requestTranscript(base64, signal);
  } catch (error) {
    signal.throwIfAborted();
    const transient = error instanceof ReadingServiceError ? error.retryable
      : error instanceof TypeError && error.message === 'fetch failed';
    if (!transient || !beforeRetry) throw error;
    await beforeRetry();
    signal.throwIfAborted();
    return requestTranscript(base64, signal);
  }
}

async function requestTranscript(base64: string, signal: AbortSignal) {
  const n8nKey = process.env.N8N_API_KEY;
  if (!n8nKey) throw new ReadingServiceError('语音识别服务尚未配置。', 503);
  const n8nBase = (process.env.N8N_API_BASE_URL || defaultN8nBase).replace(/\/$/, '');
  const speechToken = createHmac('sha256', n8nKey).update('wellbeing/speaking/webhook/v1').digest('hex');

  // Step 1: Transcribe actual audio with GPU faster-whisper (without leaking reference).
  const asrRes = await fetch(n8nBase + '/webhook/wellbeing-transcribe-speaking', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Wellbeing-Speech': speechToken },
    body: JSON.stringify({ audio: base64 }),
    cache: 'no-store',
    signal,
  });
  if (!asrRes.ok) {
    await asrRes.body?.cancel().catch(() => {});
    console.error('[reading-assessment] Whisper transcribe error', asrRes.status);
    if (asrRes.status === 401 || asrRes.status === 403) {
      throw new ReadingServiceError('语音识别服务鉴权失败，请联系管理员。', 503);
    }
    throw new ReadingServiceError('语音识别服务暂不可用。', 503,
      asrRes.status >= 500 || asrRes.status === 408 || asrRes.status === 429);
  }
  // A failed n8n execution can close the webhook with HTTP 200 and no JSON.
  // This is different from a successful recognition with zero audible words.
  try {
    const data = await asrRes.json() as { transcript?: unknown; segments?: TranscriptSegment[]; duration?: number };
    if (typeof data?.transcript === 'string' || Array.isArray(data?.segments)) return data;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  throw new ReadingServiceError('语音识别服务未返回有效结果。', 502, true);
}

export async function assessRecording(reference: string, base64: string, task: string, signal: AbortSignal) {
  const asrData = await transcribeRecording(base64,signal);
  const n8nKey = process.env.N8N_API_KEY!;
  const n8nBase = (process.env.N8N_API_BASE_URL || defaultN8nBase).replace(/\/$/, '');
  const transcript = typeof asrData?.transcript === 'string' ? asrData.transcript.trim() : '';
  if (!transcript) throw new ReadingServiceError('未听清本轮朗读，请回听录音后再试。', 422);

  const segments = Array.isArray(asrData.segments) ? asrData.segments : [];
  const metrics = analyzeReading(reference, transcript, segments, Number(asrData.duration) || 0);

  // Step 2: Score and generate teacher feedback with n8n DeepSeek.
  const llmRes = await fetch(n8nBase + '/webhook/ai-deepseek-generation', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-N8N-API-KEY': n8nKey },
    body: JSON.stringify({
      systemPrompt: rubric,
      userPrompt: JSON.stringify({ reference, transcript, task, metrics }),
    }),
    cache: 'no-store',
    signal,
  });
  if (!llmRes.ok) {
    const detail = await llmRes.text().catch(() => '');
    console.error('[reading-assessment] DeepSeek error', llmRes.status, detail.slice(0, 400));
    throw new ReadingServiceError('云端语音评分暂不可用。', 503);
  }
  const llmData = await llmRes.json() as { content?: unknown };
  const rawContent = typeof llmData?.content === 'string' ? llmData.content : '';
  const cleaned = rawContent.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
  const jsonText = cleaned.match(/\{[\s\S]*\}/)?.[0] || cleaned;
  const result = JSON.parse(jsonText);

  if (result?.audible === false) throw new ReadingServiceError('录音里没有可辨认的朗读，请回听后再读一次。', 422);
  const scores: Record<'pronunciation' | 'fluency' | 'completeness', number> = { pronunciation: 0, fluency: 0, completeness: 0 };
  const details: Record<'pronunciation' | 'fluency' | 'completeness', string[]> = { pronunciation: [], fluency: [], completeness: [] };
  for (const dimension of ['pronunciation', 'fluency', 'completeness'] as const) {
    const rawScore = Number(result?.[dimension]);
    if (!Number.isFinite(rawScore) || rawScore < 0 || rawScore > 100) throw new Error('Invalid reading assessment');
    scores[dimension] = Math.round(rawScore);
    const rawDetails = result?.details?.[dimension];
    if (rawDetails != null) {
      if (!Array.isArray(rawDetails) || !rawDetails.every((item: unknown) => typeof item === 'string')) {
        throw new Error('Invalid reading assessment');
      }
      details[dimension] = rawDetails;
    }
  }
  const feedback = clampFeedback(result.feedback);
  if (!feedback) throw new ReadingServiceError('评语格式异常，可重新评分。', 502);
  return { transcript, ...scores, details, feedback };
}

// The browser submits a bounded, canonical mono PCM WAV, never a remote media URL.
export function validReadingWave(base64: unknown) {
  if (typeof base64 !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return false;
  const wav = Buffer.from(base64,'base64');
  return wav.length >= 44 + 8000 && wav.length <= 44 + 16000 * 2 * 91 &&
    wav.toString('ascii',0,4) === 'RIFF' && wav.readUInt32LE(4) === wav.length - 8 &&
    wav.toString('ascii',8,16) === 'WAVEfmt ' && wav.readUInt32LE(16) === 16 &&
    wav.readUInt16LE(20) === 1 && wav.readUInt16LE(22) === 1 && wav.readUInt32LE(24) === 16000 &&
    wav.readUInt16LE(34) === 16 && wav.toString('ascii',36,40) === 'data' && wav.readUInt32LE(40) === wav.length - 44;
}
