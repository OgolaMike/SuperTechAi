import { proxyAppwriteRequest } from '../../../_shared/appwriteProxy';

// Explicit route for GET /appwrite/account.
// This endpoint is used immediately after email/password session creation.
// Keeping it explicit prevents the Pages router from falling through to a
// static asset response (405) on the authentication check.
export async function onRequest({ request }: { request: Request }): Promise<Response> {
  return proxyAppwriteRequest(request);
}
