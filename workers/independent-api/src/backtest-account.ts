export type BacktestAccountEnv = {
  APPWRITE_ENDPOINT: string;
  APPWRITE_PROJECT_ID: string;
  APPWRITE_DATABASE_ID: string;
  APPWRITE_API_KEY?: string;
  BACKTEST_ACCOUNTS_TABLE_ID?: string;
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

async function rowId(userId: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("backtest-account|" + userId));
  return [...new Uint8Array(digest)].map((part) => part.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

function rowsUrl(env: BacktestAccountEnv): string {
  return env.APPWRITE_ENDPOINT.replace(/\/$/, "") + "/tablesdb/" + env.APPWRITE_DATABASE_ID
    + "/tables/" + encodeURIComponent(env.BACKTEST_ACCOUNTS_TABLE_ID || "") + "/rows";
}

async function appwrite(env: BacktestAccountEnv, url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, {
    ...init,
    headers: {
      "X-Appwrite-Project": env.APPWRITE_PROJECT_ID,
      "X-Appwrite-Key": env.APPWRITE_API_KEY!,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers || {}),
    },
    cache: "no-store",
  });
}

export async function handleBacktestAccountRequest(
  request: Request,
  env: BacktestAccountEnv,
  userId: string,
): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== "/api/backtest/account") return null;
  if (!env.APPWRITE_API_KEY || !env.BACKTEST_ACCOUNTS_TABLE_ID) return json({ error: "backtest_account_storage_not_configured" }, 503);
  if (request.method !== "GET" && request.method !== "PUT") return json({ error: "method_not_allowed" }, 405);

  const base = rowsUrl(env);
  const id = await rowId(userId);
  const itemUrl = base + "/" + encodeURIComponent(id);
  if (request.method === "GET") {
    try {
      const response = await appwrite(env, itemUrl);
      if (response.status === 404) return json({ account: null, replayKey: null });
      if (!response.ok) return json({ error: "backtest_account_read_failed" }, 503);
      const row = await response.json() as { user_id?: string; account_json?: string; replay_key?: string };
      if (row.user_id !== userId) return json({ error: "backtest_account_ownership_mismatch" }, 403);
      let account: unknown;
      try { account = JSON.parse(row.account_json || "null"); } catch { return json({ error: "backtest_account_data_corrupt" }, 503); }
      return json({ account, replayKey: row.replay_key || null });
    } catch {
      return json({ error: "backtest_account_read_failed" }, 503);
    }
  }

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).length > 1_500_000) return json({ error: "backtest_account_payload_too_large" }, 413);
  type BacktestAccountPayload = { account?: Record<string, unknown>; replayKey?: string };
  let body: BacktestAccountPayload | null;
  try { body = JSON.parse(rawBody) as BacktestAccountPayload; } catch { return json({ error: "invalid_backtest_account_payload" }, 400); }
  const account = body?.account;
  const replayKey = typeof body?.replayKey === "string" ? body.replayKey : "";
  if (!account || typeof account !== "object" || !replayKey || replayKey.length > 240
    || typeof account.balance !== "number" || !Number.isFinite(account.balance) || account.balance < 0
    || !Array.isArray(account.positions) || account.positions.length > 5000
    || !Array.isArray(account.transactions) || account.transactions.length > 5000) {
    return json({ error: "invalid_backtest_account_payload" }, 400);
  }
  const accountJson = JSON.stringify(account);
  if (new TextEncoder().encode(accountJson).length > 1_000_000) return json({ error: "backtest_account_payload_too_large" }, 413);
  const data = { user_id: userId, replay_key: replayKey, account_json: accountJson, updated_at: new Date().toISOString() };
  try {
    const existing = await appwrite(env, itemUrl);
    if (existing.ok) {
      const row = await existing.json() as { user_id?: string };
      if (row.user_id !== userId) return json({ error: "backtest_account_ownership_mismatch" }, 403);
      const saved = await appwrite(env, itemUrl, { method: "PATCH", body: JSON.stringify({ data, permissions: [] }) });
      if (!saved.ok) return json({ error: "backtest_account_write_failed" }, 503);
      return json({ saved: true });
    }
    if (existing.status !== 404) return json({ error: "backtest_account_write_failed" }, 503);
    const created = await appwrite(env, base, {
      method: "POST",
      body: JSON.stringify({ rowId: id, data, permissions: [] }),
    });
    if (created.ok || created.status === 409) {
      if (created.status === 409) {
        const retry = await appwrite(env, itemUrl, { method: "PATCH", body: JSON.stringify({ data, permissions: [] }) });
        if (!retry.ok) return json({ error: "backtest_account_write_failed" }, 503);
      }
      return json({ saved: true });
    }
    return json({ error: "backtest_account_write_failed" }, 503);
  } catch {
    return json({ error: "backtest_account_write_failed" }, 503);
  }
}
