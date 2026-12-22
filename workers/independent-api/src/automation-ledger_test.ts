import { handleAutomationLedgerRequest, type AutomationLedgerEnv } from "./automation-ledger.ts";

const env: AutomationLedgerEnv = {
  APPWRITE_ENDPOINT: "https://cloud.example/v1",
  APPWRITE_PROJECT_ID: "project",
  APPWRITE_DATABASE_ID: "database",
  APPWRITE_API_KEY: "server-only",
  AUTOMATION_OPPORTUNITIES_TABLE_ID: "opportunities",
  AUTOMATION_ORDER_EVENTS_TABLE_ID: "events",
};

function candidate(overrides: Record<string, unknown> = {}) {
  return {
    signalKey: "signal-1",
    symbol: "XAUUSD",
    assetName: "Gold",
    timeframe: "M15",
    granularity: 900,
    direction: "BUY",
    signalEpoch: Math.floor(Date.now() / 1000),
    entry: 2000,
    stopLoss: 1990,
    tp1: 2010,
    tp2: 2020,
    tp3: 2030,
    ...overrides,
  };
}

function post(candidates: unknown[]) {
  return new Request("https://worker.example/api/automation/ledger", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ candidates }),
  });
}

Deno.test("rejects M5 candidates before any ledger write", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => { calls++; return new Response("{}", { status: 200 }); }) as typeof fetch;
  try {
    const response = await handleAutomationLedgerRequest(post([candidate({ timeframe: "M5", granularity: 300 })]), env, "member-1");
    if (response?.status !== 400 || calls !== 0) throw new Error("M5 candidate was not rejected before storage");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("rejects stale candidates and candidates without directional TP2", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
  try {
    const stale = await handleAutomationLedgerRequest(post([candidate({ signalEpoch: Math.floor(Date.now() / 1000) - 7200 })]), env, "member-1");
    const invalidTp2 = await handleAutomationLedgerRequest(post([candidate({ tp2: 1999 })]), env, "member-1");
    if (stale?.status !== 400 || invalidTp2?.status !== 400) throw new Error("Stale or invalid TP2 candidate was accepted");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("records eligible opportunities idempotently and ignores client-supplied execution claims", async () => {
  const originalFetch = globalThis.fetch;
  const rows = new Map<string, Record<string, unknown>>();
  const writes: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const key = url.pathname;
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body));
      if (rows.has(key)) return new Response("conflict", { status: 409 });
      rows.set(key, body.data);
      writes.push(key);
      return new Response("{}", { status: 201 });
    }
    if (rows.has(key)) return new Response(JSON.stringify({ row: rows.get(key) }), { status: 200 });
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  try {
    const forged = candidate({
      execution_status: "broker_confirmed",
      execution_attempts: 99,
      index_eligible: true,
      outcome_status: "closed",
      net_pnl: 5000,
      tp2_hit: true,
    });
    const first = await handleAutomationLedgerRequest(post([forged]), env, "member-1");
    const second = await handleAutomationLedgerRequest(post([forged]), env, "member-1");
    const firstBody = await first!.json() as { created: number; executionEnabled: boolean };
    const secondBody = await second!.json() as { created: number; alreadyTracked: number; executionEnabled: boolean };
    const opportunity = [...rows.entries()].find(([key]) => key.includes("/opportunities/"))?.[1];
    if (firstBody.created !== 1 || secondBody.alreadyTracked !== 1 || writes.length !== 2) throw new Error("Idempotent opportunity/event writes failed");
    if (firstBody.executionEnabled !== false || secondBody.executionEnabled !== false) throw new Error("Execution was unexpectedly enabled");
    if (opportunity?.execution_status !== "not_attempted" || opportunity.execution_attempts !== 0 || opportunity.index_eligible !== false || opportunity.outcome_status !== "unresolved") {
      throw new Error("Client-supplied execution or outcome fields entered the ledger");
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("performance metrics include only broker-confirmed, index-eligible closed orders", async () => {
  const originalFetch = globalThis.fetch;
  const verified = {
    $id: "verified-1", user_id: "member-1", index_eligible: true,
    execution_status: "broker_confirmed", outcome_status: "closed",
    net_pnl: 25, tp2_hit: true, bollinger_grade: "A",
  };
  const manual = {
    $id: "manual-1", user_id: "member-1", index_eligible: false,
    execution_status: "broker_confirmed", outcome_status: "closed",
    net_pnl: 9000, tp2_hit: true, bollinger_grade: "A",
  };
  const unconfirmed = {
    $id: "unconfirmed-1", user_id: "member-1", index_eligible: true,
    execution_status: "not_attempted", outcome_status: "closed",
    net_pnl: 8000, tp2_hit: true, bollinger_grade: "A",
  };
  globalThis.fetch = (async () => new Response(JSON.stringify({ rows: [verified, manual, unconfirmed], total: 3 }), { status: 200 })) as typeof fetch;
  try {
    const response = await handleAutomationLedgerRequest(
      new Request("https://worker.example/api/automation/ledger", { method: "GET" }),
      env,
      "member-1",
    );
    const body = await response!.json() as { summary: { brokerConfirmedOrders: number; closedAutomatedOrders: number; netRealizedPnl: number; gradePerformance: Array<{ grade: string; closedOrders: number; netPnl: number }> }; executionEnabled: boolean };
    const gradeA = body.summary.gradePerformance.find((item) => item.grade === "A");
    if (body.summary.brokerConfirmedOrders !== 1 || body.summary.closedAutomatedOrders !== 1 || body.summary.netRealizedPnl !== 25) {
      throw new Error("Unverified/manual outcomes contaminated automation performance");
    }
    if (gradeA?.closedOrders !== 1 || gradeA.netPnl !== 25 || body.executionEnabled !== false) {
      throw new Error("Grade metrics or execution safety contract failed");
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
