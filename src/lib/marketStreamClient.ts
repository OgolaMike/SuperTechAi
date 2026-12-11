// Read-only browser client for the isolated SuperTech AI market-stream Worker.
// This client is intentionally not wired into signal calculations or broker execution.

export type MarketStreamTick = {
  symbol: string;
  bid: number;
  ask: number;
  last: number | null;
  volume: number | null;
  time_msc: number;
  received_at: number;
  source: string;
};

export type MarketStreamStatus =
  | 'idle'
  | 'connecting'
  | 'open'
  | 'reconnecting'
  | 'stale'
  | 'closed'
  | 'error';

type StatusHandler = (status: MarketStreamStatus, detail?: string) => void;
type TickHandler = (tick: MarketStreamTick) => void;

type StreamEnvelope =
  | { type: 'connected'; role?: string; at?: number }
  | { type: 'tick'; data: MarketStreamTick }
  | { type: 'error'; code?: string };

const MAX_RECONNECT_DELAY_MS = 15_000;
const BASE_RECONNECT_DELAY_MS = 500;
const DEFAULT_STALE_AFTER_MS = 5_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseTick(value: unknown): MarketStreamTick | null {
  if (!isRecord(value)) return null;
  const { symbol, bid, ask, last, volume, time_msc, received_at, source } = value;
  if (
    typeof symbol !== 'string' || symbol.length === 0 || symbol.length > 48 ||
    typeof bid !== 'number' || !Number.isFinite(bid) || bid < 0 ||
    typeof ask !== 'number' || !Number.isFinite(ask) || ask < bid ||
    typeof time_msc !== 'number' || !Number.isFinite(time_msc) || time_msc <= 0 ||
    typeof received_at !== 'number' || !Number.isFinite(received_at) ||
    typeof source !== 'string'
  ) return null;

  return {
    symbol,
    bid,
    ask,
    last: typeof last === 'number' && Number.isFinite(last) ? last : null,
    volume: typeof volume === 'number' && Number.isFinite(volume) ? volume : null,
    time_msc,
    received_at,
    source: source.slice(0, 32),
  };
}

export class MarketStreamClient {
  private socket: WebSocket | null = null;
  private shouldRun = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private staleTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private status: MarketStreamStatus = 'idle';
  private lastMessageAt: number | null = null;
  private readonly tickHandlers = new Set<TickHandler>();
  private readonly statusHandlers = new Set<StatusHandler>();

  constructor(
    private readonly endpoint: string,
    private readonly staleAfterMs = DEFAULT_STALE_AFTER_MS,
  ) {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== 'wss:') {
      throw new Error('Market stream endpoint must use secure WebSocket (wss://).');
    }
    if (parsed.pathname.replace(/\/$/, '') !== '/ws/market') {
      throw new Error('Market stream endpoint must target /ws/market.');
    }
    if (!Number.isFinite(staleAfterMs) || staleAfterMs < 1_000) {
      throw new Error('Stale-feed threshold must be at least 1000 ms.');
    }
  }

  onTick(handler: TickHandler) {
    this.tickHandlers.add(handler);
    return () => this.tickHandlers.delete(handler);
  }

  onStatus(handler: StatusHandler) {
    this.statusHandlers.add(handler);
    handler(this.status);
    return () => this.statusHandlers.delete(handler);
  }

  getStatus() {
    return this.status;
  }

  getLastMessageAt() {
    return this.lastMessageAt;
  }

  start() {
    if (this.shouldRun) return;
    this.shouldRun = true;
    this.connect();
  }

  stop() {
    this.shouldRun = false;
    this.clearTimers();
    this.lastMessageAt = null;
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      try { socket.close(1000, 'client_stopped'); } catch { /* already closed */ }
    }
    this.setStatus('closed');
  }

  private connect() {
    if (!this.shouldRun) return;
    this.setStatus(this.reconnectAttempts === 0 ? 'connecting' : 'reconnecting');

    let socket: WebSocket;
    try {
      socket = new WebSocket(this.endpoint);
    } catch (error) {
      this.setStatus('error', error instanceof Error ? error.message : 'WebSocket unavailable');
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;

    socket.onopen = () => {
      if (!this.shouldRun || this.socket !== socket) return;
      this.reconnectAttempts = 0;
      this.lastMessageAt = Date.now();
      this.setStatus('open');
      this.armStaleTimer(socket);
    };

    socket.onmessage = (event: MessageEvent) => {
      if (this.socket !== socket || !this.shouldRun) return;
      let envelope: StreamEnvelope;
      try {
        const parsed: unknown = JSON.parse(String(event.data));
        if (!isRecord(parsed) || typeof parsed.type !== 'string') return;
        envelope = parsed as StreamEnvelope;
      } catch {
        return;
      }
      if (envelope.type !== 'tick') return;
      const tick = parseTick(envelope.data);
      if (!tick) return;
      this.lastMessageAt = Date.now();
      this.setStatus('open');
      this.armStaleTimer(socket);
      this.tickHandlers.forEach((handler) => handler(tick));
    };

    socket.onerror = () => {
      if (this.socket === socket) this.setStatus('error', 'Market stream connection error');
    };

    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.clearStaleTimer();
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect() {
    if (!this.shouldRun || this.reconnectTimer) return;
    this.reconnectAttempts += 1;
    const delay = Math.min(
      BASE_RECONNECT_DELAY_MS * 2 ** Math.min(this.reconnectAttempts - 1, 5),
      MAX_RECONNECT_DELAY_MS,
    );
    this.setStatus('reconnecting', `Retrying in ${delay} ms`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private armStaleTimer(socket: WebSocket) {
    this.clearStaleTimer();
    this.staleTimer = setTimeout(() => {
      if (this.socket !== socket || !this.shouldRun) return;
      this.setStatus('stale', 'No market ticks received within the expected interval');
    }, this.staleAfterMs);
  }

  private clearStaleTimer() {
    if (this.staleTimer) clearTimeout(this.staleTimer);
    this.staleTimer = null;
  }

  private clearTimers() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.clearStaleTimer();
  }

  private setStatus(status: MarketStreamStatus, detail?: string) {
    this.status = status;
    this.statusHandlers.forEach((handler) => handler(status, detail));
  }
}
