import { handleBacktestAccountRequest, type BacktestAccountEnv } from "./backtest-account.ts";

const env: BacktestAccountEnv = {
  APPWRITE_ENDPOINT: "https://cloud.example/v1",
  APPWRITE_PROJECT_ID: "project",
  APPWRITE_DATABASE_ID: "database",
  APPWRITE_API_KEY: "server-only",
  BACKTEST_ACCOUNTS_TABLE_ID: "backtest_accounts",
};
const request = (method: "GET" | "PUT", body?: unknown) => new Request("https://worker.example/api/backtest/account", {
  method,
  headers: { "content-type": "application/json" },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
const sample = { balance: 10000, positions: [], transactions: [], settings: { currency: "USD" } };

Deno.test("returns an empty account for a member with no saved practice account", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response("{}", { status: 404 })) as typeof fetch;
  try {
    const response = await handleBacktestAccountRequest(request("GET"), env, "member-1");
    const body = await response!.json() as { account: unknown; replayKey: unknown };
    if (response?.status !== 200 || body.account !== null || body.replayKey !== null) throw new Error("Missing account was not handled as an empty account");
  } finally { globalThis.fetch = originalFetch; }
});

Deno.test("creates a server-owned row and never accepts a client user ID", async () => {
  const originalFetch = globalThis.fetch;
  const createdRows: Record<string, unknown>[] = [];
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === "POST") {
      createdRows.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return new Response("{}", { status: 201 });
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  try {
    const response = await handleBacktestAccountRequest(request("PUT", { userId: "attacker", replayKey: "R_25:M15", account: sample }), env, "member-1");
    const body = await response!.json() as { saved: boolean };
    const created = createdRows[0];
    const data = created?.data as Record<string, unknown>;
    if (response?.status !== 200 || body.saved !== true) throw new Error("Account was not saved");
    if (data?.user_id !== "member-1") throw new Error("Stored owner was not derived from authenticated identity");
    if ((created?.permissions as unknown[]).length !== 0) throw new Error("Server-only row permissions were not enforced");
  } finally { globalThis.fetch = originalFetch; }
});

Deno.test("rejects malformed and oversized account data before writing", async () => {
  const originalFetch = globalThis.fetch;
  let writes = 0;
  globalThis.fetch = (async () => { writes++; return new Response("{}", { status: 200 }); }) as typeof fetch;
  try {
    const malformed = await handleBacktestAccountRequest(request("PUT", { replayKey: "x", account: { balance: -1, positions: [], transactions: [] } }), env, "member-1");
    const oversized = await handleBacktestAccountRequest(new Request("https://worker.example/api/backtest/account", {
      method: "PUT", body: JSON.stringify({ replayKey: "x", account: { balance: 10000, positions: Array.from({ length: 5001 }, () => ({})), transactions: [] } }),
    }), env, "member-1");
    if (malformed?.status !== 400 || oversized?.status !== 400 || writes !== 0) throw new Error("Invalid account payload reached storage");
  } finally { globalThis.fetch = originalFetch; }
});

Deno.test("rejects rows whose stored owner does not match the authenticated member", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({ user_id: "another-member", account_json: JSON.stringify(sample) }), { status: 200 })) as typeof fetch;
  try {
    const response = await handleBacktestAccountRequest(request("GET"), env, "member-1");
    if (response?.status !== 403) throw new Error("Cross-member account read was not rejected");
  } finally { globalThis.fetch = originalFetch; }
});
