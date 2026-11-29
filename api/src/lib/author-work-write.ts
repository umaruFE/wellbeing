import { createServerClient } from './db';
import type { PoolClient } from 'pg';

export const previewAuthorWrites = () => process.env.WELLBEING_PREVIEW_AUTHOR_WRITES === 'true';

// Callers authenticate and constrain each mutation to the selected teacher's own work.
export async function withAuthorWorkWrite<T>(save: (client: PoolClient) => Promise<T>, enablePreviewWrite = previewAuthorWrites()) {
  const client = await createServerClient().connect();
  let discard = false;
  try {
    await client.query(enablePreviewWrite ? 'BEGIN READ WRITE' : 'BEGIN');
    const result = await save(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => { discard = true; });
    throw error;
  } finally {
    client.release(discard);
  }
}
