/* workbench-song-fixed-timings */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SongLyricTimeline = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // These are the local synthesized scores in audio.js. Equal divisions are
  // a classroom preview only, never evidence of alignment to a recording.
  const demoMelodies = new Set(['twinkle', 'row', 'mary', 'frere', 'london', 'macdonald']);
  const finite = value => typeof value === 'number' && Number.isFinite(value);

  const fixedMelodies = {
    twinkle: {
      duration: 35.76,
      starts: [2.77, 7.57, 12.37, 17.17, 21.97, 26.77],
      end: 31.57,
    },
    edelweiss: {
      duration: 73.67,
      starts: [8.94, 16.20, 23.44, 30.80, 38.20, 45.87, 53.54, 61.35],
      end: 69.00,
    },
    sunshine: {
      duration: 63.26,
      starts: [7.07, 13.05, 19.29, 25.55, 32.12, 38.02, 44.21, 50.35],
      end: 57.00,
    },
    'happy-clap': {
      duration: 89.42,
      starts: [8.10, 10.10, 12.10, 14.10, 16.10, 18.10, 20.10, 22.10],
      end: 24.10,
      verseCount: 5,
      verseDuration: 16.00,
    },
  };

  function isCombinedHappyLines(lines) {
    if (!Array.isArray(lines) || lines.length !== 8) return false;
    let matches = 0;
    for (const index of [1, 3, 7]) {
      const text = typeof lines[index]?.text === 'string' ? lines[index].text.trim() : '';
      if (!text) continue;
      const words = text.replace(/_{2,}/g, ' blank ').trim().split(/\s+/).filter(Boolean);
      const commaIdx = text.indexOf(',');
      const beforeCommaWords = commaIdx >= 0
        ? text.slice(0, commaIdx).replace(/_{2,}/g, ' blank ').trim().split(/\s+/).filter(Boolean).length
        : 0;
      if (words.length >= 6 || beforeCommaWords >= 4) matches++;
    }
    return matches >= 2;
  }

  function buildCycles(melodyId, preset, length, duration, lines) {
    const cap = value => Math.min(value, duration);
    if (melodyId === 'happy-clap') {
      if (isCombinedHappyLines(lines)) {
        const raw = [
          { starts: [8.10, 12.10, 16.10, 20.10, 24.10, 28.10, 32.10, 36.10], end: 40.10 },
          { starts: [40.10, 44.10, 48.10, 52.10, 56.10, 60.10, 64.10, 68.10], end: 72.10 },
          { starts: [72.10, 76.10, 80.10, 84.10], end: 88.10 },
        ];
        const cycles = raw
          .filter(cycle => cycle.starts[0] < duration)
          .map(cycle => {
            const end = cap(cycle.end);
            const starts = cycle.starts.filter(start => start < end);
            return { starts, end };
          })
          .filter(cycle => cycle.starts.length && cycle.end > cycle.starts[0]);
        if (cycles.length) return cycles;
      }
      const cycles = [];
      for (let v = 0; v < preset.verseCount; v++) {
        const base = +(preset.starts[0] + v * preset.verseDuration).toFixed(2);
        if (base >= duration) break;
        const end = cap(+(base + preset.verseDuration).toFixed(2));
        const starts = length === preset.starts.length
          ? Array.from({ length }, (_, index) => +(base + index * 2.00).toFixed(2))
          : Array.from({ length }, (_, index) => +(base + (end - base) * index / length).toFixed(3));
        if (starts.every((s, idx) => s < end && (idx === 0 || s > starts[idx - 1]))) {
          cycles.push({ starts, end });
        }
      }
      if (cycles.length) return cycles;
    }
    if (melodyId === 'sunshine' && length === 4) {
      const raw = [
        { starts: preset.starts.slice(0, 4), end: preset.starts[4] },
        { starts: preset.starts.slice(4, 8), end: preset.end },
      ].map(cycle => ({ starts: cycle.starts.slice(), end: cap(cycle.end) }))
       .filter(cycle => cycle.starts[0] < cycle.end && cycle.starts.every((s, idx) => idx === 0 || s > cycle.starts[idx - 1]));
      if (raw.length) return raw;
    }
    const firstStart = preset.starts[0];
    const end = cap(preset.end);
    const starts = length === preset.starts.length
      ? preset.starts.slice()
      : Array.from({ length }, (_, index) => +(firstStart + (end - firstStart) * index / length).toFixed(3));
    return [{ starts, end }];
  }

  function timelineFor(draft, duration) {
    const length = Array.isArray(draft && draft.lines) ? draft.lines.length : 0;
    const available = finite(duration) && duration > 0;
    const unavailable = { starts: [], duration: available ? duration : 0, source: 'unavailable' };
    if (!available || !length || typeof draft.melodyId !== 'string' || !draft.melodyId) return unavailable;

    const timing = draft.lyricTiming;
    if (timing && timing.melodyId === draft.melodyId &&
        finite(timing.duration) && Math.abs(timing.duration - duration) <= .001 &&
        Array.isArray(timing.starts) && timing.starts.length === length &&
        Array.from(timing.starts).every((start, index, starts) => finite(start) && start >= 0 && start < duration &&
          (index === 0 ? start >= 0 : start > starts[index - 1]))) {
      const end = finite(timing.end) && timing.end > timing.starts[length - 1] && timing.end <= duration ? timing.end : duration;
      const starts = timing.starts.slice();
      return { starts, end, cycles: [{ starts, end }], duration, source: 'aligned' };
    }

    const preset = fixedMelodies[draft.melodyId];
    if (preset && (draft.melodyId !== 'twinkle' || Math.abs(duration - preset.duration) <= 1.5)) {
      const cycles = buildCycles(draft.melodyId, preset, length, duration, draft.lines);
      return { starts: cycles[0].starts.slice(), end: cycles[0].end, cycles, duration, source: 'aligned' };
    }

    if (!demoMelodies.has(draft.melodyId)) return unavailable;
    const starts = Array.from({ length }, (_, index) => duration * index / length);
    return { starts, end: duration, cycles: [{ starts, end: duration }], duration, source: 'demo' };
  }

  function activeCycleAt(timeline, time) {
    if (!timeline || !finite(time)) return null;
    const cycles = Array.isArray(timeline.cycles) && timeline.cycles.length
      ? timeline.cycles
      : (Array.isArray(timeline.starts) && timeline.starts.length
        ? [{ starts: timeline.starts, end: finite(timeline.end) ? timeline.end : timeline.duration }]
        : []);
    for (let i = 0; i < cycles.length; i++) {
      const cycle = cycles[i];
      if (!cycle || !Array.isArray(cycle.starts) || !cycle.starts.length) continue;
      const cycleEnd = finite(cycle.end) ? cycle.end : timeline.duration;
      if (time >= cycle.starts[0] && time < cycleEnd) return { starts: cycle.starts, end: cycleEnd };
    }
    return null;
  }

  // Consume audio.js positions directly. Playback rate is already reflected in
  // those positions; applying it again here would make lyrics drift.
  function indexAt(timeline, time) {
    if (!timeline || !Array.isArray(timeline.starts) || !timeline.starts.length || !finite(time)) return -1;
    const cycle = activeCycleAt(timeline, time);
    if (!cycle) return -1;
    const starts = cycle.starts;
    let low = 0, high = starts.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (starts[middle] <= time) low = middle;
      else high = middle - 1;
    }
    return low;
  }

  function startAt(timeline, index) {
    if (!timeline || !Array.isArray(timeline.starts) || !Number.isInteger(index) || index < 0 || index >= timeline.starts.length) return null;
    return timeline.starts[index];
  }

  // This describes progress within a sentence, not recorded word timings.
  // Consume original audio position, including when paused or seeking backward.
  function progressAt(timeline, time) {
    if (!timeline || !['demo', 'aligned'].includes(timeline.source) || !finite(time) ||
        !finite(timeline.duration) || timeline.duration <= 0 ||
        !Array.isArray(timeline.starts) || !timeline.starts.length) return null;
    const starts = timeline.starts;
    for (let index = 0; index < starts.length; index++) {
      const start = starts[index];
      if (!finite(start) || start < 0 || start >= timeline.duration ||
          (index === 0 ? start < 0 : start <= starts[index - 1])) return null;
    }
    const cycle = activeCycleAt(timeline, time);
    if (!cycle) return null;
    const cStarts = cycle.starts;
    let low = 0, high = cStarts.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (cStarts[middle] <= time) low = middle;
      else high = middle - 1;
    }
    const start = cStarts[low];
    const end = low + 1 < cStarts.length ? cStarts[low + 1] : cycle.end;
    return { index: low, start, end, progress: Math.max(0, Math.min(1, (time - start) / (end - start))) };
  }

  function fixedDuration(id) {
    return fixedMelodies[id]?.duration || 0;
  }

  function lineRange(id, index, count, duration, lines) {
    if (!id || !Number.isInteger(index) || !Number.isInteger(count) || count < 1 || index < 0 || index >= count) return null;
    const total = finite(duration) && duration > 0 ? duration : fixedDuration(id);
    if (!total) return null;
    const timeline = timelineFor({ melodyId: id, lines: Array.isArray(lines) && lines.length === count ? lines : Array(count) }, total);
    if (!timeline || !timeline.starts.length || index >= timeline.starts.length) return null;
    const start = timeline.starts[index];
    const end = index + 1 < timeline.starts.length ? timeline.starts[index + 1] : (finite(timeline.end) ? timeline.end : total);
    return end > start ? { start, end } : null;
  }

  // The caller supplies grapheme count after segmentation. Equal coverage is
  // a visual sentence-progress aid; it does not infer pronunciation or rhythm.
  function glyphProgress(progress, count) {
    if (!finite(progress) || !Number.isInteger(count) || count < 0 || count > 0xffffffff) return [];
    const covered = Math.max(0, Math.min(1, progress)) * count;
    return Array.from({ length: count }, (_, index) => Math.max(0, Math.min(1, covered - index)));
  }

  return { timelineFor, indexAt, startAt, progressAt, glyphProgress, fixedDuration, lineRange };
});
