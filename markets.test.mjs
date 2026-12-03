import assert from "node:assert/strict";
import test from "node:test";
import { quoteFrom } from "./markets.mjs";

const ticker = { price: "2100", time: "2026-12-03T00:00:00Z" };

test("uses last trade for the quote and the 24-hour stats snapshot for the change", () => {
  assert.deepEqual(quoteFrom(ticker, { open: "2000", last: "2200" }), {
    price: 2100,
    time: Date.parse(ticker.time),
    change: 0.1,
  });
});

test("keeps a valid quote if stats fail and rejects invalid quotes", () => {
  assert.equal(quoteFrom(ticker, { open: "0" }).change, null);
  assert.throws(
    () => quoteFrom({ ...ticker, price: "NaN" }, null),
    /Invalid market quote/,
  );
});
