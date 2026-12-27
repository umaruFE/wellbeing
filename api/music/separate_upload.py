"""Decode a teacher upload and stream time-aligned stems using bounded memory."""
import json
import os
from pathlib import Path
import subprocess
import sys

import julius
import numpy as np
import torch
from demucs.pretrained import get_model
from ffmpeg_runtime import find_ffmpeg
from song_stems import separate


def has_clear_vocals(vocal_energy, mix_energy, vocal_peak):
    # Tiny residuals left by Demucs on backing tracks otherwise get amplified
    # into spurious words. Keep quiet recordings and songs with long intros.
    return vocal_peak >= 0.02 or (vocal_peak > 0 and vocal_energy > mix_energy * 0.0001)


def process(source):
    base = source.parent
    fmt = {'.mp3': 'mp3', '.m4a': 'mov', '.wav': 'wav', '.aac': 'aac',
           '.ogg': 'ogg', '.flac': 'flac', '.wma': 'asf'}[source.suffix.lower()]
    torch.set_num_threads(min(6, max(1, (os.cpu_count() or 1) - 1)))
    model = get_model('htdemucs').eval()
    rate = model.samplerate
    ffmpeg = [find_ffmpeg(), '-nostdin', '-loglevel', 'error']
    pcm = ['-ac', '2', '-ar', str(rate), '-f', 'f32le']
    decode = ffmpeg + ['-protocol_whitelist', 'file', '-f', fmt, '-i', str(source),
                       '-map', '0:a:0', '-vn', *pcm, 'pipe:1']
    if fmt == 'asf':
        # Make a browser-playable mix from the same decode as the stems.
        # Keep the original PCM (not re-encoded MP3) for separation and ASR.
        # Some ASF timestamps jump backwards. Match the PCM sample clock instead.
        decode += ['-map', '0:a:0', '-map_metadata', '-1', '-af', 'asetpts=N/SR/TB',
                   '-ac', '2', '-ar', str(rate),
                   '-codec:a', 'libmp3lame', '-b:a', '192k', '-y', str(source.with_suffix('.mp3'))]
    encode = ffmpeg + ['-y', *pcm, '-i', 'pipe:0', '-codec:a', 'libmp3lame',
                       '-b:a', '160k', str(base / 'backing.mp3')]
    # Context on both sides prevents a new track or a dropped sample at chunk joins.
    block = rate * 40
    margin = rate
    total = 0
    peak = 0
    mix_energy = vocal_energy = vocal_peak = 0.0
    with subprocess.Popen(decode, stdout=subprocess.PIPE) as reader, \
            subprocess.Popen(encode, stdin=subprocess.PIPE) as writer, \
            (base / 'voice.pcm').open('wb') as voice:
        def read(n):
            return np.frombuffer(reader.stdout.read(n * 8), dtype='<f4').reshape(-1, 2)

        before = np.empty((0, 2), dtype=np.float32)
        pending = read(block + margin)
        while len(pending):
            count = min(block, len(pending))
            window = np.concatenate((before, pending))
            active = slice(len(before), len(before) + count)
            if np.max(np.abs(window)) < 1e-7:
                music = torch.zeros(2, count)
                singer = torch.zeros(count)
            else:
                backing, vocal = separate(model, window, rate)
                music, singer = backing[:, active], vocal[active]
            if not torch.isfinite(music).all() or not torch.isfinite(singer).all():
                raise ValueError('Invalid separated audio')
            peak = max(peak, music.abs().max().item())
            mix_energy += np.square(window[active]).sum(dtype=np.float64) / 2
            vocal_energy += singer.square().sum(dtype=torch.float64).item()
            vocal_peak = max(vocal_peak, singer.abs().max().item())
            writer.stdin.write(music.T.numpy().astype('<f4', copy=False).tobytes())
            samples = julius.resample_frac(singer, rate, 16000)
            voice.write((samples.clamp(-1, 1) * 32767).numpy().astype('<i2').tobytes())
            total += count
            print(json.dumps({'processed': total / rate}), flush=True)
            before = pending[count - margin:count] if count >= margin else pending
            pending = np.concatenate((pending[count:], read(block)))
        writer.stdin.close()
        if reader.wait() or writer.wait() or not total:
            raise ValueError('Audio decoding or encoding failed')
    print(json.dumps({'duration': total / rate, 'hasBacking': peak > 1e-6,
                      'hasVocals': bool(has_clear_vocals(vocal_energy, mix_energy, vocal_peak))}), flush=True)


if __name__ == '__main__':
    process(Path(sys.argv[1]))
