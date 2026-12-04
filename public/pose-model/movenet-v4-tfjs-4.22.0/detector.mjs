// The compatibility path reads video pixels through a regular 2D canvas.
// All inference and camera frames stay on the device.
const asset = name => new URL(name, import.meta.url).href;
const size = 192;
const poseIndices = [0, 2, 5, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
let runtime;

function loadScript(name) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = asset(name);
    script.onload = resolve;
    script.onerror = () => { script.remove(); reject(new Error('无法载入 ' + name)); };
    document.head.appendChild(script);
  });
}

async function initRuntime() {
  await loadScript('tf.min.js');
  const tf = window.tf;
  if (typeof WebAssembly === 'object') {
    try {
      await loadScript('tf-backend-wasm.min.js');
      tf.wasm.setWasmPaths(asset('./'));
      tf.env().set('WASM_HAS_MULTITHREAD_SUPPORT', false);
      tf.wasm.setThreadsCount(1);
      if (await tf.setBackend('wasm')) return tf;
    } catch (error) { console.warn('Move Match WASM backend', error); }
  }
  if (await tf.setBackend('cpu')) return tf;
  throw new Error('无法启动本地运算');
}

export async function openDetector(isActive) {
  runtime ??= initRuntime().catch(error => { runtime = null; throw error; });
  const tf = await runtime;
  if (!isActive()) return null;
  const model = await tf.loadGraphModel(asset('model.json'));
  if (!isActive()) { model.dispose(); return null; }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) { model.dispose(); throw new Error('无法读取二维画布'); }
  return {
    detectForVideo(video) {
      const scale = size / Math.max(video.videoWidth, video.videoHeight);
      const w = Math.max(1, Math.round(video.videoWidth * scale));
      const h = Math.max(1, Math.round(video.videoHeight * scale));
      const x = Math.floor((size - w) / 2), y = Math.floor((size - h) / 2);
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(video, x, y, w, h);
      const values = tf.tidy(() => {
        const input = tf.browser.fromPixels(ctx.getImageData(0, 0, size, size)).expandDims(0);
        return model.execute(input).dataSync();
      });
      const points = Array(33).fill(null);
      poseIndices.forEach((index, k) => {
        points[index] = { x: (values[k * 3 + 1] * size - x) / w,
          y: (values[k * 3] * size - y) / h, visibility: values[k * 3 + 2] };
      });
      // SinglePose always emits a tensor, including on an empty frame.
      return { landmarks: points[11].visibility >= .42 && points[12].visibility >= .42 ? [points] : [] };
    },
    close() { model.dispose(); canvas.width = canvas.height = 1; },
  };
}
