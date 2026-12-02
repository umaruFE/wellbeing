import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';

// Built-in fetch may stop waiting for response headers after five minutes.
// A background generation uses a single deadline for both headers and body.
export function longWorkflowResponse(url: URL, init: RequestInit, signal: AbortSignal): Promise<Response> {
  const request = url.protocol === 'https:' ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const upstream = request(url, {
      method: init.method,
      headers: Object.fromEntries(new Headers(init.headers)),
      signal,
    }, response => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('error', reject);
      response.on('end', () => {
        const status = response.statusCode || 502;
        resolve(new Response([204, 205, 304].includes(status) ? null : Buffer.concat(chunks), { status }));
      });
    });
    upstream.on('error', reject);
    upstream.end(init.body as string | undefined);
  });
}
