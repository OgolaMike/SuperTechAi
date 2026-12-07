import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const workerPath = path.join(root, 'workers/independent-api/src/index.ts');
const configPath = path.join(root, 'workers/independent-api/wrangler.toml');
const companySettingsPath = path.join(root, 'workers/independent-api/src/company-payment-address.ts');
const referralsPath = path.join(root, 'workers/independent-api/src/referrals.ts');
const financePath = path.join(root, 'workers/independent-api/src/business-finance.ts');
const newsIntelligencePath = path.join(root, 'workers/independent-api/src/news-intelligence.ts');
const academyProvisionPath = path.join(root, 'scripts/provision-appwrite-academy.mjs');
const worker = fs.readFileSync(workerPath, 'utf8');
const config = fs.readFileSync(configPath, 'utf8');
const companySettings = fs.readFileSync(companySettingsPath, 'utf8');
const referrals = fs.readFileSync(referralsPath, 'utf8');
const businessFinance = fs.readFileSync(financePath, 'utf8');
const newsIntelligence = fs.readFileSync(newsIntelligencePath, 'utf8');
const provision = fs.readFileSync(academyProvisionPath, 'utf8');
const failures = [];

for (const [label, condition] of [
  ['Appwrite JWT validation', worker.includes('X-Appwrite-JWT')],
  ['server API key is read from secret binding', worker.includes('APPWRITE_API_KEY')],
  ['profile row ID is derived from verified account', worker.includes('const rowId = account.$id')],
  ['profile ownership is checked', worker.includes('row.user_id !== account.$id')],
  ['row read permission is member-scoped', worker.includes('read("user:')],
  ['row update permission is member-scoped', worker.includes('update("user:')],
  ['new profile rows receive member-scoped read/update permissions', worker.slice(worker.indexOf('if (method === "GET")'), worker.indexOf('if (method === "PATCH")')).includes('permissions: [`read("user:')],
  ['only display name is accepted from profile payload', worker.includes('typeof body.displayName !== "string"')],
  ['unknown routes are rejected', worker.includes('error: "not_found"')],
  ['Personal AI endpoint requires a verified Appwrite identity', worker.includes('/api/personal-ai') && worker.includes('authenticate(request, env)')],
  ['Personal AI endpoint enforces approved membership', worker.includes('isApprovedMember(account, env)') && worker.includes('approved_membership_required')],
  ['Personal AI uses only a server-side OpenAI secret', worker.includes('env.OPENAI_API_KEY') && !/^OPENAI_API_KEY\\s*=/m.test(config)],
  ['Personal AI request context is bounded and sanitized', worker.includes('personal_ai_request_too_large') && worker.includes('body!.history.slice(-12)')],
  ['Personal AI does not claim persistent memory', worker.includes('memory: "session_only"')],
  ['Academy API requires verified Appwrite identity', worker.includes('/api/academy/') && worker.includes('authenticate(request, env)')],
  ['Academy API enforces approved membership', worker.includes('isApprovedMember(account, env)') && worker.includes('approved_membership_required')],
  ['Academy lesson reads expose published lessons only', worker.includes('attribute: "status", values: ["published"]')],
  ['Academy lesson generation is admin-only', worker.includes('if (!admin) return json({ error: "admin_required" }, 403, cors)') && worker.includes('/api/academy/lessons/generate')],
  ['Academy publishing is admin-only', worker.includes('/api/academy/lessons/publish') && worker.includes('published_by: account.$id')],
  ['Academy AI generation uses server-side secret', worker.includes('env.OPENAI_API_KEY') && worker.includes('academy_generation_failed')],
  ['Academy discussion posts are bound to authenticated member', worker.includes('user_id: account.$id, lesson_id: lessonId, message')],
  ['Academy discussions are limited to member-owned rows', worker.includes('attribute: "user_id", values: [account.$id]')],
  ['Academy tables are configured for Appwrite', config.includes('ACADEMY_LESSONS_TABLE_ID') && config.includes('ACADEMY_DISCUSSIONS_TABLE_ID')],
  ['Academy progress is scoped to authenticated member', worker.includes('/api/academy/progress') && worker.includes('attribute: "user_id", values: [account.$id]')],
  ['Academy progress only accepts published lesson IDs', worker.includes('publishedIds.has(id)')],
  ['Academy progress table is configured for Appwrite', config.includes('ACADEMY_PROGRESS_TABLE_ID')],
  ['Academy progress PUT requests are routed', worker.includes('["GET", "POST", "PUT", "PATCH"].includes(request.method)')],
  ['Academy video listing returns published videos only', worker.includes('url.pathname === "/api/academy/videos"') && worker.includes('attribute: "status", values: ["published"]')],
  ['Academy video streaming requires published metadata and Appwrite storage', worker.includes('video.status !== "published"') && worker.includes('/storage/buckets/') && worker.includes('X-Appwrite-Key')],
  ['HTML video playback uses an authenticated session JWT', worker.includes('url.searchParams.get("jwt")') && worker.includes('playbackHeaders.set("Authorization", "Bearer " + playbackJwt)')],
  ['Academy video metadata table and private bucket are configured', config.includes('ACADEMY_VIDEOS_TABLE_ID') && config.includes('ACADEMY_VIDEO_BUCKET_ID') && provision.includes('fileSecurity: true')],
  ['Academy lesson and progress APIs remain available without video bucket configuration', worker.includes('!env.ACADEMY_PROGRESS_TABLE_ID)') && !worker.slice(worker.indexOf('academy_backend_not_configured'), worker.indexOf('const admin = isConfiguredAdmin')).includes('ACADEMY_VIDEO_BUCKET_ID')],
  ['Video routes fail closed when private storage is not configured', worker.includes('if (!env.ACADEMY_VIDEOS_TABLE_ID || !env.ACADEMY_VIDEO_BUCKET_ID)')],
  ['Academy video uploads are admin-only and MP4 bounded', worker.includes('/api/academy/videos/upload') && worker.includes('if (!admin) return json({ error: "admin_required"') && worker.includes('file.type !== "video/mp4"')],
  ['Academy video publishing is admin-only', worker.includes('/api/academy/videos/publish') && worker.includes('status: "published"')],
  ['Video file uploads use server-side Appwrite storage credentials', worker.includes('chunkForm.append("fileId"') && worker.includes('"X-Appwrite-Key": env.APPWRITE_API_KEY!')],
  ['Academy video uploads follow Appwrite 5 MB chunk protocol', worker.includes('const chunkSize = 5 * 1024 * 1024') && worker.includes('Content-Range') && worker.includes('X-Appwrite-ID')],
  ['signal history is scoped to the authenticated member', worker.includes('column: "user_id", values: [account.$id]')],
  ['signal history uses deterministic member-specific row IDs', worker.includes('sha256(`${account.$id}|${record.signal_key}`)')],
  ['signal history batches are bounded', worker.includes('body.records.length > 50') && worker.includes('contentLength > 64_000')],
  ['signal records accept all sixteen timeframes including 10s, 15s, and 30s', worker.includes("'10s': 10, '15s': 15, '30s': 30, M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H2: 7200, H3: 10800, H4: 14400, H6: 21600, H8: 28800, H12: 43200, D1: 86400, W1: 604800")],
  ['referral API enforces company membership approval', worker.includes('isApprovedMember') && worker.includes('membership_approval_required')],
  ['company genesis root is bootstrapped idempotently', referrals.includes('ensureGenesisRootRow') && referrals.includes('company_genesis_profile_invalid')],
  ['approved members without an upline can be assigned to company genesis', referrals.includes('/api/referrals/assign-genesis') && referrals.includes('sponsor_user_id: genesis.user_id')],
  ['signal records remain Worker-only', worker.includes('permissions: []')],
  ['alert preferences are scoped to the authenticated member', worker.includes('ALERT_PREFERENCES_TABLE_ID') && worker.includes('row.user_id !== account.$id')],
  ['missing alert preference rows preserve local choices', worker.includes('exists: false') && worker.includes('exists: true')],
  ['alert preference writes accept only bounded modes and assets', worker.includes('entries.length > 100') && worker.includes('modes.includes(String(mode))')],
  ['alert preferences are Worker-only', worker.includes('default_asset_mode: String(settings.defaultAssetMode)') && worker.includes('permissions: []')],
  ['signal history writes whitelist accepted columns', worker.includes('const safeRecord = {') && !worker.slice(worker.indexOf('if (url.pathname === "/api/signals" && request.method === "POST")'), worker.indexOf('if (url.pathname === "/api/profile"')).includes('...record, user_id:')],
  ['cTrader OAuth start requires a verified Appwrite account', worker.includes('startCTraderOAuth(env as BrokerEnv, account')],
  ['cTrader OAuth state is hashed', worker.includes('state_hash: await sha256(state)')],
  ['cTrader OAuth state expires', worker.includes('Date.now() + 10 * 60_000')],
  ['cTrader OAuth state rows are Worker-only', !worker.slice(worker.indexOf('async function startCTraderOAuth'), worker.indexOf('async function handleCTraderCallback')).includes('permissions:')],
  ['encrypted cTrader grants are Worker-only', !worker.slice(worker.indexOf('async function handleCTraderCallback'), worker.indexOf('export default')).includes('grantPermissions') && !worker.slice(worker.indexOf('async function handleCTraderCallback'), worker.indexOf('export default')).includes('read("user:') && !worker.slice(worker.indexOf('async function handleCTraderCallback'), worker.indexOf('export default')).includes('update("user:')],
  ['new cTrader grants have no client permissions', worker.includes('rowId: grantId, data: grantData, permissions: []')],
  ['cTrader tokens are AES-GCM encrypted before storage', worker.includes('AES-GCM') && worker.includes('encrypted_access_token: access')],
  ['cTrader callback returns members to the app without exposing tokens', worker.includes('destination.searchParams.set("ctrader", "connected")') && worker.includes('Response.redirect(destination.toString(), 302)')],
  ['cTrader OAuth state is atomically deleted before token exchange', worker.includes('appwriteRow(env, CTRADER_OAUTH_STATES_TABLE_ID, row.$id, "DELETE")') && worker.indexOf('appwriteRow(env, CTRADER_OAUTH_STATES_TABLE_ID, row.$id, "DELETE")') < worker.indexOf('https://openapi.ctrader.com/apps/token')],
  ['Binance Spot connection requires verified Appwrite identity', worker.includes('/api/brokers/binance-spot/connect') && worker.includes('authenticate(request, env)')],
  ['Binance Spot API credentials are verified with signed account request', worker.includes('binanceSpotAccount(apiKey, apiSecret)') && worker.includes('X-MBX-APIKEY')],
  ['Binance Spot withdrawal permission must remain disabled', worker.includes('data.canWithdraw !== false')],
  ['Binance Spot credentials are encrypted before Appwrite storage', worker.includes('encrypted_api_key: encryptedKey') && worker.includes('encrypted_api_secret: encryptedSecret') && worker.includes('encryptBrokerToken(apiKey')],
  ['Binance Spot credential rows are Worker-only', worker.includes('api_key_last4: apiKey.slice(-4)') && worker.includes('permissions: []')],
  ['Binance Spot status never returns credential ciphertext', worker.includes('/api/brokers/binance-spot/status') && worker.includes('apiKeyLast4: row.api_key_last4')],
  ['Binance Spot disconnect deletes only the authenticated member row', worker.includes('/api/brokers/binance-spot/disconnect') && worker.includes('binanceSpotRow(configured, account.$id, "DELETE")')],
  ['Binance Spot order execution remains disabled', worker.includes('binance_spot: Boolean(configured.BINANCE_SPOT_CREDENTIALS_TABLE_ID') && worker.includes('executionEnabled: false')],
  ['Binance Futures connection requires authenticated member identity', worker.includes('/api/brokers/binance-futures/connect') && worker.includes('authenticate(request, env)')],
  ['Binance Futures account verification uses signed USD-M endpoint', worker.includes('https://fapi.binance.com/fapi/v3/account?') && worker.includes('binanceFuturesAccount(apiKey, apiSecret)')],
  ['Binance Futures connection requires withdrawals disabled', worker.includes('data.canWithdraw !== false')],
  ['Binance Futures credentials are encrypted before Appwrite storage', worker.includes('provider: "binance_futures"') && worker.includes('encrypted_api_secret: encryptedSecret')],
  ['Binance Futures status and disconnect are member-scoped', worker.includes('/api/brokers/binance-futures/status') && worker.includes('/api/brokers/binance-futures/disconnect') && worker.includes('binance_futures_ownership_mismatch')],
  ['Binance Futures order execution remains disabled', worker.includes('binance_futures: Boolean(configured.BINANCE_FUTURES_CREDENTIALS_TABLE_ID') && worker.includes('executionEnabled: false')],
  ['broker execution remains disabled by capability response', worker.includes('executionEnabled: false')],
  ['broker POST routes are allowed by CORS', worker.includes('GET, POST, PUT, PATCH') && worker.includes('DELETE, OPTIONS')],
  ['cTrader status endpoint returns no token material', worker.includes('/api/brokers/ctrader/status') && worker.includes('tokenExpiresAt: grant.token_expires_at')],
  ['cTrader discovery uses outbound JSON WebSocket on port 5036', worker.includes('new WebSocket(`wss://${host}:5036`)')],
  ['cTrader discovery follows official application and account-list message IDs', worker.includes('sendCTraderJsonMessage(socket, 2100') && worker.includes('sendCTraderJsonMessage(socket, 2149')],
  ['cTrader account selection verifies account authorization before storing selection', worker.includes('sendCTraderJsonMessage(socket, 2102') && worker.includes('selected_account_id: accountId')],
  ['cTrader account discovery remains non-executing', worker.includes('tradingEnabled: false') && !worker.includes('/api/brokers/ctrader/place-order')],
  ['cTrader token refresh decrypts the stored refresh token', worker.includes('decryptBrokerToken(grant.encrypted_refresh_token')],
  ['cTrader refresh rotates and re-encrypts tokens', worker.includes('ctrader_token_refresh_failed') && worker.includes('encryptBrokerToken(token.accessToken')],
  ['cTrader refresh clears legacy client row permissions', worker.includes('permissions: [],')],
  ['cTrader disconnect deletes only the member grant', worker.includes('/api/brokers/ctrader/disconnect') && worker.includes('method: "DELETE"')],
  ['cTrader disconnect does not falsely claim provider revocation', worker.includes('providerTokenRevoked: false')],
  ['Deriv OAuth uses Authorization Code with PKCE', worker.includes('code_challenge_method: "S256"') && worker.includes('https://auth.deriv.com/oauth2/token')],
  ['Deriv OAuth state is hashed and expires', worker.includes('state_hash: await sha256(state)') && worker.includes('Date.now() + 10 * 60_000')],
  ['Deriv PKCE verifier is encrypted before Appwrite storage', worker.includes('encrypted_code_verifier: await encryptBrokerToken(verifier') && worker.includes('decryptBrokerToken(row.encrypted_code_verifier')],
  ['Deriv OAuth callback validates state before exchanging the code', worker.indexOf('const row = found.rows?.[0]') < worker.indexOf('https://auth.deriv.com/oauth2/token')],
  ['Deriv access token is encrypted before storage', worker.includes('encrypted_access_token: encrypted')],
  ['Deriv account selection is restricted to the authenticated member account list', worker.includes('deriv_account_not_authorized') && worker.includes('selected_account_id: accountId')],
  ['Deriv disconnect deletes only the authenticated member grant', worker.includes('derivRow(configured, configured.DERIV_GRANTS_TABLE_ID, grantId, "DELETE")')],
  ['Deriv account connection does not enable contract execution', worker.includes('deriv_options: Boolean(configured.DERIV_CLIENT_ID') && worker.includes('executionEnabled: false')],
  ['existing company profile keeps configured email-based admin access', worker.includes('const isAdmin = isConfiguredAdmin(account, env);')],
  ['member approvals paginate through the Appwrite user directory', worker.includes('query.set("cursorAfter", cursorAfter)') && worker.includes('member_directory_pagination_failed') && worker.includes('member_directory_limit_reached')],
  ['production and staging allowed origins are configured', config.includes('ALLOWED_ORIGIN = "https://main.supertechai.pages.dev,https://supertechai-appwrite.pages.dev"')],
  ['origin guard checks each configured origin independently', worker.includes('allowedOrigins.includes(origin)') && worker.includes('if (origin && !originAllowed)')],
  ['preflight requests accept every configured origin', worker.includes('if (!originAllowed) return new Response(null, { status: 403 })')],
  ['API key is not hard-coded in Wrangler vars', !/^APPWRITE_API_KEY\\s*=/m.test(config)],
  ['legacy Worker is not targeted', config.includes('name = "supertechai-independent-api"') && !config.includes('name = "supertechai-api"')],
  ['company payment address route is wired into the independent Worker', worker.includes('handleCompanyPaymentAddress') && worker.includes('if (companyPaymentAddressResponse) return companyPaymentAddressResponse;')],
  ['company settings table binding exists in Worker environment and Wrangler config', worker.includes('COMPANY_SETTINGS_TABLE_ID?: string;') && config.includes('COMPANY_SETTINGS_TABLE_ID = "company_settings"')],
  ['company payment address endpoint requires an Appwrite JWT', companySettings.includes('X-Appwrite-JWT') && companySettings.includes('/^Bearer\\s+(.+)$/i')],
  ['company payment address reads require verified active accounts', companySettings.includes('account.emailVerification && account.status')],
  ['only allowlisted company admins can update the receiving address', companySettings.includes('if (!isCompanyAdmin(account, env)) return response({ error: "company_admin_required" }, 403, cors)')],
  ['company settings rows remain inaccessible to client SDKs', companySettings.includes('permissions: []')],
  ['TRON receiving address uses Base58Check validation', companySettings.includes('async function isValidTronAddress') && companySettings.includes('crypto.subtle.digest("SHA-256"')],
  ['member endpoint returns only the public receiving address', companySettings.includes('receivingAddress: typeof existing?.receiving_address')],
  ['member referral routes are connected to the authenticated Worker', worker.includes('handleReferralRequest') && worker.includes('if (url.pathname.startsWith("/api/referrals/"))')],
  ['company owner provisioning is restricted to Genesis JWT or private token', referrals.includes('x-genesis-token') && referrals.includes('GENESIS_ADMIN_TOKEN') && referrals.includes('account?.$id === env.GENESIS_ACCOUNT_ID')],
  ['Company Account owner provisioning validates the signed Appwrite identity', worker.includes('request.headers.has("authorization") ? await authenticate(request, env) : null')],
  ['member referral attribution is resolved from an existing referral code', referrals.includes('findByCode(env, referralCode)') && referrals.includes('sponsor_user_id: sponsor.user_id') && referrals.includes('team_owner_id: sponsor.team_owner_id')],
  ['member network creation is idempotent on concurrent requests', referrals.includes('response.status === 409') && referrals.includes('getRow(env, rowId)')],
  ['member network results are paginated', referrals.includes('method: "limit", values: [100]') && referrals.includes('method: "offset", values: [offset]')],
  ['member network table binding is configured', config.includes('MEMBER_NETWORK_TABLE_ID = "member_network"')],
  ['financial ledger and commission routes require Appwrite identity', worker.includes('handleBusinessFinanceRequest') && worker.includes('const account = await authenticate(request, env)')],
  ['financial history endpoints remain read-only and payment submission is explicitly scoped', businessFinance.includes('request.method !== "GET"') && businessFinance.includes('/api/finance/payment-orders') && businessFinance.includes('request.method !== "POST"') && businessFinance.includes('membershipActivated: false') && businessFinance.includes('commissionsReleased: false')],
  ['payment submission requires assigned sponsor and team owner', businessFinance.includes('verified_member_network_assignment_required') && businessFinance.includes('sponsor_user_id') && businessFinance.includes('team_owner_id')],
  ['payment orders bind to company wallet snapshot and TRON USDT TRC20', businessFinance.includes('receiving_address_snapshot: receivingAddress') && businessFinance.includes('network: "TRON"') && businessFinance.includes('token_standard: "TRC20"')],
  ['payment transaction hashes must be unique 64-character hex values', businessFinance.includes('/^[a-f0-9]{64}$/') && businessFinance.includes('transaction_hash_already_submitted')],
  ['payment orders are private and audit events are recorded', businessFinance.includes('permissions: []') && businessFinance.includes('createPaymentAudit')],
  ['membership payment tables are bound in Worker configuration', worker.includes('MEMBERSHIP_PAYMENT_ORDERS_TABLE_ID?: string;') && config.includes('MEMBERSHIP_PAYMENT_ORDERS_TABLE_ID = "membership_payment_orders"') && config.includes('MEMBERSHIP_PAYMENT_AUDIT_TABLE_ID = "membership_payment_audit"')],
  ['payment review is protected by configured company admin authentication', worker.includes('handleAdminPaymentOrders') && worker.includes('if (!isConfiguredAdmin(account, env)) return json({ error: "admin_required" }, 403, cors)')],
  ['payment verification checks only confirmed transfers to the snapshotted company wallet', businessFinance.includes('only_confirmed", "true"') && businessFinance.includes('only_to", "true"') && businessFinance.includes('order.receiving_address_snapshot')],
  ['payment verification pins official Tether TRON contract and exact six-decimal amount', businessFinance.includes('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t') && businessFinance.includes('token_info?.decimals === 6') && businessFinance.includes('BigInt(item.value || "0") === BigInt(order.amount_usdt_micros)')],
  ['payment verification requires a configured TronGrid API key', worker.includes('TRONGRID_API_KEY?: string;') && businessFinance.includes('if (!env.TRONGRID_API_KEY) return json({ error: "trongrid_api_key_not_configured" }, 503)')],
  ['verified payments do not activate membership or release commissions', businessFinance.includes('membershipActivated: false') && businessFinance.includes('commissionsReleased: false') && businessFinance.includes('status: nextStatus')],
  ['payment review writes immutable audit facts', businessFinance.includes('verified_facts_json: facts ? JSON.stringify(facts)') && businessFinance.includes('payment_verified')],
  ['news intelligence is routed through the authenticated independent Worker', worker.includes('handleNewsIntelligence') && worker.includes('url.pathname === "/api/news-intelligence"') && worker.includes('return handleNewsIntelligence(request, env, cors)')],
  ['news intelligence reuses the shared Appwrite JWT and approved-membership gate before serving content', worker.includes('const account = await authenticate(request, env)') && worker.includes('const approved = await isApprovedMember(account, env)') && worker.includes('url.pathname === "/api/news-intelligence"')],
  ['news headlines have a public RSS fallback when GDELT is unavailable', newsIntelligence.includes('news.google.com/rss/search') && newsIntelligence.includes('Google News RSS backup')],
  ['news RSS fallback preserves the selected market category', newsIntelligence.includes('equities: "stock market equities Nasdaq S&P 500 earnings shares"') && newsIntelligence.includes('commodities: "gold crude oil natural gas copper commodities"')],
  ['news AI is optional and uses a Worker secret binding', newsIntelligence.includes('OPENAI_API_KEY') && newsIntelligence.includes('api.openai.com/v1/chat/completions') && config.includes('OPENAI_NEWS_MODEL')],
  ['headline AI is grounded in supplied headlines and defaults to WAIT', newsIntelligence.includes('A headline alone is weak evidence') && newsIntelligence.includes('Default to WAIT')],
  ['released-event AI requires actual and forecast values', newsIntelligence.includes('event.actual?.trim()') && newsIntelligence.includes('event.forecast?.trim()')],
  ['calendar AI maps only defensible asset relationships and avoids price levels', newsIntelligence.includes('Do not invent prices or levels')],
  ['economic calendar preserves source confidence and reschedule metadata', newsIntelligence.includes('moved_from: String(e.moved_from') && newsIntelligence.includes('confidence: String(e.confidence')],
  ['OpenAI API key is not committed to Wrangler vars', !/^OPENAI_API_KEY\\s*=/m.test(config)],
  ['Genesis secrets are not committed to Wrangler vars', !/^GENESIS_(ACCOUNT_ID|ADMIN_TOKEN)\\s*=/m.test(config)],

  ['browser push subscription API requires an authenticated Appwrite member', worker.includes('/api/push/subscription') && worker.includes('authenticate(request, env)') && worker.includes('isApprovedMember(account, env)')],
  ['browser push subscription records are encrypted before storage', worker.includes('AES-GCM') && worker.includes('encrypted_subscription: encrypted')],
  ['browser push subscription updates and deletes enforce member ownership', worker.includes('push_subscription_owner_mismatch') && worker.includes('row.user_id !== account.$id')],
  ['browser push configuration exposes only the public VAPID key', worker.includes('/api/push/config') && worker.includes('publicKey: env.VAPID_PUBLIC_KEY || null')],
  ['browser unsubscribe is permitted by CORS preflight', worker.includes('access-control-allow-methods') && worker.includes('DELETE')],

  ['company payment address never handles private keys', !/private.?key|seed.?phrase/i.test(companySettings)],

]) {
  if (!condition) failures.push(label);
}

if (failures.length) {
  console.error('Independent Worker contract check failed:');
  failures.forEach((failure) => console.error('- ' + failure));
  process.exit(1);
}

console.log('Independent Worker contract check passed.');
