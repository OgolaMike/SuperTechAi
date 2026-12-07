import { useEffect, useState } from 'react';
import { Bell, BellOff, Smartphone } from 'lucide-react';
import { removePushSubscription, savePushSubscription, getPushSubscriptionConfig } from '@/lib/independentApi';

function decodeApplicationServerKey(value: string): Uint8Array {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64 + '='.repeat((4 - base64.length % 4) % 4));
  return Uint8Array.from(raw, character => character.charCodeAt(0));
}

export function BrowserPushSettings() {
  const [supported, setSupported] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('default');
  const [subscribed, setSubscribed] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const available = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    setSupported(available);
    if (!available) { setPermission('unsupported'); return; }
    setPermission(Notification.permission);
    void Promise.all([getPushSubscriptionConfig(), navigator.serviceWorker.ready])
      .then(async ([config, registration]) => {
        if (!active) return;
        setConfigured(config.enabled && Boolean(config.publicKey));
        const existing = await registration.pushManager.getSubscription();
        if (!active) return;
        setSubscribed(Boolean(existing));
      })
      .catch(() => { if (active) setError('Could not check this device’s notification setup.'); });
    return () => { active = false; };
  }, []);

  const enable = async () => {
    setBusy(true); setError(''); setMessage('');
    try {
      if (!supported) throw new Error('This browser does not support web push notifications.');
      const config = await getPushSubscriptionConfig();
      if (!config.enabled || !config.publicKey) throw new Error('Browser push is not configured on the service yet.');
      const permissionResult = Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
      setPermission(permissionResult);
      if (permissionResult !== 'granted') throw new Error('Notification permission was not granted.');
      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeApplicationServerKey(config.publicKey) as BufferSource,
        });
      }
      await savePushSubscription(subscription.toJSON());
      setSubscribed(true);
      setMessage('This device is registered. Background alert delivery is not active until the service delivery setup is completed.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not register this device.');
    } finally { setBusy(false); }
  };

  const disable = async () => {
    setBusy(true); setError(''); setMessage('');
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await removePushSubscription(subscription.toJSON());
        await subscription.unsubscribe();
      }
      setSubscribed(false);
      setMessage('This device has been unsubscribed.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not remove this device.');
    } finally { setBusy(false); }
  };

  return <div className="rounded-2xl border border-line/15 bg-surface/[.04] p-4 space-y-3">
    <div className="flex items-start gap-3">
      <div className="rounded-xl bg-accent/10 p-2 text-accent"><Smartphone className="h-5 w-5"/></div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink">Browser notifications</p>
        <p className="mt-1 text-xs text-ink-2">Register this browser or installed SuperTech AI PWA for future background alerts.</p>
      </div>
      {subscribed ? <Bell className="h-5 w-5 text-emerald-500"/> : <BellOff className="h-5 w-5 text-ink-3"/>}
    </div>
    {!supported ? <p className="text-xs text-amber-500">Web Push is not supported in this browser.</p>
      : !configured ? <p className="text-xs text-ink-2">Push setup is waiting for the server’s public VAPID key.</p>
      : <p className="text-xs text-ink-2">Permission: {permission}. Device: {subscribed ? 'registered' : 'not registered'}.</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => void enable()} disabled={busy || !supported || !configured || subscribed} className="rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-canvas disabled:opacity-50">
        {busy ? 'Please wait…' : subscribed ? 'Device registered' : 'Enable on this device'}
      </button>
      {subscribed && <button type="button" onClick={() => void disable()} disabled={busy} className="rounded-xl border border-line/20 px-4 py-2.5 text-xs font-semibold text-ink disabled:opacity-50">Turn off on this device</button>}
    </div>
    {message && <p role="status" className="text-xs text-emerald-500">{message}</p>}
    {error && <p role="alert" className="text-xs text-rose-400">{error}</p>}
  </div>;
}
