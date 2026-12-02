type CompanySettingsEnv = {
  APPWRITE_ENDPOINT: string;
  APPWRITE_PROJECT_ID: string;
  APPWRITE_DATABASE_ID: string;
  APPWRITE_API_KEY?: string;
  APPWRITE_ADMIN_USER_IDS?: string;
  APPWRITE_ADMIN_EMAILS?: string;
  COMPANY_SETTINGS_TABLE_ID?: string;
};

type Account = { $id: string; email: string; emailVerification: boolean; status: boolean };

const response = (body: unknown, status = 200, cors: HeadersInit = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...cors },
  });

async function currentAccount(request: Request, env: CompanySettingsEnv): Promise<Account | null> {
  const token = (request.headers.get("authorization") || "").match(/^Bearer\\s+(.+)$/i)?.[1];
  if (!token) return null;
  const result = await fetch(`${env.APPWRITE_ENDPOINT.replace(/\\/$/, "")}/account`, {
    headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-JWT": token },
  });
  if (!result.ok) return null;
  const account = await result.json() as Account;
  return account?.$id && account.emailVerification && account.status ? account : null;
}

function isCompanyAdmin(account: Account, env: CompanySettingsEnv): boolean {
  const ids = (env.APPWRITE_ADMIN_USER_IDS || "").split(",").map(value => value.trim()).filter(Boolean);
  const emails = (env.APPWRITE_ADMIN_EMAILS || "").split(",").map(value => value.trim().toLowerCase()).filter(Boolean);
  return ids.includes(account.$id) || emails.includes(account.email.toLowerCase());
}

function tableUrl(env: CompanySettingsEnv): string {
  if (!env.COMPANY_SETTINGS_TABLE_ID || !env.APPWRITE_API_KEY) throw new Error("company_settings_not_configured");
  return `${env.APPWRITE_ENDPOINT.replace(/\\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${env.COMPANY_SETTINGS_TABLE_ID}/rows`;
}

async function readSettings(env: CompanySettingsEnv): Promise<Record<string, unknown> | null> {
  const result = await fetch(`${tableUrl(env)}/company-payment-address`, {
    headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY! },
  });
  if (result.status === 404) return null;
  if (!result.ok) throw new Error("company_settings_read_failed");
  return await result.json() as Record<string, unknown>;
}

export async function handleCompanyPaymentAddress(request: Request, env: CompanySettingsEnv, cors: HeadersInit): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== "/api/company/payment-address") return null;
  if (request.method !== "GET" && request.method !== "PUT") return response({ error: "method_not_allowed" }, 405, cors);

  try {
    const account = await currentAccount(request, env);
    if (!account) return response({ error: "unauthorized" }, 401, cors);
    const existing = await readSettings(env);

    if (request.method === "GET") {
      return response({
        configured: typeof existing?.receiving_address === "string" && Boolean(existing.receiving_address),
        receivingAddress: typeof existing?.receiving_address === "string" ? existing.receiving_address : null,
        updatedAt: typeof existing?.updated_at === "string" ? existing.updated_at : null,
      }, 200, cors);
    }

    if (!isCompanyAdmin(account, env)) return response({ error: "company_admin_required" }, 403, cors);
    const body = await request.json().catch(() => null) as { receivingAddress?: unknown } | null;
    const receivingAddress = typeof body?.receivingAddress === "string" ? body.receivingAddress.trim() : "";
    // TRON mainnet account addresses are Base58Check strings beginning with T.
    if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(receivingAddress)) {
      return response({ error: "invalid_tron_address" }, 400, cors);
    }

    const now = new Date().toISOString();
    const data = {
      setting_key: "company_usdt_trc20_receiving_address",
      receiving_address: receivingAddress,
      updated_at: now,
      updated_by: account.$id,
    };
    const base = tableUrl(env);
    const headers = {
      "X-Appwrite-Project": env.APPWRITE_PROJECT_ID,
      "X-Appwrite-Key": env.APPWRITE_API_KEY!,
      "Content-Type": "application/json",
    };
    const saved = await fetch(existing
      ? `${base}/company-payment-address`
      : base, {
      method: existing ? "PATCH" : "POST",
      headers,
      body: JSON.stringify(existing
        ? { data, permissions: [] }
        : { rowId: "company-payment-address", data, permissions: [] }),
    });
    if (!saved.ok) return response({ error: "company_settings_save_failed" }, 503, cors);
    return response({ saved: true, configured: true, receivingAddress, updatedAt: now }, 200, cors);
  } catch (error) {
    const message = error instanceof Error ? error.message : "company_settings_unavailable";
    return response({ error: message === "company_settings_not_configured" ? message : "company_settings_unavailable" }, 503, cors);
  }
}
