(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const game = document.body.dataset.game || ($('#answer-rows') ? 'energy' : '');
  const casePractice = new URLSearchParams(location.search).get('practice') === 'case';
  const complete = $(game === 'flip' ? '#okBtn' : '#doneBtn');
  if (!complete || window.SpeakingCheck) return;

  const text = selector => $(selector)?.textContent.trim() || '';
  function reading() {
    switch (game) {
      case 'role': return text('.target');
      case 'flip': return finalReading() ? text('#rvCap') : text('#keybox').replace(/^ANSWER\s*:\s*/i, '');
      case 'energy': return text('.answer-row.active .answer-text');
      case 'words': return [...document.querySelectorAll('#sent .word')].map(node =>
        node.matches('.fill-word .word') && node.textContent === 'Your phrase' ? '___' : node.textContent).join(' ');
      case 'silly': return 'We like ' + text('#res_a .t') + ' with ' + text('#res_b .t') + '.';
      case 'tempo': {
        const rows = [...document.querySelectorAll('#line .tempo-row, #line .sent')];
        return rows.length ? rows.map(row=>row.textContent.trim()).join('\n') : text('#line');
      }
      default: return text('#line');
    }
  }
  const names = {role:'角色扮演',tempo:'节奏挑战',volume:'音量挑战',energy:'情绪应答',words:'动作挑战',silly:'离谱问答机',flip:'翻牌问答'};
  const paused = () => document.hidden || window.SS_LIFECYCLE?.paused;
  const helpOpen = () => !!$('.notes.on, #helpDialog[open], .notes[aria-modal="true"]:not([hidden])');
  const finalReading = () => game === 'flip' && $('#rv').classList.contains('on');
  const replay = () => /again|再玩/i.test(complete.textContent);
  const sheet = document.createElement('link');
  sheet.rel = 'stylesheet';
  sheet.href = '/speech-model/reading.css' + new URL(document.currentScript.src).search;
  document.head.append(sheet);
  document.body.insertAdjacentHTML('beforeend', `<dialog id="speakingReading" class="role-reading" aria-labelledby="roleHeading" lang="zh-CN">
  <button type="button" id="roleClose" class="reading-close" aria-label="返回活动">×</button>
  <header class="reading-header">
    <p id="readingContext"></p>
    <h2 id="roleHeading" aria-live="polite"></h2>
  </header>
  <section class="reading-main">
    <aside class="reading-character">
      <img id="readingPortrait" alt="">
      <div><strong id="readingName" lang="en"></strong><span id="readingVoice" lang="en"></span></div>
      <button type="button" id="readingReplay">重听角色音效</button>
    </aside>
    <dl class="reading-scores" hidden>
      <div><dt>发音匹配</dt><dd><b id="pronunciationScore"></b><small> / 100</small></dd></div>
      <div><dt>清晰度</dt><dd><b id="clarityScore"></b><small> / 100</small></dd></div>
    </dl>
    <p id="readingSentence" lang="en"></p>
      <div id="readingResults" hidden>
      <p id="readingVerdict" hidden></p>
      <p class="reading-transcript">听到的朗读：<span id="readingTranscript" lang="en"></span></p>
    </div>
    <p id="readingStatus" role="status"></p>
    <div class="reading-actions">
      <button type="button" id="readingAction" autofocus>开始朗读</button>
      <button type="button" id="readingAgain" hidden>再读一次</button>
    </div>
  </section>
</dialog>`);
  const dialog = $('#speakingReading'), action = $('#readingAction'), again = $('#readingAgain');
  dialog.dataset.activity = game;
  let recordingButton, buttonLabel;
  const warm = () => getModel().catch(() => {});
  const trigger = () => finalReading() ? $('#againBtn') : game === 'volume' ? $('#recBtn') : complete;
  function restoreButton() {
    if (!recordingButton) return;
    labelButton(recordingButton, finalReading() ? '朗读完整介绍' : '开始朗读');
    recordingButton.removeAttribute('aria-live');
    recordingButton.removeAttribute('data-reading-phase');
    recordingButton = null;
  }
  let current, promptKey = '', modelPromise, advancing = false;

  function context() {
    switch (game) {
      case 'tempo': return text('#spres .speed-result') || text('.speed-result');
      case 'energy': return [text('.answer-row.active .mood-name'), text('#question')].filter(Boolean).join(' · ');
      case 'volume': return text('#volume-target');
      case 'flip': return finalReading() ? '完整介绍' : text('#qno');
      case 'silly': return text('.qwrap .q');
      default: return '';
    }
  }
  function showRecording(phase, message) {
    if (!recordingButton) return;
    dialog.dataset.phase = phase;
    buttonLabel = message;
    labelButton(recordingButton,message);
    recordingButton.dataset.readingPhase = phase;
  }
  function microphoneError(message) {
    cancel();
    restoreButton();
    const tip = finalReading() ? $('.rv-sub') : $('#tip-copy') || $('#ftip') || $('#tip');
    tip.textContent = message;
    trigger().focus();
  }
  function show(phase, message, label, handler) {
    // Retrying a captured recording keeps its feedback card open.
    if (recordingButton && phase === 'submitting') {
      showRecording(phase,message);
      return;
    }
    dialog.dataset.phase = phase;
    restoreButton();
    if (!dialog.open) dialog.showModal();
    $('#roleHeading').textContent = {submitting:'正在评分',
      captured:'评分暂未完成',unscored:'本轮未能评分',scored:'本轮朗读评分'}[phase];
    $('#readingSentence').hidden = phase === 'unscored';
    $('#readingStatus').textContent = message;
    $('#readingReplay').disabled = phase !== 'scored';
    $('#readingResults').hidden = phase !== 'scored';
    dialog.querySelector('.reading-scores').hidden = phase !== 'scored';
    again.hidden = !['scored','captured'].includes(phase);
    action.hidden = !handler;
    action.textContent = label || '';
    action.onclick = handler || null;
  }
  function open() {
    if (recordingButton || paused() || helpOpen() || !reading()) return;
    const role = window.RoleCardReading?.selected();
    if (game === 'role' && !role) return;
    if (role) {
      $('#readingPortrait').src = role.portrait;
      $('#readingName').textContent = role.n;
      $('#readingVoice').textContent = role.voice;
    }
    const detail = context();
    $('#readingContext').textContent = detail ? names[game]+' · '+detail : names[game];
    $('#readingSentence').textContent = reading();
    if (dialog.open) dialog.close();
    recordingButton = trigger();
    recordingButton.setAttribute('aria-live','polite');
    warm();
    if (game === 'volume') window.VolumeReading.start();
    else start();
  }
  function countdown(seconds) {
    window.RoleCardReading?.countdown?.(seconds);
    showRecording('countdown','准备朗读 · ' + seconds);
  }
  function showResult(result) {
    for (const [id, score] of [['pronunciationScore', result.pronunciation], ['clarityScore', result.clarity]]) {
      const field = document.getElementById(id);
      field.textContent = score;
      field.closest('dd').style.setProperty('--score-fill', Math.max(0, Math.min(100, score)) + '%');
    }
    $('#readingTranscript').textContent = result.transcript;
    const verdict = game === 'volume' ? text('#volume-verdict') : '';
    $('#readingVerdict').textContent = verdict;
    $('#readingVerdict').hidden = !verdict;
    show('scored',result.feedback,game === 'flip' && !finalReading() ? '继续' : '下一轮',()=>leave(true));
    action.focus();
  }
  function leave(next) {
    const scored = dialog.dataset.phase === 'scored';
    dialog.close();
    cancel();
    if (!scored) return;
    advancing = true;
    try {
      if (game === 'role') {
        window.RoleCardReading.finish();
        if (next) window.RoleCardReading.reset();
      } else if (game === 'volume') {
        window.VolumeReading.finish(next);
      } else if (finalReading()) {
        $('#againBtn').click();
      } else {
        complete.click();
        if (next && game !== 'flip' && replay()) complete.click();
      }
    } finally { advancing = false; }
  }
  again.onclick = open;
  $('#readingReplay').onclick = () => window.RoleCardReading?.replay();
  $('#roleClose').onclick = () => leave(false);
  dialog.addEventListener('cancel',event => { event.preventDefault(); leave(false); });
  dialog.addEventListener('keydown',event => { event.stopPropagation(); });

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
    discard();
    window.VolumeReading?.stop(false);
    window.RoleSound?.stop();
  }
  function showUnscored(message) {
    cancel();
    show('unscored',message,'再读一次',open);
    action.focus();
  }
  function freeze() {
    if (!current || current.phase !== 'listening') return;
    current.phase = 'captured'; stopMic(current);
    window.VolumeReading?.stop(true);
  }
  function prepareRecognizer(take) {
    return getModel().then(model => {
      take.controller.signal.throwIfAborted();
      if (!take.rec) {
        const rec = new model.KaldiRecognizer(take.rate);
        take.rec = rec; rec.setWords(true);
        rec.on('result', m => {
          take.words.push(...(m.result?.result || []));
          take.partialCount = 0;
          if (game === 'tempo' && take.words.length >= take.expectedCount && m.result?.result?.length) take.beatEndpoint = true;
        });
        rec.on('partialresult', m => {
          take.partialCount = (m.result?.partial?.match(/[a-z]+(?:[-'][a-z]+)*/gi) || []).length;
        });
        rec.on('error', () => { take.recError = true; });
        for (const pcm of take.chunks) rec.acceptWaveformFloat(pcm,take.rate);
        take.chunks.length = 0;
      }
      return model;
    });
  }
  // Use the captured audio clock. A pause before the child starts is not an endpoint.
  function checkPause(take, rms, seconds) {
    const elapsed = take.count / take.rate;
    const threshold = Math.max(game === 'volume' ? .00055 : .006, take.noise * 2.6);
    const minVoice = take.expectedCount <= 2 ? .12 : .3;
    if (rms >= threshold) {
      take.voiced += seconds;
      take.lastVoice = elapsed;
    } else if (take.voiced < minVoice) {
      take.noise = .92 * take.noise + .08 * rms;
    }
    // Early in a sentence, leave extra time for a child to remember the next word.
    const pause = take.words.length + take.partialCount >= take.expectedCount ? 1.6 : 3.8;
    if (take.voiced >= minVoice && (elapsed - take.lastVoice >= pause || take.beatEndpoint)) {
      void submit();
    } else if (elapsed >= 15 && take.voiced < minVoice && !take.words.length && !take.partialCount) {
      showUnscored('没有听到清楚的朗读。请检查麦克风输入，再读一次。');
    }
  }
  async function start(sharedStream, sharedContext) {
    if (!recordingButton || paused()) return;
    discard();
    window.RoleSound?.stop();
    window.speechSynthesis?.cancel();
    const take = {phase:'opening', text:reading(), controller:new AbortController(), chunks:[], words:[],
      count:0, energy:0, clipped:0, ownStream:!sharedStream, ownContext:!sharedContext};
    Object.assign(take, {noise:game === 'volume' ? .0003 : .002, voiced:0, lastVoice:0, partialCount:0,
      expectedCount:Math.max(1,(take.text.match(/[a-z]+(?:[-'][a-z]+)*/gi) || []).length)});
    current = take;
    showRecording('opening','正在开启麦克风…');
    try {
      const AudioEngine = window.AudioContext || window.webkitAudioContext;
      if (!sharedContext) {
        // Unlock audio with the start button's gesture, before waiting for permission.
        take.context = new AudioEngine();
        if (take.context.state === 'suspended') take.context.resume().catch(() => {});
      }
      take.stream = sharedStream || await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});
      if (current !== take) { stopMic(take); return; }
      take.stream.getAudioTracks()[0]?.addEventListener('ended', () => {
        if (current !== take || !['opening','listening'].includes(take.phase)) return;
        microphoneError('麦克风已断开。请重新连接后再点「开始朗读」。');
      },{once:true,signal:take.controller.signal});
      take.context = sharedContext || take.context || new AudioEngine();
      if (take.context.state === 'suspended') {
        let timer;
        try {
          await Promise.race([take.context.resume(), new Promise((_,reject) => {
            timer = setTimeout(() => reject(Error('麦克风未能开启。')),4000);
          })]);
        } finally { clearTimeout(timer); }
      }
      if (current !== take) return;
      if (!sharedStream) {
        for (let seconds = 3; seconds > 0; seconds--) {
          countdown(seconds);
          await new Promise(resolve => setTimeout(resolve,1000));
          if (current !== take) return;
        }
      }
      take.rate = take.context.sampleRate;
      take.node = take.context.createScriptProcessor(4096,1,1);
      take.node.onaudioprocess = event => {
        if (take.phase !== 'listening') return;
        const pcm = event.inputBuffer.getChannelData(0);
        take.count += pcm.length;
        let energy = 0;
        for (const v of pcm) { energy += v*v; if (Math.abs(v) > .99) take.clipped++; }
        take.energy += energy;
        if (take.rec) take.rec.acceptWaveformFloat(pcm,take.rate);
        else take.chunks.push(pcm.slice());
        checkPause(take,Math.sqrt(energy/pcm.length),pcm.length/take.rate);
      };
      take.source = take.context.createMediaStreamSource(take.stream);
      take.source.connect(take.node); take.node.connect(take.context.destination);
      take.phase = 'listening';
      prepareRecognizer(take).catch(() => {}); // A failed model download can be retried on COMPLETE.
      take.timer = setTimeout(submit,90000);
      window.WordsReading?.follow();
      showRecording('listening','正在录音 · 读完了');
    } catch (error) {
      if (current !== take) return;
      microphoneError(error.name === 'NotAllowedError' ? '请允许使用麦克风，然后再点「开始朗读」。' : '麦克风未能开启，请检查设备后再试。');
    }
  }
  async function finishWords(take, model) {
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
    if (!take.rec) show('submitting','正在加载识别模型…');
    take.modelUnavailable = false;
    const model = await prepareRecognizer(take).catch(error => {
      take.modelUnavailable = !take.rec && take.chunks.length > 0;
      throw error;
    });
    take.controller.signal.throwIfAborted();
    show('submitting','正在评分…');
    let timer;
    try {
      return await Promise.race([finishWords(take,model), new Promise((_,reject) => {
        timer = setTimeout(() => reject(Error('本地识别等待超时，请再读一次。')),120000);
      })]);
    } finally { clearTimeout(timer); }
  }
  // Use the same confidence-weighted word alignment as the classroom scoring workflow.
  function scoreCaseReading({reference, words, clipped}) {
    const target = reference.toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) || [];
    if (!target.length || !words.length) throw Error('本轮缺少可评分的英文。');
    const row = Array(words.length + 1).fill(0);
    for (const expected of target) {
      let previous = 0;
      for (let j = 1; j <= words.length; j++) {
        const old = row[j];
        const heard = words[j-1];
        row[j] = expected === heard.word ? previous + heard.conf : Math.max(row[j-1],old);
        previous = old;
      }
    }
    const pronunciation = Math.round(100 * row.at(-1) / Math.max(words.length,target.length));
    const meanConfidence = words.reduce((sum, heard) => sum + heard.conf, 0) / words.length;
    const clarity = Math.round(100 * meanConfidence * (1 - Math.min(.5, clipped * 3)));
    const feedback = pronunciation < 80 ? '对照识别出的单词，再跟着目标句读一遍。'
      : clarity < 80 ? '这次读出了大部分目标词。再试一次，把每个词读清楚。'
      : '这次朗读清楚，和目标句很接近！';
    return {pronunciation, clarity, transcript:words.map(heard => heard.word).join(' '), feedback};
  }
  async function requestReadingScore(take, token) {
    const res = await fetch('/api/ai/verify-speaking',{
      method:'POST', headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
      body:JSON.stringify(take.payload), signal:AbortSignal.any([take.controller.signal,AbortSignal.timeout(90000)])
    });
    const out = await res.json();
    if (!res.ok || !out.data) throw Error(out.error || '评分服务暂不可用。');
    return out.data;
  }
  async function addCaseFeedback(take) {
    try {
      const token = localStorage.getItem('token');
      if (!token) return;
      const result = await requestReadingScore(take,token);
      if (current === take && dialog.open && take.phase === 'scored' && result.feedback) {
        $('#readingStatus').textContent = result.feedback;
      }
    } catch { /* The displayed scores and feedback are already based on this recording. */ }
  }
  async function submit() {
    const take = current;
    if ((!recordingButton && !dialog.open) || paused()) return false;
    if (!take || !['listening','captured'].includes(take.phase)) return false;
    freeze(); take.phase = 'submitting';
    show('submitting','正在评分…');
    try {
      if (!take.payload) {
        if (!take.count || take.count < take.rate*.25) throw Error('录音时间太短。看到「正在录音」后，请读完整句再结束。');
        if (!take.energy) throw Error('录音中没有声音。请检查麦克风输入，再读一次。');
        const words = await recognizedWords(take);
        if (!words.length) {
          const quiet = Math.sqrt(take.energy/take.count) < (game === 'volume' ? .00018 : .001);
          throw Error(quiet ? '录音音量太低，未能识别英文。请靠近麦克风再读一次。' : '收到了声音，但未能识别出英文。请对着麦克风再读一次。');
        }
        take.payload = {reference:scoringText(take.text,words),words,clipped:take.clipped/take.count};
      }
      take.controller.signal.throwIfAborted();
      const result = casePractice ? scoreCaseReading(take.payload) : await requestReadingScore(take,localStorage.getItem('token'));
      if (current !== take || (!recordingButton && !dialog.open)) return false;
      take.phase = 'scored';
      showResult(result);
      if (casePractice) void addCaseFeedback(take);
      return true;
    } catch (error) {
      if (current !== take) return false;
      if (take.payload || take.modelUnavailable) {
        take.phase = 'captured';
        const reason = error.name === 'Error' && error.message ? error.message : '暂时无法取得评分结果。';
        show('captured',reason + ' 本轮朗读已保留，可重新评分。','重新评分',submit);
        action.focus();
      } else {
        showUnscored(error.message || '这次朗读未能识别，请再读一次。');
      }
      return false;
    }
  }
  function readyKey() {
    if (game === 'role' || game === 'volume') return '';
    if (finalReading()) return 'intro:'+reading();
    return !complete.disabled && !replay() ? game+'|'+context()+'|'+reading() : '';
  }
  function labelButton(button,label) {
    const node = button.querySelector('.button-text') || (button.id === 'recBtn' && button.querySelector('span:last-child')) || button;
    if (node.textContent !== label) node.textContent = label;
  }
  // Some packaged games still render their original manual-completion copy on each draw.
  function updateInstructions() {
    const help = $('#helpDialog') || $('#notes');
    for (const line of help?.querySelectorAll('li > div, p') || []) {
      if (/COMPLETE|空格 完成/.test(line.textContent)) {
        line.textContent = '点「开始朗读」后开口，读完稍停即可查看评分。';
      }
    }
    const tip = $('#ftip') || $('#tip');
    if (tip && /COMPLETE/i.test(tip.textContent)) {
      const detail = tip.querySelector('small');
      if (detail && /COMPLETE/i.test(detail.textContent)) detail.textContent = '点「开始朗读」，读完稍停即可评分。';
      else tip.textContent = complete.disabled ? '先完成本轮抽取，再开始朗读。' : '点「开始朗读」，读完稍停即可评分。';
    }
    const keys = $('.bottom-note .keys');
    if (keys && /COMPLETE/i.test(keys.textContent)) keys.textContent = 'R = DRAW · SPACE = START READING';
  }
  function sync() {
    if (recordingButton) {
      labelButton(recordingButton,buttonLabel);
      return;
    }
    if (paused() || helpOpen() || game === 'role' || game === 'volume') return;
    updateInstructions();
    const key = readyKey();
    if (finalReading()) labelButton($('#againBtn'),'朗读完整介绍');
    else if (!replay()) labelButton(complete,'开始朗读');
    if (key === promptKey) return;
    promptKey = key;
    if (dialog.open) { dialog.close(); cancel(); }
    if (key) warm();
  }
  function intercept(event) {
    if (recordingButton) {
      if (event.type === 'keydown' && (event.key === 'Tab' || event.metaKey || event.ctrlKey || event.altKey)) return;
      const finish = event.type === 'click' ? recordingButton.contains(event.target)
        : event.code === 'Space' || (event.key === 'Enter' && recordingButton.contains(event.target));
      if (!finish && event.key !== 'Escape') {
        if (event.type === 'click' && event.target.closest('button,[role="button"]')) {
          cancel();
          restoreButton();
        }
        if (event.type === 'keydown' && event.key.toLowerCase() === 'r') {
          cancel();
          restoreButton();
        }
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat && finish && current?.phase === 'listening') void submit();
      if (event.key === 'Escape') { cancel(); restoreButton(); }
      return;
    }
    if (advancing || paused() || helpOpen() || game === 'role' || game === 'volume' || !readyKey()) return;
    if (dialog.open) return;
    const trigger = finalReading() ? $('#againBtn') : complete;
    if (event.type === 'click' && !trigger.contains(event.target)) return;
    if (event.type === 'keydown' && (event.code !== 'Space' || event.ctrlKey || event.altKey || event.metaKey ||
        event.target.closest('input,textarea,select,[contenteditable="true"]'))) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (!event.repeat) {
      const focused = event.type === 'keydown' && event.target.closest('button');
      if (focused && focused !== trigger) focused.click();
      else open();
    }
  }
  window.addEventListener('click',intercept,true);
  window.addEventListener('keydown',intercept,true);
  if (game !== 'role' && game !== 'volume') {
    const observer = new MutationObserver(sync);
    for (const el of [complete,$('#tip'),$('#ftip'),$('#sent'),$('#rv'),$('#keybox'),$('#answer-rows'),$('#spres'),$('#slotA'),$('#slotB'),$('#notes'),$('#helpDialog')]) {
      if (el) observer.observe(el,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','open','class'],characterData:true});
    }
    sync();
  }
  window.SpeakingCheck = {
    open, start, submit, cancel, warm, countdown, isOpen:()=>!!recordingButton || dialog.open,
    preparing:()=>showRecording('opening','正在开启麦克风…'),
    failed:microphoneError
  };
  function interruptRecording() {
    if (!recordingButton || !['opening','countdown','listening'].includes(dialog.dataset.phase)) return;
    cancel();
    restoreButton();
  }
  window.SS_LIFECYCLE?.subscribe(({paused: hidden}) => {
    if (hidden) interruptRecording();
    else sync();
  });
  addEventListener('pagehide',event => { if (event.persisted) interruptRecording(); else cancel(); });
})();
