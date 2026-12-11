// Lightweight route used by the deployment smoke test.
// Kept independent of any member session.
export async function onRequest(): Promise<Response> {
  return Response.json(
    { ok: true, runtime: "cloudflare-pages-functions" },
    { headers: { "Cache-Control": "no-store", "X-SuperTech-Worker-Runtime": "pages-functions" } },
  );
}
