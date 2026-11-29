import { flowRows } from '../../../../api/src/lib/course/course-lesson.mjs';
export {
  composeFlowFromSteps, composeScriptFromSteps, lessonText, normalizeLessonStep,
  parseMinutes, phaseDuration, resolveLessonPhases,
} from '../../../../api/src/lib/course/course-lesson.mjs';

export function buildStepFlowItems(step, isEn = false) {
  return flowRows(step?.flow).map((row, index) => ({
    ...row, title: row.title || (isEn ? `Step ${index + 1}` : `步骤 ${index + 1}`),
  }));
}

function splitScriptLine(line) {
  const separator = '【动作/引导】';
  const index = line.indexOf(separator);
  return index < 0 ? { teacher: line, cue: '' }
    : { teacher: line.slice(0, index).trim(), cue: line.slice(index + separator.length).trim() };
}

export function lessonExecution(step, isEn = false) {
  const items = buildStepFlowItems(step, isEn);
  const script = typeof step?.teacherScript === 'string' ? step.teacherScript : '';
  const lines = script.trim() ? script.split(/\r?\n/) : [];
  if (!lines.length || lines.length !== items.length) return { items, script };
  return { items: items.map((item, index) => ({ ...item, ...splitScriptLine(lines[index]) })), script: '' };
}

export function createFlowStepsForForm(step) {
  const rows = flowRows(step?.flow);
  const script = typeof step?.teacherScript === 'string' ? step.teacherScript : '';
  if (!script.trim()) return rows;
  const lines = script.split(/\r?\n/);
  if (lines.length === rows.length) return rows.map((row, i) => ({ ...row, ...splitScriptLine(lines[i]) }));
  if (!rows.length) return [{ title: '', desc: '', teacher: script, cue: '' }];
  return rows.map((row, i) => i === 0 ? { ...row, teacher: script } : row);
}
