(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const game = document.body.dataset.game || ($('#answer-rows') ? 'energy' : '');
  const complete = $(game === 'flip' ? '#okBtn' : '#doneBtn');
  if (!complete || window.SpeakingCheck) return;

  const text = selector => $(selector)?.textContent.trim() || '';
  function reading() {
    switch (game) {
      case 'role': return text('.target').replace(/^[“"]|[”"]$/g, '').replace(/[\[\]]/g, '').trim();
      case 'flip': return (finalReading() ? text('#rvCap') : text('#keybox').replace(/^ANSWER\s*:\s*/i, '')).replace(/[\[\]]/g, '').trim();
      case 'energy': return text('.answer-row.active .answer-text');
      case 'words': return [...document.querySelectorAll('#sent .word')].map(node =>
        node.matches('.fill-word .word') && node.textContent === 'Your phrase' ? '___' : node.textContent).join(' ');
      case 'silly': {
        const a = text('#res_a .t'), b = text('#res_b .t');
        if (!a || !b) return '';
        const tpl = window.SS_DATA?.answerTpl;
        return typeof tpl === 'string' && tpl.includes('{A}') && tpl.includes('{B}')
          ? tpl.replace('{A}', a).replace('{B}', b).trim()
          : 'We like ' + a + ' with ' + b + '.';
      }
      case 'tempo': {
        const rows = [...document.querySelectorAll('#line .tempo-row, #line .sent')];
        return (rows.length ? rows.map(row=>row.textContent.trim()).join('\n') : text('#line')).replace(/[\[\]]/g, '').trim();
      }
      default: return text('#line').replace(/[\[\]]/g, '').trim();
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
    <p id="readingVerdict" role="status" hidden></p>
    <dl class="reading-scores" hidden>
      <div><dt>发音准确</dt><dd><b id="pronunciationScore"></b><small> / 100</small></dd></div>
      <div><dt>朗读流畅</dt><dd><b id="fluencyScore"></b><small> / 100</small></dd></div>
      <div><dt>内容完整</dt><dd><b id="completenessScore"></b><small> / 100</small></dd></div>
    </dl>
    <p id="readingSentence" lang="en"></p>
    <div id="readingResults" hidden>
      <p class="reading-transcript">听到的朗读：<span id="readingTranscript" lang="en"></span></p>
    </div>
    <audio id="readingAudio" controls aria-label="回听本轮录音" hidden></audio>
    <details id="readingDetails" hidden><summary>查看评分明细</summary><div></div></details>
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
  const warm = () => { if (!localStorage.getItem('token')) getModel().catch(() => {}); };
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
      captured:'评分暂未完成',unscored:game === 'volume' ? '朗读评分未完成' : '本轮未能评分',scored:'本轮朗读评分'}[phase];
    $('#readingSentence').hidden = phase === 'unscored';
    $('#readingStatus').textContent = message;
    $('#readingDetails').hidden = phase !== 'scored';
    $('#readingReplay').disabled = phase !== 'scored';
    // The local volume result remains valid even if recognition is unavailable.
    const verdict = $('#readingVerdict');
    verdict.textContent = game === 'volume' ? text('#volume-verdict') : '';
    verdict.dataset.result = $('#volume-verdict')?.dataset.result || '';
    verdict.hidden = !verdict.textContent;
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
    for (const [id, score] of [['pronunciationScore', result.pronunciation], ['fluencyScore', result.fluency], ['completenessScore', result.completeness]]) {
      const field = document.getElementById(id);
      field.textContent = score;
      field.closest('dd').style.setProperty('--score-fill', Math.max(0, Math.min(100, score)) + '%');
    }
    $('#readingTranscript').textContent = result.transcript;
    const details = $('#readingDetails div');
    details.replaceChildren();
    for (const [key,name] of [['pronunciation','发音准确'],['fluency','朗读流畅'],['completeness','内容完整']]) {
      const line = document.createElement('p');
      const issues = result.details[key];
      line.textContent = name + '：' + (issues.length ? issues.join('；') : '未发现明确问题。');
      details.append(line);
    }
    $('#readingDetails').open = false;
    if (result.local) $('#readingContext').textContent = names[game] + ' · 本地估分（按识词和停顿，未评测音素、重音）';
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
        if (next) $('#againBtn').click();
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
      stopMic(take); take.controller.abort(); take.chunks.length = 0;
      if (take.audioUrl) {
        const player = $('#readingAudio');
        player.pause(); player.removeAttribute('src'); player.load(); player.hidden = true;
        URL.revokeObjectURL(take.audioUrl);
      }
    }
  }
  function cancel() {
    discard();
    window.VolumeReading?.stop(false);
    window.RoleSound?.stop();
  }
  function showUnscored(message) {
    if (game === 'volume') freeze();
    cancel();
    show('unscored',message,'再读一次',open);
    action.focus();
  }
  function freeze() {
    if (!current || current.phase !== 'listening') return;
    current.phase = 'captured'; stopMic(current);
    window.VolumeReading?.stop(true);
  }
  // Use the captured audio clock. A pause before the child starts is not an endpoint.
  function checkPause(take, rms, seconds) {
    const elapsed = take.count / take.rate;
    const volume = game === 'volume';
    const minVoice = take.expectedCount <= 2 ? .12 : .3;
    const accepted = volume ? window.VolumeReading.sample(rms) : Number(rms >= Math.max(.006, take.noise * 2.6));
    if (accepted) {
      take.voiced += seconds * accepted;
      take.lastVoice = elapsed;
    } else if (!volume && take.voiced < minVoice) {
      take.noise = .92 * take.noise + .08 * rms;
    }
    // Early in a sentence, leave extra time for a child to remember the next word.
    const pause = 3.8;
    if (take.voiced >= minVoice && elapsed - take.lastVoice >= pause) {
      void submit();
    } else if (elapsed >= 15 && take.voiced < minVoice) {
      showUnscored('没有听到清楚的朗读。请检查麦克风输入，再读一次。');
    }
  }
  async function start(sharedStream, sharedContext) {
    if (!recordingButton || paused()) return;
    discard();
    window.RoleSound?.stop();
    window.speechSynthesis?.cancel();
    const take = {phase:'opening', text:reading(), controller:new AbortController(), chunks:[], peak:0,
      count:0, energy:0, ownStream:!sharedStream, ownContext:!sharedContext};
    Object.assign(take, {noise:.002, voiced:0, lastVoice:0,
      expectedCount:Math.max(1,(take.text.match(/[a-z]+(?:[-'][a-z]+)*/gi) || []).length)});
    current = take;
    if (game === 'volume') $('#readingContext').textContent = names[game]+' · '+context();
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
      // Match the volume challenge's 45 ms windows regardless of input rate.
      const frameSize = game === 'volume' ? Math.round(take.rate * .045) : 4096;
      let frameCount = 0, framePower = 0;
      take.node = take.context.createScriptProcessor(4096,1,1);
      take.node.onaudioprocess = event => {
        if (take.phase !== 'listening') return;
        const pcm = event.inputBuffer.getChannelData(0);
        take.count += pcm.length;
        take.chunks.push(pcm.slice());
        for (const v of pcm) {
          const power = v*v;
          take.peak = Math.max(take.peak,Math.abs(v));
          take.energy += power;
          framePower += power;
          if (++frameCount === frameSize) {
            checkPause(take,Math.sqrt(framePower/frameSize),frameSize/take.rate);
            frameCount = framePower = 0;
            if (take.phase !== 'listening' || current !== take) return;
          }
        }
      };
      take.source = take.context.createMediaStreamSource(take.stream);
      take.source.connect(take.node); take.node.connect(take.context.destination);
      take.phase = 'listening';
      take.timer = setTimeout(submit,90000);
      window.WordsReading?.follow();
      showRecording('listening','正在录音 · 读完了');
    } catch (error) {
      if (current !== take) return;
      microphoneError(error.name === 'NotAllowedError' ? '请允许使用麦克风，然后再点「开始朗读」。' : '麦克风未能开启，请检查设备后再试。');
    }
  }
  // Keep a full recording independently of recognizer loading, partial results and retries.
  // Downsample once and raise quiet speech for recognition without changing the volume challenge.
  function recordingWave(take) {
    const pcm = new Float32Array(take.count);
    let offset = 0;
    for (const chunk of take.chunks) { pcm.set(chunk, offset); offset += chunk.length; }
    const ratio = take.rate / 16000, count = Math.floor(pcm.length / ratio);
    const gain = Math.max(1, Math.min(24, .12 / Math.sqrt(take.energy / take.count), .94 / take.peak));
    const bytes = new Uint8Array(44 + count * 2), view = new DataView(bytes.buffer);
    const tag = (at,value) => bytes.set(new TextEncoder().encode(value),at);
    tag(0,'RIFF'); view.setUint32(4,bytes.length - 8,true); tag(8,'WAVEfmt ');
    view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
    view.setUint32(24,16000,true); view.setUint32(28,32000,true); view.setUint16(32,2,true);
    view.setUint16(34,16,true); tag(36,'data'); view.setUint32(40,count * 2,true);
    const samples = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const from = Math.floor(i * ratio), to = Math.min(pcm.length,Math.max(from + 1,Math.floor((i + 1) * ratio)));
      let sum = 0;
      for (let j = from; j < to; j++) sum += pcm[j];
      const original = Math.max(-1, Math.min(1,sum / (to - from)));
      view.setInt16(44 + i * 2,Math.round(original * 32767),true);
      samples[i] = Math.max(-1,Math.min(1,gain * original));
    }
    take.samples = samples;
    take.chunks.length = 0;
    take.audioUrl = URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));
    const player = $('#readingAudio');
    player.src = take.audioUrl; player.hidden = false;
    for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2,Math.round(samples[i] * 32767),true);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.subarray(i,i+16384));
    return btoa(binary);
  }

  async function localReading(take) {
    const model = await getModel();
    take.controller.signal.throwIfAborted();
    const rec = new model.KaldiRecognizer(16000);
    const fence = new model.KaldiRecognizer(16000);
    const words = [];
    let timer;
    try {
      rec.setWords(true);
      rec.on('result', message => words.push(...(message.result?.result || [])));
      const done = new Promise((resolve,reject) => {
        timer = setTimeout(()=>reject(Error('本地转写超时，请重新评分。')),45000);
        fence.on('result',resolve); rec.on('error',reject); fence.on('error',reject);
        take.controller.signal.addEventListener('abort',reject,{once:true});
      });
      for (let offset = 0; offset < take.samples.length; offset += 8192) {
        rec.acceptWaveformFloat(take.samples.subarray(offset,offset+8192),16000);
      }
      rec.retrieveFinalResult();
      fence.acceptWaveformFloat(new Float32Array(512),16000); fence.retrieveFinalResult();
      await done;
    } finally {clearTimeout(timer);rec.remove();fence.remove();}
    if (!words.length) return null;
    return scoreLocalWords(take.text,words);
  }

  function scoreLocalWords(reference, words) {
    const tokenize = s => s.toLowerCase().match(/[a-z]+(?:['-][a-z]+)*/g) || [];
    const parts = reference.split('___');
    if (parts.length === 2) {
      const start = tokenize(parts[0]).length, suffix = tokenize(parts[1]).length;
      const fill = words.slice(start,Math.max(start,words.length-suffix)).map(w=>w.word).join(' ');
      reference = parts.join(fill || ' missing ');
    }
    const target = tokenize(reference), heard = words.map(w=>w.word);
    const dp = Array.from({length:target.length+1},()=>new Uint16Array(words.length+1));
    for (let i=1;i<=target.length;i++) for (let j=1;j<=words.length;j++) {
      dp[i][j] = target[i-1]===heard[j-1] ? 1+dp[i-1][j-1] : Math.max(dp[i-1][j],dp[i][j-1]);
    }
    let i=target.length, j=heard.length;
    const missing=[], matched=[];
    while (i || j) {
      if (i && j && target[i-1]===heard[j-1]) { matched.unshift(words[--j]); i--; }
      else if (j && (!i || dp[i][j-1] >= dp[i-1][j])) j--;
      else missing.unshift(target[--i]);
    }
    const transcript = heard.join(' ');
    // A near-empty hypothesis for a long target is too weak to grade pronunciation.
    if (!matched.length || (target.length >= 4 && words.length < target.length / 3)) return {uncertain:true,transcript};
    const gaps = words.slice(1).map((w,k)=>w.start-words[k].end);
    const pauses = gaps.filter(gap=>gap>1.1).length;
    const repeats = words.filter((w,k)=>k && w.word===heard[k-1]).length;
    const seconds = Math.max(.1,words.at(-1).end-words[0].start);
    const speed = words.length*60/seconds;
    const weak = matched.filter(w=>w.conf<.75).map(w=>w.word);
    const pronunciation = Math.round(matched.reduce((n,w)=>n+w.conf,0)*100/matched.length);
    const completeness = Math.round(matched.length*100/Math.max(1,target.length));
    const fluency = Math.max(0,100 - pauses*9 - repeats*6 - (words.length>=4 && (speed<55 || speed>230) ? 10 : 0));
    const details = {
      pronunciation: weak.length ? ['建议回听这些词：'+weak.join('、')] : [],
      fluency: [...(pauses?['检测到 '+pauses+' 处较长停顿。']:[]),...(repeats?['检测到 '+repeats+' 处连续重复。']:[]),
        ...(words.length>=4 && (speed<55 || speed>230)?['估计语速约每分钟 '+Math.round(speed)+' 词。']:[])],
      completeness: missing.length ? ['未匹配到：'+missing.join(' ')] : []
    };
    const tip = completeness <= Math.min(fluency,pronunciation) && missing.length ? '下次把未匹配的词放回句中连读。'
      : fluency <= pronunciation && fluency <= completeness ? '下次按意群连读，句末再停。' : '下次先慢读重点词，再放回整句。';
    const praise = completeness===100?'目标词都读到了！':fluency>=90?'这次朗读节奏连贯！':'已听清“'+matched[0].word.slice(0,12)+'”。';
    return {pronunciation,fluency,completeness,details,transcript,feedback:praise+tip,local:true};
  }
  async function refineLocalFeedback(take, result, token) {
    try {
      const response = await fetch('/api/ai/verify-speaking', {
        method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
        body:JSON.stringify({version:2,mode:'feedback',reference:take.text,evidence:result}),
        signal:AbortSignal.any([take.controller.signal,AbortSignal.timeout(30000)])
      });
      const body = await response.json();
      if (current === take && dialog.open && take.phase === 'scored' && response.ok && body.data?.feedback) {
        $('#readingStatus').textContent = body.data.feedback;
      }
    } catch { /* Keep the feedback grounded in this recording if the network is unavailable. */ }
  }
  async function requestReadingScore(take, token) {
    let res;
    try {
      res = await fetch('/api/ai/verify-speaking',{
        method:'POST', headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
        body:JSON.stringify(take.payload), signal:AbortSignal.any([take.controller.signal,AbortSignal.timeout(90000)])
      });
    } catch (error) {
      take.controller.signal.throwIfAborted();
      if (error.name === 'TypeError' || error.name === 'TimeoutError') return null;
      throw error;
    }
    if ([502,503,504].includes(res.status)) return null;
    if (res.status === 422) return {uncertain:true};
    const out = await res.json();
    if (!res.ok || !out.data) throw Error(out.error || '评分服务暂不可用。');
    return out.data;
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
        const task = [names[game],context(),game === 'role' ? text('#readingVoice') : '',
          game === 'volume' ? text('#volume-verdict') : ''].filter(Boolean).join(' · ').slice(0,500);
        take.payload = {version:2,reference:take.text,task,audio:recordingWave(take)};
      }
      take.controller.signal.throwIfAborted();
      const token = localStorage.getItem('token');
      let result = token ? await requestReadingScore(take,token) : null;
      if (!result) result = await localReading(take);
      if (current !== take || (!recordingButton && !dialog.open)) return false;
      if (!result || result.uncertain) {
        show('unscored','未能可靠识别整段朗读，请回听本轮录音后再读一次。','再读一次',open);
        action.focus();
        return false;
      }
      take.phase = 'scored';
      showResult(result);
      if (result.local && token) void refineLocalFeedback(take,result,token);
      return true;
    } catch (error) {
      if (current !== take) return false;
      if (take.payload) {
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
