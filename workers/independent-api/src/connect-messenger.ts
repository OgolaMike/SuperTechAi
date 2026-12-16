import type { Env } from "./index";
import { getMemberUsername } from "./member-username";
import { handleMessengerPushRequest, sendMessengerPush } from "./messenger-push";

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
async function token(env: Env, room: string, account: Account, username: string): Promise<string> {
  if (!env.LIVEKIT_API_KEY || !env.LIVEKIT_API_SECRET) throw new Error("live_video_provider_not_configured");
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify({ iss: env.LIVEKIT_API_KEY, sub: account.$id, name: username, nbf: now - 5, iat: now, exp: now + 3600, video: { roomJoin: true, room, canPublish: true, canSubscribe: true, canPublishData: true } }));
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
    const pushResponse = await handleMessengerPushRequest(request, env, account, cors);
    if (pushResponse) return pushResponse;
    if (path === "/api/connect/messenger/members" && request.method === "GET") {
      const rows = await list(env, tables.profiles, [{ method: "equal", attribute: "onboarding_status", values: ["approved"] }, { method: "limit", values: [100] }]);
      const approved = rows.filter(row => row.user_id !== account.$id && typeof row.user_id === "string");
      const members = await Promise.all(approved.map(async row => ({ id: String(row.user_id), name: await getMemberUsername(env, String(row.user_id)) })));
      return json({ members: members.filter(member => member.name) }, 200, cors);
    }
    if (path === "/api/connect/messenger/conversations" && request.method === "GET") {
      const [one, two] = await Promise.all([
        list(env, tables.conversations, [{ method: "equal", attribute: "member_one_id", values: [account.$id] }, { method: "limit", values: [100] }]),
        list(env, tables.conversations, [{ method: "equal", attribute: "member_two_id", values: [account.$id] }, { method: "limit", values: [100] }]),
      ]);
      const rows = [...new Map([...one, ...two].map(row => [row.$id, row])).values()].sort((a,b) => String(b.updated_at).localeCompare(String(a.updated_at)));
      const conversations = await Promise.all(rows.map(async row => {
        const peerId = String(row.member_one_id === account.$id ? row.member_two_id : row.member_one_id);
        return { id: row.$id, peerId, peerName: await getMemberUsername(env, peerId), lastMessage: row.last_message || "", updatedAt: row.updated_at };
      }));
      return json({ conversations }, 200, cors);
    }
    if (path === "/api/connect/messenger/conversations" && request.method === "POST") {
      const body = await request.json().catch(() => null) as Record<string, unknown> | null;
      const peerId = text(body?.memberId, 36);
      if (!peerId || peerId === account.$id) return json({ error: "valid_member_required" }, 400, cors);
      const profile = await get(env, tables.profiles, peerId);
      if (!profile || profile.user_id !== peerId || profile.onboarding_status !== "approved") return json({ error: "approved_member_not_found" }, 404, cors);
      const peerUsername = await getMemberUsername(env, peerId);
      const ownUsername = await getMemberUsername(env, account.$id);
      if (!peerUsername || !ownUsername) return json({ error: "username_required" }, 409, cors);
      const [first, second] = [account.$id, peerId].sort();
      const id = await conversationId(first, second);
      let row = await get(env, tables.conversations, id);
      const isNewConversation = !row;
      if (!row) row = await create(env, tables.conversations, { member_one_id: first, member_two_id: second, member_one_name: first === account.$id ? ownUsername : peerUsername, member_two_name: second === account.$id ? ownUsername : peerUsername, last_message: "", created_at: new Date().toISOString(), updated_at: new Date().toISOString() }, id);
      if (isNewConversation) await sendMessengerPush(env, peerId, { title: "New SuperTech conversation", body: "@" + ownUsername + " started a private conversation with you.", tag: "conversation-" + row.$id, url: "/?connect=messenger" }).catch(() => undefined);
      return json({ conversation: { id: row.$id, peerId, peerName: peerUsername } }, 200, cors);
    }
    const attachmentMatch = path.match(/^\/api\/connect\/messenger\/conversations\/([A-Za-z0-9_-]{1,36})\/attachments\/([A-Za-z0-9_-]{1,36})$/);
    if (attachmentMatch && request.method === "GET") {
      const conversation = await get(env, tables.conversations, attachmentMatch[1]);
      if (!conversation || (conversation.member_one_id !== account.$id && conversation.member_two_id !== account.$id)) return json({ error: "conversation_not_found" }, 404, cors);
      if (!env.CONNECT_MEDIA_BUCKET_ID) return json({ error: "messenger_media_not_configured" }, 503, cors);
      const rows = await list(env, tables.messages, [
        { method: "equal", attribute: "conversation_id", values: [conversation.$id] },
        { method: "equal", attribute: "attachment_id", values: [attachmentMatch[2]] },
        { method: "limit", values: [1] },
      ]);
      const message = rows[0];
      if (!message) return json({ error: "attachment_not_found" }, 404, cors);
      const fileUrl = env.APPWRITE_ENDPOINT.replace(/\/$/, "") + "/storage/buckets/" + encodeURIComponent(env.CONNECT_MEDIA_BUCKET_ID) + "/files/" + encodeURIComponent(attachmentMatch[2]) + "/view";
      const range = request.headers.get("range");
      const upstream = await fetch(fileUrl, { headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY!, ...(range ? { Range: range } : {}) }, cache: "no-store" });
      if (!upstream.ok) return json({ error: "attachment_download_failed" }, upstream.status, cors);
      const responseHeaders = new Headers(cors);
      responseHeaders.set("Content-Type", String(message.attachment_mime || "application/octet-stream"));
      responseHeaders.set("Content-Disposition", "inline; filename*=UTF-8''" + encodeURIComponent(String(message.attachment_name || "attachment")));
      responseHeaders.set("Cache-Control", "private, no-store");
      responseHeaders.set("X-Content-Type-Options", "nosniff");
      const contentLength = upstream.headers.get("content-length");
      if (contentLength) responseHeaders.set("Content-Length", contentLength);
      const contentRange = upstream.headers.get("content-range");
      if (contentRange) responseHeaders.set("Content-Range", contentRange);
      responseHeaders.set("Accept-Ranges", upstream.headers.get("accept-ranges") || "bytes");
      return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
    }
    const messagesMatch = path.match(/^\/api\/connect\/messenger\/conversations\/([A-Za-z0-9_-]{1,36})\/messages$/);
    if (messagesMatch) {
      const conversation = await get(env, tables.conversations, messagesMatch[1]);
      if (!conversation || (conversation.member_one_id !== account.$id && conversation.member_two_id !== account.$id)) return json({ error: "conversation_not_found" }, 404, cors);
      if (request.method === "GET") {
        const rows = await list(env, tables.messages, [{ method: "equal", attribute: "conversation_id", values: [conversation.$id] }, { method: "orderAsc", attribute: "created_at" }, { method: "limit", values: [100] }]);
        const now = new Date().toISOString();
        await Promise.allSettled(rows.filter(row => row.sender_id !== account.$id && !row.read_at).map(row => patch(env, tables.messages, row.$id, { read_at: now })));
        return json({ messages: rows.map(row => ({
          id: row.$id, senderId: row.sender_id, body: row.body, createdAt: row.created_at,
          readAt: row.sender_id !== account.$id ? (row.read_at || now) : (row.read_at || ""),
          messageType: row.message_type || "text", attachmentId: row.attachment_id || "",
          attachmentName: row.attachment_name || "", attachmentMime: row.attachment_mime || "",
          attachmentSize: Number(row.attachment_size) || 0,
        })) }, 200, cors);
      }
      if (request.method === "POST") {
        const body = await request.json().catch(() => null) as Record<string, unknown> | null;
        const message = text(body?.body, 4000);
        if (!message) return json({ error: "message_required" }, 400, cors);
        const now = new Date().toISOString();
        const row = await create(env, tables.messages, { conversation_id: conversation.$id, sender_id: account.$id, body: message, created_at: now, read_at: "", message_type: "text", attachment_id: "", attachment_name: "", attachment_mime: "", attachment_size: 0 });
        await patch(env, tables.conversations, conversation.$id, { last_message: message.slice(0, 180), updated_at: now });
        const peerId = conversation.member_one_id === account.$id ? String(conversation.member_two_id) : String(conversation.member_one_id);
        await sendMessengerPush(env, peerId, { title: "New SuperTech message", body: "@" + (await getMemberUsername(env, account.$id) || "member") + " sent you a message.", tag: "message-" + conversation.$id, url: "/?connect=messenger" }).catch(() => undefined);
        return json({ message: { id: row.$id, senderId: account.$id, body: message, createdAt: now, readAt: "", messageType: "text" } }, 201, cors);
      }
    }
    const uploadMatch = path.match(/^\/api\/connect\/messenger\/conversations\/([A-Za-z0-9_-]{1,36})\/attachments$/);
    if (uploadMatch && request.method === "POST") {
      const conversation = await get(env, tables.conversations, uploadMatch[1]);
      if (!conversation || (conversation.member_one_id !== account.$id && conversation.member_two_id !== account.$id)) return json({ error: "conversation_not_found" }, 404, cors);
      if (!env.CONNECT_MEDIA_BUCKET_ID) return json({ error: "messenger_media_not_configured" }, 503, cors);
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File) || !file.size) return json({ error: "attachment_file_required" }, 400, cors);
      if (file.size > 20 * 1024 * 1024) return json({ error: "attachment_too_large" }, 413, cors);
      const allowed = new Set(["image/jpeg","image/png","image/webp","image/gif","image/avif","image/heic","image/heif","image/bmp","image/tiff","video/mp4","video/webm","video/quicktime","audio/mpeg","audio/mp4","audio/wav","audio/ogg","audio/webm","application/pdf","text/plain","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/vnd.ms-excel","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","application/vnd.ms-powerpoint","application/vnd.openxmlformats-officedocument.presentationml.presentation","application/zip"]);
      const mime = (file.type || "application/octet-stream").split(";")[0].trim().toLowerCase();
      if (!allowed.has(mime)) return json({ error: "attachment_type_not_allowed" }, 415, cors);
      const suppliedName = text(file.name, 180).replace(/[\\\\/\\\\r\\\\n\\\\0]/g, "_") || "shared-file";
      const extensionByMime: Record<string, string> = {
        "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
        "image/avif": "avif", "image/heic": "heic", "image/heif": "heif", "image/bmp": "bmp", "image/tiff": "tif",
        "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
        "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/wav": "wav", "audio/ogg": "ogg", "audio/webm": "webm",
        "application/pdf": "pdf", "text/plain": "txt", "application/msword": "doc",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
        "application/vnd.ms-excel": "xls", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
        "application/vnd.ms-powerpoint": "ppt", "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
        "application/zip": "zip",
      };
      const canonicalExtension = extensionByMime[mime];
      if (!canonicalExtension) return json({ error: "attachment_type_not_allowed" }, 415, cors);
      const suppliedExtension = suppliedName.match(/\\.([a-z0-9]{1,10})$/i)?.[1]?.toLowerCase() || "";
      const compatibleExtensions: Record<string, string[]> = {
        "image/jpeg": ["jpg", "jpeg", "jfif", "pjpeg", "pjp"], "image/tiff": ["tif", "tiff"],
        "audio/mp4": ["m4a", "mp4"],
      };
      const compatible = compatibleExtensions[mime] || [canonicalExtension];
      const extension = compatible.includes(suppliedExtension) ? suppliedExtension : canonicalExtension;
      const stem = suppliedName.replace(/\\.[^.]*$/, "").replace(/\\s+/g, " ").trim() || "shared-file";
      const originalName = (stem + "." + extension).slice(0, 180);
      const bucket = env.APPWRITE_ENDPOINT.replace(/\/$/, "") + "/storage/buckets/" + encodeURIComponent(env.CONNECT_MEDIA_BUCKET_ID) + "/files";
      const fileId = crypto.randomUUID().replace(/-/g, "");
      const chunkSize = 5 * 1024 * 1024;
      const useChunking = file.size > chunkSize;
      let uploadFailed = false;
      for (let start = 0; start < file.size; start += chunkSize) {
        const end = Math.min(start + chunkSize, file.size);
        const chunk = file.slice(start, end, mime);
        const uploadForm = new FormData();
        if (start === 0) uploadForm.append("fileId", fileId);
        uploadForm.append("file", chunk, originalName);
        const uploadHeaders: Record<string, string> = {
          "X-Appwrite-Project": env.APPWRITE_PROJECT_ID,
          "X-Appwrite-Key": env.APPWRITE_API_KEY!,
        };
        if (useChunking) uploadHeaders["Content-Range"] = `bytes ${start}-${end - 1}/${file.size}`;
        if (useChunking && start > 0) uploadHeaders["X-Appwrite-ID"] = fileId;
        const uploaded = await fetch(bucket, { method: "POST", headers: uploadHeaders, body: uploadForm });
        if (!uploaded.ok) { uploadFailed = true; break; }
      }
      if (uploadFailed) {
        await fetch(bucket + "/" + encodeURIComponent(fileId), { method: "DELETE", headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY! } }).catch(() => undefined);
        return json({ error: "attachment_upload_failed", detail: "Appwrite Storage could not accept this file. Please retry with a smaller file." }, 502, cors);
      }
      const now = new Date().toISOString();
      const caption = text(form.get("caption"), 1000);
      const messageType = mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : mime.startsWith("audio/") ? "audio" : "file";
      try {
        const row = await create(env, tables.messages, { conversation_id: conversation.$id, sender_id: account.$id, body: caption, created_at: now, read_at: "", message_type: messageType, attachment_id: fileId, attachment_name: originalName, attachment_mime: mime, attachment_size: file.size });
        const summary = caption || (messageType === "image" ? "📷 Photo" : messageType === "video" ? "🎬 Video" : messageType === "audio" ? "🎤 Voice message" : "📎 " + originalName);
        await patch(env, tables.conversations, conversation.$id, { last_message: summary.slice(0, 180), updated_at: now });
        const peerId = conversation.member_one_id === account.$id ? String(conversation.member_two_id) : String(conversation.member_one_id);
        await sendMessengerPush(env, peerId, { title: "New SuperTech media", body: "@" + (await getMemberUsername(env, account.$id) || "member") + " shared " + summary + ".", tag: "message-" + conversation.$id, url: "/?connect=messenger" }).catch(() => undefined);
        return json({ message: { id: row.$id, senderId: account.$id, body: caption, createdAt: now, readAt: "", messageType, attachmentId: fileId, attachmentName: originalName, attachmentMime: mime, attachmentSize: file.size } }, 201, cors);
      } catch (error) {
        await fetch(bucket + "/" + encodeURIComponent(fileId), { method: "DELETE", headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY! } }).catch(() => undefined);
        throw error;
      }
    }
    if (path === "/api/connect/messenger/calls" && request.method === "POST") {
      const body = await request.json().catch(() => null) as Record<string, unknown> | null;
      const conversationIdValue = text(body?.conversationId, 36);
      const kind = body?.kind === "audio" ? "audio" : "video";
      const conversation = await get(env, tables.conversations, conversationIdValue);
      if (!conversation || (conversation.member_one_id !== account.$id && conversation.member_two_id !== account.$id)) return json({ error: "conversation_not_found" }, 404, cors);
      const peerId = conversation.member_one_id === account.$id ? String(conversation.member_two_id) : String(conversation.member_one_id);
      const username = await getMemberUsername(env, account.$id);
      if (!username) return json({ error: "username_required" }, 409, cors);
      if (!env.LIVEKIT_URL || !env.LIVEKIT_API_KEY || !env.LIVEKIT_API_SECRET) return json({ error: "live_video_provider_not_configured" }, 503, cors);
      const callId = crypto.randomUUID().replace(/-/g, "");
      const room = "stc-call-" + callId.slice(0, 20);
      const now = new Date().toISOString();
      const call = await create(env, tables.calls, { conversation_id: conversation.$id, caller_id: account.$id, callee_id: peerId, caller_name: username, call_type: kind, room_name: room, status: "ringing", created_at: now, expires_at: new Date(Date.now()+90_000).toISOString(), accepted_at: "", ended_at: "" }, callId);
      await sendMessengerPush(env, peerId, { title: "Incoming " + (kind === "audio" ? "audio" : "video") + " call", body: "@" + username + " is calling you.", tag: "call-" + call.$id, url: "/?connect=messenger" }).catch(() => undefined);
      return json({ callId: call.$id, token: await token(env, room, account, username), serverUrl: env.LIVEKIT_URL || "", roomName: room, kind, status: call.status }, 201, cors);
    }
    if (path === "/api/connect/messenger/calls/incoming" && request.method === "GET") {
      const rows = await list(env, tables.calls, [{ method: "equal", attribute: "callee_id", values: [account.$id] }, { method: "equal", attribute: "status", values: ["ringing"] }, { method: "limit", values: [20] }]);
      const calls = await Promise.all(rows.filter(row => Date.parse(String(row.expires_at)) > Date.now()).map(async row => ({ id: row.$id, conversationId: row.conversation_id, callerId: row.caller_id, callerName: await getMemberUsername(env, String(row.caller_id || "")), kind: row.call_type, roomName: row.room_name })));
      return json({ calls }, 200, cors);
    }
    const callMatch = path.match(/^\/api\/connect\/messenger\/calls\/([A-Za-z0-9_-]{1,36})\/(accept|decline|end)$/);
    if (callMatch && request.method === "POST") {
      const call = await get(env, tables.calls, callMatch[1]);
      if (!call || !participant(call, account.$id)) return json({ error: "call_not_found" }, 404, cors);
      const action = callMatch[2];
      if (action === "accept") {
        if (call.callee_id !== account.$id || call.status !== "ringing" || Date.parse(String(call.expires_at)) <= Date.now()) return json({ error: "call_no_longer_available" }, 409, cors);
        await patch(env, tables.calls, call.$id, { status: "accepted", accepted_at: new Date().toISOString() });
        const username = await getMemberUsername(env, account.$id);
        if (!username) return json({ error: "username_required" }, 409, cors);
        return json({ token: await token(env, String(call.room_name), account, username), serverUrl: env.LIVEKIT_URL || "", roomName: call.room_name, kind: call.call_type }, 200, cors);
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
