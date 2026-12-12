export async function connectRequest<T = Record<string, unknown>>(path: string, init: RequestInit = {}): Promise<T> {
  const { appwriteRequest } = await import("@/lib/appwrite");
  const apiBase = (import.meta.env.VITE_INDEPENDENT_API_URL || "https://supertechai-independent-api.mikedavid45.workers.dev").replace(/\/$/, "");
  const jwt = await appwriteRequest<{ jwt: string }>("/account/jwts", { method: "POST", body: {} });
  const response = await fetch(apiBase + path, {
    ...init,
    headers: { Authorization: "Bearer " + jwt.jwt, ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
    cache: "no-store",
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = [payload.detail, payload.error].find((value): value is string => typeof value === "string" && value.length > 0);
    const friendly = message === "username_required" ? "Set your unique username in My Account before using SuperTech Connect." : message;
    throw new Error(friendly || "SuperTech Connect could not complete that request.");
  }
  return payload as T;
}
