import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock3, Link2, RefreshCw, Unplug } from 'lucide-react';
import {
  disconnectDerivConnection,
  getDerivConnectionStatus,
  selectDerivAccount,
  startDerivConnection,
  type DerivConnectionStatus,
} from '@/lib/independentApi';
import { formatLocalDateTime } from '@/lib/localTime';

const EMPTY: DerivConnectionStatus = {
  connected: false,
  status: 'not_connected',
  accounts: [],
  selectedAccountId: '',
  tradingEnabled: false,
};

export function DerivConnectionCard({ enabled }: { enabled: boolean }) {
  const [status, setStatus] = useState<DerivConnectionStatus>(EMPTY);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadStatus = useCallback(async () => {
    if (!enabled) { setStatus(EMPTY); setSelectedAccountId(''); return; }
    try {
      const result = await getDerivConnectionStatus();
      setStatus(result);
      setSelectedAccountId(result.selectedAccountId || '');
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not check your Deriv connection.');
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) { setStatus(EMPTY); setSelectedAccountId(''); return; }
    const url = new URL(window.location.href);
    if (url.searchParams.get('deriv') === 'connected') {
      setMessage('Deriv authorization completed. Your encrypted connection has been saved.');
      url.searchParams.delete('deriv');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
    void loadStatus();
  }, [loadStatus, enabled]);

  const connect = async () => {
    if (!enabled) return;
    setBusy(true);
    setError('');
    setMessage('Opening Deriv secure authorization…');
    try {
      const result = await startDerivConnection(window.location.pathname);
      window.location.assign(result.authorizationUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not start Deriv authorization.');
      setMessage('');
      setBusy(false);
    }
  };

  const chooseAccount = async () => {
    if (!selectedAccountId) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await selectDerivAccount(selectedAccountId);
      setMessage('Deriv account selected and authorization verified. Trading remains disabled.');
      await loadStatus();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not select this Deriv account.');
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    if (!window.confirm('Remove the saved Deriv connection from SuperTech AI? You should also revoke SuperTech AI access in your Deriv account settings.')) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await disconnectDerivConnection();
      setStatus(EMPTY);
      setSelectedAccountId('');
      setMessage(result.note);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not disconnect Deriv.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="rounded-2xl border border-line/15 bg-surface/[.04] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-base font-semibold text-ink">Deriv</span>
            {status.connected && <span className="rounded-full bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-500">Authorized</span>}
            {!status.connected && status.status === 'reconnect_required' && <span className="rounded-full bg-amber-500/10 px-2 py-1 text-[10px] font-semibold text-amber-500">Reconnect required</span>}
          </div>
          <p className="mt-1 text-xs text-ink-2">
            {status.connected ? 'OAuth authorization saved securely. Choose the account to associate with your member profile.' : 'Connect through Deriv’s official OAuth consent page. No Deriv password or token is entered into SuperTech AI.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void loadStatus()} disabled={busy} className="rounded-lg border border-line/20 px-3 py-2 text-xs font-semibold text-ink disabled:opacity-50">
            <RefreshCw className="mr-1 inline h-3.5 w-3.5" />Check
          </button>
          {status.connected ? (
            <button type="button" onClick={() => void disconnect()} disabled={busy} className="rounded-lg border border-line/20 px-3 py-2 text-xs font-semibold text-ink disabled:opacity-50">
              <Unplug className="mr-1 inline h-3.5 w-3.5" />Disconnect
            </button>
          ) : (
            <button type="button" onClick={() => void connect()} disabled={busy || !enabled} className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
              <Link2 className="mr-1 inline h-4 w-4" />{!enabled ? 'Deriv setup required' : busy ? 'Please wait…' : 'Connect Deriv'}
            </button>
          )}
        </div>
      </div>

      {!enabled && <p className="mt-3 text-xs text-amber-500">Deriv OAuth is not fully configured on the Appwrite service yet. Connection is disabled until its secure tables and server secrets are verified.</p>}
      {status.connected && (
        <>
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-line/10 bg-surface/[.035] p-3 text-xs text-ink-2">
            <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
            <span>{status.expiresAt ? `Authorization expires: ${formatLocalDateTime(status.expiresAt)}.` : 'Authorization is active.'} Deriv access tokens expire; reconnect when requested. This connection currently verifies account access only.</span>
          </div>
          {status.accounts.length > 0 ? (
            <div className="mt-4 space-y-3 border-t border-line/10 pt-4">
              <div>
                <p className="text-sm font-semibold text-ink">Your authorized Deriv accounts</p>
                <p className="mt-1 text-xs text-ink-2">Choose the live or demo account you want associated with SuperTech AI. Selection does not place a trade.</p>
              </div>
              <select value={selectedAccountId} onChange={event => setSelectedAccountId(event.target.value)} disabled={busy} className="w-full rounded-xl border border-line/20 bg-surface px-3 py-3 text-sm text-ink">
                <option value="">Select an account</option>
                {status.accounts.map(account => (
                  <option key={account.accountId} value={account.accountId}>
                    {account.accountId} · {account.accountType} · {account.currency} · {account.isDemo ? 'DEMO' : 'LIVE'}
                  </option>
                ))}
              </select>
              <button type="button" onClick={() => void chooseAccount()} disabled={busy || !selectedAccountId || selectedAccountId === status.selectedAccountId} className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                {busy ? 'Verifying…' : 'Use this account'}
              </button>
              {status.selectedAccountId && <p className="text-xs text-emerald-500"><CheckCircle2 className="mr-1 inline h-4 w-4" />Selected account: {status.selectedAccountId}</p>}
            </div>
          ) : (
            <p className="mt-3 text-xs text-amber-500">Authorization is saved, but Deriv returned no accounts. Check that the OAuth app has the required account scope, then reconnect.</p>
          )}
        </>
      )}
      {message && <p className="mt-3 flex items-start gap-2 text-xs text-emerald-500"><CheckCircle2 className="h-4 w-4 shrink-0" />{message}</p>}
      {error && <p role="alert" className="mt-3 text-xs text-rose-400">{error}</p>}
      <p className="mt-3 text-[11px] leading-5 text-ink-2">The Appwrite service stores the OAuth grant encrypted on the server. This is an account-connection test only: Deriv proposal pricing, purchases, contract monitoring and trade execution are not enabled.</p>
    </article>
  );
}
