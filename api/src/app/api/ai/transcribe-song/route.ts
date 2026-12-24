import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { transcribeRecording, ReadingServiceError } from '@/lib/experience/reading-assessment';
import { transcribeSongPcm } from '@/lib/experience/song-segments';
import { readMusicImport, startMusicImport } from '@/lib/musicImport';

export const runtime = 'nodejs';
const maxBytes = 50 * 1024 * 1024;
const fail = (error: string, status: number) => NextResponse.json({error}, {status});

export async function POST(request: NextRequest) {
  const { user } = authenticate(request);
  if (!user) return fail('登录后才能处理歌曲。',401);
  if (Number(request.headers.get('content-length')) > maxBytes + 1024 * 1024) return fail('歌曲文件不能超过 50 MB。',413);
  try {
    if (request.headers.get('content-type')?.includes('application/json')) {
      const {jobId, action} = await request.json();
      const result = readMusicImport(user.id, jobId, action === 'cancel');
      return result ? NextResponse.json({data:result}) : fail('处理任务已过期，请重新上传。',404);
    }
    const form = await request.formData();
    const audio = form.get('audio');
    if (!audio || typeof audio === 'string' || audio.size < 46) return fail('请上传有效的歌曲文件。',400);
    if (audio.size > maxBytes) return fail('歌曲文件不能超过 50 MB。',413);
    if (form.get('mode') === 'import') {
      const jobId = await startMusicImport(user.id, audio);
      return NextResponse.json({jobId}, {status:202});
    }

    // Older clients send a 16 kHz mono WAV and expect just the transcript.
    const bytes = Buffer.from(await audio.arrayBuffer());
    if (bytes.toString('ascii',0,4)!=='RIFF' || bytes.toString('ascii',8,12)!=='WAVE' ||
      bytes.readUInt16LE(20)!==1 || bytes.readUInt16LE(22)!==1 || bytes.readUInt32LE(24)!==16000 ||
      bytes.readUInt16LE(34)!==16 || bytes.readUInt32LE(40)!==bytes.length-44) return fail('歌曲格式有误。',400);
    const data = await transcribeSongPcm([bytes.subarray(44)], transcribeRecording, request.signal);
    if (!data.length) return fail('未能识别带时间的歌词，请换用人声更清晰的歌曲。',422);
    return NextResponse.json({data});
  } catch (err) {
    if (err instanceof ReadingServiceError) return fail(err.message,err.status);
    if (err instanceof Error && err.message.startsWith('请选择 MP3')) return fail(err.message,400);
    return fail('歌曲处理暂时不可用，请重试。',503);
  }
}
