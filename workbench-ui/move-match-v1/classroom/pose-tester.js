/* Local video inference shared by single-move practice and classroom play. */
(function (root) {
  'use strict';

  const scriptURL = document.currentScript?.src || new URL('pose-tester.js', root.location.href).href;
  const localURL = path => new URL(path, scriptURL).href;
  const HOLD_MS = 420, FRAME_INTERVAL = 75, MAX_FRAME_GAP = 850;
  const gestureNames = { left: '举左手', right: '举右手', both: '举双手', squat: '下蹲', clap: '合掌', balance: '保持平衡' };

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

  async function createLocalDetector(onProgress, onInitialize, isActive) {
    downloadListeners.add(onProgress);
    let resources;
    try {
      onProgress(downloadMessage || '正在下载动作识别资源…');
      resources = await loadResources();
    } finally { downloadListeners.delete(onProgress); }
    if (!isActive()) return null;
    onInitialize();
    const [{vision, files, binary}, modelAssetBuffer] = resources;
    const wasmURL = URL.createObjectURL(binary.slice(0, binary.size, 'application/wasm'));
    try {
      return await vision.PoseLandmarker.createFromOptions({...files, wasmBinaryPath:wasmURL}, {
        baseOptions: { modelAssetBuffer, delegate:'CPU' },
        runningMode:'VIDEO', numPoses:2,
        minPoseDetectionConfidence:.5, minPosePresenceConfidence:.5,
        minTrackingConfidence:.5, outputSegmentationMasks:false,
      });
    } finally { URL.revokeObjectURL(wasmURL); }
  }

  // Load the two static resources while the class is on the start screen.
  // Camera permission continues to be requested only by the Start action.
  if (document.getElementById?.('root') && /\/classroom\//.test(root.location.pathname)) {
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
    // The classroom supplies the available moves, never the expected answer.
    function inspectQuestion(run, question, people, aspectRatio, now) {
      const key = question?.key;
      if (run.questionKey !== key) {
        run.questionKey = key;
        run.releaseSince = null;
        resetHold(run);
      }
      if (!question) {
        publish('tracking', '摄像头已就绪。', 0, true);
        return;
      }
      const separateClap = question.actions.includes('clap');
      const poses = people.length === 1 ? question.actions.map(gesture => ({
        gesture, ...root.MMClassroomPoseClassifier.evaluate(people[0], { gesture, seated: question.seated, aspectRatio, separateClap }),
      })) : [];
      const matches = poses.filter(pose => pose.matched);
      // Bent knees can coexist with a deliberate hand signal. The raised hands take priority.
      const raisedHand = matches.some(pose => ['left', 'right', 'both'].includes(pose.gesture));
      const choices = raisedHand ? matches.filter(pose => pose.gesture !== 'squat') : matches;
      const gesture = choices.length === 1 ? choices[0].gesture : null;
      const name = gesture === 'squat' && question.seated ? '双手放在腿上' : gestureNames[gesture];
      const unavailable = people.length !== 1 || poses.every(pose => pose.status === 'missing');
      const guidance = people.length > 1 ? '画面中请只保留一位同学。'
        : !people.length ? '请站到摄像头前，让身体进入画面。'
        : choices.length > 1 ? '请一次只做一个分类动作。'
        : unavailable ? poses[0]?.message : '请按分类筐的图示做动作，举手时让手腕高过肩膀。';
      // A held answer can cross a card boundary. Rearm after a visible release
      // or accept a different sustained move, including a correction on this card.
      if (run.latched && poses.find(pose => pose.gesture === run.latched)?.status === 'adjust') {
        run.releaseSince ??= now;
        if (now - run.releaseSince >= 200) run.latched = null;
      } else {
        run.releaseSince = null;
      }
      // A player may lower their arms while the previous card flies to its tray.
      if (!question.accept) {
        resetHold(run);
        if (question.preview) {
          publish(unavailable ? 'waiting' : 'tracking', gesture ? '已识别' + name + '，点击开始游戏即可答题。' : guidance, 0, true);
        } else {
          publish('tracking', '摄像头已就绪。', 0, true);
        }
        return;
      }
      if (!gesture || gesture === run.latched) {
        if (!gesture && !matches.length && run.candidate && now - run.lastMatch < 160) return;
        resetHold(run);
        publish(unavailable ? 'waiting' : 'tracking', gesture ? '已识别' + name + '，请先放松再做下一个动作。' : guidance, 0, true);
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
        if (run.lastSample !== null && now - run.lastSample > MAX_FRAME_GAP) {
          resetHold(run);
          run.releaseSince = null;
          publish(getQuestion ? 'waiting' : 'tracking', '等待新的摄像头画面，请保持在画面内。', 0, true);
        }
        schedule(run);
        return;
      }
      if (run.lastSample !== null && now - run.lastSample > MAX_FRAME_GAP) {
        resetHold(run);
        run.releaseSince = null;
      }
      run.lastVideoTime = video.currentTime;
      run.lastSample = now;
      try {
        // detectForVideo is synchronous; never overlap inferences or count a frame twice.
        const result = run.detector.detectForVideo(video, now);
        if (active !== run || disposed) return;
        const people = participants(result?.landmarks || [], video.videoWidth / video.videoHeight);
        const landmarks = people.length === 1 ? people[0] : null;
        onLandmarks(landmarks);
        if (getQuestion) {
          inspectQuestion(run, getQuestion(), people, video.videoWidth / video.videoHeight, now);
          if (active === run) schedule(run);
          return;
        }
        const answer = people.length > 1
          ? { matched: false, message: '画面中请只保留一位同学。' }
          : root.MMClassroomPoseClassifier.evaluate(landmarks, {
            ...run.target, aspectRatio: video.videoWidth / video.videoHeight,
          });
        if (!answer.matched) {
          resetHold(run);
          publish('tracking', answer.message, 0, true);
        } else {
          if (run.holdSince === null) run.holdSince = now;
          run.matches++;
          const progress = Math.min(1, (now - run.holdSince) / HOLD_MS);
          if (progress >= 1 && run.matches >= 3) {
            finish('success', '动作正确，测试通过！');
            return;
          }
          publish('holding', '动作正确，请保持片刻…', progress, true);
        }
      } catch {
        if (active === run) finish('error', '动作识别暂时中断，请重新开启摄像头。');
        return;
      }
      if (active === run) schedule(run);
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
        const report = message => { if (active === run) publish('loading', message, 0, true); };
        const initialize = () => {
          report('资源已就绪，正在启动动作识别…');
          run.timeout = root.setTimeout(() => {
            if (active === run) finish('error', '动作识别引擎启动超时，请重试。');
          }, modelTimeoutMs);
        };
        if (createDetector !== createLocalDetector) initialize();
        Promise.resolve().then(() => createDetector(report, initialize, () => active === run)).then(detector => {
          if (active !== run || disposed) { closeDetector(detector); return; }
          root.clearTimeout(run.timeout);
          if (!detector || typeof detector.detectForVideo !== 'function') {
            closeDetector(detector);
            finish('error', '动作识别组件未能启动，请重新开启摄像头。');
            return;
          }
          run.detector = detector;
          publish(getQuestion ? 'waiting' : 'tracking', '请面向摄像头，让身体完整进入画面。', 0, true);
          run.resolveStart?.(true);
          run.resolveStart = null;
          schedule(run);
        }).catch(error => {
          if (active === run && !disposed) finish('error', run.timeout
            ? '动作识别引擎未能启动，请检查浏览器是否支持 WebGL，再点重试。'
            : error?.name === 'AbortError' ? '动作识别资源下载中断，请检查网络后重试。' : '无法下载动作识别资源，请检查网络后重试。');
        });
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
