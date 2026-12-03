(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.YogaPlayback = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Browser-local English speech; progress is a visual estimate, not phoneme alignment.
  function createPlayer(options = {}) {
    const env = options.env || (typeof window !== 'undefined' ? window : globalThis);
    const synth = env.speechSynthesis;
    const Utterance = env.SpeechSynthesisUtterance;
    const schedule = options.schedule || ((fn, ms) => env.setTimeout(fn, ms));
    const unschedule = options.unschedule || (id => env.clearTimeout(id));
    const now = options.now || (() => env.performance ? env.performance.now() : Date.now());
    const onProgress = options.onProgress || (() => {});
    const onStatus = options.onStatus || (() => {});
    let state = 'idle', message = '', progress = 0, run = 0, destroyed = false;
    let utterance = null, tick = null, startup = null, cancelVoiceWait = null;
    let lastTick = 0, activeMs = 0, durationMs = 0, boundaryTarget = 0;

    function status(next, detail = '') {
      state = next; message = detail;
      onStatus({ state, message });
    }
    function publishProgress(value) {
      progress = Math.max(0, Math.min(1, value));
      onProgress(progress);
    }
    function clearTimers() {
      if (tick !== null) unschedule(tick);
      if (startup !== null) unschedule(startup);
      tick = startup = null;
      if (cancelVoiceWait) cancelVoiceWait();
      cancelVoiceWait = null;
    }
    function cancelCurrent() {
      run++;
      clearTimers();
      const hadUtterance = !!utterance;
      utterance = null;
      if (hadUtterance && synth) {
        try { synth.cancel(); } catch (_) { /* All callbacks are already invalidated. */ }
      }
    }
    function fail(token, detail) {
      if (token !== run || destroyed) return;
      cancelCurrent();
      status('error', detail);
    }
    function localEnglishVoice() {
      const voices = synth.getVoices().filter(voice => voice.localService === true && /^en(?:[-_]|$)/i.test(voice.lang));
      return voices.find(voice => /premium|enhanced|natural|neural/i.test(voice.name))
        || voices.find(voice => voice.default) || voices[0];
    }
    function waitForVoice(token) {
      const ready = localEnglishVoice();
      if (ready) return Promise.resolve(ready);
      return new Promise(resolve => {
        let settled = false, timer;
        const finish = voice => {
          if (settled) return;
          settled = true;
          if (timer !== undefined) unschedule(timer);
          if (synth.removeEventListener) synth.removeEventListener('voiceschanged', changed);
          cancelVoiceWait = null;
          resolve(voice);
        };
        const changed = () => {
          if (token !== run || destroyed) return finish(null);
          try { const voice = localEnglishVoice(); if (voice) finish(voice); }
          catch (_) { finish(null); }
        };
        cancelVoiceWait = () => finish(null);
        if (synth.addEventListener) synth.addEventListener('voiceschanged', changed);
        timer = schedule(() => {
          try { finish(token === run ? localEnglishVoice() || null : null); }
          catch (_) { finish(null); }
        }, 2200);
        changed();
      });
    }
    function advance(token) {
      if (token !== run || state !== 'playing') return;
      const elapsed = Math.max(0, now() - lastTick);
      lastTick = now();
      activeMs += elapsed;
      // Never claim completion until the actual speech end event arrives.
      publishProgress(Math.min(0.96, progress + Math.max(elapsed / durationMs, (boundaryTarget - progress) * 0.12)));
      if (activeMs > Math.max(30000, durationMs * 4)) {
        fail(token, '朗读长时间未结束，请重播本页；若仍失败，请检查本机英文语音。');
        return;
      }
      tick = schedule(() => advance(token), 40);
    }
    async function play(text, voiceOptions = {}) {
      if (destroyed) return false;
      cancelCurrent();
      publishProgress(0);
      const token = run;
      const spokenText = typeof text === 'string' ? text.trim() : '';
      if (!synth || !Utterance) {
        status('error', '当前浏览器不支持英文朗读，请使用支持语音合成的桌面浏览器。');
        return false;
      }
      if (!spokenText) {
        status('error', '本页没有可朗读的英语内容，请先补齐课程内容。');
        return false;
      }
      status('starting', '正在准备本机英文语音…');
      let voice;
      try { voice = await waitForVoice(token); }
      catch (_) { fail(token, '无法读取本机英文语音，请检查系统语音设置后重试。'); return false; }
      if (token !== run || destroyed) return false;
      if (!voice) {
        fail(token, '本机英文语音不可用，请安装或启用系统英文语音后重试。');
        return false;
      }
      try {
        utterance = new Utterance(spokenText);
        const current = utterance;
        current.voice = voice;
        current.lang = voice.lang;
        current.rate = Number.isFinite(voiceOptions.rate) ? Math.max(0.5, Math.min(1.5, voiceOptions.rate)) : 0.96;
        current.pitch = Number.isFinite(voiceOptions.pitch) ? Math.max(0.5, Math.min(1.5, voiceOptions.pitch)) : 1;
        durationMs = Math.max(1800, spokenText.split(/\s+/).length / 110 * 60000);
        activeMs = 0; boundaryTarget = 0;
        current.onstart = () => {
          if (token !== run || destroyed || state !== 'starting') return;
          unschedule(startup); startup = null;
          lastTick = now();
          status('playing');
          tick = schedule(() => advance(token), 40);
        };
        current.onboundary = event => {
          if (token !== run || state !== 'playing') return;
          if (Number.isFinite(event.charIndex)) boundaryTarget = Math.max(boundaryTarget, Math.min(0.96, event.charIndex / spokenText.length));
        };
        current.onend = () => {
          if (token !== run || destroyed) return;
          run++; // Discard duplicate or delayed events from this completed utterance.
          clearTimers(); utterance = null;
          publishProgress(1);
          status('ended', '本页示范已结束，可重播或手动翻页。');
          if (options.onEnd) options.onEnd();
        };
        current.onerror = () => fail(token, '英文朗读未能完成，请重播本页；若仍失败，请检查本机语音设置。');
        startup = schedule(() => fail(token, '英文朗读启动超时，请点击重播本页。'), 10000);
        synth.speak(current);
        return true;
      } catch (_) {
        fail(token, '无法启动英文朗读，请重播本页。');
        return false;
      }
    }
    function pause() {
      if (state !== 'playing' || destroyed) return false;
      try { synth.pause(); }
      catch (_) { fail(run, '朗读暂停失败，请重播本页。'); return false; }
      if (tick !== null) unschedule(tick);
      tick = null;
      status('paused', '已暂停');
      return true;
    }
    function resume() {
      if (state !== 'paused' || destroyed) return false;
      try { synth.resume(); }
      catch (_) { fail(run, '朗读恢复失败，请重播本页。'); return false; }
      lastTick = now();
      status('playing');
      const token = run;
      tick = schedule(() => advance(token), 40);
      return true;
    }
    function stop() {
      cancelCurrent();
      publishProgress(0);
      status('idle');
    }
    return {
      play, pause, resume, stop,
      replay: play,
      destroy() { stop(); destroyed = true; },
      getState() { return { state, message, progress }; }
    };
  }
  return { createPlayer };
});
