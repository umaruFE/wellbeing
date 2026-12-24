import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../workbench-ui/doodle-guess-v1/classroom-v1.7.2.html', import.meta.url), 'utf8');
const scheduler = source.slice(source.indexOf('const liveDrawings ='), source.indexOf('function syncDemoControls()'));

function classroom() {
  const timers = new Map(), requests = [], scores = [];
  let serial = 0, now = 1;
  const ctx = vm.createContext({
    window: {__doodleRuntimeBridge: {guess(slot, image, signal) {
      return new Promise(resolve => requests.push({slot, image, signal, resolve}));
    }}},
    AbortController, Date: {now: () => now}, target: 'house', duel: {order: ['house'], roundIndex: 0},
    finishPracticeContact() {}, activeBuddy: () => 'solo', friendSeesIt: (slot, word) => scores.push([slot,word]),
    completeDuelSide: (side, word) => scores.push([side,word]),
    setTimeout(fn, delay) { timers.set(++serial, {fn, at: now + delay}); return serial; },
    clearTimeout(id) { timers.delete(id); },
  });
  vm.runInContext(scheduler + '\nliveBoard = slot => slot; drawingSnapshot = board => board; repaintGuess = () => {};', ctx);
  function next() {
    const [id, timer] = [...timers].sort((a,b) => a[1].at - b[1].at)[0];
    timers.delete(id); now = timer.at;
    return timer.fn();
  }
  return {ctx, timers, requests, scores, next};
}

test('continuous ink coalesces into the latest frame without cancelling the pending guess', async () => {
  const {ctx, timers, requests, scores, next} = classroom();
  for (let i = 0; i < 20; i++) ctx.queueDrawingGuess('solo');
  assert.equal(timers.size, 1);
  const first = next();
  for (let i = 0; i < 20; i++) ctx.queueDrawingGuess('solo');
  assert.equal(timers.size, 0);
  assert.equal(requests[0].signal.aborted, false);
  requests[0].resolve({guess:'triangle', confidence:.9}); await first;
  assert.equal(ctx.guessBubble('solo')[0], 'Is it a triangle?');
  assert.equal(timers.size, 1);
  const second = next();
  requests[1].resolve({guess:'a house', confidence:.9}); await second;
  assert.deepEqual(scores, [['solo', 'a house']]);
  assert.equal(timers.size, 0);
});

test('clearing one board invalidates its late result while the other board stays live', async () => {
  const {ctx, requests, scores, next} = classroom();
  ctx.queueDrawingGuess('blue'); ctx.queueDrawingGuess('gold');
  const blue = next(), gold = next();
  ctx.resetLiveDrawing('blue');
  assert.equal(requests[0].signal.aborted, true);
  assert.equal(requests[1].signal.aborted, false);
  requests[0].resolve({guess:'house', confidence:.99});
  requests[1].resolve({guess:'star', confidence:.98});
  await Promise.all([blue, gold]);
  assert.deepEqual(scores, []);
  assert.equal(ctx.guessBubble('gold')[0], 'Is it a star?');
  assert.equal(ctx.guessBubble('blue')[0], 'Draw a picture!');
});

test('confirmation freezes the displayed prediction, ignores a late response, and lets new ink resume guessing', async () => {
  const {ctx, requests, scores, next} = classroom();
  ctx.checkDrawingAnswer('solo', true);
  ctx.queueDrawingGuess('solo');
  const first = next();
  ctx.checkDrawingAnswer('solo', true);
  assert.deepEqual(scores, []);
  ctx.queueDrawingGuess('solo');
  requests[0].resolve({guess:'cat', confidence:.84}); await first;
  const pending = next();
  ctx.checkDrawingAnswer('solo', true);
  assert.equal(ctx.guessBubble('solo')[0], 'cat');
  assert.equal(requests[1].signal.aborted, true);
  requests[1].resolve({guess:'house', confidence:.98}); await pending;
  assert.equal(ctx.guessBubble('solo')[0], 'cat');
  assert.deepEqual(scores, []);
  ctx.queueDrawingGuess('solo');
  const nextFrame = next();
  requests[2].resolve({guess:'the house', confidence:.5}); await nextFrame;
  assert.equal(ctx.confirmableGuess('solo'), 'the house');
  ctx.checkDrawingAnswer('solo', true);
  assert.deepEqual(scores, [['solo','the house']]);
});

test('duel confirmation uses the word from the selected board only', async () => {
  const {ctx, requests, scores, next} = classroom();
  ctx.queueDrawingGuess('blue'); ctx.queueDrawingGuess('gold');
  const blue = next(), gold = next();
  requests[0].resolve({guess:'star', confidence:.99});
  requests[1].resolve({guess:'a house', confidence:.55});
  await Promise.all([blue,gold]);
  ctx.checkDrawingAnswer('blue', true);
  assert.equal(ctx.guessBubble('blue')[0], 'star');
  assert.equal(ctx.confirmableGuess('gold'), 'a house');
  assert.deepEqual(scores, []);
  ctx.checkDrawingAnswer('gold', true);
  assert.deepEqual(scores, [[1,'a house']]);
});
