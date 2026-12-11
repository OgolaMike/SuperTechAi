// Lightweight route used by the deployment smoke test.
export async function onRequest(): Promise<Response> {
  return Response.json(
    { ok: true, runtime: "cloudflare-pages-functions" },
    { headers: { "Cache-Control": "no-store", "X-SuperTech-Worker-Runtime": "pages-functions" } },
  );
}
