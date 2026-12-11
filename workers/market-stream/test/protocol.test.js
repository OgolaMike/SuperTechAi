import test from "node:test";
import assert from "node:assert/strict";
import worker, { MarketStreamHub, validTick } from "../src/index.js";

const quote = { symbol: "EURUSD", bid: 1.08, ask: 1.0802, time_msc: 1765382400000 };

test("accepts a well-formed broker quote", () => {
  assert.equal(validTick(quote), true);
});

test("rejects invalid prices, timestamps, and symbols", () => {
  assert.equal(validTick({ ...quote, ask: 1.07 }), false);
  assert.equal(validTick({ ...quote, time_msc: 0 }), false);
  assert.equal(validTick({ ...quote, symbol: "" }), false);
  assert.equal(validTick(null), false);
});

test("HTTP tick ingest rejects missing credentials", async () => {
  const response = await worker.fetch(new Request("https://stream.test/tick", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "tick", data: quote }),
  }), { STREAM_INGEST_TOKEN: "secret" });
  assert.equal(response.status, 401);
});

test("HTTP tick ingest rejects malformed payloads", async () => {
  const response = await worker.fetch(new Request("https://stream.test/tick", {
    method: "POST",
    headers: { "content-type": "application/json", "Authorization": "Bearer secret" },
    body: JSON.stringify({ type: "tick", data: { ...quote, ask: 0.5 } }),
  }), { STREAM_INGEST_TOKEN: "secret" });
  assert.equal(response.status, 400);
});

test("Durable Object broadcasts accepted HTTP ticks to viewers", async () => {
  const sent = [];
  const viewer = {
    readyState: 1,
    deserializeAttachment: () => ({ role: "viewer" }),
    send: (message) => sent.push(JSON.parse(message)),
  };
  const state = { getWebSockets: () => [viewer] };
  const hub = new MarketStreamHub(state);
  const response = await hub.fetch(new Request("https://hub.internal/tick", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "tick", data: quote }),
  }));
  assert.equal(response.status, 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].data.symbol, "EURUSD");
  assert.equal(sent[0].data.source, "mt5");
});
