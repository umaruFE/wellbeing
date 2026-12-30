import { renderTemplate } from '@/lib/prompt-library';
import { getRawTemplate } from './registry';
import { coverDirections, coverTemplates, libraryCoverStyle, originalCoverTemplate } from './activity-cover-templates';
export { libraryCoverStyle };

export async function resolveActivityCoverPrompts(moduleId: string, subject: string) {
  if (!Object.hasOwn(coverDirections, moduleId)) throw new Error('未配置该模块的封面提示词');
  const key = 'cover.' + moduleId;
  const configured = await getRawTemplate(key);
  const current = coverTemplates[key].main;
  const original = originalCoverTemplate(moduleId);
  // A Wiki copy of the previous default should follow the new style. Preserve
  // intentional Wiki overrides both for new jobs and historical lookups.
  const template = configured === original ? current : configured;
  return {
    prompt: renderTemplate(template, { subject }),
    // Carry only the trusted art direction through the scene summarisation step.
    style: template === current ? libraryCoverStyle(moduleId) : undefined,
    legacyPrompt: renderTemplate(configured === current ? original : configured, { subject }),
  };
}

export async function buildActivityCoverPrompt(moduleId: string, subject: string): Promise<string> {
  return (await resolveActivityCoverPrompts(moduleId, subject)).prompt;
}
