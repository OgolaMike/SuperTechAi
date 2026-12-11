const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

function validTick(value) {
  return value && typeof value === "object"
    && typeof value.symbol === "string" && value.symbol.length > 0 && value.symbol.length <= 48
    && Number.isFinite(value.bid) && value.bid >= 0
    && Number.isFinite(value.ask) && value.ask >= value.bid
    && Number.isFinite(value.time_msc) && value.time_msc > 0;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return json({ service: "supertechai-market-stream", status: "ok", transport: "websocket+http-ingest", storage: "ephemeral" });
    }

    const httpIngest = url.pathname === "/tick" && request.method === "POST";
    const ingest = url.pathname === "/ws/ingest";
    const viewer = url.pathname === "/ws/market";
    if (!httpIngest && !ingest && !viewer) return json({ error: "not_found" }, 404);

    if (httpIngest) {
      const expected = env.STREAM_INGEST_TOKEN;
      const supplied = request.headers.get("Authorization") || "";
      if (!expected || supplied !== `Bearer ${expected}`) return json({ error: "unauthorized" }, 401);
      let raw;
      try { raw = await request.text(); } catch { return json({ error: "invalid_body" }, 400); }
      if (raw.length > 4096) return json({ error: "payload_too_large" }, 413);
      let event;
      try { event = JSON.parse(raw); } catch { return json({ error: "invalid_json" }, 400); }
      if (event?.type !== "tick" || !validTick(event.data)) return json({ error: "invalid_tick" }, 400);
      const id = env.MARKET_STREAM_HUB.idFromName("global-market-stream");
      const stub = env.MARKET_STREAM_HUB.get(id);
      return stub.fetch(new Request("https://market-stream.internal/tick", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(event),
      }));
    }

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

  broadcast(event) {
    const data = event.data;
    const payload = JSON.stringify({
      type: "tick",
      data: {
        symbol: data.symbol,
        bid: data.bid,
        ask: data.ask,
        last: Number.isFinite(data.last) ? data.last : null,
        volume: Number.isFinite(data.volume) ? data.volume : null,
        time_msc: data.time_msc,
        received_at: Date.now(),
        source: typeof data.source === "string" ? data.source.slice(0, 32) : "mt5",
      },
    });
    let delivered = 0;
    for (const peer of this.state.getWebSockets()) {
      if (peer.readyState !== WebSocket.OPEN) continue;
      if (peer.deserializeAttachment()?.role !== "viewer") continue;
      try { peer.send(payload); delivered += 1; } catch { /* disconnected peers are removed by the runtime */ }
    }
    return delivered;
  }

  async fetch(request) {
    if (request.method === "POST" && new URL(request.url).pathname === "/tick") {
      let event;
      try { event = await request.json(); } catch { return json({ error: "invalid_json" }, 400); }
      if (event?.type !== "tick" || !validTick(event.data)) return json({ error: "invalid_tick" }, 400);
      const delivered = this.broadcast(event);
      return json({ accepted: true, delivered });
    }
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
    this.broadcast(event);
  }

  webSocketClose(socket) {
    try { socket.close(); } catch { /* already closed */ }
  }

  webSocketError(socket) {
    try { socket.close(1011, "stream_error"); } catch { /* already closed */ }
  }
}

export { validTick };
