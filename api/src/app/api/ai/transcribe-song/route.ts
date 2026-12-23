import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { transcribeRecording, ReadingServiceError } from '@/lib/experience/reading-assessment';
import { songSegments } from '@/lib/experience/song-segments';

export const maxDuration = 300;
export async function POST(request: NextRequest) {
  const { user } = authenticate(request);
  const fail = (error: string, status: number) => NextResponse.json({error}, {status});
  if (!user) return fail('登录后才能识别歌词。',401);
  if (Number(request.headers.get('content-length')) > 9700000) return fail('歌曲超过 5 分钟。',413);
  try {
    const audio = (await request.formData()).get('audio');
    if (!audio || typeof audio === 'string' || audio.size < 46 || audio.size > 9600044) return fail('请上传 5 分钟以内的歌曲。',400);
    const bytes = Buffer.from(await audio.arrayBuffer());
    if (bytes.toString('ascii',0,4)!=='RIFF' || bytes.toString('ascii',8,12)!=='WAVE' ||
      bytes.readUInt16LE(20)!==1 || bytes.readUInt16LE(22)!==1 || bytes.readUInt32LE(24)!==16000 ||
      bytes.readUInt16LE(34)!==16 || bytes.readUInt32LE(40)!==bytes.length-44) return fail('歌曲格式有误。',400);
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(260000)]);
    const result = await transcribeRecording(bytes.toString('base64'),signal);
    const data = songSegments(result.segments, (bytes.length-44)/32000);
    if (!data.length) return fail('未能识别带时间的歌词，请换用人声更清晰的歌曲。',422);
    return NextResponse.json({data});
  } catch (err) {
    return err instanceof ReadingServiceError ? fail(err.message,err.status) : fail('歌词识别暂时不可用，请重试。',503);
  }
}
