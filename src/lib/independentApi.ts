import type { VirtualAccountState } from '@/lib/virtualTradingAccount';
import { appwriteRequest } from '@/lib/appwrite';

const apiBase = (
  import.meta.env.VITE_INDEPENDENT_API_URL ||
  'https://supertechai-independent-api.mikedavid45.workers.dev'
).replace(/\/$/, '');

type CachedAppwriteJwt = { token: string; expiresAt: number };
let cachedAppwriteJwt: CachedAppwriteJwt | null = null;
let appwriteJwtRequest: Promise<string> | null = null;

// Independent API requests share one short-lived Appwrite JWT instead of
// creating a new JWT for every signal batch, refresh, and background sync.
// Keep the token in memory only and refresh before its ten-minute lifetime ends.
async function getIndependentApiJwt(): Promise<string> {
  if (cachedAppwriteJwt && cachedAppwriteJwt.expiresAt > Date.now()) return cachedAppwriteJwt.token;
  if (appwriteJwtRequest) return appwriteJwtRequest;
  appwriteJwtRequest = appwriteRequest<{ jwt: string }>('/account/jwts', {
    method: 'POST',
    body: { duration: 600 },
  }).then(({ jwt }) => {
    if (!jwt) throw new Error('Appwrite did not return an API token.');
    cachedAppwriteJwt = { token: jwt, expiresAt: Date.now() + 8 * 60 * 1000 };
    return jwt;
  }).finally(() => { appwriteJwtRequest = null; });
  return appwriteJwtRequest;
}

type ApiIdentity = {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
};

export type IndependentProfile = {
  id: string;
  displayName: string;
  username: string;
  onboardingStatus: string;
};

async function authenticatedRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!apiBase) throw new Error('The independent API has not been configured for this deployment.');

  const jwt = await getIndependentApiJwt();

  let response: Response;
  try {
    response = await fetch(`${apiBase}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${jwt}`,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
      cache: 'no-store',
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error('The SuperTech AI service could not be reached from this device. Check your internet connection and retry. If the problem continues, the Appwrite API or its cross-origin configuration needs attention.');
    }
    throw error;
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = [payload.detail, payload.message, payload.error].find((value): value is string => typeof value === 'string' && value.trim().length > 0);
    throw new Error(message || 'The independent service could not complete your request.');
  }
  return payload as T;
}

export function getIndependentApiIdentity(): Promise<ApiIdentity> {
  return authenticatedRequest<ApiIdentity>('/api/me');
}

export function getIndependentProfile(): Promise<IndependentProfile> {
  return authenticatedRequest<IndependentProfile>('/api/profile');
}

export function updateIndependentProfile(displayName: string): Promise<IndependentProfile> {
  return authenticatedRequest<IndependentProfile>('/api/profile', {
    method: 'PATCH',
    body: JSON.stringify({ displayName }),
  });
}

export function updateIndependentUsername(username: string): Promise<IndependentProfile> {
  return authenticatedRequest<IndependentProfile>('/api/profile', {
    method: 'PATCH',
    body: JSON.stringify({ username }),
  });
}

export type BrokerCapabilities = {
  providers: {
    ctrader: boolean;
    mt5: boolean;
    binance_spot: boolean;
    deriv_options: boolean;
    binance_futures: boolean;
    okx_futures: boolean;
  };
  executionEnabled: boolean;
  note: string;
};
export function getBrokerCapabilities(): Promise<BrokerCapabilities> {
  return authenticatedRequest<BrokerCapabilities>('/api/brokers/capabilities');
}

export type CTraderAccount = {
  accountId: string;
  isLive: boolean;
  traderLogin: string | null;
  broker: string;
  accountType: string | null;
  permissionScope: string;
};

export type CTraderConnectionStatus = {
  connected: boolean;
  status: string;
  tokenExpiresAt?: string | null;
  accounts?: CTraderAccount[];
  selectedAccountId?: string | null;
  permissionScope?: string | null;
};

export function getCTraderConnectionStatus(): Promise<CTraderConnectionStatus> {
  return authenticatedRequest<CTraderConnectionStatus>('/api/brokers/ctrader/status');
}

export function startCTraderConnection(redirectPath = '/'): Promise<{ authorizationUrl: string; expiresAt: string }> {
  return authenticatedRequest<{ authorizationUrl: string; expiresAt: string }>('/api/brokers/ctrader/connect', {
    method: 'POST',
    body: JSON.stringify({ redirectPath }),
  });
}

export function discoverCTraderAccounts(): Promise<{ accounts: CTraderAccount[]; permissionScope: string; tradingEnabled: false }> {
  return authenticatedRequest<{ accounts: CTraderAccount[]; permissionScope: string; tradingEnabled: false }>('/api/brokers/ctrader/discover', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function selectCTraderAccount(accountId: string): Promise<{ selectedAccount: CTraderAccount; tradingEnabled: false }> {
  return authenticatedRequest<{ selectedAccount: CTraderAccount; tradingEnabled: false }>('/api/brokers/ctrader/select-account', {
    method: 'POST',
    body: JSON.stringify({ accountId }),
  });
}
export function refreshCTraderConnection(): Promise<{ connected: boolean; refreshed: boolean; tokenExpiresAt?: string; status?: string }> {
  return authenticatedRequest<{ connected: boolean; refreshed: boolean; tokenExpiresAt?: string; status?: string }>('/api/brokers/ctrader/refresh', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function disconnectCTraderConnection(): Promise<{ disconnected: boolean; providerTokenRevoked: false; note: string }> {
  return authenticatedRequest<{ disconnected: boolean; providerTokenRevoked: false; note: string }>('/api/brokers/ctrader/disconnect', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function fetchIndependentSignalRecords(): Promise<{ records: Array<Record<string, unknown>> }> {
  return authenticatedRequest<{ records: Array<Record<string, unknown>> }>('/api/signals');
}

export function upsertIndependentSignalRecords(records: Array<Record<string, unknown>>): Promise<{ saved: number }> {
  return authenticatedRequest<{ saved: number }>('/api/signals', {
    method: 'POST',
    body: JSON.stringify({ records }),
  });
}

export type IndependentAlertPreferences = {
  categories: Record<string, string>;
  assets: Record<string, string>;
  defaultAssetMode: string;
};

export function fetchIndependentAlertPreferences(): Promise<{ settings: IndependentAlertPreferences; exists: boolean }> {
  return authenticatedRequest<{ settings: IndependentAlertPreferences; exists: boolean }>('/api/alert-preferences');
}

export function saveIndependentAlertPreferences(settings: IndependentAlertPreferences): Promise<{ settings: IndependentAlertPreferences }> {
  return authenticatedRequest<{ settings: IndependentAlertPreferences }>('/api/alert-preferences', {
    method: 'PUT',
    body: JSON.stringify({ settings }),
  });
}

export function fetchIndependentSuperSignalRecords(): Promise<{ records: Array<Record<string, unknown>> }> {
  return authenticatedRequest<{ records: Array<Record<string, unknown>> }>('/api/super-signals');
}

export function upsertIndependentSuperSignalRecords(records: Array<Record<string, unknown>>): Promise<{ saved: number }> {
  return authenticatedRequest<{ saved: number }>('/api/super-signals', { method: 'POST', body: JSON.stringify({ records }) });
}

export type BinanceSpotConnectionStatus = { connected: boolean; status: string; apiKeyLast4?: string | null; verifiedAt?: string | null; tradingEnabled: false };
export function getBinanceSpotConnectionStatus(): Promise<BinanceSpotConnectionStatus> {
  return authenticatedRequest<BinanceSpotConnectionStatus>('/api/brokers/binance-spot/status');
}
export function connectBinanceSpot(apiKey: string, apiSecret: string): Promise<{ connected: boolean; apiKeyLast4: string; tradingEnabled: false }> {
  return authenticatedRequest('/api/brokers/binance-spot/connect', { method: 'POST', body: JSON.stringify({ apiKey, apiSecret }) });
}
export function disconnectBinanceSpot(): Promise<{ disconnected: boolean; providerKeyRevoked: false; note: string }> {
  return authenticatedRequest('/api/brokers/binance-spot/disconnect', { method: 'POST', body: JSON.stringify({}) });
}

export type OkxConnectionStatus = { connected: boolean; status: string; apiKeyLast4?: string | null; verifiedAt?: string | null; accountUid?: string | null; accountLevel?: string | null; permissions?: string[]; tradingEnabled: false };
export function getOkxConnectionStatus(): Promise<OkxConnectionStatus> {
  return authenticatedRequest<OkxConnectionStatus>('/api/brokers/okx-futures/status');
}
export function connectOkx(apiKey: string, apiSecret: string, passphrase: string): Promise<{ connected: boolean; apiKeyLast4: string; accountUid: string; accountLevel: string; permissions: string[]; tradingEnabled: false }> {
  return authenticatedRequest('/api/brokers/okx-futures/connect', { method: 'POST', body: JSON.stringify({ apiKey, apiSecret, passphrase }) });
}
export function disconnectOkx(): Promise<{ disconnected: boolean; providerKeyRevoked: false; note: string }> {
  return authenticatedRequest('/api/brokers/okx-futures/disconnect', { method: 'POST', body: JSON.stringify({}) });
}

export type DerivAccount = { accountId: string; accountType: string; currency: string; isDemo: boolean };
export type DerivConnectionStatus = {
  connected: boolean; status: string; expiresAt?: string | null;
  accounts: DerivAccount[]; selectedAccountId: string; tradingEnabled: false;
};
export function getDerivConnectionStatus(): Promise<DerivConnectionStatus> {
  return authenticatedRequest<DerivConnectionStatus>('/api/brokers/deriv/status');
}
export function startDerivConnection(redirectPath = '/'): Promise<{ authorizationUrl: string; expiresAt: string }> {
  return authenticatedRequest('/api/brokers/deriv/connect', { method: 'POST', body: JSON.stringify({ redirectPath }) });
}
export function selectDerivAccount(accountId: string): Promise<{ selectedAccountId: string; tradingEnabled: false }> {
  return authenticatedRequest('/api/brokers/deriv/select-account', { method: 'POST', body: JSON.stringify({ accountId }) });
}
export function disconnectDerivConnection(): Promise<{ disconnected: boolean; providerTokenRevoked: false; tradingEnabled: false; note: string }> {
  return authenticatedRequest('/api/brokers/deriv/disconnect', { method: 'POST', body: JSON.stringify({}) });
}

export function getBinanceFuturesConnectionStatus(): Promise<BinanceSpotConnectionStatus> {
  return authenticatedRequest<BinanceSpotConnectionStatus>('/api/brokers/binance-futures/status');
}
export function connectBinanceFutures(apiKey: string, apiSecret: string): Promise<{ connected: boolean; apiKeyLast4: string; tradingEnabled: false }> {
  return authenticatedRequest('/api/brokers/binance-futures/connect', { method: 'POST', body: JSON.stringify({ apiKey, apiSecret }) });
}
export function disconnectBinanceFutures(): Promise<{ disconnected: boolean; providerKeyRevoked: false; note: string }> {
  return authenticatedRequest('/api/brokers/binance-futures/disconnect', { method: 'POST', body: JSON.stringify({}) });
}

export type MembershipAccess = { status: "pending" | "approved" | "suspended"; approved: boolean; isAdmin: boolean };
export function getMembershipAccess(): Promise<MembershipAccess> {
  return authenticatedRequest<MembershipAccess>('/api/membership/status');
}
export type AdminMember = { id: string; email: string; name: string; username: string; emailConfirmed: boolean; createdAt: string; lastSignInAt: string | null; status: string; isAdmin: boolean };
export function getAdminMembers(): Promise<{ members: AdminMember[] }> {
  return authenticatedRequest<{ members: AdminMember[] }>('/api/admin/members');
}
export function setAdminMemberStatus(userId: string, status: "approved" | "pending" | "suspended"): Promise<{ updated: boolean; userId: string; status: string }> {
  return authenticatedRequest('/api/admin/members', { method: 'PATCH', body: JSON.stringify({ userId, status }) });
}


export type CompanyPaymentAddress = {
  configured: boolean;
  receivingAddress: string | null;
  updatedAt: string | null;
};
export function getCompanyPaymentAddress(): Promise<CompanyPaymentAddress> {
  return authenticatedRequest<CompanyPaymentAddress>('/api/company/payment-address');
}
export function saveCompanyPaymentAddress(receivingAddress: string): Promise<{ saved: boolean; configured: boolean; receivingAddress: string; updatedAt: string }> {
  return authenticatedRequest('/api/company/payment-address', {
    method: 'PUT',
    body: JSON.stringify({ receivingAddress }),
  });
}


export type MemberReferralProfile = {
  assigned: boolean;
  referralCode?: string;
  sponsorUserId?: string;
  teamOwnerId?: string;
  role?: 'member' | 'owner';
  status?: string;
  reason?: string;
};
export type MemberNetwork = {
  teamOwnerId: string;
  directCount: number;
  teamCount: number;
  members: Array<{ memberId: string; name: string; sponsorId: string; role: string; joinedAt: string }>;
};
export function getMemberReferralProfile(): Promise<MemberReferralProfile> {
  return authenticatedRequest('/api/referrals/me');
}
export function activateMemberReferral(referralCode: string): Promise<MemberReferralProfile> {
  return authenticatedRequest('/api/referrals/activate', {
    method: 'POST',
    body: JSON.stringify({ referralCode }),
  });
}
export function assignMemberToGenesis(): Promise<MemberReferralProfile> {
  return authenticatedRequest('/api/referrals/assign-genesis', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}
export function getMemberNetwork(): Promise<MemberNetwork> {
  return authenticatedRequest('/api/referrals/network');
}

export type IndependentLedgerEntry = { id: string; type: string; direction: 'debit' | 'credit'; amount: number; currency: string; referenceId: string; createdAt: string };
export function getIndependentFinancialLedger(): Promise<{ entries: IndependentLedgerEntry[] }> {
  return authenticatedRequest('/api/finance/ledger');
}
export type IndependentCommission = { id: string; type: string; level: number | null; amount: number; currency: string; status: string; sourceUserId: string; referenceId: string; createdAt: string };
export function getIndependentCommissions(): Promise<{ commissions: IndependentCommission[] }> {
  return authenticatedRequest('/api/finance/commissions');
}

export function provisionCompanyOwner(userId: string): Promise<{ ownerCreated: boolean; teamOwnerId: string; referralCode: string }> {
  return authenticatedRequest('/api/company/owners', {
    method: 'POST',
    body: JSON.stringify({ userId }),
  });
}


export type MembershipPaymentOrder = {
  id: string; packageCode: "standard_300" | "automation_500"; amount: number;
  currency: "USDT"; network: "TRON"; tokenStandard: "TRC20";
  receivingAddress: string; transactionHash: string; status: string;
  createdAt: string; submittedAt: string | null;
};
export function getMembershipPaymentOrders(): Promise<{ orders: MembershipPaymentOrder[] }> {
  return authenticatedRequest("/api/finance/payment-orders");
}
export function submitMembershipPayment(packageCode: "standard_300" | "automation_500", transactionHash: string): Promise<{
  submitted: boolean; orderId: string; packageCode: string; amount: number;
  currency: string; network: string; tokenStandard: string; status: string;
  auditRecorded: boolean; membershipActivated: false; commissionsReleased: false; message: string;
}> {
  return authenticatedRequest("/api/finance/payment-orders", {
    method: "POST", body: JSON.stringify({ packageCode, transactionHash }),
  });
}


export type AdminMembershipPaymentOrder = {
  id: string; userId: string; packageCode: "standard_300" | "automation_500";
  amount: number; currency: string; receivingAddress: string; transactionHash: string;
  status: string; createdAt: string; reviewedAt: string | null;
  reviewReason: string | null; verifiedFromAddress: string | null; verifiedAt: string | null;
};
export function getAdminPaymentOrders(): Promise<{ orders: AdminMembershipPaymentOrder[] }> {
  return authenticatedRequest("/api/admin/payment-orders");
}
export function reviewAdminPaymentOrder(orderId: string, action: "verify" | "reject", reason?: string): Promise<{
  reviewed: boolean; orderId: string; status: string; membershipActivated: false;
  commissionsReleased: false; message: string;
}> {
  return authenticatedRequest("/api/admin/payment-orders", {
    method: "POST", body: JSON.stringify({ orderId, action, reason }),
  });
}


/** Loads protected news/calendar data through the same-origin Pages Function.
 * This keeps browser requests on the Appwrite site origin; the Pages Function
 * forwards only the short-lived Appwrite JWT to the independent Worker.
 */
export async function fetchNewsIntelligence<T>(topic = "all"): Promise<T> {
  const jwt = await getIndependentApiJwt();
  const response = await fetch("/api/news-intelligence?topic=" + encodeURIComponent(topic), {
    method: "GET",
    headers: { Accept: "application/json", Authorization: "Bearer " + jwt },
    cache: "no-store",
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = [payload.detail, payload.message, payload.error].find(
      (value): value is string => typeof value === "string" && value.trim().length > 0,
    );
    throw new Error(message || "News Intelligence could not reach its data service. Please retry.");
  }
  return payload as T;
}


export type PersonalAIRequest = {
  question: string;
  goal: string;
  assets: string[];
  signalsCount: number;
  signalContext: Array<Record<string, unknown>>;
  history: Array<{ role: "user" | "assistant"; content: string }>;
};

export function getIndependentPersonalAIStatus(): Promise<{ configured: boolean; provider: "Google Gemini"; model: string; providerStatus: string; providerHttpStatus: number | null; capabilities?: string[]; memory: "session_only" }> {
  return authenticatedRequest("/api/personal-ai/status");
}

export function askIndependentPersonalAI(input: PersonalAIRequest): Promise<{ answer: string; model: string; provider: "Google Gemini"; sources: Array<{ title: string; url: string }>; capabilities: string[]; memory: "session_only" }> {
  return authenticatedRequest("/api/personal-ai", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export type AcademyLesson = { id: string; title: string; summary: string; objective: string; steps: string[]; narration: string; category: string; status?: string; updatedAt?: string | null };
export function fetchAcademyLessons(): Promise<{ lessons: AcademyLesson[] }> {
  return authenticatedRequest("/api/academy/lessons");
}
export function generateAcademyLesson(topic: string, category = "Trading education"): Promise<{ lesson: AcademyLesson }> {
  return authenticatedRequest("/api/academy/lessons/generate", { method: "POST", body: JSON.stringify({ topic, category }) });
}
export function publishAcademyLesson(lessonId: string): Promise<{ lesson: AcademyLesson }> {
  return authenticatedRequest("/api/academy/lessons/publish", { method: "POST", body: JSON.stringify({ lessonId }) });
}
export type AcademyDiscussion = { id: string; lessonId: string; message: string; createdAt: string; authorId?: string };
export function fetchAcademyDiscussions(lessonId: string): Promise<{ discussions: AcademyDiscussion[] }> {
  return authenticatedRequest("/api/academy/discussions?lessonId=" + encodeURIComponent(lessonId));
}
export function postAcademyDiscussion(lessonId: string, message: string): Promise<{ discussion: AcademyDiscussion }> {
  return authenticatedRequest("/api/academy/discussions", { method: "POST", body: JSON.stringify({ lessonId, message }) });
}

export type AcademyProgress = { completedIds: string[]; updatedAt: string | null };
export function fetchAcademyProgress(): Promise<AcademyProgress> {
  return authenticatedRequest("/api/academy/progress");
}
export function saveAcademyProgress(completedIds: string[]): Promise<AcademyProgress> {
  return authenticatedRequest("/api/academy/progress", { method: "PUT", body: JSON.stringify({ completedIds }) });
}

export type AcademyVideo = { id: string; lessonId: string; title: string; description: string; category: string; status?: string; durationSeconds: number | null; streamUrl: string };
export async function academyVideoStreamUrl(path: string): Promise<string> {
  const jwt = await getIndependentApiJwt();
  return apiBase + path + (path.includes("?") ? "&" : "?") + "jwt=" + encodeURIComponent(jwt);
}
export async function fetchAcademyVideos(includeDrafts = false): Promise<{ videos: AcademyVideo[] }> { return authenticatedRequest("/api/academy/videos" + (includeDrafts ? "?includeDrafts=1" : "")); }
export function publishAcademyVideo(videoId: string): Promise<{ video: AcademyVideo }> { return authenticatedRequest("/api/academy/videos/publish", { method: "POST", body: JSON.stringify({ videoId }) }); }
export async function uploadAcademyVideo(input: { lessonId: string; title: string; description: string; category: string; file: File }): Promise<{ video: AcademyVideo }> {
  const jwt = await getIndependentApiJwt();
  const form = new FormData(); form.append("lessonId", input.lessonId); form.append("title", input.title); form.append("description", input.description); form.append("category", input.category); form.append("file", input.file, input.file.name);
  const response = await fetch(apiBase + "/api/academy/videos/upload", { method: "POST", headers: { Authorization: "Bearer " + jwt }, body: form, cache: "no-store" });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.detail || payload.message || payload.error || "Academy video upload failed.");
  return payload;
}


export type IndependentCampaign = {
  id: string; title: string; campaignType: string; headline: string; details: string; eventDate: string; eventTime: string; venue: string;
  callToAction: string; caption: string; creativeUrl: string; status: string; createdAt: string; updatedAt: string;
};
export function getMarketingCampaigns(): Promise<{ campaigns: IndependentCampaign[] }> {
  return authenticatedRequest('/api/marketing/campaigns');
}
export function createMarketingCampaign(input: {
  title: string; campaignType: string; headline: string; details: string; eventDate?: string;
  eventTime?: string; venue?: string; callToAction: string; caption: string; creativeUrl?: string;
}): Promise<{ saved: boolean; id: string; status: string }> {
  return authenticatedRequest('/api/marketing/campaigns', { method: 'POST', body: JSON.stringify(input) });
}
export function deleteMarketingCampaign(id: string): Promise<{ deleted: boolean }> {
  return authenticatedRequest('/api/marketing/campaigns/' + encodeURIComponent(id), { method: 'DELETE' });
}
export function getCompanyTeams(): Promise<{ teams: Array<{ ownerId: string; referralCode: string; status: string; memberCount: number; members: Array<{ id: string; email: string; sponsorId: string; status: string; joinedAt: string }> }>; ownerCount: number; capacity: 5; remainingSlots: number }> {
  return authenticatedRequest('/api/company/teams');
}
export function assignCompanyMember(userId: string, teamOwnerId: string): Promise<{ assigned: boolean; userId: string; teamOwnerId: string }> {
  return authenticatedRequest('/api/company/teams/assign', { method: 'POST', body: JSON.stringify({ userId, teamOwnerId }) });
}
export function setCompanyMemberNetworkStatus(userId: string, status: 'active' | 'suspended'): Promise<{ updated: boolean; userId: string; status: string }> {
  return authenticatedRequest('/api/company/teams/member-status', { method: 'POST', body: JSON.stringify({ userId, status }) });
}


export type AutomationLedgerRecord = {
  id: string;
  signal_key: string;
  symbol: string;
  asset_name: string;
  timeframe: string;
  direction: "BUY" | "SELL";
  signal_epoch: number;
  entry: number;
  tp2: number;
  bollinger_grade?: string | null;
  bollinger_score?: number | null;
  eligibility_status: string;
  execution_status: string;
  outcome_status: string;
  created_at: string;
};
export type AutomationLedgerSummary = {
  eligibleOpportunities: number;
  historyComplete: boolean;
  executionAttempts: number;
  executionSuccessPercent: number | null;
  protectionRatePercent: number | null;
  riskCompliancePercent: number | null;
  brokerConfirmedOrders: number;
  closedAutomatedOrders: number;
  profitableClosedOrders: number;
  winRatePercent: number | null;
  tp2AchievementPercent: number | null;
  netRealizedPnl: number;
  profitFactor: number;
  gradePerformance: Array<{ grade: string; closedOrders: number; winRatePercent: number | null; tp2AchievementPercent: number | null; netPnl: number; profitFactor: number }>;
  performanceIndex: number | null;
  performanceIndexStatus: string;
  indexSampleRequired: number;
};
export type AutomationLedgerResponse = {
  records: AutomationLedgerRecord[];
  summary: AutomationLedgerSummary;
  executionEnabled: false;
  note: string;
};
export function fetchAutomationLedger(): Promise<AutomationLedgerResponse> {
  return authenticatedRequest<AutomationLedgerResponse>('/api/automation/ledger');
}
export function trackAutomationCandidates(candidates: Array<{
  signalKey: string; symbol: string; assetName: string; timeframe: string; granularity: number;
  direction: "BUY" | "SELL"; signalEpoch: number; entry: number; stopLoss: number;
  tp1: number; tp2: number; tp3: number; bollingerGrade?: string;
  bollingerScore?: number; bollingerBandwidthPercent?: number;
}>): Promise<{ created: number; alreadyTracked: number; executionEnabled: false; note: string }> {
  return authenticatedRequest('/api/automation/ledger', {
    method: 'POST',
    body: JSON.stringify({ candidates }),
  });
}

export function fetchBacktestAccount(): Promise<{ account: VirtualAccountState | null; replayKey: string | null }> {
  return authenticatedRequest<{ account: VirtualAccountState | null; replayKey: string | null }>('/api/backtest/account');
}
let backtestAccountSaveQueue: Promise<unknown> = Promise.resolve();
export function saveBacktestAccount(replayKey: string, account: VirtualAccountState): Promise<{ saved: boolean }> {
  const pending = backtestAccountSaveQueue.then(() => authenticatedRequest<{ saved: boolean }>('/api/backtest/account', {
    method: 'PUT',
    body: JSON.stringify({ replayKey, account }),
  }));
  backtestAccountSaveQueue = pending.catch(() => undefined);
  return pending;
}
