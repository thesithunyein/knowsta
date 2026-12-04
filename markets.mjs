import { parseCandles, priceWindow } from "./replay.mjs?v=1.2.0";

const COINBASE = "https://api.exchange.coinbase.com/products/";
const REFRESH = 60_000;
const REQUEST_TIMEOUT = 10_000;
const CHART_DAYS = 7;
const MARKETS = [
  ["ETH", "Ethereum"],
  ["BTC", "Bitcoin"],
  ["SOL", "Solana"],
];
const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const percent = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
  signDisplay: "exceptZero",
});
const utcTime = new Intl.DateTimeFormat("en-US", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "UTC",
  hourCycle: "h23",
});

export function quoteFrom(ticker, stats) {
  const price = Number(ticker.price);
  const time = Date.parse(ticker.time);
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(time))
    throw new Error("Invalid market quote");

  const open = Number(stats?.open);
  const last = Number(stats?.last);
  const validStats = [open, last].every(
    (amount) => Number.isFinite(amount) && amount > 0,
  );
  return { price, time, change: validStats ? (last - open) / open : null };
}

async function get(path) {
  const response = await fetch(new URL(path, COINBASE), {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT),
  });
  if (!response.ok) throw new Error(`Coinbase returned ${response.status}`);
  return response.json();
}

async function getQuote(asset) {
  const [ticker, stats] = await Promise.allSettled([
    get(`${asset}-USD/ticker`),
    get(`${asset}-USD/stats`),
  ]);
  if (ticker.status === "rejected") throw ticker.reason;
  return quoteFrom(
    ticker.value,
    stats.status === "fulfilled" ? stats.value : null,
  );
}

async function getCloses(asset, range) {
  const query = new URLSearchParams({
    granularity: 86400,
    start: new Date(range.start).toISOString(),
    end: new Date(range.end).toISOString(),
  });
  return parseCandles(await get(`${asset}-USD/candles?${query}`), range).map(
    (candle) => candle.close,
  );
}

function sparkline(closes) {
  const min = Math.min(...closes);
  const span = Math.max(...closes) - min;
  const y = (price) => (span > 0 ? 34 - ((price - min) / span) * 30 : 19);
  const coordinates = closes.map((price, index) => [
    3 + (index * 134) / (closes.length - 1),
    y(price),
  ]);
  const path = coordinates
    .map(
      ([x, vertical], index) =>
        `${index ? "L" : "M"}${x.toFixed(2)} ${vertical.toFixed(2)}`,
    )
    .join(" ");
  return `<svg viewBox="0 0 140 38" role="img" aria-label="Seven completed daily closes, ${usd.format(closes[0])} to ${usd.format(closes.at(-1))}"><path d="M3 34H137" stroke="var(--line)" stroke-dasharray="3 4"/><path d="${path}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/><circle cx="137" cy="${y(closes.at(-1)).toFixed(2)}" r="2.4" fill="currentColor"/></svg>`;
}

function mountMarkets(element) {
  const appPath = element.dataset.appPath;
  const withCharts = element.hasAttribute("data-sparklines");
  const grid = element.querySelector(".market-grid");
  const clock = element.querySelector(".market-clock");
  const state = new Map();
  grid.innerHTML = MARKETS.map(
    ([asset, label]) => `
    <article class="market-card" data-asset="${asset}">
      <p class="market-symbol"><span>${label}</span><span>${asset}/USD</span></p>
      <p class="market-price">—</p>
      <div class="market-details"><span class="market-change">24h —</span>${withCharts ? '<span class="market-history">7 daily closes</span>' : ""}</div>
      ${withCharts ? '<div class="market-spark"></div>' : ""}
      ${appPath ? `<a class="market-link" href="${appPath}?asset=${asset}#replay">Replay ${asset}</a>` : ""}
    </article>`,
  ).join("");

  let attemptedAt = 0;
  let pending = false;

  async function refresh() {
    if (pending || document.hidden || Date.now() - attemptedAt < REFRESH)
      return;
    pending = true;
    attemptedAt = Date.now();
    const range = priceWindow(CHART_DAYS, attemptedAt);
    const finished = await Promise.all(
      MARKETS.map(async ([asset]) => {
        const card = grid.querySelector(`[data-asset="${asset}"]`);
        const old = state.get(asset) ?? {};
        const needsHistory = withCharts && old.candleEnd !== range.end;
        const [quote, closes] = await Promise.allSettled([
          getQuote(asset),
          needsHistory ? getCloses(asset, range) : null,
        ]);
        if (quote.status === "fulfilled") {
          const { price, time, change } = quote.value;
          card.querySelector(".market-price").textContent = usd.format(price);
          card.querySelector(".market-change").textContent =
            change === null
              ? "24h unavailable"
              : `24h ${percent.format(change)}`;
          old.quote = quote.value;
          card.title = `Last trade at ${utcTime.format(time)} UTC`;
        } else if (old.quote) {
          card.querySelector(".market-change").textContent = "Quote delayed";
        } else {
          card.querySelector(".market-change").textContent =
            "Quote unavailable";
        }

        if (needsHistory && closes.status === "fulfilled") {
          card.querySelector(".market-spark").innerHTML = sparkline(
            closes.value,
          );
          card.querySelector(".market-history").textContent = "7 daily closes";
          old.candleEnd = range.end;
        } else if (needsHistory) {
          card.querySelector(".market-spark").replaceChildren();
          card.querySelector(".market-history").textContent =
            "History unavailable";
        }
        state.set(asset, old);
        return quote.status === "fulfilled";
      }),
    );
    const live = finished.filter(Boolean).length;
    element.dataset.feedState = live === MARKETS.length ? "ready" : "delayed";
    clock.textContent =
      live === MARKETS.length
        ? `Updated ${utcTime.format(Date.now())} UTC`
        : live > 0
          ? "Some quotes are delayed"
          : "Prices unavailable · Retrying automatically";
    pending = false;
  }

  refresh();
  setInterval(refresh, REFRESH);
  document.addEventListener("visibilitychange", refresh);
}

if (typeof document !== "undefined") {
  document.querySelectorAll("[data-market]").forEach(mountMarkets);
  const flow = document.getElementById("replay-flow");
  if (
    flow &&
    "IntersectionObserver" in window &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        flow.classList.add("flow-active");
        observer.disconnect();
      },
      { threshold: 0.3 },
    );
    observer.observe(flow);
  }
}
