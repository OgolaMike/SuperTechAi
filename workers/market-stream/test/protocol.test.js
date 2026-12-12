import test from "node:test";
import assert from "node:assert/strict";
import { validTick } from "../src/index.js";

test("accepts a well-formed broker quote", () => {
  assert.equal(validTick({ symbol: "EURUSD", bid: 1.08, ask: 1.0802, time_msc: 1765382400000 }), true);
});

test("rejects invalid prices, timestamps, and symbols", () => {
  assert.equal(validTick({ symbol: "EURUSD", bid: 1.09, ask: 1.08, time_msc: 1765382400000 }), false);
  assert.equal(validTick({ symbol: "EURUSD", bid: 1, ask: 1.1, time_msc: 0 }), false);
  assert.equal(validTick({ symbol: "", bid: 1, ask: 1.1, time_msc: 1765382400000 }), false);
  assert.equal(validTick(null), false);
});
