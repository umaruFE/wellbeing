import type { PoolClient } from 'pg';
import { withAuthorWorkWrite } from './author-work-write';

export const yogaModuleId = 'interactive-yoga';
export const previewYogaWrites = () => process.env.WELLBEING_PREVIEW_YOGA_WRITES === 'true';

export async function withYogaWorkWrite<T>(write: (client: PoolClient) => Promise<T>): Promise<T> {
  return withAuthorWorkWrite(write, previewYogaWrites());
}
