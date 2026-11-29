import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import baker from '../workbench-ui/yoga/bake-motions.cjs';

const sharp = createRequire(new URL('../api/package.json', import.meta.url))('sharp');
const rig = baker.loadRig();

test('the sleeve opens into the torso while the forearm retains a two-sided outline', async () => {
  const examples = [
    ['ace', 'side-bend', .46, 1], ['ace', 'side-bend', .86, 1],
    ['poppy', 'star', .5, 1], ['edi', 'mountain', .52, 1], ['edi', 'side-bend', 129/145, 1],
    ['milo', 'chair', .5, 1], ['rolly', 'warrior-ii', .5, 0],
  ];
  for (const [character, pose, time, index] of examples) {
    const {skin, arms} = rig.sample(character, pose, time);
    const {a, b, c} = arms[index];
    const drawing = rig.renderFrame(character, pose, time);
    // Sample in rig coordinates before the scene's framing transform.
    const content = drawing.slice(drawing.indexOf('>') + 1, -'</g>'.length);
    const zoom = 8;
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + rig.viewBox +
      '" width="1920" height="1744">' + content + '</svg>';
    const {data, info} = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({resolveWithObject: true});
    const radius = (skin.armWidth - skin.outline) / 2;
    function sampleBone(start, end, along, side) {
      const dx = end[0] - start[0], dy = end[1] - start[1], length = Math.hypot(dx, dy);
      const x = Math.floor((start[0] + along * dx - side * radius * dy / length) * zoom);
      const y = Math.floor((start[1] + along * dy + side * radius * dx / length) * zoom);
      const offset = (y * info.width + x) * info.channels;
      return data.subarray(offset, offset + 4).toString('hex');
    }
    const fill = skin.fill.slice(1).toLowerCase() + 'ff';
    const ink = skin.ink.slice(1).toLowerCase() + 'ff';
    const location = character + ' ' + pose + ' at ' + time;
    for (const side of [-1, 1]) {
      assert.equal(sampleBone(a, b, .07, side), fill, location + ' shoulder');
      assert.equal(sampleBone(b, c, .5, side), ink, location + ' forearm edge');
    }
    assert.equal(sampleBone(b, c, .5, 0), fill, location + ' forearm fill');
  }
});

test('both outlined upper-arm roots fit inside each front and profile skin throughout the breath', () => {
  function distanceToEdge(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], squaredLength = dx*dx + dy*dy;
    const fraction = squaredLength ? Math.min(1, Math.max(0,
      ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / squaredLength)) : 0;
    return Math.hypot(p[0] - a[0] - fraction*dx, p[1] - a[1] - fraction*dy);
  }
  for (const character of ['poppy', 'edi', 'rolly', 'milo', 'ace']) {
    for (const {id, durationMs} of rig.motions) {
      const {skin} = rig.sample(character, id, 0);
      const count = Math.round(durationMs * 25 / 1000);
      let minScale = Infinity;
      for (let i = 0; i < count; i++) {
        const {scaleX, scaleY} = rig.sample(character, id, i/count);
        minScale = Math.min(minScale, scaleX, scaleY);
      }
      for (const socket of skin.shoulders) {
        const edges = skin.contour.map((a, i, contour) => distanceToEdge(socket, a, contour[(i+1)%contour.length]));
        const clearance = Math.min(...edges) * minScale;
        assert.ok(clearance > (skin.armWidth + skin.outline) / 2, character + ' ' + id + ' exposed upper-arm root');
      }
    }
  }
});
