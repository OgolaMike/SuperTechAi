import { handleCompanyPaymentAddress } from "./company-payment-address";
import { handleCompanyOwnerRequest, handleReferralRequest } from "./referrals";
import { handleAdminPaymentOrders, handleBusinessFinanceRequest } from "./business-finance";
import { handleNewsIntelligence } from "./news-intelligence";

export interface Env {
  APPWRITE_ENDPOINT: string;
  APPWRITE_PROJECT_ID: string;
  APPWRITE_DATABASE_ID: string;
  MEMBER_PROFILES_TABLE_ID: string;
  SIGNAL_RECORDS_TABLE_ID?: string;
  ALERT_PREFERENCES_TABLE_ID?: string;
  SUPER_SIGNAL_RECORDS_TABLE_ID?: string;
  ALLOWED_ORIGIN: string;
  APPWRITE_API_KEY?: string;
  APPWRITE_ADMIN_USER_IDS?: string;
  APPWRITE_ADMIN_EMAILS?: string;
  COMPANY_SETTINGS_TABLE_ID?: string;
  MEMBER_NETWORK_TABLE_ID?: string;
  GENESIS_ACCOUNT_ID?: string;
  GENESIS_ADMIN_TOKEN?: string;
  FINANCIAL_LEDGER_TABLE_ID?: string;
  COMMISSION_EVENTS_TABLE_ID?: string;
  MEMBERSHIP_PAYMENT_ORDERS_TABLE_ID?: string;
  MEMBERSHIP_PAYMENT_AUDIT_TABLE_ID?: string;
  TRONGRID_API_KEY?: string;
  OPENAI_API_KEY?: string;
  OPENAI_NEWS_MODEL?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GEMINI_ENABLE_GOOGLE_SEARCH?: string;
  ACADEMY_LESSONS_TABLE_ID?: string;
  ACADEMY_DISCUSSIONS_TABLE_ID?: string;
  ACADEMY_PROGRESS_TABLE_ID?: string;
  ACADEMY_VIDEOS_TABLE_ID?: string;
  ACADEMY_VIDEO_BUCKET_ID?: string;
  MARKETING_CAMPAIGNS_TABLE_ID?: string;
}

type AppwriteAccount = {
  $id: string;
  email: string;
  name?: string;
  emailVerification: boolean;
  status: boolean;
};

type ProfileRow = {
  $id: string;
  user_id: string;
  display_name?: string | null;
  onboarding_status?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

const json = (body: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });

function withCors(response: Response, cors: HeadersInit): Response {
  const headers = new Headers(response.headers);
  new Headers(cors).forEach((value, key) => headers.set(key, value));
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function corsHeaders(origin: string, allowedOrigin: string): HeadersInit {
  const allowedOrigins = allowedOrigin.split(",").map(value => value.trim()).filter(Boolean);
  if (!origin || !allowedOrigins.includes(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, POST, PUT, PATCH, OPTIONS",
    "access-control-allow-headers": "authorization, content-type",
    "access-control-max-age": "600",
    "vary": "Origin",
  };
}

async function authenticate(request: Request, env: Env): Promise<AppwriteAccount | null> {
  const authorization = request.headers.get("authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;

  const endpoint = env.APPWRITE_ENDPOINT.replace(/\/$/, "");
  const response = await fetch(`${endpoint}/account`, {
    method: "GET",
    headers: {
      "X-Appwrite-Project": env.APPWRITE_PROJECT_ID,
      "X-Appwrite-JWT": match[1],
    },
  });
  if (!response.ok) return null;

  const account = await response.json() as AppwriteAccount;
  if (!account?.$id || !account.emailVerification || !account.status) return null;
  return account;
}

function databaseReady(env: Env): boolean {
  return Boolean(env.APPWRITE_API_KEY && env.APPWRITE_DATABASE_ID && env.MEMBER_PROFILES_TABLE_ID);
}

function isConfiguredAdmin(account: AppwriteAccount, env: Env): boolean {
  const ids = (env.APPWRITE_ADMIN_USER_IDS || "").split(",").map(value => value.trim()).filter(Boolean);
  const emails = (env.APPWRITE_ADMIN_EMAILS || "").split(",").map(value => value.trim().toLowerCase()).filter(Boolean);
  const genesisId = (env.GENESIS_ACCOUNT_ID || "").trim();
  return ids.includes(account.$id) || account.$id === genesisId || emails.includes(account.email.toLowerCase());
}

async function isApprovedMember(account: AppwriteAccount, env: Env): Promise<boolean> {
  if (isConfiguredAdmin(account, env)) return true;
  if (!databaseReady(env)) throw new Error("membership_service_not_configured");
  const profileUrl = `${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${env.MEMBER_PROFILES_TABLE_ID}/rows/${encodeURIComponent(account.$id)}`;
  let response: Response | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      response = await fetch(profileUrl, {
        headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY! },
        cache: "no-store",
      });
    } catch {
      if (attempt === 2) throw new Error("membership_status_network_error");
      await new Promise(resolve => setTimeout(resolve, 200 * (attempt + 1)));
      continue;
    }
    if (response.status === 404) return false;
    if (response.ok) break;
    if (response.status !== 429 && response.status < 500) throw new Error(`membership_status_http_${response.status}`);
    if (attempt === 2) throw new Error(`membership_status_http_${response.status}`);
    await new Promise(resolve => setTimeout(resolve, 200 * (attempt + 1)));
  }
  if (!response?.ok) throw new Error("membership_status_unavailable");
  const profile = await response.json() as { user_id?: string; onboarding_status?: string };
  return profile.user_id === account.$id && profile.onboarding_status === "approved";
}

async function profileRequest(
  env: Env,
  account: AppwriteAccount,
  method: "GET" | "POST" | "PATCH",
  data?: Record<string, unknown>,
): Promise<Response> {
  if (!databaseReady(env)) return json({ error: "member_data_not_configured" }, 503);

  const endpoint = env.APPWRITE_ENDPOINT.replace(/\/$/, "");
  const base = `${endpoint}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${env.MEMBER_PROFILES_TABLE_ID}/rows`;
  const headers = {
    "X-Appwrite-Project": env.APPWRITE_PROJECT_ID,
    "X-Appwrite-Key": env.APPWRITE_API_KEY!,
    "Content-Type": "application/json",
  };
  const rowId = account.$id;

  if (method === "GET") {
    const response = await fetch(`${base}/${encodeURIComponent(rowId)}`, { headers });
    if (response.status === 404) {
      const now = new Date().toISOString();
      const create = await fetch(base, {
        method: "POST",
        headers,
        body: JSON.stringify({
          rowId,
          data: {
            user_id: account.$id,
            display_name: account.name || "",
            onboarding_status: "pending",
            created_at: now,
            updated_at: now,
          },
          permissions: [`read("user:${account.$id}")`, `update("user:${account.$id}")`],
        }),
      });
      if (!create.ok) return json({ error: "profile_initialization_failed" }, 503);
      const created = await create.json() as ProfileRow;
      return json({
        id: created.$id,
        displayName: created.display_name || "",
        onboardingStatus: created.onboarding_status || "pending",
      });
    }
    if (!response.ok) return json({ error: "profile_read_failed" }, 503);
    const row = await response.json() as ProfileRow;
    if (row.user_id !== account.$id) return json({ error: "profile_ownership_mismatch" }, 403);
    return json({
      id: row.$id,
      displayName: row.display_name || "",
      onboardingStatus: row.onboarding_status || "not_started",
    });
  }

  if (method === "PATCH") {
    const response = await fetch(`${base}/${encodeURIComponent(rowId)}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        data: { ...data, updated_at: new Date().toISOString() },
        permissions: [`read("user:${account.$id}")`, `update("user:${account.$id}")`],
      }),
    });
    if (!response.ok) return json({ error: "profile_update_failed" }, 503);
    const row = await response.json() as ProfileRow;
    if (row.user_id !== account.$id) return json({ error: "profile_ownership_mismatch" }, 403);
    return json({
      id: row.$id,
      displayName: row.display_name || "",
      onboardingStatus: row.onboarding_status || "not_started",
    });
  }

  return json({ error: "method_not_allowed" }, 405);
}


async function brokerTableReady(env: BrokerEnv, tableId?: string): Promise<boolean> {
  if (!tableId || !env.APPWRITE_API_KEY) return false;
  const endpoint = new URL(`${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${encodeURIComponent(tableId)}/rows`);
  endpoint.searchParams.set("queries[]", JSON.stringify({ method: "limit", values: [1] }));
  try {
    const response = await fetch(endpoint, {
      headers: {
        "X-Appwrite-Project": env.APPWRITE_PROJECT_ID,
        "X-Appwrite-Key": env.APPWRITE_API_KEY,
      },
      cache: "no-store",
    });
    return response.ok;
  } catch {
    return false;
  }
}

type BrokerEnv = Env & {
  CTRADER_OAUTH_STATES_TABLE_ID?: string;
  CTRADER_GRANTS_TABLE_ID?: string;
  CTRADER_CLIENT_ID?: string;
  CTRADER_CLIENT_SECRET?: string;
  CTRADER_REDIRECT_URI?: string;
  BROKER_TOKEN_ENCRYPTION_KEY?: string;
  BINANCE_SPOT_CREDENTIALS_TABLE_ID?: string;
  BINANCE_FUTURES_CREDENTIALS_TABLE_ID?: string;
  OKX_CREDENTIALS_TABLE_ID?: string;
  DERIV_CLIENT_ID?: string;
  DERIV_REDIRECT_URI?: string;
  DERIV_OAUTH_STATES_TABLE_ID?: string;
  DERIV_GRANTS_TABLE_ID?: string;
};

function allowedBrokerRedirectOrigin(env: BrokerEnv, candidate: string): string {
  const allowed = env.ALLOWED_ORIGIN.split(",").map(value => value.trim()).filter(Boolean);
  return candidate && allowed.includes(candidate) ? candidate : (allowed[0] || "");
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromB64 = (value: string) => Uint8Array.from(atob(value), (ch) => ch.charCodeAt(0));
const sha256 = async (value: string) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};
async function openCTraderSocket(host: string): Promise<WebSocket> {
  const socket = new WebSocket(`wss://${host}:5036`);
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { socket.close(); reject(new Error("ctrader_socket_timeout")); }, 8000);
    socket.addEventListener("open", () => { clearTimeout(timer); resolve(); }, { once: true });
    socket.addEventListener("error", () => { clearTimeout(timer); reject(new Error("ctrader_socket_error")); }, { once: true });
  });
  return socket;
}

async function sendCTraderJsonMessage(socket: WebSocket, payloadType: number, payload: Record<string, unknown>, expectedType: number): Promise<Record<string, unknown>> {
  const clientMsgId = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const cleanup = () => { clearTimeout(timer); socket.removeEventListener("message", onMessage); socket.removeEventListener("error", onError); socket.removeEventListener("close", onClose); };
    const timer = setTimeout(() => { cleanup(); reject(new Error("ctrader_message_timeout")); }, 8000);
    const onMessage = (event: MessageEvent) => {
      if (typeof event.data !== "string") return;
      let message: { payloadType?: number; payload?: Record<string, unknown>; clientMsgId?: string };
      try { message = JSON.parse(event.data) as typeof message; } catch { return; }
      if (message.payloadType === 2142) { cleanup(); reject(new Error("ctrader_open_api_error")); return; }
      if (message.payloadType === expectedType && (!message.clientMsgId || message.clientMsgId === clientMsgId)) { cleanup(); resolve(message.payload || {}); }
    };
    const onError = () => { cleanup(); reject(new Error("ctrader_socket_error")); };
    const onClose = () => { cleanup(); reject(new Error("ctrader_socket_closed")); };
    socket.addEventListener("message", onMessage);
    socket.addEventListener("error", onError);
    socket.addEventListener("close", onClose);
    socket.send(JSON.stringify({ clientMsgId, payloadType, payload }));
  });
}

async function authenticateCTraderApplication(socket: WebSocket, env: BrokerEnv): Promise<void> {
  if (!env.CTRADER_CLIENT_ID || !env.CTRADER_CLIENT_SECRET) throw new Error("ctrader_app_credentials_missing");
  await sendCTraderJsonMessage(socket, 2100, { clientId: env.CTRADER_CLIENT_ID, clientSecret: env.CTRADER_CLIENT_SECRET }, 2101);
}
async function decryptBrokerToken(value: string, keyText: string): Promise<string> {
  const [version, ivText, cipherText] = value.split(".");
  if (version !== "v1" || !ivText || !cipherText) throw new Error("invalid_encrypted_broker_token");
  const raw = fromB64(keyText);
  if (raw.length !== 32) throw new Error("broker_encryption_key_must_be_32_bytes_base64");
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(ivText) }, key, fromB64(cipherText));
  return new TextDecoder().decode(plain);
}
async function encryptBrokerToken(value: string, keyText: string): Promise<string> {
  const raw = fromB64(keyText);
  if (raw.length !== 32) throw new Error("broker_encryption_key_must_be_32_bytes_base64");
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(value));
  return `v1.${b64(iv)}.${b64(new Uint8Array(cipher))}`;
}
async function appwriteRow(env: BrokerEnv, tableId: string, rowId: string, method: string, data?: Record<string, unknown>) {
  if (!env.APPWRITE_API_KEY) throw new Error("appwrite_server_key_not_configured");
  const base = env.APPWRITE_ENDPOINT.replace(/\/$/, "") + "/tablesdb/" + env.APPWRITE_DATABASE_ID + "/tables/" + tableId + "/rows";
  const response = await fetch(`${base}/${encodeURIComponent(rowId)}`, {
    method,
    headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY, "Content-Type": "application/json" },
    ...(data ? { body: JSON.stringify({ data }) } : {}),
  });
  if (!response.ok) throw new Error(`appwrite_row_${method.toLowerCase()}_failed_${response.status}`);
  return response.status === 204 ? null : await response.json() as Record<string, unknown>;
}
async function binanceSpotAccount(apiKey: string, apiSecret: string): Promise<{ canTrade: boolean; canWithdraw: boolean; accountType?: string }> {
  const params = new URLSearchParams({ timestamp: String(Date.now()), recvWindow: "5000" });
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(apiSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(params.toString())))].map(value => value.toString(16).padStart(2, "0")).join("");
  const response = await fetch("https://api.binance.com/api/v3/account?" + params.toString() + "&signature=" + signature, { headers: { "X-MBX-APIKEY": apiKey } });
  const data = await response.json() as { canTrade?: boolean; canWithdraw?: boolean; accountType?: string };
  if (!response.ok) throw new Error(response.status === 401 ? "binance_invalid_api_credentials" : "binance_account_verification_failed");
  if (data.canTrade !== true) throw new Error("binance_spot_trading_permission_not_enabled");
  if (data.canWithdraw !== false) throw new Error("binance_withdrawal_permission_must_be_disabled");
  return { canTrade: data.canTrade, canWithdraw: data.canWithdraw, accountType: data.accountType };
}
async function okxAccount(apiKey: string, apiSecret: string, passphrase: string): Promise<{ uid: string; accountLevel: string; permissions: string[] }> {
  const signedGet = async (requestPath: string): Promise<{ code?: string; msg?: string; data?: Array<Record<string, unknown>> }> => {
    const timestamp = new Date().toISOString();
    const prehash = timestamp + "GET" + requestPath;
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(apiSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const signature = b64(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(prehash))));
    const response = await fetch("https://www.okx.com" + requestPath, {
      method: "GET",
      headers: {
        "OK-ACCESS-KEY": apiKey,
        "OK-ACCESS-SIGN": signature,
        "OK-ACCESS-TIMESTAMP": timestamp,
        "OK-ACCESS-PASSPHRASE": passphrase,
        "Accept": "application/json",
      },
      cache: "no-store",
    });
    const payload = await response.json().catch(() => ({})) as { code?: string; msg?: string; data?: Array<Record<string, unknown>> };
    if (!response.ok || payload.code !== "0") {
      throw new Error(response.status === 401 || payload.code === "50111" || payload.code === "50113" ? "okx_invalid_api_credentials" : "okx_account_verification_failed");
    }
    return payload;
  };
  const config = await signedGet("/api/v5/account/config");
  const identity = config.data?.[0];
  if (!identity?.uid) throw new Error("okx_account_verification_failed");
  const permissions = String(identity.perm || "").split(",").map(value => value.trim().toLowerCase()).filter(Boolean);
  if (!permissions.includes("read")) throw new Error("okx_read_permission_required");
  if (permissions.includes("trade") || permissions.includes("withdraw")) throw new Error("okx_api_key_must_be_read_only");
  // A second read-only endpoint confirms the key can read the live account balance.
  await signedGet("/api/v5/account/balance");
  return { uid: String(identity.uid), accountLevel: String(identity.acctLv || "unknown"), permissions };
}
async function okxRow(env: BrokerEnv, accountId: string, method: "GET" | "POST" | "PATCH" | "DELETE", data?: Record<string, unknown>) {
  const tableId = env.OKX_CREDENTIALS_TABLE_ID;
  if (!tableId || !env.APPWRITE_API_KEY) throw new Error("okx_not_configured");
  const base = env.APPWRITE_ENDPOINT.replace(/\/$/, "") + "/tablesdb/" + env.APPWRITE_DATABASE_ID + "/tables/" + tableId + "/rows";
  const endpoint = base + "/" + encodeURIComponent(accountId);
  const headers = { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY, "Content-Type": "application/json" };
  if (method === "GET" || method === "DELETE") {
    const response = await fetch(endpoint, { method, headers, cache: "no-store" });
    if (response.status === 404) return null;
    if (!response.ok && response.status !== 204) throw new Error("okx_storage_failed");
    return response.status === 204 ? null : await response.json() as Record<string, unknown>;
  }
  const existing = await fetch(endpoint, { headers, cache: "no-store" });
  const response = await fetch(existing.ok ? endpoint : base, {
    method: existing.ok ? "PATCH" : "POST", headers,
    body: JSON.stringify(existing.ok ? { data, permissions: [] } : { rowId: accountId, data, permissions: [] }),
  });
  if (!response.ok) throw new Error("okx_storage_failed");
  return await response.json() as Record<string, unknown>;
}
async function binanceFuturesAccount(apiKey: string, apiSecret: string): Promise<{ canTrade: boolean; canWithdraw: boolean }> {
  const params = new URLSearchParams({ timestamp: String(Date.now()), recvWindow: "5000" });
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(apiSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(params.toString())))].map(value => value.toString(16).padStart(2, "0")).join("");
  const response = await fetch("https://fapi.binance.com/fapi/v3/account?" + params.toString() + "&signature=" + signature, { headers: { "X-MBX-APIKEY": apiKey } });
  const data = await response.json() as { canTrade?: boolean; canWithdraw?: boolean };
  if (!response.ok) throw new Error(response.status === 401 ? "binance_invalid_api_credentials" : "binance_futures_account_verification_failed");
  if (data.canTrade !== true) throw new Error("binance_futures_trading_permission_not_enabled");
  if (data.canWithdraw !== false) throw new Error("binance_withdrawal_permission_must_be_disabled");
  return { canTrade: true, canWithdraw: false };
}
async function binanceSpotRow(env: BrokerEnv, accountId: string, method: "GET" | "POST" | "PATCH" | "DELETE", data?: Record<string, unknown>) {
  if (!env.BINANCE_SPOT_CREDENTIALS_TABLE_ID || !env.APPWRITE_API_KEY) throw new Error("binance_spot_not_configured");
  const base = env.APPWRITE_ENDPOINT.replace(/\/$/, "") + "/tablesdb/" + env.APPWRITE_DATABASE_ID + "/tables/" + env.BINANCE_SPOT_CREDENTIALS_TABLE_ID + "/rows";
  const endpoint = base + "/" + encodeURIComponent(accountId);
  const headers = { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY, "Content-Type": "application/json" };
  if (method === "GET" || method === "DELETE") {
    const response = await fetch(endpoint, { method, headers });
    if (response.status === 404) return null;
    if (!response.ok && response.status !== 204) throw new Error("binance_spot_storage_failed");
    return response.status === 204 ? null : await response.json() as Record<string, unknown>;
  }
  const existing = await fetch(endpoint, { headers });
  const response = await fetch(existing.ok ? endpoint : base, { method: existing.ok ? "PATCH" : "POST", headers, body: JSON.stringify(existing.ok ? { data, permissions: [] } : { rowId: accountId, data, permissions: [] }) });
  if (!response.ok) throw new Error("binance_spot_storage_failed");
  return await response.json() as Record<string, unknown>;
}
function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function derivApi(token: string, path: string, init: RequestInit = {}) {
  const response = await fetch(`https://api.derivws.com${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...init.headers },
  });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new Error(response.status === 401 ? "deriv_authorization_expired" : response.status === 403 ? "deriv_permission_denied" : "deriv_api_request_failed");
  return payload;
}
async function derivRow(env: BrokerEnv, tableId: string, rowId: string, method: "GET" | "POST" | "PATCH" | "DELETE", data?: Record<string, unknown>) {
  if (!env.APPWRITE_API_KEY) throw new Error("appwrite_server_key_not_configured");
  const base = env.APPWRITE_ENDPOINT.replace(/\/$/, "") + "/tablesdb/" + env.APPWRITE_DATABASE_ID + "/tables/" + tableId + "/rows";
  const endpoint = `${base}/${encodeURIComponent(rowId)}`;
  const headers = { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY, "Content-Type": "application/json" };
  if (method === "GET" || method === "DELETE") {
    const response = await fetch(endpoint, { method, headers });
    if (response.status === 404) return null;
    if (!response.ok && response.status !== 204) throw new Error("deriv_storage_failed");
    return response.status === 204 ? null : await response.json() as Record<string, unknown>;
  }
  const existing = await fetch(endpoint, { headers });
  const response = await fetch(existing.ok ? endpoint : base, {
    method: existing.ok ? "PATCH" : "POST", headers,
    body: JSON.stringify(existing.ok ? { data, permissions: [] } : { rowId, data, permissions: [] }),
  });
  if (!response.ok) throw new Error("deriv_storage_failed");
  return await response.json() as Record<string, unknown>;
}
async function startDerivOAuth(env: BrokerEnv, account: AppwriteAccount, redirectPath: string, requestOrigin: string) {
  const { DERIV_CLIENT_ID, DERIV_REDIRECT_URI, DERIV_OAUTH_STATES_TABLE_ID, BROKER_TOKEN_ENCRYPTION_KEY } = env;
  if (!DERIV_CLIENT_ID || !DERIV_REDIRECT_URI || !DERIV_OAUTH_STATES_TABLE_ID || !BROKER_TOKEN_ENCRYPTION_KEY || !env.APPWRITE_API_KEY) throw new Error("deriv_oauth_not_configured");
  const safePath = redirectPath.startsWith("/") && !redirectPath.startsWith("//") ? redirectPath : "/";
  const redirectOrigin = allowedBrokerRedirectOrigin(env, requestOrigin);
  if (!redirectOrigin) throw new Error("broker_redirect_origin_not_configured");
  const state = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(64)));
  const challenge = base64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  const stateId = crypto.randomUUID().replace(/-/g, "");
  const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
  await derivRow(env, DERIV_OAUTH_STATES_TABLE_ID, stateId, "POST", {
    state_hash: await sha256(state), user_id: account.$id,
    encrypted_code_verifier: await encryptBrokerToken(verifier, BROKER_TOKEN_ENCRYPTION_KEY),
    redirect_path: safePath, redirect_origin: redirectOrigin, expires_at: expiresAt,
  });
  const authorize = new URL("https://auth.deriv.com/oauth2/auth");
  authorize.search = new URLSearchParams({
    response_type: "code", client_id: DERIV_CLIENT_ID, redirect_uri: DERIV_REDIRECT_URI,
    scope: "trade", state, code_challenge: challenge, code_challenge_method: "S256",
  }).toString();
  return { authorizationUrl: authorize.toString(), expiresAt };
}
async function handleDerivCallback(request: Request, env: BrokerEnv): Promise<Response> {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") || "";
  const code = url.searchParams.get("code") || "";
  const configured = env as BrokerEnv;
  const { DERIV_CLIENT_ID, DERIV_REDIRECT_URI, DERIV_OAUTH_STATES_TABLE_ID, DERIV_GRANTS_TABLE_ID, BROKER_TOKEN_ENCRYPTION_KEY } = configured;
  if (url.searchParams.has("error")) return json({ error: "deriv_authorization_denied" }, 400);
  if (!state || state.length > 256 || !code || code.length > 2048) return json({ error: "invalid_deriv_oauth_response" }, 400);
  if (!DERIV_CLIENT_ID || !DERIV_REDIRECT_URI || !DERIV_OAUTH_STATES_TABLE_ID || !DERIV_GRANTS_TABLE_ID || !BROKER_TOKEN_ENCRYPTION_KEY || !configured.APPWRITE_API_KEY) return json({ error: "deriv_oauth_not_configured" }, 503);
  const queryUrl = new URL(configured.APPWRITE_ENDPOINT.replace(/\/$/, "") + "/tablesdb/" + configured.APPWRITE_DATABASE_ID + "/tables/" + DERIV_OAUTH_STATES_TABLE_ID + "/rows");
  queryUrl.searchParams.set("queries[]", JSON.stringify({ method: "equal", column: "state_hash", values: [await sha256(state)] }));
  const lookup = await fetch(queryUrl, { headers: { "X-Appwrite-Project": configured.APPWRITE_PROJECT_ID, "X-Appwrite-Key": configured.APPWRITE_API_KEY } });
  if (!lookup.ok) return json({ error: "deriv_state_lookup_failed" }, 503);
  const found = await lookup.json() as { rows?: Array<{ $id: string; user_id: string; encrypted_code_verifier: string; redirect_path?: string; redirect_origin?: string; expires_at: string }> };
  const row = found.rows?.[0];
  if (!row || Date.parse(row.expires_at) <= Date.now()) return json({ error: "deriv_oauth_state_expired_or_used" }, 400);
  await derivRow(configured, DERIV_OAUTH_STATES_TABLE_ID, row.$id, "DELETE");
  const verifier = await decryptBrokerToken(row.encrypted_code_verifier, BROKER_TOKEN_ENCRYPTION_KEY);
  const tokenResponse = await fetch("https://auth.deriv.com/oauth2/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", client_id: DERIV_CLIENT_ID, code, code_verifier: verifier, redirect_uri: DERIV_REDIRECT_URI }),
  });
  const tokenData = await tokenResponse.json() as { access_token?: string; expires_in?: number };
  if (!tokenResponse.ok || !tokenData.access_token || !Number.isFinite(tokenData.expires_in)) return json({ error: "deriv_token_exchange_failed" }, 502);
  const encrypted = await encryptBrokerToken(tokenData.access_token, BROKER_TOKEN_ENCRYPTION_KEY);
  const accountsResponse = await derivApi(tokenData.access_token, "/trading/v1/options/accounts");
  const raw = (accountsResponse.data && typeof accountsResponse.data === "object" ? (accountsResponse.data as Record<string, unknown>).accounts : accountsResponse.accounts);
  const accounts = Array.isArray(raw) ? raw.filter((item): item is Record<string, unknown> => !!item && typeof item === "object").map(item => ({
    accountId: String(item.account_id ?? item.id ?? ""), accountType: String(item.account_type ?? item.type ?? "unknown"),
    currency: String(item.currency ?? ""), isDemo: String(item.account_type ?? item.type ?? "").toLowerCase().includes("demo"),
  })).filter(item => /^[A-Za-z0-9_-]{1,64}$/.test(item.accountId)) : [];
  const grantId = row.user_id.replace(/-/g, "").slice(0, 32);
  await derivRow(configured, DERIV_GRANTS_TABLE_ID, grantId, "POST", {
    user_id: row.user_id, encrypted_access_token: encrypted,
    token_expires_at: new Date(Date.now() + Number(tokenData.expires_in) * 1000).toISOString(),
    accounts_json: JSON.stringify(accounts), selected_account_id: "", status: "connected",
  });
  const safePath = row.redirect_path?.startsWith("/") && !row.redirect_path.startsWith("//") ? row.redirect_path : "/";
  const redirectOrigin = allowedBrokerRedirectOrigin(configured, row.redirect_origin || "");
  if (!redirectOrigin) return json({ error: "broker_redirect_origin_not_configured" }, 503);
  const destination = new URL(safePath, redirectOrigin);
  destination.searchParams.set("deriv", "connected");
  return Response.redirect(destination.toString(), 302);
}
async function startCTraderOAuth(env: BrokerEnv, account: AppwriteAccount, redirectPath: string, requestOrigin: string) {
  const { CTRADER_CLIENT_ID, CTRADER_REDIRECT_URI, CTRADER_OAUTH_STATES_TABLE_ID } = env;
  if (!CTRADER_CLIENT_ID || !CTRADER_REDIRECT_URI || !CTRADER_OAUTH_STATES_TABLE_ID) {
    throw new Error("ctrader_oauth_not_configured");
  }
  const safePath = redirectPath.startsWith("/") && !redirectPath.startsWith("//") ? redirectPath : "/";
  const redirectOrigin = allowedBrokerRedirectOrigin(env, requestOrigin);
  if (!redirectOrigin) throw new Error("broker_redirect_origin_not_configured");
  const state = `${crypto.randomUUID()}.${crypto.randomUUID()}`;
  const stateId = crypto.randomUUID().replace(/-/g, "");
  const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
  const base = env.APPWRITE_ENDPOINT.replace(/\/$/, "") + "/tablesdb/" + env.APPWRITE_DATABASE_ID + "/tables/" + CTRADER_OAUTH_STATES_TABLE_ID + "/rows";
  const response = await fetch(base, {
    method: "POST",
    headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY!, "Content-Type": "application/json" },
    body: JSON.stringify({
      rowId: stateId,
      data: { state_hash: await sha256(state), user_id: account.$id, redirect_path: safePath, redirect_origin: redirectOrigin, expires_at: expiresAt, consumed_at: "" },
    }),
  });
  if (!response.ok) throw new Error("ctrader_oauth_state_create_failed");
  const authorize = new URL("https://id.ctrader.com/my/settings/openapi/grantingaccess/");
  authorize.search = new URLSearchParams({ client_id: CTRADER_CLIENT_ID, redirect_uri: CTRADER_REDIRECT_URI, scope: "trading", product: "web", state }).toString();
  return { authorizationUrl: authorize.toString(), expiresAt };
}
async function handleCTraderCallback(request: Request, env: BrokerEnv): Promise<Response> {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") || "";
  const code = url.searchParams.get("code") || "";
  if (!state || state.length > 256 || code.length > 2048) return json({ error: "invalid_oauth_response" }, 400);
  if (url.searchParams.has("error")) return json({ error: "ctrader_authorization_denied" }, 400);
  const { CTRADER_OAUTH_STATES_TABLE_ID, CTRADER_GRANTS_TABLE_ID, CTRADER_CLIENT_ID, CTRADER_CLIENT_SECRET, CTRADER_REDIRECT_URI, BROKER_TOKEN_ENCRYPTION_KEY } = env;
  if (!CTRADER_OAUTH_STATES_TABLE_ID || !CTRADER_GRANTS_TABLE_ID || !CTRADER_CLIENT_ID || !CTRADER_CLIENT_SECRET || !CTRADER_REDIRECT_URI || !BROKER_TOKEN_ENCRYPTION_KEY) {
    return json({ error: "ctrader_integration_not_configured" }, 503);
  }
  const stateHash = await sha256(state);
  const queryUrl = new URL(`${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${CTRADER_OAUTH_STATES_TABLE_ID}/rows`);
  queryUrl.searchParams.set("queries[]", JSON.stringify({ method: "equal", column: "state_hash", values: [stateHash] }));
  const lookup = await fetch(queryUrl, { headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY! } });
  if (!lookup.ok) return json({ error: "oauth_state_lookup_failed" }, 503);
  const payload = await lookup.json() as { rows?: Array<{ $id: string; user_id: string; redirect_path?: string; redirect_origin?: string; expires_at: string; consumed_at?: string }> };
  const row = payload.rows?.[0];
  if (!row || row.consumed_at || Date.parse(row.expires_at) <= Date.now()) return json({ error: "oauth_state_expired_or_used" }, 400);
  try {
    // Deleting the state row is an atomic one-time consume: concurrent callbacks cannot both proceed.
    await appwriteRow(env, CTRADER_OAUTH_STATES_TABLE_ID, row.$id, "DELETE");
  } catch {
    return json({ error: "oauth_state_expired_or_used" }, 400);
  }
  const tokenUrl = new URL("https://openapi.ctrader.com/apps/token");
  tokenUrl.search = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: CTRADER_REDIRECT_URI, client_id: CTRADER_CLIENT_ID, client_secret: CTRADER_CLIENT_SECRET }).toString();
  const tokenResponse = await fetch(tokenUrl, { headers: { Accept: "application/json" } });
  if (!tokenResponse.ok) return json({ error: "ctrader_token_exchange_failed" }, 502);
  const token = await tokenResponse.json() as { accessToken?: string; refreshToken?: string; expiresIn?: number; errorCode?: string };
  if (!token.accessToken || !token.refreshToken || token.errorCode) return json({ error: "ctrader_invalid_token_response" }, 502);
  const [access, refresh] = await Promise.all([
    encryptBrokerToken(token.accessToken, BROKER_TOKEN_ENCRYPTION_KEY),
    encryptBrokerToken(token.refreshToken, BROKER_TOKEN_ENCRYPTION_KEY),
  ]);
  const grantId = row.user_id.replace(/-/g, "").slice(0, 32);
  const base = env.APPWRITE_ENDPOINT.replace(/\/$/, "") + "/tablesdb/" + env.APPWRITE_DATABASE_ID + "/tables/" + CTRADER_GRANTS_TABLE_ID + "/rows";
  const grantData = { user_id: row.user_id, encrypted_access_token: access, encrypted_refresh_token: refresh, token_expires_at: new Date(Date.now() + Math.max(60, Math.min(Number(token.expiresIn) || 3600, 31536000)) * 1000).toISOString(), granted_scopes: "trading", status: "account_discovery_pending" };
  const existingGrant = await fetch(`${base}/${encodeURIComponent(grantId)}`, { headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY! } });
  const save = await fetch(existingGrant.ok ? `${base}/${encodeURIComponent(grantId)}` : base, {
    method: existingGrant.ok ? "PATCH" : "POST",
    headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY!, "Content-Type": "application/json" },
    body: JSON.stringify(existingGrant.ok
      ? { data: grantData, permissions: [] }
      : { rowId: grantId, data: grantData, permissions: [] }),
  });
  if (!save.ok) return json({ error: "ctrader_secure_grant_storage_failed" }, 503);
  const safePath = row.redirect_path?.startsWith("/") && !row.redirect_path.startsWith("//") ? row.redirect_path : "/";
  const redirectOrigin = allowedBrokerRedirectOrigin(env, row.redirect_origin || "");
  if (!redirectOrigin) return json({ error: "broker_redirect_origin_not_configured" }, 503);
  const destination = new URL(safePath, redirectOrigin);
  destination.searchParams.set("ctrader", "connected");
  return Response.redirect(destination.toString(), 302);
}


type AcademyLessonRow = { $id: string; title?: string; summary?: string; objective?: string; steps_json?: string; narration?: string; category?: string; status?: string; created_at?: string; updated_at?: string };
function academyTableUrl(env: Env, tableId: string): string {
  return `${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${tableId}/rows`;
}
async function academyListRows(env: Env, tableId: string, queries: Array<Record<string, unknown>>): Promise<Array<Record<string, unknown>>> {
  const url = new URL(academyTableUrl(env, tableId));
  for (const query of queries) url.searchParams.append("queries[]", JSON.stringify(query));
  const response = await fetch(url, { headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY! }, cache: "no-store" });
  if (!response.ok) throw new Error(`academy_list_failed_${response.status}`);
  const result = await response.json() as { rows?: Array<Record<string, unknown>> };
  return result.rows || [];
}
async function academyGetRow(env: Env, tableId: string, rowId: string): Promise<Record<string, unknown> | null> {
  const response = await fetch(academyTableUrl(env, tableId) + "/" + encodeURIComponent(rowId), {
    headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY! },
    cache: "no-store",
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("academy_read_failed_" + response.status);
  return await response.json() as Record<string, unknown>;
}
async function academyCreateRow(env: Env, tableId: string, data: Record<string, unknown>): Promise<Record<string, unknown>> {
  const response = await fetch(academyTableUrl(env, tableId), {
    method: "POST",
    headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY!, "Content-Type": "application/json" },
    body: JSON.stringify({ rowId: crypto.randomUUID().replace(/-/g, ""), data, permissions: [] }),
  });
  if (!response.ok) throw new Error(`academy_create_failed_${response.status}`);
  return await response.json() as Record<string, unknown>;
}
async function academyUpdateRow(env: Env, tableId: string, rowId: string, data: Record<string, unknown>): Promise<Record<string, unknown>> {
  const response = await fetch(`${academyTableUrl(env, tableId)}/${encodeURIComponent(rowId)}`, {
    method: "PATCH",
    headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY!, "Content-Type": "application/json" },
    body: JSON.stringify({ data, permissions: [] }),
  });
  if (!response.ok) throw new Error(`academy_update_failed_${response.status}`);
  return await response.json() as Record<string, unknown>;
}
function academyLessonPayload(row: AcademyLessonRow) {
  let steps: string[] = [];
  try { const parsed = JSON.parse(row.steps_json || "[]"); if (Array.isArray(parsed)) steps = parsed.filter((v): v is string => typeof v === "string").slice(0, 20); } catch { /* malformed stored lesson is returned without steps */ }
  return { id: row.$id, title: row.title || "Untitled lesson", summary: row.summary || "", objective: row.objective || "", steps, narration: row.narration || "", category: row.category || "General", status: row.status || "draft", updatedAt: row.updated_at || row.created_at || null };
}

type PersonalAIMessage = { role: "system" | "user" | "assistant"; content: string };
type PersonalAISource = { title: string; url: string };
async function callGemini(env: Env, messages: PersonalAIMessage[]): Promise<{ answer: string; model: string; sources: PersonalAISource[] }> {
  if (!env.GEMINI_API_KEY) throw new Error("personal_ai_not_configured");
  const model = env.GEMINI_MODEL || "gemini-4-hydrogen";
  const system = messages.find(message => message.role === "system")?.content || "";
  const conversation = messages.filter(message => message.role !== "system")
    .map(message => `${message.role === "assistant" ? "SuperTech AI" : "Member"}: ${message.content}`)
    .join("\n\n");
  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": env.GEMINI_API_KEY,
      "Api-Revision": "2026-05-20",
    },
    signal: AbortSignal.timeout(55_000),
    body: JSON.stringify({
      model,
      system_instruction: system,
      input: conversation,
      store: false,
      tools: [
        ...(env.GEMINI_ENABLE_GOOGLE_SEARCH === "true" ? [{ type: "google_search" }] : []),
        { type: "url_context" },
        { type: "code_execution" },
      ],
    }),
  });
  if (!response.ok) {
    console.error("Personal AI Gemini Interactions request failed:", response.status);
    const code = response.status === 401 || response.status === 403 ? "personal_ai_provider_auth_failed"
      : response.status === 404 ? "personal_ai_model_unavailable"
      : response.status === 429 ? "personal_ai_quota_or_rate_limit"
      : response.status === 400 ? "personal_ai_request_rejected"
      : "personal_ai_upstream_unavailable";
    throw new Error(code);
  }
  const result = await response.json() as {
    status?: string;
    output_text?: string;
    steps?: Array<{
      type?: string;
      content?: Array<{
        type?: string;
        text?: string;
        annotations?: Array<{ type?: string; title?: string; url?: string; uri?: string }>;
      }>;
    }>;
  };
  if (result.status && result.status !== "completed") throw new Error("personal_ai_incomplete_response");
  const outputBlocks = (result.steps || []).filter(step => step.type === "model_output").flatMap(step => step.content || []);
  const answer = (result.output_text || outputBlocks.filter(block => block.type === "text").map(block => block.text || "").join("\n").trim()).trim();
  if (!answer) throw new Error("personal_ai_empty_response");
  const sources: PersonalAISource[] = [];
  const seen = new Set<string>();
  for (const block of outputBlocks) {
    for (const annotation of block.annotations || []) {
      const url = annotation.url || annotation.uri || "";
      if (annotation.type === "url_citation" && /^https:\/\//i.test(url) && !seen.has(url)) {
        seen.add(url);
        sources.push({ title: String(annotation.title || url).slice(0, 160), url });
      }
    }
  }
  return { answer, model, sources: sources.slice(0, 12) };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get("origin") || "";
    const allowedOrigins = env.ALLOWED_ORIGIN.split(",").map(value => value.trim()).filter(Boolean);
    const originAllowed = Boolean(origin && allowedOrigins.includes(origin));
    const cors = corsHeaders(origin, env.ALLOWED_ORIGIN);

    if (origin && !originAllowed) return json({ error: "origin_not_allowed" }, 403);

    if (request.method === "OPTIONS") {
      if (!originAllowed) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);
    const companyPaymentAddressResponse = await handleCompanyPaymentAddress(request, env, cors);
    if (companyPaymentAddressResponse) return companyPaymentAddressResponse;
    if (url.pathname === "/api/news-intelligence" && request.method === "GET") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "sign_in_required", detail: "Please sign in again to view News Intelligence." }, 401, cors);
        const approved = await isApprovedMember(account, env);
        if (!approved) return json({ error: "approved_membership_required", detail: "An approved membership is required to view News Intelligence." }, 403, cors);
        return handleNewsIntelligence(request, env, cors);
      } catch (error) {
        const detail = error instanceof Error ? error.message : "membership_status_unavailable";
        return json({ error: "membership_verification_unavailable", detail }, 503, cors);
      }
    }

    if (url.pathname === "/api/health" && request.method === "GET") {
      return json({
        ok: true,
        service: "supertechai-independent-api",
        backend: "appwrite",
        identityReady: true,
        memberProfilesReady: databaseReady(env),
      }, 200, cors);
    }

    if (url.pathname === "/api/me" && request.method === "GET") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        return json({
          id: account.$id,
          email: account.email,
          name: account.name || "",
          emailVerified: account.emailVerification,
        }, 200, cors);
      } catch {
        return json({ error: "identity_service_unavailable" }, 503, cors);
      }
    }


    if (url.pathname.startsWith("/api/academy/") && ["GET", "POST", "PUT", "PATCH"].includes(request.method)) {
      try {
        let academyRequest = request;
        if (url.pathname.endsWith("/stream") && !request.headers.get("authorization")) {
          const playbackJwt = url.searchParams.get("jwt");
          if (playbackJwt) { const playbackHeaders = new Headers(request.headers); playbackHeaders.set("Authorization", "Bearer " + playbackJwt); academyRequest = new Request(request, { headers: playbackHeaders }); }
        }
        const account = await authenticate(academyRequest, env);
        if (!account) return json({ error: "sign_in_required" }, 401, cors);
        if (!(await isApprovedMember(account, env))) return json({ error: "approved_membership_required" }, 403, cors);
        if (!env.APPWRITE_API_KEY || !env.ACADEMY_LESSONS_TABLE_ID || !env.ACADEMY_DISCUSSIONS_TABLE_ID || !env.ACADEMY_PROGRESS_TABLE_ID) {
          return json({ error: "academy_backend_not_configured", detail: "Academy cloud services are being prepared. Please try again later." }, 503, cors);
        }
        const admin = isConfiguredAdmin(account, env);
        if (url.pathname.startsWith("/api/academy/videos/") || url.pathname === "/api/academy/videos") {
          if (!env.ACADEMY_VIDEOS_TABLE_ID || !env.ACADEMY_VIDEO_BUCKET_ID) return json({ error: "academy_video_service_not_configured" }, 503, cors);
        }
        if (url.pathname === "/api/academy/videos" && request.method === "GET") {
          if (!env.ACADEMY_VIDEOS_TABLE_ID) return json({ error: "academy_video_service_not_configured" }, 503, cors);
          const includeDrafts = admin && url.searchParams.get("includeDrafts") === "1";
          const rows = await academyListRows(env, env.ACADEMY_VIDEOS_TABLE_ID, [
            ...(includeDrafts ? [] : [{ method: "equal", attribute: "status", values: ["published"] }]),
            { method: "orderDesc", attribute: "created_at" },
            { method: "limit", values: [100] },
          ]);
          return json({ videos: rows.map(row => ({
            id: row.$id, lessonId: row.lesson_id, title: row.title || "Academy video",
            description: row.description || "", category: row.category || "General", status: row.status || "published",
            durationSeconds: Number(row.duration_seconds) || null,
            streamUrl: "/api/academy/videos/" + encodeURIComponent(String(row.$id)) + "/stream",
          })) }, 200, cors);
        }
        const videoStreamMatch = url.pathname.match(/^\/api\/academy\/videos\/([A-Za-z0-9_-]{1,36})\/stream$/);
        if (videoStreamMatch && request.method === "GET") {
          if (!env.ACADEMY_VIDEOS_TABLE_ID || !env.ACADEMY_VIDEO_BUCKET_ID) return json({ error: "academy_video_service_not_configured" }, 503, cors);
          const video = await academyGetRow(env, env.ACADEMY_VIDEOS_TABLE_ID, videoStreamMatch[1]);
          if (!video || video.status !== "published" || !video.storage_file_id) return json({ error: "published_video_not_found" }, 404, cors);
          const storageUrl = env.APPWRITE_ENDPOINT.replace(/\/$/, "") + "/storage/buckets/" + encodeURIComponent(env.ACADEMY_VIDEO_BUCKET_ID) + "/files/" + encodeURIComponent(String(video.storage_file_id)) + "/download";
          const headers = new Headers({ "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY! });
          const range = request.headers.get("range");
          if (range) headers.set("Range", range);
          const asset = await fetch(storageUrl, { headers });
          if (!asset.ok && asset.status !== 206) return json({ error: "academy_video_unavailable" }, asset.status === 404 ? 404 : 503, cors);
          const responseHeaders = new Headers(cors);
          responseHeaders.set("Content-Type", String(video.mime_type || "video/mp4"));
          responseHeaders.set("Cache-Control", "private, no-store");
          responseHeaders.set("Accept-Ranges", "bytes");
          for (const key of ["content-length", "content-range"]) {
            const value = asset.headers.get(key);
            if (value) responseHeaders.set(key, value);
          }
          return new Response(asset.body, { status: asset.status, headers: responseHeaders });
        }
        if (url.pathname === "/api/academy/videos/upload" && request.method === "POST") {
          if (!admin) return json({ error: "admin_required" }, 403, cors);
          if (!env.ACADEMY_VIDEOS_TABLE_ID || !env.ACADEMY_VIDEO_BUCKET_ID) return json({ error: "academy_video_service_not_configured" }, 503, cors);
          const contentLength = Number(request.headers.get("content-length") || 0);
          if (contentLength > 51 * 1024 * 1024) return json({ error: "video_too_large", maxBytes: 50 * 1024 * 1024 }, 413, cors);
          const form = await request.formData().catch(() => null);
          const file = form?.get("file");
          const lessonId = String(form?.get("lessonId") || "").trim();
          const title = String(form?.get("title") || "").trim().slice(0, 180);
          const description = String(form?.get("description") || "").trim().slice(0, 700);
          const category = String(form?.get("category") || "Trading education").trim().slice(0, 80);
          if (!(file instanceof File) || file.size < 1 || file.size > 50 * 1024 * 1024) return json({ error: "valid_video_file_required" }, 400, cors);
          if (file.type !== "video/mp4" || !file.name.toLowerCase().endsWith(".mp4")) return json({ error: "mp4_video_required" }, 400, cors);
          if (!/^[A-Za-z0-9_-]{1,36}$/.test(lessonId) || !title) return json({ error: "video_title_and_lesson_required" }, 400, cors);
          const lesson = await academyGetRow(env, env.ACADEMY_LESSONS_TABLE_ID, lessonId);
          if (!lesson) return json({ error: "academy_lesson_not_found" }, 404, cors);
          const fileId = crypto.randomUUID();
          const storageUrl = env.APPWRITE_ENDPOINT.replace(/\/$/, "") + "/storage/buckets/" + encodeURIComponent(env.ACADEMY_VIDEO_BUCKET_ID) + "/files";
          const chunkSize = 5 * 1024 * 1024;
          let storageResponse: Response | null = null;
          for (let offset = 0; offset < file.size; offset += chunkSize) {
            const end = Math.min(offset + chunkSize, file.size);
            const chunkForm = new FormData();
            if (offset === 0) chunkForm.append("fileId", fileId);
            chunkForm.append("permissions", JSON.stringify([]));
            chunkForm.append("file", file.slice(offset, end, "video/mp4"), file.name);
            const chunkHeaders: Record<string, string> = {
              "X-Appwrite-Project": env.APPWRITE_PROJECT_ID,
              "X-Appwrite-Key": env.APPWRITE_API_KEY!,
              "Content-Range": "bytes " + offset + "-" + (end - 1) + "/" + file.size,
            };
            if (offset > 0) chunkHeaders["X-Appwrite-ID"] = fileId;
            storageResponse = await fetch(storageUrl, { method: "POST", headers: chunkHeaders, body: chunkForm });
            if (!storageResponse.ok) {
              await fetch(storageUrl + "/" + encodeURIComponent(fileId), { method: "DELETE", headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY! } }).catch(() => undefined);
              return json({ error: "academy_video_upload_failed", detail: "Appwrite could not store this video chunk (" + storageResponse.status + ")." }, 502, cors);
            }
          }
          if (!storageResponse) return json({ error: "academy_video_upload_failed" }, 502, cors);
          const now = new Date().toISOString();
          try {
            const row = await academyCreateRow(env, env.ACADEMY_VIDEOS_TABLE_ID, { lesson_id: lessonId, title, description, category, status: "draft", storage_file_id: fileId, mime_type: "video/mp4", size_bytes: file.size, created_by: account.$id, created_at: now });
            return json({ video: { id: row.$id, lessonId, title, description, category, status: "draft", durationSeconds: null, streamUrl: "/api/academy/videos/" + encodeURIComponent(String(row.$id)) + "/stream" } }, 201, cors);
          } catch (error) {
            await fetch(storageUrl + "/" + encodeURIComponent(fileId), { method: "DELETE", headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY! } }).catch(() => undefined);
            throw error;
          }
        }
        if (url.pathname === "/api/academy/videos/publish" && request.method === "POST") {
          if (!admin) return json({ error: "admin_required" }, 403, cors);
          const body = await request.json().catch(() => null) as { videoId?: unknown } | null;
          const videoId = String(body?.videoId || "").trim();
          if (!/^[A-Za-z0-9_-]{1,36}$/.test(videoId)) return json({ error: "invalid_video_id" }, 400, cors);
          const video = await academyGetRow(env, env.ACADEMY_VIDEOS_TABLE_ID, videoId);
          if (!video || !video.storage_file_id) return json({ error: "academy_video_not_found" }, 404, cors);
          const row = await academyUpdateRow(env, env.ACADEMY_VIDEOS_TABLE_ID, videoId, { status: "published", published_at: new Date().toISOString() });
          return json({ video: { id: row.$id, lessonId: row.lesson_id, title: row.title, description: row.description || "", category: row.category || "General", status: "published", durationSeconds: Number(row.duration_seconds) || null, streamUrl: "/api/academy/videos/" + encodeURIComponent(String(row.$id)) + "/stream" } }, 200, cors);
        }
        if (url.pathname === "/api/academy/lessons" && request.method === "GET") {
          const rows = await academyListRows(env, env.ACADEMY_LESSONS_TABLE_ID, [
            { method: "equal", attribute: "status", values: ["published"] },
            { method: "orderDesc", attribute: "updated_at" },
            { method: "limit", values: [100] },
          ]);
          return json({ lessons: rows.map(row => academyLessonPayload(row as AcademyLessonRow)) }, 200, cors);
        }
        if (url.pathname === "/api/academy/lessons/generate" && request.method === "POST") {
          if (!admin) return json({ error: "admin_required" }, 403, cors);
          if (!env.OPENAI_API_KEY) return json({ error: "academy_ai_not_configured" }, 503, cors);
          const body = await request.json().catch(() => null) as { topic?: unknown; category?: unknown } | null;
          const topic = String(body?.topic || "").trim().slice(0, 180);
          const category = String(body?.category || "Trading education").trim().slice(0, 60);
          if (topic.length < 3) return json({ error: "lesson_topic_required" }, 400, cors);
          const ai = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST", headers: { Authorization: "Bearer " + env.OPENAI_API_KEY, "Content-Type": "application/json" },
            body: JSON.stringify({ model: env.PERSONAL_AI_MODEL || "gpt-4.1-mini", temperature: 0.4, max_tokens: 1000,
              response_format: { type: "json_object" },
              messages: [
                { role: "system", content: "Create one accurate beginner-friendly financial education lesson. Return JSON only with title, summary, objective, steps (array of 3-7 concise strings), narration. Do not promise profits, fabricate platform features, or give personalized financial advice." },
                { role: "user", content: "Create a lesson about: " + topic },
              ],
            }),
          });
          if (!ai.ok) return json({ error: "academy_generation_failed" }, 502, cors);
          const generated = await ai.json() as { choices?: Array<{ message?: { content?: string } }> };
          let lesson: Record<string, unknown>;
          try { lesson = JSON.parse(generated.choices?.[0]?.message?.content || "{}"); } catch { return json({ error: "academy_generation_invalid_response" }, 502, cors); }
          const title = String(lesson.title || "").slice(0, 120);
          const summary = String(lesson.summary || "").slice(0, 400);
          const objective = String(lesson.objective || "").slice(0, 500);
          const steps = Array.isArray(lesson.steps) ? lesson.steps.filter(v => typeof v === "string").slice(0, 7).map(v => String(v).slice(0, 500)) : [];
          const narration = String(lesson.narration || "").slice(0, 4000);
          if (!title || !summary || !objective || steps.length < 3 || !narration) return json({ error: "academy_generation_incomplete" }, 502, cors);
          const now = new Date().toISOString();
          const row = await academyCreateRow(env, env.ACADEMY_LESSONS_TABLE_ID, { title, summary, objective, steps_json: JSON.stringify(steps), narration, category, status: "draft", created_by: account.$id, created_at: now, updated_at: now });
          return json({ lesson: academyLessonPayload(row as AcademyLessonRow) }, 201, cors);
        }
        if (url.pathname === "/api/academy/lessons/publish" && request.method === "POST") {
          if (!admin) return json({ error: "admin_required" }, 403, cors);
          const body = await request.json().catch(() => null) as { lessonId?: unknown } | null;
          const lessonId = String(body?.lessonId || "").trim();
          if (!/^[a-zA-Z0-9]{1,36}$/.test(lessonId)) return json({ error: "invalid_lesson_id" }, 400, cors);
          const row = await academyUpdateRow(env, env.ACADEMY_LESSONS_TABLE_ID, lessonId, { status: "published", updated_at: new Date().toISOString(), published_by: account.$id });
          return json({ lesson: academyLessonPayload(row as AcademyLessonRow) }, 200, cors);
        }
        if (url.pathname === "/api/academy/progress" && request.method === "GET") {
          const rows = await academyListRows(env, env.ACADEMY_PROGRESS_TABLE_ID, [
            { method: "equal", attribute: "user_id", values: [account.$id] },
            { method: "limit", values: [1] },
          ]);
          let completedIds: string[] = [];
          try { const parsed = JSON.parse(String(rows[0]?.completed_json || "[]")); if (Array.isArray(parsed)) completedIds = parsed.filter((value): value is string => typeof value === "string").slice(0, 500); } catch { /* malformed progress is treated as empty */ }
          return json({ completedIds, updatedAt: rows[0]?.updated_at || null }, 200, cors);
        }
        if (url.pathname === "/api/academy/progress" && request.method === "PUT") {
          const body = await request.json().catch(() => null) as { completedIds?: unknown } | null;
          if (!Array.isArray(body?.completedIds) || body.completedIds.length > 500) return json({ error: "invalid_academy_progress" }, 400, cors);
          const requested = [...new Set(body.completedIds.filter((value): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,36}$/.test(value)))];
          const published = await academyListRows(env, env.ACADEMY_LESSONS_TABLE_ID, [{ method: "equal", attribute: "status", values: ["published"] }, { method: "limit", values: [100] }]);
          const publishedIds = new Set(published.map(row => String(row.$id)));
          const completedIds = requested.filter(id => publishedIds.has(id));
          const now = new Date().toISOString();
          const rows = await academyListRows(env, env.ACADEMY_PROGRESS_TABLE_ID, [{ method: "equal", attribute: "user_id", values: [account.$id] }, { method: "limit", values: [1] }]);
          const data = { user_id: account.$id, completed_json: JSON.stringify(completedIds), updated_at: now };
          if (rows[0]?.$id) await academyUpdateRow(env, env.ACADEMY_PROGRESS_TABLE_ID, String(rows[0].$id), data);
          else await academyCreateRow(env, env.ACADEMY_PROGRESS_TABLE_ID, data);
          return json({ completedIds, updatedAt: now }, 200, cors);
        }
        if (url.pathname === "/api/academy/discussions" && request.method === "GET") {
          const lessonId = String(url.searchParams.get("lessonId") || "").slice(0, 36);
          const queries: Array<Record<string, unknown>> = [{ method: "orderAsc", attribute: "created_at" }, { method: "limit", values: [100] }];
          if (!admin) queries.unshift({ method: "equal", attribute: "user_id", values: [account.$id] });
          if (lessonId) queries.unshift({ method: "equal", attribute: "lesson_id", values: [lessonId] });
          const rows = await academyListRows(env, env.ACADEMY_DISCUSSIONS_TABLE_ID, queries);
          return json({ discussions: rows.map(row => ({ id: row.$id, lessonId: row.lesson_id, message: row.message, createdAt: row.created_at, authorId: admin ? row.user_id : undefined })) }, 200, cors);
        }
        if (url.pathname === "/api/academy/discussions" && request.method === "POST") {
          const body = await request.json().catch(() => null) as { lessonId?: unknown; message?: unknown } | null;
          const lessonId = String(body?.lessonId || "").trim().slice(0, 36);
          const message = String(body?.message || "").trim().slice(0, 1200);
          if (!lessonId || message.length < 2) return json({ error: "lesson_and_message_required" }, 400, cors);
          const lessonRow = await academyGetRow(env, env.ACADEMY_LESSONS_TABLE_ID, lessonId);
          if (!lessonRow || lessonRow.status !== "published") return json({ error: "published_lesson_not_found" }, 404, cors);
          const row = await academyCreateRow(env, env.ACADEMY_DISCUSSIONS_TABLE_ID, { user_id: account.$id, lesson_id: lessonId, message, created_at: new Date().toISOString() });
          return json({ discussion: { id: row.$id, lessonId, message, createdAt: row.created_at } }, 201, cors);
        }
        return json({ error: "academy_route_not_found" }, 404, cors);
      } catch (error) {
        console.error("Academy request failed:", error);
        return json({ error: "academy_service_unavailable", detail: "Academy could not complete that request. Please retry." }, 503, cors);
      }
    }

    if (url.pathname.startsWith("/api/marketing/")) {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        if (!isConfiguredAdmin(account, env)) return json({ error: "admin_required" }, 403, cors);
        if (!env.APPWRITE_API_KEY || !env.MARKETING_CAMPAIGNS_TABLE_ID) return json({ error: "marketing_storage_not_configured" }, 503, cors);
        const base = `${env.APPWRITE_ENDPOINT.replace(/\\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${env.MARKETING_CAMPAIGNS_TABLE_ID}/rows`;
        const requestHeaders = { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY, "Content-Type": "application/json" };
        if (url.pathname === "/api/marketing/campaigns" && request.method === "GET") {
          const query = new URL(base);
          query.searchParams.append("queries[]", JSON.stringify({ method: "orderDesc", attribute: "created_at" }));
          query.searchParams.append("queries[]", JSON.stringify({ method: "limit", values: [50] }));
          const response = await fetch(query, { headers: requestHeaders });
          if (!response.ok) return json({ error: "marketing_campaigns_unavailable" }, 503, cors);
          const result = await response.json() as { rows?: Array<Record<string, unknown>> };
          return json({ campaigns: (result.rows || []).map(row => ({
            id: row.$id, title: row.title, campaign_type: row.campaign_type, headline: row.headline,
            details: row.details, event_date: row.event_date || null, event_time: row.event_time || null,
            venue: row.venue || null, call_to_action: row.call_to_action, caption: row.caption,
            creative_url: row.creative_url || null, status: row.status, created_at: row.created_at,
          })) }, 200, cors);
        }
        if (url.pathname === "/api/marketing/campaigns" && request.method === "POST") {
          const body = await request.json().catch(() => null) as Record<string, unknown> | null;
          const clean = (key: string, max: number) => typeof body?.[key] === "string" ? String(body[key]).trim().slice(0, max) : "";
          const title = clean("title", 180), headline = clean("headline", 240), campaignType = clean("campaign_type", 40);
          if (title.length < 2 || headline.length < 2) return json({ error: "campaign_title_and_headline_required" }, 400, cors);
          const allowedTypes = ["product","event","offer","announcement","education","community","trade-review"];
          if (!allowedTypes.includes(campaignType)) return json({ error: "invalid_campaign_type" }, 400, cors);
          const rowId = crypto.randomUUID(), now = new Date().toISOString();
          const data = {
            user_id: account.$id, title, campaign_type: campaignType, headline,
            details: clean("details", 5000), event_date: clean("event_date", 20) || null,
            event_time: clean("event_time", 20) || null, venue: clean("venue", 500) || null,
            call_to_action: clean("call_to_action", 180), caption: clean("caption", 5000),
            creative_url: clean("creative_url", 2000) || null, status: "draft", created_at: now, updated_at: now,
          };
          const saved = await fetch(base, { method: "POST", headers: requestHeaders, body: JSON.stringify({ rowId, data, permissions: [] }) });
          if (!saved.ok) return json({ error: "marketing_campaign_save_failed" }, 503, cors);
          return json({ campaign: { id: rowId, ...data } }, 201, cors);
        }
        const deleteMatch = url.pathname.match(/^\\/api\\/marketing\\/campaigns\\/([a-f0-9-]{36})$/i);
        if (deleteMatch && request.method === "DELETE") {
          const rowUrl = `${base}/${encodeURIComponent(deleteMatch[1])}`;
          const read = await fetch(rowUrl, { headers: requestHeaders });
          if (read.status === 404) return json({ error: "campaign_not_found" }, 404, cors);
          if (!read.ok) return json({ error: "campaign_read_failed" }, 503, cors);
          const row = await read.json() as { user_id?: string };
          if (row.user_id !== account.$id && !isConfiguredAdmin(account, env)) return json({ error: "campaign_forbidden" }, 403, cors);
          const removed = await fetch(rowUrl, { method: "DELETE", headers: requestHeaders });
          if (!removed.ok) return json({ error: "campaign_delete_failed" }, 503, cors);
          return json({ deleted: true }, 200, cors);
        }
        if (url.pathname === "/api/marketing/generate" && request.method === "POST") {
          const body = await request.json().catch(() => null) as Record<string, unknown> | null;
          const prompt = [
            "You are the SuperTech AI marketing copywriter. Create accurate, responsible marketing copy. Never promise profits or guaranteed trading outcomes. Return ONLY valid JSON with a campaign object containing title,campaign_type,headline,details,event_date,event_time,venue,call_to_action,caption.",
            "If auto_mode is true, create an evergreen introduction to SuperTech AI and its tools without inventing events, current offers or performance statistics.",
            JSON.stringify(body || {}).slice(0, 5000),
          ].join("\\n\\n");
          const generated = await callGemini(env, [{ role: "user", content: prompt }]);
          const raw = generated.answer.replace(/^\\s*```(?:json)?/i, "").replace(/```\\s*$/, "").trim();
          const parsed = JSON.parse(raw) as { campaign?: Record<string, unknown> };
          if (!parsed.campaign || typeof parsed.campaign.headline !== "string") return json({ error: "marketing_ai_invalid_response" }, 502, cors);
          return json({ campaign: parsed.campaign, model: generated.model }, 200, cors);
        }
        return json({ error: "marketing_route_not_found" }, 404, cors);
      } catch (error) {
        const detail = error instanceof Error ? error.message : "marketing_service_unavailable";
        return json({ error: detail === "personal_ai_not_configured" ? "gemini_not_configured" : "marketing_service_unavailable" }, 503, cors);
      }
    }

    if (url.pathname === "/api/personal-ai/status" && request.method === "GET") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "sign_in_required", detail: "Please sign in again to use your AI companion." }, 401, cors);
        if (!(await isApprovedMember(account, env))) return json({ error: "approved_membership_required", detail: "An approved membership is required to use your AI companion." }, 403, cors);
        return json({
          configured: Boolean(env.GEMINI_API_KEY),
          provider: "Google Gemini",
          model: env.GEMINI_MODEL || "gemini-4-hydrogen",
          providerStatus: env.GEMINI_API_KEY ? "configured_unverified" : "not_configured",
          providerHttpStatus: null,
          capabilities: [...(env.GEMINI_ENABLE_GOOGLE_SEARCH === "true" ? ["Google Search grounding"] : []), "URL Context", "Code Execution", "SuperTech signal context"],
          memory: "session_only",
        }, 200, cors);
      } catch (error) {
        const detail = error instanceof Error ? error.message : "personal_ai_status_unavailable";
        return json({ error: "personal_ai_status_unavailable", detail }, 503, cors);
      }
    }

    if (url.pathname === "/api/personal-ai" && request.method === "POST") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "sign_in_required", detail: "Please sign in again to use your AI companion." }, 401, cors);
        if (!(await isApprovedMember(account, env))) return json({ error: "approved_membership_required", detail: "An approved membership is required to use your AI companion." }, 403, cors);
        if (!env.GEMINI_API_KEY) return json({ error: "personal_ai_not_configured", detail: "Google Gemini is not configured on the secure server yet." }, 503, cors);
        const contentLength = Number(request.headers.get("content-length") || 0);
        if (contentLength > 32_000) return json({ error: "personal_ai_request_too_large" }, 413, cors);
        const body = await request.json().catch(() => null) as {
          question?: unknown; goal?: unknown; assets?: unknown; signalsCount?: unknown;
          signalContext?: unknown; history?: unknown;
        } | null;
        const clean = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);
        const question = clean(body?.question, 1200);
        if (question.length < 2) return json({ error: "question_required", detail: "Write a question first." }, 400, cors);
        const goal = clean(body?.goal, 240);
        const assets = Array.isArray(body?.assets) ? body!.assets.slice(0, 10).map(value => clean(value, 30)).filter(Boolean) : [];
        const signalCount = Math.max(0, Math.min(1000, Number(body?.signalsCount) || 0));
        const allowedTimeframes = ["S10", "S15", "S30", "M1", "M5", "M15", "M30", "H1", "H2", "H3", "H4", "H6", "H8", "H12", "D1", "W1", "1M", "3M", "6M", "12M"];
        const signalContext = Array.isArray(body?.signalContext) ? body!.signalContext.slice(0, 30).flatMap(raw => {
          if (!raw || typeof raw !== "object") return [];
          const item = raw as Record<string, unknown>;
          const timeframe = clean(item.timeframe, 8);
          const direction = item.direction === "BUY" || item.direction === "SELL" ? item.direction : null;
          const signalEpoch = Number(item.signalEpoch);
          if (!allowedTimeframes.includes(timeframe) || !direction || !Number.isSafeInteger(signalEpoch) || signalEpoch <= 0) return [];
          const numeric = (key: string) => typeof item[key] === "number" && Number.isFinite(item[key]) ? Number(item[key]) : null;
          return [{
            symbol: clean(item.symbol, 30), timeframe, direction, signalEpoch,
            status: clean(item.status, 20), entry: numeric("entry"), stopLoss: numeric("stopLoss"),
            tp1: numeric("tp1"), tp2: numeric("tp2"), tp3: numeric("tp3"),
          }].filter(value => value.symbol);
        }) : [];
        const history = Array.isArray(body?.history) ? body!.history.slice(-12).flatMap(raw => {
          if (!raw || typeof raw !== "object") return [];
          const item = raw as Record<string, unknown>;
          const role = item.role === "assistant" ? "assistant" : item.role === "user" ? "user" : null;
          const content = clean(item.content, 1000);
          return role && content ? [{ role, content }] : [];
        }) : [];
        const signalSummary = signalContext.length ? signalContext.map(item => {
          const ageMinutes = Math.max(0, Math.round((Date.now() / 1000 - item.signalEpoch) / 60));
          return `${item.symbol} ${item.timeframe} ${item.direction}; status ${item.status}; age ${ageMinutes} minutes; entry ${item.entry ?? "n/a"}; stop ${item.stopLoss ?? "n/a"}; targets ${item.tp1 ?? "n/a"}, ${item.tp2 ?? "n/a"}, ${item.tp3 ?? "n/a"}`;
        }).join("\n") : "No current signal snapshot supplied.";
        const system = `You are the personal AI companion for the entire SuperTech AI platform, not only a trading chatbot. Be warm, practical, calm and concise. Explain the platform's Dashboard, unified signals, strategies, Deriv, crypto, pending orders, broker connections, Academy, notifications, account and membership areas in plain language. Never claim to have executed account changes, placed trades, connected brokers, viewed balances, or checked live market/news data unless that exact evidence is supplied. The supplied signal context is not a live broker execution record; state when signals may be stale. The available signal timeframes are S10, S15, S30, M1, M5, M15, M30, H1, H2, H3, H4, H6, H8, H12, D1, W1, 1M, 3M, 6M and 12M. H4 remains the primary direction engine; use the timeframe relevant to the member’s question and explain when a timeframe has insufficient history. Use Google Search for current events, news and facts that may have changed only when the search tool is enabled; cite sources returned by search. If search is not enabled, clearly state when you cannot verify current information. Use URL Context to inspect links supplied by the member. Use Code Execution for non-trivial calculations and analysis of data actually supplied. Clearly distinguish sourced facts, calculations, platform signal snapshots and your own interpretation. Do not invent prices, candles, news, fills, balances or outcomes. Never promise returns or guarantee accuracy. Encourage patience, confirmation, risk controls and journaling. This is educational information, not personalized financial advice. Member goal: ${goal || "not set"}; watchlist: ${assets.join(", ") || "none"}; signal count: ${signalCount}. Signal snapshot:\n${signalSummary}`;
        const result = await callGemini(env, [{ role: "system", content: system }, ...history, { role: "user", content: question }]);
        return json({ answer: result.answer, model: result.model, provider: "Google Gemini", sources: result.sources, capabilities: [...(env.GEMINI_ENABLE_GOOGLE_SEARCH === "true" ? ["Google Search grounding"] : []), "URL Context", "Code Execution", "SuperTech signal context"], memory: "session_only" }, 200, cors);
      } catch (error) {
        console.error("Personal AI request failed:", error);
        const detail = error instanceof Error && /^personal_ai_[a-z_]+$/.test(error.message) ? error.message : "personal_ai_upstream_unavailable";
        return json({ error: detail, detail }, detail === "personal_ai_request_rejected" ? 400 : 503, cors);
      }
    }

    if (url.pathname === "/api/alert-preferences" && (request.method === "GET" || request.method === "PUT")) {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        if (!env.ALERT_PREFERENCES_TABLE_ID || !env.APPWRITE_API_KEY) return json({ error: "alert_preferences_not_configured" }, 503, cors);
        const endpoint = env.APPWRITE_ENDPOINT.replace(/\/$/, "");
        const base = `${endpoint}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${env.ALERT_PREFERENCES_TABLE_ID}/rows`;
        const rowUrl = `${base}/${encodeURIComponent(account.$id)}`;
        const headers = { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY, "Content-Type": "application/json" };
        const categoryKeys = ["signals", "targets", "stops", "limitOrders", "pendingOrders", "superSignals", "income", "business"];
        const modes = ["full", "bubble", "muted"];
        const defaults: Record<string, string> = {
          signals: "bubble", targets: "bubble", stops: "bubble", limitOrders: "bubble",
          pendingOrders: "bubble", superSignals: "bubble", income: "bubble", business: "bubble",
        };
        if (request.method === "GET") {
          const response = await fetch(rowUrl, { headers });
          if (response.status === 404) return json({ settings: { categories: defaults, assets: {}, defaultAssetMode: "bubble" }, exists: false }, 200, cors);
          if (!response.ok) return json({ error: "alert_preferences_read_failed" }, 503, cors);
          const row = await response.json() as { user_id?: string; categories_json?: string; assets_json?: string; default_asset_mode?: string };
          if (row.user_id !== account.$id) return json({ error: "alert_preferences_ownership_mismatch" }, 403, cors);
          let categoriesValue: unknown = defaults;
          let assetsValue: unknown = {};
          try { categoriesValue = JSON.parse(row.categories_json || "{}"); } catch { categoriesValue = defaults; }
          try { assetsValue = JSON.parse(row.assets_json || "{}"); } catch { assetsValue = {}; }
          const categories = categoriesValue && typeof categoriesValue === "object" && !Array.isArray(categoriesValue)
            ? categoriesValue as Record<string, string> : defaults;
          const assets = assetsValue && typeof assetsValue === "object" && !Array.isArray(assetsValue)
            ? assetsValue as Record<string, string> : {};
          const safeCategories = Object.fromEntries(categoryKeys.map(key => [key, modes.includes(categories[key]) ? categories[key] : defaults[key]]));
          const safeAssets = Object.fromEntries(Object.entries(assets).filter(([symbol, mode]) => /^[A-Za-z0-9._:-]{1,64}$/.test(symbol) && modes.includes(mode)).slice(0, 100));
          return json({ settings: { categories: safeCategories, assets: safeAssets, defaultAssetMode: modes.includes(row.default_asset_mode || "") ? row.default_asset_mode : "bubble" }, exists: true }, 200, cors);
        }
        const contentLength = Number(request.headers.get("content-length") || 0);
        if (contentLength > 16_000) return json({ error: "alert_preferences_too_large" }, 413, cors);
        const body = await request.json().catch(() => null) as { settings?: { categories?: Record<string, unknown>; assets?: Record<string, unknown>; defaultAssetMode?: unknown } } | null;
        const settings = body?.settings;
        if (!settings || !settings.categories || typeof settings.categories !== "object" ||
            !settings.assets || typeof settings.assets !== "object" || Array.isArray(settings.assets) || Array.isArray(settings.categories) || !modes.includes(String(settings.defaultAssetMode))) {
          return json({ error: "invalid_alert_preferences" }, 400, cors);
        }
        const categories: Record<string, string> = {};
        for (const key of categoryKeys) {
          if (!modes.includes(String(settings.categories[key]))) return json({ error: "invalid_alert_category_mode" }, 400, cors);
          categories[key] = String(settings.categories[key]);
        }
        const entries = Object.entries(settings.assets);
        if (entries.length > 100 || entries.some(([symbol, mode]) => !/^[A-Za-z0-9._:-]{1,64}$/.test(symbol) || !modes.includes(String(mode)))) {
          return json({ error: "invalid_alert_asset_modes" }, 400, cors);
        }
        const assets = Object.fromEntries(entries.map(([symbol, mode]) => [symbol, String(mode)]));
        const data = {
          user_id: account.$id, categories_json: JSON.stringify(categories), assets_json: JSON.stringify(assets),
          default_asset_mode: String(settings.defaultAssetMode), updated_at: new Date().toISOString(),
        };
        const existing = await fetch(rowUrl, { headers });
        if (existing.ok) {
          const prior = await existing.json() as { user_id?: string };
          if (prior.user_id !== account.$id) return json({ error: "alert_preferences_ownership_mismatch" }, 403, cors);
          const update = await fetch(rowUrl, { method: "PATCH", headers, body: JSON.stringify({ data, permissions: [] }) });
          if (!update.ok) return json({ error: "alert_preferences_update_failed" }, 503, cors);
        } else if (existing.status === 404) {
          const create = await fetch(base, { method: "POST", headers, body: JSON.stringify({ rowId: account.$id, data: { ...data, created_at: new Date().toISOString() }, permissions: [] }) });
          if (!create.ok && create.status !== 409) return json({ error: "alert_preferences_create_failed" }, 503, cors);
          if (create.status === 409) {
            const retry = await fetch(rowUrl, { method: "PATCH", headers, body: JSON.stringify({ data, permissions: [] }) });
            if (!retry.ok) return json({ error: "alert_preferences_update_failed" }, 503, cors);
          }
        } else return json({ error: "alert_preferences_read_failed" }, 503, cors);
        return json({ settings: { categories, assets, defaultAssetMode: String(settings.defaultAssetMode) } }, 200, cors);
      } catch {
        return json({ error: "alert_preferences_failed" }, 503, cors);
      }
    }

    if (url.pathname === "/api/super-signals" && (request.method === "GET" || request.method === "POST")) {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        const tableId = env.SUPER_SIGNAL_RECORDS_TABLE_ID;
        if (!tableId || !env.APPWRITE_API_KEY) return json({ error: "super_signal_storage_not_configured" }, 503, cors);
        const base = env.APPWRITE_ENDPOINT.replace(/\/$/, "") + "/tablesdb/" + env.APPWRITE_DATABASE_ID + "/tables/" + tableId + "/rows";
        const headers = { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY, "Content-Type": "application/json" };
        if (request.method === "GET") {
          const target = new URL(base);
          target.searchParams.append("queries[]", JSON.stringify({ method: "equal", column: "user_id", values: [account.$id] }));
          target.searchParams.append("queries[]", JSON.stringify({ method: "orderDesc", column: "signal_epoch" }));
          target.searchParams.set("limit", "300");
          const response = await fetch(target, { headers });
          if (!response.ok) return json({ error: "super_signal_history_read_failed" }, 503, cors);
          const payload = await response.json() as { rows?: Array<Record<string, unknown>> };
          const records = (payload.rows || []).filter(row => row.user_id === account.$id).flatMap(row => { try { const value = JSON.parse(String(row.payload_json || "")); return value && typeof value === "object" ? [value] : []; } catch { return []; } });
          return json({ records }, 200, cors);
        }
        if (Number(request.headers.get("content-length") || 0) > 1000000) return json({ error: "super_signal_batch_too_large" }, 413, cors);
        const body = await request.json().catch(() => null) as { records?: Array<Record<string, unknown>> } | null;
        if (!body || !Array.isArray(body.records) || body.records.length < 1 || body.records.length > 50) return json({ error: "invalid_super_signal_batch" }, 400, cors);
        for (const record of body.records) {
          if (typeof record.signal_key !== "string" || !record.signal_key.length || record.signal_key.length > 160 || !Number.isSafeInteger(record.signal_epoch) || Number(record.signal_epoch) <= 0 || Number(record.signal_epoch) > Date.now() / 1000 + 60 || typeof record.symbol !== "string" || record.symbol.length > 64 || !["BUY", "SELL"].includes(String(record.direction))) return json({ error: "invalid_super_signal_record" }, 400, cors);
          const payloadJson = JSON.stringify(record);
          if (payloadJson.length > 24000) return json({ error: "super_signal_record_too_large" }, 413, cors);
          const rowId = (await sha256(account.$id + "|" + record.signal_key)).slice(0, 32);
          const rowUrl = base + "/" + encodeURIComponent(rowId);
          const existing = await fetch(rowUrl, { headers });
          const data = { user_id: account.$id, signal_key: record.signal_key, signal_epoch: record.signal_epoch, payload_json: payloadJson, updated_at: new Date().toISOString() };
          if (existing.ok) { const prior = await existing.json() as { user_id?: string }; if (prior.user_id !== account.$id) return json({ error: "super_signal_ownership_mismatch" }, 403, cors); const update = await fetch(rowUrl, { method: "PATCH", headers, body: JSON.stringify({ data, permissions: [] }) }); if (!update.ok) return json({ error: "super_signal_update_failed" }, 503, cors); }
          else if (existing.status === 404) { const create = await fetch(base, { method: "POST", headers, body: JSON.stringify({ rowId, data: { ...data, created_at: new Date().toISOString() }, permissions: [] }) }); if (!create.ok && create.status !== 409) return json({ error: "super_signal_create_failed" }, 503, cors); if (create.status === 409) { const retry = await fetch(rowUrl, { method: "PATCH", headers, body: JSON.stringify({ data, permissions: [] }) }); if (!retry.ok) return json({ error: "super_signal_upsert_failed" }, 503, cors); } }
          else return json({ error: "super_signal_read_failed" }, 503, cors);
        }
        return json({ saved: body.records.length }, 200, cors);
      } catch { return json({ error: "super_signal_history_failed" }, 503, cors); }
    }
    if (url.pathname === "/api/signals" && request.method === "GET") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        if (!env.SIGNAL_RECORDS_TABLE_ID || !env.APPWRITE_API_KEY) return json({ error: "signal_storage_not_configured" }, 503, cors);
        const endpoint = env.APPWRITE_ENDPOINT.replace(/\/$/, "");
        const base = `${endpoint}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${env.SIGNAL_RECORDS_TABLE_ID}/rows`;
        const query = JSON.stringify({ method: "equal", column: "user_id", values: [account.$id] });
        const target = new URL(base);
        target.searchParams.append("queries[]", query);
        target.searchParams.append("queries[]", JSON.stringify({ method: "orderDesc", column: "signal_epoch" }));
        target.searchParams.set("limit", "500");
        const response = await fetch(target, {
          headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY },
        });
        if (!response.ok) return json({ error: "signal_history_read_failed" }, 503, cors);
        const payload = await response.json() as { rows?: Array<Record<string, unknown>> };
        const rows = (payload.rows || []).filter(row => row.user_id === account.$id && Number(row.granularity) >= 900).map(row => {
          const record = { ...row };
          for (const key of ["$id", "$createdAt", "$updatedAt", "$permissions", "user_id"]) delete record[key];
          return record;
        });
        return json({ records: rows }, 200, cors);
      } catch {
        return json({ error: "signal_history_read_failed" }, 503, cors);
      }
    }

    if (url.pathname === "/api/signals" && request.method === "POST") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        if (!env.SIGNAL_RECORDS_TABLE_ID || !env.APPWRITE_API_KEY) return json({ error: "signal_storage_not_configured" }, 503, cors);
        const contentLength = Number(request.headers.get("content-length") || 0);
        if (contentLength > 64_000) return json({ error: "signal_batch_too_large" }, 413, cors);
        const body = await request.json().catch(() => null) as { records?: Array<Record<string, unknown>> } | null;
        if (!body || !Array.isArray(body.records) || body.records.length < 1 || body.records.length > 50) {
          return json({ error: "invalid_signal_batch" }, 400, cors);
        }
        const timeframeSeconds: Record<string, number> = { '10s': 10, '15s': 15, '30s': 30, M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H2: 7200, H3: 10800, H4: 14400, H6: 21600, H8: 28800, H12: 43200, D1: 86400, W1: 604800 };
        const numericFields = ["entry", "stop_loss", "tp1", "tp2", "tp3", "band_mean", "band_deviation"];
        const optionalEpochFields = ["tp1_hit_epoch", "tp2_hit_epoch", "tp3_hit_epoch", "sl_hit_epoch"];
        const endpoint = env.APPWRITE_ENDPOINT.replace(/\/$/, "");
        const base = `${endpoint}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${env.SIGNAL_RECORDS_TABLE_ID}/rows`;
        const headers = { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY, "Content-Type": "application/json" };
        let saved = 0;
        for (const raw of body.records) {
          const record = raw || {};
          if (typeof record.timeframe === "string" && timeframeSeconds[record.timeframe] < 900) return json({ error: "minimum_signal_timeframe_m15" }, 422, cors);
          const valid = typeof record.signal_key === "string" && record.signal_key.length > 0 && record.signal_key.length <= 160 &&
            typeof record.symbol === "string" && record.symbol.length > 0 && record.symbol.length <= 64 &&
            typeof record.asset_name === "string" && record.asset_name.length <= 120 &&
            typeof record.timeframe === "string" && timeframeSeconds[record.timeframe] === record.granularity &&
            Number.isInteger(record.digits) && Number(record.digits) >= 0 && Number(record.digits) <= 12 &&
            (record.direction === "BUY" || record.direction === "SELL") &&
            Number.isSafeInteger(record.signal_epoch) && Number(record.signal_epoch) > 0 && Number(record.signal_epoch) <= Date.now() / 1000 + 60 &&
            numericFields.every(key => typeof record[key] === "number" && Number.isFinite(record[key]) && Number(record[key]) > 0) &&
            Number(record.band_deviation) > 0 &&
            optionalEpochFields.every(key => record[key] === null || (Number.isSafeInteger(record[key]) && Number(record[key]) > 0)) &&
            ["Open", "TP1", "TP2", "TP3", "Stopped"].includes(String(record.status)) && typeof record.closed === "boolean";
          if (!valid) return json({ error: "invalid_signal_record" }, 400, cors);
          const safeRecord = {
            signal_key: record.signal_key, symbol: record.symbol, asset_name: record.asset_name,
            timeframe: record.timeframe, granularity: record.granularity, digits: record.digits,
            direction: record.direction, signal_epoch: record.signal_epoch,
            entry: record.entry, stop_loss: record.stop_loss, tp1: record.tp1, tp2: record.tp2, tp3: record.tp3,
            band_mean: record.band_mean, band_deviation: record.band_deviation,
            tp1_hit_epoch: record.tp1_hit_epoch, tp2_hit_epoch: record.tp2_hit_epoch,
            tp3_hit_epoch: record.tp3_hit_epoch, sl_hit_epoch: record.sl_hit_epoch,
            status: record.status, closed: record.closed,
          };
          const rowId = (await sha256(`${account.$id}|${record.signal_key}`)).slice(0, 32);
          const rowUrl = `${base}/${encodeURIComponent(rowId)}`;
          const existing = await fetch(rowUrl, { headers });
          if (existing.ok) {
            const prior = await existing.json() as { user_id?: string };
            if (prior.user_id !== account.$id) return json({ error: "signal_record_ownership_mismatch" }, 403, cors);
            const update = await fetch(rowUrl, {
              method: "PATCH", headers,
              body: JSON.stringify({ data: { ...safeRecord, user_id: account.$id, updated_at: new Date().toISOString() }, permissions: [] }),
            });
            if (!update.ok) return json({ error: "signal_record_update_failed" }, 503, cors);
          } else if (existing.status === 404) {
            const create = await fetch(base, {
              method: "POST", headers,
              body: JSON.stringify({ rowId, data: { ...safeRecord, user_id: account.$id, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }, permissions: [] }),
            });
            if (!create.ok && create.status !== 409) return json({ error: "signal_record_create_failed" }, 503, cors);
            if (create.status === 409) {
              const retry = await fetch(rowUrl, { method: "PATCH", headers, body: JSON.stringify({ data: { ...safeRecord, user_id: account.$id, updated_at: new Date().toISOString() }, permissions: [] }) });
              if (!retry.ok) return json({ error: "signal_record_upsert_failed" }, 503, cors);
            }
          } else return json({ error: "signal_record_read_failed" }, 503, cors);
          saved++;
        }
        return json({ saved }, 200, cors);
      } catch {
        return json({ error: "signal_history_write_failed" }, 503, cors);
      }
    }

    if (url.pathname === "/api/membership/status" && request.method === "GET") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        if (!env.APPWRITE_API_KEY) return json({ error: "membership_service_not_configured" }, 503, cors);
        const profileUrl = `${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${env.MEMBER_PROFILES_TABLE_ID}/rows/${encodeURIComponent(account.$id)}`;
        const response = await fetch(profileUrl, { headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY } });
        if (response.status === 404) {
          const isAdmin = isConfiguredAdmin(account, env);
          const now = new Date().toISOString();
          const created = await fetch(`${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${env.MEMBER_PROFILES_TABLE_ID}/rows`, { method: "POST", headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ rowId: account.$id, data: { user_id: account.$id, display_name: account.name || "", onboarding_status: isAdmin ? "approved" : "pending", created_at: now, updated_at: now }, permissions: [] }) });
          if (!created.ok && created.status !== 409) return json({ error: "membership_profile_initialization_failed" }, 503, cors);
          return json({ status: isAdmin ? "approved" : "pending", approved: isAdmin, isAdmin }, 200, cors);
        }
        if (!response.ok) return json({ error: "membership_status_unavailable" }, 503, cors);
        const profile = await response.json() as { user_id?: string; onboarding_status?: string };
        if (profile.user_id !== account.$id) return json({ error: "membership_profile_ownership_mismatch" }, 403, cors);
        const isAdmin = isConfiguredAdmin(account, env);
        const status = isAdmin ? "approved" : (["approved", "suspended"].includes(profile.onboarding_status || "") ? profile.onboarding_status! : "pending");
        return json({ status, approved: status === "approved", isAdmin }, 200, cors);
      } catch { return json({ error: "membership_status_unavailable" }, 503, cors); }
    }

    if (url.pathname === "/api/admin/members" && (request.method === "GET" || request.method === "PATCH")) {
      try {
        const actor = await authenticate(request, env);
        if (!actor) return json({ error: "unauthorized" }, 401, cors);
        if (!isConfiguredAdmin(actor, env)) return json({ error: "admin_required" }, 403, cors);
        if (!env.APPWRITE_API_KEY) return json({ error: "membership_admin_not_configured" }, 503, cors);
        const root = `${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${env.MEMBER_PROFILES_TABLE_ID}/rows`;
        const headers = { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY, "Content-Type": "application/json" };
        if (request.method === "PATCH") {
          const body = await request.json().catch(() => null) as { userId?: string; status?: string } | null;
          const userId = String(body?.userId || "");
          const status = String(body?.status || "");
          if (!/^[A-Za-z0-9_-]{1,36}$/.test(userId) || !["approved", "pending", "suspended"].includes(status)) return json({ error: "invalid_membership_change" }, 400, cors);
          const memberResponse = await fetch(env.APPWRITE_ENDPOINT.replace(/\/$/, "") + "/users/" + encodeURIComponent(userId), { headers });
          if (!memberResponse.ok) return json({ error: "member_account_not_found" }, 404, cors);
          const member = await memberResponse.json() as { $id: string; email: string; name?: string; emailVerification?: boolean };
          const isTargetAdmin = isConfiguredAdmin({ $id: userId, email: member.email, emailVerification: member.emailVerification === true, status: true }, env);
          if (isTargetAdmin && status !== "approved") return json({ error: "cannot_revoke_configured_admin_access" }, 403, cors);
          if (status === "approved" && member.emailVerification !== true) return json({ error: "member_email_must_be_verified_before_approval" }, 403, cors);
          const rowUrl = `${root}/${encodeURIComponent(userId)}`;
          const prior = await fetch(rowUrl, { headers });
          const now = new Date().toISOString();
          if (prior.status === 404) {
            const created = await fetch(root, { method: "POST", headers, body: JSON.stringify({ rowId: userId, data: { user_id: userId, display_name: member.name || "", onboarding_status: status, created_at: now, updated_at: now }, permissions: [] }) });
            if (!created.ok) return json({ error: "membership_profile_create_failed" }, 503, cors);
          } else {
            if (!prior.ok) return json({ error: "member_profile_read_failed" }, 503, cors);
            const profile = await prior.json() as { user_id?: string };
            if (profile.user_id !== userId) return json({ error: "member_profile_ownership_mismatch" }, 403, cors);
            const saved = await fetch(rowUrl, { method: "PATCH", headers, body: JSON.stringify({ data: { onboarding_status: status, updated_at: now }, permissions: [] }) });
            if (!saved.ok) return json({ error: "membership_update_failed" }, 503, cors);
          }
          return json({ updated: true, userId, status, approvedBy: actor.$id }, 200, cors);
        }
        const users: Array<{ $id: string; email: string; name?: string; emailVerification: boolean; registration: string; accessedAt?: string }> = [];
        let cursorAfter = "";
        let pageCount = 0;
        while (pageCount < 100) {
          const query = new URLSearchParams({ limit: "100" });
          if (cursorAfter) query.set("cursorAfter", cursorAfter);
          const usersResponse = await fetch(`${env.APPWRITE_ENDPOINT.replace(/\/$/, "")}/users?${query.toString()}`, { headers });
          if (!usersResponse.ok) return json({ error: "member_directory_unavailable" }, 503, cors);
          const payload = await usersResponse.json() as { users?: Array<{ $id: string; email: string; name?: string; emailVerification: boolean; registration: string; accessedAt?: string }> };
          const page = payload.users || [];
          users.push(...page);
          if (page.length < 100) break;
          const nextCursor = page[page.length - 1]?.$id;
          if (!nextCursor || nextCursor === cursorAfter) return json({ error: "member_directory_pagination_failed" }, 503, cors);
          cursorAfter = nextCursor;
          pageCount++;
        }
        if (pageCount === 100) return json({ error: "member_directory_limit_reached" }, 503, cors);
        const members = await Promise.all(users.map(async user => {
          const response = await fetch(`${root}/${encodeURIComponent(user.$id)}`, { headers });
          let status = "pending";
          if (response.ok) {
            const profile = await response.json() as { user_id?: string; onboarding_status?: string };
            if (profile.user_id === user.$id && ["approved", "suspended"].includes(profile.onboarding_status || "")) status = profile.onboarding_status!;
          }
          const isAdmin = isConfiguredAdmin({ $id: user.$id, email: user.email, emailVerification: user.emailVerification, status: true }, env);
          if (isAdmin) status = "approved";
          return { id: user.$id, email: user.email, name: user.name || "", emailConfirmed: user.emailVerification, createdAt: user.registration, lastSignInAt: user.accessedAt || null, status, isAdmin };
        }));
        return json({ members }, 200, cors);
      } catch { return json({ error: "membership_admin_failed" }, 503, cors); }
    }

    if (url.pathname === "/api/profile" && (request.method === "GET" || request.method === "PATCH")) {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);

        if (request.method === "GET") {
          return withCors(await profileRequest(env, account, "GET"), cors);
        }

        const body = await request.json().catch(() => null) as Record<string, unknown> | null;
        if (!body || typeof body.displayName !== "string") {
          return json({ error: "invalid_profile_payload" }, 400, cors);
        }
        const displayName = body.displayName.trim();
        if (displayName.length > 120) return json({ error: "display_name_too_long" }, 400, cors);
        return withCors(await profileRequest(env, account, "PATCH", { display_name: displayName }), cors);
      } catch {
        return json({ error: "profile_service_unavailable" }, 503, cors);
      }
    }


    if (url.pathname === "/api/brokers/binance-spot/connect" && request.method === "POST") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        const configured = env as BrokerEnv;
        if (!configured.BINANCE_SPOT_CREDENTIALS_TABLE_ID || !configured.BROKER_TOKEN_ENCRYPTION_KEY || !configured.APPWRITE_API_KEY) return json({ error: "binance_spot_not_configured" }, 503, cors);
        const body = await request.json().catch(() => null) as { apiKey?: string; apiSecret?: string } | null;
        const apiKey = typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
        const apiSecret = typeof body?.apiSecret === "string" ? body.apiSecret.trim() : "";
        if (apiKey.length < 16 || apiKey.length > 256 || apiSecret.length < 16 || apiSecret.length > 512) return json({ error: "invalid_binance_credentials" }, 400, cors);
        const verified = await binanceSpotAccount(apiKey, apiSecret);
        const encryptedKey = await encryptBrokerToken(apiKey, configured.BROKER_TOKEN_ENCRYPTION_KEY);
        const encryptedSecret = await encryptBrokerToken(apiSecret, configured.BROKER_TOKEN_ENCRYPTION_KEY);
        await binanceSpotRow(configured, account.$id, "PATCH", { user_id: account.$id, encrypted_api_key: encryptedKey, encrypted_api_secret: encryptedSecret, api_key_last4: apiKey.slice(-4), status: "connected", verified_at: new Date().toISOString(), can_trade: verified.canTrade, can_withdraw: verified.canWithdraw });
        return json({ connected: true, provider: "binance_spot", apiKeyLast4: apiKey.slice(-4), accountType: verified.accountType || null, tradingEnabled: false }, 200, cors);
      } catch (error) {
        const code = error instanceof Error ? error.message : "binance_spot_connection_failed";
        const status = code === "binance_spot_not_configured" ? 503 : code.startsWith("invalid_") ? 400 : 502;
        return json({ error: code }, status, cors);
      }
    }

    if (url.pathname === "/api/brokers/binance-spot/status" && request.method === "GET") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        const configured = env as BrokerEnv;
        if (!configured.BINANCE_SPOT_CREDENTIALS_TABLE_ID || !configured.APPWRITE_API_KEY) return json({ error: "binance_spot_not_configured" }, 503, cors);
        const row = await binanceSpotRow(configured, account.$id, "GET") as { user_id?: string; api_key_last4?: string; status?: string; verified_at?: string } | null;
        if (!row) return json({ connected: false, status: "not_connected", tradingEnabled: false }, 200, cors);
        if (row.user_id !== account.$id) return json({ error: "binance_spot_ownership_mismatch" }, 403, cors);
        return json({ connected: row.status === "connected", status: row.status || "unknown", apiKeyLast4: row.api_key_last4 || null, verifiedAt: row.verified_at || null, tradingEnabled: false }, 200, cors);
      } catch { return json({ error: "binance_spot_status_failed" }, 503, cors); }
    }

    if (url.pathname === "/api/brokers/binance-spot/disconnect" && request.method === "POST") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        const configured = env as BrokerEnv;
        if (!configured.BINANCE_SPOT_CREDENTIALS_TABLE_ID || !configured.APPWRITE_API_KEY) return json({ error: "binance_spot_not_configured" }, 503, cors);
        const row = await binanceSpotRow(configured, account.$id, "GET") as { user_id?: string } | null;
        if (row && row.user_id !== account.$id) return json({ error: "binance_spot_ownership_mismatch" }, 403, cors);
        await binanceSpotRow(configured, account.$id, "DELETE");
        return json({ disconnected: true, providerKeyRevoked: false, note: "The encrypted local copy was deleted. Revoke this API key in Binance API Management as well." }, 200, cors);
      } catch { return json({ error: "binance_spot_disconnect_failed" }, 503, cors); }
    }
    if (url.pathname === "/api/brokers/deriv/connect" && request.method === "POST") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        const body = await request.json().catch(() => ({})) as { redirectPath?: string };
        const result = await startDerivOAuth(env as BrokerEnv, account, typeof body.redirectPath === "string" ? body.redirectPath : "/", request.headers.get("origin") || "");
        return json(result, 200, cors);
      } catch (error) {
        const message = error instanceof Error ? error.message : "deriv_connect_failed";
        return json({ error: message }, message === "deriv_oauth_not_configured" ? 503 : 500, cors);
      }
    }
    if (url.pathname === "/api/brokers/deriv/callback" && request.method === "GET") {
      try { return await handleDerivCallback(request, env); }
      catch { return json({ error: "deriv_callback_failed" }, 500); }
    }
    if (url.pathname === "/api/brokers/deriv/status" && request.method === "GET") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        const configured = env as BrokerEnv;
        if (!configured.DERIV_GRANTS_TABLE_ID || !configured.BROKER_TOKEN_ENCRYPTION_KEY) return json({ error: "deriv_not_configured" }, 503, cors);
        const grantId = account.$id.replace(/-/g, "").slice(0, 32);
        const grant = await derivRow(configured, configured.DERIV_GRANTS_TABLE_ID, grantId, "GET") as { user_id?: string; encrypted_access_token?: string; token_expires_at?: string; accounts_json?: string; selected_account_id?: string; status?: string } | null;
        if (!grant) return json({ connected: false, status: "not_connected", accounts: [], tradingEnabled: false }, 200, cors);
        if (grant.user_id !== account.$id) return json({ error: "deriv_ownership_mismatch" }, 403, cors);
        const expired = !grant.token_expires_at || Date.parse(grant.token_expires_at) <= Date.now() + 60_000;
        let accounts: unknown[] = [];
        try { accounts = JSON.parse(grant.accounts_json || "[]") as unknown[]; } catch { accounts = []; }
        return json({ connected: !expired, status: expired ? "reconnect_required" : grant.status || "connected", expiresAt: grant.token_expires_at, accounts, selectedAccountId: grant.selected_account_id || "", tradingEnabled: false }, 200, cors);
      } catch { return json({ error: "deriv_status_failed" }, 503, cors); }
    }
    if (url.pathname === "/api/brokers/deriv/select-account" && request.method === "POST") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        const configured = env as BrokerEnv;
        if (!configured.DERIV_GRANTS_TABLE_ID || !configured.BROKER_TOKEN_ENCRYPTION_KEY) return json({ error: "deriv_not_configured" }, 503, cors);
        const body = await request.json().catch(() => ({})) as { accountId?: string };
        const accountId = typeof body.accountId === "string" ? body.accountId : "";
        const grantId = account.$id.replace(/-/g, "").slice(0, 32);
        const grant = await derivRow(configured, configured.DERIV_GRANTS_TABLE_ID, grantId, "GET") as { user_id?: string; encrypted_access_token?: string; accounts_json?: string; token_expires_at?: string } | null;
        if (!grant || grant.user_id !== account.$id || !grant.encrypted_access_token) return json({ error: "deriv_not_connected" }, 404, cors);
        if (!grant.token_expires_at || Date.parse(grant.token_expires_at) <= Date.now()) return json({ error: "deriv_authorization_expired" }, 401, cors);
        const list = JSON.parse(grant.accounts_json || "[]") as Array<{ accountId: string }>;
        if (!list.some(item => item.accountId === accountId)) return json({ error: "deriv_account_not_authorized" }, 403, cors);
        await derivRow(configured, configured.DERIV_GRANTS_TABLE_ID, grantId, "PATCH", { selected_account_id: accountId });
        return json({ selectedAccountId: accountId, tradingEnabled: false }, 200, cors);
      } catch { return json({ error: "deriv_account_selection_failed" }, 503, cors); }
    }
    if (url.pathname === "/api/brokers/deriv/disconnect" && request.method === "POST") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        const configured = env as BrokerEnv;
        if (!configured.DERIV_GRANTS_TABLE_ID) return json({ error: "deriv_not_configured" }, 503, cors);
        const grantId = account.$id.replace(/-/g, "").slice(0, 32);
        const grant = await derivRow(configured, configured.DERIV_GRANTS_TABLE_ID, grantId, "GET") as { user_id?: string } | null;
        if (grant && grant.user_id !== account.$id) return json({ error: "deriv_ownership_mismatch" }, 403, cors);
        await derivRow(configured, configured.DERIV_GRANTS_TABLE_ID, grantId, "DELETE");
        return json({ disconnected: true, providerTokenRevoked: false, tradingEnabled: false, note: "The local encrypted token was deleted. Revoke SuperTech AI access in your Deriv account settings as well." }, 200, cors);
      } catch { return json({ error: "deriv_disconnect_failed" }, 503, cors); }
    }

    if (url.pathname === "/api/brokers/binance-futures/connect" && request.method === "POST") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        const configured = env as BrokerEnv;
        if (!configured.BINANCE_FUTURES_CREDENTIALS_TABLE_ID || !configured.BROKER_TOKEN_ENCRYPTION_KEY || !configured.APPWRITE_API_KEY) return json({ error: "binance_futures_not_configured" }, 503, cors);
        const body = await request.json().catch(() => null) as { apiKey?: string; apiSecret?: string } | null;
        const apiKey = typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
        const apiSecret = typeof body?.apiSecret === "string" ? body.apiSecret.trim() : "";
        if (apiKey.length < 16 || apiKey.length > 256 || apiSecret.length < 16 || apiSecret.length > 512) return json({ error: "invalid_binance_credentials" }, 400, cors);
        const verified = await binanceFuturesAccount(apiKey, apiSecret);
        const encryptedKey = await encryptBrokerToken(apiKey, configured.BROKER_TOKEN_ENCRYPTION_KEY);
        const encryptedSecret = await encryptBrokerToken(apiSecret, configured.BROKER_TOKEN_ENCRYPTION_KEY);
        await binanceSpotRow({ ...configured, BINANCE_SPOT_CREDENTIALS_TABLE_ID: configured.BINANCE_FUTURES_CREDENTIALS_TABLE_ID }, account.$id, "PATCH", { user_id: account.$id, encrypted_api_key: encryptedKey, encrypted_api_secret: encryptedSecret, api_key_last4: apiKey.slice(-4), status: "connected", verified_at: new Date().toISOString(), can_trade: verified.canTrade, can_withdraw: verified.canWithdraw });
        return json({ connected: true, provider: "binance_futures", apiKeyLast4: apiKey.slice(-4), tradingEnabled: false }, 200, cors);
      } catch (error) {
        const code = error instanceof Error ? error.message : "binance_futures_connection_failed";
        const status = code === "binance_futures_not_configured" ? 503 : code.startsWith("invalid_") ? 400 : 502;
        return json({ error: code }, status, cors);
      }
    }

    if (url.pathname === "/api/brokers/binance-futures/status" && request.method === "GET") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        const configured = env as BrokerEnv;
        if (!configured.BINANCE_FUTURES_CREDENTIALS_TABLE_ID || !configured.APPWRITE_API_KEY) return json({ error: "binance_futures_not_configured" }, 503, cors);
        const row = await binanceSpotRow({ ...configured, BINANCE_SPOT_CREDENTIALS_TABLE_ID: configured.BINANCE_FUTURES_CREDENTIALS_TABLE_ID }, account.$id, "GET") as { user_id?: string; api_key_last4?: string; status?: string; verified_at?: string } | null;
        if (!row) return json({ connected: false, status: "not_connected", tradingEnabled: false }, 200, cors);
        if (row.user_id !== account.$id) return json({ error: "binance_futures_ownership_mismatch" }, 403, cors);
        return json({ connected: row.status === "connected", status: row.status || "unknown", apiKeyLast4: row.api_key_last4 || null, verifiedAt: row.verified_at || null, tradingEnabled: false }, 200, cors);
      } catch { return json({ error: "binance_futures_status_failed" }, 503, cors); }
    }

    if (url.pathname === "/api/brokers/binance-futures/disconnect" && request.method === "POST") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        const configured = env as BrokerEnv;
        if (!configured.BINANCE_FUTURES_CREDENTIALS_TABLE_ID || !configured.APPWRITE_API_KEY) return json({ error: "binance_futures_not_configured" }, 503, cors);
        const row = await binanceSpotRow({ ...configured, BINANCE_SPOT_CREDENTIALS_TABLE_ID: configured.BINANCE_FUTURES_CREDENTIALS_TABLE_ID }, account.$id, "GET") as { user_id?: string } | null;
        if (row && row.user_id !== account.$id) return json({ error: "binance_futures_ownership_mismatch" }, 403, cors);
        await binanceSpotRow({ ...configured, BINANCE_SPOT_CREDENTIALS_TABLE_ID: configured.BINANCE_FUTURES_CREDENTIALS_TABLE_ID }, account.$id, "DELETE");
        return json({ disconnected: true, providerKeyRevoked: false, note: "The encrypted local copy was deleted. Revoke this API key in Binance API Management as well." }, 200, cors);
      } catch { return json({ error: "binance_futures_disconnect_failed" }, 503, cors); }
    }
    if (url.pathname === "/api/brokers/ctrader/connect" && request.method === "POST") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        const body = await request.json().catch(() => ({})) as { redirectPath?: string };
        const result = await startCTraderOAuth(env as BrokerEnv, account, typeof body.redirectPath === "string" ? body.redirectPath : "/", request.headers.get("origin") || "");
        return json(result, 200, cors);
      } catch (error) {
        const message = error instanceof Error ? error.message : "ctrader_connect_failed";
        return json({ error: message }, message === "ctrader_oauth_not_configured" ? 503 : 500, cors);
      }
    }

    if (url.pathname === "/api/brokers/ctrader/callback" && request.method === "GET") {
      try { return await handleCTraderCallback(request, env as BrokerEnv); }
      catch { return json({ error: "ctrader_callback_failed" }, 500); }
    }

    if (url.pathname === "/api/brokers/ctrader/status" && request.method === "GET") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        const configured = env as BrokerEnv;
        if (!configured.CTRADER_GRANTS_TABLE_ID || !configured.APPWRITE_API_KEY) {
          return json({ error: "ctrader_status_not_configured" }, 503, cors);
        }
        const grantId = account.$id.replace(/-/g, "").slice(0, 32);
        const endpoint = `${configured.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${configured.APPWRITE_DATABASE_ID}/tables/${configured.CTRADER_GRANTS_TABLE_ID}/rows/${encodeURIComponent(grantId)}`;
        const response = await fetch(endpoint, {
          headers: { "X-Appwrite-Project": configured.APPWRITE_PROJECT_ID, "X-Appwrite-Key": configured.APPWRITE_API_KEY },
        });
        if (response.status === 404) return json({ connected: false, status: "not_connected" }, 200, cors);
        if (!response.ok) return json({ error: "ctrader_status_failed" }, 503, cors);
        const grant = await response.json() as { user_id?: string; token_expires_at?: string; status?: string; accounts_json?: string; selected_account_id?: string; permission_scope?: string };
        if (grant.user_id !== account.$id) return json({ error: "ctrader_grant_ownership_mismatch" }, 403, cors);
        let accounts: unknown[] = [];
        try { const parsed = JSON.parse(grant.accounts_json || "[]"); if (Array.isArray(parsed)) accounts = parsed.slice(0, 100); } catch { accounts = []; }
        return json({ connected: true, tokenExpiresAt: grant.token_expires_at || null, status: grant.status || "connected", accounts, selectedAccountId: grant.selected_account_id || null, permissionScope: grant.permission_scope || null }, 200, cors);
      } catch {
        return json({ error: "ctrader_status_failed" }, 503, cors);
      }
    }

    if (url.pathname === "/api/brokers/ctrader/discover" && request.method === "POST") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        const configured = env as BrokerEnv;
        if (!configured.CTRADER_GRANTS_TABLE_ID || !configured.APPWRITE_API_KEY || !configured.CTRADER_CLIENT_ID || !configured.CTRADER_CLIENT_SECRET || !configured.BROKER_TOKEN_ENCRYPTION_KEY) return json({ error: "ctrader_discovery_not_configured" }, 503, cors);
        const grantId = account.$id.replace(/-/g, "").slice(0, 32);
        const grant = await appwriteRow(configured, configured.CTRADER_GRANTS_TABLE_ID, grantId, "GET") as { user_id?: string; encrypted_access_token?: string } | null;
        if (!grant || grant.user_id !== account.$id || !grant.encrypted_access_token) return json({ error: "ctrader_not_connected" }, 404, cors);
        const accessToken = await decryptBrokerToken(grant.encrypted_access_token, configured.BROKER_TOKEN_ENCRYPTION_KEY);
        const discovered: Array<{ accountId: string; isLive: boolean; traderLogin: string | null; broker: string; accountType: string | null; permissionScope: string }> = [];
        let lastError: unknown = null;
        for (const host of ["live.ctraderapi.com", "demo.ctraderapi.com"]) {
          let socket: WebSocket | null = null;
          try {
            socket = await openCTraderSocket(host);
            await authenticateCTraderApplication(socket, configured);
            const response = await sendCTraderJsonMessage(socket, 2149, { accessToken }, 2150);
            const rows = Array.isArray(response.ctidTraderAccount) ? response.ctidTraderAccount as Array<Record<string, unknown>> : [];
            for (const item of rows) {
              const accountId = String(item.ctidTraderAccountId || "");
              if (!/^\d{1,20}$/.test(accountId)) continue;
              const isLive = item.isLive === true;
              if ((host.startsWith("live") && !isLive) || (host.startsWith("demo") && isLive)) continue;
              discovered.push({ accountId, isLive, traderLogin: item.traderLogin == null ? null : String(item.traderLogin), broker: String(item.brokerTitleShort || item.brokerName || "cTrader broker").slice(0, 100), accountType: item.accountType == null ? null : ((["HEDGED", "NETTED", "SPREAD_BETTING"] as string[])[Number(item.accountType)] || "UNKNOWN"), permissionScope: Number(response.permissionScope) === 1 ? "SCOPE_TRADE" : Number(response.permissionScope) === 0 ? "SCOPE_VIEW" : "unknown" });
            }
          } catch (error) { lastError = error; }
          finally { try { socket?.close(1000, "account discovery complete"); } catch { /* ignore close errors */ } }
        }
        const unique = [...new Map(discovered.map(item => [item.accountId, item])).values()].slice(0, 100);
        if (!unique.length && lastError) return json({ error: "ctrader_account_discovery_failed" }, 502, cors);
        const scope = unique.some(item => item.permissionScope.includes("TRADE")) ? "SCOPE_TRADE" : unique[0]?.permissionScope || "unknown";
        const base = `${configured.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${configured.APPWRITE_DATABASE_ID}/tables/${configured.CTRADER_GRANTS_TABLE_ID}/rows/${encodeURIComponent(grantId)}`;
        const saved = await fetch(base, { method: "PATCH", headers: { "X-Appwrite-Project": configured.APPWRITE_PROJECT_ID, "X-Appwrite-Key": configured.APPWRITE_API_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ data: { accounts_json: JSON.stringify(unique), accounts_discovered_at: new Date().toISOString(), permission_scope: scope, status: unique.length ? "accounts_discovered" : "no_accounts_found" }, permissions: [] }) });
        if (!saved.ok) return json({ error: "ctrader_account_storage_failed" }, 503, cors);
        return json({ accounts: unique, permissionScope: scope, tradingEnabled: false }, 200, cors);
      } catch { return json({ error: "ctrader_account_discovery_failed" }, 503, cors); }
    }

    if (url.pathname === "/api/brokers/ctrader/select-account" && request.method === "POST") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        const configured = env as BrokerEnv;
        if (!configured.CTRADER_GRANTS_TABLE_ID || !configured.APPWRITE_API_KEY || !configured.CTRADER_CLIENT_ID || !configured.CTRADER_CLIENT_SECRET || !configured.BROKER_TOKEN_ENCRYPTION_KEY) return json({ error: "ctrader_account_selection_not_configured" }, 503, cors);
        const body = await request.json().catch(() => null) as { accountId?: string } | null;
        const accountId = String(body?.accountId || "");
        if (!/^\d{1,20}$/.test(accountId) || !Number.isSafeInteger(Number(accountId))) return json({ error: "invalid_ctrader_account_id" }, 400, cors);
        const grantId = account.$id.replace(/-/g, "").slice(0, 32);
        const grant = await appwriteRow(configured, configured.CTRADER_GRANTS_TABLE_ID, grantId, "GET") as { user_id?: string; encrypted_access_token?: string; accounts_json?: string } | null;
        if (!grant || grant.user_id !== account.$id || !grant.encrypted_access_token) return json({ error: "ctrader_not_connected" }, 404, cors);
        let accounts: Array<{ accountId: string; isLive: boolean; traderLogin: string | null; broker: string; accountType: string | null; permissionScope: string }> = [];
        try { accounts = JSON.parse(grant.accounts_json || "[]") as typeof accounts; } catch { accounts = []; }
        const selected = accounts.find(item => item.accountId === accountId);
        if (!selected) return json({ error: "ctrader_account_not_authorized_for_member" }, 403, cors);
        const accessToken = await decryptBrokerToken(grant.encrypted_access_token, configured.BROKER_TOKEN_ENCRYPTION_KEY);
        const socket = await openCTraderSocket(selected.isLive ? "live.ctraderapi.com" : "demo.ctraderapi.com");
        try {
          await authenticateCTraderApplication(socket, configured);
          await sendCTraderJsonMessage(socket, 2102, { ctidTraderAccountId: Number(accountId), accessToken }, 2103);
        } finally { try { socket.close(1000, "account authorized"); } catch { /* ignore close errors */ } }
        const endpoint = `${configured.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${configured.APPWRITE_DATABASE_ID}/tables/${configured.CTRADER_GRANTS_TABLE_ID}/rows/${encodeURIComponent(grantId)}`;
        const saved = await fetch(endpoint, { method: "PATCH", headers: { "X-Appwrite-Project": configured.APPWRITE_PROJECT_ID, "X-Appwrite-Key": configured.APPWRITE_API_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ data: { selected_account_id: accountId, selected_account_is_live: selected.isLive, status: "account_authorized" }, permissions: [] }) });
        if (!saved.ok) return json({ error: "ctrader_selected_account_storage_failed" }, 503, cors);
        return json({ selectedAccount: selected, tradingEnabled: false }, 200, cors);
      } catch { return json({ error: "ctrader_account_authorization_failed" }, 502, cors); }
    }
    if (url.pathname === "/api/brokers/ctrader/refresh" && request.method === "POST") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        const configured = env as BrokerEnv;
        const { CTRADER_GRANTS_TABLE_ID, CTRADER_CLIENT_ID, CTRADER_CLIENT_SECRET, BROKER_TOKEN_ENCRYPTION_KEY } = configured;
        if (!CTRADER_GRANTS_TABLE_ID || !CTRADER_CLIENT_ID || !CTRADER_CLIENT_SECRET || !BROKER_TOKEN_ENCRYPTION_KEY) {
          return json({ error: "ctrader_refresh_not_configured" }, 503, cors);
        }
        const grantId = account.$id.replace(/-/g, "").slice(0, 32);
        const grant = await appwriteRow(configured, CTRADER_GRANTS_TABLE_ID, grantId, "GET") as {
          user_id?: string; encrypted_refresh_token?: string; encrypted_access_token?: string;
          token_expires_at?: string; granted_scopes?: string; status?: string;
        } | null;
        if (!grant || grant.user_id !== account.$id || !grant.encrypted_refresh_token) {
          return json({ error: "ctrader_not_connected" }, 404, cors);
        }
        const expiresAt = Date.parse(grant.token_expires_at || "");
        if (Number.isFinite(expiresAt) && expiresAt > Date.now() + 120_000) {
          return json({ connected: true, refreshed: false, tokenExpiresAt: grant.token_expires_at, status: grant.status }, 200, cors);
        }
        const refreshToken = await decryptBrokerToken(grant.encrypted_refresh_token, BROKER_TOKEN_ENCRYPTION_KEY);
        const tokenUrl = new URL("https://openapi.ctrader.com/apps/token");
        tokenUrl.search = new URLSearchParams({
          grant_type: "refresh_token", refresh_token: refreshToken,
          client_id: CTRADER_CLIENT_ID, client_secret: CTRADER_CLIENT_SECRET,
        }).toString();
        const tokenResponse = await fetch(tokenUrl, { headers: { Accept: "application/json" } });
        if (!tokenResponse.ok) return json({ error: "ctrader_token_refresh_failed" }, 502, cors);
        const token = await tokenResponse.json() as { accessToken?: string; refreshToken?: string; expiresIn?: number; errorCode?: string };
        if (!token.accessToken || token.errorCode) return json({ error: "ctrader_invalid_refresh_response" }, 502, cors);
        const [access, refresh] = await Promise.all([
          encryptBrokerToken(token.accessToken, BROKER_TOKEN_ENCRYPTION_KEY),
          token.refreshToken
            ? encryptBrokerToken(token.refreshToken, BROKER_TOKEN_ENCRYPTION_KEY)
            : Promise.resolve(grant.encrypted_refresh_token),
        ]);
        const nextExpiry = new Date(Date.now() + Math.max(60, Math.min(Number(token.expiresIn) || 3600, 31536000)) * 1000).toISOString();
        const saved = await fetch(`${configured.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${configured.APPWRITE_DATABASE_ID}/tables/${CTRADER_GRANTS_TABLE_ID}/rows/${encodeURIComponent(grantId)}`, {
          method: "PATCH",
          headers: { "X-Appwrite-Project": configured.APPWRITE_PROJECT_ID, "X-Appwrite-Key": configured.APPWRITE_API_KEY!, "Content-Type": "application/json" },
          body: JSON.stringify({
            data: { user_id: account.$id, encrypted_access_token: access, encrypted_refresh_token: refresh, token_expires_at: nextExpiry, granted_scopes: grant.granted_scopes || "trading", status: "account_discovery_pending" },
            permissions: [],
          }),
        });
        if (!saved.ok) return json({ error: "ctrader_refreshed_token_storage_failed" }, 503, cors);
        return json({ connected: true, refreshed: true, tokenExpiresAt: nextExpiry, status: "account_discovery_pending" }, 200, cors);
      } catch {
        return json({ error: "ctrader_refresh_failed" }, 503, cors);
      }
    }

    if (url.pathname === "/api/brokers/ctrader/disconnect" && request.method === "POST") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        const configured = env as BrokerEnv;
        if (!configured.CTRADER_GRANTS_TABLE_ID || !configured.APPWRITE_API_KEY) {
          return json({ error: "ctrader_disconnect_not_configured" }, 503, cors);
        }
        const grantId = account.$id.replace(/-/g, "").slice(0, 32);
        const endpoint = `${configured.APPWRITE_ENDPOINT.replace(/\/$/, "")}/tablesdb/${configured.APPWRITE_DATABASE_ID}/tables/${configured.CTRADER_GRANTS_TABLE_ID}/rows/${encodeURIComponent(grantId)}`;
        const response = await fetch(endpoint, {
          method: "DELETE",
          headers: { "X-Appwrite-Project": configured.APPWRITE_PROJECT_ID, "X-Appwrite-Key": configured.APPWRITE_API_KEY },
        });
        if (!response.ok && response.status !== 404) return json({ error: "ctrader_disconnect_failed" }, 503, cors);
        return json({ disconnected: true, providerTokenRevoked: false, note: "The local encrypted grant was deleted. Revoke access from your cTrader account settings to invalidate provider authorization." }, 200, cors);
      } catch {
        return json({ error: "ctrader_disconnect_failed" }, 503, cors);
      }
    }

    if (url.pathname === "/api/brokers/okx-futures/connect" && request.method === "POST") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        const configured = env as BrokerEnv;
        if (!configured.OKX_CREDENTIALS_TABLE_ID || !configured.BROKER_TOKEN_ENCRYPTION_KEY || !configured.APPWRITE_API_KEY) return json({ error: "okx_not_configured" }, 503, cors);
        const body = await request.json().catch(() => null) as { apiKey?: string; apiSecret?: string; passphrase?: string } | null;
        const apiKey = typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
        const apiSecret = typeof body?.apiSecret === "string" ? body.apiSecret.trim() : "";
        const passphrase = typeof body?.passphrase === "string" ? body.passphrase : "";
        if (apiKey.length < 16 || apiKey.length > 128 || apiSecret.length < 16 || apiSecret.length > 256 || passphrase.length < 1 || passphrase.length > 128) return json({ error: "invalid_okx_credentials" }, 400, cors);
        const verified = await okxAccount(apiKey, apiSecret, passphrase);
        const [encryptedKey, encryptedSecret, encryptedPassphrase] = await Promise.all([
          encryptBrokerToken(apiKey, configured.BROKER_TOKEN_ENCRYPTION_KEY),
          encryptBrokerToken(apiSecret, configured.BROKER_TOKEN_ENCRYPTION_KEY),
          encryptBrokerToken(passphrase, configured.BROKER_TOKEN_ENCRYPTION_KEY),
        ]);
        await okxRow(configured, account.$id, "PATCH", {
          user_id: account.$id, encrypted_api_key: encryptedKey, encrypted_api_secret: encryptedSecret,
          encrypted_passphrase: encryptedPassphrase, api_key_last4: apiKey.slice(-4), status: "connected",
          verified_at: new Date().toISOString(), account_uid: verified.uid, account_level: verified.accountLevel,
          permissions: verified.permissions.join(","),
        });
        return json({ connected: true, provider: "okx_futures", apiKeyLast4: apiKey.slice(-4), accountUid: verified.uid, accountLevel: verified.accountLevel, permissions: verified.permissions, tradingEnabled: false }, 200, cors);
      } catch (error) {
        const code = error instanceof Error ? error.message : "okx_connection_failed";
        const status = code === "okx_not_configured" ? 503 : code.startsWith("invalid_") || code.includes("permission") || code.includes("read_only") ? 400 : 502;
        return json({ error: code }, status, cors);
      }
    }

    if (url.pathname === "/api/brokers/okx-futures/status" && request.method === "GET") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        const configured = env as BrokerEnv;
        const row = await okxRow(configured, account.$id, "GET") as { user_id?: string; api_key_last4?: string; status?: string; verified_at?: string; account_uid?: string; account_level?: string; permissions?: string } | null;
        if (!row) return json({ connected: false, status: "not_connected", tradingEnabled: false }, 200, cors);
        if (row.user_id !== account.$id) return json({ error: "okx_ownership_mismatch" }, 403, cors);
        return json({ connected: row.status === "connected", status: row.status || "unknown", apiKeyLast4: row.api_key_last4 || null, verifiedAt: row.verified_at || null, accountUid: row.account_uid || null, accountLevel: row.account_level || null, permissions: (row.permissions || "").split(",").filter(Boolean), tradingEnabled: false }, 200, cors);
      } catch (error) { return json({ error: error instanceof Error ? error.message : "okx_status_failed" }, 503, cors); }
    }

    if (url.pathname === "/api/brokers/okx-futures/disconnect" && request.method === "POST") {
      try {
        const account = await authenticate(request, env);
        if (!account) return json({ error: "unauthorized" }, 401, cors);
        const configured = env as BrokerEnv;
        const row = await okxRow(configured, account.$id, "GET") as { user_id?: string } | null;
        if (row && row.user_id !== account.$id) return json({ error: "okx_ownership_mismatch" }, 403, cors);
        await okxRow(configured, account.$id, "DELETE");
        return json({ disconnected: true, providerKeyRevoked: false, tradingEnabled: false, note: "The encrypted local copy was deleted. Revoke this API key in OKX API Management as well." }, 200, cors);
      } catch { return json({ error: "okx_disconnect_failed" }, 503, cors); }
    }

    if (url.pathname === "/api/brokers/capabilities" && request.method === "GET") {
      const account = await authenticate(request, env);
      if (!account) return json({ error: "unauthorized" }, 401, cors);
      const configured = env as BrokerEnv;
      const [ctraderStatesReady, ctraderGrantsReady, spotReady, futuresReady, derivStatesReady, derivGrantsReady, okxReady] = await Promise.all([
        brokerTableReady(configured, configured.CTRADER_OAUTH_STATES_TABLE_ID),
        brokerTableReady(configured, configured.CTRADER_GRANTS_TABLE_ID),
        brokerTableReady(configured, configured.BINANCE_SPOT_CREDENTIALS_TABLE_ID),
        brokerTableReady(configured, configured.BINANCE_FUTURES_CREDENTIALS_TABLE_ID),
        brokerTableReady(configured, configured.DERIV_OAUTH_STATES_TABLE_ID),
        brokerTableReady(configured, configured.DERIV_GRANTS_TABLE_ID),
        brokerTableReady(configured, configured.OKX_CREDENTIALS_TABLE_ID),
      ]);
      return json({
        providers: {
          ctrader: Boolean(configured.CTRADER_CLIENT_ID && configured.CTRADER_CLIENT_SECRET && configured.CTRADER_REDIRECT_URI && configured.BROKER_TOKEN_ENCRYPTION_KEY && ctraderStatesReady && ctraderGrantsReady),
          mt5: false,
          binance_spot: Boolean(configured.BROKER_TOKEN_ENCRYPTION_KEY && spotReady),
          deriv_options: Boolean(configured.DERIV_CLIENT_ID && configured.DERIV_REDIRECT_URI && configured.BROKER_TOKEN_ENCRYPTION_KEY && derivStatesReady && derivGrantsReady),
          binance_futures: Boolean(configured.BROKER_TOKEN_ENCRYPTION_KEY && futuresReady),
          okx_futures: Boolean(configured.BROKER_TOKEN_ENCRYPTION_KEY && okxReady),
        },
        executionEnabled: false,
        note: "A provider is available only when its Appwrite tables are reachable and its required server configuration is present. Account connection does not enable order execution.",
      }, 200, cors);
    }

    if (url.pathname === "/api/admin/owner-teams") {
      try {
        const actor = await authenticate(request, env);
        if (!actor) return json({ error: "unauthorized" }, 401, cors);
        if (!isConfiguredAdmin(actor, env)) return json({ error: "admin_required" }, 403, cors);
        if (!env.APPWRITE_API_KEY || !env.MEMBER_NETWORK_TABLE_ID || !env.GENESIS_ACCOUNT_ID) return json({ error: "owner_management_not_configured" }, 503, cors);
        const base = `${env.APPWRITE_ENDPOINT.replace(/\\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${env.MEMBER_NETWORK_TABLE_ID}/rows`;
        const requestHeaders = { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-Key": env.APPWRITE_API_KEY, "Content-Type": "application/json" };
        const ownerQuery = new URL(base);
        ownerQuery.searchParams.append("queries[]", JSON.stringify({ method: "equal", attribute: "role", values: ["owner"] }));
        ownerQuery.searchParams.append("queries[]", JSON.stringify({ method: "limit", values: [100] }));
        const ownersResponse = await fetch(ownerQuery, { headers: requestHeaders });
        if (!ownersResponse.ok) return json({ error: "owner_teams_unavailable" }, 503, cors);
        const ownersPayload = await ownersResponse.json() as { rows?: Array<Record<string, unknown>> };
        const ownerRows = (ownersPayload.rows || []).filter(row => row.role === "owner" && row.status === "active" && row.user_id !== env.GENESIS_ACCOUNT_ID);
        if (request.method === "GET") {
          const slots = ownerRows.slice(0, 5).map((row, index) => ({
            slot: index + 1, userId: String(row.user_id || ""), email: String(row.email || ""),
            referralCode: String(row.referral_code || ""), createdAt: String(row.created_at || ""),
          }));
          return json({ slots, configuredCount: slots.length, capacity: 5 }, 200, cors);
        }
        if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, cors);
        const body = await request.json().catch(() => null) as { userId?: unknown } | null;
        const userId = typeof body?.userId === "string" ? body.userId.trim() : "";
        if (!/^[a-f0-9-]{36}$/i.test(userId) || userId === env.GENESIS_ACCOUNT_ID) return json({ error: "valid_owner_user_id_required" }, 400, cors);
        if (ownerRows.some(row => row.user_id === userId)) return json({ error: "account_already_an_owner" }, 409, cors);
        if (ownerRows.length >= 5) return json({ error: "all_five_owner_teams_are_assigned" }, 409, cors);
        const userResponse = await fetch(`${env.APPWRITE_ENDPOINT.replace(/\\/$/, "")}/users/${encodeURIComponent(userId)}`, { headers: requestHeaders });
        if (!userResponse.ok) return json({ error: "owner_account_not_found" }, 404, cors);
        const user = await userResponse.json() as { $id: string; email: string; emailVerification?: boolean; status?: boolean };
        if (user.$id !== userId || user.emailVerification !== true || user.status !== true || !user.email) return json({ error: "owner_account_must_be_verified_and_active" }, 400, cors);
        const profileUrl = `${env.APPWRITE_ENDPOINT.replace(/\\/$/, "")}/tablesdb/${env.APPWRITE_DATABASE_ID}/tables/${env.MEMBER_PROFILES_TABLE_ID}/rows/${encodeURIComponent(userId)}`;
        const profileResponse = await fetch(profileUrl, { headers: requestHeaders });
        if (!profileResponse.ok) return json({ error: "owner_candidate_membership_profile_required" }, 403, cors);
        const profile = await profileResponse.json() as { user_id?: string; onboarding_status?: string };
        if (profile.user_id !== userId || profile.onboarding_status !== "approved") return json({ error: "owner_candidate_must_be_approved_member" }, 403, cors);
        const memberUrl = `${base}/${encodeURIComponent(userId)}`;
        const existingResponse = await fetch(memberUrl, { headers: requestHeaders });
        const existing = existingResponse.ok ? await existingResponse.json() as Record<string, unknown> : null;
        if (existing && existing.role === "owner") return json({ error: "account_already_an_owner" }, 409, cors);
        if (existing) {
          const directUrl = new URL(base);
          directUrl.searchParams.append("queries[]", JSON.stringify({ method: "equal", attribute: "sponsor_user_id", values: [userId] }));
          directUrl.searchParams.append("queries[]", JSON.stringify({ method: "limit", values: [1] }));
          const descendants = await fetch(directUrl, { headers: requestHeaders });
          if (!descendants.ok) return json({ error: "owner_candidate_network_check_failed" }, 503, cors);
          const descendantRows = await descendants.json() as { rows?: unknown[] };
          if ((descendantRows.rows || []).length) return json({ error: "owner_candidate_already_has_direct_referrals" }, 409, cors);
        }
        const bytes = crypto.getRandomValues(new Uint8Array(18));
        const referralCode = [...bytes].map(value => value.toString(16).padStart(2, "0")).join("");
        const now = new Date().toISOString();
        const data = {
          row_type: "member", user_id: userId, email: user.email.toLowerCase(),
          referral_code: existing?.referral_code || referralCode, sponsor_user_id: env.GENESIS_ACCOUNT_ID,
          team_owner_id: userId, role: "owner", status: "active",
          created_at: existing?.created_at || now,
        };
        const saved = await fetch(existing ? memberUrl : base, {
          method: existing ? "PATCH" : "POST", headers: requestHeaders,
          body: JSON.stringify(existing ? { data, permissions: [] } : { rowId: userId, data, permissions: [] }),
        });
        if (!saved.ok) return json({ error: "owner_team_assignment_failed" }, 503, cors);
        return json({ assigned: true, slot: ownerRows.length + 1, userId, teamOwnerId: userId }, existing ? 200 : 201, cors);
      } catch {
        return json({ error: "owner_management_unavailable" }, 503, cors);
      }
    }

    if (url.pathname === "/api/company/owners") {
      if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, cors);
      try {
        const ownerAccount = request.headers.has("authorization") ? await authenticate(request, env) : null;
        const companyOwnerResponse = await handleCompanyOwnerRequest(request, env, ownerAccount);
        if (companyOwnerResponse) return withCors(companyOwnerResponse, cors);
      } catch {
        return json({ error: "company_owner_authorization_failed" }, 503, cors);
      }
    }

    if (url.pathname === "/api/admin/payment-orders") {
      const account = await authenticate(request, env);
      if (!account) return json({ error: "unauthorized" }, 401, cors);
      if (!isConfiguredAdmin(account, env)) return json({ error: "admin_required" }, 403, cors);
      const response = await handleAdminPaymentOrders(request, env, account.$id);
      if (response) return withCors(response, cors);
    }

    if (url.pathname === "/api/finance/ledger" || url.pathname === "/api/finance/commissions" || url.pathname === "/api/finance/payment-orders") {
      const account = await authenticate(request, env);
      if (!account) return json({ error: "unauthorized" }, 401, cors);
      const response = await handleBusinessFinanceRequest(request, env, account.$id);
      if (response) return withCors(response, cors);
    }

    if (url.pathname.startsWith("/api/referrals/")) {
      const account = await authenticate(request, env);
      if (!account) return json({ error: "unauthorized" }, 401, cors);
      try {
        if (!(await isApprovedMember(account, env))) {
          return json({ error: "membership_approval_required" }, 403, cors);
        }
      } catch (error) {
        const detail = error instanceof Error ? error.message : "membership_status_unavailable";
        const safeDetail = /^(membership_service_not_configured|membership_status_network_error|membership_status_http_\d{3}|membership_status_unavailable)$/.test(detail)
          ? detail
          : "membership_status_unavailable";
        return json({ error: "membership_verification_unavailable", detail: safeDetail }, 503, cors);
      }
      const response = await handleReferralRequest(request, env, account);
      if (response) return withCors(response, cors);
    }

    return json({ error: "not_found" }, 404, cors);
  },
};
