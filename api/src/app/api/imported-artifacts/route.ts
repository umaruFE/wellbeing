import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { constants, createBrotliCompress, createGzip } from 'node:zlib';
import { NextResponse } from 'next/server';
import { collection, json, fail, uuid } from '@/lib/teacher-collections';
import { maxHtmlBytes as maxSize, receiveHtmlPart } from '@/lib/artifact-upload';

const tooLarge = () => fail('HTML 文件不能超过 100 MB。', 413);

// Standalone lessons often contain megabytes of base64 media. Compress in
// the response stream, keeping the stored document and download byte-identical.
function download(value: string, accept: string) {
  const headers = new Headers({
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': 'attachment',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
    'Vary': 'Accept-Encoding',
  });
  if (value.length >= 64 * 1024) {
    const accepted = accept.toLowerCase().split(',').map(entry => entry.trim())
      .filter(entry => !/;\s*q\s*=\s*0(?:\.0*)?\s*$/.test(entry))
      .map(entry => entry.split(';')[0].trim());
    const encoding = accepted.includes('br') ? 'br' : accepted.includes('gzip') ? 'gzip' : '';
    if (encoding) {
      headers.set('Content-Encoding', encoding);
      const encoder = encoding === 'br'
        ? createBrotliCompress({ params: { [constants.BROTLI_PARAM_QUALITY]: 2 } })
        : createGzip({ level:1 });
      const compressed = Readable.from(Buffer.from(value)).pipe(encoder);
      return new NextResponse(Readable.toWeb(compressed) as ReadableStream, { headers });
    }
  }
  return new NextResponse(value, { headers });
}

// Allow complete documents and runnable HTML fragments, including leading comments.
const htmlStart = /^<(?:!doctype\s+html|html|head|body|meta|title|link|main|article|section|header|footer|nav|div|span|p|h[1-6]|ul|ol|table|button|form|input|canvas|script|style|video|img|audio)\b[^>]*>/i;

function isHtml(value: string) {
  let start = value.search(/\S/);
  while (start !== -1 && value.startsWith('<!--', start)) {
    const end = value.indexOf('-->', start + 4);
    if (end === -1) return false;
    start = end + 3;
    while (start < value.length && /\s/.test(value[start])) start++;
  }
  return start >= 0 && htmlStart.test(value.slice(start));
}

const handle = collection('artifact', async (request, client, user) => {
  if (request.method === 'GET') {
    const params = request.nextUrl.searchParams;
    const id = params.get('id');
    if (id === null) {
      return json((await client.query(`SELECT id, title, content->>'type' AS type, updated_at,
        content->>'filename' AS filename, content->'size' AS size FROM teacher_collections
        WHERE owner_id=$1 AND kind='artifact' AND content->>'type'='html' ORDER BY updated_at DESC`, [user.id])).rows);
    }
    if (!uuid(id)) return fail('文件编号无效。');
    // Older imports stored the document inline. Keep those works playable without a migration.
    const { rows } = await client.query(`SELECT title, COALESCE(f.html, c.content->>'value') AS value
      FROM teacher_collections c LEFT JOIN teacher_artifact_files f USING (id)
      WHERE c.kind='artifact' AND c.content->>'type'='html' AND c.owner_id=$1 AND c.id=$2`, [user.id, id]);
    if (!rows[0]?.value) return fail('找不到文件。', 404);
    const { title, value } = rows[0];
    if (params.get('download') !== '1') return json({ title, content: { type: 'html', value } });
    return download(value, request.headers.get('accept-encoding') || '');
  }

  if (Number(request.headers.get('content-length')) > maxSize + 1024 * 1024) return tooLarge();
  const form = await request.formData().catch(() => null);
  const file = form?.get('part') ?? form?.get('file');
  if (!form || !file || typeof file === 'string' || !/\.html?$/i.test(file.name)) return fail('请选择 .html 或 .htm 文件。');
  if (file.size > maxSize) return tooLarge();
  if (!file.size) return fail('请选择非空 HTML 文件。');

  let bytes: ArrayBuffer | Buffer;
  if (form.has('part')) {
    const result = await receiveHtmlPart(form, file, user.id);
    if (result.error) return fail(result.error);
    if (!result.bytes) return json({ uploadId:result.uploadId, received:result.received });
    bytes = result.bytes;
  } else {
    bytes = await file.arrayBuffer();
  }
  let value: string;
  try {
    value = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return fail('请使用 UTF-8 编码的 HTML 文件。');
  }
  if (!isHtml(value) || value.includes('\0')) return fail('文件内容无效，请选择 HTML 网页文件。');

  const id = randomUUID();
  const title = (file.name.replace(/\.html?$/i, '').trim() || '未命名作品').slice(0, 120);
  const metadata = { type: 'html', filename: file.name, size: bytes.byteLength };
  // Keep the list query independent of the size of embedded media.
  const { rows } = await client.query(`INSERT INTO teacher_collections(id,owner_id,kind,title,content)
    VALUES($1,$2,'artifact',$3,$4) RETURNING updated_at`, [id, user.id, title, metadata]);
  await client.query('INSERT INTO teacher_artifact_files(id,html) VALUES($1,$2)', [id, value]);
  return json({ id, title, ...metadata, updated_at: rows[0].updated_at });
});

export { handle as GET, handle as POST, handle as DELETE };
