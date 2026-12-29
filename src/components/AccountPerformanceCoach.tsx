import { useMemo, useState } from 'react';
import { Activity, FileUp, Lightbulb, ShieldCheck, TrendingDown, TrendingUp } from 'lucide-react';

type Trade = { symbol: string; direction: 'BUY' | 'SELL'; opened: Date; closed: Date; profit: number };
const normalize = (value: string) => value.trim().toLowerCase().replace(/[ _-]+/g, '');
function parseDate(value: string): Date | null {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
function parseCsv(text: string): Trade[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) throw new Error('The file must contain a header row and at least one trade.');
  const delimiter = (lines[0].match(/;/g) ?? []).length > (lines[0].match(/,/g) ?? []).length ? ';' : ',';
  const split = (line: string) => {
    const cells: string[] = []; let cell = ''; let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"' && line[i + 1] === '"' && quoted) { cell += '"'; i++; }
      else if (char === '"') quoted = !quoted;
      else if (char === delimiter && !quoted) { cells.push(cell.trim()); cell = ''; }
      else cell += char;
    }
    cells.push(cell.trim()); return cells;
  };
  const headers = split(lines[0]).map(normalize);
  const find = (...names: string[]) => headers.findIndex((header) => names.includes(header));
  const symbolAt = find('symbol', 'instrument', 'asset', 'market');
  const sideAt = find('type', 'side', 'direction', 'trade');
  const openAt = find('opentime', 'opendate', 'entrytime', 'time');
  const closeAt = find('closetime', 'closedate', 'exittime');
  const profitAt = find('profit', 'netprofit', 'pnl', 'result');
  if ([symbolAt, sideAt, openAt, closeAt, profitAt].some((index) => index < 0)) {
    throw new Error('Required columns not found. Include Symbol, Type/Side, Open Time, Close Time and Profit (or P/L).');
  }
  const trades = lines.slice(1).map((line) => {
    const cells = split(line); const rawSide = (cells[sideAt] ?? '').toLowerCase();
    const opened = parseDate(cells[openAt] ?? ''); const closed = parseDate(cells[closeAt] ?? '');
    const profit = Number((cells[profitAt] ?? '').replace(/[,$£€\s]/g, '').replace(/\((.*)\)/, '-$1'));
    if (!opened || !closed || closed < opened || !Number.isFinite(profit) || !cells[symbolAt]) return null;
    if (!/buy|sell|long|short/.test(rawSide)) return null;
    return { symbol: cells[symbolAt], direction: /buy|long/.test(rawSide) ? 'BUY' as const : 'SELL' as const, opened, closed, profit };
  }).filter((trade): trade is Trade => trade !== null);
  if (!trades.length) throw new Error('No valid closed trades were found. Check the date, direction and profit columns.');
  return trades;
}
const money = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 2, minimumFractionDigits: 2 });
export function AccountPerformanceCoach() {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [source, setSource] = useState('');
  const [error, setError] = useState('');
  const stats = useMemo(() => {
    const wins = trades.filter((trade) => trade.profit > 0); const losses = trades.filter((trade) => trade.profit < 0);
    const grossWin = wins.reduce((sum, trade) => sum + trade.profit, 0);
    const grossLoss = Math.abs(losses.reduce((sum, trade) => sum + trade.profit, 0));
    const net = trades.reduce((sum, trade) => sum + trade.profit, 0);
    const average = (items: Trade[]) => items.length ? items.reduce((sum, trade) => sum + trade.profit, 0) / items.length : 0;
    const bySymbol = [...new Set(trades.map((trade) => trade.symbol))].map((symbol) => ({ symbol, rows: trades.filter((trade) => trade.symbol === symbol) })).map(({ symbol, rows }) => ({ symbol, net: rows.reduce((sum, trade) => sum + trade.profit, 0), count: rows.length, winRate: rows.filter((trade) => trade.profit > 0).length / rows.length * 100 })).sort((a, b) => a.net - b.net);
    const byDirection = (['BUY', 'SELL'] as const).map((direction) => { const rows = trades.filter((trade) => trade.direction === direction); return { direction, count: rows.length, net: rows.reduce((sum, trade) => sum + trade.profit, 0), winRate: rows.length ? rows.filter((trade) => trade.profit > 0).length / rows.length * 100 : 0 }; });
    const sessions = [{ name: 'Asia', start: 0, end: 8 }, { name: 'London', start: 8, end: 13 }, { name: 'New York', start: 13, end: 21 }, { name: 'Late', start: 21, end: 24 }].map((session) => { const rows = trades.filter((trade) => { const hour = trade.opened.getUTCHours(); return hour >= session.start && hour < session.end; }); return { name: session.name, count: rows.length, net: rows.reduce((sum, trade) => sum + trade.profit, 0), winRate: rows.length ? rows.filter((trade) => trade.profit > 0).length / rows.length * 100 : 0 }; });
    return { count: trades.length, net, winRate: trades.length ? wins.length / trades.length * 100 : 0, averageWin: average(wins), averageLoss: average(losses), profitFactor: grossLoss ? grossWin / grossLoss : grossWin ? Infinity : 0, expectancy: trades.length ? net / trades.length : 0, bySymbol, byDirection, sessions };
  }, [trades]);
  const dailyResults = useMemo(() => {
    const totals = new Map<string, { net: number; count: number }>();
    for (const trade of trades) {
      const day = trade.closed.toISOString().slice(0, 10);
      const current = totals.get(day) ?? { net: 0, count: 0 };
      current.net += trade.profit;
      current.count += 1;
      totals.set(day, current);
    }
    const sortedDays = [...totals.keys()].sort();
    if (!sortedDays.length) return { days: [], monthLabel: '' };
    const latest = new Date(sortedDays[sortedDays.length - 1] + 'T00:00:00Z');
    const first = new Date(Date.UTC(latest.getUTCFullYear(), latest.getUTCMonth(), 1));
    const start = new Date(first);
    start.setUTCDate(1 - first.getUTCDay());
    const days = Array.from({ length: 42 }, (_, index) => {
      const date = new Date(start);
      date.setUTCDate(start.getUTCDate() + index);
      const key = date.toISOString().slice(0, 10);
      return { key, day: date.getUTCDate(), inMonth: date.getUTCMonth() === latest.getUTCMonth(), ...(totals.get(key) ?? { net: 0, count: 0 }) };
    });
    return { days, monthLabel: latest.toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' }) };
  }, [trades]);
  const coaching = useMemo(() => {
    if (!trades.length) return [];
    const advice: string[] = [];
    if (stats.winRate < 45) advice.push('Your win rate is below 45%. Review entry confirmation and avoid taking setups that do not meet your written rules.');
    if (stats.averageLoss < 0 && Math.abs(stats.averageLoss) > stats.averageWin) advice.push('Your average losing trade is larger than your average winner. Review stop placement and whether winners are being cut short.');
    if (stats.profitFactor < 1) advice.push('Gross losses exceed gross profits in this sample. Reduce risk while reviewing the conditions behind losing trades.');
    const weakest = stats.bySymbol[0];
    if (weakest && weakest.net < 0) advice.push(`${weakest.symbol} is the weakest instrument in this file (${money(weakest.net)} net). Consider reviewing or temporarily excluding it until the setup is clearer.`);
    const weakestSide = [...stats.byDirection].filter((row) => row.count >= 3).sort((a, b) => a.net - b.net)[0];
    if (weakestSide && weakestSide.net < 0) advice.push(`${weakestSide.direction} trades are the weaker direction in this sample. Compare their entry quality and market context before changing your bias.`);
    const worstSession = [...stats.sessions].filter((row) => row.count >= 3).sort((a, b) => a.net - b.net)[0];
    if (worstSession && worstSession.net < 0) advice.push(`${worstSession.name} session has the weakest net result. Check whether volatility, spreads or rushed execution are affecting those trades.`);
    if (!advice.length) advice.push('No major warning is evident in these summary metrics. Keep the same risk rules and collect more trades before drawing strong conclusions.');
    return advice;
  }, [trades.length, stats]);
  const upload = async (file?: File) => {
    if (!file) return; setError('');
    try { const parsed = parseCsv(await file.text()); setTrades(parsed); setSource(file.name); }
    catch (cause) { setTrades([]); setSource(''); setError(cause instanceof Error ? cause.message : 'Could not read this file.'); }
  };
  return <main className="mt-8 space-y-5">
    <header className="rounded-3xl border border-accent/25 bg-gradient-to-br from-[#10243b] via-[#0a1424] to-[#080e19] p-5 sm:p-7">
      <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.22em] text-accent"><Activity className="h-4 w-4"/> Trader performance intelligence</p>
      <h1 className="mt-2 text-3xl font-black text-white">Account Analysis</h1>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">A practical trading coach built from your closed-trade history. Find which instruments, directions and trading sessions are helping or hurting your results, then turn those patterns into specific habits to review.</p>
    </header>
    <section className="rounded-2xl border border-line/15 bg-surface/[.035] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold text-ink">Import account history</h2><p className="mt-1 text-xs text-ink-3">Upload a broker-exported CSV containing closed trades. Your file is analysed in this browser; it is not uploaded to SuperTech AI.</p></div><label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-accent px-4 text-xs font-black text-slate-950"><FileUp className="h-4 w-4"/> Choose CSV<input type="file" accept=".csv,text/csv" className="sr-only" onChange={(event) => void upload(event.target.files?.[0])}/></label></div>
      {source && <p className="mt-3 text-xs text-ink-2">Loaded {source} · {stats.count} valid closed trades</p>}
      {error && <p role="alert" className="mt-3 rounded-xl border border-down/30 bg-down/5 p-3 text-xs text-down">{error}</p>}
      <p className="mt-3 text-[11px] leading-5 text-ink-3">Required columns: Symbol, Type/Side, Open Time, Close Time and Profit/P&amp;L. Currency is taken as exported; no conversion is applied. Session grouping uses UTC. This analysis does not yet connect directly to broker accounts or include open positions, balance/equity curves or drawdown.</p>
    </section>
    {trades.length > 0 && <>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric label="Net P/L" value={money(stats.net)} tone={stats.net >= 0 ? 'up' : 'down'}/>
        <Metric label="Win rate" value={`${stats.winRate.toFixed(1)}%`}/>
        <Metric label="Profit factor" value={Number.isFinite(stats.profitFactor) ? stats.profitFactor.toFixed(2) : '∞'}/>
        <Metric label="Expectancy / trade" value={money(stats.expectancy)}/>
      </section>
      <section className="rounded-2xl border border-line/15 bg-surface/[.035] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-bold text-ink">Daily profit &amp; loss calendar</h2><p className="mt-1 text-xs text-ink-3">Closed-trade results grouped by closing date · ${dailyResults.monthLabel}</p></div><p className="text-[10px] text-ink-3">Blank days had no imported closed trades</p></div>
        <div className="mt-4 grid grid-cols-7 gap-1.5 text-center">
          {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((day) => <span key={day} className="py-1 text-[10px] font-semibold text-ink-3">{day}</span>)}
          {dailyResults.days.map((day) => <div key={day.key} title={day.count ? day.key + ' · ' + day.count + ' trades · ' + money(day.net) : day.key + ' · no imported trades'} className={`min-h-[58px] rounded-lg border p-1 text-left ${day.inMonth ? 'border-line/10 bg-canvas/30' : 'border-transparent opacity-35'} ${day.count ? day.net > 0 ? 'bg-up/10' : day.net < 0 ? 'bg-down/10' : '' : ''}`}>
            <span className="text-[10px] text-ink-3">{day.day}</span>
            {day.count > 0 && <><p className={`mt-1 truncate text-[10px] font-bold tabular-nums ${day.net >= 0 ? 'text-up' : 'text-down'}`}>{money(day.net)}</p><p className="text-[9px] text-ink-3">{day.count} trade{day.count === 1 ? '' : 's'}</p></>}
          </div>)}
        </div>
      </section>
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-line/15 bg-surface/[.035] p-4"><h2 className="font-bold text-ink">Where results come from</h2><div className="mt-3 space-y-3">{stats.bySymbol.map((row) => <div key={row.symbol} className="flex items-center justify-between gap-3 text-xs"><div><p className="font-semibold text-ink">{row.symbol}</p><p className="text-ink-3">{row.count} trades · {row.winRate.toFixed(0)}% wins</p></div><strong className={row.net >= 0 ? 'text-up' : 'text-down'}>{money(row.net)}</strong></div>)}</div></div>
        <div className="rounded-2xl border border-line/15 bg-surface/[.035] p-4"><h2 className="font-bold text-ink">BUY vs SELL</h2><div className="mt-3 space-y-3">{stats.byDirection.map((row) => <div key={row.direction} className="flex items-center justify-between gap-3 text-xs"><div><p className="font-semibold text-ink">{row.direction}</p><p className="text-ink-3">{row.count} trades · {row.winRate.toFixed(0)}% wins</p></div><strong className={row.net >= 0 ? 'text-up' : 'text-down'}>{money(row.net)}</strong></div>)}</div></div>
      </section>
      <section className="rounded-2xl border border-line/15 bg-surface/[.035] p-4"><h2 className="font-bold text-ink">Session review · UTC</h2><div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">{stats.sessions.map((row) => <div key={row.name} className="rounded-xl border border-line/10 bg-canvas/30 p-3"><p className="text-xs font-semibold text-ink">{row.name}</p><p className={`mt-1 text-sm font-bold ${row.net >= 0 ? 'text-up' : 'text-down'}`}>{money(row.net)}</p><p className="mt-1 text-[10px] text-ink-3">{row.count} trades · {row.winRate.toFixed(0)}% wins</p></div>)}</div></section>
      <section className="rounded-2xl border border-accent/20 bg-accent/[.04] p-4"><h2 className="flex items-center gap-2 font-bold text-ink"><Lightbulb className="h-4 w-4 text-accent"/> Your improvement plan</h2><ul className="mt-3 space-y-3">{coaching.map((item, index) => <li key={index} className="flex gap-2 text-sm leading-6 text-ink-2"><ShieldCheck className="mt-1 h-4 w-4 shrink-0 text-accent"/>{item}</li>)}</ul></section>
      <section className="rounded-2xl border border-line/10 bg-surface/[.025] p-4"><h2 className="font-bold text-ink">Risk review</h2><p className="mt-2 text-xs leading-5 text-ink-3">Average winning trade: {money(stats.averageWin)} · Average losing trade: {money(stats.averageLoss)}. These are descriptive statistics from the imported sample, not a recommendation to increase leverage or risk. Validate patterns across a larger sample before changing a strategy.</p><button type="button" onClick={() => { setTrades([]); setSource(''); setError(''); }} className="mt-3 rounded-lg border border-line/15 px-3 py-2 text-xs text-ink-2">Clear imported data</button></section>
    </>}
  </main>;
}
function Metric({ label, value, tone }: { label: string; value: string; tone?: 'up' | 'down' }) {
  const Icon = tone === 'up' ? TrendingUp : tone === 'down' ? TrendingDown : Activity;
  return <div className="rounded-xl border border-line/10 bg-surface/[.035] p-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">{label}</p><div className="mt-1 flex items-center gap-2"><Icon className="h-4 w-4 text-accent"/><p className="break-words text-lg font-bold tabular-nums text-ink">{value}</p></div></div>;
}
