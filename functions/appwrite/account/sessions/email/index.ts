import { proxyAppwriteRequest } from '../../../../_shared/appwriteProxy';

// Explicit Pages Function for the email/password session endpoint.
// This avoids relying on the optional catch-all route for the critical sign-in POST.
export async function onRequest({ request }: { request: Request }): Promise<Response> {
  return proxyAppwriteRequest(request);
}
