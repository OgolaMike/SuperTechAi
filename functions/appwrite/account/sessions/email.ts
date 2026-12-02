import { proxyAppwriteRequest } from '../../../_shared/appwriteProxy';

// Explicit Pages route for the email/password sign-in endpoint.
// Use the universal handler so Cloudflare dispatches POST through the same
// route contract as the account and catch-all proxy functions.
export async function onRequest({ request }: { request: Request }): Promise<Response> {
  return proxyAppwriteRequest(request);
}

// Explicit method handler makes POST dispatch unambiguous on Pages.
export async function onRequestPost({ request }: { request: Request }): Promise<Response> {
  return proxyAppwriteRequest(request);
}
