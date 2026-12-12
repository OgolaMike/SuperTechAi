import type { Env } from "./index";

type Account = { $id: string; email: string; name?: string };
type Row = { $id: string; user_id?: string; email?: string; sponsor_user_id?: string; team_owner_id?: string; role?: string; status?: string; referral_code?: string; created_at?: string };
type CampaignRow = { $id: string; owner_user_id: string; title: string; campaign_type: string; headline: string; details: string; event_date?: string; event_time?: string; venue?: string; call_to_action: string; caption: string; creative_url: string; status: string; created_at: string; updated_at: string };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const root = (env: Env, table: string) => `${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${encodeURIComponent(table)}/rows`;
const headers = (env: Env) => ({ "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY!, "Content-Type": "application/json" });
async function readRow(env: Env, table: string, id: string): Promise<Row | null> {
  const response = await fetch(`${root(env, table)}/${encodeURIComponent(id)}`, { headers: headers(env) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("appwrite_row_read_failed");
  return await response.json() as Row;
}
async function listRows(env: Env, table: string, filters: Array<{ method: string; attribute?: string; values?: unknown[] }> = []): Promise<Row[]> {
  const url = new URL(root(env, table));
  for (const filter of filters) url.searchParams.append("queries[]", JSON.stringify(filter));
  url.searchParams.append("queries[]", JSON.stringify({ method: "limit", values: [5000] }));
  const response = await fetch(url, { headers: headers(env) });
  if (!response.ok) throw new Error("appwrite_rows_list_failed");
  const result = await response.json() as { rows?: Row[] };
  return result.rows || [];
}
async function saveRow(env: Env, table: string, id: string, data: Record<string, unknown>, create: boolean) {
  const response = await fetch(create ? root(env, table) : `${root(env, table)}/${encodeURIComponent(id)}`, {
    method: create ? "POST" : "PATCH", headers: headers(env),
    body: JSON.stringify(create ? { rowId: id, data, permissions: [] } : { data, permissions: [] }),
  });
  if (!response.ok) throw new Error("appwrite_row_write_failed");
  return await response.json();
}

export async function handleBusinessWorkspaceRequest(request: Request, env: Env, account: Account, isAdmin: boolean): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!path.startsWith("/api/marketing/") && !path.startsWith("/api/company/teams")) return null;
  if (!env.APPWRITE_API_KEY) return json({ error: "business_workspace_not_configured" }, 503);

  try {
    if (path === "/api/marketing/campaigns") {
      const table = env.MARKETING_CAMPAIGNS_TABLE_ID;
      if (!table) return json({ error: "marketing_storage_not_configured" }, 503);
      if (request.method === "GET") {
        const rows = await listRows(env, table, isAdmin ? [] : [{ method: "equal", attribute: "owner_user_id", values: [account.$id] }]) as unknown as CampaignRow[];
        return json({ campaigns: rows.filter(row => isAdmin || row.owner_user_id === account.$id).map(row => ({ id: row.$id, title: row.title, campaignType: row.campaign_type, headline: row.headline, details: row.details, eventDate: row.event_date || "", eventTime: row.event_time || "", venue: row.venue || "", callToAction: row.call_to_action, caption: row.caption, creativeUrl: row.creative_url || "", status: row.status, createdAt: row.created_at, updatedAt: row.updated_at })) });
      }
      if (request.method === "POST") {
        const body = await request.json().catch(() => null) as Record<string, unknown> | null;
        const title = typeof body?.title === "string" ? body.title.trim().slice(0, 120) : "";
        const headline = typeof body?.headline === "string" ? body.headline.trim().slice(0, 180) : "";
        const details = typeof body?.details === "string" ? body.details.trim().slice(0, 4000) : "";
        if (!title || !headline || !details) return json({ error: "campaign_title_headline_and_details_required" }, 400);
        const id = crypto.randomUUID(); const now = new Date().toISOString();
        const data = { owner_user_id: account.$id, title, campaign_type: String(body?.campaignType || "product").slice(0, 32), headline, details, event_date: String(body?.eventDate || "").slice(0, 16), event_time: String(body?.eventTime || "").slice(0, 16), venue: String(body?.venue || "").slice(0, 160), call_to_action: String(body?.callToAction || "").slice(0, 120), caption: String(body?.caption || "").slice(0, 5000), creative_url: String(body?.creativeUrl || "").slice(0, 2000), status: "draft", created_at: now, updated_at: now };
        await saveRow(env, table, id, data, true);
        return json({ saved: true, id, status: "draft" }, 201);
      }
      return json({ error: "method_not_allowed" }, 405);
    }

    if (path.startsWith("/api/marketing/campaigns/")) {
      const table = env.MARKETING_CAMPAIGNS_TABLE_ID;
      if (!table) return json({ error: "marketing_storage_not_configured" }, 503);
      const id = path.split("/").pop() || "";
      if (!/^[a-f0-9-]{36}$/i.test(id)) return json({ error: "invalid_campaign_id" }, 400);
      const existing = await readRow(env, table, id) as CampaignRow | null;
      if (!existing) return json({ error: "campaign_not_found" }, 404);
      if (!isAdmin && existing.owner_user_id !== account.$id) return json({ error: "campaign_access_denied" }, 403);
      if (request.method === "DELETE") {
        const response = await fetch(`${root(env, table)}/${encodeURIComponent(id)}`, { method: "DELETE", headers: headers(env) });
        if (!response.ok) return json({ error: "campaign_delete_failed" }, 503);
        return json({ deleted: true });
      }
      if (request.method === "PATCH") {
        const body = await request.json().catch(() => null) as Record<string, unknown> | null;
        const data: Record<string, unknown> = { updated_at: new Date().toISOString() };
        for (const [input, column, max] of [["title","title",120],["headline","headline",180],["details","details",4000],["callToAction","call_to_action",120],["eventDate","event_date",16],["eventTime","event_time",16],["venue","venue",160],["caption","caption",5000],["creativeUrl","creative_url",2000]] as const) {
          if (typeof body?.[input] === "string") data[column] = (body[input] as string).trim().slice(0, max);
        }
        if (isAdmin && ["draft","ready","published","archived"].includes(String(body?.status))) data.status = body?.status;
        await saveRow(env, table, id, data, false);
        return json({ updated: true });
      }
      return json({ error: "method_not_allowed" }, 405);
    }

    if (path === "/api/company/teams") {
      if (!isAdmin) return json({ error: "admin_required" }, 403);
      if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
      if (!env.MEMBER_NETWORK_TABLE_ID) return json({ error: "member_network_not_configured" }, 503);
      const rows = await listRows(env, env.MEMBER_NETWORK_TABLE_ID) as Row[];
      const owners = rows.filter(row => row.role === "owner" && row.user_id !== env.GENESIS_ACCOUNT_ID);
      const teams = owners.slice(0, 5).map(owner => ({
        ownerId: owner.user_id, referralCode: owner.referral_code || "", status: owner.status || "active",
        memberCount: rows.filter(row => row.team_owner_id === owner.user_id && row.role !== "owner").length,
        members: rows.filter(row => row.team_owner_id === owner.user_id && row.role !== "owner").map(row => ({ id: row.user_id, email: row.email || "", sponsorId: row.sponsor_user_id || "", status: row.status || "active", joinedAt: row.created_at || "" })),
      }));
      return json({ teams, ownerCount: owners.length, capacity: 5, remainingSlots: Math.max(0, 5 - owners.length) });
    }

    if (path === "/api/company/teams/assign" || path === "/api/company/teams/member-status") {
      if (!isAdmin) return json({ error: "admin_required" }, 403);
      if (request.method !== "POST" || !env.MEMBER_NETWORK_TABLE_ID) return json({ error: "method_not_allowed" }, 405);
      const body = await request.json().catch(() => null) as { userId?: string; teamOwnerId?: string; status?: string } | null;
      const userId = String(body?.userId || "");
      if (!/^[a-f0-9-]{36}$/i.test(userId)) return json({ error: "valid_member_required" }, 400);
      const member = await readRow(env, env.MEMBER_NETWORK_TABLE_ID, userId);
      if (!member || member.user_id !== userId || member.role === "owner") return json({ error: "member_not_found_or_not_assignable" }, 404);
      if (path.endsWith("/assign")) {
        const teamOwnerId = String(body?.teamOwnerId || "");
        const owner = await readRow(env, env.MEMBER_NETWORK_TABLE_ID, teamOwnerId);
        if (!owner || owner.role !== "owner" || owner.status !== "active") return json({ error: "active_team_owner_required" }, 400);
        await saveRow(env, env.MEMBER_NETWORK_TABLE_ID, userId, { team_owner_id: teamOwnerId, updated_at: new Date().toISOString() }, false);
        return json({ assigned: true, userId, teamOwnerId });
      }
      if (!["active","suspended"].includes(String(body?.status))) return json({ error: "invalid_member_status" }, 400);
      await saveRow(env, env.MEMBER_NETWORK_TABLE_ID, userId, { status: body?.status, updated_at: new Date().toISOString() }, false);
      return json({ updated: true, userId, status: body?.status });
    }
    return null;
  } catch {
    return json({ error: "business_workspace_request_failed" }, 503);
  }
}
