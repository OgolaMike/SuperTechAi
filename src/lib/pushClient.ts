import { appwriteAccount } from '@/lib/appwrite';

export type BoolPrefKey = 'signals' | 'targets' | 'stops' | 'limitOrders' | 'pendingOrders' | 'superSignals' | 'income' | 'business';

export type PushPrefs = Record<BoolPrefKey, boolean> & {
  symbols: string[] | null;
};

export const DEFAULT_PUSH_PREFS: PushPrefs = { signals: false, targets: false, stops: false, limitOrders: false, pendingOrders: false, superSignals: false, income: false, business: false, symbols: [] };

const PUSH_URL = '/api/connect/messenger/push';

export function isPushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function urlBase64ToBytes(base64: string): BufferSource {
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=').replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

async function accessToken(): Promise<string> {
  const session = await appwriteAccount.createJWT();
  if (!session?.jwt) throw new Error('Your Appwrite session could not be verified. Please sign in again.');
  return session.jwt;
}

async function requestPush(path: string, method: 'GET' | 'POST', payload?: Record<string, unknown>): Promise<Record<string, unknown>> {
  const jwt = await accessToken();
  const response = await fetch(PUSH_URL + path, {
    method,
    credentials: 'same-origin',
    headers: {
      Authorization: `Bearer ${jwt}`,
      ...(payload ? { 'Content-Type': 'application/json' } : {}),
    },
    body: payload ? JSON.stringify(payload) : undefined,
    cache: 'no-store',
  });
  const body = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    const message = typeof body.detail === 'string' ? body.detail : typeof body.error === 'string' ? body.error : `Notification service responded with status ${response.status}`;
    throw new Error(message);
  }
  return body;
}

async function fetchPublicKey(): Promise<string> {
  const body = await requestPush('/public-key', 'GET');
  if (typeof body.publicKey !== 'string' || !body.publicKey) throw new Error('Push setup returned an unexpected response');
  return body.publicKey;
}

export async function getActiveSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

async function saveSubscription(subscription: PushSubscription, _prefs: PushPrefs): Promise<void> {
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) throw new Error('Browser returned an incomplete subscription');
  await requestPush('/subscribe', 'POST', {
    endpoint: json.endpoint,
    keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
  });
}

// Creates or reuses the browser subscription, then stores it on the Appwrite-backed server.
// Must be called from a user click.
export async function enablePush(prefs: PushPrefs): Promise<void> {
  if (!isPushSupported()) throw new Error('Push notifications are not supported by this browser.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notifications are blocked for this site');
  const registration = await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToBytes(await fetchPublicKey()),
    }));
  await saveSubscription(subscription, prefs);
}

// Re-sends the current subscription so the server keeps fresh keys.
export async function refreshPush(prefs: PushPrefs): Promise<void> {
  const subscription = await getActiveSubscription();
  if (subscription) await saveSubscription(subscription, prefs);
}

export async function disablePush(): Promise<void> {
  const subscription = await getActiveSubscription();
  if (!subscription) return;
  await requestPush('/unsubscribe', 'POST', { endpoint: subscription.endpoint });
  await subscription.unsubscribe();
}
