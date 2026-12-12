import type { Env } from "./index";

type Account = { $id: string; name?: string; email: string };
type Row = Record<string, unknown> & { $id: string };
const json = (data: unknown, status = 200, cors: HeadersInit = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...cors } });
const text = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";
const base = (env: Env, table: string) => `${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${encodeURIComponent(table)}/rows`;
const headers = (env: Env): HeadersInit => ({ "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY!, "Content-Type": "application/json" });

async function list(env: Env, table: string, queries: Array<Record<string, unknown>>): Promise<Row[]> {
  const url = new URL(base(env, table));
  for (const query of queries) url.searchParams.append("queries[]", JSON.stringify(query));
  const response = await fetch(url, { headers: headers(env), cache: "no-store" });
  if (!response.ok) throw new Error("messenger_storage_read_failed");
  const payload = await response.json() as { rows?: Row[] };
  return payload.rows || [];
}
async function get(env: Env, table: string, id: string): Promise<Row | null> {
  const response = await fetch(base(env, table) + "/" + encodeURIComponent(id), { headers: headers(env), cache: "no-store" });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("messenger_storage_read_failed");
  return await response.json() as Row;
}
async function create(env: Env, table: string, data: Record<string, unknown>, rowId = crypto.randomUUID().replace(/-/g, "")): Promise<Row> {
  const response = await fetch(base(env, table), { method: "POST", headers: headers(env), body: JSON.stringify({ rowId, data, permissions: [] }) });
  if (response.status === 409) {
    const existing = await get(env, table, rowId);
    if (existing) return existing;
  }
  if (!response.ok) throw new Error("messenger_storage_write_failed");
  return await response.json() as Row;
}
async function patch(env: Env, table: string, id: string, data: Record<string, unknown>): Promise<Row> {
  const response = await fetch(base(env, table) + "/" + encodeURIComponent(id), { method: "PATCH", headers: headers(env), body: JSON.stringify({ data, permissions: [] }) });
  if (!response.ok) throw new Error("messenger_storage_update_failed");
  return await response.json() as Row;
}
async function conversationId(a: string, b: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode([a, b].sort().join(":")));
  return [...new Uint8Array(digest)].slice(0, 16).map(value => value.toString(16).padStart(2, "0")).join("");
}
function b64url(value: Uint8Array | string): string {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function token(env: Env, room: string, account: Account): Promise<string> {
  if (!env.LIVEKIT_API_KEY || !env.LIVEKIT_API_SECRET) throw new Error("live_video_provider_not_configured");
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify({ iss: env.LIVEKIT_API_KEY, sub: account.$id, name: text(account.name, 80) || "Member", nbf: now - 5, iat: now, exp: now + 3600, video: { roomJoin: true, room, canPublish: true, canSubscribe: true, canPublishData: true } }));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.LIVEKIT_API_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(head + "." + body)));
  return head + "." + body + "." + b64url(sig);
}
function participant(call: Row, id: string) { return call.caller_id === id || call.callee_id === id; }

export async function handleConnectMessengerRequest(request: Request, env: Env, account: Account, cors: HeadersInit): Promise<Response> {
  const path = new URL(request.url).pathname;
  const tables = { profiles: env.MEMBER_PROFILES_TABLE_ID, conversations: env.CONNECT_CONVERSATIONS_TABLE_ID, messages: env.CONNECT_MESSAGES_TABLE_ID, calls: env.CONNECT_CALLS_TABLE_ID };
  if (!env.APPWRITE_API_KEY || !tables.profiles || !tables.conversations || !tables.messages || !tables.calls) return json({ error: "messenger_not_provisioned" }, 503, cors);
  try {
    if (path === "/api/connect/messenger/members" && request.method === "GET") {
      const rows = await list(env, tables.profiles, [{ method: "equal", attribute: "onboarding_status", values: ["approved"] }, { method: "limit", values: [100] }]);
      return json({ members: rows.filter(row => row.user_id !== account.$id && typeof row.user_id === "string").map(row => ({ id: String(row.user_id), name: text(row.display_name, 80) || "SuperTech member" })) }, 200, cors);
    }
    if (path === "/api/connect/messenger/conversations" && request.method === "GET") {
      const [one, two] = await Promise.all([
        list(env, tables.conversations, [{ method: "equal", attribute: "member_one_id", values: [account.$id] }, { method: "limit", values: [100] }]),
        list(env, tables.conversations, [{ method: "equal", attribute: "member_two_id", values: [account.$id] }, { method: "limit", values: [100] }]),
      ]);
      const rows = [...new Map([...one, ...two].map(row => [row.$id, row])).values()].sort((a,b) => String(b.updated_at).localeCompare(String(a.updated_at)));
      return json({ conversations: rows.map(row => ({ id: row.$id, peerId: row.member_one_id === account.$id ? row.member_two_id : row.member_one_id, peerName: row.member_one_id === account.$id ? row.member_two_name : row.member_one_name, lastMessage: row.last_message || "", updatedAt: row.updated_at })) }, 200, cors);
    }
    if (path === "/api/connect/messenger/conversations" && request.method === "POST") {
      const body = await request.json().catch(() => null) as Record<string, unknown> | null;
      const peerId = text(body?.memberId, 36);
      if (!peerId || peerId === account.$id) return json({ error: "valid_member_required" }, 400, cors);
      const profile = await get(env, tables.profiles, peerId);
      if (!profile || profile.user_id !== peerId || profile.onboarding_status !== "approved") return json({ error: "approved_member_not_found" }, 404, cors);
      const [first, second] = [account.$id, peerId].sort();
      const id = await conversationId(first, second);
      let row = await get(env, tables.conversations, id);
      if (!row) row = await create(env, tables.conversations, { member_one_id: first, member_two_id: second, member_one_name: first === account.$id ? (text(account.name,80)||"Member") : (text(profile.display_name,80)||"Member"), member_two_name: second === account.$id ? (text(account.name,80)||"Member") : (text(profile.display_name,80)||"Member"), last_message: "", created_at: new Date().toISOString(), updated_at: new Date().toISOString() }, id);
      return json({ conversation: { id: row.$id, peerId, peerName: text(profile.display_name,80)||"SuperTech member" } }, 200, cors);
    }
    const messagesMatch = path.match(/^\/api\/connect\/messenger\/conversations\/([A-Za-z0-9_-]{1,36})\/messages$/);
    if (messagesMatch) {
      const conversation = await get(env, tables.conversations, messagesMatch[1]);
      if (!conversation || (conversation.member_one_id !== account.$id && conversation.member_two_id !== account.$id)) return json({ error: "conversation_not_found" }, 404, cors);
      if (request.method === "GET") {
        const rows = await list(env, tables.messages, [{ method: "equal", attribute: "conversation_id", values: [conversation.$id] }, { method: "orderAsc", attribute: "created_at" }, { method: "limit", values: [100] }]);
        return json({ messages: rows.map(row => ({ id: row.$id, senderId: row.sender_id, body: row.body, createdAt: row.created_at })) }, 200, cors);
      }
      if (request.method === "POST") {
        const body = await request.json().catch(() => null) as Record<string, unknown> | null;
        const message = text(body?.body, 4000);
        if (!message) return json({ error: "message_required" }, 400, cors);
        const now = new Date().toISOString();
        const row = await create(env, tables.messages, { conversation_id: conversation.$id, sender_id: account.$id, body: message, created_at: now, read_at: "" });
        await patch(env, tables.conversations, conversation.$id, { last_message: message.slice(0, 180), updated_at: now });
        return json({ message: { id: row.$id, senderId: account.$id, body: message, createdAt: now } }, 201, cors);
      }
    }
    if (path === "/api/connect/messenger/calls" && request.method === "POST") {
      const body = await request.json().catch(() => null) as Record<string, unknown> | null;
      const conversationIdValue = text(body?.conversationId, 36);
      const kind = body?.kind === "audio" ? "audio" : "video";
      const conversation = await get(env, tables.conversations, conversationIdValue);
      if (!conversation || (conversation.member_one_id !== account.$id && conversation.member_two_id !== account.$id)) return json({ error: "conversation_not_found" }, 404, cors);
      const peerId = conversation.member_one_id === account.$id ? String(conversation.member_two_id) : String(conversation.member_one_id);
      if (!env.LIVEKIT_URL) return json({ error: "live_video_provider_not_configured" }, 503, cors);
      const callToken = await token(env, "stc-call-preflight", account);
      const callId = crypto.randomUUID().replace(/-/g, "");
      const room = "stc-call-" + callId.slice(0, 20);
      const now = new Date().toISOString();
      const call = await create(env, tables.calls, { conversation_id: conversation.$id, caller_id: account.$id, callee_id: peerId, caller_name: text(account.name,80)||"SuperTech member", call_type: kind, room_name: room, status: "ringing", created_at: now, expires_at: new Date(Date.now()+45_000).toISOString(), accepted_at: "", ended_at: "" }, callId);
      return json({ callId: call.$id, token: await token(env, room, account), serverUrl: env.LIVEKIT_URL || "", roomName: room, kind, status: call.status }, 201, cors);
    }
    if (path === "/api/connect/messenger/calls/incoming" && request.method === "GET") {
      const rows = await list(env, tables.calls, [{ method: "equal", attribute: "callee_id", values: [account.$id] }, { method: "equal", attribute: "status", values: ["ringing"] }, { method: "limit", values: [20] }]);
      return json({ calls: rows.filter(row => Date.parse(String(row.expires_at)) > Date.now()).map(row => ({ id: row.$id, conversationId: row.conversation_id, callerId: row.caller_id, callerName: row.caller_name || "SuperTech member", kind: row.call_type, roomName: row.room_name })) }, 200, cors);
    }
    const callMatch = path.match(/^\/api\/connect\/messenger\/calls\/([A-Za-z0-9_-]{1,36})\/(accept|decline|end)$/);
    if (callMatch && request.method === "POST") {
      const call = await get(env, tables.calls, callMatch[1]);
      if (!call || !participant(call, account.$id)) return json({ error: "call_not_found" }, 404, cors);
      const action = callMatch[2];
      if (action === "accept") {
        if (call.callee_id !== account.$id || call.status !== "ringing" || Date.parse(String(call.expires_at)) <= Date.now()) return json({ error: "call_no_longer_available" }, 409, cors);
        await patch(env, tables.calls, call.$id, { status: "accepted", accepted_at: new Date().toISOString() });
        return json({ token: await token(env, String(call.room_name), account), serverUrl: env.LIVEKIT_URL || "", roomName: call.room_name, kind: call.call_type }, 200, cors);
      }
      if (action === "decline" && call.callee_id === account.$id && call.status === "ringing") await patch(env, tables.calls, call.$id, { status: "declined", ended_at: new Date().toISOString() });
      else if (action === "end") await patch(env, tables.calls, call.$id, { status: "ended", ended_at: new Date().toISOString() });
      else return json({ error: "call_action_not_allowed" }, 403, cors);
      return json({ ok: true }, 200, cors);
    }
    return json({ error: "messenger_route_not_found" }, 404, cors);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "messenger_unavailable";
    return json({ error: "messenger_unavailable", detail }, 503, cors);
  }
}
