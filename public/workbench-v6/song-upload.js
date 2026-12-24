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
    const duration = await readDuration(file, signal);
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
        const progress = data.processed > 0 ? ' ' + Math.min(99, Math.floor(data.processed / duration * 100)) + '%' : '';
        report(data.message + progress);
        await pollDelay(signal);
      }
    } finally { signal.removeEventListener('abort', cancel); }
  };
})();
