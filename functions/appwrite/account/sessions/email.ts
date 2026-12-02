import { proxyAppwriteRequest } from '../../../../_shared/appwriteProxy';

// Explicit Pages route for the email/password sign-in endpoint.
// Keep POST routing unambiguous instead of relying only on the catch-all route.
export async function onRequestPost({ request }: { request: Request }): Promise<Response> {
  return proxyAppwriteRequest(request);
}
