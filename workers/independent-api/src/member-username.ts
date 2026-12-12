import type { Env } from "./index";

type UsernameRow = { $id: string; username?: string; user_id?: string };
const tableUrl = (env: Env) => `${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${encodeURIComponent(env.MEMBER_USERNAMES_TABLE_ID || "member_usernames")}/rows`;
const headers = (env: Env): HeadersInit => ({
  "X-Appwrite-Project": env.APPWRITE_PROJECT_ID,
  "X-Appwrite-Key": env.APPWRITE_API_KEY!,
  "Content-Type": "application/json",
});
const query = (method: string, attribute?: string, values?: unknown[]) => ({ method, ...(attribute ? { attribute } : {}), ...(values ? { values } : {}) });

export function normalizeUsername(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/^@+/, "").toLowerCase() : "";
}
export function validUsername(value: string): boolean {
  return /^[a-z0-9][a-z0-9_]{1,18}[a-z0-9]$/.test(value)
    && !new Set(["admin", "administrator", "support", "supertech", "supertechai", "system", "moderator", "root", "null", "undefined"]).has(value);
}
export async function getMemberUsername(env: Env, userId: string): Promise<string> {
  if (!env.APPWRITE_API_KEY || !env.MEMBER_USERNAMES_TABLE_ID) return "";
  const url = new URL(tableUrl(env));
  url.searchParams.append("queries[]", JSON.stringify(query("equal", "user_id", [userId])));
  url.searchParams.append("queries[]", JSON.stringify(query("limit", undefined, [1])));
  const response = await fetch(url, { headers: headers(env), cache: "no-store" });
  if (!response.ok) {
    if (response.status === 404) return "";
    throw new Error("member_username_lookup_failed");
  }
  const payload = await response.json() as { rows?: UsernameRow[] };
  return normalizeUsername(payload.rows?.[0]?.username || payload.rows?.[0]?.$id);
}
export async function setMemberUsername(env: Env, userId: string, input: unknown): Promise<{ username: string; changed: boolean }> {
  if (!env.APPWRITE_API_KEY || !env.MEMBER_USERNAMES_TABLE_ID) throw new Error("username_service_not_configured");
  const username = normalizeUsername(input);
  if (!validUsername(username)) throw new Error("username_invalid");
  const url = tableUrl(env);
  const listUrl = new URL(url);
  listUrl.searchParams.append("queries[]", JSON.stringify(query("equal", "user_id", [userId])));
  listUrl.searchParams.append("queries[]", JSON.stringify(query("limit", undefined, [10])));
  const currentResponse = await fetch(listUrl, { headers: headers(env), cache: "no-store" });
  if (!currentResponse.ok) throw new Error("username_lookup_failed");
  const currentPayload = await currentResponse.json() as { rows?: UsernameRow[] };
  const currentRows = currentPayload.rows || [];
  if (currentRows.some(row => row.$id === username)) {
    for (const previous of currentRows) if (previous.$id !== username) await fetch(url + "/" + encodeURIComponent(previous.$id), { method: "DELETE", headers: headers(env) });
    return { username, changed: false };
  }

  const reserve = await fetch(url, {
    method: "POST", headers: headers(env),
    body: JSON.stringify({ rowId: username, data: { username, user_id: userId, created_at: new Date().toISOString() }, permissions: [] }),
  });
  if (!reserve.ok && reserve.status !== 409) throw new Error("username_reservation_failed");
  if (reserve.status === 409) {
    const existingResponse = await fetch(url + "/" + encodeURIComponent(username), { headers: headers(env), cache: "no-store" });
    if (!existingResponse.ok) throw new Error("username_reservation_check_failed");
    const existing = await existingResponse.json() as UsernameRow;
    if (existing.user_id !== userId) throw new Error("username_taken");
  }
  for (const previous of currentRows) {
    if (previous.$id === username) continue;
    const release = await fetch(url + "/" + encodeURIComponent(previous.$id), { method: "DELETE", headers: headers(env) });
    if (!release.ok && release.status !== 404) throw new Error("username_update_cleanup_failed");
  }
  return { username, changed: true };
}
