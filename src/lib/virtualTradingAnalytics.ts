import type { VirtualPosition } from './virtualTradingAccount';

export type PerformancePeriod = {
  key: string;
  trades: number;
  netProfit: number;
  wins: number;
  losses: number;
};

export type VirtualPerformanceReport = {
  closedTrades: VirtualPosition[];
  totalTrades: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number;
  netProfit: number;
  grossProfit: number;
  grossLoss: number;
  profitFactor: number | null;
  expectancy: number;
  averageWin: number;
  averageLoss: number;
  bestTrade: number | null;
  worstTrade: number | null;
  maxDrawdown: number;
  maxDrawdownPercent: number;
  longestWinStreak: number;
  longestLossStreak: number;
  returnPercent: number;
  recoveryFactor: number | null;
  totalCommission: number;
  totalSwap: number;
  averageHoldingMinutes: number;
  longTrades: number;
  longWinRate: number;
  shortTrades: number;
  shortWinRate: number;
  daily: PerformancePeriod[];
  monthly: PerformancePeriod[];
  equity: Array<{ epoch: number; balance: number }>;
};

function aggregatePeriod(trades: VirtualPosition[], format: (epoch: number) => string): PerformancePeriod[] {
  const buckets = new Map<string, PerformancePeriod>();
  for (const trade of trades) {
    if (trade.closedAt === null) continue;
    const key = format(trade.closedAt);
    const bucket = buckets.get(key) ?? { key, trades: 0, netProfit: 0, wins: 0, losses: 0 };
    bucket.trades += 1;
    bucket.netProfit += trade.netProfit;
    if (trade.netProfit > 0) bucket.wins += 1;
    if (trade.netProfit < 0) bucket.losses += 1;
    buckets.set(key, bucket);
  }
  return [...buckets.values()].sort((a, b) => a.key.localeCompare(b.key));
}

/** Calculate reports from realized virtual positions only; floating P/L is excluded. */
export function buildVirtualPerformanceReport(
  positions: VirtualPosition[],
  initialBalance: number,
): VirtualPerformanceReport {
  const closedTrades = positions
    .filter((trade) => trade.status !== 'OPEN' && trade.closedAt !== null)
    .slice()
    .sort((a, b) => (a.closedAt ?? 0) - (b.closedAt ?? 0));
  const values = closedTrades.map((trade) => trade.netProfit);
  const wins = values.filter((value) => value > 0);
  const losses = values.filter((value) => value < 0);
  const grossProfit = wins.reduce((sum, value) => sum + value, 0);
  const grossLoss = Math.abs(losses.reduce((sum, value) => sum + value, 0));
  const netProfit = values.reduce((sum, value) => sum + value, 0);

  let balance = initialBalance;
  let peak = initialBalance;
  let maxDrawdown = 0;
  let maxDrawdownPercent = 0;
  let currentWinStreak = 0;
  let currentLossStreak = 0;
  let longestWinStreak = 0;
  let longestLossStreak = 0;
  const equity: Array<{ epoch: number; balance: number }> = [
    { epoch: closedTrades[0]?.openedAt ?? 0, balance },
  ];

  for (const trade of closedTrades) {
    balance += trade.netProfit;
    peak = Math.max(peak, balance);
    const drawdown = peak - balance;
    maxDrawdown = Math.max(maxDrawdown, drawdown);
    if (peak > 0) maxDrawdownPercent = Math.max(maxDrawdownPercent, (drawdown / peak) * 100);

    if (trade.netProfit > 0) {
      currentWinStreak += 1;
      currentLossStreak = 0;
    } else if (trade.netProfit < 0) {
      currentLossStreak += 1;
      currentWinStreak = 0;
    } else {
      currentWinStreak = 0;
      currentLossStreak = 0;
    }
    longestWinStreak = Math.max(longestWinStreak, currentWinStreak);
    longestLossStreak = Math.max(longestLossStreak, currentLossStreak);
    equity.push({ epoch: trade.closedAt ?? trade.openedAt, balance });
  }

  return {
    closedTrades,
    totalTrades: closedTrades.length,
    wins: wins.length,
    losses: losses.length,
    breakeven: values.length - wins.length - losses.length,
    winRate: values.length ? (wins.length / values.length) * 100 : 0,
    netProfit,
    grossProfit,
    grossLoss,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? null : 0,
    expectancy: values.length ? netProfit / values.length : 0,
    averageWin: wins.length ? grossProfit / wins.length : 0,
    averageLoss: losses.length ? -grossLoss / losses.length : 0,
    bestTrade: values.length ? values.reduce((best, value) => Math.max(best, value), -Infinity) : null,
    worstTrade: values.length ? values.reduce((worst, value) => Math.min(worst, value), Infinity) : null,
    maxDrawdown,
    maxDrawdownPercent,
    longestWinStreak,
    longestLossStreak,
    returnPercent: initialBalance > 0 ? (netProfit / initialBalance) * 100 : 0,
    recoveryFactor: maxDrawdown > 0 ? netProfit / maxDrawdown : null,
    totalCommission: closedTrades.reduce((sum, trade) => sum + trade.commission, 0),
    totalSwap: closedTrades.reduce((sum, trade) => sum + trade.swap, 0),
    averageHoldingMinutes: closedTrades.length
      ? closedTrades.reduce((sum, trade) => sum + Math.max(0, ((trade.closedAt ?? trade.openedAt) - trade.openedAt) / 60), 0) / closedTrades.length
      : 0,
    longTrades: closedTrades.filter((trade) => trade.side === 'BUY').length,
    longWinRate: closedTrades.some((trade) => trade.side === 'BUY')
      ? (closedTrades.filter((trade) => trade.side === 'BUY' && trade.netProfit > 0).length / closedTrades.filter((trade) => trade.side === 'BUY').length) * 100
      : 0,
    shortTrades: closedTrades.filter((trade) => trade.side === 'SELL').length,
    shortWinRate: closedTrades.some((trade) => trade.side === 'SELL')
      ? (closedTrades.filter((trade) => trade.side === 'SELL' && trade.netProfit > 0).length / closedTrades.filter((trade) => trade.side === 'SELL').length) * 100
      : 0,
    daily: aggregatePeriod(closedTrades, (epoch) => new Date(epoch * 1000).toISOString().slice(0, 10)),
    monthly: aggregatePeriod(closedTrades, (epoch) => new Date(epoch * 1000).toISOString().slice(0, 7)),
    equity,
  };
}
