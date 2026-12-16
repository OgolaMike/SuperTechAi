import type { Env } from "./index";
import { handleConnectMessengerRequest } from "./connect-messenger";
import { getMemberUsername } from "./member-username";
import { sendMessengerPushToMembers } from "./messenger-push";

type Account = { $id: string; name?: string; email: string };
type Row = Record<string, unknown> & { $id: string };

const endpoint = (env: Env, table: string) =>
  `${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${encodeURIComponent(table)}/rows`;

async function listRows(env: Env, table: string, queries: Array<Record<string, unknown>> = []): Promise<Row[]> {
  const url = new URL(endpoint(env, table));
  queries.forEach((query) => url.searchParams.append("queries[]", JSON.stringify(query)));
  const response = await fetch(url, { headers: headers(env), cache: "no-store" });
  if (!response.ok) throw new Error("connect_storage_read_failed");
  const payload = await response.json() as { rows?: Row[] };
  return payload.rows || [];
}
async function getRow(env: Env, table: string, id: string): Promise<Row | null> {
  const response = await fetch(endpoint(env, table) + "/" + encodeURIComponent(id), { headers: headers(env), cache: "no-store" });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("connect_storage_read_failed");
  return await response.json() as Row;
}
async function createRow(env: Env, table: string, data: Record<string, unknown>): Promise<Row> {
  const response = await fetch(endpoint(env, table), {
    method: "POST", headers: headers(env),
    body: JSON.stringify({ rowId: crypto.randomUUID(), data, permissions: [] }),
  });
  if (!response.ok) throw new Error("connect_storage_write_failed");
  return await response.json() as Row;
}
async function updateRow(env: Env, table: string, id: string, data: Record<string, unknown>): Promise<Row> {
  const response = await fetch(endpoint(env, table) + "/" + encodeURIComponent(id), {
    method: "PATCH", headers: headers(env), body: JSON.stringify({ data, permissions: [] }),
  });
  if (!response.ok) throw new Error("connect_storage_update_failed");
  return await response.json() as Row;
}
function headers(env: Env): HeadersInit {
  return { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY!, "Content-Type": "application/json" };
}
const json = (data: unknown, status = 200, cors: HeadersInit = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...cors } });
const safeText = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";

function b64url(value: Uint8Array | string): string {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function liveKitToken(env: Env, room: string, identity: string, name: string, isHost: boolean): Promise<string> {
  if (!env.LIVEKIT_API_KEY || !env.LIVEKIT_API_SECRET) throw new Error("live_video_provider_not_configured");
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(JSON.stringify({
    iss: env.LIVEKIT_API_KEY, sub: identity, name, nbf: now - 5, iat: now, exp: now + 60 * 60,
    video: { roomJoin: true, room, roomAdmin: isHost, canPublish: true, canSubscribe: true, canPublishData: true },
  }));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.LIVEKIT_API_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(header + "." + payload)));
  return header + "." + payload + "." + b64url(signature);
}

export async function handleConnectRequest(
  request: Request, env: Env, account: Account, admin: boolean, cors: HeadersInit,
): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  if (path.startsWith("/api/connect/messenger/")) return handleConnectMessengerRequest(request, env, account, cors);
  const tables = {
    posts: env.CONNECT_POSTS_TABLE_ID, comments: env.CONNECT_COMMENTS_TABLE_ID,
    events: env.CONNECT_EVENTS_TABLE_ID, attendance: env.CONNECT_ATTENDANCE_TABLE_ID,
  };
  if (!path.startsWith("/api/connect/")) return null;
  const memberUsername = await getMemberUsername(env, account.$id);
  if (!memberUsername) return json({ error: "username_required" }, 409, cors);
  if (!env.APPWRITE_API_KEY || Object.values(tables).some((value) => !value)) {
    return json({ error: "connect_backend_not_configured", detail: "SuperTech Connect storage is not provisioned yet." }, 503, cors);
  }
  const now = new Date().toISOString();
  try {
    if (path === "/api/connect/posts" && request.method === "GET") {
      const rows = await listRows(env, tables.posts!, [{ method: "orderDesc", attribute: "created_at" }, { method: "limit", values: [50] }]);
      const posts = await Promise.all(rows.map(async (row) => ({
        id: row.$id, authorId: row.author_id, authorName: await getMemberUsername(env, String(row.author_id || "")) || "Member", body: row.body,
        category: row.category, createdAt: row.created_at, commentsCount: Number(row.comments_count) || 0,
        attachmentId: row.attachment_id || "", attachmentName: row.attachment_name || "", attachmentMime: row.attachment_mime || "", attachmentSize: Number(row.attachment_size) || 0,
      })));
      return json({ posts }, 200, cors);
    }
    if (path === "/api/connect/posts" && request.method === "POST") {
      const isMultipart = (request.headers.get("content-type") || "").toLowerCase().includes("multipart/form-data");
      let message = "";
      let category = "Experience";
      let file: File | null = null;
      if (isMultipart) {
        const form = await request.formData();
        message = safeText(form.get("body"), 2400);
        category = safeText(form.get("category"), 32) || "Experience";
        const candidate = form.get("file");
        if (candidate instanceof File && candidate.size) file = candidate;
      } else {
        const body = await request.json().catch(() => null) as Record<string, unknown> | null;
        message = safeText(body?.body, 2400);
        category = safeText(body?.category, 32) || "Experience";
      }
      if ((!message || message.length < 3) && !file) return json({ error: "valid_post_required" }, 400, cors);
      if (!["Experience", "Question", "Lesson", "Milestone"].includes(category)) return json({ error: "valid_post_required" }, 400, cors);
      let attachmentId = "", attachmentName = "", attachmentMime = "", attachmentSize = 0;
      if (file) {
        if (!env.CONNECT_MEDIA_BUCKET_ID) return json({ error: "community_media_not_configured" }, 503, cors);
        if (file.size > 10 * 1024 * 1024) return json({ error: "community_image_too_large" }, 413, cors);
        const mime = (file.type || "").split(";")[0].trim().toLowerCase();
        if (!["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"].includes(mime)) return json({ error: "community_image_type_not_allowed" }, 415, cors);
        const originalName = safeText(file.name, 180).replace(/[\\/\\r\\n\\0]/g, "_") || "community-image";
        const extension = originalName.includes(".") ? originalName.split(".").pop()!.toLowerCase() : "";
        if (!["jpg", "jpeg", "png", "webp", "gif", "avif"].includes(extension)) return json({ error: "community_image_extension_not_allowed" }, 415, cors);
        attachmentId = crypto.randomUUID().replace(/-/g, "");
        const uploadForm = new FormData();
        uploadForm.append("fileId", attachmentId);
        uploadForm.append("file", file, originalName);
        const bucketUrl = env.APPWRITE_ENDPOINT.replace(/\/$/, "") + "/storage/buckets/" + encodeURIComponent(env.CONNECT_MEDIA_BUCKET_ID) + "/files";
        const uploaded = await fetch(bucketUrl, { method: "POST", headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY! }, body: uploadForm });
        if (!uploaded.ok) return json({ error: "community_image_upload_failed", detail: "Appwrite Storage could not accept this image." }, 502, cors);
        attachmentName = originalName; attachmentMime = mime; attachmentSize = file.size;
      }
      try {
        const row = await createRow(env, tables.posts!, {
          author_id: account.$id, author_name: memberUsername,
          body: message, category, created_at: now, comments_count: 0, status: "published",
          attachment_id: attachmentId, attachment_name: attachmentName, attachment_mime: attachmentMime, attachment_size: attachmentSize,
        });
        return json({ post: { id: row.$id, authorId: account.$id, authorName: row.author_name, body: message, category, createdAt: now, commentsCount: 0, attachmentId, attachmentName, attachmentMime, attachmentSize } }, 201, cors);
      } catch (error) {
        if (attachmentId && env.CONNECT_MEDIA_BUCKET_ID) {
          const fileUrl = env.APPWRITE_ENDPOINT.replace(/\/$/, "") + "/storage/buckets/" + encodeURIComponent(env.CONNECT_MEDIA_BUCKET_ID) + "/files/" + encodeURIComponent(attachmentId);
          await fetch(fileUrl, { method: "DELETE", headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY! } }).catch(() => undefined);
        }
        throw error;
      }
    }
    const postAttachmentMatch = path.match(/^\/api\/connect\/posts\/([A-Za-z0-9_-]{1,36})\/attachments\/([A-Za-z0-9_-]{1,36})$/);
    if (postAttachmentMatch && request.method === "GET") {
      const post = await getRow(env, tables.posts!, postAttachmentMatch[1]);
      if (!post || post.status !== "published" || post.attachment_id !== postAttachmentMatch[2]) return json({ error: "attachment_not_found" }, 404, cors);
      if (!env.CONNECT_MEDIA_BUCKET_ID) return json({ error: "community_media_not_configured" }, 503, cors);
      const fileUrl = env.APPWRITE_ENDPOINT.replace(/\/$/, "") + "/storage/buckets/" + encodeURIComponent(env.CONNECT_MEDIA_BUCKET_ID) + "/files/" + encodeURIComponent(postAttachmentMatch[2]) + "/view";
      const upstream = await fetch(fileUrl, { headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY! }, cache: "no-store" });
      if (!upstream.ok) return json({ error: "community_image_download_failed" }, upstream.status, cors);
      const responseHeaders = new Headers(cors);
      responseHeaders.set("Content-Type", String(post.attachment_mime || "application/octet-stream"));
      responseHeaders.set("Content-Disposition", "inline; filename*=UTF-8''" + encodeURIComponent(String(post.attachment_name || "community-image")));
      responseHeaders.set("Cache-Control", "private, no-store");
      responseHeaders.set("X-Content-Type-Options", "nosniff");
      return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
    }
    const commentsMatch = path.match(/^\/api\/connect\/posts\/([A-Za-z0-9_-]{1,36})\/comments$/);
    if (commentsMatch && request.method === "GET") {
      const rows = await listRows(env, tables.comments!, [
        { method: "equal", attribute: "post_id", values: [commentsMatch[1]] },
        { method: "orderAsc", attribute: "created_at" }, { method: "limit", values: [100] },
      ]);
      const comments = await Promise.all(rows.map(async (row) => ({ id: row.$id, authorName: await getMemberUsername(env, String(row.author_id || "")) || "Member", body: row.body, createdAt: row.created_at })));
      return json({ comments }, 200, cors);
    }
    if (commentsMatch && request.method === "POST") {
      const post = await getRow(env, tables.posts!, commentsMatch[1]);
      if (!post) return json({ error: "post_not_found" }, 404, cors);
      const body = await request.json().catch(() => null) as Record<string, unknown> | null;
      const message = safeText(body?.body, 900);
      if (message.length < 2) return json({ error: "comment_required" }, 400, cors);
      const row = await createRow(env, tables.comments!, { post_id: commentsMatch[1], author_id: account.$id, author_name: memberUsername, body: message, created_at: now });
      await updateRow(env, tables.posts!, commentsMatch[1], { comments_count: (Number(post.comments_count) || 0) + 1 });
      return json({ comment: { id: row.$id, authorName: row.author_name, body: message, createdAt: now } }, 201, cors);
    }
    if ((path === "/api/connect/classes" || path === "/api/connect/meetings") && request.method === "GET") {
      const selectedType = path.endsWith("/meetings") ? "meeting" : "class";
      const rows = await listRows(env, tables.events!, [{ method: "equal", attribute: "event_type", values: [selectedType] }, { method: "orderAsc", attribute: "starts_at" }, { method: "limit", values: [100] }]);
      const events = await Promise.all(rows.filter((row) => row.status !== "cancelled" && row.status !== "ended" && row.event_type === selectedType).map(async (row) => ({
        id: row.$id, title: row.title, description: row.description, startsAt: row.starts_at,
        durationMinutes: Number(row.duration_minutes) || 60, hostName: await getMemberUsername(env, String(row.host_id || "")) || "Member", status: row.status,
        roomName: row.room_name, type: row.event_type,
      })));
      return json({ [selectedType === "meeting" ? "meetings" : "classes"]: events }, 200, cors);
    }
    if (path === "/api/connect/classes" && request.method === "POST") {
      if (!admin) return json({ error: "admin_required" }, 403, cors);
      const body = await request.json().catch(() => null) as Record<string, unknown> | null;
      const title = safeText(body?.title, 120);
      const description = safeText(body?.description, 700);
      const startsAt = safeText(body?.startsAt, 40);
      const duration = Math.min(240, Math.max(15, Number(body?.durationMinutes) || 60));
      if (title.length < 3 || !Number.isFinite(Date.parse(startsAt)) || Date.parse(startsAt) < Date.now() - 60_000) return json({ error: "valid_future_class_required" }, 400, cors);
      const roomName = "stc-" + crypto.randomUUID().replace(/-/g, "").slice(0, 20);
      const row = await createRow(env, tables.events!, {
        title, description, starts_at: new Date(startsAt).toISOString(), duration_minutes: duration,
        host_id: account.$id, host_name: memberUsername, event_type: "class",
        room_name: roomName, status: "scheduled", created_at: now,
      });
      return json({ class: { id: row.$id, title, description, startsAt: row.starts_at, durationMinutes: duration, hostName: memberUsername, status: row.status, roomName, isClass: true } }, 201, cors);
    }
    const joinMatch = path.match(/^\/api\/connect\/classes\/([A-Za-z0-9_-]{1,36})\/join$/);
    if (joinMatch && request.method === "POST") {
      const event = await getRow(env, tables.events!, joinMatch[1]);
      if (!event || event.status === "cancelled") return json({ error: "class_not_available" }, 404, cors);
      const starts = Date.parse(String(event.starts_at));
      const ends = starts + Math.max(15, Number(event.duration_minutes) || 60) * 60_000;
      if (Date.now() < starts - 30 * 60_000 || Date.now() > ends + 30 * 60_000) return json({ error: "class_room_not_open", detail: "The classroom opens 30 minutes before the scheduled start." }, 409, cors);
      const host = event.host_id === account.$id || admin;
      const room = String(event.room_name || "");
      const token = await liveKitToken(env, room, account.$id, memberUsername, host);
      await createRow(env, tables.attendance!, { event_id: joinMatch[1], user_id: account.$id, joined_at: now });
      return json({ token, serverUrl: env.LIVEKIT_URL || "", roomName: room, role: host ? "host" : "participant" }, 200, cors);
    }
    const meetingAction = path.match(/^\/api\/connect\/meetings\/([A-Za-z0-9_-]{1,36})\/(start|join|end)$/);
    if (meetingAction && request.method === "POST") {
      const event = await getRow(env, tables.events!, meetingAction[1]);
      if (!event || event.event_type !== "meeting" || event.status === "cancelled" || event.status === "ended") return json({ error: "meeting_not_available" }, 404, cors);
      const action = meetingAction[2];
      if (action === "start") {
        if (!admin) return json({ error: "admin_required" }, 403, cors);
        if (event.status === "live") return json({ error: "meeting_already_live" }, 409, cors);
        const startedAt = new Date().toISOString();
        const updated = await updateRow(env, tables.events!, event.$id, { status: "live", starts_at: startedAt });
        await sendMessengerPushToMembers(env, account.$id, { title: "SuperTech live meeting", body: memberUsername + " has started: " + String(updated.title || "Community meeting") + ". Tap to join.", tag: "meeting-" + updated.$id, url: "/?connect=meetings" }).catch(() => undefined);
        return json({ meeting: { id: updated.$id, title: updated.title, description: updated.description, startsAt: updated.starts_at, durationMinutes: Number(updated.duration_minutes) || 60, hostName: memberUsername, status: updated.status, roomName: updated.room_name } }, 200, cors);
      }
      if (action === "join") {
        if (event.status !== "live") return json({ error: "meeting_not_live", detail: "This meeting has not started yet." }, 409, cors);
        if (!env.LIVEKIT_URL) return json({ error: "live_video_provider_not_configured" }, 503, cors);
        const host = event.host_id === account.$id || admin;
        const screenShare = new URL(request.url).searchParams.get("screen") === "1";
        // Android publishes the captured display as a companion participant, using
        // the same authenticated member session but a distinct LiveKit identity.
        const identity = screenShare ? account.$id + "-screen" : account.$id;
        const displayName = screenShare ? memberUsername + " (screen)" : memberUsername;
        const token = await liveKitToken(env, String(event.room_name || ""), identity, displayName, host);
        if (!screenShare) await createRow(env, tables.attendance!, { event_id: event.$id, user_id: account.$id, joined_at: new Date().toISOString() });
        return json({ token, serverUrl: env.LIVEKIT_URL, roomName: event.room_name, role: host ? "host" : "participant", screenShare }, 200, cors);
      }
      if (action === "end") {
        if (!admin && event.host_id !== account.$id) return json({ error: "admin_required" }, 403, cors);
        await updateRow(env, tables.events!, event.$id, { status: "ended" });
        return json({ ok: true }, 200, cors);
      }
    }
    if (path === "/api/connect/meetings" && request.method === "POST") {
      if (!admin) return json({ error: "admin_required", detail: "Only administrators can schedule official meetings in this release." }, 403, cors);
      const body = await request.json().catch(() => null) as Record<string, unknown> | null;
      const title = safeText(body?.title, 120);
      const instant = body?.instant === true;
      const startsAt = instant ? now : safeText(body?.startsAt, 40);
      if (title.length < 3 || (!instant && (!Number.isFinite(Date.parse(startsAt)) || Date.parse(startsAt) < Date.now() - 60_000))) return json({ error: instant ? "valid_meeting_title_required" : "valid_future_meeting_required" }, 400, cors);
      const roomName = "stm-" + crypto.randomUUID().replace(/-/g, "").slice(0, 20);
      const status = instant ? "live" : "scheduled";
      const row = await createRow(env, tables.events!, { title, description: safeText(body?.description, 700), starts_at: instant ? now : new Date(startsAt).toISOString(), duration_minutes: 60, host_id: account.$id, host_name: memberUsername, event_type: "meeting", room_name: roomName, status, created_at: now });
      if (instant) await sendMessengerPushToMembers(env, account.$id, { title: "SuperTech live meeting", body: memberUsername + " has started: " + title + ". Tap to join.", tag: "meeting-" + row.$id, url: "/?connect=meetings" }).catch(() => undefined);
      return json({ meeting: { id: row.$id, title, description: row.description, startsAt: row.starts_at, durationMinutes: 60, hostName: memberUsername, status: row.status, roomName } }, 201, cors);
    }
    if (path === "/api/connect/classes" || path === "/api/connect/posts" || path === "/api/connect/meetings") return json({ error: "method_not_allowed" }, 405, cors);
    return json({ error: "connect_route_not_found" }, 404, cors);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "connect_service_unavailable";
    return json({ error: "connect_service_unavailable", detail }, 503, cors);
  }
}
