import type { Env } from "./index";

type LedgerRow = { $id: string; owner_user_id: string | null; source_type: string; source_id: string; direction: "debit" | "credit"; amount_usdt_micros: number; created_at: string };
type CommissionRow = { $id: string; beneficiary_user_id: string; commission_type: string; level?: number | null; amount_usdt_micros: number; status: string; source_order_id: string; created_at: string };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const headers = (env: Env) => ({ "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY! });
const tableUrl = (env: Env, id: string) => `${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${id}/rows`;

export async function handleBusinessFinanceRequest(request: Request, env: Env, userId: string): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname === "/api/finance/payment-orders") return handlePaymentOrders(request, env, userId);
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


type PaymentOrderRow = {
  $id: string; user_id: string; package_code: string; amount_usdt_micros: number;
  currency: string; network: string; token_standard: string; receiving_address_snapshot: string;
  transaction_hash: string; status: string; created_at: string; submitted_at?: string;
};
const paymentTableUrl = (env: Env) => `${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${env.MEMBERSHIP_PAYMENT_ORDERS_TABLE_ID}/rows`;

async function readCompanyReceivingAddress(env: Env): Promise<string | null> {
  if (!env.COMPANY_SETTINGS_TABLE_ID || !env.APPWRITE_API_KEY) return null;
  const url = `${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${env.COMPANY_SETTINGS_TABLE_ID}/rows/company-payment-address`;
  const response = await fetch(url, { headers: headers(env) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("company_payment_address_unavailable");
  const row = await response.json() as { setting_key?: string; receiving_address?: string };
  return row.setting_key === "company_usdt_trc20_receiving_address" && typeof row.receiving_address === "string" && /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(row.receiving_address)
    ? row.receiving_address : null;
}

async function createPaymentAudit(env: Env, orderId: string, userId: string, status: string, reason?: string): Promise<boolean> {
  if (!env.MEMBERSHIP_PAYMENT_AUDIT_TABLE_ID) return false;
  const url = `${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${env.MEMBERSHIP_PAYMENT_AUDIT_TABLE_ID}/rows`;
  const response = await fetch(url, {
    method: "POST", headers: { ...headers(env), "Content-Type": "application/json" },
    body: JSON.stringify({ rowId: crypto.randomUUID(), data: {
      payment_order_id: orderId, actor_user_id: userId, action: "payment_submitted",
      new_status: status, reason: reason || "", created_at: new Date().toISOString(),
    }, permissions: [] }),
  });
  return response.ok;
}

async function handlePaymentOrders(request: Request, env: Env, userId: string): Promise<Response> {
  if (!env.MEMBERSHIP_PAYMENT_ORDERS_TABLE_ID || !env.APPWRITE_API_KEY) return json({ error: "payment_orders_not_configured" }, 503);
  const base = paymentTableUrl(env);
  const requestHeaders = { ...headers(env), "Content-Type": "application/json" };
  if (request.method === "GET") {
    const url = new URL(base);
    url.searchParams.append("queries[]", JSON.stringify({ method: "equal", attribute: "user_id", values: [userId] }));
    url.searchParams.append("queries[]", JSON.stringify({ method: "orderDesc", attribute: "created_at" }));
    url.searchParams.append("queries[]", JSON.stringify({ method: "limit", values: [50] }));
    const response = await fetch(url, { headers: requestHeaders });
    if (!response.ok) return json({ error: "payment_orders_unavailable" }, 503);
    const result = await response.json() as { rows?: PaymentOrderRow[] };
    return json({ orders: (result.rows || []).filter(row => row.user_id === userId).map(row => ({
      id: row.$id, packageCode: row.package_code, amount: Number(row.amount_usdt_micros) / 1_000_000,
      currency: row.currency, network: row.network, tokenStandard: row.token_standard,
      receivingAddress: row.receiving_address_snapshot, transactionHash: row.transaction_hash,
      status: row.status, createdAt: row.created_at, submittedAt: row.submitted_at || null,
    })) });
  }
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const body = await request.json().catch(() => null) as { packageCode?: unknown; transactionHash?: unknown } | null;
  const packageCode = body?.packageCode === "standard_300" ? "standard_300" : body?.packageCode === "automation_500" ? "automation_500" : "";
  const transactionHash = typeof body?.transactionHash === "string" ? body.transactionHash.trim().toLowerCase() : "";
  if (!packageCode) return json({ error: "invalid_membership_package" }, 400);
  if (!/^[a-f0-9]{64}$/.test(transactionHash)) return json({ error: "invalid_tron_transaction_hash" }, 400);

  try {
    const receivingAddress = await readCompanyReceivingAddress(env);
    if (!receivingAddress) return json({ error: "company_receiving_wallet_not_configured" }, 503);
    const now = new Date().toISOString();
    const orderId = crypto.randomUUID();
    const amount = packageCode === "standard_300" ? 300_000_000 : 500_000_000;
    if (!env.MEMBER_NETWORK_TABLE_ID) return json({ error: "member_network_not_configured" }, 503);
    const networkResponse = await fetch(`${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${env.MEMBER_NETWORK_TABLE_ID}/rows/${encodeURIComponent(userId)}`, { headers: headers(env) });
    if (networkResponse.status === 404) return json({ error: "member_network_assignment_required" }, 403);
    if (!networkResponse.ok) return json({ error: "member_network_unavailable" }, 503);
    const network = await networkResponse.json() as { user_id?: string; sponsor_user_id?: string; team_owner_id?: string; status?: string };
    if (network.user_id !== userId || network.status !== "active" || !network.sponsor_user_id || !network.team_owner_id) {
      return json({ error: "verified_member_network_assignment_required" }, 403);
    }
    const sponsorUserId = network.sponsor_user_id;
    const teamOwnerId = network.team_owner_id;
    const data = {
      user_id: userId, sponsor_user_id: sponsorUserId, team_owner_id: teamOwnerId,
      package_code: packageCode, amount_usdt_micros: amount, currency: "USDT",
      network: "TRON", token_standard: "TRC20", receiving_address_snapshot: receivingAddress,
      transaction_hash: transactionHash, status: "submitted", created_at: now, submitted_at: now,
    };
    const saved = await fetch(base, { method: "POST", headers: requestHeaders, body: JSON.stringify({ rowId: orderId, data, permissions: [] }) });
    if (saved.status === 409) return json({ error: "transaction_hash_already_submitted" }, 409);
    if (!saved.ok) return json({ error: "payment_submission_failed" }, 503);
    const auditRecorded = await createPaymentAudit(env, orderId, userId, "submitted");
    return json({
      submitted: true, orderId, packageCode, amount: amount / 1_000_000, currency: "USDT",
      network: "TRON", tokenStandard: "TRC20", status: "submitted",
      auditRecorded, membershipActivated: false, commissionsReleased: false,
      message: "Payment reference received. The company must independently verify the transaction before activation.",
    }, 201);
  } catch {
    return json({ error: "payment_submission_unavailable" }, 503);
  }
}

