import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { buildSync } from 'esbuild';

const requireApi = createRequire(new URL('../api/package.json', import.meta.url));
const sharp = requireApi('sharp');

function loadModule(name) {
  const { outputFiles } = buildSync({
    entryPoints: ['api/src/lib/' + name + '.ts'], bundle: true, write: false,
    platform: 'node', format: 'cjs', external: ['sharp', '@/lib/db'],
  });
  const mod = { exports: {} };
  new Function('module', 'require', outputFiles[0].text)(mod, id => id === '@/lib/db' ? {} : requireApi(id));
  return mod.exports;
}

const { doodleWordArt, IncompleteWordArt } = loadModule('doodle-word-art');
const { imageTaskStatusUrl } = loadModule('background-tasks');

test('only doodle requests opt into transparent output when generating or retrying', () => {
  const url = (type, open = false) => imageTaskStatusUrl('sample/1', undefined, type, open);
  for (const kind of ['scene', 'background', 'yoga-backdrop', 'ip-character']) {
    assert.equal(url(kind, true), '/api/ai/task-status/sample%2F1?useComfyUI=true');
  }
  assert.match(url('doodle-word'), /&output=doodle-word$/);
  assert.match(url('doodle-word', true), /&output=doodle-open$/);
});

const fixture = (left = 50) => sharp({
  create: { width: 200, height: 120, channels: 3, background: '#f9f9f9' },
}).composite([
  { input: { create: { width: 100, height: 80, channels: 3, background: '#ff6644' } }, top: 20, left },
  { input: { create: { width: 40, height: 30, channels: 3, background: 'white' } }, top: 45, left: left + 30 },
  { input: { create: { width: 5, height: 5, channels: 3, background: 'blue' } }, top: 5, left: 185 },
]).png().toBuffer();

test('word art trims detached marks, keeps white details and opens the center only for loops', async () => {
  const input = await fixture();
  for (const open of [false, true]) {
    const { data, info } = await sharp(await doodleWordArt(input, open)).raw().toBuffer({ resolveWithObject: true });
    const { width, height, channels } = info;
    assert.equal(channels, 4);
    const alpha = (x, y) => data[(y * width + x) * 4 + 3];
    assert.equal(alpha(0, 0), 0);
    assert.equal(alpha(width / 2, height / 2), open ? 0 : 255);
    assert.equal(alpha(width / 2 - 36, height / 2), 255);
    assert.equal(data.filter((value, i) => i % 4 === 3 && value === 255).length, 8000 - (open ? 1200 : 0));
  }
});

test('blank or cropped artwork is rejected instead of overwriting a saved illustration', async () => {
  const blank = await sharp({ create: { width: 100, height: 80, channels: 3, background: 'white' } }).png().toBuffer();
  await assert.rejects(doodleWordArt(blank), IncompleteWordArt);
  await assert.rejects(doodleWordArt(await fixture(0)), IncompleteWordArt);
});
