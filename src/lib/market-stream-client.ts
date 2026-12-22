export type MarketTick = {
  symbol: string;
  bid: number;
  ask: number;
  last: number | null;
  volume: number | null;
  time_msc: number;
  received_at: number;
  source: string;
};

type StreamMessage = { type?: string; data?: MarketTick; code?: string };

export type MarketStreamStatus = "connecting" | "connected" | "reconnecting" | "disconnected" | "error";

export type MarketStreamOptions = {
  url: string;
  symbols?: string[];
  onTick: (tick: MarketTick) => void;
  onStatus?: (status: MarketStreamStatus) => void;
};

/**
 * Opt-in read-only market stream adapter. Nothing imports or starts it
 * automatically; the existing feed remains unchanged unless a caller opts in.
 */
export function subscribeToMarketStream(options: MarketStreamOptions): () => void {
  const endpoint = options.url.trim().replace(/\/$/, "");
  if (!/^wss:\/\//i.test(endpoint)) throw new Error("Market stream requires a secure WSS URL");

  let socket: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectAttempts = 0;
  let closedByCaller = false;

  const scheduleReconnect = () => {
    if (closedByCaller || reconnectTimer) return;
    options.onStatus?.("reconnecting");
    const delay = Math.min(500 * (2 ** reconnectAttempts), 10_000);
    reconnectAttempts += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
  };

  const connect = () => {
    if (closedByCaller) return;
    options.onStatus?.(reconnectAttempts === 0 ? "connecting" : "reconnecting");
    let current: WebSocket;
    try {
      current = new WebSocket(`${endpoint}/ws/market`);
    } catch {
      options.onStatus?.("error");
      scheduleReconnect();
      return;
    }
    socket = current;

    current.addEventListener("open", () => {
      if (socket !== current || closedByCaller) return;
      reconnectAttempts = 0;
      options.onStatus?.("connected");
    });
    current.addEventListener("message", (event: MessageEvent<string>) => {
      if (socket !== current || closedByCaller) return;
      let message: StreamMessage;
      try { message = JSON.parse(String(event.data)) as StreamMessage; }
      catch { return; }
      if (message.type !== "tick" || !message.data) return;
      const tick = message.data;
      if (!tick.symbol || !Number.isFinite(tick.bid) || !Number.isFinite(tick.ask)
        || !Number.isFinite(tick.time_msc) || tick.ask < tick.bid) return;
      if (options.symbols?.length && !options.symbols.includes(tick.symbol)) return;
      options.onTick(tick);
    });
    current.addEventListener("error", () => {
      if (socket === current && !closedByCaller) options.onStatus?.("error");
    });
    current.addEventListener("close", () => {
      if (socket !== current || closedByCaller) return;
      socket = null;
      scheduleReconnect();
    });
  };

  connect();

  return () => {
    closedByCaller = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = null;
    const current = socket;
    socket = null;
    current?.close(1000, "subscriber_unmounted");
    options.onStatus?.("disconnected");
  };
}
