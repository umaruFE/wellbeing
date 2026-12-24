"""Separate a recording, keeping the exact input sample count for both stems."""
import julius
import torch
from demucs.apply import apply_model


def separate(model, data, rate, *, progress=False):
    wave = torch.from_numpy(data.T.copy())
    if wave.shape[0] == 1:
        wave = wave.repeat(2, 1)
    wave = julius.resample_frac(wave, rate, model.samplerate)
    reference = wave.mean(0)
    mean, std = reference.mean(), reference.std().clamp_min(1e-8)
    with torch.inference_mode():
        stems = apply_model(model, ((wave - mean) / std)[None], device='cpu',
                            shifts=0, split=True, overlap=0.15, progress=progress)[0]
        stems = stems * std + mean
        vocal = model.sources.index('vocals')
        backing = stems[[i for i in range(len(stems)) if i != vocal]].sum(0)
        vocals = stems[vocal].mean(0)

        def restore(samples):
            result = julius.resample_frac(samples, model.samplerate, rate)[..., :len(data)]
            return torch.nn.functional.pad(result, (0, len(data) - result.shape[-1]))

        return restore(backing), restore(vocals)
