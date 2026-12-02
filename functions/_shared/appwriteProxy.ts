// Shared same-origin Appwrite proxy for Cloudflare Pages Functions.
const APPWRITE_ORIGIN = 'https://fra.cloud.appwrite.io';
const APPWRITE_PROJECT = '6b06de46003dde834eb6';

export async function proxyAppwriteRequest(request: Request): Promise<Response> {
  const incoming = new URL(request.url);
  const upstream = new URL(APPWRITE_ORIGIN);
  const appwritePath = incoming.pathname.replace(/^\/appwrite(?=\/|$)/, '');
  upstream.pathname = '/v1' + (appwritePath || '/');
  upstream.search = incoming.search;

  const headers = new Headers(request.headers);
  headers.delete('host');
  headers.delete('content-length');
  headers.delete('accept-encoding');
  headers.set('x-appwrite-project', headers.get('x-appwrite-project') || APPWRITE_PROJECT);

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
  // Diagnostic marker: distinguishes a Pages Function response from a static
  // asset/router 405 without exposing credentials or session data.
  responseHeaders.set('X-SuperTech-Appwrite-Proxy', 'pages-function');
  responseHeaders.set('X-SuperTech-Appwrite-Upstream-Status', String(upstreamResponse.status));
  const cookies = upstreamResponse.headers.getSetCookie?.() ?? [];
  if (cookies.length) {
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

// Deployment trigger: publish the merged Appwrite authentication route diagnostics.
