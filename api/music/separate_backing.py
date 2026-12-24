"""Extract the instrumental of the supplied master without changing its timeline."""
import argparse
import json
import os

import numpy as np
import soundfile as sf
import torch
from song_stems import separate
from demucs.pretrained import get_model

parser = argparse.ArgumentParser()
parser.add_argument('source')
parser.add_argument('output')
args = parser.parse_args()
torch.set_num_threads(min(6, max(1, (os.cpu_count() or 1) - 1)))
data, rate = sf.read(args.source, dtype='float32', always_2d=True)
if not 0 < len(data) / rate <= 121 or data.shape[1] not in (1, 2):
    raise ValueError('Expected a mono/stereo song of at most 120 seconds')
model = get_model('htdemucs')
model.eval()
# CPU also works on Linux and avoids unsupported MPS operators in the model.
backing, _ = separate(model, data, rate, progress=True)
peak = backing.abs().max().item()
if peak > 0.99:
    backing = backing * (0.99 / peak)
out = backing.T.numpy()
if not np.isfinite(out).all() or np.sqrt(np.mean(out ** 2)) < 1e-7:
    raise ValueError('Separated instrumental is invalid or silent')
sf.write(args.output, out, rate, format='FLAC', subtype='PCM_24')
print(json.dumps({'actualDuration': len(data) / rate, 'sampleRate': rate,
                  'sampleCount': len(data), 'channels': 2,
                  'method': 'demucs_htdemucs_non_vocal_stems'}))
