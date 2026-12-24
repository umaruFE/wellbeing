import { randomUUID } from 'node:crypto';
import { appendFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const maxHtmlBytes = 100 * 1024 * 1024;
const partSize = 8 * 1024 * 1024;
const idleTime = 15 * 60 * 1000;

type Upload = {
  owner: string; name: string; size: number; received: number; dir: string;
  busy: boolean; expiry?: NodeJS.Timeout;
};
// Production uses a single PM2 worker. Only complete, validated files go to the database.
const pending = new Map<string, Upload>();

async function discard(id: string, upload: Upload) {
  pending.delete(id);
  clearTimeout(upload.expiry);
  await rm(upload.dir, { recursive:true, force:true }).catch(() => console.error('清理临时 HTML 文件失败'));
}

export async function receiveHtmlPart(form: FormData, part: File, owner: string) {
  const size = Number(form.get('size'));
  const offset = Number(form.get('offset'));
  let uploadId = String(form.get('uploadId') || '');
  if (!Number.isSafeInteger(size) || size <= partSize || size > maxHtmlBytes ||
      !form.has('offset') || !Number.isSafeInteger(offset) || offset < 0 || offset >= size ||
      offset % partSize || part.size !== Math.min(partSize,size-offset)) {
    return { error:'文件分块大小无效，请重新导入。' };
  }
  if (!offset && !uploadId) {
    uploadId = randomUUID();
    const dir = await mkdtemp(path.join(tmpdir(), 'wellbeing-html-'));
    pending.set(uploadId,{ owner, name:part.name, size, received:0, dir, busy:false });
  }
  const upload = pending.get(uploadId);
  if (!upload || upload.owner !== owner || upload.busy || upload.received !== offset ||
      upload.name !== part.name || upload.size !== size) {
    return { error:'上传已失效或分块顺序有误，请重新导入。' };
  }
  upload.busy = true;
  clearTimeout(upload.expiry);
  const target = path.join(upload.dir, 'document');
  try {
    await appendFile(target, Buffer.from(await part.arrayBuffer()), { mode:0o600 });
    upload.received += part.size;
    if (upload.received === size) {
      const bytes = await readFile(target);
      if (bytes.length !== size) return { error:'文件不完整，请重新导入。' };
      return { bytes };
    }
    upload.expiry = setTimeout(() => void discard(uploadId,upload), idleTime).unref();
    return { uploadId, received:upload.received };
  } catch (error) {
    await discard(uploadId,upload);
    throw error;
  } finally {
    if (upload.received === size && pending.has(uploadId)) await discard(uploadId,upload);
    upload.busy = false;
  }
}
