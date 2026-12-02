import { proxyAppwriteRequest } from '../_shared/appwriteProxy';

type PagesContext = { request: Request };

// Catch-all proxy for all other Appwrite API methods and paths.
export async function onRequest({ request }: PagesContext): Promise<Response> {
  return proxyAppwriteRequest(request);
}
