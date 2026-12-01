import type { Env } from "./index";

type LedgerRow = { $id: string; user_id: string; entry_type: string; amount_usdt_micros?: number; amount?: number; currency?: string; reference_id: string; status: string; created_at: string };
type CommissionRow = { $id: string; user_id: string; commission_type: string; level?: number | null; amount_usdt_micros?: number; amount?: number; currency?: string; status: string; source_user_id: string; reference_id: string; created_at: string };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const headers = (env: Env) => ({ "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY! });
const tableUrl = (env: Env, id: string) => `${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${id}/rows`;

export async function handleBusinessFinanceRequest(request: Request, env: Env, userId: string): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== "/api/finance/ledger" && url.pathname !== "/api/finance/commissions") return null;
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  if (!env.APPWRITE_API_KEY) return json({ error: "financial_service_not_configured" }, 503);
  const tableId = url.pathname.endsWith("/ledger") ? env.FINANCIAL_LEDGER_TABLE_ID : env.COMMISSION_RECORDS_TABLE_ID;
  if (!tableId) return json({ error: "financial_table_not_configured" }, 503);
  try {
    const query = new URL(tableUrl(env, tableId));
    query.searchParams.append("queries[]", JSON.stringify({ method: "equal", attribute: "user_id", values: [userId] }));
    query.searchParams.append("queries[]", JSON.stringify({ method: "orderDesc", attribute: "created_at" }));
    query.searchParams.set("limit", "200");
    const response = await fetch(query, { headers: headers(env) });
    if (!response.ok) return json({ error: "financial_records_unavailable" }, 503);
    const result = await response.json() as { rows?: Array<LedgerRow | CommissionRow> };
    const rows = (result.rows || []).filter(row => row.user_id === userId);
    if (url.pathname.endsWith("/ledger")) {
      return json({ entries: (rows as LedgerRow[]).map(row => ({
        type: row.entry_type, amount: Number(row.amount ?? (Number(row.amount_usdt_micros || 0) / 1_000_000)),
        currency: row.currency || "USDT", referenceId: row.reference_id, status: row.status, createdAt: row.created_at,
      })) });
    }
    return json({ commissions: (rows as CommissionRow[]).map(row => ({
      id: row.$id, type: row.commission_type, level: row.level ?? null,
      amount: Number(row.amount ?? (Number(row.amount_usdt_micros || 0) / 1_000_000)),
      currency: row.currency || "USDT", status: row.status, sourceUserId: row.source_user_id,
      referenceId: row.reference_id, createdAt: row.created_at,
    })) });
  } catch {
    return json({ error: "financial_records_unavailable" }, 503);
  }
}
