import { getPrompt } from './registry';
import { coverDirections } from './activity-cover-templates';

export function buildActivityCoverPrompt(moduleId: string, subject: string): Promise<string> {
  if (!Object.hasOwn(coverDirections, moduleId)) throw new Error('未配置该模块的封面提示词');
  return getPrompt('cover.' + moduleId, { subject });
}
