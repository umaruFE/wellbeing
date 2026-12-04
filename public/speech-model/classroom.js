(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const game = document.body.dataset.game || ($('#answer-rows') ? 'energy' : '');
  const complete = $(game === 'flip' ? '#okBtn' : '#doneBtn');
  if (!complete || window.SpeakingCheck) return;

  const text = selector => $(selector)?.textContent.trim() || '';
  function reading() {
    switch (game) {
      case 'role': return text('.target');
      case 'flip': return text('#keybox').replace(/^ANSWER\s*:\s*/i, '');
      case 'energy': return text('.answer-row.active .answer-text');
      case 'words': return [...document.querySelectorAll('#sent .word')].map(node =>
        node.matches('.fill-word .word') && node.textContent === 'Your phrase' ? '___' : node.textContent).join(' ');
      case 'silly': return 'We like ' + text('#res_a .t') + ' with ' + text('#res_b .t') + '.';
      default: return text('#line');
    }
  }
  const replay = () => /again|再玩/i.test(complete.textContent);
  const paused = () => document.hidden || window.SS_LIFECYCLE?.paused;
  const helpOpen = () => !!$('.notes.on, #helpDialog[open]');
  const frame = window.frameElement;
  const embedded = frame && ['inline-game','player-frame'].includes(frame.id);
  const uiDoc = embedded ? frame.ownerDocument : document;
  const bar = uiDoc.createElement('section');
  bar.className = 'ss-reading-status';
  bar.setAttribute('aria-label', '口语评分');
  const line = uiDoc.createElement('span');
  line.setAttribute('role','status');
  const retry = uiDoc.createElement('button');
  retry.type = 'button';
  bar.append(line, retry);
  if (embedded) {
    const anchor = frame.id === 'inline-game' ? frame.closest('.preview-stage') : frame;
    anchor.parentElement.querySelector(':scope > .ss-reading-status')?.remove();
    anchor.after(bar);
  } else {
    const stage = $('#stage'), viewport = document.createElement('div');
    viewport.className = 'ss-game-viewport';
    stage.before(viewport); viewport.append(stage); document.body.append(bar);
    const fit = () => viewport.style.setProperty('--ss-fit', Math.min(viewport.clientWidth / stage.offsetWidth, viewport.clientHeight / stage.offsetHeight));
    new ResizeObserver(fit).observe(viewport);
  }
  if (!uiDoc.getElementById('ss-reading-style')) {
    const style = uiDoc.createElement('style');
    style.id = 'ss-reading-style';
    style.textContent = `
      .ss-reading-status{box-sizing:border-box;display:flex;align-items:center;gap:12px;justify-content:space-between;flex-wrap:wrap;
        padding:8px 16px;background:#f4f8f5;border-top:1px solid #cbd8cd;color:#213e30;font:600 14px/1.45 system-ui,sans-serif;text-align:left}
      .ss-reading-status span{flex:1 1 240px;overflow-wrap:anywhere;white-space:pre-line}
      .ss-reading-status button{color:#22563c;background:white;border:1px solid #719781;border-radius:6px;padding:5px 10px;font:inherit;cursor:pointer}
      .ss-reading-status button[hidden]{display:none}
      #player[open]:has(> .ss-reading-status),.speak-preview-window:modal:has(> .ss-reading-status){grid-template-rows:auto minmax(0,1fr) auto}
      .speak-preview-window:modal:has(> .ss-reading-status){grid-template-rows:minmax(0,1fr) auto auto}
      body:has(> .ss-game-viewport){display:grid!important;grid-template: minmax(0,1fr) auto / minmax(0,1fr)!important;align-items:stretch!important;justify-content:stretch!important;margin:0;height:100dvh;width:100%}
      .ss-game-viewport{display:grid;place-items:center;grid-template:minmax(0,1fr) / minmax(0,1fr);min-height:0;overflow:hidden}
      .ss-game-viewport > #stage{position:relative!important;inset:auto!important;margin:0!important;flex:none;transform-origin:center!important;transform:scale(var(--ss-fit,1))!important}`;
    uiDoc.head.append(style);
  }

  let current, promptKey = '', modelPromise, advancing = false;
  function display(message, label = '', action = null) {
    line.textContent = message;
    retry.hidden = !action;
    retry.textContent = label;
    retry.onclick = action;
  }
  const waiting = '进入本轮朗读环节后自动收音，读完点 COMPLETE 评分。';
  display(waiting);

  function getModel() {
    if (!modelPromise) modelPromise = (async () => {
      if (!window.Vosk) await new Promise((resolve,reject) => {
        const script = document.createElement('script');
        script.src = '/speech-model/vosk-0.0.8.js';
        script.onload = resolve; script.onerror = reject; document.head.append(script);
      });
      return window.Vosk.createModel('/speech-model/en-small-0.15.tar.gz', -1);
    })().catch(() => { modelPromise = null; throw Error('语音识别模型未能加载。'); });
    return modelPromise;
  }
  function stopMic(take) {
    clearTimeout(take.timer);
    if (take.node) take.node.onaudioprocess = null;
    take.source?.disconnect(); take.node?.disconnect();
    if (take.ownStream) take.stream?.getTracks().forEach(track => track.stop());
    if (take.ownContext && take.context && take.context.state !== 'closed') take.context.close().catch(() => {});
    take.source = take.node = take.context = null;
  }
  function discard() {
    const take = current;
    current = null;
    if (take) {
      stopMic(take); take.controller.abort(); take.rec?.remove(); take.rec = null; take.chunks.length = 0;
    }
  }
  function cancel() {
    discard(); promptKey = ''; display(waiting);
  }
  function repeatReading() {
    if (game === 'volume') { $('#recBtn')?.click(); return; }
    if (!paused() && !complete.disabled && !replay()) start();
  }
  function freeze() {
    if (!current || current.phase !== 'listening') return;
    stopMic(current); current.phase = 'captured';
    display('本轮朗读已收好，点 COMPLETE 评分。');
  }
  function prepareRecognizer(take) {
    return getModel().then(model => {
      take.controller.signal.throwIfAborted();
      if (!take.rec) {
        const rec = new model.KaldiRecognizer(take.rate);
        take.rec = rec; rec.setWords(true);
        rec.on('result', m => take.words.push(...(m.result?.result || [])));
        rec.on('error', () => { take.recError = true; });
        for (const pcm of take.chunks) rec.acceptWaveformFloat(pcm,take.rate);
        take.chunks.length = 0;
      }
      return model;
    });
  }
  async function start(sharedStream, sharedContext) {
    discard();
    const take = {phase:'opening', text:reading(), controller:new AbortController(), chunks:[], words:[],
      count:0, energy:0, clipped:0, ownStream:!sharedStream, ownContext:!sharedContext};
    current = take;
    display('正在打开麦克风，请在浏览器提示中允许使用。');
    try {
      take.stream = sharedStream || await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});
      if (current !== take) { stopMic(take); return; }
      take.context = sharedContext || new (window.AudioContext || window.webkitAudioContext)();
      if (take.context.state === 'suspended') {
        display('麦克风已就绪。', '启用收音', () => take.context?.resume());
        await take.context.resume();
      }
      if (current !== take) return;
      take.rate = take.context.sampleRate;
      take.node = take.context.createScriptProcessor(4096,1,1);
      take.node.onaudioprocess = event => {
        if (take.phase !== 'listening') return;
        const pcm = event.inputBuffer.getChannelData(0);
        take.count += pcm.length;
        for (const v of pcm) { take.energy += v*v; if (Math.abs(v) > .99) take.clipped++; }
        if (take.rec) take.rec.acceptWaveformFloat(pcm,take.rate);
        else take.chunks.push(pcm.slice());
      };
      take.source = take.context.createMediaStreamSource(take.stream);
      take.source.connect(take.node); take.node.connect(take.context.destination);
      take.phase = 'listening';
      prepareRecognizer(take).catch(() => {}); // A failed model download can be retried on COMPLETE.
      take.timer = setTimeout(freeze,90000);
      display('● 正在收音　请朗读，读完点 COMPLETE。');
    } catch (error) {
      if (current !== take) return;
      discard();
      display(error.name === 'NotAllowedError' ? '未取得麦克风权限。请允许使用后重试。' : '麦克风未能开启。', '重新收音', repeatReading);
    }
  }
  async function finishWords(take) {
    const model = await prepareRecognizer(take);
    const fence = new model.KaldiRecognizer(take.rate);
    try {
      // The worker processes messages in order. The second flush follows all speech results.
      const flushed = new Promise((resolve,reject) => {
        fence.on('result',resolve); fence.on('error',reject);
        take.controller.signal.addEventListener('abort',reject,{once:true});
      });
      take.rec.retrieveFinalResult();
      fence.acceptWaveformFloat(new Float32Array(512),take.rate); fence.retrieveFinalResult();
      await flushed;
      if (take.recError) throw Error('语音识别未完成，请重读。');
      return take.words.map(({word,conf}) => ({word,conf})).filter(w => /^[a-z]+(?:[-'][a-z]+)*$/.test(w.word) && Number.isFinite(w.conf));
    } finally { fence.remove(); }
  }
  // For an open word slot, compare the fixed words and use the pupil's phrase for the slot.
  function scoringText(target, words) {
    const parts = target.split('___');
    if (parts.length !== 2) return target;
    const count = part => (part.match(/[a-z]+(?:['-][a-z]+)*/gi) || []).length;
    return parts[0] + words.slice(count(parts[0]),Math.max(count(parts[0]),words.length-count(parts[1]))).map(w=>w.word).join(' ') + parts[1];
  }
  async function recognizedWords(take) {
    let timer;
    try {
      return await Promise.race([finishWords(take), new Promise((_,reject) => {
        timer = setTimeout(() => reject(Error('本地识别等待超时，请再读一次。')),120000);
      })]);
    } finally { clearTimeout(timer); }
  }
  async function submit() {
    const take = current;
    if (!take || take.phase === 'opening') {
      if (!take) display('尚未收到本轮朗读，请先启用麦克风。','重新收音', repeatReading);
      return false;
    }
    if (take.phase === 'submitting' || take.phase === 'scored') return false;
    freeze(); take.phase = 'submitting';
    display('正在评分…');
    try {
      if (!take.count || Math.sqrt(take.energy/take.count) < .001 || take.count < take.rate*.25) throw Error('没有听清本轮朗读，请再读一次。');
      if (!take.payload) {
        const words = await recognizedWords(take);
        if (!words.length) throw Error('没有识别到英文，请再读一次。');
        take.payload = {reference:scoringText(take.text,words),words,clipped:take.clipped/take.count};
      }
      take.controller.signal.throwIfAborted();
      const token = localStorage.getItem('token');
      const res = await fetch('/api/ai/verify-speaking',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
        body:JSON.stringify(take.payload),signal:AbortSignal.any([take.controller.signal,AbortSignal.timeout(90000)])});
      const out = await res.json();
      if (!res.ok || !out.data) throw Error(out.error || '评分服务暂不可用。');
      if (current !== take) return false;
      const result = out.data;
      take.phase = 'scored';
      display('发音匹配 '+result.pronunciation+' / 100　清晰度 '+result.clarity+' / 100\n'+result.feedback);
      return true;
    } catch (error) {
      if (current !== take) return false;
      if (take.payload) {
        take.phase = 'captured'; display((error.message || '评分未完成。')+' 可点 COMPLETE 重试。');
      } else {
        discard(); display(error.message || '请再读一次。', '重新收音', repeatReading);
      }
      return false;
    }
  }
  function sync() {
    if (game === 'volume' || paused()) return;
    if (game === 'flip' && /CORRECT/i.test(complete.textContent)) complete.textContent = '✓ COMPLETE';
    const key = !complete.disabled && !replay() && !helpOpen() ? reading() : '';
    if (key === promptKey) return;
    promptKey = key;
    if (key) start();
    else if (current?.phase === 'scored') discard(); // Leave the last score visible until the next reading.
    else cancel();
  }
  async function completeReading() {
    if (await submit() && !paused() && !complete.disabled && !replay()) {
      advancing = true;
      try { complete.click(); } finally { advancing = false; }
    }
  }
  function intercept(event) {
    if (game === 'volume' || advancing || paused() || helpOpen() || complete.disabled || replay()) return;
    if (event.type === 'click' && !complete.contains(event.target)) return;
    if (event.type === 'keydown') {
      if (event.code !== 'Space' || event.altKey || event.ctrlKey || event.metaKey ||
          event.target.closest('input,textarea,select,[contenteditable="true"]')) return;
      if (game === 'role' && event.target.closest('.role-replay')) return;
      if (game === 'words' && event.target.closest('button') && !complete.contains(event.target)) return;
    }
    event.preventDefault(); event.stopImmediatePropagation();
    if (!event.repeat) void completeReading();
  }
  if (game !== 'volume') {
    window.addEventListener('click',intercept,true);
    window.addEventListener('keydown',intercept,true);
    const observer = new MutationObserver(sync);
    for (const element of [complete,$('#sent'),$('#keybox'),$('#answer-rows'),$('#slotA'),$('#slotB'),$('#notes'),$('#helpDialog')]) {
      if (element) observer.observe(element,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','open','class'],characterData:true});
    }
    sync();
  }
  window.SpeakingCheck = {start,freeze,submit,cancel};
  window.SS_LIFECYCLE?.subscribe(({paused: hidden}) => { if (hidden) cancel(); else sync(); });
  addEventListener('pagehide',event => { cancel(); if (embedded && !event.persisted) bar.remove(); });
})();
