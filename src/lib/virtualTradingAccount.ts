/**
 * Deterministic, broker-spec-driven virtual trading account for historical replay.
 *
 * Prices are executable quotes: BUY opens at ask/closes at bid; SELL opens at
 * bid/closes at ask. Contract and margin values must come from verified symbol
 * specifications; this module intentionally refuses to guess them.
 */
export type TradeSide = 'BUY' | 'SELL';
export type PositionStatus = 'OPEN' | 'CLOSED' | 'STOPPED' | 'TAKE_PROFIT';
export type AccountCurrency = string;

export interface SymbolSpecification {
  symbol: string;
  baseCurrency: string;
  quoteCurrency: string;
  /** Units of underlying represented by one lot. */
  contractSize: number;
  /** Minimum price increment. */
  tickSize: number;
  /** Monetary value of one tick for one lot, in accountCurrency. */
  tickValue: number;
  /** Required margin fraction; e.g. 0.02 for 2%. */
  marginRate: number;
  /** Commission charged per lot per side, in account currency. */
  commissionPerLotPerSide: number;
  /** Swap charged per lot per rollover day; positive values are credits. */
  swapLongPerLotPerDay: number;
  swapShortPerLotPerDay: number;
  /** Number of price decimals used for display and validation. */
  digits: number;
  accountCurrency: AccountCurrency;
}

export interface ExecutableQuote {
  symbol: string;
  epoch: number;
  bid: number;
  ask: number;
}

export interface VirtualAccountSettings {
  initialBalance: number;
  currency: AccountCurrency;
  leverage: number;
  marginCallLevelPercent: number;
  stopOutLevelPercent: number;
  /** Optional maximum total open volume across all symbols. */
  maxLots?: number;
}

export interface VirtualPosition {
  id: string;
  symbol: string;
  side: TradeSide;
  lots: number;
  openedAt: number;
  entryPrice: number;
  stopLoss: number | null;
  takeProfit: number | null;
  status: PositionStatus;
  closedAt: number | null;
  closePrice: number | null;
  grossProfit: number;
  commission: number;
  swap: number;
  netProfit: number;
  closeReason: 'MANUAL' | 'STOP_LOSS' | 'TAKE_PROFIT' | 'STOP_OUT' | null;
}

export interface AccountSnapshot {
  epoch: number;
  balance: number;
  equity: number;
  usedMargin: number;
  freeMargin: number;
  marginLevelPercent: number | null;
  floatingProfit: number;
  openPositions: number;
  openLots: number;
  marginCall: boolean;
  stopOut: boolean;
}

export interface VirtualAccountState {
  settings: VirtualAccountSettings;
  balance: number;
  positions: VirtualPosition[];
  lastQuotes: Record<string, ExecutableQuote>;
  lastEpoch: number;
  nextPositionNumber: number;
  transactions: Array<{
    id: string;
    epoch: number;
    type: 'DEPOSIT' | 'WITHDRAWAL' | 'BALANCE_ADJUSTMENT' | 'COMMISSION' | 'SWAP' | 'REALIZED_PNL';
    amount: number;
    reference?: string;
  }>;
}

export type AccountErrorCode =
  | 'INVALID_SPEC'
  | 'INVALID_QUOTE'
  | 'INVALID_VOLUME'
  | 'INVALID_STOPS'
  | 'NO_QUOTE'
  | 'INSUFFICIENT_MARGIN'
  | 'MAX_LOTS_EXCEEDED'
  | 'POSITION_NOT_OPEN'
  | 'CURRENCY_MISMATCH'
  | 'INVALID_AMOUNT';

export class AccountTradingError extends Error {
  constructor(public readonly code: AccountErrorCode, message: string) {
    super(message);
    this.name = 'AccountTradingError';
  }
}

const finitePositive = (value: number) => Number.isFinite(value) && value > 0;
const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function createVirtualAccount(settings: VirtualAccountSettings): VirtualAccountState {
  if (!finitePositive(settings.initialBalance) || !finitePositive(settings.leverage) ||
      !finitePositive(settings.marginCallLevelPercent) ||
      !finitePositive(settings.stopOutLevelPercent) ||
      settings.stopOutLevelPercent >= settings.marginCallLevelPercent ||
      (settings.maxLots !== undefined && !finitePositive(settings.maxLots)) ||
      !settings.currency.trim()) {
    throw new AccountTradingError('INVALID_SPEC', 'Account settings are invalid.');
  }
  return {
    settings: { ...settings },
    balance: roundMoney(settings.initialBalance),
    positions: [],
    lastQuotes: {},
    lastEpoch: 0,
    nextPositionNumber: 1,
    transactions: [],
  };
}

function validateSpec(spec: SymbolSpecification, account: VirtualAccountState) {
  if (!spec.symbol || !finitePositive(spec.contractSize) || !finitePositive(spec.tickSize) ||
      !finitePositive(spec.tickValue) || !finitePositive(spec.marginRate) ||
      !Number.isFinite(spec.commissionPerLotPerSide) || spec.commissionPerLotPerSide < 0 ||
      !Number.isFinite(spec.swapLongPerLotPerDay) || !Number.isFinite(spec.swapShortPerLotPerDay) ||
      !Number.isInteger(spec.digits) || spec.digits < 0 || spec.digits > 12 ||
      spec.accountCurrency !== account.settings.currency) {
    throw new AccountTradingError(
      spec.accountCurrency !== account.settings.currency ? 'CURRENCY_MISMATCH' : 'INVALID_SPEC',
      'A complete, verified symbol specification in the account currency is required.',
    );
  }
}

function validateQuote(quote: ExecutableQuote, symbol: string) {
  if (quote.symbol !== symbol || !finitePositive(quote.bid) || !finitePositive(quote.ask) ||
      quote.ask < quote.bid || !Number.isFinite(quote.epoch)) {
    throw new AccountTradingError('INVALID_QUOTE', 'The executable bid/ask quote is invalid.');
  }
}

function openLots(account: VirtualAccountState) {
  return account.positions.filter((p) => p.status === 'OPEN').reduce((sum, p) => sum + p.lots, 0);
}

function floatingFor(position: VirtualPosition, quote: ExecutableQuote, spec: SymbolSpecification) {
  const exitPrice = position.side === 'BUY' ? quote.bid : quote.ask;
  const direction = position.side === 'BUY' ? 1 : -1;
  const ticks = ((exitPrice - position.entryPrice) * direction) / spec.tickSize;
  return roundMoney(ticks * spec.tickValue * position.lots);
}

function requiredMargin(position: Pick<VirtualPosition, 'lots' | 'entryPrice'>, spec: SymbolSpecification, leverage: number) {
  // Margin rate is an explicit instrument constraint; leverage is a second cap.
  const notional = position.lots * spec.contractSize * position.entryPrice;
  return roundMoney(notional * Math.max(spec.marginRate, 1 / leverage));
}

export function getAccountSnapshot(
  account: VirtualAccountState,
  specs: Record<string, SymbolSpecification>,
  epoch = account.lastEpoch,
): AccountSnapshot {
  let floatingProfit = 0;
  let usedMargin = 0;
  for (const position of account.positions) {
    if (position.status !== 'OPEN') continue;
    const spec = specs[position.symbol];
    const quote = account.lastQuotes[position.symbol];
    if (!spec || !quote) continue;
    validateSpec(spec, account);
    floatingProfit += floatingFor(position, quote, spec);
    usedMargin += requiredMargin(position, spec, account.settings.leverage);
  }
  floatingProfit = roundMoney(floatingProfit);
  usedMargin = roundMoney(usedMargin);
  const equity = roundMoney(account.balance + floatingProfit);
  const freeMargin = roundMoney(equity - usedMargin);
  return {
    epoch,
    balance: roundMoney(account.balance),
    equity,
    usedMargin,
    freeMargin,
    marginLevelPercent: usedMargin > 0 ? roundMoney((equity / usedMargin) * 100) : null,
    floatingProfit,
    openPositions: account.positions.filter((p) => p.status === 'OPEN').length,
    openLots: roundMoney(openLots(account)),
    marginCall: usedMargin > 0 && (equity / usedMargin) * 100 <= account.settings.marginCallLevelPercent,
    stopOut: usedMargin > 0 && (equity / usedMargin) * 100 <= account.settings.stopOutLevelPercent,
  };
}

export function openMarketPosition(args: {
  account: VirtualAccountState;
  spec: SymbolSpecification;
  quote: ExecutableQuote;
  side: TradeSide;
  lots: number;
  stopLoss?: number | null;
  takeProfit?: number | null;
}): { account: VirtualAccountState; position: VirtualPosition } {
  const { account, spec, quote, side, lots } = args;
  validateSpec(spec, account);
  validateQuote(quote, spec.symbol);
  if (quote.epoch < account.lastEpoch) {
    throw new AccountTradingError('INVALID_QUOTE', 'A position cannot be opened using a quote older than the account replay time.');
  }
  if (!finitePositive(lots)) throw new AccountTradingError('INVALID_VOLUME', 'Lot size must be greater than zero.');
  const entryPrice = side === 'BUY' ? quote.ask : quote.bid;
  const stopLoss = args.stopLoss ?? null;
  const takeProfit = args.takeProfit ?? null;
  if ((stopLoss !== null && !finitePositive(stopLoss)) || (takeProfit !== null && !finitePositive(takeProfit)) ||
      (side === 'BUY' && ((stopLoss !== null && stopLoss >= entryPrice) || (takeProfit !== null && takeProfit <= entryPrice))) ||
      (side === 'SELL' && ((stopLoss !== null && stopLoss <= entryPrice) || (takeProfit !== null && takeProfit >= entryPrice)))) {
    throw new AccountTradingError('INVALID_STOPS', 'Stop Loss and Take Profit must be on the correct side of the entry price.');
  }
  if (account.settings.maxLots !== undefined && openLots(account) + lots > account.settings.maxLots) {
    throw new AccountTradingError('MAX_LOTS_EXCEEDED', 'The account maximum open volume would be exceeded.');
  }

  const commission = roundMoney(spec.commissionPerLotPerSide * lots);
  const candidate: VirtualPosition = {
    id: `BT-${account.nextPositionNumber}`, symbol: spec.symbol, side, lots,
    openedAt: quote.epoch, entryPrice, stopLoss, takeProfit, status: 'OPEN',
    closedAt: null, closePrice: null, grossProfit: 0, commission, swap: 0,
    netProfit: 0, closeReason: null,
  };
  const next: VirtualAccountState = {
    ...account,
    balance: roundMoney(account.balance - commission),
    positions: [...account.positions, candidate],
    lastQuotes: { ...account.lastQuotes, [quote.symbol]: quote },
    lastEpoch: quote.epoch,
    nextPositionNumber: account.nextPositionNumber + 1,
    transactions: [...account.transactions, {
      id: `TX-${account.transactions.length + 1}`, epoch: quote.epoch,
      type: 'COMMISSION', amount: -commission, reference: candidate.id,
    }],
  };
  const snapshot = getAccountSnapshot(next, { [spec.symbol]: spec });
  if (snapshot.freeMargin < 0) {
    throw new AccountTradingError('INSUFFICIENT_MARGIN', 'Insufficient free margin to open this position.');
  }
  return { account: next, position: candidate };
}

export function closeMarketPosition(args: {
  account: VirtualAccountState;
  positionId: string;
  quote: ExecutableQuote;
  spec: SymbolSpecification;
  reason?: VirtualPosition['closeReason'];
}): VirtualAccountState {
  const { account, positionId, quote, spec } = args;
  validateSpec(spec, account);
  validateQuote(quote, spec.symbol);
  if (quote.epoch < account.lastEpoch) {
    throw new AccountTradingError('INVALID_QUOTE', 'A position cannot be closed using a quote older than the account replay time.');
  }
  const position = account.positions.find((item) => item.id === positionId && item.status === 'OPEN');
  if (!position) throw new AccountTradingError('POSITION_NOT_OPEN', 'The selected position is not open.');
  const exitPrice = position.side === 'BUY' ? quote.bid : quote.ask;
  const grossProfit = floatingFor(position, quote, spec);
  const exitCommission = roundMoney(spec.commissionPerLotPerSide * position.lots);
  const netProfit = roundMoney(grossProfit - position.commission - exitCommission + position.swap);
  const closed: VirtualPosition = {
    ...position, status: args.reason === 'STOP_LOSS' ? 'STOPPED' : args.reason === 'TAKE_PROFIT' ? 'TAKE_PROFIT' : 'CLOSED',
    closedAt: quote.epoch, closePrice: exitPrice, grossProfit,
    commission: roundMoney(position.commission + exitCommission), netProfit,
    closeReason: args.reason ?? 'MANUAL',
  };
  // Entry commission and accrued swap were already posted to balance when incurred.
  const balanceDelta = roundMoney(grossProfit - exitCommission);
  const next: VirtualAccountState = {
    ...account,
    balance: roundMoney(account.balance + balanceDelta),
    positions: account.positions.map((item) => item.id === positionId ? closed : item),
    lastQuotes: { ...account.lastQuotes, [quote.symbol]: quote },
    lastEpoch: quote.epoch,
    transactions: [
      ...account.transactions,
      { id: `TX-${account.transactions.length + 1}`, epoch: quote.epoch, type: 'COMMISSION', amount: -exitCommission, reference: positionId },
      { id: `TX-${account.transactions.length + 2}`, epoch: quote.epoch, type: 'REALIZED_PNL', amount: grossProfit, reference: positionId },
    ],
  };
  return next;
}

export function markAccountToMarket(
  account: VirtualAccountState,
  quote: ExecutableQuote,
): VirtualAccountState {
  validateQuote(quote, quote.symbol);
  if (quote.epoch < account.lastEpoch) {
    throw new AccountTradingError('INVALID_QUOTE', 'Historical quotes must be applied in chronological order.');
  }
  return {
    ...account,
    lastQuotes: { ...account.lastQuotes, [quote.symbol]: quote },
    lastEpoch: quote.epoch,
  };
}

/** Apply candle-based SL/TP checks. If both are touched in one OHLC candle,
 * stop-loss wins by default to avoid optimistic look-ahead assumptions. */
export function evaluateCandleStops(args: {
  account: VirtualAccountState;
  symbol: string;
  epoch: number;
  open: number;
  high: number;
  low: number;
  close: number;
  spread: number;
  spec: SymbolSpecification;
  bothTouchedPolicy?: 'STOP_FIRST' | 'TARGET_FIRST';
}): VirtualAccountState {
  const { account, symbol, epoch, spec } = args;
  validateSpec(spec, account);
  if (![args.open, args.high, args.low, args.close, args.spread].every(Number.isFinite) ||
      args.low > args.high || args.spread < 0) {
    throw new AccountTradingError('INVALID_QUOTE', 'Historical OHLC candle or spread is invalid.');
  }
  let next = account;
  const bidQuote: ExecutableQuote = {
    symbol, epoch, bid: args.close, ask: args.close + args.spread,
  };
  next = markAccountToMarket(next, bidQuote);
  for (const position of [...next.positions]) {
    // OHLC data describes the entire candle. A position opened at this candle's
    // timestamp did not exist for the earlier high/low, so never test it against
    // that candle's range.
    if (position.symbol !== symbol || position.status !== 'OPEN' || position.openedAt >= epoch) continue;
    const stopHit = position.stopLoss !== null && (position.side === 'BUY'
      ? args.low <= position.stopLoss
      : args.high + args.spread >= position.stopLoss);
    const targetHit = position.takeProfit !== null && (position.side === 'BUY'
      ? args.high >= position.takeProfit
      : args.low + args.spread <= position.takeProfit);
    if (!stopHit && !targetHit) continue;
    const reason = stopHit && targetHit
      ? (args.bothTouchedPolicy ?? 'STOP_FIRST') === 'STOP_FIRST' ? 'STOP_LOSS' : 'TAKE_PROFIT'
      : stopHit ? 'STOP_LOSS' : 'TAKE_PROFIT';
    const trigger = reason === 'STOP_LOSS' ? position.stopLoss! : position.takeProfit!;
    const bidOpen = args.open;
    const askOpen = args.open + args.spread;
    const execution = position.side === 'BUY'
      ? (reason === 'STOP_LOSS' ? (bidOpen <= trigger ? bidOpen : trigger) : (bidOpen >= trigger ? bidOpen : trigger))
      : (reason === 'STOP_LOSS' ? (askOpen >= trigger ? askOpen : trigger) : (askOpen <= trigger ? askOpen : trigger));
    const quote: ExecutableQuote = position.side === 'BUY'
      ? { symbol, epoch, bid: execution, ask: execution + args.spread }
      : { symbol, epoch, bid: execution - args.spread, ask: execution };
    next = closeMarketPosition({ account: next, positionId: position.id, quote, spec, reason });
  }
  // Closing a triggered position writes its execution quote into lastQuotes.
  // Restore the candle-close mark before computing floating P/L and stop-out,
  // otherwise remaining positions would be valued at another trade's SL/TP.
  next = markAccountToMarket(next, bidQuote);
  return enforceStopOut({ account: next, specs: { [symbol]: spec } });
}

export function applyRolloverSwap(args: {
  account: VirtualAccountState;
  symbol: string;
  epoch: number;
  spec: SymbolSpecification;
  multiplier?: number;
}): VirtualAccountState {
  const { account, symbol, epoch, spec } = args;
  validateSpec(spec, account);
  const multiplier = args.multiplier ?? 1;
  if (!finitePositive(multiplier)) throw new AccountTradingError('INVALID_SPEC', 'Swap multiplier must be positive.');
  if (!Number.isFinite(epoch) || epoch < account.lastEpoch) {
    throw new AccountTradingError('INVALID_QUOTE', 'Rollover cannot be applied before the current account replay time.');
  }
  let total = 0;
  const positions = account.positions.map((position) => {
    if (position.status !== 'OPEN' || position.symbol !== symbol) return position;
    const rate = position.side === 'BUY' ? spec.swapLongPerLotPerDay : spec.swapShortPerLotPerDay;
    const charge = roundMoney(rate * position.lots * multiplier);
    total += charge;
    return { ...position, swap: roundMoney(position.swap + charge) };
  });
  total = roundMoney(total);
  return {
    ...account,
    positions,
    balance: roundMoney(account.balance + total),
    lastEpoch: Math.max(account.lastEpoch, epoch),
    transactions: total === 0 ? account.transactions : [
      ...account.transactions,
      { id: `TX-${account.transactions.length + 1}`, epoch, type: 'SWAP', amount: total, reference: symbol },
    ],
  };
}


/** Modify protection levels on an existing position without changing its entry. */
export function modifyPositionStops(args: {
  account: VirtualAccountState;
  positionId: string;
  stopLoss?: number | null;
  takeProfit?: number | null;
}): VirtualAccountState {
  const position = args.account.positions.find((item) => item.id === args.positionId && item.status === 'OPEN');
  if (!position) throw new AccountTradingError('POSITION_NOT_OPEN', 'The selected position is not open.');
  const stopLoss = args.stopLoss === undefined ? position.stopLoss : args.stopLoss;
  const takeProfit = args.takeProfit === undefined ? position.takeProfit : args.takeProfit;
  if ((stopLoss !== null && !finitePositive(stopLoss)) || (takeProfit !== null && !finitePositive(takeProfit)) ||
      (position.side === 'BUY' && ((stopLoss !== null && stopLoss >= position.entryPrice) || (takeProfit !== null && takeProfit <= position.entryPrice))) ||
      (position.side === 'SELL' && ((stopLoss !== null && stopLoss <= position.entryPrice) || (takeProfit !== null && takeProfit >= position.entryPrice)))) {
    throw new AccountTradingError('INVALID_STOPS', 'Stop Loss and Take Profit must remain on the correct side of the entry price.');
  }
  return {
    ...args.account,
    positions: args.account.positions.map((item) => item.id === args.positionId ? { ...item, stopLoss, takeProfit } : item),
  };
}

/** Enforce stop-out by liquidating the most loss-making open position first. */
export function enforceStopOut(args: {
  account: VirtualAccountState;
  specs: Record<string, SymbolSpecification>;
}): VirtualAccountState {
  let next = args.account;
  let snapshot = getAccountSnapshot(next, args.specs);
  let guard = next.positions.length + 1;
  while (snapshot.stopOut && guard-- > 0) {
    const candidates = next.positions
      .filter((position) => position.status === 'OPEN')
      .map((position) => {
        const spec = args.specs[position.symbol];
        const quote = next.lastQuotes[position.symbol];
        if (!spec || !quote) return null;
        return { position, loss: floatingFor(position, quote, spec) };
      })
      .filter((item): item is { position: VirtualPosition; loss: number } => item !== null)
      .sort((a, b) => a.loss - b.loss);
    const worst = candidates[0];
    if (!worst) break;
    const spec = args.specs[worst.position.symbol];
    const quote = next.lastQuotes[worst.position.symbol];
    next = closeMarketPosition({ account: next, positionId: worst.position.id, quote, spec, reason: 'STOP_OUT' });
    snapshot = getAccountSnapshot(next, args.specs);
  }
  return next;
}
