import { lessonText, resolveLessonPhases } from './course-lesson.mjs';

export function parseMaybeJson(value) {
  if (!value || typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function unwrapOverview(value) {
  let overview = parseMaybeJson(value) || {};
  if (overview?.text) overview = parseMaybeJson(overview.text) || overview;
  return overview?.courseOverview || overview;
}

export function getCourseData(course = {}) {
  return parseMaybeJson(course.course_data || course.courseData || course.data) || {};
}

export function getCourseOverview(course = {}) {
  const data = getCourseData(course);
  return unwrapOverview(data.courseOverview || data.overview || course.courseOverview || {});
}

const stages = [['engage', 'eng'], ['empower', 'emp'], ['execute', 'exc'], ['elevate', 'elv']];

function slidePages(saved) {
  const canvas = parseMaybeJson(saved);
  if (!canvas || typeof canvas !== 'object') return [];
  const phases = Array.isArray(canvas)
    ? Object.fromEntries(canvas.filter(phase => phase?.key).map(phase => [String(phase.key).toLowerCase(), phase]))
    : canvas;
  const getSlide = (slide, step, phase) => {
    if (!slide) return [];
    const rawLayers = slide.layers || slide.canvasAssets || slide.assets || [];
    const layers = Array.isArray(rawLayers) ? rawLayers.filter(layer => layer && !layer.hidden && (
      layer.type === 'text' ? typeof layer.content === 'string' && layer.content.trim()
        : typeof layer.url === 'string' && layer.url.trim()
    )) : [];
    const image = slide.backgroundImage || slide.background_image;
    const backgroundImage = typeof image === 'string' ? image.trim() : '';
    if (!layers.length && !backgroundImage) return [];
    return [{ title: slide.title || step?.title || phase?.title, slide: {
      ...slide, layers, backgroundImage,
      backgroundSize: slide.backgroundSize || slide.background_size,
      backgroundPosition: slide.backgroundPosition || slide.background_position,
      backgroundRepeat: slide.backgroundRepeat || slide.background_repeat,
    } }];
  };
  const cover = phases.cover || phases.coverSlide || phases.cover_slide;
  const result = getSlide(cover?.steps?.[0]?.slides?.[0] || cover?.slides?.[0] || cover?.slide || cover, null, cover);
  for (const [key, short] of stages) {
    const phase = phases[key] || phases[short];
    const steps = phase?.steps || phase?.slides;
    if (!Array.isArray(steps)) continue;
    for (const step of steps) {
      if (!step) continue;
      const slides = Array.isArray(step.slides) && step.slides.length ? step.slides : [step];
      for (const slide of slides) result.push(...getSlide(slide, step, phase));
    }
  }
  return result;
}

// Used by the library availability flag and by the classroom itself, including older saved formats.
export function courseTeachingPages(course, preparedPhases) {
  const slides = slidePages(course.canvasData || course.canvas_data);
  if (slides.length) return slides;
  const phases = preparedPhases || resolveLessonPhases(course) || [];
  const lesson = phases.flatMap(phase => (phase.steps || []).flatMap(step => {
    const sections = [
      ['lesson.languageGoal', step.goal], ['lesson.activitySummary', step.activity],
      ['lesson.activityFlow', step.flow], ['lesson.teacherScript', step.teacherScript],
      ['lesson.scenario', step.scenario], ['lesson.teachingResource', step.resources],
    ].map(([label, body]) => [label, lessonText(body).trim()]).filter(([, body]) => body);
    const title = lessonText(step.title).trim();
    return title || sections.length ? [{ title: title || phase.title, sections }] : [];
  }));
  if (lesson.length) return lesson;
  const data = getCourseData(course);
  const overview = getCourseOverview(course);
  const journey = data.journey || course.journey || overview.journey || {};
  const firstText = (...values) => values.map(value => lessonText(value).trim()).find(Boolean);
  return [
    ['courseOverview.overallContext', firstText(overview.overallContext, data.storyContext, course.storyContext, course.description)],
    ['courseOverview.vocabulary', firstText(overview.languageGoals?.vocabulary, data.vocabularies, data.vocabulary, course.vocabularies, course.keywords)],
    ['courseOverview.grammar', firstText(overview.languageGoals?.grammar, data.grammars, data.grammar, course.grammars)],
    ...stages.map(([key]) => ['lesson.phase' + key[0].toUpperCase() + key.slice(1), firstText(journey[key])]),
    ['courseOverview.finalTask', firstText(overview.finalTask, data.keyOutcome, course.keyOutcome)],
  ].filter(([, text]) => text).map(([titleKey, text]) => ({ titleKey, text }));
}
