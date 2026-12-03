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
  reviewed_at?: string; review_reason?: string; verified_from_address?: string; verified_at?: string;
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



const OFFICIAL_TRON_USDT_CONTRACT = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
type TronGridTransfer = {
  transaction_id?: string; token_info?: { address?: string; symbol?: string; decimals?: number };
  block_timestamp?: number; from?: string; to?: string; type?: string; value?: string;
};
async function findConfirmedUsdtTransfer(order: PaymentOrderRow, env: Env): Promise<{
  from: string; to: string; amountMicros: number; contract: string; blockTimestamp: number;
} | null> {
  const query = new URL(`https://api.trongrid.io/v1/accounts/${encodeURIComponent(order.receiving_address_snapshot)}/transactions/trc20`);
  query.searchParams.set("only_confirmed", "true");
  query.searchParams.set("only_to", "true");
  query.searchParams.set("limit", "200");
  query.searchParams.set("contract_address", OFFICIAL_TRON_USDT_CONTRACT);
  query.searchParams.set("min_timestamp", String(Math.max(0, Date.parse(order.created_at) - 15 * 60_000)));
  query.searchParams.set("max_timestamp", String(Date.now()));
  const requestHeaders: Record<string, string> = { Accept: "application/json" };
  if (env.TRONGRID_API_KEY) requestHeaders["TRON-PRO-API-KEY"] = env.TRONGRID_API_KEY;
  let fingerprint: string | null = null;
  for (let page = 0; page < 5; page++) {
    if (fingerprint) query.searchParams.set("fingerprint", fingerprint);
    const response = await fetch(query, { headers: requestHeaders });
    if (!response.ok) throw new Error(response.status === 429 ? "tron_provider_rate_limited" : "tron_provider_unavailable");
    const payload = await response.json() as { data?: TronGridTransfer[]; meta?: { fingerprint?: string } };
    const match = (payload.data || []).find(item =>
      item.transaction_id?.toLowerCase() === order.transaction_hash.toLowerCase() &&
      item.type === "Transfer" &&
      item.token_info?.address === OFFICIAL_TRON_USDT_CONTRACT &&
      item.token_info?.symbol === "USDT" &&
      item.token_info?.decimals === 6 &&
      item.to === order.receiving_address_snapshot &&
      /^\\d+$/.test(item.value || "") &&
      BigInt(item.value || "0") === BigInt(order.amount_usdt_micros)
    );
    if (match && match.from && match.to && match.block_timestamp) {
      return { from: match.from, to: match.to, amountMicros: Number(match.value), contract: OFFICIAL_TRON_USDT_CONTRACT, blockTimestamp: match.block_timestamp };
    }
    fingerprint = payload.meta?.fingerprint || null;
    if (!fingerprint) break;
  }
  return null;
}

async function adminPaymentAudit(env: Env, orderId: string, adminId: string, action: string, prior: string, next: string, reason: string, facts?: Record<string, unknown>): Promise<void> {
  const url = `${env.APPWRITE_ENDPOINT.replace(/\\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${env.MEMBERSHIP_PAYMENT_AUDIT_TABLE_ID}/rows`;
  const response = await fetch(url, {
    method: "POST", headers: { ...headers(env), "Content-Type": "application/json" },
    body: JSON.stringify({ rowId: crypto.randomUUID(), data: {
      payment_order_id: orderId, actor_user_id: adminId, action, prior_status: prior,
      new_status: next, reason, verified_facts_json: facts ? JSON.stringify(facts).slice(0, 4000) : "",
      created_at: new Date().toISOString(),
    }, permissions: [] }),
  });
  if (!response.ok) throw new Error("payment_audit_write_failed");
}

export async function handleAdminPaymentOrders(request: Request, env: Env, adminUserId: string): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== "/api/admin/payment-orders") return null;
  if (!env.MEMBERSHIP_PAYMENT_ORDERS_TABLE_ID || !env.MEMBERSHIP_PAYMENT_AUDIT_TABLE_ID || !env.APPWRITE_API_KEY) {
    return json({ error: "payment_review_not_configured" }, 503);
  }
  const base = paymentTableUrl(env);
  const requestHeaders = { ...headers(env), "Content-Type": "application/json" };
  if (request.method === "GET") {
    const query = new URL(base);
    query.searchParams.append("queries[]", JSON.stringify({ method: "orderDesc", attribute: "created_at" }));
    query.searchParams.append("queries[]", JSON.stringify({ method: "limit", values: [100] }));
    try {
      const response = await fetch(query, { headers: requestHeaders });
      if (!response.ok) return json({ error: "payment_orders_unavailable" }, 503);
      const result = await response.json() as { rows?: PaymentOrderRow[] };
      return json({ orders: (result.rows || []).map(row => ({
        id: row.$id, userId: row.user_id, packageCode: row.package_code,
        amount: Number(row.amount_usdt_micros) / 1_000_000, currency: row.currency,
        receivingAddress: row.receiving_address_snapshot, transactionHash: row.transaction_hash,
        status: row.status, createdAt: row.created_at, reviewedAt: row.reviewed_at || null,
        reviewReason: row.review_reason || null, verifiedFromAddress: row.verified_from_address || null,
        verifiedAt: row.verified_at || null,
      })) });
    } catch { return json({ error: "payment_orders_unavailable" }, 503); }
  }
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const body = await request.json().catch(() => null) as { orderId?: unknown; action?: unknown; reason?: unknown } | null;
  const orderId = typeof body?.orderId === "string" ? body.orderId.trim() : "";
  const action = body?.action === "verify" ? "verify" : body?.action === "reject" ? "reject" : "";
  const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 500) : "";
  if (!/^[a-f0-9-]{36}$/i.test(orderId) || !action) return json({ error: "invalid_payment_review_request" }, 400);
  if (action === "reject" && reason.length < 5) return json({ error: "rejection_reason_required" }, 400);
  try {
    const read = await fetch(`${base}/${encodeURIComponent(orderId)}`, { headers: requestHeaders });
    if (read.status === 404) return json({ error: "payment_order_not_found" }, 404);
    if (!read.ok) return json({ error: "payment_order_unavailable" }, 503);
    const order = await read.json() as PaymentOrderRow;
    if (order.status !== "submitted") return json({ error: "payment_order_already_reviewed", status: order.status }, 409);
    const now = new Date().toISOString();
    let data: Record<string, unknown>;
    let nextStatus: string;
    let facts: Record<string, unknown> | undefined;
    if (action === "verify") {
      if (!env.TRONGRID_API_KEY) return json({ error: "trongrid_api_key_not_configured" }, 503);
      const transfer = await findConfirmedUsdtTransfer(order, env);
      if (!transfer) return json({ error: "confirmed_exact_usdt_transfer_not_found", statusUnchanged: true }, 422);
      nextStatus = "verified";
      facts = { from: transfer.from, to: transfer.to, amountUsdt: transfer.amountMicros / 1_000_000, tokenContract: transfer.contract, blockTimestamp: transfer.blockTimestamp };
      data = {
        status: nextStatus, reviewed_at: now, reviewed_by: adminUserId,
        review_reason: "Verified against a confirmed TRON USDT TRC20 transfer.",
        verified_from_address: transfer.from, verified_to_address: transfer.to,
        verified_amount_usdt_micros: transfer.amountMicros,
        verified_token_contract: transfer.contract, verified_at: new Date(transfer.blockTimestamp).toISOString(),
      };
    } else {
      nextStatus = "rejected";
      data = { status: nextStatus, reviewed_at: now, reviewed_by: adminUserId, review_reason: reason };
    }
    const saved = await fetch(`${base}/${encodeURIComponent(orderId)}`, {
      method: "PATCH", headers: requestHeaders, body: JSON.stringify({ data, permissions: [] }),
    });
    if (!saved.ok) return json({ error: "payment_review_update_failed" }, 503);
    await adminPaymentAudit(env, orderId, adminUserId, action === "verify" ? "payment_verified" : "payment_rejected", "submitted", nextStatus, action === "verify" ? "Exact confirmed USDT TRC20 transfer matched." : reason, facts);
    return json({
      reviewed: true, orderId, status: nextStatus, membershipActivated: false,
      commissionsReleased: false,
      message: nextStatus === "verified"
        ? "On-chain payment verified. Membership activation remains a separate company approval step."
        : "Payment submission rejected. No membership or commission changes were made.",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return json({ error: message === "tron_provider_rate_limited" ? message : "payment_review_unavailable" }, 503);
  }
}
