(function () {
  'use strict';

  // Read the container metadata without decoding or resampling the entire song.
  async function readDuration(file, signal) {
    signal.throwIfAborted();
    const audio = new Audio();
    const url = URL.createObjectURL(file);
    let abort;
    try {
      audio.preload = 'metadata';
      return await new Promise((resolve, reject) => {
        abort = () => reject(signal.reason);
        audio.onerror = () => reject(new Error('无法读取歌曲，请选择浏览器支持的音频文件。'));
        audio.onloadedmetadata = () => {
          if (Number.isFinite(audio.duration) && audio.duration > 0) resolve(audio.duration);
          else reject(new Error('无法读取歌曲时长，请检查音频文件。'));
        };
        signal.addEventListener('abort', abort, { once: true });
        audio.src = url;
      });
    } finally {
      signal.removeEventListener('abort', abort);
      audio.onerror = audio.onloadedmetadata = null;
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
    }
  }

  const endpoint = '/api/ai/transcribe-song';

  function pollDelay(signal) {
    signal.throwIfAborted();
    return new Promise((resolve, reject) => {
      const abort = () => { clearTimeout(timer); reject(signal.reason); };
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', abort);
        resolve();
      }, 1800);
      signal.addEventListener('abort', abort, { once: true });
    });
  }

  window.WBUploadSong = async function (file, signal, report) {
    const api = window.WBWorkbenchApi;
    if (!file?.size || file.size > 50 * 1024 * 1024) throw Error('请选择 50 MB 以内的歌曲。');
    if (api.offline) throw Error('请在联网工作台上传歌曲。');
    report('正在读取歌曲…');
    // Browsers may reject WMA even for metadata. Use the server's decoded timeline.
    const duration = /\.wma$/i.test(file.name) ? 0 : await readDuration(file, signal);
    signal.throwIfAborted();
    report('正在上传原曲…');
    const form = new FormData();
    form.append('mode', 'import');
    form.append('audio', file, file.name);
    const { jobId } = await api.request(endpoint, { method: 'POST', body: form, signal });
    if (!jobId) throw Error('后台没有返回歌曲任务，请检查服务版本。');
    const cancel = () => api.request(endpoint, {
      method: 'POST', body: { jobId, action: 'cancel' }, timeout: 10000,
    }).catch(() => {});
    signal.addEventListener('abort', cancel, { once: true });
    try {
      while (true) {
        signal.throwIfAborted();
        const { data } = await api.request(endpoint, { method:'POST', body:{ jobId, action:'status' }, signal });
        signal.throwIfAborted();
        if (data?.status === 'ready') {
          if (!data.vocal_url || !(data.duration > 0)) throw Error('歌曲处理结果不完整，请重试。');
          const lyrics = Array.isArray(data.lyrics) ? data.lyrics : [];
          return {
            id: jobId, name: file.name.replace(/\.[^.]*$/, '').trim() || '上传歌曲',
            duration: data.duration, vocal_url: data.vocal_url, instrumental_url: data.instrumental_url,
            uploadedSong: true, wholeTrack: !lyrics.length, lyrics, warning: data.warning,
          };
        }
        if (data?.status !== 'pending') throw Error(data?.message || '歌曲处理已中断，请重试。');
        const total = data.duration || duration;
        let progress = '';
        if (data.processed > 0) {
          progress = total > 0 ? ' ' + Math.min(99, Math.floor(data.processed / total * 100)) + '%'
            : ' 已处理 ' + Math.floor(data.processed) + ' 秒';
        }
        report(data.message + progress);
        await pollDelay(signal);
      }
    } finally { signal.removeEventListener('abort', cancel); }
  };

  // Optional local fallback if speech recognition yielded no timed lines.
  // An empty timestamp ends the preceding line before an interlude or outro.
  window.WBUploadSong.readLrc = async function (file, duration) {
    if (!file.size || file.size > 256 * 1024) throw Error('请选择 256 KB 以内的 LRC 歌词文件。');
    const text = await file.text();
    if (text.includes('\uFFFD')) throw Error('请将歌词另存为 UTF-8 编码的 LRC 文件。');
    const lyrics = [];
    let previous = -1;
    for (const [index, raw] of text.split(/\r?\n/).entries()) {
      const line = raw.trim();
      if (!line || /^\[(ti|ar|al|by|length|re|ve):.*\]$/i.test(line)) continue;
      const mark = /^\[(\d+):([0-5]\d(?:\.\d{1,3})?)\]\s*(.*)$/.exec(line);
      if (!mark || mark[3].startsWith('[')) throw Error('第 ' + (index + 1) + ' 行请使用 [分:秒.百分秒] 歌词，每行一个时间。');
      const start = Number(mark[1]) * 60 + Number(mark[2]);
      if (start <= previous || start > duration || (mark[3] && start === duration)) {
        throw Error('第 ' + (index + 1) + ' 行时间重复、倒序或超出歌曲时长，请核对歌曲版本。');
      }
      if (lyrics.length && lyrics.at(-1).end === duration) lyrics.at(-1).end = start;
      if (mark[3]) lyrics.push({text:mark[3], start, end:duration});
      previous = start;
    }
    if (!lyrics.length) throw Error('没有读到带时间的歌词，请检查 LRC 文件。');
    return lyrics;
  };
})();
