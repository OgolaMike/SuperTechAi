export type AutomationLedgerEnv = {
  APPWRITE_ENDPOINT: string;
  APPWRITE_PROJECT_ID: string;
  APPWRITE_DATABASE_ID: string;
  APPWRITE_API_KEY?: string;
  AUTOMATION_OPPORTUNITIES_TABLE_ID?: string;
  AUTOMATION_ORDER_EVENTS_TABLE_ID?: string;
};

type Candidate = {
  signalKey: string;
  symbol: string;
  assetName: string;
  timeframe: string;
  granularity: number;
  direction: "BUY" | "SELL";
  signalEpoch: number;
  entry: number;
  stopLoss: number;
  tp1: number;
  tp2: number;
  tp3: number;
  bollingerGrade?: string;
  bollingerScore?: number;
  bollingerBandwidthPercent?: number;
};

const timeframeSeconds: Record<string, number> = {
  M15: 900, M30: 1800, H1: 3600, H2: 7200, H3: 10800, H4: 14400,
  H6: 21600, H8: 28800, H12: 43200, D1: 86400, W1: 604800,
  "1M": 2678400, "3M": 7948800, "6M": 15897600, "12M": 31622400,
};
const json = (body: unknown, status = 200, cors: HeadersInit = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...cors },
  });

async function digest(value: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(hash)].map((part) => part.toString(16).padStart(2, "0")).join("");
}

function validCandidate(value: unknown): value is Candidate {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  const timeframe = String(item.timeframe || "");
  const granularity = Number(item.granularity);
  const direction = item.direction;
  const numbers = ["entry", "stopLoss", "tp1", "tp2", "tp3"];
  if (typeof item.signalKey !== "string" || !item.signalKey.trim() || item.signalKey.length > 160) return false;
  if (typeof item.symbol !== "string" || !item.symbol.trim() || item.symbol.length > 64) return false;
  if (typeof item.assetName !== "string" || !item.assetName.trim() || item.assetName.length > 120) return false;
  if (!timeframeSeconds[timeframe] || granularity !== timeframeSeconds[timeframe] || granularity < 900) return false;
  if (direction !== "BUY" && direction !== "SELL") return false;
  if (!Number.isSafeInteger(item.signalEpoch) || Number(item.signalEpoch) <= 0) return false;
  const age = Date.now() / 1000 - Number(item.signalEpoch);
  if (age > Math.max(3600, granularity * 2) || age < -60) return false;
  if (!numbers.every((key) => typeof item[key] === "number" && Number.isFinite(item[key]) && Number(item[key]) > 0)) return false;
  const entry = Number(item.entry), stop = Number(item.stopLoss), tp2 = Number(item.tp2);
  if (direction === "BUY" && !(stop < entry && tp2 > entry)) return false;
  if (direction === "SELL" && !(stop > entry && tp2 < entry)) return false;
  if (item.bollingerGrade !== undefined && !["A+", "A", "B", "C", "D"].includes(String(item.bollingerGrade))) return false;
  if (item.bollingerScore !== undefined && (!Number.isInteger(item.bollingerScore) || Number(item.bollingerScore) < 0 || Number(item.bollingerScore) > 100)) return false;
  if (item.bollingerBandwidthPercent !== undefined && (typeof item.bollingerBandwidthPercent !== "number" || !Number.isFinite(item.bollingerBandwidthPercent) || Number(item.bollingerBandwidthPercent) < 0)) return false;
  return true;
}

async function appwriteRows(env: AutomationLedgerEnv, url: URL, init?: RequestInit): Promise<Response> {
  return fetch(url, {
    ...init,
    headers: {
      "X-Appwrite-Project": env.APPWRITE_PROJECT_ID,
      "X-Appwrite-Key": env.APPWRITE_API_KEY!,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
}

function tableUrl(env: AutomationLedgerEnv, tableId: string): URL {
  return new URL(`${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${encodeURIComponent(tableId)}/rows`);
}

async function createOnce(env: AutomationLedgerEnv, tableId: string, rowId: string, data: Record<string, unknown>): Promise<"created" | "exists"> {
  const url = tableUrl(env, tableId);
  url.pathname += `/${encodeURIComponent(rowId)}`;
  const check = await appwriteRows(env, url);
  if (check.ok) return "exists";
  if (check.status !== 404) throw new Error("automation_ledger_read_failed");
  const createUrl = tableUrl(env, tableId);
  const created = await appwriteRows(env, tableId, createUrl, {
    method: "POST",
    body: JSON.stringify({ rowId, data, permissions: [] }),
  });
  if (created.ok) return "created";
  if (created.status === 409) return "exists";
  throw new Error("automation_ledger_write_failed");
}

/**
 * This ledger records eligible automation opportunities, not executions.
 * The public/member API deliberately cannot write broker fills or outcomes.
 * Those events must later be written by a separately authenticated executor.
 */
export async function handleAutomationLedgerRequest(
  request: Request,
  env: AutomationLedgerEnv,
  userId: string,
  cors: HeadersInit = {},
): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== "/api/automation/ledger") return null;
  const opportunitiesTable = env.AUTOMATION_OPPORTUNITIES_TABLE_ID;
  const eventsTable = env.AUTOMATION_ORDER_EVENTS_TABLE_ID;
  if (!env.APPWRITE_API_KEY || !opportunitiesTable || !eventsTable) {
    return json({ error: "automation_ledger_not_configured", executionEnabled: false }, 503, cors);
  }

  if (request.method === "GET") {
    try {
      const queryUrl = tableUrl(env, opportunitiesTable);
      queryUrl.searchParams.append("queries[]", JSON.stringify({ method: "equal", column: "user_id", values: [userId] }));
      queryUrl.searchParams.append("queries[]", JSON.stringify({ method: "orderDesc", column: "created_at" }));
      queryUrl.searchParams.set("limit", "100");
      const response = await appwriteRows(env, queryUrl);
      if (!response.ok) return json({ error: "automation_ledger_read_failed" }, 503, cors);
      const payload = await response.json() as { rows?: Array<Record<string, unknown>> };
      const records = (payload.rows || []).filter((row) => row.user_id === userId).map((row) => {
        const safe = { ...row };
        const id = String(safe.$id || '');
        for (const key of ['$id', '$createdAt', '$updatedAt', '$permissions', 'user_id']) delete safe[key];
        return { id, ...safe };
      });
      // Only executor-confirmed rows can ever contribute to the automated performance index.
      const executed = records.filter((row) => row.execution_status === "broker_confirmed");
      const closed = executed.filter((row) => row.outcome_status === "closed");
      const winners = closed.filter((row) => Number(row.net_pnl) > 0);
      const indexReady = closed.length >= 20;
      return json({
        records,
        summary: {
          eligibleOpportunities: records.length,
          executionAttempts: records.filter((row) => Number(row.execution_attempts) > 0).length,
          brokerConfirmedOrders: executed.length,
          closedAutomatedOrders: closed.length,
          profitableClosedOrders: winners.length,
          winRatePercent: closed.length ? Math.round(winners.length / closed.length * 1000) / 10 : null,
          performanceIndex: null,
          performanceIndexStatus: indexReady ? "awaiting_scoring_model" : "insufficient_verified_orders",
          indexSampleRequired: 20,
        },
        executionEnabled: false,
        note: "Eligible opportunities are not executed orders. Manual trades and signal-only records are excluded. Only broker-confirmed automated orders may contribute to performance.",
      }, 200, cors);
    } catch {
      return json({ error: "automation_ledger_read_failed" }, 503, cors);
    }
  }

  if (request.method === "POST") {
    if (Number(request.headers.get("content-length") || 0) > 64_000) return json({ error: "automation_batch_too_large" }, 413, cors);
    const body = await request.json().catch(() => null) as { candidates?: unknown[] } | null;
    if (!body || !Array.isArray(body.candidates) || body.candidates.length < 1 || body.candidates.length > 50) {
      return json({ error: "invalid_automation_candidate_batch" }, 400, cors);
    }
    if (!body.candidates.every(validCandidate)) return json({
      error: "invalid_or_ineligible_automation_candidate",
      eligibility: "M15+ with valid entry, stop-loss and directional TP2 required",
    }, 400, cors);

    try {
      let created = 0, alreadyTracked = 0;
      for (const candidate of body.candidates) {
        const opportunityId = (await digest(`${userId}|${candidate.signalKey}|${candidate.symbol}|${candidate.timeframe}`)).slice(0, 32);
        const now = new Date().toISOString();
        const row: Record<string, unknown> = {
          user_id: userId,
          opportunity_key: opportunityId,
          signal_key: candidate.signalKey,
          symbol: candidate.symbol,
          asset_name: candidate.assetName,
          timeframe: candidate.timeframe,
          granularity: candidate.granularity,
          direction: candidate.direction,
          signal_epoch: candidate.signalEpoch,
          entry: candidate.entry,
          stop_loss: candidate.stopLoss,
          tp1: candidate.tp1,
          tp2: candidate.tp2,
          tp3: candidate.tp3,
          bollinger_grade: candidate.bollingerGrade || null,
          bollinger_score: candidate.bollingerScore ?? null,
          bollinger_bandwidth_percent: candidate.bollingerBandwidthPercent ?? null,
          eligibility_status: "eligible",
          execution_status: "not_attempted",
          execution_attempts: 0,
          outcome_status: "unresolved",
          index_eligible: false,
          created_at: now,
          updated_at: now,
          last_seen_at: now,
        };
        const result = await createOnce(env, opportunitiesTable, opportunityId, row);
        if (result === "created") {
          created++;
          const eventId = (await digest(`${opportunityId}|eligible`)).slice(0, 32);
          await createOnce(env, eventsTable, eventId, {
            user_id: userId,
            opportunity_id: opportunityId,
            event_type: "eligible_opportunity_recorded",
            event_source: "authenticated_signal_pipeline",
            occurred_at: now,
            details_json: JSON.stringify({ timeframe: candidate.timeframe, symbol: candidate.symbol, direction: candidate.direction }),
          });
        } else {
          alreadyTracked++;
        }
      }
      return json({ created, alreadyTracked, executionEnabled: false, note: "Recorded as eligible opportunities only. No order was submitted." }, 200, cors);
    } catch {
      return json({ error: "automation_ledger_write_failed" }, 503, cors);
    }
  }

  return json({ error: "method_not_allowed" }, 405, cors);
}
