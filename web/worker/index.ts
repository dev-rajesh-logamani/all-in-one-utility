interface R2ObjectBodyLike {
  body: ReadableStream | null;
  httpEtag?: string;
  size?: number;
  writeHttpMetadata?: (headers: Headers) => void;
}

interface Env {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
  WASM_BUCKET?: {
    get(key: string): Promise<R2ObjectBodyLike | null>;
  };
}

const WASM_PATH = '/wasm/ffmpeg-core.wasm';
const R2_WASM_KEY = 'wasm/ffmpeg-core.wasm';

function withIsolationHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (
      url.pathname === WASM_PATH &&
      (request.method === 'GET' || request.method === 'HEAD')
    ) {
      if (!env.WASM_BUCKET) {
        return withIsolationHeaders(
          new Response('WASM_BUCKET R2 binding is not configured.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          }),
        );
      }

      const object = await env.WASM_BUCKET.get(R2_WASM_KEY);
      if (!object) {
        return withIsolationHeaders(
          new Response('ffmpeg-core.wasm not found in R2 bucket.', {
            status: 404,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          }),
        );
      }

      const headers = new Headers();
      object.writeHttpMetadata?.(headers);
      headers.set('Content-Type', 'application/wasm');
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      headers.set('Cross-Origin-Resource-Policy', 'same-origin');
      headers.set('Cross-Origin-Opener-Policy', 'same-origin');
      headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
      if (object.httpEtag) {
        headers.set('ETag', object.httpEtag);
      }
      if (typeof object.size === 'number') {
        headers.set('Content-Length', String(object.size));
      }

      return new Response(request.method === 'HEAD' ? null : object.body, {
        status: 200,
        headers,
      });
    }

    const assetResponse = await env.ASSETS.fetch(request);
    return withIsolationHeaders(assetResponse);
  },
};
