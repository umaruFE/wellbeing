type Line = {text:string; start:number; end:number};
export function songSegments(input:Line[] | undefined, duration:number) {
  const lines: Line[] = [];
  for (const row of Array.isArray(input) ? input : []) {
    const text = typeof row?.text === 'string' ? row.text.trim() : '';
    const start = Math.max(0,Number(row?.start));
    const end = Math.min(duration,Number(row?.end));
    if (!text || !(end>start)) continue;
    const previous = lines[lines.length-1];
    if (previous && previous.start>=start) continue;
    if (previous && previous.end>start) previous.end=start;
    lines.push({text,start,end});
  }
  return lines;
}

// The ASR service accepts 16 kHz mono PCM in a WAV container. Send bounded
// windows, preferring a quiet interval between phrases for each boundary.
const BYTES_PER_SECOND = 32000;
const WINDOW = 60 * BYTES_PER_SECOND;
function phraseBoundary(pcm: Buffer) {
  const step = BYTES_PER_SECOND / 10;
  let best = Infinity, boundary = WINDOW;
  for (let end = WINDOW; end > WINDOW - 15 * BYTES_PER_SECOND; end -= step) {
    let energy = 0;
    for (let k = end - step; k < end; k += 2) energy += Math.abs(pcm.readInt16LE(k));
    if (energy < best) { best = energy; boundary = end - step / 2; }
  }
  return boundary;
}

// Sending long stretches of silence can make Whisper invent repeated lyrics.
// Keep short pauses within phrases and retain a little context at both ends.
function vocalRanges(pcm: Buffer) {
  const ranges: { start: number; end: number }[] = [];
  const padding = BYTES_PER_SECOND / 2;
  for (let i = 0; i + 1 < pcm.length; i += 2) {
    if (Math.abs(pcm.readInt16LE(i)) < 64) continue;
    const last = ranges[ranges.length - 1];
    const end = Math.min(pcm.length, i + 2 + padding);
    if (last && i - last.end < 4 * BYTES_PER_SECOND) last.end = end;
    else ranges.push({ start: Math.max(0, i - padding), end });
  }
  return ranges;
}

function wav(pcm: Buffer) {
  const header = Buffer.alloc(44);
  header.write('RIFF'); header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVEfmt ', 8); header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(16000, 24); header.writeUInt32LE(BYTES_PER_SECOND, 28);
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write('data', 36); header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]).toString('base64');
}

export async function transcribeSongPcm(
  chunks: AsyncIterable<Buffer> | Buffer[],
  transcribe: (audio: string, signal: AbortSignal) => Promise<{segments?: Line[]}>,
  signal: AbortSignal, progress?: (seconds: number) => void,
) {
  let remaining: Buffer = Buffer.alloc(0), offset = 0;
  const lyrics: Line[] = [];
  async function append(size: number) {
    signal.throwIfAborted();
    const pcm = remaining.subarray(0, size), duration = size / BYTES_PER_SECOND;
    remaining = remaining.subarray(size);
    for (const {start, end} of vocalRanges(pcm)) {
      signal.throwIfAborted();
      const clip = pcm.subarray(start, end);
      const result = await transcribe(wav(clip), AbortSignal.any([signal, AbortSignal.timeout(240000)]));
      if (!Array.isArray(result.segments)) throw Error('歌词识别未返回时间信息');
      const at = offset + start / BYTES_PER_SECOND;
      for (const line of songSegments(result.segments, clip.length / BYTES_PER_SECOND)) {
        lyrics.push({ text: line.text, start: at + line.start, end: at + line.end });
      }
    }
    offset += duration;
    progress?.(offset);
  }
  for await (const chunk of chunks) {
    remaining = Buffer.concat([remaining, chunk]);
    while (remaining.length > WINDOW) await append(phraseBoundary(remaining));
  }
  if (remaining.length) await append(remaining.length);
  return songSegments(lyrics, offset);
}
