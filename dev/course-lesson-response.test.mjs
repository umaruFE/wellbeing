import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import test from 'node:test';

const { outputFiles } = buildSync({ entryPoints: ['api/src/lib/course-normalize.ts'], bundle: true, write: false, format: 'esm' });
const { closeLessonContainers } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));

test('keeps the four generated phases separate when their steps arrays end early', () => {
  const phases = ['engage', 'empower', 'execute', 'elevate'];
  const courseData = { courseOverview: { courseTitle: 'Library' } };
  for (const key of phases) {
    courseData[key] = { title: key, steps: [{ title: key, resources: [{ text: 'Use a sign marked [A] or "B".' }] }] };
  }
  const serialized = JSON.stringify({ courseData });
  for (const damaged of [
    serialized.replaceAll('}]}', '}}'),
    serialized.replaceAll('}]}]},', '}]},'),
    serialized.slice(0, -2),
    serialized,
  ]) {
    assert.deepEqual(JSON.parse(closeLessonContainers(damaged)), { courseData });
  }
});
