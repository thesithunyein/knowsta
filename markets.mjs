import { parseCandles, priceWindow } from "./replay.mjs?v=1.2.0";

const COINBASE = "https://api.exchange.coinbase.com/products/";
const REFRESH = 60_000;
const REQUEST_TIMEOUT = 10_000;
const CHART_DAYS = 7;
const MARKET_ICONS = new Map([
  ["ETH", "ethereum.png"],
  ["BTC", "bitcoin.svg"],
  ["SOL", "solana.svg"],
]);
const dayLabel = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});
const axisPrice = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
});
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

async function getCandles(asset, range) {
  const query = new URLSearchParams({
    granularity: 86400,
    start: new Date(range.start).toISOString(),
    end: new Date(range.end).toISOString(),
  });
  return parseCandles(await get(`${asset}-USD/candles?${query}`), range);
}

function drawPrices(asset, candles, height) {
  const closes = candles.map(({ close }) => close);
  const low = Math.min(...closes);
  const high = Math.max(...closes);
  const padding = Math.max((high - low) * 0.15, low * 0.001);
  const lower = low - padding;
  const upper = high + padding;
  const start = 78;
  const end = 468;
  const top = 15;
  const bottom = height - 24;
  const x = (index) => start + index * (end - start) / (candles.length - 1);
  const y = (price) => bottom - (price - lower) / (upper - lower) * (bottom - top);
  const path = closes.map((price, index) =>
    `${index ? "L" : "M"}${x(index).toFixed(2)} ${y(price).toFixed(2)}`
  ).join(" ");
  const guides = [upper, (upper + lower) / 2, lower].map((price) => {
    const at = y(price);
    return `<path d="M${start} ${at}H${end}" class="price-guide"/><text x="70" y="${at + 4}" text-anchor="end">$${axisPrice.format(price)}</text>`;
  }).join("");
  const firstDay = dayLabel.format(candles[0].time);
  const lastDay = dayLabel.format(candles.at(-1).time);
  return `<svg viewBox="0 0 480 ${height}" role="img" aria-label="${asset}/USD daily closes from ${firstDay} to ${lastDay}, ${usd.format(closes[0])} to ${usd.format(closes.at(-1))}">
    ${guides}
    <path d="${path} L${end} ${bottom}H${start}Z" class="price-area"/>
    <path d="${path}" class="price-line"/>
    <circle cx="${end}" cy="${y(closes.at(-1))}" r="3.5" class="price-end"/>
    <text x="${start}" y="${height - 3}">${firstDay}</text>
    <text x="${end}" y="${height - 3}" text-anchor="end">${lastDay}</text>
  </svg>`;
}

function mountPriceChart(panel) {
  const plot = panel.querySelector("[data-price-plot]");
  const status = panel.querySelector("[data-chart-status]");
  const rangeLabel = panel.querySelector("[data-chart-range]");
  const livePrice = panel.querySelector("[data-market-price]");
  const liveChange = panel.querySelector("[data-market-change]");
  const picker = panel.querySelector(".market-picker");
  const replayLink = panel.querySelector("[data-market-replay]");
  const title = panel.querySelector("[data-price-title]");
  const loan = panel.hasAttribute("data-follow-loan") ? document.getElementById("loan-form") : null;
  const assetField = loan?.elements.namedItem("asset");
  const daysField = loan?.elements.namedItem("days");
  const icon = panel.querySelector("[data-price-icon]");
  const history = new Map();
  let chosen = "ETH";
  let request = 0;
  let shownKey = "";
  let lastQuote = 0;

  async function refresh(forceQuote = false) {
    if (panel.hidden) return;
    const asset = assetField?.value ?? chosen;
    if (!MARKET_ICONS.has(asset)) return;
    const days = daysField ? Number(daysField.value) : CHART_DAYS;
    const now = Date.now();
    const range = priceWindow(days, now);
    const key = `${asset}:${range.start}:${range.end}`;
    const changed = key !== shownKey;
    if (!changed && (!forceQuote || now - lastQuote < REFRESH)) return;
    const version = ++request;
    shownKey = key;

    if (changed) {
      plot.replaceChildren();
      plot.setAttribute("aria-busy", "true");
      status.dataset.state = "loading";
      status.hidden = false;
      status.textContent = "Loading daily closes…";
      rangeLabel.textContent = `${days} completed UTC days · Coinbase Exchange`;
      if (title) title.textContent = `${asset}/USD price history`;
      if (icon) icon.src = new URL(`./assets/icons/${MARKET_ICONS.get(asset)}`, import.meta.url).href;
    }
    if (livePrice) {
      if (changed) {
        livePrice.textContent = "";
        livePrice.setAttribute("data-loading", "");
        liveChange.textContent = "";
      }
      lastQuote = now;
      getQuote(asset).then((quote) => {
        if (version !== request) return;
        livePrice.removeAttribute("data-loading");
        livePrice.textContent = usd.format(quote.price);
        liveChange.textContent = quote.change === null ? "" : `24h ${percent.format(quote.change)}`;
      }).catch(() => {
        if (version !== request) return;
        livePrice.removeAttribute("data-loading");
        liveChange.textContent = "Live quote unavailable";
      });
    }

    if (!changed && plot.firstChild) return;
    let pending = history.get(key);
    if (!pending) {
      pending = getCandles(asset, range).catch((error) => {
        history.delete(key);
        throw error;
      });
      history.set(key, pending);
    }
    try {
      const candles = await pending;
      if (version !== request) return;
      plot.innerHTML = drawPrices(asset, candles, loan ? 224 : 152);
      plot.setAttribute("aria-busy", "false");
      status.hidden = true;
    } catch {
      if (version !== request) return;
      plot.setAttribute("aria-busy", "false");
      status.dataset.state = "error";
      status.textContent = "Price history unavailable.";
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "chart-retry";
      retry.textContent = "Try again";
      retry.addEventListener("click", () => {
        shownKey = "";
        refresh();
      });
      status.append(" ", retry);
    }
  }

  picker?.addEventListener("click", ({ target }) => {
    const button = target.closest("button[data-market-asset]");
    if (!button || button.dataset.marketAsset === chosen) return;
    chosen = button.dataset.marketAsset;
    picker.querySelectorAll("button").forEach((item) => {
      item.setAttribute("aria-pressed", String(item === button));
    });
    const destination = new URL(replayLink.href);
    destination.searchParams.set("asset", chosen);
    replayLink.href = destination;
    replayLink.firstChild.textContent = `Replay ${chosen} `;
    refresh();
  });
  if (loan) {
    loan.addEventListener("input", () => refresh());
    document.addEventListener("DOMContentLoaded", () => refresh(), { once: true });
  } else {
    refresh();
    setInterval(() => {
      if (!document.hidden) refresh(true);
    }, REFRESH);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) refresh(true);
    });
  }
}

if (typeof document !== "undefined") {
  document.querySelectorAll("[data-price-chart]").forEach(mountPriceChart);
  const steps = document.querySelectorAll("#replay-flow > li");
  if (
    steps.length &&
    "IntersectionObserver" in window &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("flow-active");
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.25 });
    steps.forEach((step) => observer.observe(step));
  }
}
