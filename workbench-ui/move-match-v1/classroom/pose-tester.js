/* Local video inference shared by single-move practice and classroom play. */
(function (root) {
  'use strict';

  const scriptURL = document.currentScript?.src || new URL('pose-tester.js', root.location.href).href;
  const localURL = path => new URL(path, scriptURL).href;
  const HOLD_MS = 420, FRAME_INTERVAL = 75, MAX_FRAME_GAP = 850;
  const gestureNames = { left: '举左手', right: '举右手', both: '举双手', squat: '下蹲', clap: '合掌后提腿', balance: '保持平衡' };
  const PALMS_HOLD_MS = 500;

  const downloadListeners = new Set();
  let resourcePromise, downloadMessage = '';
  function loadResources() {
    if (resourcePromise) return resourcePromise;
    const controller = new AbortController();
    const loaded = {engine:0, model:0}, sizes = {engine:0, model:0};
    async function asset(url, key) {
      let timer;
      const heartbeat = () => {
        root.clearTimeout(timer);
        timer = root.setTimeout(() => controller.abort(), 90000);
      };
      heartbeat();
      try {
        const response = await fetch(url, {signal:controller.signal, cache:'force-cache'});
        if (!response.ok) throw Error('HTTP ' + response.status);
        sizes[key] = Number(response.headers.get('content-length')) || 0;
        if (!response.body?.getReader) return await response.blob();
        const reader = response.body.getReader(), chunks = [];
        while (true) {
          const {value, done} = await reader.read();
          if (done) break;
          heartbeat();
          chunks.push(value); loaded[key] += value.length;
          const total = sizes.engine + sizes.model;
          const bytes = loaded.engine + loaded.model;
          const progress = sizes.engine && sizes.model ? Math.min(100, Math.floor(bytes / total * 100)) + '%'
            : (bytes / 1048576).toFixed(1) + ' MB';
          const message = '正在下载动作识别资源 ' + progress;
          if (message !== downloadMessage) {
            downloadMessage = message;
            for (const listener of downloadListeners) listener(message);
          }
        }
        return new Blob(chunks);
      } finally { root.clearTimeout(timer); }
    }
    const engine = (async () => {
      const vision = await import(localURL('./vendor/tasks-vision/vision_bundle.mjs'));
      const files = await vision.FilesetResolver.forVisionTasks(localURL('./vendor/tasks-vision/wasm'));
      const binary = await asset(files.wasmBinaryPath + '?v=0.10.21', 'engine');
      return {vision, files, binary};
    })();
    const model = asset(localURL('./models/pose_landmarker_lite.task?v=59929e1d'), 'model')
      .then(async blob => new Uint8Array(await blob.arrayBuffer()));
    resourcePromise = Promise.all([engine, model]).catch(error => {
      controller.abort(); resourcePromise = null; downloadMessage = ''; throw error;
    });
    return resourcePromise;
  }

  async function createCompatibleDetector(onProgress, onInitialize, isActive) {
    onInitialize('正在载入平板兼容识别，请稍候…');
    try {
      const {openDetector} = await import('/pose-model/movenet-v4-tfjs-4.22.0/detector.mjs');
      return isActive() ? await openDetector(isActive) : null;
    } catch (error) {
      console.warn('Move Match compatibility engine', error);
      throw Object.assign(new Error('Compatibility engine unavailable'), {poseMessage:
        /fetch|network|load failed|无法载入|HTTP/i.test(String(error)) ? '兼容识别资源下载失败，请检查网络后点重试。'
          : '平板兼容识别未能启动，请用系统浏览器打开课堂后重试。'});
    }
  }

  async function createLocalDetector(onProgress, onInitialize, isActive) {
    let gl, startupTimer, abandoned = false, ready = false;
    try {
      const canvas = document.createElement('canvas');
      gl = canvas.getContext('webgl2');
      if (gl) {
        downloadListeners.add(onProgress);
        onProgress(downloadMessage || '正在下载动作识别资源…');
        const [{vision, files, binary}, modelAssetBuffer] = await loadResources();
        downloadListeners.delete(onProgress);
        if (!isActive()) return null;
        onInitialize();
        const wasmURL = URL.createObjectURL(binary.slice(0, binary.size, 'application/wasm'));
        const primary = vision.PoseLandmarker.createFromOptions({...files, wasmBinaryPath:wasmURL}, {
          canvas, baseOptions: { modelAssetBuffer, delegate:'CPU' },
          runningMode:'VIDEO', numPoses:2,
          minPoseDetectionConfidence:.5, minPosePresenceConfidence:.5,
          minTrackingConfidence:.5, outputSegmentationMasks:false,
        }).then(detector => {
          if (abandoned || !isActive()) { detector.close(); return null; }
          return detector;
        }).finally(() => URL.revokeObjectURL(wasmURL));
        const deadline = new Promise((_, reject) => {
          startupTimer = root.setTimeout(() => reject(new Error('Primary engine startup timed out')), 15000);
        });
        const detector = await Promise.race([primary, deadline]);
        if (!detector) return null;
        ready = true;
        return {
          retryWithCompatibility: true,
          detectForVideo: (video, timestamp) => detector.detectForVideo(video, timestamp),
          close() { try { detector.close(); } finally { gl.getExtension('WEBGL_lose_context')?.loseContext(); } },
        };
      }
    } catch (error) {
      console.warn('Move Match primary engine', error);
    } finally {
      abandoned = true;
      root.clearTimeout(startupTimer);
      downloadListeners.delete(onProgress);
      if (!ready) gl?.getExtension('WEBGL_lose_context')?.loseContext();
    }
    return isActive() ? createCompatibleDetector(onProgress, onInitialize, isActive) : null;
  }

  // Load the two static resources while the class is on the start screen.
  // Camera permission continues to be requested only by the Start action.
  if (root.WebGL2RenderingContext && document.getElementById?.('root') && /\/classroom\//.test(root.location.pathname)) {
    loadResources().catch(() => {});
  }

  function create({ onState = () => {}, onLandmarks = () => {}, acquireStream,
    getQuestion, onAnswer, createDetector = createLocalDetector, modelTimeoutMs = 90000 } = {}) {
    let state = { status: 'idle', message: getQuestion ? '开始游戏后，用动作选择分类。' : '点击测试，跟随示意图做动作。', progress: 0, cameraLive: false };
    let active = null, disposed = false;
    const publish = (status, message, progress = 0, cameraLive = false) => {
      const next = { status, message, progress, cameraLive };
      const changed = Object.keys(next).some(key => next[key] !== state[key]);
      state = next;
      if (!disposed && changed) onState({ ...state });
    };
    const closeDetector = detector => { try { detector?.close?.(); } catch {} };
    function release() {
      const previous = active;
      active = null;
      if (previous) {
        root.cancelAnimationFrame(previous.frame);
        root.clearTimeout(previous.timeout);
        previous.resolveStart?.(false);
        previous.resolveStart = null;
        closeDetector(previous.detector);
      }
      camera?.stop();
      if (!disposed) onLandmarks(null);
    }
    function finish(status, message) {
      release();
      publish(status, message, status === 'success' ? 1 : 0, false);
    }
    const camera = root.MMClassroomCamera?.create({
      acquireStream,
      onState(value) {
        if (!active) return;
        if (value.status === 'error') finish('error', value.message);
        else if (value.status === 'off') finish('stopped', value.message || '测试已停止。');
      },
    });
    // A larger foreground pupil can answer even when a distant person is also visible.
    // Similar-sized people still require a single participant in the camera area.
    function participants(people, aspect) {
      if (people.length < 2) return people;
      const ranked = people.map(points => {
        const a=points[11], b=points[12];
        const size=a && b && a.visibility >= .42 && b.visibility >= .42
          ? Math.hypot((a.x-b.x)*aspect,a.y-b.y) : 0;
        return {points,size};
      }).sort((a,b)=>b.size-a.size);
      return ranked[0].size > 0 && ranked[0].size > ranked[1].size * 1.5 ? [ranked[0].points] : people;
    }
    function resetHold(run) {
      run.holdSince = null;
      run.matches = 0;
      run.candidate = null;
    }
    function evaluateGesture(run, points, options, now) {
      const evaluate = root.MMClassroomPoseClassifier.evaluate;
      if (options.gesture !== 'clap') return evaluate(points, options);
      const holding = (message, progress) => ({ matched: false, status: 'holding', message, progress });
      const sequence = run.clapSequence ??= { step: 'palms', since: now, samples: 0 };
      if (sequence.step === 'palms') {
        const palms = evaluate(points, options);
        if (!palms.matched) {
          run.clapSequence = null;
          return palms;
        }
        sequence.samples++;
        const elapsed = now - sequence.since;
        if (elapsed < PALMS_HOLD_MS || sequence.samples < 3)
          return holding('第一步：双手在胸前合掌，保持半秒。', Math.min(elapsed / PALMS_HOLD_MS, 1) * .5);
        sequence.step = 'lift';
      }
      const leg = evaluate(points, { ...options, gesture: 'legLift' });
      if (sequence.step === 'done') {
        if (leg.neutral) run.clapSequence = null;
        return { matched: false, status: 'adjust', message: '已完成合掌提腿，请放下腿再做下一次。' };
      }
      // A leg that was already raised at the end of the palm hold must come down first.
      if (leg.neutral) sequence.ready = true;
      if (leg.status === 'missing') sequence.ready = false;
      if (leg.matched && sequence.ready && sequence.side === leg.side) {
        sequence.step = 'done';
        return leg;
      }
      sequence.side = leg.matched && sequence.ready ? leg.side : null;
      const cue = leg.status === 'missing' ? leg.message : !sequence.ready
        ? '请先放下双腿，再提起左腿或右腿。' : '第二步：提起左腿或右腿。';
      return holding(cue, sequence.side ? .8 : .5);
    }
    function showTrackingHint(run, now, message, status) {
      if (run.hint?.text !== message) {
        run.hint = { text: message, since: now, shown: run.hint?.shown || '正在观察动作…' };
      }
      if (now - run.hint.since >= 700) run.hint.shown = message;
      publish(status, run.hint.shown, 0, true);
    }
    // The classroom supplies the available moves, never the expected answer.
    function inspectQuestion(run, question, people, aspectRatio, now) {
      const key = question?.key;
      if (run.questionKey !== key || run.accept !== question?.accept) {
        run.questionKey = key;
        run.accept = question?.accept;
        run.clapSequence = null;
        run.releaseSince = null;
        run.hint = null;
        resetHold(run);
      }
      if (!question) {
        publish('tracking', '摄像头已就绪。', 0, true);
        return;
      }
      const poses = people.length === 1 ? question.actions.map(gesture => ({
        gesture, ...evaluateGesture(run, people[0], { gesture, seated: question.seated, aspectRatio }, now),
      })) : [];
      const matches = poses.filter(pose => pose.matched);
      const raisedHand = matches.some(pose => ['left', 'right', 'both'].includes(pose.gesture));
      const chest = matches.find(pose => pose.gesture === 'clap');
      const squat = matches.find(pose => pose.gesture === 'squat');
      const preferSquat = squat && !question.seated && raisedHand && !matches.some(pose => pose.overhead);
      const choices = chest ? [chest] : preferSquat ? [squat] : raisedHand ? matches.filter(pose => pose.gesture !== 'squat') : matches;
      const gesture = choices.length === 1 ? choices[0].gesture : null;
      const name = gesture === 'squat' && question.seated ? '双手放在腿上' : gestureNames[gesture];
      const unavailable = people.length !== 1 || poses.every(pose => pose.status === 'missing');
      const guidance = people.length > 1 ? '画面中请只保留一位同学。'
        : !people.length ? '请站到摄像头前，让身体进入画面。'
        : choices.length > 1 ? '请一次只做一个分类动作。'
        : unavailable && poses.length && poses.every(pose => pose.message === poses[0].message) ? poses[0].message
        : !question.seated && poses.some(p => p.gesture === 'squat' && p.status === 'missing') && !unavailable ? '做下蹲时，请让腰部和两个膝盖进入画面。'
        : '按分类筐的图示做动作，保持半秒。';
      // A held answer can cross a card boundary. Rearm after a visible release
      // or accept a different sustained move, including a correction on this card.
      if (run.latched && poses.find(pose => pose.gesture === run.latched)?.status === 'adjust') {
        run.releaseSince ??= now;
        if (now - run.releaseSince >= 200) run.latched = null;
      } else {
        run.releaseSince = null;
      }
      const step = poses.find(pose => pose.status === 'holding');
      if (!gesture && step && (question.accept || question.preview)) {
        resetHold(run);
        publish('holding', step.message, step.progress, true);
        return;
      }
      // A player may lower their arms while the previous card flies to its tray.
      if (!question.accept) {
        resetHold(run);
        if (question.preview) {
          if (gesture) {
            run.hint = null;
            publish('tracking', '已识别' + name + '，点击开始游戏即可答题。', 0, true);
          } else {
            showTrackingHint(run, now, guidance, unavailable ? 'waiting' : 'tracking');
          }
        } else {
          publish('tracking', '摄像头已就绪。', 0, true);
        }
        return;
      }
      if (!gesture || gesture === run.latched) {
        if (people.length === 1 && !gesture && !matches.length && run.candidate && now - run.lastMatch < 240) return;
        resetHold(run);
        if (gesture) {
          publish('tracking', '已识别' + name + '，请先放松再做下一个动作。', 0, true);
        } else {
          showTrackingHint(run, now, guidance, unavailable ? 'waiting' : 'tracking');
        }
        return;
      }
      run.hint = null;
      if (gesture === 'clap') {
        resetHold(run);
        run.latched = null;
        onAnswer(gesture, key);
        return;
      }
      if (run.candidate !== gesture) resetHold(run);
      run.candidate = gesture;
      run.lastMatch = now;
      run.holdSince ??= now;
      run.matches++;
      const progress = Math.min(1, (now - run.holdSince) / HOLD_MS);
      if (progress >= 1 && run.matches >= 3) {
        run.latched = gesture;
        run.releaseSince = null;
        run.clapSequence = null;
        resetHold(run);
        onAnswer(gesture, key);
      } else {
        publish('holding', '已识别' + name + '，请保持片刻…', progress, true);
      }
    }
    function schedule(run) {
      run.frame = root.requestAnimationFrame(now => inspectFrame(run, now));
    }
    function inspectFrame(run, now) {
      if (disposed || active !== run) return;
      const video = run.video;
      if (document.hidden || video.isConnected === false) {
        finish('stopped', '页面已离开，摄像头已关闭。');
        return;
      }
      if (now - run.lastAttempt < FRAME_INTERVAL) { schedule(run); return; }
      run.lastAttempt = now;
      if (video.readyState < 2 || !video.videoWidth || !video.videoHeight || video.currentTime === run.lastVideoTime) {
        if (run.lastSample !== null && now - run.lastSample > MAX_FRAME_GAP + (run.inferenceMs || 0)) {
          resetHold(run);
          run.clapSequence = null;
          run.releaseSince = null;
          publish(getQuestion ? 'waiting' : 'tracking', '等待新的摄像头画面，请保持在画面内。', 0, true);
        }
        schedule(run);
        return;
      }
      if (run.lastSample !== null && now - run.lastSample > MAX_FRAME_GAP + (run.inferenceMs || 0)) {
        resetHold(run);
        run.clapSequence = null;
        run.releaseSince = null;
      }
      run.lastVideoTime = video.currentTime;
      run.lastSample = now;
      try {
        // detectForVideo is synchronous; never overlap inferences or count a frame twice.
        const started = root.performance?.now();
        const result = run.detector.detectForVideo(video, now);
        run.inferenceMs = started === undefined ? 0 : root.performance.now() - started;
        if (active !== run || disposed) return;
        const people = participants(result?.landmarks || [], video.videoWidth / video.videoHeight);
        const landmarks = people.length === 1 ? people[0] : null;
        if (!landmarks) run.clapSequence = null;
        onLandmarks(landmarks);
        if (getQuestion) {
          inspectQuestion(run, getQuestion(), people, video.videoWidth / video.videoHeight, now);
          if (active === run) schedule(run);
          return;
        }
        const answer = people.length > 1
          ? { matched: false, message: '画面中请只保留一位同学。' }
          : evaluateGesture(run, landmarks, {
            ...run.target, aspectRatio: video.videoWidth / video.videoHeight,
          }, now);
        if (answer.status === 'holding') {
          publish('holding', answer.message, answer.progress, true);
        } else if (answer.matched && run.target.gesture === 'clap') {
          finish('success', '合掌满半秒，再提腿，动作正确！');
          return;
        } else if (!answer.matched) {
          if (!(people.length === 1 && answer.status === 'missing' && run.matches && now - run.lastMatch < 240)) {
            resetHold(run);
            showTrackingHint(run, now, answer.message, 'tracking');
          }
        } else {
          run.hint = null;
          run.lastMatch = now;
          if (run.holdSince === null) run.holdSince = now;
          run.matches++;
          const progress = Math.min(1, (now - run.holdSince) / HOLD_MS);
          if (progress >= 1 && run.matches >= 3) {
            finish('success', '动作正确，测试通过！');
            return;
          }
          publish('holding', '动作正确，请保持片刻…', progress, true);
        }
      } catch (error) {
        if (active !== run) return;
        if (run.detector.retryWithCompatibility) {
          console.warn('Move Match video processing', error);
          closeDetector(run.detector);
          run.detector = null;
          resetHold(run);
          run.clapSequence = null;
          startDetector(run, createCompatibleDetector);
        } else {
          finish('error', '动作识别暂时中断，请重新开启摄像头。');
        }
        return;
      }
      if (active === run) schedule(run);
    }
    function startDetector(run, factory) {
      const report = message => { if (active === run) publish('loading', message, 0, true); };
      const initialize = (message = '资源已就绪，正在启动动作识别…') => {
        root.clearTimeout(run.timeout);
        report(message);
        run.timeout = root.setTimeout(() => {
          if (active === run) finish('error', '动作识别引擎启动超时，请重试。');
        }, modelTimeoutMs);
      };
      if (factory !== createLocalDetector && factory !== createCompatibleDetector) initialize();
      Promise.resolve().then(() => factory(report, initialize, () => active === run)).then(detector => {
        if (active !== run || disposed) { closeDetector(detector); return; }
        root.clearTimeout(run.timeout);
        if (!detector || typeof detector.detectForVideo !== 'function') {
          closeDetector(detector);
          finish('error', '动作识别组件未能启动，请重新开启摄像头。');
          return;
        }
        run.detector = detector;
        const usesLegs = run.target.gesture === 'clap' || getQuestion?.()?.actions?.includes('clap');
        publish(getQuestion ? 'waiting' : 'tracking', usesLegs ? '请面向摄像头，让双手、腰部和双膝进入画面。' : '请面向摄像头，让双肩和双手进入画面。', 0, true);
        run.resolveStart?.(true);
        run.resolveStart = null;
        schedule(run);
      }).catch(error => {
        if (active === run && !disposed) finish('error', error?.poseMessage || '动作识别未能启动，请用系统浏览器打开课堂后重试。');
      });
    }
    function start(video, target = {}) {
      if (disposed) return Promise.resolve(false);
      release();
      if (!camera || !root.MMClassroomPoseClassifier?.evaluate) {
        publish('error', '动作识别组件未载入，请重新进入课堂。');
        return Promise.resolve(false);
      }
      if (!getQuestion && !['left', 'right', 'both', 'squat', 'clap', 'balance'].includes(target.gesture)) {
        publish('error', '当前动作暂不支持测试。');
        return Promise.resolve(false);
      }
      if (document.hidden) {
        publish('stopped', '页面已离开，摄像头已关闭。');
        return Promise.resolve(false);
      }
      const run = { video, target: { gesture: target.gesture, seated: !!target.seated },
        frame: 0, timeout: 0, detector: null, lastAttempt: -Infinity,
        lastVideoTime: null, lastSample: null, holdSince: null, matches: 0, resolveStart: null };
      const pending = new Promise(resolve => { run.resolveStart = resolve; });
      active = run;
      publish('opening', '正在开启摄像头，请允许浏览器访问。');
      camera.start(video).then(opened => {
        if (active !== run || disposed) return;
        if (!opened) { finish('error', camera.getState().message || '摄像头未能开启，请重试。'); return; }
        startDetector(run, createDetector);
      }).catch(() => {
        if (active === run && !disposed) finish('error', '摄像头未能开启，请重试。');
      });
      return pending;
    }
    const stop = () => { if (!disposed) finish('stopped', '摄像头已关闭。'); };
    const onHidden = () => { if (document.hidden && active) finish('stopped', '页面已离开，摄像头已关闭。'); };
    const onPageHide = () => { if (active) finish('stopped', '页面已离开，摄像头已关闭。'); };
    document.addEventListener('visibilitychange', onHidden);
    root.addEventListener('pagehide', onPageHide);
    function dispose() {
      if (disposed) return;
      disposed = true;
      release();
      camera?.dispose();
      document.removeEventListener('visibilitychange', onHidden);
      root.removeEventListener('pagehide', onPageHide);
    }
    onState({ ...state });
    return { start, stop, dispose, getState: () => ({ ...state }) };
  }
  root.MMClassroomPose = root.MMClassroomPoseTest = { create };
})(window);
