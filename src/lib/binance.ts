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
