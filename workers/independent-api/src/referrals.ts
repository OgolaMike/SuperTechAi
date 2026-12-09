import type { Env } from "./index";

type Account = { $id: string; email: string; name?: string };
type NetworkRow = {
  $id: string;
  row_type: "member";
  user_id: string;
  email: string;
  referral_code: string;
  sponsor_user_id: string;
  team_owner_id: string;
  role: "member" | "owner";
  status: "active";
  created_at: string;
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});
const code = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return [...bytes].map((value) => value.toString(16).padStart(2, "0")).join("");
};
const endpoint = (env: Env) => `${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${env.MEMBER_NETWORK_TABLE_ID}/rows`;
const headers = (env: Env) => ({
  "X-Appwrite-Project": env.APPWRITE_PROJECT_ID,
  "X-Appwrite-Key": env.APPWRITE_API_KEY!,
  "Content-Type": "application/json",
});
async function getRow(env: Env, id: string): Promise<NetworkRow | null> {
  const response = await fetch(`${endpoint(env)}/${encodeURIComponent(id)}`, { headers: headers(env) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("network_storage_read_failed");
  return await response.json() as NetworkRow;
}
async function findByCode(env: Env, referralCode: string): Promise<NetworkRow | null> {
  const url = new URL(endpoint(env));
  url.searchParams.append("queries[]", JSON.stringify({ method: "equal", attribute: "referral_code", values: [referralCode] }));
  url.searchParams.append("queries[]", JSON.stringify({ method: "equal", attribute: "status", values: ["active"] }));
  const response = await fetch(url, { headers: headers(env) });
  if (!response.ok) throw new Error("network_code_lookup_failed");
  const result = await response.json() as { rows?: NetworkRow[] };
  return result.rows?.[0] ?? null;
}
async function createRow(env: Env, rowId: string, data: Omit<NetworkRow, "$id">): Promise<NetworkRow> {
  const response = await fetch(endpoint(env), {
    method: "POST", headers: headers(env),
    body: JSON.stringify({ rowId, data, permissions: [] }),
  });
  if (response.status === 409) {
    const existing = await getRow(env, rowId);
    if (existing) return existing;
  }
  if (!response.ok) throw new Error("network_member_create_failed");
  return await response.json() as NetworkRow;
}
async function ensureGenesisRootRow(env: Env): Promise<NetworkRow> {
  const genesisId = (env.GENESIS_ACCOUNT_ID || "").trim();
  if (!genesisId) throw new Error("company_genesis_not_configured");

  const existing = await getRow(env, genesisId);
  if (existing) {
    if (existing.user_id !== genesisId || existing.team_owner_id !== genesisId || existing.role !== "owner") {
      throw new Error("company_genesis_profile_invalid");
    }
    return existing;
  }

  const userResponse = await fetch(
    env.APPWRITE_ENDPOINT.replace(/\/$/, "") + "/users/" + encodeURIComponent(genesisId),
    { headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY! } },
  );
  if (!userResponse.ok) throw new Error("company_genesis_account_not_found");
  const user = await userResponse.json() as { $id: string; email: string; emailVerification?: boolean; status?: boolean };
  if (user.$id !== genesisId || user.emailVerification !== true || user.status !== true || !user.email) {
    throw new Error("company_genesis_account_not_ready");
  }

  const root = await createRow(env, genesisId, {
    row_type: "member",
    user_id: genesisId,
    email: user.email.toLowerCase(),
    referral_code: code(),
    sponsor_user_id: "COMPANY_ROOT",
    team_owner_id: genesisId,
    role: "owner",
    status: "active",
    created_at: new Date().toISOString(),
  });
  if (root.team_owner_id !== genesisId || root.role !== "owner") {
    throw new Error("company_genesis_profile_invalid");
  }
  return root;
}

function publicAppOrigin(request: Request, env: Env): string | null {
  const allowed = (env.ALLOWED_ORIGIN || "").split(",").map(value => value.trim()).filter(Boolean);
  const requestOrigin = request.headers.get("origin") || "";
  if (requestOrigin && allowed.includes(requestOrigin)) return requestOrigin;
  return allowed[0] || null;
}

function safeMember(row: NetworkRow, appOrigin: string | null) {
  const base = appOrigin?.replace(/\/$/, "");
  return {
    referralLink: base ? `${base}/?ref=${encodeURIComponent(row.referral_code)}` : null,
    referralCode: row.referral_code,
    sponsorUserId: row.sponsor_user_id === "COMPANY_ROOT" ? "" : row.sponsor_user_id,
    teamOwnerId: row.team_owner_id,
    role: row.role,
    status: row.status,
  };
}


export async function handleCompanyOwnerRequest(request: Request, env: Env, account?: Account | null): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== "/api/company/owners" || request.method !== "POST") return null;
  if (!env.APPWRITE_API_KEY || !env.MEMBER_NETWORK_TABLE_ID || !env.GENESIS_ACCOUNT_ID) {
    return json({ error: "company_owner_onboarding_not_configured" }, 503);
  }
  const supplied = request.headers.get("x-genesis-token") || "";
  const tokenAuthorized = Boolean(env.GENESIS_ADMIN_TOKEN && supplied.length === env.GENESIS_ADMIN_TOKEN.length && supplied === env.GENESIS_ADMIN_TOKEN);
  const accountAuthorized = account?.$id === env.GENESIS_ACCOUNT_ID;
  if (!tokenAuthorized && !accountAuthorized) {
    return json({ error: "company_authorization_required" }, 403);
  }
  try {
    const body = await request.json().catch(() => null) as { userId?: string } | null;
    const userId = typeof body?.userId === "string" ? body.userId.trim() : "";
    if (!/^[a-f0-9-]{36}$/i.test(userId) || userId === env.GENESIS_ACCOUNT_ID) {
      return json({ error: "valid_owner_user_id_required" }, 400);
    }
    if (await getRow(env, userId)) return json({ error: "account_already_in_network" }, 409);
    const userResponse = await fetch(env.APPWRITE_ENDPOINT.replace(/\/$/, "") + "/users/" + encodeURIComponent(userId), {
      headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY },
    });
    if (!userResponse.ok) return json({ error: "owner_account_not_found" }, 404);
    const user = await userResponse.json() as { $id: string; email: string; emailVerification?: boolean; status?: boolean };
    if (user.$id !== userId || user.emailVerification !== true || user.status !== true) {
      return json({ error: "owner_account_must_be_verified_and_active" }, 400);
    }
    await ensureGenesisRootRow(env);
    const row = await createRow(env, userId, {
      row_type: "member", user_id: userId, email: user.email.toLowerCase(),
      referral_code: code(), sponsor_user_id: env.GENESIS_ACCOUNT_ID,
      team_owner_id: userId, role: "owner", status: "active",
      created_at: new Date().toISOString(),
    });
    return json({ ownerCreated: true, teamOwnerId: row.team_owner_id, referralCode: row.referral_code }, 201);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "company_owner_creation_failed" }, 503);
  }
}

export async function handleReferralRequest(request: Request, env: Env, account: Account): Promise<Response | null> {
  if (!request.url.includes("/api/referrals/")) return null;
  if (!env.APPWRITE_API_KEY || !env.MEMBER_NETWORK_TABLE_ID) return json({ error: "member_network_not_configured" }, 503);
  const url = new URL(request.url);
  try {
    if (url.pathname === "/api/referrals/assign-genesis" && request.method === "POST") {
      const existing = await getRow(env, account.$id);
      if (existing) return json({ assigned: true, ...safeMember(existing, publicAppOrigin(request, env)) });
      const genesis = await ensureGenesisRootRow(env);
      if (account.$id === genesis.user_id) {
        return json({ assigned: true, ...safeMember(genesis, publicAppOrigin(request, env)) });
      }
      const row = await createRow(env, account.$id, {
        row_type: "member",
        user_id: account.$id,
        email: account.email.toLowerCase(),
        referral_code: code(),
        sponsor_user_id: genesis.user_id,
        team_owner_id: genesis.team_owner_id,
        role: "member",
        status: "active",
        created_at: new Date().toISOString(),
      });
      return json({ assigned: true, autoAssigned: true, sponsorType: "company_genesis", ...safeMember(row, publicAppOrigin(request, env)) }, 201);
    }
    if (url.pathname === "/api/referrals/me" && request.method === "GET") {
      const row = await getRow(env, account.$id);
      if (!row) return json({ assigned: false, reason: "upline_required" }, 200);
      return json({ assigned: true, ...safeMember(row, publicAppOrigin(request, env)) });
    }
    if (url.pathname === "/api/referrals/activate" && request.method === "POST") {
      const existing = await getRow(env, account.$id);
      if (existing) return json({ assigned: true, ...safeMember(existing, publicAppOrigin(request, env)) });
      const body = await request.json().catch(() => null) as { referralCode?: string } | null;
      const referralCode = typeof body?.referralCode === "string" ? body.referralCode.trim().toLowerCase() : "";
      if (!/^[a-f0-9]{36}$/.test(referralCode)) return json({ error: "valid_upline_required" }, 400);
      const sponsor = await findByCode(env, referralCode);
      if (!sponsor || sponsor.user_id === account.$id) return json({ error: "invalid_upline" }, 400);
      const row = await createRow(env, account.$id, {
        row_type: "member",
        user_id: account.$id,
        email: account.email.toLowerCase(),
        referral_code: code(),
        sponsor_user_id: sponsor.user_id,
        team_owner_id: sponsor.team_owner_id,
        role: "member",
        status: "active",
        created_at: new Date().toISOString(),
      });
      return json({ assigned: true, ...safeMember(row, publicAppOrigin(request, env)) }, 201);
    }
    if (url.pathname === "/api/referrals/network" && request.method === "GET") {
      let current = await getRow(env, account.$id);
      if (!current && account.$id === env.GENESIS_ACCOUNT_ID) current = await ensureGenesisRootRow(env);
      if (!current) return json({ error: "upline_required" }, 403);
      const queryUrl = new URL(endpoint(env));
      queryUrl.searchParams.append("queries[]", JSON.stringify({ method: "equal", attribute: "team_owner_id", values: [current.team_owner_id] }));
      const directUrl = new URL(endpoint(env));
      directUrl.searchParams.append("queries[]", JSON.stringify({ method: "equal", attribute: "sponsor_user_id", values: [account.$id] }));
      directUrl.searchParams.append("queries[]", JSON.stringify({ method: "limit", values: [1] }));
      const [directResponse, allMembers] = await Promise.all([
        fetch(directUrl, { headers: headers(env) }),
        (async () => {
          const collected: NetworkRow[] = [];
          let total = 0;
          for (let offset = 0; offset < 5000; offset += 100) {
            const page = new URL(queryUrl);
            page.searchParams.append("queries[]", JSON.stringify({ method: "limit", values: [100] }));
            page.searchParams.append("queries[]", JSON.stringify({ method: "offset", values: [offset] }));
            const response = await fetch(page, { headers: headers(env) });
            if (!response.ok) throw new Error("network_read_failed");
            const result = await response.json() as { rows?: NetworkRow[]; total?: number };
            const rows = (result.rows || []).filter(row => row.team_owner_id === current.team_owner_id);
            collected.push(...rows);
            total = result.total ?? collected.length;
            if (!rows.length || collected.length >= total) break;
          }
          return { rows: collected, total };
        })(),
      ]);
      if (!directResponse.ok) return json({ error: "network_read_failed" }, 503);
      const directResult = await directResponse.json() as { total?: number };
      const members = allMembers.rows;
      const namedMembers = await Promise.all(members.map(async (row) => {
        let displayName = "";
        if (env.MEMBER_PROFILES_TABLE_ID) {
          try {
            const profileUrl = `${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${env.MEMBER_PROFILES_TABLE_ID}/rows/${encodeURIComponent(row.user_id)}`;
            const profileResponse = await fetch(profileUrl, { headers: headers(env) });
            if (profileResponse.ok) {
              const profile = await profileResponse.json() as { display_name?: string };
              displayName = typeof profile.display_name === "string" ? profile.display_name.trim() : "";
            }
          } catch { /* account name fallback below */ }
        }
        if (!displayName) {
          try {
            const userResponse = await fetch(`${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/users/${encodeURIComponent(row.user_id)}`, {
              headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY! },
            });
            if (userResponse.ok) {
              const user = await userResponse.json() as { name?: string };
              displayName = typeof user.name === "string" ? user.name.trim() : "";
            }
          } catch { /* keep a friendly fallback */ }
        }
        return {
          memberId: row.user_id,
          name: displayName.slice(0, 80) || (row.user_id === env.GENESIS_ACCOUNT_ID ? "SuperTech AI Company" : row.email || row.user_id),
          email: row.email,
          sponsorId: row.sponsor_user_id,
          role: row.role,
          joinedAt: row.created_at,
        };
      }));
      return json({
        teamOwnerId: current.team_owner_id,
        directCount: directResult.total ?? 0,
        teamCount: Math.max(0, allMembers.total - (members.some(row => row.role === "owner") ? 1 : 0)),
        members: namedMembers,
      });
    }
    return json({ error: "method_not_allowed" }, 405);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "member_network_failed" }, 503);
  }
}
