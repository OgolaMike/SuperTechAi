import { proxyAppwriteRequest } from './_shared/appwriteProxy';

type PagesContext = {
  request: Request;
  next: () => Promise<Response>;
};

// Route Appwrite API traffic before Pages' static-asset fallback. This
// middleware is deliberately scoped to /appwrite so the rest of the
// application continues through the normal Pages routing pipeline.
export async function onRequest({ request, next }: PagesContext): Promise<Response> {
  const { pathname } = new URL(request.url);

  if (pathname === '/_worker-health') {
    return Response.json(
      { ok: true, runtime: 'cloudflare-pages-functions' },
      { headers: { 'Cache-Control': 'no-store', 'X-SuperTech-Worker-Runtime': 'pages-functions' } },
    );
  }

  if (pathname === '/appwrite' || pathname.startsWith('/appwrite/')) {
    return proxyAppwriteRequest(request);
  }

  return next();
}
