import type { Candle } from './deriv';
import type { Timeframe } from './sma';

const REST_BASE = 'https://data-api.binance.vision/api/v3';
const MARKET_PROXY = 'https://supertechai-market-data.mikedavid45.workers.dev/api/market-proxy';
const STREAM_BASE = 'wss://supertechai-market-data.mikedavid45.workers.dev/stream?url=';
const proxyUrl = (url: string) => `${MARKET_PROXY}?url=${encodeURIComponent(url)}`;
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

async function fetchBinanceResponse(url: string): Promise<Response> {
  // Prefer the member's own network. Binance may reject requests originating
  // from a Cloudflare Worker egress region even when the member can access it.
  try {
    const direct = await fetch(url, { cache: 'no-store' });
    if (direct.ok || ![403, 429, 451, 500, 502, 503, 504].includes(direct.status)) return direct;
  } catch {
    // Browser/network restrictions: retry through the market-data Worker.
  }
  return fetch(proxyUrl(url), { cache: 'no-store' });
}

export async function loadBinanceAssets(): Promise<BinanceAsset[]> {
  const [tickerResponse, exchangeResponse] = await Promise.all([
    fetchBinanceResponse(`${REST_BASE}/ticker/24hr`),
    fetchBinanceResponse(`${REST_BASE}/exchangeInfo`),
  ]);
  if (!tickerResponse.ok || !exchangeResponse.ok) throw new Error('Binance market list is temporarily unavailable');
  const [tickers, exchangeInfo] = await Promise.all([tickerResponse.json(), exchangeResponse.json()]);
  if (!Array.isArray(tickers) || !Array.isArray(exchangeInfo?.symbols)) throw new Error('Binance returned an invalid market list');
  const tradable = new Map<string, BinanceExchangeSymbol>();
  for (const item of exchangeInfo.symbols as BinanceExchangeSymbol[]) {
    if (item.status === 'TRADING' && item.quoteAsset === 'USDT' && item.isSpotTradingAllowed !== false &&
        item.baseAsset.length >= 2 && !EXCLUDED_BASES.has(item.baseAsset) && !LEVERAGED_SUFFIX.test(item.baseAsset)) {
      tradable.set(item.symbol, item);
    }
  }
  return (tickers as BinanceTicker[])
    .filter((ticker) => tradable.has(ticker.symbol) && Number.isFinite(Number(ticker.quoteVolume)))
    .sort((a, b) => Number(b.quoteVolume) - Number(a.quoteVolume))
    .slice(0, 100)
    .map((ticker) => {
      const item = tradable.get(ticker.symbol)!;
      const priceFilter = item.filters?.find((filter) => filter.filterType === 'PRICE_FILTER');
      return {
        symbol: item.symbol,
        name: item.baseAsset,
        displayName: `${item.baseAsset}/USDT`,
        market: 'Binance Spot',
        digits: digitsFromTickSize(priceFilter?.tickSize),
      };
    });
}

export async function fetchBinanceCandles(symbol: string, timeframe: Timeframe, count: number): Promise<Candle[]> {
  const interval = INTERVALS[timeframe.granularity];
  if (!interval) throw new Error(`Unsupported Binance timeframe: ${timeframe.label}`);
  const response = await fetchBinanceResponse(`${REST_BASE}/klines?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=${Math.min(1000, count)}`);
  if (!response.ok) throw new Error(`Binance candle request failed for ${symbol} ${timeframe.label}: ${response.status}`);
  const rows: unknown = await response.json();
  if (!Array.isArray(rows)) throw new Error(`Binance returned invalid candles for ${symbol}`);
  return rows.map((row: unknown): Candle | null => {
    if (!Array.isArray(row)) return null;
    return {
      epoch: Math.floor(Number(row[0]) / 1000),
      open: Number(row[1]), high: Number(row[2]), low: Number(row[3]), close: Number(row[4]),
      symbol,
    } satisfies Candle;
  }).filter((candle): candle is Candle => candle !== null && Number.isFinite(candle.epoch) &&
    [candle.open, candle.high, candle.low, candle.close].every(Number.isFinite));
}


const OKX_INTERVALS: Record<number, string> = {
  60: '1m', 300: '5m', 900: '15m', 1800: '30m', 3600: '1H', 14400: '4H', 28800: '8H', 86400: '1D',
};

async function fetchOkxChartCandles(symbol: string, timeframe: Timeframe, count: number): Promise<Candle[]> {
  const base = symbol.endsWith('USDT') ? symbol.slice(0, -4) : symbol;
  const pair = `${base}-USDT`;
  const granularity = timeframe.granularity;
  if ([7200, 10800, 21600, 43200].includes(granularity)) {
    const hourly = await fetchOkxChartCandles(symbol, { ...timeframe, granularity: 3600, label: 'H1' }, Math.min(300, count * 12));
    const hoursPerCandle = granularity / 3600;
    const buckets = new Map<number, Candle[]>();
    for (const candle of hourly) {
      const epoch = Math.floor(candle.epoch / granularity) * granularity;
      const bucket = buckets.get(epoch) ?? [];
      bucket.push(candle);
      buckets.set(epoch, bucket);
    }
    return [...buckets.entries()].sort((a, b) => a[0] - b[0]).flatMap(([epoch, items]) => {
      const sorted = items.sort((a, b) => a.epoch - b.epoch);
      if (sorted.length !== hoursPerCandle) return [];
      return [{ epoch, open: sorted[0].open, high: Math.max(...sorted.map((item) => item.high)),
        low: Math.min(...sorted.map((item) => item.low)), close: sorted[sorted.length - 1].close, symbol }];
    }).slice(-count);
  }
  if (granularity === 604800) {
    const daily = await fetchOkxChartCandles(symbol, { ...timeframe, granularity: 86400, label: 'D1' }, Math.min(300, count * 7));
    const buckets = new Map<number, Candle[]>();
    for (const candle of daily) {
      const epoch = Math.floor((candle.epoch + 259200) / 604800) * 604800 - 259200;
      const bucket = buckets.get(epoch) ?? [];
      bucket.push(candle);
      buckets.set(epoch, bucket);
    }
    return [...buckets.entries()].sort((a, b) => a[0] - b[0]).flatMap(([epoch, items]) => {
      const sorted = items.sort((a, b) => a.epoch - b.epoch);
      if (sorted.length !== 7) return [];
      return [{ epoch, open: sorted[0].open, high: Math.max(...sorted.map((item) => item.high)),
        low: Math.min(...sorted.map((item) => item.low)), close: sorted[sorted.length - 1].close, symbol }];
    }).slice(-count);
  }
  const bar = OKX_INTERVALS[granularity];
  if (!bar) throw new Error(`OKX fallback does not support ${timeframe.label}`);
  const url = `https://www.okx.com/api/v5/market/candles?instId=${encodeURIComponent(pair)}&bar=${bar}&limit=${Math.min(300, count)}`;
  const response = await fetch(proxyUrl(url), { cache: 'no-store' });
  if (!response.ok) throw new Error(`OKX chart fallback failed: HTTP ${response.status}`);
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== 'object' || !('data' in payload) || !Array.isArray(payload.data)) {
    throw new Error('OKX returned an invalid candle response');
  }
  return payload.data.flatMap((row: unknown): Candle[] => {
    if (!Array.isArray(row)) return [];
    const candle = { epoch: Math.floor(Number(row[0]) / 1000), open: Number(row[1]), high: Number(row[2]),
      low: Number(row[3]), close: Number(row[4]), symbol };
    return [candle].filter((item) => Number.isFinite(item.epoch) &&
      [item.open, item.high, item.low, item.close].every(Number.isFinite));
  }).sort((a, b) => a.epoch - b.epoch);
}

export type CryptoChartCandles = { candles: Candle[]; source: 'Binance' | 'OKX' };

export async function fetchCryptoChartCandles(symbol: string, timeframe: Timeframe, count: number): Promise<CryptoChartCandles> {
  try {
    const candles = await fetchBinanceCandles(symbol, timeframe, count);
    if (candles.length < 2) throw new Error('Binance returned too few candles');
    return { candles, source: 'Binance' };
  } catch (binanceError) {
    try {
      const candles = await fetchOkxChartCandles(symbol, timeframe, count);
      if (candles.length < 2) throw new Error('OKX returned too few candles');
      return { candles, source: 'OKX' };
    } catch (okxError) {
      const first = binanceError instanceof Error ? binanceError.message : 'Binance unavailable';
      const second = okxError instanceof Error ? okxError.message : 'OKX unavailable';
      throw new Error(`Binance: ${first}. OKX fallback: ${second}`);
    }
  }
}

export class BinanceStream {
  private socket: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private active = false;
  private directStreamUrl = '';
  private proxiedStreamUrl = '';
  private usingProxy = false;
  private onCandle: ((granularity: number, candle: Candle) => void) | null = null;
  private intervals = new Map<string, number>();

  start(symbols: string[], timeframes: Timeframe[], onCandle: (granularity: number, candle: Candle) => void): void {
    this.stop();
    if (symbols.length === 0) return;
    const supportedTimeframes = timeframes.filter((timeframe) => Boolean(INTERVALS[timeframe.granularity]));
    if (supportedTimeframes.length === 0) return;
    this.intervals = new Map(Object.entries(INTERVALS).map(([seconds, interval]) => [interval, Number(seconds)]));
    const streams = symbols.flatMap((symbol) => supportedTimeframes.map((timeframe) =>
      `${symbol.toLowerCase()}@kline_${INTERVALS[timeframe.granularity]}`));
    const binanceUrl = `wss://stream.binance.com:9443/stream?streams=${streams.join('/')}`;
    this.directStreamUrl = binanceUrl;
    this.proxiedStreamUrl = STREAM_BASE + encodeURIComponent(binanceUrl);
    this.usingProxy = false;
    this.onCandle = onCandle;
    this.active = true;
    this.connect();
  }

  private connect(): void {
    if (!this.active) return;
    try {
      // Connect from the member's device first; switch to the Worker only if
      // the member's network cannot establish a Binance stream.
      const socket = new WebSocket(this.usingProxy ? this.proxiedStreamUrl : this.directStreamUrl);
      this.socket = socket;
      socket.onopen = () => { this.reconnectAttempt = 0; };
      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(String(event.data));
          const data = message?.data;
          const kline = data?.k;
          if (!kline || typeof data.s !== 'string' || typeof kline.i !== 'string') return;
          const granularity = this.intervals.get(kline.i);
          if (!granularity) return;
          this.onCandle?.(granularity, {
            epoch: Math.floor(Number(kline.t) / 1000),
            open: Number(kline.o), high: Number(kline.h), low: Number(kline.l), close: Number(kline.c),
            symbol: data.s,
          });
        } catch {
          // Ignore malformed public stream messages.
        }
      };
      socket.onerror = () => socket.close();
      socket.onclose = () => {
        if (this.socket === socket) this.socket = null;
        if (!this.usingProxy) this.usingProxy = true;
        this.scheduleReconnect();
      };
    } catch {
      if (!this.usingProxy) this.usingProxy = true;
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (!this.active || this.reconnectTimer) return;
    const delay = Math.min(30_000, 1_000 * (2 ** Math.min(this.reconnectAttempt, 5)));
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  stop(): void {
    this.active = false;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    if (this.socket) {
      const socket = this.socket;
      this.socket = null;
      socket.onmessage = null;
      socket.onclose = null;
      socket.onerror = null;
      socket.close();
    }
    this.onCandle = null;
    this.directStreamUrl = '';
    this.proxiedStreamUrl = '';
    this.reconnectAttempt = 0;
    this.usingProxy = false;
  }
}
