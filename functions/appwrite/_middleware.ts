// Appwrite API proxy middleware for Cloudflare Pages.
// Mounted at /appwrite/* so every Appwrite endpoint (including nested auth
// routes) is handled before the SPA fallback. Session cookies are rewritten
// as host-only cookies for reliable first-party sessions on mobile browsers.
type PagesContext = { request: Request };

const APPWRITE_ORIGIN = 'https://fra.cloud.appwrite.io';
const APPWRITE_PROJECT = '6b06de46003dde834eb6';

export async function onRequest({ request }: PagesContext): Promise<Response> {
  const incoming = new URL(request.url);
  const upstream = new URL(APPWRITE_ORIGIN);
  upstream.pathname = '/v1' + incoming.pathname.replace(/^\\/appwrite(?=\\/|$)/, '');
  upstream.search = incoming.search;

  const headers = new Headers(request.headers);
  headers.delete('host');
  headers.delete('content-length');
  headers.set('x-appwrite-project', APPWRITE_PROJECT);

  const body = request.method === 'GET' || request.method === 'HEAD'
    ? undefined
    : await request.arrayBuffer();

  const upstreamResponse = await fetch(upstream.toString(), {
    method: request.method,
    headers,
    body,
    redirect: 'manual',
  });

  const responseHeaders = new Headers(upstreamResponse.headers);
  responseHeaders.delete('content-encoding');
  responseHeaders.delete('content-length');
  responseHeaders.set('Cache-Control', 'no-store');

  const cookies = upstreamResponse.headers.getSetCookie?.() ?? [];
  if (cookies.length > 0) {
    responseHeaders.delete('set-cookie');
    for (const cookie of cookies) {
      responseHeaders.append('set-cookie', cookie.replace(/; *domain=[^;]+/i, ''));
    }
  } else {
    const cookie = responseHeaders.get('set-cookie');
    if (cookie) responseHeaders.set('set-cookie', cookie.replace(/; *domain=[^;]+/i, ''));
  }

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  });
}
