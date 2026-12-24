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

  window.WBUploadSong = async function (file, signal, report) {
    if (!file?.size || file.size > 50 * 1024 * 1024) throw Error('请选择 50 MB 以内的歌曲。');
    if (window.WBWorkbenchApi.offline) throw Error('请在联网工作台上传歌曲。');
    report('正在读取歌曲…');
    const duration = await readDuration(file, signal);
    signal.throwIfAborted();
    report('正在上传原曲…');
    const vocal = await window.WBWorkbenchApi.upload(file, 'music-audio', { signal });
    signal.throwIfAborted();
    return {
      id: crypto.randomUUID(), name: file.name.replace(/\.[^.]*$/, '').trim() || '上传歌曲',
      wholeTrack: true, duration, vocal_url: vocal,
    };
  };
})();
