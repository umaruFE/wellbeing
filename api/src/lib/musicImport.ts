import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { ReadingServiceError, transcribeRecording } from './experience/reading-assessment';
import { songSegments, transcribeSongPcm } from './experience/song-segments';
import { uploadFile } from './fileUpload';
import { musicRuntimeDirectory } from './musicBacking';

type Job = {
  owner: string; controller: AbortController; lastPoll: number;
  result: {
    status: 'pending' | 'ready' | 'error' | 'cancelled'; message: string;
    duration?: number; processed?: number; vocal_url?: string; instrumental_url?: string;
    lyrics?: ReturnType<typeof songSegments>; warning?: string;
  };
};

// The API runs as a single long-lived Node process. Serialize CPU-heavy
// separation and keep the upload out of the HTTP request after acceptance.
const host = globalThis as typeof globalThis & {
  musicImports?: { jobs: Map<string, Job>; queue: Promise<void> };
};
const imports = host.musicImports ??= { jobs: new Map<string, Job>(), queue: Promise.resolve() };
const formats = new Set(['.mp3', '.wav', '.flac', '.m4a', '.ogg', '.aac', '.wma']);

async function separate(input: string, job: Job) {
  const { signal } = job.controller;
  signal.throwIfAborted();
  const python = process.env.MUSIC_SEPARATION_PYTHON || path.resolve('.venv-music/bin/python');
  const child = spawn(python, [path.resolve('music/separate_upload.py'), input], {
    env: { ...process.env, TORCH_HOME: path.join(musicRuntimeDirectory(), 'models') },
    stdio: ['ignore', 'pipe', 'inherit'], signal,
  });
  let duration = 0, hasBacking = false, hasVocals = true;
  const lines = createInterface({input:child.stdout});
  lines.on('line', text => {
    try {
      const state = JSON.parse(text);
      if (state.processed > 0) job.result.processed = state.processed;
      if (state.duration > 0) {
        duration = state.duration;
        hasBacking = state.hasBacking;
        hasVocals = state.hasVocals !== false;
      }
    } catch { /* Ignore informational Python output. */ }
  });
  await new Promise<void>((resolve, reject) => {
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolve() : reject(Error('Song separation failed')));
  });
  if (!Number.isFinite(duration) || duration <= 0) throw Error('Missing decoded duration');
  return { duration, hasBacking, hasVocals };
}

async function processSong(input: string, job: Job) {
  const { signal } = job.controller;
  const dir = path.dirname(input), result = job.result;
  const isWma = path.extname(input) === '.wma';
  result.message = isWma ? '正在转换 WMA 并分离伴奏…' : '正在分离原唱和伴奏…';
  const { duration, hasBacking, hasVocals } = await separate(input, job);
  signal.throwIfAborted();
  result.duration = duration;
  result.processed = 0;
  result.message = hasVocals ? '正在保存原曲和伴奏…' : '正在保存原曲…';
  const mix = isWma ? path.join(dir, 'recording.mp3') : input;
  result.vocal_url = await uploadFile(await fs.readFile(mix), 'music-audio', path.basename(mix));
  signal.throwIfAborted();
  if (!hasVocals) {
    result.lyrics = [];
    result.warning = '未检测到清晰人声，可能是伴奏版。请上传有人演唱的版本以自动切句，或使用整曲后手动编辑歌词和时间。';
    result.status = 'ready';
    result.message = '原曲已就绪';
    return;
  }
  const warnings: string[] = [];
  if (hasBacking) {
    signal.throwIfAborted();
    try {
      result.instrumental_url = await uploadFile(await fs.readFile(path.join(dir, 'backing.mp3')), 'music-audio', 'backing.mp3');
    } catch {
      warnings.push('伴奏保存失败。');
    }
  } else warnings.push('没有分离出可播放的伴奏。');

  signal.throwIfAborted();
  const recognizing = '正在识别英文歌词并按原曲时间切分…';
  result.message = recognizing;
  try {
    result.lyrics = await transcribeSongPcm(createReadStream(path.join(dir, 'voice.pcm')),
      (audio, clipSignal) => {
        result.message = recognizing;
        return transcribeRecording(audio, clipSignal, async () => {
          result.message = '歌词识别连接中断，正在重试当前片段…';
          await delay(3000, undefined, { signal: clipSignal });
        });
      }, signal, seconds => { result.processed = seconds; });
    if (!result.lyrics.length) warnings.push('没有识别到英文歌词，可整曲使用或手动添加歌词。');
  } catch (error) {
    signal.throwIfAborted();
    console.error('[music-import] transcription failed', error instanceof Error ? error.message : '');
    const reason = error instanceof ReadingServiceError ? error.message
      : error instanceof Error && error.name === 'TimeoutError' ? '歌词识别超时。'
      : '歌词识别中断。';
    warnings.push(reason + '未完成自动切句，可导入带时间的 LRC 歌词或按整曲使用。');
  }
  signal.throwIfAborted();
  result.warning = warnings.join('');
  result.status = 'ready';
  result.message = '歌曲处理完成';
}

export function readMusicImport(owner: string, id: string, cancel: boolean) {
  const job = imports.jobs.get(id);
  if (!job || job.owner !== owner) return null;
  job.lastPoll = Date.now();
  if (cancel && job.result.status === 'pending') {
    job.controller.abort();
    job.result.status = 'cancelled';
  }
  return job.result;
}

export async function startMusicImport(owner: string, audio: File) {
  const extension = path.extname(audio.name).toLowerCase();
  if (!formats.has(extension)) throw Error('请选择 MP3、WMA、WAV、M4A、FLAC、OGG 或 AAC 音频。');
  const root = path.join(musicRuntimeDirectory(), 'imports');
  await fs.mkdir(root, {recursive:true});
  const dir = await fs.mkdtemp(path.join(root, 'song-'));
  const input = path.join(dir, 'recording' + extension);
  try {
    await fs.writeFile(input, Buffer.from(await audio.arrayBuffer()));
  } catch (error) {
    await fs.rm(dir, { recursive:true, force:true });
    throw error;
  }
  const id = randomUUID();
  const job: Job = { owner, controller:new AbortController(), lastPoll:Date.now(),
    result:{status:'pending', message:'正在等待处理歌曲…'} };
  imports.jobs.set(id, job);
  // A closed editor should not keep a worker busy indefinitely.
  const check = setInterval(() => {
    if (Date.now() - job.lastPoll > 10 * 60_000) job.controller.abort();
  }, 60_000);
  check.unref();
  const separation = imports.queue.then(() => processSong(input, job));
  imports.queue = separation.catch(() => {});
  void separation.catch(error => {
    if (job.controller.signal.aborted) job.result.status = 'cancelled';
    else {
      console.error('[music-import]', error instanceof Error ? error.message : '');
      job.result.status = 'error';
      job.result.message = error?.code === 'ENOENT' ? '服务器尚未安装人声分离环境。' : '歌曲处理失败，请检查音频文件或重试。';
    }
  }).finally(async () => {
    clearInterval(check);
    setTimeout(() => imports.jobs.delete(id), 30 * 60_000).unref();
    await fs.rm(dir, {recursive:true, force:true}).catch(() => console.error('[music-import] Temporary files not removed'));
  });
  return id;
}
