import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { transformSync } from 'esbuild';

const source = readFileSync(new URL('../api/src/lib/artifact-upload.ts', import.meta.url), 'utf8');
const { code } = transformSync(source,{ loader:'ts', format:'esm' });
const { receiveHtmlPart, maxHtmlBytes } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const partSize = 8 * 1024 * 1024;

test('HTML chunks stay private and preserve a UTF-8 character split across requests', async () => {
  const input = Buffer.concat([Buffer.alloc(partSize - 1, 32), Buffer.from('跨块')]);
  const first = new File([input.subarray(0,partSize)], '课堂.html');
  const last = new File([input.subarray(partSize)], '课堂.html');
  const form = new FormData();
  form.set('offset','0');
  form.set('size',String(maxHtmlBytes + 1));
  assert.ok((await receiveHtmlPart(form,first,'alice')).error);
  form.set('size',String(input.length));
  const start = await receiveHtmlPart(form,first,'alice');
  assert.equal(start.received,partSize);
  assert.ok(start.uploadId);
  form.set('uploadId',start.uploadId);
  assert.ok((await receiveHtmlPart(form,first,'alice')).error);
  form.set('offset',String(partSize));
  assert.ok((await receiveHtmlPart(form,last,'bob')).error);
  const done = await receiveHtmlPart(form,last,'alice');
  assert.ok(done.bytes.equals(input));
  assert.ok((await receiveHtmlPart(form,last,'alice')).error);
});
