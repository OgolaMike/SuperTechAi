const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

function validTick(value) {
  return value && typeof value === "object"
    && typeof value.symbol === "string" && value.symbol.length > 0 && value.symbol.length <= 48
    && Number.isFinite(value.bid) && value.bid >= 0
    && Number.isFinite(value.ask) && value.ask >= 0
    && value.ask >= value.bid
    && Number.isFinite(value.time_msc) && value.time_msc > 0;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return json({ service: "supertechai-market-stream", status: "ok", transport: "websocket", storage: "ephemeral" });
    }

    const ingest = url.pathname === "/ws/ingest";
    const viewer = url.pathname === "/ws/market";
    if (!ingest && !viewer) return json({ error: "not_found" }, 404);
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return json({ error: "websocket_upgrade_required" }, 426);
    }
    if (viewer) {
      const origin = request.headers.get("Origin") || "";
      const allowedOrigins = (env.ALLOWED_ORIGINS || "").split(",").map((item) => item.trim()).filter(Boolean);
      if (!origin || !allowedOrigins.includes(origin)) return json({ error: "origin_not_allowed" }, 403);
    }
    if (ingest) {
      const expected = env.STREAM_INGEST_TOKEN;
      const supplied = request.headers.get("Authorization") || "";
      if (!expected || supplied !== `Bearer ${expected}`) return json({ error: "unauthorized" }, 401);
    }

    const id = env.MARKET_STREAM_HUB.idFromName("global-market-stream");
    const stub = env.MARKET_STREAM_HUB.get(id);
    const target = new URL("https://market-stream.internal/connect");
    target.searchParams.set("role", ingest ? "ingest" : "viewer");
    return stub.fetch(new Request(target, { headers: { Upgrade: "websocket" } }));
  },
};

export class MarketStreamHub {
  constructor(state) {
    this.state = state;
  }

  async fetch(request) {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return json({ error: "websocket_upgrade_required" }, 426);
    }
    const role = new URL(request.url).searchParams.get("role");
    if (role !== "ingest" && role !== "viewer") return json({ error: "invalid_stream_role" }, 400);
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.state.acceptWebSocket(server);
    server.serializeAttachment({ role });
    server.send(JSON.stringify({ type: "connected", role, at: Date.now() }));
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(socket, message) {
    const attachment = socket.deserializeAttachment();
    if (attachment?.role !== "ingest") {
      socket.close(1008, "viewer_connections_are_read_only");
      return;
    }
    let event;
    try {
      event = JSON.parse(typeof message === "string" ? message : new TextDecoder().decode(message));
    } catch {
      socket.send(JSON.stringify({ type: "error", code: "invalid_json" }));
      return;
    }
    if (!event || event.type !== "tick" || !validTick(event.data)) {
      socket.send(JSON.stringify({ type: "error", code: "invalid_tick" }));
      return;
    }
    const payload = JSON.stringify({
      type: "tick",
      data: {
        symbol: event.data.symbol,
        bid: event.data.bid,
        ask: event.data.ask,
        last: Number.isFinite(event.data.last) ? event.data.last : null,
        volume: Number.isFinite(event.data.volume) ? event.data.volume : null,
        time_msc: event.data.time_msc,
        received_at: Date.now(),
        source: typeof event.data.source === "string" ? event.data.source.slice(0, 32) : "mt5",
      },
    });
    for (const peer of this.state.getWebSockets()) {
      if (peer === socket || peer.readyState !== WebSocket.OPEN) continue;
      if (peer.deserializeAttachment()?.role !== "viewer") continue;
      try { peer.send(payload); } catch { /* disconnected peers are removed by the runtime */ }
    }
  }

  webSocketClose(socket) {
    try { socket.close(); } catch { /* already closed */ }
  }

  webSocketError(socket) {
    try { socket.close(1011, "stream_error"); } catch { /* already closed */ }
  }
}

export { validTick };
