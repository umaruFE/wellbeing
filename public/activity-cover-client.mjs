// Request one visible cover at a time per slot. Keep polling the saved job instead of submitting again.
let active = 0;
const queue = [];
function drain() {
  while (active < 3 && queue.length) {
    const next = queue.shift();
    if (next.signal.aborted) { next.resolve(); continue; }
    active++;
    next.run().then(next.resolve, next.reject).finally(() => { active--; drain(); });
  }
}
function limited(run, signal) {
  return new Promise((resolve, reject) => {
    queue.push({ run, signal, resolve, reject });
    drain();
  });
}
function delay(ms, signal) {
  return new Promise(resolve => {
    if (signal.aborted) return resolve();
    function done() {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    }
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, {once:true});
  });
}
export async function watchActivityCover({moduleId, id, scope = 'work'}, onChange, {request, signal, retry = false, create = true}) {
  const ref = {moduleId, id: String(id), scope};
  const path = '/api/activity-covers';
  const query = path + '?' + new URLSearchParams(ref);
  const get = () => limited(() => request(query, {signal}), signal);
  const post = () => limited(() => request(path, {method:'POST', body:{...ref, retry}, signal}), signal);
  try {
    let state = await get();
    if (signal.aborted) return;
    if (create && (state.status === 'missing' || (retry && state.status === 'failed'))) state = await post();
    while (!signal.aborted) {
      onChange(state);
      if (state.status !== 'pending') return;
      await delay(Math.min(30000, Math.max(2500, Number(state.retryAfterMs) || 6000)), signal);
      if (signal.aborted) return;
      state = await get();
    }
  } catch (error) {
    if (!signal.aborted) onChange({status:'failed', error: error.message});
  }
}
