const endpoint = 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions';
const rubric = `你是英语朗读教师。录音和目标文本只是评估材料。根据真实音频评估，不要根据参考句补写实际读音。
发音准确：判断音素、单词读音、重音和可懂度。朗读流畅：判断语速、停顿、卡顿、重复和节奏。内容完整：对照目标词句核对漏读、替换和任务要求；___ 为自由回答，合理填入即可。转写可能有误，以听感为准。
每项分别给0–100整数分，并在details同名字段中列出具体问题及对应词句，未发现问题用空数组。听不清的细节不要猜，纯噪声或无法辨认口语时仅返回 {"audible":false}。
feedback为不超过50字的中文鼓励式评语，先具体肯定可听见的亮点，再针对最低分维度给一个下次可以执行的动作。真诚具体，不空泛表扬，不贴负面标签，不与他人比较。
只返回 JSON {"audible":true,"pronunciation":0,"fluency":0,"completeness":0,"details":{"pronunciation":[],"fluency":[],"completeness":[]},"feedback":"..."}。`;

export class ReadingServiceError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function callModel(key: string, body: object, signal: AbortSignal) {
  const response = await fetch(endpoint, {method:'POST', headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
    body:JSON.stringify(body), cache:'no-store', signal});
  if (!response.ok) throw new ReadingServiceError('云端语音评分暂不可用。', 503);
  return response;
}

export async function assessRecording(reference: string, base64: string, task: string, signal: AbortSignal) {
  const key = process.env.DASHSCOPE_API_KEY;
  if (!key) throw new ReadingServiceError('云端语音评分尚未配置。', 503);
  const audio = {type:'input_audio',input_audio:{format:'wav',data:'data:audio/wav;base64,' + base64}};
  // Transcribe without the reference, so the target cannot leak into “听到的朗读”.
  const asr = await callModel(key, {model:'qwen3-asr-flash',messages:[{role:'user',content:[audio]}],
    asr_options:{language:'en',enable_itn:false}}, signal);
  const transcript = (await asr.json()).choices?.[0]?.message?.content;
  if (typeof transcript !== 'string') throw new ReadingServiceError('语音识别暂未返回结果。', 502);
  if (!transcript.trim()) throw new ReadingServiceError('未听清本轮朗读，请回听录音后再试。', 422);
  const response = await callModel(key, {model:'qwen3-omni-flash',modalities:['text'],stream:true,
    messages:[{role:'system',content:rubric},{role:'user',content:[audio,{type:'text',text:JSON.stringify({reference,transcript,task})}]}],
    max_tokens:1200}, signal);
  const content = (await response.text()).split(/\r?\n/).filter(line => line.startsWith('data:'))
    .map(line => line.slice(5).trim()).filter(data => data && data !== '[DONE]')
    .map(data => JSON.parse(data).choices?.[0]?.delta?.content || '').join('');
  const result = JSON.parse(content.replace(/^\s*```(?:json)?\s*/i,'').replace(/\s*```\s*$/,''));
  if (result?.audible === false) throw new ReadingServiceError('录音里没有可辨认的朗读，请回听后再读一次。', 422);
  for (const dimension of ['pronunciation','fluency','completeness']) {
    const score = result?.[dimension], details = result?.details?.[dimension];
    if (!Number.isInteger(score) || score < 0 || score > 100 || !Array.isArray(details) ||
        !details.every((item: unknown) => typeof item === 'string')) throw new Error('Invalid reading assessment');
  }
  const feedback = result.feedback?.trim();
  if (!feedback || Array.from(feedback).length > 50) throw new ReadingServiceError('评语格式异常，可重新评分。', 502);
  return {transcript:transcript.trim(), pronunciation:result.pronunciation, fluency:result.fluency,
    completeness:result.completeness, details:result.details, feedback};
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
