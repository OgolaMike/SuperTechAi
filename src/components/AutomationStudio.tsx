import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity, AlertTriangle, ArrowRight, CheckCircle2, CircleDashed, Clock3,
  Gauge, LockKeyhole, RefreshCw, ShieldCheck, Sparkles, Zap,
} from 'lucide-react';
import {
  getBrokerCapabilities,
  getBinanceSpotConnectionStatus,
  getBinanceFuturesConnectionStatus,
  getCTraderConnectionStatus,
  getDerivConnectionStatus,
  getOkxConnectionStatus,
  fetchAutomationLedger,
  type AutomationLedgerResponse,
  type BrokerCapabilities,
} from '@/lib/independentApi';

type ProviderCard = {
  id: string;
  name: string;
  detail: string;
  connected: boolean;
  configured: boolean;
  note: string;
  action: 'binance' | 'ctrader' | 'okx' | 'mt5' | 'connections';
};

type Props = {
  onOpen: (view: 'binance' | 'ctrader' | 'okx' | 'mt5' | 'connections') => void;
};

function providerNote(connected: boolean, configured: boolean, note: string) {
  if (!configured) return 'Not configured yet';
  if (connected) return note || 'Account access verified';
  return 'Connect an account to begin';
}

export function AutomationStudio({ onOpen }: Props) {
  const [capabilities, setCapabilities] = useState<BrokerCapabilities | null>(null);
  const [providers, setProviders] = useState<ProviderCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [ledger, setLedger] = useState<AutomationLedgerResponse | null>(null);
  const [ledgerError, setLedgerError] = useState('');

  const refresh = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const [capsResult, ledgerResult] = await Promise.allSettled([getBrokerCapabilities(), fetchAutomationLedger()]);
      if (capsResult.status !== "fulfilled") throw capsResult.reason;
      const caps = capsResult.value;
      setCapabilities(caps);
      if (ledgerResult.status === "fulfilled") {
        setLedger(ledgerResult.value);
        setLedgerError("");
      } else {
        setLedger(null);
        setLedgerError("Secure order history is not provisioned yet. No performance figures are being estimated.");
      }
      const p = caps.providers;
      const checks = await Promise.allSettled([
        p.binance_spot ? getBinanceSpotConnectionStatus() : Promise.resolve(null),
        p.binance_futures ? getBinanceFuturesConnectionStatus() : Promise.resolve(null),
        p.ctrader ? getCTraderConnectionStatus() : Promise.resolve(null),
        p.deriv_options ? getDerivConnectionStatus() : Promise.resolve(null),
        p.okx_futures ? getOkxConnectionStatus() : Promise.resolve(null),
      ]);
      const value = (index: number) => checks[index].status === 'fulfilled' ? checks[index].value : null;
      const spot = value(0) as Awaited<ReturnType<typeof getBinanceSpotConnectionStatus>> | null;
      const futures = value(1) as Awaited<ReturnType<typeof getBinanceFuturesConnectionStatus>> | null;
      const ctrader = value(2) as Awaited<ReturnType<typeof getCTraderConnectionStatus>> | null;
      const deriv = value(3) as Awaited<ReturnType<typeof getDerivConnectionStatus>> | null;
      const okx = value(4) as Awaited<ReturnType<typeof getOkxConnectionStatus>> | null;
      setProviders([
        { id: 'binance-spot', name: 'Binance Spot', detail: 'Spot markets', configured: p.binance_spot, connected: spot?.connected === true, note: providerNote(spot?.connected === true, p.binance_spot, 'API access verified'), action: 'binance' },
        { id: 'binance-futures', name: 'Binance Futures', detail: 'USDⓈ-M contracts', configured: p.binance_futures, connected: futures?.connected === true, note: providerNote(futures?.connected === true, p.binance_futures, 'API access verified'), action: 'binance' },
        { id: 'ctrader', name: 'cTrader', detail: 'Broker account authorisation', configured: p.ctrader, connected: ctrader?.connected === true && Boolean(ctrader.selectedAccountId), note: providerNote(ctrader?.connected === true && Boolean(ctrader.selectedAccountId), p.ctrader, 'Authorised account selected'), action: 'ctrader' },
        { id: 'deriv', name: 'Deriv', detail: 'OAuth account connection', configured: p.deriv_options, connected: deriv?.connected === true && Boolean(deriv.selectedAccountId), note: providerNote(deriv?.connected === true && Boolean(deriv.selectedAccountId), p.deriv_options, 'Authorised account selected'), action: 'connections' },
        { id: 'okx', name: 'OKX Futures', detail: 'USDT perpetuals · read-only today', configured: p.okx_futures, connected: okx?.connected === true, note: providerNote(okx?.connected === true, p.okx_futures, 'Read-only account verified'), action: 'okx' },
        { id: 'mt5', name: 'MetaTrader 5', detail: 'Managed terminal worker', configured: false, connected: false, note: 'Worker execution is not available yet', action: 'mt5' },
      ]);
      const failed = checks.some((item) => item.status === 'rejected');
      if (failed) setError('Some account checks could not be completed. Refresh to retry; unverified accounts stay unready.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Automation readiness could not be loaded.');
      setProviders([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const connectedCount = useMemo(() => providers.filter((item) => item.connected).length, [providers]);
  const configuredCount = useMemo(() => providers.filter((item) => item.configured).length, [providers]);

  return (
    <main className="mt-7 space-y-6">
      <section className="relative overflow-hidden rounded-[28px] border border-accent/25 bg-[radial-gradient(ellipse_at_top_right,rgba(49,190,255,.18),transparent_42%),radial-gradient(ellipse_at_bottom_left,rgba(234,183,76,.12),transparent_45%),linear-gradient(135deg,rgba(12,20,37,.98),rgba(7,12,25,.96))] p-5 shadow-[0_18px_70px_rgba(0,0,0,.24)] sm:p-7">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full border border-accent/15 shadow-[0_0_70px_rgba(49,190,255,.12)]" />
        <div className="pointer-events-none absolute -right-4 top-10 h-32 w-32 rounded-full border border-amber-300/10" />
        <div className="relative">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[.18em] text-accent"><Sparkles className="h-3.5 w-3.5" /> SuperTech Automation</span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/25 bg-amber-300/[.07] px-3 py-1.5 text-[11px] font-semibold text-amber-200"><LockKeyhole className="h-3.5 w-3.5" /> Protected preview</span>
          </div>
          <h1 className="mt-5 max-w-2xl text-3xl font-semibold tracking-tight text-white sm:text-4xl">Your trading, with a little more magic.</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300 sm:text-base">One calm place to prepare accounts, understand every automated order, and see the truth behind performance. Clear steps. No confusing trading jargon.</p>
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-white/10 bg-white/[.045] p-4">
              <p className="text-[11px] uppercase tracking-wider text-slate-400">Accounts linked</p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-white">{loading ? '—' : connectedCount}<span className="ml-1 text-sm font-normal text-slate-400">/ {loading ? '—' : configuredCount || providers.length}</span></p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[.045] p-4">
              <p className="text-[11px] uppercase tracking-wider text-slate-400">Execution status</p>
              <p className="mt-2 flex items-center gap-2 text-lg font-semibold text-amber-200"><LockKeyhole className="h-4 w-4" /> Not enabled</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[.045] p-4">
              <p className="text-[11px] uppercase tracking-wider text-slate-400">Signal eligibility</p>
              <p className="mt-2 text-lg font-semibold text-white">M15+ · TP2</p>
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.2fr_.8fr]">
        <article className="rounded-3xl border border-line/15 bg-surface/[.035] p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.18em] text-accent">Your automated journey</p>
              <h2 className="mt-1 text-xl font-semibold text-ink">Automation Performance Index</h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-2">A score that will measure automated orders only — never manual trades or signal-only ideas.</p>
            </div>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-accent/20 bg-accent/[.08] text-accent"><Gauge className="h-6 w-6" /></div>
          </div>
          <div className="mt-5 rounded-2xl border border-dashed border-accent/25 bg-accent/[.035] p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-semibold text-ink">{ledger?.summary.performanceIndex == null ? "Your index is being prepared" : "Your verified Automation Performance Index"}</p>
                <p className="mt-1 text-xs leading-relaxed text-ink-2">{ledger?.summary.performanceIndex == null ? "We will show a score only after at least 20 broker-confirmed, closed automated orders. No invented 0%, guessed wins, or borrowed signal results." : "This score is calculated only from verified automated orders, with execution reliability, protection, net outcomes and TP2 achievement visible below."}</p>
              </div>
              <span className="inline-flex w-fit items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/[.07] px-3 py-1.5 text-xs font-semibold text-amber-200"><Clock3 className="h-3.5 w-3.5" /> {ledger?.summary.performanceIndex == null ? "Awaiting verified order history" : "Verified index · 20+ closes"}</span>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Eligible opportunities', ledger ? String(ledger.summary.eligibleOpportunities) : '—', 'M15+ and TP2'],
              ['Broker-confirmed orders', ledger ? String(ledger.summary.brokerConfirmedOrders) : '—', 'Actual broker confirmation'],
              ['Closed automated orders', ledger ? String(ledger.summary.closedAutomatedOrders) : '—', 'Open orders excluded'],
              ['Win rate', ledger?.summary.winRatePercent == null ? '—' : String(ledger.summary.winRatePercent) + '%', 'Net profitable closes'],
            ].map(([label, value, hint]) => (
              <div key={label} className="rounded-2xl border border-line/10 bg-surface/[.025] p-3">
                <p className="text-[11px] text-ink-3">{label}</p>
                <p className="mt-2 text-xl font-semibold tabular-nums text-ink">{value}</p>
                <p className="mt-1 text-[10px] text-ink-3">{hint}</p>
              </div>
            ))}
          </div>
          {ledgerError && <p className="mt-3 text-xs text-amber-200">{ledgerError}</p>}
          {ledger && <div className="mt-3 rounded-xl border border-line/10 bg-surface/[.025] p-3">
            <div className="flex items-center justify-between gap-3"><span className="text-xs font-semibold text-ink-2">Automation Performance Index</span><span className="text-lg font-black tabular-nums text-accent">{ledger.summary.performanceIndex == null ? "—" : ledger.summary.performanceIndex + "/100"}</span></div>
            <p className="mt-1 text-[10px] leading-relaxed text-ink-3">Needs {ledger.summary.indexSampleRequired} verified closed automated orders. Score weights: execution success 20%, broker-confirmed protection 20%, risk compliance 15%, profitable net closes 15%, TP2 achievement 15%, and profit factor 15%.</p>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div><p className="text-[10px] text-ink-3">Execution success</p><p className="text-sm font-bold tabular-nums text-ink">{ledger.summary.executionSuccessPercent == null ? "—" : ledger.summary.executionSuccessPercent + "%"}</p></div>
              <div><p className="text-[10px] text-ink-3">Protection verified</p><p className="text-sm font-bold tabular-nums text-ink">{ledger.summary.protectionRatePercent == null ? "—" : ledger.summary.protectionRatePercent + "%"}</p></div>
              <div><p className="text-[10px] text-ink-3">Risk compliant</p><p className="text-sm font-bold tabular-nums text-ink">{ledger.summary.riskCompliancePercent == null ? "—" : ledger.summary.riskCompliancePercent + "%"}</p></div>
              <div><p className="text-[10px] text-ink-3">TP2 achievement</p><p className="text-sm font-bold tabular-nums text-ink">{ledger.summary.tp2AchievementPercent == null ? "—" : ledger.summary.tp2AchievementPercent + "%"}</p></div>
              <div><p className="text-[10px] text-ink-3">Net realised P&amp;L</p><p className="text-sm font-bold tabular-nums text-ink">{ledger.summary.closedAutomatedOrders ? ledger.summary.netRealizedPnl.toFixed(2) : "—"}</p></div>
            </div>
            {ledger.summary.gradePerformance.some(item => item.closedOrders > 0) && (
              <div className="mt-4 border-t border-line/10 pt-3">
                <p className="text-xs font-semibold text-ink-2">Bollinger grade results · verified automated closes only</p>
                <div className="mt-2 grid grid-cols-5 gap-2">
                  {ledger.summary.gradePerformance.map(item => (
                    <div key={item.grade} className="rounded-lg border border-line/10 bg-surface/[.025] p-2 text-center">
                      <p className="text-sm font-black text-accent">{item.grade}</p>
                      <p className="mt-1 text-[10px] text-ink-3">{item.closedOrders} closes</p>
                      <p className="mt-1 text-[10px] font-semibold text-ink">{item.winRatePercent == null ? "—" : item.winRatePercent + "%"} wins</p>
                      <p className="text-[9px] text-ink-3">{item.tp2AchievementPercent == null ? "—" : item.tp2AchievementPercent + "%"} TP2</p>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-ink-3">Grades with small samples are descriptive only. Compare sample size, win rate, TP2 rate and net P&amp;L before drawing conclusions.</p>
              </div>
            )}
          </div>}
          {ledger && ledger.records.length > 0 && (
            <div className="mt-5 border-t border-line/10 pt-4">
              <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold text-ink">Recent eligible opportunities</h3><span className="text-[10px] text-ink-3">Not executed orders</span></div>
              <div className="mt-3 space-y-2">
                {ledger.records.slice(0, 5).map((record) => (
                  <div key={record.id} className="flex items-center justify-between gap-3 rounded-xl border border-line/10 bg-surface/[.025] px-3 py-2.5">
                    <div className="min-w-0"><p className="truncate text-xs font-semibold text-ink">{record.asset_name} · {record.timeframe}</p><p className="mt-0.5 text-[10px] text-ink-3">{record.direction} · {record.execution_status.replace(/_/g, " ")}</p></div>
                    <span className="shrink-0 rounded-full border border-amber-300/20 bg-amber-300/[.06] px-2 py-1 text-[10px] font-semibold text-amber-200">{record.bollinger_grade || "BB —"}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </article>

        <article className="rounded-3xl border border-line/15 bg-surface/[.035] p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-400/20 bg-emerald-400/[.08] text-emerald-300"><ShieldCheck className="h-5 w-5" /></div>
            <div><p className="text-xs font-bold uppercase tracking-[.18em] text-emerald-300">Safety first</p><h2 className="text-xl font-semibold text-ink">Ready means ready</h2></div>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-ink-2">A green connection is only the first step. An account becomes execution-ready only after every required safety check passes.</p>
          <ul className="mt-4 space-y-3">
            {[
              'Account and trading permission verified',
              'Balance, margin and instrument rules checked',
              'Risk limits and emergency stop active',
              'Stop-loss and targets confirmed by broker',
              'Duplicate protection and recovery tested',
              'Full demo lifecycle test passed',
            ].map((item) => <li key={item} className="flex items-start gap-2.5 text-xs leading-relaxed text-ink-2"><CircleDashed className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />{item}</li>)}
          </ul>
        </article>
      </section>

      <section className="rounded-3xl border border-line/15 bg-surface/[.035] p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><p className="text-xs font-bold uppercase tracking-[.18em] text-accent">Step 1 · connect securely</p><h2 className="mt-1 text-xl font-semibold text-ink">Your trading accounts</h2><p className="mt-1 text-sm text-ink-2">Check connection status and continue setup whenever you are ready.</p></div>
          <button type="button" onClick={() => void refresh(true)} disabled={refreshing || loading} className="inline-flex items-center gap-2 rounded-xl border border-line/15 px-3 py-2 text-xs font-semibold text-ink-2 transition hover:border-accent/35 hover:text-ink disabled:opacity-50"><RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Refresh status</button>
        </div>
        {error && <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-amber-400/20 bg-amber-400/[.06] p-3 text-xs text-amber-100"><AlertTriangle className="h-4 w-4 shrink-0" />{error}</div>}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {loading ? Array.from({ length: 6 }, (_, i) => <div key={i} className="h-36 animate-pulse rounded-2xl border border-line/10 bg-surface/[.04]" />) : providers.map((provider) => (
            <article key={provider.id} className="rounded-2xl border border-line/15 bg-surface/[.025] p-4 transition hover:border-accent/25">
              <div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold text-ink">{provider.name}</h3><p className="mt-1 text-[11px] text-ink-3">{provider.detail}</p></div><span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-semibold ${provider.connected ? 'border-emerald-400/25 bg-emerald-400/[.06] text-emerald-300' : 'border-line/15 text-ink-3'}`}>{provider.connected ? <CheckCircle2 className="h-3 w-3" /> : <CircleDashed className="h-3 w-3" />}{provider.connected ? 'Linked' : 'Not ready'}</span></div>
              <p className="mt-4 min-h-8 text-xs leading-relaxed text-ink-2">{provider.note}</p>
              <button type="button" onClick={() => onOpen(provider.action)} className="mt-3 inline-flex w-full items-center justify-between rounded-xl border border-line/15 bg-surface/[.04] px-3 py-2.5 text-xs font-semibold text-ink transition hover:border-accent/35 hover:bg-accent/[.05]"><span>{provider.configured ? 'Manage account' : 'View setup'}</span><ArrowRight className="h-3.5 w-3.5 text-accent" /></button>
            </article>
          ))}
        </div>
      </section>

      <section className="rounded-3xl border border-accent/15 bg-accent/[.025] p-5 sm:p-6">
        <div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl border border-accent/20 bg-accent/[.08] text-accent"><Zap className="h-5 w-5" /></div><div><p className="text-xs font-bold uppercase tracking-[.18em] text-accent">The SuperTech promise</p><h2 className="text-lg font-semibold text-ink">Every order. Every step. No mysteries.</h2></div></div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-line/10 bg-surface/[.025] p-3"><Activity className="h-4 w-4 text-accent" /><p className="mt-2 text-sm font-semibold text-ink">Live order journey</p><p className="mt-1 text-xs leading-relaxed text-ink-3">See when an opportunity qualifies, when execution is attempted, and what the broker confirms.</p></div>
          <div className="rounded-2xl border border-line/10 bg-surface/[.025] p-3"><Gauge className="h-4 w-4 text-accent" /><p className="mt-2 text-sm font-semibold text-ink">Honest performance</p><p className="mt-1 text-xs leading-relaxed text-ink-3">Track fills, slippage, protection, outcomes and net results with clear denominators.</p></div>
          <div className="rounded-2xl border border-line/10 bg-surface/[.025] p-3"><ShieldCheck className="h-4 w-4 text-accent" /><p className="mt-2 text-sm font-semibold text-ink">Built-in protection</p><p className="mt-1 text-xs leading-relaxed text-ink-3">No automatic live activation while execution, risk and recovery checks remain incomplete.</p></div>
        </div>
        <p className="mt-4 text-[11px] leading-relaxed text-ink-3">Automation eligibility remains M15 and above, with TP2 required. Open orders stay separate from closed-order performance. This dashboard does not place trades.</p>
      </section>
      {capabilities && !capabilities.executionEnabled && <p className="text-center text-[11px] text-ink-3">Broker connections can be checked securely. Automated order execution is currently disabled by the Appwrite service.</p>}
    </main>
  );
}
