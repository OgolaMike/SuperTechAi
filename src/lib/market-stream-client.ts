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

export type MarketStreamOptions = {
  url: string;
  symbols?: string[];
  onTick: (tick: MarketTick) => void;
  onStatus?: (status: "connecting" | "connected" | "disconnected" | "error") => void;
};

/**
 * Opt-in read-only market stream adapter. Nothing imports or starts it
 * automatically; the existing feed remains unchanged unless a caller opts in.
 */
export function subscribeToMarketStream(options: MarketStreamOptions): () => void {
  const endpoint = options.url.trim().replace(/\/$/, "");
  if (!/^wss:\/\//i.test(endpoint)) throw new Error("Market stream requires a secure WSS URL");
  options.onStatus?.("connecting");
  const socket = new WebSocket(`${endpoint}/ws/market`);
  let closedByCaller = false;

  socket.addEventListener("open", () => options.onStatus?.("connected"));
  socket.addEventListener("message", (event: MessageEvent<string>) => {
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
  socket.addEventListener("error", () => options.onStatus?.("error"));
  socket.addEventListener("close", () => {
    if (!closedByCaller) options.onStatus?.("disconnected");
  });

  return () => {
    closedByCaller = true;
    socket.close(1000, "subscriber_unmounted");
  };
}
