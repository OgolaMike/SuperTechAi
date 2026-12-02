import type { Env } from "./index";

type LedgerRow = { $id: string; owner_user_id: string | null; source_type: string; source_id: string; direction: "debit" | "credit"; amount_usdt_micros: number; created_at: string };
type CommissionRow = { $id: string; beneficiary_user_id: string; commission_type: string; level?: number | null; amount_usdt_micros: number; status: string; source_order_id: string; created_at: string };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const headers = (env: Env) => ({ "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY! });
const tableUrl = (env: Env, id: string) => `${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${id}/rows`;

export async function handleBusinessFinanceRequest(request: Request, env: Env, userId: string): Promise<Response | null> {
  const url = new URL(request.url);
  const ledger = url.pathname === "/api/finance/ledger";
  const commissions = url.pathname === "/api/finance/commissions";
  if (!ledger && !commissions) return null;
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  if (!env.APPWRITE_API_KEY) return json({ error: "financial_service_not_configured" }, 503);
  const tableId = ledger ? env.FINANCIAL_LEDGER_TABLE_ID : env.COMMISSION_EVENTS_TABLE_ID;
  if (!tableId) return json({ error: "financial_table_not_configured" }, 503);
  try {
    const query = new URL(tableUrl(env, tableId));
    query.searchParams.append("queries[]", JSON.stringify({
      method: "equal", attribute: ledger ? "owner_user_id" : "beneficiary_user_id", values: [userId],
    }));
    query.searchParams.append("queries[]", JSON.stringify({ method: "orderDesc", attribute: "created_at" }));
    query.searchParams.append("queries[]", JSON.stringify({ method: "limit", values: [200] }));
    const response = await fetch(query, { headers: headers(env) });
    if (!response.ok) return json({ error: "financial_records_unavailable" }, 503);
    const result = await response.json() as { rows?: Array<LedgerRow | CommissionRow> };
    const rows = result.rows || [];
    if (ledger) {
      return json({ entries: (rows as LedgerRow[]).filter(row => row.owner_user_id === userId).map(row => ({
        id: row.$id, type: row.source_type, direction: row.direction,
        amount: Number(row.amount_usdt_micros) / 1_000_000, currency: "USDT",
        referenceId: row.source_id, createdAt: row.created_at,
      })) });
    }
    return json({ commissions: (rows as CommissionRow[]).filter(row => row.beneficiary_user_id === userId).map(row => ({
      id: row.$id, type: row.commission_type, level: row.level ?? null,
      amount: Number(row.amount_usdt_micros) / 1_000_000, currency: "USDT",
      status: row.status, sourceUserId: "", referenceId: row.source_order_id, createdAt: row.created_at,
    })) });
  } catch {
    return json({ error: "financial_records_unavailable" }, 503);
  }
}
