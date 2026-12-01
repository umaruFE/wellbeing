import { parseMaybeJson, getCourseData, getCourseOverview } from '../../api/src/lib/course/course-teaching.mjs';
export { getCourseData, getCourseOverview };

function pickFirstString(...values) {
  return values.find((value) => typeof value === 'string' && value.trim()) || '';
}

export function resolveStoredImageUrl(value) {
  const url = String(value || '').trim();
  if (!url) return '';
  if (url.startsWith('/api/media/')) return url;
  try {
    const parsed = new URL(url);
    if (parsed.hostname.endsWith('.container.x-gpu.com') && parsed.pathname.includes('/view')) {
      return `/api/media/ppt-image?src=${encodeURIComponent(url)}`;
    }
    if (parsed.hostname.endsWith('.aliyuncs.com')) {
      const objectPath = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
      return objectPath
        ? `/api/media/oss?path=${encodeURIComponent(objectPath)}`
        : url;
    }
  } catch {
    // Keep relative/static URLs unchanged.
  }
  return url;
}

const coverUrlKeys = new Set([
  'thumbnail',
  'thumbnail_url',
  'thumbnailUrl',
  'cover',
  'cover_url',
  'coverUrl',
  'cover_image',
  'cover_image_url',
  'coverImage',
  'coverImageUrl',
  'theme_image',
  'theme_image_url',
  'themeImage',
  'themeImageUrl',
  'image_url',
  'imageUrl',
]);

function findNestedCoverUrl(value, seen = new Set()) {
  const parsed = parseMaybeJson(value);
  if (!parsed || typeof parsed !== 'object' || seen.has(parsed)) return '';
  seen.add(parsed);

  for (const key of coverUrlKeys) {
    const direct = parsed[key];
    if (typeof direct === 'string' && direct.trim()) return direct;
  }

  for (const nested of Object.values(parsed)) {
    const found = findNestedCoverUrl(nested, seen);
    if (found) return found;
  }

  return '';
}

export function getDisplayCourseTitle(course = {}, fallback = '') {
  const overview = getCourseOverview(course);
  const rawTitle = pickFirstString(course.title, course.courseTitle, course.unit, fallback);
  if (/\((?:复制|copy)\)$/i.test(rawTitle)) return rawTitle;
  const defaultTitles = new Set(['新课程', 'New Course', 'Untitled Course']);
  return pickFirstString(
    overview.courseTitle,
    defaultTitles.has(rawTitle) ? '' : rawTitle,
    course.courseTitle,
    course.unit,
    fallback,
  );
}

export function getCourseCoverUrl(course = {}, { dedicatedOnly = false } = {}) {
  const data = getCourseData(course);
  const overview = getCourseOverview(course);
  const nestedData = parseMaybeJson(data.courseData || data.data) || {};

  return resolveStoredImageUrl(pickFirstString(
    course.thumbnail,
    course.thumbnail_url,
    course.thumbnailUrl,
    course.cover_url,
    course.coverUrl,
    course.cover_image_url,
    course.coverImageUrl,
    course.theme_image_url,
    course.themeImageUrl,
    !dedicatedOnly && course.image_url,
    !dedicatedOnly && course.imageUrl,
    data.thumbnail,
    data.thumbnailUrl,
    data.thumbnail_url,
    data.coverUrl,
    data.cover_url,
    data.coverImageUrl,
    data.cover_image_url,
    data.themeImageUrl,
    data.theme_image_url,
    !dedicatedOnly && data.imageUrl,
    !dedicatedOnly && data.image_url,
    overview.thumbnail,
    overview.thumbnailUrl,
    overview.coverUrl,
    overview.themeImageUrl,
    overview.theme_image_url,
    nestedData.thumbnail,
    nestedData.thumbnailUrl,
    nestedData.coverUrl,
    nestedData.themeImageUrl,
    !dedicatedOnly && findNestedCoverUrl(course),
  ));
}

export function getCourseMapVariant(course = {}) {
  const seed = String(course.id || course.title || course.name || course.unit || 'course');
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) % 9973;
  }
  return {
    tone: ['coral', 'blue', 'purple', 'green', 'gold', 'rose'][hash % 6],
    route: ['arc', 'wave', 'loop'][hash % 3],
  };
}

export function formatCourseDuration(value, t) {
  const text = String(value ?? '').trim();
  const minutes = text.match(/^(\d+(?:[.,]\d+)?(?:\s*[-–~]\s*\d+(?:[.,]\d+)?)?)\s*(?:min(?:ute)?s?\.?|分钟|分)?$/i);
  return minutes ? t('course.durationMinutes', { minutes: minutes[1] }) : text || '--';
}

export function formatLearnerAge(value, t) {
  const text = String(value ?? '').trim();
  const range = text.match(/^(?:ages?\s+(\d+(?:\s*[-~–—]\s*\d+)?)|(\d+(?:\s*[-~–—]\s*\d+)?)\s*岁)$/i);
  return range ? t('course.ageRangeLabel', { range: range[1] || range[2] }) : text;
}

export function formatGroupSizeRange(value, t) {
  const range = String(value ?? '').trim().match(/^(\d+)\s*[-~–—]\s*(\d+)\s*(?:人|students?)$/i);
  return range ? t('course.classSizeRange', { min: range[1], max: range[2] }) : value;
}
