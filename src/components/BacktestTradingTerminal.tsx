import { useEffect, useMemo, useRef, useState } from 'react';
import {
  closeMarketPosition, createVirtualAccount, evaluateCandleStops, getAccountSnapshot,
  modifyPositionStops, openMarketPosition, type SymbolSpecification,
  type VirtualAccountState, type VirtualPosition,
} from '@/lib/virtualTradingAccount';
import type { Candle } from '@/lib/deriv';
import { fetchBacktestAccount, saveBacktestAccount } from '@/lib/independentApi';

export type BacktestTradeMarker = Pick<VirtualPosition, 'id' | 'side' | 'entryPrice' | 'openedAt' | 'closePrice' | 'closedAt' | 'status'>;
type Props = { symbol: string; replayKey: string; digits: number; candle: Candle | null; candles: Candle[]; spread: number; onPositionsChange?: (positions: BacktestTradeMarker[]) => void };

const field = 'min-h-10 w-full rounded-lg border border-line/15 bg-canvas px-3 text-sm text-ink';
const usd = (n: number) => n.toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const DEFAULT_BALANCE = 10000;

export function BacktestTradingTerminal({ symbol, replayKey, digits, candle, candles, spread, onPositionsChange }: Props) {
  const [account, setAccount] = useState<VirtualAccountState | null>(null);
  const [accountReady, setAccountReady] = useState(false);
  const [savedSignature, setSavedSignature] = useState('');
  const [accountSaveError, setAccountSaveError] = useState('');
  const [lots, setLots] = useState('0.10');
  const [sl, setSl] = useState('');
  const [tp, setTp] = useState('');
  const [depositAmount, setDepositAmount] = useState('1000');
  const [targetBalance, setTargetBalance] = useState('10000');
  const [historyVisible, setHistoryVisible] = useState(true);
  const [message, setMessage] = useState('Your $10,000 practice account is ready. Start trading when the replay begins.');
  const processedEpoch = useRef<number | null>(null);
  const accountRef = useRef<VirtualAccountState | null>(null);

  const spec = useMemo<SymbolSpecification>(() => {
    const tickSize = 10 ** -Math.min(8, Math.max(0, digits));
    return {
      symbol, baseCurrency: symbol, quoteCurrency: 'USD',
      contractSize: 1, tickSize, tickValue: tickSize * 100,
      marginRate: 0.01, commissionPerLotPerSide: 0,
      swapLongPerLotPerDay: 0, swapShortPerLotPerDay: 0,
      digits, accountCurrency: 'USD',
    };
  }, [symbol, digits]);

  useEffect(() => {
    let cancelled = false;
    const initialize = async () => {
      setAccountReady(false);
      setSavedSignature('');
      if (!candle) return;
      try {
        const saved = await fetchBacktestAccount();
        const storedAccount = saved.account
          && Number.isFinite(saved.account.balance)
          && Array.isArray(saved.account.positions)
          && Array.isArray(saved.account.transactions) ? saved.account : null;
        let next: VirtualAccountState;
        if (storedAccount && saved.replayKey === replayKey) {
          next = storedAccount;
          processedEpoch.current = candle.epoch;
        } else {
          const startingBalance = storedAccount ? storedAccount.balance : DEFAULT_BALANCE;
          next = createVirtualAccount({
            initialBalance: startingBalance, currency: 'USD', leverage: 100,
            marginCallLevelPercent: 100, stopOutLevelPercent: 50, maxLots: 100,
          });
          if (storedAccount) {
            next.positions = storedAccount.positions.map((position) => position.status === 'OPEN'
              ? { ...position, status: 'CLOSED' as const, closedAt: candle.epoch, closePrice: position.entryPrice, closeReason: 'MANUAL' as const, grossProfit: 0, netProfit: 0 }
              : position);
            next.transactions = storedAccount.transactions;
            next.nextPositionNumber = storedAccount.nextPositionNumber;
          }
          next.lastEpoch = candle.epoch;
          processedEpoch.current = candle.epoch;
        }
        next.lastQuotes = { ...next.lastQuotes, [symbol]: { symbol, epoch: candle.epoch, bid: candle.close, ask: candle.close + spread } };
        if (cancelled) return;
        setAccount(next);
        setAccountSaveError('');
        setAccountReady(true);
        setMessage(storedAccount ? (saved.replayKey === replayKey
          ? 'Your saved practice account has been restored.'
          : 'Your existing practice balance and trade history have been carried into this replay.')
          : 'Your $10,000 practice account is ready and will be saved to your member account.');
      } catch (error) {
        if (cancelled) return;
        setAccountSaveError(error instanceof Error ? error.message : 'Could not load your saved practice account.');
        setMessage('Your practice account could not be loaded from the secure account service. Trading is paused so your saved balance is not overwritten.');
      }
    };
    void initialize();
    return () => { cancelled = true; };
  // Initialize once for each replay identity, not on every replay tick.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayKey, symbol, candles[0]?.epoch, candles.length > 0]);

  accountRef.current = account;
  const persistenceSignature = account ? JSON.stringify({
    balance: account.balance,
    positions: account.positions,
    transactions: account.transactions,
    nextPositionNumber: account.nextPositionNumber,
  }) : '';
  useEffect(() => {
    if (!accountReady || !accountRef.current || !persistenceSignature) return;
    const timeout = window.setTimeout(() => {
      void (async () => {
        try {
          const latest = accountRef.current;
          if (!latest) return;
          await saveBacktestAccount(replayKey, latest);
          setSavedSignature(persistenceSignature);
          setAccountSaveError('');
        } catch (error) {
          setAccountSaveError(error instanceof Error ? error.message : 'Practice account save failed.');
        }
      })();
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [accountReady, persistenceSignature, replayKey]);

  useEffect(() => {
    if (!accountReady || !account || !candle || !candles.length) return;
    const epoch = candles[candles.length - 1].epoch;
    if (processedEpoch.current !== null && epoch < processedEpoch.current) {
      const fresh = createVirtualAccount({ initialBalance: account.balance, currency: 'USD', leverage: 100, marginCallLevelPercent: 100, stopOutLevelPercent: 50, maxLots: 100 });
      const archived = account.positions.map((position) => position.status === 'OPEN'
        ? { ...position, status: 'CLOSED' as const, closedAt: epoch, closePrice: position.entryPrice, closeReason: 'MANUAL' as const, grossProfit: 0, netProfit: 0 }
        : position);
      const resetQuote = { symbol, epoch, bid: candle.close, ask: candle.close + spread };
      processedEpoch.current = epoch;
      setAccount({ ...fresh, positions: archived, transactions: account.transactions, nextPositionNumber: account.nextPositionNumber, lastQuotes: { ...account.lastQuotes, [symbol]: resetQuote }, lastEpoch: epoch });
      setMessage('Replay restarted. Your saved balance and completed trade history have been retained; any open positions were archived at entry price.');
      return;
    }
    const checkpoint = Math.max(processedEpoch.current ?? 0, account.lastEpoch || 0);
    const unseen = candles.filter((item) => item.epoch > checkpoint);
    if (!unseen.length) { processedEpoch.current = epoch; return; }
    try {
      let next = account;
      for (const item of unseen) {
        next = evaluateCandleStops({
          account: next, symbol, epoch: item.epoch, open: item.open, high: item.high,
          low: item.low, close: item.close, spread, spec,
        });
      }
      processedEpoch.current = epoch;
      setAccount(next);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not update simulated positions.');
    }
  }, [accountReady, account, candle, candles, symbol, spread, spec]);

  useEffect(() => {
    onPositionsChange?.(account?.positions.map(({ id, side, entryPrice, openedAt, closePrice, closedAt, status }) =>
      ({ id, side, entryPrice, openedAt, closePrice, closedAt, status })) ?? []);
  }, [account?.positions, onPositionsChange]);

  const quote = candle ? { symbol, epoch: candle.epoch, bid: candle.close, ask: candle.close + spread } : null;
  const snapshot = account ? getAccountSnapshot(account, { [symbol]: spec }) : null;
  const open = account?.positions.filter((p) => p.status === 'OPEN') ?? [];
  const replayBehind = Boolean(account && candle && candle.epoch < account.lastEpoch);
  const closed = account?.positions.filter((p) => p.status !== 'OPEN').slice().reverse() ?? [];

  const trade = (side: 'BUY' | 'SELL') => {
    try {
      if (!account || !quote) throw new Error('Load historical candles before placing a practice trade.');
      const result = openMarketPosition({
        account, spec, quote, side, lots: Number(lots),
        stopLoss: sl.trim() ? Number(sl) : null,
        takeProfit: tp.trim() ? Number(tp) : null,
      });
      setAccount(result.account);
      setMessage(`${side} ${lots} lots opened at ${result.position.entryPrice.toFixed(digits)}.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Order rejected.'); }
  };

  const close = (position: VirtualPosition) => {
    if (!account || !quote) return;
    try {
      setAccount(closeMarketPosition({ account, positionId: position.id, quote, spec }));
      setMessage(`Position ${position.id} closed at the replay price.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not close position.'); }
  };

  const modify = (position: VirtualPosition, stopLoss: number | null, takeProfit: number | null) => {
    if (!account) return;
    try {
      setAccount(modifyPositionStops({ account, positionId: position.id, stopLoss, takeProfit }));
      setMessage(`Protection updated for ${position.id}.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not update protection.'); }
  };

  const setBalance = () => {
    const amount = Number(targetBalance);
    if (!account || !Number.isFinite(amount) || amount <= 0) { setMessage('Enter a balance greater than zero.'); return; }
    const nextBalance = Math.round(amount * 100) / 100;
    const adjustment = Math.round((nextBalance - account.balance) * 100) / 100;
    if (adjustment === 0) { setMessage('The practice balance is already at that amount.'); return; }
    setAccount({ ...account, balance: nextBalance,
      transactions: [...account.transactions, { id: `TX-${account.transactions.length + 1}`, epoch: candle?.epoch ?? account.lastEpoch, type: 'BALANCE_ADJUSTMENT', amount: adjustment, reference: 'Manual practice balance adjustment' }] });
    setMessage(`Practice balance changed to ${usd(nextBalance)}. The ${usd(adjustment)} adjustment was recorded; no real money was involved.`);
  };

  const addFunds = () => {
    const amount = Number(depositAmount);
    if (!account || !Number.isFinite(amount) || amount <= 0) { setMessage('Enter a positive virtual deposit amount.'); return; }
    setAccount({ ...account, balance: Math.round((account.balance + amount) * 100) / 100,
      transactions: [...account.transactions, { id: `TX-${account.transactions.length + 1}`, epoch: candle?.epoch ?? account.lastEpoch, type: 'DEPOSIT', amount, reference: 'Practice top-up' }] });
    setMessage(`${usd(amount)} in virtual funds added. No real money was charged.`);
  };

  return <section className="rounded-2xl border border-accent/25 bg-surface/[.04] p-4 sm:p-5" data-testid="backtest-trading-terminal">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><p className="text-[10px] font-black uppercase tracking-[.2em] text-accent">Practice account · simulation only</p><h3 className="mt-1 text-lg font-black text-ink">Trading terminal · {symbol}</h3></div>
      <span className="rounded-full border border-up/25 bg-up/10 px-3 py-1 text-[10px] font-bold text-up">DEMO · VIRTUAL FUNDS</span>
    </div>
    {!accountReady && <p role="status" className="mt-3 rounded-lg border border-line/10 bg-canvas/45 p-3 text-xs text-ink-2">Loading your saved virtual account…</p>}
    {replayBehind && <p role="status" className="mt-3 rounded-lg border border-accent/25 bg-accent/5 p-3 text-xs text-ink-2">This replay position is earlier than your saved account checkpoint. Move forward through the replay before placing another trade.</p>}
    <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {[
        ['Balance', usd(snapshot?.balance ?? DEFAULT_BALANCE)],
        ['Equity', usd(snapshot?.equity ?? DEFAULT_BALANCE)],
        ['Free margin', usd(snapshot?.freeMargin ?? DEFAULT_BALANCE)],
        ['Floating P/L', usd(snapshot?.floatingProfit ?? 0)],
      ].map(([label, value]) => <div key={label} className="rounded-xl border border-line/15 bg-canvas/35 p-3"><p className="text-[10px] text-ink-3">{label}</p><p className="mt-1 font-mono text-base font-bold text-ink">{value}</p></div>)}
    </div>
    <div className="mt-3 flex flex-wrap items-end gap-2 rounded-xl border border-line/15 bg-canvas/25 p-3">
      <label className="min-w-36 flex-1 text-xs text-ink-2">Set practice balance<input className={field} type="number" min="0.01" step="0.01" value={targetBalance} onChange={e => setTargetBalance(e.target.value)} /></label>
      <button type="button" onClick={setBalance} disabled={!accountReady || !account || !targetBalance.trim()} className="min-h-10 rounded-lg border border-accent/30 px-4 text-xs font-bold text-accent disabled:opacity-40">Set balance</button>
      <span className="basis-full text-[10px] text-ink-3">Sets the virtual account balance to the amount entered. The adjustment is recorded in account transactions; open positions and trade history are retained.</span>
    </div>
    <div className="mt-3 flex flex-wrap items-end gap-2 rounded-xl border border-line/15 bg-canvas/25 p-3">
      <label className="min-w-28 flex-1 text-xs text-ink-2">Add virtual funds<input className={field} type="number" min="1" value={depositAmount} onChange={e => setDepositAmount(e.target.value)}/></label>
      <button type="button" onClick={addFunds} className="min-h-10 rounded-lg border border-accent/30 px-4 text-xs font-bold text-accent">＋ Add funds</button>
      <span className="basis-full text-[10px] text-ink-3">Practice credits only. No payment or broker account is involved.</span>
    </div>
    <div className="mt-3 rounded-xl border border-line/15 bg-canvas/25 p-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-bold text-ink">Place a trade</h4><span className="font-mono text-xs text-ink-2">Bid {quote?.bid.toFixed(digits) ?? '—'} · Ask {quote?.ask.toFixed(digits) ?? '—'}</span></div>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="text-xs text-ink-2">Volume (lots)<input className={field} type="number" min="0.01" step="0.01" value={lots} onChange={e => setLots(e.target.value)}/></label>
        <label className="text-xs text-ink-2">Stop loss<input className={field} type="number" step="any" value={sl} onChange={e => setSl(e.target.value)} placeholder="Optional"/></label>
        <label className="text-xs text-ink-2">Take profit<input className={field} type="number" step="any" value={tp} onChange={e => setTp(e.target.value)} placeholder="Optional"/></label>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => trade('BUY')} disabled={!candle || !accountReady || savedSignature !== persistenceSignature || replayBehind || Boolean(accountSaveError)} className="min-h-12 rounded-lg bg-up px-4 text-sm font-black text-slate-950 disabled:opacity-40">BUY · {quote?.ask.toFixed(digits) ?? '—'}</button>
        <button type="button" onClick={() => trade('SELL')} disabled={!candle || !accountReady || savedSignature !== persistenceSignature || replayBehind || Boolean(accountSaveError)} className="min-h-12 rounded-lg bg-down px-4 text-sm font-black text-white disabled:opacity-40">SELL · {quote?.bid.toFixed(digits) ?? '—'}</button>
      </div>
    </div>
    <div className="mt-4"><h4 className="mb-2 text-sm font-bold text-ink">Open positions ({open.length})</h4>
{open.length ? open.map(position => <OpenPracticePosition key={position.id} position={position} digits={digits} onClose={() => close(position)} onModify={(stopLoss, takeProfit) => modify(position, stopLoss, takeProfit)} />) : <p className="rounded-lg border border-dashed border-line/15 p-3 text-xs text-ink-3">No open positions yet.</p>}
    </div>
    <div className="mt-4">
      <button type="button" onClick={() => setHistoryVisible(v => !v)} aria-expanded={historyVisible} className="flex min-h-10 w-full items-center justify-between rounded-lg border border-line/15 px-3 text-sm font-bold text-ink"><span>Trade history ({closed.length})</span><span>{historyVisible ? 'Hide history −' : 'Show history +'}</span></button>
      {historyVisible && <div className="mt-2 overflow-x-auto rounded-lg border border-line/10"><table className="w-full text-left text-xs"><thead className="text-ink-3"><tr>{['Ticket','Side','Lots','Entry','Exit','Net P/L','Status'].map(v => <th key={v} className="p-2">{v}</th>)}</tr></thead><tbody>{closed.length ? closed.map(p => <tr key={p.id} className="border-t border-line/10"><td className="p-2">{p.id}</td><td className="p-2">{p.side}</td><td className="p-2">{p.lots}</td><td className="p-2">{p.entryPrice.toFixed(digits)}</td><td className="p-2">{p.closePrice?.toFixed(digits) ?? '—'}</td><td className="p-2">{usd(p.netProfit)}</td><td className="p-2">{p.status}</td></tr>) : <tr><td colSpan={7} className="p-3 text-center text-ink-3">Closed trades appear here.</td></tr>}</tbody></table></div>}
    </div>
    {accountReady && account && savedSignature !== persistenceSignature && !accountSaveError && <p role="status" className="mt-3 rounded-lg border border-accent/20 bg-accent/5 p-3 text-xs text-ink-2">Saving your practice account… trading buttons will unlock when the save is confirmed.</p>}
    {accountSaveError && <p role="alert" className="mt-3 rounded-lg border border-down/25 bg-down/5 p-3 text-xs text-down">Account save/load issue: {accountSaveError}. Trading is paused until your account can be safely saved.</p>}
    {message && <p role="status" className="mt-3 rounded-lg border border-line/10 bg-canvas/45 p-3 text-xs text-ink-2">{message}</p>}
    <p className="mt-3 text-[10px] leading-5 text-ink-3">All fills, P/L, margin, stop-loss and take-profit checks are simulated from the replay candles. The model uses a synthetic practice contract (100 USD per 1.00 price-unit move per lot), 1% margin and a configurable spread; these are training assumptions, not Deriv contract specifications.</p>
  </section>;
}

function OpenPracticePosition({ position, digits, onClose, onModify }: { position: VirtualPosition; digits: number; onClose: () => void; onModify: (sl: number | null, tp: number | null) => void }) {
  const [sl, setSl] = useState(position.stopLoss?.toString() ?? '');
  const [tp, setTp] = useState(position.takeProfit?.toString() ?? '');
  return <div className="rounded-lg border border-line/10 bg-canvas/30 p-3 text-xs">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><strong className={position.side === 'BUY' ? 'text-up' : 'text-down'}>{position.side} · {position.id}</strong><p className="mt-1 text-ink-3">{position.lots} lots · Entry {position.entryPrice.toFixed(digits)}</p></div><button type="button" onClick={onClose} className="min-h-9 rounded-lg border border-line/15 px-3 font-bold text-ink">Close position</button></div>
    <div className="mt-2 grid grid-cols-2 gap-2"><label className="text-[10px] text-ink-3">Stop loss<input className={field} type="number" step="any" value={sl} onChange={e => setSl(e.target.value)} placeholder="Optional"/></label><label className="text-[10px] text-ink-3">Take profit<input className={field} type="number" step="any" value={tp} onChange={e => setTp(e.target.value)} placeholder="Optional"/></label></div>
    <button type="button" onClick={() => onModify(sl.trim() ? Number(sl) : null, tp.trim() ? Number(tp) : null)} className="mt-2 min-h-9 rounded-lg border border-line/15 px-3 font-bold text-ink">Modify protection</button>
  </div>;
}
