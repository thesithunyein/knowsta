export const DAY = 86_400_000;
export const TRIGGER = 1.15;
export const TARGET = 1.2;

export function priceWindow(days, now = Date.now()) {
  const end = Math.floor(now / DAY) * DAY;
  return { start: end - days * DAY, end };
}

export function parseCandles(raw, { start, end }) {
  if (!Array.isArray(raw))
    throw new Error("The price provider returned an unexpected response.");
  const candles = raw
    .filter(Array.isArray)
    .map(([day, low, high, open, close]) => ({
      time: day * 1000,
      low,
      high,
      open,
      close,
    }))
    .filter(({ time }) => time >= start && time < end)
    .sort((a, b) => a.time - b.time);
  const complete =
    candles.length === (end - start) / DAY &&
    candles.every(
      (candle, index) =>
        candle.time === start + index * DAY &&
        [candle.low, candle.high, candle.open, candle.close].every(
          (value) => Number.isFinite(value) && value > 0,
        ) &&
        candle.low <= Math.min(candle.open, candle.close) &&
        candle.high >= Math.max(candle.open, candle.close),
    );
  if (!complete)
    throw new Error(
      "The price history has a gap. Try a shorter lookback or try again later.",
    );
  return candles;
}

function replay(candles, loan, cap) {
  const { trigger = TRIGGER, target = TARGET } = loan;
  const weightedUnits = (loan.collateral * loan.threshold) / 100;
  const health = (price, debt) => (weightedUnits * price) / debt;
  let debt = loan.debt;
  let stopped = false;
  let scheduled = false;
  let attempted = false;
  let repayment = 0;
  let repaymentDate = null;
  let liquidationDate = null;
  let minimum = Infinity;

  const points = candles.map(({ time, low, open, close }) => {
    if (stopped) return null;
    const openingHealth = health(open, debt);

    if (openingHealth < 1) {
      liquidationDate = time;
      minimum = Math.min(minimum, openingHealth);
      stopped = true;
      return openingHealth;
    }

    if (scheduled) {
      attempted = true;
      const required = Math.max(0, debt - (open * weightedUnits) / target);
      repayment = Math.floor(Math.min(cap, required) * 100) / 100;
      debt -= repayment;
      if (repayment > 0) repaymentDate = time;
    }

    const dailyLow = Math.min(openingHealth, health(low, debt));
    minimum = Math.min(minimum, dailyLow);
    if (dailyLow < 1) {
      liquidationDate = time;
      stopped = true;
    }
    scheduled =
      cap > 0 && !attempted && !stopped && health(close, debt) <= trigger;
    return dailyLow;
  });

  const afterRepayment =
    repaymentDate === null
      ? []
      : candles
          .filter(({ time }) => time >= repaymentDate)
          .map(({ low }) => low);
  // With hindsight, one repayment must cover the lowest collateral value through the end of this window.
  const requiredAtRepayment = afterRepayment.length
    ? Math.max(
        0,
        Math.ceil(
          (loan.debt - weightedUnits * Math.min(...afterRepayment)) * 100,
        ) / 100,
      )
    : null;
  return {
    points,
    repayment,
    repaymentDate,
    liquidationDate,
    minimum,
    requiredAtRepayment,
  };
}

export function compare(candles, loan, planB = null) {
  if (candles.length === 0)
    throw new Error("At least one completed candle is required.");
  const baseline = replay(candles, loan, 0);
  const capped = replay(candles, loan, loan.cap);
  const alternative = planB
    ? replay(candles, { ...loan, ...planB }, planB.cap)
    : null;
  return { baseline, capped, alternative };
}
