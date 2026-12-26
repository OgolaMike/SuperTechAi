import type { Candle } from './deriv';
import type { Timeframe } from './sma';

const STREAM_BASE = 'wss://data-stream.binance.vision:443/stream?streams=';
const REST_HOSTS = ['https://data-api.binance.vision', 'https://api-gcp.binance.com', 'https://api.binance.com', 'https://api1.binance.com', 'https://api2.binance.com', 'https://api3.binance.com', 'https://api4.binance.com'];
const EXCLUDED_BASES = new Set(['USDC','USDT','BUSD','TUSD','FDUSD','DAI','USDP','EUR','GBP','AEUR','PAXG']);
const LEVERAGED_SUFFIX = /(UP|DOWN|BULL|BEAR)$/;
const INTERVALS: Record<number, string> = {
  60: '1m', 300: '5m', 900: '15m', 1800: '30m', 3600: '1h', 7200: '2h', 10800: '3h', 14400: '4h',
  21600: '6h', 28800: '8h', 43200: '12h', 86400: '1d', 604800: '1w',
};
type BinanceTicker = { symbol: string; quoteVolume: string; lastPrice: string };
type BinanceExchangeSymbol = {
  symbol: string; baseAsset: string; quoteAsset: string; status: string;
  isSpotTradingAllowed?: boolean; filters?: Array<{ filterType?: string; tickSize?: string }>;
};
export type BinanceAsset = {
  symbol: string; name: string; displayName: string; market: string; digits: number;
};

function digitsFromTickSize(value?: string): number {
  if (!value) return 8;
  const decimals = value.includes('.') ? value.split('.')[1].replace(/0+$/, '').length : 0;
  return Math.min(12, Math.max(0, decimals));
}

async function fetchMarketProxyJson<T>(url: string): Promise<T> {
  let directFailure = 'direct request failed';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7_000);
  try {
    // Public Binance market data is intentionally unauthenticated. Request it
    // from the member's browser first so a Cloudflare egress-region restriction
    // cannot take down an otherwise reachable local Binance connection.
    const direct = await fetch(url, {
      headers: { accept: 'application/json' },
      cache: 'no-store',
      mode: 'cors',
      signal: controller.signal,
    });
    if (!direct.ok) throw new Error(`HTTP ${direct.status}`);
    return await direct.json() as T;
  } catch (error) {
    directFailure = error instanceof Error ? error.message : 'direct request failed';
  } finally {
    clearTimeout(timeout);
  }

  const response = await fetch(`/api/market-proxy?url=${encodeURIComponent(url)}`, {
    headers: { accept: 'application/json' },
    cache: 'no-store',
  });
  if (!response.ok) {
    const diagnostic = await response.json().catch(() => null) as { error?: string; upstreamStatus?: number; upstreamHost?: string } | null;
    const proxyFailure = `proxy HTTP ${response.status}${diagnostic?.error ? ` (${diagnostic.error})` : ''}${diagnostic?.upstreamStatus ? ` · upstream ${diagnostic.upstreamStatus}` : ''}${diagnostic?.upstreamHost ? ` · ${diagnostic.upstreamHost}` : ''}`;
    throw new Error(`Binance direct request failed (${directFailure}); ${proxyFailure}`);
  }
  return await response.json() as T;
}

export async function loadBinanceAssets(): Promise<BinanceAsset[]> {
  const failures: string[] = [];
  for (const host of REST_HOSTS) {
    let tickers: BinanceTicker[];
    try {
      const tickerData = await fetchMarketProxyJson<BinanceTicker[]>(`${host}/api/v3/ticker/24hr`);
      if (!Array.isArray(tickerData) || tickerData.length === 0) {
        throw new Error('Binance returned an empty or invalid 24-hour ticker list');
      }
      tickers = tickerData;
    } catch (error) {
      failures.push(`${new URL(host).hostname} ticker: ${error instanceof Error ? error.message : 'request failed'}`);
      continue;
    }

    // exchangeInfo is a large catalogue and can fail independently of the
    // lightweight 24-hour ticker endpoint. Never discard usable live tickers
    // solely because this secondary metadata request is unavailable.
    let exchangeSymbols: BinanceExchangeSymbol[] | null = null;
    try {
      const exchangeInfo = await fetchMarketProxyJson<{ symbols: BinanceExchangeSymbol[] }>(`${host}/api/v3/exchangeInfo`);
      if (Array.isArray(exchangeInfo?.symbols) && exchangeInfo.symbols.length > 0) {
        exchangeSymbols = exchangeInfo.symbols;
      } else {
        failures.push(`${new URL(host).hostname} exchangeInfo: empty or invalid symbol catalogue`);
      }
    } catch (error) {
      failures.push(`${new URL(host).hostname} exchangeInfo: ${error instanceof Error ? error.message : 'request failed'}`);
    }

    const tradable = new Map<string, BinanceExchangeSymbol>();
    if (exchangeSymbols) {
      for (const item of exchangeSymbols) {
        if (item.status === 'TRADING' && item.quoteAsset === 'USDT' && item.isSpotTradingAllowed !== false &&
            item.baseAsset.length >= 2 && !EXCLUDED_BASES.has(item.baseAsset) && !LEVERAGED_SUFFIX.test(item.baseAsset)) {
          tradable.set(item.symbol, item);
        }
      }
    }

    const assets = tickers
      .filter((ticker) => {
        const item = tradable.get(ticker.symbol);
        const base = item?.baseAsset ?? (ticker.symbol.endsWith('USDT') ? ticker.symbol.slice(0, -4) : '');
        return (!exchangeSymbols || Boolean(item)) &&
          ticker.symbol.endsWith('USDT') &&
          base.length >= 2 &&
          !EXCLUDED_BASES.has(base) &&
          !LEVERAGED_SUFFIX.test(base) &&
          Number.isFinite(Number(ticker.lastPrice)) && Number(ticker.lastPrice) > 0 &&
          Number.isFinite(Number(ticker.quoteVolume)) && Number(ticker.quoteVolume) > 0;
      })
      .sort((a, b) => Number(b.quoteVolume) - Number(a.quoteVolume))
      .slice(0, 100)
      .map((ticker) => {
        const item = tradable.get(ticker.symbol);
        const base = item?.baseAsset ?? ticker.symbol.slice(0, -4);
        const priceFilter = item?.filters?.find((filter) => filter.filterType === 'PRICE_FILTER');
        return {
          symbol: ticker.symbol,
          name: base,
          displayName: `${base}/USDT`,
          market: 'Binance Spot',
          // Eight decimals is a safe display fallback when exchangeInfo is
          // unavailable; a later successful metadata refresh can refine it.
          digits: digitsFromTickSize(priceFilter?.tickSize),
        };
      });

    if (assets.length > 0) return assets;
    failures.push(`${new URL(host).hostname}: no valid active USDT spot tickers`);
  }

  throw new Error(`Binance market catalogue unavailable through the Cloudflare proxy. ${failures.join(' | ')}`);
}

export async function fetchBinanceCandles(symbol: string, timeframe: Timeframe, count: number): Promise<Candle[]> {
  const interval = INTERVALS[timeframe.granularity];
  if (!interval) throw new Error(`Unsupported Binance timeframe: ${timeframe.label}`);
  const targetCount = Math.min(12000, Math.max(2, Math.floor(count)));
  const failures: string[] = [];

  // Binance returns at most 1,000 klines per request. Page backwards so
  // SMA360 and synthetic higher timeframes have a real warm-up history.
  for (const host of REST_HOSTS) {
    const byEpoch = new Map<number, Candle>();
    let endTime = Date.now();
    let pages = 0;
    while (byEpoch.size < targetCount && pages < Math.ceil(targetCount / 1000) + 1) {
      const limit = Math.min(1000, targetCount - byEpoch.size);
      const upstreamUrl = `${host}/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=${limit}&endTime=${endTime}`;
      try {
        const rows: unknown = await fetchMarketProxyJson<unknown>(upstreamUrl);
        if (!Array.isArray(rows)) throw new Error('invalid candle response');
        const candles = rows.flatMap((row: unknown): Candle[] => {
          if (!Array.isArray(row) || row.length < 6) return [];
          const epoch = Math.floor(Number(row[0]) / 1000);
          const open = Number(row[1]), high = Number(row[2]), low = Number(row[3]), close = Number(row[4]);
          if (!Number.isFinite(epoch) || epoch <= 0 || ![open, high, low, close].every(Number.isFinite) ||
              open <= 0 || high <= 0 || low <= 0 || close <= 0 || high < low) return [];
          return [{ epoch, open, high, low, close, symbol }];
        }).sort((a, b) => a.epoch - b.epoch);
        if (candles.length === 0) break;
        for (const candle of candles) byEpoch.set(candle.epoch, candle);
        const oldestEpochMs = Number((rows[0] as unknown[])[0]);
        if (!Number.isFinite(oldestEpochMs) || oldestEpochMs <= 0 || candles.length < limit) break;
        const nextEndTime = oldestEpochMs - 1;
        if (nextEndTime >= endTime) break;
        endTime = nextEndTime;
        pages += 1;
      } catch (error) {
        failures.push(`${new URL(host).hostname}: ${error instanceof Error ? error.message : 'request failed'}`);
        break;
      }
    }
    const candles = [...byEpoch.values()].sort((a, b) => a.epoch - b.epoch);
    if (candles.length >= 2) return candles;
    failures.push(`${new URL(host).hostname}: fewer than two valid candles`);
  }

  // Binance REST can be unavailable from some regions or edge networks.
  // Fall back to OKX public spot candles for supported USDT intervals.
  const okxBars: Record<string, string> = {
    M30: '30m', H1: '1H', H2: '2H', H3: '3H', H4: '4H',
    H6: '6H', H8: '8H', H12: '12H', D1: '1Dutc', W1: '1W',
  };
  const okxBar = okxBars[timeframe.label];
  if (okxBar) {
    try {
      const instrument = symbol.endsWith('USDT') ? `${symbol.slice(0, -4)}-USDT` : '';
      if (instrument) {
        const target = new URL('https://www.okx.com/api/v5/market/candles');
        target.searchParams.set('instId', instrument);
        target.searchParams.set('bar', okxBar);
        target.searchParams.set('limit', String(Math.min(300, targetCount)));
        const response = await fetch(`/api/market-proxy?url=${encodeURIComponent(target.toString())}`, {
          headers: { accept: 'application/json' }, cache: 'no-store',
        });
        if (!response.ok) {
          const diagnostic = await response.json().catch(() => null) as { error?: string; code?: string; msg?: string } | null;
          failures.push(`OKX: HTTP ${response.status}${diagnostic?.error ? ` (${diagnostic.error})` : diagnostic?.msg ? ` (${diagnostic.code || 'error'}: ${diagnostic.msg})` : ''}`);
        } else {
          const payload = await response.json() as { code?: string; msg?: string; data?: unknown[] };
          if (payload.code === '0' && Array.isArray(payload.data)) {
            const candles = payload.data.flatMap((row): Candle[] => {
              if (!Array.isArray(row) || row.length < 5) return [];
              const epoch = Math.floor(Number(row[0]) / 1000);
              const open = Number(row[1]), high = Number(row[2]), low = Number(row[3]), close = Number(row[4]);
              if (!Number.isFinite(epoch) || epoch <= 0 || ![open, high, low, close].every(Number.isFinite) ||
                  open <= 0 || high <= 0 || low <= 0 || close <= 0 || high < low) return [];
              return [{ epoch, open, high, low, close, symbol }];
            });
            if (candles.length >= 2) return candles.sort((a, b) => a.epoch - b.epoch);
            failures.push('OKX: fewer than two valid candles');
          } else {
            failures.push(`OKX: ${payload.code || 'invalid response'} ${payload.msg || ''}`.trim());
          }
        }
      }
    } catch (error) {
      failures.push(`OKX: ${error instanceof Error ? error.message : 'request failed'}`);
    }
  } else {
    failures.push(`OKX: no supported bar mapping for ${timeframe.label}`);
  }

  throw new Error(`Unable to load ${symbol} ${timeframe.label} candle history. ${failures.join(' | ')}`);
}

export async function fetchBinanceRecentTrades(symbol: string, limit = 1000): Promise<Array<{ epoch: number; price: number }>> {
  const safeLimit = Math.min(1000, Math.max(100, Math.floor(limit)));
  const failures: string[] = [];
  for (const host of REST_HOSTS) {
    try {
      const upstreamUrl = `${host}/api/v3/aggTrades?symbol=${encodeURIComponent(symbol)}&limit=${safeLimit}`;
      const rows: unknown = await fetchMarketProxyJson<unknown>(upstreamUrl);
      if (!Array.isArray(rows)) throw new Error('invalid recent-trades response');
      const trades = rows.flatMap((row: unknown) => {
        if (typeof row !== 'object' || row === null) return [];
        const trade = row as Record<string, unknown>;
        const epoch = Math.floor(Number(trade.T) / 1000);
        const price = Number(trade.p);
        return Number.isFinite(epoch) && Number.isFinite(price) && price > 0 ? [{ epoch, price }] : [];
      }).sort((a, b) => a.epoch - b.epoch);
      if (trades.length) return trades;
      throw new Error('no valid recent trades returned');
    } catch (error) {
      failures.push(`${new URL(host).hostname}: ${error instanceof Error ? error.message : 'request failed'}`);
    }
  }
  throw new Error(`Binance recent trades unavailable for ${symbol}. ${failures.join(' | ')}`);
}

function chunkStreams(streams: string[], maxPerConnection = 900): string[][] {
  const chunks: string[][] = [];
  for (let index = 0; index < streams.length; index += maxPerConnection) {
    chunks.push(streams.slice(index, index + maxPerConnection));
  }
  return chunks;
}

export class BinanceTradeStream {
  private sockets: WebSocket[] = [];
  private reconnectTimers: Array<ReturnType<typeof setTimeout> | null> = [];
  private reconnectAttempts: number[] = [];
  private stopped = true;

  start(symbols: string[], onTrade: (symbol: string, epoch: number, price: number) => void): void {
    this.stop();
    if (symbols.length === 0) return;
    this.stopped = false;
    const streams = symbols.map((symbol) => `${symbol.toLowerCase()}@aggTrade`);
    chunkStreams(streams).forEach((chunk, index) => this.connect(index, chunk, onTrade));
  }

  private connect(index: number, streams: string[], onTrade: (symbol: string, epoch: number, price: number) => void): void {
    if (this.stopped) return;
    try {
      const socket = new WebSocket(STREAM_BASE + streams.join('/'));
      this.sockets[index] = socket;
      socket.onopen = () => { this.reconnectAttempts[index] = 0; };
      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(String(event.data));
          const trade = message?.data;
          if (trade?.e !== 'aggTrade' || typeof trade.s !== 'string') return;
          const epoch = Math.floor(Number(trade.T) / 1000);
          const price = Number(trade.p);
          if (Number.isFinite(epoch) && Number.isFinite(price)) onTrade(trade.s, epoch, price);
        } catch {
          // Ignore malformed public trade messages.
        }
      };
      socket.onerror = () => socket.close();
      socket.onclose = () => this.scheduleReconnect(index, streams, (i, items) => this.connect(i, items, onTrade));
    } catch {
      this.scheduleReconnect(index, streams, (i, items) => this.connect(i, items, onTrade));
    }
  }

  private scheduleReconnect(index: number, streams: string[], reconnect: (index: number, streams: string[]) => void): void {
    if (this.stopped || this.reconnectTimers[index]) return;
    const attempt = this.reconnectAttempts[index] ?? 0;
    this.reconnectAttempts[index] = attempt + 1;
    const delay = Math.min(30_000, 1_000 * (2 ** Math.min(attempt, 5)));
    this.reconnectTimers[index] = setTimeout(() => {
      this.reconnectTimers[index] = null;
      reconnect(index, streams);
    }, delay);
  }

  stop(): void {
    this.stopped = true;
    this.reconnectTimers.forEach((timer) => { if (timer) clearTimeout(timer); });
    this.reconnectTimers = [];
    this.reconnectAttempts = [];
    this.sockets.forEach((socket) => {
      socket.onmessage = null;
      socket.onopen = null;
      socket.onerror = null;
      socket.onclose = null;
      socket.close();
    });
    this.sockets = [];
  }
}

export class BinanceStream {
  private sockets: WebSocket[] = [];
  private reconnectTimers: Array<ReturnType<typeof setTimeout> | null> = [];
  private reconnectAttempts: number[] = [];
  private stopped = true;

  start(symbols: string[], timeframes: Timeframe[], onCandle: (granularity: number, candle: Candle) => void): void {
    this.stop();
    if (symbols.length === 0 || timeframes.length === 0) return;
    this.stopped = false;
    const intervals = new Map(Object.entries(INTERVALS).map(([seconds, interval]) => [interval, Number(seconds)]));
    const streams = symbols.flatMap((symbol) => timeframes.flatMap((timeframe) => {
      const interval = INTERVALS[timeframe.granularity];
      return interval ? [`${symbol.toLowerCase()}@kline_${interval}`] : [];
    }));
    chunkStreams(streams).forEach((chunk, index) => this.connect(index, chunk, intervals, onCandle));
  }

  private connect(index: number, streams: string[], intervals: Map<string, number>, onCandle: (granularity: number, candle: Candle) => void): void {
    if (this.stopped) return;
    try {
      const socket = new WebSocket(STREAM_BASE + streams.join('/'));
      this.sockets[index] = socket;
      socket.onopen = () => { this.reconnectAttempts[index] = 0; };
      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(String(event.data));
          const data = message?.data;
          const kline = data?.k;
          if (!kline || typeof data.s !== 'string' || typeof kline.i !== 'string') return;
          const granularity = intervals.get(kline.i);
          if (!granularity) return;
          onCandle(granularity, {
            epoch: Math.floor(Number(kline.t) / 1000),
            open: Number(kline.o), high: Number(kline.h), low: Number(kline.l), close: Number(kline.c),
            symbol: data.s,
          });
        } catch {
          // Ignore malformed public stream messages.
        }
      };
      socket.onerror = () => socket.close();
      socket.onclose = () => this.scheduleReconnect(index, streams, intervals, onCandle);
    } catch {
      this.scheduleReconnect(index, streams, intervals, onCandle);
    }
  }

  private scheduleReconnect(index: number, streams: string[], intervals: Map<string, number>, onCandle: (granularity: number, candle: Candle) => void): void {
    if (this.stopped || this.reconnectTimers[index]) return;
    const attempt = this.reconnectAttempts[index] ?? 0;
    this.reconnectAttempts[index] = attempt + 1;
    const delay = Math.min(30_000, 1_000 * (2 ** Math.min(attempt, 5)));
    this.reconnectTimers[index] = setTimeout(() => {
      this.reconnectTimers[index] = null;
      this.connect(index, streams, intervals, onCandle);
    }, delay);
  }

  stop(): void {
    this.stopped = true;
    this.reconnectTimers.forEach((timer) => { if (timer) clearTimeout(timer); });
    this.reconnectTimers = [];
    this.reconnectAttempts = [];
    this.sockets.forEach((socket) => {
      socket.onmessage = null;
      socket.onopen = null;
      socket.onerror = null;
      socket.onclose = null;
      socket.close();
    });
    this.sockets = [];
  }
}
