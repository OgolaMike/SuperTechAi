const INDEPENDENT_API = 'https://supertechai-independent-api.mikedavid45.workers.dev/api/news-intelligence';

type PagesContext = { request: Request };

export async function onRequestGet({ request }: PagesContext): Promise<Response> {
  const incoming = new URL(request.url);
  const headers = new Headers({
    Accept: 'application/json',
    Origin: incoming.origin,
  });

  // Forward only the short-lived Appwrite JWT. The independent Worker verifies
  // it with Appwrite; the browser's long-lived session cookie never leaves Pages.
  const authorization = request.headers.get('authorization');
  if (authorization) headers.set('authorization', authorization);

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
