import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = process.cwd();
const dist = resolve(root, 'dist');
const routesPath = resolve(dist, '_routes.json');
const workerPath = resolve(dist, '_worker.js');

const routes = JSON.parse(await readFile(routesPath, 'utf8'));
if (!routes.include?.includes('/appwrite') || !routes.include?.includes('/appwrite/*')) {
  throw new Error('dist/_routes.json must include /appwrite and /appwrite/*');
}

const worker = String.raw\`const APPWRITE_ORIGIN = 'https://fra.cloud.appwrite.io';
const APPWRITE_PROJECT = '6b06de46003dde834eb6';

async function proxyAppwrite(request) {
  const incoming = new URL(request.url);
  const upstream = new URL(APPWRITE_ORIGIN);
  const path = incoming.pathname.replace(/^\\/appwrite(?=\\/|$)/, '');
  upstream.pathname = '/v1' + (path || '/');
  upstream.search = incoming.search;

  const headers = new Headers(request.headers);
  headers.delete('host');
  headers.delete('content-length');
  headers.delete('accept-encoding');
  if (!headers.has('x-appwrite-project')) {
    headers.set('x-appwrite-project', APPWRITE_PROJECT);
  }

  const body = request.method === 'GET' || request.method === 'HEAD'
    ? undefined
    : await request.arrayBuffer();

  let upstreamResponse;
  try {
    upstreamResponse = await fetch(upstream.toString(), {
      method: request.method,
      headers,
      body,
      redirect: 'manual',
    });
  } catch (error) {
    return Response.json(
      { message: 'Unable to reach the Appwrite authentication service.' },
      { status: 502, headers: { 'Cache-Control': 'no-store', 'X-SuperTech-Appwrite-Proxy': 'pages-worker' } },
    );
  }

  const responseHeaders = new Headers(upstreamResponse.headers);
  responseHeaders.delete('content-encoding');
  responseHeaders.delete('content-length');
  responseHeaders.set('Cache-Control', 'no-store');
  responseHeaders.set('X-SuperTech-Appwrite-Proxy', 'pages-worker');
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

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/appwrite' || pathname.startsWith('/appwrite/')) {
      return proxyAppwrite(request);
    }
    return env.ASSETS.fetch(request);
  },
};
\`;

await mkdir(dist, { recursive: true });
await writeFile(workerPath, worker, 'utf8');
console.log('Created dist/_worker.js for Cloudflare Pages Advanced Mode.');
