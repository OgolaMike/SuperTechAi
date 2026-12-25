import { useEffect, useMemo, useRef, useState } from 'react';
import {
  applyRolloverSwap, closeMarketPosition, createVirtualAccount, evaluateCandleStops,
  getAccountSnapshot, modifyPositionStops, openMarketPosition, type SymbolSpecification,
  type VirtualAccountState, type VirtualPosition,
} from '@/lib/virtualTradingAccount';
import type { Candle } from '@/lib/deriv';
import { buildVirtualPerformanceReport, type PerformancePeriod } from '@/lib/virtualTradingAnalytics';

type Props = { symbol: string; digits: number; candle: Candle | null; candles: Candle[]; spread: number; onSpreadChange: (value: number) => void; onAccountActiveChange: (active: boolean) => void };

const fieldClass = 'min-h-10 w-full rounded-lg border border-line/15 bg-canvas px-3 text-sm text-ink';
const cardClass = 'rounded-xl border border-line/15 bg-canvas/35 p-3';
const money = (value: number, currency: string) => new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);

export function VirtualTradingPanel({ symbol, digits, candle, candles, spread, onSpreadChange, onAccountActiveChange }: Props) {
  const [deposit, setDeposit] = useState('10000');
  const [currency, setCurrency] = useState('USD');
  const [leverage, setLeverage] = useState('100');
  const [marginCall, setMarginCall] = useState('100');
  const [stopOut, setStopOut] = useState('50');
  const [contractSize, setContractSize] = useState('');
  const [tickSize, setTickSize] = useState('');
  const [tickValue, setTickValue] = useState('');
  const [marginRate, setMarginRate] = useState('');
  const [commission, setCommission] = useState('0');
  const [swapLong, setSwapLong] = useState('0');
  const [swapShort, setSwapShort] = useState('0');
  const [lots, setLots] = useState('0.01');
  const [stopLoss, setStopLoss] = useState('');
  const [takeProfit, setTakeProfit] = useState('');
  const [account, setAccount] = useState<VirtualAccountState | null>(null);
  const [message, setMessage] = useState('');
  const processedEpoch = useRef<number | null>(null);

  useEffect(() => { onAccountActiveChange(Boolean(account)); }, [account, onAccountActiveChange]);

  const spec = useMemo<SymbolSpecification | null>(() => {
    const values = [contractSize, tickSize, tickValue, marginRate].map(Number);
    if (values.some((value) => !Number.isFinite(value) || value <= 0)) return null;
    return {
      symbol, baseCurrency: symbol, quoteCurrency: currency,
      contractSize: values[0], tickSize: values[1], tickValue: values[2],
      marginRate: values[3], commissionPerLotPerSide: Math.max(0, Number(commission) || 0),
      swapLongPerLotPerDay: Number(swapLong) || 0, swapShortPerLotPerDay: Number(swapShort) || 0,
      digits, accountCurrency: currency,
    };
  }, [symbol, currency, contractSize, tickSize, tickValue, marginRate, commission, swapLong, swapShort, digits]);

  const snapshot = useMemo(() => account && spec ? getAccountSnapshot(account, { [symbol]: spec }) : null, [account, spec, symbol]);
  const bid = candle?.close ?? null;
  const ask = bid === null ? null : bid + spread;

  useEffect(() => {
    if (!account || !spec || candles.length === 0) return;
    const latestEpoch = candles[candles.length - 1].epoch;
    if (processedEpoch.current !== null && latestEpoch < processedEpoch.current) {
      processedEpoch.current = latestEpoch;
      setAccount(null);
      setMessage('Replay moved backwards. The virtual account was cleared to prevent future trade outcomes from leaking into earlier history. Create a new account to continue.');
      return;
    }
    if (processedEpoch.current === null) processedEpoch.current = account.lastEpoch || latestEpoch;
    const unseen = candles.filter((item) => item.epoch > (processedEpoch.current ?? 0));
    if (unseen.length === 0) return;
    try {
      let next = account;
      let previousEpoch = processedEpoch.current ?? account.lastEpoch;
      for (const item of unseen) {
        const elapsedDays = Math.max(0, Math.floor(item.epoch / 86400) - Math.floor(previousEpoch / 86400));
        if (elapsedDays > 0) next = applyRolloverSwap({ account: next, symbol, epoch: item.epoch, spec, multiplier: elapsedDays });
        next = evaluateCandleStops({
          account: next, symbol, epoch: item.epoch, open: item.open, high: item.high,
          low: item.low, close: item.close, spread, spec,
        });
        previousEpoch = item.epoch;
      }
      processedEpoch.current = unseen[unseen.length - 1].epoch;
      setAccount(next);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to update virtual positions.');
    }
  }, [account, spec, candles, symbol, spread]);

  const startAccount = () => {
    try {
      if (!spec) throw new Error('Enter verified contract size, tick size, tick value and margin rate for this instrument first.');
      const next = createVirtualAccount({
        initialBalance: Number(deposit), currency, leverage: Number(leverage),
        marginCallLevelPercent: Number(marginCall), stopOutLevelPercent: Number(stopOut),
      });
      if (!candle) throw new Error('Load historical data and reveal a candle before creating the account.');
      setAccount({ ...next, lastQuotes: { [symbol]: { symbol, epoch: candle.epoch, bid: candle.close, ask: candle.close + spread } }, lastEpoch: candle.epoch });
      processedEpoch.current = candle.epoch;
      setMessage('Virtual account created. Orders will use the configured historical bid/ask model.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to create virtual account.');
    }
  };

  const placeOrder = (side: 'BUY' | 'SELL') => {
    try {
      if (!account || !spec || !candle) throw new Error('Create the account and load historical market data first.');
      const quote = { symbol, epoch: candle.epoch, bid: candle.close, ask: candle.close + spread };
      const result = openMarketPosition({
        account, spec, quote, side, lots: Number(lots),
        stopLoss: stopLoss.trim() ? Number(stopLoss) : null,
        takeProfit: takeProfit.trim() ? Number(takeProfit) : null,
      });
      setAccount(result.account);
      setMessage(`${side} ${lots} lots opened at ${result.position.entryPrice.toFixed(digits)}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Order rejected.');
    }
  };

  const closePosition = (position: VirtualPosition) => {
    try {
      if (!account || !spec || !candle) return;
      const quote = { symbol, epoch: candle.epoch, bid: candle.close, ask: candle.close + spread };
      setAccount(closeMarketPosition({ account, positionId: position.id, quote, spec, reason: 'MANUAL' }));
      setMessage(`Position ${position.id} closed at the replay price.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to close position.');
    }
  };

  const reset = () => {
    setAccount(null);
    processedEpoch.current = candle?.epoch ?? null;
    setMessage('Virtual account reset. Previous session is not persisted.');
  };

  const openPositions = account?.positions.filter((position) => position.status === 'OPEN') ?? [];
  const closedPositions = account?.positions.filter((position) => position.status !== 'OPEN') ?? [];

  return <section className="rounded-2xl border border-accent/20 bg-surface/[.035] p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><p className="text-[10px] font-black uppercase tracking-[.2em] text-accent">Virtual MT5-style account</p><h3 className="mt-1 text-lg font-black text-ink">Trading terminal · {symbol}</h3></div>
      <span className="rounded-full border border-line/15 px-3 py-1 text-[10px] text-ink-3">Historical simulation · no broker orders</span>
    </div>
    {!account ? <div className="mt-4 space-y-4">
      <p className="text-xs leading-5 text-ink-2">Configure the account and the instrument's actual contract specifications. SuperTech AI will not guess contract size, tick value or margin requirements because these vary by instrument and provider.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs text-ink-2">Initial deposit<input className={fieldClass} type="number" min="0" value={deposit} onChange={(event) => setDeposit(event.target.value)}/></label>
        <label className="text-xs text-ink-2">Account currency<input className={fieldClass} value={currency} maxLength={8} onChange={(event) => setCurrency(event.target.value.toUpperCase())}/></label>
        <label className="text-xs text-ink-2">Leverage (e.g. 100 = 1:100)<input className={fieldClass} type="number" min="1" value={leverage} onChange={(event) => setLeverage(event.target.value)}/></label>
        <label className="text-xs text-ink-2">Margin call level %<input className={fieldClass} type="number" min="1" value={marginCall} onChange={(event) => setMarginCall(event.target.value)}/></label>
        <label className="text-xs text-ink-2">Stop-out level %<input className={fieldClass} type="number" min="0.1" value={stopOut} onChange={(event) => setStopOut(event.target.value)}/></label>
        <label className="text-xs text-ink-2">Spread (price units)<input className={fieldClass} type="number" min="0" step="any" value={String(spread)} onChange={(event) => onSpreadChange(Math.max(0, Number(event.target.value)))}/></label>
      </div>
      <h4 className="border-t border-line/10 pt-3 text-sm font-bold text-ink">Instrument specification · {symbol}</h4>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs text-ink-2">Contract size (units / lot)<input className={fieldClass} type="number" min="0" step="any" value={contractSize} onChange={(event) => setContractSize(event.target.value)} placeholder="Required"/></label>
        <label className="text-xs text-ink-2">Tick size<input className={fieldClass} type="number" min="0" step="any" value={tickSize} onChange={(event) => setTickSize(event.target.value)} placeholder="Required"/></label>
        <label className="text-xs text-ink-2">Tick value / lot ({currency})<input className={fieldClass} type="number" min="0" step="any" value={tickValue} onChange={(event) => setTickValue(event.target.value)} placeholder="Required"/></label>
        <label className="text-xs text-ink-2">Margin rate (e.g. 0.01 = 1%)<input className={fieldClass} type="number" min="0" step="any" value={marginRate} onChange={(event) => setMarginRate(event.target.value)} placeholder="Required"/></label>
        <label className="text-xs text-ink-2">Commission / lot / side ({currency})<input className={fieldClass} type="number" min="0" step="any" value={commission} onChange={(event) => setCommission(event.target.value)}/></label>
        <label className="text-xs text-ink-2">Swap long / lot / day ({currency})<input className={fieldClass} type="number" step="any" value={swapLong} onChange={(event) => setSwapLong(event.target.value)}/></label>
        <label className="text-xs text-ink-2">Swap short / lot / day ({currency})<input className={fieldClass} type="number" step="any" value={swapShort} onChange={(event) => setSwapShort(event.target.value)}/></label>
      </div>
      <button type="button" onClick={startAccount} className="min-h-11 w-full rounded-xl bg-accent px-4 text-sm font-black text-slate-950 sm:w-auto">Create virtual account</button>
    </div> : <>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className={cardClass}><p className="text-[10px] text-ink-3">Balance</p><p className="mt-1 font-mono text-base font-bold text-ink">{money(snapshot?.balance ?? account.balance, currency)}</p></div>
        <div className={cardClass}><p className="text-[10px] text-ink-3">Equity</p><p className="mt-1 font-mono text-base font-bold text-ink">{money(snapshot?.equity ?? account.balance, currency)}</p></div>
        <div className={cardClass}><p className="text-[10px] text-ink-3">Used margin</p><p className="mt-1 font-mono text-base font-bold text-ink">{money(snapshot?.usedMargin ?? 0, currency)}</p></div>
        <div className={cardClass}><p className="text-[10px] text-ink-3">Free margin</p><p className="mt-1 font-mono text-base font-bold text-ink">{money(snapshot?.freeMargin ?? 0, currency)}</p></div>
        <div className={cardClass}><p className="text-[10px] text-ink-3">Floating P/L</p><p className={`mt-1 font-mono text-base font-bold ${(snapshot?.floatingProfit ?? 0) >= 0 ? 'text-up' : 'text-down'}`}>{money(snapshot?.floatingProfit ?? 0, currency)}</p></div>
        <div className={cardClass}><p className="text-[10px] text-ink-3">Margin level</p><p className="mt-1 font-mono text-base font-bold text-ink">{snapshot?.marginLevelPercent === null ? '—' : `${snapshot?.marginLevelPercent ?? 0}%`}</p></div>
        <div className={cardClass}><p className="text-[10px] text-ink-3">Open positions</p><p className="mt-1 font-mono text-base font-bold text-ink">{openPositions.length}</p></div>
        <div className={cardClass}><p className="text-[10px] text-ink-3">Closed positions</p><p className="mt-1 font-mono text-base font-bold text-ink">{closedPositions.length}</p></div>
      </div>
      {snapshot?.marginCall && <p role="alert" className="mt-3 rounded-lg border border-down/30 bg-down/10 p-3 text-xs font-bold text-down">Margin call threshold reached. New positions may be rejected; reduce exposure or add virtual funds.</p>}
      <div className="mt-4 rounded-xl border border-line/15 bg-canvas/25 p-3">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-bold text-ink">New market order</h4><span className="text-xs font-mono text-ink-2">Bid {bid?.toFixed(digits) ?? '—'} · Ask {ask?.toFixed(digits) ?? '—'}</span></div>
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="text-xs text-ink-2">Volume (lots)<input className={fieldClass} type="number" min="0.01" step="0.01" value={lots} onChange={(event) => setLots(event.target.value)}/></label>
          <label className="text-xs text-ink-2">Stop Loss<input className={fieldClass} type="number" step="any" value={stopLoss} onChange={(event) => setStopLoss(event.target.value)} placeholder="Optional"/></label>
          <label className="text-xs text-ink-2">Take Profit<input className={fieldClass} type="number" step="any" value={takeProfit} onChange={(event) => setTakeProfit(event.target.value)} placeholder="Optional"/></label>
          <label className="text-xs text-ink-2">Spread<input className={fieldClass} type="number" min="0" step="any" value={String(spread)} onChange={(event) => onSpreadChange(Math.max(0, Number(event.target.value)))}/></label>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => placeOrder('BUY')} className="min-h-11 rounded-lg bg-up px-4 text-sm font-black text-slate-950">BUY · {ask?.toFixed(digits) ?? '—'}</button>
          <button type="button" onClick={() => placeOrder('SELL')} className="min-h-11 rounded-lg bg-down px-4 text-sm font-black text-white">SELL · {bid?.toFixed(digits) ?? '—'}</button>
        </div>
      </div>
      <div className="mt-4"><h4 className="mb-2 text-sm font-bold text-ink">Open positions</h4>
        {openPositions.length ? <div className="space-y-2">{openPositions.map((position) => <PositionRow key={position.id} position={position} currency={currency} digits={digits} quote={account.lastQuotes[symbol]} spec={spec!} onClose={() => closePosition(position)} onModify={(sl, tp) => { try { setAccount((current) => current ? modifyPositionStops({ account: current, positionId: position.id, stopLoss: sl, takeProfit: tp }) : current); setMessage(`Protection levels updated for ${position.id}.`); } catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to modify position.'); } }}/>)}</div> : <p className="rounded-lg border border-dashed border-line/15 p-3 text-xs text-ink-3">No open positions. Open a BUY or SELL order to begin.</p>}
      </div>
      <div className="mt-4"><h4 className="mb-2 text-sm font-bold text-ink">Trade history</h4>
        {closedPositions.length ? <div className="overflow-x-auto rounded-lg border border-line/10"><table className="w-full text-left text-xs"><thead className="text-ink-3"><tr><th className="p-2">Ticket</th><th className="p-2">Side</th><th className="p-2">Lots</th><th className="p-2">Open</th><th className="p-2">Close</th><th className="p-2">Net P/L</th><th className="p-2">Reason</th></tr></thead><tbody>{closedPositions.map((p) => <tr key={p.id} className="border-t border-line/10"><td className="p-2">{p.id}</td><td className="p-2">{p.side}</td><td className="p-2">{p.lots}</td><td className="p-2">{p.entryPrice.toFixed(digits)}</td><td className="p-2">{p.closePrice?.toFixed(digits) ?? '—'}</td><td className="p-2">{money(p.netProfit, currency)}</td><td className="p-2">{p.closeReason}</td></tr>)}</tbody></table></div> : <p className="rounded-lg border border-dashed border-line/15 p-3 text-xs text-ink-3">Closed trades will appear here.</p>}
      </div>
      <VirtualPerformancePanel positions={account.positions} initialBalance={account.settings.initialBalance} currency={currency}/>
      <button type="button" onClick={reset} className="mt-4 min-h-10 rounded-lg border border-line/15 px-3 text-xs font-bold text-ink-2">Reset virtual account</button>
    </>}
    {message && <p role="status" className="mt-3 rounded-lg border border-line/10 bg-canvas/45 p-3 text-xs text-ink-2">{message}</p>}
    <p className="mt-3 text-[10px] leading-5 text-ink-3">Execution is candle-based, not tick-based. The configured contract, tick value, spread, commission, swap and margin rate determine simulated results. Currency conversion, broker-specific execution rules, partial fills and tick-level slippage are not modelled by this first terminal build.</p>
  </section>;
}


function VirtualPerformancePanel({ positions, initialBalance, currency }: {
  positions: VirtualPosition[];
  initialBalance: number;
  currency: string;
}) {
  const report = useMemo(
    () => buildVirtualPerformanceReport(positions, initialBalance),
    [positions, initialBalance],
  );
  const moneyValue = (value: number) => money(value, currency);
  const balances = report.equity.map((point) => point.balance);
  const minBalance = balances.reduce((min, value) => Math.min(min, value), initialBalance);
  const maxBalance = balances.reduce((max, value) => Math.max(max, value), initialBalance);
  const span = Math.max(1, maxBalance - minBalance);
  const points = report.equity.map((point, index) => {
    const x = report.equity.length <= 1 ? 0 : (index / (report.equity.length - 1)) * 100;
    const y = 40 - ((point.balance - minBalance) / span) * 36;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  }).join(' ');
  const metric = (label: string, value: string, positive?: boolean) => (
    <div className={cardClass}>
      <p className="text-[10px] text-ink-3">{label}</p>
      <p className={`mt-1 font-mono text-sm font-bold ${positive === undefined ? 'text-ink' : positive ? 'text-up' : 'text-down'}`}>{value}</p>
    </div>
  );
  const periodTable = (title: string, rows: PerformancePeriod[]) => (
    <div className="min-w-0">
      <h5 className="mb-2 text-xs font-bold text-ink">{title}</h5>
      {rows.length ? <div className="overflow-x-auto rounded-lg border border-line/10">
        <table className="w-full text-left text-[11px]">
          <thead className="text-ink-3"><tr><th className="p-2">Period</th><th className="p-2">Trades</th><th className="p-2">Win %</th><th className="p-2">Net P/L</th></tr></thead>
          <tbody>{rows.slice(-8).reverse().map((row) => <tr key={row.key} className="border-t border-line/10">
            <td className="p-2 text-ink">{row.key}</td><td className="p-2">{row.trades}</td>
            <td className="p-2">{row.trades ? ((row.wins / row.trades) * 100).toFixed(1) : '0.0'}%</td>
            <td className={`p-2 font-mono ${row.netProfit >= 0 ? 'text-up' : 'text-down'}`}>{moneyValue(row.netProfit)}</td>
          </tr>)}</tbody>
        </table>
      </div> : <p className="rounded-lg border border-dashed border-line/15 p-3 text-[11px] text-ink-3">No closed trades in this period yet.</p>}
    </div>
  );

  return <section className="mt-5 rounded-xl border border-accent/15 bg-canvas/25 p-3 sm:p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><p className="text-[10px] font-black uppercase tracking-[.18em] text-accent">Performance laboratory</p><h4 className="mt-1 text-base font-black text-ink">Realized trading analytics</h4></div>
      <span className="rounded-full border border-line/15 px-2 py-1 text-[10px] text-ink-3">{report.totalTrades} closed trades</span>
    </div>
    <p className="mt-2 text-[10px] leading-4 text-ink-3">Calculated from closed virtual positions only. Open-position floating profit is excluded; figures reflect the configured candle-based simulation costs.</p>
    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {metric('Net profit', moneyValue(report.netProfit), report.netProfit >= 0)}
      {metric('Return on deposit', `${report.returnPercent.toFixed(2)}%`, report.returnPercent >= 0)}
      {metric('Recovery factor', report.recoveryFactor === null ? '—' : report.recoveryFactor.toFixed(2), report.recoveryFactor === null ? undefined : report.recoveryFactor >= 1)}
      {metric('Win rate', `${report.winRate.toFixed(1)}%`)}
      {metric('Profit factor', report.profitFactor === null ? '∞*' : report.profitFactor.toFixed(2))}
      {metric('Expectancy / trade', moneyValue(report.expectancy), report.expectancy >= 0)}
      {metric('Gross profit', moneyValue(report.grossProfit), true)}
      {metric('Gross loss', moneyValue(-report.grossLoss), false)}
      {metric('Max drawdown', moneyValue(-report.maxDrawdown), false)}
      {metric('Max drawdown %', `${report.maxDrawdownPercent.toFixed(2)}%`, false)}
      {metric('Average win', moneyValue(report.averageWin), true)}
      {metric('Average loss', moneyValue(report.averageLoss), false)}
      {metric('Best trade', report.bestTrade === null ? '—' : moneyValue(report.bestTrade), report.bestTrade === null ? undefined : report.bestTrade >= 0)}
      {metric('Worst trade', report.worstTrade === null ? '—' : moneyValue(report.worstTrade), report.worstTrade === null ? undefined : report.worstTrade >= 0)}
      {metric('Win / loss / flat', `${report.wins} / ${report.losses} / ${report.breakeven}`)}
      {metric('Longest win streak', String(report.longestWinStreak))}
      {metric('Longest loss streak', String(report.longestLossStreak))}
      {metric('Trading commissions', moneyValue(-report.totalCommission), false)}
      {metric('Net swaps', moneyValue(report.totalSwap), report.totalSwap >= 0)}
      {metric('Avg. holding time', `${(report.averageHoldingMinutes / 60).toFixed(1)} h`)}
      {metric('Ending realized balance', moneyValue(initialBalance + report.netProfit), initialBalance + report.netProfit >= initialBalance)}
    </div>
    <div className="mt-4 rounded-lg border border-line/10 bg-canvas/35 p-3">
      <div className="mb-2 flex items-center justify-between"><h5 className="text-xs font-bold text-ink">Realized equity curve</h5><span className="text-[10px] text-ink-3">Starting balance {moneyValue(initialBalance)}</span></div>
      {report.totalTrades ? <svg role="img" aria-label="Realized balance after each closed trade" viewBox="0 0 100 44" preserveAspectRatio="none" className="h-36 w-full overflow-visible">
        <line x1="0" x2="100" y1={40 - ((initialBalance - minBalance) / span) * 36} y2={40 - ((initialBalance - minBalance) / span) * 36} stroke="currentColor" opacity=".22" strokeDasharray="2 2"/>
        <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" className="text-accent"/>
      </svg> : <p className="py-8 text-center text-xs text-ink-3">Close your first virtual trade to begin the equity curve.</p>}
    </div>
    <div className="mt-4 grid grid-cols-2 gap-2">
      {metric('BUY trades · win rate', `${report.longTrades} · ${report.longWinRate.toFixed(1)}%`)}
      {metric('SELL trades · win rate', `${report.shortTrades} · ${report.shortWinRate.toFixed(1)}%`)}
    </div>
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      {periodTable('Daily performance · latest 8', report.daily)}
      {periodTable('Monthly performance · latest 8', report.monthly)}
    </div>
    {report.profitFactor === null && report.grossProfit > 0 && <p className="mt-2 text-[10px] text-ink-3">*No realized losing trades yet, so profit factor is mathematically undefined.</p>}
  </section>;
}

function PositionRow({ position, currency, digits, quote, spec, onClose, onModify }: {
  position: VirtualPosition; currency: string; digits: number;
  quote: { bid: number; ask: number } | undefined;
  spec: SymbolSpecification; onClose: () => void;
  onModify: (stopLoss: number | null, takeProfit: number | null) => void;
}) {
  const [sl, setSl] = useState(position.stopLoss?.toString() ?? '');
  const [tp, setTp] = useState(position.takeProfit?.toString() ?? '');
  const exit = quote ? (position.side === 'BUY' ? quote.bid : quote.ask) : position.entryPrice;
  const ticks = ((exit - position.entryPrice) * (position.side === 'BUY' ? 1 : -1)) / spec.tickSize;
  const floating = ticks * spec.tickValue * position.lots;
  return <div className="rounded-lg border border-line/10 bg-canvas/30 p-3 text-xs">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><strong className={position.side === 'BUY' ? 'text-up' : 'text-down'}>{position.side} · {position.id}</strong><p className="mt-1 text-ink-3">{position.lots} lots · Entry {position.entryPrice.toFixed(digits)} · SL {position.stopLoss?.toFixed(digits) ?? '—'} · TP {position.takeProfit?.toFixed(digits) ?? '—'}</p></div>
      <div className="flex items-center gap-3"><strong className={floating >= 0 ? 'text-up' : 'text-down'}>{money(floating, currency)}</strong><button type="button" onClick={onClose} className="min-h-9 rounded-lg border border-line/15 px-3 font-bold text-ink">Close</button></div>
    </div>
    <div className="mt-3 grid grid-cols-2 gap-2">
      <label className="text-[10px] text-ink-3">Stop Loss<input className={fieldClass} value={sl} type="number" step="any" onChange={(event) => setSl(event.target.value)} placeholder="Optional"/></label>
      <label className="text-[10px] text-ink-3">Take Profit<input className={fieldClass} value={tp} type="number" step="any" onChange={(event) => setTp(event.target.value)} placeholder="Optional"/></label>
    </div>
    <button type="button" onClick={() => onModify(sl.trim() ? Number(sl) : null, tp.trim() ? Number(tp) : null)} className="mt-2 min-h-9 rounded-lg border border-line/15 px-3 font-bold text-ink">Modify position</button>
  </div>;
}
