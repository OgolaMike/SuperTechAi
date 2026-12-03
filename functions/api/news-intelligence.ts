const INDEPENDENT_API = 'https://supertechai-independent-api.mikedavid45.workers.dev/api/news-intelligence';

type PagesContext = { request: Request };

export async function onRequestGet({ request }: PagesContext): Promise<Response> {
  const incoming = new URL(request.url);
  const headers = new Headers({
    Accept: 'application/json',
    Origin: incoming.origin,
  });

  // Forward the verified Appwrite JWT used by the signed-in client. Keep the
  // session cookie as a compatibility fallback for browser-only callers.
  for (const name of ['authorization', 'cookie']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  try {
    const upstream = await fetch(INDEPENDENT_API + incoming.search, {
      method: 'GET',
      headers,
      redirect: 'manual',
    });
    const responseHeaders = new Headers(upstream.headers);
    responseHeaders.set('Cache-Control', 'private, no-store');
    responseHeaders.set('X-SuperTech-News-Route', 'independent-api');
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    });
  } catch {
    return Response.json(
      { error: 'news_service_unavailable', detail: 'The News service could not be reached. Please retry.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
