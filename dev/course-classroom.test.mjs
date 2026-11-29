import assert from 'node:assert/strict';
import test from 'node:test';
import { courseTeachingPages } from '../api/src/lib/course/course-teaching.mjs';

test('opens a legacy overview even when no lesson or presentation has been saved', () => {
  const overview = { overallContext: 'Find the lantern.', journey: { empower: 'Practice directions.' }, finalTask: 'Guide a partner.' };
  const course = { course_data: { overview: { text: JSON.stringify({ courseOverview: overview }) } } };
  assert.deepEqual(courseTeachingPages(course).map(page => page.text), Object.values(overview).map(value => typeof value === 'string' ? value : value.empower));
});

test('empty overview, empty lesson slots and hidden slide layers do not enable teaching', () => {
  const course = {
    course_data: { courseOverview: { finalTask: {}, overallContext: '  ' }, eng: { steps: [{}, { activitySteps: [] }] } },
    canvas_data: [{ key: 'cover', steps: [{ slides: [{ background_image: ' ', layers: [{ type: 'text', content: '   ' }, { type: 'image', url: '/hidden.png', hidden: true }] }] }] }],
  };
  assert.deepEqual(courseTeachingPages(course), []);
  course.canvas_data[0].steps[0].slides[0].background_image = '/saved.png';
  assert.equal(courseTeachingPages(course)[0].slide.backgroundImage, '/saved.png');
});
