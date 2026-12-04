import assert from "node:assert/strict";
import test from "node:test";
import { DAY, compare, parseCandles, priceWindow } from "./replay.mjs";

const loan = { collateral: 1, debt: 100, threshold: 80, cap: 15 };
const candle = (day, open, low, close) => ({
  time: day * DAY,
  open,
  low,
  close,
});

test("uses the cap and maintains separate stop points for each policy", () => {
  const candles = [
    candle(1, 150, 138, 140),
    candle(2, 135, 120, 126),
    candle(3, 130, 125, 129),
  ];
  const { baseline, capped } = compare(candles, loan);

  assert.equal(baseline.liquidationDate, 2 * DAY);
  assert.equal(baseline.points[2], null);
  assert.equal(capped.repayment, 10);
  assert.equal(capped.repaymentDate, 2 * DAY);
  assert.equal(capped.liquidationDate, null);
  assert.ok(capped.minimum > 1);

  const lowCap = compare(candles, { ...loan, cap: 1 }).capped;
  assert.equal(lowCap.repayment, 1);
  assert.equal(lowCap.liquidationDate, 2 * DAY);
  assert.equal(lowCap.requiredAtRepayment, 4);
});

test("a gap below liquidation at the open takes precedence over a scheduled repayment", () => {
  const candles = [candle(1, 150, 138, 140), candle(2, 120, 110, 126)];
  const { capped } = compare(candles, loan);
  assert.equal(capped.liquidationDate, 2 * DAY);
  assert.equal(capped.repayment, 0);
});

test("the repayment day's low includes the opening health before a repayment", () => {
  const candles = [candle(1, 150, 138, 140), candle(2, 135, 135, 145)];
  assert.equal(compare(candles, loan).capped.points[1], 1.08);
});

test("a custom trigger can start a repayment earlier and a higher target can raise its size within the cap", () => {
  const candles = [candle(1, 160, 148, 150), candle(2, 145, 135, 140)];
  assert.equal(compare(candles, loan).capped.repayment, 0);
  const advanced = compare(candles, {
    ...loan,
    trigger: 1.21,
    target: 1.4,
  }).capped;
  assert.equal(advanced.repayment, 15);
  assert.equal(advanced.repaymentDate, 2 * DAY);
});

test("compares an independent second plan on the same loan and candles", () => {
  const candles = [candle(1, 150, 138, 140), candle(2, 135, 120, 126)];
  const firstPlan = { ...loan, cap: 1 };
  const twoPlans = compare(candles, firstPlan, {
    cap: 15,
    trigger: 1.15,
    target: 1.2,
  });

  assert.equal(twoPlans.capped.liquidationDate, 2 * DAY);
  assert.equal(twoPlans.alternative.repayment, 10);
  assert.equal(twoPlans.alternative.liquidationDate, null);
  assert.deepEqual(twoPlans.baseline, compare(candles, firstPlan).baseline);
  assert.equal(compare(candles, firstPlan).alternative, null);
});

test("daily windows exclude the unfinished candle and reject missing days", () => {
  const range = priceWindow(2, 4 * DAY + 1000);
  assert.deepEqual(range, { start: 2 * DAY, end: 4 * DAY });
  const raw = [
    [345600, 110, 150, 120, 128],
    [259200, 120, 150, 140, 137],
    [172800, 119, 150, 140, 138],
  ];
  assert.deepEqual(
    parseCandles(raw, range).map((item) => item.time),
    [2 * DAY, 3 * DAY],
  );
  assert.throws(() => parseCandles(raw.slice(0, 2), range), /gap/);
});
