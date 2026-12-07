import { timingSafeEqual, randomUUID } from "node:crypto";

const json = (res, body, status = 200) => res.json(body, status);

function constantTimeEqual(left, right) {
  const a = Buffer.from(left || "", "utf8");
  const b = Buffer.from(right || "", "utf8");
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

function validId(value) {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/.test(value);
}

async function approvedMember(userId, env) {
  const endpoint = env.APPWRITE_ENDPOINT.replace(/\/$/, "");
  const url = `${endpoint}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${env.MEMBER_PROFILES_TABLE_ID}/rows/${encodeURIComponent(userId)}`;
  const response = await fetch(url, {
    headers: {
      "X-Appwrite-Project": env.APPWRITE_PROJECT_ID,
      "X-Appwrite-Key": env.APPWRITE_API_KEY,
    },
  });
  if (response.status === 404) return false;
  if (!response.ok) throw new Error(`membership_lookup_http_${response.status}`);
  const row = await response.json();
  return row.user_id === userId && row.onboarding_status === "approved";
}

export default async ({ req, res, log, error }) => {
  if (req.method !== "POST") return json(res, { error: "method_not_allowed" }, 405);

  const env = process.env;
  const supplied = req.headers["x-supertech-notification-token"] || "";
  if (!constantTimeEqual(supplied, env.SUPERTECH_NOTIFICATION_TOKEN || "")) {
    return json(res, { error: "unauthorized" }, 401);
  }

  const required = [
    "APPWRITE_ENDPOINT",
    "APPWRITE_PROJECT_ID",
    "APPWRITE_DATABASE_ID",
    "MEMBER_PROFILES_TABLE_ID",
    "APPWRITE_API_KEY",
  ];
  const missing = required.filter((key) => !env[key]);
  if (missing.length) {
    error("Appwrite Push configuration is incomplete: " + missing.join(", "));
    return json(res, { error: "push_service_not_configured" }, 503);
  }

  let payload;
  try {
    payload = req.bodyJson || JSON.parse(req.body || "{}");
  } catch {
    return json(res, { error: "invalid_json" }, 400);
  }

  const title = typeof payload.title === "string" ? payload.title.trim() : "";
  const body = typeof payload.body === "string" ? payload.body.trim() : "";
  const users = Array.isArray(payload.users) ? [...new Set(payload.users)] : [];
  if (!title || title.length > 256 || !body || body.length > 4000) {
    return json(res, { error: "invalid_notification_content" }, 400);
  }
  if (!users.length || users.length > 100 || users.some((id) => !validId(id))) {
    return json(res, { error: "invalid_recipients" }, 400);
  }

  const data = payload.data && typeof payload.data === "object" && !Array.isArray(payload.data)
    ? payload.data
    : {};
  if (Buffer.byteLength(JSON.stringify(data), "utf8") > 8000) {
    return json(res, { error: "notification_data_too_large" }, 400);
  }

  try {
    const eligibility = await Promise.all(users.map(async (userId) => ({
      userId,
      approved: await approvedMember(userId, env),
    })));
    const recipients = eligibility.filter((item) => item.approved).map((item) => item.userId);
    if (!recipients.length) return json(res, { sent: false, recipients: 0, reason: "no_approved_recipients" }, 403);

    const endpoint = env.APPWRITE_ENDPOINT.replace(/\/$/, "");
    const response = await fetch(`${endpoint}/messaging/messages/push`, {
      method: "POST",
      headers: {
        "X-Appwrite-Project": env.APPWRITE_PROJECT_ID,
        "X-Appwrite-Key": env.APPWRITE_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messageId: randomUUID(),
        title,
        body,
        users: recipients,
        data,
        draft: false,
      }),
    });

    if (!response.ok) {
      error(`Appwrite Messaging rejected push request (HTTP ${response.status}).`);
      return json(res, { error: "push_delivery_failed", status: response.status }, 502);
    }

    const result = await response.json();
    log(`Push message accepted for ${recipients.length} approved member(s).`);
    return json(res, {
      sent: true,
      recipients: recipients.length,
      messageId: result.$id || result.messageId || null,
    }, 202);
  } catch (cause) {
    error(cause instanceof Error ? cause.message : "push_request_failed");
    return json(res, { error: "push_service_unavailable" }, 503);
  }
};
